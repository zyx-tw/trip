import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { config } from "./config"
import { db, spendToken } from "./db"
import { type Gate, GateError, createGate } from "./gate"

const SESSION_COOKIE = "trip_session"
// auth.zyx.tw asks for the passkey again after 7 days for trip (auth/server/apps.ts).
const SESSION_MS = 7 * 86_400_000

const sha256 = (value: string) => createHash("sha256").update(value).digest()

const g = globalThis as unknown as { tripGate?: Gate }

function gate(): Gate {
  const c = config()
  return (g.tripGate ??= createGate({ authOrigin: c.authOrigin, app: "trip", origin: c.origin, publicKey: c.authKey, spend: spendToken }))
}

function readCookie(header: string | null, name: string) {
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=")
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim()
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
export async function signedIn(cookieHeader: string | null): Promise<Viewer | null> {
  if (config().openDev) return owner
  const token = readCookie(cookieHeader, SESSION_COOKIE)
  if (!token || token.length > 128) return null
  const hash = sha256(token).toString("hex")
  const row = db().prepare("select sid, user_id, expires_at from logins where token_hash = ?").get(hash) as
    | { sid: string; user_id: string; expires_at: number }
    | undefined
  if (!row || row.expires_at <= Date.now()) return null
  if (await gate().live(row.sid)) return { id: row.user_id, owner: row.user_id === OWNER }
  db().prepare("delete from logins where token_hash = ?").run(hash)
  return null
}

export const startSignIn = () => gate().start()

/** The answer to auth.zyx.tw's form post: a session here, then the app. */
export async function finishSignIn(req: Request): Promise<Response> {
  let grant
  try {
    grant = await gate().callback(req)
  } catch (error) {
    if (error instanceof GateError) return new Response(null, { status: error.status })
    throw error
  }
  const now = Date.now()
  if (grant.authTime < now - SESSION_MS) return new Response(null, { status: 403 })
  // 7 days from the passkey, not from this callback.
  const expires = Math.min(now + SESSION_MS, grant.authTime + SESSION_MS, grant.expiresAt)
  const token = randomBytes(32).toString("base64url")
  db().prepare("delete from logins where expires_at < ?").run(now)
  // The name follows auth.zyx.tw; it changes there and arrives here at the next sign-in.
  db().prepare("insert into users (id, name, seen_at) values (?, ?, ?) on conflict (id) do update set name = excluded.name, seen_at = excluded.seen_at").run(grant.user.id, grant.user.name, now)
  db().prepare("insert into logins (token_hash, sid, user_id, created_at, expires_at) values (?, ?, ?, ?, ?)").run(sha256(token).toString("hex"), grant.sid, grant.user.id, now, expires)
  const headers = new Headers({ location: "/", "cache-control": "no-store" })
  headers.append("set-cookie", cookie(token, Math.floor((expires - now) / 1000)))
  headers.append("set-cookie", gate().clearState)
  return new Response(null, { status: 303, headers })
}

export function signOut(cookieHeader: string | null): Response {
  const token = readCookie(cookieHeader, SESSION_COOKIE)
  if (token) db().prepare("delete from logins where token_hash = ?").run(sha256(token).toString("hex"))
  return new Response(null, { status: 303, headers: { location: "/", "set-cookie": cookie("", 0), "cache-control": "no-store" } })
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
  if (bearer(req, config().token) || bearer(req, config().readToken)) return owner
  return signedIn(req.headers.get("cookie"))
}

/**
 * Who may add to a trip: the owner through the MCP token, else the person signed in.
 * Never the read-only token, which an app keeps on a phone.
 */
export async function writer(req: Request): Promise<Viewer | null> {
  if (bearer(req, config().token)) return owner
  return signedIn(req.headers.get("cookie"))
}

/** True when the viewer may see this trip: the owner, or one of its members. */
export function canSee(who: Viewer, tripId: string): boolean {
  if (who.owner) return true
  return db().prepare("select 1 from trip_members where trip_id = ? and user_id = ?").get(tripId, who.id) !== undefined
}
