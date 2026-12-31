import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";

function PreviewArrow({
  direction,
  step,
}: {
  direction: "previous" | "next";
  step: (forward: boolean) => void;
}) {
  const forward = direction === "next";
  return (
    <Button
      variant="secondary"
      size="icon-sm"
      className={cn(
        "absolute top-1/2 -translate-y-1/2 rounded-full border bg-background text-foreground shadow-md hover:bg-muted",
        forward ? "right-2" : "left-2",
      )}
      aria-label={forward ? "Next preview" : "Previous preview"}
      onClick={() => step(forward)}
    >
      {forward ? <ChevronRight /> : <ChevronLeft />}
    </Button>
  );
}

export function PreviewStrip({
  children,
  posts = false,
  grouped = false,
  label = "Image previews",
}: {
  children: ReactNode;
  posts?: boolean;
  grouped?: boolean;
  label?: string;
}) {
  const Row = posts ? "ol" : "div";
  const row = useRef<HTMLElement | null>(null);
  const [before, setBefore] = useState(false);
  const [after, setAfter] = useState(false);

  function observe(node: HTMLElement | null) {
    row.current = node;
    if (!node) return;
    const update = () => {
      setBefore(node.scrollLeft > 1);
      setAfter(node.scrollWidth - node.clientWidth - node.scrollLeft > 1);
    };
    const observer = new ResizeObserver(update);
    observer.observe(node);
    for (const child of node.children) observer.observe(child);
    node.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", update);
    };
  }

  function step(forward: boolean) {
    const node = row.current!;
    const items = Array.from(node.children, (child) => child.getBoundingClientRect().left);
    const stops = items.map((left) => left - items[0]!);
    const left = forward
      ? stops.find((x) => x > node.scrollLeft + 1)
      : stops.findLast((x) => x < node.scrollLeft - 1);
    node.scrollTo({ left: left ?? (forward ? node.scrollWidth : 0) });
  }

  return (
    <div className={cn("relative", posts ? "-mx-5" : "mt-2 -ms-15.5 -me-5")}>
      <Row
        ref={observe}
        role={posts ? undefined : "group"}
        aria-label={label}
        tabIndex={0}
        className={cn(
          "scroll-fade-x flex items-start gap-2 overflow-x-auto pe-5 pb-1 motion-safe:scroll-smooth *:shrink-0",
          posts && !grouped ? "ps-5" : "ps-15.5",
        )}
      >
        {children}
      </Row>
      {before && <PreviewArrow direction="previous" step={step} />}
      {after && <PreviewArrow direction="next" step={step} />}
    </div>
  );
}
