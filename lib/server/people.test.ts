import { expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A fresh database for this file, set before anything reads the config.
process.env.TRIP_DATA = mkdtempSync(join(tmpdir(), "trip-people-"))
const { db } = await import("./db")
const { canSee } = await import("./auth")
const trips = await import("./trips")
const { visibleTo } = await import("./photos")

const owner = { id: "owner", owner: true }
const mika = { id: "u-mika", owner: false }
const noa = { id: "u-noa", owner: false }
for (const [id, name] of [
  ["u-mika", "Mika"],
  ["u-noa", "Noa"],
])
  db().prepare("insert into users (id, name, seen_at) values (?, ?, ?)").run(id, name, Date.now())

trips.saveTrip({ id: "tokyo", title: "東京", country: "jp", start_date: "2027-01-04", end_date: "2027-01-11" })
trips.saveTrip({ id: "osaka", title: "大阪", country: "jp", start_date: "2027-02-01", end_date: "2027-02-03" })

test("a trip shows to the owner and its members only", () => {
  trips.setMembers("tokyo", ["u-mika"])
  expect(canSee(owner, "osaka")).toBe(true)
  expect(canSee(mika, "tokyo")).toBe(true)
  expect(canSee(mika, "osaka")).toBe(false)
  expect(canSee(noa, "tokyo")).toBe(false)
  expect(trips.listTrips(mika).map((t) => t.id)).toEqual(["tokyo"])
  expect(trips.listTrips(noa)).toEqual([])
  expect(trips.listTrips(owner).length).toBe(2)
})

test("members carry names, the owner first, as plain objects a page can pass on", () => {
  const members = trips.getTrip("tokyo")!.members
  expect(members.every((m) => Object.getPrototypeOf(m) === Object.prototype)).toBe(true)
  expect(members).toEqual([
    { id: "owner", name: "owner" },
    { id: "u-mika", name: "Mika" },
  ])
})

test("a place names who goes; unknown ids are refused", () => {
  const [flight] = trips.addPlaces("tokyo", [{ name: "CI 108", lat: 35.77, lng: 140.38, attendees: ["owner", "u-mika"] }])
  expect(flight.attendees).toEqual([
    { id: "owner", name: "owner" },
    { id: "u-mika", name: "Mika" },
  ])
  expect(() => trips.updatePlace({ id: flight.id, attendees: ["nobody"] })).toThrow(trips.InputError)
  expect(trips.updatePlace({ id: flight.id, attendees: [] }).attendees).toEqual([])
  // A change to another field keeps the list.
  trips.updatePlace({ id: flight.id, attendees: ["u-mika"] })
  expect(trips.updatePlace({ id: flight.id, note: "x" }).attendees.map((p) => p.id)).toEqual(["u-mika"])
})

test("a photo shows only to people who may see a trip that lists it", () => {
  const url = "https://example.com/osaka.jpg"
  trips.addPlaces("osaka", [{ name: "大阪城", day: "2027-02-01", lat: 34.68, lng: 135.52, photos: [url] }])
  expect(visibleTo(url, owner)).toBe(true)
  expect(visibleTo(url, mika)).toBe(false)
  trips.setMembers("osaka", ["u-mika"])
  expect(visibleTo(url, mika)).toBe(true)
  trips.setMembers("osaka", [])
  expect(visibleTo(url, mika)).toBe(false)
})

test("set_trip_members needs the list; an empty one clears it", () => {
  expect(() => trips.setMembers("tokyo", undefined)).toThrow(trips.InputError)
  expect(canSee(mika, "tokyo")).toBe(true)
})

test("renaming a trip keeps its members", () => {
  trips.saveTrip({ id: "tokyo", new_id: "tokyo-2027" })
  expect(canSee(mika, "tokyo-2027")).toBe(true)
  expect(canSee(mika, "tokyo")).toBe(false)
})

test("deleting a trip drops its members", () => {
  trips.deleteTrip("tokyo-2027")
  expect(db().prepare("select count(*) as n from trip_members").get()).toEqual({ n: 0 })
})
