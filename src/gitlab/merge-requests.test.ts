import { expect, it, vi } from "vitest";
import { setMRApproval, previewMR } from "./merge-requests";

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

it("only approves the previewed revision on the configured server", async () => {
  const host = "https://git.example.org";
  const href = host + "/group/app/-/merge_requests/4";
  const sha = "a".repeat(40);
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    expect(request.method).toBe("POST");
    expect(request.url).toContain("/merge_requests/4/approve");
    expect(await request.json()).toMatchObject({ sha });
    return Response.json({});
  });
  try {
    await expect(setMRApproval(host, { href, approved: true, sha: "" }, "token")).rejects.toThrow(
      /Cannot approve/,
    );
    await expect(
      setMRApproval(host, { href: href.replace("git.", "other."), approved: true, sha }, "token"),
    ).rejects.toThrow(/Cannot approve/);
    expect(fetcher).not.toHaveBeenCalled();
    await setMRApproval(host, { href, sha, approved: true }, "token");
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    fetcher.mockRestore();
  }
});

it("withdraws only the signed-in user's approval and keeps the other reviewers", async () => {
  const host = "https://git.example.org";
  const href = host + "/group/app/-/merge_requests/4";
  const sha = "a".repeat(40);
  let reviewers = [27, 32];
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    if (path.endsWith("/user")) return Response.json({ id: 27 });
    if (path.endsWith("/approvals"))
      return Response.json({ approved_by: reviewers.map((id) => ({ user: { id } })) });
    if (path.endsWith("/merge_requests/4/unapprove") && request.method === "POST") {
      reviewers = [32];
      return new Response(null, { status: 204 });
    }
    return Response.json({ title: "Fix", state: "opened", sha });
  });
  try {
    expect(await previewMR(host, href, "token")).toMatchObject({
      approvedByMe: true,
      approvals: 2,
    });
    await setMRApproval(host, { href, sha, approved: false }, "token");
    expect(await previewMR(host, href, "token")).toMatchObject({
      approvedByMe: false,
      approvals: 1,
    });
  } finally {
    fetcher.mockRestore();
  }
});
