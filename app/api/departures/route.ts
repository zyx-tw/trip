import { allow, tooMany } from "@/lib/server/quota"
import { country } from "@/lib/countries"
import { viewer } from "@/lib/server/auth"
import { point, when } from "@/lib/server/params"
import { Busy, departuresFrom } from "@/lib/server/routing"

/**
 * The next departures from a station, with each line's status:
 * /api/departures?at=lat,lng&name=<station>[&country=jp][&day=YYYY-MM-DD&time=HH:MM]. The name is the station's
 * name from /api/stations; it keeps out the platforms of other stations nearby.
 * Without day and time it starts now; a later time pages further down the board.
 */
export async function GET(req: Request) {
  const who = await viewer(req)
  if (!who) return new Response(null, { status: 401 })
  if (!allow(who, "transit")) return tooMany()
  const q = new URL(req.url).searchParams
  const at = point(q.get("at"))
  const name = (q.get("name") ?? "").trim()
  if (!at || !name || name.length > 60)
    return Response.json({ error: "at must be lat,lng and name the station's name" }, { status: 400 })
  const timeZone = country(q.get("country") ?? "jp").timeZone
  const from = when(q, timeZone)
  if (!from) return Response.json({ error: "day must be YYYY-MM-DD and time HH:MM" }, { status: 400 })
  try {
    const departures = await departuresFrom(at, name, timeZone, from)
    return Response.json({ departures }, { headers: { "cache-control": "no-store" } })
  } catch (error) {
    if (error instanceof Busy) return Response.json({ error: "busy; try again in a few seconds" }, { status: 503 })
    console.error("departures failed", error)
    return Response.json({ error: "the timetable service failed; try again in a minute" }, { status: 502 })
  }
}
