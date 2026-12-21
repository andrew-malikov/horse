import { expect, type Locator, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

import { meetingFixture } from "./meeting-fixture";
import { mockBackend } from "@bun/mock";
import type { Backend } from "@view/backend";

const { Given, When, Then } = createBdd();

async function expectPaneWidth(row: Locator) {
  const [left, right] = await row.evaluate((element) => {
    const pane = element.closest("section")!.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();
    return [bounds.left - pane.left, pane.right - bounds.right];
  });
  expect(left).toBeCloseTo(0);
  expect(right).toBeCloseTo(0);
}

const open = async (page: Page, backend: Omit<Backend, "subscribe">) => {
  await Promise.all(
    Object.entries(backend).map(([name, call]) =>
      page.exposeFunction(`horse${name[0]!.toUpperCase()}${name.slice(1)}`, call),
    ),
  );
  await page.goto("/");
};

Given("the app is open", ({ page }) => open(page, mockBackend()));

const meetingId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const meetingUrl = `https://chatzone.o3t.ru/meet/${meetingId}`;
const pastedMeetingUrl =
  "https://chatzone.o3t.ru/meet/ffffffff-aaaa-4bbb-8ccc-dddddddddddd?from=chat";
const pendingMeetings = (page: Page) => page.getByRole("list", { name: "Pending meetings" });
const meetingRow = (page: Page, title: string) =>
  pendingMeetings(page).getByRole("listitem").filter({ hasText: title });
const currentMeeting = (page: Page) => page.getByRole("region", { name: "Current meeting" });
const callActions = (page: Page) => page.getByRole("group", { name: "Call actions" });
const meetSidebar = (page: Page) => page.getByRole("region", { name: "Meeting controls" });
const meetingPage = (page: Page) => page.getByRole("region", { name: "Meeting", exact: true });

Given("the conversation has a MeetZone post and a pasted meeting link", ({ page }) =>
  openMeetings(page),
);

Given("MeetZone closes the room before joining", ({ page }) => openMeetings(page, "closed"));
Given("MeetZone signaling fails before joining", ({ page }) => openMeetings(page, "signaling"));
Given("MeetZone refuses the pasted meeting once", ({ page }) => openMeetings(page, "refused"));
Given("the conference stalls", async ({ page }) => {
  await page.clock.install();
  await openMeetings(page, "unavailable");
});

async function openMeetings(
  page: Page,
  failure?: "closed" | "signaling" | "unavailable" | "refused",
) {
  const backend = mockBackend();
  let pastedAttempts = 0;
  await page
    .context()
    .route("https://chatzone.o3t.ru/**", (route) => route.fulfill({ body: "Meeting fixture" }));
  await meetingFixture(page, failure);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    media.enumerateDevices = async () =>
      [
        { kind: "audioinput", deviceId: "mic", label: "Desk mic" },
        { kind: "audiooutput", deviceId: "headphones", label: "Headphones" },
        { kind: "videoinput", deviceId: "webcam", label: "Webcam" },
      ] as MediaDeviceInfo[];
    Object.defineProperty(media, "getUserMedia", {
      writable: true,
      value: async () => {
        const stream = document.createElement("canvas").captureStream(1);
        const track = stream.getVideoTracks()[0]!;
        const stop = track.stop.bind(track);
        track.stop = () => {
          stop();
          document.documentElement.dataset.previewTrack = track.readyState;
        };
        document.documentElement.dataset.previewTrack = track.readyState;
        return stream;
      },
    });
  });
  await open(page, {
    ...backend,
    users: async (term) =>
      (await backend.users(term)).map(({ name, username, avatar }) => ({
        name,
        username,
        avatar,
        id: username,
      })),
    meetingAction: async (action) => {
      if (action.type === "invite" && (action.userId !== "alice" || action.href !== meetingUrl))
        throw new Error("Unexpected invitation");
      return {};
    },
    meetingRoom: async (href) => {
      if (failure === "refused" && href === pastedMeetingUrl && ++pastedAttempts === 1)
        throw new Error("This meeting is unavailable.");
      return backend.meetingRoom(href);
    },
    messages: async (params) => {
      const result = await backend.messages(params);
      const message = result.messages[0];
      if (!message) return result;
      return {
        ...result,
        messages: [
          ...result.messages,
          { ...message, id: "pasted-meeting", text: `[Pasted meeting](${pastedMeetingUrl})` },
          {
            ...message,
            id: "meeting-post",
            text: "",
            meeting: { href: meetingUrl, id: meetingId, title: "Release planning" },
          },
        ],
      };
    },
  });
}

Then("I can see the meeting connection info", async ({ page }) => {
  const button = page.getByRole("button", { name: "Connection info" });
  const status = page.locator("main > header").getByRole("status");
  await expect(button).toBeVisible();
  const buttonBounds = (await button.boundingBox())!;
  const statusBounds = (await status.boundingBox())!;
  expect(buttonBounds.x - (statusBounds.x + statusBounds.width)).toBeGreaterThan(0);
  await button.click();
  const info = page.getByRole("dialog", { name: "Connection info" });
  await expect(info.getByText("95%")).toBeVisible();
  await expect(info.getByText("24 ms")).toBeVisible();
  await expect(info.getByText("0%", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(info).toBeHidden();
});

When("I copy the pasted meeting link", async ({ page }) => {
  const message = page.locator('[data-message-id="pasted-meeting"]');
  await expect(message.getByRole("link", { name: "Pasted meeting" })).toHaveAttribute(
    "href",
    pastedMeetingUrl,
  );
  await message.getByRole("button", { name: "Copy meeting link" }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(pastedMeetingUrl);
});

When("I prepare to join {string}", async ({ page }, title: string) => {
  const link = page.getByRole("link", { name: title, exact: true });
  const pages = page.context().pages();
  const frames = page.locator('[role="group"][aria-label="Meeting video"]');
  const frameCount = await frames.count();
  await link.click();
  const meeting = meetingRow(page, title);
  await expect(meeting).toBeVisible();
  await expect(frames).toHaveCount(frameCount);
  expect(page.context().pages()).toEqual(pages);
});

When("I dismiss the pending meeting {string}", async ({ page }, title: string) => {
  const row = meetingRow(page, title);
  await row.getByRole("button", { name: "Dismiss meeting" }).click();
  await expect(row).toBeHidden();
});

Then("the meeting {string} shows {string} and {string}", async ({ page }, title, channel, root) => {
  await expect(meetingRow(page, title)).toContainText(`${channel} · ${root}`);
});

When("I open the meeting {string} in the browser", async ({ page }, title: string) => {
  const row = meetingRow(page, title);
  const header = row.getByRole("button", { name: /^Prepare to join/ });
  const link = page.getByRole("link", { name: title, exact: true });
  await expect(row.getByRole("region", { name: "Prepare to join" })).toBeHidden();
  const before = await link.boundingBox();
  await header.click();
  await expect(row.getByText("Camera is off")).toBeVisible();
  expect(await link.boundingBox()).toEqual(before);
  const popupPromise = page.waitForEvent("popup");
  await row
    .getByRole("group", { name: "Video preview" })
    .getByRole("link", { name: "Open in browser" })
    .click();
  const popup = await popupPromise;
  await expect(popup).toHaveURL(meetingUrl);
  await expect(popup.getByText("Meeting fixture")).toBeVisible();
  await popup.close();
  await header.click();
  await expect(row.getByText("Camera is off")).toBeHidden();
  await expect(page.locator('[role="group"][aria-label="Meeting video"]')).toHaveCount(0);
});

Then("I can scroll horizontally between pending meetings", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  const row = pendingMeetings(page);
  const cards = row.getByRole("listitem");
  await expect(
    cards.getByRole("button", { name: /^Prepare to join/, expanded: false }),
  ).toHaveCount(2);
  await expectPaneWidth(row);
  const [bounds, first, second] = await Promise.all([
    row.boundingBox(),
    cards.first().boundingBox(),
    cards.last().boundingBox(),
  ]);
  if (!bounds || !first || !second) throw new Error("Expected a row with two pending meetings");
  expect(first.x - bounds.x).toBeCloseTo(20);
  expect(second.y).toBe(first.y);
  expect(second.x).toBeGreaterThan(first.x);
  const scrollLeft = () => row.evaluate((element) => element.scrollLeft);
  await row.press("ArrowRight");
  await expect.poll(scrollLeft).toBeGreaterThan(0);
  await row.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  const last = await cards.last().boundingBox();
  if (!last) throw new Error("Expected the last pending meeting");
  expect(bounds.x + bounds.width - last.x - last.width).toBeCloseTo(20);
  await page.getByRole("link", { name: "Release planning", exact: true }).click();
  await expect.poll(scrollLeft).toBe(0);
});

Then("opening {string} keeps the meeting cards the same size", async ({ page }, title: string) => {
  await page.setViewportSize({ width: 980, height: 900 });
  const cards = pendingMeetings(page).getByRole("listitem");
  await expect(cards).toHaveCount(1);
  const before = await cards.first().boundingBox();
  await page.getByRole("link", { name: title, exact: true }).click();
  await expect(cards).toHaveCount(2);
  const after = await cards.first().boundingBox();
  if (!before || !after) throw new Error("Expected pending meeting cards before and after opening");
  expect(after.width).toBeCloseTo(before.width);
  expect(after.height).toBeCloseTo(before.height);
});

Then("I can preview and dismiss a meeting without connecting", async ({ page }) => {
  const rows = pendingMeetings(page).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  const meeting = rows.filter({ hasText: "Release planning" });
  const other = rows.filter({ hasText: "Pasted meeting" });
  const details = meeting.getByRole("region", { name: "Prepare to join" });
  const preview = details.getByRole("group", { name: "Video preview" });
  const connect = preview.getByRole("button", { name: "Connect" });
  await other.getByRole("button", { name: /^Prepare to join/ }).click();
  await meeting.getByRole("button", { name: /^Prepare to join/ }).click();
  const devices = details.getByRole("group", { name: "Meeting devices" });
  const [previewBounds, deviceBounds] = await Promise.all([
    preview.boundingBox(),
    devices.boundingBox(),
  ]);
  if (!previewBounds || !deviceBounds) throw new Error("Expected the preview and device group");
  expect(previewBounds.width / previewBounds.height).toBeCloseTo(16 / 9, 2);
  expect(deviceBounds.x).toBeCloseTo(previewBounds.x, 0);
  expect(deviceBounds.width).toBeCloseTo(previewBounds.width, 0);
  expect(deviceBounds.y).toBeCloseTo(previewBounds.y + previewBounds.height, 0);
  await Promise.all(
    ["Microphone", "Speaker", "Camera"].map((device) =>
      expect(devices.getByRole("combobox", { name: `${device} device` })).toBeVisible(),
    ),
  );
  await expect(connect).toBeEnabled();
  await meeting.getByRole("button", { name: "Copy meeting link" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(meetingUrl);
  await expect(page.locator("html")).not.toHaveAttribute("data-preview-track", /.+/);
  const camera = devices.getByRole("button", { name: "Camera", pressed: false });
  await expect(devices.getByRole("button", { name: "Microphone", pressed: false })).toBeVisible();
  await camera.click();
  await expect(details.getByLabel("Camera preview")).toBeVisible();
  await expect(devices.getByRole("button", { name: "Camera", pressed: true })).toBeVisible();
  await expect(other.getByText("Camera is off")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-preview-track", "live");
  await meeting.getByRole("button", { name: "Dismiss meeting" }).click();
  await expect(meeting).toBeHidden();
  await expect(page.locator("html")).toHaveAttribute("data-preview-track", "ended");
  await expect(other.getByText("Camera is off")).toBeVisible();
});

async function openSetup(page: Page, title: string) {
  const row = meetingRow(page, title);
  await expect(row).toBeVisible();
  const header = row.getByRole("button", { name: /^Prepare to join/, expanded: false });
  if (await header.isVisible()) await header.click();
  return row;
}

When("I connect to {string}", async ({ page }, title: string) => {
  const row = await openSetup(page, title);
  await row.getByRole("button", { name: "Connect" }).click();
});

Then("I can retry the camera preview after allowing access", async ({ page }) => {
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const capture = media.getUserMedia;
    media.getUserMedia = async () => {
      media.getUserMedia = capture;
      throw new DOMException("Blocked", "NotAllowedError");
    };
  });
  const row = await openSetup(page, "Release planning");
  const camera = row.getByRole("button", { name: "Camera", pressed: false });
  await camera.click();
  const guidance = row.getByText(/camera.*privacy settings/i);
  await expect(guidance).toBeVisible();
  await expect(row.getByRole("button", { name: "Connect" })).toBeEnabled();
  await camera.click();
  await expect(row.getByLabel("Camera preview")).toBeVisible();
  await expect(guidance).toBeHidden();
});

Given("my saved microphone is disconnected", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("horse.meeting.audioInput", "unplugged"));
});

Then("I can recover from the missing microphone by choosing the default", async ({ page }) => {
  const actions = callActions(page);
  const unmute = actions.getByRole("button", { name: "Unmute microphone" });
  await unmute.click();
  await expect(page.getByText("Selected microphone unavailable", { exact: false })).toBeVisible();
  await expect(unmute).toBeVisible();
  await actions.getByRole("button", { name: "Meeting devices" }).click();
  const devices = page.getByRole("group", { name: "Meeting devices" });
  await devices.getByLabel("Microphone device").selectOption("");
  await page.keyboard.press("Escape");
  await unmute.click();
  await expect(actions.getByRole("button", { name: "Mute microphone", exact: true })).toBeVisible();
});

When("I choose a microphone before joining and disable picture-in-picture", async ({ page }) => {
  const row = await openSetup(page, "Release planning");
  await row.getByLabel("Microphone device").selectOption("mic");
  await page.getByRole("button", { name: "Picture-in-picture", pressed: true }).click();
});

When("I adjust my devices during the call", async ({ page }) => {
  await callActions(page).getByRole("button", { name: "Meeting devices" }).click();
  const devices = page.getByRole("group", { name: "Meeting devices" });
  await expect(devices.getByLabel("Microphone device")).toHaveValue("mic");
  await devices.getByLabel("Speaker device").selectOption("headphones");
  await devices.getByLabel("Camera device").selectOption("webcam");
  await devices.getByRole("button", { name: "Microphone", pressed: false }).click();
  await devices.getByRole("button", { name: "Camera", pressed: false }).click();
  await devices.getByRole("button", { name: "Speaker", pressed: true }).click();
  await expect(page.locator("video[data-fixture-audio]")).toHaveJSProperty("volume", 0);
  await page.keyboard.press("Escape");
  await expect(
    callActions(page).getByRole("button", { name: "Mute microphone", exact: true }),
  ).toBeVisible();
  await expect(callActions(page).getByRole("button", { name: "Turn off camera" })).toBeVisible();
});

Then("my meeting preferences are restored after reloading", async ({ page }) => {
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Picture-in-picture", pressed: false }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Release planning", exact: true }).click();
  const row = await openSetup(page, "Release planning");
  await expect(row.getByLabel("Microphone device")).toHaveValue("mic");
  await expect(row.getByLabel("Speaker device")).toHaveValue("headphones");
  await expect(row.getByLabel("Camera device")).toHaveValue("webcam");
  await expect(row.getByRole("button", { name: "Camera", pressed: false })).toBeVisible();
});

