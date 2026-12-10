#!/usr/bin/env node
/**
 * API-layer reconciliation: compares what the staff API returns for each
 * survey (GET /api/v1/surveys/:id, the payload the portal renders) with the
 * stored database row. Complements dist/cli/reconcile-shamli-workbook.js,
 * which covers Excel ↔ database ↔ Excel export.
 *
 *   DATABASE_URL=… node scripts/reconcile-api-layer.mjs \
 *     --api http://localhost:4000 --email <staff> --ward 3 [--out tmp/reports]
 *
 * The staff password is read from RECON_PASSWORD (never a CLI argument, so it
 * stays out of shell history). Read-only. Report values are masked; only
 * field names, counts and masked Property Ids are written.
 */
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import pg from "pg"

// Prisma stores DateTime as "timestamp without time zone" holding UTC. node-pg
// would otherwise parse it in the host time zone (5:30 off on an IST machine).
pg.types.setTypeParser(1114, (v) => new Date(`${v.replace(" ", "T")}Z`))

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => {
    if (cur.startsWith("--")) acc.push([cur.slice(2), all[i + 1]?.startsWith("--") ? "true" : all[i + 1]])
    return acc
  }, [])
)
const API = (args.api ?? "http://localhost:4000").replace(/\/$/, "")
const EMAIL = args.email
const PASSWORD = process.env.RECON_PASSWORD
const WARDS = String(args.ward ?? "").split(",").filter(Boolean).map(Number)
const OUT = args.out ?? "tmp/reports"

if (!EMAIL || !PASSWORD || WARDS.length === 0 || !process.env.DATABASE_URL) {
  console.error("Usage: RECON_PASSWORD=… DATABASE_URL=… node scripts/reconcile-api-layer.mjs --api <url> --email <staff> --ward 3[,5]")
  process.exit(2)
}

/** DB column → API field (identical names; listed so every mapped column is checked). */
const FIELDS = [
  "surveyId", "status", "sourceStatus", "surveyorName", "assessmentYear", "ownerName",
  "ownerFatherName", "mobile", "sectorNumber", "isSlum", "parcelNo", "propertyNo",
  "oldPropertyNo", "constructedDate", "respondentName", "respondentRelationship", "city",
  "pincode", "houseNo", "locality", "colony", "taxRateZone", "propertyOwnership",
  "propertyType", "propertyUse", "situation", "roadType", "floorsRaw", "plotAreaSqFt",
  "plinthAreaSqFt", "totalBuiltUpAreaSqFt", "hasMunicipalWaterSupply",
  "totalWaterConnections", "waterConnectionIdType", "toiletType", "hasMunicipalWasteService",
  "latitude", "longitude", "surveyedAt",
]

function norm(v) {
  if (v === undefined || v === null || v === "") return null
  if (v instanceof Date) return v.toISOString()
  if (typeof v === "object" && typeof v.toString === "function" && !Array.isArray(v)) v = v.toString()
  const n = Number(v)
  if (typeof v === "string" && v.trim() !== "" && /^-?\d+(\.\d+)?$/.test(v.trim()) && Number.isFinite(n)) return String(n)
  if (typeof v === "number") return String(v)
  return String(v)
}

const maskId = (id) => (id.length > 8 ? `${id.slice(0, 7)}…${id.slice(-4)}` : "****")

class Jar {
  cookies = new Map()
  store(res) {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(";")
      const i = pair.indexOf("=")
      this.cookies.set(pair.slice(0, i), pair.slice(i + 1))
    }
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ")
  }
}

async function main() {
  const jar = new Jar()
  const origin = process.env.PUBLIC_APP_URL ?? "http://localhost:3000"
  const csrfRes = await fetch(`${API}/api/v1/csrf`)
  jar.store(csrfRes)
  const { data: { token } } = await csrfRes.json()
  const login = await fetch(`${API}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-csrf-token": token, cookie: jar.header(), origin },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  })
  jar.store(login)
  if (!login.ok) throw new Error(`Login failed: HTTP ${login.status}`)

  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  const { rows } = await db.query(
    `SELECT s.*, w.number AS "wardNumber" FROM survey s JOIN ward w ON w.id = s."wardId"
     WHERE w.number = ANY($1) AND s."deletedAt" IS NULL ORDER BY w.number, s."surveyId"`,
    [WARDS]
  )
  const atts = await db.query(
    `SELECT a."surveyId", a."imageType", a."originalFileName", a."sourceUrl" FROM survey_attachment a
     JOIN survey s ON s.id = a."surveyId" JOIN ward w ON w.id = s."wardId" WHERE w.number = ANY($1)`,
    [WARDS]
  )
  const attBySurvey = new Map()
  for (const a of atts.rows) {
    const list = attBySurvey.get(a.surveyId) ?? []
    list.push(a)
    attBySurvey.set(a.surveyId, list)
  }

  const columnStats = Object.fromEntries(FIELDS.map((f) => [f, { compared: 0, mismatched: 0 }]))
  const mismatches = []
  let httpErrors = 0
  let attachmentChecks = 0
  let attachmentMismatches = 0
  let unmappedApiFields = new Set()

  for (const row of rows) {
    const res = await fetch(`${API}/api/v1/surveys/${row.id}`, { headers: { cookie: jar.header() } })
    if (!res.ok) {
      httpErrors++
      mismatches.push({ propertyId: maskId(row.surveyId), field: "<http>", reason: `HTTP ${res.status}` })
      continue
    }
    const { data } = await res.json()
    for (const f of FIELDS) {
      if (!(f in data)) unmappedApiFields.add(f)
      columnStats[f].compared++
      if (norm(row[f]) !== norm(data[f])) {
        columnStats[f].mismatched++
        mismatches.push({ propertyId: maskId(row.surveyId), field: f, reason: "API value differs from database" })
      }
    }
    if (data.ward?.number !== row.wardNumber) {
      mismatches.push({ propertyId: maskId(row.surveyId), field: "ward.number", reason: "ward differs" })
    }
    const expected = (attBySurvey.get(row.id) ?? []).map((a) => `${a.imageType}|${a.originalFileName}|${a.sourceUrl}`).sort()
    const actual = (data.attachments ?? [])
      .filter((a) => a.sourceUrl || a.imageType)
      .map((a) => `${a.imageType}|${a.originalFileName}|${a.sourceUrl}`)
      .sort()
    attachmentChecks += expected.length
    if (JSON.stringify(expected) !== JSON.stringify(actual)) {
      attachmentMismatches++
      mismatches.push({ propertyId: maskId(row.surveyId), field: "attachments", reason: `expected ${expected.length}, API returned ${actual.length}` })
    }
  }
  await db.end()

  const report = {
    generatedAt: new Date().toISOString(),
    api: API,
    wards: WARDS,
    surveysChecked: rows.length,
    fieldComparisons: rows.length * FIELDS.length,
    httpErrors,
    attachmentChecks,
    attachmentMismatches,
    fieldsMissingFromApi: [...unmappedApiFields],
    columnStats,
    mismatchCount: mismatches.length,
    mismatches: mismatches.slice(0, 500),
    result: mismatches.length === 0 ? "MATCH" : "MISMATCH",
  }
  await mkdir(OUT, { recursive: true })
  const file = path.join(OUT, `reconcile-api-${WARDS.join("-")}-${report.generatedAt.replace(/[:.]/g, "-")}.json`)
  await writeFile(file, JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ ...report, columnStats: undefined, mismatches: report.mismatches.slice(0, 10) }, null, 2))
  console.log(`API reconciliation report: ${file}`)
  process.exit(report.result === "MATCH" ? 0 : 1)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(2)
})
