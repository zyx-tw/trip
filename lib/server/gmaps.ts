/**
 * Google Maps links in a post: a shared list of places, or one place.
 *
 * Shared lists have no public API. The list page reads them from an internal
 * endpoint that answers shared lists without signing in; its field positions
 * are undocumented, so the parsing below never throws on a missing field.
 */

export type MapPlace = {
  name: string
  address: string
  lat: number
  lng: number
  /** The list owner's note on the place. */
  note: string
}

export type MapLink = { url: string; title: string; places: MapPlace[] }

/** Links per post and places per list that are worth reading. */
const MAX_LINKS = 3
export const MAX_MAP_PLACES = 30

const LINK =
  /https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps)[^\s"'<>)\]」）]*/g
/** Every hop of a share link must stay on Google. */
const HOST = /^(maps\.app\.goo\.gl|goo\.gl|(www\.|maps\.)?google\.[a-z.]{2,6})$/
const LIST_ID = [
  /\/placelists\/list\/([A-Za-z0-9_-]{16,})/,
  /!2s([A-Za-z0-9_-]{16,})/,
]

/** The Google Maps links in a text, first ones first, at most a few. */
export function mapLinks(text: string): string[] {
  return [...new Set(text.match(LINK) ?? [])].slice(0, MAX_LINKS)
}

const at = (node: unknown, ...path: number[]): unknown => {
  for (const i of path) {
    if (!Array.isArray(node) || node.length <= i) return undefined
    node = node[i]
  }
  return node
}
const str = (v: unknown) => (typeof v === "string" ? v : "")
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null

/** The list in a getlist answer; null when it holds none. */
export function parseList(
  raw: string
): { title: string; places: MapPlace[] } | null {
  const start = raw.indexOf("[")
  if (start < 0) return null
  let json: unknown
  try {
    json = JSON.parse(raw.slice(start))
  } catch {
    return null
  }
  const list = at(json, 0)
  if (!Array.isArray(list)) return null
  const entries = at(list, 8)
  const places: MapPlace[] = []
  for (const e of Array.isArray(entries) ? entries : []) {
    const lat = num(at(e, 1, 5, 2))
    const lng = num(at(e, 1, 5, 3))
    const name = str(at(e, 2)).trim()
    if (lat === null || lng === null || !name) continue
    places.push({
      name,
      address: str(at(e, 1, 4)),
      lat,
      lng,
      note: str(at(e, 3)),
    })
  }
  return { title: str(at(list, 4)), places: places.slice(0, MAX_MAP_PLACES) }
}

/** The place a /maps/place/<name>/... link points at, from its name and coordinates. */
export function placeOf(url: URL): MapPlace | null {
  const name = url.pathname.match(/\/maps\/place\/([^/]+)/)?.[1]
  if (!name) return null
  const full = url.pathname + url.search
  const pin =
    full.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ??
    full.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
  if (!pin) return null
  return {
    name: decodeURIComponent(name.replace(/\+/g, " ")),
    address: "",
    lat: Number(pin[1]),
    lng: Number(pin[2]),
    note: "",
  }
}

/** Follows a share link to its google.com/maps address, without loading that page. */
async function resolve(raw: string, get: typeof fetch): Promise<URL | null> {
  let url = new URL(raw)
  for (let hop = 0; hop < 5; hop++) {
    if (!HOST.test(url.hostname)) return null
    if (url.pathname.startsWith("/maps")) return url
    // The default agent: the short link redirects only clients that are not browsers.
    const res = await get(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    })
    const next = res.headers.get("location")
    if (res.status < 300 || res.status >= 400 || !next) return null
    url = new URL(next, url)
  }
  return null
}

/** The places behind a Google Maps link; null when it is neither a shared list nor a place. */
export async function readMapLink(
  raw: string,
  get: typeof fetch = fetch
): Promise<MapLink | null> {
  const url = await resolve(raw, get)
  if (!url) return null
  const full = url.pathname + url.search
  const id = LIST_ID.map((re) => full.match(re)?.[1]).find(Boolean)
  if (id) {
    const pb = `!1m1!1s${id}!2e2!3e2!4i${MAX_MAP_PLACES}`
    const res = await get(
      `https://www.google.com/maps/preview/entitylist/getlist?pb=${encodeURIComponent(pb)}`,
      { signal: AbortSignal.timeout(10_000) }
    )
    if (!res.ok) return null
    const list = parseList(await res.text())
    return list?.places.length ? { url: raw, ...list } : null
  }
  const place = placeOf(url)
  return place ? { url: raw, title: place.name, places: [place] } : null
}
