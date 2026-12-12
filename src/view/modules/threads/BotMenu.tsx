import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { useConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@view/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";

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
}: {
  label: string;
  title?: string;
  disabled?: boolean;
  initial?: string;
  options?: readonly Option[];
  source?: "users" | "channels";
  choose?: (value: string) => Promise<boolean>;
  name?: string;
}) {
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
          type="button"
          variant="outline"
          size="sm"
          title={title}
          disabled={disabled}
          aria-label={label}
          className="max-w-full min-w-40 justify-between text-xs"
        >
          <span className="truncate">{current?.text || initial || label}</span>
          <ChevronDown className="size-3 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-w-[calc(100vw-2rem)] p-0">
        <Command shouldFilter={!source}>
          <CommandInput placeholder={label} value={query} onValueChange={search} />
          <CommandList>
            <CommandEmpty>
              {error ? "Search failed" : source && !results ? "Searching…" : "No matches"}
            </CommandEmpty>
            {(source ? results : options)?.map((option) => (
              <CommandItem
                key={option.value}
                value={option.value}
                keywords={[option.text]}
                onSelect={async () => {
                  setOpen(false);
                  if (!choose || (await choose(option.value))) setSelected(option);
                }}
              >
                {option.text}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
