import { useState } from "react";

export function useSelection() {
  const [selection, setSelection] = useState<string[] | null>(null);
  const [anchor, setAnchor] = useState<string>();

  function select(ids: string[] | null) {
    setAnchor(undefined);
    setSelection(ids);
  }

  function toggleItem(id: string, range?: string[]) {
    if (!selection) return;
    if (range && anchor !== undefined) {
      const start = range.indexOf(anchor);
      const end = range.indexOf(id);
      if (start >= 0 && end >= 0) {
        const span = range.slice(Math.min(start, end), Math.max(start, end) + 1);
        setSelection([...new Set([...selection, ...span])]);
        return;
      }
    }
    setAnchor(id);
    setSelection(
      selection.includes(id) ? selection.filter((item) => item !== id) : [...selection, id],
    );
  }

  return { selection, select, toggleItem };
}
