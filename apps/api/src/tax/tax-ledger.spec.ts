import {
  AllocationError,
  computeTaxLedger,
  planPaymentAllocation,
  type LedgerPayment,
  type YearDemand,
} from "./tax-ledger"

const Y = "ay-2026-27"
const PREV = "ay-2025-26"
const demand: YearDemand[] = [{ assessmentYearId: Y, heads: { PROPERTY_TAX: 2400, WATER_TAX: 1800 } }]

const pay = (p: Partial<LedgerPayment> & { amount: number }): LedgerPayment => ({
  id: p.id ?? `p${Math.random()}`,
  status: "SUCCESS",
  assessmentYearId: Y,
  ...p,
})

const head = (l: ReturnType<typeof computeTaxLedger>, h: string, year = Y) =>
  l.years.find((y) => y.assessmentYearId === year)!.heads.find((x) => x.head === h)!

describe("tax ledger", () => {
  it("₹2,400 paid to property tax leaves ₹1,800 water tax outstanding", () => {
    const l = computeTaxLedger(demand, [
      pay({ amount: 2400, allocations: [{ head: "PROPERTY_TAX", assessmentYearId: Y, amount: 2400 }] }),
    ])
    expect(head(l, "PROPERTY_TAX")).toMatchObject({ demand: 2400, paid: 2400, outstanding: 0 })
    expect(head(l, "WATER_TAX")).toMatchObject({ demand: 1800, paid: 0, outstanding: 1800 })
    expect(l.totalOutstanding).toBe(1800)
    expect(l.credit).toBe(0)
  })

  it("water tax payment never reduces property tax", () => {
    const l = computeTaxLedger(demand, [
      pay({ amount: 1800, allocations: [{ head: "WATER_TAX", assessmentYearId: Y, amount: 1800 }] }),
    ])
    expect(head(l, "PROPERTY_TAX").outstanding).toBe(2400)
    expect(head(l, "WATER_TAX").outstanding).toBe(0)
  })

  it("combined payment clears both heads", () => {
    const l = computeTaxLedger(demand, [
      pay({
        amount: 4200,
        allocations: [
          { head: "PROPERTY_TAX", assessmentYearId: Y, amount: 2400 },
          { head: "WATER_TAX", assessmentYearId: Y, amount: 1800 },
        ],
      }),
    ])
    expect(l.totalOutstanding).toBe(0)
    expect(l.totalPaid).toBe(4200)
  })

  it("supports partial payments and multiple instalments", () => {
    const l = computeTaxLedger(demand, [
      pay({ amount: 1000, createdAt: "2026-04-01", allocations: [{ head: "PROPERTY_TAX", assessmentYearId: Y, amount: 1000 }] }),
      pay({ amount: 1400, createdAt: "2026-05-01", allocations: [{ head: "PROPERTY_TAX", assessmentYearId: Y, amount: 1400 }] }),
      pay({ amount: 500.5, createdAt: "2026-06-01", allocations: [{ head: "WATER_TAX", assessmentYearId: Y, amount: 500.5 }] }),
    ])
    expect(head(l, "PROPERTY_TAX").outstanding).toBe(0)
    expect(head(l, "WATER_TAX").outstanding).toBe(1299.5)
    expect(l.totalOutstanding).toBe(1299.5)
  })

  it("ignores payments that did not succeed", () => {
    const l = computeTaxLedger(demand, [
      pay({ amount: 4200, status: "INITIATED" }),
      pay({ amount: 4200, status: "PENDING" }),
      pay({ amount: 4200, status: "FAILED" }),
      pay({ amount: 4200, status: "CANCELLED" }),
      pay({ amount: 4200, status: "REFUNDED" }),
    ])
    expect(l.totalPaid).toBe(0)
    expect(l.totalOutstanding).toBe(4200)
  })

  it("applies a legacy (unallocated) payment in head order to its own year only", () => {
    const l = computeTaxLedger(
      [...demand, { assessmentYearId: PREV, heads: { PROPERTY_TAX: 100 } }],
      [pay({ amount: 3000 })]
    )
    expect(head(l, "PROPERTY_TAX").outstanding).toBe(0)
    expect(head(l, "WATER_TAX").outstanding).toBe(1200)
    expect(head(l, "PROPERTY_TAX", PREV).outstanding).toBe(100)
  })

  it("a ₹1 legacy payment is a ₹1 payment, not a full settlement", () => {
    const l = computeTaxLedger(demand, [pay({ amount: 1 })])
    expect(l.totalOutstanding).toBe(4199)
  })

  it("explicit allocations take precedence over older legacy money", () => {
    const l = computeTaxLedger(demand, [
      pay({ amount: 2400, createdAt: "2026-04-01" }),
      pay({ amount: 1800, createdAt: "2026-05-01", allocations: [{ head: "WATER_TAX", assessmentYearId: Y, amount: 1800 }] }),
    ])
    expect(l.totalOutstanding).toBe(0)
    expect(l.credit).toBe(0)
  })

  it("reports overpayment as credit, never a negative balance or another head", () => {
    const l = computeTaxLedger(demand, [
      pay({ amount: 3000, allocations: [{ head: "PROPERTY_TAX", assessmentYearId: Y, amount: 3000 }] }),
    ])
    expect(head(l, "PROPERTY_TAX").outstanding).toBe(0)
    expect(head(l, "WATER_TAX").outstanding).toBe(1800)
    expect(l.credit).toBe(600)
  })

  it("legacy payment for a year without demand becomes credit", () => {
    const l = computeTaxLedger(demand, [pay({ amount: 50, assessmentYearId: "other" })])
    expect(l.credit).toBe(50)
    expect(l.totalOutstanding).toBe(4200)
  })

  it("flags partially refunded payments for review instead of guessing", () => {
    const l = computeTaxLedger(demand, [pay({ id: "pr", amount: 4200, status: "PARTIALLY_REFUNDED" })])
    expect(l.needsReview).toEqual(["pr"])
    expect(l.totalOutstanding).toBe(4200)
  })

  it("is exact with paise (no floating-point drift)", () => {
    const l = computeTaxLedger(
      [{ assessmentYearId: Y, heads: { PROPERTY_TAX: 0.3, WATER_TAX: 0.1 } }],
      [pay({ amount: 0.1, allocations: [{ head: "PROPERTY_TAX", assessmentYearId: Y, amount: 0.1 }] }), pay({ amount: 0.2, allocations: [{ head: "PROPERTY_TAX", assessmentYearId: Y, amount: 0.2 }] })]
    )
    expect(head(l, "PROPERTY_TAX").outstanding).toBe(0)
    expect(l.totalOutstanding).toBe(0.1)
  })
})

