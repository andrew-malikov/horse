import { Monitor, Moon, Sun } from "lucide-react";
import type { Theme } from "@domain/settings";

const choices = [
  { id: "system", label: "System", icon: Monitor },
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
] as const;

export function ThemePicker({
  value,
  onChange,
}: {
  value: Theme;
  onChange: (theme: Theme) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2.5 font-medium">Theme</legend>
      <div className="grid grid-cols-3 gap-2 @sm:gap-3">
        {choices.map(({ id, label, icon: Icon }) => (
          <button
            type="button"
            key={id}
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className="group flex flex-col items-center gap-2 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:text-foreground"
          >
            <span className="relative aspect-[5/3] max-h-26 w-full overflow-hidden rounded-lg group-aria-pressed:after:absolute group-aria-pressed:after:inset-0 group-aria-pressed:after:rounded-lg group-aria-pressed:after:ring-2 group-aria-pressed:after:ring-foreground group-aria-pressed:after:ring-inset">
              {id !== "dark" && <Preview />}
              {id !== "light" && <Preview dark split={id === "system"} />}
            </span>
            <span className="flex items-center gap-1.5">
              <Icon className="size-3.5" />
              {label}
            </span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Preview({ dark, split }: { dark?: boolean; split?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 150 90"
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
      style={{ clipPath: split ? "inset(0 0 0 50%)" : undefined }}
    >
      <path fill={dark ? "#101011" : "#e8e8eb"} d="M0 0h150v90H0z" />
      <g fill={dark ? "#262627" : "white"}>
        <rect x="12" y="29" width="34" height="13" rx="3" />
        <rect x="52" y="14" width="86" height="63" rx="5" />
      </g>
      <g fill={dark ? "#818189" : "#a4a4a8"}>
        <rect x="16" y="34" width="20" height="4" rx="2" />
        <rect x="62" y="23" width="36" height="4" rx="2" />
        <rect opacity=".6" x="16" y="49" width="23" height="4" rx="2" />
        <rect opacity=".6" x="16" y="57" width="19" height="4" rx="2" />
      </g>
      <g fill={dark ? "#464649" : "#dfdfe1"}>
        <rect x="62" y="33" width="59" height="4" rx="2" />
        <rect x="62" y="41" width="51" height="4" rx="2" />
        <rect x="61" y="54" width="68" height="14" rx="3" />
      </g>
    </svg>
  );
}
