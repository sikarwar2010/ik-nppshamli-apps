# Shamli survey workbook — field mapping (all 48 source columns)

Source: `survey-data-district-SHA-wards.zip` → `800645/{0-Zero-Ward,3-Lajpat-Rai,5-Sugar-Mill}.xlsx`.
Each workbook has **Survey Data** (40 columns, preset `shamli-v4-40`; 39 in the older `shamli-v3-39`)
and **Parcel Images** (8 columns). Every column is accounted for below; nothing is dropped.

How a value travels: **Excel cell → parser rule** (`apps/api/src/imports/shamli-workbook.ts`) →
**database** (`apps/api/prisma/schema.prisma`, model `Survey` → table `survey`, `SurveyAttachment`
→ `survey_attachment`) → **API** (`GET /api/v1/surveys/:id` → `data.<field>`, the payload the portal
renders) → **portal** (`apps/portal/app/(app)/surveys/[id]/page.tsx`) → **Excel export**
(`POST /api/v1/exports/surveys`, `apps/api/src/imports/shamli-excel-export.ts`, same header text).

Uploads are multipart files (`POST /api/v1/imports/upload` → `GET /api/v1/imports/:id/preview` → `POST /api/v1/imports/:id/start`),
not JSON, so per-row validation is the parser's rule table rather than a class-validator DTO. The
response contract for the row data is the survey payload of `GET /api/v1/surveys/:id`.

Common rules (all columns):

- Columns are matched by **header text** (exact → case/space-insensitive NFC → short alias list),
  never by position. Missing, duplicate and unknown headers stop the upload before any write.
- **Empty cell or exact `N/A` = no value.** Otherwise text is stored verbatim (no trimming, re-casing
  or spelling fixes), Hindi and English alike.
- A blank cell in an *update* never erases a stored value unless the strategy explicitly clears it;
  a 39-column file never touches `sectorNumber`.
- Every original cell is also kept verbatim in `survey.sourceExtras.source.values` with
  `sourceRowNumber`, so the raw row can always be reproduced.

## Survey Data (40 columns)

| # | Excel column | Validation / transformation | DB field (`survey`) | API field | Portal label | Export column |
|---:|---|---|---|---|---|---|
| 1 | SN | text, kept for audit | `sourceExtras.source.sn` | `sourceExtras` | — (audit only) | SN (from `sourceExtras`) |
| 2 | Status | must be Submitted / In Progress / Draft (`STATUS_UNKNOWN` otherwise); raw kept | `sourceStatus`; mapped `status` (Submitted→ACTIVE, others→DRAFT) | `sourceStatus`, `status` | Survey Status (source) | Status (`sourceStatus`) |
| 3 | Surveyor Name | text | `surveyorName` | `surveyorName` | Surveyor Name | Surveyor Name |
| 4 | Assessment Year | text (`Ay 2026 2027`) | `assessmentYear` | `assessmentYear` | Assessment Year | Assessment Year |
| 5 | Property Id | required; exact text (leading zeros kept); ULB/ward segments checked (`ID_ULB_MISMATCH`, `ID_WARD_MISMATCH`); non-GIS ids warned (`NON_GIS_PROPERTY_ID`); duplicates in file rejected (`DUPLICATE_PROPERTY_ID`) | `surveyId` (unique) | `surveyId` | Property Id / Property ID | Property Id |
| 6 | Date of Survey | Excel serial or `dd-mm-yyyy`; invalid → `INVALID_DATE`; stored as the same UTC instant | `surveyedAt` | `surveyedAt` (ISO) | Date of Survey | Date of Survey (date cell) |
| 7 | Owner Name | text (PII) | `ownerName` | `ownerName` (masked without `survey:pii:read`) | Owner Name | Owner Name |
| 8 | Owner Father Name | text (PII) | `ownerFatherName` | `ownerFatherName` (masked) | Owner Father Name | Owner Father Name |
| 9 | Mobile No | exact text (`0000000000` kept) (PII) | `mobile` | `mobile` (masked) | Mobile No | Mobile No |
| 10 | Ward Name | number before ` - ` must exist as a ward (`WARD_NOT_FOUND`) and equal the Property Id ward | `wardId` → `ward` | `ward.number`, `ward.name` | Ward Name | Ward Name (`<n> - <name>`) |
| 11 | Sector Number *(v4 only)* | exact text | `sectorNumber` (migration `20261210000000_survey_sector_number`) | `sectorNumber` | Sector Number | Sector Number |
| 12 | Is Slum | Yes/No; N/A → false (column default) | `isSlum` | `isSlum` | Is Slum | Is Slum |
| 13 | Parcel No | exact text (`00001`) | `parcelNo` | `parcelNo` | Parcel No | Parcel No |
| 14 | Unit No | exact text (`001`, `000`) | `propertyNo` | `propertyNo` | Unit / Property No | Unit No |
| 15 | old property Number | exact text | `oldPropertyNo` | `oldPropertyNo` | Old Property Number | old property Number |
| 16 | Constructed Date | text | `constructedDate` | `constructedDate` | Constructed Date | Constructed Date |
| 17 | Respondent Name | text (PII) | `respondentName` | `respondentName` | Respondent Name | Respondent Name |
| 18 | Respondent Relationship | text | `respondentRelationship` | `respondentRelationship` | Respondent Relationship | Respondent Relationship |
| 19 | City | text | `city` | `city` | City | City |
| 20 | Pincode | exact text | `pincode` | `pincode` | Pincode | Pincode |
| 21 | House No | exact text (`00`) | `houseNo` | `houseNo` | House No | House No |
| 22 | Locality | text | `locality` | `locality` | Locality | Locality |
| 23 | Colony | text | `colony` | `colony` | Colony | Colony |
| 24 | Tax Rate Zone | text; mapped to a rate zone for tax calculation | `taxRateZone` | `taxRateZone` | Tax Rate Zone | Tax Rate Zone |
| 25 | Property Ownership | text | `propertyOwnership` | `propertyOwnership` | Property Ownership | Property Ownership |
| 26 | Property Type | text | `propertyType` | `propertyType` | Property Type | Property Type |
| 27 | Property Uses | text | `propertyUse` | `propertyUse` | Property Use | Property Uses |
| 28 | Situation | text | `situation` | `situation` | Situation | Situation |
| 29 | Road Type | text | `roadType` | `roadType` | Road Type | Road Type |
| 30 | Floors | multiline text kept exactly; parsed into floor rows (`FLOOR_UNPARSED` warning if not) | `floorsRaw` + `survey_floor` rows | `floorsRaw`, `floors[]` | Floors table | Floors (`floorsRaw`) |
| 31 | Plot Area SqFt | decimal ≤ 4 places, ≥ 0 (`INVALID_NUMBER`); never rounded | `plotAreaSqFt` Decimal(14,4) | `plotAreaSqFt` | Plot Area SqFt | Plot Area SqFt |
| 32 | Plinth Area SqFt | as above | `plinthAreaSqFt` | `plinthAreaSqFt` | Plinth Area SqFt | Plinth Area SqFt |
| 33 | Total Built Up Area SqFt | as above | `totalBuiltUpAreaSqFt` | `totalBuiltUpAreaSqFt` | Total Built Up Area SqFt | Total Built Up Area SqFt |
| 34 | Is Municipal Water Supply | Yes/No/N/A → true/false/NULL (`INVALID_BOOLEAN`); alias `Is Muncipal Water Supply` | `hasMunicipalWaterSupply` | `hasMunicipalWaterSupply` | Is Municipal Water Supply | Is Municipal Water Supply |
| 35 | Total Water Connection | whole number ≥ 0 or NULL | `totalWaterConnections` | `totalWaterConnections` | Total Water Connection | Total Water Connection |
| 36 | Water Connection Id/Type | text | `waterConnectionIdType` | `waterConnectionIdType` | Water Connection Id/Type | Water Connection Id/Type |
| 37 | Toilet Type | text | `toiletType` | `toiletType` | Toilet Type | Toilet Type |
| 38 | Is Municipal Waste Service | Yes/No/N/A (`INVALID_BOOLEAN`) | `hasMunicipalWasteService` | `hasMunicipalWasteService` | Is Municipal Waste Service | Is Municipal Waste Service |
| 39 | Latitude | decimal −90…90 (`INVALID_COORDINATE`) | `latitude` Decimal(10,7) | `latitude` | Latitude | Latitude |
| 40 | Longitude | decimal −180…180 | `longitude` Decimal(10,7) | `longitude` | Longitude | Longitude |

