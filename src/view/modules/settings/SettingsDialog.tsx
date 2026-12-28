import { CodePreview, CodeTheme, useCodeThemes } from "../messages/CodeBlock";
import { Row } from "./Row";
import { Checkbox } from "@view/components/ui/checkbox";
import { Models } from "./Models";
import { Providers } from "./Providers";
import type { Backend } from "@view/backend";
import {
  SlidersHorizontal,
  Minus,
  Plus,
  Bot,
  Plug,
  Bell,
  MessagesSquare,
  Bug,
  Palette,
  Server,
  GitPullRequest,
  X,
} from "lucide-react";
import { useContext, useState, type ReactNode } from "react";

import { gitlabSettings } from "@domain/reviews";
import { defaultAutoSettleDays, defaultUserAgent, type Theme } from "@domain/settings";
import { chime } from "@view/chime";
import { AppActor } from "@view/app-machine";
import type { SignIn } from "./useSignIn";
import { Button } from "@view/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@view/components/ui/sheet";
import { Input } from "@view/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@view/components/ui/select";
import { cn } from "@view/lib/tw";

const sections = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "threads", label: "Threads", icon: MessagesSquare },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "mattermost", label: "Mattermost", icon: Server },
  { id: "gitlab", label: "GitLab", icon: GitPullRequest },
  { id: "providers", label: "Providers", icon: Bot },
  { id: "models", label: "Models", icon: SlidersHorizontal },
  { id: "mcp", label: "MCP", icon: Plug },
  { id: "advanced", label: "Advanced", icon: Bug },
] as const;

export type SettingsSection = (typeof sections)[number]["id"];

