import { test, expect } from "@playwright/test"

test("callable requires authentication and returns the same job on retry", async ({ request }) => {
  const endpoint = "http://127.0.0.1:5001/demo-linq/europe-west3/workflow"
  const data = { action: "respondToBooking", bookingId: "bkg-umzug-schmidt", decision: "accepted", priceInCent: 15000 }
  const denied = await request.post(endpoint, { data: { data } })
  expect(denied.status()).toBe(401)
  const login = await request.post("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key", {
    data: { email: "lehmann@linq-demo.de", password: "linq-demo-2026", returnSecureToken: true },
  })
  expect(login.ok()).toBe(true)
  const { idToken } = await login.json()
  const options = { headers: { Authorization: `Bearer ${idToken}` }, data: { data } }
  const accepted = await request.post(endpoint, options)
  expect(accepted.ok()).toBe(true)
  const { result } = await accepted.json()
  expect(typeof result).toBe("string")
  const retried = await request.post(endpoint, options)
  expect(retried.ok()).toBe(true)
  expect((await retried.json()).result).toBe(result)
})

for (const persona of [
  { email: "schmidt", home: "/customer-dashboard", services: "/find-services", orders: "/my-orders" },
  { email: "lehmann", home: "/dashboard", services: "/my-services", orders: "/find-jobs" },
]) {
  test(`${persona.email}: navigation preserves the shell and heading position`, async ({ page }, testInfo) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    await page.goto("/login")
    await page.getByLabel("E-Mail", { exact: true }).fill(`${persona.email}@linq-demo.de`)
    await page.getByLabel("Passwort", { exact: true }).fill("linq-demo-2026")
    await page.getByRole("button", { name: "Einloggen", exact: true }).click()
    await expect(page).toHaveURL(persona.home)
    const heading = page.locator("main h1")
    await expect(heading).toBeVisible()
    const baseline = (await heading.boundingBox())!
    await page.locator(".app-header").evaluate((element) => element.setAttribute("data-navigation-test", "persistent"))
    const navigation = page.getByRole("navigation", { name: testInfo.project.name === "mobile" ? "Mobile Navigation" : "Hauptnavigation", exact: true })
    let documentLoads = 0
    page.on("request", (request) => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documentLoads++ })

    for (const path of [persona.services, persona.orders, persona.home, persona.services]) {
      await navigation.locator(`a[href="${path}"]`).click()
      await expect(page).toHaveURL(path)
      await expect(heading).toBeVisible()
      const position = (await heading.boundingBox())!
      expect(Math.abs(position.x - baseline.x)).toBeLessThanOrEqual(1)
      expect(Math.abs(position.y - baseline.y)).toBeLessThanOrEqual(1)
      await expect(page.locator(".app-header")).toHaveAttribute("data-navigation-test", "persistent")
      expect(await page.locator(".app-content").evaluate((element) => getComputedStyle(element).animationName)).toBe("none")
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    }
    const photos = page.locator('main img[src*="/demo/"]')
    await expect(photos.first()).toBeVisible()
    for (const photo of await photos.all()) {
      await photo.scrollIntoViewIfNeeded()
      await expect.poll(async () => photo.evaluate((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)).toBe(true)
    }
    await page.screenshot({ path: testInfo.outputPath("services.png"), fullPage: true })
    if (persona.email === "lehmann") {
      await page.getByRole("button", { name: "Bearbeiten", exact: true }).first().click()
      const save = page.getByRole("button", { name: "Änderungen speichern", exact: true })
      await expect(page.locator("#service-image")).toHaveValue(/\/demo\/[a-z]+\.jpg/)
      await save.click()
      await expect(save).toBeHidden()
      await navigation.locator(`a[href="${persona.orders}"]`).click()
      await page.getByRole("button", { name: "Filter", exact: true }).click()
      await expect(page.locator("#job-filters")).toBeHidden()
      expect((await heading.boundingBox())!.y).toBe(baseline.y)
      await page.screenshot({ path: testInfo.outputPath("orders.png"), fullPage: true })
    }
    expect(documentLoads).toBe(0)
    expect(errors).toEqual([])
  })
}
