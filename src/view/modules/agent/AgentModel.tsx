import { Bot, ChevronDown, Check, SignalHigh } from "lucide-react";
import { useState, useEffect, useContext } from "react";
import type { ThreadChat } from "@domain/thread";
import type { RoutingOptions, Settings } from "@domain/settings";
import { useConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import { defaults, ProviderSettings } from "./chats";

export const names = { codex: "Codex", claude: "Claude" };
export function AgentModel({
  settings,
  config,
  change,
}: {
  settings: Settings;
  config: ThreadChat;
  change: (config: ThreadChat) => void;
}) {
  const { provider, model, effort } = config;
  const { routingOptions } = useConversationServices();
  const configure = useContext(ProviderSettings);
  const available = settings.adapters?.[provider];
  const [options, setOptions] = useState<RoutingOptions>();
  const [failure, setFailure] = useState("");
  useEffect(() => {
    let current = true;

    if (!available || !routingOptions) return;
    void routingOptions(model, provider).then(
      (result) => {
        if (current) setOptions(result);
      },
      (e) => {
        if (current) setFailure(String(e));
      },
    );
    return () => {
      current = false;
    };
  }, [available, model, provider, routingOptions]);
  const models = options?.models ?? [];
  const efforts = options?.efforts ?? [];
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="xs"
            aria-label="Provider and model"
            title={names[provider] + " · " + (model || "Default model")}
            className="min-w-0 shrink"
          >
            <Bot />
            <span className="truncate">
              {models.find((m) => m.value === model)?.name || model || names[provider]}
            </span>
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="max-h-80 w-64 overflow-y-auto">
          <DropdownMenuLabel>Provider · ACP</DropdownMenuLabel>
          {(["codex", "claude"] as const).map((p) => (
            <DropdownMenuItem
              key={p}
              onSelect={() => {
                if (provider !== p) change(defaults(settings, config.threadId, p));
              }}
            >
              {names[p]}
              {!settings.adapters?.[p] && (
                <span className="text-xs text-muted-foreground">Not installed</span>
              )}
              {p === provider && <Check className="ml-auto" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={configure}>Manage providers…</DropdownMenuItem>
          {available && (
            <>
              <hr />
              <DropdownMenuLabel>Model</DropdownMenuLabel>
              {[{ name: "Provider default", value: "" }, ...models].map((m) => (
                <DropdownMenuItem
                  key={m.value}
                  onSelect={() => {
                    if (m.value !== model) change({ ...config, model: m.value, effort: "" });
                  }}
                >
                  {m.name}
                  {model === m.value && <Check className="ml-auto" />}
                </DropdownMenuItem>
              ))}
              {!options && (
                <div className="p-2 text-xs text-muted-foreground">
                  {failure || "Loading models…"}
                </div>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {(efforts.length > 0 || effort) && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="xs" aria-label="Reasoning effort" className="max-w-[42%]">
              <SignalHigh />
              <span className="truncate">
                {efforts.find((e) => e.value === effort)?.name || effort || "Auto"}
              </span>
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top">
            <DropdownMenuLabel>Reasoning effort</DropdownMenuLabel>
            {[{ name: "Auto", value: "" }, ...efforts].map((e) => (
              <DropdownMenuItem
                key={e.value}
                onSelect={() => change({ ...config, effort: e.value })}
              >
                {e.name}
                {effort === e.value && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}
