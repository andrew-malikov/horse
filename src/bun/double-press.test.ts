import { expect, it } from "vitest";

import { doublePress } from "./double-press";

it("confirms only a second press inside the window, then starts over", () => {
  const press = doublePress(1000);
  expect([press(0), press(500), press(600), press(2000), press(2500)]).toEqual([
    false,
    true,
    false,
    false,
    true,
  ]);
});
