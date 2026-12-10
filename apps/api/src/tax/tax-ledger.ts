/**
 * Per-head tax ledger: property, water, drainage and penalty are separate
 * balances. A payment reduces only the heads it is allocated to, so paying
 * property tax can never clear water tax (or the reverse), and nothing is
 * double counted.
 *
 * Pure functions, integer paise internally (no floating-point drift).
 *
 * Rules
 * 1. Only SUCCESS payments count. INITIATED/PENDING/FAILED/CANCELLED never
 *    reduce a balance; their allocations are inert until the payment succeeds.
 * 2. Explicit allocations (PaymentAllocation rows) are applied first, to
 *    exactly their (assessment year, head).
 * 3. Legacy payments recorded before allocations existed have none. They are
 *    applied to their own assessment year in LEGACY_HEAD_ORDER, oldest payment
 *    first. A legacy payment for a year with no demand becomes credit.
 * 4. Money beyond a head's demand becomes `credit` (reported, never a
 *    negative balance, never silently moved to another head).
 * 5. Refunds: a REFUNDED payment no longer counts. A PARTIALLY_REFUNDED
 *    payment is excluded from balances and listed in `needsReview`, because
 *    which head the refund came from must be decided by the office.
 */

export const TAX_HEADS = ["PROPERTY_TAX", "WATER_TAX", "DRAINAGE_TAX", "PENALTY"] as const
export type TaxHead = (typeof TAX_HEADS)[number]

/** Order used to apply a payment that carries no explicit allocation. */
export const LEGACY_HEAD_ORDER: readonly TaxHead[] = TAX_HEADS

export const TAX_HEAD_LABELS: Record<TaxHead, { en: string; hi: string }> = {
  PROPERTY_TAX: { en: "Property tax", hi: "गृह कर" },
  WATER_TAX: { en: "Water tax", hi: "जल कर" },
  DRAINAGE_TAX: { en: "Drainage tax", hi: "जल निकासी कर" },
  PENALTY: { en: "Penalty", hi: "दंड" },
}

export type HeadAmounts = Partial<Record<TaxHead, number>>

export type YearDemand = {
  assessmentYearId: string
  heads: HeadAmounts
}

export type LedgerAllocation = {
  head: TaxHead
  assessmentYearId: string
  amount: number
}

export type LedgerPayment = {
  id: string
  amount: number
  status: string
  assessmentYearId: string | null
  createdAt?: Date | string
  allocations?: LedgerAllocation[]
}

export type HeadBalance = {
  head: TaxHead
  demand: number
  paid: number
  outstanding: number
}

export type YearBalance = {
  assessmentYearId: string
  heads: HeadBalance[]
  demand: number
  paid: number
  outstanding: number
}

export type TaxLedger = {
  years: YearBalance[]
  totalDemand: number
  totalPaid: number
  totalOutstanding: number
  /** Successful money that could not be applied to any demand. */
  credit: number
  /** Payment ids excluded from balances because they need manual review. */
  needsReview: string[]
}

const toPaise = (n: number | null | undefined): number => {
  const v = Number(n ?? 0)
  if (!Number.isFinite(v)) return 0
  return Math.round(v * 100)
}
const toRupees = (p: number): number => p / 100

export function isTaxHead(value: unknown): value is TaxHead {
  return typeof value === "string" && (TAX_HEADS as readonly string[]).includes(value)
}

export function computeTaxLedger(demands: YearDemand[], payments: LedgerPayment[]): TaxLedger {
  // remaining[year][head] in paise
  const demandP = new Map<string, Map<TaxHead, number>>()
  const paidP = new Map<string, Map<TaxHead, number>>()
  for (const d of demands) {
    const m = new Map<TaxHead, number>()
    const p = new Map<TaxHead, number>()
    for (const head of TAX_HEADS) {
      m.set(head, Math.max(0, toPaise(d.heads[head])))
      p.set(head, 0)
    }
    demandP.set(d.assessmentYearId, m)
    paidP.set(d.assessmentYearId, p)
  }

  let creditP = 0
  const needsReview: string[] = []

  const apply = (yearId: string | null, head: TaxHead, amountP: number): number => {
    if (amountP <= 0) return 0
    const dem = yearId ? demandP.get(yearId) : undefined
    const paid = yearId ? paidP.get(yearId) : undefined
    if (!dem || !paid) return amountP
    const room = (dem.get(head) ?? 0) - (paid.get(head) ?? 0)
    const used = Math.max(0, Math.min(room, amountP))
    paid.set(head, (paid.get(head) ?? 0) + used)
    return amountP - used
  }

  const successful = payments
    .filter((p) => {
      if (p.status === "PARTIALLY_REFUNDED") {
        needsReview.push(p.id)
        return false
      }
      return p.status === "SUCCESS"
    })
    .sort((a, b) => new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime())

  // Pass 1: explicit allocations.
  const legacy: Array<{ payment: LedgerPayment; remainingP: number }> = []
  for (const payment of successful) {
    const totalP = toPaise(payment.amount)
    const allocs = (payment.allocations ?? []).filter((a) => isTaxHead(a.head))
    if (allocs.length === 0) {
      legacy.push({ payment, remainingP: totalP })
      continue
    }
    let allocatedP = 0
    for (const a of allocs) {
      const aP = Math.max(0, toPaise(a.amount))
      allocatedP += aP
      creditP += apply(a.assessmentYearId, a.head, aP)
    }
    // Any unallocated remainder of an allocated payment is applied like legacy money.
    if (totalP > allocatedP) legacy.push({ payment, remainingP: totalP - allocatedP })
    if (allocatedP > totalP) needsReview.push(payment.id)
  }

  // Pass 2: legacy (unallocated) money, oldest first, in LEGACY_HEAD_ORDER.
  for (const { payment, remainingP } of legacy) {
    let left = remainingP
    for (const head of LEGACY_HEAD_ORDER) {
      if (left <= 0) break
      left = apply(payment.assessmentYearId, head, left)
    }
    creditP += left
  }

  const years: YearBalance[] = demands.map((d) => {
    const dem = demandP.get(d.assessmentYearId)!
    const paid = paidP.get(d.assessmentYearId)!
    const heads = TAX_HEADS.map((head) => {
      const demand = dem.get(head) ?? 0
      const p = paid.get(head) ?? 0
      return { head, demand: toRupees(demand), paid: toRupees(p), outstanding: toRupees(demand - p) }
    })
    const demand = heads.reduce((s, h) => s + toPaise(h.demand), 0)
    const paidSum = heads.reduce((s, h) => s + toPaise(h.paid), 0)
    return {
      assessmentYearId: d.assessmentYearId,
      heads,
      demand: toRupees(demand),
      paid: toRupees(paidSum),
      outstanding: toRupees(demand - paidSum),
    }
  })

  const sum = (f: (y: YearBalance) => number) => toRupees(years.reduce((s, y) => s + toPaise(f(y)), 0))
  return {
    years,
    totalDemand: sum((y) => y.demand),
    totalPaid: sum((y) => y.paid),
    totalOutstanding: sum((y) => y.outstanding),
    credit: toRupees(creditP),
    needsReview: [...new Set(needsReview)],
  }
}

