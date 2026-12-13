import { useEffect, useState } from "react";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Input } from "@view/components/ui/input";
import { Row } from "./Row";

const providers = {
  codex: {
    name: "Codex",
    adapter: "codex-acp",
    login: "codex login",
    models: ["gpt-5.4-mini", "gpt-5.4", "gpt-5.5"],
  },
  claude: {
    name: "Claude",
    adapter: "claude-agent-acp",
    login: "claude auth login",
    models: ["sonnet", "haiku", "opus"],
  },
};

export function Providers({ backend }: { backend: Pick<Backend, "settings" | "installAdapter"> }) {
  const settings = AppActor.useSelector((s) => s.context.settings);
  const { send } = AppActor.useActorRef();
  const selected = settings.aiProvider ?? "codex";
  const [provider, select] = useState(selected);
  const [installed, setInstalled] = useState(settings.adapters);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { name, adapter, login, models } = providers[provider];
  const check = async (install = false) => {
    setBusy(true);
    setError("");
    try {
      if (install) await backend.installAdapter?.(provider);
      setInstalled((await backend.settings()).adapters);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void backend.settings().then(
      (s) => setInstalled(s.adapters),
      () => setError("Couldn’t check adapters."),
    );
  }, [backend]);
  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-2 border-b pb-3">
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
              {selected === id && <span className="sr-only">Used for routing</span>}
            </Button>
          ))}
        </div>
        {selected === provider ? (
          <span className="ml-auto text-xs text-muted-foreground">Used for routing</span>
        ) : (
          <Button
            size="sm"
            className="ml-auto"
            variant="outline"
            onClick={() => send({ type: "preferences", preferences: { aiProvider: provider } })}
          >
            Use for routing
          </Button>
        )}
      </div>
      <div className="space-y-3 border-b py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-medium">{adapter}</h3>
            <p role="status" className="mt-1 text-xs text-muted-foreground">
              {busy
                ? "Working…"
                : installed
                  ? installed[provider]
                    ? "Installed"
                    : "Missing"
                  : "Status unknown"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void check()}>
              Check again
            </Button>
            {backend.installAdapter && (
              <Button size="sm" disabled={busy} onClick={() => void check(true)}>
                {installed?.[provider] ? "Update" : "Install"} adapter
              </Button>
            )}
          </div>
        </div>
        {error && (
          <p className="break-words text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {provider === "codex" && (settings.codexHome?.trim() || settings.codexPath?.trim()) ? (
            "Sign in from Terminal using the same Codex binary and CODEX_HOME as Horse."
          ) : (
            <>
              Sign in to {name} in Terminal with{" "}
              <code className="select-text whitespace-nowrap text-foreground">{login}</code>.
            </>
          )}
        </p>
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer hover:text-foreground">Installation details</summary>
          <p className="mt-2">
            {backend.installAdapter && "Horse installs globally with Bun. "}To install manually, run
          </p>
          <code className="mt-2 block select-text break-all rounded-md bg-muted p-2 text-foreground">
            npm install -g @agentclientprotocol/{adapter}
          </code>
        </details>
      </div>
      <Row id="routing-model" title="Model" description={`Model used when ${name} routes threads.`}>
        <Input
          id="routing-model"
          className="h-8 w-full @lg:w-60"
          placeholder="Provider default"
          list="routing-models"
          value={settings.aiModels?.[provider] ?? ""}
          onChange={(e) =>
            send({
              type: "preferences",
              preferences: {
                aiModels: { ...settings.aiModels, [provider]: e.target.value.trim() },
              },
            })
          }
        />
        <datalist id="routing-models">
          {models.map((id) => (
            <option value={id} key={id} />
          ))}
        </datalist>
      </Row>
      {provider === "codex" && (
        <section className="mt-2 divide-y divide-border/60">
          <h3 className="pb-2 text-base font-semibold">Runtime</h3>
          <Row
            id="codex-path"
            title="Binary path"
            description="Override the Codex executable bundled with the adapter."
          >
            <Input
              id="codex-path"
              className="h-8 w-full @lg:w-60"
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
            title="CODEX_HOME path"
            description="Directory for Codex configuration and sign-in data."
          >
            <Input
              id="codex-home"
              className="h-8 w-full @lg:w-60"
              spellCheck={false}
              placeholder="~/.codex"
              value={settings.codexHome ?? ""}
              onChange={(e) =>
                send({ type: "preferences", preferences: { codexHome: e.target.value } })
              }
            />
          </Row>
        </section>
      )}
    </div>
  );
}
