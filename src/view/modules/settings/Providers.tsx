import { Checkbox } from "@view/components/ui/checkbox";
import { ChevronRight, CircleCheck, CircleAlert, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Input } from "@view/components/ui/input";
import { CopyButton } from "../messages/CopyButton";
import { Row } from "./Row";

const providers = {
  codex: {
    name: "Codex",
    adapter: "codex-acp",
    login: "codex login",
  },
  claude: {
    name: "Claude",
    adapter: "claude-agent-acp",
    login: "claude auth login",
  },
};

function Command({ value, label }: { value: string; label: string }) {
  return (
    <div className="bg-muted/60 flex min-w-0 items-center gap-2 rounded-md py-1 pr-1 pl-2.5">
      <code className="min-w-0 flex-1 select-text wrap-anywhere text-xs text-foreground">
        {value}
      </code>
      <CopyButton key={value} size="icon-xs" value={value} label={label} />
    </div>
  );
}

export function Providers({
  backend,
}: {
  backend: Pick<Backend, "settings" | "installAdapter" | "routingOptions">;
}) {
  const settings = AppActor.useSelector((s) => s.context.settings);
  const { send } = AppActor.useActorRef();
  const [provider, select] = useState(settings.chatDefaults?.provider ?? "codex");
  const disabled = settings.disabledProviders ?? [];
  const enabled = !disabled.includes(provider);
  const [checked, setChecked] = useState("");
  const runtime = JSON.stringify([provider, settings.codexPath, settings.codexHome]);
  const installed = settings.adapters?.[provider];
  const [progress, setProgress] = useState("");
  const busy = !!progress;
  const [error, setError] = useState("");
  const { name, adapter, login } = providers[provider];
  const check = async (install = false) => {
    setProgress(install ? (installed ? "Updating…" : "Installing…") : "Checking…");
    setError("");
    setChecked("");
    try {
      if (install) await backend.installAdapter?.(provider);
      const { adapters } = await backend.settings();
      send({ type: "adapters", adapters });
      if (enabled && adapters?.[provider] && backend.routingOptions) {
        setProgress("Opening session…");
        await backend.routingOptions("", provider);
        setChecked(runtime);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setProgress("");
    }
  };
  useEffect(() => {
    void backend.settings().then(
      (s) => send({ type: "adapters", adapters: s.adapters }),
      () => setError("Couldn’t check adapters."),
    );
  }, [backend, send]);
  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex gap-1 rounded-lg bg-muted p-1">
          {(["codex", "claude"] as const).map((id) => (
            <Button
              key={id}
              size="sm"
              variant="ghost"
              disabled={busy}
              aria-pressed={provider === id}
              className="text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
              onClick={() => {
                select(id);
                setError("");
              }}
            >
              {providers[id].name}
            </Button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs font-medium">
          <Checkbox
            aria-label={"Enable " + name}
            checked={enabled}
            disabled={busy}
            onCheckedChange={(next) => {
              setChecked("");
              setError("");
              send({
                type: "preferences",
                preferences: {
                  disabledProviders: next
                    ? disabled.filter((p) => p !== provider)
                    : [...disabled, provider],
                },
              });
            }}
          />
          {enabled ? "Enabled" : "Disabled"}
        </label>
      </div>
      <section className="mt-4 divide-y divide-border/60 rounded-xl border">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="space-y-1">
            <h3 className="font-medium">{adapter}</h3>
            <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {busy ? (
                progress
              ) : installed === undefined ? (
                "Status unknown"
              ) : installed ? (
                <>
                  <CircleCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  {checked === runtime ? "Session connected" : "Installed"}
                </>
              ) : (
                <>
                  <CircleAlert className="size-3.5 text-amber-600 dark:text-amber-400" />
                  Not installed
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              title={
                enabled
                  ? "Check installation and open a session without sending a prompt"
                  : "Check installation"
              }
              disabled={busy}
              onClick={() => void check()}
            >
              <RefreshCw className={busy ? "motion-safe:animate-spin" : undefined} />
              {enabled ? "Check connection" : "Check installation"}
            </Button>
            {backend.installAdapter && (
              <Button
                size="sm"
                variant={installed ? "outline" : "default"}
                disabled={busy}
                onClick={() => void check(true)}
              >
                {installed ? "Update" : "Install"} adapter
              </Button>
            )}
          </div>
          {error && (
            <p className="w-full break-words text-xs text-destructive" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="space-y-2 px-4 py-3">
          <h3 className="font-medium">Set up {name}</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Install the adapter above, sign in with the {name} CLI, then check the connection.
            Choose where to use {name} in Settings → Models.
          </p>
          {provider === "codex" && (settings.codexHome?.trim() || settings.codexPath?.trim()) ? (
            <p className="text-xs text-muted-foreground">
              Sign in from Terminal using the binary and CODEX_HOME configured below.
            </p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">Run in Terminal</p>
              <Command value={login} label="Copy sign-in command" />
            </>
          )}
        </div>
        <details key={provider} className="group px-4 py-3 text-xs text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-1 hover:text-foreground">
            <ChevronRight className="size-3.5 group-open:rotate-90" />
            Manual installation
          </summary>
          <div className="mt-2 space-y-2">
            {backend.installAdapter && (
              <p>Horse uses Bun. To install with npm instead, run this in Terminal.</p>
            )}
            <Command
              value={"npm install -g @agentclientprotocol/" + adapter}
              label="Copy installation command"
            />
          </div>
        </details>
      </section>
      {provider === "codex" && (
        <section className="mt-6">
          <h3 className="mb-2 font-medium">Codex runtime</h3>
          <div className="divide-y divide-border/60 rounded-xl border px-4">
            <Row
              id="codex-path"
              title="Binary path"
              description="Leave blank to use the bundled executable."
            >
              <Input
                id="codex-path"
                className="h-8 w-full font-mono text-xs md:text-xs @lg:w-60"
                spellCheck={false}
                placeholder="Adapter default"
                value={settings.codexPath ?? ""}
                onChange={(e) =>
                  send({ type: "preferences", preferences: { codexPath: e.target.value } })
                }
              />
            </Row>
            <Row
              id="codex-home"
              title="CODEX_HOME"
              description="Where Codex stores settings and sign-in data."
            >
              <Input
                id="codex-home"
                className="h-8 w-full font-mono text-xs md:text-xs @lg:w-60"
                spellCheck={false}
                placeholder="~/.codex"
                value={settings.codexHome ?? ""}
                onChange={(e) =>
                  send({ type: "preferences", preferences: { codexHome: e.target.value } })
                }
              />
            </Row>
          </div>
        </section>
      )}
    </div>
  );
}
