import { isChatZone } from "@domain/settings";
import type { Group } from "@mattermost/types/groups";
import { type Client4, ClientError } from "@mattermost/client";
import type { UserProfile, UserStatus } from "@mattermost/types/users";
import type { MentionTarget, MentionUser, Profile } from "@domain/thread";
import { log } from "../log";
import { cached } from "./cached";

/** Full name when the profile has one, the username otherwise. */
export const fullName = ({ first_name, last_name, username }: UserProfile) =>
  [first_name, last_name].filter(Boolean).join(" ") || username;

/** A channel list or message page requests many authors in the same turn. */
export function userProfiles(client: Pick<Client4, "getProfilesByIds" | "getUser">) {
  let pending: { ids: string[]; users: Promise<Map<string, UserProfile>> } | undefined;
  return cached(async (id) => {
    if (!pending) {
      const ids: string[] = [];
      const users = Promise.resolve().then(async () => {
        if (pending?.ids === ids) pending = undefined;
        const profiles = ids.length === 1 ? [] : await client.getProfilesByIds(ids).catch(() => []);
        return new Map(profiles.map((user) => [user.id, user]));
      });
      pending = { ids, users };
    }
    const { ids, users } = pending;
    ids.push(id);
    if (ids.length === 100) pending = undefined;
    // A bulk lookup may omit a user that can still be resolved individually.
    return (await users).get(id) ?? client.getUser(id);
  });
}

export async function userStatus(client: Client4, id: string): Promise<UserStatus> {
  try {
    return await client.getStatus(id);
  } catch (error) {
    if (
      error instanceof ClientError &&
      error.server_error_id === "app.status.get.missing.app_error"
    )
      return { user_id: id, status: "offline" };
    throw error;
  }
}

export function directory(
  client: Client4,
  url: string,
  authenticatedRequest: (url: string, options: RequestInit) => Promise<Response>,
  toProfile: (user: UserProfile, status: UserStatus, includeAvatar: boolean) => Promise<Profile>,
  toMentionUser: (user: UserProfile) => Promise<MentionUser>,
) {
  type DirectoryGroup = Group & {
    managed_by?: string;
    props?: {
      team_group?: string;
      team_owners?: string[];
      hierarchy?: string[];
      managed_by_display_name?: string;
      link?: string;
    };
  };
  const chatZone = isChatZone(url);
  async function onVacation(id: string) {
    const response = await authenticatedRequest(url + "/api/v5/users/extended", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: [id] }),
    });
    if (!response.ok) return;
    const { users } = (await response.json()) as {
      users?: { id: string; extendedInformation?: { statusTags?: string[] } }[];
    };
    return users
      ?.find((user) => user.id === id)
      ?.extendedInformation?.statusTags?.includes("VACATION_TAG");
  }

  async function directoryGroup(name: string): Promise<DirectoryGroup | undefined> {
    const response = await authenticatedRequest(url + "/api/v5/groups/names", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ names: [name] }),
    });
    if (!response.ok) return;
    const data = (await response.json()) as { groups?: DirectoryGroup[] };
    return data.groups?.find((group) => group.name.toLowerCase() === name.toLowerCase());
  }

  async function findGroup(name: string): Promise<DirectoryGroup | undefined> {
    if (chatZone) {
      const group = await directoryGroup(name).catch(() => undefined);
      if (group) return group;
    }
    const groups = await client.searchGroups({
      q: name,
      filter_allow_reference: true,
      include_member_count: true,
    });
    return groups.find((candidate) => candidate.name.toLowerCase() === name);
  }

  async function groupProfile(group: DirectoryGroup): Promise<MentionTarget> {
    const { managed_by } = group;
    const props = group.props ?? {};
    const main = props.team_group;
    const [team, members] = await Promise.all([
      main ? directoryGroup(main).catch(() => undefined) : undefined,
      client.getProfilesInGroup(group.id, 0, 100).catch((error) => {
        log.error("mattermost", "group members", { error });
        return undefined;
      }),
    ]);
    const link = props.link ? URL.parse(props.link) : null;
    return {
      handle: group.name,
      name: group.display_name || group.name,
      description: group.description,
      mainGroup: main ? { handle: main, name: team?.display_name } : undefined,
      managedBy:
        props.managed_by_display_name ||
        (managed_by && managed_by.charAt(0).toUpperCase() + managed_by.slice(1)),
      managementUrl: link?.protocol === "https:" ? link.href : undefined,
      owners: props.team_owners,
      hierarchy: props.hierarchy,
      memberCount: group.member_count ?? members?.length ?? 0,
      members: members && (await Promise.all(members.map(toMentionUser))),
    };
  }

  return async (handle: string): Promise<MentionTarget> => {
    const name = handle.toLowerCase();
    const user = await client.getUserByUsername(name).catch((error: unknown) => {
      if (error instanceof ClientError && error.status_code === 404) return null;
      throw error;
    });
    if (user) {
      const [status, vacation] = await Promise.all([
        userStatus(client, user.id),
        chatZone && !user.is_bot ? onVacation(user.id).catch(() => undefined) : undefined,
      ]);
      return { ...(await toProfile(user, status, false)), onVacation: vacation };
    }

    const group = await findGroup(name);
    if (!group) throw new Error(`Mention not found: @${handle}`);
    return groupProfile(group);
  };
}
