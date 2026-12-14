import {
  emptyHistory,
  recentHistory,
  type HistoryRequest,
  type NotificationHistory,
} from "@domain/notifications";
import { Database } from "bun:sqlite";
import { secrets } from "bun";

import type { Connection, Preferences, Settings, Theme } from "@domain/settings";
import {
  type Ask,
  type DraftRequest,
  defaultSpaces,
  moveSpace,
  guest,
  type Place,
  type Question,
  type SavedDraft,
  type Space,
  type SpaceRule,
  type SpaceChange,
  type SpaceCount,
  type SpaceCounts,
  type Upload,
} from "@domain/thread";

// The session cookies live in the OS keychain, never in the database file.
const cookiesKey = { service: "dev.horse.app", name: "mattermost-cookies" };
type Cookies = Pick<Connection, "token" | "session" | "antibot">;
const noCookies: Cookies = { token: "", session: "", antibot: "" };

const pageSize = 30;
type MentionListener = (row: Filed, unmatched: boolean) => void;

/** A server thread as Horse keeps it: `data` is the server's own JSON, read back as is. */
export type Stored = {
  readonly mention?: { channelId: string };
  readonly id: string;
  readonly lastAt: number;
  readonly data: string;
};
/** A stored thread, where the user filed it, and whether they have seen its latest post. */
export type Filed = Place & {
  readonly customTags?: string[];
  readonly tags?: string[];
  readonly data: string;
  readonly unread: boolean;
};
/**
 * How far back a team's threads are stored: every thread updated at `at` or later is.
 * `before` continues paging the server, null once all are stored; `synced` is when it was last caught up.
 */
export type Horizon = {
  readonly before: string | null;
  readonly at: number;
  readonly synced: number;
};
/** The team's next older page from the server, and where the one after it starts. */
export type Older = (
  teamId: string,
  before: string | undefined,
) => Promise<{ threads: Stored[]; before: string | null }>;

