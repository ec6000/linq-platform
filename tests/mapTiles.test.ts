import { strict as assert } from "node:assert"
import { afterEach, beforeEach, mock, test } from "node:test"
import { NextRequest } from "next/server"
import { GET } from "../app/api/geoapify/tiles/[z]/[x]/[y]/route"

const original = process.env.GEOAPIFY_API_KEY
let client = 0
beforeEach(() => { process.env.GEOAPIFY_API_KEY = "private-map-key" })
afterEach(() => {
  mock.restoreAll()
  if (original === undefined) delete process.env.GEOAPIFY_API_KEY
  else process.env.GEOAPIFY_API_KEY = original
})
const params = { z: "12", x: "2127", y: "1372" }
function request(scale = "1", headers = {}) {
  return new NextRequest(`http://localhost/api/geoapify/tiles/12/2127/1372?scale=${scale}`, {
    headers: { "x-forwarded-for": `tile-test-${++client}`, "sec-fetch-site": "same-origin", ...headers },
  })
}
const context = (values = params) => ({ params: Promise.resolve(values) })

test("map proxy returns cacheable image bytes without exposing its key", async () => {
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
    const url = new URL(String(input))
    assert.equal(url.origin, "https://maps.geoapify.com")
    assert.equal(url.pathname, "/v1/tile/positron/12/2127/1372@2x.png")
    assert.equal(url.searchParams.get("apiKey"), "private-map-key")
    assert.equal(options?.redirect, "error")
    assert.ok(options?.signal)
    return new Response(png, { headers: { "content-type": "image/png" } })
  })
  const response = await GET(request("2"), context())
  assert.equal(response.status, 200)
  assert.equal(response.headers.get("content-type"), "image/png")
  assert.match(response.headers.get("cache-control")!, /s-maxage=86400/)
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), png)
  assert.ok(!JSON.stringify([...response.headers]).includes("private-map-key"))
})

test("invalid tile coordinates and scales never call the paid provider", async () => {
  const fetch = mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected request") })
  for (const values of [{ ...params, z: "21" }, { ...params, x: "4096" }, { ...params, y: "-1" },
    { ...params, z: "1.5" }, { ...params, x: "../secret" }, { ...params, y: "01" }]) {
    assert.equal((await GET(request(), context(values))).status, 400)
  }
  assert.equal((await GET(request("3"), context())).status, 400)
  assert.equal(fetch.mock.callCount(), 0)
})

test("missing configuration and foreign sites are rejected before fetching tiles", async () => {
  const fetch = mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected request") })
  assert.equal((await GET(request("1", { "sec-fetch-site": "cross-site" }), context())).status, 403)
  delete process.env.GEOAPIFY_API_KEY
  const response = await GET(request(), context())
  assert.equal(response.status, 503)
  assert.equal(response.headers.get("cache-control"), "no-store")
  assert.equal(fetch.mock.callCount(), 0)
})

test("map failures do not leak upstream responses or cache errors", async () => {
  const fetch = mock.method(globalThis, "fetch", async () => new Response("private-map-key", { status: 429 }))
  for (const implementation of [
    async () => new Response("private-map-key", { status: 429 }),
    async () => new Response("private-map-key", { headers: { "content-type": "text/html" } }),
    async () => { throw new Error("private-map-key") },
  ]) {
    fetch.mock.mockImplementation(implementation)
    const response = await GET(request(), context())
    assert.equal(response.status, 502)
    assert.equal(response.headers.get("cache-control"), "no-store")
    assert.ok(!(await response.text()).includes("private-map-key"))
  }
})

test("tile requests have a per-client budget", async () => {
  const fetch = mock.method(globalThis, "fetch", async () => new Response("png", { headers: { "content-type": "image/png" } }))
  for (let i = 0; i < 241; i++) {
    const response = await GET(request("1", { "x-forwarded-for": "map-flood" }), context())
    assert.equal(response.status, i < 240 ? 200 : 429)
  }
  assert.equal(fetch.mock.callCount(), 240)
})
