import type { RSVP } from "@domain/calendar";
import { expect, type Locator, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { Given, When, Then } = createBdd();

Given("the day starts before the meeting", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 5, 15, 9, 30));
});

Given("today is Friday, January 1", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 1, 10, 15));
});

Given("today is Monday, May 31", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 4, 31, 10, 15));
});

Given("{string} is scheduled for Monday, June 7", async ({ page }, meetingTitle: string) => {
  await page.evaluate(async (title) => {
    const start = +new Date(2027, 5, 7, 11);
    await window.horseScheduleMeeting({
      title,
      start,
      end: start + 3_600_000,
      guests: [],
      notes: "",
    });
  }, meetingTitle);
});

Then("the weekly grid includes {string}", async ({ page }, day: string) => {
  await expect(
    page.getByLabel("Weekly calendar").getByRole("button", { name: day, exact: true }),
  ).toBeVisible();
});

When("I select {string} in the monthly calendar", async ({ page }, day: string) => {
  await page
    .getByRole("navigation", { name: "Monthly calendar" })
    .getByRole("button", { name: day, exact: true })
    .click();
});

Given("{string} is on today's calendar", async ({ page }, title: string) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.evaluate((meetingTitle) => {
    const date = new Date();
    const start = date.setHours(10, 0, 0, 0);
    const end = date.setHours(10, 30);
    const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    let response: RSVP | "pending" = "pending";
    window.horseCalendarDetails = async () => ({
      organizer: { name: "Alice Liddell", username: "alice" },
      attendees: [
        { name: "Me Myself", username: "me", self: true, response },
        { name: "Bob", username: "bob", response: "accepted" },
        { name: "Carol", username: "carol", response: "tentative" },
        { name: "Dan", response: "declined" },
      ],
      response,
      html: true,
      description:
        "<p>**Review scope &amp; timing**</p><p>[Assign owners](https://example.com/tasks)</p>",
    });
    window.horseCalendarEvents = async () => [
      {
        id,
        changeKey: "revision",
        start,
        end,
        response,
        title: meetingTitle,
        meeting: { id, href: `https://chatzone.o3t.ru/meet/${id}` },
      },
    ];
    window.horseRespondToEvent = async (reply) => {
      if (reply.id !== id || reply.changeKey !== "revision") throw new Error("Wrong invitation");
      response = reply.response;
    };
  }, title);
});

Given("the invitation repeats and the first reply will fail", async ({ page }) => {
  await page.evaluate(() => {
    const details = window.horseCalendarDetails;
    window.horseCalendarDetails = async (item) => ({ ...(await details(item)), recurring: true });
    let offline = true;
    window.horseRespondToEvent = async (reply) => {
      if (offline) {
        offline = false;
        throw new Error("Offline");
      }
      if (reply.series || reply.response !== "declined") throw new Error("Wrong response");
      window.horseCalendarEvents = async () => [];
    };
  });
});

Then("the invitation shows a profile photo for {string}", async ({ page }, name: string) => {
  const people = page.getByRole("list", { name: "Participants" });
  await expect(people.getByRole("listitem").filter({ hasText: name }).locator("img")).toBeVisible();
});

Then("I see the invitation participants and their replies", async ({ page }) => {
  const invitation = page.getByRole("group", { name: "Release planning" });
  await expect(invitation.getByText("Organized by Alice Liddell")).toBeVisible();
  await expect(
    invitation.getByRole("paragraph").filter({ hasText: "Organized by" }).locator("img"),
  ).toBeVisible();
  await invitation.getByRole("button", { name: "Show all 4 participants" }).click();
  const people = invitation.getByRole("list", { name: "Participants" }).getByRole("listitem");
  await expect(people.filter({ hasText: "Dan" }).getByText("DA", { exact: true })).toBeVisible();
  const replies = [
    ["You", "No response"],
    ["Bob", "Accepted"],
    ["Carol", "Tentative"],
    ["Dan", "Declined"],
  ] as const;
  await Promise.all(
    replies.map(([name, status]) => expect(people.filter({ hasText: name })).toContainText(status)),
  );
});

