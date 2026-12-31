import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import type { Ask } from "@domain/thread";
import { open, activePane, threadSheet } from "./chat";

const { Given, When, Then } = createBdd();

Then("the thread still has {int} messages", async ({ page }, count: number) => {
  await expect(activePane(page).locator("[data-message-id]")).toHaveCount(count);
});

When("I ask about the whole thread", async ({ page }) => {
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
  await page.getByRole("button", { name: "List action items" }).click();
  await expect(page.getByRole("checkbox", { name: "Open the PR" })).toBeVisible();
});

Then("the thread and the private chat are side by side", async ({ page }) => {
  const pane = activePane(page);
  const chat = pane.getByRole("complementary", { name: "Private thread chat" });
  const thread = pane.locator("[data-history]").first();
  await expect
    .poll(async () => (await chat.boundingBox())!.x - (await thread.boundingBox())!.x)
    .toBeGreaterThan(300);
});

When("I start a second chat and write a private draft", async ({ page }) => {
  await page.getByRole("button", { name: "New private chat" }).click();
  await page.getByRole("textbox", { name: "Private question" }).fill("A separate question");
});

Then("my second private draft is docked under the thread", async ({ page }) => {
  const pane = activePane(page);
  await expect(pane.getByRole("textbox", { name: "Private question" })).toHaveValue(
    "A separate question",
  );
  await expect
    .poll(
      async () =>
        (await pane.getByRole("complementary", { name: "Private thread chat" }).boundingBox())!.y -
        (await pane.locator("[data-history]").first().boundingBox())!.y,
    )
    .toBeGreaterThan(100);
});
When("I insert one action from the first chat", async ({ page }) => {
  await page.getByRole("button", { name: "List action items" }).first().click();
  await page.getByRole("checkbox", { name: "Check the release" }).uncheck();
  await page.getByRole("button", { name: "Insert into reply" }).click();
});
Then("only that action is in the reply draft", async ({ page }) => {
  await expect(activePane(page).locator("[contenteditable=true]")).toHaveText("- Open the PR");
});

When("I open thread chat from the reply sheet", async ({ page }) => {
  await threadSheet(page).getByRole("button", { name: "Ask about this thread" }).click();
});
Then("the agent sees the deploy thread", async ({ page }) => {
  const chat = activePane(page).getByRole("complementary", { name: "Private thread chat" });
  await expect(activePane(page).getByText("deploy-fix", { exact: true })).toBeVisible();
  await chat.getByRole("button", { name: "List action items" }).click();
  await expect(chat.getByTitle("Show source message").first()).toHaveText("alice");
});
When("I follow the first action source with a draft", async ({ page }) => {
  await page.getByRole("textbox", { name: "Private question" }).fill("When is this due?");
  await page.getByTitle("Show source message").first().click();
});
Then("I can read the build question alongside my private draft", async ({ page }) => {
  await expect(activePane(page).locator('[data-message-id="t1"]')).toBeInViewport();
  await expect(page.getByRole("textbox", { name: "Private question" })).toHaveValue(
    "When is this due?",
  );
});

