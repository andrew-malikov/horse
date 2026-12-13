import type { Client4 } from "@mattermost/client";

export function organizer(
  client: Client4,
  userId: string,
  teams: { id: string; display_name: string }[],
  changed: () => void,
) {
  const checkTeam = (id: string) => {
    if (!teams.some((t) => t.id === id)) throw new Error("Unknown team");
  };
  return {
    list: () =>
      Promise.all(
        teams.map(async (team) => {
          const [channels, { categories, order }] = await Promise.all([
            client.getMyChannels(team.id),
            client.getChannelCategories(userId, team.id),
          ]);
          return {
            teamId: team.id,
            name: team.display_name,
            channels: channels.map(({ id, name, display_name, type }) => ({
              id,
              name,
              displayName: display_name,
              type,
            })),
            categories: order.flatMap((id) =>
              categories
                .filter((c) => c.id === id)
                .map((c) => ({
                  id,
                  name: c.display_name,
                  type: c.type,
                  channelIds: c.channel_ids,
                })),
            ),
          };
        }),
      ),
    create: async (teamId: string, name: string) => {
      checkTeam(teamId);
      const category = await client.createChannelCategory(userId, teamId, {
        team_id: teamId,
        user_id: userId,
        type: "custom",
        display_name: name,
        channel_ids: [],
      });
      changed();
      return { id: category.id, name: category.display_name };
    },
    assign: async (teamId: string, categoryId: string, channelIds: string[]) => {
      checkTeam(teamId);
      const [{ categories }, channels] = await Promise.all([
        client.getChannelCategories(userId, teamId),
        client.getMyChannels(teamId),
      ]);
      const target = categories.find((c) => c.id === categoryId && c.type === "custom");
      if (!target) throw new Error("Choose a custom category in this team");
      const ids = new Set(channelIds);
      for (const id of ids)
        if (!channels.some((c) => c.id === id)) throw new Error("Choose channels in this team");
      const edits = categories
        .filter(
          (c) => c === target || (c.type !== "managed" && c.channel_ids.some((id) => ids.has(id))),
        )
        .map((c) =>
          Object.assign(c, {
            channel_ids:
              c === target
                ? [...new Set([...c.channel_ids, ...ids])]
                : c.channel_ids.filter((id) => !ids.has(id)),
          }),
        );
      await client.updateChannelCategories(userId, teamId, edits);
      changed();
      return { categoryId, channelIds: [...ids] };
    },
  };
}
