import { expect, it } from "bun:test";
import { threadMutes } from "../mattermost/thread-mutes";
import { openStore } from "./store";

function fixture(statuses: number[] = []) {
  const store = openStore(":memory:").account("me");
  const add = (id: string, muted?: boolean) =>
    store.saveThread({
      id,
      lastAt: 1,
      data: JSON.stringify({ id, post: { channel_id: "chat" }, is_muted: muted }),
    });
  const changes: string[] = [];
  const sync = threadMutes(
    store,
    "me",
    async () => "team",
    async (path, options) => {
      changes.push(`${options.method} ${path} ${options.body}`);
      return Response.json({}, { status: statuses.shift() ?? 200 });
    },
    () => false,
  );
  return { store, add, sync, changes };
}

it("only restores notifications for threads Horse muted on settlement", async () => {
  const { store, add, sync, changes } = fixture();
  add("mine", false);
  add("manual", true);
  add("unknown");
  const ids = ["mine", "manual", "unknown"];
  store.editThreads(ids.map((threadId) => ({ threadId, settled: true })));
  await sync();
  add("mine", true);
  for (const id of ids) store.place(id, { space: "guest", settled: false });
  await sync();
  await sync();
  expect(changes).toEqual([
    'POST /api/v5/users/me/teams/team/threads/mine/change-mute {"is_muted":true}',
    'POST /api/v5/users/me/teams/team/threads/mine/change-mute {"is_muted":false}',
  ]);
});

it("reverses an in-flight automatic mute when the thread immediately reopens", async () => {
  const { store, add, sync, changes } = fixture();
  add("old", false);
  store.autoSettle();
  const done = sync();
  store.place("old", { space: "guest", settled: false });
  await sync();
  await done;
  expect(changes.map((change) => JSON.parse(change.split(" ")[2]!).is_muted)).toEqual([
    true,
    false,
  ]);
});

it("retries a failed mute without repeating a successful one", async () => {
  const { store, add, sync, changes } = fixture([503, 200]);
  add("retry", false);
  store.place("retry", { space: "guest", settled: true });
  await sync();
  await sync();
  await sync();
  expect(changes).toHaveLength(2);
  expect(changes[1]).toBe(changes[0]);
});
