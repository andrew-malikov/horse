import { expect, it, vi } from "vitest";
import { gitlabSettings, reviewRequest } from "./reviews";

it("distinguishes keeping, replacing and deleting a saved token", () => {
  const server = "https://git.example/forge";
  expect(gitlabSettings(" " + server + "/// ", "  ", false)).toStrictEqual({ server });
  expect(gitlabSettings(server, " new ", false)).toEqual({ server, token: "new" });
  expect(gitlabSettings(server, "", true)).toEqual({ server, token: "" });
  expect(gitlabSettings(" ", "", false)).toEqual({ server: "" });
});

it.each([
  "http://git.example",
  "https:git.example",
  "https://user@git.example",
  "https://git.example?q",
  "https://git.example#fragment",
  "///",
])("rejects unsafe settings input %s", (server) => {
  expect(() => gitlabSettings(server, "secret", false)).toThrow(/HTTPS/);
});

it.each([
  { name: " " },
  { channelId: "" },
  { template: "\n" },
  { mentions: ["alice", "bad user"] },
])("rejects invalid preset edits %o before persisting", async (edit) => {
  const preset = {
    id: "one",
    name: "Design",
    channelId: "team",
    template: "{{url}}",
    mentions: ["alice"],
  };
  const save = vi.fn<() => void>();

  await expect(
    reviewRequest(
      { action: "save", preset: { ...preset, ...edit } },
      [preset],
      save,
      "",
      async () => "",
    ),
  ).rejects.toThrow(/Enter/);
  expect(save).not.toHaveBeenCalled();
});
