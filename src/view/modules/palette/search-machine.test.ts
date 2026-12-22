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

it("keeps the first page on failure and discards a retry after the query changes", async () => {
  const clock = new SimulatedClock();
  const retry = Promise.withResolvers<SearchResponse>();
  const page = { kind: "channel" as const, page: 1 };
  const result = (id: string) => ({
    results: [{ kind: "channel" as const, id, label: id }],
    incomplete: false,
    more: [page],
  });
  let attempts = 0;
  const actor = createActor(searchMachine, {
    clock,
    input: {
      initialQuery: "old",
      searchValues: async () => [],
      search: async (term, next) => {
        if (!next) return result(term);
        if (++attempts === 1) throw new Error("offline");
        return retry.promise;
      },
    },
  }).start();
  try {
    clock.increment(0);
    await waitFor(actor, (s) => !!searchView(s).more);
    actor.send({ type: "more", page });
    await waitFor(actor, (s) => !!s.context.pageError);
    expect(searchView(actor.getSnapshot()).results).toEqual(result("old").results);
    actor.send({ type: "more", page });
    actor.send({ type: "edit", input: "new", caret: 3 });
    clock.increment(550);
    await waitFor(actor, (s) => searchView(s).results[0]?.id === "new");
    retry.resolve(result("late"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(searchView(actor.getSnapshot()).results).toEqual(result("new").results);
  } finally {
    actor.stop();
  }
});
