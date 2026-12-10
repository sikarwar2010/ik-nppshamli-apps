/**
 * Database-level regression tests for the Shamli workbook importer (39- and
 * 40-column presets). Runs only against an explicitly provided, disposable
 * database because it TRUNCATES survey/import tables:
 *
 *   IMPORT_IT_DATABASE_URL=postgresql://itest:itest@127.0.0.1:55440/itest \
 *     npx jest --config test/jest-e2e.json shamli-import
 *
 * The database name must contain "test". Uses the real workbooks in
 * fixtures/survey/shamli-v4-40/ (not committed: they contain personal data).
 */
import { existsSync } from "node:fs"
import path from "node:path"

import ExcelJS from "exceljs"

const TEST_DB = process.env.IMPORT_IT_DATABASE_URL
if (TEST_DB) process.env.DATABASE_URL = TEST_DB

/* eslint-disable @typescript-eslint/no-require-imports */
const { PrismaService } = require("../src/prisma/prisma.service") as typeof import("../src/prisma/prisma.service")
const { AuditService } = require("../src/audit/audit.service") as typeof import("../src/audit/audit.service")
const { ShamliImportService } = require("../src/imports/shamli-import.service") as typeof import("../src/imports/shamli-import.service")
/* eslint-enable @typescript-eslint/no-require-imports */

// Real workbooks (local only, never committed) or the synthetic copies with the
// same structure: SHAMLI_V4_FIXTURE_DIR=fixtures/survey/synthetic/shamli-v4-40
const FIXTURES = path.resolve(
  process.env.SHAMLI_V4_FIXTURE_DIR ?? path.join(__dirname, "../../../fixtures/survey/shamli-v4-40")
)
const haveFixtures = ["0-Zero-Ward.xlsx", "3-Lajpat-Rai.xlsx", "5-Sugar-Mill.xlsx"].every((f) =>
  existsSync(path.join(FIXTURES, f))
)
const safeDb = !!TEST_DB && /test/i.test(new URL(TEST_DB).pathname)
const suite = safeDb && haveFixtures ? describe : describe.skip

jest.setTimeout(180_000)

async function load(file: string, mutate?: (wb: ExcelJS.Workbook) => void) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(path.join(FIXTURES, file))
  mutate?.(wb)
  return wb
}

/** Same workbook in the original 39-column layout (Sector Number removed). */
function toV3(wb: ExcelJS.Workbook) {
  const s = wb.getWorksheet("Survey Data")!
  expect(s.getRow(1).getCell(11).value).toBe("Sector Number")
  s.spliceColumns(11, 1)
}

