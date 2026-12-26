import { useEffect, useState } from "react";

export function useSelection(activeId?: string, { captureEscape = false } = {}) {
  const [selection, setSelection] = useState<string[] | null>(null);
  const [anchor, setAnchor] = useState<string>();

  useEffect(() => {
    if (!selection) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setSelection(null);
    }
    window.addEventListener("keydown", onKeyDown, captureEscape);
    return () => window.removeEventListener("keydown", onKeyDown, captureEscape);
  }, [selection, captureEscape]);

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
    const next = selection?.includes(id)
      ? selection.filter((item) => item !== id)
      : [...(selection ?? []), id];
    setAnchor(id);
    setSelection(next.length ? next : null);
  }

  return { selection, select, toggleItem };
}
