import type { PublicPropertyTaxDues } from "@workspace/types"
import { site } from "@/lib/site"

export function formatHouseTaxMoney(n: number): string {
  return n.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function buildHouseTaxAddress(dues: PublicPropertyTaxDues): string {
  const parts = [
    dues.houseNo,
    dues.streetName,
    dues.locality,
    dues.colony,
    dues.city ?? site.identity.nameEn,
    dues.pincode,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(", ") : "—"
}

/** Amount still to pay this year (per-head ledger; falls back to the demand). */
export function houseTaxOutstanding(dues: PublicPropertyTaxDues): number {
  return dues.ledger?.totalOutstanding ?? dues.tax.totalDemand
}

export function isHouseTaxPayable(dues: PublicPropertyTaxDues): boolean {
  return !dues.paidForAssessmentYear && houseTaxOutstanding(dues) > 0
}
