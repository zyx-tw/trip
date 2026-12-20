import { describe, expect, test } from "bun:test"
import { when } from "./params"
import { decodePolyline } from "./routing"
import { parseBbox } from "./stations"

describe("parseBbox", () => {
  test("reads south,west,north,east", () => {
    expect(parseBbox("35.6,139.7,35.7,139.8")).toEqual({
      south: 35.6,
      west: 139.7,
      north: 35.7,
      east: 139.8,
    })
  })
  test("refuses a box turned inside out or out of range", () => {
    expect(parseBbox("35.7,139.7,35.6,139.8")).toBeNull()
    expect(parseBbox("35.6,139.7,95,139.8")).toBeNull()
    expect(parseBbox("a,b,c,d")).toBeNull()
    expect(parseBbox(",,0.01,0.01")).toBeNull()
    expect(parseBbox("1e1,139.7,35.7,139.8")).toBeNull()
    expect(parseBbox(null)).toBeNull()
  })
})

describe("decodePolyline", () => {
  test("decodes Google's example at precision 5 as [lng, lat]", () => {
    expect(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@", 5)).toEqual([
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ])
  })
})

describe("when", () => {
  test("takes a real day and time, else now", () => {
    const q = new URLSearchParams({ day: "2026-12-01", time: "09:05" })
    expect(when(q, "Asia/Tokyo")).toEqual({ day: "2026-12-01", time: "09:05" })
    expect(when(new URLSearchParams(), "Asia/Tokyo")?.time).toMatch(
      /^\d\d:\d\d$/
    )
  })
  test("refuses a day or time that does not exist", () => {
    expect(
      when(new URLSearchParams({ day: "2026-02-30" }), "Asia/Tokyo")
    ).toBeNull()
    expect(
      when(new URLSearchParams({ time: "24:00" }), "Asia/Tokyo")
    ).toBeNull()
  })
})
