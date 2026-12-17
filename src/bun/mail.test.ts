import { expect, test } from "bun:test";
import { exchange } from "./mail";

function fixture(operation: string, content: string, code = "NoError") {
  return exchange(
    { email: "test@example.org", password: "code:password" },
    async () =>
      new Response(`<s:Envelope xmlns:s="soap" xmlns:m="messages" xmlns:t="types">
   <s:Body><m:${operation}Response><m:ResponseMessages><m:${operation}ResponseMessage>
   <m:ResponseCode>${code}</m:ResponseCode>${content}
   </m:${operation}ResponseMessage></m:ResponseMessages></m:${operation}Response></s:Body></s:Envelope>`),
  );
}
test("mixed inbox entries keep their order and Exchange paging cursor", async () => {
  const row = (id: string) =>
    `<t:ItemId Id="${id}"/><t:Subject>Q&amp;A</t:Subject><t:DateTimeReceived>2026-04-10T10:00:00Z</t:DateTimeReceived><t:IsRead>false</t:IsRead>`;
  const page = await fixture(
    "FindItem",
    `<m:RootFolder IncludesLastItemInRange="false" IndexedPagingOffset="3"><t:Items>
 <t:Message>${row("a")}</t:Message><t:MeetingRequest>${row("b")}</t:MeetingRequest><t:Message>${row("c")}</t:Message>
 </t:Items></m:RootFolder>`,
  ).inbox();
  expect(page.next).toBe(3);
  expect(page.messages.map((m) => m.id)).toEqual(["a", "b", "c"]);
  expect(page.messages[0]).toMatchObject({ subject: "Q&A", unread: true });
});
test("preview preserves text and line breaks", async () => {
  expect(
    await fixture(
      "GetItem",
      '<m:Items><t:Message><t:Body BodyType="Text">001\n&lt;hello&gt;</t:Body></t:Message></m:Items>',
    ).preview("a"),
  ).toBe("001\n<hello>");
});
test("HTTP success can still carry an Exchange error", async () => {
  await expect(fixture("GetItem", "", "ErrorItemNotFound").preview("a")).rejects.toThrow(
    "Exchange",
  );
});
