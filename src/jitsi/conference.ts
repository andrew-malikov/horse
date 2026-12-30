import type Conference from "JitsiConference";
import type Connection from "JitsiConnection";
import type Participant from "JitsiParticipant";
import type LocalTrack from "modules/RTC/JitsiLocalTrack";
import type RemoteTrack from "modules/RTC/JitsiRemoteTrack";
import type Recorder from "modules/recording/JibriSession";
import type { MeetingRoom } from "@domain/meeting";
import type {
  ConnectionStats,
  MeetingEvent,
  MeetingSession,
} from "@view/modules/meetings/meeting-session";
import { inputError } from "./input-error";
import { loadJitsi } from "./sdk";

export const reactions = {
  like: "👍",
  clap: "👏",
  laugh: "😂",
  surprised: "😮",
  boo: "😕",
  silence: "😶",
};
export type Reaction = keyof typeof reactions;
export type Track = LocalTrack | RemoteTrack;
type Jitsi = Awaited<ReturnType<typeof loadJitsi>>;
type Device = "audio" | "video" | "desktop";
type Events = {
  requestScreenAccess: () => Promise<boolean>;
  notify: (event: MeetingEvent) => void;
  changed: () => void;
  avatar: (
    name: string,
    userId?: string,
  ) => Promise<{ avatar?: string; username?: string } | undefined>;
  message: (text: string, participant?: { id: string; name: string }) => void;
  reaction: (name: string, reaction: Reaction) => void;
  error: (message: string) => void;
  chat: () => void;
};

function mediaChangeError(
  device: Device,
  devices: MeetingSession["options"]["devices"],
  error: unknown,
  previous?: LocalTrack,
  next?: LocalTrack,
) {
  if (device === "desktop") {
    return "Screen sharing could not be changed.";
  } else if (previous || next) {
    const input = device === "audio" ? "microphone" : "camera";
    return previous
      ? `Couldn’t disconnect your ${input} from the call. Try rejoining.`
      : `Couldn’t connect your ${input} to the call. Try again.`;
  } else {
    const id = device === "audio" ? devices.audioInput : devices.videoInput;
    return inputError(device, id, error, "call");
  }
}

function desktopTrack(sdk: Jitsi, stream: MediaStream) {
  let next: LocalTrack | undefined;
  const track = stream.getVideoTracks()[0]!;
  try {
    next = sdk.createLocalTracksFromMediaStreams([
      {
        stream,
        track,
        mediaType: "video" as import("service/RTC/MediaType").MediaType,
        sourceType: "desktop",
        videoType: "desktop" as import("service/RTC/VideoType").VideoType,
      },
    ])[0];
  } finally {
    if (!next) track.stop();
  }
  return next;
}

async function stopSharing(track: LocalTrack) {
  // Jitsi skips the mute notification on removal if capture has already ended.
  // Explicitly mute the desktop so peers retire its tile even after a system stop.
  track.getTrack().stop();
  try {
    await track.mute();
  } finally {
    await track.dispose();
  }
}

const calls = new Set<ConferenceCall>();

export async function leaveMeetings() {
  await Promise.allSettled(Array.from(calls, (call) => call.close()));
}

export class ConferenceCall {
  private connection?: Connection;
  private conference?: Conference;
  private local = new Map<Device, LocalTrack>();
  private pending = new Set<Device>();
  private publishing = new Set<LocalTrack>();
  private queued: { reaction: Reaction; timestamp: number }[] = [];
  private peak = 0;
  private speaker?: string | null;
  private meter?: ReturnType<typeof setTimeout>;

