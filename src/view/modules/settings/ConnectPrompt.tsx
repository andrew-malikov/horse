import { LogIn, Server } from "lucide-react";

import { Button } from "@view/components/ui/button";

import type { SignIn } from "./useSignIn";

export function ConnectPrompt({ signIn, onSettings }: { signIn: SignIn; onSettings: () => void }) {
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
          Log in to <strong className="break-all">{signIn.server}</strong> with your organization’s
          account. Open Settings to change servers or use a token.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button disabled={!!signIn.progress} onClick={() => signIn.start()}>
          <LogIn />
          {signIn.progress ?? "Log In"}
        </Button>
        <Button variant="outline" onClick={onSettings}>
          Open Settings
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        Press <kbd className="bg-muted rounded border px-1.5 py-0.5 font-mono text-[11px]">⇧</kbd>{" "}
        twice to find Settings anytime.
      </p>
    </section>
  );
}
