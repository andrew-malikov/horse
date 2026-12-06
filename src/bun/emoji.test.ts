import { expect, it } from "vitest";

import { emojiNames } from "./emoji";

it("finds each shortcode once, including ones that are just numbers between colons", () => {
  expect(emojiNames(":opszone_p2: [PROD] :+1: at 10:30:00 :opszone_p2:")).toEqual([
    "opszone_p2",
    "+1",
    "30",
  ]);
});