When("the conference times out", async ({ page }) => {
  await expect(currentMeeting(page).getByRole("status")).toContainText("Waiting to join");
  await page.clock.fastForward(26000);
});

When("I connect with my camera on to {string}", async ({ page }, title: string) => {
  const row = await openSetup(page, title);
  await row.getByRole("button", { name: "Camera", exact: true }).click();
  await expect(row.getByLabel("Camera preview")).toBeVisible();
  await row.getByRole("button", { name: "Connect" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-preview-track", "ended");
  await expect(currentMeeting(page).getByRole("button", { name: "Turn off camera" })).toBeVisible();
  await expect(
    currentMeeting(page).getByRole("button", { name: "Unmute microphone" }),
  ).toBeVisible();
});

Then("the composer shows the collapsed meeting", async ({ page }) => {
  const suggestion = currentMeeting(page);
  await expect(suggestion.getByRole("status")).toHaveText("In meeting · 2 participants");
  await expect(suggestion.getByRole("list", { name: "Participants" })).toHaveCount(0);
  await expect(meetingPage(page)).toBeHidden();
});

Then("I can adjust the meeting volume while Alice speaks", async ({ page }) => {
  const row = currentMeeting(page);
  await expect(row.getByRole("slider", { name: "Meeting volume" })).toBeVisible();
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("fixture-speaker", { detail: "alice" })),
  );
  await expect(row.getByText("Alice Liddell speaking")).toBeVisible();
  await row.getByRole("slider", { name: "Meeting volume" }).fill("35");
  const audio = page.locator("video[data-fixture-audio]");
  await expect(audio).toHaveJSProperty("volume", 0.35);
  await row.getByRole("button", { name: "Mute meeting sound" }).click();
  await expect(audio).toHaveJSProperty("volume", 0);
  await row.getByRole("button", { name: "Restore meeting sound" }).click();
  await expect(audio).toHaveJSProperty("volume", 0.35);
});

Then("I can toggle my microphone and camera from the suggestion", async ({ page }) => {
  const row = currentMeeting(page);
  const toggle = async (enable: string, disable: string) => {
    const button = row.getByRole("button", { name: enable, exact: true });
    await button.click();
    await row.getByRole("button", { name: disable, exact: true }).click();
    await expect(button).toBeVisible();
  };
  await toggle("Unmute microphone", "Mute microphone");
  await toggle("Turn on camera", "Turn off camera");
});

When("I open the unread meeting chat", async ({ page }) => {
  await currentMeeting(page).getByRole("button", { name: "Meeting chat · 3 unread" }).click();
});

Then("the meeting chat opens with a browser link in the call controls", async ({ page }) => {
  await expect(meetingPage(page)).toBeVisible();
  await expect(meetSidebar(page).getByText("Hello 3")).toBeVisible();
  await expect(callActions(page).getByRole("link", { name: "Open in browser" })).toHaveAttribute(
    "href",
    meetingUrl,
  );
});

Then("I can use chat alongside the full meeting", async ({ page }) => {
  await expect(meetingPage(page)).toBeVisible();
  await expect(meetSidebar(page).getByText("Hello 3")).toBeVisible();
  await meetSidebar(page)
    .getByRole("textbox", { name: "Meeting message" })
    .fill("Same running call");
});

When("guests request to join the meeting", async ({ page }) => {
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-knock")));
});

Then("I can admit one guest and deny another", async ({ page }) => {
  const request = (name: string) => page.getByText(name + " wants to join Release planning");
  await expect(request("Amy")).toBeVisible();
  await expect(request("Ben")).toBeVisible();
  await expect(request("Cara")).toHaveCount(0);
  await page.getByRole("button", { name: "Admit", exact: true }).first().click();
  await expect(request("Amy")).toHaveCount(0);
  await page.getByRole("button", { name: "Deny", exact: true }).click();
  await expect(request("Ben")).toHaveCount(0);
});

Then("I can invite someone when the other participant leaves", async ({ page }) => {
  const stage = meetingPage(page);
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-alone")));
  await expect(stage.getByText("Invite someone to join you")).toBeVisible();
  await meetSidebar(page).getByRole("button", { name: "Participants", exact: true }).click();
  await meetSidebar(page).getByRole("button", { name: "Invite participants" }).click();
  await meetSidebar(page).getByRole("textbox", { name: "Find people to invite" }).fill("alice");
  await meetSidebar(page).getByRole("button", { name: "Invite", exact: true }).click();
  await expect(meetSidebar(page).getByRole("button", { name: "Sent", exact: true })).toBeVisible();
});
Then("I can create a breakout room", async ({ page }) => {
  const stage = meetingPage(page);
  await meetSidebar(page).getByRole("button", { name: "Create room" }).click();
  await meetSidebar(page).getByRole("textbox", { name: "Room name" }).fill("Design");
  await meetSidebar(page).getByRole("button", { name: "Create", exact: true }).click();
  await expect(meetSidebar(page).getByText("Design (0)")).toBeVisible();
  await callActions(page).getByRole("button", { name: "Unmute microphone" }).click();
  await callActions(page).getByRole("button", { name: "Turn on camera" }).click();
  await callActions(page).getByRole("button", { name: "Share screen" }).click();
  await expect(stage.getByText("You · Screen")).toBeVisible();
  await meetSidebar(page).getByRole("button", { name: "Join Design" }).click();
  await expect(meetSidebar(page).getByText("Design (1)")).toBeVisible();
  await expect(
    callActions(page).getByRole("button", { name: "Mute microphone", exact: true }),
  ).toBeEnabled();
  await expect(callActions(page).getByRole("button", { name: "Turn off camera" })).toBeEnabled();
  await expect(stage.getByText("You · Screen")).toBeHidden();
  await meetSidebar(page).getByRole("button", { name: "Join Main" }).click();
  await expect(meetSidebar(page).getByText("Main (2)")).toBeVisible();
});

Then("I can raise my hand, react and send a meeting message", async ({ page }) => {
  const stage = meetingPage(page);
  await callActions(page).getByRole("button", { name: "Raise hand" }).click();
  await callActions(page).getByRole("button", { name: "Lower hand" }).click();
  await callActions(page).getByRole("button", { name: "React", exact: true }).click();
  await page.getByRole("button", { name: "clap" }).click();
  await expect(stage.getByRole("status")).toContainText("👏");
  await page.keyboard.press("Escape");
  await expect(
    meetSidebar(page).getByRole("button", { name: "Meeting chat", pressed: true }),
  ).toBeVisible();
  await meetSidebar(page).getByRole("textbox", { name: "Meeting message" }).fill("Back in five");
  await meetSidebar(page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(meetSidebar(page).getByText("Back in five")).toBeVisible();
  await meetSidebar(page).getByRole("button", { name: "Meeting chat", pressed: true }).click();
});
Then(
  "the Meetings sidebar offers only {string} alongside the call",
  async ({ page }, name: string) => {
    const meetings = page.getByRole("region", { name: "Meetings", exact: true });
    const other = meetings.getByRole("region", { name: "Current meeting" });
    await expect(other).toHaveCount(1);
    await expect(other).toContainText(name);
    await expect(other.getByRole("button", { name: "Open meeting" })).toBeInViewport();
  },
);

Then("closing Horse disconnects both meetings", async ({ page }) => {
  const disconnected = await page.evaluate(async () => {
    const rooms: string[] = [];
    window.addEventListener("fixture-disconnect", (event) =>
      rooms.push((event as CustomEvent).detail),
    );
    await Promise.all([window.leaveMeetings(), window.leaveMeetings()]);
    return rooms.sort();
  });
  expect(disconnected).toEqual([meetingId, "ffffffff-aaaa-4bbb-8ccc-dddddddddddd"]);
});

Then("I get instructions when screen recording is blocked", async ({ page }) => {
  const stage = meetingPage(page);
  await page.evaluate(() => {
    const capture = navigator.mediaDevices.getDisplayMedia;
    navigator.mediaDevices.getDisplayMedia = async () => {
      navigator.mediaDevices.getDisplayMedia = capture;
      throw new DOMException("Screen recording blocked", "NotAllowedError");
    };
    const request = window.horseRequestScreenAccess;
    window.horseRequestScreenAccess = async () => {
      window.horseRequestScreenAccess = request;
      return false;
    };
  });
  await callActions(page).getByRole("button", { name: "Share screen" }).click();
  await expect(stage.getByText(/Check Horse.*Screen Recording/)).toBeVisible();
  await expect(stage.getByText("You · Screen")).toBeHidden();
  await stage.getByRole("button", { name: "Dismiss error" }).click();
});

Then("I can share and stop sharing my screen", async ({ page }) => {
  await page.evaluate(() => {
    window.horseRequestScreenAccess = async () => false;
  });
  const stage = meetingPage(page);
  await callActions(page).getByRole("button", { name: "Share screen" }).click();
  await expect(stage.getByText("You · Screen")).toBeVisible();
  const peerScreen = page.locator("body[data-peer-sees-screen]");
  await expect(peerScreen).toHaveCount(1);
  await callActions(page).getByRole("button", { name: "Stop sharing" }).click();
  await expect(peerScreen).toHaveCount(0);
  await expect(stage.getByText("You · Screen")).toBeHidden();

  await callActions(page).getByRole("button", { name: "Share screen" }).click();
  await expect(peerScreen).toHaveCount(1);
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-end-capture")));
  await expect(peerScreen).toHaveCount(0);
  await expect(stage.getByText("You · Screen")).toBeHidden();
});
Then(
  "I can focus on the speaker and shared screen with other videos in the sidebar",
  async ({ page }) => {
    const stage = meetingPage(page);
    const toggle = meetSidebar(page).getByRole("button", { name: "Focus mode" });
    const cards = meetSidebar(page).getByRole("complementary", { name: "Participant videos" });
    await toggle.click();
    await expect(stage.getByTitle("Alice Liddell", { exact: true })).toBeVisible();
    await expect(cards.getByTitle("You", { exact: true })).toBeVisible();
    await expect(stage.getByTitle("You", { exact: true })).toBeHidden();
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-speaker")));
    await expect(stage.getByTitle("Bob Smith", { exact: true })).toBeVisible();
    await cards.getByTitle("Alice Liddell", { exact: true }).click();
    await expect(stage.getByTitle("Alice Liddell", { exact: true })).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-share")));
    await expect(stage.getByTitle("Shared screen")).toBeVisible();
    await expect(cards.getByTitle("Alice Liddell", { exact: true })).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-stop-share")));
    await expect(stage.getByTitle("Alice Liddell", { exact: true })).toBeVisible();
    await stage.getByTitle("Alice Liddell", { exact: true }).click();
    await expect(stage.getByTitle("Bob Smith", { exact: true })).toBeVisible();
    await toggle.click();
    await expect(cards).toBeHidden();
    await expect(stage.getByTitle("You", { exact: true })).toBeVisible();
  },
);

Then("I can switch layouts and control recording and summaries", async ({ page }) => {
  const choose = async (name: string) => {
    await callActions(page).getByRole("button", { name: "Meeting options" }).click();
    await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
  };
  const stage = meetingPage(page);
  await stage.getByRole("button", { name: "Alice Liddell connection details" }).click();
  await expect(page.getByRole("dialog").getByText("48 ms")).toBeVisible();
  await page.keyboard.press("Escape");
  await meetSidebar(page).getByRole("button", { name: "Participants", exact: true }).click();
  await meetSidebar(page).getByRole("button", { name: "Adjust volume for Alice Liddell" }).click();
  const slider = page.getByRole("slider", { name: "Alice Liddell volume" });
  await slider.press("End");
  await slider.press("ArrowLeft");
  await page.keyboard.press("Escape");
  const audio = stage.locator("[data-fixture-audio]");
  await expect(audio).toHaveJSProperty("volume", 0.99);
  await meetSidebar(page).getByRole("button", { name: "Participants", pressed: true }).click();
  await stage.getByRole("button", { name: "Mute Alice Liddell for me", exact: true }).click();
  await expect(audio).toHaveJSProperty("volume", 0);
  await stage.getByRole("button", { name: "Unmute Alice Liddell for me" }).click();
  await expect(audio).toHaveJSProperty("volume", 0.99);
  await choose("Speaker view");
  await choose("Grid view");
  await choose("Meeting summary");
  await expect(meetingPage(page).getByText("Transcribing")).toBeVisible();
  await choose("Stop summary");
  await expect(meetingPage(page).getByText("Transcribing")).toBeHidden();
  await choose("Record meeting");
  await expect(meetingPage(page).getByText(/Recording/)).toBeVisible();
  await stage.getByRole("button", { name: "Stop recording" }).click();
  await expect(meetingPage(page).getByText(/Recording/)).toBeHidden();
});

When("I expand the meeting suggestion", async ({ page }) => {
  await currentMeeting(page).getByRole("button", { expanded: false }).click();
});

Then("the meeting suggestion lists {string}", async ({ page }, participant: string) => {
  await expect(currentMeeting(page).getByRole("list", { name: "Participants" })).toContainText(
    participant,
  );
});

When("I open the full meeting", async ({ page }) => {
  await currentMeeting(page).getByRole("button", { name: "Open meeting" }).click();
  await expect(meetingPage(page)).toBeVisible();
  await expect(page.locator("main > header").getByRole("status")).toHaveText("In meeting");
});

When("I pin the meeting {string}", async ({ page }, title: string) => {
  await currentMeeting(page)
    .filter({ hasText: title })
    .getByRole("button", { name: "Pin meeting" })
    .click();
});

Then("only {string} appears in picture-in-picture", async ({ page }, title: string) => {
  await expect(currentMeeting(page).filter({ hasText: title }).getByRole("status")).toContainText(
    "In meeting",
  );
  await expect(page.locator('[role="group"][aria-label="Meeting video"]:visible')).toHaveCount(0);
  const pip = await page.context().newPage();
  await pip.goto("/#pip");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("horse:pip", { detail: true })));
  try {
    await expect(pip.getByText("Alice Liddell")).toBeVisible();
    await expect(pip.locator("canvas")).toBeVisible();
    const row = currentMeeting(page).filter({ hasText: title });
    await pip.getByRole("button", { name: "Unmute microphone" }).click();
    await expect(row.getByRole("button", { name: "Mute microphone", exact: true })).toBeVisible();
    await expect(
      currentMeeting(page).getByRole("button", { name: "Mute microphone", exact: true }),
    ).toHaveCount(1);
    await pip.getByRole("button", { name: "Mute microphone", exact: true }).click();
    await pip.getByRole("button", { name: "Turn on camera" }).click();
    await expect(row.getByRole("button", { name: "Turn off camera" })).toBeVisible();
    await pip.getByRole("button", { name: "Turn off camera" }).click();
  } finally {
    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent("horse:pip", { detail: false })),
    );
    await expect(pip.getByText("Alice Liddell")).toBeHidden();
    await pip.close();
  }
});

