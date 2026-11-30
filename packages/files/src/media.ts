/**
 * Which files the browser can draw a preview of, from their bytes: images,
 * video, audio and PDF. Pure.
 */

export type MediaKind = "image" | "video" | "audio" | "pdf";

export type Media = { readonly kind: MediaKind; readonly mime: string };

const BY_EXTENSION: Readonly<Record<string, Media>> = {
  png: { kind: "image", mime: "image/png" },
  apng: { kind: "image", mime: "image/apng" },
  jpg: { kind: "image", mime: "image/jpeg" },
  jpeg: { kind: "image", mime: "image/jpeg" },
  gif: { kind: "image", mime: "image/gif" },
  webp: { kind: "image", mime: "image/webp" },
  avif: { kind: "image", mime: "image/avif" },
  bmp: { kind: "image", mime: "image/bmp" },
  ico: { kind: "image", mime: "image/x-icon" },
  // An <img> runs no script an SVG holds.
  svg: { kind: "image", mime: "image/svg+xml" },
  mp4: { kind: "video", mime: "video/mp4" },
  m4v: { kind: "video", mime: "video/mp4" },
  mov: { kind: "video", mime: "video/mp4" },
  webm: { kind: "video", mime: "video/webm" },
  mkv: { kind: "video", mime: "video/webm" },
  ogv: { kind: "video", mime: "video/ogg" },
  mp3: { kind: "audio", mime: "audio/mpeg" },
  m4a: { kind: "audio", mime: "audio/mp4" },
  aac: { kind: "audio", mime: "audio/aac" },
  ogg: { kind: "audio", mime: "audio/ogg" },
  oga: { kind: "audio", mime: "audio/ogg" },
  opus: { kind: "audio", mime: "audio/ogg" },
  flac: { kind: "audio", mime: "audio/flac" },
  wav: { kind: "audio", mime: "audio/wav" },
  weba: { kind: "audio", mime: "audio/webm" },
  pdf: { kind: "pdf", mime: "application/pdf" },
};

/**
 * The most bytes read into the page for a file the engine does not serve:
 * the whole file is held in memory, so only a small image or PDF. A 225 MB
 * video read this way hung the shell.
 */
export const MOST_READ_BYTES = 20_000_000;

/** Whether a file the engine does not serve may still be read into the page for its preview. */
export const readable = (kind: MediaKind, size: number | undefined): boolean =>
  (kind === "image" || kind === "pdf") && size !== undefined && size <= MOST_READ_BYTES;

/**
 * The engine's address for `path`, which streams it as a browser loads a
 * file, by ranges: `domicile://home/`, for the shell alone. `undefined`
 * outside `home`, and for a path with a dot file or folder in it, which the
 * engine refuses.
 */
export const homeUrl = (path: string, home: string): string | undefined => {
  if (!path.startsWith(`${home}/`)) {
    return undefined;
  }
  const parts = path.slice(home.length + 1).split("/");
  return parts.some((part) => part.startsWith(".") || part === "")
    ? undefined
    : `domicile://home/${parts.map(encodeURIComponent).join("/")}`;
};

/** What `name` is, by its extension; `undefined` for anything not drawn. */
export const mediaOf = (name: string): Media | undefined => {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? undefined : BY_EXTENSION[name.slice(dot + 1).toLowerCase()];
};
