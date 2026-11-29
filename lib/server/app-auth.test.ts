import { expect, test } from "bun:test"
import { createHash, randomBytes } from "node:crypto"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A fresh database, and an auth.zyx.tw that says every session stands.
process.env.TRIP_DATA = mkdtempSync(join(tmpdir(), "trip-app-auth-"))
const { createGate } = await import("./gate")
const { config: settings } = await import("./config")
const real = createGate({
  authOrigin: settings().authOrigin,
  app: "trip",
  origin: settings().origin,
  publicKey: settings().authKey,
})
;(globalThis as unknown as { tripGate: unknown }).tripGate = {
  ...real,
  live: async () => true,
}
const { db } = await import("./db")
const { config } = await import("./config")
const { appLink, appSignOut, appToken, startSignIn, viewer, writer } =
  await import("./auth")

const origin = config().origin
db()
  .prepare(
    "insert or ignore into users (id, name, seen_at) values ('u-app', 'App', 0)"
  )
  .run()
const cookieToken = randomBytes(32).toString("base64url")
const hash = (t: string) => createHash("sha256").update(t).digest("hex")
const soon = Date.now() + 3_600_000
db()
  .prepare(
    "insert into logins (token_hash, sid, user_id, created_at, expires_at) values (?, 's1', 'u-app', 0, ?)"
  )
  .run(hash(cookieToken), soon)

const verifier = randomBytes(32).toString("base64url")
const challenge = createHash("sha256").update(verifier).digest("base64url")
const page = (
  method: string,
  headers: Record<string, string> = {},
  c = challenge
) =>
  appLink(new Request(`${origin}/app/link?challenge=${c}`, { method, headers }))
const signedIn = { cookie: `trip_session=${cookieToken}` }
const withBearer = (t: string) =>
  new Request(`${origin}/api/trips/tokyo/shares`, {
    headers: { authorization: `Bearer ${t}` },
  })

async function codeFromPage() {
  const res = await page("POST", { ...signedIn, origin })
  expect(res.status).toBe(303)
  const location = res.headers.get("location")!
  expect(location.startsWith(`${origin}/app/done?code=`)).toBe(true)
  return new URL(location).searchParams.get("code")!
}

test("the page sends a signed-out person to sign in, and back here after", async () => {
  const res = await page("GET")
  expect(res.status).toBe(302)
  expect(res.headers.get("location")).toStartWith(
    `${config().authOrigin}/authorize?app=trip`
  )
  expect(res.headers.get("set-cookie")).toContain(
    `__Host-trip_next=/app/link?challenge=${challenge}`
  )
})

test("a sign-in started on the page forgets an unfinished app sign-in", () => {
  expect(startSignIn().headers.get("set-cookie")).toContain(
    "__Host-trip_next=; Path=/"
  )
})

test("after a rollback an app token is still no cookie: it lives in its own table", async () => {
  const issued = appToken(await codeFromPage(), verifier)!
  const h = hash(issued.token)
  expect(
    db().prepare("select 1 from logins where token_hash = ?").get(h)
  ).toBeUndefined()
  expect(
    db().prepare("select 1 from app_logins where token_hash = ?").get(h)
  ).toBeDefined()
})

test("the page takes only a PKCE challenge, and only its own form", async () => {
  expect((await page("GET", signedIn, "short")).status).toBe(400)
  expect((await page("GET", signedIn)).status).toBe(200)
  expect((await page("HEAD", { ...signedIn, origin })).status).toBe(200)
  expect((await page("POST", signedIn)).status).toBe(403)
  expect(
    (await page("POST", { ...signedIn, origin: "https://evil.example" })).status
  ).toBe(403)
})

test("a code and its verifier give the app a token, once", async () => {
  const code = await codeFromPage()
  expect(appToken(code, randomBytes(32).toString("base64url"))).toBeNull()
  // A wrong verifier spends the code too.
  expect(appToken(code, verifier)).toBeNull()
  const again = await codeFromPage()
  const issued = appToken(again, verifier)!
  expect(issued.expires_at).toBe(soon)
  expect(appToken(again, verifier)).toBeNull()
  expect(await viewer(withBearer(issued.token))).toEqual({
    id: "u-app",
    owner: false,
  })
  expect(await writer(withBearer(issued.token))).toEqual({
    id: "u-app",
    owner: false,
  })
})

test("a page's cookie token is no bearer token, and an app token no cookie", async () => {
  expect(await writer(withBearer(cookieToken))).toBeNull()
  const issued = appToken(await codeFromPage(), verifier)!
  const asCookie = new Request(`${origin}/`, {
    headers: { cookie: `trip_session=${issued.token}` },
  })
  expect(await writer(asCookie)).toBeNull()
})

test("signing the app out ends its token", async () => {
  const issued = appToken(await codeFromPage(), verifier)!
  expect(appSignOut(withBearer(issued.token))).toBe(true)
  expect(await writer(withBearer(issued.token))).toBeNull()
  expect(appSignOut(withBearer(issued.token))).toBe(false)
})
