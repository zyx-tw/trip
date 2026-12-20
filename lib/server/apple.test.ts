import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  SignJWT,
  UnsecuredJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
} from "jose"

// A fresh database, and an Apple whose keys this test holds.
process.env.TRIP_DATA = mkdtempSync(join(tmpdir(), "trip-apple-"))
const { privateKey, publicKey } = await generateKeyPair("RS256")
const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" }
;(globalThis as unknown as { tripAppleKeys: unknown }).tripAppleKeys =
  createLocalJWKSet({ keys: [jwk] })
const { APPLE_ISSUER, issueNonce, verifyApple } = await import("./apple")
const { appleSignIn, viewer } = await import("./auth")
const { config } = await import("./config")
const { db } = await import("./db")

const AUD = "tw.zyx.trip"
const hex = (v: string) => createHash("sha256").update(v).digest("hex")

async function token(
  nonce: string,
  claims: Record<string, unknown> = {},
  opts: { exp?: number; key?: CryptoKey | Uint8Array; alg?: string } = {}
) {
  return new SignJWT({ nonce: hex(nonce), ...claims })
    .setProtectedHeader({ alg: opts.alg ?? "RS256", kid: "k1" })
    .setIssuer((claims.iss as string) ?? APPLE_ISSUER)
    .setAudience((claims.aud as string) ?? AUD)
    .setSubject((claims.sub as string) ?? "apple-sub-1")
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? Math.floor(Date.now() / 1000) + 600)
    .sign(opts.key ?? privateKey)
}

test("a token Apple did not sign writes nothing", async () => {
  const before = (
    db().prepare("select count(*) as n from spent_tokens").get() as {
      n: number
    }
  ).n
  for (let i = 0; i < 50; i++) await verifyApple("junk", issueNonce(), AUD)
  expect(
    (
      db().prepare("select count(*) as n from spent_tokens").get() as {
        n: number
      }
    ).n
  ).toBe(before)
})

test("a valid token gives its sub, once per nonce", async () => {
  const n = issueNonce()
  const t = await token(n)
  expect(await verifyApple(t, n, AUD)).toBe("apple-sub-1")
  expect(await verifyApple(t, n, AUD)).toBeNull()
})

test("a nonce this server never signed, or one past its 5 minutes, fails", async () => {
  const n = issueNonce()
  const forged = n.slice(0, -2) + (n.endsWith("AA") ? "BB" : "AA")
  expect(await verifyApple(await token(forged), forged, AUD)).toBeNull()
  const old = issueNonce(Date.now() - 6 * 60_000)
  expect(await verifyApple(await token(old), old, AUD)).toBeNull()
  expect(
    await verifyApple(await token("A".repeat(43)), "A".repeat(43), AUD)
  ).toBeNull()
})

test("handing out nonces stores nothing", () => {
  for (let i = 0; i < 20_000; i++) issueNonce()
  expect(typeof issueNonce()).toBe("string")
})

test("wrong audience, issuer, expiry or nonce claim fail", async () => {
  for (const make of [
    (n: string) => token(n, { aud: "tw.zyx.other" }),
    (n: string) => token(n, { iss: "https://evil.example" }),
    (n: string) => token(n, {}, { exp: Math.floor(Date.now() / 1000) - 600 }),
    (n: string) => token(n, { nonce: hex("other") }),
  ]) {
    const n = issueNonce()
    expect(await verifyApple(await make(n), n, AUD)).toBeNull()
  }
})

test("alg none and HS256 fail", async () => {
  let n = issueNonce()
  const none = new UnsecuredJWT({ nonce: hex(n), sub: "x" })
    .setIssuer(APPLE_ISSUER)
    .setAudience(AUD)
    .setIssuedAt()
    .setExpirationTime("10m")
    .encode()
  expect(await verifyApple(none, n, AUD)).toBeNull()
  n = issueNonce()
  const hs = await token(n, {}, { alg: "HS256", key: new Uint8Array(32) })
  expect(await verifyApple(hs, n, AUD)).toBeNull()
})

test("a key Apple does not hold fails", async () => {
  const other = await generateKeyPair("RS256")
  const n = issueNonce()
  expect(
    await verifyApple(await token(n, {}, { key: other.privateKey }), n, AUD)
  ).toBeNull()
})

const bearer = (t: string) =>
  new Request("http://localhost/api/trips", {
    headers: { authorization: `Bearer ${t}` },
  })

async function signIn(sub: string, name?: string) {
  const n = issueNonce()
  return appleSignIn({
    identity_token: await token(n, { sub }),
    nonce: n,
    name,
  })
}

