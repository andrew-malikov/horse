import type { MentionUser } from "@domain/thread";
import { ConversationServices, type Backend } from "@view/backend";
import { useContext, useEffect, useState } from "react";

type Lookup = Backend["mentionPeople"];
const pending = new WeakMap<Lookup, { handles: Set<string>; result: Promise<MentionUser[]> }>();

/** Share one username lookup across people mounted together. */
function mentionPerson(lookup: Lookup, handle: string) {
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

export function useMentionPerson(handle?: string) {
  const lookup = useContext(ConversationServices)?.mentionPeople;
  const [person, setPerson] = useState<MentionUser | null>();
  useEffect(() => {
    if (!lookup || !handle) return;
    let active = true;
    void mentionPerson(lookup, handle).then(
      (user) => {
        if (active) setPerson(user ?? null);
      },
      () => {
        if (active) setPerson(null);
      },
    );
    return () => {
      active = false;
    };
  }, [lookup, handle]);
  if (!lookup || !handle) return null;
  if (person && person.username.toLowerCase() !== handle.toLowerCase()) return undefined;
  return person;
}
