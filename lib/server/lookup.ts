import { createPrivateKey } from "node:crypto"

import { SignJWT } from "jose"

import { config } from "./config"
import { meters } from "./routing"
import { InputError } from "./trips"

// Plain lookups that turn a shared post into a place without a model: the
// post's text from its preview tags, and coordinates from an address or a
// name. A model is needed only to pick the names out of the text.

const POST_HOSTS = new Set([
  "instagram.com",
  "www.instagram.com",
  "threads.com",
  "www.threads.com",
  "threads.net",
  "www.threads.net",
])
// Instagram and Threads give the full caption only to link preview bots.
const PREVIEW_AGENT = "facebookexternalhit/1.1"
const USER_AGENT =
  "trip.zyx.tw (personal trip planner; https://github.com/zyx-tw/trip)"
const MAX_PAGE = 4 * 1024 * 1024

export type Post = {
  url: string
  author: string
  /** The caption as the preview gives it; Instagram cuts it at about 2000 characters. */
  text: string
  /** On Threads, the author's own replies that continue the post, in order. */
  thread: string[]
  images: string[]
}

export type Source = "gsi" | "osm" | "google" | "apple"

export type Found = {
  name: string
  address: string
  lat: number
  lng: number
  google_place_id?: string
  apple_place_id?: string
  /** Where it was found: gsi is the Japanese address register, osm OpenStreetMap. */
  sources: Source[]
}

export type Near = { lat: number; lng: number }

function postUrl(raw: unknown): URL {
  if (typeof raw !== "string") throw new InputError("url is the post's address")
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new InputError("url is not an address")
  }
  if (url.protocol !== "https:" || !POST_HOSTS.has(url.hostname))
    throw new InputError("url must be an https Instagram or Threads post")
  return url
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
}

export function decode(text: string) {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (whole, code: string) => {
      if (code[0] === "#") {
        const n =
          code[1] === "x" || code[1] === "X"
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10)
        return Number.isFinite(n) && n <= 0x10ffff
          ? String.fromCodePoint(n)
          : whole
      }
      return ENTITIES[code.toLowerCase()] ?? whole
    }
  )
}

/** Every value of a meta tag, by its property or name, in page order. */
function metas(html: string, key: string): string[] {
  const out: string[] = []
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (name: string) =>
      tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"))
    const k = attr("property") ?? attr("name")
    const v = attr("content")
    if (k && v && (k[2] ?? k[3]).toLowerCase() === key)
      out.push(decode(v[2] ?? v[3]))
  }
  return out
}

type Item = { code: string; author: string; text: string; at: number }

function asItem(o: unknown): Item | null {
  if (!o || typeof o !== "object") return null
  const p = o as {
    code?: unknown
    user?: { username?: unknown }
    taken_at?: unknown
    caption?: { text?: unknown } | null
  }
  if (
    typeof p.code !== "string" ||
    typeof p.user?.username !== "string" ||
    typeof p.taken_at !== "number"
  )
    return null
  const text = typeof p.caption?.text === "string" ? p.caption.text : ""
  return { code: p.code, author: p.user.username, text, at: p.taken_at }
}

/**
 * The author's own replies that continue a Threads post. The page carries the
 * replies as lists of edges; a list the author starts is a continuation, and
 * it lasts while the author keeps writing.
 */
export function threadOf(html: string, author: string, root: string): string[] {
  const found = new Map<string, Item>()
  const walk = (o: unknown, depth: number): void => {
    if (!o || typeof o !== "object" || depth > 60) return
    if (Array.isArray(o)) return o.forEach((v) => walk(v, depth + 1))
    const edges = (o as { edges?: unknown }).edges
    if (Array.isArray(edges)) {
      const items = edges.map((e) =>
        asItem((e as { node?: unknown } | null)?.node)
      )
      for (const it of items) {
        if (!it || it.author !== author) break
        if (it.code !== root && it.text) found.set(it.code, it)
      }
    }
    for (const v of Object.values(o)) walk(v, depth + 1)
  }
  for (const [, body] of html.matchAll(
    /<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g
  )) {
    try {
      walk(JSON.parse(body), 0)
    } catch {
      // Not every script is data.
    }
  }
  return [...found.values()]
    .sort((a, b) => a.at - b.at)
    .slice(0, 20)
    .map((it) => it.text)
}

