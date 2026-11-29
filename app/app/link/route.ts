import { appLink } from "@/lib/server/auth"

// The zyx app opens this in its sign-in sheet; it ends at the app's own scheme with a one-time code.
export const GET = appLink
export const POST = appLink
