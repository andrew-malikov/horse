import { useState } from "react";

export function useSelection(activeId?: string) {
  const [selection, setSelection] = useState<string[] | null>(null);
  const [anchor, setAnchor] = useState<string>();

  function select(ids: string[] | null) {
    setAnchor(ids?.length === 1 ? ids[0] : undefined);
    setSelection(ids);
  }

  function toggleItem(id: string, range?: string[]) {
    const from = selection ? anchor : activeId;
    if (range && from !== undefined) {
      const start = range.indexOf(from);
      const end = range.indexOf(id);
      if (start >= 0 && end >= 0) {
        const span = range.slice(Math.min(start, end), Math.max(start, end) + 1);
        setAnchor(from);
        setSelection([...new Set([...(selection ?? []), ...span])]);
        return;
      }
    }
    setAnchor(id);
    setSelection(
      selection?.includes(id)
        ? selection.filter((item) => item !== id)
        : [...(selection ?? []), id],
    );
  }

  return { selection, select, toggleItem };
}
