import { ArrowRight, Server } from "lucide-react";

import { Button } from "@view/components/ui/button";

/** Shown instead of threads until a Mattermost server is set up. */
export function ConnectPrompt({ onSettings }: { onSettings: () => void }) {
  return (
    <section
      aria-labelledby="connect-title"
      className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center"
    >
      <div className="bg-muted text-muted-foreground ring-border flex size-14 items-center justify-center rounded-2xl ring-1">
        <Server className="size-6" />
      </div>
      <div className="flex max-w-sm flex-col gap-2">
        <h1 id="connect-title" className="text-lg font-semibold tracking-tight">
          Connect to Mattermost
        </h1>
        <p className="text-muted-foreground text-sm text-balance">
          Horse reads your threads from a Mattermost server. Add its address and your session token
          to get started.
        </p>
      </div>
      <Button onClick={onSettings}>
        Open Settings
        <ArrowRight />
      </Button>
      <p className="text-muted-foreground text-xs">
        or press{" "}
        <kbd className="bg-muted rounded border px-1.5 py-0.5 font-mono text-[11px]">⇧</kbd> twice
        anytime
      </p>
    </section>
  );
}
