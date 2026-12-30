export type ReviewPreset = {
  id: string;
  name: string;
  channelId: string;
  mentions: string[];
  template: string;
};
export type ReviewRequest =
  | { action: "list" }
  | { action: "save"; preset: Omit<ReviewPreset, "id"> & { id?: string } }
  | { action: "delete"; id: string }
  | { action: "prepare"; id: string; url: string };
export type ReviewResult = { presets: ReviewPreset[]; draft?: { channelId: string; text: string } };
export type Reviews = (request: ReviewRequest) => Promise<ReviewResult>;
export type GitLabSettings = { server: string; token?: string };

function parseServer(input: string) {
  const url = URL.parse(input);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    return null;
  return url;
}

export function gitlabSettings(input: string, token: string, clear: boolean): GitLabSettings {
  const server = input.trim().replace(/\/+$/, "");
  if (input.trim() && (!/^https:\/\//i.test(server) || !parseServer(server)))
    throw new Error("Enter an HTTPS server URL without credentials, query or fragment.");
  if (clear) return { server, token: "" };
  return token.trim() ? { server, token: token.trim() } : { server };
}

export function gitlabServer(input: string) {
  if (!input.trim()) return "";
  const url = parseServer(input.trim());
  if (!url)
    throw new Error("Enter an HTTPS GitLab server URL without credentials, query or fragment.");
  return url.origin + url.pathname.replace(/\/+$/, "");
}

export function parseMR(server: string, input: string) {
  const base = URL.parse(server);
  const url = URL.parse(input.trim());
  if (
    !base ||
    base.protocol !== "https:" ||
    !url ||
    url.origin !== base.origin ||
    url.username ||
    url.password
  )
    return null;
  const prefix = base.pathname.replace(/\/+$/, "") + "/";
  if (!url.pathname.startsWith(prefix)) return null;
  const match = /^((?:[\w.-]+\/)+[\w.-]+)\/-\/merge_requests\/([1-9]\d*)(?:\/.*)?$/.exec(
    url.pathname.slice(prefix.length),
  );
  if (!match) return null;
  const project = match[1]!;
  const iid = match[2]!;
  return {
    project,
    iid,
    repo: project.split("/").at(-1)!,
    url: base.origin + prefix + project + "/-/merge_requests/" + iid,
  };
}

export type MergeRequest = NonNullable<ReturnType<typeof parseMR>>;

function normalizePreset(
  input: Extract<ReviewRequest, { action: "save" }>["preset"],
): ReviewPreset {
  const { name, channelId, template, mentions } = input;
  if (!name.trim() || !channelId.trim() || !template.trim())
    throw new Error("Enter a name, channel and message template.");
  const users = [...new Set(mentions.map((user) => user.trim().replace(/^@/, "")))];
  if (users.some((user) => !/^[\w.-]+$/.test(user)))
    throw new Error("Enter valid Mattermost usernames.");
  return {
    id: input.id ?? crypto.randomUUID(),
    name: name.trim(),
    channelId: channelId.trim(),
    template,
    mentions: users,
  };
}

function reviewDraft(
  { template, mentions, channelId }: ReviewPreset,
  mr: MergeRequest,
  title: string,
) {
  const handles = mentions.map((name) => "@" + name).join(" ");
  const values = { ...mr, handles, title };
  const placed = template.includes("{{handles}}");
  const message = handles && !placed ? "{{handles}} " + template : template;
  const body = message.replace(
    /\{\{(title|repo|url|handles)\}\}/g,
    (_, key: "title" | "repo" | "url" | "handles") => values[key],
  );
  return { channelId, text: placed && !handles ? body.trim() : body };
}

export async function reviewRequest(
  request: ReviewRequest,
  presets: ReviewPreset[],
  save: (next: ReviewPreset[]) => void,
  server: string,
  title: (mr: MergeRequest) => Promise<string>,
): Promise<ReviewResult> {
  if (request.action === "list") return { presets };
  const id = request.action === "save" ? request.preset.id : request.id;
  const existing = presets.find((p) => p.id === id);
  if (id !== undefined && !existing) throw new Error("Review preset no longer exists.");
  if (request.action === "prepare") {
    const mr = parseMR(server, request.url);
    if (!mr) throw new Error("Paste a merge request link from your configured GitLab server.");
    const preset = existing!;
    const subject = preset.template.includes("{{title}}") ? await title(mr) : "";
    return { presets, draft: reviewDraft(preset, mr, subject) };
  }
  let next: ReviewPreset[];
  if (request.action === "save") {
    const preset = normalizePreset(request.preset);
    next = existing ? presets.map((p) => (p.id === id ? preset : p)) : [...presets, preset];
  } else {
    next = presets.filter((p) => p.id !== id);
  }
  save(next);
  return { presets: next };
}
