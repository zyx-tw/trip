import { createHash, randomBytes } from "node:crypto"
import { type JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from "jose"

// Sign in with Apple, for the trip app: the app gets an identity token from iOS and sends it here.
// https://developer.apple.com/documentation/signinwithapple/verifying-a-user

export const APPLE_ISSUER = "https://appleid.apple.com"
const NONCE_MS = 5 * 60_000
const MAX_NONCES = 10_000

const g = globalThis as unknown as {
  tripAppleKeys?: JWTVerifyGetKey
  tripAppleNonces?: Map<string, number>
}

/** Apple's signing keys, fetched and cached by jose. */
const appleKeys = () =>
  (g.tripAppleKeys ??= createRemoteJWKSet(
    new URL(`${APPLE_ISSUER}/auth/keys`)
  ))

/** Nonces this server handed out and nobody used yet, by hash. A restart drops them; the app asks again. */
const nonces = (g.tripAppleNonces ??= new Map())

const sha256hex = (value: string) =>
  createHash("sha256").update(value).digest("hex")

/** A nonce for one sign-in. The app passes its SHA-256 (hex) to Apple, which puts it in the token. */
export function issueNonce(): string | null {
  const now = Date.now()
  for (const [k, expires] of nonces) if (expires < now) nonces.delete(k)
  if (nonces.size >= MAX_NONCES) return null
  const nonce = randomBytes(32).toString("base64url")
  nonces.set(sha256hex(nonce), now + NONCE_MS)
  return nonce
}

/** Uses up a nonce: true once for a nonce this server issued, within its 5 minutes. */
function spendNonce(nonce: string): boolean {
  const key = sha256hex(nonce)
  const expires = nonces.get(key)
  nonces.delete(key)
  return expires !== undefined && expires >= Date.now()
}

const NONCE = /^[A-Za-z0-9_-]{43}$/

/**
 * The Apple user id (sub) of a valid identity token, else null. Valid: signed with RS256 by one
 * of Apple's keys, from Apple, for this app (aud), not expired, and carrying the hash of a nonce
 * this server issued and nobody used. The nonce is spent even when the token fails.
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
    typeof nonce !== "string" ||
    !NONCE.test(nonce)
  )
    return null
  if (!spendNonce(nonce)) return null
  try {
    const { payload } = await jwtVerify(identityToken, keys, {
      issuer: APPLE_ISSUER,
      audience,
      // Apple signs with RSA keys; the algorithm comes from here, never from the token's header.
      algorithms: ["RS256"],
      requiredClaims: ["sub", "exp", "iat", "nonce"],
    })
    if (payload.nonce !== sha256hex(nonce)) return null
    if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 255)
      return null
    return payload.sub
  } catch {
    return null
  }
}
