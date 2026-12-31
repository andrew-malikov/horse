import {
  MergeRequestApprovals,
  type MergeRequestDiffSchema,
  type MergeRequestLevelMergeRequestApprovalSchema,
  MergeRequests,
  Users,
} from "@gitbeaker/rest";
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

async function approvedByMe(
  config: ReturnType<typeof options>,
  approval: MergeRequestLevelMergeRequestApprovalSchema,
) {
  const { user_has_approved, approved_by } = approval;
  if (typeof user_has_approved === "boolean") return user_has_approved;
  if (!approved_by) return undefined;
  if (!approved_by.length) return false;
  const me = await new Users(config).showCurrentUser().catch(() => undefined);
  return me && approved_by.some(({ user }) => user.id === me.id);
}

function lineCounts(diffs: MergeRequestDiffSchema[] | undefined, fileCount: number) {
  if (!diffs || diffs.length !== fileCount) return;
  let added = 0;
  let removed = 0;
  for (const { diff, collapsed, too_large } of diffs) {
    if (!diff || collapsed || too_large) return;
    for (const line of diff.split("\n")) {
      if (line.startsWith("+")) added++;
      if (line.startsWith("-")) removed++;
    }
  }
  return { added, removed };
}

export async function previewMR(server: string, href: string, token: string): Promise<MRPreview> {
  const mr = parseMR(server, href);
  if (!mr) throw new Error("Invalid GitLab merge request URL.");
  const config = options(server, token);
  const { requests, data } = await details(config, mr);
  const iid = Number(mr.iid);
  const files = data.changes_count || undefined;
  const fileCount = Number(files);
  // Don't download large patches just to decorate a chat link.
  const [approval, diffs] = await Promise.all([
    new MergeRequestApprovals(config)
      .showConfiguration(mr.project, { mergerequestIId: iid })
      .catch(() => undefined),
    fileCount <= 100
      ? requests.allDiffs(mr.project, iid, { perPage: 100, maxPages: 1 }).catch(() => undefined)
      : undefined,
  ]);
  const canApprove = token && data.state === "opened";
  return {
    title: data.title,
    state: data.state,
    approvedByMe: canApprove && approval ? await approvedByMe(config, approval) : undefined,
    approvalSha: canApprove ? data.sha : undefined,
    files,
    lines: lineCounts(diffs, fileCount),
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
