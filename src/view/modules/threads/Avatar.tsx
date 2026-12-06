import { Avatar as AvatarRoot, AvatarFallback, AvatarImage } from "@view/components/ui/avatar";
import { cn } from "@view/lib/tw";

import { hue } from "./format";

/** A picture, or the name's initials on a color of its own when there is none or it fails to load. */
export function Avatar({
  name,
  src,
  className,
}: {
  name: string;
  src?: string;
  className?: string;
}) {
  const h = hue(name);
  // Decorative: the name is always shown next to it.
  return (
    <AvatarRoot aria-hidden className={cn("rounded", className)}>
      <AvatarImage src={src} alt="" className="object-cover" />
      <AvatarFallback
        className="rounded-none text-[length:inherit] font-bold"
        style={{ color: `oklch(0.7 0.17 ${h})`, background: `oklch(0.7 0.17 ${h} / 15%)` }}
      >
        {name.slice(0, 2).toUpperCase()}
      </AvatarFallback>
    </AvatarRoot>
  );
}
