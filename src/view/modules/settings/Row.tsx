import type { ReactNode } from "react";

export function Row({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 @lg:gap-6">
      <div className="min-w-[min(10rem,100%)] flex-1 space-y-1 break-words">
        <label htmlFor={id} className="text-[13px] font-medium">
          {title}
        </label>
        <p className="text-muted-foreground text-xs leading-relaxed">{description}</p>
      </div>
      {children}
    </div>
  );
}
