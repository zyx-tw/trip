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
const USER_AGENT = "trip.zyx.tw (personal trip planner; https://github.com/zyx-tw/trip)"
const MAX_PAGE = 4 * 1024 * 1024

export type Post = {
  url: string
  author: string
  /** The caption as the preview gives it; Instagram cuts it at about 2000 characters. */
  text: string
  images: string[]
}

export type Found = {
  name: string
  address: string
  lat: number
  lng: number
  /** gsi: the Japanese address register; osm: OpenStreetMap. */
  source: "gsi" | "osm"
}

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

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

export function decode(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : whole
    }
    return ENTITIES[code.toLowerCase()] ?? whole
  })
}

/** Every value of a meta tag, by its property or name, in page order. */
function metas(html: string, key: string): string[] {
  const out: string[] = []
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"))
    const k = attr("property") ?? attr("name")
    const v = attr("content")
    if (k && v && (k[2] ?? k[3]).toLowerCase() === key) out.push(decode(v[2] ?? v[3]))
  }
  return out
}

/** The post's author, text and pictures from its preview tags. */
export function parsePost(html: string, url: URL): Post {
  const title = metas(html, "og:title")[0] ?? ""
  const author = title.match(/^(.*?) on (?:Instagram|Threads)\b/)?.[1]?.trim() ?? ""
  const text = (metas(html, "og:description")[0] ?? metas(html, "description")[0] ?? "").trim()
  const images = [...new Set(metas(html, "og:image").filter((u) => u.startsWith("https://")))].slice(0, 6)
  let canonical = new URL(url.pathname, url.origin).toString()
  const og = metas(html, "og:url")[0]
  if (og) {
    try {
      const u = new URL(og)
      if (u.protocol === "https:" && POST_HOSTS.has(u.hostname)) canonical = new URL(u.pathname, u.origin).toString()
    } catch {
      // Keep the address that was fetched.
    }
  }
  return { url: canonical, author, text, images }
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
export async function readPost(raw: unknown, get: typeof fetch = fetch): Promise<Post> {
  let url = postUrl(raw)
  for (let hop = 0; hop < 5; hop++) {
    let res: Response
    try {
      res = await get(url, { headers: { "user-agent": PREVIEW_AGENT }, redirect: "manual", signal: AbortSignal.timeout(10_000) })
    } catch (error) {
      throw new InputError(`${url.hostname} did not answer: ${(error as Error).message}`)
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location")
      if (!next) throw new InputError(`${url.hostname} redirected nowhere`)
      url = postUrl(new URL(next, url).toString())
      continue
    }
    if (!res.ok) throw new InputError(`${url.hostname} answered ${res.status}`)
    const post = parsePost(await readCapped(res), url)
    if (!post.text && !post.images.length) throw new InputError("the post shows nothing without signing in; share a screenshot instead")
    return post
  }
  throw new InputError("too many redirects")
}

/** True for a Japanese street address, which the address register finds to the block. */
export function isAddress(query: string) {
  const q = query.normalize("NFKC").replace(/^〒?\s*\d{3}-?\d{4}\s*/, "")
  return /^(東京都|北海道|(京都|大阪)府|\S{2,3}県)\S*?[市区町村郡]/.test(q)
}

async function fromRegister(address: string, get: typeof fetch): Promise<Found[]> {
  const url = `https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(address)}`
  const res = await get(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`the address register answered ${res.status}`)
  const rows = (await res.json()) as { geometry: { coordinates: [number, number] }; properties: { title: string } }[]
  return rows.slice(0, 5).map((r) => ({
    name: r.properties.title,
    address: r.properties.title,
    lat: r.geometry.coordinates[1],
    lng: r.geometry.coordinates[0],
    source: "gsi" as const,
  }))
}

// OpenStreetMap's search allows one request a second: each search waits for
// the one before it, and holds the next one for a second.
const g = globalThis as unknown as { tripNominatim?: Promise<void> }

function nominatimTurn(): Promise<void> {
  const before = g.tripNominatim ?? Promise.resolve()
  g.tripNominatim = before.then(() => new Promise<void>((r) => setTimeout(r, 1100)))
  return before
}

async function fromMap(name: string, countryCode: string, get: typeof fetch): Promise<Found[]> {
  const q = new URLSearchParams({ q: name, format: "jsonv2", limit: "5", countrycodes: countryCode, "accept-language": "ja" })
  await nominatimTurn()
  const res = await get(`https://nominatim.openstreetmap.org/search?${q}`, {
    headers: { "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`OpenStreetMap answered ${res.status}`)
  const rows = (await res.json()) as { name: string; display_name: string; lat: string; lon: string }[]
  return rows.map((r) => ({
    name: r.name || r.display_name.split(",")[0],
    address: r.display_name,
    lat: Number(r.lat),
    lng: Number(r.lon),
    source: "osm" as const,
  }))
}

/** Candidates for an address or a name, best first. An address goes to the Japanese address register, a name to OpenStreetMap. */
export async function findPlace(raw: unknown, countryCode = "jp", get: typeof fetch = fetch): Promise<{ places: Found[] }> {
  if (typeof raw !== "string" || !raw.trim()) throw new InputError("query is an address or a place's name")
  const query = raw.trim().slice(0, 200)
  try {
    if (countryCode === "jp" && isAddress(query)) {
      const found = await fromRegister(query, get)
      if (found.length) return { places: found }
    }
    return { places: await fromMap(query, countryCode, get) }
  } catch (error) {
    throw new InputError(`the lookup failed: ${(error as Error).message}. Try again in a minute.`)
  }
}
