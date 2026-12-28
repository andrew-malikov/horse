import {
  Bot,
  ChevronDown,
  Check,
  Settings2,
  Signal,
  SignalHigh,
  SignalMedium,
  SignalLow,
  WandSparkles,
} from "lucide-react";
import { useState, useEffect } from "react";
import {
  hasProvider,
  type ModelChoice,
  type Provider,
  type RoutingOptions,
  type Settings,
} from "@domain/settings";
import { useConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import { cn } from "@view/lib/tw";

export const names = { codex: "Codex", claude: "Claude" };
function revealSelected(element: HTMLElement | null) {
  element?.scrollIntoView({ block: "nearest" });
}

const levels = [SignalLow, SignalMedium, SignalHigh, Signal];
const menu =
  "flex max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] flex-col rounded-xl p-1.5 shadow-lg";
const row =
  "rounded-md px-2.5 py-1.5 text-[13px] data-[current=true]:bg-muted data-[current=true]:font-medium";

export function AgentModel({
  settings,
  config,
  change,
  switchProvider,
  configure,
  layout = "composer",
}: {
  settings: Settings;
  config: ModelChoice;
  change: (choice: ModelChoice) => void;
  switchProvider: (provider: Provider) => void;
  configure?: () => void;
  layout?: "composer" | "settings";
}) {
  const { provider, model, effort } = config;
  const { routingOptions } = useConversationServices();
  const available = hasProvider(settings, provider);
  const [options, setOptions] = useState<RoutingOptions>();
  const [failure, setFailure] = useState("");
  useEffect(() => {
    if (!available || !routingOptions) return;
    let current = true;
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
  const selected = models.find((m) => m.value === model);
  const effortIndex = efforts.findIndex((e) => e.value === effort);
  const Icon = effort ? (levels[effortIndex] ?? Signal) : WandSparkles;
  const effortName = efforts[effortIndex]?.name || effort || "Auto";
  const inSettings = layout === "settings";
  const side = inSettings ? "bottom" : "top";
  const trigger = cn(
    "min-w-0 gap-1.5 text-foreground/85 data-[state=open]:bg-accent hover:bg-foreground/5",
    inSettings
      ? "h-auto min-h-8 justify-start py-1 text-[13px] has-[>svg]:px-2.5"
      : "h-7 shrink rounded-lg",
  );
  const label = inSettings ? "mr-auto text-left wrap-anywhere whitespace-normal" : "truncate";
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="xs"
            aria-label="Provider and model"
            title={names[provider] + " · " + (model || "Default model")}
            className={cn(trigger, inSettings && "flex-1")}
          >
            {!inSettings && <Bot className="size-3.5 text-muted-foreground" />}
            <span className={label}>
              {inSettings && <span className="text-muted-foreground">{names[provider]} / </span>}
              {selected?.name || model || (inSettings ? "Default" : names[provider])}
            </span>
            <ChevronDown className="text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          side={side}
          collisionPadding={8}
          className={cn(menu, "w-64 max-w-[calc(100vw-1rem)]")}
        >
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted/70 p-1">
            {(["codex", "claude"] as const).map((p) => (
              <DropdownMenuItem
                key={p}
                disabled={!hasProvider(settings, p)}
                className="justify-center gap-1 rounded-md py-1 text-xs font-medium text-muted-foreground data-[current=true]:bg-background data-[current=true]:text-foreground data-[current=true]:shadow-sm focus:ring-1 focus:ring-ring"
                data-current={p === provider}
                onSelect={() => {
                  if (provider !== p) switchProvider(p);
                }}
              >
                {names[p]}
                {p === provider && <Check className="size-3.5" />}
              </DropdownMenuItem>
            ))}
          </div>
          {available ? (
            <>
              <DropdownMenuLabel className="px-2.5">Model</DropdownMenuLabel>
              <div className="min-h-0 overflow-y-auto overscroll-contain">
                {model && !selected && (
                  <DropdownMenuItem disabled className={row}>
                    <span className="truncate">{model}</span>
                    {options && "Unavailable"}
                  </DropdownMenuItem>
                )}
                {[{ name: "Provider default", value: "" }, ...models].map((m) => (
                  <DropdownMenuItem
                    key={m.value}
                    data-current={model === m.value}
                    className={row}
                    ref={model === m.value ? revealSelected : undefined}
                    onSelect={() => {
                      if (m.value !== model) change({ provider, model: m.value, effort: "" });
                    }}
                  >
                    <span className="truncate">{m.name}</span>
                    {model === m.value && (
                      <Check className="ml-auto size-3.5 text-workspace-focus" />
                    )}
                  </DropdownMenuItem>
                ))}
                {!options && (
                  <div className="p-2 text-xs text-muted-foreground wrap-anywhere">
                    {failure || "Loading models…"}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="p-2 text-xs text-muted-foreground">
              {names[provider]} is{" "}
              {settings.disabledProviders?.includes(provider) ? "disabled" : "not installed"}.
            </p>
          )}
          {configure && (
            <div className="mt-1 border-t pt-1">
              <DropdownMenuItem
                className="rounded-md text-xs text-muted-foreground"
                onSelect={configure}
              >
                <Settings2 className="size-3.5" />
                Manage providers
              </DropdownMenuItem>
            </div>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {available && (efforts.length > 0 || effort) && (
        <DropdownMenu modal={false}>
          {inSettings && (
            <div className="mx-2 h-px bg-border @xs:mx-0 @xs:my-1.5 @xs:h-auto @xs:w-px" />
          )}
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="xs"
              aria-label="Reasoning effort"
              title={effortName}
              className={cn(trigger, inSettings ? "@xs:w-31" : "max-w-[42%]")}
            >
              <Icon className="size-3.5 text-muted-foreground" />
              <span className={label}>{effortName}</span>
              <ChevronDown className="text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            side={side}
            collisionPadding={8}
            className={cn(menu, "w-48 overflow-y-auto")}
          >
            <DropdownMenuLabel>Reasoning effort</DropdownMenuLabel>
            {[{ name: "Auto", value: "" }, ...efforts].map((e, i) => {
              const Level = i ? (levels[i - 1] ?? Signal) : WandSparkles;
              return (
                <DropdownMenuItem
                  key={e.value}
                  data-current={effort === e.value}
                  className={row}
                  onSelect={() => change({ ...config, effort: e.value })}
                >
                  <Level className="size-3.5" />
                  <span className="truncate">{e.name}</span>
                  {effort === e.value && (
                    <Check className="ml-auto size-3.5 text-workspace-focus" />
                  )}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}
