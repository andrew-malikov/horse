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
import { useState, useEffect, type ReactNode } from "react";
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

function useModelOptions({ provider, model }: ModelChoice, available: boolean) {
  const { routingOptions } = useConversationServices();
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
  return {
    models,
    efforts,
    name: selected?.name || model,
    missing: model && !selected,
    status: options ? "" : failure || "Loading models…",
  };
}

function ChoiceTrigger({
  inSettings,
  label,
  title,
  icon,
  children,
  className,
}: {
  inSettings: boolean;
  label: "Provider and model" | "Reasoning effort";
  title: string;
  icon: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <DropdownMenuTrigger asChild>
      <Button
        variant="ghost"
        size="xs"
        aria-label={label}
        title={title}
        className={cn(
          "min-w-0 gap-1.5 text-foreground/85 data-[state=open]:bg-accent hover:bg-foreground/5",
          inSettings
            ? "h-auto min-h-8 justify-start py-1 text-[13px] has-[>svg]:px-2.5"
            : "h-7 shrink rounded-lg",
          className,
        )}
      >
        {icon}
        <span
          className={inSettings ? "mr-auto text-left wrap-anywhere whitespace-normal" : "truncate"}
        >
          {children}
        </span>
        <ChevronDown className="text-muted-foreground" />
      </Button>
    </DropdownMenuTrigger>
  );
}

function ChoiceMenuContent({
  inSettings,
  className,
  children,
}: {
  inSettings: boolean;
  className: string;
  children: ReactNode;
}) {
  return (
    <DropdownMenuContent
      align="start"
      side={inSettings ? "bottom" : "top"}
      collisionPadding={8}
      className={cn(
        "flex max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] flex-col rounded-xl p-1.5 shadow-lg",
        className,
      )}
    >
      {children}
    </DropdownMenuContent>
  );
}

function ChoiceItem({
  name,
  current,
  reveal,
  icon,
  children,
  ...props
}: {
  name: string;
  current?: boolean;
  reveal?: boolean;
  icon?: ReactNode;
  disabled?: boolean;
  onSelect?: () => void;
  children?: ReactNode;
}) {
  return (
    <DropdownMenuItem
      {...props}
      data-current={current}
      className="rounded-md px-2.5 py-1.5 text-[13px] data-[current=true]:bg-muted data-[current=true]:font-medium"
      ref={reveal && current ? revealSelected : undefined}
    >
      {icon}
      <span className="truncate">{name}</span>
      {children}
      {current && <Check className="ml-auto size-3.5 text-workspace-focus" />}
    </DropdownMenuItem>
  );
}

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
  const { provider, model } = config;
  const available = hasProvider(settings, provider);
  const { models, efforts, name, missing, status } = useModelOptions(config, available);
  const inSettings = layout === "settings";
  return (
    <>
      <DropdownMenu modal={false}>
        <ChoiceTrigger
          inSettings={inSettings}
          label="Provider and model"
          className={inSettings ? "flex-1" : undefined}
          title={names[provider] + " · " + (model || "Default model")}
          icon={!inSettings && <Bot className="size-3.5 text-muted-foreground" />}
        >
          {inSettings && <span className="text-muted-foreground">{names[provider]} / </span>}
          {name || (inSettings ? "Default" : names[provider])}
        </ChoiceTrigger>
        <ChoiceMenuContent inSettings={inSettings} className="w-64 max-w-[calc(100vw-1rem)]">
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
                {missing && (
                  <ChoiceItem disabled name={model}>
                    {!status && "Unavailable"}
                  </ChoiceItem>
                )}
                {[{ name: "Provider default", value: "" }, ...models].map((m) => (
                  <ChoiceItem
                    key={m.value}
                    name={m.name}
                    current={model === m.value}
                    reveal
                    onSelect={() => {
                      if (m.value !== model) change({ provider, model: m.value, effort: "" });
                    }}
                  />
                ))}
                {status && (
                  <div className="p-2 text-xs text-muted-foreground wrap-anywhere">{status}</div>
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
        </ChoiceMenuContent>
      </DropdownMenu>
      {available && (
        <EffortMenu config={config} change={change} efforts={efforts} inSettings={inSettings} />
      )}
    </>
  );
}

function EffortMenu({
  config,
  change,
  efforts,
  inSettings,
}: {
  config: ModelChoice;
  change: (choice: ModelChoice) => void;
  efforts: RoutingOptions["efforts"];
  inSettings: boolean;
}) {
  const { effort } = config;
  if (!efforts.length && !effort) return null;
  const effortIndex = efforts.findIndex((e) => e.value === effort);
  const Icon = effort ? (levels[effortIndex] ?? Signal) : WandSparkles;
  const effortName = efforts[effortIndex]?.name || effort || "Auto";
  return (
    <DropdownMenu modal={false}>
      {inSettings && (
        <div className="mx-2 h-px bg-border @xs:mx-0 @xs:my-1.5 @xs:h-auto @xs:w-px" />
      )}
      <ChoiceTrigger
        inSettings={inSettings}
        label="Reasoning effort"
        className={inSettings ? "@xs:w-31" : "max-w-[42%]"}
        title={effortName}
        icon={<Icon className="size-3.5 text-muted-foreground" />}
      >
        {effortName}
      </ChoiceTrigger>
      <ChoiceMenuContent inSettings={inSettings} className="w-48 overflow-y-auto">
        <DropdownMenuLabel>Reasoning effort</DropdownMenuLabel>
        {[{ name: "Auto", value: "" }, ...efforts].map((e, i) => {
          const Level = i ? (levels[i - 1] ?? Signal) : WandSparkles;
          return (
            <ChoiceItem
              key={e.value}
              name={e.name}
              current={effort === e.value}
              icon={<Level className="size-3.5" />}
              onSelect={() => change({ ...config, effort: e.value })}
            />
          );
        })}
      </ChoiceMenuContent>
    </DropdownMenu>
  );
}
