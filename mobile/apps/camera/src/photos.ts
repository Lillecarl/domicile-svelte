/** Where photos go, from the home. */
export const PHOTOS = "Pictures/Camera";

const two = (n: number) => String(n).padStart(2, "0");

/** A photo's file name from when it was taken, as Android's camera names them. */
export const photoName = (at: Date): string =>
  `IMG_${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}_${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.jpg`;

/** The camera after `current` in `ids`, round; the first when `current` is none of them. */
export const nextCamera = (ids: readonly string[], current: string | undefined): string | undefined => {
  if (ids.length === 0) {
    return undefined;
  }
  const at = current === undefined ? -1 : ids.indexOf(current);
  return ids[(at + 1) % ids.length];
};
