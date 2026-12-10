/**
 * Database-level tests for head-wise tax collection (separate property /
 * water / drainage / penalty ledgers), offline counter payments and the
 * citizen dues balance. TRUNCATES payment/survey/tax tables, so it only runs
 * against an explicitly provided disposable database whose name contains
 * "test":
 *
 *   IMPORT_IT_DATABASE_URL=postgresql://itest:itest@127.0.0.1:5432/itest_ledger \
 *     npx jest --config test/jest-e2e.json tax-ledger
 *
 * No payment gateway is called (sandbox provider).
 */
import { BadRequestException, ConflictException } from "@nestjs/common"

const TEST_DB = process.env.IMPORT_IT_DATABASE_URL
if (TEST_DB) process.env.DATABASE_URL = TEST_DB
process.env.PAYMENT_PROVIDER = "sandbox"

/* eslint-disable @typescript-eslint/no-require-imports */
const { PrismaService } = require("../src/prisma/prisma.service") as typeof import("../src/prisma/prisma.service")
const { AuditService } = require("../src/audit/audit.service") as typeof import("../src/audit/audit.service")
const { PaymentsService } = require("../src/payments/payments.service") as typeof import("../src/payments/payments.service")
const { PublicPropertyTaxService } =
  require("../src/public-property-tax/public-property-tax.service") as typeof import("../src/public-property-tax/public-property-tax.service")
const { seedDatabase } = require("../src/db/seed-database") as typeof import("../src/db/seed-database")
/* eslint-enable @typescript-eslint/no-require-imports */

const safeDb = !!TEST_DB && /test/i.test(new URL(TEST_DB).pathname)
const suite = safeDb ? describe : describe.skip

jest.setTimeout(120_000)

