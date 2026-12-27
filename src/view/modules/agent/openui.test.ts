import { it, expect } from "vitest";
import { richAnswer, shareText } from "./openui";

it("keeps the summary and pairs each selectable action with its post", () => {
  const text =
    'Two owners.\n\n```openui\nroot = Actions([["Alice: review", "a1"], ["Bob: ship", "b2"]])\n```';
  expect(richAnswer(text)).toEqual({
    summary: "Two owners.",
    panel: {
      kind: "Actions",
      items: [
        ["Alice: review", "a1"],
        ["Bob: ship", "b2"],
      ],
    },
  });
});
it("keeps unsupported, incomplete or invalid output as Markdown", () => {
  for (const code of [
    'root = Chart("Traffic","line",[["Mon", 2+3]])',
    'root = Table("Regions",["Zone","Count"],[["West"]])',
    'root = Slides("Deck",[])',
    'root = Form("Confirm",[["Proceed","execute"]])',
    'root = Timeline("Release",[["Today","Ship"]])\nother = 42',
    'root = Button("Delete")',
    'root = Actions([["Call", "a1"]',
    'root = Actions([["Click", "https://example.com"]])',
  ]) {
    expect(richAnswer("```openui\n" + code + "\n```")).toBeUndefined();
  }
});

it("keeps ordinary HTML examples and incomplete or non-final previews inert", () => {
  const html = "<button>Test</button>";
  const block = "```artifact\n" + html + "\n```";
  expect(richAnswer(block.replace("artifact", "html"))).toBeUndefined();
  expect(richAnswer(block.slice(0, -1))).toBeUndefined();
  expect(richAnswer(block + "\nThis is an example.")).toBeUndefined();
  const { summary, panel } = richAnswer("Try this.\n\n" + block)!;
  expect(shareText(summary, panel)).toBe("Try this.");
});

it("keeps the order of events and branches when sharing a visual as text", () => {
  const render = (call: string) => {
    const { summary, panel } = richAnswer("```openui\nroot = " + call + "\n```")!;
    return shareText(summary, panel);
  };
  expect(render('Timeline("Plan",[["Mon","Review"],["Tue","Ship"]])')).toContain(
    "Mon — Review\nTue — Ship",
  );
  expect(render('Diagram("Checks",[["Build","Test"],["Build","Lint"]])')).toContain(
    "Build → Test\nBuild → Lint",
  );
});
