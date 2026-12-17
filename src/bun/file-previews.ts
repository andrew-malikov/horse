import { originalPreview } from "@domain/file";

// The webview cannot send gateway credentials. Give each file an opaque, session-local
// URL so the media element can request byte ranges without copying video through RPC.
export function filePreviews(download: (id: string, options: RequestInit) => Promise<Response>) {
  const files = new Map<string, { id: string; type: string }>();
  const urls = new Map<string, { src: string; kind: string }>();
  let server: ReturnType<typeof start> | undefined;
  let closed = false;
  function start() {
    return Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const file = files.get(new URL(request.url).pathname);
        if (!file || request.method !== "GET") return new Response(null, { status: 404 });
        const range = request.headers.get("range");
        const response = await download(file.id, {
          signal: request.signal,
          headers: range ? { Range: range } : {},
        }).catch(() => null);
        if (!response?.ok) return new Response(null, { status: response?.status ?? 502 });
        const headers = new Headers({
          "Content-Type": file.type,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        });
        for (const key of ["accept-ranges", "content-range", "content-length"]) {
          const value = response.headers.get(key);
          if (value && !response.headers.has("content-encoding")) headers.set(key, value);
        }
        return new Response(response.body, { status: response.status, headers });
      },
    });
  }
  return {
    preview({ id, name, mime_type }: { id: string; name: string; mime_type?: string }) {
      const image = mime_type?.match(/^image\/(png|jpeg|webp|avif|bmp)$/i)?.[0];
      const kind = originalPreview(name, mime_type);
      if ((!kind && !image) || closed) return;
      let src = urls.get(id)?.src;
      if (!src) {
        server ??= start();
        const path = "/" + crypto.randomUUID();
        const type =
          kind === "text"
            ? "text/plain"
            : kind === "gif"
              ? "image/gif"
              : (image ??
                mime_type?.match(/^video\/[\w.+-]+/i)?.[0] ??
                Bun.file(name.toLowerCase()).type);
        files.set(path, { id, type });
        src = new URL(path, server.url).href;
        urls.set(id, { src, kind: kind ?? "image" });
      }
      return { id, name, kind, src };
    },
    videoUrl(id: string) {
      const video = urls.get(id);
      if (video?.kind !== "video") throw new Error("Unknown video");
      return video.src;
    },
    close() {
      closed = true;
      void server?.stop(true);
      files.clear();
      urls.clear();
    },
  };
}
