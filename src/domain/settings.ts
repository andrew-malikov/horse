export type Provider = "codex" | "claude";
export type ModelChoice = {
  readonly provider: Provider;
  readonly model: string;
  readonly effort: string;
};

export type RoutingOptions = {
  models: { value: string; name: string }[];
  efforts: { value: string; name: string }[];
};

export type Theme = "system" | "light" | "dark";

/** Chrome's User-Agent on a Mac; a gateway may only accept the one of the browser its cookies came from. */
export const defaultUserAgent =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

/** Where Horse reads threads from, with the cookies of a signed-in browser session. */
export type Connection = {
  readonly server: string;
  /** The `MMAUTHTOKEN` cookie: the Mattermost login. */
  readonly token: string;
  /** The `__Secure-ETC` and `abt_data` cookies a gateway in front of the server may ask for. */
  readonly session: string;
  readonly antibot: string;
  /** Empty for {@link defaultUserAgent}. */
  readonly userAgent: string;
};

/** Horse can only reach Mattermost with both. */
export const isConfigured = ({ server, token }: Connection) => server !== "" && token !== "";

export function isChatZone(server: string) {
  const url = URL.parse(server);
  return (
    url?.protocol === "https:" &&
    ["chatzone.o3t.ru", "chatzone.o3.ru", "chatzone.o3team.ru"].includes(url.host)
  );
}

export const defaultAutoSettleDays = 30;

export function settleInterval(days = defaultAutoSettleDays) {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/** Choices that apply as soon as they change. */
export type Preferences = {
  readonly reopenOnMentionsOnly?: boolean;
  readonly autoSettle?: boolean;
  readonly autoSettleDays?: number;
  readonly statusMcp?: boolean;
  readonly spaceMcp?: boolean;
  readonly reviewMcp?: boolean;
  readonly gitlabServer?: string;
  readonly channelMcp?: boolean;
  readonly aiRouting?: boolean;
  readonly aiProvider?: Provider;
  readonly disabledProviders?: readonly Provider[];
  readonly titleModel?: ModelChoice | "chat" | "off";
  readonly codexPath?: string;
  readonly codexHome?: string;
  readonly aiEfforts?: Partial<Record<Provider, string>>;
  readonly aiModels?: Partial<Record<Provider, string>>;
  /** Private chat choices are independent of automatic routing. */
  readonly chatDefaults?: {
    provider: Provider;
    choices: Partial<Record<Provider, { model: string; effort: string }>>;
  };
  readonly theme: Theme;
  readonly codeTheme?: string;
  readonly notificationsMuted: boolean;
  readonly sounds: boolean;
  readonly debug: boolean;
  /** Ids of the spaces whose threads the list hides. */
  readonly collapsed: readonly string[];
  /** Names of collapsed channel categories. */
  readonly collapsedChannelCategories: readonly string[];
  readonly unmutedChannelsOnly: boolean;
  /** Local order of channels within categories. */
  readonly channelOrder: readonly { name: string; ids: readonly string[] }[];
  /** Ids of the spaces the list leaves out; never the guest space. */
  readonly hidden: readonly string[];
  /** Spaces showing settled threads instead of open ones. */
  readonly settledSpaces: readonly string[];
  /** Leaves out the spaces with no threads in the shown list. */
  readonly hideEmpty: boolean;
  readonly showRecentPeople: boolean;
};

export type Settings = Connection &
  Preferences & {
    readonly mcpPath?: string;
    readonly adapters?: { codex: boolean; claude: boolean };
  };

export const hasProvider = (settings: Settings, provider = settings.aiProvider ?? "codex") =>
  !!settings.adapters?.[provider] && !settings.disabledProviders?.includes(provider);
