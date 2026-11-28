import { NextRequest, NextResponse } from "next/server"

const hits = new Map<string, { count: number; resetAt: number }>()
const fail = (status: number) => NextResponse.json({ error: "Karte ist gerade nicht verfügbar." }, {
  status, headers: { "Cache-Control": "no-store" },
})

/** Fixed upstream and style; the existing server key never enters the browser. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ z: string; x: string; y: string }> }) {
  const { z, x, y } = await params
  const scale = request.nextUrl.searchParams.get("scale") ?? "1"
  if (![z, x, y].every((value) => /^(0|[1-9]\d{0,6})$/.test(value)) ||
      Number(z) > 20 || Number(x) >= 2 ** Number(z) || Number(y) >= 2 ** Number(z) || !["1", "2"].includes(scale)) {
    return fail(400)
  }
  const site = request.headers.get("sec-fetch-site")
  if (site && site !== "same-origin") return fail(403)
  const apiKey = process.env.GEOAPIFY_API_KEY
  if (!apiKey) return fail(503)

  const now = Date.now()
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
  let entry = hits.get(client)
  if (!entry || entry.resetAt <= now) {
    if (hits.size > 5000) hits.clear()
    entry = { count: 0, resetAt: now + 60_000 }
    hits.set(client, entry)
  }
  if (++entry.count > 240) return fail(429)

  const url = new URL(`https://maps.geoapify.com/v1/tile/positron/${z}/${x}/${y}${scale === "2" ? "@2x" : ""}.png`)
  url.searchParams.set("apiKey", apiKey)
  try {
    const response = await fetch(url, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(8000), redirect: "error" })
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/png")) return fail(502)
    return new NextResponse(await response.arrayBuffer(), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600, s-maxage=86400", "X-Content-Type-Options": "nosniff" },
    })
  } catch {
    return fail(502)
  }
}