export class AllocationError extends Error {
  constructor(
    readonly code:
      | "INVALID_AMOUNT"
      | "UNKNOWN_HEAD"
      | "NOTHING_DUE"
      | "OVERPAYMENT"
      | "HEAD_OVERPAYMENT"
      | "AMOUNT_MISMATCH",
    message: string
  ) {
    super(message)
  }
}

/**
 * Turn a collection request into per-head allocations for one assessment year.
 * - `heads` given: pay exactly those heads (e.g. only property tax). Each must
 *   be > 0 and ≤ that head's outstanding; `amount`, if also given, must equal the sum.
 * - only `amount`: applied to outstanding heads in LEGACY_HEAD_ORDER; may be a
 *   partial payment but never more than the total outstanding.
 * - neither: pay the full outstanding.
 */
export function planPaymentAllocation(
  year: YearBalance,
  request: { amount?: number | null; heads?: Record<string, number | null | undefined> | null }
): { allocations: LedgerAllocation[]; amount: number } {
  const outstanding = new Map(year.heads.map((h) => [h.head, toPaise(h.outstanding)]))
  const totalOutstandingP = [...outstanding.values()].reduce((a, b) => a + b, 0)
  if (totalOutstandingP <= 0) {
    throw new AllocationError("NOTHING_DUE", "Nothing is outstanding for this assessment year.")
  }

  const allocations: LedgerAllocation[] = []
  const headEntries = Object.entries(request.heads ?? {}).filter(([, v]) => v != null && Number(v) !== 0)

  if (headEntries.length > 0) {
    let sumP = 0
    for (const [head, value] of headEntries) {
      if (!isTaxHead(head)) throw new AllocationError("UNKNOWN_HEAD", `Unknown tax head: ${head}`)
      const p = toPaise(value)
      if (p <= 0) throw new AllocationError("INVALID_AMOUNT", `Amount for ${head} must be greater than zero.`)
      const room = outstanding.get(head) ?? 0
      if (p > room) {
        throw new AllocationError(
          "HEAD_OVERPAYMENT",
          `${TAX_HEAD_LABELS[head].en}: ₹${toRupees(p)} is more than the outstanding ₹${toRupees(room)}.`
        )
      }
      sumP += p
      allocations.push({ head, assessmentYearId: year.assessmentYearId, amount: toRupees(p) })
    }
    if (request.amount != null && toPaise(request.amount) !== sumP) {
      throw new AllocationError(
        "AMOUNT_MISMATCH",
        `Amount ₹${request.amount} does not equal the head total ₹${toRupees(sumP)}.`
      )
    }
    return { allocations, amount: toRupees(sumP) }
  }

  const wantP = request.amount == null ? totalOutstandingP : toPaise(request.amount)
  if (wantP <= 0) throw new AllocationError("INVALID_AMOUNT", "Amount must be greater than zero.")
  if (wantP > totalOutstandingP) {
    throw new AllocationError(
      "OVERPAYMENT",
      `₹${toRupees(wantP)} is more than the total outstanding ₹${toRupees(totalOutstandingP)}.`
    )
  }
  let left = wantP
  for (const head of LEGACY_HEAD_ORDER) {
    if (left <= 0) break
    const use = Math.min(left, outstanding.get(head) ?? 0)
    if (use > 0) {
      allocations.push({ head, assessmentYearId: year.assessmentYearId, amount: toRupees(use) })
      left -= use
    }
  }
  return { allocations, amount: toRupees(wantP) }
}

/** Demand heads from the dues calculator's tax summary. */
export function demandHeadsFromTax(tax: {
  propertyTax: number
  waterTax: number
  drainageTax: number
  penalty: number
}): HeadAmounts {
  return {
    PROPERTY_TAX: tax.propertyTax,
    WATER_TAX: tax.waterTax,
    DRAINAGE_TAX: tax.drainageTax,
    PENALTY: tax.penalty,
  }
}