Then("I can share and stop sharing from the floating camera preview", async ({ page }) => {
  await expect(callActions(page).getByRole("button", { name: "Share screen" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-alone")));
  const popup = page.waitForEvent("popup");
  await page.evaluate(() => {
    window.open("/#pip");
  });
  const pip = await popup;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("horse:pip", { detail: true })));
  await expect(pip.getByText("You", { exact: true })).toBeVisible();
  await pip.getByRole("button", { name: "Share screen" }).click();
  await expect(meetingPage(page).getByText("You · Screen")).toBeVisible();
  await expect
    .poll(() =>
      pip
        .locator("canvas")
        .evaluate(
          (el: HTMLCanvasElement) => el.getContext("2d")!.getImageData(100, 100, 1, 1).data[1],
        ),
    )
    .toBeGreaterThan(150);
  await pip.getByRole("button", { name: "Stop sharing" }).click();
  await expect(meetingPage(page).getByText("You · Screen")).toBeHidden();
  await page.evaluate(() => {
    const capture = navigator.mediaDevices.getDisplayMedia;
    navigator.mediaDevices.getDisplayMedia = async () => {
      navigator.mediaDevices.getDisplayMedia = capture;
      throw new DOMException("Activation required", "InvalidStateError");
    };
  });
  await pip.getByRole("button", { name: "Share screen" }).click();
  await page.getByRole("button", { name: "Choose screen" }).click();
  await expect(meetingPage(page).getByText("You · Screen")).toBeVisible();
  await pip.getByRole("button", { name: "Turn off camera" }).click();
  await expect(pip.locator("canvas")).toBeHidden();
  await Promise.all([
    pip.waitForEvent("close"),
    pip.getByRole("button", { name: "Close picture-in-picture" }).click(),
  ]);
  await expect(callActions(page).getByRole("button", { name: "Stop sharing" })).toBeVisible();
  const disabled = page.getByRole("button", { name: "Picture-in-picture", pressed: false });
  await expect(disabled).toBeVisible();
  await page.reload();
  await expect(disabled).toBeVisible();
});

Then(
  "the floating meeting shows a shared screen, chat and reactions before returning to the speaker",
  async ({ page }) => {
    const popup = page.waitForEvent("popup");
    await page.evaluate(() => {
      window.open("/#pip");
    });
    const pip = await popup;
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("horse:pip", { detail: true })));
    await expect(pip.locator("canvas")).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-speaker")));
    await expect(pip.getByText("Bob Smith")).toBeVisible();
    await expect(pip.getByText("BS", { exact: true })).toBeVisible();
    await pip.setViewportSize({ width: 288, height: 162 });
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-share")));
    await expect(pip.getByText("Alice Liddell · Screen")).toBeVisible();
    await expect
      .poll(() =>
        pip.locator("canvas").evaluate((el: HTMLCanvasElement) => {
          const context = el.getContext("2d")!;
          return [10, 144].map((x) => context.getImageData(x, 80, 1, 1).data[2]);
        }),
      )
      .toEqual([0, 255]);
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-comment")));
    await expect(pip.getByText("Alice Liddell See the chart")).toBeVisible();
    await expect(pip.getByText("Alice Liddell 👏")).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-stop-share")));
    await expect(pip.getByText("Bob Smith")).toBeVisible();
    await expect(pip.locator("canvas")).toBeHidden();
    await expect(pip.getByText("Alice Liddell 👏")).toBeHidden();
    await expect(pip.getByText("Alice Liddell See the chart")).toBeHidden({ timeout: 7000 });
    const toggle = page.getByRole("button", { name: "Picture-in-picture", exact: true });
    await toggle.click();
    await expect(pip.getByText("Bob Smith")).toBeHidden();
    await toggle.click();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("horse:pip", { detail: true })));
    await expect(pip.getByText("Bob Smith")).toBeVisible();
    await pip.getByRole("button", { name: "Back to Horse" }).click();
    await expect(pip.getByText("Bob Smith")).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("horse:pip", { detail: true })));
    await expect(pip.getByText("Bob Smith")).toBeVisible();
    await pip.close();
  },
);

When("I open the full meeting {string}", async ({ page }, title: string) => {
  await currentMeeting(page)
    .filter({ hasText: title })
    .getByRole("button", { name: "Open meeting" })
    .click();
  await expect(meetingPage(page)).toBeVisible();
  await expect(page.locator("main > header")).toContainText(title);
  await expect(page.locator("main > header").getByRole("status")).toHaveText("In meeting");
});

Then("I am in both {string} and {string}", async ({ page }, first: string, second: string) => {
  await Promise.all(
    [first, second].map((title) =>
      expect(currentMeeting(page).filter({ hasText: title }).getByRole("status")).toHaveText(
        "In meeting · 2 participants",
      ),
    ),
  );
  await expect(page.locator('[role="group"][aria-label="Meeting video"]')).toHaveCount(2);
});

Then("only {string} is still connected", async ({ page }, title: string) => {
  await expect(currentMeeting(page)).toHaveCount(1);
  await expect(currentMeeting(page)).toContainText(title);
  await expect(currentMeeting(page).getByRole("status")).toHaveText("In meeting · 2 participants");
  await expect(page.locator('[role="group"][aria-label="Meeting video"]')).toHaveCount(1);
});

When("I mark the full meeting as open", async ({ page }) => {
  await expect(
    meetSidebar(page).getByRole("button", { name: "Meeting chat", pressed: true }),
  ).toBeVisible();
  await meetSidebar(page)
    .getByRole("textbox", { name: "Meeting message" })
    .fill("Same running call");
});

Then("forward restores the same full meeting", async ({ page }) => {
  await page.getByRole("button", { name: "Go forward" }).click();
  await expect(meetingPage(page)).toBeVisible();
  await expectPreviousMeetingState(page);
});

Then("the full meeting still has its previous state", ({ page }) =>
  expectPreviousMeetingState(page),
);

async function expectPreviousMeetingState(page: Page) {
  await expect(meetSidebar(page).getByRole("textbox", { name: "Meeting message" })).toHaveText(
    "Same running call",
  );
}

When("I minimize the meeting", async ({ page }) => {
  await callActions(page).getByRole("button", { name: "Minimize meeting" }).click();
});

When("I hang up in the meeting", async ({ page }) => {
  await callActions(page).getByRole("button", { name: "Leave meeting" }).click();
});

Then("the meeting has ended in Horse", async ({ page }) => {
  await expect(currentMeeting(page)).toBeHidden();
  await expect(page.locator('[role="group"][aria-label="Meeting video"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Go forward" })).toBeDisabled();
});

Then("the meeting suggests retrying {string}", async ({ page }, message: string) => {
  await expect(currentMeeting(page).getByRole("alert")).toHaveText(message);
  await expect(
    currentMeeting(page).getByRole("button", { name: "Retry connection" }),
  ).toBeVisible();
  await expect(page.locator('[role="group"][aria-label="Meeting video"]')).toHaveCount(0);
});

Then("the composer shows a meeting connection failure", async ({ page }) => {
  await expect(currentMeeting(page).getByRole("status")).toHaveText("Connection failed", {
    timeout: 3000,
  });
});

const searchInput = (page: Page) => page.getByRole("combobox", { name: "Search Mattermost" });
const commandInput = (page: Page) => page.getByPlaceholder("Type a command…");

When("I press {string} in the command bar", ({ page }, key: string) =>
  commandInput(page).press(key),
);

When(
  "I replace {string} with {string} using Ctrl+A in the {word} bar",
  async ({ page }, original: string, replacement: string, bar: string) => {
    const input = bar === "search" ? searchInput(page) : commandInput(page);
    await input.fill(original);
    await input.press("Control+a");
    await page.keyboard.insertText(replacement);
    await expect(input).toHaveValue(replacement);
  },
);

Then(
  "the {string} command shows a shortcut containing {string}",
  async ({ page }, command: string, key: string) => {
    const option = page.getByRole("option", { name: command, exact: true });
    await expect(option.locator("kbd")).toContainText(key);
  },
);

const frequentThreads = (page: Page) =>
  page.getByRole("group", { name: "Most opened threads" }).getByRole("option");

Then(
  "the most opened threads show {string} before {string}",
  async ({ page }, first: string, second: string) => {
    await expect(frequentThreads(page)).toContainText([first, second]);
  },
);

When("I reopen the thread containing {string}", ({ page }, text: string) =>
  frequentThreads(page).filter({ hasText: text }).click(),
);

When("I type {string} in the command palette and press Tab", async ({ page }, query: string) => {
  await commandInput(page).fill(query);
  await commandInput(page).press("Tab");
});

Then("the search input contains {string}", async ({ page }, query: string) => {
  await expect(searchInput(page)).toBeFocused();
  await expect(searchInput(page)).toHaveValue(query);
});

When("I press {string} in the search input", ({ page }, key: string) =>
  searchInput(page).press(key),
);

When("I enter {string} in the search input", ({ page }, query: string) =>
  searchInput(page).fill(query),
);

const filterSuggestion = (page: Page, label: string, group: string) =>
  page.getByRole("group", { name: group }).getByRole("option").filter({ hasText: label });

Then(
  "I see the filter suggestion {string} under {string}",
  async ({ page }, label: string, group: string) => {
    await expect(filterSuggestion(page, label, group)).toBeVisible();
  },
);

When(
  "I choose the filter suggestion {string} under {string}",
  ({ page }, label: string, group: string) => filterSuggestion(page, label, group).click(),
);

Then("the search input contains a date after {string}", async ({ page }, prefix: string) => {
  await expect(searchInput(page)).toBeFocused();
  const input = await searchInput(page).inputValue();
  expect(input.startsWith(prefix)).toBe(true);
  expect(input.slice(prefix.length)).toMatch(/^\d{4}-\d{2}-\d{2} $/);
});

Then("the search groups are {string}", async ({ page }, groups: string) => {
  await expect(page.getByRole("listbox").getByRole("group")).toHaveCount(groups.split(", ").length);
  await expect(page.locator("[cmdk-group-heading]")).toHaveText(groups.split(", "));
});

Then(
  "{string} has a search avatar under {string}",
  async ({ page }, label: string, group: string) => {
    const result = page
      .getByRole("group", { name: group })
      .getByRole("option")
      .filter({ hasText: label });
    await expect(result.locator("[data-slot=avatar-image]")).toBeVisible();
  },
);

Then(
  "the search preview highlights {string} in {string}",
  async ({ page }, match: string, text: string) => {
    const result = page.getByRole("option").filter({ hasText: text });
    await expect(result.locator("mark").filter({ hasText: match }).first()).toBeVisible();
    await expect(result).not.toContainText("**");
  },
);

When(
  "I open the search result {string} under {string}",
  async ({ page }, result: string, group: string) => {
    const option = page
      .getByRole("group", { name: group })
      .getByRole("option")
      .filter({ hasText: result });
    await expect(option).toBeVisible();
    await option.click();
    await expect(page.getByRole("dialog", { name: "Search Mattermost" })).toBeHidden();
  },
);

Then("the conversation is titled {string}", async ({ page }, title: string) => {
  await expect(page.locator("main > header").getByText(title, { exact: true })).toBeVisible();
});

When("I refine a search while its first request is still running", async ({ page }) => {
  const requests: string[] = [];
  const first = Promise.withResolvers<void>();
  const backend = mockBackend();
  await open(page, {
    ...backend,
    search: async (query) => {
      requests.push(query);
      if (query === "agents") await first.promise;
      return backend.search(query);
    },
  });
  await expect(page.getByRole("button", { name: "Go back" })).toBeVisible();
  await page.clock.install();
  await page.keyboard.press("Shift");
  await page.keyboard.press("Shift");
  await commandInput(page).fill("agents");
  await commandInput(page).press("Tab");
  await expect.poll(() => requests).toEqual(["agents"]);
  await searchInput(page).fill("bo");
  await page.clock.runFor(300);
  await searchInput(page).fill("@bob");
  await page.clock.runFor(300);
  expect(requests).toEqual(["agents"]);
  await page.clock.runFor(550);
  await expect.poll(() => requests).toEqual(["agents", "@bob"]);
  await expect(page.getByRole("option", { name: /Bob Builder/ })).toBeVisible();
  first.resolve();
});

Then("I see the results for the refined search", async ({ page }) => {
  await expect(page.getByRole("option", { name: /Bob Builder/ })).toBeVisible();
  await expect(page.getByRole("option", { name: "agents" })).toHaveCount(0);
});

Then("Escape returns me to the original command text", async ({ page }) => {
  await searchInput(page).press("Escape");
  await expect(commandInput(page)).toHaveValue("agents");
  await expect(commandInput(page)).toBeFocused();
});

Given("the app is open with the design thread unfollowed", ({ page }) =>
  open(page, mockBackend(undefined, { followDesign: false })),
);

Given("the app is open with the design thread outside the loaded sidebar lists", ({ page }) => {
  const backend = mockBackend();
  return open(page, {
    ...backend,
    threads: async (query) => {
      const result = await backend.threads(query);
      return { ...result, threads: result.threads.filter((thread) => thread.channel !== "design") };
    },
  });
});

Given("an unavailable thread becomes available on the second retry", ({ page }) => {
  const backend = mockBackend();
  let failed = false;
  return open(page, {
    ...backend,
    retryQuote: async (href) => {
      const quote = await backend.retryQuote(href);
      if (!failed) {
        failed = true;
        return quote;
      }
      return {
        id: quote.id,
        origin: quote.origin,
        user: "Mira",
        username: "mira",
        text: "Available again",
        channel: "dev",
      };
    },
  });
});

Given("a direct message has {int} earlier messages", ({ page }, count: number) => {
  const backend = mockBackend();
  return open(page, {
    ...backend,
    posts: async (params) => {
      const result = await backend.posts(params);
      const oldest = result.messages[0];
      if (params.channelId !== "dm-alice" || !oldest) return result;
      const history = Array.from({ length: count }, (_, i) => ({
        ...oldest,
        id: `history-${i}`,
        at: oldest.at - (count - i) * 60_000,
        text: i === 15 ? `[Design reply](/team/pl/${"f".repeat(26)})` : `Earlier message ${i}`,
      }));
      return { ...result, messages: [...history, ...result.messages] };
    },
  });
});

When("I scroll to the oldest message", async ({ page }) => {
  const main = page.getByRole("main");
  await main.locator("[data-history]").evaluate((list) => {
    list.scrollTop = -list.scrollHeight;
  });
  await expect(main.getByText("Earlier message 0", { exact: true })).toBeInViewport();
});

Then("the message {string} is in view", async ({ page }, text: string) => {
  await expect(page.getByRole("main").getByText(text, { exact: true })).toBeInViewport();
});

Then("I can scroll through the entire history without mounting every message", async ({ page }) => {
  const main = page.getByRole("main");
  const rows = main.locator("[data-message-id]");
  const latest = main.getByText("Earlier message 999", { exact: true });
  const first = main.getByText("Earlier message 0", { exact: true });
  await expect(latest).toBeInViewport();
  const scroll = async (fraction: number) =>
    rows.first().evaluate((row, part) => {
      const list = row.closest("ol")!.parentElement!;
      list.scrollTop = -part * (list.scrollHeight - list.clientHeight);
    }, fraction);
  await scroll(0.5);
  await expect(main.getByText(/^Earlier message 5[0-9]{2}$/).first()).toBeAttached();
  expect(await rows.count()).toBeLessThan(100);
  await scroll(1);
  await expect(first).toBeInViewport();
  expect(await rows.count()).toBeLessThan(100);
  await scroll(0);
  await expect(latest).toBeInViewport();
});

Given("a direct message has consecutive replies by the same author", ({ page }) => {
  const backend = mockBackend();
  return open(page, {
    ...backend,
    messages: async (params) => {
      const result = await backend.messages(params);
      const last = result.messages.find((post) => post.text === "deploy-fix");
      if (!last) return result;
      return {
        ...result,
        messages: result.messages.map((post) => {
          if (post.id === last.id)
            return Object.assign({}, post, { text: "```text\ndeploy-fix\n```" });
          if (post.text !== "Sure, which branch?") return post;
          return Object.assign({}, last, {
            id: post.id,
            at: last.at - 1000,
            text: "It's on this branch:",
          });
        }),
      };
    },
  });
});

const reconnect = new WeakMap<Page, () => void>();

Given("a direct message is edited and receives a reply while Horse is offline", ({ page }) => {
  const backend = mockBackend();
  let caughtUp = false;
  let rootId: string | undefined;
  reconnect.set(page, () => (caughtUp = true));
  return open(page, {
    ...backend,
    posts: async (params) => {
      const result = await backend.posts(params);
      if (params.channelId !== "dm-alice") return result;
      rootId = result.messages.find((post) => post.replies)?.id;
      return caughtUp
        ? {
            messages: result.messages.map((post) =>
              post.id === rootId
                ? { ...post, text: "Review my deployment script", replies: 3 }
                : post,
            ),
          }
        : result;
    },
    messages: async (params) => {
      const result = await backend.messages(params);
      if (!caughtUp || params.threadId !== rootId) return result;
      return {
        messages: [
          ...result.messages,
          {
            id: "while-offline",
            user: "Alice",
            username: "alice",
            at: Date.now(),
            text: "The deployment is ready",
          },
        ],
      };
    },
  });
});

When("Horse reconnects", async ({ page }) => {
  reconnect.get(page)!();
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("horse:update", { detail: { type: "postsChanged" } })),
  );
});

