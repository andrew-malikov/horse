import { expect, it } from "vitest";
import { guest } from "@domain/thread";
import { mockBackend } from "./mock";

it("keeps channel mentions and unread thread mentions independent", async () => {
  const host = mockBackend();
  const design = async () =>
    (await host.channels()).flatMap((c) => c.channels).find((c) => c.id === "design");
  expect(await design()).toMatchObject({ unread: true, mentions: 2 });
  await host.viewChannel({ channelId: "design" });
  expect(await design()).toMatchObject({ unread: false, mentions: 1 });
  expect((await host.counts())[guest]?.mentions).toBe(1);
  const { id } = await host.resolveLink("/team/threads/" + "e".repeat(26));
  const read = await host.read({ threadId: id });
  expect(read?.lastViewedAt).toBe(read!.lastAt);
  expect(await design()).toMatchObject({ mentions: 0 });
  expect((await host.counts())[guest]?.mentions).toBe(0);
});

it("returns settled threads to Guest and removes routing rules when deleting a space", async () => {
  const host = mockBackend();
  const { id } = (await host.spaces({ type: "add", name: "Release" }))[0]!;
  await host.spaceRules([{ spaceId: id, channelIds: ["agents"] }]);
  await host.place({ threadId: "t3", space: id, settled: true });
  expect((await host.counts())[id]).toMatchObject({ settled: 1, open: 0, unread: 0 });
  await host.spaces({ type: "delete", id });
  expect(await host.spaceRules()).toEqual([]);
  expect((await host.counts())[id]).toBeUndefined();
  const { threads } = await host.threads({ space: guest, settled: true });
  expect(threads.map((t) => t.id)).toEqual(["t3"]);
});

it("preserves tags across description edits, renaming and reordering", async () => {
  const host = mockBackend();
  const target = (await host.spaces())[0]!.id;
  const { id } = (await host.spaces({ type: "add", name: "Work" }))[0]!;
  await host.spaces({ type: "describe", id, description: "Builds", tags: ["ci"], aiEnabled: true });
  await host.spaces({ type: "describe", id, description: "Tests", aiEnabled: false });
  await host.spaces({ type: "rename", id, name: "Checks" });
  const spaces = await host.spaces({ type: "move", id, target });
  expect(spaces[1]).toMatchObject({
    id,
    name: "Checks",
    description: "Tests",
    tags: ["ci"],
    aiEnabled: false,
  });
});

it("patches draft files and text independently and lists only nonempty drafts for the owner", async () => {
  const host = mockBackend();
  const key = { owner: "alice", id: "t1" };
  const files = [{ name: "log.txt", data: "data:text/plain,hello" }];
  expect(await host.draft(key)).toBeNull();
  await host.draft({ ...key, patch: { state: "hello" } });
  await host.draft({ ...key, patch: { files } });
  await host.draft({ ...key, owner: "bob", patch: { state: "private" } });
  expect(await host.draft(key)).toEqual({ state: "hello", files });
  await host.draft({ ...key, patch: { state: null } });
  expect(await host.listDrafts("alice")).toEqual([
    { id: "t1", state: null, filenames: ["log.txt"] },
  ]);
  await host.draft({ ...key, patch: { files: [] } });
  expect(await host.listDrafts("alice")).toEqual([]);
});

it("keeps DM roots and inline replies consistent through edits and deletes", async () => {
  const host = mockBackend();
  const { id: channelId } = await host.resolveLink("/team/messages/@bob");
  const { id: threadId } = (await host.reply({ threadId: channelId, text: "Question" }))!;
  await host.messages({ threadId });
  const reply = (await host.reply({ threadId, text: "Answer" }))!;
  await host.postAction({ type: "edit", id: threadId, text: "Updated" });
  expect((await host.posts({ channelId })).messages.at(-1)).toMatchObject({
    text: "Updated",
    replies: 1,
  });
  const page = await host.messages({ threadId });
  expect(page.messages[0]).toMatchObject({ text: "Updated", edited: true });
  expect(page.messages[1]?.id).toBe(reply.id);
  await host.postAction({ type: "delete", id: reply.id });
  expect((await host.messages({ threadId })).thread?.replies).toBe(0);
});

it("adds a custom reaction once and removes the last reactor", async () => {
  const host = mockBackend();
  const { id } = (await host.reply({ threadId: "t3", text: "Ready" }))!;
  const post = async () => (await host.messages({ threadId: "t3" })).messages.at(-1);
  const react = (active: boolean) =>
    host.postAction({ type: "react", id, emoji: "ship_it", active });
  await react(true);
  await react(true);
  expect(await post()).toMatchObject({
    myReactions: ["ship_it"],
    reactions: { ship_it: ["me"] },
    emojis: { ship_it: expect.stringMatching(/^data:image/) },
  });
  await react(false);
  expect((await post())?.reactions?.ship_it).toBeUndefined();
  expect((await post())?.myReactions).toEqual([]);
});

it("updates the build in its original page after selecting a target", async () => {
  const host = mockBackend();
  const threadId = "t1";
  const { cursor } = await host.messages({ threadId });
  const page = async () => (await host.messages({ threadId, cursor })).messages;
  const bot = (await page()).find((m) => m.bot)!;
  await host.postAction({
    type: "button",
    id: bot.id,
    actionId: "target",
    selectedOption: "linux",
  });
  expect((await page()).find((m) => m.id === bot.id)?.attachments).toEqual([
    { text: "Queued for linux" },
  ]);
});

it("resolves replies to their parent thread and rejects foreign or missing targets", async () => {
  const host = mockBackend();
  const messageId = "f".repeat(26);
  expect(await host.resolveLink("/team/pl/" + messageId)).toMatchObject({
    kind: "thread",
    id: "e".repeat(26),
    messageId,
  });
  expect(await host.resolveLink("/team/channels/design")).toMatchObject({
    kind: "channel",
    id: "design",
  });
  await expect(host.resolveLink("https://other.example/team/channels/design")).rejects.toThrow(
    "server",
  );
  await expect(host.resolveLink("/team/pl/" + "a".repeat(26))).rejects.toThrow(
    "message is unavailable",
  );
  await expect(host.resolveLink("/team/channels/missing")).rejects.toThrow(
    "channel is unavailable",
  );
});
