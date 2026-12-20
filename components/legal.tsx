/** One section of the privacy or terms page: a heading and its paragraphs. */
export function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-medium">{title}</h2>
      <div className="flex flex-col gap-3 text-muted-foreground">
        {children}
      </div>
    </section>
  )
}

/** The date a policy last changed, as the page shows it. */
export const UPDATED = "2026-12-04"
