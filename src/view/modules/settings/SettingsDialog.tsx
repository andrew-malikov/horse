import { Bug, Palette, Server, X } from "lucide-react";
import { useState, type ReactNode } from "react";

import { defaultUserAgent, type Theme } from "@domain/settings";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@view/components/ui/dialog";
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
  { id: "mattermost", label: "Mattermost", icon: Server },
  { id: "advanced", label: "Advanced", icon: Bug },
] as const;

export type SettingsSection = (typeof sections)[number]["id"];

export function SettingsDialog({
  signIn,
  section: sectionId,
  onSection,
}: {
  signIn: Backend["signIn"];
  /** The open section, or `null` when closed. */
  section: SettingsSection | null;
  onSection: (section: SettingsSection | null) => void;
}) {
  const [manual, setManual] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState("");
  const settings = AppActor.useSelector((s) => s.context.settings);
  const username = AppActor.useSelector((s) => s.matches("ready") && s.context.me?.username);
  const connecting = AppActor.useSelector((s) => s.matches("connecting"));
  const error = AppActor.useSelector((s) => s.context.error);
  const { send } = AppActor.useActorRef();
  const section = sections.find((s) => s.id === sectionId) ?? sections[0];

  return (
    <Dialog open={sectionId !== null} onOpenChange={(open) => !open && onSection(null)}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="flex h-[calc(100%-4rem)] w-[calc(100%-4rem)] max-w-none gap-0 overflow-hidden p-0 sm:max-w-none"
      >
        <nav
          aria-label="Settings sections"
          className="bg-sidebar flex w-56 shrink-0 flex-col gap-1 border-r p-2"
        >
          {sections.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              variant="ghost"
              aria-current={id === sectionId}
              className={cn("justify-start", id === sectionId && "bg-accent")}
              onClick={() => onSection(id)}
            >
              <Icon />
              {label}
            </Button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-12 shrink-0 items-center border-b px-4">
            <DialogTitle className="text-sm font-normal">
              <span className="text-muted-foreground">Settings /</span> {section.label}
            </DialogTitle>
            <DialogClose asChild>
              <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Close">
                <X />
              </Button>
            </DialogClose>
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
                    setLoginError("");
                    if (!manual) {
                      setSigningIn(true);
                      try {
                        const connection = await signIn(field("server"));
                        if (connection) send({ type: "connect", connection });
                      } catch (cause) {
                        setLoginError(String(cause));
                      } finally {
                        setSigningIn(false);
                      }
                      return;
                    }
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
                        disabled={signingIn || connecting}
                        defaultValue={settings.server || "https://chatzone.o3t.ru"}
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
                        disabled={signingIn || connecting}
                        onClick={() => {
                          setManual(!manual);
                          setLoginError("");
                        }}
                      >
                        {manual ? "Use server sign-in" : "Use a token"}
                      </Button>
                      <p role="status" className="text-destructive flex-1 text-xs">
                        {!connecting && !signingIn && (loginError || error)}
                      </p>
                      <Button type="submit" disabled={connecting || signingIn}>
                        {signingIn
                          ? "Waiting for sign-in…"
                          : connecting
                            ? "Connecting…"
                            : manual
                              ? "Connect"
                              : "Sign in"}
                      </Button>
                    </div>
                  </Card>
                </form>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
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
