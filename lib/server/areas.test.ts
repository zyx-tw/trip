import { expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A fresh database for this file, set before anything reads the config.
process.env.TRIP_DATA = mkdtempSync(join(tmpdir(), "trip-areas-"))
const trips = await import("./trips")

// Roughly Hsinchu City.
const HSINCHU: [number, number, number, number] = [24.72, 120.88, 24.86, 121.03]

test("an area trip needs no dates and keeps its box", () => {
  const t = trips.saveTrip({ id: "hsinchu", title: "新竹", country: "tw", area: "新竹市", area_box: HSINCHU })
  expect(t.startDate).toBe("")
  expect(t.endDate).toBe("")
  expect(t.area).toBe("新竹市")
  expect(t.areaBox).toEqual(HSINCHU)
  expect(() => trips.saveTrip({ id: "nowhere", title: "x", country: "tw" })).toThrow()
  expect(() => trips.saveTrip({ id: "half", title: "x", country: "tw", start_date: "2027-01-01" })).toThrow()
  expect(() => trips.saveTrip({ id: "bad", title: "x", country: "tw", area: "x", area_box: [25, 121, 24, 122] })).toThrow()
})

test("an area trip shows the saved places inside its box only", () => {
  trips.addPlaces(null, [
    { name: "城隍廟", lat: 24.8045, lng: 120.9655, country: "tw" },
    { name: "台北101", lat: 25.0339, lng: 121.5645, country: "tw" },
  ])
  const names = trips.getTrip("hsinchu")!.places.map((p) => p.name)
  expect(names).toEqual(["城隍廟"])
  // A trip without an area still shows every saved place in its country.
  trips.saveTrip({ id: "tw-trip", title: "台灣", country: "tw", start_date: "2027-03-01", end_date: "2027-03-02" })
  const all = trips.getTrip("tw-trip")!.places.map((p) => p.name)
  expect(all).toContain("城隍廟")
  expect(all).toContain("台北101")
  trips.deleteTrip("tw-trip")
})

test("a place in an area trip cannot take a day", () => {
  expect(() => trips.addPlaces("hsinchu", [{ name: "x", lat: 24.8, lng: 120.9, day: "2027-01-01" }])).toThrow(/covers an area/)
  expect(trips.addPlaces("hsinchu", [{ name: "y", lat: 24.8, lng: 120.9 }]).length).toBe(1)
})

test("clearing the area of a trip without dates is refused", () => {
  expect(() => trips.saveTrip({ id: "hsinchu", area: "" })).toThrow()
  const t = trips.saveTrip({ id: "hsinchu", start_date: "2027-04-01", end_date: "2027-04-02", area: "" })
  expect(t.area).toBe("")
  expect(t.areaBox).toBeNull()
  // Bun runs every test file against one database: leave no trip behind for the others.
  trips.deleteTrip("hsinchu")
})
