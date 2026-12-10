import { BadRequestException } from "@nestjs/common"
import type { Prisma, PrismaClient } from "@prisma/client"

import {
  AllocationError,
  computeTaxLedger,
  demandHeadsFromTax,
  planPaymentAllocation,
  type HeadBalance,
  type LedgerAllocation,
  type TaxLedger,
  type YearBalance,
} from "./tax-ledger"

type Db = Pick<PrismaClient, "payment"> | Prisma.TransactionClient

export type DuesTaxSummary = {
  propertyTax: number
  waterTax: number
  drainageTax: number
  penalty: number
}

export type SurveyLedgerView = {
  assessmentYearId: string
  heads: HeadBalance[]
  totalDemand: number
  totalPaid: number
  totalOutstanding: number
  credit: number
  needsReview: string[]
}

/**
 * Ledger for one property and its current assessment year: the demand comes
 * from the published tax configuration (dues calculator), payments and their
 * per-head allocations from the database.
 */
export async function loadSurveyLedger(
  db: Db,
  input: { surveyId: string; assessmentYearId: string; tax: DuesTaxSummary }
): Promise<{ ledger: TaxLedger; year: YearBalance; view: SurveyLedgerView }> {
  const payments = await db.payment.findMany({
    where: { surveyId: input.surveyId },
    select: {
      id: true,
      amount: true,
      status: true,
      assessmentYearId: true,
      createdAt: true,
      allocations: { select: { head: true, assessmentYearId: true, amount: true } },
    },
  })
  const ledger = computeTaxLedger(
    [{ assessmentYearId: input.assessmentYearId, heads: demandHeadsFromTax(input.tax) }],
    payments.map((p) => ({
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
  const year = ledger.years[0]!
  return {
    ledger,
    year,
    view: {
      assessmentYearId: year.assessmentYearId,
      heads: year.heads,
      totalDemand: year.demand,
      totalPaid: year.paid,
      totalOutstanding: year.outstanding,
      credit: ledger.credit,
      needsReview: ledger.needsReview,
    },
  }
}

/** planPaymentAllocation with errors mapped to HTTP 400 responses. */
export function planAllocationOrThrow(
  year: YearBalance,
  request: Parameters<typeof planPaymentAllocation>[1]
): { allocations: LedgerAllocation[]; amount: number } {
  try {
    return planPaymentAllocation(year, request)
  } catch (err) {
    if (err instanceof AllocationError) {
      throw new BadRequestException({ code: err.code, message: err.message })
    }
    throw err
  }
}

export function allocationCreateData(allocations: LedgerAllocation[]) {
  return allocations.map((a) => ({
    head: a.head,
    assessmentYearId: a.assessmentYearId,
    amount: a.amount,
  }))
}
