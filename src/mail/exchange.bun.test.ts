import { expect, test } from "bun:test";
import { exchange } from "./exchange";

const login = { email: "test@example.org", password: "code:password" };
function response(operation: string, content: string, code = "NoError") {
  return new Response(`<s:Envelope xmlns:s="soap" xmlns:m="messages" xmlns:t="types">
   <s:Body><m:${operation}Response><m:ResponseMessages><m:${operation}ResponseMessage>
   <m:ResponseCode>${code}</m:ResponseCode>${content}
   </m:${operation}ResponseMessage></m:ResponseMessages></m:${operation}Response></s:Body></s:Envelope>`);
}
function fixture(operation: string, content: string, code?: string) {
  return exchange(login, async () => response(operation, content, code));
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
      '<m:Items><t:Message><t:Body BodyType="Text">001&#xD;\n&lt;hello&gt;</t:Body></t:Message></m:Items>',
    ).preview("a"),
  ).toMatchObject({ html: false, content: "001\r\n<hello>" });
});
test("HTTP success can still carry an Exchange error", async () => {
  await expect(fixture("GetItem", "", "ErrorItemNotFound").preview("a")).rejects.toThrow(
    "Exchange",
  );
});

test("HTML mail resolves an embedded image through its Exchange attachment ID", async () => {
  const mail = exchange(login, async (_url, options) => {
    if (String(options.body).includes("<m:GetAttachment>")) {
      return response(
        "GetAttachment",
        `<m:Attachments><t:FileAttachment>
        <t:AttachmentId Id="file"/><t:ContentType>image/png</t:ContentType><t:Content>YWJj</t:Content>
      </t:FileAttachment></m:Attachments>`,
      );
    }
    return response(
      "GetItem",
      `<m:Items><t:Message>
      <t:Body BodyType="HTML">&lt;p&gt;Q&amp;amp;A&lt;/p&gt;&#xD;
&lt;img src="cid:logo"&gt;</t:Body>
      <t:Attachments><t:FileAttachment>
        <t:AttachmentId Id="file"/><t:ContentType>image/png</t:ContentType>
        <t:ContentId>logo</t:ContentId><t:Size>3</t:Size>
      </t:FileAttachment></t:Attachments>
    </t:Message></m:Items>`,
    );
  });
  expect(await mail.preview("a")).toEqual({
    html: true,
    content: '<p>Q&amp;A</p>\r\n<img src="cid:logo">',
    images: { logo: "data:image/png;base64,YWJj" },
  });
});

test("a temporary 502 recovers on the next inbox read", async () => {
  let attempts = 0;
  const mail = exchange(login, async () =>
    ++attempts === 1
      ? new Response(null, { status: 502 })
      : response(
          "FindItem",
          '<m:RootFolder IncludesLastItemInRange="true"><t:Items/></m:RootFolder>',
        ),
  );
  expect((await mail.inbox()).messages).toEqual([]);
});

test("marking mail read respects the Exchange result even on HTTP success", async () => {
  await fixture("UpdateItem", "").markRead("message");
  await expect(fixture("UpdateItem", "", "ErrorAccessDenied").markRead("message")).rejects.toThrow(
    "Exchange",
  );
});
