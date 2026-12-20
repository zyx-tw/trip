import { CATEGORY_EMOJI, type Category } from "./types"

/** Dishes and drinks by the words that name them, in Chinese, Japanese and English. */
const DISHES: Partial<Record<Category, [RegExp, string][]>> = {
  food: [
    [/燒肉|焼肉|烤肉|やきにく|yakiniku|bbq/i, "🥩"],
    [/牛排|ステーキ|steak|牛かつ|牛カツ/i, "🥩"],
    [/壽司|寿司|すし|鮨|sushi/i, "🍣"],
    [/拉麵|ラーメン|らーめん|ramen|沾麵|つけ麺/i, "🍜"],
    [/烏龍麵|うどん|udon|蕎麥|そば|soba|牛肉麵/i, "🍜"],
    [/燒鳥|焼鳥|焼き鳥|やきとり|串燒|串焼/i, "🍢"],
    [/天婦羅|天ぷら|tempura/i, "🍤"],
    [/炸豬排|豬排|とんかつ|トンカツ|katsu/i, "🐷"],
    [/鰻|うなぎ|unagi/i, "🐟"],
    [/海鮮|魚市場|刺身|さしみ|生魚片/i, "🐟"],
    [/螃蟹|蟹|かに|カニ/i, "🦀"],
    [/生蠔|牡蠣|かき|oyster/i, "🦪"],
    [/章魚燒|たこ焼|たこやき/i, "🐙"],
    [/大阪燒|お好み焼|文字燒|もんじゃ/i, "🥞"],
    [/咖哩|カレー|curry/i, "🍛"],
    [/火鍋|鍋|しゃぶ|涮涮|壽喜燒|すき焼/i, "🍲"],
    [/餃子|ぎょうざ|小籠包|包子|dumpling/i, "🥟"],
    [/親子丼|丼|どんぶり|飯糰|おにぎり/i, "🍚"],
    [/蛋包飯|オムライス|omurice|早午餐|brunch|早餐/i, "🍳"],
    [/定食|便當|弁当/i, "🍱"],
    [/漢堡|ハンバーガー|burger/i, "🍔"],
    [/熱狗|ホットドッグ|hot ?dog/i, "🌭"],
    [/披薩|ピザ|pizza/i, "🍕"],
    [/義大利麵|パスタ|pasta|spaghetti/i, "🍝"],
    [/炸雞|唐揚|からあげ|fried chicken/i, "🍗"],
    [/麵包|パン|bakery|ベーカリー/i, "🍞"],
    [/居酒屋|izakaya/i, "🏮"],
  ],
  sweets: [
    [/冰淇淋|アイス|ice ?cream|gelato|霜淇淋|ソフトクリーム/i, "🍦"],
    [/布丁|プリン|pudding/i, "🍮"],
    [/甜甜圈|ドーナツ|donut|doughnut/i, "🍩"],
    [/糰子|団子|だんご|和菓子|大福|麻糬/i, "🍡"],
    [/刨冰|かき氷|shaved ice/i, "🍧"],
    [/鬆餅|パンケーキ|pancake/i, "🥞"],
    [/可頌|クロワッサン|croissant|麵包|パン|bakery/i, "🥐"],
    [/巧克力|チョコ|chocolate/i, "🍫"],
    [/餅乾|クッキー|cookie/i, "🍪"],
  ],
  bar: [
    [/清酒|日本酒|酒藏|sake/i, "🍶"],
    [/葡萄酒|紅酒|ワイン|wine/i, "🍷"],
    [/調酒|カクテル|cocktail/i, "🍸"],
    [/威士忌|ウイスキー|whisky|whiskey/i, "🥃"],
  ],
}

/** The opening of a note: where a post names the dish, before opening hours and ratings. */
const NOTE_HEAD = 60

/** The earliest dish named in a text, else null. */
function dishIn(text: string, rules: [RegExp, string][]): string | null {
  let best: { at: number; emoji: string } | null = null
  for (const [re, emoji] of rules) {
    const at = text.search(re)
    if (at >= 0 && (!best || at < best.at)) best = { at, emoji }
  }
  return best?.emoji ?? null
}

/** A place's emoji: its dish when the name or the note's opening names one, else its category's. */
export function placeEmoji(p: {
  category: Category
  name: string
  nameZh: string
  note: string
}): string {
  const rules = DISHES[p.category]
  if (rules) {
    const found =
      dishIn(`${p.nameZh} ${p.name}`, rules) ??
      dishIn(p.note.slice(0, NOTE_HEAD), rules)
    if (found) return found
  }
  return CATEGORY_EMOJI[p.category]
}
