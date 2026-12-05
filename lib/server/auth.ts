import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { sha256hex, verifyApple } from "./apple"
import { config } from "./config"
import { db, spendToken } from "./db"
import { type Gate, GateError, createGate } from "./gate"

const SESSION_COOKIE = "trip_session"
/** Where to go after signing in: only the app's sign-in page asks, so only it may be named. */
// __Host-: no sibling zyx.tw site can set or shadow it, as with the gate's state cookie.
const NEXT_COOKIE = "__Host-trip_next"
const APP_LINK = "/app/link"
/**
 * Where the one-time code goes. iOS hands this address only to an app that trip.zyx.tw names
 * in its apple-app-site-association (webcredentials), unlike a custom scheme any app can claim.
 */
export const APP_CALLBACK_PATH = "/app/done"
const CODE_MS = 60_000
// auth.zyx.tw asks for the passkey again after 7 days for trip (auth/server/apps.ts).
const SESSION_MS = 7 * 86_400_000

const sha256 = (value: string) => createHash("sha256").update(value).digest()

const g = globalThis as unknown as { tripGate?: Gate }

function gate(): Gate {
  const c = config()
  return (g.tripGate ??= createGate({
    authOrigin: c.authOrigin,
    app: "trip",
    origin: c.origin,
    publicKey: c.authKey,
    spend: spendToken,
  }))
}

function readCookie(header: string | null, name: string) {
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=")
    if (at > 0 && part.slice(0, at).trim() === name)
      return part.slice(at + 1).trim()
  }
  return undefined
}

