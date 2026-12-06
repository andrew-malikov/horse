import { cn } from "@view/lib/tw";

import { hue } from "./format";

/** A picture, or the name's initials on a color of its own when there is none. */
export function Avatar({
  name,
  src,
  className,
}: {
  name: string;
  src?: string;
  className?: string;
}) {
  // Decorative: the name is always shown next to it.
  if (src)
    return <img src={src} alt="" className={cn("shrink-0 rounded object-cover", className)} />;
  const h = hue(name);
  return (
    <span
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center rounded font-bold", className)}
      style={{ color: `oklch(0.7 0.17 ${h})`, background: `oklch(0.7 0.17 ${h} / 15%)` }}
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}
