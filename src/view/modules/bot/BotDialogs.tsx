import { ArrowUp, Bot, X } from "lucide-react";
import type { DialogElement } from "@mattermost/types/integrations";
import {
  createContext,
  type ReactNode,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { BotDialog, DialogAnswer, DialogResult } from "@domain/bot";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@view/components/ui/dialog";
import { BotField, FieldError, required, TextField } from "./BotField";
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
  const formRef = useRef<HTMLFormElement>(null);
  const promptHelp = useId();

  function showErrors(response: DialogResult) {
    setResult(response);
    // Wait for the submitted controls to be enabled again before focusing.
    requestAnimationFrame(() => {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    });
  }

  function correct(name: string) {
    if (result.errors?.[name] || result.error) {
      const errors = { ...result.errors };
      delete errors[name];
      setResult({ errors });
    }
  }

  async function send(cancelled: boolean, form?: HTMLFormElement) {
    if (pending) return;
    if (cancelled && !dialog.notify_on_cancel) return close();
    const { submission, errors } = dialogSubmission(fields, form);
    if (errors) return showErrors({ errors });
    setPending(true);
    try {
      const response = await submit({ request, cancelled, submission });
      if (response?.error || Object.keys(response?.errors ?? {}).length) showErrors(response);
      else close();
    } catch (error) {
      showErrors({ error: error instanceof Error ? error.message : "Couldn’t submit this form." });
    } finally {
      setPending(false);
    }
  }
  const introduction = dialog.introduction_text && (
    <Markdown text={dialog.introduction_text} channelId={channelId} />
  );
  const submitLabel = dialog.submit_label || "Submit";
  const formProps = {
    ref: formRef,
    onSubmit(event: SubmitEvent<HTMLFormElement>) {
      event.preventDefault();
      void send(false, event.currentTarget);
    },
  };
  if (inline) {
    const field = fields[0]!;
    const error = result.errors?.[field.name] || result.error;
    return (
      <form
        {...formProps}
        data-slot="bot-prompt"
        aria-label={dialog.title}
        className="composer-surface @container min-w-0 p-2 text-[13px] focus-within:ring-0 max-[476px]:mx-3"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            void send(true);
          }
        }}
      >
        <div className="mb-1.5 flex items-start gap-2 pl-1">
          <span className="bg-foreground/6 text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg @max-[15rem]:hidden">
            <Bot className="size-4" />
          </span>
          <div className="max-h-[30dvh] min-w-0 flex-1 overflow-y-auto py-1.5 wrap-anywhere">
            <p className="font-semibold">{dialog.title}</p>
            <div
              id={promptHelp}
              className="text-muted-foreground space-y-1 text-xs [&_.markdown]:text-xs"
            >
              {introduction}
              {field.help_text && <p>{field.help_text}</p>}
            </div>
          </div>
          <Button
            type="button"
            variant="workspace"
            size="icon-sm"
            aria-label="Cancel"
            title="Cancel"
            disabled={pending}
            onClick={() => send(true)}
          >
            <X />
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <TextField
            field={field}
            disabled={pending}
            inline
            onChange={() => correct(field.name)}
            aria-invalid={!!error}
            aria-describedby={promptHelp}
          />
          <Button
            type="submit"
            size="icon-sm"
            className="rounded-full focus-visible:ring-2 focus-visible:ring-workspace-focus"
            aria-label={submitLabel}
            title={submitLabel}
            disabled={pending}
          >
            <ArrowUp />
          </Button>
        </div>
        {error && (
          <div className="max-h-[20dvh] overflow-y-auto">
            <FieldError message={error} />
          </div>
        )}
      </form>
    );
  }
  const issues = Object.keys(result.errors ?? {}).length;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) void send(true);
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="command-dialog block max-w-[min(32rem,calc(100%-1rem))] overflow-hidden rounded-2xl border-0 bg-card p-0 shadow-2xl"
      >
        <form {...formProps} className="flex max-h-[calc(100dvh-1.5rem)] flex-col text-[13px]">
          <div className="flex max-h-[30dvh] shrink-0 items-start gap-2.5 overflow-y-auto pt-4 pr-12 pl-3.5 wrap-anywhere min-[476px]:pt-5 min-[476px]:pl-5">
            <span className="bg-foreground/6 grid size-9 shrink-0 place-items-center rounded-[10px]">
              <Bot className="size-4.5" />
            </span>
            <div className="min-w-0 self-center">
              <DialogTitle className="text-base leading-[22px] tracking-[-0.02em]">
                {dialog.title}
              </DialogTitle>
              {introduction && (
                <div className="text-muted-foreground mt-0.5 text-xs [&_.markdown]:text-xs">
                  {introduction}
                </div>
              )}
            </div>
          </div>
          {fields.length > 0 && (
            <div className="@container mt-4 grid min-h-0 grid-cols-1 gap-3 overflow-y-auto overscroll-contain px-3.5 py-1 min-[476px]:px-5">
              {fields.map((field) => (
                <BotField
                  key={field.name}
                  field={field}
                  disabled={pending}
                  error={result.errors?.[field.name]}
                  onChange={() => correct(field.name)}
                />
              ))}
            </div>
          )}
          <div className="shrink-0 px-3 py-3.5 min-[476px]:px-4 min-[476px]:py-4">
            {result.error && (
              <div className="mb-2 max-h-[20dvh] overflow-y-auto">
                <FieldError message={result.error} />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className="text-muted-foreground mr-auto pl-1 text-xs empty:hidden">
                {issues ? (
                  <span className="text-destructive">
                    {issues} {issues === 1 ? "issue" : "issues"}
                  </span>
                ) : (
                  fields.some(required) && "* Required"
                )}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8.5 rounded-lg text-[13px] focus-visible:ring-2 focus-visible:ring-workspace-focus"
                disabled={pending}
                onClick={() => send(true)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-auto min-h-8.5 max-w-full rounded-lg py-1 text-[13px] wrap-anywhere whitespace-normal focus-visible:ring-2 focus-visible:ring-workspace-focus"
                disabled={pending}
              >
                {submitLabel}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
