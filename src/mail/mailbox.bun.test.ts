import { expect, test } from "bun:test";
import { exchange, mailbox } from "./exchange";

test("only a successful inbox read replaces saved credentials, and disconnect clears them", async () => {
  let value: string | null = null;
  const mail = mailbox(
    "owner",
    {
      get: async () => value,
      set: async (entry) => {
        value = entry.value;
      },
      delete: async () => {
        value = null;
        return true;
      },
    },
    (login) =>
      exchange(login, async () => {
        if (login.password !== "valid") return new Response(null, { status: 401 });
        return new Response(`<Envelope><Body><FindItemResponse><ResponseMessages><FindItemResponseMessage>
      <ResponseCode>NoError</ResponseCode><RootFolder IncludesLastItemInRange="true"><Items/></RootFolder>
    </FindItemResponseMessage></ResponseMessages></FindItemResponse></Body></Envelope>`);
      }),
  );
  const login = { email: "me@example.org", password: "valid" };
  expect(await mail.inbox({})).toBeNull();
  expect(await mail.inbox({ login })).toMatchObject({ email: login.email, messages: [] });
  await expect(mail.inbox({ login: { ...login, password: "invalid" } })).rejects.toThrow();
  expect((await mail.inbox({}))?.email).toBe(login.email);
  expect(await mail.inbox("disconnect")).toBeNull();
  expect(await mail.inbox({})).toBeNull();
});