  private closed = false;
  private detach?: () => void;
  private timeout?: ReturnType<typeof setTimeout>;
  private quiet?: ReturnType<typeof setTimeout>;
  private removeSummaryListener?: () => void;
  private recordingId?: string;
  recording = false;
  summary = false;
  raised = false;
  joined = false;
  joinedAt = 0;
  currentRoom = { jid: "", name: "Main", main: true };
  rooms: (typeof this.currentRoom & { count: number })[] = [];
  get breakoutId() {
    return this.currentRoom.main ? undefined : this.currentRoom.jid;
  }
  readonly lobby = new Map<string, string>();
  answerGuest(id: string, admit: boolean) {
    const call = this.conference;
    if (this.closed || !call?.isModerator() || !this.lobby.has(id)) return;
    if (admit) call.lobbyApproveAccess(id);
    else call.lobbyDenyAccess(id);
  }
  usernames = new Map<string, string>();
  avatars = new Map<string, string>();
  remoteStats = new Map<string, ConnectionStats>();
  private detachRoom() {
    clearTimeout(this.timeout);
    clearTimeout(this.quiet);
    clearTimeout(this.meter);
    this.meter = undefined;
    this.peak = 0;
    this.detach?.();
    this.removeSummaryListener?.();
  }
  async switchRoom(jid: string) {
    const target = this.rooms.find((room) => room.jid === jid);
    const previous = this.conference;
    if (!target || !previous || !this.joined || this.pending.size) throw new Error();
    const { activity } = this.session;
    this.joined = false;
    this.conference = undefined;
    this.detachRoom();
    this.events.notify({ name: "switching" });
    this.timeout = setTimeout(() => this.events.notify({ name: "load-timeout" }), 25000);
    this.rooms = [
      ...this.rooms.filter((room) => room !== target),
      { ...this.currentRoom, count: previous.getParticipants().length },
    ];
    this.currentRoom = target;
    this.usernames.clear();
    this.avatars.clear();
    this.remoteStats.clear();
    this.lobby.clear();
    this.recording = false;
    this.summary = false;
    this.raised = false;
    this.sharing = false;
    this.recordingId = undefined;
    this.queued = [];
    activity.resetSpeaker();
    if (!this.room.chat) activity.setUnread(0);
    // Never carry screen sharing into another room.
    const screen = this.local.get("desktop");
    if (screen) {
      this.local.delete("desktop");
      screen.getTrack().stop();
    }
    try {
      await previous.leave("switch_room");
      if (!this.closed) await this.join(jid);
    } catch {
      if (!this.closed) this.events.notify({ name: "connection-failed" });
    } finally {
      await screen?.dispose().catch(() => {});
    }
  }
  get canCreateRoom() {
    return this.room.moderator && !!this.conference?.getBreakoutRooms?.()?.isSupported();
  }
  createRoom(name: string) {
    if (!this.canCreateRoom) throw new Error("Room creation unavailable");
    this.conference!.getBreakoutRooms()!.createBreakoutRoom(name);
  }
  sharing = false;
  constructor(
    private session: MeetingSession,
    private room: MeetingRoom,
    private events: Events,
  ) {}

  private devices: MeetingSession["options"]["devices"] = {};
  async selectDevice(device: "audio" | "video", id: string) {
    if (this.pending.has(device)) return;
    this.devices[device === "audio" ? "audioInput" : "videoInput"] = id || undefined;
    if (this.local.has(device)) {
      await this.toggle(device);
      if (!this.local.has(device)) await this.toggle(device);
    }
  }
  async start() {
    calls.add(this);
    const { meeting, options } = this.session;
    this.devices = { ...options.devices };
    const { notify } = this.events;
    const fail = () => {
      if (!this.closed) notify({ name: "connection-failed" });
    };
    this.timeout = setTimeout(() => notify({ name: "load-timeout" }), 25000);
    try {
      const sdk = await loadJitsi();
      if (this.closed) return;
      const { connection: c } = sdk.events;
      const config = {
        hosts: { domain: "meet.jitsi", authdomain: "meet.jitsi", muc: "muc.meet.jitsi" },
        serviceUrl:
          this.room.server.replace(/^https:/, "wss:") +
          "/meetzone/xmpp-websocket?room=" +
          meeting.id,
        enableWebsocketResume: true,
        p2pStunServers: [],
        disableBeforeUnloadHandlers: true,
      };
      const connection = (this.connection = new sdk.JitsiConnection("", this.room.token, config));
      connection.addEventListener(c.CONNECTION_FAILED, fail);
      connection.addEventListener(c.CONNECTION_DISCONNECTED, fail);
      connection.addEventListener(c.CONNECTION_ESTABLISHED, () => {
        if (this.closed || this.conference) return;
        void this.join().catch(fail);
      });
      connection.connect();
    } catch {
      fail();
    }
  }

