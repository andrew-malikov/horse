import { expect, it } from "vitest";
import { pipFrames, pipSource } from "./pip-frames";

const source = { attempt: 0, speaker: "Alice", screen: false, videoMuted: false };

it("shows a remote presentation but never captures our own desktop in PiP", () => {
  const participants = new Map([
    ["a", "Alice"],
    ["b", "Bob"],
  ]);
  expect(pipSource(participants, "b", "a", null)).toEqual({
    speaker: "b",
    name: "Bob",
    screen: true,
  });
  expect(pipSource(participants, null, "a", null)).toEqual({
    speaker: "a",
    name: "Alice",
    screen: false,
  });
});

it("falls back to a present speaker, including our camera, after someone leaves", () => {
  const participants = new Map([
    ["a", "Alice"],
    ["b", "Bob"],
  ]);
  expect(pipSource(participants, undefined, "left", "b").speaker).toBe("b");
  expect(pipSource(participants, undefined, null, "b").speaker).toBeNull();
  expect(pipSource(participants, undefined, "left", undefined).speaker).toBe("a");
  expect(pipSource(new Map(), undefined, "left", undefined).speaker).toBeNull();
});

it("ignores late frames without releasing the new meeting's capture", () => {
  const frames = pipFrames();
  expect(frames.request()).toBeUndefined();
  frames.update(source);
  expect(frames.request()).toBe(0);
  expect(frames.update({ ...source, attempt: 1 })).toBe(true);
  expect(frames.request()).toBe(1);
  expect(frames.receive(0)).toBe(false);
  expect(frames.request()).toBeUndefined();
  expect(frames.receive(1)).toBe(true);
  expect(frames.request()).toBe(1);
  expect(frames.update(null)).toBe(true);
  expect(frames.receive(1)).toBe(false);
});

it("clears changed sources and muted self video while keeping capture paced", () => {
  const frames = pipFrames();
  frames.update(source);
  frames.request();
  expect(frames.update({ ...source, videoMuted: true })).toBe(false);
  expect(frames.update({ ...source, screen: true })).toBe(true);
  expect(frames.update({ ...source, screen: true, speaker: "Bob" })).toBe(true);
  expect(frames.request()).toBeUndefined();
  const self = { ...source, speaker: null };
  frames.update(self);
  expect(frames.update({ ...self, videoMuted: true })).toBe(true);
});
