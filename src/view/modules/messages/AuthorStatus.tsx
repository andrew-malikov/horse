import type { CustomStatus } from "@domain/thread";
import { useEffect, useState } from "react";
import { CustomStatusEmoji } from "./Markdown";

export function AuthorStatus({ status }: { status: CustomStatus }) {
  const { until } = status;
  const [expired, setExpired] = useState(() => !!until && until <= Date.now());
  useEffect(() => {
    if (!until || expired) return;
    let timer: number;
    function check() {
      const remaining = until! - Date.now();
      if (remaining <= 0) setExpired(true);
      else timer = window.setTimeout(check, Math.min(remaining, 2_147_483_647));
    }
    check();
    return () => window.clearTimeout(timer);
  }, [until, expired]);
  if (expired) return null;
  return (
    <span className="max-w-32 truncate" title={status.text || status.emoji}>
      {status.emoji ? <CustomStatusEmoji {...status} /> : status.text}
    </span>
  );
}
