#!/usr/bin/env node
/**
 * Create synthetic copies of survey workbooks for tests and CI.
 *
 * Real survey exports contain personal data (owner and father's name, mobile,
 * Aadhaar, address, exact coordinates, photo URLs) and must never be committed.
 * This keeps the structure the importer depends on — sheet names, header text
 * and order, row count, cell types, Property Ids, ward/parcel/unit numbers,
 * statuses, categorical answers, areas, floor text — and replaces every
 * personal or location-identifying value with deterministic synthetic data.
 * Uses exceljs (the importer's own reader) so the output round-trips exactly.
 *
 *   node apps/api/scripts/sanitize-survey-workbooks.mjs \
 *     --src fixtures/survey/shamli-v4-40 --dst fixtures/survey/synthetic/shamli-v4-40
 *   node apps/api/scripts/sanitize-survey-workbooks.mjs --max-rows 12 \
 *     --src "fixtures/survey/Ward 1.xlsx" --dst fixtures/survey/synthetic/chhata
 *
 * Deterministic: the same input always yields the same output.
 */
import { createHash } from "node:crypto"
import { mkdirSync, readdirSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const ExcelJS = createRequire(path.join(here, "../package.json"))("exceljs")

const FIRST = ["Asha", "Ravi", "Meena", "Sunil", "Kavita", "Arun", "Pooja", "Deepak", "Neha", "Vinod", "आशा", "रवि", "मीना", "सुनील"]
const LAST = ["Sharma", "Verma", "Gupta", "Singh", "Kumar", "Jain", "Saini", "Tyagi", "शर्मा", "वर्मा", "गुप्ता"]

const SETS = {
  name: ["owner name", "owner father name", "respondent name", "surveyor name", "father name", "husband name"],
  mobile: ["mobile no", "mobile", "mobile number", "contact no"],
  id: ["electricity id", "electricity connection id", "khasra no", "registry no"],
  address: [
    "house no", "locality", "colony", "street name", "present house no", "present street name",
    "present locality", "present colony", "address", "remark", "remarks",
  ],
  lat: ["latitude", "lat"],
  lng: ["longitude", "long", "lng"],
  url: ["image url", "photo url"],
  imageName: ["image name"],
}
const KEEP = new Set(["", "N/A", "NA", "n/a", "-", "0000000000"])

const norm = (h) => String(h ?? "").trim().replace(/\s+/g, " ").toLowerCase()
const digest = (...p) => createHash("sha256").update(p.join("|")).digest("hex")
const pick = (arr, key) => arr[parseInt(key.slice(0, 8), 16) % arr.length]

export function kindFor(header) {
  const h = norm(header)
  if (h.includes("aadhaar") || h.includes("aadhar")) return "id"
  for (const [kind, names] of Object.entries(SETS)) if (names.includes(h)) return kind
  return null
}

function cellText(v) {
  if (v == null) return ""
  if (v instanceof Date) return v.toISOString()
  if (typeof v === "object" && "richText" in v) return v.richText.map((r) => r.text).join("")
  if (typeof v === "object" && "text" in v) return String(v.text)
  return String(v)
}

function synthetic(kind, value, key) {
  const text = cellText(value).trim()
  if (value == null || KEEP.has(text)) return value
  switch (kind) {
    case "name":
      return `${pick(FIRST, key)} ${pick(LAST, key.slice(8))}`
    case "mobile": // leading 5 is not an Indian mobile prefix: clearly synthetic
      return "5" + String(BigInt("0x" + key.slice(0, 12))).slice(-9).padStart(9, "0")
    case "id":
      return "TEST-" + key.slice(0, 10).toUpperCase()
    case "address":
      return `Test ${(parseInt(key.slice(0, 6), 16) % 90) + 1}`
    case "lat":
    case "lng": {
      const v = (kind === "lat" ? 29.44 : 77.3) + (parseInt(key.slice(0, 6), 16) % 4000) / 100000
      return typeof value === "number" ? Math.round(v * 1e7) / 1e7 : v.toFixed(7)
    }
    case "url":
      return `https://images.example.invalid/survey/${key.slice(0, 16)}.jpg`
    case "imageName":
      return `photo-${key.slice(0, 8)}${path.extname(text) || ".jpg"}`
    default:
      return value
  }
}

/**
 * Values only: the output is rebuilt cell by cell (value + number format) so no
 * hyperlink targets, comments, drawings or hidden rows from the source survive.
 */
function plainValue(v) {
  if (v && typeof v === "object" && !(v instanceof Date)) {
    if ("richText" in v || "text" in v || "hyperlink" in v) return cellText(v)
    if ("result" in v) return v.result ?? null // formula: keep the cached result only
  }
  return v
}

async function sanitizeFile(src, dst, maxRows) {
  const input = new ExcelJS.Workbook()
  await input.xlsx.readFile(src)
  const out = new ExcelJS.Workbook()
  for (const ws of input.worksheets) {
    const target = out.addWorksheet(ws.name)
    const kinds = []
    ws.getRow(1).eachCell({ includeEmpty: true }, (c, col) => {
      kinds[col] = kindFor(cellText(c.value))
    })
    const width = ws.getRow(1).cellCount
    const last = maxRows ? Math.min(ws.rowCount, maxRows + 1) : ws.rowCount
    for (let r = 1; r <= last; r++) {
      const row = ws.getRow(r)
      for (let col = 1; col <= width; col++) {
        const cell = row.getCell(col)
        let value = plainValue(cell.value)
        if (r > 1 && kinds[col]) {
          value = synthetic(kinds[col], value, digest(path.basename(src), ws.name, r, col, cellText(value)))
        }
        // A link column ("Actions") carries the surveyor's name and an admin URL.
        if (r > 1 && !kinds[col] && cell.value && typeof cell.value === "object" && "hyperlink" in cell.value) {
          value = "View"
        }
        const t = target.getRow(r).getCell(col)
        t.value = value ?? null
        if (cell.numFmt) t.numFmt = cell.numFmt
      }
    }
  }
  mkdirSync(path.dirname(dst), { recursive: true })
  await out.xlsx.writeFile(dst)
  console.log(`${src} -> ${dst}`)
}

const args = process.argv.slice(2)
const arg = (n) => {
  const i = args.indexOf(`--${n}`)
  return i >= 0 ? args[i + 1] : undefined
}
const src = arg("src")
const dst = arg("dst")
const maxRows = Number(arg("max-rows") ?? 0)
if (!src || !dst) {
  console.error("Usage: --src <file|dir> --dst <dir> [--max-rows N]")
  process.exit(2)
}
const files = statSync(src).isDirectory()
  ? readdirSync(src).filter((f) => f.endsWith(".xlsx")).sort().map((f) => path.join(src, f))
  : [src]
for (const f of files) await sanitizeFile(f, path.join(dst, path.basename(f)), maxRows)
