import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { config } from "./config"

export type Db = DatabaseSync

// One schema version per step. Add a step; never edit an old one.
const STEPS = [
  `create table trips (
     id text primary key,
     title text not null,
     country text not null,
     start_date text not null,
     end_date text not null,
     note text not null default '',
     created_at integer not null,
     updated_at integer not null
   );
   create table places (
     id text primary key,
     trip_id text not null references trips(id) on delete cascade,
     day text,
     position integer not null default 0,
     name text not null,
     name_zh text not null default '',
     category text not null default 'other',
     lat real not null,
     lng real not null,
     address text not null default '',
     note text not null default '',
     url text not null default '',
     google_place_id text not null default '',
     created_at integer not null,
     updated_at integer not null
   );
   create index places_trip on places(trip_id, day, position);
   create table sessions (
     token_hash text primary key,
     sid text not null,
     created_at integer not null,
     expires_at integer not null
   );
   create table spent_tokens (jti text primary key, expires_at integer not null);`,
  `alter table places add column time text;
   create table route_cache (key text primary key, body text not null, created_at integer not null);`,
  `alter table places add column apple_place_id text not null default '';`,
  `alter table places add column photos text not null default '[]';`,
  `alter table places add column pages text not null default '[]';`,
  `alter table places add column until text;`,
  // People: everyone who signed in through auth.zyx.tw, by its user id ("owner" for the owner).
  // Sessions from before were all the owner's. A trip shows to the owner and to its members.
  `create table users (id text primary key, name text not null, seen_at integer not null);
   insert into users (id, name, seen_at) values ('owner', 'owner', 0);
   -- Sessions move to a new table: the release before this one reads "sessions" and would take
   -- anyone's session as the owner's. After a rollback that table is gone, so nobody gets in.
   create table logins (
     token_hash text primary key,
     sid text not null,
     user_id text not null references users(id),
     created_at integer not null,
     expires_at integer not null
   );
   insert into logins (token_hash, sid, user_id, created_at, expires_at)
     select token_hash, sid, 'owner', created_at, expires_at from sessions;
   drop table sessions;
   create table trip_members (
     trip_id text not null references trips(id) on delete cascade,
     user_id text not null references users(id),
     primary key (trip_id, user_id)
   );
   alter table places add column attendees text not null default '[]';`,
  // Shared posts waiting to become saved places, one row per share.
  `create table shares (
     id text primary key,
     trip_id text not null references trips(id) on delete cascade,
     user_id text not null references users(id),
     url text not null default '',
     text text not null default '',
     status text not null,
     error text not null default '',
     places text not null default '[]',
     attempts integer not null default 0,
     created_at integer not null,
     updated_at integer not null
   );
   create index shares_trip on shares(trip_id, created_at);`,
  // The zyx app's bearer tokens, apart from the pages' cookies: a release that predates this
  // table never reads it, so after a rollback an app token is no cookie.
  `create table app_logins (
     token_hash text primary key,
     sid text not null,
     user_id text not null references users(id),
     created_at integer not null,
     expires_at integer not null
   );`,
]

const globalDb = globalThis as unknown as { tripDb?: DatabaseSync }

/** The one database handle of this process, migrated on first use. */
export function db(): Db {
  if (globalDb.tripDb) return globalDb.tripDb
  const dir = config().data
  mkdirSync(dir, { recursive: true })
  const handle = new DatabaseSync(join(dir, "trip.db"))
  handle.exec("pragma journal_mode = wal; pragma foreign_keys = on; pragma busy_timeout = 5000;")
  const version = (handle.prepare("pragma user_version").get() as { user_version: number }).user_version
  for (let step = version; step < STEPS.length; step++) {
    handle.exec("begin")
    try {
      handle.exec(STEPS[step])
      handle.exec(`pragma user_version = ${step + 1}`)
      handle.exec("commit")
    } catch (error) {
      handle.exec("rollback")
      throw error
    }
  }
  globalDb.tripDb = handle
  return handle
}

/** Marks a sign-in token as used; false when it already was. */
export function spendToken(jti: string, expiresAt: number) {
  const d = db()
  d.prepare("delete from spent_tokens where expires_at < ?").run(Date.now())
  return d.prepare("insert or ignore into spent_tokens (jti, expires_at) values (?, ?)").run(jti, expiresAt).changes === 1
}
