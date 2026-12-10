import { expect, test } from "@playwright/test"

/**
 * Critical staff path against a running API + portal with a seeded admin.
 * Runs only when E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD are set (CI sets them
 * to the throw-away seed account of its disposable database).
 */
const email = process.env.E2E_ADMIN_EMAIL
const password = process.env.E2E_ADMIN_PASSWORD

test.describe("staff flow", () => {
  test.skip(!email || !password, "E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD not set")

  test("signs in, sees the dashboard and reaches the core modules", async ({ page }) => {
    await page.goto("/login")
    await page.getByLabel(/Email/i).fill(email!)
    await page.getByLabel(/Password/i).fill(password!)
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 })
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()

    for (const path of ["/surveys", "/surveys/import", "/payments/offline", "/reports"]) {
      const response = await page.goto(path)
      expect(response?.status(), path).toBeLessThan(400)
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
    }
  })

  test("staff API rejects requests without a session", async ({ request }) => {
    const res = await request.get("/api/v1/surveys")
    expect(res.status()).toBe(401)
  })
})