/** The post's author, text and pictures from its preview tags. */
export function parsePost(html: string, url: URL): Post {
  const title = metas(html, "og:title")[0] ?? ""
  const author =
    title.match(/^(.*?) on (?:Instagram|Threads)\b/)?.[1]?.trim() ?? ""
  const handle = author.match(/\(@([\w.]+)\)$/)?.[1]
  const code = url.pathname.match(/\/post\/([\w-]+)/)?.[1]
  const text = (
    metas(html, "og:description")[0] ??
    metas(html, "description")[0] ??
    ""
  ).trim()
  const images = [
    ...new Set(metas(html, "og:image").filter((u) => u.startsWith("https://"))),
  ].slice(0, 6)
  let canonical = new URL(url.pathname, url.origin).toString()
  const og = metas(html, "og:url")[0]
  if (og) {
    try {
      const u = new URL(og)
      if (u.protocol === "https:" && POST_HOSTS.has(u.hostname))
        canonical = new URL(u.pathname, u.origin).toString()
    } catch {
      // Keep the address that was fetched.
    }
  }
  const thread =
    url.hostname.includes("threads") && handle && code
      ? threadOf(html, handle, code)
      : []
  return { url: canonical, author, text, thread, images }
}

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) return ""
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX_PAGE) {
      await reader.cancel()
      break
    }
    chunks.push(value)
  }
  return new TextDecoder().decode(Buffer.concat(chunks))
}

/** The text and pictures of an Instagram or Threads post. Share links redirect; every hop must stay on those sites. */
export async function readPost(
  raw: unknown,
  get: typeof fetch = fetch
): Promise<Post> {
  let url = postUrl(raw)
  for (let hop = 0; hop < 5; hop++) {
    let res: Response
    try {
      // Asking for HTML makes Threads include the replies in the page.
      res = await get(url, {
        headers: { "user-agent": PREVIEW_AGENT, accept: "text/html" },
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
      })
    } catch (error) {
      throw new InputError(
        `${url.hostname} did not answer: ${(error as Error).message}`
      )
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location")
      if (!next) throw new InputError(`${url.hostname} redirected nowhere`)
      url = postUrl(new URL(next, url).toString())
      continue
    }
    if (!res.ok) throw new InputError(`${url.hostname} answered ${res.status}`)
    const post = parsePost(await readCapped(res), url)
    if (!post.text && !post.images.length)
      throw new InputError(
        "the post shows nothing without signing in; share a screenshot instead"
      )
    return post
  }
  throw new InputError("too many redirects")
}

/** True for a Japanese street address, which the address register finds to the block. */
export function isAddress(query: string) {
  const q = query.normalize("NFKC").replace(/^〒?\s*\d{3}-?\d{4}\s*/, "")
  return /^(東京都|北海道|(京都|大阪)府|\S{2,3}県)\S*?[市区町村郡]/.test(q)
}

