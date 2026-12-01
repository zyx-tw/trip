import { expect, test } from "bun:test"

import { GET } from "../../app/app/done/route"

test("a sign-in code goes on to the Trip app's scheme; anything else gets a page", () => {
  const code = "a".repeat(43)
  const to = GET(new Request(`https://trip.zyx.tw/app/done?code=${code}`))
  expect(to.status).toBe(302)
  expect(to.headers.get("location")).toBe(`tw.zyx.trip://app/done?code=${code}`)
  for (const bad of ["", "short", `${code}&x=1`, `${"a".repeat(42)}/`, "javascript:alert(1)"]) {
    const page = GET(new Request(`https://trip.zyx.tw/app/done?code=${encodeURIComponent(bad)}`))
    expect(page.status).toBe(200)
    expect(page.headers.get("location")).toBeNull()
  }
})
