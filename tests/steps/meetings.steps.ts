import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "@bun/mock";
import { activePane, open } from "./chat";
import {
  meetingFixture,
  meetingId,
  meetingRow,
  meetingUrl,
  pendingMeetings,
} from "./meeting-fixture";

const { Given, When, Then } = createBdd();

const pastedMeetingUrl =
  "https://chatzone.o3t.ru/meet/ffffffff-aaaa-4bbb-8ccc-dddddddddddd?from=chat";

const currentMeeting = (page: Page) => page.getByRole("region", { name: "Current meeting" });

const callActions = (page: Page) => page.getByRole("group", { name: "Call actions" });

const meetSidebar = (page: Page) => page.getByRole("region", { name: "Meeting controls" });

const meetingPage = (page: Page) => page.getByRole("region", { name: "Meeting", exact: true });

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
      if (action.type === "avatar" && action.name === "Alice Liddell") return { username: "alice" };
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

async function openSetup(page: Page, title: string) {
  const row = meetingRow(page, title);
  await expect(row).toBeVisible();
  const header = row.getByRole("button", { name: /^Prepare to join/, expanded: false });
  if (await header.isVisible()) await header.click();
  return row;
}

async function expectPreviousMeetingState(page: Page) {
  await expect(meetSidebar(page).getByRole("textbox", { name: "Meeting message" })).toHaveText(
    "Same running call",
  );
}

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

Then("I can see the meeting connection info", async ({ page }) => {
  const button = page.getByRole("button", { name: "Connection info" });
  const status = page.getByRole("group", { name: "Meeting status" }).getByRole("status");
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
  const message = activePane(page).locator('[data-message-id="pasted-meeting"]');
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
  const link = activePane(page).getByRole("link", { name: title, exact: true });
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
  const link = activePane(page).getByRole("link", { name: title, exact: true });
  await expect(row.getByRole("region", { name: "Prepare to join" })).toBeHidden();
  const before = await link.boundingBox();
  await header.click();
  await expect(row.getByText("Camera is off")).toBeVisible();
  if (!before) throw new Error("Expected the meeting link to be visible");
  expect(await link.boundingBox()).toEqual({ ...before, y: expect.closeTo(before.y, 0) });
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

Then("both pending meetings are accessible below the conversation list", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 700 });
  const list = page.getByRole("complementary", { name: "Conversation list" });
  const cards = list.getByRole("list", { name: "Pending meetings" }).getByRole("listitem");
  await expect(
    cards.getByRole("button", { name: /^Prepare to join/, expanded: false }),
  ).toHaveCount(2);
  await expect(cards.first()).toBeInViewport();
  await expect(cards.last()).toBeInViewport();
});

Then("opening {string} keeps the meeting cards the same size", async ({ page }, title: string) => {
  await page.setViewportSize({ width: 980, height: 900 });
  const cards = pendingMeetings(page).getByRole("listitem");
  await expect(cards).toHaveCount(1);
  const before = await cards.first().boundingBox();
  await activePane(page).getByRole("link", { name: title, exact: true }).click();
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
  await activePane(page).getByRole("link", { name: "Release planning", exact: true }).click();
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

Then("the conversation list shows the collapsed meeting", async ({ page }) => {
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
  await meetSidebar(page).getByRole("button", { name: "Focus mode" }).click();
  const videos = meetSidebar(page).getByRole("complementary", { name: "Participant videos" });
  await expect(videos.getByRole("button", { name: "Copy meeting link" })).toBeVisible();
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

Then("I can move between rooms without taking my chat or draft with me", async ({ page }) => {
  const chat = meetSidebar(page);
  const draft = chat.getByRole("textbox", { name: "Meeting message" });
  const rooms = page.getByRole("dialog", { name: "Rooms" });
  const main = page.getByRole("button", { name: "Rooms · Main" });
  await draft.fill("Main draft");
  await main.click();
  await rooms.getByRole("button", { name: "Create room" }).click();
  await rooms.getByRole("textbox", { name: "Room name" }).fill("Design");
  await rooms.getByRole("button", { name: "Create", exact: true }).click();
  await rooms.getByRole("button", { name: "Join Design" }).click();
  await expect(draft).toHaveText("");
  await expect(chat.getByText("Hello 3")).toBeHidden();
  await draft.fill("Design only");
  await chat.getByRole("button", { name: "Send", exact: true }).click();
  await expect(chat.getByText("Design only")).toBeVisible();
  await draft.fill("Design draft");
  await meetingPage(page).getByRole("button", { name: "Return to Main" }).click();
  await expect(draft).toHaveText("Main draft");
  await expect(chat.getByText("Design only")).toBeHidden();
  await main.click();
  await rooms.getByRole("button", { name: "Join Design" }).click();
  await expect(draft).toHaveText("Design draft");
  await expect(chat.getByText("Design only")).toBeVisible();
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
    const sidebar = page.getByTitle("Toggle sidebar", { exact: true });
    await sidebar.click();
    await expect(cards).toBeHidden();
    await expect(stage.getByTitle("You", { exact: true })).toBeHidden();
    await sidebar.click();
    await expect(cards.getByTitle("You", { exact: true })).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-speaker")));
    await expect(stage.getByTitle("Bob Smith", { exact: true })).toBeVisible();
    await cards.getByTitle("Alice Liddell", { exact: true }).click();
    await expect(stage.getByTitle("Alice Liddell", { exact: true })).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-share")));
    await expect(stage.getByTitle("Shared screen")).toBeVisible();
    await expect(cards.locator("button[title]").first()).toHaveAttribute("title", "Bob Smith");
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
  await expect(page.getByRole("group", { name: "Meeting status" }).getByRole("status")).toHaveText(
    "In meeting",
  );
});

When("I pin the meeting {string}", async ({ page }, title: string) => {
  await currentMeeting(page)
    .filter({ hasText: title })
    .getByRole("button", { name: "Pin meeting" })
    .click();
});

Then("I can inspect Alice from the participant list", async ({ page }) => {
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-comment")));
  await meetSidebar(page)
    .getByRole("listitem")
    .filter({ hasText: "See the chart" })
    .getByRole("button", { name: "Show user card for Alice Liddell" })
    .click();
  await expect(page.getByRole("dialog").getByText("@alice", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await meetSidebar(page).getByRole("button", { name: "Participants", exact: true }).click();
  await meetSidebar(page).getByRole("button", { name: "Show user card for Alice Liddell" }).click();
  await expect(page.getByRole("dialog").getByText("@alice", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
});

When("I leave from picture-in-picture", async ({ page }) => {
  const pip = await page.context().newPage();
  try {
    await pip.goto("/#pip");
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("horse:pip", { detail: true })));
    await pip.getByRole("button", { name: "Leave meeting" }).click();
    await expect(pip.getByRole("button", { name: "Leave meeting" })).toBeHidden();
  } finally {
    await pip.close();
  }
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
  await expect(page.getByRole("group", { name: "Meeting status" })).toContainText(title);
  await expect(page.getByRole("group", { name: "Meeting status" }).getByRole("status")).toHaveText(
    "In meeting",
  );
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

Then("the conversation list shows a meeting connection failure", async ({ page }) => {
  await expect(currentMeeting(page).getByRole("status")).toHaveText("Connection failed", {
    timeout: 3000,
  });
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

When("five more people join the meeting", async ({ page }) => {
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-crowd")));
});
