import { CircleAlert, LoaderCircle, Trash2 } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { Button } from "@view/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@view/components/ui/dialog";

export function DeleteDialog({
  open,
  target,
  children,
  description,
  trigger,
  pending = false,
  error,
  onClose,
  onDelete,
}: {
  open: boolean;
  target: "message" | "space";
  children: ReactNode;
  description: ReactNode;
  trigger: RefObject<HTMLButtonElement | null>;
  pending?: boolean;
  error?: string;
  onClose: () => void;
  onDelete: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (error && !pending) cancel.current?.focus();
  }, [error, pending]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="command-dialog max-h-[calc(100dvh-1.5rem)] w-[390px] max-w-[calc(100%-1.5rem)] grid-cols-1 gap-3 overflow-y-auto rounded-2xl border-0 bg-card p-4 shadow-2xl min-[460px]:px-5 min-[460px]:pt-5"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancel.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (!trigger.current) return;
          event.preventDefault();
          trigger.current.focus();
        }}
      >
        <DialogTitle className="text-base leading-[22px] tracking-[-0.015em]">
          Delete {target}?
        </DialogTitle>
        <DialogDescription asChild>
          <div className="space-y-3 wrap-anywhere">
            <div className="text-foreground -mx-1 flex items-center gap-2.5 rounded-[10px] bg-foreground/6 px-3 py-2.5">
              {children}
            </div>
            <p>{description}</p>
          </div>
        </DialogDescription>
        {error && !pending && (
          <p
            role="alert"
            className="text-destructive flex gap-2 text-[13px] leading-[18px] wrap-anywhere"
          >
            <CircleAlert className="mt-px size-4 shrink-0" />
            {error}
          </p>
        )}
        <div className="-mx-1 mt-2 flex flex-wrap justify-end gap-2 *:h-8.5 *:rounded-lg *:px-3 *:text-[13px] *:focus-visible:ring-2 *:focus-visible:ring-inset *:focus-visible:ring-workspace-focus">
          <Button
            ref={cancel}
            variant="ghost"
            disabled={pending}
            className="bg-foreground/6 hover:bg-foreground/10"
            onClick={onClose}
          >
            Cancel
            <kbd aria-hidden className="text-muted-foreground font-sans text-xs max-[345px]:hidden">
              Esc
            </kbd>
          </Button>
          <Button
            variant="workspace"
            className="bg-destructive/10 enabled:text-red-700 hover:bg-destructive/15 disabled:bg-foreground/6 disabled:opacity-100 dark:enabled:text-destructive"
            disabled={pending}
            aria-live="polite"
            onClick={onDelete}
          >
            {pending ? (
              <>
                <LoaderCircle className="motion-safe:animate-spin" /> Deleting…
              </>
            ) : (
              <>
                <Trash2 /> Delete {target}
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
