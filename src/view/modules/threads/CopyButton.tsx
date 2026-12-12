import { Check, Copy, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@view/components/ui/button";

export function CopyButton({
  value,
  label,
  className,
  size = "icon",
}: {
  value: string;
  label: string;
  className?: string;
  size?: "icon" | "icon-xs";
}) {
  const [feedback, setFeedback] = useState<"Copied" | "Copy failed">();
  useEffect(() => {
    if (!feedback) return;
    const timeout = setTimeout(() => setFeedback(undefined), 1500);
    return () => clearTimeout(timeout);
  }, [feedback]);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size={size}
        className={className}
        aria-label={label}
        title={feedback ?? label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setFeedback("Copied");
          } catch {
            setFeedback("Copy failed");
          }
        }}
      >
        {feedback === "Copied" ? <Check /> : feedback === "Copy failed" ? <X /> : <Copy />}
      </Button>
      <span role="status" className="sr-only">
        {feedback}
      </span>
    </>
  );
}