  private async join(jid?: string) {
    const { activity, meeting, displayName, options } = this.session;
    const { notify, changed } = this.events;
    const { conference: e, connectionQuality } = (await loadJitsi()).events;
    if (this.closed) return;
    const [roomName, customDomain] = jid ? jid.split("@") : [meeting.id];
    const call = (this.conference = this.connection!.initJitsiConference(roomName, {
      customDomain,
      p2p: { enabled: false },
      openBridgeChannel: "websocket",
    }));
    this.currentRoom.jid = call.room!.roomjid;
    call.setDisplayName(displayName || "Guest");
    call.on(e.CONFERENCE_FAILED, () => {
      if (!this.closed && call === this.conference) notify({ name: "connection-failed" });
    });
    call.on(e.CONFERENCE_LEFT, () => {
      if (!this.closed && call === this.conference) notify({ name: "left" });
    });
    call.on(
      e.BREAKOUT_ROOMS_UPDATED,
      ({
        rooms,
      }: {
        rooms: Record<
          string,
          {
            jid?: string;
            name?: string;
            isMainRoom?: boolean;
            subject?: string;
            participants?: object;
          }
        >;
      }) => {
        if (call !== this.conference) return;
        this.rooms = Object.entries(rooms)
          .map(([key, r]) => ({
            jid: r.jid || key,
            main: !!r.isMainRoom,
            name: r.isMainRoom ? "Main" : r.name || r.subject || "Breakout room",
            count: Object.keys(r.participants ?? {}).length,
          }))
          .filter((r) => r.jid !== this.currentRoom.jid);
        changed();
      },
    );
    call.on(e.CONFERENCE_JOINED, () => {
      if (call !== this.conference || this.closed) return;
      clearTimeout(this.timeout);
      this.joined = true;
      this.joinedAt ||= Date.now();
      notify({ name: "joined" });
      if (!jid) {
        for (const device of ["audio", "video"] as const) {
          const muted = options[device === "audio" ? "audioMuted" : "videoMuted"];
          activity.setMedia(device, true, false);
          if (!muted) void this.toggle(device);
        }
      }
      changed();
    });
    call.on(e.LOBBY_USER_JOINED, (id: string, name?: string) => {
      if (this.closed || call !== this.conference || !call.isModerator()) return;
      this.lobby.set(id, name?.trim() || "A guest");
      changed();
    });
    call.on(e.LOBBY_USER_LEFT, (id: string) => {
      if (!this.closed && call === this.conference && this.lobby.delete(id)) changed();
    });
    call.on(e.USER_ROLE_CHANGED, () => {
      if (this.closed || call !== this.conference) return;
      if (!call.isModerator()) this.lobby.clear();
      changed();
    });
    const loadAvatar = (id: string, p: Participant, name: string) => {
      const identity = p.getIdentity() as { user?: { id?: string } } | undefined;
      void this.events.avatar(name, identity?.user?.id).then((src) => {
        if (
          !src ||
          this.closed ||
          call !== this.conference ||
          call.getParticipantById(id) !== p ||
          (p.getDisplayName() || "Guest") !== name
        )
          return;
        if (src.avatar) this.avatars.set(id, src.avatar);
        if (src.username) this.usernames.set(id, src.username);
        changed();
      });
    };
    call.on(e.USER_JOINED, (id: string, p: Participant) => {
      const name = p.getDisplayName();
      notify({ name: "participant-joined", id, displayName: name });
      loadAvatar(id, p, name || "Guest");
    });
    call.on(e.USER_LEFT, (id: string) => {
      this.usernames.delete(id);
      this.avatars.delete(id);
      this.remoteStats.delete(id);
      notify({ name: "participant-left", id });
    });
    call.on(e.DISPLAY_NAME_CHANGED, (id: string, name: string) => {
      this.usernames.delete(id);
      this.avatars.delete(id);
      notify({ name: "display-name-change", id, displayName: name });
      const participant = call.getParticipantById(id);
      if (participant) loadAvatar(id, participant, name || "Guest");
    });
    call.on(e.DOMINANT_SPEAKER_CHANGED, (id: string) =>
      activity.setDominantSpeaker(id === call.myUserId() ? null : id),
    );
    call.on(e.TRACK_AUDIO_LEVEL_CHANGED, (id: string, level: number) => {
      if (!(level > Math.max(0.01, this.peak))) return;
      this.peak = level;
      this.speaker = id === call.myUserId() ? null : id;
      this.meter ??= setTimeout(() => {
        activity.sample(Math.cbrt(Math.min(1, this.peak)), this.speaker);
        this.peak = 0;
        this.meter = undefined;
        clearTimeout(this.quiet);
        this.quiet = setTimeout(() => activity.sample(0, undefined), 300);
      }, 80);
    });
    for (const event of [
      e.TRACK_ADDED,
      e.TRACK_REMOVED,
      e.TRACK_MUTE_CHANGED,
      e.PARTICIPANT_PROPERTY_CHANGED,
    ])
      call.on(event, changed);
    call.on(connectionQuality.LOCAL_STATS_UPDATED, (stats) =>
      notify({ name: "connection-stats", ...connectionStats(stats) }),
    );
    call.on(connectionQuality.REMOTE_STATS_UPDATED, (id: string, stats) => {
      this.remoteStats.set(id, connectionStats(stats));
      changed();
    });
    call.on(e.MESSAGE_RECEIVED, (id: string, text: string) => {
      if (call !== this.conference) return;
      if (!this.room.chat && id !== call.myUserId() && typeof text === "string")
        this.events.message(text, {
          id,
          name: call.getParticipantById(id)?.getDisplayName() || "Guest",
        });
    });
    call.on(e.ENDPOINT_MESSAGE_RECEIVED, (p: Participant, data) => {
      if (data?.name !== "endpoint-reaction" || !Array.isArray(data.reactions)) return;
      for (const reaction of data.reactions.slice(-5))
        if (typeof reaction === "string" && Object.hasOwn(reactions, reaction))
          this.events.reaction(p.getDisplayName() || "Guest", reaction as Reaction);
    });
    call.on(e.DATA_CHANNEL_OPENED, () => {
      for (const item of this.queued.splice(0))
        if (Date.now() - item.timestamp < 5000) this.sendReaction(item.reaction, item.timestamp);
    });
    call.on(e.RECORDER_STATE_CHANGED, (session: Recorder) => {
      this.recording = session.getStatus() === "on" || session.getStatus() === "pending";
      this.recordingId = this.recording ? session.getID() : undefined;
      changed();
    });
    this.removeSummaryListener = watchSummary(call, (active) => {
      this.summary = active;
      changed();
    });
    this.detach = activity.attach((command) => {
      if (command === "chat") this.events.chat();
      if (command === "audio" || command === "video") void this.toggle(command);
    });
    notify({ name: "ready" });
    await Promise.all(Array.from(this.local.values(), (track) => call.addTrack(track)));
    if (!this.closed) call.join();
  }

