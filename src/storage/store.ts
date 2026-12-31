import type { AgentReply } from "@domain/agent";
import { gitlabServer, type GitLabSettings, type ReviewPreset } from "@domain/reviews";
import { routingHistoryLimit, type RoutingEvent } from "@domain/routing";
import {
  emptyHistory,
  recentHistory,
  type HistoryRequest,
  type NotificationHistory,
} from "@domain/notifications";
import { Database } from "bun:sqlite";

import {
  defaultAutoSettleDays,
  type ModelChoice,
  type Connection,
  type Preferences,
  type Provider,
  type Settings,
  type Theme,
} from "@domain/settings";
import {
  type Ask,
  type DraftRequest,
  type DraftSummary,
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
import { isUnread, migrate } from "./migrations";

// The session cookies live in the OS keychain, never in the database file.
const cookiesKey = { service: "dev.horse.app", name: "mattermost-cookies" };
const gitlabKey = { service: cookiesKey.service, name: "gitlab-token" };
type Cookies = Pick<Connection, "token" | "session" | "antibot">;
const noCookies: Cookies = { token: "", session: "", antibot: "" };

const pageSize = 30;
type MentionListener = (row: Filed, unmatched: boolean, reopenAfter?: number) => void;

/** A server thread as Horse keeps it: `data` is the server's own JSON, read back as is. */
export type Stored = {
  readonly activityChannel?: string;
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
export function openStore(path: string, secrets = Bun.secrets) {
  const db = new Database(path, { create: true, strict: true });
  try {
    migrate(db);
  } catch (error) {
    db.close();
    throw error;
  }
  // An agent run dies with the app; without this its question would look pending forever.
  db.run(
    "update asks set error = 'Horse quit before the agent answered' where answer is null and error is null",
  );

  const get = (key: string) =>
    db.query<{ value: string }, [string]>("select value from settings where key = ?").get(key)
      ?.value;
  const set = (key: string, value: string) =>
    db.run("insert or replace into settings (key, value) values (?, ?)", [key, value]);

  // String(array) stores space IDs as a comma-separated list.
  const spaceIds = (key: "collapsed" | "hidden" | "settledSpaces") =>
    get(key)?.split(",").filter(Boolean) ?? [];
  const autoSettleDays = () => {
    const days = Number(get("autoSettleDays"));
    return Number.isSafeInteger(days) && days > 0 ? days : defaultAutoSettleDays;
  };
  const provider = () =>
    get("aiProvider") === "claude" ? ("claude" as const) : ("codex" as const);
  const disabledProviders = (): Provider[] => JSON.parse(get("disabledProviders") ?? "[]");
  const titleModel = (): NonNullable<Preferences["titleModel"]> =>
    JSON.parse(get("titleModel") ?? '"chat"');
  const models = (): NonNullable<Preferences["aiModels"]> => JSON.parse(get("aiModels") ?? "{}");
  const efforts = (): NonNullable<Preferences["aiEfforts"]> => JSON.parse(get("aiEfforts") ?? "{}");
  const codexRuntime = () => ({
    codexPath: get("codexPath") ?? "",
    codexHome: get("codexHome") ?? "",
  });
  const routing = (aiProvider = provider()) => {
    return {
      aiRouting: get("aiRouting") === "true" && !disabledProviders().includes(aiProvider),
      aiProvider,
      ...(aiProvider === "codex" && codexRuntime()),
      aiModel: models()[aiProvider] ?? "",
      aiEffort: efforts()[aiProvider],
    };
  };
  return {
    routing,
    providerEnabled: (id: Provider) => !disabledProviders().includes(id),
    titleModelFor(chat: ModelChoice) {
      const choice = titleModel();
      if (choice === "off") return;
      const model = choice === "chat" ? chat : choice;
      if (!disabledProviders().includes(model.provider)) return model;
    },
    reviewPresets: (owner: string): ReviewPreset[] => JSON.parse(get("reviews:" + owner) ?? "[]"),
    saveReviews: (owner: string, presets: ReviewPreset[]) =>
      set("reviews:" + owner, JSON.stringify(presets)),
    gitlabServer: () => get("gitlabServer") ?? "",
    gitlabToken: async (server: string) => {
      const secret = JSON.parse((await secrets.get(gitlabKey)) ?? "null");
      return secret?.server === server ? String(secret.token) : "";
    },
    gitlab: async ({ server: input, token }: GitLabSettings) => {
      const server = gitlabServer(input);
      if (server && token?.trim())
        await secrets.set({ ...gitlabKey, value: JSON.stringify({ server, token: token.trim() }) });
      else if (!server || token !== undefined || server !== get("gitlabServer"))
        await secrets.delete(gitlabKey);
      set("gitlabServer", server);
    },
    notificationHistory: ({ owner, history }: HistoryRequest): NotificationHistory => {
      const key = "notifications:" + owner;
      const saved = history ?? JSON.parse(get(key) ?? "null") ?? emptyHistory;
      const recent = recentHistory(saved);
      if (history || recent !== saved) set(key, JSON.stringify(recent));
      return recent;
    },
    listDrafts: ({ owner }: { owner: string }): DraftSummary[] =>
      db
        .query<{ id: string; state: string | null; names: string }, [string]>(
          `select id, state, (select json_group_array(json_extract(value, '$.name')) from json_each(files)) as names
         from drafts where owner = ? order by rowid desc`,
        )
        .all(owner)
        .map(({ id, state, names }) => ({ id, state, filenames: JSON.parse(names) })),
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
    categoryOrder: (owner: string): string[] => JSON.parse(get("categoryOrder:" + owner) ?? "[]"),
    setCategoryOrder: (owner: string, names: string[]) =>
      set("categoryOrder:" + owner, JSON.stringify(names)),
    settings: async (): Promise<Settings> => ({
      aiRouting: get("aiRouting") === "true",
      aiProvider: provider(),
      disabledProviders: disabledProviders(),
      titleModel: titleModel(),
      aiModels: models(),
      aiEfforts: efforts(),
      chatDefaults: JSON.parse(get("chatDefaults") ?? "null") ?? undefined,
      ...codexRuntime(),
      statusMcp: get("statusMcp") === "true",
      spaceMcp: get("spaceMcp") === "true",
      reviewMcp: get("reviewMcp") === "true",
      gitlabServer: get("gitlabServer") ?? "",
      channelMcp: get("channelMcp") === "true",
      theme: (get("theme") as Theme | undefined) ?? "dark",
      codeTheme: get("codeTheme") ?? "auto",
      notificationsMuted: get("notificationsMuted") === "true",
      sounds: get("sounds") !== "false",
      debug: get("debug") === "true",
      collapsed: spaceIds("collapsed"),
      collapsedChannelCategories: JSON.parse(get("collapsedChannelCategories") ?? "[]"),
      unmutedChannelsOnly: get("unmutedChannelsOnly") === "true",
      channelOrder: JSON.parse(get("channelOrder") ?? "[]"),
      hidden: spaceIds("hidden"),
      settledSpaces: spaceIds("settledSpaces"),
      reopenOnMentionsOnly: get("reopenOnMentionsOnly") !== "false",
      autoSettle: get("autoSettle") !== "false",
      autoSettleDays: autoSettleDays(),
      hideEmpty: get("hideEmpty") === "true",
      showRecentPeople: get("showRecentPeople") !== "false",
      server: get("server") ?? "",
      userAgent: get("userAgent") ?? "",
      ...noCookies,
      ...JSON.parse((await secrets.get(cookiesKey)) ?? "{}"),
    }),
    setPreferences: (preferences: Partial<Preferences>) => {
      for (const [key, value] of Object.entries(preferences))
        if (key !== "gitlabServer")
          set(
            key,
            key === "collapsedChannelCategories" ||
              key === "channelOrder" ||
              key === "chatDefaults" ||
              key === "disabledProviders" ||
              key === "titleModel" ||
              key === "aiModels" ||
              key === "aiEfforts"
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
    account: (owner: string, onMention?: MentionListener, onRule?: (row: Filed) => void) =>
      accountStore(db, owner, autoSettleDays, onMention, onRule),
  };
}

function accountStore(
  db: Database,
  owner: string,
  autoSettleDays: () => number,
  onMention?: MentionListener,
  onRule?: (row: Filed) => void,
) {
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
    // Rules prove the destination id belonged to this account, but not its global name.
    db.run(
      `insert or ignore into spaces (owner, id, name, position)
      select owner, space_id, 'Recovered space', 2 from space_rules where owner = ?1`,
      [owner],
    );
  })();
  const columns = `customTags, tags, data, space, settled, keepOpen, pinned, ${isUnread} as unread`;
  type Row = {
    customTags: string | null;
    tags: string | null;
    data: string;
    space: string;
    settled: number;
    keepOpen: number;
    pinned: number;
    unread: number;
  };
  const filed = ({
    customTags,
    tags,
    data,
    space,
    settled,
    keepOpen,
    pinned,
    unread,
  }: Row): Filed => ({
    ...(customTags && { customTags: JSON.parse(customTags) }),
    ...(tags && { tags: JSON.parse(tags) }),
    data,
    space,
    settled: settled === 1,
    ...(pinned && { pinned: true }),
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

  const previousActivity = db.query<
    { count: number; last_at: number; space: string },
    [string, string]
  >(
    "select space, last_at, coalesce(json_extract(data,'$.unread_mentions'),0) as count from threads where owner=? and id=?",
  );
  const writeThread = ({ id, lastAt, data, mention, activityChannel }: Stored) => {
    const previous =
      mention || activityChannel !== undefined ? previousActivity.get(owner, id) : undefined;
    const { space = guest, count = 0, last_at: previousAt } = previous ?? {};
    const fresh = !!mention && JSON.parse(data).unread_mentions > count;
    const advanced = lastAt > (previousAt ?? 0);
    const channelId = fresh ? mention.channelId : advanced ? activityChannel : undefined;
    const destination = channelId
      ? spaceRules().find((rule) => rule.channelIds.includes(channelId))?.spaceId
      : undefined;
    // Replaying an unread thread must not undo a manual move.
    const row = filed(
      db
        .query<Row, [string, string, number, string, string | null]>(
          `insert into threads (id, owner, last_at, data, space) values (?, ?, ?, ?, coalesce(?5, 'guest'))
           on conflict (owner, id) do update set
             space = case when threads.space = 'guest' and ?5 is not null
               then excluded.space else space end,
             settled = settled and (excluded.last_at <= last_at or not exists (
               select 1 from settings where key = 'reopenOnMentionsOnly' and value = 'false'
             )),
             last_at = excluded.last_at,
             data = excluded.data
           returning ${columns}`,
        )
        .get(id, owner, lastAt, data, destination ?? null)!,
    );
    // Route only after the entire batch commits.
    return {
      id,
      row,
      notify() {
        if (space === guest && destination && destination !== guest) onRule?.(row);
        // Backfill tags on older caches without routing an already-seen mention.
        if (!mention || (!fresh && row.tags)) return;
        const reopenAfter = fresh && row.settled && advanced ? previousAt : undefined;
        onMention?.(row, fresh && !destination, reopenAfter);
      },
    };
  };
  const writeBatch = db.transaction((threads: readonly Stored[]) => threads.map(writeThread));
  const saveThreads = (threads: readonly Stored[]) => {
    const rows = new Map<string, Filed>();
    if (!threads.length) return rows;
    for (const { id, row, notify } of writeBatch(threads)) {
      notify();
      rows.set(id, row);
    }
    return rows;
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

  // Guest is complete down to the newest unfinished team. Fetch unseen teams first.
  type NextTeam = { teamId: string; at: number; before?: string; synced?: number };
  function nextTeam(teamIds: readonly string[]): NextTeam | undefined {
    let next: NextTeam | undefined;
    for (const teamId of teamIds) {
      const page = horizon(teamId);
      if (!page) return { teamId, at: Number.MAX_SAFE_INTEGER };
      if (page.before === null || (next && next.at >= page.at)) continue;
      next = { teamId, at: page.at, before: page.before, synced: page.synced };
    }
    return next;
  }

  async function loadOlder(team: NextTeam, older: Older) {
    const synced = team.synced ?? Date.now();
    const page = await older(team.teamId, team.before);
    const routed = saveThreads(page.threads);
    setHorizon(team.teamId, {
      before: page.before,
      at: Math.min(team.at, ...page.threads.map((t) => t.lastAt)),
      synced,
    });
    // Older Guest pages can also populate spaces the view has already listed.
    for (const [id, row] of routed) {
      if (row.space === guest) routed.delete(id);
    }
    return routed;
  }

  const named = (name: string) => {
    if (name.trim() === "") throw new Error("A space needs a name");
    return name.trim();
  };
  // The deleted space's threads go to Guest, settled ones staying settled.
  const deleteSpace = db.transaction((id: string) => {
    db.run("update threads set space = ? where owner = ? and space = ?", [guest, owner, id]);
    db.run("delete from space_rules where owner = ? and space_id = ?", [owner, id]);
    db.run("delete from spaces where owner = ? and id = ?", [owner, id]);
  });

  const spaceDetails = ({
    description,
    aiEnabled,
    tags,
  }: Pick<Space, "description" | "aiEnabled" | "tags">) => [
    description?.trim() ?? "",
    Number(!!aiEnabled),
    tags ? JSON.stringify(tags) : null,
  ];

  /** Applies the change, if any, and answers with every space in order. */
  const spaces = (change?: SpaceChange) => {
    switch (change?.type) {
      case "add":
        db.run(
          "insert into spaces (owner, id, name, description, aiEnabled, tags, position) values (?, ?, ?, ?, ?, ?, (select coalesce(min(position), 0) - 1 from spaces where owner = ?1))",
          [owner, crypto.randomUUID(), named(change.name), ...spaceDetails(change)],
        );
        break;
      case "describe":
        if (change.id === guest) break;
        db.run(
          "update spaces set description=?,aiEnabled=?,tags=coalesce(?,tags) where owner=? and id=?",
          [...spaceDetails(change), owner, change.id],
        );
        break;
      case "rename":
      case "delete":
        if (change.id === guest) throw new Error("Guest stays as it is");
        if (change.type === "delete") deleteSpace(change.id);
        else
          db.run("update spaces set name = ? where owner = ? and id = ?", [
            named(change.name),
            owner,
            change.id,
          ]);
        break;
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
    return listed.map(({ id, name, description, aiEnabled, tags }) => ({
      tags: tags ? (JSON.parse(tags) as string[]) : undefined,
      description: description || undefined,
      aiEnabled: aiEnabled ? true : undefined,
      id,
      name,
    }));
  };

  return {
    spaceRules,
    recordRouting: db.transaction((event: RoutingEvent) => {
      db.run("insert into routing_history (owner, event) values (?, ?)", [
        owner,
        JSON.stringify(event),
      ]);
      db.run(
        `delete from routing_history where owner = ?1 and id <= (
          select id from routing_history where owner = ?1 order by id desc limit 1 offset ?2
        )`,
        [owner, routingHistoryLimit],
      );
    }),
    routingHistory: (): RoutingEvent[] =>
      db
        .query<{ event: string }, [string]>(
          "select event from routing_history where owner = ? order by id desc",
        )
        .all(owner)
        .map(({ event }) => JSON.parse(event)),
    pendingMutes: () =>
      db
        .query<{ id: string; settled: number; state: string; channelId: string }, [string]>(
          `select id, settled, settlement_mute as state, json_extract(data,'$.post.channel_id') as channelId
       from threads where owner=? and (settlement_mute='pending' or (settlement_mute='muted' and settled=0))`,
        )
        .all(owner),
    recordMute: (id: string, muted: boolean) =>
      db.run(
        `update threads set settlement_mute=case when ?1 then 'muted' when settled then 'pending' end,
       data=case when ?1=0 and json_extract(data,'$.is_muted') then json_set(data,'$.is_muted',json('false')) else data end
       where owner=? and id=?`,
        [Number(muted), owner, id],
      ),
    // Threads settled before we tracked the transition sort last, by activity.
    recentlySettled: (space: string) =>
      db
        .query<Row, [string, string]>(
          `select ${columns} from threads where owner = ? and space = ? and settled = 1
         order by settled_at desc, last_at desc, id desc limit 3`,
        )
        .all(owner, space)
        .map(filed),
    autoSettle: (now = Date.now()) => {
      const cutoff = now - autoSettleDays() * 24 * 60 * 60 * 1000;
      return db
        .query<{ id: string }, [string, number]>(
          `update threads set settled = 1
         where owner = ?1 and settled = 0 and keepOpen = 0 and pinned = 0 and last_at <= ?2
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
    saveThread: (thread: Stored) => {
      const { row, notify } = writeThread(thread);
      notify();
      return row;
    },
    saveThreads,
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
    place: (id: string, { space, settled, keepOpen, pinned }: Place) => {
      const row = db
        .query<Row, [string, number, number | null, number | null, number, string, string]>(
          `update threads set space = ?, settled = ?, keepOpen = coalesce(?, keepOpen), pinned = coalesce(?, pinned),
           reopened_at = case when ?2=0 and settled=1 then ? else reopened_at end where id = ? and owner = ? returning ${columns}`,
        )
        .get(
          space,
          Number(settled),
          keepOpen === undefined ? null : Number(keepOpen),
          pinned === undefined ? null : Number(pinned),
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
            `with totals as (
               select space, count(*) - sum(settled) as open, sum(settled) as settled
               from threads where owner = ?1 group by space
             ), badges as (
               select space, count(*) as unread, sum(json_extract(data, '$.unread_mentions')) as mentions
               from threads where owner = ?1 and settled = 0 and ${isUnread} group by space
             )
             select totals.*, coalesce(badges.unread, 0) as unread, badges.mentions
             from totals left join badges using (space)`,
          )
          .all(owner)
          .map(({ space, mentions, ...count }) => [
            space,
            mentions ? { ...count, mentions } : count,
          ]),
      );
      return counts;
    },
    recordChannelInteraction: (channelId: string, at: number) => {
      db.run(
        `insert into recent_channels (owner, channel_id, last_interaction_at) values (?, ?, ?)
         on conflict (owner, channel_id) do update set last_interaction_at = excluded.last_interaction_at
         where excluded.last_interaction_at > recent_channels.last_interaction_at`,
        [owner, channelId, at],
      );
    },
    channelInteractions: () =>
      new Map(
        db
          .query<{ channel_id: string; last_interaction_at: number }, [string]>(
            "select channel_id, last_interaction_at from recent_channels where owner = ?",
          )
          .all(owner)
          .map((row) => [row.channel_id, row.last_interaction_at]),
      ),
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
      {
        space,
        settled,
        cursor,
        limit = pageSize,
        includeDrafts,
      }: Place & { cursor?: string; limit?: number; includeDrafts?: boolean },
      older: Older,
      onRouted?: (rows: Map<string, Filed>) => Promise<void>,
    ): Promise<{ threads: Filed[]; cursor?: string }> => {
      const after: { pinned?: number; at: number; id: string } = cursor
        ? JSON.parse(cursor)
        : { at: Number.MAX_SAFE_INTEGER, id: "" };
      const teams = space === guest && !settled ? teamIds : [];
      for (;;) {
        const edge = nextTeam(teams);
        const rows = db
          .query<
            Row & { id: string; last_at: number },
            [string, string, number, number, number, number, string, number]
          >(
            `select id, last_at, ${columns} from threads
             where owner = ? and space = ? and settled = ? and (pinned or last_at >= ?) and (pinned, last_at, id) < (?, ?, ?)
             order by pinned desc, last_at desc, id desc limit ?`,
          )
          .all(
            owner,
            space,
            Number(settled),
            edge?.at ?? 0,
            after.pinned ?? 2,
            after.at,
            after.id,
            limit,
          );
        const full = rows.length === limit;
        if (full || !edge) {
          const last = full && rows.at(-1);
          // Surface older drafts immediately without moving the activity pagination boundary.
          if (includeDrafts && !settled && !cursor && last) {
            rows.push(
              ...db
                .query<
                  Row & { id: string; last_at: number },
                  [string, string, number, number, string]
                >(
                  `select id, last_at, ${columns} from threads
               where owner = ?1 and space = ?2 and settled = 0
                 and id in (select id from drafts where owner = ?1)
                 and (pinned, last_at, id) < (?3, ?4, ?5)
               order by pinned desc, last_at desc, id desc`,
                )
                .all(owner, space, last.pinned, last.last_at, last.id),
            );
          }
          return {
            threads: rows.map(filed),
            cursor: last
              ? JSON.stringify({ pinned: last.pinned, at: last.last_at, id: last.id })
              : undefined,
          };
        }
        // oxlint-disable-next-line no-await-in-loop -- each page starts where the last one ended
        const routed = await loadOlder(edge, older);
        // oxlint-disable-next-line no-await-in-loop -- publish each stored page even if the next fails
        if (routed.size && onRouted) await onRouted(routed);
      }
    },
    setChatTitle: (messageId: string, title: string) =>
      db.run(
        "update asks set title = ? where id = (select min(id) from asks where owner = ? and message_id = ?)",
        [title, owner, messageId],
      ),
    asks: () => {
      const rows = db
        .query<
          {
            message_id: string;
            title: string | null;
            question: string;
            answer: string | null;
            error: string | null;
            chat: string | null;
            work: string | null;
            visuals: string | null;
          },
          [string]
        >(
          "select message_id, title, question, answer, error, chat, work, visuals from asks where owner = ? order by id",
        )
        .all(owner);
      const asks: Record<string, Ask[]> = {};
      for (const { message_id, title, question, answer, error, chat, work, visuals } of rows)
        (asks[message_id] ??= []).push({
          question,
          ...(title && { title }),
          ...(chat && { chat: JSON.parse(chat) }),
          ...(work && { work: JSON.parse(work) }),
          ...(visuals && { visuals: JSON.parse(visuals) }),
          ...(answer !== null && { answer }),
          ...(error !== null && { error }),
        });
      return asks;
    },
    /** Saves the question before the agent runs, then its answer or failure. */
    ask: async (
      question: Question,
      agent: (question: Question, history: Ask[]) => Promise<AgentReply>,
    ) => {
      const history = db
        .query<Ask, [string, string]>(
          "select question, answer from asks where owner = ? and message_id = ? and answer is not null order by id desc limit 30",
        )
        .all(owner, question.messageId)
        .reverse();
      const { lastInsertRowid: id } = db.run(
        "insert into asks (owner, thread_id, message_id, question, chat) values (?, ?, ?, ?, ?)",
        [
          owner,
          question.chat.threadId,
          question.messageId,
          question.text,
          JSON.stringify(question.chat),
        ],
      );
      try {
        const reply = await agent(question, history);
        const visuals = reply.visuals?.length ? JSON.stringify(reply.visuals) : null;
        db.transaction(() => {
          db.run("update asks set answer = ?, work = ?, visuals = ? where id = ?", [
            reply.answer,
            reply.work ? JSON.stringify(reply.work) : null,
            visuals,
            id,
          ]);
          // All chats load together. Keep the newest 16 MiB per account, preserving answer text.
          if (visuals)
            db.run(
              `update asks set visuals = null where id in (
                select id from (
                  select id, sum(length(cast(visuals as blob))) over (order by id desc) as bytes
                  from asks where owner = ? and visuals is not null
                ) where bytes > ?
              )`,
              [owner, 16 * 1024 * 1024],
            );
        })();
        return reply;
      } catch (error) {
        db.run("update asks set error = ? where id = ?", [String(error), id]);
        throw error;
      }
    },
  };
}