When("I draft the reply {string}", async ({ page }, text: string) => {
  await page.getByRole("textbox", { name: "Reply" }).fill(text);
});

When("I select the whole reply with Ctrl+A and type {string}", async ({ page }, text: string) => {
  await page.getByRole("textbox", { name: "Reply" }).press("Control+a");
  await page.keyboard.insertText(text);
});

const delayedReply = new WeakMap<Page, () => void>();

Given("the first reply is delayed", ({ page }) => {
  const backend = mockBackend();
  const gate = Promise.withResolvers<void>();
  return open(page, {
    ...backend,
    reply: async (input) => {
      if (delayedReply.has(page)) return backend.reply(input);
      delayedReply.set(page, gate.resolve);
      await gate.promise;
      throw new Error("Temporarily offline");
    },
  });
});

When("the delayed reply fails", async ({ page }) => {
  await expect.poll(() => delayedReply.has(page)).toBe(true);
  delayedReply.get(page)!();
  await expect(page.getByRole("textbox", { name: "Reply" })).toBeEditable();
});

Then("the reply destination includes {string}", async ({ page }, destination: string) => {
  const reply = page.getByRole("textbox", { name: "Reply" });
  await expect.poll(() => reply.getAttribute("aria-description")).toContain(destination);
});

Then("the composer has no send error", async ({ page }) => {
  await expect(page.getByRole("alert")).toHaveCount(0);
});

Given("clearing the sent draft fails once", ({ page }) => {
  const backend = mockBackend();
  let fail = true;
  return open(page, {
    ...backend,
    draft: (request) => {
      if (fail && request.patch?.state === null) {
        fail = false;
        throw new Error("Disk unavailable");
      }
      return backend.draft(request);
    },
  });
});

Given("the first reply fails", ({ page }) => {
  const backend = mockBackend();
  let fail = true;
  return open(page, {
    ...backend,
    reply: (input) => {
      if (fail) {
        fail = false;
        throw new Error("Temporarily offline");
      }
      return backend.reply(input);
    },
  });
});

Given("Mattermost supports scheduling", ({ page }) => {
  const backend = mockBackend();
  return open(page, {
    ...backend,
    canSchedule: async () => true,
    reply: async (input) => {
      if (input.scheduledAt === undefined) return backend.reply(input);
      if (input.scheduledAt <= Date.now()) throw new Error("Expected a future send time");
      return null;
    },
  });
});

Given("the server rejects the token", ({ page }) =>
  open(page, {
    ...mockBackend(),
    connect: async () => {
      throw new Error("Invalid token");
    },
  }),
);

Given("Mattermost is not set up", ({ page }) => open(page, mockBackend({ server: "", token: "" })));

When("I open the thread {string}", async ({ page }, text: string) => {
  await page
    .getByRole("navigation", { name: "Threads" })
    .getByRole("button", { name: text })
    .click();
});

When("I reply {string}", async ({ page }, text: string) => {
  await page.getByRole("textbox", { name: "Reply" }).fill(text);
  await page.getByRole("textbox", { name: "Reply" }).press("Enter");
});

When("I complete {string} in a reply", async ({ page }, handle: string) => {
  const reply = page.getByRole("textbox", { name: "Reply" });
  await reply.pressSequentially(handle);
  await page.getByRole("option", { name: "Release rotation" }).click();
  await reply.press("Enter");
});

When("I mention {string} in a reply", async ({ page }, name: string) => {
  const reply = page.getByRole("textbox", { name: "Reply" });
  await reply.pressSequentially("@" + name.slice(0, 2));
  await page.getByRole("option", { name }).click();
  await reply.press("Enter");
});

Then("there is no new messages divider", async ({ page }) => {
  await expect(page.getByRole("separator", { name: "New messages" })).toHaveCount(0);
});

Then("the new messages start at {string}", async ({ page }, text: string) => {
  const divider = page.getByRole("main").getByRole("separator", { name: "New messages" });
  await expect(divider.locator("xpath=following-sibling::*[1]")).toContainText(text);
});

Given("the window is short", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 380 });
});

Then(
  "scrolling halfway up loads {string} without moving {string}",
  async ({ page }, older: string, current: string) => {
    const messages = page.getByRole("main").getByRole("listitem");
    const reply = messages.filter({ hasText: current });
    const top = await reply.evaluate((item) => {
      const scroller = item.closest("ol")!.parentElement!;
      scroller.scrollTop = -Math.ceil((scroller.scrollHeight - scroller.clientHeight) / 2);
      return item.getBoundingClientRect().top;
    });
    await expect(messages.filter({ hasText: older })).toBeVisible();
    expect(await reply.evaluate((item) => item.getBoundingClientRect().top)).toBeCloseTo(top, 0);
  },
);

Then("I see the message {string}", async ({ page }, text: string) => {
  await expect(
    page.getByRole("main").getByRole("listitem").filter({ hasText: text }),
  ).toBeVisible();
});

