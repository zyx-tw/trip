import Link from "next/link"

import { RequestedPath } from "@/components/shell"
import { StatusPage } from "@/components/status-page"
import { column, enterRow, page } from "@/lib/layout"
import { cn } from "@/lib/utils"

// The zyx.tw 404: the visitor's `cd` fails, then the way back.
export default function NotFound() {
  return (
    <main
      className={cn(
        column,
        page,
        "flex flex-1 flex-col justify-center",
        enterRow(1)
      )}
    >
      <StatusPage
        title="Not found"
        command={
          <>
            cd <RequestedPath />
          </>
        }
        action={
          <Link
            href="/"
            className="terminal-link underline decoration-muted-foreground/40 underline-offset-4"
          >
            Home
          </Link>
        }
      />
    </main>
  )
}
