import { addDays, addMonths, format } from "date-fns";
import {
  CalendarDays,
  Check,
  ChevronDown,
  Minus,
  Plus,
  Repeat2,
  SlidersHorizontal,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { monday } from "@domain/calendar";
import { Button } from "@view/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@view/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { cn } from "@view/lib/tw";
import {
  dayNames,
  defaultWeekly,
  previewSummary,
  repeatLabel,
  repeatOptions,
  selectedDays,
  toggleDay,
  type Recurrence,
} from "@domain/recurrence";

type Options = { start: number; rule: Recurrence; setRule: (next: Recurrence) => void };
const focus =
  "outline-none focus-visible:ring-2 focus-visible:ring-workspace-focus focus-visible:ring-inset";
const muted = "text-xs font-medium text-muted-foreground";

function Stepper({
  label,
  value,
  max,
  change,
  children,
}: {
  label: string;
  value: number;
  max: number;
  change: (n: number) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex h-8 min-w-36 w-[57%] items-center rounded-lg bg-foreground/6 text-xs font-medium tabular-nums">
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="size-8 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
        aria-label={"Decrease " + label.toLowerCase()}
        disabled={value <= 1}
        onClick={() => change(value - 1)}
      >
        <Minus className="size-3.5" />
      </Button>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-0.5">
        <input
          aria-label={label}
          className={cn(
            focus,
            "h-6 w-[2.5ch] rounded text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none",
          )}
          type="number"
          min={1}
          max={max}
          value={value}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          onChange={(e) => change(Math.min(max, Math.max(1, Math.trunc(Number(e.target.value)))))}
        />
        {children}
      </div>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="size-8 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
        aria-label={"Increase " + label.toLowerCase()}
        disabled={value >= max}
        onClick={() => change(value + 1)}
      >
        <Plus className="size-3.5" />
      </Button>
    </div>
  );
}

function RuleEditor({ rule, start, setRule }: Options) {
  const days = selectedDays(rule, start);
  return (
    <div className="grid gap-2 border-y border-foreground/8 mx-2.5 py-2">
      <div className="flex items-center justify-between">
        <span className={muted}>Every</span>
        <Stepper
          label="Repeat interval"
          value={rule.every}
          max={30}
          change={(every) => setRule({ ...rule, every })}
        >
          <div className="relative">
            <select
              className={cn(
                focus,
                "h-6 cursor-pointer field-sizing-content appearance-none rounded pr-4",
              )}
              aria-label="Repeat unit"
              value={rule.unit}
              onChange={(e) => setRule({ ...rule, unit: e.target.value as Recurrence["unit"] })}
            >
              {["day", "week", "month"].map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                  {rule.every !== 1 && "s"}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-0 top-1.5 size-3 text-muted-foreground" />
          </div>
        </Stepper>
      </div>
      {rule.unit === "week" && (
        <div className="grid grid-cols-7 gap-1" role="group" aria-label="Repeat on">
          {dayNames.map((day, i) => {
            const name = format(addDays(monday(new Date(start)), i), "EEEE");
            const selected = days.includes(i);
            return (
              <button
                key={day}
                type="button"
                title={name}
                aria-label={name}
                aria-pressed={selected}
                aria-disabled={selected && days.length === 1}
                className={cn(
                  focus,
                  "h-8 rounded-lg text-xs font-medium text-muted-foreground hover:bg-foreground/8 aria-pressed:font-semibold aria-pressed:bg-blue-400/20 aria-pressed:text-blue-900 dark:aria-pressed:text-blue-200 aria-pressed:inset-ring aria-pressed:inset-ring-blue-400/50",
                )}
                onClick={() => setRule(toggleDay(start, rule, i))}
              >
                {day}
              </button>
            );
          })}
        </div>
      )}
      <div className="flex h-8 items-center justify-between">
        <div className="relative">
          <select
            aria-label="Series ends"
            value={rule.end}
            className={cn(
              focus,
              muted,
              "-ml-1 h-8 cursor-pointer field-sizing-content appearance-none rounded-md pl-1 pr-4 hover:text-foreground",
            )}
            onChange={({ target: { value } }) => {
              if (value === "never") setRule({ ...rule, end: "never" });
              else if (value === "after")
                setRule({ ...rule, end: "after", count: defaultWeekly.count });
              else
                setRule({ ...rule, end: "on", until: format(addMonths(start, 1), "yyyy-MM-dd") });
            }}
          >
            <option value="after">Ends after</option>
            <option value="on">Ends on</option>
            <option value="never">Never ends</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-0 top-2.5 size-3 text-muted-foreground" />
        </div>
        {rule.end === "after" && (
          <Stepper
            label="Number of meetings"
            value={rule.count}
            max={99}
            change={(count) => setRule({ ...rule, count })}
          >
            <span>{rule.count === 1 ? "meeting" : "meetings"}</span>
          </Stepper>
        )}
        {rule.end === "on" && (
          <input
            type="date"
            min={format(start, "yyyy-MM-dd")}
            value={rule.until}
            aria-label="Last date"
            className={cn(
              focus,
              "h-8 w-[57%] rounded-lg bg-foreground/6 px-2 text-xs font-medium tabular-nums",
            )}
            onChange={(e) => {
              if (e.target.value) setRule({ ...rule, until: e.target.value });
            }}
          />
        )}
      </div>
    </div>
  );
}

function SeriesPreview({ list, rule, edit }: { list: number[]; rule: Recurrence; edit: boolean }) {
  const summary = previewSummary(list, rule, edit);
  if (!summary)
    return (
      <div role="alert" className="px-2.5 pb-2 text-xs text-amber-700 dark:text-amber-300">
        Choose an end date that includes a meeting.
      </div>
    );
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            focus,
            "group flex w-full items-center gap-1.5 rounded-b-lg px-2.5 pb-2.5 text-left text-xs text-muted-foreground hover:text-foreground",
            edit && "pt-2",
          )}
          aria-label={"View meeting dates, " + summary.text}
        >
          <CalendarDays className="size-3.5 shrink-0" />
          <span aria-live="polite" className="flex-1 tabular-nums">
            {summary.text}
          </span>
          <span className="shrink-0 font-medium text-blue-700 dark:text-blue-300 group-hover:underline">
            View dates
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Series dates"
        side="top"
        align="end"
        collisionPadding={12}
        className="w-56 rounded-xl p-1 shadow-xl"
      >
        <div className="px-2 py-2 text-xs font-medium">{summary.title}</div>
        <ol className="max-h-56 overflow-y-auto overscroll-contain border-t py-1 text-xs tabular-nums">
          {list.map((d, i) => (
            <li key={d} className="flex items-center gap-3 rounded px-2 py-1.5">
              <span className="w-4 text-right text-muted-foreground">{i + 1}</span>
              {format(d, "EEE, MMM d, yyyy")}
              <span className="ml-auto text-muted-foreground">{format(d, "HH:mm")}</span>
            </li>
          ))}
        </ol>
      </PopoverContent>
    </Popover>
  );
}