export function SettingsDialog({
  backend,
  signIn,
  section: sectionId,
  onSection,
}: {
  backend: Backend;
  signIn: SignIn;
  /** The open section, or `null` when closed. */
  section: SettingsSection | null;
  onSection: (section: SettingsSection | null) => void;
}) {
  const [manual, setManual] = useState(false);
  const busy = !!signIn.progress;
  const selectedTheme = useContext(CodeTheme);
  const themes = useCodeThemes(sectionId === "appearance");
  const settings = AppActor.useSelector((s) => s.context.settings);
  const days = settings.autoSettleDays ?? defaultAutoSettleDays;
  function setDays(value: number) {
    if (value !== days && value >= 1 && Number.isSafeInteger(value))
      send({ type: "preferences", preferences: { autoSettleDays: value } });
  }
  const username = AppActor.useSelector(
    (s) => s.matches({ ready: "idle" }) && s.context.me?.username,
  );
  const error = AppActor.useSelector((s) => s.context.connectionError);
  const { send } = AppActor.useActorRef();
  const [closingSection, setClosingSection] = useState<(typeof sections)[number]>(sections[0]);
  const section = sections.find((s) => s.id === sectionId) ?? closingSection;

  return (
    <Sheet
      open={sectionId !== null}
      onOpenChange={(open) => {
        if (open) return;
        setClosingSection(section);
        onSection(null);
      }}
    >
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        className="mx-auto h-[80vh] max-w-4xl flex-row gap-0 overflow-hidden rounded-t-xl border-x"
      >
        <nav
          aria-label="Settings sections"
          className="bg-sidebar flex w-14 sm:w-48 shrink-0 flex-col gap-1 overflow-y-auto border-r p-2"
        >
          {sections.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              variant="ghost"
              aria-current={id === section.id}
              title={label}
              className={cn("px-0 sm:justify-start sm:px-3", id === section.id && "bg-accent")}
              onClick={() => onSection(id)}
            >
              <Icon />
              <span className="sr-only sm:not-sr-only">{label}</span>
            </Button>
          ))}
        </nav>
        <SheetTitle className="sr-only">Settings / {section.label}</SheetTitle>
        <div key={section.id} className="@container min-w-0 flex-1 overflow-y-auto px-4 sm:px-6">
          <div className="flex flex-col gap-4 pt-3 pb-8">
            {section.id === "appearance" ? (
              <Card>
                <Row id="theme" title="Theme" description="How Horse looks on this device.">
                  <Select
                    value={settings.theme}
                    onValueChange={(theme) =>
                      send({ type: "preferences", preferences: { theme: theme as Theme } })
                    }
                  >
                    <SelectTrigger id="theme" className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="system">System</SelectItem>
                      <SelectItem value="light">Light</SelectItem>
                      <SelectItem value="dark">Dark</SelectItem>
                    </SelectContent>
                  </Select>
                </Row>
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
                    <SelectTrigger id="codeTheme" className="w-40">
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
            ) : section.id === "threads" ? (
              <Card>
                <Row
                  id="autoSettleDays"
                  title="Auto-settle after (days)"
                  description="Days of inactivity before a thread settles. Use the timer in the sidebar to turn auto-settling on or off."
                >
                  <div className="flex items-center rounded-md border border-input bg-input/30">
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
            ) : section.id === "notifications" ? (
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
                  <Button variant="outline" size="sm" onClick={() => chime(crypto.randomUUID())}>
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
            ) : section.id === "gitlab" ? (
              <GitLab backend={backend} savedServer={settings.gitlabServer ?? ""} />
            ) : section.id === "providers" ? (
              <Providers backend={backend} />
            ) : section.id === "models" ? (
              <Models configure={() => onSection("providers")} />
            ) : section.id === "mcp" ? (
              <>
                <Card>
                  <Row
                    id="channelMcp"
                    title="Channel categories"
                    description="Let local agents list joined channels and create or rearrange Mattermost sidebar categories."
                  >
                    <Checkbox
                      id="channelMcp"
                      checked={!!settings.channelMcp}
                      onCheckedChange={(checked) =>
                        send({
                          type: "preferences",
                          preferences: { channelMcp: checked === true },
                        })
                      }
                    />
                  </Row>
                  <Row
                    id="statusMcp"
                    title="Profile status"
                    description="Let local agents change your availability and set or clear your custom status."
                  >
                    <Checkbox
                      id="statusMcp"
                      checked={!!settings.statusMcp}
                      onCheckedChange={(checked) =>
                        send({ type: "preferences", preferences: { statusMcp: checked === true } })
                      }
                    />
                  </Row>
                  <Row
                    id="reviewMcp"
                    title="GitLab reviews"
                    description="Let local agents manage review presets and prepare review requests from GitLab merge request links."
                  >
                    <Checkbox
                      id="reviewMcp"
                      checked={!!settings.reviewMcp}
                      onCheckedChange={(checked) =>
                        send({ type: "preferences", preferences: { reviewMcp: checked === true } })
                      }
                    />
                  </Row>
                  <Row
                    id="spaceMcp"
                    title="Spaces and threads"
                    description="Let local agents create, edit and delete spaces, list, create and edit channel routing rules, list joined channels, read followed thread previews, and move, tag and settle threads."
                  >
                    <Checkbox
                      id="spaceMcp"
                      checked={!!settings.spaceMcp}
                      onCheckedChange={(checked) =>
                        send({ type: "preferences", preferences: { spaceMcp: checked === true } })
                      }
                    />
                  </Row>
                </Card>
                <p className="text-sm text-muted-foreground">
                  Any local process with access to this socket can use the enabled tools for the
                  signed-in account. Keep Horse running and reconnect your agent after changing
                  access.
                </p>
                {settings.mcpPath && (
                  <>
                    <h3 className="font-medium">Connect a local agent</h3>
                    <p className="text-sm">
                      Run the command for your agent in Terminal, then start a new session.
                    </p>
                    {["codex", "claude"].map((cli) => (
                      <code
                        key={cli}
                        className="select-text break-all rounded-lg bg-muted p-3 text-xs"
                      >
                        {cli} mcp add horse -- /usr/bin/nc -U &apos;
                        {settings.mcpPath?.replaceAll("'", "'\\''")}&apos;
                      </code>
                    ))}
                    <p className="text-sm">For other stdio clients, use this configuration.</p>
                    <pre className="select-text overflow-auto rounded-lg bg-muted p-3 text-xs">
                      {JSON.stringify(
                        {
                          mcpServers: {
                            horse: { command: "/usr/bin/nc", args: ["-U", settings.mcpPath] },
                          },
                        },
                        null,
                        2,
                      )}
                    </pre>
                  </>
                )}
              </>
            ) : section.id === "advanced" ? (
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
            ) : (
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
                      <Row
                        id="token"
                        title="Token"
                        description="The MMAUTHTOKEN cookie of a signed-in browser session. Kept in the system keychain, as are the cookies below."
                      >
                        <Input
                          id="token"
                          name="token"
                          type="password"
                          required
                          className="h-8 w-full @lg:w-60"
                        />
                      </Row>
                      <Row
                        id="session"
                        title="Gateway session"
                        description="The __Secure-ETC cookie, if a gateway guards the server."
                      >
                        <Input
                          id="session"
                          name="session"
                          type="password"
                          className="h-8 w-full @lg:w-60"
                        />
                      </Row>
                      <Row
                        id="antibot"
                        title="Antibot pass"
                        description="The abt_data cookie, if a gateway guards the server."
                      >
                        <Input
                          id="antibot"
                          name="antibot"
                          type="password"
                          className="h-8 w-full @lg:w-60"
                        />
                      </Row>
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
                    <div className="py-4 text-sm text-muted-foreground">
                      Choose OpenID Connect (OIDC) or another sign-in method in the server window.
                      Horse saves your session in the system keychain.
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 py-4">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setManual(!manual);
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
            )}
          </div>
        </div>
        <SheetClose asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="mt-3 mr-2 text-muted-foreground"
            aria-label="Close"
          >
            <X />
          </Button>
        </SheetClose>
      </SheetContent>
    </Sheet>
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
        <div className="flex items-center gap-2 py-4">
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
  return <div className="divide-y divide-border/60">{children}</div>;
}
