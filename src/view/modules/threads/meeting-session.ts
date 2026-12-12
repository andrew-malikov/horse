import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import type { Meeting } from "@domain/meeting";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";

import { MeetingActivity } from "./meeting-activity";
import { meetingFrameUrl, type MeetingEvent, type MeetingOptions } from "./MeetingFrame";

export type MeetingSourceInfo = { channel: string; preview?: ReactNode };
export type PendingMeeting = Meeting & { source?: MeetingSourceInfo };
export type ConnectionStats = {
  quality?: number;
  latencyMs?: number;
  packetLossPercent?: number;
  downloadKbps?: number;
  uploadKbps?: number;
};
export type MeetingSession = {
  meeting: PendingMeeting;
  options: MeetingOptions;
  attempt: number;
  phase: "connecting" | "waiting" | "joined" | "failed";
  frameUrl?: string;
  error?: string;
  activity: MeetingActivity;
  participants: ReadonlyMap<string, string>;
  connectionStats?: ConnectionStats;
};

function metric(value: unknown, max = Infinity) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max)
    return value;
}

function legacyMeetingUrl(src: string | undefined) {
  if (!src) return;
  const url = new URL(src);
  if (!url.pathname.startsWith("/meet/")) return;
  url.pathname = url.pathname.replace("/meet/", "/meetzone/");
  return url.href;
}

export function useMeetingSessions(meetingRoom: Backend["meetingRoom"]) {
  const [sessions, setSessions] = useState<ReadonlyMap<string, MeetingSession>>(() => new Map());
  const [pinnedId, pin] = useState<string>();
  // Iframe events and room requests can finish before React publishes the next render.
  const latest = useRef(sessions);
  const nextAttempt = useRef(0);
  const actor = AppActor.useActorRef();
  const { send } = actor;
  const myName = AppActor.useSelector((s) => s.context.me?.name);
  const store = useCallback((id: string, session?: MeetingSession) => {
    const previousPhase = latest.current.get(id)?.phase;
    const next = new Map(latest.current);
    if (session) next.set(id, session);
    else next.delete(id);
    latest.current = next;
    setSessions(next);
    if (session?.phase === previousPhase) return;
    if (session?.phase === "joined") {
      pin((current) => current ?? id);
    } else if (!session || session.phase === "failed") {
      pin((current) => {
        if (current !== id) return current;
        return Array.from(next.values()).find((call) => call.phase === "joined")?.meeting.id;
      });
    }
  }, []);

  const leave = useCallback(
    (id: string) => {
      if (!latest.current.has(id)) return;
      store(id);
      send({ type: "closeMeeting", id });
    },
    [send, store],
  );

  useEffect(() => {
    const subscription = actor.subscribe((snapshot) => {
      if (snapshot.matches("connecting") || snapshot.matches("loggingOut")) {
        for (const id of latest.current.keys()) leave(id);
      }
    });
    return () => subscription.unsubscribe();
  }, [actor, leave]);

  const update = (
    id: string,
    attempt: number,
    change: (call: MeetingSession) => MeetingSession,
  ) => {
    const call = latest.current.get(id);
    if (call?.attempt !== attempt) return;
    const next = change(call);
    if (next !== call) store(id, next);
  };

  const fail = (id: string, attempt: number, error: string) =>
    update(id, attempt, (call) => ({ ...call, phase: "failed", frameUrl: undefined, error }));

  const connect = (meeting: PendingMeeting, options: MeetingOptions) => {
    const { id } = meeting;
    const account = actor.getSnapshot();
    if (account.matches("connecting") || account.matches("loggingOut")) return false;
    const current = latest.current.get(id);
    if (current && current.phase !== "failed") return false;
    const attempt = ++nextAttempt.current;
    store(id, {
      meeting,
      options,
      attempt,
      phase: "connecting",
      activity: new MeetingActivity(options),
      participants: new Map(),
    });
    void meetingRoom(meeting.href).then(
      (roomUrl) =>
        update(id, attempt, (call) => ({
          ...call,
          frameUrl: meetingFrameUrl(roomUrl, attempt, options, myName),
        })),
      (error: unknown) =>
        fail(
          id,
          attempt,
          error instanceof Error ? error.message : "Could not connect to the meeting.",
        ),
    );
    return true;
  };

  const receive = (id: string, attempt: number, event: MeetingEvent) => {
    const current = latest.current.get(id);
    if (current?.attempt !== attempt || current.phase === "failed") return;
    switch (event.name) {
      case "video-conference-left":
      case "video-ready-to-close":
        if (current.phase === "joined") {
          leave(id);
        } else {
          fail(id, attempt, "MeetZone closed the meeting before you joined.");
        }
        break;
      case "load-timeout": {
        const url = legacyMeetingUrl(current.frameUrl);
        if (url) {
          const legacyAttempt = ++nextAttempt.current;
          update(id, attempt, (call) => ({
            ...call,
            attempt: legacyAttempt,
            activity: new MeetingActivity(call.options),
            frameUrl: meetingFrameUrl(url, legacyAttempt, call.options, myName),
            connectionStats: undefined,
          }));
        } else {
          fail(id, attempt, "MeetZone took too long to respond.");
        }
        break;
      }
      case "error-occurred":
        if (
          event.error?.recoverable === false ||
          (event.error?.isFatal === true && current.phase !== "joined")
        )
          fail(
            id,
            attempt,
            event.error.type === "CONNECTION"
              ? "Horse could not connect to MeetZone’s signaling server."
              : "MeetZone could not connect to the room.",
          );
        break;
      case "ready":
        update(id, attempt, (call) =>
          call.phase === "connecting" ? { ...call, phase: "waiting" } : call,
        );
        break;
      case "video-conference-joined":
        update(id, attempt, (call) => ({ ...call, phase: "joined" }));
        break;
      case "connection-stats": {
        const connectionStats = {
          quality: metric(event.quality, 100),
          latencyMs: metric(event.latencyMs),
          packetLossPercent: metric(event.packetLossPercent, 100),
          downloadKbps: metric(event.downloadKbps),
          uploadKbps: metric(event.uploadKbps),
        };
        update(id, attempt, (call) => ({ ...call, connectionStats }));
        break;
      }
      case "participant-joined":
      case "participant-left":
      case "display-name-change": {
        const { id: participantId, name, displayName, displayname } = event;
        if (typeof participantId !== "string") return;
        update(id, attempt, (call) => {
          const participants = new Map(call.participants);
          const label = displayName ?? displayname;
          if (name === "participant-left") participants.delete(participantId);
          else if (name === "participant-joined" || participants.has(participantId))
            participants.set(participantId, (typeof label === "string" && label) || "Guest");
          return { ...call, participants };
        });
        break;
      }
    }
  };

  return { sessions, pinnedId, pin, connect, leave, receive };
}

export const meetingStatus = (phase: MeetingSession["phase"]) =>
  ({
    connecting: "Connecting…",
    waiting: "Waiting to join…",
    joined: "In meeting",
    failed: "Connection failed",
  })[phase];