async function fromRegister(
  address: string,
  get: typeof fetch
): Promise<Found[]> {
  const url = `https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(address)}`
  const res = await get(url, {
    headers: { "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`the address register answered ${res.status}`)
  const rows = (await res.json()) as {
    geometry: { coordinates: [number, number] }
    properties: { title: string }
  }[]
  return rows.slice(0, 5).map((r) => ({
    name: r.properties.title,
    address: r.properties.title,
    lat: r.geometry.coordinates[1],
    lng: r.geometry.coordinates[0],
    sources: ["gsi" as const],
  }))
}

// OpenStreetMap's search allows one request a second: each search waits for
// the one before it, and holds the next one for a second.
const g = globalThis as unknown as { tripNominatim?: Promise<void> }

function nominatimTurn(): Promise<void> {
  const before = g.tripNominatim ?? Promise.resolve()
  g.tripNominatim = before.then(
    () => new Promise<void>((r) => setTimeout(r, 1100))
  )
  return before
}

async function fromMap(
  name: string,
  countryCode: string,
  get: typeof fetch
): Promise<Found[]> {
  const q = new URLSearchParams({
    q: name,
    format: "jsonv2",
    limit: "5",
    countrycodes: countryCode,
    "accept-language": "ja",
  })
  await nominatimTurn()
  const res = await get(`https://nominatim.openstreetmap.org/search?${q}`, {
    headers: { "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`OpenStreetMap answered ${res.status}`)
  const rows = (await res.json()) as {
    name: string
    display_name: string
    lat: string
    lon: string
  }[]
  return rows.map((r) => ({
    name: r.name || r.display_name.split(",")[0],
    address: r.display_name,
    lat: Number(r.lat),
    lng: Number(r.lon),
    sources: ["osm" as const],
  }))
}

const LANGUAGE: Record<string, string> = { jp: "ja", tw: "zh-TW" }

async function fromGoogle(
  name: string,
  countryCode: string,
  near: Near | undefined,
  key: string,
  get: typeof fetch
): Promise<Found[]> {
  const res = await get("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": key,
      "x-goog-fieldmask":
        "places.id,places.displayName,places.formattedAddress,places.location",
    },
    body: JSON.stringify({
      textQuery: name,
      languageCode: LANGUAGE[countryCode] ?? "en",
      regionCode: countryCode.toUpperCase(),
      pageSize: 5,
      ...(near
        ? {
            locationBias: {
              circle: {
                center: { latitude: near.lat, longitude: near.lng },
                radius: 20_000,
              },
            },
          }
        : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Google answered ${res.status}`)
  const body = (await res.json()) as {
    places?: {
      id: string
      displayName?: { text: string }
      formattedAddress?: string
      location: { latitude: number; longitude: number }
    }[]
  }
  return (body.places ?? []).map((p) => ({
    name: p.displayName?.text ?? name,
    address: p.formattedAddress ?? "",
    lat: p.location.latitude,
    lng: p.location.longitude,
    google_place_id: p.id,
    sources: ["google" as const],
  }))
}

const apple = globalThis as unknown as {
  tripAppleToken?: { value: string; until: number }
}

async function appleToken(
  c: { teamId: string; keyId: string; key: string },
  get: typeof fetch
): Promise<string> {
  const held = apple.tripAppleToken
  if (held && held.until > Date.now()) return held.value
  // The .p8 body is base64 DER in PKCS #8.
  const key = createPrivateKey({
    key: Buffer.from(c.key, "base64"),
    format: "der",
    type: "pkcs8",
  })
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: c.keyId, typ: "JWT" })
    .setIssuer(c.teamId)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(key)
  const res = await get("https://maps-api.apple.com/v1/token", {
    headers: { authorization: `Bearer ${jwt}` },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Apple Maps answered ${res.status}`)
  const body = (await res.json()) as {
    accessToken: string
    expiresInSeconds: number
  }
  apple.tripAppleToken = {
    value: body.accessToken,
    until: Date.now() + (body.expiresInSeconds - 60) * 1000,
  }
  return body.accessToken
}

async function fromApple(
  name: string,
  countryCode: string,
  near: Near | undefined,
  c: { teamId: string; keyId: string; key: string },
  get: typeof fetch
): Promise<Found[]> {
  const q = new URLSearchParams({
    q: name,
    lang: LANGUAGE[countryCode] ?? "en",
    limitToCountries: countryCode.toUpperCase(),
    resultTypeFilter: "Poi",
  })
  if (near) q.set("searchLocation", `${near.lat},${near.lng}`)
  const res = await get(`https://maps-api.apple.com/v1/search?${q}`, {
    headers: { authorization: `Bearer ${await appleToken(c, get)}` },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Apple Maps answered ${res.status}`)
  const body = (await res.json()) as {
    results?: {
      id: string
      name: string
      formattedAddressLines?: string[]
      coordinate: { latitude: number; longitude: number }
    }[]
  }
  return (body.results ?? []).slice(0, 5).map((r) => ({
    name: r.name,
    address: (r.formattedAddressLines ?? []).join(" "),
    lat: r.coordinate.latitude,
    lng: r.coordinate.longitude,
    apple_place_id: r.id,
    sources: ["apple" as const],
  }))
}

/** One candidate per business: an Apple result within 150 m of a Google one joins it. */
export function merge(google: Found[], appleFound: Found[]): Found[] {
  const out = google.map((f) => ({ ...f, sources: [...f.sources] }))
  for (const a of appleFound) {
    const same = out.find((f) => !f.apple_place_id && meters(f, a) <= 150)
    if (same) {
      same.apple_place_id = a.apple_place_id
      same.sources.push("apple")
    } else out.push(a)
  }
  return out
}

/**
 * Candidates for an address or a name, best first. An address goes to the
 * Japanese address register. A name goes to Google and Apple Maps when their
 * keys are set, which give the business ids, and to OpenStreetMap otherwise.
 */
export async function findPlace(
  raw: unknown,
  countryCode = "jp",
  near?: Near,
  get: typeof fetch = fetch
): Promise<{ places: Found[] }> {
  if (typeof raw !== "string" || !raw.trim())
    throw new InputError("query is an address or a place's name")
  const query = raw.trim().slice(0, 200)
  try {
    if (countryCode === "jp" && isAddress(query)) {
      const found = await fromRegister(query, get)
      if (found.length) return { places: found }
    }
    const c = config()
    // One service failing still leaves the other; OpenStreetMap is the last resort.
    const [google, appleFound] = await Promise.allSettled([
      c.googlePlacesKey
        ? fromGoogle(query, countryCode, near, c.googlePlacesKey, get)
        : [],
      c.appleMaps ? fromApple(query, countryCode, near, c.appleMaps, get) : [],
    ])
    const value = (r: PromiseSettledResult<Found[]>) =>
      r.status === "fulfilled" ? r.value : []
    const places = merge(value(google), value(appleFound))
    return {
      places: places.length ? places : await fromMap(query, countryCode, get),
    }
  } catch (error) {
    throw new InputError(
      `the lookup failed: ${(error as Error).message}. Try again in a minute.`
    )
  }
}

export type Details = {
  /** Photo addresses on Google's servers, best first. They expire: keep them through /api/photo at once. */
  photos: string[]
  website: string
  phone: string
  rating: number | null
  ratings: number
  /** The week's hours as one line in Chinese, weekday runs merged, or empty. */
  hours: string
}

const DAYS = [
  "星期一",
  "星期二",
  "星期三",
  "星期四",
  "星期五",
  "星期六",
  "星期日",
]
const SHORT = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"]

/** Google's seven weekday lines (Chinese day name, colon, hours) as one, with runs of days that keep the same hours merged. */
export function hoursLine(lines: string[]): string {
  const byDay = DAYS.map((d) => {
    const line = lines.find((l) => l.startsWith(d))
    return line
      ? line
          .slice(d.length)
          .replace(/^[:：]\s*/, "")
          .trim()
      : null
  })
  if (byDay.some((h) => h === null)) return ""
  const runs: { from: number; to: number; hours: string }[] = []
  byDay.forEach((hours, i) => {
    const last = runs.at(-1)
    if (last && last.hours === hours) last.to = i
    else runs.push({ from: i, to: i, hours: hours! })
  })
  if (runs.length === 1) return `每天 ${runs[0].hours}`
  return runs
    .map(
      (r) =>
        `${r.from === r.to ? SHORT[r.from] : `${SHORT[r.from]}至${SHORT[r.to]}`} ${r.hours}`
    )
    .join("；")
}

/** A Google business's photos, website, phone, rating and hours, from its place id. */
export async function placeDetails(
  googleId: unknown,
  max = 4,
  get: typeof fetch = fetch
): Promise<Details> {
  if (typeof googleId !== "string" || !/^[\w-]{10,300}$/.test(googleId))
    throw new InputError("google_place_id is a Google place id")
  const key = config().googlePlacesKey
  if (!key) throw new InputError("no Google key on the server")
  const res = await get(
    `https://places.googleapis.com/v1/places/${googleId}?languageCode=zh-TW`,
    {
      headers: {
        "x-goog-api-key": key,
        "x-goog-fieldmask":
          "photos.name,regularOpeningHours.weekdayDescriptions,rating,userRatingCount,websiteUri,internationalPhoneNumber",
      },
      signal: AbortSignal.timeout(10_000),
    }
  )
  if (res.status === 404)
    throw new InputError(`Google has no place "${googleId}"`)
  if (!res.ok)
    throw new InputError(`Google answered ${res.status}; try again in a minute`)
  const body = (await res.json()) as {
    photos?: { name: string }[]
    regularOpeningHours?: { weekdayDescriptions?: string[] }
    rating?: number
    userRatingCount?: number
    websiteUri?: string
    internationalPhoneNumber?: string
  }
  // The media call answers with a photo address that needs no key, so the key never reaches a page.
  const photos = await Promise.all(
    (body.photos ?? [])
      .slice(0, Math.max(0, Math.min(max, 10)))
      .map(async (p) => {
        const media = await get(
          `https://places.googleapis.com/v1/${p.name}/media?maxWidthPx=1600&skipHttpRedirect=true`,
          {
            headers: { "x-goog-api-key": key },
            signal: AbortSignal.timeout(10_000),
          }
        ).catch(() => null)
        if (!media?.ok) return null
        const uri = ((await media.json()) as { photoUri?: string }).photoUri
        return uri?.startsWith("https://") ? uri : null
      })
  )
  return {
    photos: photos.filter((u): u is string => u !== null),
    website: body.websiteUri?.startsWith("http") ? body.websiteUri : "",
    phone: body.internationalPhoneNumber ?? "",
    rating: typeof body.rating === "number" ? body.rating : null,
    ratings: body.userRatingCount ?? 0,
    hours: hoursLine(body.regularOpeningHours?.weekdayDescriptions ?? []),
  }
}

/** The lines a note gets from the map: hours and the Google rating. */
export function detailLines(d: Details): string[] {
  return [
    d.hours ? `- **營業**：${d.hours}` : "",
    d.rating !== null
      ? `- **評分**：Google ${d.rating.toFixed(1)}（${d.ratings.toLocaleString("en-US")} 則）`
      : "",
  ].filter(Boolean)
}

export type Box = [south: number, west: number, north: number, east: number]

/** The map box of an area by its name, for example Hsinchu City, from Google's view of it. */
export async function findArea(
  raw: unknown,
  countryCode: string,
  get: typeof fetch = fetch
): Promise<Box> {
  const name = typeof raw === "string" ? raw.trim().slice(0, 100) : ""
  if (!name)
    throw new InputError(
      "area is the name of a city or region, for example Hsinchu City"
    )
  const key = config().googlePlacesKey
  if (!key)
    throw new InputError("the server has no Google Places key to find the area")
  type Answer = {
    places?: {
      viewport?: {
        low: { latitude: number; longitude: number }
        high: { latitude: number; longitude: number }
      }
    }[]
  }
  let body: Answer
  try {
    const res = await get(
      "https://places.googleapis.com/v1/places:searchText",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": key,
          "x-goog-fieldmask": "places.viewport",
        },
        body: JSON.stringify({
          textQuery: name,
          languageCode: LANGUAGE[countryCode] ?? "en",
          regionCode: countryCode.toUpperCase(),
          pageSize: 1,
        }),
        signal: AbortSignal.timeout(10_000),
      }
    )
    if (!res.ok)
      throw new InputError(
        `Google answered ${res.status} when looking up the area`
      )
    body = (await res.json()) as Answer
  } catch (error) {
    // A timeout or a broken answer is the map's fault, not a server error: say so and let the caller retry.
    if (error instanceof InputError) throw error
    throw new InputError(
      "could not reach Google to look up the area; try again"
    )
  }
  const v = body.places?.[0]?.viewport
  if (!v) throw new InputError(`no area named ${name} on the map`)
  return [v.low.latitude, v.low.longitude, v.high.latitude, v.high.longitude]
}
