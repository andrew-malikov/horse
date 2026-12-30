import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";

import { Button } from "@view/components/ui/button";
import { Calendar } from "@view/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@view/components/ui/select";

function TimeSelect({
  label,
  value,
  count,
  onChange,
}: {
  label: string;
  value: string;
  count: number;
  onChange: (value: number) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(Number(next))}>
      <SelectTrigger size="sm" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" className="min-w-0 max-h-56">
        {Array.from({ length: count }, (_, index) => {
          const option = String(index).padStart(2, "0");
          return (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

export function TimeFields({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const date = new Date(value);
  return (
    <>
      <TimeSelect
        label="Hour"
        count={24}
        value={format(date, "HH")}
        onChange={(hour) => onChange(new Date(value).setHours(hour, date.getMinutes(), 0, 0))}
      />
      :
      <TimeSelect
        label="Minute"
        count={60}
        value={format(date, "mm")}
        onChange={(minute) => onChange(new Date(value).setMinutes(minute, 0, 0))}
      />
    </>
  );
}

export function DateTimePicker({
  label,
  value,
  invalid,
  onChange,
}: {
  label: string;
  value: number;
  invalid?: boolean;
  onChange: (next: number) => void;
}) {
  const date = new Date(value);
  const display = format(date, "MMM d, yyyy · HH:mm");
  return (
    <Popover modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={label + " " + display}
          aria-invalid={invalid}
          className="w-full justify-between font-normal tabular-nums"
        >
          {display}
          <CalendarIcon className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        align="start"
        collisionPadding={8}
        className="w-auto max-h-(--radix-popover-content-available-height) overflow-y-auto p-0"
      >
        <Calendar
          mode="single"
          required
          autoFocus
          weekStartsOn={1}
          defaultMonth={date}
          selected={date}
          onSelect={(day) =>
            onChange(new Date(day).setHours(date.getHours(), date.getMinutes(), 0, 0))
          }
        />
        <div className="flex items-center gap-2 border-t p-3 text-sm tabular-nums">
          <span className="mr-auto">Time</span>
          <TimeFields value={value} onChange={onChange} />
        </div>
      </PopoverContent>
    </Popover>
  );
}