suite("Head-wise tax ledger (database)", () => {
  const prisma = new PrismaService()
  const payments = new PaymentsService(prisma, new AuditService(prisma))
  const publicTax = new PublicPropertyTaxService(prisma, payments)
  let clerk: import("../src/auth/auth.decorators").AuthUser
  let wardId: string
  let seq = 0

  async function makeSurvey(label: string) {
    seq += 1
    return prisma.survey.create({
      data: {
        surveyId: `800645-003-${String(90000 + seq).padStart(5, "0")}-001-R`,
        wardId,
        status: "ACTIVE",
        ownerName: `Test Owner ${label}`,
        parcelNo: String(90000 + seq),
        propertyNo: "001",
        propertyUse: "Residential",
        taxRateZone: "RATE ZONE 1 (Upto 9 Meters)",
        hasMunicipalWaterSupply: true,
        plotAreaSqFt: 1000,
        floors: {
          create: [
            {
              floorLabel: "Ground Floor",
              usageType: "Residential",
              buildingType: "RCC / Pakka",
              areaSqFt: 1000,
              sortOrder: 0,
            },
          ],
        },
      },
    })
  }

  const offline = (surveyId: string, amount: number, heads?: Record<string, number>) =>
    payments.createOffline({ amount, heads, paymentMode: "CASH", surveyId }, clerk)

  async function expectCode(p: Promise<unknown>, type: unknown, code: string) {
    await expect(p).rejects.toBeInstanceOf(type)
    await p.catch((e: { response?: { code?: string } }) => expect(e.response?.code).toBe(code))
  }

  beforeAll(async () => {
    await prisma.$executeRawUnsafe(
      `TRUNCATE "payment_allocation", "payment_callback", "payment_transaction", "payment_refund", "payment",
         "survey_attachment", "survey_floor", "survey", "tax_rate_cell", "tax_config_version", "tax_config",
         "audit_log" RESTART IDENTITY CASCADE`
    )
    await seedDatabase(prisma, {
      env: {
        SEED_ADMIN_EMAIL: "ledger-admin@example.test",
        SEED_ADMIN_NAME: "Ledger Admin",
        SEED_ADMIN_PASSWORD: "Ledger-Test-Only-2026!",
        NODE_ENV: "test",
      },
      hashPassword: async () => "not-a-real-hash",
      logger: { info: () => undefined },
    })
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: "ledger-admin@example.test" } })
    const perms = await prisma.permission.findMany({ select: { code: true } })
    clerk = {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      status: "ACTIVE",
      permissions: perms.map((p) => p.code),
      roles: ["SUPER_ADMIN"],
    }

    const ward = await prisma.ward.findUniqueOrThrow({ where: { number: 3 } })
    wardId = ward.id
    const year = await prisma.referenceEntry.findFirstOrThrow({
      where: { code: "AY_2026_2027", category: { code: "ASSESSMENT_YEAR" } },
    })
    const zones = await prisma.referenceEntry.findMany({ where: { category: { code: "TAX_RATE_ZONE" } } })
    const constructions = await prisma.referenceEntry.findMany({ where: { category: { code: "CONSTRUCTION_TYPE" } } })
    await prisma.taxConfig.create({
      data: {
        wardId,
        assessmentYearId: year.id,
        status: "PUBLISHED",
        publishedAt: new Date(),
        cells: {
          create: zones.flatMap((z) =>
            constructions.map((c) => ({ roadWidthEntryId: z.id, constructionEntryId: c.id, annualRatePerSqFt: 3 }))
          ),
        },
      },
    })
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it("computes separate property and water demand", async () => {
    const s = await makeSurvey("demand")
    const dues = await publicTax.getDues(s.id)
    expect(dues.tax.propertyTax).toBeGreaterThan(0)
    expect(dues.tax.waterTax).toBeGreaterThan(0)
    const head = (h: string) => dues.ledger.heads.find((x) => x.head === h)!
    expect(head("PROPERTY_TAX").demand).toBe(dues.tax.propertyTax)
    expect(head("WATER_TAX").demand).toBe(dues.tax.waterTax)
    expect(dues.ledger.totalOutstanding).toBe(dues.tax.totalDemand)
    expect(dues.paidForAssessmentYear).toBe(false)
  })

  it("paying property tax leaves water tax outstanding (no carry-over between heads)", async () => {
    const s = await makeSurvey("property-only")
    const before = await publicTax.getDues(s.id)
    const property = before.tax.propertyTax
    const water = before.tax.waterTax

    const receipt = await offline(s.id, property, { PROPERTY_TAX: property })
    expect(receipt.allocations).toEqual([
      expect.objectContaining({ head: "PROPERTY_TAX", amount: property }),
    ])

    const after = await publicTax.getDues(s.id)
    const head = (h: string) => after.ledger.heads.find((x) => x.head === h)!
    expect(head("PROPERTY_TAX").outstanding).toBe(0)
    expect(head("WATER_TAX").outstanding).toBe(water)
    expect(after.paidForAssessmentYear).toBe(false)

    const search = await publicTax.search({ mode: "ward", wardNumber: 3, page: 1, pageSize: 20 } as never)
    expect(search.items.find((i) => i.id === s.id)?.dueStatus).toBe("DUE")
  })

  it("rejects overpayment of a head and of the total", async () => {
    const s = await makeSurvey("overpay")
    const dues = await publicTax.getDues(s.id)
    await expectCode(offline(s.id, dues.tax.waterTax + 100, { WATER_TAX: dues.tax.waterTax + 100 }), BadRequestException, "HEAD_OVERPAYMENT")
    await expectCode(offline(s.id, dues.tax.totalDemand + 1), BadRequestException, "OVERPAYMENT")
    await expectCode(offline(s.id, 100, { PROPERTY_TAX: 50 }), BadRequestException, "AMOUNT_MISMATCH")
    expect(await prisma.payment.count({ where: { surveyId: s.id } })).toBe(0)
  })

  it("partial instalments add up; the last one settles the year", async () => {
    const s = await makeSurvey("instalments")
    const dues = await publicTax.getDues(s.id)
    const total = dues.tax.totalDemand
    const first = Math.round((total / 3) * 100) / 100
    await offline(s.id, first)
    await offline(s.id, first)
    const mid = await publicTax.getDues(s.id)
    expect(mid.ledger.totalPaid).toBeCloseTo(first * 2, 2)
    expect(mid.paidForAssessmentYear).toBe(false)
    await offline(s.id, mid.ledger.totalOutstanding)
    const done = await publicTax.getDues(s.id)
    expect(done.ledger.totalOutstanding).toBe(0)
    expect(done.paidForAssessmentYear).toBe(true)
    await expectCode(offline(s.id, 1), BadRequestException, "NOTHING_DUE")
    await expectCode(
      publicTax.createPayment({ surveyId: s.id, payerMobile: "5000000001" }),
      ConflictException,
      "ALREADY_PAID_FOR_YEAR"
    )
  })

  it("two counters collecting the same balance at once: only one succeeds", async () => {
    const s = await makeSurvey("concurrent")
    const dues = await publicTax.getDues(s.id)
    const results = await Promise.allSettled([
      offline(s.id, dues.tax.totalDemand),
      offline(s.id, dues.tax.totalDemand),
    ])
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    const after = await publicTax.getDues(s.id)
    expect(after.ledger.totalPaid).toBe(dues.tax.totalDemand)
    expect(after.ledger.credit).toBe(0)
  })

  it("a legacy ₹1 payment no longer marks the property as fully paid", async () => {
    const s = await makeSurvey("legacy")
    const dues = await publicTax.getDues(s.id)
    await prisma.payment.create({
      data: {
        paymentReference: `LEGACY-${s.id}`,
        amount: 1,
        paymentMode: "CASH",
        status: "SUCCESS",
        surveyId: s.id,
        wardId,
        assessmentYearId: dues.assessmentYear.id,
      },
    })
    const after = await publicTax.getDues(s.id)
    expect(after.ledger.totalOutstanding).toBe(Math.round((dues.tax.totalDemand - 1) * 100) / 100)
    expect(after.paidForAssessmentYear).toBe(false)
  })

  it("citizen online payment for water tax only stores the allocation and changes nothing until success", async () => {
    const s = await makeSurvey("online-water")
    const dues = await publicTax.getDues(s.id)
    const created = await publicTax.createPayment({ surveyId: s.id, payerMobile: "5000000002", heads: ["WATER_TAX"] })
    expect(created.amount).toBe(dues.tax.waterTax)
    const stored = await prisma.payment.findUniqueOrThrow({
      where: { id: created.paymentId },
      include: { allocations: true },
    })
    expect(stored.status).not.toBe("SUCCESS")
    expect(stored.allocations.map((a) => [a.head, Number(a.amount)])).toEqual([["WATER_TAX", dues.tax.waterTax]])
    const unchanged = await publicTax.getDues(s.id)
    expect(unchanged.ledger.totalPaid).toBe(0)

    // Gateway confirms → only water tax is settled.
    await prisma.payment.update({ where: { id: created.paymentId }, data: { status: "SUCCESS" } })
    const after = await publicTax.getDues(s.id)
    const head = (h: string) => after.ledger.heads.find((x) => x.head === h)!
    expect(head("WATER_TAX").outstanding).toBe(0)
    expect(head("PROPERTY_TAX").outstanding).toBe(dues.tax.propertyTax)
  })
})