export function RepeatField({
  start,
  rule,
  setRule,
  preview,
}: {
  start: number;
  rule?: Recurrence;
  setRule: (next?: Recurrence) => void;
  preview: number[];
}) {
  const [edit, setEdit] = useState(false);
  const choices = repeatOptions(rule);
  const description = repeatLabel(start, rule);
  const custom = !choices.some((choice) => repeatLabel(start, choice) === description);
  return (
    <div className="grid grid-cols-[4rem_minmax(0,1fr)] gap-2 max-[400px]:grid-cols-1">
      <span className={cn(muted, "pl-2 pt-2 max-[400px]:sr-only")}>Repeat</span>
      <div className="rounded-lg bg-foreground/6">
        <div className="flex items-center">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  focus,
                  "flex min-h-9 flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-foreground/5",
                )}
                aria-label={"Repeat: " + description}
              >
                <Repeat2
                  className={cn(
                    "size-4 shrink-0",
                    rule ? "text-blue-700 dark:text-blue-300" : "text-muted-foreground",
                  )}
                />
                <span className="flex-1 font-medium">{description}</span>
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              align="start"
              collisionPadding={10}
              className="max-h-(--radix-dropdown-menu-content-available-height) w-64 overflow-auto rounded-xl shadow-xl"
            >
              {choices.map((choice) => {
                const name = repeatLabel(start, choice);
                return (
                  <DropdownMenuItem
                    key={name}
                    className="rounded-lg px-2.5 py-2 text-[13px]"
                    onSelect={() => {
                      setRule(choice);
                      setEdit(false);
                    }}
                  >
                    {name}
                    {name === description && (
                      <Check className="ml-auto size-3.5 text-blue-700 dark:text-blue-300" />
                    )}
                  </DropdownMenuItem>
                );
              })}
              <div className="mx-1 my-1 border-t" />
              <DropdownMenuItem
                className="rounded-lg px-2.5 py-2 text-[13px]"
                onSelect={() => {
                  if (!rule) setRule(defaultWeekly);
                  setEdit(true);
                }}
              >
                Custom…{" "}
                {custom ? (
                  <Check className="ml-auto size-3.5 text-blue-700 dark:text-blue-300" />
                ) : (
                  <SlidersHorizontal className="ml-auto size-3.5" />
                )}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {rule && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="mr-1 size-7 text-muted-foreground aria-expanded:bg-blue-400/15 aria-expanded:text-blue-700 dark:aria-expanded:text-blue-300"
              title={edit ? "Hide repeat options" : "Edit repeat options"}
              aria-label="Repeat options"
              aria-expanded={edit}
              onClick={() => setEdit(!edit)}
            >
              <SlidersHorizontal className="size-3.5" />
            </Button>
          )}
        </div>
        {rule && edit && <RuleEditor start={start} rule={rule} setRule={setRule} />}
        {rule && <SeriesPreview list={preview} rule={rule} edit={edit} />}
      </div>
    </div>
  );
}
