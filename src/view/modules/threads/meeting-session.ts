import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import type { Meeting } from "@domain/meeting";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";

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
type CurrentMeeting = {
  meeting: PendingMeeting;
  options: MeetingOptions;
  attempt: number;
  phase: "connecting" | "waiting" | "joined" | "failed";
  frameUrl?: string;
  error?: string;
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

export function useMeetingSession(meetingRoom: Backend["meetingRoom"]) {
  const [current, setCurrent] = useState<CurrentMeeting>();
  const nextAttempt = useRef(0);
  const actor = AppActor.useActorRef();
  const { send } = actor;
  const myName = AppActor.useSelector((s) => s.context.me?.name);
  const changingAccount = AppActor.useSelector(
    (s) => s.matches("connecting") || s.matches("loggingOut"),
  );
  const currentId = current?.meeting.id;
  const leave = useCallback(
    (id: string) => {
      setCurrent((call) => (call?.meeting.id === id ? undefined : call));
      send({ type: "closeMeeting", id });
    },
    [send],
  );

  useEffect(() => {
    if (!currentId) return;
    const subscription = actor.subscribe((snapshot) => {
      if (snapshot.matches("connecting") || snapshot.matches("loggingOut")) {
        subscription.unsubscribe();
        leave(currentId);
      }
    });
    return () => subscription.unsubscribe();
  }, [actor, currentId, leave]);

  const update = (attempt: number, change: (call: CurrentMeeting) => CurrentMeeting) =>
    setCurrent((call) => (call?.attempt === attempt ? change(call) : call));

  const fail = (attempt: number, error: string) =>
    update(attempt, (call) => ({ ...call, phase: "failed", frameUrl: undefined, error }));

  const connect = (meeting: PendingMeeting, options: MeetingOptions) => {
    if (changingAccount || (current && (current.phase !== "failed" || currentId !== meeting.id)))
      return false;
    const attempt = ++nextAttempt.current;
    setCurrent({ meeting, options, attempt, phase: "connecting", participants: new Map() });
    void meetingRoom(meeting.href).then(
      (roomUrl) =>
        update(attempt, (call) => ({
          ...call,
          frameUrl: meetingFrameUrl(roomUrl, attempt, options, myName),
        })),
      (error: unknown) =>
        fail(attempt, error instanceof Error ? error.message : "Could not connect to the meeting."),
    );
    return true;
  };

  const receive = (attempt: number, event: MeetingEvent) => {
    if (!current || current.attempt !== attempt) return;
    switch (event.name) {
      case "video-conference-left":
      case "video-ready-to-close":
        if (current.phase === "joined") {
          leave(current.meeting.id);
        } else {
          update(attempt, (call) =>
            call.phase === "failed"
              ? call
              : {
                  ...call,
                  phase: "failed",
                  frameUrl: undefined,
                  error: "MeetZone closed the meeting before you joined.",
                },
          );
        }
        break;
      case "load-timeout": {
        const url = legacyMeetingUrl(current.frameUrl);
        if (url) {
          const legacyAttempt = ++nextAttempt.current;
          update(attempt, (call) => ({
            ...call,
            attempt: legacyAttempt,
            frameUrl: meetingFrameUrl(url, legacyAttempt, call.options, myName),
            connectionStats: undefined,
          }));
        } else {
          fail(attempt, "MeetZone took too long to respond.");
        }
        break;
      }
      case "error-occurred":
        if (
          event.error?.recoverable === false ||
          (event.error?.isFatal === true && current.phase !== "joined")
        )
          fail(
            attempt,
            event.error.type === "CONNECTION"
              ? "Horse could not connect to MeetZone’s signaling server."
              : "MeetZone could not connect to the room.",
          );
        break;
      case "ready":
        update(attempt, (call) =>
          call.phase === "connecting" ? { ...call, phase: "waiting" } : call,
        );
        break;
      case "video-conference-joined":
        update(attempt, (call) => ({ ...call, phase: "joined" }));
        break;
      case "connection-stats": {
        const connectionStats = {
          quality: metric(event.quality, 100),
          latencyMs: metric(event.latencyMs),
          packetLossPercent: metric(event.packetLossPercent, 100),
          downloadKbps: metric(event.downloadKbps),
          uploadKbps: metric(event.uploadKbps),
        };
        update(attempt, (call) => ({ ...call, connectionStats }));
        break;
      }
      case "participant-joined":
      case "participant-left":
      case "display-name-change": {
        const { id, name, displayName, displayname } = event;
        if (typeof id !== "string") return;
        update(attempt, (call) => {
          const participants = new Map(call.participants);
          const label = displayName ?? displayname;
          if (name === "participant-left") participants.delete(id);
          else if (name === "participant-joined" || participants.has(id))
            participants.set(id, (typeof label === "string" && label) || "Guest");
          return { ...call, participants };
        });
        break;
      }
    }
  };

  return { current, connect, leave, receive };
}

export const meetingStatus = (phase: CurrentMeeting["phase"]) =>
  ({
    connecting: "Connecting…",
    waiting: "Waiting to join…",
    joined: "In meeting",
    failed: "Connection failed",
  })[phase];
