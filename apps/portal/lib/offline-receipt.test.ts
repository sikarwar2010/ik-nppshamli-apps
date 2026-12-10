import assert from "node:assert/strict"
import test from "node:test"
import { generateOfflinePaymentReceiptHtml } from "../app/(app)/payments/offline/_lib/receipt-template"
test("offline receipt prints consumer and office copies with the tax split", () => {
  const html = generateOfflinePaymentReceiptHtml({
    paymentId: "p", paymentReference: "OFF-1", receiptNumber: "R<1>", amount: 2400, currency: "INR",
    paymentMode: "CASH", status: "SUCCESS", payerName: "A", payerMobile: null, chequeDdReference: null,
    remarks: null, collectionDate: new Date().toISOString(), collectedBy: null,
    allocations: [{ head: "PROPERTY_TAX", assessmentYearId: "y", amount: 2400 }], survey: null, ward: null,
  } as never)
  assert.equal((html.match(/<article class="page">/g) ?? []).length, 2)
  assert.match(html, /CONSUMER COPY/); assert.match(html, /OFFICE COPY/)
  assert.equal((html.match(/Property tax \/ गृह कर/g) ?? []).length, 2)
  assert.ok(!html.includes("R<1>"))
})
