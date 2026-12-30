import { renderSandbox, sandboxHead } from "./sandbox";

// The outer frame owns the policy so even a navigation of the inner frame is restricted.
// Never interpolate visual source into the trusted document as markup.
export function visualDocument(html: string, mode: "visual" | "attachment" = "visual") {
  const policy =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; frame-src 'none'";
  const source = JSON.stringify(html).replaceAll("<", "\\u003c");
  // Attachments bring their own document styles and fill the peek window.
  const setup =
    mode === "attachment"
      ? `<script>
addEventListener("keydown", event => {
  if (event.key === "Escape" && !event.defaultPrevented) parent.postMessage("visualEscape", "*");
});
</script>`
      : `<style>
:root{color-scheme:light dark;--background:light-dark(white,#171717);--foreground:light-dark(#171717,#fafafa);--accent:light-dark(#2462bd,#91bfff);color:var(--foreground);background:var(--background)}
body{font:14px system-ui;margin:12px}img,svg,canvas{max-width:100%}
</style>
<script>
new ResizeObserver(() => {
  parent.postMessage({height:Math.ceil(document.documentElement.getBoundingClientRect().height)},"*");
}).observe(document.documentElement);
</script>`;
  const inner = `<!doctype html>${sandboxHead}${setup}
<script>
${renderSandbox}(${source}, ${mode === "attachment"});
</script>`;
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">
<style>:root{color-scheme:light dark}*{margin:0;border:0}iframe{display:block;width:100%;height:100vh;${mode === "attachment" ? "background:white" : ""}}</style>
<script>
addEventListener("message", event => {
  if (parent === window || event.source !== frames[0]) return;
  if (event.data === "visualEscape") parent.postMessage("visualEscape","*");
  else if (Number.isFinite(event.data?.height)) parent.postMessage({visualHeight:event.data.height},"*");
});
</script>
<iframe sandbox="allow-scripts" title="Artifact" referrerpolicy="no-referrer" srcdoc="${inner.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"></iframe>`;
}
