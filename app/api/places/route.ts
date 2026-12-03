import { allow, tooMany } from "@/lib/server/quota"
import { viewer } from "@/lib/server/auth"
import { findPlace } from "@/lib/server/lookup"
import { InputError } from "@/lib/server/trips"

/** Candidate places for an address or a name: /api/places?q=...&country=jp&near=lat,lng. Map data © OpenStreetMap contributors. */
export async function GET(req: Request) {
  const who = await viewer(req)
  if (!who) return new Response(null, { status: 401 })
  if (!allow(who, "places")) return tooMany()
  const q = new URL(req.url).searchParams
  try {
    const [lat, lng] = (q.get("near") ?? "").split(",").map(Number)
    const near = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && q.get("near") ? { lat, lng } : undefined
    return Response.json(await findPlace(q.get("q"), q.get("country") ?? "jp", near), { headers: { "cache-control": "private, max-age=86400" } })
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: 422 })
    throw error
  }
}
