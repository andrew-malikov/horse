import { Check, ChevronDown, CircleHelp, LoaderCircle, X } from "lucide-react";
import { useState } from "react";
import type { CalendarDetails, CalendarItem, CalendarPerson, RSVP } from "@domain/calendar";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";
import { Avatar } from "@view/modules/messages/Avatar";
import { useMentionPerson } from "@view/modules/messages/mention-people";

const replies = {
  accepted: {
    action: "Accept",
    label: "Accepted",
    icon: Check,
    color: "text-green-700 dark:text-green-400",
  },
  tentative: {
    action: "Tentative",
    label: "Tentative",
    icon: CircleHelp,
    color: "text-violet-700 dark:text-violet-400",
  },
  declined: {
    action: "Decline",
    label: "Declined",
    icon: X,
    color: "text-red-700 dark:text-red-400",
  },
};

function CalendarAvatar({ person, small }: { person: CalendarPerson; small?: boolean }) {
  const profile = useMentionPerson(person.username);
  return (
    <Avatar
      name={person.name}
      src={profile?.avatar}
      className={small ? "mt-0.5 size-4 text-[8px]" : "size-6 text-[10px]"}
    />
  );
}

export function Invitation({
  id,
  changeKey,
  details,
  respond,
  onResponded,
}: CalendarItem & {
  details: CalendarDetails;
  respond: Backend["respondToEvent"];
  onResponded: () => void;
}) {
  const [choice, setChoice] = useState<RSVP>();
  const [sending, setSending] = useState<RSVP>();
  const [failed, setFailed] = useState(false);
  const [sent, setSent] = useState<RSVP>();
  const { organizer, attendees, recurring } = details;
  const current = sent ?? details.response;

  async function send(response: RSVP, series: boolean) {
    if (!changeKey || sending) return;
    setSending(response);
    setFailed(false);
    try {
      await respond({ id, changeKey, response, series });
      setSent(response);
      setChoice(undefined);
      onResponded();
    } catch {
      setFailed(true);
    } finally {
      setSending(undefined);
    }
  }

  return (
    <>
      {organizer && (
        <p className="text-muted-foreground mt-1.5 flex items-start gap-2 text-[13px] wrap-anywhere">
          <CalendarAvatar person={organizer} small />
          <span>
            Organized by {organizer.name}
            {details.recurring !== undefined &&
              (details.recurring ? " · Recurring" : " · One-time meeting")}
          </span>
        </p>
      )}
      {current === "declined" ? (
        <p role="status" className="mt-3 text-xs text-muted-foreground">
          You declined this meeting.
        </p>
      ) : (
        current &&
        changeKey && (
          <div
            role="group"
            aria-label="Your response"
            aria-busy={!!sending}
            className="mt-3 space-y-2"
          >
            <div className="flex gap-1.5 @max-[15rem]:flex-col">
              {(["accepted", "tentative", "declined"] as const).map((response) => {
                const { icon: Icon, action, label, color } = replies[response];
                const selected = current === response;
                return (
                  <Button
                    key={response}
                    variant={selected ? "secondary" : "outline"}
                    size="sm"
                    className={cn(
                      "min-w-0 flex-1 gap-1 text-xs has-[>svg]:px-1 disabled:aria-pressed:opacity-100",
                      selected && color,
                    )}
                    aria-pressed={selected}
                    disabled={!!sending || selected}
                    onClick={() => {
                      if (!recurring) return send(response, false);
                      setFailed(false);
                      setChoice(response);
                    }}
                  >
                    {sending === response ? (
                      <LoaderCircle className="size-3.5 animate-spin" />
                    ) : (
                      <Icon className={cn("size-3.5 @max-[18rem]:hidden", color)} />
                    )}
                    {selected ? label : action}
                  </Button>
                );
              })}
            </div>
            {choice && (
              <div className="bg-muted rounded-lg p-2">
                <p className="mb-2 text-xs font-medium">
                  {choice === "tentative"
                    ? "Which meetings should be tentative?"
                    : `${replies[choice].action} this meeting or the series?`}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="xs" disabled={!!sending} onClick={() => send(choice, false)}>
                    This meeting
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={!!sending}
                    onClick={() => send(choice, true)}
                  >
                    Entire series
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={!!sending}
                    onClick={() => {
                      setChoice(undefined);
                      setFailed(false);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            {failed && (
              <p role="alert" className="text-destructive text-xs">
                Couldn’t send your response. Try again.
              </p>
            )}
          </div>
        )
      )}
      {attendees.length > 0 && <Participants attendees={attendees} response={current} />}
    </>
  );
}

function Participants({ attendees, response }: Pick<CalendarDetails, "attendees" | "response">) {
  const [all, setAll] = useState(false);
  return (
    <div className="mt-3 border-t pt-3">
      <ul aria-label="Participants" className="space-y-2">
        {(all ? attendees : attendees.slice(0, 3)).map((person, index) => {
          const status = person.self && response ? response : person.response;
          const reply = status && status !== "pending" ? replies[status] : undefined;
          return (
            <li key={person.email ?? index} className="flex items-center gap-2 text-[13px]">
              <CalendarAvatar person={person} />
              <span className="min-w-0 flex-1 truncate" title={person.email ?? person.name}>
                {person.self ? "You" : person.name}
              </span>
              <span className={cn("text-xs", reply?.color ?? "text-muted-foreground")}>
                {reply?.label ?? "No response"}
              </span>
            </li>
          );
        })}
      </ul>
      {attendees.length > 3 && (
        <Button
          variant="ghost"
          size="xs"
          aria-expanded={all}
          className="text-muted-foreground mt-2 w-full"
          onClick={() => setAll(!all)}
        >
          {all ? "Show fewer" : `Show all ${attendees.length} participants`}
          <ChevronDown className={all ? "rotate-180" : ""} />
        </Button>
      )}
    </div>
  );
}
