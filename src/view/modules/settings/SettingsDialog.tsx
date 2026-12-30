import { CodePreview, CodeTheme, useCodeThemes } from "../messages/CodeBlock";
import { Row } from "./Row";
import { Checkbox } from "@view/components/ui/checkbox";
import { Models } from "./Models";
import { Providers } from "./Providers";
import type { Backend } from "@view/backend";
import { ChevronLeft, Minus, Plus } from "lucide-react";
import { useContext, useState, type ReactNode } from "react";
import { useIsMobile } from "@view/hooks/use-mobile";
import {
  SettingsIndex,
  SettingsSidebar,
  sections,
  type SettingsSection,
} from "./SettingsNavigation";
import { ThemePicker } from "./ThemePicker";
import "./settings.css";
import { gitlabSettings } from "@domain/reviews";
import { defaultAutoSettleDays, defaultUserAgent } from "@domain/settings";
import { chime } from "@view/chime";
import { AppActor } from "@view/app-machine";
import type { SignIn } from "./useSignIn";
import { Button } from "@view/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@view/components/ui/dialog";
import { Input } from "@view/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@view/components/ui/select";
import { cn } from "@view/lib/tw";

export type SettingsPage = {
  section?: SettingsSection;
  fromCommand?: boolean;
};

export function SettingsDialog({
  backend,
  signIn,
  page,
  onPage,
}: {
  backend: Backend;
  signIn: SignIn;
  page: SettingsPage | null;
  onPage: (page: SettingsPage | null) => void;
}) {
  const narrow = useIsMobile(621);
  const compact = narrow || !!page?.fromCommand;
  const id = page?.section ?? (compact ? undefined : "appearance");
  const section = sections.find((s) => s.id === id);
  const select = (next?: SettingsSection) => onPage({ ...page, section: next });

  return (
    <Dialog
      open={page !== null}
      onOpenChange={(open) => {
        if (!open) onPage(null);
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        onEscapeKeyDown={(event) => {
          if (compact && section) {
            event.preventDefault();
            select();
          }
        }}
        className={cn(
          "command-dialog settings-dialog flex max-h-[calc(100dvh-2rem)] flex-row gap-0 overflow-hidden rounded-2xl border-0 bg-card p-0 text-[13px] shadow-2xl",
          compact
            ? "max-w-[min(35.5rem,calc(100%-1.25rem))] sm:max-w-[35.5rem]"
            : "h-[30.5rem] sm:max-w-[min(47rem,calc(100%-3rem))]",
          compact && !section && (narrow ? "h-[33rem]" : "h-[27rem]"),
          compact && section && "max-h-[min(35rem,calc(100dvh-2rem))]",
        )}
      >
        <DialogTitle className="sr-only">
          {section ? "Settings / " + section.label : "Settings"}
        </DialogTitle>
        {!compact && section && <SettingsSidebar section={section.id} onSelect={select} />}
        {section ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <header className="flex h-14 shrink-0 items-center gap-1 pr-12 pl-5">
              <Button
                key={section.id}
                autoFocus={compact}
                variant="ghost"
                size="sm"
                className={cn(
                  "-ml-2.5 gap-1 text-[13px] text-muted-foreground",
                  !compact && "hidden",
                )}
                onClick={() => select()}
              >
                <ChevronLeft />
                Settings
              </Button>
              <h2 className="text-[15px] font-semibold">{section.label}</h2>
            </header>
            <div
              key={section.id}
              className="@container min-h-0 overflow-y-auto overscroll-contain px-4 pb-6 sm:px-5"
            >
              <div className="flex flex-col gap-4 pt-2">
                <Section
                  id={section.id}
                  backend={backend}
                  signIn={signIn}
                  onSelect={select}
                  compact={compact}
                />
              </div>
            </div>
          </div>
        ) : (
          <SettingsIndex onSelect={select} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Section({
  id,
  backend,
  signIn,
  onSelect,
  compact,
}: {
  id: SettingsSection;
  backend: Backend;
  signIn: SignIn;
  onSelect: (section: SettingsSection) => void;
  compact: boolean;
}) {
  const [manual, setManual] = useState(false);
  const selectedTheme = useContext(CodeTheme);
  const themes = useCodeThemes(id === "appearance");
  const settings = AppActor.useSelector((s) => s.context.settings);
  const { send } = AppActor.useActorRef();

  switch (id) {
    case "appearance":
      return (
        <Card>
          <ThemePicker
            value={settings.theme}
            onChange={(theme) => send({ type: "preferences", preferences: { theme } })}
          />
          <Row
            id="codeTheme"
            title="Syntax highlighting"
            description="Automatic follows the app theme."
          >
            <Select
              value={selectedTheme?.id ?? "auto"}
              onValueChange={(codeTheme) =>
                send({ type: "preferences", preferences: { codeTheme } })
              }
            >
              <SelectTrigger id="codeTheme" className="w-full @sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Automatic</SelectItem>
                {themes.map(
                  (theme) =>
                    theme.id && (
                      <SelectItem key={theme.id} value={theme.id}>
                        {theme.name}
                      </SelectItem>
                    ),
                )}
              </SelectContent>
            </Select>
          </Row>
          <CodePreview />
        </Card>
      );
    case "threads":
      return <ThreadSettings />;
    case "notifications":
      return (
        <Card>
          <Row
            id="notificationsMuted"
            title="Mute all notifications"
            description="Stop new message, mail and meeting notifications. Your existing history stays available."
          >
            <Checkbox
              id="notificationsMuted"
              checked={settings.notificationsMuted}
              onCheckedChange={(checked) =>
                send({
                  type: "preferences",
                  preferences: { notificationsMuted: checked === true },
                })
              }
            />
          </Row>
          <Row
            id="sounds"
            title="Message sounds"
            description="Each sender has a distinct chime for direct messages, mentions and followed replies."
          >
            <Button variant="secondary" size="sm" onClick={() => chime(crypto.randomUUID())}>
              Preview
            </Button>
            <Checkbox
              id="sounds"
              disabled={settings.notificationsMuted}
              checked={settings.sounds && !settings.notificationsMuted}
              onCheckedChange={(checked) =>
                send({ type: "preferences", preferences: { sounds: checked === true } })
              }
            />
          </Row>
        </Card>
      );
    case "gitlab":
      return <GitLab backend={backend} savedServer={settings.gitlabServer ?? ""} />;
    case "providers":
      return <Providers backend={backend} compact={compact} onModels={() => onSelect("models")} />;
    case "models":
      return <Models configure={() => onSelect("providers")} />;
    case "mcp":
      return <AgentAccess />;
    case "advanced":
      return (
        <Card>
          <Row
            id="debug"
            title="Debug logging"
            description="Also log every request and server event, to find out what went wrong."
          >
            <Checkbox
              id="debug"
              checked={settings.debug}
              onCheckedChange={(checked) =>
                send({ type: "preferences", preferences: { debug: checked === true } })
              }
            />
          </Row>
        </Card>
      );
    case "mattermost":
      return <Mattermost signIn={signIn} manual={manual} onToggle={() => setManual(!manual)} />;
  }
}

function ThreadSettings() {
  const { send } = AppActor.useActorRef();
  const settings = AppActor.useSelector((s) => s.context.settings);
  const days = settings.autoSettleDays ?? defaultAutoSettleDays;
  function setDays(value: number) {
    if (value !== days && value >= 1 && Number.isSafeInteger(value))
      send({ type: "preferences", preferences: { autoSettleDays: value } });
  }
  return (
    <Card>
      <Row
        id="autoSettleDays"
        title="Auto-settle after (days)"
        description="Days of inactivity before a thread settles. Use the timer in the sidebar to turn auto-settling on or off."
      >
        <div className="flex items-center rounded-lg bg-foreground/6 p-0.5">
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="Decrease days"
            disabled={days <= 1}
            onClick={() => setDays(days - 1)}
          >
            <Minus />
          </Button>
          <Input
            key={days}
            id="autoSettleDays"
            className="w-14 appearance-none border-0 px-1 text-center tabular-nums shadow-none dark:bg-transparent [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            type="number"
            min={1}
            required
            defaultValue={days}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
            onBlur={({ currentTarget: input }) => {
              const value = input.valueAsNumber;
              if (!input.validity.valid || !Number.isSafeInteger(value)) {
                input.value = String(days);
              } else setDays(value);
            }}
          />
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="Increase days"
            onClick={() => setDays(days + 1)}
          >
            <Plus />
          </Button>
        </div>
      </Row>
      <Row
        id="reopenOnMentionsOnly"
        title="Reopen settled threads only on mentions"
        description="Only a mention of you or a group you belong to reopens a thread. Turn this off to reopen it on any reply."
      >
        <Checkbox
          id="reopenOnMentionsOnly"
          checked={settings.reopenOnMentionsOnly !== false}
          onCheckedChange={(checked) =>
            send({
              type: "preferences",
              preferences: { reopenOnMentionsOnly: checked === true },
            })
          }
        />
      </Row>
    </Card>
  );
}

const agentPermissions = [
  {
    id: "channelMcp",
    title: "Channel categories",
    description:
      "Let local agents list joined channels and create or rearrange Mattermost sidebar categories.",
  },
  {
    id: "statusMcp",
    title: "Profile status",
    description: "Let local agents change your availability and set or clear your custom status.",
  },
  {
    id: "reviewMcp",
    title: "GitLab reviews",
    description:
      "Let local agents manage review presets and prepare review requests from GitLab merge request links.",
  },
  {
    id: "spaceMcp",
    title: "Spaces and threads",
    description:
      "Let local agents create, edit and delete spaces, list, create and edit channel routing rules, list joined channels, read followed thread previews, and move, tag and settle threads.",
  },
] as const;

function AgentAccess() {
  const { send } = AppActor.useActorRef();
  const settings = AppActor.useSelector((s) => s.context.settings);
  const { mcpPath } = settings;
  return (
    <>
      <Card>
        {agentPermissions.map(({ id, title, description }) => (
          <Row key={id} id={id} title={title} description={description}>
            <Checkbox
              id={id}
              checked={!!settings[id]}
              onCheckedChange={(checked) =>
                send({ type: "preferences", preferences: { [id]: checked === true } })
              }
            />
          </Row>
        ))}
      </Card>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Any local process with access to this socket can use the enabled tools for the signed-in
        account. Keep Horse running and reconnect your agent after changing access.
      </p>
      {mcpPath && (
        <>
          <h3 className="font-medium">Connect a local agent</h3>
          <p className="text-sm">
            Run the command for your agent in Terminal, then start a new session.
          </p>
          {["codex", "claude"].map((cli) => (
            <code key={cli} className="select-text break-all rounded-lg bg-muted p-3 text-xs">
              {cli} mcp add horse -- /usr/bin/nc -U &apos;
              {mcpPath.replaceAll("'", "'\\''")}&apos;
            </code>
          ))}
          <p className="text-sm">For other stdio clients, use this configuration.</p>
          <pre className="select-text overflow-auto rounded-lg bg-muted p-3 text-xs">
            {JSON.stringify(
              {
                mcpServers: {
                  horse: { command: "/usr/bin/nc", args: ["-U", mcpPath] },
                },
              },
              null,
              2,
            )}
          </pre>
        </>
      )}
    </>
  );
}

const cookies = [
  {
    id: "token",
    title: "Token",
    description:
      "The MMAUTHTOKEN cookie of a signed-in browser session. Kept in the system keychain, as are the cookies below.",
  },
  {
    id: "session",
    title: "Gateway session",
    description: "The __Secure-ETC cookie, if a gateway guards the server.",
  },
  {
    id: "antibot",
    title: "Antibot pass",
    description: "The abt_data cookie, if a gateway guards the server.",
  },
] as const;

function Mattermost({
  signIn,
  manual,
  onToggle,
}: {
  signIn: SignIn;
  manual: boolean;
  onToggle: () => void;
}) {
  const { send } = AppActor.useActorRef();
  const settings = AppActor.useSelector((s) => s.context.settings);
  const busy = !!signIn.progress;
  const username = AppActor.useSelector(
    (s) => s.matches({ ready: "idle" }) && s.context.me?.username,
  );
  const error = AppActor.useSelector((s) => s.context.connectionError);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const field = (name: string) => String(form.get(name)).trim();
        if (!manual) {
          await signIn.start(field("server"));
          return;
        }
        signIn.clearError();
        send({
          type: "connect",
          connection: {
            server: field("server"),
            token: field("token"),
            session: field("session"),
            antibot: field("antibot"),
            userAgent: field("userAgent"),
          },
        });
      }}
    >
      <Card>
        <Row
          id="server"
          title="Server"
          description={
            username && settings.token && !error
              ? `Signed in as @${username} on ${settings.server}`
              : "The address you open Mattermost at."
          }
        >
          <Input
            id="server"
            name="server"
            type="url"
            required
            placeholder="https://chat.example.com"
            disabled={busy}
            defaultValue={signIn.server}
            className="h-8 w-full @lg:w-60"
          />
        </Row>
        {manual ? (
          <>
            {/* Keep saved credentials out of a form that can target another server. */}
            {cookies.map(({ id, title, description }) => (
              <Row key={id} id={id} title={title} description={description}>
                <Input
                  id={id}
                  name={id}
                  type="password"
                  required={id === "token"}
                  className="h-8 w-full @lg:w-60"
                />
              </Row>
            ))}
            <Row
              id="userAgent"
              title="User-Agent"
              description="Must match the browser the cookies came from. Leave empty for Chrome."
            >
              <Input
                id="userAgent"
                name="userAgent"
                placeholder={defaultUserAgent}
                className="h-8 w-full @lg:w-60"
              />
            </Row>
          </>
        ) : (
          <div className="text-xs leading-relaxed text-muted-foreground">
            Choose OpenID Connect (OIDC) or another sign-in method in the server window. Horse saves
            your session in the system keychain.
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              onToggle();
              signIn.clearError();
            }}
          >
            {manual ? "Use server sign-in" : "Use a token"}
          </Button>
          <p role="status" className="text-destructive flex-1 text-xs">
            {!busy && (signIn.error || error)}
          </p>
          <Button type="submit" disabled={busy}>
            {signIn.progress ?? (manual ? "Connect" : "Sign in")}
          </Button>
        </div>
      </Card>
    </form>
  );
}

function GitLab({ backend, savedServer }: { backend: Backend; savedServer: string }) {
  const { send } = AppActor.useActorRef();
  const [server, setServer] = useState(savedServer);
  const [token, setToken] = useState("");
  const [clear, setClear] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setError("");
    try {
      const settings = gitlabSettings(server, token, clear);
      setSaving(true);
      await backend.gitlab(settings);
      const address = settings.server;
      send({ type: "preferences", preferences: { gitlabServer: address } });
      setServer(address);
      setToken("");
      setClear(false);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save GitLab settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onChange={() => {
        setSaved(false);
        setError("");
      }}
    >
      <Card>
        <Row
          id="gitlabServer"
          title="GitLab server"
          description="Use HTTPS. Leave blank and save to remove the server and token."
        >
          <Input
            id="gitlabServer"
            type="url"
            placeholder="https://gitlab.com"
            className="h-8 w-full @lg:w-60"
            disabled={saving}
            value={server}
            onChange={(event) => {
              setServer(event.target.value);
              setToken("");
              setClear(false);
            }}
          />
        </Row>
        <Row
          id="gitlabToken"
          title="Access token (optional)"
          description="Leave blank to keep the saved token for this server. Changing servers removes it."
        >
          <Input
            id="gitlabToken"
            type="password"
            autoComplete="new-password"
            className="h-8 w-full @lg:w-60"
            disabled={saving || clear || !server.trim()}
            value={token}
            onChange={(event) => setToken(event.target.value)}
          />
        </Row>
        {savedServer && server === savedServer && (
          <Row
            id="clearGitlabToken"
            title="Remove saved token"
            description="Keep the server without a token."
          >
            <Checkbox
              id="clearGitlabToken"
              checked={clear}
              disabled={saving}
              onCheckedChange={(checked) => {
                setClear(checked === true);
                setToken("");
                setSaved(false);
                setError("");
              }}
            />
          </Row>
        )}
        <div className="flex items-center gap-2">
          <p role="status" className={cn("flex-1 text-xs", error && "text-destructive")}>
            {error || (saved && "Saved")}
          </p>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </Card>
    </form>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-5">{children}</div>;
}
