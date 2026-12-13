import { useCallback, useState } from "react";

export const webmail = "https://owa.ozon.ru/owa/#path=/mail";

export function MailView({ active }: { active: boolean }) {
  // Keep the session while switching modes. App keys this component by account.
  const [partition] = useState(() => crypto.randomUUID());
  const mount = useCallback(
    (host: HTMLDivElement | null) => {
      if (!host) return;
      const view = document.createElement("electrobun-webview");
      // Electrobun reads sandbox at connection time and exposes a read-only property.
      view.setAttribute("sandbox", "");
      // Child views default to native WebKit on macOS, which Exchange rejected.
      view.setAttribute("renderer", "cef");
      view.setAttribute("partition", partition);
      view.setAttribute("src", webmail);
      view.setAttribute(
        "masks",
        '[data-slot="dialog-overlay"],[data-slot="sheet-overlay"],[data-radix-popper-content-wrapper]',
      );
      view.style.width = view.style.height = "100%";
      host.append(view);
      return () => view.remove();
    },
    [partition],
  );
  if (!active) return null;
  if (!customElements.get("electrobun-webview"))
    return (
      <a className="m-auto underline" href={webmail} target="_blank" rel="noreferrer">
        Open Outlook in browser
      </a>
    );

  return <div className="min-h-0 flex-1" ref={mount} />;
}
