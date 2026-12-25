import type { UserProfile } from "@mattermost/types/users";
import { expect, it } from "vitest";
import { userProfiles } from "./directory";

it("shares a lookup across a page and resolves omitted profiles individually", async () => {
  const batches: string[][] = [];
  const singles: string[] = [];
  const user = (id: string) => ({ id }) as UserProfile;
  const lookup = userProfiles({
    async getProfilesByIds(ids) {
      batches.push(ids);
      return [user("c"), user("a")];
    },
    async getUser(id) {
      singles.push(id);
      return user(id);
    },
  });
  const authors = await Promise.all(["a", "b", "c", "a"].map(lookup));
  expect(authors.map((author) => author.id)).toEqual(["a", "b", "c", "a"]);
  expect(batches).toEqual([["a", "b", "c"]]);
  expect(singles).toEqual(["b"]);
  lookup.invalidate("c");
  await Promise.all([lookup("c"), lookup("b")]);
  expect(singles).toEqual(["b", "c"]);
});
