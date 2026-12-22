import type { Client4 } from "@mattermost/client";
import { afterEach, expect, it, vi } from "vitest";
import { directPresence } from "./presence";

afterEach(() => {
  vi.useRealTimers();
});

it("keeps a live status over an older snapshot and reconciles missed updates", async () => {
  vi.useFakeTimers();
  const publish = vi.fn<Parameters<typeof directPresence>[1]>();
  const client = { getStatusesByIds: async () => [{ user_id: "alice", status: "away" }] };
  const presence = directPresence(client, publish);
  presence.track(
    new Map([
      ["alice", "dm"],
      ["bob", "other"],
    ]),
  );
  presence.update("alice", "dnd");
  expect(publish).toHaveBeenLastCalledWith({ dm: "dnd" });
  await vi.advanceTimersByTimeAsync(0);
  expect(publish).toHaveBeenLastCalledWith({ dm: "dnd", other: "offline" });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(publish).toHaveBeenLastCalledWith({ dm: "away", other: "offline" });
  presence.close();
});

it("ignores unrelated users and stops pending and periodic updates on disconnect", async () => {
  vi.useFakeTimers();
  const publish = vi.fn<Parameters<typeof directPresence>[1]>();
  const getStatusesByIds = vi.fn<Client4["getStatusesByIds"]>(async () => [
    { user_id: "alice", status: "online" },
  ]);
  const presence = directPresence({ getStatusesByIds }, publish);
  presence.track(new Map([["alice", "dm"]]));
  presence.update("bob", "online");
  presence.close();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(publish).not.toHaveBeenCalled();
  expect(getStatusesByIds).toHaveBeenCalledTimes(1);
});
