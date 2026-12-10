import { expect, it, vi } from "vitest";
import { createActor, SimulatedClock, waitFor } from "xstate";

import type { SearchResponse, SearchSuggestion } from "@domain/search";
import type { Backend } from "@view/backend";
import { searchMachine, searchView } from "./search-machine";

it("keeps search results and current filter suggestions when an older lookup finishes", async () => {
  const clock = new SimulatedClock();
  const oldValues = Promise.withResolvers<SearchSuggestion[]>();
  const newValues = Promise.withResolvers<SearchSuggestion[]>();
  const result = Promise.withResolvers<SearchResponse>();
  const searchValues = vi.fn<Backend["searchValues"]>(({ term }) =>
    term === "de" ? oldValues.promise : newValues.promise,
  );
  const actor = createActor(searchMachine, {
    clock,
    input: {
      initialQuery: "",
      search: () => result.promise,
      searchValues,
    },
  }).start();
  const view = () => searchView(actor.getSnapshot());
  const edit = (input: string) => actor.send({ type: "edit", input, caret: input.length });

  try {
    edit("in:de");
    clock.increment(250);
    edit("in:ag");
    clock.increment(250);
    expect(searchValues).toHaveBeenCalledWith({ kind: "channel", term: "de" });
    newValues.resolve([{ value: "agents", label: "agents" }]);
    await waitFor(actor, (snapshot) => searchView(snapshot).suggestions.length > 0);
    expect(view().status).toBeUndefined();

    clock.increment(300);
    result.resolve({
      results: [{ kind: "message", id: "1", label: "Hello", author: "Alice", at: 0 }],
      incomplete: false,
    });
    await waitFor(actor, (snapshot) => searchView(snapshot).results.length > 0);

    oldValues.resolve([{ value: "design", label: "design" }]);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(view().suggestions.map(({ value }) => value)).toEqual(["agents"]);
    expect(view().results.map(({ id }) => id)).toEqual(["1"]);
  } finally {
    actor.stop();
  }
});
