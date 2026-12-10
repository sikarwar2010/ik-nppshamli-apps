import { existsSync } from "node:fs"
import path from "node:path"

import ExcelJS from "exceljs"

import {
  IMAGE_HEADERS,
  SHAMLI_PRESET_V3,
  SHAMLI_PRESET_V4,
  SURVEY_HEADERS,
  SURVEY_HEADERS_V3,
  SURVEY_HEADERS_V4,
  buildPropertyImageKey,
  isShamliSurveyHeaderRow,
  parseShamliWorkbook,
  parseSurveyDate,
  wardNumberFromLabel,
} from "./shamli-workbook"

type SurveyRow = Partial<Record<(typeof SURVEY_HEADERS)[number], unknown>>

const FLOORS =
  "First Floor - 722 SqFt - 67.0760 SqMt || Usage Type - Residential || Usage Factor - Self Occupied || Usage Type - Pakka Building with R.C.C Roof or R.B. Roof,\n" +
  "Ground Floor - 722 SqFt - 67.0760 SqMt || Usage Type - Residential || Usage Factor - Self Occupied || Usage Type - Pakka Building with R.C.C Roof or R.B. Roof"

function baseRow(overrides: SurveyRow = {}): SurveyRow {
  return {
    SN: 1,
    Status: "Submitted",
    "Surveyor Name": "Sharaf",
    "Assessment Year": "Ay 2026 2027",
    "Property Id": "800645-003-00003-001-R",
    "Date of Survey": new Date("2026-10-05T05:03:38.814Z"),
    "Owner Name": "Chanchal Jain",
    "Owner Father Name": "N/A",
    "Mobile No": "0000000000",
    "Ward Name": "3 - Lajpat Rai",
    "Is Slum": "No",
    "Parcel No": "00003",
    "Unit No": "001",
    "old property Number": "03",
    "Constructed Date": "",
    "Respondent Name": "Chanchal Jain",
    "Respondent Relationship": "Sellf",
    City: "Shamali",
    Pincode: "N/A",
    "House No": "03",
    Locality: "Bada Nazar",
    Colony: "Shiv Murti",
    "Tax Rate Zone": "Below 9m",
    "Property Ownership": "Individual",
    "Property Type": "Residential Self",
    "Property Uses": "Residential",
    Situation: "Interior",
    "Road Type": "Rcc",
    Floors: FLOORS,
    "Plot Area SqFt": 1881,
    "Plinth Area SqFt": "",
    "Total Built Up Area SqFt": 2888,
    "Is Municipal Water Supply": "Yes",
    "Total Water Connection": "",
    "Water Connection Id/Type": "Government Tap",
    "Toilet Type": "Sewer System",
    "Is Municipal Waste Service": "N/A",
    Latitude: 29.448705,
    Longitude: 77.311817,
    ...overrides,
  }
}

function imageRow(
  propertyId: string,
  parcel: string,
  unit: string,
  name: string,
  type = "Front View"
) {
  const url = `https://backend.sdvedutech.in/api/storage/uploads/x/survey/y/${name}`
  return [
    propertyId,
    "Lajpat Rai",
    "3",
    parcel,
    unit,
    type,
    name,
    { text: url, hyperlink: url },
  ]
}

/**
 * `headers` are the header texts written to row 1; `keys` (default: same)
 * are the canonical names used to pick each cell from the row objects, so a
 * test can write e.g. "  is slum " while reading the "Is Slum" value.
 */
function buildWorkbook(
  surveyRows: SurveyRow[],
  images: unknown[][],
  headers: readonly string[] = SURVEY_HEADERS_V3,
  keys: readonly string[] = headers
): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook()
  const s = wb.addWorksheet("Survey Data")
  s.addRow([...headers])
  for (const row of surveyRows) {
    s.addRow(keys.map((h) => (row as Record<string, unknown>)[h] ?? ""))
  }
  const i = wb.addWorksheet("Parcel Images")
  i.addRow([...IMAGE_HEADERS])
  for (const row of images) i.addRow(row)
  return wb
}

function structuralCodes(wb: ExcelJS.Workbook) {
  return parseShamliWorkbook(wb).structuralErrors.map(
    (e) => `${e.code}:${e.field ?? ""}`
  )
}

