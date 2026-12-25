import { expect, it } from "bun:test";
import { filePreviews } from "./file-previews";

it("fetches the original image only when its URL is used", async () => {
  const requests: string[] = [];
  const previews = filePreviews(async (id) => {
    requests.push(id);
    return new Response("original");
  });
  try {
    const image = previews.preview({ id: "photo", name: "photo.jpg", mime_type: "image/jpeg" })!;
    expect(requests).toEqual([]);
    const response = await fetch(image.src);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(await response.text()).toBe("original");
    expect(requests).toEqual(["photo"]);
  } finally {
    previews.close();
  }
});

it("streams video ranges only for issued preview URLs", async () => {
  const requests: [string, string | null][] = [];
  const previews = filePreviews(async (id, options) => {
    requests.push([id, new Headers(options.headers).get("range")]);
    return new Response("abc", { status: 206, headers: { "Content-Range": "bytes 1-3/9" } });
  });
  try {
    const video = previews.preview({ id: "clip", name: "clip.MP4" })!;
    expect((await fetch(new URL("/other", video.src))).status).toBe(404);
    expect(requests).toEqual([]);
    const response = await fetch(video.src, { headers: { Range: "bytes=1-3" } });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 1-3/9");
    expect(response.headers.get("content-type")).toContain("video/mp4");
    expect(await response.text()).toBe("abc");
    expect(requests).toEqual([["clip", "bytes=1-3"]]);
  } finally {
    previews.close();
  }
});

it("serves uploaded markup as plain text and leaves binary downloads alone", async () => {
  const previews = filePreviews(
    async () => new Response("<i>notes</i>", { headers: { "Content-Type": "text/html" } }),
  );
  try {
    const text = previews.preview({ id: "notes", name: "notes", mime_type: "text/html" })!;
    const response = await fetch(text.src);
    expect(response.headers.get("content-type")).toBe("text/plain");
    expect(await response.text()).toBe("<i>notes</i>");
    expect(previews.preview({ id: "pdf", name: "doc.pdf" })).toBeUndefined();
  } finally {
    previews.close();
  }
});

it("restricts native playback to videos issued by the active session", () => {
  const previews = filePreviews(async () => new Response());
  try {
    const video = previews.preview({ id: "clip", name: "clip.mov" })!;
    previews.preview({ id: "notes", name: "notes.txt" });
    expect(previews.videoUrl("clip")).toBe(video.src);
    expect(() => previews.videoUrl("notes")).toThrow();
    expect(() => previews.videoUrl("https://example.com/video.mp4")).toThrow();
  } finally {
    previews.close();
  }
  expect(() => previews.videoUrl("clip")).toThrow();
});

it("loads only issued raster images, and rejects a login page returned instead", async () => {
  const previews = filePreviews(async () => new Response(null, { status: 404 }));
  try {
    const image = previews.image(
      "avatar",
      async () => new Response("photo", { headers: { "Content-Type": "image/jpeg" } }),
    )!;
    const login = previews.image(
      "expired",
      async () => new Response("<html></html>", { headers: { "Content-Type": "text/html" } }),
    )!;
    expect(await (await fetch(image)).text()).toBe("photo");
    expect((await fetch(login)).status).toBe(415);
    expect((await fetch(new URL("/avatar", image))).status).toBe(404);
  } finally {
    previews.close();
  }
  expect(previews.image("avatar", async () => new Response())).toBeUndefined();
});
