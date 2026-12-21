import { expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A fresh database for this file, set before anything reads the config.
process.env.TRIP_DATA = mkdtempSync(join(tmpdir(), "trip-mcp-"))
const { handleMcp } = await import("./mcp")
const trips = await import("./trips")
const { version } = (await import("../../package.json")).default

const META = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientInfo": { name: "test", version: "0" },
  "io.modelcontextprotocol/clientCapabilities": {},
}
const rpc = async (
  method: string,
  params: Record<string, unknown> = {},
  headers: Record<string, string> = { "mcp-protocol-version": "2025-11-25" }
) => {
  const r = await handleMcp(
    new Request("http://trip.test/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    })
  )
  return { status: r.status, body: await r.json().catch(() => null) }
}
const modern = (method: string, params: Record<string, unknown> = {}) =>
  rpc(
    method,
    { ...params, _meta: META },
    {
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": method,
      ...(typeof params.name === "string" && { "mcp-name": params.name }),
    }
  )
const call = async (name: string, args: Record<string, unknown>) =>
  (await rpc("tools/call", { name, arguments: args })).body.result

const init = (v: string) =>
  rpc("initialize", {
    protocolVersion: v,
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  })

test("both protocol eras, and an unknown version is not echoed", async () => {
  const first = (await init("2025-11-25")).body.result
  expect(first.protocolVersion).toBe("2025-11-25")
  expect(first.serverInfo.version).toBe(version)
  expect((await init("1999-01-01")).body.result.protocolVersion).toBe(
    "2025-11-25"
  )
  expect(
    (await rpc("tools/list", {}, { "mcp-protocol-version": "1999-01-01" }))
      .status
  ).toBe(400)
  const discover = (await modern("server/discover")).body.result
  expect(discover.supportedVersions).toEqual(["2026-07-28"])
  const listed = await modern("tools/call", {
    name: "list_trips",
    arguments: {},
  })
  expect(listed.body.result.isError).toBeUndefined()
})

test("every tool has a title, both hints and a strict input", async () => {
  const { tools } = (await modern("tools/list")).body.result
  expect(tools.length).toBe(18)
  for (const t of tools) {
    expect(t.title).toBeTruthy()
    expect(typeof t.annotations.readOnlyHint).toBe("boolean")
    expect(typeof t.annotations.destructiveHint).toBe("boolean")
    expect(t.inputSchema.additionalProperties).toBe(false)
  }
})

test("an unknown tool is a JSON-RPC error; an extra argument is refused", async () => {
  const unknown = await rpc("tools/call", { name: "nope", arguments: {} })
  expect(unknown.body.error.code).toBe(-32602)
  expect((await call("list_trips", { bogus: 1 })).isError).toBe(true)
})

test("delete_trip, delete_places and set_trip_members run only with a confirm code from a dry run", async () => {
  trips.saveTrip({
    id: "kyoto",
    title: "京都",
    country: "jp",
    start_date: "2027-03-01",
    end_date: "2027-03-03",
  })
  const added = trips.addPlaces("kyoto", [
    { name: "金閣寺", name_zh: "金閣寺", lat: 35.0394, lng: 135.7292 },
  ]) as { id: string }[]
  const ids = added.map((p) => p.id)
  const json = (r: { content: { text: string }[] }) =>
    JSON.parse(r.content[0].text)

  // Without a code: refused, nothing changes.
  const bare = await call("delete_places", { ids })
  expect(bare.isError).toBe(true)
  expect(bare.content[0].text).toStartWith("confirm_required:")
  expect(trips.getTrip("kyoto")!.places.length).toBe(1)

  // A dry run changes nothing and returns the preview, the same fields as portal's.
  const dry = await call("delete_places", { ids, dry_run: true })
  expect(dry.isError).toBeUndefined()
  const preview = json(dry)
  expect(Object.keys(preview).sort()).toEqual(
    [
      "arguments",
      "confirm",
      "dry_run",
      "expires_at",
      "next",
      "title",
      "tool",
      "would",
    ].sort()
  )
  expect(preview).toMatchObject({
    dry_run: true,
    tool: "delete_places",
    arguments: { ids },
  })
  expect(preview.would).toContain("金閣寺")
  expect(trips.getTrip("kyoto")!.places.length).toBe(1)

  // A code for other arguments, or a made-up one: confirm_mismatch.
  const other = await call("set_trip_members", {
    trip: "kyoto",
    people: [],
    confirm: preview.confirm,
  })
  expect(other.content[0].text).toStartWith("confirm_mismatch:")
  expect(
    (
      await call("delete_places", {
        ids,
        confirm: "1999999999.aaaaaaaaaaaaaaaaaaaaaa",
      })
    ).content[0].text
  ).toStartWith("confirm_mismatch:")

  const members = json(
    await call("set_trip_members", { trip: "kyoto", people: [], dry_run: true })
  )
  expect(members.would).toContain("京都")

  const trip = json(await call("delete_trip", { trip: "kyoto", dry_run: true }))
  expect(trip.would).toContain("1 places")
  expect(trips.getTrip("kyoto")).not.toBeNull()

  // The code from the dry run runs exactly that call.
  expect(
    (await call("delete_places", { ids, confirm: preview.confirm })).isError
  ).toBeUndefined()
  expect(trips.getTrip("kyoto")!.places.length).toBe(0)
  const again = json(
    await call("delete_trip", { trip: "kyoto", dry_run: true })
  )
  expect(
    (await call("delete_trip", { trip: "kyoto", confirm: again.confirm }))
      .isError
  ).toBeUndefined()
  expect(trips.getTrip("kyoto")).toBeNull()
})
