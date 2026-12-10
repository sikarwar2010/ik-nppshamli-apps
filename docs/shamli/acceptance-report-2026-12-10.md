# Acceptance report — 2026-12-10

Repository: `sikarwar2010/ik-nppshamli-apps` (ULB 800645, `SITE_ID=shamli`). Identity confirmed
before any change. NPP Dhanaura was not touched. Nothing was committed, pushed or deployed.

Verification environment: an isolated copy of the repository with PostgreSQL 16 and Redis created for
this run (no production or shared data). Prisma's schema engine could not be downloaded (network
allowlist), so migrations were applied with `psql` from the migration files, and the CI **drift
check was not run locally**.

Status key: **PASS** verified here · **FAIL** verified broken · **BLOCKED** needs access/decision ·
**NOT TESTED** not exercised.

## Data integration

| Requirement | Status | Evidence |
| --- | --- | --- |
| All 40 survey + 8 image columns accounted for | PASS | [field-mapping.md](field-mapping.md) |
| 267 rows / 344 image references reconciled field by field (Excel ↔ DB ↔ API ↔ export) | PASS (264 + 342 with official wards; 267 + 344 with ward 0 provisioned) | [reconciliation-2026-12-10.md](reconciliation-2026-12-10.md) |
| Re-import creates no duplicates | PASS | second run: 0 created, 264 unchanged, 342 images unchanged |
| Older 39-column file never erases Sector Number | PASS | DB suite |
| Survey imports never touch payments | PASS | DB suite |
| Sector Number visible in the portal | PASS (code; screenshot) | added to the property page |
| Zero Ward (3 rows) | BLOCKED — decision | ward 0 is not an official ward; importer rejects, never invents |
| Image download to object storage (344) | BLOCKED — network | 0 downloaded; all `PENDING_MIGRATION`; run in staging with MinIO |
| Raw workbooks out of Git / Docker / CI | PASS (new files) · **FAIL (history)** | real Chhata workbooks `fixtures/survey/Ward *.xlsx` are tracked in Git; see blockers |

## Financial

| Requirement | Status | Evidence |
| --- | --- | --- |
| Separate property / water / drainage / penalty ledgers | PASS | `tax-ledger.spec.ts` (23), DB suite (7) |
| ₹2,400 property + ₹1,800 water example | PASS | unit + DB + HTTP |
| Partial payments, instalments, overpayment refusal, concurrent counters | PASS | DB suite |
| Citizen balance updates after offline/online success | PASS | DB suite (online simulated by status change; no gateway) |
| Consumer + office receipt copies | PASS | `offline-receipt.test.ts` |
| Duplicate callback / receipt protection | PASS (existing) | `payments.idempotency.spec.ts` |
| Arrears carry-forward across financial years | BLOCKED — decision | needs a per-year demand register |
| Live Atom gateway | NOT TESTED | sandbox only, by design |

## Application

| Requirement | Status | Evidence |
| --- | --- | --- |
| Website redesign (design system, header, utility bar, nav, hero, quick services, footer, accessibility statement, site map) | PASS | screenshots 360–1920 px, no horizontal overflow |
| Portal palette / typography / sign-in | PASS (partial redesign) | tokens re-skin all modules; layout of individual modules not rebuilt |
| Hindi/English switch, site search | NOT DONE | the site is bilingual inline; a switch needs translated content |
| Privacy policy, terms of use | BLOCKED — content | need municipality-approved text |
| Leadership, notices, tenders, gallery, maps | BLOCKED — content | config deliberately empty until verified (never fabricated) |
| Portal never indexed | PASS | `X-Robots-Tag`, robots.txt, metadata |
| Self-hosted fonts (no Google requests) | PASS | builds offline |
| Lighthouse scores | NOT TESTED | no Lighthouse run in this environment |
| Formal WCAG audit | NOT TESTED | palette contrast measured; no audit/certification |

## Pipeline and operations

| Requirement | Status | Evidence |
| --- | --- | --- |
| CI: format, typecheck, lint, unit, DB, import regression (synthetic), e2e, audit, secrets, PII guard, image scan | PASS (locally run parts) · NOT TESTED on GitHub | `actionlint` clean; suites green locally |
| Deploy: CI-gated, tag-only, immutable images, release = head of main, concurrency, health, smoke | PASS (static) · NOT TESTED live | needs GitHub secrets / Dokploy |
| Branch protection, environments, secret scanning | BLOCKED — admin | steps in docs/operations/ci-cd.md |
| Docker image builds | NOT TESTED here | no Docker daemon; CI builds and scans them |

## Test results (local)

API unit 327 passed (4 skipped) · API integration 31 · DB regression 17 · portal 36 · Playwright 5 ·
web and portal production builds OK · API/web/portal typecheck clean · API lint clean.

## Security fixes in this round

- Removed a leftover debug call that sent property data to `http://127.0.0.1:7787` on every dues view.
- Placeholder e-mail sent to the gateway used another municipality's domain (`citizen.chhata.in`); now
  ULB-specific and configurable.
- Receipt address fallback printed "Nagar Panchayat Chhata".
- Partial payment marked a property fully paid (above).

## Remaining blockers (owner action)

1. Untrack the real survey workbooks and decide on history cleanup — CI's personal-data guard fails
   until then: `git rm --cached "fixtures/survey/Ward *.xlsx" "fixtures/survey/ward 11.xlsx"`.
   Purging them from history (`git filter-repo`) rewrites history and needs everyone to re-clone.
2. Allow `binaries.prisma.sh` for future local verification sessions, or rely on CI's drift check.
3. Decide Zero Ward; review the 6 duplicate-candidate pairs.
4. Run image migration in staging with MinIO; re-run reconcile with object hashes.
5. GitHub admin settings and Dokploy auto-deploy off (ci-cd.md).
6. Approved content: leadership, notices, privacy, terms, office hours, photographs.
