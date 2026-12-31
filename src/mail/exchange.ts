import { secrets } from "bun";
import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import type { Inbox, InboxRequest, MailBody, MailLogin } from "@domain/mail";

const parser = new XMLParser({
  htmlEntities: true,
  removeNSPrefix: true,
  ignoreAttributes: false,
  parseTagValue: false,
  trimValues: false,
  // Keep meeting requests and ordinary messages in the same received order.
  transformTagName: (name) =>
    /^(Message|MeetingMessage|MeetingRequest|MeetingResponse|MeetingCancellation|PostItem|Item)$/.test(
      name,
    )
      ? "MailItem"
      : name,
  isArray: (name) => name === "MailItem" || name === "FileAttachment",
});
const item = z.object({
  ItemId: z.object({ "@_Id": z.string().min(1) }),
  Subject: z.string().optional(),
  From: z
    .object({
      Mailbox: z.object({ Name: z.string().optional(), EmailAddress: z.string().optional() }),
    })
    .optional(),
  DateTimeReceived: z.string(),
  IsRead: z.string().optional(),
  HasAttachments: z.string().optional(),
});
const folder = z.object({
  "@_IncludesLastItemInRange": z.string(),
  "@_IndexedPagingOffset": z.coerce.number().int().optional(),
  Items: z.union([z.literal(""), z.object({ MailItem: z.array(item) })]),
});
const file = z.object({
  AttachmentId: z.object({ "@_Id": z.string() }),
  ContentId: z.string().optional(),
  ContentType: z.string().optional(),
  Size: z.coerce.number().optional(),
  Content: z.string().optional(),
});
const body = z.object({
  MailItem: z
    .array(
      z.object({
        Body: z
          .union([
            z.string(),
            z.object({ "#text": z.string().optional(), "@_BodyType": z.string().optional() }),
          ])
          .optional(),
        Attachments: z
          .object({ FileAttachment: z.array(file).optional() })
          .nullish()
          .or(z.literal("")),
      }),
    )
    .length(1),
});

type Operation = "FindItem" | "GetItem" | "GetAttachment" | "UpdateItem";

async function readResponse(operation: Operation, response: Response) {
  if (response.status === 401 || response.status === 403)
    throw new Error("Exchange rejected the sign-in. Check your email, code and password.");
  if (!response.ok) throw new Error(`Exchange returned HTTP ${response.status}.`);
  const message = parser.parse(await response.text()).Envelope?.Body?.[operation + "Response"]
    ?.ResponseMessages?.[operation + "ResponseMessage"];
  if (operation === "GetAttachment" && Array.isArray(message)) return message;
  if (message?.ResponseCode !== "NoError")
    throw new Error("Exchange could not load this mail. Try refreshing the inbox.");
  return message;
}

const inlineImageType = /^image\/(png|jpeg|gif|webp)$/i;

function inlineAttachments(files: z.infer<typeof file>[], html: string) {
  const requested = new Map<string, string>();
  let remaining = 5 * 1024 * 1024;
  for (const entry of files) {
    const cid = entry.ContentId?.replace(/^<|>$/g, "");
    if (
      !cid ||
      !html.includes("cid:" + cid) ||
      !entry.Size ||
      entry.Size > remaining ||
      !inlineImageType.test(entry.ContentType ?? "")
    )
      continue;
    requested.set(entry.AttachmentId["@_Id"], cid);
    remaining -= entry.Size;
    if (requested.size === 12) break;
  }
  return requested;
}