Then("following {string} and going back restores its position", async ({ page }, name: string) => {
  // Chromium reports resize loops as window errors that Playwright's pageErrors misses.
  const errors = await page.evaluateHandle(() => {
    const messages: string[] = [];
    window.addEventListener("error", (event) => messages.push(event.message), { once: true });
    return messages;
  });
  const link = page.getByRole("main").getByRole("link", { name });
  await link.scrollIntoViewIfNeeded();
  const top = await link.evaluate((element) => element.getBoundingClientRect().top);
  await link.click();
  await expect(
    page.getByRole("main").getByRole("listitem").filter({ hasText: "Feels odd at first" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Go back" }).click();
  await expect.poll(async () => (await link.boundingBox())?.y).toBeCloseTo(top, 0);
  expect(await errors.jsonValue()).toEqual([]);
});

When("I follow the message link {string}", async ({ page }, name: string) => {
  await page.getByRole("main").getByRole("link", { name }).click();
});

Then("the message {string} has focus", async ({ page }, text: string) => {
  await expect(
    page.getByRole("main").getByRole("listitem").filter({ hasText: text }),
  ).toBeFocused();
});

Then(
  "the thread header shows {string} and {string}",
  async ({ page }, name: string, count: string) => {
    const header = page.locator("main > header");
    await expect(header.getByText(name, { exact: true })).toBeVisible();
    await expect(header.getByText(count, { exact: true })).toBeVisible();
  },
);

When("I click the thread header button {string}", async ({ page }, name: string) => {
  await page.locator("main > header").getByRole("button", { name, exact: true }).click();
});

Then("the thread header has an {string} button", async ({ page }, name: string) => {
  await expect(
    page.locator("main > header").getByRole("button", { name, exact: true }),
  ).toBeVisible();
});

Then("the {string} button is disabled", async ({ page }, name: string) => {
  await expect(page.getByRole("button", { name, exact: true })).toBeDisabled();
});

Then("I do not see the message {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("main").getByRole("listitem").filter({ hasText: text })).toHaveCount(
    0,
  );
});

Then("the replies show the message {string}", async ({ page }, text: string) => {
  await expect(
    page
      .getByRole("list", { name: /^Replies to/ })
      .getByRole("listitem")
      .filter({ hasText: text }),
  ).toBeVisible();
});

const threadSheet = (page: Page) => page.getByRole("dialog", { name: "Thread", exact: true });

Then("the thread sheet shows the original message {string}", async ({ page }, text: string) => {
  const sheet = threadSheet(page);
  await expect(sheet.getByRole("list", { name: "Original message" })).toContainText(text);
  await expect
    .poll(() =>
      sheet.evaluate((panel) => {
        const pane = panel.closest("main")?.getBoundingClientRect();
        const { left, right, bottom } = panel.getBoundingClientRect();
        return pane
          ? Math.max(
              Math.abs(pane.left - left),
              Math.abs(pane.right - right),
              Math.abs(pane.bottom - bottom),
            )
          : Infinity;
      }),
    )
    .toBeLessThan(1);
});

Then("only the thread reply box is visible", async ({ page }) => {
  await expect(threadSheet(page).getByRole("textbox", { name: "Reply in thread" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Reply", exact: true })).toBeHidden();
});

When("I dismiss the thread with Escape", async ({ page }) => {
  await page.keyboard.press("Escape");
});

Then("focus returns to {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("button", { name, exact: true })).toBeFocused();
});

Then("only the channel reply box is visible", async ({ page }) => {
  await expect(threadSheet(page)).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Reply", exact: true })).toBeVisible();
});

When("I hover over the thread reply box", async ({ page }) => {
  await threadSheet(page).getByRole("textbox", { name: "Reply in thread" }).hover();
});

When("I hover over the text {string}", async ({ page }, text: string) => {
  await page.getByText(text, { exact: true }).hover();
});

Then(
  "the message {string} shows the image {string}",
  async ({ page }, text: string, name: string) => {
    const message = messageRow(page, text);
    await expect(message.getByRole("img", { name })).toBeVisible();
  },
);

Then(
  "the message {string} previews {string} on one line saying {string}",
  async ({ page }, text: string, handle: string, quoted: string) => {
    const link = message(page, text)
      .getByRole("link")
      .filter({ has: page.getByText(handle, { exact: true }) });
    await expect(link).toBeVisible();
    await expect(link).toContainText(quoted);
    const { height, lineHeight } = await link.evaluate((anchor) => {
      const paragraph = anchor.closest("p")!;
      return {
        height: paragraph.getBoundingClientRect().height,
        lineHeight: Number.parseFloat(getComputedStyle(paragraph).lineHeight),
      };
    });
    expect(height).toBeCloseTo(lineHeight);
  },
);

Then(
  "{string} in {string} previews {string} on hover or focus",
  async ({ page }, label: string, text: string, quoted: string) => {
    const link = message(page, text).getByRole("link", { name: label, exact: true });
    const preview = page.getByRole("tooltip");
    await expect(link).toBeVisible();
    await expect(preview).toHaveCount(0);
    await link.hover();
    await expect(preview).toContainText(quoted);
    await page.keyboard.press("Escape");
    await expect(preview).toHaveCount(0);
    await link.focus();
    await expect(preview).toContainText(quoted);
  },
);

When(
  "I copy the message link for {string} in {string}",
  async ({ page }, label: string, text: string) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await message(page, text)
      .getByRole("group", { name: "Linked message" })
      .filter({ has: page.getByText(label, { exact: true }) })
      .getByRole("button", { name: "Copy message link" })
      .click();
  },
);

Then("the unavailable thread's copy button briefly shows a crying face", async ({ page }) => {
  const group = page.getByRole("group", { name: "Linked message" }).filter({
    has: page.getByRole("button", { name: "thread unavailable", exact: true }),
  });
  await expect(group.getByRole("button", { name: "Copy message link" })).toHaveText("😢");
  await expect(group.getByRole("status")).toHaveText("Thread still unavailable");
});

Then(
  "the message {string} shows the file {string}",
  async ({ page }, text: string, name: string) => {
    const message = messageRow(page, text);
    await expect(message.getByText(name, { exact: true })).toBeVisible();
  },
);

const messageRow = (page: Page, text: string) =>
  page
    .getByRole("main")
    .or(threadSheet(page))
    .getByRole("listitem")
    .filter({ hasText: text })
    .last();

const messageMenu = (page: Page, text: string) =>
  messageRow(page, text).getByRole("button", { name: "Message actions" });

When("I copy the link to the message {string}", async ({ page }, text) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await messageMenu(page, text).click();
  await page.getByRole("menuitem", { name: "Copy message link" }).click();
});

Given("the app is open without providers", async ({ page }) => {
  const backend = mockBackend();
  await open(page, {
    ...backend,
    settings: async () => ({
      ...(await backend.settings()),
      adapters: { codex: false, claude: false },
    }),
  });
});

Then("I can edit channel rules without AI controls", async ({ page }) => {
  await expect(page.getByRole("button", { name: "AI routing" })).toHaveCount(0);
  await page.getByRole("button", { name: "Space rules" }).click();
  await expect(page.getByText("No channel rules yet.")).toBeVisible();
  await expect(page.getByText(/AI routing/)).toHaveCount(0);
});

Then("the joined reply {string} hides its message menu button", async ({ page }, text: string) => {
  await expect(messageMenu(page, text)).toHaveCSS("opacity", "0");
});

Then("the joined reply {string} shows its message menu button", async ({ page }, text: string) => {
  await expect(messageMenu(page, text)).toHaveCSS("opacity", "1");
});

When("I start a thread from the message menu on {string}", async ({ page }, text: string) => {
  await messageMenu(page, text).click();
  await page.getByRole("menuitem", { name: "Reply", exact: true }).click();
});

When("I open the agent panel from the message menu on {string}", async ({ page }, text: string) => {
  await messageMenu(page, text).press("Enter");
  await expect(page.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.type("ask");
  await expect(page.getByRole("menuitem", { name: "Ask the agent" })).toBeFocused();
  await page.keyboard.press("Enter");
});

Then("the agent input in {string} has focus", async ({ page }, text: string) => {
  await expect(messageRow(page, text).getByRole("textbox", { name: "Ask agent" })).toBeFocused();
});

Then("focus returns to the message menu on {string}", async ({ page }, text: string) => {
  await expect(messageRow(page, text).getByRole("textbox", { name: "Ask agent" })).toHaveCount(0);
  await expect(messageMenu(page, text)).toBeFocused();
});

Then(
  "the message {string} has {int} {string} reactions",
  async ({ page }, text: string, count: number, emoji: string) => {
    const button = messageRow(page, text)
      .getByRole("group", { name: "Reactions" })
      .getByRole("button", { name: new RegExp(`, ${count} ${count === 1 ? "person" : "people"}$`) })
      .filter({ hasText: emoji });
    await expect(button).toHaveText(emoji);
  },
);

Then(
  "hovering the reactions on {string} lists {string}",
  async ({ page }, text: string, users: string) => {
    await messageRow(page, text).getByLabel("Reactions").hover();
    await expect(page.getByRole("tooltip")).toContainText(users);
  },
);

When(
  "I add the reaction {string} from the message menu on {string}",
  async ({ page }, name, text) => {
    await messageMenu(page, text).press("Enter");
    await page.getByRole("menuitem", { name: "Add reaction" }).press("Enter");
    const search = page.getByRole("combobox", { name: "Search emoji" });
    await expect(search).toBeFocused();
    await search.fill(name);
    await search.press("Enter");
    await expect(messageMenu(page, text)).toBeFocused();
  },
);

const reaction = (page: Page, text: string, name: string) =>
  messageRow(page, text).getByRole("button", { name: new RegExp(`^:${name}:`) });

When("I pick the custom reaction {string} for {string}", async ({ page }, name, text) => {
  await messageRow(page, text).getByRole("button", { name: "Add reaction", exact: true }).click();
  const search = page.getByRole("combobox", { name: "Search emoji" });
  const option = page.getByRole("option", { name, exact: true });
  await expect(option.locator("img")).toBeVisible();
  await search.press("ArrowDown");
  await expect(option).toHaveAttribute("aria-selected", "true");
  await search.fill(name.slice(0, 3));
  await expect(option.locator("img")).toBeVisible();
  await search.press("Enter");
});

Then("{string} shows the custom reaction {string}", async ({ page }, text, name) => {
  await expect(reaction(page, text, name)).toBeVisible();
  await expect(reaction(page, text, name).getByRole("img", { name: `:${name}:` })).toBeVisible();
});

When("I toggle the reaction {string} on {string}", async ({ page }, name, text) => {
  await reaction(page, text, name).click();
});

Then("the message {string} has no {string} reaction", async ({ page }, text, name) => {
  await expect(reaction(page, text, name)).toHaveCount(0);
});

const editBox = (page: Page) => page.getByRole("textbox", { name: "Edit message", exact: true });
const jumpToOriginal = (page: Page) =>
  page.getByRole("button", { name: "Jump to original message" });

When("I start editing the message {string}", async ({ page }, original) => {
  await messageMenu(page, original).click();
  await page.getByRole("menuitem", { name: "Edit message" }).click();
  await expect(editBox(page)).toBeFocused();
  await expect(editBox(page)).toHaveText(original);
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
});

Then("I can jump to the original message {string}", async ({ page }, original) => {
  const jump = jumpToOriginal(page);
  const message = messageRow(page, original);
  await expect(jump).toContainText(original);
  await message.hover();
  await page.mouse.wheel(0, -2000);
  await expect(message).not.toBeInViewport();
  await jump.click();
  await expect(message).toBeInViewport();
  await expect(editBox(page)).toBeFocused();
});

When("I change the message to {string}", async ({ page }, text) => {
  await editBox(page).fill(text);
});

When("I add a mention of {string} to the edit", async ({ page }, name: string) => {
  const box = editBox(page);
  await box.press("End");
  await box.pressSequentially(" @" + name.slice(0, 2));
  const mentions = page.getByRole("listbox", { name: "Mention" });
  const meetingList = pendingMeetings(page);
  await expect(mentions.getByRole("option", { name })).toBeVisible();
  await expect
    .poll(async () => {
      const menu = await mentions.boundingBox();
      const preview = await jumpToOriginal(page).boundingBox();
      const meetings = (await meetingList.isVisible()) ? await meetingList.boundingBox() : null;
      return (
        !!menu &&
        !!preview &&
        preview.y + preview.height <= menu.y &&
        (!meetings || meetings.y + meetings.height < preview.y)
      );
    })
    .toBe(true);
  await box.press("Enter");
  await expect(jumpToOriginal(page)).toBeVisible();
  await expect(mentions).toBeHidden();
});

When("I save the edit with Enter", async ({ page }) => {
  await editBox(page).press("Enter");
  await expect(editBox(page)).toBeHidden();
});

When("I cancel the edit with Escape", async ({ page }) => {
  await editBox(page).press("Escape");
  await expect(editBox(page)).toBeHidden();
});

When("I delete the message {string}", async ({ page }, text) => {
  await messageRow(page, text).getByRole("button", { name: "Message actions" }).click();
  await page.getByRole("menuitem", { name: "Delete message" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete message" }).click();
});

When("I download {string}", async ({ page }, name) => {
  await page.getByRole("button", { name: `Download ${name}`, exact: true }).click();
});

Then("I see {string} was saved to Downloads", async ({ page }, name) => {
  await expect(page.getByText(`Saved to Downloads as ${name}.`)).toBeVisible();
});

const longFilename = `report_${"abcdef0123456789".repeat(11)}.txt`;

Given("a channel post has a tall attachment", async ({ page }) => {
  const backend = mockBackend();
  await open(page, {
    ...backend,
    posts: async (params) => {
      const result = await backend.posts(params);
      const [post, ...rest] = result.messages;
      if (!post || params.channelId !== "design") return result;
      const attachments = [{ text: "Passed\n".repeat(30) }];
      return { ...result, messages: [{ ...post, text: "Build report", attachments }, ...rest] };
    },
  });
});

Given("a channel post has a long attachment name", async ({ page }) => {
  const backend = mockBackend();
  await page.setViewportSize({ width: 980, height: 900 });
  await open(page, {
    ...backend,
    posts: async (params) => {
      const result = await backend.posts(params);
      const [post, ...rest] = result.messages;
      if (!post || params.channelId !== "design") return result;
      return {
        ...result,
        messages: [{ ...post, files: [{ id: "long-file", name: longFilename }] }, ...rest],
      };
    },
  });
});

Then("I can download the attachment without scrolling the channel sideways", async ({ page }) => {
  const button = page.getByRole("button", { name: `Download ${longFilename}`, exact: true });
  await expect(button).toBeVisible();
  const overflow = () =>
    button.evaluate((element) => {
      const scroller = element.closest("ol")!.parentElement!;
      return scroller.scrollWidth - scroller.clientWidth;
    });
  expect(await overflow()).toBe(0);
  await button.click();
  await expect(page.getByText(`Saved to Downloads as ${longFilename}.`)).toBeVisible();
  expect(await overflow()).toBe(0);
});

When(
  "I ask the agent {string} about the message {string}",
  async ({ page }, question: string, text: string) => {
    const message = messageRow(page, text);
    await message.hover();
    await message.getByRole("button", { name: /Ask agent/ }).click();
    await message.getByRole("textbox", { name: "Ask agent" }).fill(question);
    await message.getByRole("textbox", { name: "Ask agent" }).press("Enter");
  },
);

Then("the agent answers below that message", async ({ page }) => {
  const area = page.getByRole("region", { name: /Agent on/ });
  await expect(area).toHaveAttribute("aria-busy", "true");
  await expect(area).toContainText("A real agent would answer here");
});

Then("the thread still has {int} messages", async ({ page }, count: number) => {
  await expect(page.locator("main").getByRole("listitem")).toHaveCount(count);
});

When("I follow up with {string}", async ({ page }, question: string) => {
  const input = page.getByRole("region", { name: /Agent on/ }).getByRole("textbox");
  await expect(input).toBeEnabled();
  await input.fill(question);
  await input.press("Enter");
});

Then(
  "the agent conversation shows {string} and {string}",
  async ({ page }, first: string, second: string) => {
    const area = page.getByRole("region", { name: /Agent on/ });
    await expect(area).toHaveAttribute("aria-busy", "false");
    await expect(area).toContainText(`You asked "${first}"`);
    await expect(area).toContainText(`You asked "${second}"`);
  },
);

When("I toggle the agent conversation", async ({ page }) => {
  await page.getByRole("button", { name: /Agent conversation/ }).click();
});

Then("I do not see the agent conversation", async ({ page }) => {
  await expect(page.getByRole("region", { name: /Agent on/ })).toHaveCount(0);
});

Then("the agent conversation shows {string}", async ({ page }, question: string) => {
  await expect(page.getByRole("region", { name: /Agent on/ })).toContainText(question);
});

Then("the {string} tab reports {string}", async ({ page }, name: string, description: string) => {
  await expect(page.getByRole("radio", { name, exact: true })).toHaveAccessibleDescription(
    description,
  );
});

When("I show the {string} list", async ({ page }, name: string) => {
  await page.getByRole("radio", { name }).click();
});

const savedList = (page: Page) => page.getByRole("dialog", { name: "Saved" });

When("I filter the collection by {string}", ({ page }, query: string) =>
  page.getByRole("dialog").getByRole("combobox").fill(query),
);
Then("the only collection result contains {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("dialog").getByRole("option")).toContainText(text);
});
Then("Drafts is empty", async ({ page }) => {
  await expect(page.getByRole("dialog").getByText("No drafts.")).toBeVisible();
});

When("I load more saved messages", ({ page }) =>
  savedList(page).getByRole("button", { name: "More saved messages" }).click(),
);

Then(
  "the saved messages show {string} before {string}",
  async ({ page }, first: string, second: string) => {
    await expect(savedList(page).getByRole("option")).toContainText([first, second]);
  },
);

When("I open the saved message {string}", ({ page }, name: string) =>
  savedList(page).getByRole("option", { name }).click(),
);

const channelList = (page: Page) => page.getByRole("navigation", { name: "Channels" });
const channelRow = (page: Page, name: string) =>
  channelList(page).getByRole("button", { name, exact: true });

When(
  "I drag the channel {string} above {string}",
  async ({ page }, name: string, target: string) => {
    await channelRow(page, name).dragTo(channelRow(page, target), {
      targetPosition: { x: 80, y: 5 },
    });
  },
);

Then(
  "{string} appears before {string} in the channel list",
  async ({ page }, first: string, second: string) => {
    await expect(channelRow(page, first).or(channelRow(page, second))).toContainText([
      first,
      second,
    ]);
  },
);

Then(
  "the sidebar shows channel ID {string} and URL name {string}",
  async ({ page }, id: string, slug: string) => {
    const details = channelList(page).getByRole("dialog");
    await expect(details.getByText(id, { exact: true }).and(details.locator("dd"))).toBeVisible();
    await expect(details.getByText(slug, { exact: true })).toBeVisible();
  },
);

Then("I see the channel {string}", async ({ page }, name: string) => {
  await expect(channelRow(page, name)).toBeVisible();
});

When("I unmute the selected channels", async ({ page }) => {
  await page.getByRole("button", { name: "Unmute", exact: true }).click();
});

When("I select the channel {string}", async ({ page }, name: string) => {
  const row = channelRow(page, name);
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
});

When("I Shift-click the channel {string}", async ({ page }, name: string) => {
  await channelRow(page, name).click({ modifiers: ["Shift"] });
});

When("I open the channel {string}", async ({ page }, name: string) => {
  await channelRow(page, name).click();
});

Then("I do not see the channel {string}", async ({ page }, name: string) => {
  await expect(channelRow(page, name)).toBeHidden();
});

When(
  "I drag the category {string} above {string}",
  async ({ page }, name: string, target: string) => {
    await channelRow(page, name).dragTo(channelRow(page, target), {
      targetPosition: { x: 60, y: 4 },
    });
  },
);

Then("the first channel category is {string}", async ({ page }, name: string) => {
  await expect(
    page.getByRole("navigation", { name: "Channels" }).getByRole("group").first(),
  ).toHaveAccessibleName(name);
});

When("I toggle the {string} category", async ({ page }, name: string) => {
  await channelRow(page, name).click();
});

Then(
  "the {string} category is collapsed with {int} unread mentions",
  async ({ page }, name: string, count: number) => {
    const header = channelRow(page, name);
    await expect(header).toHaveAttribute("aria-expanded", "false");
    await expect(header).toHaveAccessibleDescription(`${count} unread mentions`);
  },
);

When("I filter channels for {string}", async ({ page }, query: string) => {
  await channelList(page).getByRole("textbox", { name: "Filter channels" }).fill(query);
});

When("I clear the channel filter", async ({ page }) => {
  await channelList(page).getByRole("button", { name: "Clear filter" }).click();
});

Then("I see {string} in the channel list", async ({ page }, message: string) => {
  await expect(channelList(page).getByRole("status")).toHaveText(message);
});

Then("{string} has the channel status {string}", async ({ page }, name: string, status: string) => {
  await expect(channelRow(page, name)).toHaveAccessibleDescription(status);
});

When(
  "I run the channel action {string} for {string}",
  async ({ page }, action: string, name: string) => {
    await channelRow(page, name).hover();
    await channelList(page)
      .getByRole("button", { name: `${name} actions` })
      .click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
  },
);

const message = (page: Page, text: string) =>
  page.getByRole("main").or(threadSheet(page)).getByRole("listitem").filter({ hasText: text });

Then("I can copy the image {string} to the clipboard", async ({ page }, name: string) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => navigator.clipboard.writeText("before copy"));
  await page.getByRole("button", { name: `Copy image ${name}`, exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const [item] = await navigator.clipboard.read();
        if (!item?.types.includes("image/png")) return;
        const image = await createImageBitmap(await item.getType("image/png"));
        return [image.width, image.height];
      }),
    )
    .toEqual([320, 120]);
});

