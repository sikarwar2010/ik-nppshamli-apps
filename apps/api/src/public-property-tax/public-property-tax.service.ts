import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common"
import { PaymentStatus, Prisma } from "@prisma/client"

import { PaymentsService } from "../payments/payments.service"
import { PrismaService } from "../prisma/prisma.service"
import type { CreatePublicPropertyTaxPaymentDto } from "./dto/create-public-payment.dto"
import type { PublicPropertyTaxSearchQueryDto } from "./dto/public-property-tax.dto"
import {
  dueStatusFromLedger,
  type PublicPropertyTaxDueStatus,
} from "./due-status.util"
import {
  computePublicDuesPayload,
  pickLatestPublishedConfig,
} from "./dues.util"
import {
  assertOwnerSearchInput,
  maskMobile,
  maskOwnerName,
  normalizeMobileDigits,
} from "./masking.util"
import {
  CITIZEN_PAYMENT_IN_PROGRESS_WINDOW_MS,
  hasRecentOpenCitizenPayment,
} from "./payment-in-progress.util"
import { citizenPlaceholderEmail } from "../payments/placeholder-email"
import { loadSurveyLedger, planAllocationOrThrow } from "../tax/survey-ledger"
import { computeTaxLedger, demandHeadsFromTax } from "../tax/tax-ledger"

/** Survey fields the dues calculator needs. */
const DUES_SURVEY_SELECT = {
  id: true,
  surveyId: true,
  ownerName: true,
  mobile: true,
  propertyNo: true,
  parcelNo: true,
  houseNo: true,
  streetName: true,
  locality: true,
  colony: true,
  city: true,
  pincode: true,
  propertyUse: true,
  taxRateZone: true,
  roadType: true,
  hasMunicipalWaterSupply: true,
  plotAreaSqFt: true,
  plinthAreaSqFt: true,
  totalBuiltUpAreaSqFt: true,
  ward: { select: { id: true, number: true, name: true } },
  floors: {
    orderBy: { sortOrder: "asc" },
    select: {
      floorLabel: true,
      usageType: true,
      usageFactor: true,
      buildingType: true,
      areaSqFt: true,
    },
  },
} satisfies Prisma.SurveySelect

export type PublicPropertyTaxResultItem = {
  id: string
  surveyId: string
  wardNumber: number
  wardName: string
  propertyNo: string | null
  parcelNo: string | null
  ownerNameMasked: string
  mobileMasked: string
  locality: string | null
  dueStatus: PublicPropertyTaxDueStatus
}

