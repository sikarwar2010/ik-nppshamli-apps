# Survey workbook reconciliation — 2026-12-10

Scope: the three workbooks in `survey-data-district-SHA-wards.zip` (ULB 800645), imported into an
**isolated test database** (PostgreSQL 16, created for this run and holding nothing else). No
production or shared database was touched. Personal data is not reproduced here: only counts, column
names and masked Property Ids.

Tools: `dist/cli/import-shamli-workbook.js` (import), `dist/cli/reconcile-shamli-workbook.js`
(Excel ↔ database ↔ Excel export, an independent rule per column), and
`apps/api/scripts/reconcile-api-layer.mjs` (database ↔ `GET /api/v1/surveys/:id` over HTTP with a
logged-in staff session — the payload the portal renders).

## Source totals

| Workbook | Survey rows | Image rows | Survey columns | Image columns | Preset |
|---|---:|---:|---:|---:|---|
| 0-Zero-Ward.xlsx | 3 | 2 | 40 | 8 | shamli-v4-40 |
| 3-Lajpat-Rai.xlsx | 198 | 250 | 40 | 8 | shamli-v4-40 |
| 5-Sugar-Mill.xlsx | 66 | 92 | 40 | 8 | shamli-v4-40 |
| **Total** | **267** | **344** | | | |

## Import 1 — database seeded with the 25 official Shamli wards

| Workbook | Created | Updated | Unchanged | Rejected | Images created | Images rejected |
|---|---:|---:|---:|---:|---:|---:|
| 0-Zero-Ward | 0 | 0 | 0 | **3** (`WARD_NOT_FOUND`) | 0 | **2** (`IMAGE_SURVEY_NOT_IMPORTED`) |
| 3-Lajpat-Rai | 198 | 0 | 0 | 0 | 250 | 0 |
| 5-Sugar-Mill | 66 | 0 | 0 | 0 | 92 | 0 |
| **Total** | **264** | 0 | 0 | **3** | **342** | **2** |

**Reason for the 3 + 2 rejections:** the rows say `Ward Name = 0 - Zero Ward`. Shamli's seeded ward
list is wards 1–25; there is no ward 0, and the importer never invents wards. Whether "Zero Ward"
(apparently the survey app's holding bucket for unassigned properties) should exist is a decision for
the municipality — see *Open decisions*.

Warnings (imported, flagged): `NON_GIS_PROPERTY_ID` — 29 rows in Lajpat Rai, 5 in Sugar Mill, 2 in
Zero Ward have ids like `117`, `150/1` or `TEMP-MOBILE-…` instead of the GIS format. They are kept
unchanged.

Duplicate candidates (different Property Ids on the same parcel/unit, imported as separate records,
listed for office review): Lajpat Rai 5 pairs, Sugar Mill 1 pair. Example (masked):
`800645-…000-R` and `117` share parcel/unit `00116/000`.

## Import 2 — same three files again (idempotency)

| Workbook | Created | Updated | Unchanged | Images created | Images unchanged |
|---|---:|---:|---:|---:|---:|
| 3-Lajpat-Rai | 0 | 0 | 198 | 0 | 250 |
| 5-Sugar-Mill | 0 | 0 | 66 | 0 | 92 |
| 0-Zero-Ward | 0 (still rejected) | 0 | 0 | 0 | 0 |

Database after both runs: 264 surveys, 264 distinct Property Ids, 418 floor rows, 342 image rows,
342 distinct image URLs, **0 payments** (none created or modified). No duplicates.

## Zero Ward provisioned (test database only)

To show that the three rejected rows are only blocked by the missing ward, a ward 0 was added **to
the test database only** and the file imported twice: 3 created then 3 unchanged, 2 images created
then 2 unchanged. Totals: **267 surveys, 267 distinct Property Ids, 344 image rows.**

## Field-level comparison

| Layer pair | Workbook(s) | Comparisons | Mismatches |
|---|---|---:|---:|
| Excel → database (40 survey columns) | Lajpat Rai | 7,920 | 0 |
| Excel → database (40 survey columns) | Sugar Mill | 2,640 | 0 |
| Excel → database (40 survey columns) | Zero Ward (ward provisioned) | 120 | 0 |
| Excel → database (8 image columns) | all three | 2,000 + 736 + 16 | 0 |
| Database → Excel export → source (cell by cell) | all three | every cell | 0 |
| Database → API (`GET /api/v1/surveys/:id`, 39 fields + ward + attachments) | wards 3, 5 | 10,296 fields, 342 attachments | 0 |
| Database → API | ward 0 (provisioned) | 117 fields, 2 attachments | 0 |

Every column of both sheets was compared per row, including Property Id, owner fields, ward,
Sector Number, parcel/unit, assessment year, classification, areas, water connection, municipal
services, coordinates and image associations.

The first API run reported 228 `surveyedAt` differences. Cause: the comparison script parsed the
database's UTC timestamps in the host's IST time zone. The API itself was correct. Fixed in the
script, and the re-run matched.

## Portal display

The portal's property page renders the API payload above. All 40 columns have a field on the page
(SN is kept for audit only). **Sector Number was missing from the page and has been added.** The page
was checked by reading the code, not in a browser.

## Images

| Status | Count |
|---|---:|
| Image references in source | 344 |
| Linked to a property (Zero Ward provisioned) | 344 |
| Downloaded to object storage | **0, not attempted** |
| `PENDING_MIGRATION` | 344 |

All image URLs are on one host. This run used local storage, and the session's network allowlist
does not reach that host, so no file was downloaded. Migration runs in an environment with MinIO and
`IMAGE_MIGRATION_ALLOWED_HOSTS` set to that host (`docs/storage/minio.md`). Re-run the reconcile CLI
without `--skip-object-hash` afterwards to verify every object.

## Regression coverage in CI

Synthetic copies of the three workbooks (same sheets, headers, row counts, ids and cell types;
names, mobiles, addresses, coordinates and URLs replaced) are in
`fixtures/survey/synthetic/shamli-v4-40/`. The parser suite (47 tests) and the database suite
(10 tests: preview writes nothing, import, idempotency, v3 never erases Sector Number, field-level
UPDATE audit, cross-ward protection, SKIP/CREATE, payments untouched, structural rejection) pass on
both the real and the synthetic files.

## Open decisions

1. **Zero Ward**: create ward 0 in production (Settings), or reassign those 3 properties in the
   survey app and re-export. Until then they are rejected, not lost.
2. **Duplicate candidates** (6 pairs): office review whether each pair is one property or two.
3. **Image migration**: run in staging/production with MinIO, then reconcile with object hashes.