  tracks = (id: string | null): Track[] =>
    id === null
      ? [...this.local.values()]
      : (this.conference?.getParticipantById(id)?.getTracks() ?? []);
  hand(id: string | null) {
    return id === null
      ? this.raised
      : Number(this.conference?.getParticipantById(id)?.getProperty("raisedHand")) > 0;
  }
  toggleHand() {
    this.raised = !this.raised;
    this.conference?.setLocalParticipantProperty(
      "raisedHand",
      String(this.raised ? Date.now() : 0),
    );
    this.events.changed();
  }
  react(reaction: Reaction) {
    this.events.reaction("You", reaction);
    this.sendReaction(reaction, Date.now());
  }
  private sendReaction(reaction: Reaction, timestamp: number) {
    try {
      this.conference?.sendEndpointMessage("", {
        name: "endpoint-reaction",
        id: crypto.randomUUID(),
        at: Date.now(),
        timestamp,
        reactions: [reaction],
      });
    } catch {
      this.queued.push({ reaction, timestamp });
      if (this.queued.length > 5) this.queued.shift();
    }
  }
  send(text: string) {
    this.conference?.sendMessage(text);
    this.events.message(text);
  }
  private async pickScreen(onActivationRequired?: () => void) {
    // The native host's CoreGraphics check can disagree with CEF's picker.
    try {
      return await navigator.mediaDevices.getDisplayMedia({
        audio: false,
        video: { width: { max: 1920 }, height: { max: 1080 }, frameRate: { max: 30 } },
      });
    } catch (error) {
      if (this.closed) return;
      if (!(error instanceof DOMException)) throw error;
      if (error.name === "AbortError") return;
      // A click in a separate PiP window may not grant activation to the call's renderer.
      if (error.name === "InvalidStateError" && onActivationRequired) {
        onActivationRequired();
        return;
      }
      if (!["NotAllowedError", "NotReadableError"].includes(error.name)) throw error;
      const allowed = await this.events.requestScreenAccess();
      if (!this.closed && !allowed)
        this.events.error(
          "Check Horse in Screen Recording settings. If you changed access, quit and reopen Horse.",
        );
      else if (allowed && error.name === "NotReadableError") throw error;
      return;
    }
  }

