import { afterEach, expect, it, vi } from "vitest";
import { typingUsers } from "./typing";

afterEach(() => {
  vi.useRealTimers();
});

it("refreshes only the active writer and clears a sent reply in its own conversation", async () => {
  vi.useFakeTimers();
  const publish = vi.fn<(typing: Record<string, string[]>) => void>();
  const users = typingUsers(async (user) => user, publish);
  await users.start("channel", "Alice");
  await users.start("thread", "Alice");
  await users.start("thread", "Bob");
  expect(publish).toHaveBeenLastCalledWith({ channel: ["Alice"], thread: ["Alice", "Bob"] });
  vi.advanceTimersByTime(3000);
  await users.start("thread", "Bob");
  users.stop("thread", "Alice");
  expect(publish).toHaveBeenLastCalledWith({ channel: ["Alice"], thread: ["Bob"] });
  vi.advanceTimersByTime(2000);
  expect(publish).toHaveBeenLastCalledWith({ thread: ["Bob"] });
  vi.advanceTimersByTime(3000);
  expect(publish).toHaveBeenLastCalledWith({});
});

it("ignores a late name lookup after the user posts", async () => {
  const publish = vi.fn<(typing: Record<string, string[]>) => void>();
  const users = typingUsers(async () => "Alice", publish);
  const pending = users.start("thread", "alice");
  users.stop("thread", "alice");
  await pending;
  expect(publish).not.toHaveBeenCalled();
});
