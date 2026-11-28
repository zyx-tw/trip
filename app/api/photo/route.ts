import { viewer } from "@/lib/server/auth"
import { photo, visibleTo, type Width, WIDTHS } from "@/lib/server/photos"

/** A place's photo, resized: /api/photo?u=<address>&w=24 or 800. */
export async function GET(req: Request) {
  const who = await viewer(req)
  if (!who) return new Response(null, { status: 401 })
  const params = new URL(req.url).searchParams
  const url = params.get("u") ?? ""
  const width = Number(params.get("w")) as Width
  if (!url.startsWith("https://") || !WIDTHS.includes(width))
    return new Response(null, { status: 400 })
  // A photo of a trip this person may not see answers like one no place lists.
  if (!visibleTo(url, who)) return new Response(null, { status: 404 })
  try {
    const body = await photo(url, width)
    if (!body) return new Response(null, { status: 404 })
    return new Response(new Uint8Array(body), {
      headers: {
        "content-type": "image/webp",
        // The browser asks each time, so the membership check runs for whoever is signed in now;
        // the resized picture itself stays cached on the server.
        "cache-control": "private, no-cache",
        vary: "cookie, authorization",
      },
    })
  } catch {
    // The shop's site is down or sent something that is not a picture.
    return new Response(null, { status: 502 })
  }
}
