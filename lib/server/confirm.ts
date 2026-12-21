// The confirm step for MCP tools that delete or take away access, the same shape as
// portal's (NYCU-WinLab/portal lib/mcp/confirm.ts): a call with dry_run: true changes
// nothing and returns a preview and a confirm code; the same call with that code runs;
// without a code it is refused with confirm_required, with a code for another call or
// past its expiry with confirm_mismatch. The code is an HMAC over the caller, the tool,
// the exact arguments and an expiry 10 minutes out, so it is stateless and every
// running copy of the server accepts it.
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto"

/** How long a confirm code from a dry run stays good. */
export const CONFIRM_TTL_SECONDS = 10 * 60

/** The 2 arguments a tool with a confirm step takes. */
export const confirmFields = {
  dry_run: {
    type: "boolean",
    description:
      "true: change nothing; return a preview and the confirm code to run it.",
  },
  confirm: {
    type: "string",
    maxLength: 64,
    description:
      "Required to run: the confirm code a dry_run with the same arguments returned, after the person agreed.",
  },
}

export class ConfirmRefusal extends Error {}

/** JSON with object keys sorted, so the same arguments give the same text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map(
        (k) =>
          `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`
      )
      .join(",")}}`
  return JSON.stringify(value) ?? "null"
}

export type Confirmer = {
  /** The key the codes are signed with, derived from a server secret. */
  key: Buffer
  /** Who calls: a code for one caller does not run for another. */
  caller: string
}

export function confirmKey(secret: string, info: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "", info, 32))
}

function mac(c: Confirmer, tool: string, args: unknown, expires: number) {
  return createHmac("sha256", c.key)
    .update(canonical([c.caller, tool, args, expires]))
    .digest("base64url")
    .slice(0, 22)
}

export function confirmCode(
  c: Confirmer,
  tool: string,
  args: unknown,
  now = Date.now()
) {
  const expires = Math.floor(now / 1000) + CONFIRM_TTL_SECONDS
  return { code: `${expires}.${mac(c, tool, args, expires)}`, expires }
}

export function confirmMatches(
  code: string,
  c: Confirmer,
  tool: string,
  args: unknown,
  now = Date.now()
) {
  const match = /^(\d{10})\.([A-Za-z0-9_-]{22})$/.exec(code)
  if (!match) return false
  const expires = Number(match[1])
  const left = expires - Math.floor(now / 1000)
  if (left < 0 || left > CONFIRM_TTL_SECONDS) return false
  const want = Buffer.from(mac(c, tool, args, expires))
  const got = Buffer.from(match[2])
  return want.length === got.length && timingSafeEqual(want, got)
}

type Step = {
  name: string
  title: string
  /** What this exact call would do, in one or two sentences; throws on a bad argument. */
  would: (args: Record<string, unknown>) => string
}

/**
 * A dry run returns the preview; a call without a matching code is refused; a call
 * with one returns the arguments to run with.
 */
export function checkConfirm(
  step: Step,
  c: Confirmer,
  raw: Record<string, unknown>,
  now = Date.now()
): { run: Record<string, unknown> } | { preview: Record<string, unknown> } {
  const { dry_run, confirm, ...rest } = raw
  const args: Record<string, unknown> = JSON.parse(JSON.stringify(rest))
  if (dry_run === true) {
    const would = step.would(args)
    const { code, expires } = confirmCode(c, step.name, args, now)
    return {
      preview: {
        dry_run: true,
        tool: step.name,
        title: step.title,
        would,
        arguments: args,
        confirm: code,
        expires_at: new Date(expires * 1000).toISOString(),
        next: `Nothing was done. Show the person what ${step.name} would do with these arguments. Only once they agree, call ${step.name} again with the same arguments and confirm: "${code}" (good for ${CONFIRM_TTL_SECONDS / 60} minutes).`,
      },
    }
  }
  if (typeof confirm !== "string" || !confirm)
    throw new ConfirmRefusal(
      `confirm_required: ${step.name} deletes data or takes away access, so it needs the person's go-ahead. Call it with dry_run: true and the same arguments, show the person the preview, and once they agree call again with the confirm code it returns. Example: {...same arguments, "dry_run": true}, then {...same arguments, "confirm": "<code from the preview>"}.`
    )
  if (!confirmMatches(confirm, c, step.name, args, now))
    throw new ConfirmRefusal(
      `confirm_mismatch: the confirm code is expired, or was given for other arguments or another tool. The confirm field must be the code a dry run of this exact call returned within ${CONFIRM_TTL_SECONDS / 60} minutes. Call ${step.name} with the same arguments and "dry_run": true again, show the person the new preview, then pass its code as "confirm".`
    )
  return { run: rest }
}
