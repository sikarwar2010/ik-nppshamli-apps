# Tax collection — separate ledgers per tax head

Code: `apps/api/src/tax/tax-ledger.ts` (pure, paise-exact), `apps/api/src/tax/survey-ledger.ts`
(database), migration `20261210120000_payment_allocation`.

## What changed and why

Before: a property counted as **paid for the year as soon as any SUCCESS payment existed**. A ₹1
counter receipt marked the property "No Due" on the public website and blocked further online
payment. There was no split between property, water, drainage tax and penalty.

Now every payment carries `PaymentAllocation` rows: which head (`PROPERTY_TAX`, `WATER_TAX`,
`DRAINAGE_TAX`, `PENALTY`) and assessment year it settles, and how much.

| Rule | Behaviour |
| --- | --- |
| Separate heads | Paying ₹2,400 property tax on a ₹2,400 + ₹1,800 demand leaves property ₹0, water ₹1,800, total ₹1,800. Water never becomes property tax. |
| Only SUCCESS counts | INITIATED / PENDING / FAILED / CANCELLED / REFUNDED never reduce a balance; allocations stored at checkout become effective when the gateway confirms. |
| Partial payments, instalments | Allowed; balances add up exactly (integer paise). |
| Overpayment | Refused at the counter (`OVERPAYMENT`, `HEAD_OVERPAYMENT`). Any surplus is reported as `credit`, never a negative balance or another head. |
| Concurrency | Counter collection locks the property row; two counters cannot collect the same balance. |
| Legacy payments (no allocation rows) | Applied to their own year in head order property → water → drainage → penalty. |
| Partially refunded | Excluded from balances and listed in `needsReview` for the office to allocate. |
| "Paid for the year" | Only when every head is fully settled. |

Where it appears: citizen dues (`ledger` block, "Balance outstanding", paid/outstanding per head),
citizen pay page (choose all taxes, property only or water only; `/propertytax?tax=water`), online
and offline receipts ("Settled towards"), the counter screen (balance table and "Collect towards"),
search status (DUE until fully settled). Offline receipts print a **consumer copy and an office copy**.

## Not yet implemented (needs a business decision)

- **Arrears / financial-year carry-forward across years.** The ledger handles multiple years, but the
  system has no demand register saying which past years a property owes (a property first surveyed in
  2026 must not owe 2023 automatically). Until demands are published per year, balances cover the
  current published assessment year only.
- **Demand notices** still show the annual demand (correct for a notice), not the remaining balance.
