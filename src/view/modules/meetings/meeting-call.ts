import { useEffect, useEffectEvent, useReducer, useRef, useState } from "react";
import type { Message, Upload } from "@domain/thread";
import { ConferenceCall, reactions, type Reaction } from "../../../jitsi/conference";
import type { MeetingRoom } from "@domain/meeting";
import { useConversationServices } from "@view/backend";
import { AppActor } from "@view/app-machine";
import { reactionChime } from "@view/chime";
import type { MeetingSession, MeetingEvent } from "./meeting-session";

export type MeetingMessage = Message & { participantId?: string; breakoutId?: string };

export function remoteParticipant(call: ConferenceCall | undefined, id: string, name: string) {
  return { id, name, username: call?.usernames.get(id), avatar: call?.avatars.get(id) };
}

export function useCall(
  session: MeetingSession,
  room: MeetingRoom,
  visible: boolean,
  onEvent: (event: MeetingEvent) => void,
) {
  const { meetingAction, requestScreenAccess } = useConversationServices();
  const [call, setCall] = useState<ConferenceCall>();
  const [, refresh] = useReducer((n) => n + 1, 0);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<"chat" | "people" | "focus">("chat");
  const [sounds, setSounds] = useState(true);
  const [reaction, setReaction] = useState("");
  const [messages, setMessages] = useState<MeetingMessage[]>([]);
  const [guestsUntil, setGuestsUntil] = useState(room.guestsUntil);
  const { activity } = session;
  const reading = visible && panel === "chat";
  const notify = useEffectEvent(onEvent);
  const me = AppActor.useSelector((s) => s.context.me);
  const append = useEffectEvent(
    (breakoutId: string | undefined, text: string, participant?: { id: string; name: string }) => {
      const author = participant ? remoteParticipant(call, participant.id, participant.name) : me;
      const message: MeetingMessage = {
        breakoutId,
        participantId: participant?.id,
        id: crypto.randomUUID(),
        at: Date.now(),
        text,
        user: author?.name ?? "You",
        username: author?.username ?? "",
        avatar: author?.avatar,
      };
      setMessages((list) => [...list.slice(-99), message]);
      if (!reading && participant) activity.setUnread(activity.snapshot().unread + 1);
      if (text.includes("/pl/")) {
        void meetingAction({ type: "quotes", text })
          .then(({ quotes }) => {
            if (quotes?.length)
              setMessages((list) => list.map((m) => (m.id === message.id ? { ...m, quotes } : m)));
          })
          .catch(() => {});
      }
    },
  );
  const react = useEffectEvent((name: string, key: Reaction) => {
    setReaction(name + "  " + reactions[key]);
    if (sounds) reactionChime(key);
  });
  const start = useEffectEvent(() => {
    const next = new ConferenceCall(session, room, {
      requestScreenAccess,
      notify,
      changed: refresh,
      error: setError,
      avatar: async (name, userId) =>
        meetingAction({ type: "avatar", name, userId }).catch(() => undefined),
      message: (text, participant) => append(next.breakoutId, text, participant),
      chat: () => setPanel("chat"),
      reaction: react,
    });
    void next.start().then(() => setCall(next));
    return () => {
      void next.close().catch(() => {});
    };
  });
  useEffect(() => start(), []);
  useEffect(() => {
    if (reading) activity.setUnread(0);
  }, [reading, activity]);
  useEffect(() => {
    if (!error || !visible) return;
    const timer = setTimeout(() => setError(""), 6000);
    return () => clearTimeout(timer);
  }, [error, visible]);
  useEffect(() => {
    if (!reaction) return;
    const timer = setTimeout(() => setReaction(""), 2400);
    return () => clearTimeout(timer);
  }, [reaction]);
  useEffect(() => {
    if (!guestsUntil || guestsUntil === Number.MAX_SAFE_INTEGER) return;
    const timer = setTimeout(
      () => setGuestsUntil(undefined),
      Math.max(0, guestsUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [guestsUntil]);

  const seen = useRef<string | undefined>(undefined);
  const updates = useRef(0);
  const receive = useEffectEvent((list: Message[]) => {
    const last = seen.current;
    if (last !== undefined && !reading) {
      const index = list.findIndex((message) => message.id === last);
      if (list.length > index + 1)
        activity.setUnread(activity.snapshot().unread + list.length - index - 1);
    }
    seen.current = list.at(-1)?.id ?? "";
    setMessages(list);
  });
  useEffect(() => {
    const chat = room.chat;
    if (!chat || session.phase !== "joined") return;
    const { channel, thread } = chat;
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const version = updates.current;
      try {
        const result = await meetingAction({
          type: "chat",
          channel,
          thread,
        });
        if (!closed && version === updates.current && result.messages) receive(result.messages);
      } catch {
        if (!closed) setError("Could not refresh the meeting chat.");
      }
      if (!closed) timer = setTimeout(poll, 4000);
    }
    void poll();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [room.chat, meetingAction, session.phase]);

  async function send(text: string, files: Upload[]) {
    if (!room.chat) {
      call?.send(text);
      return;
    }
    const result = await meetingAction({ type: "chat", ...room.chat, text, files });
    updates.current++;
    for (const message of result.messages ?? []) {
      seen.current = message.id;
      setMessages((list) => (list.some((m) => m.id === message.id) ? list : [...list, message]));
    }
  }
  async function guests() {
    const result = await meetingAction({
      type: "guests",
      href: session.meeting.href,
      token: room.token,
    });
    setGuestsUntil(result.guestsUntil);
  }
  // Linked threads span the meeting. Native chat and unsent drafts belong to a single room.
  const breakoutId = room.chat ? undefined : call?.breakoutId;
  return {
    call,
    error,
    setError,
    panel,
    setPanel,
    sounds,
    setSounds,
    reaction,
    messages: room.chat
      ? messages
      : messages.filter((message) => message.breakoutId === breakoutId),
    chatId: breakoutId ? session.meeting.id + ":" + breakoutId : session.meeting.id,
    send,
    guests,
    guestsUntil,
  };
}
