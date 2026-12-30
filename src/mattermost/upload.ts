import type { UploadProgress } from "@domain/thread";

export type Transfer = {
  signal: AbortSignal;
  progress: (progress: UploadProgress) => void;
};

/** Client4 supplies the route and auth. Encode a fresh body on each gateway attempt. */
export class UploadForm extends FormData {
  constructor(
    private readonly transfer: Transfer,
    private readonly total: number,
  ) {
    super();
  }

  async send(fetch: typeof globalThis.fetch, url: string, init: RequestInit) {
    const { signal, progress } = this.transfer;
    signal.throwIfAborted();
    const body = await new Response(this).blob();
    const headers = new Headers(init.headers);
    headers.set("Content-Type", body.type);
    headers.set("Content-Length", String(body.size));
    const start = performance.now();
    let last = start;
    let bytes = 0;
    const total = this.total;
    progress({ sent: 0, total });
    // Count bytes as fetch consumes the request, excluding multipart overhead from the display.
    const stream = body.stream().pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          signal.throwIfAborted();
          controller.enqueue(chunk);
          bytes += chunk.byteLength;
          const now = performance.now();
          if (now - last < 125 && bytes < body.size) return;
          last = now;
          const elapsed = (now - start) / 1000;
          progress({
            sent: Math.floor(total * (bytes / body.size)),
            total,
            secondsLeft:
              elapsed >= 1 && bytes < body.size
                ? Math.ceil((elapsed * (body.size - bytes)) / bytes)
                : undefined,
          });
        },
      }),
    );
    return fetch(url, { ...init, signal, headers, body: stream });
  }
}
