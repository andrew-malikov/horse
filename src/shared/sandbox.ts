// CEF installs native IPC bindings in every frame, even opaque sandboxed ones.
// Run before parsing any generated markup. Unknown or locked bindings fail closed.
export const sandboxHead = `<meta name="referrer" content="no-referrer">
<meta http-equiv="x-dns-prefetch-control" content="off">
<meta http-equiv="Content-Security-Policy" content="require-trusted-types-for 'script'; trusted-types horse">`;

// Only the bootstrap may write executable markup. In particular, untrusted code
// must not create another srcdoc that would receive a fresh set of CEF bindings.
export const renderSandbox = `((html, attachment = false) => {
  for (const name of ["__electrobunEventBridge", "__electrobunHostBridge", "__electrobunBunBridge", "__electrobunInternalBridge"]) {
    Reflect.deleteProperty(window, name);
  }
  if (Object.getOwnPropertyNames(window).some(name => name.startsWith("__electrobun")) ||
      window.webkit?.messageHandlers || window.chrome?.webview || !window.trustedTypes ||
      /<(?:iframe|frame)\\b/i.test(html)) {
    document.documentElement.textContent = "Preview unavailable in this window.";
    return;
  }
  const policy = trustedTypes.createPolicy("horse", {createHTML: value => value});
  // setHTML always strips executable markup. Its default allowlist also drops
  // the buttons, styles and data attributes used by interactive reports.
  if (Element.prototype.setHTML) {
    const options = attachment ? { sanitizer: {
      removeElements: ["iframe", "frame", "frameset", "object", "embed", "base", "meta", "link"]
    }} : undefined;
    Object.defineProperty(Element.prototype, "innerHTML", {
      ...Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML"),
      set(value) { this.setHTML(String(value), options); }
    });
    if (attachment) {
      Object.defineProperty(Element.prototype, "outerHTML", {
        ...Object.getOwnPropertyDescriptor(Element.prototype, "outerHTML"),
        set(value) {
          const template = document.createElement("template");
          template.setHTML(String(value), options);
          this.replaceWith(template.content);
        }
      });
    }
  }
  document.write(policy.createHTML(html));
})`;