const cookie = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${config().origin.startsWith("https:") ? "; Secure" : ""}`

/** Who is asking. The owner sees every trip; anyone else sees the trips they are a member of. */
export type Viewer = { id: string; owner: boolean }

export const OWNER = "owner"
const owner: Viewer = { id: OWNER, owner: true }

/** The person whose session the cookie header holds, while auth.zyx.tw still holds the one behind it. */
export async function signedIn(
  cookieHeader: string | null
): Promise<Viewer | null> {
  if (config().openDev) return owner
  const token = readCookie(cookieHeader, SESSION_COOKIE)
  if (!token || token.length > 128) return null
  const hash = sha256(token).toString("hex")
  return login(hash, "web")
}

/** A page's sign-in lives in logins, the app's in app_logins; neither is read as the other. */
const TABLE = { web: "logins", app: "app_logins" } as const

async function login(
  hash: string,
  kind: "web" | "app"
): Promise<Viewer | null> {
  const row = db()
    .prepare(
      `select sid, user_id, expires_at, ${kind === "app" ? "kind" : "'zyx'"} as kind from ${TABLE[kind]} where token_hash = ?`
    )
    .get(hash) as
    | { sid: string; user_id: string; expires_at: number; kind: string }
    | undefined
  if (!row || row.expires_at <= Date.now()) return null
  // An Apple sign-in has no auth.zyx.tw session: it stands while its Apple ID still maps to the
  // person. Sign-up never maps an Apple ID to the owner; only the owner's own link in the database does.
  if (row.kind === "apple" && row.sid.startsWith("apple:")) {
    // The sid names the Apple ID behind the sign-in: unlinking it, or linking another, ends it.
    const mapped = db()
      .prepare("select sub from apple_ids where user_id = ?")
      .get(row.user_id) as { sub: string } | undefined
    if (mapped && row.sid === appleSid(mapped.sub))
      return { id: row.user_id, owner: row.user_id === OWNER }
  } else if (row.kind === "zyx" && (await gate().live(row.sid)))
    return { id: row.user_id, owner: row.user_id === OWNER }
  db().prepare(`delete from ${TABLE[kind]} where token_hash = ?`).run(hash)
  return null
}

/** A sign-in started on the page: it forgets any app sign-in left unfinished in this browser. */
export function startSignIn(): Response {
  const res = gate().start()
  res.headers.append("set-cookie", nextCookie("", 0))
  return res
}

/** A sign-in for the app's page: back to it after auth.zyx.tw, through finishSignIn. */
function startAppSignIn(challenge: string): Response {
  const res = gate().start()
  res.headers.append(
    "set-cookie",
    nextCookie(`${APP_LINK}?challenge=${challenge}`, 300)
  )
  return res
}

/** The answer to auth.zyx.tw's form post: a session here, then the app. */
export async function finishSignIn(req: Request): Promise<Response> {
  let grant
  try {
    grant = await gate().callback(req)
  } catch (error) {
    if (error instanceof GateError)
      return new Response(null, { status: error.status })
    throw error
  }
  const now = Date.now()
  if (grant.authTime < now - SESSION_MS)
    return new Response(null, { status: 403 })
  // 7 days from the passkey, not from this callback.
  const expires = Math.min(
    now + SESSION_MS,
    grant.authTime + SESSION_MS,
    grant.expiresAt
  )
  const token = randomBytes(32).toString("base64url")
  db().prepare("delete from logins where expires_at < ?").run(now)
  db().prepare("delete from app_logins where expires_at < ?").run(now)
  // The name follows auth.zyx.tw; it changes there and arrives here at the next sign-in.
  db()
    .prepare(
      "insert into users (id, name, seen_at) values (?, ?, ?) on conflict (id) do update set name = excluded.name, seen_at = excluded.seen_at"
    )
    .run(grant.user.id, grant.user.name, now)
  db()
    .prepare(
      "insert into logins (token_hash, sid, user_id, created_at, expires_at) values (?, ?, ?, ?, ?)"
    )
    .run(sha256(token).toString("hex"), grant.sid, grant.user.id, now, expires)
  const next = readCookie(req.headers.get("cookie"), NEXT_COOKIE)
  const location = next && NEXT.test(next) ? next : "/"
  const headers = new Headers({ location, "cache-control": "no-store" })
  headers.append(
    "set-cookie",
    cookie(token, Math.floor((expires - now) / 1000))
  )
  headers.append("set-cookie", gate().clearState)
  if (next) headers.append("set-cookie", nextCookie("", 0))
  return new Response(null, { status: 303, headers })
}

export function signOut(cookieHeader: string | null): Response {
  const token = readCookie(cookieHeader, SESSION_COOKIE)
  if (token)
    db()
      .prepare("delete from logins where token_hash = ?")
      .run(sha256(token).toString("hex"))
  return new Response(null, {
    status: 303,
    headers: {
      location: "/",
      "set-cookie": cookie("", 0),
      "cache-control": "no-store",
    },
  })
}

const nextCookie = (value: string, maxAge: number) =>
  `${NEXT_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
/** The only place a sign-in may return to besides the home page. */
const NEXT = /^\/app\/link\?challenge=[A-Za-z0-9_-]{43}$/

/** One-time codes for the zyx app, by hash. A restart drops them; the app asks again. */
type Code = {
  challenge: string
  sid: string
  userId: string
  loginExpires: number
  expiresAt: number
}
const codes = ((
  globalThis as unknown as { tripCodes?: Map<string, Code> }
).tripCodes ??= new Map())

/** The challenge must be a PKCE S256 challenge: 43 base64url characters. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/

/**
 * The zyx app's sign-in page, GET: the person signs in here if they have not, then sees one
 * button. POST (that button, from this site only): a one-time code at APP_CALLBACK_PATH.
 */
export async function appLink(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const challenge = url.searchParams.get("challenge") ?? ""
  if (!CHALLENGE.test(challenge))
    return new Response("challenge must be a PKCE S256 challenge", {
      status: 400,
    })
  const token = readCookie(req.headers.get("cookie"), SESSION_COOKIE)
  const hash =
    token && token.length <= 128 ? sha256(token).toString("hex") : null
  const who = hash ? await login(hash, "web") : null
  // Only the button's POST mints a code; GET and HEAD show the button.
  const minting = req.method === "POST"
  if (minting && req.headers.get("origin") !== config().origin)
    return new Response(null, { status: 403 })
  if (!who || !hash) return startAppSignIn(challenge)
  if (!minting) return confirmPage(challenge)
  // Read again: a sign-out may have landed while auth.zyx.tw was asked.
  const row = db()
    .prepare("select sid, expires_at from logins where token_hash = ?")
    .get(hash) as { sid: string; expires_at: number } | undefined
  const now = Date.now()
  if (!row || row.expires_at <= now) return startAppSignIn(challenge)
  for (const [k, c] of codes) if (c.expiresAt < now) codes.delete(k)
  // 60 seconds of codes; more than this is someone pressing the button in a loop.
  let mine = 0
  for (const c of codes.values()) if (c.userId === who.id) mine++
  if (mine >= 10 || codes.size >= 10_000)
    return new Response(null, { status: 429 })
  const code = randomBytes(32).toString("base64url")
  codes.set(sha256(code).toString("hex"), {
    challenge,
    sid: row.sid,
    userId: who.id,
    loginExpires: row.expires_at,
    expiresAt: now + CODE_MS,
  })
  return new Response(null, {
    status: 303,
    headers: {
      location: `${config().origin}${APP_CALLBACK_PATH}?code=${code}`,
      "cache-control": "no-store",
    },
  })
}

function confirmPage(challenge: string): Response {
  // ui.zyx.tw's light tokens and its solid 40px button, as on auth.zyx.tw.
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<title>trip.zyx.tw</title><style>body{font:16px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;display:grid;place-items:center;min-height:100svh;margin:0;background:oklch(0.993 0.001 90);color:oklch(0.24 0.012 60)}
form{display:grid;gap:16px;justify-items:center}p{margin:0;color:oklch(0.5 0.01 70)}
button{font:inherit;font-weight:500;height:40px;padding:0 16px;border-radius:10px;border:0;background:oklch(0.24 0.012 60);color:oklch(0.993 0.001 90);cursor:pointer}</style></head>
<body><form method="post" action="${APP_LINK}?challenge=${challenge}"><p>to the zyx app</p><button>Allow</button></form></body></html>`
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-frame-options": "DENY",
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    },
  })
}

/** Trades a one-time code and its PKCE verifier for the app's token, which lasts as long as the page's sign-in. */
export function appToken(
  code: unknown,
  verifier: unknown
): { token: string; expires_at: number } | null {
  if (
    typeof code !== "string" ||
    typeof verifier !== "string" ||
    code.length > 128 ||
    verifier.length < 43 ||
    verifier.length > 128
  )
    return null
  const key = sha256(code).toString("hex")
  const c = codes.get(key)
  codes.delete(key)
  const now = Date.now()
  if (!c || c.expiresAt < now || c.loginExpires <= now) return null
  const challenge = createHash("sha256").update(verifier).digest("base64url")
  if (!timingSafeEqual(Buffer.from(challenge), Buffer.from(c.challenge)))
    return null
  const token = randomBytes(32).toString("base64url")
  db()
    .prepare(
      "insert into app_logins (token_hash, sid, user_id, created_at, expires_at) values (?, ?, ?, ?, ?)"
    )
    .run(sha256(token).toString("hex"), c.sid, c.userId, now, c.loginExpires)
  return { token, expires_at: c.loginExpires }
}

/**
 * The sid of an Apple sign-in: a hash of the Apple ID behind it. Unlinking the Apple ID, or linking
 * another, ends it. A hash, since a release before Apple sign-in sends a sid to auth.zyx.tw.
 */
const appleSid = (sub: string) => `apple:${sha256hex(sub)}`

// An Apple sign-in in the app lasts 30 days; the app asks Apple again after that.
const APPLE_SESSION_MS = 30 * 86_400_000
const NAME_MAX = 40

/**
 * Signs the trip app in with an Apple identity token and the nonce behind it. A known Apple ID
 * signs in as its person; a new one becomes a new person, when sign-up is on, never the owner.
 * The owner's Apple ID signs in as the owner once linked by hand (README, Sign-in).
 */
export async function appleSignIn(body: {
  identity_token?: unknown
  nonce?: unknown
  name?: unknown
}): Promise<
  | { token: string; expires_at: number }
  | { error: string; status: number }
> {
  const sub = await verifyApple(
    body.identity_token,
    body.nonce,
    config().appleClientId
  )
  if (!sub) return { error: "Apple sign-in failed; try again", status: 401 }
  const d = db()
  const now = Date.now()
  let userId = (
    d.prepare("select user_id from apple_ids where sub = ?").get(sub) as
      | { user_id: string }
      | undefined
  )?.user_id
  if (!userId) {
    if (!config().appleSignUp)
      return { error: "sign-up is closed", status: 403 }
    const deleted = d
      .prepare("select deleted_at from deleted_apple_ids where sub_hash = ?")
      .get(sha256hex(sub)) as { deleted_at: number } | undefined
    if (deleted && deleted.deleted_at > now - 86_400_000)
      return { error: "this Apple ID deleted its account today; sign up again tomorrow", status: 429 }
    const given =
      typeof body.name === "string" ? body.name.trim().slice(0, NAME_MAX) : ""
    // Ids of their own: an Apple sign-in can never name an existing person, the owner least of all.
    userId = `apple-${randomBytes(12).toString("base64url")}`
    d.exec("begin")
    try {
      d.prepare("insert into users (id, name, seen_at) values (?, ?, ?)").run(
        userId,
        given || "旅伴",
        now
      )
      d.prepare(
        "insert into apple_ids (sub, user_id, created_at) values (?, ?, ?)"
      ).run(sub, userId, now)
      d.exec("commit")
    } catch (error) {
      d.exec("rollback")
      throw error
    }
  } else {
    d.prepare("update users set seen_at = ? where id = ?").run(now, userId)
  }
  d.prepare("delete from app_logins where expires_at < ?").run(now)
  const token = randomBytes(32).toString("base64url")
  const expires = now + APPLE_SESSION_MS
  d.prepare(
    "insert into app_logins (token_hash, sid, user_id, created_at, expires_at, kind) values (?, ?, ?, ?, ?, 'apple')"
  ).run(
    sha256(token).toString("hex"),
    appleSid(sub),
    userId,
    now,
    expires
  )
  return { token, expires_at: expires }
}

/** Ends the app's sign-in that the request carries. */
export function appSignOut(req: Request): boolean {
  const header = req.headers.get("authorization")
  if (!header?.startsWith("Bearer ") || header.length > 200) return false
  return (
    db()
      .prepare("delete from app_logins where token_hash = ?")
      .run(sha256(header.slice(7)).toString("hex")).changes > 0
  )
}

/** The person whose zyx app token the request carries. */
async function app(req: Request): Promise<Viewer | null> {
  const header = req.headers.get("authorization")
  if (!header?.startsWith("Bearer ") || header.length > 200) return null
  return login(sha256(header.slice(7)).toString("hex"), "app")
}

function bearer(req: Request, expected: string | null): boolean {
  const header = req.headers.get("authorization")
  if (!expected || !header?.startsWith("Bearer ")) return false
  return timingSafeEqual(sha256(header.slice(7)), sha256(expected))
}

/** True when the request carries the MCP token. Only a header counts, never a cookie. */
export const hasToken = (req: Request) => bearer(req, config().token)

/**
 * Who may read: the owner through the MCP token or the read-only token (the owner's app),
 * else the person signed in on the page. Null: nobody.
 */
export async function viewer(req: Request): Promise<Viewer | null> {
  if (bearer(req, config().token) || bearer(req, config().readToken))
    return owner
  return (await app(req)) ?? signedIn(req.headers.get("cookie"))
}

/**
 * Who may add to a trip: the owner through the MCP token, else the person signed in, on the
 * page or in the zyx app. Never the read-only token.
 */
export async function writer(req: Request): Promise<Viewer | null> {
  if (bearer(req, config().token)) return owner
  return (await app(req)) ?? signedIn(req.headers.get("cookie"))
}

/** True when the viewer may see this trip: the owner, or one of its members. */
export function canSee(who: Viewer, tripId: string): boolean {
  if (who.owner) return true
  return (
    db()
      .prepare("select 1 from trip_members where trip_id = ? and user_id = ?")
      .get(tripId, who.id) !== undefined
  )
}
