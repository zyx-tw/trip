import { viewer } from "@/lib/server/auth"
import { findPlace } from "@/lib/server/lookup"
import { InputError } from "@/lib/server/trips"

/** Candidate places for an address or a name: /api/places?q=...&country=jp. Map data © OpenStreetMap contributors. */
export async function GET(req: Request) {
  if (!(await viewer(req))) return new Response(null, { status: 401 })
  const q = new URL(req.url).searchParams
  try {
    return Response.json(await findPlace(q.get("q"), q.get("country") ?? "jp"), { headers: { "cache-control": "private, max-age=86400" } })
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: 422 })
    throw error
  }
}
