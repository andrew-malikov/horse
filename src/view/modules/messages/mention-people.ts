import type { MentionUser } from "@domain/thread";
import type { Backend } from "@view/backend";

type Lookup = Backend["mentionPeople"];
const pending = new WeakMap<Lookup, { handles: Set<string>; result: Promise<MentionUser[]> }>();

/** Share one username lookup across the mentions mounted together. */
export function mentionPerson(lookup: Lookup, handle: string) {
  let batch = pending.get(lookup);
  if (!batch) {
    const handles = new Set<string>();
    const result = Promise.resolve().then(() => {
      pending.delete(lookup);
      return lookup([...handles]);
    });
    batch = { handles, result };
    pending.set(lookup, batch);
  }
  const name = handle.toLowerCase();
  batch.handles.add(name);
  return batch.result.then((people) =>
    people.find((person) => person.username.toLowerCase() === name),
  );
}