/** What Horse keeps across restarts: settings, the user's agent conversations, and the threads it filed. */
export function openStore(path: string) {
  const db = new Database(path, { create: true, strict: true });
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
  db.transaction(() => {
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
    db.run(`create table if not exists channel_pins (
      owner text not null,
      channel_id text not null,
      space_id text not null,
      primary key (owner, channel_id)
    )`);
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
  })();
  // An agent run dies with the app; without this its question would look pending forever.
  db.run(
    "update asks set error = 'Horse quit before the agent answered' where answer is null and error is null",
  );

  const get = (key: string) =>
    db.query<{ value: string }, [string]>("select value from settings where key = ?").get(key)
      ?.value;
  const set = (key: string, value: string) =>
    db.run("insert or replace into settings (key, value) values (?, ?)", [key, value]);

  const provider = () =>
    get("aiProvider") === "claude" ? ("claude" as const) : ("codex" as const);
  if (get("aiModels") === undefined && get("aiModel"))
    set("aiModels", JSON.stringify({ [provider()]: get("aiModel") }));
  const models = (): NonNullable<Preferences["aiModels"]> => JSON.parse(get("aiModels") ?? "{}");
  const codexRuntime = () => ({
    codexPath: get("codexPath") ?? "",
    codexHome: get("codexHome") ?? "",
  });
  const routing = () => {
    const aiProvider = provider();
    return {
      aiRouting: get("aiRouting") === "true",
      aiProvider,
      ...(aiProvider === "codex" && codexRuntime()),
      aiModel: models()[aiProvider] ?? "",
    };
  };
  return {
    routing,
    notificationHistory: ({ owner, history }: HistoryRequest): NotificationHistory => {
      const key = "notifications:" + owner;
      const saved = history ?? JSON.parse(get(key) ?? "null") ?? emptyHistory;
      const recent = recentHistory(saved);
      if (history || recent !== saved) set(key, JSON.stringify(recent));
      return recent;
    },
    draft: db.transaction(({ owner, id, patch }: DraftRequest): SavedDraft | null => {
      if (patch === undefined) {
        const row = db
          .query<{ state: string | null; files: string | null }, [string, string]>(
            "select state, files from drafts where owner = ? and id = ?",
          )
          .get(owner, id);
        return row
          ? {
              state: row.state ?? undefined,
              files: row.files ? (JSON.parse(row.files) as Upload[]) : [],
            }
          : null;
      }
      db.run("insert or ignore into drafts (owner, id) values (?, ?)", [owner, id]);
      if (patch.state !== undefined)
        db.run("update drafts set state = ? where owner = ? and id = ?", [patch.state, owner, id]);
      if (patch.files !== undefined)
        db.run("update drafts set files = ? where owner = ? and id = ?", [
          patch.files.length ? JSON.stringify(patch.files) : null,
          owner,
          id,
        ]);
      db.run("delete from drafts where owner = ? and id = ? and state is null and files is null", [
        owner,
        id,
      ]);
      return null;
    }),
    recordThreadOpen: (owner: string, id: string, now = Date.now()) => {
      db.run("insert into thread_opens (owner, thread_id, opened_at) values (?, ?, ?)", [
        owner,
        id,
        now,
      ]);
    },
    frequentThreadIds: (owner: string, now = Date.now()) => {
      db.run("delete from thread_opens where opened_at < ?", [now - 14 * 24 * 60 * 60 * 1000]);
      return db
        .query<{ id: string }, [string]>(
          `select thread_id as id from thread_opens where owner = ?
         group by thread_id order by count(*) desc, max(opened_at) desc, id limit 6`,
        )
        .all(owner)
        .map(({ id }) => id);
    },
    settings: async (): Promise<Settings> => ({
      aiRouting: get("aiRouting") === "true",
      aiProvider: provider(),
      aiModels: models(),
      ...codexRuntime(),
      statusMcp: get("statusMcp") === "true",
      spaceMcp: get("spaceMcp") === "true",
      channelMcp: get("channelMcp") === "true",
      theme: (get("theme") as Theme | undefined) ?? "dark",
      sounds: get("sounds") !== "false",
      debug: get("debug") === "true",
      // Saved comma separated, as String() writes an array.
      collapsed: get("collapsed")?.split(",").filter(Boolean) ?? [],
      collapsedChannelCategories: JSON.parse(get("collapsedChannelCategories") ?? "[]"),
      channelOrder: JSON.parse(get("channelOrder") ?? "[]"),
      hidden: get("hidden")?.split(",").filter(Boolean) ?? [],
      autoSettle: get("autoSettle") !== "false",
      hideEmpty: get("hideEmpty") === "true",
      server: get("server") ?? "",
      userAgent: get("userAgent") ?? "",
      ...noCookies,
      ...JSON.parse((await secrets.get(cookiesKey)) ?? "{}"),
    }),
    setPreferences: (preferences: Partial<Preferences>) => {
      for (const [key, value] of Object.entries(preferences))
        set(
          key,
          key === "collapsedChannelCategories" || key === "channelOrder" || key === "aiModels"
            ? JSON.stringify(value)
            : String(value),
        );
    },
    setConnection: async ({ server, userAgent, token, session, antibot }: Connection) => {
      if (token || session || antibot)
        await secrets.set({ ...cookiesKey, value: JSON.stringify({ token, session, antibot }) });
      else await secrets.delete(cookiesKey);
      set("server", server);
      set("userAgent", userAgent);
    },
    account: (owner: string, onMention?: MentionListener) => accountStore(db, owner, onMention),
  };
}

