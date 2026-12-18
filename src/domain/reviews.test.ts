import { expect, it, vi } from "vitest";
import { gitlabServer, parseMR, reviewRequest, type ReviewPreset, type Reviews } from "./reviews";

const server = gitlabServer("https://git.example/forge/");
const url = server + "/group/sub/app/-/merge_requests/72";

it("only accepts MR paths within the configured GitLab service", () => {
  expect(parseMR(server, url + "/diffs?foo=1#note")).toEqual({
    project: "group/sub/app",
    repo: "app",
    iid: "72",
    url,
  });
  for (const link of [
    url.replace("forge", "forge2"),
    url.replace("git.example", "git.example.evil"),
    url.replace("72", "0"),
    url.replace("merge_requests", "issues"),
  ])
    expect(parseMR(server, link)).toBeNull();
  expect(() => gitlabServer("https://user:pass@git.example")).toThrow(/credentials/);
});

it("prepares editable review text from a saved preset without recursively formatting titles", async () => {
  let presets: ReviewPreset[] = [];
  const title = vi.fn<() => Promise<string>>(async () => "Fix {{url}} handling");
  const run: Reviews = (request) =>
    reviewRequest(
      request,
      presets,
      (next) => {
        presets = next;
      },
      server,
      title,
    );
  await run({
    action: "save",
    preset: {
      name: "Team",
      channelId: "team",
      mentions: ["@alice", "bob", "alice"],
      template: "{{repo}}: {{title}}\n{{url}}",
    },
  });
  const preset = (await run({ action: "list" })).presets[0]!;
  const request = { action: "prepare" as const, id: preset.id, url };
  await expect(
    run({ ...request, url: "https://evil.example/a/b/-/merge_requests/1" }),
  ).rejects.toThrow(/configured GitLab/);
  expect(title).not.toHaveBeenCalled();
  expect((await run(request)).draft).toEqual({
    channelId: "team",
    text: "@alice @bob app: Fix {{url}} handling\n" + url,
  });
  await run({ action: "save", preset: { ...preset, template: "{{repo}}: {{handles}}!" } });
  expect((await run(request)).draft?.text).toBe("app: @alice @bob!");
  await run({
    action: "save",
    preset: { ...preset, template: "{{handles}} {{repo}}", mentions: [] },
  });
  expect((await run(request)).draft?.text).toBe("app");
  expect(title).toHaveBeenCalledTimes(1);
  await run({ action: "delete", id: preset.id });
  await expect(run(request)).rejects.toThrow(/no longer exists/);
});
