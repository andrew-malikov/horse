import * as React from "react";
import { AnimatePresence, motion, useReducedMotion, type Target } from "motion/react";
import { cn } from "@view/lib/tw";
import { XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { Button } from "@view/components/ui/button";

const DialogOpen = React.createContext(false);

function Dialog({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  const [localOpen, setLocalOpen] = React.useState(defaultOpen ?? false);
  const visible = open ?? localOpen;
  return (
    <DialogOpen.Provider value={visible}>
      <DialogPrimitive.Root
        {...props}
        open={visible}
        onOpenChange={(next) => {
          if (open === undefined) setLocalOpen(next);
          onOpenChange?.(next);
        }}
      />
    </DialogOpen.Provider>
  );
}

function useSurfaceMotion(hidden: Target, shown: Target, sheet = false) {
  const reduced = useReducedMotion();
  if (reduced) return { initial: false as const };
  return {
    initial: hidden,
    animate: shown,
    transition: { duration: sheet ? 0.28 : 0.18, ease: [0.22, 1, 0.36, 1] as const },
    exit: { ...hidden, transition: { duration: sheet ? 0.18 : 0.11, ease: "easeIn" as const } },
  };
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  const open = React.useContext(DialogOpen);
  return (
    <AnimatePresence>{open && <DialogPrimitive.Portal {...props} forceMount />}</AnimatePresence>
  );
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({
  className,
  sheet = false,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay> & { sheet?: boolean }) {
  const fade = useSurfaceMotion({ opacity: 0 }, { opacity: 1 }, sheet);
  return (
    <DialogPrimitive.Overlay
      data-slot={sheet ? "sheet-overlay" : "dialog-overlay"}
      className={cn("fixed inset-0 z-50 bg-black/50", className)}
      {...props}
      asChild
    >
      <motion.div {...fade} />
    </DialogPrimitive.Overlay>
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
}) {
  const zoom = useSurfaceMotion({ opacity: 0, scale: 0.975 }, { opacity: 1, scale: 1 });
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg outline-none sm:max-w-lg",
          className,
        )}
        {...props}
        asChild
      >
        <motion.div {...zoom}>
          {children}
          {showCloseButton && (
            <DialogPrimitive.Close
              data-slot="dialog-close"
              className="absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
            >
              <XIcon />
              <span className="sr-only">Close</span>
            </DialogPrimitive.Close>
          )}
        </motion.div>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  useSurfaceMotion,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