When("I open the image {string}", async ({ page }, name: string) => {
  await page
    .locator("main")
    .getByRole("button", { name: `View ${name}` })
    .click();
});

When("I toggle the image {string}", async ({ page }, name: string) => {
  await page.locator("main").getByRole("button", { name, exact: true }).click();
});

Then("I do not see the image {string}", async ({ page }, name: string) => {
  await expect(page.locator("main").getByRole("img", { name })).toHaveCount(0);
});

// A 1×1 PNG, so the preview has something to draw.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

When("I paste the text {string} into the reply", async ({ page }, text: string) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await page.getByRole("textbox", { name: "Reply" }).press("ControlOrMeta+v");
});

When(
  /^I (paste|drop) the file "([^"]+)" into the reply$/,
  async ({ page }, action: string, name: string) => {
    await page.getByRole("textbox", { name: "Reply" }).evaluate(
      (element, payload) => {
        const data = new DataTransfer();
        data.items.add(new File(["content"], payload.name, { type: "text/plain" }));
        const init = { bubbles: true, cancelable: true };
        element.dispatchEvent(
          payload.action === "paste"
            ? new ClipboardEvent("paste", { ...init, clipboardData: data })
            : new DragEvent("drop", { ...init, dataTransfer: data }),
        );
      },
      { action, name },
    );
    await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  },
);

When("I paste a screenshot into the reply", async ({ page }) => {
  await page.evaluate(
    async (bytes) => {
      const image = new Blob([new Uint8Array(bytes)], { type: "image/png" });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
    },
    [...png],
  );
  await page.getByRole("textbox", { name: "Reply" }).press("ControlOrMeta+v");
});

When("I attach a GIF, a video and a long log", async ({ page }) => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach files" }).click();
  await (await chooser).setFiles(["tests/fixtures/animation.gif", "tests/fixtures/clip.webm"]);
  await expect(page.getByRole("button", { name: "Remove clip.webm" })).toBeVisible();
  const log = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach files" }).click();
  await (
    await log
  ).setFiles({
    name: "trace.log",
    mimeType: "text/plain",
    buffer: Buffer.from("Started\n" + "x".repeat(2000) + "\n<end>"),
  });
  await expect(page.getByRole("button", { name: "Remove trace.log" })).toBeVisible();
});

Then(
  "I can expand the animation, play the recording and read the end of the log",
  async ({ page }) => {
    const row = page.getByRole("group", { name: "File previews" });
    await expectPaneWidth(row);
    const dialog = page.getByRole("dialog");
    await row.getByRole("button", { name: "View animation.gif" }).click();
    await expect
      .poll(() =>
        dialog
          .getByRole("img")
          .evaluate(
            (image: HTMLImageElement) => image.naturalWidth > 0 && image.width > image.naturalWidth,
          ),
      )
      .toBe(true);
    await page.keyboard.press("Escape");
    await row.getByRole("button", { name: "View clip.webm" }).click();
    await expect
      .poll(() => dialog.locator("video").evaluate((video: HTMLVideoElement) => video.currentTime))
      .toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    const log = row.getByRole("button", { name: "View trace.log" });
    await expect(log).toContainText("Started");
    await log.click();
    await expect(dialog).toContainText("<end>");
  },
);

When("I attach the image {string}", async ({ page }, name: string) => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach files" }).click();
  await (await chooser).setFiles({ name, mimeType: "image/png", buffer: png });
});

const attachWideImages = async (page: Page, names: string[]) => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach files" }).click();
  const files = names.map((name) => ({
    name,
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="720" height="250"/>'),
  }));
  await (await chooser).setFiles(files);
  await expect(page.getByRole("button", { name: `Remove ${names.at(-1)}` })).toBeVisible();
};

When("I send the wide image {string} as a reply", async ({ page }, name: string) => {
  await attachWideImages(page, [name]);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("button", { name: `View ${name}` })).toBeVisible();
});

When("I attach the wide images {string} and {string}", async ({ page }, first, second) => {
  await attachWideImages(page, [first, second]);
});

Then(
  "I can scroll from {string} to {string} in one row",
  async ({ page }, first: string, second: string) => {
    const row = page.getByLabel("Image previews");
    const firstImage = row.getByRole("img", { name: first });
    const secondImage = row.getByRole("img", { name: second });
    await expect(firstImage).toBeVisible();
    await expect(secondImage).toBeVisible();
    await expectPaneWidth(row);
    const [before, after] = await Promise.all([
      firstImage.boundingBox(),
      secondImage.boundingBox(),
    ]);
    expect(after!.y).toBe(before!.y);
    expect(after!.x).toBeGreaterThan(before!.x);
    await row.press("ArrowRight");
    await expect.poll(() => row.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  },
);

When("I attach the file {string}", async ({ page }, name: string) => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach files" }).click();
  await (await chooser).setFiles({ name, mimeType: "text/plain", buffer: Buffer.from("notes") });
});

When("I remove the attachment {string}", async ({ page }, name: string) => {
  await page.getByRole("button", { name: `Remove ${name}` }).click();
});

Then("the reply box shows the image {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  await expect(page.locator("main").getByRole("img", { name })).toBeVisible();
});

When("I send the reply", async ({ page }) => {
  await page.getByRole("textbox", { name: "Reply" }).press("Enter");
});

When("I make {string} bold in the reply box", async ({ page }, text: string) => {
  const draft = page.getByRole("textbox", { name: "Reply" });
  await draft.fill(text);
  await draft.press("Home");
  await draft.press("Shift+End");
  await page.getByRole("button", { name: "Toggle formatting" }).click();
  await page.getByRole("button", { name: "Bold", exact: true }).click();
  await expect(draft).toHaveText(`**${text}**`);
});

When("I add the emoji {string} at the end of the reply", async ({ page }, emoji: string) => {
  const draft = page.getByRole("textbox", { name: "Reply" });
  await draft.press("End");
  await draft.press("Space");
  await page.getByRole("button", { name: "Pick emoji" }).click();
  await page
    .getByRole("listbox", { name: "Emoji" })
    .getByRole("group", { name: "Emoji results" })
    .getByRole("option", { name: emoji, exact: true })
    .click();
});

Then(
  "the message {string} shows {string} in bold",
  async ({ page }, text: string, bold: string) => {
    await expect(message(page, text).locator("strong")).toHaveText(bold);
  },
);

Then("the reply has no send later control", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Send later" })).toHaveCount(0);
});

Then("I see the send error {string}", async ({ page }, error: string) => {
  await expect(page.getByRole("alert")).toContainText(error);
});

Then("the reply draft is empty", async ({ page }) => {
  await expect(page.getByRole("textbox", { name: "Reply" })).toHaveText("");
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
});

Then("the reply draft contains {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("textbox", { name: "Reply" })).toHaveText(text);
});

When("I schedule the reply {string}", async ({ page }, text: string) => {
  await page.getByRole("textbox", { name: "Reply" }).fill(text);
  await page.getByRole("button", { name: "Send later" }).click();
  await page.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: text })).toHaveCount(0);
});

Then("I see the scheduling confirmation", async ({ page }) => {
  await expect(page.getByRole("status").filter({ hasText: "Scheduled for" })).toBeVisible();
});

Then("the conversation shows the file {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("listitem").getByText(name, { exact: true })).toBeVisible();
});

Then("the conversation does not show the image {string}", async ({ page }, name: string) => {
  await expect(page.locator("main").getByRole("img", { name })).toHaveCount(0);
});