  private async createTrack(sdk: Jitsi, device: Device, onActivationRequired?: () => void) {
    if (device === "desktop") {
      const stream = await this.pickScreen(onActivationRequired);
      if (!stream) return;
      const track = desktopTrack(sdk, stream);
      if (!track) throw new Error();
      return track;
    }
    const tracks = await sdk.createLocalTracks({
      devices: [device],
      micDeviceId: this.devices.audioInput,
      cameraDeviceId: this.devices.videoInput,
    });
    if (!Array.isArray(tracks) || !tracks[0]) throw new Error();
    return tracks[0];
  }

  private async unpublish(call: Conference, device: Device, track: LocalTrack) {
    this.local.delete(device);
    if (device === "desktop") return stopSharing(track);
    track.getTrack()?.stop();
    try {
      await call.removeTrack(track);
    } finally {
      await track.dispose();
    }
  }

  private async publish(call: Conference, device: Device, next: LocalTrack, sdk: Jitsi) {
    if (this.closed) {
      await next.dispose();
      return;
    }
    this.publishing.add(next);
    await call.addTrack(next);
    if (this.closed) {
      await next.dispose();
      return;
    }
    if (next.getTrack().readyState === "ended") {
      if (device === "desktop") return await stopSharing(next);
      await next.dispose();
      return;
    }
    this.local.set(device, next);
    next.on(sdk.events.track.LOCAL_TRACK_STOPPED, () => {
      if (this.local.get(device) === next) void this.toggle(device);
    });
  }
  async toggle(device: Device, onActivationRequired?: () => void) {
    const call = this.conference;
    if (!call || this.closed || !this.joined || this.pending.has(device)) return;
    this.pending.add(device);
    const { activity } = this.session;
    const devices = this.devices;
    const previous = this.local.get(device);
    if (device !== "desktop") activity.setMedia(device, !previous, true);
    let next: LocalTrack | undefined;
    try {
      if (previous) return await this.unpublish(call, device, previous);
      const sdk = await loadJitsi();
      if (this.closed) return;
      next = await this.createTrack(sdk, device, onActivationRequired);
      if (next) await this.publish(call, device, next, sdk);
    } catch (error) {
      if (next) {
        next.getTrack()?.stop();
        await next.dispose().catch(() => {});
      }
      if (this.closed) return;
      this.events.error(mediaChangeError(device, devices, error, previous, next));
    } finally {
      if (next) this.publishing.delete(next);
      this.pending.delete(device);
      if (device !== "desktop") activity.setMedia(device, !this.local.has(device), false);
      this.sharing = this.local.has("desktop");
      this.events.changed();
    }
  }
  async record() {
    if (!this.conference) return;
    if (this.recording) {
      if (!this.recordingId) throw new Error();
      // ChatZone requires session_id, which the upstream stopRecording IQ omits.
      await this.focusCommand("jibri", {
        action: "stop",
        recording_mode: "file",
        session_id: this.recordingId,
      });
    } else await this.conference.startRecording({ mode: "file" });
  }
  async summarize() {
    await this.focusCommand(
      "jmr",
      this.summary
        ? { action: "stop" }
        : {
            action: "start",
            preset: "MEETING_SUMMARY",
            "share-summary-with-all": "false",
          },
    );
  }
  private async focusCommand(kind: "jibri" | "jmr", attributes: Record<string, string>) {
    const room = this.conference?.room;
    if (!room?.focusMucJid) throw new Error();
    // Strophe serializes explicit attributes only, including xmlns on WebSocket stanzas.
    const iq = document.implementation.createDocument(null, "iq").documentElement;
    iq.setAttribute("xmlns", "jabber:client");
    iq.setAttribute("type", "set");
    iq.setAttribute("to", room.focusMucJid);
    const command = iq.ownerDocument.createElement(kind);
    command.setAttribute("xmlns", "http://jitsi.org/protocol/" + kind);
    for (const [key, value] of Object.entries(attributes)) command.setAttribute(key, value);
    iq.append(command);
    await room.connection.sendIQ2(iq, { timeout: 10000 });
  }
  private closing?: Promise<void>;
  close() {
    return (this.closing ??= this.shutdown().finally(() => calls.delete(this)));
  }