Then(
  "the weekly grid shows my reply to {string} as {string}",
  async ({ page }, title: string, reply: string) => {
    const meeting = page.getByLabel("Weekly calendar").getByRole("button", { name: title });
    await expect(meeting).toHaveAccessibleName(new RegExp(reply));
  },
);

Then("my invitation response is {string}", async ({ page }, name: string) => {
  const dialog = page
    .getByRole("dialog", { name: "Release planning" })
    .or(page.getByRole("group", { name: "Release planning" }));
  await expect(dialog.getByRole("button", { name, pressed: true })).toBeVisible();
  await expect(dialog.getByRole("listitem").filter({ hasText: "You" })).toContainText(name);
});

Then("my invitation response failed", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Release planning" });
  await expect(dialog.getByRole("alert")).toContainText("Couldn’t send your response");
  await expect(dialog.getByRole("listitem").filter({ hasText: "You" })).toContainText(
    "No response",
  );
});

When("I prepare to join {string} from its details", async ({ page }, title: string) => {
  await page
    .getByRole("group", { name: title })
    .getByRole("link", { name: "Join meeting" })
    .click();
});

const toolbarSchedule = (page: Page) =>
  page
    .getByRole("group", { name: "Calendar controls" })
    .getByRole("button", { name: "Schedule a meeting" });

When("I schedule from the calendar toolbar", async ({ page }) => {
  await toolbarSchedule(page).click();
});

When("I open {string} on the weekly grid", async ({ page }, title: string) => {
  await page.getByLabel("Weekly calendar").getByRole("button", { name: title }).click();
});

When("I close the scheduling popover", async ({ page }) => {
  const popover = page.getByRole("dialog", { name: "Schedule a meeting" });
  await popover.getByRole("button", { name: "Close" }).click();
  await expect(toolbarSchedule(page)).toBeFocused();
});

function calendarSlot(page: Page, day: string, time: string) {
  return page
    .getByLabel("Weekly calendar")
    .getByRole("button", { name: new RegExp("^Schedule " + day + ", .+ at " + time + "$") });
}

const mondaySlot = (page: Page, time: string) => calendarSlot(page, "Monday", time);

When("I click Monday at {string} on the weekly grid", async ({ page }, time: string) => {
  await mondaySlot(page, time).click();
});

Then("the scheduling popover is closed", async ({ page }) => {
  await expect(page.getByRole("dialog", { name: "Schedule a meeting" })).toBeHidden();
});

When("I drag Monday from {string} to {string}", async ({ page }, start: string, end: string) => {
  await mondaySlot(page, start).hover();
  await page.mouse.down();
  const target = await mondaySlot(page, end).boundingBox();
  await page.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2, {
    steps: 5,
  });
  const preview = page.getByLabel("Weekly calendar").getByText([start, end].sort().join(" – "));
  await expect(preview).toBeVisible();
  const selection = await preview.boundingBox();
  await page.mouse.up();
  const popover = page.getByRole("dialog", { name: "Schedule a meeting" });
  await expect(popover.getByLabel("Meeting title")).toBeFocused();
  await expect
    .poll(async () => (await popover.boundingBox())!.x)
    .toBeGreaterThanOrEqual(selection!.x + selection!.width);
});

Then(
  "the scheduling popover starts at {string} and ends at {string}",
  async ({ page }, start: string, end: string) => {
    const popover = page.getByRole("dialog", { name: "Schedule a meeting" });
    await expect(popover.getByLabel("Starts")).toHaveValue(start);
    await expect(popover.getByLabel("Ends")).toHaveValue(end);
  },
);

Then("the scheduling popover focuses the title", async ({ page }) => {
  const popover = page.getByRole("dialog", { name: "Schedule a meeting" });
  await expect(popover.getByLabel("Meeting title")).toBeFocused();
});

