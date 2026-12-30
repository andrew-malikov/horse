import { Checkbox } from "@view/components/ui/checkbox";
import type { DialogElement } from "@mattermost/types/integrations";
import { createContext, type ReactNode, useEffect, useState } from "react";
import type { BotDialog, DialogAnswer, DialogResult } from "@domain/bot";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@view/components/ui/dialog";
import { Input } from "@view/components/ui/input";
import { Textarea } from "@view/components/ui/textarea";
import { BotMenu } from "./BotMenu";
import { Markdown } from "../messages/Markdown";

export const BotPrompt = createContext<ReactNode>(null);

export function useBotForm(backend: Backend, account: string | null, channelId?: string) {
  const [request, setRequest] = useState<BotDialog>();
  useEffect(() => {
    if (!account) return;
    const unsubscribe = backend.subscribe((event) => {
      if (event.type === "botDialog") setRequest(event.request);
    });
    return () => {
      unsubscribe();
      setRequest(undefined);
    };
  }, [backend, account]);
  if (!request) return {};
  const fields = request.dialog.elements;
  const inline = fields?.length === 1 && fields[0]?.type === "text";
  if (inline && request.channelId !== channelId) return {};
  const form = (
    <BotForm
      key={request.trigger_id}
      request={request}
      inline={inline}
      submit={backend.submitDialog}
      close={() => setRequest((current) => (current === request ? undefined : current))}
    />
  );
  return inline ? { prompt: form } : { modal: form };
}

function dialogSubmission(fields: DialogElement[], form?: HTMLFormElement) {
  const submission: DialogAnswer["submission"] = Object.create(null);
  if (!form) return { submission };
  const data = new FormData(form);
  for (const { name, type, optional, multiselect } of fields) {
    const values = data.getAll(name).map(String);
    if (!optional && type === "select" && !values[0])
      return { errors: { [name]: "Select an option." } };
    submission[name] = multiselect ? values : (values[0] ?? (type === "bool" ? "false" : ""));
  }
  return { submission };
}

function BotForm({
  request,
  submit,
  close,
  inline,
}: {
  request: BotDialog;
  submit: Backend["submitDialog"];
  close: () => void;
  inline: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<DialogResult>({});
  const { dialog, channelId } = request;
  const fields = dialog.elements ?? [];
  async function send(cancelled: boolean, form?: HTMLFormElement) {
    if (pending) return;
    if (cancelled && !dialog.notify_on_cancel) return close();
    const { submission, errors } = dialogSubmission(fields, form);
    if (errors) return setResult({ errors });
    setPending(true);
    try {
      const response = await submit({ request, cancelled, submission });
      if (response?.error || Object.keys(response?.errors ?? {}).length) setResult(response);
      else close();
    } catch (error) {
      setResult({ error: error instanceof Error ? error.message : "Couldn’t submit this form." });
    } finally {
      setPending(false);
    }
  }
  const introduction = dialog.introduction_text && (
    <Markdown text={dialog.introduction_text} channelId={channelId} />
  );
  const actions = (
    <>
      <Button
        type="button"
        variant={inline ? "ghost" : "outline"}
        disabled={pending}
        onClick={() => send(true)}
      >
        Cancel
      </Button>
      <Button type="submit" disabled={pending}>
        {dialog.submit_label || "Submit"}
      </Button>
    </>
  );
  if (inline) {
    const field = fields[0]!;
    const error = result.errors?.[field.name] || result.error;
    return (
      <form
        data-slot="bot-prompt"
        aria-label={dialog.title}
        className="composer-surface overflow-hidden text-sm"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            void send(true);
          }
        }}
        onSubmit={(event) => {
          event.preventDefault();
          void send(false, event.currentTarget);
        }}
      >
        <div className="bg-muted/40 max-h-[30vh] overflow-y-auto border-b px-4 py-2">
          <p className="font-semibold">{dialog.title}</p>
          <div className="text-muted-foreground">
            {introduction}
            {field.help_text}
          </div>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 p-2">
          <Field field={field} disabled={pending} inline />
          {actions}
        </div>
      </form>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) void send(true);
      }}
    >
      <DialogContent aria-describedby={undefined} className="max-h-[90vh] overflow-y-auto">
        <DialogTitle className="pr-6">{dialog.title}</DialogTitle>
        {introduction}
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send(false, event.currentTarget);
          }}
        >
          {fields.map((field) => {
            const error = result.errors?.[field.name];
            return (
              <label key={field.name} className="grid gap-1.5 text-sm">
                <span className="font-medium">
                  {field.display_name}
                  {!field.optional && field.type !== "bool" && (
                    <span className="text-destructive"> *</span>
                  )}
                </span>
                <Field field={field} disabled={pending} />
                {field.help_text && (
                  <span className="text-xs text-muted-foreground">{field.help_text}</span>
                )}
                {error && (
                  <span role="alert" className="text-destructive">
                    {error}
                  </span>
                )}
              </label>
            );
          })}
          {result.error && (
            <p role="alert" className="text-sm text-destructive">
              {result.error}
            </p>
          )}
          <DialogFooter>{actions}</DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  field,
  disabled,
  inline,
}: {
  field: DialogElement;
  disabled: boolean;
  inline?: boolean;
}) {
  const { name, type, subtype, placeholder, optional } = field;
  if (type === "bool")
    return (
      <Checkbox
        name={name}
        disabled={disabled}
        value="true"
        defaultChecked={field.default === "true"}
      />
    );
  if (type === "select" || type === "radio")
    return <ChoiceField field={field} disabled={disabled} />;
  const props = {
    name,
    disabled,
    required: !optional,
    defaultValue: field.default || "",
    placeholder,
    minLength: field.min_length || undefined,
    maxLength: field.max_length || undefined,
  };
  if (type === "textarea") return <Textarea {...props} />;
  return (
    <Input
      {...props}
      aria-label={field.display_name}
      placeholder={placeholder || field.display_name}
      autoFocus={inline}
      className={
        inline
          ? "min-w-0 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
          : undefined
      }
      type={["email", "number", "password", "url", "tel"].includes(subtype) ? subtype : "text"}
    />
  );
}

function ChoiceField({ field, disabled }: { field: DialogElement; disabled: boolean }) {
  const { name, type, placeholder, optional, options, multiselect } = field;
  if (type === "select" && (field.data_source === "users" || field.data_source === "channels"))
    return (
      <BotMenu
        label={placeholder || field.display_name}
        disabled={disabled}
        name={name}
        initial={field.default}
        source={field.data_source}
      />
    );
  return (
    <select
      name={name}
      disabled={disabled}
      required={!optional}
      multiple={multiselect}
      defaultValue={multiselect ? (field.default?.split(",") ?? []) : field.default || ""}
      className="min-h-9 w-full rounded-md border bg-background px-2"
    >
      {!multiselect && <option value="">{placeholder || "Select…"}</option>}
      {options?.map(({ text, value }) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </select>
  );
}
