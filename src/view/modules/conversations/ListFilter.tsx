import { Search, X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { Button } from "@view/components/ui/button";
import { SidebarInput } from "@view/components/ui/sidebar";
import { cn } from "@view/lib/tw";
import type { Deck } from "./deck";

export function useListFilter(layout: Deck["layout"]) {
  const [query, update] = useState(layout.query);
  function setQuery(value: string) {
    layout.filter(value);
    update(value);
  }
  return { query, setQuery };
}

export function ListFilter({
  kind,
  query,
  setQuery,
  selecting,
  children,
}: ReturnType<typeof useListFilter> & {
  kind: "channel" | "thread";
  selecting: boolean;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="mb-1 flex min-h-11 shrink-0 flex-wrap items-center gap-1 px-2 py-1">
      <div className="relative min-w-[min(100%,7rem)] flex-1">
        <Search
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 @max-[12rem]:hidden -translate-y-1/2 size-4"
        />
        <SidebarInput
          ref={input}
          aria-label={`Filter ${kind}s`}
          placeholder={`Find ${kind}`}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !selecting && query) {
              event.stopPropagation();
              setQuery("");
            }
          }}
          className={cn("pl-8 @max-[12rem]:pl-2", query && "pr-8")}
        />
        {query && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Clear filter"
            className="absolute top-1/2 right-1.5 -translate-y-1/2"
            onClick={() => {
              setQuery("");
              input.current?.focus();
            }}
          >
            <X />
          </Button>
        )}
      </div>
      <div className="flex gap-1">{children}</div>
    </div>
  );
}
