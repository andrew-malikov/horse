import { useEffect, useState } from "react";

type TextPreview = { text?: string; notice?: string };

async function readText(src: string, signal: AbortSignal): Promise<TextPreview> {
  const response = await fetch(src, { signal });
  if (!response.ok || !response.body) throw new Error("Preview unavailable");
  const decoder = new TextDecoder();
  let remaining = 1024 * 1024;
  let text = "";
  for await (const value of response.body) {
    text += decoder.decode(value.subarray(0, remaining), { stream: true });
    remaining -= value.length;
    if (remaining < 0)
      return { text, notice: "Preview limited to 1 MiB. Download for the full file." };
  }
  text += decoder.decode();
  return text ? { text } : { notice: "Empty file" };
}

export function useTextPreview(src?: string) {
  const [result, setResult] = useState<TextPreview>({ notice: "Loading…" });
  useEffect(() => {
    if (!src) return;
    const controller = new AbortController();
    void readText(src, controller.signal).then(setResult, () => {
      if (!controller.signal.aborted) setResult({ notice: "Preview unavailable" });
    });
    return () => controller.abort();
  }, [src]);
  return result;
}