## Parcel Images (8 columns)

| # | Excel column | Validation / transformation | DB field (`survey_attachment`) | API field (`data.attachments[]`) | Portal | Export |
|---:|---|---|---|---|---|---|
| 1 | Property ID | must match a survey in the file or DB (`IMAGE_PROPERTY_UNKNOWN`, `IMAGE_SURVEY_NOT_IMPORTED`) | `surveyId` (FK) | parent survey | Images panel on the property | Property ID |
| 2 | Ward Name | cross-checked with the survey ward | `sourceExtras` (verbatim row) | — | — | Ward Name |
| 3 | Ward Number | number, must equal the survey ward (`IMAGE_WARD_MISMATCH`, `WARD_UNRESOLVED`) | checked; verbatim in `sourceExtras` | — | — | Ward Number |
| 4 | Parcel No | must equal the survey parcel (blank ≡ N/A) (`IMAGE_PARCEL_MISMATCH`) | checked; verbatim | — | — | Parcel No |
| 5 | Unit No | must equal the survey unit (`IMAGE_UNIT_MISMATCH`) | checked; verbatim | — | — | Unit No |
| 6 | Image Type | required (`IMAGE_TYPE_MISSING`) | `imageType` | `imageType` | caption | Image Type |
| 7 | Image Name | jpg/jpeg/png/webp (`IMAGE_EXTENSION` warning) | `originalFileName` | `originalFileName` | file name | Image Name |
| 8 | Image URL | http(s) only (`IMAGE_URL_INVALID`); unique per survey (`DUPLICATE_IMAGE_URL`) | `sourceUrl`; `storageStatus` = `PENDING_MIGRATION` → `AVAILABLE`; `storageKey` | `sourceUrl`, signed `url` when `AVAILABLE` | thumbnail via signed URL | Image URL |

Images are copied into object storage by the API's migration worker (MinIO driver only), restricted to
`IMAGE_MIGRATION_ALLOWED_HOSTS`, with size/type checks (`docs/storage/minio.md`). Private survey photos
are served only through short-lived signed URLs to authorised staff.

## Columns the workbook does not have

`plotAreaSqMt`, `plinthAreaSqMt`, `totalBuiltUpAreaSqMt`, `streetName`, Aadhaar and other Chhata-only
columns stay NULL for Shamli rows. They are not computed or invented.

## Verified

The mapping above is enforced by `reconcile-shamli-workbook.js` (Excel ↔ DB ↔ export, one independent
rule per column) and `apps/api/scripts/reconcile-api-layer.mjs` (DB ↔ API). Results:
[reconciliation-2026-12-10.md](reconciliation-2026-12-10.md).
