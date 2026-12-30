import { Checkbox } from "@view/components/ui/checkbox";
import { ChevronRight, CircleCheck, CircleAlert, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Provider } from "@domain/settings";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Input } from "@view/components/ui/input";
import { CopyButton } from "../messages/CopyButton";
import { cn } from "@view/lib/tw";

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
  compact,
  onModels,
}: {
  compact: boolean;
  onModels: () => void;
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
  const { name, adapter } = providers[provider];
  const refreshAdapters = useCallback(async () => {
    const { adapters } = await backend.settings();
    send({ type: "adapters", adapters });
    return adapters;
  }, [backend, send]);

  useEffect(() => {
    void refreshAdapters().catch(() => setError("Couldn’t check adapters."));
  }, [refreshAdapters]);

  const check = async (install = false) => {
    setProgress(install ? (installed ? "Updating…" : "Installing…") : "Checking…");
    setError("");
    setChecked("");
    try {
      if (install) await backend.installAdapter?.(provider);
      const adapters = await refreshAdapters();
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

  const setup = (
    <ProviderSetup provider={provider} canInstall={!!backend.installAdapter} onModels={onModels} />
  );
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex gap-1 rounded-lg bg-foreground/6 p-0.5">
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
        <label className="flex flex-row-reverse items-center gap-2 text-xs font-medium text-muted-foreground">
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
      <section className="flex flex-col gap-3 rounded-xl bg-foreground/3 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">{adapter}</h3>
          <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <AdapterStatus
              progress={progress}
              installed={installed}
              connected={checked === runtime}
            />
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            className="bg-foreground/6"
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
              variant={installed ? "ghost" : "default"}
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
      </section>
      {compact && setup}
      {provider === "codex" && (
        <section>
          <h3 className="mb-3 font-medium">Codex runtime</h3>
          <div className={cn("grid gap-3", compact && "@sm:grid-cols-2")}>
            {runtimeFields.map(({ id, field, title, description, placeholder }) => (
              <div
                key={id}
                className={cn(
                  "grid content-start items-center gap-x-3 gap-y-1.5 text-xs",
                  !compact && "@sm:grid-cols-[6rem_1fr]",
                )}
              >
                <label htmlFor={id} className="font-medium">
                  {title}
                </label>
                <Input
                  id={id}
                  className="h-8 font-mono"
                  spellCheck={false}
                  placeholder={placeholder}
                  value={settings[field] ?? ""}
                  onChange={(e) =>
                    send({ type: "preferences", preferences: { [field]: e.target.value } })
                  }
                />
                <p className={cn("text-muted-foreground", !compact && "@sm:col-start-2")}>
                  {description}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
      {!compact && setup}
    </div>
  );
}

const runtimeFields = [
  {
    id: "codex-path",
    field: "codexPath",
    title: "Binary path",
    description: "Leave blank to use the bundled executable.",
    placeholder: "Adapter default",
  },
  {
    id: "codex-home",
    field: "codexHome",
    title: "CODEX_HOME",
    description: "Where Codex stores settings and sign-in data.",
    placeholder: "~/.codex",
  },
] as const;

function AdapterStatus({
  progress,
  installed,
  connected,
}: {
  progress: string;
  installed?: boolean;
  connected: boolean;
}) {
  if (progress) return progress;
  if (installed === undefined) return "Status unknown";
  if (!installed)
    return (
      <>
        <CircleAlert className="size-3.5 text-amber-600 dark:text-amber-400" />
        Not installed
      </>
    );
  return (
    <>
      <CircleCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
      {connected ? "Session connected" : "Installed"}
    </>
  );
}

function ProviderSetup({
  provider,
  canInstall,
  onModels,
}: {
  provider: Provider;
  canInstall: boolean;
  onModels: () => void;
}) {
  const settings = AppActor.useSelector((s) => s.context.settings);
  const { name, adapter, login } = providers[provider];
  return (
    <section className="space-y-2">
      <h3 className="font-medium">Set up {name}</h3>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Install the adapter above, sign in with the {name} CLI, then check the connection. Choose
        where to use {name} in{" "}
        <button
          type="button"
          className="font-medium text-foreground underline underline-offset-2"
          onClick={onModels}
        >
          Models
        </button>
        .
      </p>
      {provider === "codex" && (settings.codexHome?.trim() || settings.codexPath?.trim()) ? (
        <p className="text-xs text-muted-foreground">
          Sign in from Terminal using the binary and CODEX_HOME you configured.
        </p>
      ) : (
        <Command value={login} label="Copy sign-in command" />
      )}
      <details key={provider} className="group pt-1 text-xs text-muted-foreground">
        <summary className="flex cursor-pointer list-none items-center gap-1 hover:text-foreground">
          <ChevronRight className="size-3.5 group-open:rotate-90" />
          Manual installation
        </summary>
        <div className="mt-2 space-y-2">
          {canInstall && <p>Horse uses Bun. To install with npm instead, run this in Terminal.</p>}
          <Command
            value={"npm install -g @agentclientprotocol/" + adapter}
            label="Copy installation command"
          />
        </div>
      </details>
    </section>
  );
}