describe("planPaymentAllocation", () => {
  const year = computeTaxLedger(demand, []).years[0]!

  it("pays only the selected head", () => {
    expect(planPaymentAllocation(year, { heads: { PROPERTY_TAX: 2400 } })).toEqual({
      amount: 2400,
      allocations: [{ head: "PROPERTY_TAX", assessmentYearId: Y, amount: 2400 }],
    })
  })

  it("defaults to the full outstanding across heads", () => {
    const plan = planPaymentAllocation(year, {})
    expect(plan.amount).toBe(4200)
    expect(plan.allocations.map((a) => [a.head, a.amount])).toEqual([
      ["PROPERTY_TAX", 2400],
      ["WATER_TAX", 1800],
    ])
  })

  it("splits a partial amount in head order", () => {
    const plan = planPaymentAllocation(year, { amount: 3000 })
    expect(plan.allocations.map((a) => [a.head, a.amount])).toEqual([
      ["PROPERTY_TAX", 2400],
      ["WATER_TAX", 600],
    ])
  })

  it.each([
    [{ amount: 5000 }, "OVERPAYMENT"],
    [{ amount: 0 }, "INVALID_AMOUNT"],
    [{ amount: -5 }, "INVALID_AMOUNT"],
    [{ heads: { WATER_TAX: 1801 } }, "HEAD_OVERPAYMENT"],
    [{ heads: { PROPERTY_TAX: -1 } }, "INVALID_AMOUNT"],
    [{ heads: { HOUSE_TAX: 10 } }, "UNKNOWN_HEAD"],
    [{ heads: { PROPERTY_TAX: 100 }, amount: 200 }, "AMOUNT_MISMATCH"],
  ])("rejects %j with %s", (req, code) => {
    expect(() => planPaymentAllocation(year, req)).toThrow(AllocationError)
    try {
      planPaymentAllocation(year, req)
    } catch (e) {
      expect((e as AllocationError).code).toBe(code)
    }
  })

  it("refuses to collect when nothing is due", () => {
    const paid = computeTaxLedger(demand, [pay({ amount: 4200 })]).years[0]!
    expect(() => planPaymentAllocation(paid, {})).toThrow(/Nothing is outstanding/)
  })
})
