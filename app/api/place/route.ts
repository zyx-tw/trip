import { viewer } from "@/lib/server/auth"
import { detailLines, placeDetails } from "@/lib/server/lookup"
import { InputError } from "@/lib/server/trips"

/** A business's photos, website, phone, rating and hours: /api/place?google_place_id=... */
export async function GET(req: Request) {
  if (!(await viewer(req))) return new Response(null, { status: 401 })
  try {
    const d = await placeDetails(new URL(req.url).searchParams.get("google_place_id"))
    return Response.json({ ...d, note_lines: detailLines(d) }, { headers: { "cache-control": "private, max-age=3600" } })
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: 422 })
    throw error
  }
}
