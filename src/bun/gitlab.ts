import { MergeRequestApprovals, MergeRequests, Users } from "@gitbeaker/rest";
import type { MRApproval, MRPreview } from "@domain/gitlab";
import { parseMR, type MergeRequest } from "@domain/reviews";

function options(host: string, token: string) {
  // Authorization is stripped on cross-origin redirects, unlike custom headers.
  return { host, queryTimeout: 10_000, ...(token && { oauthToken: token }) };
}

async function details(config: ReturnType<typeof options>, mr: MergeRequest) {
  const requests = new MergeRequests(config);
  const data = await requests.show(mr.project, Number(mr.iid)).catch(() => {
    throw new Error("Cannot read GitLab merge request. Check the link and token permissions.");
  });
  if (!data.title?.trim()) throw new Error("GitLab returned no merge request title.");
  return { data, requests };
}

export async function mergeRequestTitle(server: string, mr: MergeRequest, token: string) {
  return (await details(options(server, token), mr)).data.title;
}

export async function previewMR(server: string, href: string, token: string): Promise<MRPreview> {
  const mr = parseMR(server, href);
  if (!mr) throw new Error("Invalid GitLab merge request URL.");
  const config = options(server, token);
  const { requests, data } = await details(config, mr);
  const iid = Number(mr.iid);
  const files = data.changes_count || undefined;
  // Don't download large patches just to decorate a chat link.
  const [approval, diffs] = await Promise.all([
    new MergeRequestApprovals(config)
      .showConfiguration(mr.project, { mergerequestIId: iid })
      .catch(() => undefined),
    files && Number(files) <= 100
      ? requests.allDiffs(mr.project, iid, { perPage: 100, maxPages: 1 }).catch(() => undefined)
      : undefined,
  ]);
  let approvedByMe;
  if (token && data.state === "opened" && approval) {
    if (typeof approval.user_has_approved === "boolean") {
      approvedByMe = approval.user_has_approved;
    } else if (approval.approved_by?.length) {
      const me = await new Users(config).showCurrentUser().catch(() => undefined);
      if (me) approvedByMe = approval.approved_by.some(({ user }) => user.id === me.id);
    } else if (approval.approved_by) {
      approvedByMe = false;
    }
  }
  let lines;
  if (
    diffs &&
    diffs.length === Number(files) &&
    diffs.every((d) => d.diff && !d.collapsed && !d.too_large)
  ) {
    let added = 0,
      removed = 0;
    for (const { diff } of diffs) {
      for (const line of diff.split("\n")) {
        if (line.startsWith("+")) added++;
        if (line.startsWith("-")) removed++;
      }
    }
    lines = { added, removed };
  }
  return {
    title: data.title,
    state: data.state,
    approvedByMe,
    approvalSha: token && data.state === "opened" ? data.sha : undefined,
    files,
    lines,
    pipeline: (data.head_pipeline ?? data.pipeline)?.status,
    approvals: approval?.approved_by?.length,
  };
}

export async function setMRApproval(
  server: string,
  { href, sha, approved }: MRApproval,
  token: string,
) {
  const mr = parseMR(server, href);
  if (!mr || !token || !sha) throw new Error("Cannot approve this merge request.");
  const approvals = new MergeRequestApprovals(options(server, token));
  const iid = Number(mr.iid);
  if (approved) await approvals.approve(mr.project, iid, { sha });
  else await approvals.unapprove(mr.project, iid);
}