When("I schedule {string} with {string}", async ({ page }, title: string, name: string) => {
  const popover = page.getByRole("dialog", { name: "Schedule a meeting" });
  await popover.getByLabel("Meeting title").fill(title);
  await popover.getByLabel("Guests").fill(name);
  await popover.getByRole("button", { name }).click();
  await popover.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(popover).toBeHidden();
});

When("I repeat on Wednesday and Friday for three meetings", async ({ page }) => {
  const form = page.getByRole("dialog", { name: "Schedule a meeting" });
  await form.getByRole("button", { name: /^Repeat:/ }).click();
  await page.getByRole("menuitem", { name: "Custom…" }).click();
  const days = form.getByRole("group", { name: "Repeat on" });
  await days.getByRole("button", { name: "Wednesday" }).click();
  await days.getByRole("button", { name: "Friday" }).click();
  await days.getByRole("button", { name: "Monday" }).click();
  await form.getByRole("spinbutton", { name: "Number of meetings" }).fill("3");
});

Then("the series preview shows June 17, 19 and 24 at 11:15", async ({ page }) => {
  const form = page.getByRole("dialog", { name: "Schedule a meeting" });
  await expect(
    form.getByRole("button", { name: "Wednesday, June 17", pressed: true }),
  ).toBeVisible();
  await form.getByRole("button", { name: /View meeting dates/ }).click();
  const dates = page.getByRole("dialog", { name: "Series dates" });
  await expect(dates.getByRole("listitem")).toHaveText([
    /Wed, Jun 17, 2026.*11:15/,
    /Fri, Jun 19, 2026.*11:15/,
    /Wed, Jun 24, 2026.*11:15/,
  ]);
  await page.keyboard.press("Escape");
});

When("I schedule the series as {string}", async ({ page }, title: string) => {
  const form = page.getByRole("dialog", { name: "Schedule a meeting" });
  await form.getByLabel("Meeting title").fill(title);
  await form.getByRole("button", { name: "Schedule series" }).click();
  await expect(form).toBeHidden();
});

Then("{string} is scheduled on June 17, 19 and 24 only", async ({ page }, title: string) => {
  const agenda = page.getByRole("region", { name: "Agenda" });
  await expect(agenda.getByRole("button", { name: title })).toHaveCount(3);
  const meetings = await page.evaluate(async (name) => {
    const events = await window.horseCalendarEvents({
      start: +new Date(2026, 5, 15),
      end: +new Date(2026, 6, 1),
    });
    return events.filter((e) => e.title === name && e.recurring).map((e) => [e.start, e.end]);
  }, title);
  expect(meetings).toEqual(
    [17, 19, 24].map((day) => [+new Date(2026, 5, day, 11, 15), +new Date(2026, 5, day, 11, 30)]),
  );
});

Then("{string} appears in the week and agenda", async ({ page }, title: string) => {
  await expect(
    page.getByLabel("Weekly calendar").getByRole("button", { name: title }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Agenda" }).getByRole("button", { name: title }),
  ).toBeVisible();
});

Then("{string} is absent from the agenda", async ({ page }, title: string) => {
  const agenda = page.getByRole("region", { name: "Agenda" });
  await expect(agenda).toBeVisible();
  await expect(agenda.getByRole("button", { name: title })).toHaveCount(0);
});

Then("I can scroll down to the earlier meeting without moving the agenda", async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 640 });
  const meetings = page.getByRole("region", { name: "Meetings", exact: true });
  const agenda = page.getByRole("region", { name: "Agenda" });
  const earlier = meetings.getByRole("listitem").filter({ hasText: "Release planning" });
  const devices = earlier.getByRole("group", { name: "Meeting devices" });
  await expect(devices).not.toBeInViewport();
  const before = await agenda.boundingBox();
  await meetings.hover();
  await page.mouse.wheel(0, 300);
  await expect(devices).toBeInViewport({ ratio: 1 });
  expect((await agenda.boundingBox())!.y).toBeCloseTo(before!.y);
});

