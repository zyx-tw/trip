import { expect, test } from "bun:test"
import { DAILY, allow } from "./quota"

test("a person stops at the daily cap; the owner never does", () => {
  const who = { id: "q-user", owner: false }
  for (let i = 0; i < DAILY.share; i++) expect(allow(who, "share")).toBe(true)
  expect(allow(who, "share")).toBe(false)
  expect(allow({ id: "q-other", owner: false }, "share")).toBe(true)
  const owner = { id: "owner", owner: true }
  for (let i = 0; i < DAILY.share + 5; i++)
    expect(allow(owner, "share")).toBe(true)
})
