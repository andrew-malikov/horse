import { Check, ChevronDown, Hash, UserRound } from "lucide-react";
import { type ComponentProps, useEffect, useState } from "react";
import { useConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@view/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger, popoverCard } from "@view/components/ui/popover";

type Option = { text: string; value: string };

export function BotMenu({
  label,
  title,
  disabled,
  initial,
  options,
  source,
  choose,
  name,
  placeholder,
  className,
  onChange,
  ...trigger
}: {
  label: string;
  title?: string;
  disabled?: boolean;
  initial?: string;
  options?: readonly Option[];
  source?: "users" | "channels";
  choose?: (value: string) => Promise<boolean>;
  name?: string;
  placeholder?: string;
  onChange?: () => void;
} & Pick<ComponentProps<"button">, "id" | "className" | "aria-invalid" | "aria-describedby">) {
  const { searchValues } = useConversationServices();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Option>();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Option[]>();
  const [error, setError] = useState(false);
  function search(term: string) {
    setQuery(term);
    setResults(undefined);
    setError(false);
  }
  useEffect(() => {
    if (!open || !source) return;
    let active = true;
    const timer = setTimeout(() => {
      searchValues({
        kind: source === "users" ? "person" : "channel",
        term: query,
        byId: true,
      }).then(
        (matches) => {
          if (active)
            setResults(
              matches.map(({ label: text, value, detail }) => ({
                text: detail ? text + " · " + detail : text,
                value,
              })),
            );
        },
        () => {
          if (active) setError(true);
        },
      );
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query, source, searchValues]);
  const current = selected ?? options?.find((item) => item.value === initial);
  const value = current?.text || initial;
  const Icon = source === "users" ? UserRound : Hash;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        search("");
      }}
    >
      {name && <input type="hidden" name={name} value={current?.value ?? initial ?? ""} />}
      <PopoverTrigger asChild>
        <Button
          {...trigger}
          type="button"
          variant={name ? "ghost" : "outline"}
          size="sm"
          title={title}
          disabled={disabled}
          aria-label={label}
          className={className ?? "max-w-full min-w-40 justify-between text-xs"}
        >
          {name && <Icon className="text-muted-foreground" />}
          <span className={name && !value ? "text-muted-foreground truncate" : "truncate"}>
            {value || placeholder || label}
          </span>
          <ChevronDown className="ml-auto size-4 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={8}
        className={`${popoverCard} w-[max(17rem,var(--radix-popover-trigger-width))]`}
      >
        <Command
          label={label}
          shouldFilter={!source}
          className="gap-1.5 [&_[data-slot=command-input-wrapper]]:rounded-lg [&_[data-slot=command-input-wrapper]]:border-0 [&_[data-slot=command-input-wrapper]]:bg-foreground/6"
        >
          <CommandInput
            className="text-[13px]"
            placeholder={placeholder || label}
            value={query}
            onValueChange={search}
          />
          <CommandList className="max-h-[min(14rem,calc(var(--radix-popover-content-available-height)-4rem))]">
            <CommandEmpty>
              {error ? "Search failed" : source && !results ? "Searching…" : "No matches"}
            </CommandEmpty>
            {(source ? results : options)?.map((option) => (
              <CommandItem
                key={option.value}
                className="min-h-8 rounded-md text-[13px] data-[selected=true]:bg-foreground/6 dark:data-[selected=true]:workspace-active"
                value={option.value}
                keywords={[option.text]}
                onSelect={async () => {
                  setOpen(false);
                  if (!choose || (await choose(option.value))) {
                    setSelected(option);
                    onChange?.();
                  }
                }}
              >
                <span className="truncate">{option.text}</span>
                {option.value === (current?.value ?? initial) && <Check className="ml-auto" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
