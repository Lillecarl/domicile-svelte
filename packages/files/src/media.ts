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
 * The most bytes read for a preview of each kind. The whole file is read into
 * memory, so a film is not previewed.
 */
export const MOST_BYTES: Readonly<Record<MediaKind, number>> = {
  image: 50_000_000,
  pdf: 100_000_000,
  audio: 100_000_000,
  video: 300_000_000,
};

/** What `name` is, by its extension; `undefined` for anything not drawn. */
export const mediaOf = (name: string): Media | undefined => {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? undefined : BY_EXTENSION[name.slice(dot + 1).toLowerCase()];
};
