// A place's note is a small part of Markdown: one paragraph or one "- " bullet per line,
// **bold**, and [text](https://...) links. Dates (M/D) and times (H:MM) are picked out
// so they can stand out. Nothing else is read as Markdown, so no images or raw HTML.

export type Span = {
  text: string
  bold?: boolean
  href?: string
  figure?: boolean
}
export type Block = { bullet: boolean; spans: Span[] }

const INLINE =
  /\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(\d{1,2}\/\d{1,2}|\d{1,2}:\d{2})/g

/** The note's lines as paragraphs and bullets, each split into styled spans. */
export function parseNote(note: string): Block[] {
  return note
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const bullet = /^[-*•] /.test(line)
      return { bullet, spans: spans(bullet ? line.slice(2).trim() : line) }
    })
}

function spans(text: string): Span[] {
  const out: Span[] = []
  let last = 0
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) })
    if (m[1] !== undefined) out.push({ text: m[1], bold: true })
    else if (m[2] !== undefined) out.push({ text: m[2], href: m[3] })
    else out.push({ text: m[4], figure: true })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}
