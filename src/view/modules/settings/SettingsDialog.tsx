import { Bell, Bug, Palette, Server, X } from "lucide-react";
import { useState, type ReactNode } from "react";

import { defaultUserAgent, type Theme } from "@domain/settings";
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
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "mattermost", label: "Mattermost", icon: Server },
  { id: "advanced", label: "Advanced", icon: Bug },
] as const;

export type SettingsSection = (typeof sections)[number]["id"];

export function SettingsDialog({
  signIn,
  section: sectionId,
  onSection,
}: {
  signIn: SignIn;
  /** The open section, or `null` when closed. */
  section: SettingsSection | null;
  onSection: (section: SettingsSection | null) => void;
}) {
  const [manual, setManual] = useState(false);
  const busy = !!signIn.progress;
  const settings = AppActor.useSelector((s) => s.context.settings);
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
        side="top"
        showCloseButton={false}
        aria-describedby={undefined}
        className="max-h-[85vh] flex-row gap-0 overflow-hidden rounded-b-xl"
      >
        <nav
          aria-label="Settings sections"
          className="bg-sidebar flex w-56 shrink-0 flex-col gap-1 overflow-y-auto border-r p-2 pt-10"
        >
          {sections.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              variant="ghost"
              aria-current={id === section.id}
              className={cn("justify-start", id === section.id && "bg-accent")}
              onClick={() => onSection(id)}
            >
              <Icon />
              {label}
            </Button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="electrobun-webkit-app-region-drag flex h-12 shrink-0 items-center border-b px-4">
            <SheetTitle className="text-sm font-normal">
              <span className="text-muted-foreground">Settings /</span> {section.label}
            </SheetTitle>
            <SheetClose asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="electrobun-webkit-app-region-no-drag ml-auto"
                aria-label="Close"
              >
                <X />
              </Button>
            </SheetClose>
          </header>
          <div className="flex-1 overflow-y-auto">
            <div className="mx-auto flex max-w-2xl flex-col gap-3 p-8">
              <h2 className="font-semibold">{section.label}</h2>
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
                </Card>
              ) : section.id === "notifications" ? (
                <Card>
                  <Row
                    id="sounds"
                    title="Message sounds"
                    description="Each sender has a distinct chime for direct messages, mentions and followed replies."
                  >
                    <Button variant="outline" size="sm" onClick={() => chime(crypto.randomUUID())}>
                      Preview
                    </Button>
                    <input
                      id="sounds"
                      type="checkbox"
                      checked={settings.sounds}
                      onChange={(event) =>
                        send({ type: "preferences", preferences: { sounds: event.target.checked } })
                      }
                      className="accent-primary size-4"
                    />
                  </Row>
                </Card>
              ) : section.id === "advanced" ? (
                <Card>
                  <Row
                    id="debug"
                    title="Debug logging"
                    description="Also log every request and server event, to find out what went wrong."
                  >
                    <input
                      id="debug"
                      type="checkbox"
                      checked={settings.debug}
                      onChange={(event) =>
                        send({ type: "preferences", preferences: { debug: event.target.checked } })
                      }
                      className="accent-primary size-4"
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
                        className="w-72"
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
                            className="w-72"
                          />
                        </Row>
                        <Row
                          id="session"
                          title="Gateway session"
                          description="The __Secure-ETC cookie, if a gateway guards the server."
                        >
                          <Input id="session" name="session" type="password" className="w-72" />
                        </Row>
                        <Row
                          id="antibot"
                          title="Antibot pass"
                          description="The abt_data cookie, if a gateway guards the server."
                        >
                          <Input id="antibot" name="antibot" type="password" className="w-72" />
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
                            className="w-72"
                          />
                        </Row>
                      </>
                    ) : (
                      <div className="p-4 text-sm text-muted-foreground">
                        Choose OpenID Connect (OIDC) or another sign-in method in the server window.
                        Horse saves your session in the system keychain.
                      </div>
                    )}
                    <div className="flex items-center gap-4 p-4">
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
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <div className="bg-card divide-y rounded-xl border">{children}</div>;
}

function Row({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 p-4">
      <div className="flex-1">
        <label htmlFor={id} className="text-sm font-medium">
          {title}
        </label>
        <p className="text-muted-foreground text-xs">{description}</p>
      </div>
      {children}
    </div>
  );
}
