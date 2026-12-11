import { expect, it } from "bun:test";

import { connectChatZoneMeetingModule } from "./chatzone-meet";

const vendor = `
const settings = {websocket:void 0,bosh:void 0,meetingRoomClientUrl:void 0};
const meeting = {roomName:"room",token:"fixture"};
const autoJoin = false;
const options = {skipLobby:autoJoin,roomName:meeting.roomName,token:meeting.token};
const origin = { value: "http://127.0.0.1:1234" };
const id = { value: "room" };
const SdkEvents = {ParticipantJoined:"join",ParticipantLeft:"leave"};
const listeners = new Map();
const MeetzoneEventEmitter={addListener:(name, listener) => listeners.set(name, listener)};
class MeetzoneSdk {
  async setupConferenceTracks() { window.setup(); }
  async join() { await window.joinResult; }
  async leave() {}
  handleParticipantConnectionStatsLocal(stats) { this.stats = stats; }
}
const link = \`\${origin.value}/meet/\${id.value}\`;`;

it("applies setup options and reports the new client's call lifecycle", async () => {
  const source = connectChatZoneMeetingModule(vendor, new URL("https://st.ozone.ru/test.js"));
  const events: unknown[] = [];
  let finishJoin!: () => void;
  const mockWindow = {
    horseChatzoneMeet: {
      shareOrigin: "https://chatzone.o3t.ru",
      websocket: "wss://chatzone.o3t.ru/meetzone/xmpp-websocket",
      notify: (name: string, data?: unknown) => events.push(data ? [name, data] : name),
      selectDevices: async () => events.push("devices applied"),
    },
    joinResult: new Promise<void>((resolve) => {
      finishJoin = resolve;
    }),
    setup: () => events.push("tracks started"),
  };
  const start = new Function(
    "window",
    `${source}\nreturn { link, settings, options, call: new MeetzoneSdk(), listeners };`,
  );
  const client = start(mockWindow);

  expect(client.settings.websocket).toBe(mockWindow.horseChatzoneMeet.websocket);
  expect(client.link).toBe("https://chatzone.o3t.ru/meet/room");
  expect(client.options.skipLobby).toBe(true);
  await client.call.setupConferenceTracks();
  const joined = client.call.join();
  expect(events).toEqual(["devices applied", "tracks started", "ready"]);
  finishJoin();
  await joined;
  client.listeners.get("join")({ type: "person", id: "alice", profile: { name: "Alice" } });
  await client.call.leave();
  expect(events.slice(3)).toEqual([
    "video-conference-joined",
    ["participant-joined", { id: "alice", displayName: "Alice" }],
    "video-conference-left",
  ]);
});

it("reports local network measurements without participant addresses", () => {
  const events: unknown[] = [];
  const source = connectChatZoneMeetingModule(vendor, new URL("https://st.ozone.ru/test.js"));
  const start = new Function("window", `${source}\nreturn new MeetzoneSdk();`);
  const call = start({
    horseChatzoneMeet: { notify: (name: string, data: unknown) => events.push([name, data]) },
  });
  const stats = {
    connectionQuality: 95,
    transport: [{ rtt: 24.5, ip: "192.0.2.1" }],
    packetLoss: { total: 0 },
    bitrate: { download: 640, upload: 128 },
  };
  call.handleParticipantConnectionStatsLocal(stats);
  expect(call.stats).toBe(stats);
  expect(events).toEqual([
    [
      "connection-stats",
      { quality: 95, latencyMs: 24.5, packetLossPercent: 0, downloadKbps: 640, uploadKbps: 128 },
    ],
  ]);
});

it("keeps local reactions visible and sends each reaction once when the bridge opens", () => {
  const source = connectChatZoneMeetingModule(
    `${vendor}
    const CONFERENCE_EVENTS = {DATA_CHANNEL_OPENED: "open"};
    class JitsiClient {
      room = new EventTarget();
      sent = [];
      opened = false;
      sendEndpointReactionMessage(reaction) {
        if (!this.opened) throw new Error("No opened channel");
        this.sent.push(reaction);
      }
      sendAndDisplay(reaction) {
        this.sendEndpointReactionMessage(reaction);
        this.displayed = reaction;
      }
    }`,
    new URL("https://st.ozone.ru/test.js"),
  );
  const start = new Function("window", `${source}\nreturn new JitsiClient();`);
  const client = start({ horseChatzoneMeet: {} });
  const reaction = { id: "one", reactions: ["thumbsup"] };
  client.sendAndDisplay(reaction);
  expect(client.displayed).toEqual(reaction);
  expect(client.sent).toEqual([]);

  client.opened = true;
  client.room.dispatchEvent(new Event("open"));
  client.room.dispatchEvent(new Event("open"));
  expect(client.sent).toEqual([reaction]);
  const next = { id: "two", reactions: ["clap"] };
  client.sendAndDisplay(next);
  expect(client.sent).toEqual([reaction, next]);
});
