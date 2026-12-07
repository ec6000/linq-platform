import { test, expect } from "@playwright/test"

// The browser tests run without NEXT_PUBLIC_GOOGLE_MAPS_API_KEY, so they cover
// the unconfigured state: no Google script, a clear hint and a working list.

test.beforeEach(async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("E-Mail", { exact: true }).fill("schmidt@linq-demo.de")
  await page.getByLabel("Passwort", { exact: true }).fill("linq-demo-2026")
  await page.getByRole("button", { name: "Einloggen", exact: true }).click()
  await expect(page).toHaveURL("/customer-dashboard")
  await page.locator('nav:visible a[href="/find-services"]').click()
  await expect(page).toHaveURL("/find-services")
})

test("customer map without a Google key points to the list view", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.getByRole("button", { name: "Karte", exact: true }).click()
  await expect(page.getByText("Die Karte ist noch nicht konfiguriert. Bitte die Listenansicht verwenden.", { exact: true })).toBeVisible()
  expect(await page.locator('script[src*="maps.googleapis.com"]').count()).toBe(0)
  await page.getByRole("button", { name: "Liste", exact: true }).click()
  await expect(page.getByText("Die Karte ist noch nicht konfiguriert. Bitte die Listenansicht verwenden.", { exact: true })).toHaveCount(0)
  expect(errors).toEqual([])
})
