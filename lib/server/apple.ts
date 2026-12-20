import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto"
import { type JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from "jose"
import { spendToken } from "./db"

// Sign in with Apple, for the trip app: the app gets an identity token from iOS and sends it here.
// https://developer.apple.com/documentation/signinwithapple/verifying-a-user

export const APPLE_ISSUER = "https://appleid.apple.com"
const NONCE_MS = 5 * 60_000

const g = globalThis as unknown as {
  tripAppleKeys?: JWTVerifyGetKey
  tripNonceKey?: Buffer
}

/** Apple's signing keys, fetched and cached by jose. */
const appleKeys = () =>
  (g.tripAppleKeys ??= createRemoteJWKSet(new URL(`${APPLE_ISSUER}/auth/keys`)))

/** Signs this process's nonces. A restart makes a new key; a nonce from before it fails and the app asks again. */
const nonceKey = () => (g.tripNonceKey ??= randomBytes(32))

export const sha256hex = (value: string) =>
  createHash("sha256").update(value).digest("hex")

const mac = (body: string) =>
  createHmac("sha256", nonceKey()).update(body).digest("base64url")

/**
 * A nonce for one sign-in: 16 random bytes and an expiry, signed. Handing one out stores nothing,
 * so asking for many fills nothing up. The app passes its SHA-256 (hex) to Apple.
 */
export function issueNonce(now = Date.now()): string {
  const body = `${randomBytes(16).toString("base64url")}.${now + NONCE_MS}`
  return `${body}.${mac(body)}`
}

const NONCE = /^[A-Za-z0-9_-]{22}\.[0-9]{13}\.[A-Za-z0-9_-]{43}$/

/** True for a nonce this process signed, within its 5 minutes. Writes nothing. */
function signedNonce(nonce: string): boolean {
  if (!NONCE.test(nonce)) return false
  const at = nonce.lastIndexOf(".")
  const body = nonce.slice(0, at)
  const expires = Number(body.slice(body.indexOf(".") + 1))
  const given = Buffer.from(nonce.slice(at + 1))
  const want = Buffer.from(mac(body))
  if (given.length !== want.length || !timingSafeEqual(given, want))
    return false
  return expires >= Date.now()
}

/** Marks a signed nonce used: true the first time. Called only once Apple's signature checks out. */
function spendNonce(nonce: string): boolean {
  const body = nonce.slice(0, nonce.lastIndexOf("."))
  const expires = Number(body.slice(body.indexOf(".") + 1))
  return spendToken(`apple-nonce:${sha256hex(nonce)}`, expires)
}

/**
 * The Apple user id (sub) of a valid identity token, else null. Valid: signed with RS256 by one
 * of Apple's keys, from Apple, for this app (aud), not expired, and carrying the hash of a nonce
 * this server signed and nobody used.
 */
export async function verifyApple(
  identityToken: unknown,
  nonce: unknown,
  audience: string,
  keys: JWTVerifyGetKey = appleKeys()
): Promise<string | null> {
  if (
    typeof identityToken !== "string" ||
    identityToken.length > 4096 ||
    typeof nonce !== "string"
  )
    return null
  if (!signedNonce(nonce)) return null
  try {
    const { payload } = await jwtVerify(identityToken, keys, {
      issuer: APPLE_ISSUER,
      audience,
      // Apple signs with RSA keys; the algorithm comes from here, never from the token's header.
      algorithms: ["RS256"],
      requiredClaims: ["sub", "exp", "iat", "nonce"],
    })
    if (payload.nonce !== sha256hex(nonce)) return null
    if (
      typeof payload.sub !== "string" ||
      !payload.sub ||
      payload.sub.length > 255
    )
      return null
    // Only a token Apple signed for this app reaches the database: a stranger's junk writes nothing.
    // The insert is atomic, so of two requests with the same token only one gets through.
    return spendNonce(nonce) ? payload.sub : null
  } catch {
    return null
  }
}
