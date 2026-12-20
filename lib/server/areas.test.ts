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
  const t = trips.saveTrip({
    id: "hsinchu",
    title: "新竹",
    country: "tw",
    area: "新竹市",
    area_box: HSINCHU,
  })
  expect(t.startDate).toBe("")
  expect(t.endDate).toBe("")
  expect(t.area).toBe("新竹市")
  expect(t.areaBox).toEqual(HSINCHU)
  expect(() =>
    trips.saveTrip({ id: "nowhere", title: "x", country: "tw" })
  ).toThrow()
  expect(() =>
    trips.saveTrip({
      id: "half",
      title: "x",
      country: "tw",
      start_date: "2027-01-01",
    })
  ).toThrow()
  expect(() =>
    trips.saveTrip({
      id: "bad",
      title: "x",
      country: "tw",
      area: "x",
      area_box: [25, 121, 24, 122],
    })
  ).toThrow()
})

test("an area trip shows the saved places inside its box only", () => {
  trips.addPlaces(null, [
    { name: "城隍廟", lat: 24.8045, lng: 120.9655, country: "tw" },
    { name: "台北101", lat: 25.0339, lng: 121.5645, country: "tw" },
  ])
  const names = trips.getTrip("hsinchu")!.places.map((p) => p.name)
  expect(names).toEqual(["城隍廟"])
  // A trip without an area still shows every saved place in its country.
  trips.saveTrip({
    id: "tw-trip",
    title: "台灣",
    country: "tw",
    start_date: "2027-03-01",
    end_date: "2027-03-02",
  })
  const all = trips.getTrip("tw-trip")!.places.map((p) => p.name)
  expect(all).toContain("城隍廟")
  expect(all).toContain("台北101")
  trips.deleteTrip("tw-trip")
})

test("a place in an area trip cannot take a day", () => {
  expect(() =>
    trips.addPlaces("hsinchu", [
      { name: "x", lat: 24.8, lng: 120.9, day: "2027-01-01" },
    ])
  ).toThrow(/covers an area/)
  expect(
    trips.addPlaces("hsinchu", [{ name: "y", lat: 24.8, lng: 120.9 }]).length
  ).toBe(1)
})

test("a trip has dates or an area, and one replaces the other", () => {
  expect(() => trips.saveTrip({ id: "hsinchu", area: "" })).toThrow()
  expect(() =>
    trips.saveTrip({
      id: "hsinchu",
      start_date: "2027-04-01",
      end_date: "2027-04-02",
      area: "新竹市",
      area_box: HSINCHU,
    })
  ).toThrow(/not both/)
  expect(() =>
    trips.saveTrip({
      id: "both",
      title: "x",
      country: "tw",
      start_date: "2027-04-01",
      end_date: "2027-04-02",
      area: "新竹市",
      area_box: HSINCHU,
    })
  ).toThrow(/not both/)
  const dated = trips.saveTrip({
    id: "hsinchu",
    start_date: "2027-04-01",
    end_date: "2027-04-02",
  })
  expect(dated.area).toBe("")
  expect(dated.areaBox).toBeNull()
  trips.addPlaces("hsinchu", [
    { name: "planned", lat: 24.8, lng: 120.9, day: "2027-04-01" },
  ])
  const back = trips.saveTrip({
    id: "hsinchu",
    area: "新竹市",
    area_box: HSINCHU,
  })
  expect(back.startDate).toBe("")
  expect(back.areaBox).toEqual(HSINCHU)
  // The planned place lost its day and went back to the saved places, inside the box.
  expect(
    trips.getTrip("hsinchu")!.places.find((p) => p.name === "planned")?.day
  ).toBeNull()
  // A failed rename writes nothing.
  trips.saveTrip({
    id: "taken",
    title: "x",
    country: "tw",
    start_date: "2027-05-01",
    end_date: "2027-05-02",
  })
  expect(() =>
    trips.saveTrip({
      id: "hsinchu",
      start_date: "2027-04-01",
      end_date: "2027-04-02",
      new_id: "taken",
    })
  ).toThrow(/exists/)
  expect(trips.getTrip("hsinchu")!.startDate).toBe("")
  // A new country needs the area again.
  expect(() => trips.saveTrip({ id: "hsinchu", country: "jp" })).toThrow(
    /area again/
  )
  trips.deleteTrip("taken")
  // Bun runs every test file against one database: leave no trip behind for the others.
  trips.deleteTrip("hsinchu")
})
