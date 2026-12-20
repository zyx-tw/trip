import { expect, test } from "bun:test"
import { parseNote } from "./note"

test("bullets, bold, links and figures", () => {
  const blocks = parseNote(
    "Intro\n\n- **Hours**: 10:00 to 18:00\n- [Site](https://example.com) 1/6"
  )
  expect(blocks).toEqual([
    { bullet: false, spans: [{ text: "Intro" }] },
    {
      bullet: true,
      spans: [
        { text: "Hours", bold: true },
        { text: ": " },
        { text: "10:00", figure: true },
        { text: " to " },
        { text: "18:00", figure: true },
      ],
    },
    {
      bullet: true,
      spans: [
        { text: "Site", href: "https://example.com" },
        { text: " " },
        { text: "1/6", figure: true },
      ],
    },
  ])
})

test("only http links", () => {
  expect(
    parseNote("[x](javascript:alert(1))")[0].spans.some((s) => s.href)
  ).toBe(false)
})
