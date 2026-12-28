import { Settings2 } from "lucide-react";
import type { ReactNode } from "react";
import { AppActor } from "@view/app-machine";
import { hasProvider, type ModelChoice, type Preferences, type Provider } from "@domain/settings";
import { AgentModel, names } from "../agent/AgentModel";
import { chatDefaults, defaults } from "../agent/chats";
import { Button } from "@view/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@view/components/ui/select";

function ModelRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="grid grid-cols-1 items-center gap-3 py-4 @xl:grid-cols-[1fr_19rem] @xl:gap-6"
    >
      <div className="space-y-1">
        <h3 className="font-medium">{title}</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <div className="min-w-0 space-y-2">{children}</div>
    </section>
  );
}

export function Models({ configure }: { configure: () => void }) {
  const settings = AppActor.useSelector((s) => s.context.settings);
  const { send } = AppActor.useActorRef();
  const save = (preferences: Partial<Preferences>) => send({ type: "preferences", preferences });
  const title = settings.titleModel ?? "chat";
  const routing = (provider: Provider): ModelChoice => ({
    provider,
    model: settings.aiModels?.[provider] ?? "",
    effort: settings.aiEfforts?.[provider] ?? "",
  });
  function controls(
    config: ModelChoice,
    change: (choice: ModelChoice) => void,
    choiceFor: (provider: Provider) => ModelChoice,
  ) {
    const { provider, model } = config;
    const available = hasProvider(settings, provider);
    return (
      <>
        <div className="grid grid-cols-1 rounded-lg border border-input p-0.5 shadow-xs dark:bg-input/30 @xs:flex">
          <AgentModel
            key={JSON.stringify([provider, model, available])}
            layout="settings"
            config={config}
            settings={settings}
            switchProvider={(next) => change(choiceFor(next))}
            change={change}
          />
        </div>
        {!available && (
          <p className="text-xs text-muted-foreground">{names[provider]} unavailable</p>
        )}
      </>
    );
  }
  return (
    <div className="space-y-3 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Models</h2>
        <Button
          variant="ghost"
          size="sm"
          className="text-xs text-muted-foreground"
          onClick={configure}
        >
          <Settings2 className="size-3.5" />
          Manage providers
        </Button>
      </header>
      <div className="divide-y divide-border/60 rounded-xl border px-4">
        <ModelRow
          title="Private chats"
          description="New chats use your last selection. Existing chats keep their model."
        >
          {controls(
            defaults(settings),
            (choice) => save({ chatDefaults: chatDefaults(settings, choice) }),
            (p) => defaults(settings, p),
          )}
        </ModelRow>
        <ModelRow
          title="Chat titles"
          description="A separate request uses excerpts from the first question and answer to generate a title."
        >
          <Select
            value={typeof title === "string" ? title : "custom"}
            onValueChange={(value) => {
              save({
                titleModel: value === "off" || value === "chat" ? value : defaults(settings),
              });
            }}
          >
            <SelectTrigger
              aria-label="Title generation"
              className="w-full rounded-lg text-[13px] font-medium"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="chat">Use chat model</SelectItem>
              <SelectItem value="custom">Custom model</SelectItem>
              <SelectItem value="off">Off</SelectItem>
            </SelectContent>
          </Select>
          {typeof title !== "string" &&
            controls(
              title,
              (titleModel) => save({ titleModel }),
              (provider) => ({ provider, model: "", effort: "" }),
            )}
        </ModelRow>
        <ModelRow
          title="AI routing"
          description="Sort unmatched mentions into selected spaces. Manage routing in Spaces."
        >
          {controls(
            routing(settings.aiProvider ?? "codex"),
            ({ provider, model, effort }) =>
              save({
                aiProvider: provider,
                aiModels: { ...settings.aiModels, [provider]: model },
                aiEfforts: { ...settings.aiEfforts, [provider]: effort },
              }),
            routing,
          )}
        </ModelRow>
      </div>
    </div>
  );
}