test("a new Apple ID becomes a new person, never the owner; the same one comes back to it", async () => {
  const first = await signIn("apple-sub-2", "小明")
  if ("error" in first) throw new Error(first.error)
  const who = await viewer(bearer(first.token))
  expect(who?.owner).toBe(false)
  expect(who?.id.startsWith("apple-")).toBe(true)
  const name = db()
    .prepare("select name from users where id = ?")
    .get(who!.id) as { name: string }
  expect(name.name).toBe("小明")
  const again = await signIn("apple-sub-2", "別的名字")
  if ("error" in again) throw new Error(again.error)
  expect((await viewer(bearer(again.token)))?.id).toBe(who!.id)
  expect(
    (
      db().prepare("select name from users where id = ?").get(who!.id) as {
        name: string
      }
    ).name
  ).toBe("小明")
})

test("removing the Apple ID ends its sign-ins", async () => {
  const res = await signIn("apple-sub-3")
  if ("error" in res) throw new Error(res.error)
  const who = await viewer(bearer(res.token))
  db().prepare("delete from apple_ids where user_id = ?").run(who!.id)
  expect(await viewer(bearer(res.token))).toBeNull()
})

test("linking another Apple ID to the person ends the old sign-ins", async () => {
  const res = await signIn("apple-sub-4")
  if ("error" in res) throw new Error(res.error)
  const who = await viewer(bearer(res.token))
  db()
    .prepare("update apple_ids set sub = 'apple-sub-5' where user_id = ?")
    .run(who!.id)
  expect(await viewer(bearer(res.token))).toBeNull()
})

test("list_people tells Apple sign-ups from invited people, also once unlinked", async () => {
  const res = await signIn("apple-sub-listed")
  if ("error" in res) throw new Error(res.error)
  const who = await viewer(bearer(res.token))
  db().prepare("delete from apple_ids where user_id = ?").run(who!.id)
  const { listPeople } = await import("./trips")
  expect(listPeople().find((p) => p.id === who!.id)?.via).toBe("apple")
  const people = listPeople()
  expect(people.find((p) => p.id === "owner")?.via).toBe("auth.zyx.tw")
  expect(
    people.some((p) => p.id.startsWith("apple-") && p.via === "apple")
  ).toBe(true)
})

test("an Apple ID linked to the owner by hand signs in as the owner", async () => {
  db()
    .prepare(
      "insert into apple_ids (sub, user_id, created_at) values ('owner-apple', 'owner', 0)"
    )
    .run()
  const res = await signIn("owner-apple")
  if ("error" in res) throw new Error(res.error)
  expect(await viewer(bearer(res.token))).toEqual({ id: "owner", owner: true })
  db().prepare("delete from apple_ids where sub = 'owner-apple'").run()
  expect(await viewer(bearer(res.token))).toBeNull()
})

test("linking the same Apple ID again does not bring back sign-ins ended by unlinking", async () => {
  const link = db().prepare(
    "insert into apple_ids (sub, user_id, created_at) values ('owner-again', 'owner', 0)"
  )
  link.run()
  const idle = await signIn("owner-again")
  if ("error" in idle) throw new Error(idle.error)
  db().prepare("delete from apple_ids where sub = 'owner-again'").run()
  link.run()
  expect(await viewer(bearer(idle.token))).toBeNull()
  db().prepare("delete from apple_ids where sub = 'owner-again'").run()
})

test("an Apple ID that deleted its account cannot sign up again the same day", async () => {
  const first = await signIn("apple-sub-deleting")
  if ("error" in first) throw new Error(first.error)
  const who = await viewer(bearer(first.token))
  const { deletePerson } = await import("./trips")
  deletePerson(who!.id)
  expect(await viewer(bearer(first.token))).toBeNull()
  const again = await signIn("apple-sub-deleting")
  expect("error" in again && again.status).toBe(429)
})

test("sign-up never makes the owner", async () => {
  const res = await signIn("apple-sub-fresh")
  if ("error" in res) throw new Error(res.error)
  expect((await viewer(bearer(res.token)))?.owner).toBe(false)
})

test("with sign-up off, a new Apple ID is refused and a known one still signs in", async () => {
  expect("token" in (await signIn("apple-sub-known"))).toBe(true)
  const c = config()
  c.appleSignUp = false
  try {
    const res = await signIn("apple-sub-new")
    expect("error" in res && res.status).toBe(403)
    const known = await signIn("apple-sub-known")
    expect("token" in known).toBe(true)
  } finally {
    c.appleSignUp = true
  }
})
