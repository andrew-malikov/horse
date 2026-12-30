import type { Database } from "bun:sqlite";

// The server's view of the thread: unread until the user views its latest post.
export const isUnread =
  "json_extract(data, '$.last_viewed_at') < coalesce(json_extract(data, '$.last_reply_at'), last_at)";

// Append only. Each position is a released user_version, starting at 1.
const migrations = [
  function baseline(db: Database) {
    // Fresh databases and every unversioned Horse schema start at version 0.
    db.run("create table if not exists settings (key text primary key, value text not null)");
    db.run(`create table if not exists drafts (
      owner text not null,
      id text not null,
      state text,
      files text,
      primary key (owner, id)
    )`);
    // Old server-only caches, global spaces and questions have no reliable user identity.
    // Keep them intact for recovery. Never give them to whoever happens to log in first.
    for (const table of ["threads", "horizons", "spaces", "asks"]) {
      const columns = db.query<{ name: string }, []>(`pragma table_info(${table})`).all();
      if (columns.length && !columns.some((column) => column.name === "owner"))
        db.run(`alter table ${table} rename to legacy_${table}`);
    }
    db.run(`create table if not exists asks (
      id integer primary key,
      owner text not null,
      thread_id text not null,
      message_id text not null,
      question text not null,
      answer text,
      error text
    )`);
    db.run(`create table if not exists thread_opens (
      owner text not null,
      thread_id text not null,
      opened_at integer not null
    )`);
    db.run("create index if not exists opens_by_time on thread_opens (opened_at)");
    db.run(`create table if not exists threads (
      id text not null,
      owner text not null,
      last_at integer not null,
      space text not null default 'guest',
      settled integer not null default 0,
      data text not null,
      primary key (owner, id)
    )`);
    db.run(
      "create index if not exists account_threads_list on threads (owner, space, settled, last_at desc, id desc)",
    );
    db.run(`create table if not exists spaces (
      owner text not null,
      id text not null,
      name text not null,
      position integer not null,
      primary key (owner, id)
    )`);
    for (const [table, column] of [
      ["spaces", "description text"],
      ["spaces", "aiEnabled integer"],
      ["spaces", "tags text"],
      ["threads", "keepOpen integer not null default 0"],
      ["threads", "reopened_at integer"],
      ["threads", "customTags text"],
      ["threads", "tags text"],
    ] as const) {
      if (
        !db
          .query("select 1 from pragma_table_info(?) where name = ?")
          .get(table, column.split(" ")[0]!)
      )
        db.run(`alter table ${table} add column ${column}`);
    }
    db.run(`create table if not exists space_rules (
      owner text not null,
      position integer not null,
      space_id text not null,
      channels text not null,
      primary key (owner, position)
    )`);
    db.run(`create table if not exists horizons (
      owner text not null,
      team_id text not null,
      before text,
      at integer not null,
      synced integer not null,
      primary key (owner, team_id)
    )`);
  },
  function removeChannelPins(db: Database) {
    db.run("drop table if exists channel_pins");
  },
  function splitRoutingModels(db: Database) {
    db.run(`insert or ignore into settings (key, value)
      select 'aiModels', json_object(
        case when (select value from settings where key = 'aiProvider') = 'claude'
          then 'claude' else 'codex' end, value)
      from settings where key = 'aiModel' and value != ''`);
  },
  function recentChannels(db: Database) {
    db.run(`create table recent_channels (
      owner text not null,
      channel_id text not null,
      last_interaction_at integer not null,
      primary key (owner, channel_id)
    )`);
  },
  function settlementMutes(db: Database) {
    db.run("alter table threads add column settlement_mute text");
    db.run(`create index pending_thread_mutes on threads(owner)
      where settlement_mute='pending' or (settlement_mute='muted' and settled=0)`);
    // Only claim a mute on a new settlement, never one the user already set.
    db.run(`create trigger queue_settlement_mute after update of settled on threads
      when old.settled = 0 and new.settled = 1 and new.settlement_mute is null
        and json_type(new.data, '$.is_muted') = 'false'
      begin
        update threads set settlement_mute = 'pending' where owner = new.owner and id = new.id;
      end`);
  },
  function threadPins(db: Database) {
    if (!db.query("select 1 from pragma_table_info('threads') where name = 'pinned'").get())
      db.run("alter table threads add column pinned integer not null default 0");
    db.run("drop index if exists account_threads_list");
    db.run(
      "create index if not exists account_threads_pinned on threads (owner, space, settled, pinned desc, last_at desc, id desc)",
    );
  },
  function unreadThreads(db: Database) {
    db.run(`create index unread_threads on threads(owner, space, settled, json_extract(data, '$.unread_mentions'))
      where ${isUnread}`);
  },
  function routingHistory(db: Database) {
    db.run(
      "create table routing_history (id integer primary key, owner text not null, event text not null)",
    );
    db.run("create index account_routing_history on routing_history (owner, id)");
  },
  function threadChats(db: Database) {
    db.run("alter table asks add column chat text");
    db.run("create index chat_history on asks(owner, message_id, id)");
  },
  function agentWork(db: Database) {
    db.run("alter table asks add column work text");
  },
  function agentVisuals(db: Database) {
    db.run("alter table asks add column visuals text");
  },
  function chatTitles(db: Database) {
    db.run("alter table asks add column title text");
  },
  function recentSettlements(db: Database) {
    db.run("alter table threads add column settled_at integer");
    db.run(`create index recent_settlements on threads(owner, space, settled_at desc, last_at desc, id desc)
      where settled = 1`);
    db.run(`create trigger record_settlement after update of settled on threads
      when old.settled = 0 and new.settled = 1
      begin
        update threads set settled_at = cast(unixepoch('subsec') * 1000 as integer)
        where owner = new.owner and id = new.id;
      end`);
  },
];

export function migrate(db: Database) {
  // Read the version under the write lock so two launches can't apply the same step.
  const step = db.transaction(() => {
    const { user_version: version } = db
      .query<{ user_version: number }, []>("pragma user_version")
      .get()!;
    if (version < 0 || version > migrations.length)
      throw new Error(
        `Unsupported Horse database version ${version} (latest supported: ${migrations.length})`,
      );
    const migration = migrations[version];
    if (!migration) return false;
    migration(db);
    db.run(`pragma user_version = ${version + 1}`);
    return version + 1 < migrations.length;
  });
  while (step.immediate()) {
    // Commit each successful migration before starting the next.
  }
}
