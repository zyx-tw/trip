import { allow, tooMany } from "@/lib/server/quota"
import { country } from "@/lib/countries"
import { viewer } from "@/lib/server/auth"
import { point, when } from "@/lib/server/params"
import { Busy, routeBetween } from "@/lib/server/routing"

/**
 * How to get between two points, with the path of each part for a map:
 * /api/route?from=lat,lng&to=lat,lng[&country=jp][&day=YYYY-MM-DD&time=HH:MM].
 * Without day and time it leaves now, in the country's time zone.
 */
export async function GET(req: Request) {
  const who = await viewer(req)
  if (!who) return new Response(null, { status: 401 })
  if (!allow(who, "transit")) return tooMany()
  const q = new URL(req.url).searchParams
  const from = point(q.get("from"))
  const to = point(q.get("to"))
  if (!from || !to) return Response.json({ error: "from and to must be lat,lng" }, { status: 400 })
  const timeZone = country(q.get("country") ?? "jp").timeZone
  const at = when(q, timeZone)
  if (!at) return Response.json({ error: "day must be YYYY-MM-DD and time HH:MM" }, { status: 400 })
  try {
    const route = await routeBetween(from, to, { ...at, timeZone })
    if (!route) return Response.json({ error: "no route found" }, { status: 404 })
    return Response.json(route, { headers: { "cache-control": "no-store" } })
  } catch (error) {
    if (error instanceof Busy) return Response.json({ error: "busy; try again in a few seconds" }, { status: 503 })
    // The community routing servers are down or slow.
    console.error("route failed", error)
    return Response.json({ error: "the routing service failed; try again in a minute" }, { status: 502 })
  }
}
