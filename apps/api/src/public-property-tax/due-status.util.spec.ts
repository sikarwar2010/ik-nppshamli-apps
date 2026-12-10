import { dueStatusFromLedger } from "./due-status.util"

describe("dueStatusFromLedger", () => {
  it("is NO_DUE only when the whole demand is settled", () => {
    expect(
      dueStatusFromLedger({ totalDemand: 4200, totalOutstanding: 0 })
    ).toBe("NO_DUE")
  })

  it("stays DUE after a partial or single-head payment", () => {
    expect(
      dueStatusFromLedger({ totalDemand: 4200, totalOutstanding: 1800 })
    ).toBe("DUE")
    expect(
      dueStatusFromLedger({ totalDemand: 4200, totalOutstanding: 4199 })
    ).toBe("DUE")
  })

  it("is DUE when no demand could be computed (rates missing or zero)", () => {
    expect(dueStatusFromLedger({ totalDemand: 0, totalOutstanding: 0 })).toBe(
      "DUE"
    )
  })
})