Given("the agent can report its model and effort", async ({ page }) => {
  await open(page, {
    ...mockBackend(),
    routingOptions: async (model, provider) => ({
      models: provider === "claude" ? [{ value: "sonnet", name: "Sonnet" }] : [],
      efforts: model === "sonnet" ? [{ value: "high", name: "High" }] : [],
    }),
    ask: async ({ chat }) => ({
      answer: [chat.provider, chat.model, chat.effort].filter(Boolean).join(" / "),
    }),
  });
});
When("I open two chats with different providers", async ({ page }) => {
  const chat = page.getByRole("complementary", { name: "Private thread chat" });
  const input = chat.getByRole("textbox");
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
  await input.fill("First question");
  await input.press("Enter");
  await expect(chat.getByText("codex", { exact: true })).toBeVisible();
  await chat.getByRole("button", { name: "New private chat" }).click();
  for (const [button, item] of [
    ["Provider and model", "Claude"],
    ["Provider and model", "Sonnet"],
    ["Reasoning effort", "High"],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- Each choice supplies the next menu.
    await chat.getByRole("button", { name: button }).click();
    // oxlint-disable-next-line no-await-in-loop -- Choose the entry before reopening the menu.
    await page.getByRole("menuitem", { name: item, exact: true }).click();
  }
  await input.fill("Second question");
  await input.press("Enter");
  await expect(chat.getByText("claude / sonnet / high")).toBeVisible();
});
Then("the first chat still uses the original provider", async ({ page }) => {
  const chat = page.getByRole("complementary", { name: "Private thread chat" });
  await chat.getByRole("button", { name: "First question" }).click();
  await expect(chat.getByRole("button", { name: "Provider and model" })).toHaveText("Codex");
  await expect(chat.getByText("claude / sonnet / high")).not.toBeVisible();
});

Then("a new private chat uses my last model and effort", async ({ page }) => {
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
  const chat = page.getByRole("complementary", { name: "Private thread chat" });
  await chat.getByRole("button", { name: "Summarize the discussion" }).click();
  await expect(chat.getByText("claude / sonnet / high")).toBeVisible();
});

When("I watch the agent check an attachment in a narrow window", async ({ page }) => {
  const done = Promise.withResolvers<void>();
  const steps = [
    { kind: "message", text: "I'll inspect the image." },
    { kind: "tool", id: "image", title: "View attachment", status: "completed" },
  ] as const;
  const history: Record<string, Ask[]> = {};
  await page.setViewportSize({ width: 780, height: 850 });
  await open(page, {
    ...mockBackend(),
    asks: async () => history,
    ask: async ({ messageId, chat, text }) => {
      await page.evaluate(
        ({ id, steps: events }) => {
          for (const step of events)
            window.dispatchEvent(
              new CustomEvent("horse:update", { detail: { type: "agentChunk", id, step } }),
            );
        },
        { id: messageId, steps },
      );
      await done.promise;
      const reply = {
        answer: "The sign says hello.",
        work: { startedAt: 1000, finishedAt: 74000, steps },
      };
      history[messageId] = [{ question: text, chat, ...reply }];
      return reply;
    },
  });
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
  const input = page.getByRole("textbox", { name: "Private question" });
  await input.fill("What does the sign say?");
  await input.press("Enter");
  await expect(page.getByRole("button", { name: /Working/, expanded: true })).toBeVisible();
  await expect(page.getByText("I'll inspect the image.")).toBeVisible();
  await expect(page.getByText("View attachment", { exact: true })).toBeVisible();
  done.resolve();
});

When("I reopen the private chat", async ({ page }) => {
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
});

Then("I can review the agent's work separately from its answer", async ({ page }) => {
  const chat = page.getByRole("complementary", { name: "Private thread chat" });
  await expect(chat.getByText("The sign says hello.")).toBeVisible();
  await expect(chat.getByText("I'll inspect the image.")).toBeHidden();
  await chat.getByRole("button", { name: /2 steps.*Worked for 1m 13s/, expanded: false }).click();
  await expect(chat.getByText("I'll inspect the image.")).toBeVisible();
  await expect(chat.getByText("View attachment")).toBeVisible();
});

Then("I can resize the docked chat and restore its height", async ({ page }) => {
  const handle = page.getByRole("separator", { name: "Resize thread chat" });
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 80, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await handle.boundingBox())!.y).toBeGreaterThan(box.y + 60);
  await handle.press("ArrowUp");
  await expect.poll(async () => (await handle.boundingBox())!.y).toBeLessThan(box.y + 60);
  await handle.dblclick();
  await expect.poll(async () => (await handle.boundingBox())!.y).toBeCloseTo(box.y);
});

When("I insert the answer into my reply", async ({ page }) => {
  await page.getByRole("button", { name: "Insert into reply" }).click();
});
Then("only the final answer is in the reply draft", async ({ page }) => {
  await expect(activePane(page).locator("[contenteditable=true]")).toHaveText(
    "The sign says hello.",
  );
});