  private async shutdown() {
    this.closed = true;
    this.detachRoom();
    // End capture immediately even if a bridge negotiation is still in flight.
    for (const track of [...this.local.values(), ...this.publishing]) {
      track.getTrack()?.stop();
      void track.dispose().catch(() => {});
    }
    this.local.clear();
    try {
      await this.conference?.leave();
    } finally {
      await this.connection?.disconnect();
    }
  }
}

// ChatZone publishes its transcription state in the focus participant's presence.
function watchSummary(call: Conference, update: (active: boolean) => void) {
  const room = call.room;
  if (!room) return;
  const handler = room.connection.addHandler(
    (presence: Element) => {
      if (presence.getAttribute("from") === room.focusMucJid) {
        const status = presence.querySelector("jmr-transcribing-status")?.getAttribute("status");
        if (status) update(status === "on" || status === "pending");
      }
      return true;
    },
    null,
    "presence",
  );
  return () => room.connection.deleteHandler(handler);
}

function connectionStats(stats: {
  connectionQuality?: number;
  jvbRTT?: number;
  packetLoss?: { total?: number };
  bitrate?: { download?: number; upload?: number };
}): ConnectionStats {
  return {
    quality: stats.connectionQuality,
    latencyMs: stats.jvbRTT,
    packetLossPercent: stats.packetLoss?.total,
    downloadKbps: stats.bitrate?.download,
    uploadKbps: stats.bitrate?.upload,
  };
}