Then("the pending meeting appears below the agenda in the sidebar", async ({ page }) => {
  const agenda = page.getByRole("region", { name: "Agenda" });
  const pending = page.getByRole("region", { name: "Meetings", exact: true });
  await expect(pending.getByRole("button", { name: "Connect" })).toBeVisible();
  await agenda.scrollIntoViewIfNeeded();
  const [agendaBounds, pendingBounds, toolbar] = await Promise.all([
    agenda.boundingBox(),
    pending.boundingBox(),
    page.getByRole("contentinfo").boundingBox(),
  ]);
  expect(pendingBounds!.x).toBeCloseTo(agendaBounds!.x);
  expect(pendingBounds!.y).toBeGreaterThanOrEqual(agendaBounds!.y + agendaBounds!.height);
  expect(pendingBounds!.y + pendingBounds!.height).toBeCloseTo(toolbar!.y);
});

Then("the calendar shows {string}", async ({ page }, mode: string) => {
  await expect(page.getByRole("radio", { name: mode })).toBeChecked();
  await expect(page.getByLabel("Weekly calendar")).toBeVisible();
});

When("I choose {string}", async ({ page }, mode: string) => {
  await page.getByRole("radio", { name: mode }).click();
});

Given("today's meetings are cancelled", async ({ page }) => {
  await page.evaluate(() => {
    const events = window.horseCalendarEvents;
    window.horseCalendarEvents = async (range) =>
      (await events(range)).map((event) => Object.assign(event, { cancelled: true }));
  });
});

Then("{string} appears in the weekly grid", async ({ page }, title: string) => {
  await expect(page.getByLabel("Weekly calendar").getByText(title)).toBeVisible();
});

When("the window regains focus", async ({ page }) => {
  await page.getByRole("button", { name: "Calendar", exact: true }).waitFor();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
  });
});

const badge = (page: Page) => page.getByTitle("Today's meetings", { exact: true });

When("I open today's meeting badge", async ({ page }) => {
  await badge(page).click();
});

Then(
  "today's popover lists {string} at {string}",
  async ({ page }, title: string, time: string) => {
    const item = page
      .getByRole("dialog", { name: "Today's meetings" })
      .getByRole("listitem")
      .filter({ hasText: title });
    await expect(item).toContainText(time);
  },
);

When("I dismiss today's meetings", async ({ page }) => {
  await page.keyboard.press("Escape");
});

When("another meeting {string} is added today", async ({ page }, title: string) => {
  await page.evaluate((meetingTitle) => {
    const events = window.horseCalendarEvents;
    const start = new Date().setHours(14, 0, 0, 0);
    window.horseCalendarEvents = async (range) => [
      ...(await events(range)),
      { id: "review", title: meetingTitle, start, end: start + 30 * 60_000 },
    ];
  }, title);
});

Then("the header flags one new meeting", async ({ page }) => {
  await expect(badge(page)).toHaveAccessibleName("1 meeting New meetings today");
});

Then("the header shows one meeting without a new meeting alert", async ({ page }) => {
  await expect(badge(page)).toHaveAccessibleName("1 meeting");
});

Then("the meeting badge is hidden", async ({ page }) => {
  await expect(badge(page)).toBeHidden();
});

Given("the clock starts at 10:29", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 5, 15, 10, 29) });
});

When("a minute passes", async ({ page }) => {
  await page.clock.fastForward(60_000);
});

Then("today's popover hides {string}", async ({ page }, title: string) => {
  await expect(
    page.getByRole("dialog", { name: "Today's meetings" }).getByText(title),
  ).toBeHidden();
});

When("I toggle past meetings", async ({ page }) => {
  await page.getByText("Past meetings (1)").click();
});

