import { Skeleton } from "@view/components/ui/skeleton";
import { cn } from "@view/lib/tw";

export function ListSkeleton({ threads = false }: { threads?: boolean }) {
  return (
    <div role="status" className="loading-placeholder overflow-hidden px-4 pt-1">
      <span className="sr-only">{threads ? "Loading threads" : "Loading channels"}</span>
      {[52, 71, 44, 62, 54, 77, 43, 64, 49, 61, 38, 57].map((width) => (
        <div
          key={width}
          className={cn(
            "flex gap-2",
            threads ? "h-14 flex-col justify-center" : "h-10 items-center",
          )}
        >
          {threads ? (
            <Skeleton className="h-2 w-1/3" />
          ) : (
            <Skeleton className="size-5 rounded-[25%]" />
          )}
          <Skeleton className="h-2.5" style={{ width: width + "%" }} />
        </div>
      ))}
    </div>
  );
}

export function MessageSkeleton({
  thread = false,
  className,
}: {
  thread?: boolean;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "loading-placeholder flex flex-col gap-6 overflow-hidden px-5 py-5",
        !thread && "justify-end",
        className,
      )}
    >
      <span className="sr-only">{thread ? "Loading replies" : "Loading messages"}</span>
      {(thread ? [75, 48, 61] : [58, 81, 42, 69, 54, 77]).map((width) => (
        <div key={width} className="flex shrink-0 gap-2.5">
          <Skeleton className="size-8 rounded-[25%]" />
          <div className="flex flex-1 flex-col gap-2.5 pt-1">
            <Skeleton className="h-2.5 w-24 max-w-1/2 bg-foreground/15 dark:bg-foreground/30" />
            <Skeleton className="h-2.5" style={{ width: width + "%" }} />
            {width > 65 && <Skeleton className="h-2.5 w-1/3" />}
          </div>
        </div>
      ))}
    </div>
  );
}