When(
  "I type {string} in a reply and pick {string}",
  async ({ page }, typed: string, name: string) => {
    const reply = page.getByRole("textbox", { name: "Reply" });
    await reply.pressSequentially(typed);
    await expect(
      page
        .getByRole("listbox", { name: "Emoji" })
        .getByRole("group", { name: "Emoji results" })
        .getByRole("option", { name, exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await reply.press("Enter");
  },
);

When("I open the emoji picker and type {string} in the reply", async ({ page }, text: string) => {
  const reply = page.getByRole("textbox", { name: "Reply" });
  await page.getByRole("button", { name: "Pick emoji" }).click();
  const picker = page.getByRole("listbox", { name: "Emoji" });
  await expect(picker).toBeVisible();
  await expect(reply).toHaveText("");
  await reply.pressSequentially(text);
});

Then(
  "the emoji results show {string} and exclude {string}",
  async ({ page }, name: string, excluded: string) => {
    const results = page.getByRole("group", { name: "Emoji results" });
    await expect(results.getByRole("option", { name, exact: true })).toBeVisible();
    await expect(results.getByRole("option", { name: excluded, exact: true })).toHaveCount(0);
  },
);

When("I pick {string} from my emoji favorites", async ({ page }, name: string) => {
  const favorites = page.getByRole("listbox", { name: "Emoji" }).getByRole("group", {
    name: "Favorites",
  });
  await favorites.getByRole("option", { name, exact: true }).click();
});

When("I copy the {word} from the card", async ({ page }, field: string) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy " + field, exact: true }).click();
});

Then("the mention {string} shows a profile picture", async ({ page }, mention: string) => {
  const handle = page.locator("main").getByRole("button", { name: mention, exact: true });
  await expect(handle.locator("img")).toBeVisible();
});

Then("the mention {string} has no avatar", async ({ page }, mention: string) => {
  const handle = page.locator("main").getByRole("button", { name: mention, exact: true });
  await expect(handle).toHaveText(mention);
  await expect(handle.locator("img")).toHaveCount(0);
});

When("I click the mention {string}", async ({ page }, mention: string) => {
  await page.locator("main").getByRole("button", { name: mention, exact: true }).click();
});

When("I open the main group", async ({ page }) => {
  await page.getByRole("button", { name: /Main group/ }).click();
});

When("I click the name {string}", async ({ page }, name: string) => {
  await page.locator("main").getByRole("button", { name, exact: true }).first().click();
});

Then("the card for {string} shows {string}", async ({ page }, mention: string, text: string) => {
  await expect(page.getByRole("dialog", { name: mention })).toContainText(text);
});

Then(
  "the card for {string} shows the status emoji {string}",
  async ({ page }, mention: string, name: string) => {
    const card = page.getByRole("dialog", { name: mention });
    await expect(card.getByRole("img", { name: `:${name}:` })).toBeVisible();
  },
);

Then("I see the image {string} full size", async ({ page }, name: string) => {
  await expect(page.getByRole("dialog", { name }).getByRole("img", { name })).toBeVisible();
});

Then(
  "the code in the message {string} is labelled {string}",
  async ({ page }, text: string, language: string) => {
    await expect(message(page, text).getByText(language, { exact: true })).toBeVisible();
  },
);

When("I copy the code in the message {string}", async ({ page }, text: string) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await message(page, text).getByRole("button", { name: "Copy code" }).click();
});

Then("the clipboard has {string}", async ({ page }, code: string) => {
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(code);
});

When("I turn on soft wrap in the message {string}", async ({ page }, text: string) => {
  await message(page, text).getByRole("button", { name: "Soft wrap" }).click();
});

Then("the code in the message {string} fits without scrolling", async ({ page }, text: string) => {
  const pre = message(page, text).locator("pre");
  await expect.poll(() => pre.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

Then("the message {string} is folded", async ({ page }, text: string) => {
  await expect(message(page, text).getByRole("button", { name: "Show more" })).toBeVisible();
});

Then("the message {string} is unfolded", async ({ page }, text: string) => {
  await expect(message(page, text).getByRole("button", { name: "Show less" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});

const threadButton = (page: Page, text: string) =>
  page.getByRole("navigation", { name: "Threads" }).getByRole("button", { name: text });

Then("the thread {string} previews {string}", async ({ page }, root: string, preview: string) => {
  const row = threadButton(page, root);
  await row.scrollIntoViewIfNeeded();
  await expect(row).toContainText(preview);
});

Then("I see the thread {string}", async ({ page }, text: string) => {
  await expect(threadButton(page, text)).toBeVisible();
});

Then("I do not see the thread {string}", async ({ page }, text: string) => {
  await expect(threadButton(page, text)).toHaveCount(0);
});

const space = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
When("I open {string} from the {string} space", async ({ page }, channel, name) => {
  await space(page, name).getByRole("button", { name: channel, exact: true }).click();
});

When("I reload the app", async ({ page }) => {
  await page.reload();
});

Then(
  "the {string} space lists the thread {string}",
  async ({ page }, name: string, text: string) => {
    await expect(space(page, name).getByRole("button", { name: text })).toBeVisible();
  },
);

Then(
  "the {string} space does not list the thread {string}",
  async ({ page }, name: string, text: string) => {
    await expect(space(page, name).getByRole("button", { name: text })).toHaveCount(0);
  },
);

When("I show more threads in the {string} space", async ({ page }, name: string) => {
  await space(page, name).getByRole("button", { name: "More threads" }).click();
});

When("I collapse the {string} space", async ({ page }, name: string) => {
  await space(page, name).getByRole("button", { expanded: true }).click();
});

Then("the {string} space shows {string} items", async ({ page }, name: string, count: string) => {
  const label = count.endsWith("+") ? " or more items" : " total";
  const header = space(page, name).getByRole("button", {
    name: `${name} ${count.replace(/\+$/, "")}${label}`,
  });
  await expect(header).toContainText(`${count}${label}`);
});

Then(
  "the {string} space has {int} unread thread(s)",
  async ({ page }, name: string, count: number) => {
    await expect(space(page, name)).toContainText(`${count} unread`);
  },
);

When("I add the space {string}", async ({ page }, name: string) => {
  await page.getByRole("button", { name: "New space" }).click();
  await page.getByRole("textbox", { name: "New space" }).fill(name);
  await page.getByRole("textbox", { name: "New space" }).press("Enter");
});

When("I rename the {string} space to {string}", async ({ page }, name: string, renamed: string) => {
  await space(page, name).hover();
  await space(page, name)
    .getByRole("button", { name: `${name} actions` })
    .click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByRole("textbox", { name: "Space name" }).fill(renamed);
  await page.getByRole("textbox", { name: "Space name" }).press("Enter");
});

When("I delete the {string} space", async ({ page }, name: string) => {
  await space(page, name).hover();
  await space(page, name)
    .getByRole("button", { name: `${name} actions` })
    .click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
});

When(
  "I drag the thread {string} to the {string} space",
  async ({ page }, text: string, name: string) => {
    await threadButton(page, text).dragTo(space(page, name));
  },
);

When("I choose {string} in the spaces menu", async ({ page }, name: string) => {
  await page.getByRole("button", { name: "Spaces" }).click();
  await page.getByRole("menuitemcheckbox", { name }).click();
  await page.keyboard.press("Escape");
});

When("I hide the {string} space", async ({ page }, name: string) => {
  await space(page, name).hover();
  await space(page, name)
    .getByRole("button", { name: `${name} actions` })
    .click();
  await page.getByRole("menuitem", { name: "Hide" }).click();
});

Then("the {string} space lists {string}", async ({ page }, name: string, text: string) => {
  await expect(space(page, name).getByRole("button", { name: text, exact: true })).toBeVisible();
});

Then("I see the space {string}", async ({ page }, name: string) => {
  await expect(space(page, name)).toBeVisible();
});

Then("I do not see the space {string}", async ({ page }, name: string) => {
  await expect(space(page, name)).toHaveCount(0);
});

When("I show the settled threads", async ({ page }) => {
  await page.getByRole("button", { name: "Settled" }).click();
});

Then(
  "I see the status {string} on a message from {string}",
  async ({ page }, text: string, name: string) => {
    const messages = page
      .getByRole("main")
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name, exact: true }) });
    await expect(messages.getByTitle(text).first()).toBeVisible();
  },
);

When("I choose {string} on {string}", async ({ page }, action, text) => {
  await messageMenu(page, text).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
});
When("I unsave {string} from Saved", async ({ page }, text) => {
  const row = savedList(page).getByRole("option").filter({ hasText: text }).locator("..");
  await row.getByRole("button", { name: "Unsave message" }).click();
  await expect(row).toHaveCount(0);
});
When("I select {string} in Saved", async ({ page }, text) => {
  await savedList(page).getByRole("option", { name: text }).click();
});
When("I Shift-click {string} in Saved", async ({ page }, text) => {
  await savedList(page)
    .getByRole("option", { name: text })
    .click({ modifiers: ["Shift"] });
});
Then("Saved is empty", async ({ page }) => {
  await expect(savedList(page).getByText("No saved messages.")).toBeVisible();
});

Then(
  /^the first reaction on "([^"]+)" is (mine|from others) with emoji "([^"]+)"$/,
  async ({ page }, text, owner, emoji) => {
    const first = messageRow(page, text).getByLabel("Reactions").getByRole("button").first();
    await expect(first).toHaveAccessibleName(new RegExp(`^:${emoji}:`));
    await expect(first).toHaveAttribute("aria-pressed", String(owner === "mine"));
  },
);

When("I select {string} in Spaces", async ({ page }, name) => {
  const row = page.getByRole("navigation", { name: "Threads" }).getByRole("button", { name });
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
});

When("I choose the destination space {string}", async ({ page }, name) => {
  await page.getByRole("menuitem", { name, exact: true }).click();
});

When("I search the emoji picker for {string} and pick {string}", async ({ page }, term, name) => {
  const input = page.getByRole("combobox", { name: "Search emoji" });
  await expect(input).toBeFocused();
  await input.fill(term);
  await expect(page.getByRole("option", { name, exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await input.press("Enter");
});

When("I open space rules", async ({ page }) => {
  await page.getByRole("button", { name: "Space rules" }).click();
});

When(
  "I route mentions in {string} to {string}",
  async ({ page }, channels: string, destination: string) => {
    await page.getByRole("button", { name: "Add rule" }).click();
    await page.getByRole("button", { name: "Add channels" }).last().click();
    for (const name of channels.split(", ")) {
      // oxlint-disable-next-line no-await-in-loop -- select each channel in the same picker
      await page.getByRole("option", { name, exact: true }).click();
    }
    await page.keyboard.press("Escape");
    await page
      .getByRole("combobox", { name: "Move to" })
      .last()
      .selectOption({ label: destination });
  },
);

When("I move the second rule up and save", async ({ page }) => {
  await page.getByRole("button", { name: "Move rule 2 up" }).click();
  await page.getByRole("button", { name: "Save rules" }).click();
  await expect(page.getByRole("dialog", { name: "Space rules" })).toBeHidden();
});

Then(
  "the first rule routes {string} to {string}",
  async ({ page }, channels: string, destination: string) => {
    const rule = page.getByRole("dialog", { name: "Space rules" }).locator("section").first();
    await expect(rule.getByRole("button", { name: /^Remove / })).toHaveText(channels.split(", "));
    await expect(rule.locator("option:checked")).toHaveText(destination);
  },
);

Given("the first Guest request fails with empty spaces hidden", ({ page }) => {
  const backend = mockBackend();
  let first = true;
  return open(page, {
    ...backend,
    settings: async () => ({ ...(await backend.settings()), hideEmpty: true }),
    threads: async (query) => {
      if (first && query.space === "guest") {
        first = false;
        throw new Error("Offline");
      }
      return backend.threads(query);
    },
  });
});

Then("rule 1 takes priority for {string}", async ({ page }, channel: string) => {
  await expect(page.getByText(`Rule 1 already handles ${channel}.`)).toBeVisible();
});

When("I press Escape", ({ page }) => page.keyboard.press("Escape"));

When("I dismiss the emoji picker with Escape", async ({ page }) => {
  await expect(page.getByRole("combobox", { name: "Search emoji" })).toBeFocused();
  await page.keyboard.press("Escape");
});

Then("the thread reply box has focus", async ({ page }) => {
  await expect(threadSheet(page).getByRole("textbox", { name: "Reply in thread" })).toBeFocused();
});

When("the clipboard rejects writes", async ({ page }) => {
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new Error("Denied");
    };
  });
});

Then("the code copy status is {string}", async ({ page }, status: string) => {
  await expect(page.getByRole("status").filter({ hasText: status })).toHaveText(status);
});

Given("the first request for most opened threads fails", ({ page }) => {
  const backend = mockBackend();
  let first = true;
  return open(page, {
    ...backend,
    frequentThreads: async () => {
      if (first) {
        first = false;
        throw new Error("Offline");
      }
      return backend.frequentThreads();
    },
  });
});

When("I retry most opened threads with the keyboard", async ({ page }) => {
  const retry = frequentThreads(page).filter({ hasText: "Retry" });
  await expect(retry).toBeVisible();
  await commandInput(page).press("Home");
  await expect(retry).toHaveAttribute("aria-selected", "true");
  await commandInput(page).press("Enter");
});

Then("I can reopen {string} from the command bar", async ({ page }, text: string) => {
  await expect(frequentThreads(page).filter({ hasText: text })).toBeVisible();
  await expect(commandInput(page)).toBeFocused();
});

When("I dismiss mention suggestions with Escape", async ({ page }) => {
  await page.keyboard.type("@al");
  const suggestions = page.getByRole("listbox", { name: "Mention" });
  await expect(suggestions).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(suggestions).toBeHidden();
});

Then("Dave's notification shows the emoji", async ({ page }) => {
  const notice = page.getByRole("button", { name: /Dave mentioned you/ });
  await expect(notice).toContainText("Feels odd at first");
  await expect(notice).not.toContainText("####");
  await expect(notice.getByRole("img", { name: ":ship_it:" })).toBeVisible();
  await expect(notice).toContainText("⚡ :unknown_emoji:");
});

When("Dave mentions me in the design thread", async ({ page }) => {
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("horse:update", {
        detail: {
          type: "notification",
          notification: {
            sender: "Dave",
            senderId: "dave",
            kind: "mention",
            at: Date.now(),
            text: "#### Feels **odd** at first :ship_it: :zap: :unknown_emoji:",
            conversationId: "e".repeat(26),
            postId: "f".repeat(26),
          },
        },
      }),
    );
  });
});

Then("picture-in-picture is disabled and the sidebar is out of view", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Picture-in-picture" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.getByRole("radio", { name: "Spaces", exact: true })).not.toBeInViewport();
});

When("I drag the space {string} onto {string}", async ({ page }, from: string, to: string) => {
  const header = (name: string) =>
    space(page, name).getByRole("button", { name: new RegExp(name + " [0-9]") });
  await header(from).dragTo(header(to));
});

Then(
  "the space {string} appears above {string}",
  async ({ page }, first: string, second: string) => {
    await expect(space(page, first)).toBeVisible();
    await expect(space(page, second)).toBeVisible();
    await expect
      .poll(
        async () =>
          (await space(page, first).boundingBox())!.y <
          (await space(page, second).boundingBox())!.y,
      )
      .toBe(true);
  },
);

Then("the notification bell has no new activity", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
});

Then("the notification center is empty", async ({ page }) => {
  await expect(page.getByText("No notifications yet")).toBeVisible();
});

When("I move the space {string} down", async ({ page }, name: string) => {
  await space(page, name).hover();
  await space(page, name)
    .getByRole("button", { name: name + " actions" })
    .click();
  await page.getByRole("menuitem", { name: "Move down" }).click();
});

Given("I am connected to ChatZone", ({ page }) =>
  open(page, mockBackend({ server: "https://chatzone.o3t.ru", token: "mock" })),
);

When("I connect my work inbox", async ({ page }) => {
  await page.getByLabel("Work email", { exact: true }).fill("reader@ozon.ru");
  await page.getByLabel("Exchange password").fill("fixture:only");
  await page.getByRole("button", { name: "Connect inbox" }).click();
});
When("I select the email {string}", async ({ page }, subject: string) => {
  await page
    .getByRole("region", { name: "Inbox" })
    .getByRole("button", { name: new RegExp(subject) })
    .click();
});
Then("I see the email preview {string}", async ({ page }, body: string) => {
  await expect(
    page
      .getByRole("region", { name: "Open emails" })
      .getByRole("article")
      .filter({ hasText: body }),
  ).toBeInViewport();
});

Given("the first email contains embedded and external logos", async ({ page }) => {
  const logo = await page.evaluate(() => {
    const image = document.createElement("canvas").toDataURL();
    window.horseMailPreview = async () => ({
      html: true,
      content: `<img src="${image}" alt="Embedded">
        <a href="https://example.org/"><img src="https://example.org/logo.png" alt="logo"></a>
        <a href="https://example.org/"><img src="cid:missing" alt="logo"></a>`,
    });
    return image;
  });
  await page.route("https://example.org/logo.png", (route) =>
    route.fulfill({ contentType: "image/png", body: Buffer.from(logo.split(",")[1]!, "base64") }),
  );
});

Then("only the embedded logo is shown until I load external images", async ({ page }) => {
  const email = page.getByRole("article", { name: "Planning notes" });
  await expect(email.getByRole("img", { name: "Embedded" })).toBeVisible();
  await expect(email.getByRole("link")).toHaveCount(0);
  const request = page.waitForRequest("https://example.org/logo.png");
  await email.getByRole("button", { name: "Load external images" }).click();
  expect((await request).headers().referer).toBeUndefined();
  await expect(email.getByRole("img", { name: "logo" })).toBeVisible();
  await expect(email.getByRole("link")).toHaveCount(1);
});

Given("the first email contains an author and a wide report", async ({ page }) => {
  await page.evaluate(() => {
    const avatar = document.createElement("canvas");
    avatar.width = avatar.height = 256;
    window.horseMailPreview = async () => ({
      html: true,
      images: { avatar: avatar.toDataURL() },
      content: `<table role="presentation">
        <tr><td><img alt="Author" src="cid:avatar"></td><td>Alice edited this page</td></tr>
        <tr><td colspan="2">&nbsp;</td></tr>
        <tr><td colspan="2"><table><tr>
          <th>Команда</th><th>Владельцы</th><th>Сервис</th><th>Ручки</th>
          <th>Предварительный анализ</th><th>Ответ</th><th>Комментарий</th>
          <th>Валидация</th><th>Что сделано</th>
        </tr></table></td></tr>
      </table>`,
    });
  });
});