Then("the Meetings sidebar confirms the scheduled time", async ({ page }) => {
  await expect(page.getByRole("status").filter({ hasText: "Scheduled for" })).toBeVisible();
});

When("I open {string} in the agenda", async ({ page }, title: string) => {
  await page.getByRole("region", { name: "Agenda" }).getByRole("button", { name: title }).click();
});

Then("I can join {string} from its details", async ({ page }, title: string) => {
  const details = page.getByRole("group", { name: title });
  await expect(details.getByRole("link", { name: "Join meeting" })).toBeVisible();
  await page.keyboard.press("Escape");
  const agenda = page.getByRole("region", { name: "Agenda" });
  await expect(agenda.getByRole("button", { name: title })).toBeFocused();
});

When("I choose {string} on Monday with the keyboard", async ({ page }, time: string) => {
  await mondaySlot(page, time).press("Enter");
});

When(
  "I move the proposed meeting half an hour later and extend it by a quarter hour",
  async ({ page }) => {
    const dialog = page.getByRole("dialog", { name: "Schedule a meeting" });
    const proposal = dialog.getByRole("slider", { name: "Meeting start" });
    await expect(proposal).toBeVisible();
    const halfHour = (await proposal.boundingBox())!.height;
    async function drag(target: Locator, distance: number) {
      await target.hover();
      await page.mouse.down();
      const box = (await target.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + distance, { steps: 5 });
      await page.mouse.up();
    }
    await drag(proposal, halfHour);
    await drag(dialog.getByTitle("Drag to change duration"), halfHour / 2);
  },
);

Then(
  "the invitation for {string} runs from {string} to {string}",
  async ({ page }, title: string, start: string, end: string) => {
    await expect(page.getByRole("group", { name: title })).toContainText(start + " – " + end);
  },
);

When("I move the meeting start to {string}", async ({ page }, time: string) => {
  await page.getByLabel("Starts", { exact: true }).fill(time);
});

When("I move the meeting end back one day", async ({ page }) => {
  await page.getByRole("button", { name: "Meeting dates" }).click();
  const end = page.getByLabel("End date");
  const day = new Date(await end.inputValue());
  day.setUTCDate(day.getUTCDate() - 1);
  await end.fill(day.toISOString().slice(0, 10));
});

Then("the scheduler warns that the end precedes the start", async ({ page }) => {
  await expect(page.getByRole("alert")).toHaveText("End time must be after the start.");
});