export function exchange(
  login: MailLogin,
  request: (url: string, options: RequestInit) => Promise<Response> = fetch,
) {
  async function call(operation: Operation, content: string) {
    const signal = AbortSignal.timeout(20000);
    const send = () =>
      request("https://mailsec.o3t.ru/EWS/Exchange.asmx", {
        method: "POST",
        redirect: "error",
        signal,
        headers: {
          "Content-Type": "text/xml; charset=utf-8",
          Authorization:
            "Basic " + Buffer.from(login.email + ":" + login.password).toString("base64"),
        },
        body: `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages" xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types">
      <s:Header><t:RequestServerVersion Version="${operation === "UpdateItem" ? "Exchange2013" : "Exchange2010_SP2"}"/></s:Header>
      <s:Body>${content}</s:Body></s:Envelope>`,
      }).catch(() => {
        throw new Error("Could not reach Exchange. Check your work network and try again.");
      });
    let response = await send();
    if (operation === "FindItem" && response.status === 502) {
      await response.body?.cancel();
      await Bun.sleep(500);
      response = await send();
    }
    return readResponse(operation, response);
  }
  async function inlineImages(files: z.infer<typeof file>[], html: string) {
    const requested = inlineAttachments(files, html);
    if (!requested.size) return;
    const ids = [...requested.keys()]
      .map((id) => `<t:AttachmentId Id="${Bun.escapeHTML(id)}"/>`)
      .join("");
    const result = await call(
      "GetAttachment",
      `<m:GetAttachment><m:AttachmentIds>${ids}</m:AttachmentIds></m:GetAttachment>`,
    );
    const images: Record<string, string> = {};
    for (const response of [result].flat()) {
      for (const entry of z.array(file).parse(response.Attachments?.FileAttachment ?? [])) {
        const cid = requested.get(entry.AttachmentId["@_Id"]);
        if (cid && entry.Content && inlineImageType.test(entry.ContentType ?? ""))
          images[cid] = `data:${entry.ContentType};base64,${entry.Content}`;
      }
    }
    return images;
  }
  return {
    async inbox(offset = 0): Promise<Inbox> {
      if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("Invalid mail offset");
      const result = await call(
        "FindItem",
        `<m:FindItem Traversal="Shallow">
        <m:ItemShape><t:BaseShape>IdOnly</t:BaseShape><t:AdditionalProperties>
        <t:FieldURI FieldURI="item:Subject"/><t:FieldURI FieldURI="message:From"/>
        <t:FieldURI FieldURI="item:DateTimeReceived"/><t:FieldURI FieldURI="message:IsRead"/>
        <t:FieldURI FieldURI="item:HasAttachments"/></t:AdditionalProperties></m:ItemShape>
        <m:IndexedPageItemView MaxEntriesReturned="40" Offset="${offset}" BasePoint="Beginning"/>
        <m:SortOrder><t:FieldOrder Order="Descending"><t:FieldURI FieldURI="item:DateTimeReceived"/></t:FieldOrder></m:SortOrder>
        <m:ParentFolderIds><t:DistinguishedFolderId Id="inbox"/></m:ParentFolderIds></m:FindItem>`,
      );
      const parsed = folder.safeParse(result.RootFolder);
      if (!parsed.success) throw new Error("Unexpected Exchange inbox response.");
      const root = parsed.data;
      const messages = (root.Items ? root.Items.MailItem : []).map((row) => ({
        id: row.ItemId["@_Id"],
        subject: row.Subject || "(No subject)",
        sender: row.From?.Mailbox.Name || row.From?.Mailbox.EmailAddress || "Unknown sender",
        address: row.From?.Mailbox.EmailAddress ?? "",
        received: row.DateTimeReceived,
        unread: row.IsRead === "false",
        attachments: row.HasAttachments === "true",
      }));
      return {
        email: login.email,
        messages,
        next:
          root["@_IncludesLastItemInRange"] === "false" ? root["@_IndexedPagingOffset"] : undefined,
      };
    },
    async markRead(id: string) {
      await call(
        "UpdateItem",
        `<m:UpdateItem ConflictResolution="AlwaysOverwrite" MessageDisposition="SaveOnly" SuppressReadReceipts="true">
        <m:ItemChanges><t:ItemChange><t:ItemId Id="${Bun.escapeHTML(id)}"/>
        <t:Updates><t:SetItemField><t:FieldURI FieldURI="message:IsRead"/>
        <t:Message><t:IsRead>true</t:IsRead></t:Message></t:SetItemField></t:Updates>
        </t:ItemChange></m:ItemChanges></m:UpdateItem>`,
      );
    },
    async preview(id: string): Promise<MailBody> {
      const result = await call(
        "GetItem",
        `<m:GetItem><m:ItemShape><t:BaseShape>IdOnly</t:BaseShape><t:BodyType>Best</t:BodyType>
      <t:AdditionalProperties><t:FieldURI FieldURI="item:Body"/><t:FieldURI FieldURI="item:Attachments"/></t:AdditionalProperties></m:ItemShape>
      <m:ItemIds><t:ItemId Id="${Bun.escapeHTML(id)}"/></m:ItemIds></m:GetItem>`,
      );
      const parsed = body.safeParse(result.Items);
      if (!parsed.success) throw new Error("Unexpected Exchange message response.");
      const { Body: value, Attachments } = parsed.data.MailItem[0]!;
      const content = typeof value === "string" ? value : (value?.["#text"] ?? "");
      const html = typeof value === "object" && value["@_BodyType"] === "HTML";
      const images =
        html && Attachments && Attachments.FileAttachment
          ? await inlineImages(Attachments.FileAttachment, content).catch(() => undefined)
          : undefined;
      return { content, html, images };
    },
  };
}

export function mailbox(owner: string | undefined, store = secrets, connect = exchange) {
  if (!owner) throw new Error("Work email requires ChatZone.");
  const key = { service: "dev.horse.app", name: "exchange:" + owner };
  async function saved(): Promise<MailLogin | null> {
    const value = await store.get(key);
    return value ? JSON.parse(value) : null;
  }
  async function client() {
    const login = await saved();
    if (!login) throw new Error("Sign in to Exchange again.");
    return connect(login);
  }
  return {
    async inbox(params: InboxRequest) {
      if (params === "disconnect") {
        await store.delete(key);
        return null;
      }
      const login = params.login ?? (await saved());
      if (!login) return null;
      const page = await connect(login).inbox(params.offset);
      if (params.login) await store.set({ ...key, value: JSON.stringify(login) });
      return page;
    },
    async preview(id: string) {
      return (await client()).preview(id);
    },
    async markRead(id: string) {
      return (await client()).markRead(id);
    },
  };
}
