import type { Client4 } from "@mattermost/client";
import { afterEach, expect, it, vi } from "vitest";
import { userPresence } from "./presence";

afterEach(() => {
  vi.useRealTimers();
});

it("keeps a live status over an older snapshot and reconciles missed updates", async () => {
  vi.useFakeTimers();
  const publish = vi.fn<Parameters<typeof userPresence>[1]>();
  const client = { getStatusesByIds: async () => [{ user_id: "alice", status: "away" }] };
  const presence = userPresence(client, publish);
  presence.track(new Set(["alice", "bob"]));
  presence.update("alice", "dnd");
  expect(publish).toHaveBeenLastCalledWith({ alice: "dnd" });
  await vi.advanceTimersByTimeAsync(0);
  expect(publish).toHaveBeenLastCalledWith({ alice: "dnd", bob: "offline" });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(publish).toHaveBeenLastCalledWith({ alice: "away", bob: "offline" });
  presence.close();
});

it("ignores unrelated users and stops pending and periodic updates on disconnect", async () => {
  vi.useFakeTimers();
  const publish = vi.fn<Parameters<typeof userPresence>[1]>();
  const getStatusesByIds = vi.fn<Client4["getStatusesByIds"]>(async () => [
    { user_id: "alice", status: "online" },
  ]);
  const presence = userPresence({ getStatusesByIds }, publish);
  presence.track(new Set(["alice"]));
  presence.update("bob", "online");
  presence.close();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(publish).not.toHaveBeenCalled();
  expect(getStatusesByIds).toHaveBeenCalledTimes(1);
});

it("loads new authors while contacts are loading and drops authors who leave the view", async () => {
  vi.useFakeTimers();
  const publish = vi.fn<Parameters<typeof userPresence>[1]>();
  const getStatusesByIds = vi.fn<Client4["getStatusesByIds"]>(async (ids) =>
    ids.map((user_id) => ({ user_id, status: "online" })),
  );
  const presence = userPresence({ getStatusesByIds }, publish);
  presence.track(new Set(["alice"]));
  presence.track(new Set(["alice", "bob"]));
  expect(getStatusesByIds).toHaveBeenLastCalledWith(["bob"]);
  await vi.advanceTimersByTimeAsync(0);
  expect(publish).toHaveBeenLastCalledWith({ alice: "online", bob: "online" });
  presence.track(new Set(["alice"]));
  presence.update("bob", "away");
  expect(publish).toHaveBeenLastCalledWith({ alice: "online" });
  presence.close();
});