Then("I can expand and collapse the invitation for {string}", async ({ page }, title: string) => {
  const details = page.getByRole("dialog", { name: title });
  const card = details.getByRole("button", { name: new RegExp(title) });
  const notes = details.getByText("Review scope & timing Assign owners");
  await expect(notes).toBeHidden();
  await card.click();
  await expect(notes).toBeVisible();
  await expect(details.getByRole("link", { name: "Assign owners" })).toHaveAttribute(
    "href",
    "https://example.com/tasks",
  );
  await expect(
    details.locator("strong").filter({ hasText: "Review scope & timing" }),
  ).toBeVisible();
  await expect(details.getByText("Organized by Alice Liddell")).toBeVisible();
  await card.click();
  await expect(notes).toBeHidden();
  await expect(details.getByRole("link", { name: "Join meeting" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByLabel("Weekly calendar").getByRole("button", { name: title }),
  ).toBeFocused();
});

Then("the calendar remembers the size of pending meetings", async ({ page }) => {
  const divider = page.getByRole("separator", { name: "Resize pending meetings" });
  const meetings = page.getByRole("region", { name: "Meetings", exact: true });
  const height = () => meetings.evaluate((node) => node.clientHeight);
  const initial = await height();
  await divider.hover();
  const box = (await divider.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 60);
  await page.mouse.up();
  await expect.poll(height).toBe(initial - 60);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await expect.poll(height).toBe(initial - 60);
  await divider.press("ArrowUp");
  await expect.poll(height).toBe(initial - 36);
  await divider.dblclick();
  await expect.poll(height).toBe(initial);
});

Then(
  "{string} appears in the agenda under {string}",
  async ({ page }, title: string, day: string) => {
    const agenda = page.getByRole("region", { name: "Agenda" });
    const group = agenda
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading").filter({ hasText: day }) });
    await expect(group.getByRole("button", { name: title })).toBeVisible();
  },
);

Given(
  "I organize {string} every Monday and the first reschedule will fail",
  async ({ page }, title: string) => {
    await page.evaluate((name) => {
      const events = [15, 22].map((day) => ({
        id: String(day),
        changeKey: "v1",
        title: name,
        hosting: true,
        recurring: true,
        start: +new Date(2026, 5, day, 10),
        end: +new Date(2026, 5, day, 10, 30),
      }));
      window.horseCalendarEvents = async () => events;
      window.horseRescheduleMeeting = async (change) => {
        const count = Number(sessionStorage.getItem("reschedules")) + 1;
        sessionStorage.setItem("reschedules", String(count));
        if (count === 1) throw new Error("Calendar offline");
        const event = events.find(
          (item) => item.id === change.id && item.changeKey === change.changeKey,
        )!;
        const shift = change.start - event.start;
        for (const item of events)
          if (change.series || item === event) {
            item.start += shift;
            item.end = item.start + (change.end - change.start);
            item.changeKey = "v2";
          }
      };
    }, title);
  },
);

When("I drag {string} to Tuesday at {string}", async ({ page }, title: string, time: string) => {
  const meeting = page.getByLabel("Weekly calendar").getByRole("button", { name: title });
  await meeting.hover();
  const target = (await calendarSlot(page, "Tuesday", time).boundingBox())!;
  const block = (await meeting.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + block.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole("dialog", { name: "Confirm meeting change" })).toBeVisible();
});

Then("the proposed change defaults to this occurrence", async ({ page }) => {
  await expect(page.getByRole("radio", { name: "This occurrence" })).toBeChecked();
});

When("I extend the proposed meeting by half an hour", async ({ page }) => {
  const draft = page.getByRole("button", { name: /^Adjust / });
  const block = (await draft.boundingBox())!;
  const x = block.x + block.width / 2;
  const y = block.y + block.height - 1;
  const slot = (await calendarSlot(page, "Tuesday", "11:00").boundingBox())!;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + slot.height * 2, { steps: 6 });
  await page.mouse.up();
});

Then("no reschedule was submitted", async ({ page }) => {
  expect(await page.evaluate(() => sessionStorage.getItem("reschedules"))).toBeNull();
});

Then("the series change is still pending for {string}", async ({ page }, range: string) => {
  const dialog = page.getByRole("dialog", { name: "Confirm meeting change" });
  await expect(dialog).toContainText(range);
  await expect(dialog.getByRole("radio", { name: "Entire series" })).toBeChecked();
  expect(await page.evaluate(() => sessionStorage.getItem("reschedules"))).toBeNull();
});

Then("the reschedule failed and the draft is still editable", async ({ page }) => {
  await expect(page.getByRole("alert")).toContainText("Calendar offline");
  await expect(page.getByRole("button", { name: "Reschedule", exact: true })).toBeEnabled();
});

Then(
  "the weekly grid shows {string} on {word} at {string}",
  async ({ page }, title: string, day: string, range: string) => {
    await expect(page.getByRole("dialog", { name: "Confirm meeting change" })).toBeHidden();
    const meeting = page.getByLabel("Weekly calendar").getByRole("button", { name: title });
    await expect(meeting).toContainText(range);
    const slot = (await calendarSlot(page, day, range.slice(0, 5)).boundingBox())!;
    const block = (await meeting.boundingBox())!;
    expect(block.x).toBeGreaterThanOrEqual(slot.x);
    expect(block.x).toBeLessThan(slot.x + slot.width);
    expect(Math.abs(block.y - slot.y)).toBeLessThan(2);
  },
);
