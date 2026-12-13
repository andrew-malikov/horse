import { Slider as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@view/lib/tw";

export function Slider({
  className,
  "aria-label": label,
  ...props
}: ComponentProps<typeof Primitive.Root>) {
  return (
    <Primitive.Root
      className={cn("relative flex h-6 w-full touch-none items-center select-none", className)}
      {...props}
    >
      <Primitive.Track className="relative h-1.5 w-full overflow-hidden rounded-full bg-blue-500/20">
        <Primitive.Range className="absolute h-full bg-blue-500" />
      </Primitive.Track>
      <Primitive.Thumb
        aria-label={label}
        className="block size-3.5 rounded-full border border-blue-500 bg-background shadow-sm outline-none hover:ring-4 hover:ring-blue-500/20 focus-visible:ring-4 focus-visible:ring-blue-500/30"
      />
    </Primitive.Root>
  );
}
