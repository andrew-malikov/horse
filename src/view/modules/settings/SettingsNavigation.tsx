import {
  Bell,
  Bot,
  Bug,
  ChevronRight,
  GitPullRequest,
  MessagesSquare,
  Palette,
  Plug,
  Server,
  SlidersHorizontal,
} from "lucide-react";
import { defaultAutoSettleDays, settleInterval, type Settings } from "@domain/settings";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@view/components/ui/command";
import { defaults } from "../agent/chats";
import { names } from "../agent/AgentModel";

const groups = [
  {
    title: "Preferences",
    items: [
      {
        id: "appearance",
        label: "Appearance",
        icon: Palette,
        keywords: "theme light dark system syntax highlighting code",
      },
      {
        id: "threads",
        label: "Threads",
        icon: MessagesSquare,
        keywords: "auto-settle inactivity days mentions reopen replies",
      },
      {
        id: "notifications",
        label: "Notifications",
        icon: Bell,
        keywords: "mute sounds chime alerts",
      },
    ],
  },
  {
    title: "Connections",
    items: [
      {
        id: "mattermost",
        label: "Mattermost",
        icon: Server,
        keywords: "server token sign in gateway session cookies user-agent",
      },
      {
        id: "gitlab",
        label: "GitLab",
        icon: GitPullRequest,
        keywords: "server access token reviews",
      },
    ],
  },
  {
    title: "Agents",
    items: [
      {
        id: "providers",
        label: "Providers",
        icon: Bot,
        keywords: "codex claude adapter login binary path runtime CODEX_HOME",
      },
      {
        id: "models",
        label: "Models",
        icon: SlidersHorizontal,
        keywords: "private chats titles AI routing effort",
      },
      {
        id: "mcp",
        label: "MCP",
        icon: Plug,
        keywords: "permissions agent access categories status reviews spaces",
      },
    ],
  },
  {
    title: "Developer",
    items: [{ id: "advanced", label: "Advanced", icon: Bug, keywords: "debug logging" }],
  },
] as const;

export const sections = groups.flatMap((group) => [...group.items]);
export type SettingsSection = (typeof sections)[number]["id"];

function summaries(settings: Settings): Record<SettingsSection, string> {
  const chat = defaults(settings);
  const permissions = [
    settings.channelMcp,
    settings.statusMcp,
    settings.reviewMcp,
    settings.spaceMcp,
  ];
  return {
    appearance: { system: "System", dark: "Dark", light: "Light" }[settings.theme],
    threads: settleInterval(settings.autoSettleDays ?? defaultAutoSettleDays),
    notifications: settings.notificationsMuted ? "Muted" : settings.sounds ? "Sounds on" : "Silent",
    mattermost: URL.parse(settings.server)?.host || "Not set up",
    gitlab: URL.parse(settings.gitlabServer ?? "")?.host || "Not set up",
    providers:
      (["codex", "claude"] as const)
        .filter((p) => !settings.disabledProviders?.includes(p))
        .map((p) => names[p])
        .join(", ") || "Off",
    models: chat.model || names[chat.provider],
    mcp: permissions.filter(Boolean).length + " of " + permissions.length + " allowed",
    advanced: settings.debug ? "Logging on" : "Logging off",
  };
}

type Navigation = { onSelect: (section: SettingsSection) => void };

function matchesSection(label: string, search: string, keywords: string[] = []) {
  const text = [label, ...keywords].join(" ").toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
    ? 1
    : 0;
}

export function SettingsIndex({ onSelect }: Navigation) {
  const values = summaries(AppActor.useSelector((s) => s.context.settings));
  return (
    <Command filter={matchesSection} label="Search settings" className="min-h-0 bg-card p-2">
      <CommandInput autoFocus placeholder="Search settings…" />
      <CommandList className="command-actions @container min-h-0 max-h-none flex-1">
        <CommandEmpty>No matching settings</CommandEmpty>
        {groups.map(({ title, items }) => (
          <CommandGroup key={title} heading={title}>
            {items.map(({ id, label, icon: Icon, keywords }) => (
              <CommandItem
                key={id}
                value={label}
                keywords={[title, keywords]}
                onSelect={() => onSelect(id)}
                className="h-9 text-[13px] font-medium"
              >
                <Icon />
                {label}
                <span className="ml-auto min-w-0 truncate text-xs font-normal text-muted-foreground">
                  {values[id]}
                </span>
                <ChevronRight />
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  );
}

export function SettingsSidebar({ section, onSelect }: Navigation & { section: SettingsSection }) {
  return (
    <nav
      aria-label="Settings sections"
      className="w-44 shrink-0 overflow-y-auto bg-foreground/3 px-2.5 pb-3"
    >
      <h2 className="px-2.5 pt-4 pb-2 text-[15px] font-semibold">Settings</h2>
      {groups.map(({ title, items }) => (
        <div key={title} className="mt-2 space-y-0.5">
          <h3 className="px-2.5 pb-0.5 text-xs font-medium text-muted-foreground">{title}</h3>
          {items.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              variant="ghost"
              size="sm"
              aria-current={section === id ? "page" : undefined}
              className="flex w-full justify-start gap-2.5 text-[13px] aria-[current=page]:bg-foreground/6 dark:aria-[current=page]:workspace-active"
              onClick={() => onSelect(id)}
            >
              <Icon className={section === id ? undefined : "text-muted-foreground"} />
              {label}
            </Button>
          ))}
        </div>
      ))}
    </nav>
  );
}
