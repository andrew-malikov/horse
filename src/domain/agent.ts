export type AgentStep =
  | { kind: "message" | "thought"; id?: string; text: string }
  | {
      kind: "tool";
      id: string;
      app?: string;
      title?: string;
      status?: "pending" | "in_progress" | "completed" | "failed";
    };

export type AgentWork = {
  startedAt: number;
  finishedAt?: number;
  steps: readonly AgentStep[];
};

export type AgentVisual = { title: string; html: string; height: number };

export type AgentReply = {
  answer: string;
  work?: AgentWork;
  visuals?: readonly AgentVisual[];
};

/** Tool updates revise the original row, even when another message has started. */
export function appendStep(steps: readonly AgentStep[], step: AgentStep): AgentStep[] {
  if (step.kind === "tool") {
    const index = steps.findIndex((s) => s.kind === "tool" && s.id === step.id);
    if (index >= 0) return steps.with(index, { ...steps[index], ...step });
  } else {
    const last = steps.at(-1);
    if (last?.kind === step.kind && last.id === step.id)
      return [...steps.slice(0, -1), { ...step, text: last.text + step.text }];
  }
  return [...steps, step];
}

/** Only the trailing message is a candidate answer. A later tool call makes it commentary. */
export function splitReply(steps: readonly AgentStep[]) {
  const last = steps.at(-1);
  return last?.kind === "message"
    ? { answer: last.text, activity: steps.slice(0, -1) }
    : { answer: "", activity: steps };
}
