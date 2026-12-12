import { expect, it } from "bun:test";
import { runInNewContext } from "node:vm";

import { chatZoneMeetingPage, connectChatZoneMeetingModule } from "./chatzone-meet";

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

it("keeps each room's media settings separate on the same origin", async () => {
  const origin = "https://chatzone.o3t.ru";
  const html = chatZoneMeetingPage(
    "<head></head>",
    new URL("https://st.ozone.ru/meet.js"),
    origin,
    "view",
  );
  const boot = html.match(/<script>([\s\S]*?)<\/script>/)![1];
  const shared = new Map<string, string>();
  const setting = (name: string) => `chatzone-meet/settings/${name}`;
  const room = (muted: boolean, deviceId: string) => {
    const hash = new URLSearchParams({
      "config.startWithAudioMuted": String(muted),
      "config.startWithVideoMuted": String(muted),
      "devices.audioInput": '"Microphone"',
    });
    return runInNewContext(
      `
        class Storage {
          getItem(key) { return shared.get(key) ?? null; }
          setItem(key, value) { shared.set(key, String(value)); }
          removeItem(key) { shared.delete(key); }
        }
        const localStorage = new Storage();
        const window = { localStorage, fetch };
        ${boot}
        ({ localStorage, selectDevices: window.horseChatzoneMeet.selectDevices });
      `,
      {
        shared,
        fetch,
        URLSearchParams,
        location: new URL(`http://127.0.0.1:1234/meet/room#${hash}`),
        navigator: {
          mediaDevices: {
            enumerateDevices: async () => [{ kind: "audioinput", label: "Microphone", deviceId }],
          },
        },
      },
    ) as { localStorage: Storage; selectDevices: () => Promise<void> };
  };

  const first = room(false, "first-mic");
  const second = room(true, "second-mic");
  for (const name of ["micEnabled", "cameraEnabled"]) {
    expect(first.localStorage.getItem(setting(name))).toBe("true");
    expect(second.localStorage.getItem(setting(name))).toBe("false");
  }
  await Promise.all([first.selectDevices(), second.selectDevices()]);
  expect(first.localStorage.getItem(setting("selectedAudioInputDeviceId"))).toBe('"first-mic"');
  expect(second.localStorage.getItem(setting("selectedAudioInputDeviceId"))).toBe('"second-mic"');
  first.localStorage.removeItem(setting("micEnabled"));
  expect(first.localStorage.getItem(setting("micEnabled"))).toBeNull();
  expect(second.localStorage.getItem(setting("micEnabled"))).toBe("false");
  first.localStorage.setItem(setting("theme"), "dark");
  expect(second.localStorage.getItem(setting("theme"))).toBe("dark");
});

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

it("scales existing and newly playing voices without losing individual volume settings", () => {
  const html = chatZoneMeetingPage(
    "<head></head>",
    new URL("https://st.ozone.ru/meet.js"),
    "https://chatzone.o3t.ru",
    "view",
  );
  const boot = html.match(/<script>([\s\S]*?)<\/script>/)![1];
  const alice = { tagName: "AUDIO", srcObject: {}, volume: 0.6 };
  const bob = { tagName: "AUDIO", srcObject: {}, volume: 1 };
  const tracks = [alice];
  const { volume, play } = runInNewContext(
    `
    class Storage {}
    const parent = {};
    const document = {querySelectorAll: () => tracks, addEventListener(name, fn) {this[name] = fn}};
    const window = { document, addEventListener(name, fn) {this[name] = fn} };
    ${boot}
    ({
      volume: value => window.message({source: parent, data: {scope:"jitsi_meet_external_api_3", command:"volume", value}}),
      play: target => document.play({target})
    })
  `,
    {
      tracks,
      URLSearchParams,
      location: new URL("http://localhost/meet#jitsi_meet_external_api_id=3"),
    },
  );
  volume(0.5);
  expect(alice.volume).toBe(0.3);
  tracks.push(bob);
  play(bob);
  expect(bob.volume).toBe(0.5);
  volume(0);
  expect(alice.volume).toBe(0);
  volume(1);
  expect(alice.volume).toBe(0.6);
  expect(bob.volume).toBe(1);
});
