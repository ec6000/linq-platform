import { test, expect } from "@playwright/test"

// Only the tile network is stubbed; Leaflet, markers, filters and selection run normally.
const tile = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=", "base64")

test.beforeEach(async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("E-Mail", { exact: true }).fill("schmidt@linq-demo.de")
  await page.getByLabel("Passwort", { exact: true }).fill("linq-demo-2026")
  await page.getByRole("button", { name: "Einloggen", exact: true }).click()
  await expect(page).toHaveURL("/customer-dashboard")
  await page.locator('nav:visible a[href="/find-services"]').click()
  await expect(page).toHaveURL("/find-services")
})

test("customer map loads without Google, filters services and opens their details", async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.route("**/api/geoapify/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }))
  await page.getByRole("button", { name: "Karte", exact: true }).click()
  const map = page.getByRole("region", { name: "Karte der Standorte" })
  await expect(map).toBeVisible()
  await expect(map.locator(".leaflet-marker-icon")).toHaveCount(14)
  await expect(map.locator(".leaflet-tile-loaded").first()).toBeVisible()
  await expect(map.getByRole("link", { name: "Geoapify", exact: true })).toBeVisible()
  expect(await page.locator('script[src*="maps.googleapis.com"]').count()).toBe(0)
  await page.getByRole("textbox", { name: "Suche", exact: true }).fill("Technik")
  await expect(map.locator(".leaflet-marker-icon")).toHaveCount(1)
  await map.getByRole("button", { name: "Hilfe bei Technik, Computer und Smartphone", exact: true }).click()
  await expect(page.getByRole("link", { name: "Ansehen", exact: true })).toBeVisible()
  await expect(map.locator(".leaflet-overlay-pane path")).toHaveCount(1)
  await page.getByRole("button", { name: "Liste", exact: true }).click()
  await expect(map).toHaveCount(0)
  await page.getByRole("button", { name: "Karte", exact: true }).click()
  await expect(map.locator(".leaflet-marker-icon")).toHaveCount(1)
  await page.getByRole("textbox", { name: "Suche", exact: true }).fill("kein-treffer-xyz")
  await expect(map.locator(".leaflet-marker-icon")).toHaveCount(0)
  await expect(page.getByText("Keine Services mit diesen Filtern.", { exact: true })).toBeVisible()
  await page.getByRole("textbox", { name: "Suche", exact: true }).fill("Technik")
  await map.getByRole("button", { name: "Hilfe bei Technik, Computer und Smartphone", exact: true }).click()
  await page.screenshot({ path: testInfo.outputPath("customer-map.png"), fullPage: true })
  await page.getByRole("link", { name: "Ansehen", exact: true }).click()
  await expect(page).toHaveURL(/\/find-services\/svc-technik-becker$/)
  expect(errors).toEqual([])
})

test("customer can retry a failed map tile load", async ({ page }) => {
  let fail = true
  await page.route("**/api/geoapify/tiles/**", (route) => fail
    ? route.fulfill({ status: 503, body: "unavailable" })
    : route.fulfill({ contentType: "image/png", body: tile }))
  await page.getByRole("button", { name: "Karte", exact: true }).click()
  const retry = page.getByRole("button", { name: "Erneut versuchen", exact: true })
  await expect(retry).toBeVisible()
  fail = false
  await retry.click()
  await expect(page.locator(".leaflet-tile-loaded").first()).toBeVisible()
  await expect(retry).toHaveCount(0)
})