const reports: Record<string, string> = {
  Chart: 'Chart("Sales","bar",[["Jan",-3],["Feb",14]])',
  Table: 'Table("Results",["Region","Total"],[["West",12],["East",3]])',
  Slides: 'Slides("Review",[["First slide","Overview"],["Second slide","Details"]])',
  Form: 'Form("Decide",[["Owner","text"],["Priority",["High","Low"]],["Notify","check"]])',
};

Given("the agent can show interactive reports", async ({ page }) => {
  await open(page, {
    ...mockBackend(),
    ask: async ({ text }) => {
      if (text === "Preview")
        return {
          answer: `A private counter.

\`\`\`artifact
<!doctype html><button>Count</button><output>0</output><script>
const output = document.querySelector("output");
document.querySelector("button").onclick = () => output.value++;
try { top.document.title; output.value="host access"; } catch {}
fetch("https://example.invalid/preview").catch(()=>{});
</script>
\`\`\``,
        };
      return {
        answer: reports[text] ? "```openui\nroot = " + reports[text] + "\n```" : "Received " + text,
      };
    },
  });
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
});
async function requestReport(page: Page, text: string) {
  const input = page.getByRole("textbox", { name: "Private question" });
  await input.fill(text);
  await input.press("Enter");
}
When("I filter the chart and sort the results", async ({ page }) => {
  await requestReport(page, "Chart");
  const chart = page.getByRole("region", { name: "Sales" });
  await chart.getByRole("button", { name: "Line chart" }).click();
  await expect(chart.getByRole("button", { name: "Jan: -3" })).toBeVisible();
  await chart.getByRole("searchbox").fill("Feb");
  await expect(chart.getByRole("button", { name: "Jan: -3" })).toBeHidden();
  await expect(chart.getByRole("button", { name: "Feb: 14" })).toBeVisible();
  await requestReport(page, "Table");
  const table = page.getByRole("region", { name: "Results" });
  await table.getByRole("button", { name: "Total" }).click();
  await expect(table.getByRole("row").nth(1)).toContainText("East");
  await table.getByRole("button", { name: "Total" }).click();
  await expect(table.getByRole("row").nth(1)).toContainText("West");
});
When("I page through the slides", async ({ page }) => {
  await requestReport(page, "Slides");
  const deck = page.getByRole("region", { name: "Review", exact: true });
  await deck.getByRole("button", { name: "Next slide" }).click();
  await expect(deck.getByText("Second slide")).toBeVisible();
  await deck.getByRole("button", { name: "Full screen" }).click();
  await deck.getByRole("button", { name: "Previous slide" }).press("ArrowLeft");
  await expect(deck.getByText("First slide")).toBeVisible();
  await deck.getByRole("button", { name: "Exit full screen" }).click();
  await expect(deck.getByRole("button", { name: "Full screen", exact: true })).toBeVisible();
});
Then("I can submit my decisions without losing my private draft", async ({ page }) => {
  await requestReport(page, "Form");
  const input = page.getByRole("textbox", { name: "Private question" });
  const form = page.getByRole("region", { name: "Decide" });
  await expect(form).toBeVisible();
  await input.fill("Also check the timeline");
  await form.getByRole("textbox", { name: "Owner" }).fill("Ada");
  await form.getByRole("combobox").selectOption("High");
  await form.getByRole("checkbox", { name: "Notify" }).check();
  await form.getByRole("button", { name: "Send to agent" }).click();
  await expect(page.getByText("Received Owner: Ada Priority: High Notify: Yes")).toBeVisible();
  await expect(input).toHaveValue("Also check the timeline");
});
When("I run the custom preview", async ({ page }) => {
  await requestReport(page, "Preview");
  await page.getByRole("button", { name: "View source" }).click();
  await expect(page.getByText("document.querySelector", { exact: false })).toBeVisible();
  await expect(page.locator('iframe[title="Sandboxed preview"]')).toHaveCount(0);
  const requests: string[] = [];
  await page.route("https://example.invalid/**", (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.getByRole("button", { name: "Run preview" }).click();
  const preview = page
    .frameLocator('iframe[title="Sandboxed preview"]')
    .frameLocator('iframe[title="Artifact"]');
  await preview.getByRole("button", { name: "Count" }).click();
  await expect(preview.locator("output")).toHaveText("1");
  expect(requests).toEqual([]);
});
Then(
  "the preview works in isolation and only its summary goes into the reply",
  async ({ page }) => {
    await page.getByRole("button", { name: "Stop preview" }).click();
    await expect(page.locator('iframe[title="Sandboxed preview"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Insert into reply" }).click();
    await expect(activePane(page).locator("[contenteditable=true]")).toHaveText(
      "A private counter.",
    );
  },
);

When("the agent pauses halfway through a comparison", async ({ page }) => {
  const finish = Promise.withResolvers<void>();
  const table =
    "**Comparison**\n\n| Criteria | First | Second |\n| --- | --- | --- |\n| Explicit rules | Yes | No |";
  const chat = page.getByRole("complementary", { name: "Private thread chat" });
  await open(page, {
    ...mockBackend(),
    ask: async ({ messageId }) => {
      await page.evaluate(
        ({ id, text }) => {
          for (const chunk of [text.slice(0, 23), text.slice(23)]) {
            window.dispatchEvent(
              new CustomEvent("horse:update", {
                detail: { type: "agentChunk", id, step: { kind: "message", text: chunk } },
              }),
            );
          }
        },
        { id: messageId, text: table },
      );
      await finish.promise;
      await page.evaluate((id) => {
        window.dispatchEvent(
          new CustomEvent("horse:update", {
            detail: { type: "chatTitle", id, title: "Compare business rules" },
          }),
        );
      }, messageId);
      return { answer: table + "\n| Coverage | Full | Partial |" };
    },
  });
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
  const question = chat.getByRole("textbox", { name: "Private question" });
  await question.fill("Which change expresses the domain more clearly?");
  await question.press("Enter");
  try {
    await expect(chat.getByRole("cell", { name: "No", exact: true })).toBeVisible();
    await expect(chat.getByRole("button", { name: "Insert into reply" })).toBeHidden();
  } finally {
    finish.resolve();
  }
});

Then("the completed comparison is ready to share", async ({ page }) => {
  const chat = page.getByRole("complementary", { name: "Private thread chat" });
  await expect(chat.getByRole("cell", { name: "Coverage" })).toBeVisible();
  await expect(chat.getByRole("button", { name: "Compare business rules" })).toBeVisible();
  await expect(chat.getByRole("button", { name: "Insert into reply" })).toBeEnabled();
});

When("I choose Claude for private chat titles", async ({ page }) => {
  await page.getByRole("combobox", { name: "Title generation" }).click();
  await page.getByRole("option", { name: "Custom model" }).click();
  const picker = page
    .getByRole("region", { name: "Chat titles" })
    .getByRole("button", { name: "Provider and model" });
  await picker.click();
  await page.getByRole("menuitem", { name: "Claude" }).click();
  await picker.click();
  await page.getByRole("menuitem", { name: "Sonnet" }).click();
  await expect(picker).toContainText("Sonnet");
});
When("I check and disable Claude", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Settings / Models" });
  await dialog.getByRole("button", { name: "Manage providers" }).click();
  await page.getByRole("button", { name: "Claude", exact: true }).click();
  await page.getByRole("button", { name: "Check connection" }).click();
  await expect(page.getByText("Session connected")).toBeVisible();
  await page.getByRole("checkbox", { name: "Enable Claude" }).uncheck();
  await page.getByRole("button", { name: "Models", exact: true }).click();
});
Then("Claude is unavailable for titles and Codex is still available for chat", async ({ page }) => {
  await expect(page.getByRole("region", { name: "Chat titles" })).toContainText(
    "Claude unavailable",
  );
  const picker = page
    .getByRole("region", { name: "Private chats" })
    .getByRole("button", { name: "Provider and model" });
  await picker.click();
  await expect(page.getByRole("menuitem", { name: "Claude" })).toBeDisabled();
  await expect(page.getByRole("menuitem", { name: "Codex" })).toBeEnabled();
});
