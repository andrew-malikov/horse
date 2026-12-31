import { format } from "date-fns";
import { Globe, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@view/components/ui/button";
import { PopoverContent } from "@view/components/ui/popover";
import { cn } from "@view/lib/tw";

export const scheduleField =
  "min-w-0 rounded-lg bg-foreground/6 px-2.5 py-2 outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-workspace-focus focus-visible:ring-inset";

export function SchedulePopoverContent({
  className,
  ...props
}: ComponentProps<typeof PopoverContent>) {
  return (
    <PopoverContent
      sideOffset={8}
      className={cn(
        "max-h-(--radix-popover-content-available-height) overflow-y-auto overscroll-contain rounded-2xl border-0 p-2 text-[13px] shadow-2xl dark:ring-1 dark:ring-white/10",
        className,
      )}
      {...props}
    />
  );
}

export function ScheduleForm({
  header,
  children,
  submit,
  disabled,
  busy,
  onClose,
  onSubmit,
}: {
  header: ReactNode;
  children: ReactNode;
  submit: string;
  disabled: boolean;
  busy?: boolean;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <form
      onKeyDown={(event) => {
        if (
          event.key === "Enter" &&
          (event.metaKey || event.ctrlKey) &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.requestSubmit();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && !busy) onSubmit();
      }}
    >
      <fieldset disabled={busy} inert={busy} className="grid min-w-0 grid-cols-1 gap-2">
        <div className="bg-foreground/6 flex h-10.5 items-center gap-2.5 rounded-lg pr-1.5 pl-3 text-sm font-medium has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-workspace-focus has-[input:focus-visible]:ring-inset [&>svg]:size-4 [&>svg]:text-muted-foreground">
          {header}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground ml-auto"
            aria-label="Close"
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
        {children}
        <div className="flex items-center justify-between pt-1 pr-0.5 pb-0.5 pl-2.5">
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <Globe className="size-3.5" />
            Local time
          </span>
          <Button
            type="submit"
            size="sm"
            className="gap-3 rounded-lg text-[13px]"
            disabled={disabled}
            aria-keyshortcuts="Meta+Enter Control+Enter"
          >
            {submit}
            <kbd aria-hidden className="font-sans text-[11px] opacity-65">
              {navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl+"}↵
            </kbd>
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

export function ScheduleInput({
  type,
  label,
  value,
  onChange,
}: {
  type: "date" | "time";
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <input
      type={type}
      required
      aria-label={label}
      className={cn(
        scheduleField,
        "h-8 px-1.5 py-1 text-xs font-medium tabular-nums",
        type === "date"
          ? "flex-1"
          : "w-26 max-[410px]:w-19 max-[410px]:[&::-webkit-calendar-picker-indicator]:hidden",
      )}
      value={format(value, type === "date" ? "yyyy-MM-dd" : "HH:mm")}
      onChange={(event) => {
        const raw = event.currentTarget.value;
        if (!raw) return;
        const next = new Date(value);
        if (type === "time") {
          next.setHours(Number(raw.slice(0, 2)), Number(raw.slice(3)), 0, 0);
        } else {
          const date = new Date(raw + "T00:00");
          next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
        }
        onChange(+next);
      }}
    />
  );
}
