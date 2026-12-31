import { readFileSync } from "node:fs";
import type { Message } from "@domain/thread";
import type { Backend } from "@view/backend";
import { mockBackend } from "../fixtures/mock";

export const now = Date.UTC(2027, 4, 12, 11, 42);
const minute = 60_000;
const svg = (markup: string) =>
  "data:image/svg+xml;base64," + Buffer.from(markup).toString("base64");
const cover = svg(readFileSync(import.meta.dir + "/sunrise.svg", "utf8"));

function portrait(background: string, skin: string, hair: string, style: string) {
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">
    <path fill="${background}" d="M0 0h64v64H0z"/>
    <path fill="${hair}" d="M10 33a22 24 0 1 1 44 0v21H10z"/>
    <ellipse cx="32" cy="68" rx="29" ry="18" fill="#fff5da"/>
    <rect x="26" y="38" width="12" height="18" rx="6" fill="${skin}"/>
    <rect x="15" y="15" width="34" height="34" rx="16" fill="${skin}"/>
    <path fill="${hair}" d="${style}"/>
    <path stroke="#30212e" stroke-width="3.2" stroke-linecap="round" d="M25 31v2m14-2v2"/>
    <path stroke="#572f31" stroke-width="2" fill="none" d="M28 39q4 4 8 0"/>
  </svg>`);
}

const team = {
  maya: portrait(
    "#ffc371",
    "#f6b389",
    "#292137",
    "M12 34Q36 29 39 12L22 13ZM37 10Q36 24 51 31L49 17Z",
  ),
  teo: portrait("#8cdacc", "#c88058", "#3d2926", "M12 27Q24 25 25 18Q38 26 51 24L45 12L19 10Z"),
  iris: portrait("#c2b2fd", "#ffd1a8", "#ad4027", "M12 27H31L33 19L35 27H52L47 13L20 10Z"),
  sam: portrait(
    "#98caf7",
    "#93533b",
    "#231c29",
    "M10 27Q2 13 15 12Q16 1 27 6Q35 0 41 8Q56 7 53 23L43 21L35 24L23 21Z",
  ),
};
function post(
  username: keyof typeof team,
  ago: number,
  text: string,
  extra?: Partial<Message>,
): Message {
  return {
    id: username + ago,
    username,
    user: username,
    avatar: team[username],
    at: now - ago * minute,
    text,
    ...extra,
  };
}

const threads = [
  {
    id: "cover",
    channel: "design",
    messages: [
      post("maya", 42, "Cover for offline maps", {
        id: "cover",
        files: [{ id: "sunrise", name: "Sunrise at the lake.svg", src: cover }],
        reactions: { heart: ["teo", "sam", "iris"], fire: ["sam"] },
      }),
      post("teo", 36, "Love that light. Is this Pine Ridge?"),
      post("iris", 18, "Can we use this on the download screen too?"),
      post("maya", 3, "Yes to both! I’ll export two sizes.", {
        reactions: { "+1": ["iris", "teo"] },
      }),
    ],
  },
  {
    id: "maps",
    channel: "mobile",
    messages: [
      post("teo", 38, "Offline maps are ready", { id: "maps" }),
      post(
        "sam",
        24,
        "We only keep tiles within 2 km of the trail now.\n\n```ts\nconst area = buffer(route, 2)\nawait tiles.download(area)\n```",
      ),
      post(
        "teo",
        17,
        "Pine Ridge went from 84 to **32 MB**, Lake Loop from 62 to **24 MB** and North Fork from 48 to **18 MB**.",
        { reactions: { rocket: ["maya", "sam"] } },
      ),
      post("iris", 9, "All three work in airplane mode."),
      post(
        "sam",
        4,
        "Ready for review. [Trim offline map tiles](https://gitlab.example/ridge/maps/-/merge_requests/142)",
      ),
    ],
  },
  {
    id: "release",
    channel: "releases",
    unread: true,
    messages: [
      post("iris", 82, "Friday’s beta checklist", { id: "release" }),
      post("teo", 14, "The new build is on TestFlight."),
    ],
  },
  {
    id: "trails",
    channel: "trail-data",
    unread: true,
    messages: [
      post("teo", 92, "Two new trails for the weekend", { id: "trails" }),
      post("sam", 19, "Added both GPX files."),
    ],
  },
  {
    id: "walk",
    channel: "field-notes",
    unread: true,
    messages: [
      post("iris", 63, "Who’s hiking Pine Ridge on Friday?", { id: "walk" }),
      post("teo", 21, "I’ll bring the test phones."),
    ],
  },
  {
    id: "beta",
    channel: "offline-beta",
    unread: true,
    messages: [
      post("sam", 78, "Offline map feedback is in", { id: "beta" }),
      post("maya", 35, "Everyone found the download button!"),
    ],
  },
];

function event(day: number, hour: number, title: string, duration = 60) {
  const start = Date.UTC(2027, 4, day, 0, hour * 60);
  const id = String(start);
  return {
    id,
    title,
    start,
    changeKey: id,
    end: start + duration * minute,
    meeting: { id, href: "https://meet.example/" + id },
  };
}
const week = [
  event(10, 10, "Sprint planning"),
  event(10, 14, "Map styles", 45),
  event(11, 11, "Trail partners"),
  event(11, 15, "iOS pairing"),
  event(12, 9, "Standup", 30),
  event(12, 12, "Offline maps"),
  event(12, 14.5, "Cover review", 45),
  event(13, 9.5, "User interviews", 90),
  event(13, 13, "Beta feedback", 45),
  event(14, 10, "Pine Ridge hike", 120),
  event(14, 15, "Team demo", 45),
];

export async function workspace(theme: "light" | "dark"): Promise<Omit<Backend, "subscribe">> {
  const backend = mockBackend(undefined, { threads: structuredClone(threads) });
  await backend.setPreferences({
    theme,
    hidden: ["recent-channels"],
    gitlabServer: "https://gitlab.example",
  });
  await backend.spaces({ type: "rename", id: "imbox", name: "Launch" });
  await Promise.all(
    threads.map((thread) => backend.place({ threadId: thread.id, space: "imbox", settled: false })),
  );
  return {
    ...backend,
    me: async () => ({ name: "Iris Kim", username: "iris", avatar: team.iris, status: "online" }),
    channels: async () => (await backend.channels()).slice(0, 1),
    mentionPeople: async (handles) =>
      Object.entries(team)
        .filter(([name]) => handles.includes(name))
        .map(([username, avatar]) => ({ username, name: username, avatar })),
    calendarDetails: async () => ({
      organizer: { name: "Teo Costa", username: "teo" },
      attendees: [
        { name: "Iris Kim", username: "iris", self: true, response: "accepted" },
        { name: "Maya Park", username: "maya", response: "accepted" },
        { name: "Sam Reed", username: "sam", response: "tentative" },
      ],
      response: "accepted",
      description: "Discuss the [field test results](https://mock.example.com/team/threads/maps).",
    }),
    calendarEvents: async ({ start, end }) =>
      week.filter((item) => item.start < end && item.end > start),
    previewMR: async (href) => ({
      ...(await backend.previewMR(href)),
      title: "Limit offline tiles to the trail corridor",
      state: "opened",
      approvalSha: "abc",
    }),
    ask: async () => ({
      answer:
        "The three packs now take **74 MB** instead of **194 MB**. That’s **62% less** space. Pine Ridge alone saves 52 MB.",
      visuals: [
        {
          title: "Offline map size",
          height: 232,
          html: `
        <style>
        body {margin:16px;color:light-dark(#27272a,#f4f4f5);font:13px system-ui}
        header,section,div{display:flex;align-items:center;gap:8px}
        header{justify-content:end;margin-bottom:16px}
        section{margin:16px 0}span{width:78px}article{flex:1}div{font-size:11px}
        i{height:10px;display:block;border-radius:3px;background:#969ead}
        b{background:light-dark(#07977d,#46d3b1);height:10px;border-radius:3px;display:block}
        header i,header b{width:10px}
        </style>
        <header><i></i>Before <b></b>After · MB</header>
        ${[
          ["Pine Ridge", 84, 32],
          ["Lake Loop", 62, 24],
          ["North Fork", 48, 18],
        ]
          .map(
            ([name, before, after]) => `
          <section title="${Number(before) - Number(after)} MB saved"><span>${name}</span><article><div><i style="width:${before}%"></i>${before}</div>
          <div><b style="width:${after}%"></b>${after}</div></article></section>`,
          )
          .join("")}
      `,
        },
      ],
    }),
  };
}