Then("the author stays compact and I can scroll the report independently", async ({ page }) => {
  const email = page.getByRole("article", { name: "Planning notes" });
  const avatar = email.getByRole("img", { name: "Author" });
  await expect(avatar).toBeVisible();
  expect((await avatar.boundingBox())!.height).toBeLessThanOrEqual(40);
  const first = email.getByRole("columnheader", { name: "Команда" });
  const last = email.getByRole("columnheader", { name: "Что сделано" });
  await expect(first).toBeInViewport();
  expect((await first.boundingBox())!.width).toBeGreaterThan(75);
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await expect(avatar).toBeInViewport();
});

Given(
  "the first email contains a {string} meeting invitation",
  async ({ page }, format: string) => {
    await page.evaluate(
      ({ href, kind }) => {
        window.horseMailPreview = async () => ({
          html: kind !== "plain text",
          content:
            kind === "linked HTML"
              ? `<p>Ссылка на звонок: <a href="${href}"><span>${href}</span></a></p>`
              : kind === "split HTML"
                ? `<p>Встреча в <a href="${href}"></a><span><a href="${href}">${href}</a></span></p>`
                : `Ссылка на звонок: ${href}`,
        });
      },
      { href: meetingUrl, kind: format },
    );
  },
);

When("I open the meeting link in the email", async ({ page }) => {
  const email = page.getByRole("article", { name: "Planning notes" });
  const link = email.getByRole("link", { name: "Chatzone Meet" });
  await expect(link).toHaveAttribute("href", meetingUrl);
  await link.click();
});

Then("I can prepare to join the meeting in mail", async ({ page }) => {
  await expect(meetingRow(page, "Chatzone Meet")).toBeInViewport();
  await expect(page.getByRole("region", { name: "Open emails" })).toBeVisible();
});

Then("I can follow the agenda link", async ({ page }) => {
  await expect(page.getByRole("link", { name: "View agenda" })).toHaveAttribute(
    "href",
    "https://example.org/agenda",
  );
});

Then("I can scroll back to the agenda and compare both emails", async ({ page }) => {
  const strip = page.getByRole("region", { name: "Open emails" });
  const agenda = strip.getByRole("article", { name: "Planning notes" });
  const review = strip.getByRole("article", { name: "Design review" });
  await page.setViewportSize({ width: 980, height: 700 });
  await expect(review).toBeInViewport({ ratio: 0.9 });
  await expect(agenda).not.toBeInViewport();
  await strip.evaluate((row) => (row.scrollLeft = 0));
  await expect(agenda).toBeInViewport({ ratio: 0.9 });
  await expect(
    page.getByRole("region", { name: "Inbox" }).getByRole("button", { name: /Planning notes/ }),
  ).toHaveAttribute("aria-current", "true");
  await page.setViewportSize({ width: 1500, height: 700 });
  await expect(agenda).toBeInViewport({ ratio: 0.9 });
  await expect(review).toBeInViewport({ ratio: 0.9 });
  await page.getByRole("button", { name: "Close Planning notes" }).click();
  await expect(agenda).toHaveCount(0);
  await expect(review).toBeInViewport();
});

Then("the work email mode is unavailable", async ({ page }) => {
  await expect(page.getByRole("radio", { name: "Calendar" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Email" })).toHaveCount(0);
});

async function openSpaceDescription(page: Page, name: string) {
  await space(page, name).hover();
  await space(page, name)
    .getByRole("button", { name: name + " actions" })
    .click();
  await page.getByRole("menuitem", { name: "Description & AI…" }).click();
  return page.getByRole("dialog", { name });
}

When(
  "I include {string} in AI routing for {string}",
  async ({ page }, name: string, description: string) => {
    const dialog = await openSpaceDescription(page, name);
    await dialog.getByLabel("Space description").fill(description);
    await dialog.getByLabel("Include in AI routing").check();
    await dialog.getByRole("button", { name: "Save" }).click();
  },
);
Then(
  "{string} still accepts AI routing for {string}",
  async ({ page }, name: string, description: string) => {
    const dialog = await openSpaceDescription(page, name);
    await expect(dialog.getByLabel("Space description")).toHaveValue(description);
    await expect(dialog.getByLabel("Include in AI routing")).toBeChecked();
    await dialog.getByRole("button", { name: "Cancel" }).click();
  },
);
When(
  "I select the routing model {string} for {string}",
  async ({ page }, model: string, provider: string) => {
    const dialog = page.getByRole("dialog", { name: "Settings / Providers" });
    await dialog.getByRole("button", { name: new RegExp("^" + provider) }).click();
    const use = dialog.getByRole("button", { name: "Use for routing" });
    if (await use.isVisible()) await use.click();
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Space rules" }).click();
    await page.getByLabel("Model").selectOption(model);
    await page.getByRole("button", { name: "Save rules" }).click();
  },
);
Then(
  "the routing model is {string} for {string}",
  async ({ page }, model: string, provider: string) => {
    const dialog = page.getByRole("dialog", { name: "Settings / Providers" });
    await expect(dialog.getByRole("button", { name: new RegExp("^" + provider) })).toContainText(
      "Used for routing",
    );
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Space rules" }).click();
    await expect(page.getByLabel("Model")).toHaveValue(model);
  },
);
When("I toggle AI routing", async ({ page }) => {
  await page.getByRole("button", { name: "AI routing" }).click();
});
Then(/^AI routing is (enabled|disabled)$/, async ({ page }, state: string) => {
  await expect(page.getByRole("button", { name: "AI routing" })).toHaveAttribute(
    "aria-pressed",
    String(state === "enabled"),
  );
});

When("Alice is typing in the build thread and Dave in the design thread", async ({ page }) => {
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("horse:update", {
        detail: { type: "typing", typing: { t1: ["Alice"], ["e".repeat(26)]: ["Dave"] } },
      }),
    );
  });
});

Then("the composer in {string} shows {string}", async ({ page }, title: string, text: string) => {
  const pane = page.locator("main section[aria-label]").filter({ hasText: title });
  await expect(
    pane.locator('[data-slot="reply-composer"]').getByRole("status").filter({ hasText: "typing" }),
  ).toHaveText(text);
});

When("I set the window width to {int}", async ({ page }, width: number) => {
  await page.setViewportSize({ width, height: 850 });
});

Then(
  "the channel draft {string} is beside the thread containing {string}",
  async ({ page }, draft: string, text: string) => {
    const panes = page.locator("main section[aria-label]");
    const channel = panes.filter({ hasText: draft });
    const thread = panes.filter({ hasText: text });
    await expect(channel).toBeInViewport({ ratio: 0.95 });
    await expect(thread).toBeInViewport({ ratio: 0.95 });
    expect((await channel.boundingBox())!.x).toBeLessThan((await thread.boundingBox())!.x);
  },
);

Then("only the conversation containing {string} is open", async ({ page }, text: string) => {
  const panes = page.locator("main section[aria-label]");
  await expect(panes).toHaveCount(1);
  await expect(panes).toContainText(text);
});

When("I scroll left through the conversations", async ({ page }) => {
  await page.mouse.move(350, 350);
  await page.mouse.wheel(-900, 0);
});

Then("the conversation containing {string} is in view", async ({ page }, text: string) => {
  await expect(page.locator("main section[aria-label]").filter({ hasText: text })).toBeInViewport({
    ratio: 0.95,
  });
});

Then("I can see all three conversation panes", async ({ page }) => {
  const panes = page.locator("main section[aria-label]");
  await expect(panes).toHaveCount(3);
  await Promise.all(
    (await panes.all()).map((pane) => expect(pane).toBeInViewport({ ratio: 0.95 })),
  );
});

const paneAction = (page: Page, title: string, name: string) =>
  page.locator("main header").filter({ hasText: title }).getByRole("button", { name, exact: true });

When(
  "I click {string} in the pane titled {string}",
  async ({ page }, name: string, title: string) => {
    await paneAction(page, title, name).click();
  },
);

Then("the pane titled {string} offers {string}", async ({ page }, title: string, name: string) => {
  await expect(paneAction(page, title, name)).toBeVisible();
});

When("Exchange returns 502 on the next inbox load", async ({ page }) => {
  await page.evaluate(() => {
    const inbox = window.horseInbox;
    window.horseInbox = async () => {
      window.horseInbox = inbox;
      throw new Error("Exchange returned HTTP 502.");
    };
  });
});

Then("I can retry without signing in again", async ({ page }) => {
  await expect(page.getByRole("alert")).toContainText("502");
  await expect(page.getByLabel("Exchange password")).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).click();
});

Given("I am connected to ChatZone with a running clock", async ({ page }) => {
  await page.clock.install();
  await open(page, mockBackend({ server: "https://chatzone.o3t.ru", token: "mock" }));
});

When("a new email arrives and a minute passes", async ({ page }) => {
  await page.evaluate(() => {
    const inbox = window.horseInbox;
    const preview = window.horseMailPreview;
    window.horseInbox = async (params) => {
      const result = await inbox(params);
      if (result)
        result.messages.unshift({
          ...result.messages[0]!,
          id: "budget",
          unread: true,
          subject: "Budget update",
          received: new Date().toISOString(),
        });
      return result;
    };
    window.horseMailPreview = async (id) =>
      id === "budget" ? { html: false, content: "The budget is ready." } : preview(id);
  });
  await page.clock.fastForward(60_000);
});

When("I open the new email notification", async ({ page }) => {
  await page.getByRole("button", { name: "Notifications, new activity" }).click();
  await page.getByRole("button", { name: /Alice sent an email.*Budget update/ }).click();
});

Then("only {string} is unread", async ({ page }, subject: string) => {
  const inbox = page.getByRole("region", { name: "Inbox" });
  const unread = inbox.getByRole("img", { name: "Unread" });
  await expect(unread).toHaveCount(1);
  await expect(
    inbox.getByRole("button").filter({ has: page.getByRole("img", { name: "Unread" }) }),
  ).toContainText(subject);
});

Then("the inbox has no unread emails", async ({ page }) => {
  const inbox = page.getByRole("region", { name: "Inbox" });
  await expect(inbox.getByRole("img", { name: "Unread" })).toHaveCount(0);
});

When("I reply with a link to {string}", async ({ page }, text) => {
  await messageRow(page, text).getByRole("button", { name: "Reply with message link" }).click();
});

Then("the link to {string} precedes {string} in the draft", async ({ page }, text, draft) => {
  const id = await messageRow(page, text).getAttribute("data-message-id");
  await expect(threadSheet(page).getByRole("textbox", { name: "Reply in thread" })).toHaveText(
    `https://mock.example.com/team/pl/${id}\n${draft}`,
    { useInnerText: true },
  );
});

Then("{string} comes first when I reopen reactions on {string}", async ({ page }, name, text) => {
  await messageRow(page, text).getByRole("button", { name: "Add reaction", exact: true }).click();
  const first = page.getByRole("listbox", { name: "Emoji" }).getByRole("option").first();
  await expect(first).toHaveAccessibleName(name);
  await expect(first.locator("img")).toBeVisible();
});

const reviewUrl = "https://gitlab.example/team/horse/-/merge_requests/7";
Given("a merge request with a write-only approval token", async ({ page }) => {
  const backend = mockBackend();
  await backend.gitlab({ server: "https://gitlab.example" });
  let sha = "first";
  await open(page, {
    ...backend,
    messages: async (params) => {
      const result = await backend.messages(params);
      const first = result.messages[0]!;
      return {
        ...result,
        messages: [
          ...result.messages,
          { ...first, id: "review", text: `[Review Horse](${reviewUrl})` },
        ],
      };
    },
    previewMR: async (href) => ({
      ...(await backend.previewMR(href)),
      state: "opened",
      approvalSha: sha,
    }),
    setMRApproval: async (request) => {
      expect(request.href).toBe(reviewUrl);
      expect(request.sha).toBe(sha);
      if (!request.approved) {
        sha = "next";
        throw new Error("Forbidden");
      }
    },
  });
});

When("I approve the linked merge request", async ({ page }) => {
  await page.getByRole("button", { name: /Review Horse/ }).click();
  await expect(page.getByLabel("GitLab merge request")).toContainText("Pipeline success");
  await page.getByRole("button", { name: "Blindprove" }).click();
});

Then("the refreshed preview lets me rethink my approval", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Rethink" })).toBeEnabled();
});

When("GitLab refuses to remove my approval", async ({ page }) => {
  await page.getByRole("button", { name: "Rethink" }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn’t unapprove");
});

Then("refreshing after a push offers approval for the new revision", async ({ page }) => {
  await page.getByRole("button", { name: "Refresh MR preview" }).click();
  await expect(page.getByRole("button", { name: "Blindprove" })).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

When("I create a design review preset", async ({ page }) => {
  await page.getByRole("option", { name: "New review preset" }).click();
  await page.getByLabel("Preset name").fill("Design review");
  await page.getByRole("combobox", { name: "Channel" }).selectOption("design");
  await page.getByLabel("Message template").fill("Review {{repo}} change {{title}}");
  await page.getByRole("button", { name: "Create preset" }).click();
});

Then("a link from another GitLab server keeps the preset in edit mode", async ({ page }) => {
  await page.getByPlaceholder("Paste a GitLab").fill(reviewUrl.replace("gitlab.", "other."));
  await expect(page.getByRole("option", { name: /Design review/ })).toContainText("Edit");
});

When("I select the preset with the configured merge request link", async ({ page }) => {
  await page.getByPlaceholder("Paste a GitLab").fill(reviewUrl);
  await page.getByRole("option", { name: /Design review.*Draft/ }).click();
});

Then("the design composer contains the prepared review", async ({ page }) => {
  await expect(page.getByRole("textbox")).toContainText(
    "Review horse change Example merge request",
  );
});

Given("the picture-in-picture source sends just one frame", async ({ page }) => {
  await page.addInitScript(() => {
    const channel = new BroadcastChannel("horse-meeting-pip");
    channel.onmessage = ({ data }) => {
      if (data.ready) {
        channel.postMessage({
          state: {
            attempt: 1,
            speaker: "alice",
            name: "Alice Liddell",
            screen: false,
            reaction: "",
            audioMuted: false,
            audioDisabled: false,
            videoMuted: false,
            videoDisabled: false,
            sharing: false,
          },
        });
      } else if (data.requestFrame) {
        channel.postMessage({ attempt: data.attempt, frame: new ImageData(16, 9) });
        channel.close();
      }
    };
  });
  await page.goto("/#pip");
  await expect(page.locator("canvas")).toBeVisible();
});

Then("the video gives way to the speaker initials", async ({ page }) => {
  await expect(page.locator("canvas")).toBeHidden();
  await expect(page.getByText("AL", { exact: true })).toBeVisible();
});
