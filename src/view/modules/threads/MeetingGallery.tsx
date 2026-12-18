import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { meetingLayout } from "./meeting-layout";

export function MeetingGallery({
  items,
  strip = false,
}: {
  items: {
    key: string;
    ratio?: number;
    content: ReactNode;
  }[];
  strip?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize(entry.contentRect);
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const aspects = items.map(({ ratio }) => ratio ?? 16 / 9);
  const layout = strip ? [] : meetingLayout(aspects, size.width, size.height);
  return (
    <div
      ref={ref}
      className={
        strip
          ? "scroll-fade-x flex h-28 max-h-[30%] gap-2 overflow-x-auto"
          : "relative min-h-0 flex-1"
      }
    >
      {items.map(({ key, content }, i) => (
        <div
          key={key}
          className={strip ? "h-full min-w-36 shrink-0" : "absolute"}
          style={strip ? { aspectRatio: aspects[i] } : layout[i]}
        >
          {content}
        </div>
      ))}
    </div>
  );
}