describe("Shamli workbook parser", () => {
  it("recognizes both Shamli header layouts", () => {
    expect(isShamliSurveyHeaderRow([...SURVEY_HEADERS_V3])).toBe(true)
    expect(isShamliSurveyHeaderRow([...SURVEY_HEADERS_V4])).toBe(true)
    expect(
      isShamliSurveyHeaderRow(
        SURVEY_HEADERS_V4.map((h) => ` ${h.toUpperCase()} `)
      )
    ).toBe(true)
    expect(isShamliSurveyHeaderRow(["SN", "Actions", "Survey Id"])).toBe(false)
  })

  it("preserves identifiers, leading zeros, multiline floors and raw text", () => {
    const parsed = parseShamliWorkbook(buildWorkbook([baseRow()], []), {
      ulbCode: "800645",
    })
    expect(parsed.structuralErrors).toEqual([])
    const row = parsed.surveys[0]!
    expect(row.issues).toEqual([])
    expect(row.data).toMatchObject({
      surveyId: "800645-003-00003-001-R",
      parcelNo: "00003",
      propertyNo: "001",
      oldPropertyNo: "03",
      houseNo: "03",
      mobile: "0000000000",
      ownerFatherName: null,
      pincode: null,
      respondentRelationship: "Sellf",
      city: "Shamali",
      status: "ACTIVE",
      sourceStatus: "Submitted",
      plotAreaSqFt: "1881",
      plinthAreaSqFt: null,
      latitude: "29.448705",
      longitude: "77.311817",
      hasMunicipalWaterSupply: true,
      hasMunicipalWasteService: null,
      totalWaterConnections: null,
      floorsRaw: FLOORS,
    })
    expect(row.data?.surveyedAt?.toISOString()).toBe("2026-10-05T05:03:38.814Z")
    expect(row.floors).toHaveLength(2)
    expect(row.floors[0]).toMatchObject({
      floorLabel: "First Floor",
      areaSqFt: 722,
    })
    expect(row.values["Owner Father Name"]).toBe("N/A")
    expect(row.values["Constructed Date"]).toBe("")
  })

  it("maps In Progress / Draft to DRAFT and keeps non-GIS ids with a warning", () => {
    const parsed = parseShamliWorkbook(
      buildWorkbook(
        [
          baseRow({
            Status: "In Progress",
            "Property Id": "117",
            "Parcel No": "00116",
            "Unit No": "000",
            "Date of Survey": "",
          }),
          baseRow({
            Status: "Draft",
            "Property Id": "TEMP-MOBILE-0F9851C3B76E453F",
            "Parcel No": "N/A",
            "Unit No": "N/A",
            Latitude: "",
            Longitude: "",
          }),
        ],
        []
      )
    )
    const [inProgress, draft] = parsed.surveys
    expect(inProgress?.data).toMatchObject({
      surveyId: "117",
      status: "DRAFT",
      sourceStatus: "In Progress",
      surveyedAt: null,
      parcelNo: "00116",
      propertyNo: "000",
    })
    expect(draft?.data).toMatchObject({
      surveyId: "TEMP-MOBILE-0F9851C3B76E453F",
      status: "DRAFT",
      parcelNo: null,
      latitude: null,
    })
    expect(inProgress?.issues.map((i) => i.code)).toEqual([
      "NON_GIS_PROPERTY_ID",
    ])
  })

  it("reports parcel/unit pairs shared by different Property Ids", () => {
    const parsed = parseShamliWorkbook(
      buildWorkbook(
        [
          baseRow({
            "Property Id": "117",
            "Parcel No": "00116",
            "Unit No": "000",
          }),
          baseRow({
            "Property Id": "800645-003-00116-000-R",
            "Parcel No": "00116",
            "Unit No": "000",
          }),
        ],
        []
      )
    )
    expect(parsed.duplicateCandidates).toEqual([
      {
        parcelNo: "00116",
        unitNo: "000",
        rows: [2, 3],
        propertyIds: ["117", "800645-003-00116-000-R"],
      },
    ])
  })

  it("rejects duplicate Property Ids, bad numbers, unknown status and ward mismatch", () => {
    const parsed = parseShamliWorkbook(
      buildWorkbook(
        [
          baseRow(),
          baseRow({ "Plot Area SqFt": "12x" }),
          baseRow({
            "Property Id": "800645-004-00009-001-R",
            "Parcel No": "00009",
            Status: "Done",
          }),
        ],
        []
      )
    )
    const codes = parsed.surveys.map((r) => r.issues.map((i) => i.code))
    expect(codes[0]).toEqual([])
    expect(codes[1]).toEqual(["DUPLICATE_PROPERTY_ID", "INVALID_NUMBER"])
    expect(codes[2]).toEqual(["STATUS_UNKNOWN", "ID_WARD_MISMATCH"])
    expect(parsed.surveys[1]?.data).toBeNull()
  })

  it("reports a renamed required column once as unknown + missing (no cascade)", () => {
    const wb = buildWorkbook([baseRow()], [])
    wb.getWorksheet("Survey Data")!.getCell("E1").value = "Survey Id"
    const parsed = parseShamliWorkbook(wb)
    expect(parsed.structuralErrors.map((e) => e.code)).toEqual([
      "UNKNOWN_COLUMN",
      "MISSING_COLUMN",
    ])
    expect(parsed.structuralErrors[1]).toMatchObject({ field: "Property Id" })
    expect(parsed.preset).toBeNull()
    expect(parsed.formatSummary).toContain('missing "Property Id"')
    expect(parsed.formatSummary).toContain('unrecognised "Survey Id"')
    expect(parsed.surveys).toEqual([])
  })

  it("links images by Property ID, treating blank and N/A identifiers as equal", () => {
    const parsed = parseShamliWorkbook(
      buildWorkbook(
        [
          baseRow(),
          baseRow({
            Status: "Draft",
            "Property Id": "131",
            "Parcel No": "N/A",
            "Unit No": "N/A",
          }),
        ],
        [
          imageRow("800645-003-00003-001-R", "00003", "001", "a.jpg"),
          imageRow("131", "", "N/A", "b.jpg"),
          imageRow("999", "00009", "001", "c.jpg"),
          imageRow(
            "800645-003-00003-001-R",
            "00004",
            "001",
            "d.jpg",
            "Side View"
          ),
        ]
      )
    )
    const codes = parsed.images.map((r) => r.issues.map((i) => i.code))
    expect(codes).toEqual([
      [],
      [],
      ["IMAGE_PROPERTY_UNKNOWN"],
      ["IMAGE_PARCEL_MISMATCH"],
    ])
    expect(parsed.images[0]).toMatchObject({
      propertyId: "800645-003-00003-001-R",
      imageType: "Front View",
      imageName: "a.jpg",
      wardNumber: 3,
    })
  })

  it("builds stable, safe object keys from business identifiers", () => {
    expect(
      buildPropertyImageKey({
        ulbCode: "800645",
        wardNumber: 3,
        propertyId: "800645-003-00001-001-H",
        imageType: "Front View",
        imageName: "faa826d1.jpg",
      })
    ).toBe(
      "property-images/800645/ward-003/800645-003-00001-001-H/front-view--faa826d1.jpg"
    )
    expect(
      buildPropertyImageKey({
        ulbCode: "800645",
        wardNumber: 3,
        propertyId: "150/1",
        imageType: "Side View",
        imageName: "../x.jpg",
      })
    ).toBe("property-images/800645/ward-003/150_1/side-view--__x.jpg")
    expect(
      buildPropertyImageKey({
        ulbCode: "800645",
        wardNumber: 3,
        propertyId: "a..b",
        imageType: "Front View",
        imageName: "x..y.jpg",
      })
    ).toBe("property-images/800645/ward-003/a_b/front-view--x_y.jpg")
  })

  it("parses ward labels and survey dates", () => {
    expect(wardNumberFromLabel("3 - Lajpat Rai")).toBe(3)
    expect(wardNumberFromLabel("Lajpat Rai")).toBeNull()
    expect(parseSurveyDate("05-10-2026").value?.toISOString()).toBe(
      "2026-10-05T00:00:00.000Z"
    )
    expect(parseSurveyDate("31-02-2026").issue).toBeDefined()
    expect(parseSurveyDate("").value).toBeNull()
  })

  describe("39- and 40-column layouts", () => {
    it("parses the original 39-column layout as shamli-v3-39 without touching sectorNumber", () => {
      const parsed = parseShamliWorkbook(
        buildWorkbook([baseRow()], [], SURVEY_HEADERS_V3)
      )
      expect(parsed.structuralErrors).toEqual([])
      expect(parsed.preset).toBe(SHAMLI_PRESET_V3)
      const row = parsed.surveys[0]!
      // Absent column: not compared/written, so existing DB values survive.
      expect(row.data).not.toHaveProperty("sectorNumber")
      expect(row.values).not.toHaveProperty("Sector Number")
      expect(Object.keys(row.values)).toEqual([...SURVEY_HEADERS_V3])
    })

    it("regression: the 40-column workbook (Sector Number after Ward Name) has no structural errors", () => {
      // Before header-based mapping this produced 29 HEADER_MISMATCH +
      // 1 UNEXPECTED_COLUMNS errors ("Column 11 must be \"Is Slum\"...").
      const parsed = parseShamliWorkbook(
        buildWorkbook(
          [baseRow({ "Sector Number": "7" })],
          [],
          SURVEY_HEADERS_V4
        ),
        { ulbCode: "800645" }
      )
      expect(parsed.structuralErrors).toEqual([])
      expect(parsed.preset).toBe(SHAMLI_PRESET_V4)
      expect(parsed.formatSummary).toContain("40-column")
      const row = parsed.surveys[0]!
      expect(row.issues).toEqual([])
      expect(row.data).toMatchObject({
        sectorNumber: "7",
        isSlum: false,
        parcelNo: "00003",
        propertyNo: "001",
      })
      expect(row.values["Sector Number"]).toBe("7")
      expect(Object.keys(row.values)).toEqual([...SURVEY_HEADERS_V4])
    })

    it("maps a blank or N/A Sector Number to NULL but keeps the raw text", () => {
      const parsed = parseShamliWorkbook(
        buildWorkbook(
          [
            baseRow({ "Sector Number": "N/A" }),
            baseRow({
              "Property Id": "800645-003-00004-001-R",
              "Parcel No": "00004",
              "Sector Number": "",
            }),
          ],
          [],
          SURVEY_HEADERS_V4
        )
      )
      expect(parsed.surveys.map((r) => r.data?.sectorNumber)).toEqual([
        null,
        null,
      ])
      expect(parsed.surveys.map((r) => r.values["Sector Number"])).toEqual([
        "N/A",
        "",
      ])
    })

    it("keeps a numeric Sector Number cell as exact text", () => {
      const parsed = parseShamliWorkbook(
        buildWorkbook([baseRow({ "Sector Number": 12 })], [], SURVEY_HEADERS_V4)
      )
      expect(parsed.surveys[0]!.data?.sectorNumber).toBe("12")
    })

    it("maps reordered columns by header name with identical results", () => {
      const reversed = [...SURVEY_HEADERS_V4].reverse()
      const a = parseShamliWorkbook(
        buildWorkbook(
          [baseRow({ "Sector Number": "2" })],
          [],
          SURVEY_HEADERS_V4
        )
      )
      const b = parseShamliWorkbook(
        buildWorkbook([baseRow({ "Sector Number": "2" })], [], reversed)
      )
      expect(b.structuralErrors).toEqual([])
      expect(b.preset).toBe(SHAMLI_PRESET_V4)
      expect(b.formatSummary).toContain("non-standard order")
      expect(b.surveys[0]!.data).toEqual(a.surveys[0]!.data)
    })

    it("matches headers ignoring case and surrounding/inner whitespace, plus controlled aliases", () => {
      const written = SURVEY_HEADERS_V4.map((h) =>
        h === "Is Municipal Water Supply"
          ? "Is Muncipal Water Supply"
          : h === "Sector Number"
            ? "Sector No"
            : `  ${h.toLowerCase().replace(/ /g, "   ")} `
      )
      const parsed = parseShamliWorkbook(
        buildWorkbook(
          [baseRow({ "Sector Number": "3" })],
          [],
          written,
          SURVEY_HEADERS_V4
        )
      )
      expect(parsed.structuralErrors).toEqual([])
      expect(parsed.surveys[0]!.data).toMatchObject({
        sectorNumber: "3",
        hasMunicipalWaterSupply: true,
      })
      const vias = new Set(parsed.headerMapping.survey.map((m) => m.via))
      expect(vias).toEqual(new Set(["normalized", "alias"]))
    })

    it("reports each missing required column once instead of cascading", () => {
      const without = SURVEY_HEADERS_V4.filter(
        (h) => h !== "Is Slum" && h !== "Latitude"
      )
      expect(structuralCodes(buildWorkbook([baseRow()], [], without))).toEqual([
        "MISSING_COLUMN:Is Slum",
        "MISSING_COLUMN:Latitude",
      ])
    })

    it("rejects duplicate headers, including ones that only differ by case", () => {
      expect(
        structuralCodes(
          buildWorkbook([baseRow()], [], [...SURVEY_HEADERS_V3, "is slum"])
        )
      ).toEqual(["DUPLICATE_COLUMN:Is Slum"])
    })

    it("rejects unknown columns instead of silently dropping data", () => {
      const parsed = parseShamliWorkbook(
        buildWorkbook([baseRow()], [], [...SURVEY_HEADERS_V4, "Remarks"])
      )
      expect(parsed.structuralErrors.map((e) => e.code)).toEqual([
        "UNKNOWN_COLUMN",
      ])
      expect(parsed.structuralErrors[0]!.message).toContain(
        'Column 41 "Remarks"'
      )
    })

    it("ignores trailing columns that have no header and no data", () => {
      const wb = buildWorkbook([baseRow()], [], SURVEY_HEADERS_V3)
      wb.getWorksheet("Survey Data")!.getCell(1, 45).value = "   "
      expect(parseShamliWorkbook(wb).structuralErrors).toEqual([])
    })

    it("maps a reordered Parcel Images sheet by header name", () => {
      const wb = new ExcelJS.Workbook()
      const s = wb.addWorksheet("Survey Data")
      s.addRow([...SURVEY_HEADERS_V4])
      s.addRow(
        SURVEY_HEADERS_V4.map(
          (h) => (baseRow() as Record<string, unknown>)[h] ?? ""
        )
      )
      const i = wb.addWorksheet("Parcel Images")
      const order = [...IMAGE_HEADERS].reverse()
      i.addRow(order)
      const row = imageRow("800645-003-00003-001-R", "00003", "001", "a.jpg")
      i.addRow(order.map((h) => row[IMAGE_HEADERS.indexOf(h)]))
      const parsed = parseShamliWorkbook(wb)
      expect(parsed.structuralErrors).toEqual([])
      expect(parsed.images[0]).toMatchObject({
        propertyId: "800645-003-00003-001-R",
        imageName: "a.jpg",
        wardNumber: 3,
        issues: [],
      })
    })

    it("reports an invalid Excel date text as a row error", () => {
      const parsed = parseShamliWorkbook(
        buildWorkbook([baseRow({ "Date of Survey": "2026/13/45" })], [])
      )
      expect(parsed.surveys[0]!.issues.map((i) => i.code)).toEqual([
        "INVALID_DATE",
      ])
      expect(parsed.surveys[0]!.data).toBeNull()
    })

    it("preserves Hindi (Devanagari) text verbatim", () => {
      const parsed = parseShamliWorkbook(
        buildWorkbook(
          [baseRow({ "Owner Name": "राम लाल", Colony: "शिव मूर्ति" })],
          []
        )
      )
      expect(parsed.surveys[0]!.data).toMatchObject({
        ownerName: "राम लाल",
        colony: "शिव मूर्ति",
      })
    })
  })

  /**
   * The three 40-column workbooks from survey-data-district-SHA-wards.zip.
   * They contain personal data and are not committed; place them in
   * fixtures/survey/shamli-v4-40/ (or set SHAMLI_V4_FIXTURE_DIR) to run.
   */
  describe("real 40-column workbooks", () => {
    const dir =
      process.env.SHAMLI_V4_FIXTURE_DIR ??
      path.resolve(__dirname, "../../../../fixtures/survey/shamli-v4-40")
    const cases = [
      { file: "0-Zero-Ward.xlsx", surveys: 3, images: 2 },
      { file: "3-Lajpat-Rai.xlsx", surveys: 198, images: 250 },
      { file: "5-Sugar-Mill.xlsx", surveys: 66, images: 92 },
    ]
    const present = cases.every((c) => existsSync(path.join(dir, c.file)))
    const run = present ? it : it.skip

    run.each(cases)(
      "$file passes structural validation as shamli-v4-40",
      async ({ file, surveys, images }) => {
        const wb = new ExcelJS.Workbook()
        await wb.xlsx.readFile(path.join(dir, file))
        const parsed = parseShamliWorkbook(wb, { ulbCode: "800645" })
        expect(parsed.structuralErrors).toEqual([])
        expect(parsed.preset).toBe(SHAMLI_PRESET_V4)
        expect(parsed.surveys).toHaveLength(surveys)
        expect(parsed.images).toHaveLength(images)
        expect(
          parsed.headerMapping.survey.every((m) => m.via === "exact")
        ).toBe(true)
      }
    )
  })
})
