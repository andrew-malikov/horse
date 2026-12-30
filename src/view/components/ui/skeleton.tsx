import { cn } from "@view/lib/tw";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-foreground/10 dark:bg-foreground/20", className)}
      {...props}
    />
  );
}

export { Skeleton };
