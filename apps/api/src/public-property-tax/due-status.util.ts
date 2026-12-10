/**
 * Search-result due status. NO_DUE only when the current assessment year's
 * demand is fully settled across every tax head (see tax/tax-ledger.ts); a
 * partial or single-head payment leaves the property DUE.
 */
export type PublicPropertyTaxDueStatus = "DUE" | "NO_DUE"

export function dueStatusFromLedger(ledger: {
  totalDemand: number
  totalOutstanding: number
}): PublicPropertyTaxDueStatus {
  return ledger.totalDemand > 0 && ledger.totalOutstanding <= 0
    ? "NO_DUE"
    : "DUE"
}
