import { originalPreview } from "@domain/file";

// The webview cannot send gateway credentials. Give each file an opaque, session-local
// URL so the media element can request byte ranges without copying video through RPC.
export function filePreviews(download: (id: string, options: RequestInit) => Promise<Response>) {
  type Resource = { type?: string; load: (options: RequestInit) => Promise<Response> };
  const files = new Map<string, Resource>();
  const urls = new Map<string, { src: string; kind: string }>();
  // Virtualized rows remount often. Keep small previews in this session only, off disk.
  const images = new Map<
    Resource,
    { bytes: Uint8Array<ArrayBuffer>; headers: Headers; expires: number }
  >();
  let imageBytes = 0;
  const posters = new Map<string, Promise<string | null>>();
  let server: ReturnType<typeof start> | undefined;
  let closed = false;
  async function rememberImage(file: Resource, response: Response, headers: Headers) {
    const size = Number(headers.get("content-length"));
    if (!(size > 0 && size <= 1024 * 1024)) return;
    const bytes = await response
      .clone()
      .bytes()
      .catch(() => null);
    if (closed || bytes?.length !== size || images.has(file)) return;
    // Avatars can change behind the same URL.
    images.set(file, { bytes, headers, expires: Date.now() + 5 * 60_000 });
    imageBytes += size;
    while (imageBytes > 16 * 1024 * 1024) {
      const oldest = images.keys().next().value!;
      imageBytes -= images.get(oldest)!.bytes.length;
      images.delete(oldest);
    }
  }
  function start() {
    return Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const file = files.get(new URL(request.url).pathname);
        if (!file || request.method !== "GET") return new Response(null, { status: 404 });
        const range = request.headers.get("range");
        const image = !range && images.get(file);
        if (image) {
          if (Date.now() < image.expires)
            return new Response(image.bytes, { headers: image.headers });
          imageBytes -= image.bytes.length;
          images.delete(file);
        }
        const response = await file
          .load({
            signal: request.signal,
            headers: range ? { Range: range } : {},
          })
          .catch(() => null);
        if (!response?.ok) return new Response(null, { status: response?.status ?? 502 });
        // Never serve a gateway login page or active content as a preview.
        const type =
          file.type ??
          response.headers
            .get("content-type")
            ?.match(/^image\/(png|jpeg|webp|avif|bmp|gif)(?=;|$)/i)?.[0];
        if (!type) {
          await response.body?.cancel();
          return new Response(null, { status: 415 });
        }
        const headers = new Headers({
          "Content-Type": type,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        });
        for (const key of ["accept-ranges", "content-range", "content-length"]) {
          const value = response.headers.get(key);
          if (value && !response.headers.has("content-encoding")) headers.set(key, value);
        }
        if (!range && response.status === 200 && type.startsWith("image/"))
          void rememberImage(file, response, headers);
        return new Response(response.body, { status: response.status, headers });
      },
    });
  }
  function issue(key: string, kind: string, resource: Resource) {
    const existing = urls.get(key);
    if (existing) return existing.src;
    server ??= start();
    const path = "/" + crypto.randomUUID();
    files.set(path, resource);
    const src = new URL(path, server.url).href;
    urls.set(key, { src, kind });
    return src;
  }
  function videoUrl(id: string) {
    const video = urls.get(id);
    if (video?.kind !== "video") throw new Error("Unknown video");
    return video.src;
  }
  return {
    image(key: string, load: Resource["load"]) {
      if (!closed) return issue(key, "image", { load });
    },
    preview({ id, name, mime_type }: { id: string; name: string; mime_type?: string }) {
      const image = mime_type?.match(/^image\/(png|jpeg|webp|avif|bmp)$/i)?.[0];
      const kind = originalPreview(name, mime_type);
      if ((!kind && !image) || closed) return;
      const type =
        kind === "text" || kind === "html"
          ? "text/plain"
          : kind === "gif"
            ? "image/gif"
            : (image ??
              mime_type?.match(/^video\/[\w.+-]+/i)?.[0] ??
              Bun.file(name.toLowerCase()).type);
      const src = issue(id, kind ?? "image", { type, load: (options) => download(id, options) });
      return { id, name, kind, src };
    },
    videoUrl,
    videoPoster(id: string, generate: (src: string) => Promise<string | null> | null) {
      const existing = posters.get(id);
      if (existing) return existing;
      const poster = Promise.resolve(generate(videoUrl(id))).catch(() => null);
      posters.set(id, poster);
      if (posters.size > 24) posters.delete(posters.keys().next().value!);
      void poster.then((result) => {
        if (!result && posters.get(id) === poster) posters.delete(id);
      });
      return poster;
    },
    close() {
      closed = true;
      void server?.stop(true);
      images.clear();
      posters.clear();
      files.clear();
      urls.clear();
    },
  };
}
