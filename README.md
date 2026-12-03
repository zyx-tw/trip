# trip

Trip maps at trip.zyx.tw: each trip has days, each day has places in order, and every place opens in the map apps people use in that country. An agent adds, edits and removes places over MCP, and open pages update at once.

## Features

- A map of the trip's places, a pin color per day, and the list of days below it
- The official name in the country's language and a Traditional Chinese name
- Google Maps and Apple Maps links for each place, and transit routes to it
- Between the places of a day: the walk (time, distance, the path on the map) or, past 1.5 km, the train or bus to take
- MCP at `/mcp` with a bearer token: `list_trips`, `get_trip`, `save_trip`, `delete_trip`, `add_places`, `update_place`, `delete_places`, `plan_route`, `find_stations`, `station_departures`, `list_people`, `set_trip_members`, `read_post`, `find_place`, `share_post`, `list_shares`
- People: anyone with an auth.zyx.tw passkey may sign in. The owner sees every trip; others see the trips they are members of (`set_trip_members`), read only. A place can name who goes (`attendees`); empty means everyone.
- An API for apps, with the MCP token or a read-only one (`TRIP_READ_TOKEN`): `/api/trips/<id>`, `/api/photo`, `/api/stations?bbox=` (stations and their numbered exits), `/api/route?from=&to=` (a walk, or the next 5 transit trips with the path of each part and each line's status), `/api/departures?at=&name=` (the next trains from a station), `/api/post?url=` (an Instagram or Threads post's caption and pictures) and `/api/places?q=` (candidate places for an address or a name). `/api/saved?near=lat,lng` lists the caller's saved places (one worldwide collection per person; a trip shows the ones in its country), nearest first. Signed-in people and the MCP token, never the read-only token, may `POST /api/saved/shares` with a post's link or text: the server reads it and adds its places to the saved places; `GET /api/saved/shares` shows the inbox
- Sign-in through auth.zyx.tw

## Countries

Everything that changes from one country to the next sits in `lib/countries/<code>.ts`: the map apps and their links. Add a country with one file and one line in `lib/countries/index.ts`.

## Development

```sh
bun install
TRIP_OPEN_DEV=1 TRIP_TOKEN=$(openssl rand -hex 32) bun run dev
```

`TRIP_OPEN_DEV=1` treats every request as signed in and is refused in production.

## Deploy

ci builds the image in the pull request; a merge to main ships it to VM 117 through land (`.github/workflows/release.yml`). The stack lives in `/opt/trip` with `compose.yaml` and `.env` (see `.env.example`).

## Sign-in

The owner signs in through auth.zyx.tw with a passkey. Everyone else signs in to the trip app with their Apple ID (`/api/app/apple`); a new Apple ID becomes a new person, never the owner. To let the owner sign in with Apple too, sign in with Apple once and save nothing, then point that Apple ID at the owner in `/data/trip.db`. With foreign keys on, the last statement fails, and the transaction with it, if that person has saved anything:

```sql
pragma foreign_keys = on;
begin;
update apple_ids set user_id = 'owner' where user_id = '<the new apple- id>';
delete from users where id = '<the new apple- id>';
commit;
```

Pointing the Apple ID elsewhere or deleting its row ends its sign-ins at once (triggers on `apple_ids`). Revoking the passkey on auth.zyx.tw does not end the owner's Apple sign-ins; deleting the row does.

## Data

- Map tiles: OpenFreeMap, © OpenMapTiles, data © OpenStreetMap contributors.
- Walks: the FOSSGIS OSRM foot server (routing.openstreetmap.de), at most 1 request a second, cached for 30 days.
- Stations and exits: OpenStreetMap, built into `lib/data/stations-jp.json` by `scripts/build-stations.ts` (steps in its header). Data © OpenStreetMap contributors, ODbL.
- Tokyo rail line status: ODPT train information, as the GTFS-Realtime alerts feed by mkuran.pl that Transitous also reads.
- Timetables: Transitous (transitous.org, sources at transitous.org/sources), at most 1 request a second, cached for a day. Times are timetable data, not live.

Both are community services: lib/server/routing.ts names this app in its User-Agent and queues requests to each host.
