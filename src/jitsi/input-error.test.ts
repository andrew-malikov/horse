import { expect, it } from "vitest";
import { inputError } from "./input-error";

it("explains how to recover when the chosen camera disappears during a call", () => {
  const cause = new DOMException("Missing", "NotFoundError");
  const wrapped = Object.assign(new Error(), { name: "gum.general", gum: { error: cause } });
  expect(inputError("video", "usb", wrapped, "call")).toMatch(
    /Selected camera unavailable.*Meeting devices/,
  );
  expect(inputError("video", undefined, cause, "preview")).toContain("No camera found");
});

it.each([
  ["gum.permission_denied", "privacy settings"],
  ["gum.timeout", "too long"],
  ["NotReadableError", "Close other apps"],
  ["OverconstrainedError", "different microphone above"],
  ["gum.general", "choose another above"],
])("gives actionable microphone advice for %s", (name, advice) => {
  expect(inputError("audio", undefined, Object.assign(new Error(), { name }), "preview")).toContain(
    advice,
  );
});
