// CEF installs native IPC bindings in every frame, even opaque sandboxed ones.
// Run before parsing any generated markup. Unknown or locked bindings fail closed.
export const sandboxHead = `<meta name="referrer" content="no-referrer">
<meta http-equiv="x-dns-prefetch-control" content="off">
<meta http-equiv="Content-Security-Policy" content="require-trusted-types-for 'script'; trusted-types horse">`;

// Only the bootstrap may write executable markup. In particular, untrusted code
// must not create another srcdoc that would receive a fresh set of CEF bindings.
export const renderSandbox = `(html => {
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
  // Keep common innerHTML updates working through the browser's safe HTML parser.
  if (Element.prototype.setHTML) {
    Object.defineProperty(Element.prototype, "innerHTML", {
      ...Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML"),
      set(value) { this.setHTML(String(value)); }
    });
  }
  document.write(policy.createHTML(html));
})`;