function accountStore(db: Database, owner: string, onMention?: MentionListener) {
  db.transaction(() => {
    if (db.query("select 1 from spaces where owner = ?").get(owner)) return;
    defaultSpaces.forEach(({ id, name }, position) =>
      db.run("insert into spaces (owner, id, name, position) values (?, ?, ?, ?)", [
        owner,
        id,
        name,
        position,
      ]),
    );
    // Pins and rules prove the destination id belonged to this account, but not its global name.
    db.run(
      `insert or ignore into spaces (owner, id, name, position)
      select owner, space_id, 'Recovered space', 2 from channel_pins where owner = ?1
      union select owner, space_id, 'Recovered space', 2 from space_rules where owner = ?1`,
      [owner],
    );
  })();
  // The server's view of the thread: unread until the user views its latest post.
  const isUnread =
    "json_extract(data, '$.last_viewed_at') < coalesce(json_extract(data, '$.last_reply_at'), last_at)";
  const columns = `customTags, tags, data, space, settled, keepOpen, ${isUnread} as unread`;
  type Row = {
    customTags: string | null;
    tags: string | null;
    data: string;
    space: string;
    settled: number;
    keepOpen: number;
    unread: number;
  };
  const filed = ({ customTags, tags, data, space, settled, keepOpen, unread }: Row): Filed => ({
    ...(customTags && { customTags: JSON.parse(customTags) }),
    ...(tags && { tags: JSON.parse(tags) }),
    data,
    space,
    settled: settled === 1,
    ...(keepOpen && { keepOpen: true }),
    unread: unread === 1,
  });

  const spaceRules = (rules?: SpaceRule[]): SpaceRule[] => {
    if (rules)
      db.transaction(() => {
        db.run("delete from space_rules where owner = ?", [owner]);
        rules.forEach(({ spaceId, channelIds }, position) => {
          if (
            !channelIds.length ||
            !db.query("select 1 from spaces where owner = ? and id = ?").get(owner, spaceId)
          )
            throw new Error("Choose channels and an existing space for each rule.");
          db.run(
            "insert into space_rules (owner, position, space_id, channels) values (?, ?, ?, ?)",
            [owner, position, spaceId, JSON.stringify(channelIds)],
          );
        });
      })();
    return db
      .query<{ spaceId: string; channels: string }, [string]>(
        "select space_id as spaceId, channels from space_rules where owner = ? order by position",
      )
      .all(owner)
      .map(({ spaceId, channels }) => ({ spaceId, channelIds: JSON.parse(channels) }));
  };

  // A thread that got a new message comes back from wherever the user settled it.
  const saveThread = ({ id, lastAt, data, mention }: Stored) => {
    const previous =
      mention &&
      db
        .query<{ count: number }, [string, string]>(
          "select coalesce(json_extract(data,'$.unread_mentions'),0) as count from threads where owner=? and id=?",
        )
        .get(owner, id);
    const fresh = !!mention && JSON.parse(data).unread_mentions > (previous?.count ?? 0);
    const destination = fresh
      ? spaceRules().find((rule) => rule.channelIds.includes(mention.channelId))?.spaceId
      : undefined;
    // Replaying an unread thread must not undo a manual move.
    const row = filed(
      db
        .query<Row, [string, string, number, string, string | null]>(
          `insert into threads (id, owner, last_at, data, space) values (?, ?, ?, ?, coalesce(?5, 'guest'))
           on conflict (owner, id) do update set
             space = case when threads.space = 'guest' and ?5 is not null
               then excluded.space else space end,
             settled = settled and excluded.last_at <= last_at,
             last_at = excluded.last_at,
             data = excluded.data
           returning ${columns}`,
        )
        .get(id, owner, lastAt, data, destination ?? null)!,
    );
    // Backfill tags on older caches without routing an already-seen mention.
    if (mention && (fresh || !row.tags)) onMention?.(row, fresh && !destination);
    return row;
  };
  const horizon = (teamId: string) =>
    db
      .query<Horizon, [string, string]>(
        "select before, at, synced from horizons where owner = ? and team_id = ?",
      )
      .get(owner, teamId) ?? undefined;
  const setHorizon = (teamId: string, { before, at, synced }: Horizon) =>
    db.run(
      "insert or replace into horizons (owner, team_id, before, at, synced) values (?, ?, ?, ?, ?)",
      [owner, teamId, before, at, synced],
    );

  const named = (name: string) => {
    if (name.trim() === "") throw new Error("A space needs a name");
    return name.trim();
  };
  /** Applies the change, if any, and answers with every space in order. */
  const spaces = (change?: SpaceChange) => {
    if ((change?.type === "rename" || change?.type === "delete") && change.id === guest)
      throw new Error("Guest stays as it is");
    if (change?.type === "add")
      db.run(
        "insert into spaces (owner, id, name, position) values (?, ?, ?, (select coalesce(min(position), 0) - 1 from spaces where owner = ?1))",
        [owner, crypto.randomUUID(), named(change.name)],
      );
    if (change?.type === "describe" && change.id !== guest)
      db.run(
        "update spaces set description=?,aiEnabled=?,tags=coalesce(?,tags) where owner=? and id=?",
        [
          change.description.trim(),
          Number(change.aiEnabled),
          change.tags ? JSON.stringify(change.tags) : null,
          owner,
          change.id,
        ],
      );
    if (change?.type === "rename")
      db.run("update spaces set name = ? where owner = ? and id = ?", [
        named(change.name),
        owner,
        change.id,
      ]);
    // The deleted space's threads go to the guest space, settled ones staying settled.
    if (change?.type === "delete")
      db.transaction(() => {
        db.run("update threads set space = ? where owner = ? and space = ?", [
          guest,
          owner,
          change.id,
        ]);
        db.run("delete from space_rules where owner = ? and space_id = ?", [owner, change.id]);
        db.run("delete from channel_pins where owner = ? and space_id = ?", [owner, change.id]);
        db.run("delete from spaces where owner = ? and id = ?", [owner, change.id]);
      })();
    if (change?.type === "pin") {
      if (change.spaceId === null) {
        db.run("delete from channel_pins where owner = ? and channel_id = ?", [
          owner,
          change.channelId,
        ]);
      } else {
        const { changes } = db.run(
          `insert into channel_pins (owner, channel_id, space_id)
           select ?, ?, id from spaces where owner = ?1 and id = ?
           on conflict (owner, channel_id) do update set space_id = excluded.space_id`,
          [owner, change.channelId, change.spaceId],
        );
        if (changes === 0) throw new Error("The destination space no longer exists");
      }
    }
    const listed = db
      .query<Omit<Space, "tags"> & { tags: string | null }, [string]>(
        "select id, name, description, aiEnabled, tags from spaces where owner = ? order by position, rowid",
      )
      .all(owner);
    if (change?.type === "move") {
      moveSpace(listed, change.id, change.target);
      db.transaction(() => {
        const update = db.query("update spaces set position = ? where owner = ? and id = ?");
        listed.forEach(({ id }, position) => update.run(position, owner, id));
      })();
    }
    const pins = db
      .query<{ channel_id: string; space_id: string }, [string]>(
        "select channel_id, space_id from channel_pins where owner = ? order by rowid",
      )
      .all(owner);
    return listed.map(({ id, name, description, aiEnabled, tags }) => ({
      tags: tags ? (JSON.parse(tags) as string[]) : undefined,
      description: description || undefined,
      aiEnabled: aiEnabled ? true : undefined,
      id,
      name,
      pinnedChannelIds: pins.filter((pin) => pin.space_id === id).map((pin) => pin.channel_id),
    }));
  };

  return {
    spaceRules,
    autoSettle: (now = Date.now()) => {
      const cutoff = now - 30 * 24 * 60 * 60 * 1000;
      return db
        .query<{ id: string }, [string, number]>(
          `update threads set settled = 1
         where owner = ?1 and settled = 0 and keepOpen = 0 and last_at <= ?2
           and (reopened_at is null or reopened_at <= ?2)
           and not exists (select 1 from settings where key = 'autoSettle' and value = 'false')
         returning id`,
        )
        .all(owner, cutoff)
        .map((row) => row.id);
    },
    editThreads: db.transaction(
      (
        edits: {
          threadId: string;
          spaceId?: string;
          fromSpaceId?: string;
          settled?: boolean;
          tags?: string[];
        }[],
      ) => {
        const rows = new Map<string, Filed>();
        const update = db.query<
          Row,
          [string | null, string | null, string, string, string | null, number | null, number]
        >(
          `update threads set space=coalesce(?1,space), customTags=coalesce(?2,customTags),
           settled=coalesce(?6,settled), reopened_at=case when ?6=0 and settled=1 then ?7 else reopened_at end
         where owner=?3 and id=?4 and (?5 is null or space=?5)
         and (?1 is null or exists (select 1 from spaces where owner=?3 and id=?1))
         returning ${columns}`,
        );
        for (const { threadId, spaceId, fromSpaceId, settled, tags } of edits) {
          if (rows.has(threadId)) throw new Error("Duplicate thread " + threadId);
          const row = update.get(
            spaceId ?? null,
            tags ? JSON.stringify(tags) : null,
            owner,
            threadId,
            fromSpaceId ?? null,
            settled === undefined ? null : Number(settled),
            Date.now(),
          );
          if (!row)
            throw new Error(
              "Unknown destination, missing thread or changed source for " + threadId,
            );
          rows.set(threadId, filed(row));
        }
        return rows;
      },
    ),
    tag: (id: string, tags: string[]) =>
      db.run("update threads set tags=? where owner=? and id=?", [JSON.stringify(tags), owner, id]),
    saveThread,
    horizon,
    setHorizon,
    spaces,
    thread: (id: string): Filed | undefined => {
      const row = db
        .query<Row, [string, string]>(`select ${columns} from threads where id = ? and owner = ?`)
        .get(id, owner);
      return row ? filed(row) : undefined;
    },
    removeThread: (id: string) =>
      db.run("delete from threads where id = ? and owner = ?", [id, owner]).changes > 0,
    unreadThread: (id: string): Filed | undefined => {
      const row = db
        .query<Row, [string, string]>(
          `select ${columns} from threads where id = ? and owner = ? and ${isUnread}`,
        )
        .get(id, owner);
      return row ? filed(row) : undefined;
    },
    /** Files the thread; undefined when it isn't stored. */
    place: (id: string, { space, settled, keepOpen }: Place) => {
      const row = db
        .query<Row, [string, number, number | null, number, string, string]>(
          `update threads set space = ?, settled = ?, keepOpen = coalesce(?, keepOpen),
           reopened_at = case when ?2=0 and settled=1 then ? else reopened_at end where id = ? and owner = ? returning ${columns}`,
        )
        .get(
          space,
          Number(settled),
          keepOpen === undefined ? null : Number(keepOpen),
          Date.now(),
          id,
          owner,
        );
      return row ? filed(row) : undefined;
    },
    /** Notes the user viewed the thread at `at`; undefined when it isn't stored. */
    read: (id: string, at: number, mentions?: number) => {
      const row = db
        .query<Row, [number, number | null, string, string]>(
          `update threads set data = json_set(data, '$.last_viewed_at', ?,
             '$.unread_mentions', coalesce(?, json_extract(data, '$.unread_mentions')))
           where id = ? and owner = ? returning ${columns}`,
        )
        .get(at, mentions ?? null, id, owner);
      return row ? filed(row) : undefined;
    },
    /** Returns the threads whose read state changed, for lists already on screen. */
    readAllBut: (unreadIds: readonly string[]) =>
      db
        .query<Row, [string, string]>(
          `update threads set data = json_set(data, '$.last_viewed_at', last_at, '$.unread_mentions', 0)
         where owner = ? and ${isUnread} and id not in (select value from json_each(?))
         returning ${columns}`,
        )
        .all(owner, JSON.stringify(unreadIds))
        .map(filed),
    counts: (): SpaceCounts => {
      const counts: Record<string, SpaceCount> = Object.fromEntries(
        db
          .query<
            {
              space: string;
              open: number;
              settled: number;
              unread: number;
              mentions: number | null;
            },
            [string]
          >(
            `select space,
                    count(case when settled = 0 then 1 end) as open,
                    count(case when settled = 1 then 1 end) as settled,
                    count(case when settled = 0 and ${isUnread} then 1 end) as unread,
                    sum(case when settled = 0 and ${isUnread} then json_extract(data, '$.unread_mentions') end) as mentions
             from threads where owner = ? group by space`,
          )
          .all(owner)
          .map(({ space, mentions, ...count }) => [
            space,
            mentions ? { ...count, mentions } : count,
          ]),
      );
      const pins = db
        .query<{ space: string; channelId: string; id: string; text: string }, [string]>(
          `select p.space_id as space, p.channel_id as channelId, t.id,
           coalesce(substr(json_extract(t.data, '$.post.message'),1,160), '') as text
         from threads t join channel_pins p on p.owner=t.owner and p.channel_id=json_extract(t.data,'$.post.channel_id')
         where t.owner=? and t.settled=0 and ${isUnread} order by t.last_at desc`,
        )
        .all(owner);
      for (const [space, pinnedUnread] of Object.entries(
        Object.groupBy(pins, (row) => row.space),
      )) {
        const count = counts[space] ?? { open: 0, settled: 0, unread: 0 };
        counts[space] = { ...count, pinnedUnread };
      }
      return counts;
    },
    /** Unread mentions in replies, which Mattermost tracks separately from channel root posts. */
    threadMentions: (): Readonly<Record<string, number>> =>
      Object.fromEntries(
        db
          .query<{ channel: string; n: number }, [string]>(
            `select json_extract(data, '$.post.channel_id') as channel,
                    sum(json_extract(data, '$.unread_mentions')) as n
             from threads
             where owner = ? and ${isUnread} and json_extract(data, '$.unread_mentions') > 0
             group by channel`,
          )
          .all(owner)
          .map(({ channel, n }) => [channel, n]),
      ),
    /**
     * A page of the threads filed at `place`, newest first; pass `cursor` back for the next.
     * Threads only get placed once stored, so every space but guest is whole here. The guest
     * space holds every thread nobody filed, so it pages the server back through `older`
     * while it reaches past what is stored.
     */
    threads: async (
      teamIds: readonly string[],
      { space, settled, cursor, limit = pageSize }: Place & { cursor?: string; limit?: number },
      older: Older,
      onRouted?: (rows: Map<string, Filed>) => Promise<void>,
    ): Promise<{ threads: Filed[]; cursor?: string }> => {
      const after: { at: number; id: string } = cursor
        ? JSON.parse(cursor)
        : { at: Number.MAX_SAFE_INTEGER, id: "" };
      for (;;) {
        // Teams with older threads on the server; one never paged has none stored yet.
        const open =
          space === "guest" && !settled
            ? teamIds
                .map((teamId) => ({ teamId, horizon: horizon(teamId) }))
                .filter((team) => team.horizon?.before !== null)
            : [];
        // Stored threads are complete down to the newest horizon; below it a team may have more.
        const edge = open.reduce<(typeof open)[number] | undefined>(
          (top, team) =>
            !top || (team.horizon?.at ?? Infinity) > (top.horizon?.at ?? Infinity) ? team : top,
          undefined,
        );
        const floor = edge ? (edge.horizon?.at ?? Number.MAX_SAFE_INTEGER) : 0;
        const rows = db
          .query<
            Row & { id: string; last_at: number },
            [string, string, number, number, number, string, number]
          >(
            `select id, last_at, ${columns} from threads
             where owner = ? and space = ? and settled = ? and last_at >= ? and (last_at, id) < (?, ?)
             order by last_at desc, id desc limit ?`,
          )
          .all(owner, space, settled ? 1 : 0, floor, after.at, after.id, limit);
        const last = rows.at(-1);
        if (rows.length === limit || !edge)
          return {
            threads: rows.map(filed),
            cursor:
              rows.length === limit && last
                ? JSON.stringify({ at: last.last_at, id: last.id })
                : undefined,
          };
        const synced = edge.horizon?.synced ?? Date.now();
        // oxlint-disable-next-line no-await-in-loop -- each page starts where the last one ended
        const page = await older(edge.teamId, edge.horizon?.before ?? undefined);
        // Older Guest pages can also populate spaces the view has already listed.
        const routed = new Map<string, Filed>();
        for (const thread of page.threads) {
          const row = saveThread(thread);
          if (row.space !== guest) routed.set(thread.id, row);
        }
        setHorizon(edge.teamId, {
          before: page.before,
          at: Math.min(
            edge.horizon?.at ?? Number.MAX_SAFE_INTEGER,
            ...page.threads.map((t) => t.lastAt),
          ),
          synced,
        });
        // oxlint-disable-next-line no-await-in-loop -- publish each stored page even if the next fails
        if (routed.size && onRouted) await onRouted(routed);
      }
    },
    asks: () => {
      const rows = db
        .query<
          { message_id: string; question: string; answer: string | null; error: string | null },
          [string]
        >("select message_id, question, answer, error from asks where owner = ? order by id")
        .all(owner);
      const asks: Record<string, Ask[]> = {};
      for (const { message_id, question, answer, error } of rows)
        (asks[message_id] ??= []).push({
          question,
          ...(answer !== null && { answer }),
          ...(error !== null && { error }),
        });
      return asks;
    },
    /** Saves the question before the agent runs, then its answer or failure. */
    ask: async (question: Question, agent: (question: Question) => Promise<string>) => {
      const { lastInsertRowid: id } = db.run(
        "insert into asks (owner, thread_id, message_id, question) values (?, ?, ?, ?)",
        [owner, question.threadId, question.messageId, question.text],
      );
      try {
        const answer = await agent(question);
        db.run("update asks set answer = ? where id = ?", [answer, id]);
        return answer;
      } catch (error) {
        db.run("update asks set error = ? where id = ?", [String(error), id]);
        throw error;
      }
    },
  };
}