suite("Shamli workbook import (database)", () => {
  const prisma = new PrismaService()
  const artifacts = new Map<string, Buffer>()
  const storage = {
    bucketName: "test-bucket",
    putObject: async (key: string, body: Buffer) => {
      artifacts.set(key, body)
    },
    getObject: async (key: string) => artifacts.get(key)!,
  }
  const service = new ShamliImportService(prisma, storage as never, new AuditService(prisma))

  async function job(fileName: string, duplicateStrategy: "UPDATE" | "SKIP" | "CREATE" = "UPDATE") {
    const j = await prisma.importJob.create({
      data: { fileName, fileSize: 1, duplicateStrategy, status: "PROCESSING", mappingPreset: "shamli-v4-40" },
    })
    return { id: j.id, fileName, duplicateStrategy, createdById: null }
  }

  async function counts() {
    return {
      surveys: await prisma.survey.count(),
      attachments: await prisma.surveyAttachment.count(),
      floors: await prisma.surveyFloor.count(),
      payments: await prisma.payment.count(),
    }
  }

  beforeAll(async () => {
    await prisma.$executeRawUnsafe(
      `TRUNCATE "payment", "survey_attachment", "survey_floor", "survey", "import_error", "import_job", "audit_log", "ward" RESTART IDENTITY CASCADE`
    )
    for (const [number, name] of [[0, "Zero Ward"], [3, "Lajpat Rai"], [5, "Sugar Mill"]] as const) {
      await prisma.ward.create({ data: { number, name, code: `W${number}` } })
    }
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it("preview (validation only) writes nothing", async () => {
    const before = await counts()
    const { report } = await service.preview(await load("3-Lajpat-Rai.xlsx"), "3-Lajpat-Rai.xlsx", "UPDATE")
    expect(report.preset).toBe("shamli-v4-40")
    expect(report.issues.errors).toBe(0)
    expect(report.surveys).toMatchObject({ total: 198, created: 198, failed: 0 })
    expect(await counts()).toEqual(before)
    expect(await prisma.auditLog.count()).toBe(0)
  })

  it("imports all three 40-column workbooks in UPDATE mode", async () => {
    const expected = { "0-Zero-Ward.xlsx": [3, 2], "3-Lajpat-Rai.xlsx": [198, 250], "5-Sugar-Mill.xlsx": [66, 92] } as const
    for (const [file, [surveys, images]] of Object.entries(expected)) {
      const { report, issues } = await service.run(await load(file), await job(file))
      expect(issues.filter((i) => i.severity === "error")).toEqual([])
      expect(report.preset).toBe("shamli-v4-40")
      expect(report.surveys).toMatchObject({ total: surveys, created: surveys, failed: 0 })
      expect(report.images).toMatchObject({ total: images, failed: 0, pendingMigration: images })
    }
    expect(await counts()).toMatchObject({ surveys: 267, attachments: 344 })
    // Images are only referenced, never fetched during import.
    expect(await prisma.surveyAttachment.count({ where: { storageStatus: "PENDING_MIGRATION" } })).toBe(344)
  })

  it("stores Sector Number exactly and keeps the verbatim source row", async () => {
    const withSector = await prisma.survey.findMany({ where: { sectorNumber: { not: null } } })
    expect(withSector.map((s) => s.sectorNumber)).toEqual(["1"])
    const extras = withSector[0]!.sourceExtras as { source: { preset: string; values: Record<string, string> } }
    expect(extras.source.preset).toBe("shamli-v4-40")
    expect(extras.source.values["Sector Number"]).toBe("1")
  })

  it("is idempotent: re-importing creates no surveys, floors or images", async () => {
    const before = await counts()
    const { report } = await service.run(await load("3-Lajpat-Rai.xlsx"), await job("3-Lajpat-Rai.xlsx"))
    expect(report.surveys).toMatchObject({ created: 0, updated: 0, unchanged: 198, failed: 0 })
    expect(await counts()).toEqual(before)
  })

  it("a 39-column (v3) file never erases an existing Sector Number", async () => {
    const zero = await load("0-Zero-Ward.xlsx", toV3)
    const { report } = await service.run(zero, await job("0-Zero-Ward-v3.xlsx"))
    expect(report.preset).toBe("shamli-v3-39")
    expect(report.issues.errors).toBe(0)
    expect(report.surveys).toMatchObject({ updated: 0, unchanged: 3, failed: 0 })
    expect(await prisma.survey.count({ where: { sectorNumber: "1" } })).toBe(1)
  })

  it("UPDATE rewrites only changed fields and audits the diff", async () => {
    let targetId = ""
    const wb = await load("5-Sugar-Mill.xlsx", (w) => {
      const s = w.getWorksheet("Survey Data")!
      targetId = String(s.getRow(2).getCell(5).value)
      s.getRow(2).getCell(11).value = "9" // Sector Number
    })
    const { report } = await service.run(wb, await job("5-Sugar-Mill-edit.xlsx"))
    expect(report.surveys).toMatchObject({ updated: 1, unchanged: 65, created: 0 })
    const s = await prisma.survey.findUniqueOrThrow({ where: { surveyId: targetId } })
    expect(s.sectorNumber).toBe("9")
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "SURVEY_UPDATED", entityId: s.id },
      orderBy: { createdAt: "desc" },
    })
    expect(JSON.stringify(audit.newValue)).toContain('"field":"sectorNumber"')
  })

  it("never overwrites a Property Id that belongs to another ward", async () => {
    const survey = await prisma.survey.findFirstOrThrow({ where: { ward: { number: 3 } } })
    const ward5 = await prisma.ward.findUniqueOrThrow({ where: { number: 5 } })
    await prisma.survey.update({ where: { id: survey.id }, data: { wardId: ward5.id, ownerName: "kept" } })
    const { report, issues } = await service.run(await load("3-Lajpat-Rai.xlsx"), await job("3-Lajpat-Rai.xlsx"))
    expect(report.conflicts.map((c) => c.propertyId)).toEqual([survey.surveyId])
    expect(issues.some((i) => i.code === "CROSS_WARD_CONFLICT")).toBe(true)
    const after = await prisma.survey.findUniqueOrThrow({ where: { id: survey.id } })
    expect(after).toMatchObject({ wardId: ward5.id, ownerName: "kept" })
  })

  it("SKIP leaves existing rows and CREATE refuses duplicates", async () => {
    const skip = await service.run(await load("0-Zero-Ward.xlsx"), await job("z.xlsx", "SKIP"))
    expect(skip.report.surveys).toMatchObject({ skipped: 3, created: 0 })
    const create = await service.run(await load("0-Zero-Ward.xlsx"), await job("z.xlsx", "CREATE"))
    expect(create.report.surveys).toMatchObject({ failed: 3, created: 0 })
    expect(await prisma.survey.count()).toBe(267)
  })

  it("leaves payments untouched across imports", async () => {
    const survey = await prisma.survey.findFirstOrThrow({ where: { ward: { number: 5 } } })
    await prisma.payment.create({
      data: { paymentReference: "IT-PAY-1", surveyId: survey.id, wardId: survey.wardId, amount: "1234.50", paymentMode: "CASH", status: "SUCCESS" },
    })
    const before = await prisma.payment.findMany()
    await service.run(await load("5-Sugar-Mill.xlsx"), await job("5-Sugar-Mill.xlsx"))
    expect(await prisma.payment.findMany()).toEqual(before)
  })

  it("rejects a structurally invalid workbook with one clear root cause and no writes", async () => {
    const before = await counts()
    const wb = await load("3-Lajpat-Rai.xlsx", (w) => {
      w.getWorksheet("Survey Data")!.getRow(1).getCell(12).value = "Slum?"
    })
    const { report, issues } = await service.run(wb, await job("broken.xlsx"))
    expect(report.preset).toBeNull()
    expect(issues.map((i) => i.code)).toEqual(["UNKNOWN_COLUMN", "MISSING_COLUMN"])
    expect(report.formatSummary).toContain('missing "Is Slum"')
    expect(await counts()).toEqual(before)
  })
})
