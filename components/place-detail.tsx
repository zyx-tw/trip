"use client"

import { Photo } from "@/components/photo"
import type { Place } from "@/lib/types"
import { cn } from "@/lib/utils"

type Link = { label: string; url: string }

/** What an opened place shows: its photos, note, address and links. */
export function PlaceDetail({
  place,
  links,
}: {
  place: Place
  links: Link[]
}) {
  return (
    <>
      {place.photos.length > 0 && (
        // Each picture fills the width; swipe or scroll sideways for the next.
        <span className="mt-3 flex snap-x snap-mandatory gap-2 overflow-x-auto">
          {place.photos.map((src) => (
            <Photo
              key={src}
              url={src}
              className={cn(
                "aspect-[3/2] shrink-0 snap-start",
                // With more than one, the next one peeks in from the right.
                place.photos.length > 1 ? "w-[88%]" : "w-full"
              )}
            />
          ))}
        </span>
      )}
      {place.note && (
        <span className="mt-3 flex flex-col gap-2 text-caption">
          {noteLines(place.note).map((line, i) => (
            <span key={i} className="flex flex-col">
              {line.label && <span className="font-semibold text-muted-foreground">{line.label}</span>}
              {line.text}
            </span>
          ))}
        </span>
      )}
      {place.address && (
        <span lang="ja" className="mt-2 text-caption text-muted-foreground">
          {place.address}
        </span>
      )}
      {links.length > 0 && <PlaceLinks links={links} />}
    </>
  )
}

export function PlaceLinks({ links }: { links: Link[] }) {
  return (
    <span className="mt-1 flex flex-wrap gap-x-4 text-caption">
      {links.map((link) => (
        <a
          key={link.label}
          href={link.url}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="py-2 text-muted-foreground hover:text-foreground"
        >
          {link.label}
        </a>
      ))}
    </span>
  )
}

/** A note's lines; a line starting with a short label and a full-width colon (U+FF1A) splits into the two. */
export function noteLines(note: string): { label?: string; text: string }[] {
  return note
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const colon = line.indexOf("：")
      const text = line.slice(colon + 1).trim()
      return colon > 0 && colon <= 5 && text ? { label: line.slice(0, colon), text } : { text: line }
    })
}
