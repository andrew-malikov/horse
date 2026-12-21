import type { Ask } from "@domain/thread";
import { Bot, ChevronDown, ChevronUp, X } from "lucide-react";
import type { KeyboardEvent, Ref } from "react";
import { Button } from "@view/components/ui/button";
import { Textarea } from "@view/components/ui/textarea";
import { cn } from "@view/lib/tw";
import { Markdown } from "../messages/Markdown";

export function AgentToggle({
  trigger,
  user,
  count,
  open,
  pending,
  onClick,
}: {
  trigger: Ref<HTMLButtonElement>;
  user: string;
  count: number;
  open: boolean;
  pending: boolean;
  onClick: () => void;
}) {
  const asked = count > 0;
  return (
    <Button
      ref={trigger}
      variant="ghost"
      size="xs"
      aria-expanded={open}
      aria-label={
        asked ? `Agent conversation on ${user}'s message` : `Ask agent about ${user}'s message`
      }
      // Hover-only until there is something to expand or collapse.
      className={cn(
        !open &&
          !asked &&
          "opacity-0 group-hover/message:opacity-100 group-has-focus-visible/message:opacity-100 [@media(hover:none)]:opacity-100",
      )}
      onClick={onClick}
    >
      <Bot className={cn(pending && "animate-pulse")} />
      {asked && count}
      {(open || asked) && (open ? <ChevronUp /> : <ChevronDown />)}
    </Button>
  );
}

export function AgentPanel({
  user,
  conversation,
  pending,
  autoFocus,
  onAsk,
  onClose,
}: {
  user: string;
  conversation: readonly Ask[];
  pending: boolean;
  autoFocus: boolean;
  onAsk: (text: string) => void;
  onClose: () => void;
}) {
  return (
    <div
      role="region"
      data-slot="agent-panel"
      onKeyDown={(event) => {
        if (
          event.key !== "Escape" ||
          event.nativeEvent.isComposing ||
          !event.currentTarget.contains(event.target as Node)
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      aria-label={`Agent on ${user}'s message`}
      aria-busy={pending}
      className="bg-muted/50 mt-2 flex flex-col gap-3 rounded-lg border p-3 text-sm"
    >
      {conversation.map((ask, i) => (
        // oxlint-disable-next-line react/no-array-index-key -- append-only, never reordered
        <div key={i} className="flex flex-col gap-1">
          <p className="text-muted-foreground whitespace-pre-wrap">{ask.question}</p>
          {ask.answer !== undefined && <Markdown text={ask.answer} />}
          {ask.error && <p className="text-destructive">{ask.error}</p>}
        </div>
      ))}
      {pending && <p className="text-muted-foreground animate-pulse">Agent is working…</p>}
      <div className="flex items-start gap-2">
        <Textarea
          autoFocus={autoFocus && !pending}
          rows={1}
          aria-label="Ask agent"
          placeholder={
            conversation.length > 0
              ? "Ask a follow-up…"
              : "Ask the agent… (Enter to send, Esc to close)"
          }
          disabled={pending}
          className="min-h-0 min-w-0 flex-1 resize-none"
          onKeyDown={(e) => sendOnEnter(e, onAsk)}
        />
        <Button
          autoFocus={autoFocus && pending}
          variant="ghost"
          size="icon-sm"
          aria-label="Close agent panel"
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
    </div>
  );
}

/** Enter sends and clears the box; Shift+Enter keeps the newline. */
function sendOnEnter(e: KeyboardEvent<HTMLTextAreaElement>, send: (text: string) => void) {
  if (e.key !== "Enter" || e.shiftKey) return;
  e.preventDefault();
  send(e.currentTarget.value);
  e.currentTarget.value = "";
}
