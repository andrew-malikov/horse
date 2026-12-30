import type { DialogElement } from "@mattermost/types/integrations";
import { ChevronDown, CircleAlert, Link2 } from "lucide-react";
import { useId } from "react";
import { Checkbox } from "@view/components/ui/checkbox";
import { cn } from "@view/lib/tw";
import { BotMenu } from "./BotMenu";

const control =
  "w-full min-w-0 rounded-lg bg-foreground/6 px-2.5 text-[13px] outline-none placeholder:text-muted-foreground disabled:opacity-50 aria-invalid:ring-1 aria-invalid:ring-destructive focus-visible:ring-2 focus-visible:ring-workspace-focus";
const row =
  "grid grid-cols-1 gap-1 @min-[19rem]:grid-cols-[5.5rem_minmax(0,1fr)] @min-[19rem]:gap-2 @min-[26rem]:grid-cols-[6.5rem_minmax(0,1fr)]";

export function required(field: DialogElement) {
  return !field.optional && field.type !== "bool";
}

function segmented({ type, optional, multiselect, options }: DialogElement) {
  return type === "radio" && !optional && !multiselect && options?.length === 2;
}

export function FieldError({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="text-destructive mt-1 flex items-start gap-1.5 text-xs wrap-anywhere"
    >
      <CircleAlert className="mt-px size-3.5 shrink-0" />
      {message}
    </p>
  );
}

type FieldProps = {
  field: DialogElement;
  disabled: boolean;
  id?: string;
  onChange: () => void;
  "aria-invalid": boolean;
  "aria-describedby"?: string;
};

export function BotField({
  field,
  disabled,
  error,
  onChange,
}: {
  field: DialogElement;
  disabled: boolean;
  error?: string;
  onChange: () => void;
}) {
  const id = useId();
  const props = {
    id: segmented(field) ? undefined : id,
    disabled,
    "aria-invalid": !!error,
    "aria-describedby": field.help_text || error ? id + "-help" : undefined,
  };
  const checkbox = field.type === "bool";
  return (
    <div className={cn(row, "wrap-anywhere")}>
      {!checkbox && (
        <label
          htmlFor={props.id}
          className="text-muted-foreground text-xs font-medium @min-[19rem]:pt-2.5"
        >
          {field.display_name}
          {required(field) && <span aria-hidden> *</span>}
        </label>
      )}
      <div
        className={cn(
          "min-w-0",
          checkbox && "@min-[19rem]:col-span-2 @min-[26rem]:col-span-1 @min-[26rem]:col-start-2",
        )}
      >
        {checkbox ? (
          <label className="flex min-h-6 cursor-pointer items-center gap-2.5">
            <Checkbox
              {...props}
              onCheckedChange={onChange}
              name={field.name}
              value="true"
              defaultChecked={field.default === "true"}
              className="border-muted-foreground rounded-[5px] focus-visible:ring-2 focus-visible:ring-workspace-focus"
            />
            {field.display_name}
          </label>
        ) : field.type === "select" || field.type === "radio" ? (
          <ChoiceField {...props} field={field} onChange={onChange} />
        ) : (
          <TextField {...props} field={field} onChange={onChange} />
        )}
        <div id={id + "-help"}>
          {field.help_text && (
            <p className="text-muted-foreground mt-1 px-0.5 text-xs">{field.help_text}</p>
          )}
          {error && <FieldError message={error} />}
        </div>
      </div>
    </div>
  );
}

export function TextField({ field, inline, ...props }: FieldProps & { inline?: boolean }) {
  const { name, type, subtype, placeholder, optional } = field;
  const input = {
    ...props,
    name,
    required: !optional,
    defaultValue: field.default || "",
    placeholder,
    minLength: field.min_length || undefined,
    maxLength: field.max_length || undefined,
  };
  if (type === "textarea")
    return <textarea {...input} rows={3} className={cn(control, "block min-h-16 py-2")} />;
  return (
    <div className="relative min-w-0 flex-1">
      {subtype === "url" && (
        <Link2 className="text-muted-foreground pointer-events-none absolute top-2.5 left-2.5 size-4" />
      )}
      <input
        {...input}
        aria-label={field.display_name}
        placeholder={placeholder || field.display_name}
        autoFocus={inline}
        className={cn(control, "h-9", inline && "bg-card", subtype === "url" && "pl-9")}
        type={["email", "number", "password", "url", "tel"].includes(subtype) ? subtype : "text"}
      />
    </div>
  );
}

function ChoiceField({ field, ...props }: FieldProps) {
  const { name, type, placeholder, optional, options, multiselect } = field;
  if (type === "select" && (field.data_source === "users" || field.data_source === "channels"))
    return (
      <BotMenu
        {...props}
        label={field.display_name}
        placeholder={placeholder}
        name={name}
        initial={field.default}
        source={field.data_source}
        className={cn(control, "h-9 justify-start font-normal hover:bg-foreground/10")}
      />
    );
  if (segmented(field))
    return (
      <div
        role="radiogroup"
        aria-label={field.display_name}
        className="bg-foreground/6 grid grid-cols-2 gap-1 rounded-lg p-[3px]"
      >
        {options.map(({ text, value }) => (
          <label
            key={value}
            className="text-muted-foreground has-checked:bg-card has-checked:text-foreground has-focus-visible:ring-workspace-focus grid min-h-7.5 cursor-pointer place-items-center rounded-md px-1 text-center font-medium has-checked:shadow-xs has-focus-visible:ring-2 has-disabled:opacity-50"
          >
            <input
              {...props}
              type="radio"
              className="sr-only"
              name={name}
              value={value}
              defaultChecked={String(value) === field.default}
              required
            />
            {text}
          </label>
        ))}
      </div>
    );
  return (
    <div className="relative">
      <select
        {...props}
        name={name}
        required={!optional}
        multiple={multiselect}
        defaultValue={multiselect ? (field.default?.split(",") ?? []) : field.default || ""}
        className={cn(control, "min-h-9", multiselect ? "py-2" : "appearance-none truncate pr-8")}
      >
        {!multiselect && <option value="">{placeholder || "Select…"}</option>}
        {options?.map(({ text, value }) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      {!multiselect && (
        <ChevronDown className="text-muted-foreground pointer-events-none absolute top-2.5 right-2.5 size-4" />
      )}
    </div>
  );
}
