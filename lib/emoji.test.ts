import { expect, test } from "bun:test"

import { placeEmoji } from "./emoji"

const food = (name: string, note = "") =>
  placeEmoji({ category: "food", name, nameZh: "", note })

test("a dish in the name wins, then the first one in the note", () => {
  expect(food("燒肉中山")).toBe("🥩")
  expect(food("牛花", "作者台北燒肉排名第1名。")).toBe("🥩")
  expect(food("麺散", "人氣烏龍麵店，招牌Carbonara烏龍麵")).toBe("🍜")
  expect(food("トミーズ", "在地無人不知的熱狗店，薯條350日圓")).toBe("🌭")
  expect(food("鳥つね 自然洞", "超好吃的親子丼。")).toBe("🍚")
})

test("no dish keeps the category's emoji, and other categories are left alone", () => {
  expect(food("梵", "**營業**：每天 17:00 – 23:00")).toBe("🍜")
  expect(
    placeEmoji({
      category: "sight",
      name: "淺草寺",
      nameZh: "",
      note: "附近有拉麵",
    })
  ).toBe("⛩️")
  expect(
    placeEmoji({ category: "sweets", name: "x", nameZh: "", note: "招牌布丁" })
  ).toBe("🍮")
})