@Injectable()
export class PublicPropertyTaxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService
  ) {}

  async listWards() {
    const wards = await this.prisma.ward.findMany({
      where: { isActive: true },
      orderBy: { number: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        number: true,
      },
    })
    return wards
  }

  async getDues(surveyCuid: string) {
    const id = surveyCuid?.trim()
    if (!id) {
      throw new BadRequestException({
        code: "SURVEY_ID_REQUIRED",
        message: "Survey id is required",
      })
    }

    const survey = await this.prisma.survey.findFirst({
      where: {
        id,
        status: "ACTIVE",
        deletedAt: null,
      },
      select: DUES_SURVEY_SELECT,
    })

    if (!survey) {
      throw new NotFoundException({
        code: "SURVEY_NOT_FOUND",
        message: "Property record was not found",
      })
    }

    const published = await this.prisma.taxConfig.findMany({
      where: {
        wardId: survey.ward.id,
        status: "PUBLISHED",
      },
      include: {
        assessmentYear: {
          select: { id: true, code: true, name: true },
        },
        cells: {
          include: {
            roadWidthEntry: { select: { code: true } },
            constructionEntry: { select: { code: true } },
          },
        },
      },
    })

    const config = pickLatestPublishedConfig(published)
    if (!config) {
      throw new NotFoundException({
        code: "TAX_CONFIG_NOT_PUBLISHED",
        message:
          "Published tax rates are not available for this ward yet. Please contact the municipal office.",
      })
    }

    const payload = computePublicDuesPayload(survey, config)
    const { view } = await loadSurveyLedger(this.prisma, {
      surveyId: survey.id,
      assessmentYearId: config.assessmentYear.id,
      tax: payload.tax,
    })

    return {
      ...payload,
      /** Per-head demand, paid and outstanding for this assessment year. */
      ledger: view,
      // Paid only when every head is settled — a partial or single-head payment
      // leaves the property DUE for the remaining balance.
      paidForAssessmentYear: dueStatusFromLedger(view) === "NO_DUE",
    }
  }

  async createPayment(dto: CreatePublicPropertyTaxPaymentDto) {
    const dues = await this.getDues(dto.surveyId)
    if (!Number.isFinite(dues.tax.totalDemand) || dues.tax.totalDemand <= 0) {
      throw new BadRequestException({
        code: "DUES_NOT_PAYABLE",
        message:
          "Tax dues are not payable for this property yet. Published rates may be missing or zero.",
      })
    }

    if (dues.paidForAssessmentYear) {
      throw new ConflictException({
        code: "ALREADY_PAID_FOR_YEAR",
        message: `Property tax for assessment year ${dues.assessmentYear.name} has already been paid.`,
      })
    }

    const survey = await this.prisma.survey.findFirst({
      where: { id: dues.id, status: "ACTIVE", deletedAt: null },
      select: { id: true, wardId: true, ownerName: true },
    })
    if (!survey) {
      throw new NotFoundException({
        code: "SURVEY_NOT_FOUND",
        message: "Property record was not found",
      })
    }

    const openPayments = await this.prisma.payment.findMany({
      where: {
        surveyId: survey.id,
        assessmentYearId: dues.assessmentYear.id,
        paymentMode: "ONLINE",
        status: { in: [PaymentStatus.INITIATED, PaymentStatus.PENDING] },
        createdAt: {
          gte: new Date(Date.now() - CITIZEN_PAYMENT_IN_PROGRESS_WINDOW_MS),
        },
      },
      select: { id: true, status: true, createdAt: true },
      take: 5,
    })
    if (hasRecentOpenCitizenPayment(openPayments)) {
      throw new ConflictException({
        code: "PAYMENT_IN_PROGRESS",
        message:
          "A payment for this property is already in progress. Please wait a few minutes and try again, or check your payment status if you already paid.",
      })
    }

    // Outstanding balance only; optionally just the heads the citizen chose.
    const selected = dto.heads?.length
      ? Object.fromEntries(
          dues.ledger.heads
            .filter((h) => dto.heads!.includes(h.head) && h.outstanding > 0)
            .map((h) => [h.head, h.outstanding])
        )
      : null
    if (
      dto.heads?.length &&
      (!selected || Object.keys(selected).length === 0)
    ) {
      throw new ConflictException({
        code: "NOTHING_DUE",
        message: "Nothing is outstanding for the selected tax.",
      })
    }
    const plan = planAllocationOrThrow(
      {
        assessmentYearId: dues.ledger.assessmentYearId,
        heads: dues.ledger.heads,
        demand: dues.ledger.totalDemand,
        paid: dues.ledger.totalPaid,
        outstanding: dues.ledger.totalOutstanding,
      },
      selected ? { heads: selected } : {}
    )
    const amount = plan.amount

    const { payment, gateway } = await this.payments.createCitizenOnline({
      amount,
      allocations: plan.allocations,
      surveyId: survey.id,
      wardId: survey.wardId,
      payerName: survey.ownerName ?? undefined,
      payerMobile: dto.payerMobile,
      payerEmail: dto.payerEmail?.trim() || undefined,
      assessmentYearId: dues.assessmentYear.id,
    })

    const gatewayReturnUrl =
      process.env.ATOM_GATEWAY_RETURN_URL?.trim() ||
      (() => {
        const callback =
          process.env.ATOM_CALLBACK_URL?.trim() ||
          "http://localhost:4000/api/v1/payments/gateway/callback"
        return callback.includes("/gateway/callback")
          ? callback.replace("/gateway/callback", "/gateway/return")
          : "http://localhost:4000/api/v1/payments/gateway/return"
      })()

    const custEmail =
      dto.payerEmail?.trim() || citizenPlaceholderEmail(dto.payerMobile)
    const checkoutEnv = (
      process.env.ATOM_CHECKOUT_ENV?.trim().toLowerCase() === "prod"
        ? "prod"
        : "uat"
    ) as "uat" | "prod"
    const cdnUrl =
      process.env.ATOM_CHECKOUT_CDN?.trim() ||
      (checkoutEnv === "prod"
        ? "https://psa.atomtech.in/staticdata/ots/js/atomcheckout.js"
        : "https://pgtest.atomtech.in/staticdata/ots/js/atomcheckout.js")

    if (gateway.atomTokenId && gateway.merchId) {
      return {
        paymentId: payment.id,
        merchTxnId: payment.merchTxnId,
        amount: Number(payment.amount),
        currency: payment.currency,
        checkout: {
          mode: "aipay" as const,
          atomTokenId: gateway.atomTokenId,
          merchId: gateway.merchId,
          custEmail,
          custMobile: dto.payerMobile,
          returnUrl: gatewayReturnUrl,
          cdnUrl,
          env: checkoutEnv,
        },
        assessmentYear: dues.assessmentYear.name,
        surveyId: dues.surveyId,
      }
    }

    if (!gateway.redirectUrl) {
      throw new BadRequestException({
        code: "GATEWAY_CHECKOUT_MISSING",
        message:
          "Payment gateway did not return a checkout token or redirect URL. Check Atom UAT credentials and PAYMENT_PROVIDER=atom.",
      })
    }

    return {
      paymentId: payment.id,
      merchTxnId: payment.merchTxnId,
      amount: Number(payment.amount),
      currency: payment.currency,
      redirectUrl: gateway.redirectUrl,
      assessmentYear: dues.assessmentYear.name,
      surveyId: dues.surveyId,
    }
  }

  async getPaymentByMerchTxnId(merchTxnId: string, sync = false) {
    const id = merchTxnId?.trim()
    if (!id) {
      throw new BadRequestException({
        code: "MERCH_TXN_REQUIRED",
        message: "merchTxnId is required",
      })
    }

    const payment = sync
      ? await this.payments.syncCitizenPaymentByMerchTxnId(id)
      : await this.prisma.payment.findFirst({ where: { merchTxnId: id } })

    if (!payment) {
      throw new NotFoundException({
        code: "PAYMENT_NOT_FOUND",
        message: "Payment was not found",
      })
    }

    const survey = payment.surveyId
      ? await this.prisma.survey.findUnique({
          where: { id: payment.surveyId },
          select: {
            surveyId: true,
            ward: { select: { number: true, name: true } },
            propertyNo: true,
            parcelNo: true,
          },
        })
      : null

    return {
      paymentId: payment.id,
      merchTxnId: payment.merchTxnId,
      receiptNumber: payment.receiptNumber,
      status: payment.status,
      amount: Number(payment.amount),
      currency: payment.currency,
      payerMobileMasked: maskMobile(payment.payerMobile),
      id: payment.surveyId,
      surveyId: survey?.surveyId ?? null,
      wardNumber: survey?.ward.number ?? null,
      wardName: survey?.ward.name ?? null,
      propertyNo: survey?.propertyNo ?? null,
      parcelNo: survey?.parcelNo ?? null,
      createdAt: payment.createdAt.toISOString(),
      updatedAt: payment.updatedAt.toISOString(),
    }
  }

  async getReceipt(merchTxnId: string) {
    const status = await this.getPaymentByMerchTxnId(merchTxnId, true)
    if (status.status !== PaymentStatus.SUCCESS) {
      throw new NotFoundException({
        code: "RECEIPT_NOT_AVAILABLE",
        message: "Receipt is available only after a successful payment",
      })
    }

    const payment = await this.prisma.payment.findFirst({
      where: { merchTxnId: merchTxnId.trim() },
      include: {
        survey: {
          select: {
            ownerName: true,
            ownerFatherName: true,
          },
        },
        allocations: { select: { head: true, amount: true } },
      },
    })
    if (!payment?.surveyId) {
      throw new NotFoundException({
        code: "RECEIPT_NOT_AVAILABLE",
        message: "Receipt is available only after a successful payment",
      })
    }

    let assessmentYear: string | null = null
    let taxBreakdown: {
      propertyTax: number
      waterTax: number
      drainageTax: number
      penalty: number
      totalDemand: number
    } | null = null
    let outstandingNow: number | null = null
    try {
      const dues = await this.getDues(payment.surveyId)
      assessmentYear = dues.assessmentYear.name
      taxBreakdown = {
        propertyTax: dues.tax.propertyTax,
        waterTax: dues.tax.waterTax,
        drainageTax: dues.tax.drainageTax,
        penalty: dues.tax.penalty,
        totalDemand: dues.tax.totalDemand,
      }
      outstandingNow = dues.ledger.totalOutstanding
    } catch {
      // Receipt still valid without live dues recomputation
    }

    return {
      ...status,
      receiptNumber:
        status.receiptNumber ?? `RCP-${status.merchTxnId ?? merchTxnId}`,
      paidAt:
        payment.collectionDate?.toISOString() ??
        payment.updatedAt.toISOString(),
      assessmentYear,
      ownerName: payment.survey?.ownerName ?? payment.payerName ?? null,
      ownerFatherName: payment.survey?.ownerFatherName ?? null,
      taxBreakdown,
      /** What this payment settled, per head (empty for payments made before head-wise ledgers). */
      allocations: payment.allocations.map((a) => ({
        head: a.head,
        amount: Number(a.amount),
      })),
      /** Balance still outstanding for the year when the receipt is viewed. */
      outstandingNow,
      gateway: payment.gateway,
      atomTxnId: payment.atomTxnId,
    }
  }

  async search(query: PublicPropertyTaxSearchQueryDto) {
    const page = query.page ?? 1
    const pageSize = Math.min(query.pageSize ?? 10, 20)
    const where = await this.buildWhere(query)

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.survey.count({ where }),
      this.prisma.survey.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ ward: { number: "asc" } }, { surveyId: "asc" }],
        select: {
          id: true,
          surveyId: true,
          propertyNo: true,
          parcelNo: true,
          ownerName: true,
          mobile: true,
          locality: true,
          wardId: true,
          ward: {
            select: {
              id: true,
              number: true,
              name: true,
            },
          },
        },
      }),
    ])

    const dueStatusBySurveyId = await this.resolveSearchDueStatuses(rows)

    const items: PublicPropertyTaxResultItem[] = rows.map((row) => ({
      id: row.id,
      surveyId: row.surveyId,
      wardNumber: row.ward.number,
      wardName: row.ward.name,
      propertyNo: row.propertyNo,
      parcelNo: row.parcelNo,
      ownerNameMasked: maskOwnerName(row.ownerName),
      mobileMasked: maskMobile(row.mobile),
      locality: row.locality,
      dueStatus: dueStatusBySurveyId.get(row.id) ?? "DUE",
    }))

    return { items, page, pageSize, total }
  }

  /**
   * DUE / NO_DUE per search result from the per-head ledger: NO_DUE only when
   * the current year's demand is fully settled. A partial payment stays DUE.
   */
  private async resolveSearchDueStatuses(
    rows: Array<{ id: string; wardId: string }>
  ): Promise<Map<string, PublicPropertyTaxDueStatus>> {
    const result = new Map<string, PublicPropertyTaxDueStatus>()
    if (rows.length === 0) return result

    const wardIds = [...new Set(rows.map((r) => r.wardId))]
    const published = await this.prisma.taxConfig.findMany({
      where: {
        wardId: { in: wardIds },
        status: "PUBLISHED",
      },
      include: {
        assessmentYear: {
          select: { id: true, code: true, name: true },
        },
        cells: {
          include: {
            roadWidthEntry: { select: { code: true } },
            constructionEntry: { select: { code: true } },
          },
        },
      },
    })

    const configByWardId = new Map<
      string,
      NonNullable<ReturnType<typeof pickLatestPublishedConfig>>
    >()
    for (const wardId of wardIds) {
      const latest = pickLatestPublishedConfig(
        published.filter((c) => c.wardId === wardId)
      )
      if (latest) configByWardId.set(wardId, latest)
    }

    const surveyIds = rows
      .filter((r) => configByWardId.has(r.wardId))
      .map((r) => r.id)
    const [surveys, payments] =
      surveyIds.length === 0
        ? [[], []]
        : await Promise.all([
            this.prisma.survey.findMany({
              where: { id: { in: surveyIds } },
              select: DUES_SURVEY_SELECT,
            }),
            this.prisma.payment.findMany({
              where: {
                surveyId: { in: surveyIds },
                status: {
                  in: [PaymentStatus.SUCCESS, PaymentStatus.PARTIALLY_REFUNDED],
                },
              },
              select: {
                id: true,
                surveyId: true,
                amount: true,
                status: true,
                assessmentYearId: true,
                createdAt: true,
                allocations: {
                  select: { head: true, assessmentYearId: true, amount: true },
                },
              },
            }),
          ])

    const surveyById = new Map(surveys.map((s) => [s.id, s]))
    for (const row of rows) {
      const config = configByWardId.get(row.wardId)
      const survey = surveyById.get(row.id)
      if (!config || !survey) {
        result.set(row.id, "DUE")
        continue
      }
      const { tax } = computePublicDuesPayload(survey, config)
      const ledger = computeTaxLedger(
        [
          {
            assessmentYearId: config.assessmentYear.id,
            heads: demandHeadsFromTax(tax),
          },
        ],
        payments
          .filter((p) => p.surveyId === row.id)
          .map((p) => ({
            id: p.id,
            amount: Number(p.amount),
            status: p.status,
            assessmentYearId: p.assessmentYearId,
            createdAt: p.createdAt,
            allocations: p.allocations.map((a) => ({
              head: a.head,
              assessmentYearId: a.assessmentYearId,
              amount: Number(a.amount),
            })),
          }))
      )
      result.set(row.id, dueStatusFromLedger(ledger))
    }

    return result
  }

  private async buildWhere(
    query: PublicPropertyTaxSearchQueryDto
  ): Promise<Prisma.SurveyWhereInput> {
    const base: Prisma.SurveyWhereInput = {
      status: "ACTIVE",
      deletedAt: null,
    }

    if (query.mode === "ward") {
      if (query.wardNumber == null || !Number.isFinite(query.wardNumber)) {
        throw new BadRequestException({
          code: "WARD_NUMBER_REQUIRED",
          message: "wardNumber is required for ward search",
        })
      }

      const ward = await this.prisma.ward.findFirst({
        where: { number: query.wardNumber, isActive: true },
        select: { id: true },
      })
      if (!ward) {
        throw new NotFoundException({
          code: "WARD_NOT_FOUND",
          message: `Ward ${query.wardNumber} was not found`,
        })
      }

      const propertyHint = query.propertyNo?.trim()
      const and: Prisma.SurveyWhereInput[] = [{ wardId: ward.id }]
      if (propertyHint) {
        and.push({
          OR: [
            { propertyNo: { contains: propertyHint, mode: "insensitive" } },
            { parcelNo: { contains: propertyHint, mode: "insensitive" } },
            { houseNo: { contains: propertyHint, mode: "insensitive" } },
          ],
        })
      }
      return { ...base, AND: and }
    }

    if (query.mode === "propertyId") {
      const propertyId = query.propertyId?.trim()
      if (!propertyId) {
        throw new BadRequestException({
          code: "PROPERTY_ID_REQUIRED",
          message: "propertyId is required for property ID search",
        })
      }
      return {
        ...base,
        OR: [
          { surveyId: { equals: propertyId, mode: "insensitive" } },
          { parcelNo: { equals: propertyId, mode: "insensitive" } },
          { propertyNo: { equals: propertyId, mode: "insensitive" } },
        ],
      }
    }

    // owner
    const ownerName = query.ownerName?.trim() ?? ""
    const mobile = query.mobile?.trim() ?? ""
    const ownerError = assertOwnerSearchInput(ownerName, mobile)
    if (ownerError) {
      throw new BadRequestException({
        code: "OWNER_SEARCH_INVALID",
        message: ownerError,
      })
    }

    return {
      ...base,
      ownerName: { contains: ownerName, mode: "insensitive" },
      mobile: normalizeMobileDigits(mobile),
    }
  }
}
