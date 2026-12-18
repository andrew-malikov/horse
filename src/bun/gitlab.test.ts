import { expect, it, vi } from "vitest";
import { previewMR } from "./gitlab";

it("summarizes GitLab changes and keeps the MR when optional stats are unavailable", async () => {
  const host = "https://git.example.org/git";
  const link = host + "/group/sub/app/-/merge_requests/4";
  let limited = false;
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname.endsWith("/approvals"))
      return limited
        ? Response.json({ message: "Forbidden" }, { status: 403 })
        : Response.json({ approved_by: [{ user: { id: 27 } }] });
    if (url.pathname.endsWith("/diffs"))
      return Response.json([
        { diff: "@@ -1 +1 @@\n-old\n+new\n context\n" },
        { diff: "+second", collapsed: limited },
      ]);
    return Response.json({
      title: "Fix",
      changes_count: "2",
      head_pipeline: { status: "success" },
    });
  });
  try {
    await expect(
      previewMR(host, link.replace("git.example.org", "other.example.org"), ""),
    ).rejects.toThrow(/Invalid GitLab/);
    expect(fetcher).not.toHaveBeenCalled();
    expect(await previewMR(host, link, "")).toEqual({
      title: "Fix",
      files: "2",
      lines: { added: 2, removed: 1 },
      pipeline: "success",
      approvals: 1,
    });
    limited = true;
    const partial = await previewMR(host, link, "");
    expect(partial.title).toBe("Fix");
    expect(partial.lines).toBeUndefined();
    expect(partial.approvals).toBeUndefined();
  } finally {
    fetcher.mockRestore();
  }
});
