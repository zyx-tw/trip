import type { Metadata } from "next"
import { headers } from "next/headers"
import { notFound } from "next/navigation"

import { SignIn } from "@/components/sign-in"
import { TripView } from "@/components/trip-view"
import { canSee, signedIn } from "@/lib/server/auth"
import { getTrip } from "@/lib/server/trips"

export const metadata: Metadata = { title: "旅行" }

export default async function Page({ params }: PageProps<"/[trip]">) {
  const who = await signedIn((await headers()).get("cookie"))
  if (!who) return <SignIn />
  const id = (await params).trip
  const trip = canSee(who, id) ? getTrip(id, who) : null
  if (!trip) notFound()
  return <TripView initial={trip} />
}
