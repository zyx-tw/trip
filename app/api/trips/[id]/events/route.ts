import { canSee, signedIn } from "@/lib/server/auth"
import { saved, subscribe } from "@/lib/server/events"
import { getTrip } from "@/lib/server/trips"

// Server-sent events: "change" each time the trip is written, so the page refetches.
export async function GET(req: Request, ctx: RouteContext<"/api/trips/[id]/events">) {
  const who = await signedIn(req.headers.get("cookie"))
  if (!who) return new Response(null, { status: 401 })
  const { id } = await ctx.params
  // A real trip only: an id shaped like another topic never subscribes to it.
  if (!canSee(who, id) || !getTrip(id, who)) return new Response(null, { status: 404 })
  const encoder = new TextEncoder()
  let stop = () => {}
  const stream = new ReadableStream({
    start(controller) {
      let open = true
      const send = (line: string) => open && controller.enqueue(encoder.encode(line))
      const end = () => {
        if (!open) return
        open = false
        stop()
        controller.close()
      }
      send(": open\n\n")
      const off = subscribe((tripId) => {
        if (tripId !== id && tripId !== saved(who.id)) return
        // Membership can end while the stream is open; then the stream ends too.
        if (!canSee(who, id)) return end()
        send("event: change\ndata: {}\n\n")
      })
      const ping = setInterval(() => send(": ping\n\n"), 25_000)
      stop = () => {
        off()
        clearInterval(ping)
      }
      req.signal.addEventListener("abort", end)
    },
    cancel() {
      stop()
    },
  })
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" } })
}
