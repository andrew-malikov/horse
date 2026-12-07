import { expect, it } from "bun:test";

import { customStatus } from "./status";

const prop = (status: object) => JSON.stringify(status);
const now = Date.parse("2026-12-07T12:00:00Z");

it("reads a custom status, keeping its end only when it has one, and drops it once over", () => {
  expect(customStatus(undefined, now)).toBeUndefined();
  expect(customStatus("", now)).toBeUndefined();
  expect(
    customStatus(
      prop({
        emoji: "palm_tree",
        text: "Away",
        expires_at: "0001-01-01T00:00:00Z",
      }),
      now,
    ),
  ).toEqual({ emoji: "palm_tree", text: "Away", until: undefined });
  expect(
    customStatus(
      prop({
        emoji: "palm_tree",
        text: "Away",
        expires_at: "2026-12-13T21:59:59Z",
      }),
      now,
    ),
  ).toEqual({
    emoji: "palm_tree",
    text: "Away",
    until: Date.parse("2026-12-13T21:59:59Z"),
  });
  expect(
    customStatus(
      prop({
        emoji: "palm_tree",
        text: "Away",
        expires_at: "2026-12-06T21:59:59Z",
      }),
      now,
    ),
  ).toBeUndefined();
  expect(customStatus(prop({ emoji: "", text: "" }), now)).toBeUndefined();
});
