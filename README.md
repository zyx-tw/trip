<div align="center">

<h1>trip</h1>

<p><strong>Trip maps at trip.zyx.tw: days of places, map links and transit, edited by an agent.</strong></p>

[![CI](https://img.shields.io/github/actions/workflow/status/zyx-tw/trip/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/zyx-tw/trip/actions)
[![Live](https://img.shields.io/badge/live-trip.zyx.tw-000000?style=flat-square)](https://trip.zyx.tw)
[![License](https://img.shields.io/github/license/zyx-tw/trip?style=flat-square)](LICENSE)

**English** | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md)

</div>

Each trip has days, each day has places in order, and every place opens in the map apps people use in that country. An agent adds, edits and removes places over MCP, and open pages update at once.

## Features

- **Map the trip**: the places on a map, a pin color per day, and the list of days below it.
- **Name each place twice**: the official name in the country's language and a Traditional Chinese name.
- **Open it anywhere**: Google Maps and Apple Maps links for each place, and transit routes to it.
- **Connect the day**: the walk between 2 places (time, distance, path on the map). Past 1.5 km, the train or bus to take.
- **Share with people**: the owner sees every trip, and members see their trips read only. A place can name who goes (`attendees`). Empty means everyone.

## Quick start

Open [trip.zyx.tw](https://trip.zyx.tw).

To run it locally:

```sh
bun install
TRIP_OPEN_DEV=1 TRIP_TOKEN=$(openssl rand -hex 32) bun run dev
```

The page opens at `http://localhost:3000`. `TRIP_OPEN_DEV=1` treats every request as signed in, and production refuses it.

## Usage

An agent edits trips over MCP at `/mcp`, with the bearer token `TRIP_TOKEN`:

| Area | Tools |
|------|-------|
| Trips | `list_trips`, `get_trip`, `save_trip`, `delete_trip`, `set_trip_members`, `list_people` |
| Places | `add_places`, `update_place`, `delete_places`, `find_place` |
| Transit | `plan_route`, `find_stations`, `station_departures` |
| Posts | `read_post`, `share_post`, `list_shares` |

`delete_trip`, `delete_places` and `set_trip_members` take 2 calls: with `dry_run: true` they change nothing and return a preview and a confirm code; the same call with `confirm` set to that code (good for 10 minutes) runs. Without a code they answer `confirm_required`, with a wrong or expired one `confirm_mismatch`. The endpoint serves MCP 2026-07-28 and the 2025 `initialize` era, and refuses arguments a tool does not define.

Apps use the HTTP API with the MCP token or the read-only `TRIP_READ_TOKEN`:

| Route | Returns |
|-------|---------|
| `/api/trips/<id>` | one trip |
| `/api/photo` | a place photo |
| `/api/stations?bbox=` | stations and their numbered exits |
| `/api/route?from=&to=` | a walk, or the next 5 transit trips with each part's path and each line's status |
| `/api/departures?at=&name=` | the next trains from a station |
| `/api/post?url=` | an Instagram or Threads post's caption and pictures |
| `/api/places?q=` | candidate places for an address or a name |
| `/api/saved?near=lat,lng` | the caller's saved places, nearest first (one worldwide collection per person) |

Signed-in people and the MCP token, never the read-only token, may `POST /api/saved/shares` with a post's link or text. The server reads it and adds its places to the saved places. `GET /api/saved/shares` shows the inbox.

## Configuration

| Key | Sets | Default |
|-----|------|---------|
| `TRIP_ORIGIN` | Public URL of the app | `https://trip.zyx.tw` |
| `TRIP_TOKEN` | MCP bearer token, 32 characters or more. Empty turns MCP off | empty |
| `TRIP_READ_TOKEN` | A token that only reads, for the iOS app | empty |
| `TRIP_GOOGLE_PLACES_KEY` | Google Places API (New) key for `find_place`. Without it, OpenStreetMap | empty |
| `TRIP_APPLE_TEAM_ID`, `TRIP_APPLE_MAPS_KEY_ID`, `TRIP_APPLE_MAPS_KEY` | Apple Maps Server API key. The team id also names the app for Apple sign-in | empty |
| `TRIP_ANTHROPIC_KEY` | Claude API key that picks places out of a shared post. Without it, shares fail | empty |
| `TRIP_VERSION`, `TRIP_BIND`, `TRIP_PORT` | Image tag, bind address and port for `compose.yaml` | `latest`, `127.0.0.1`, `3000` |

## How it works

```mermaid
flowchart LR
  A[Agent] -- MCP --> S[Next.js app]
  B[Browser or iOS app] --> S
  S --> D[(SQLite trip.db)]
  S --> O[OSRM walks, Transitous timetables, OpenFreeMap tiles]
```

One Next.js app serves the page, MCP and the API, and keeps trips in SQLite. Walks, timetables and tiles come from community services. The tokens and API keys live in `.env` on the host.

## Countries

Everything that changes from one country to the next sits in `lib/countries/<code>.ts`: the map apps and their links. Add a country with one file and one line in `lib/countries/index.ts`.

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
- Timetables: Transitous (transitous.org, sources at transitous.org/sources), at most 1 request a second, cached for 7 days. Times are timetable data, not live.

Both are community services: lib/server/routing.ts names this app in its User-Agent and queues requests to each host.

## For AI agents

Facts for coding agents and LLM tools. The rules for changing the code are in [AGENTS.md](AGENTS.md).

- **Summary**: Next.js app for trip maps with places, map links, walks and transit, edited by agents over MCP.
- **Type**: web
- **Interfaces**: HTTP `https://trip.zyx.tw`, MCP at `/mcp` (streamable HTTP, bearer token), HTTP API under `/api`
- **Install**: `bun install`
- **Run**: `TRIP_OPEN_DEV=1 TRIP_TOKEN=$(openssl rand -hex 32) bun run dev`
- **Verify**: `bun test lib`
- **Config**: `TRIP_ORIGIN`, `TRIP_TOKEN`, `TRIP_READ_TOKEN`, `TRIP_GOOGLE_PLACES_KEY`, `TRIP_APPLE_TEAM_ID`, `TRIP_APPLE_MAPS_KEY_ID`, `TRIP_APPLE_MAPS_KEY`, `TRIP_ANTHROPIC_KEY`, `TRIP_VERSION`, `TRIP_BIND`, `TRIP_PORT`
- **Secrets**: the tokens and API keys, in `.env` on the host. Never in the repo.
- **Limits**: stations and exits exist only for Japan. Timetables are not live. Walks and timetables allow 1 request a second.

## Development

```sh
git clone https://github.com/zyx-tw/trip && cd trip
bun install
bun run typecheck && bun run lint && bun test lib
```

CI runs the typecheck, lint and the tests, builds the image and smoke-tests it. A merge to main deploys the image.

## License

[MIT](LICENSE). The map and transit data keep the licenses listed under Data.
