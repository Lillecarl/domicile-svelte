/** What the phone runs, as the notification center's last line names it. */
import type { useDomicile } from "@domicile-svelte/svelte";

import { type Hardware, readHardware } from "./hardware";

/** `PRETTY_NAME` from an os-release file, such as "NixOS 26.11 (Zokor)". */
export const prettyName = (osRelease: string): string | undefined => {
  const line = osRelease.split("\n").find((each) => each.startsWith("PRETTY_NAME="));
  return line?.slice("PRETTY_NAME=".length).replace(/^"(.*)"$/, "$1") || undefined;
};

/**
 * The newest generation among a profiles directory's names, such as 173 of
 * "system-9-link" and "system-173-link". The system profile points at it
 * after a switch, which sets it with no rollback.
 */
export const newestGeneration = (names: readonly string[]): number | undefined => {
  const numbers = names.flatMap((name) => {
    const found = /^system-(\d+)-link$/.exec(name);
    return found === null ? [] : [Number(found[1])];
  });
  return numbers.length === 0 ? undefined : Math.max(...numbers);
};

/** "NixOS 26.11 (Zokor) · generation 173 · Linux 7.2.0", leaving out what is unknown. */
export const aboutLine = (parts: { os?: string; generation?: number; kernel?: string }): string =>
  [
    parts.os,
    parts.generation === undefined ? undefined : `generation ${parts.generation}`,
    parts.kernel === undefined ? undefined : `Linux ${parts.kernel}`,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");

/** What the phone runs and what it is; each part unknown when its file reads nothing. */
export type About = { readonly os?: string; readonly generation?: number; readonly kernel?: string } & Hardware;

type Files = ReturnType<typeof useDomicile>["files"];

/** Reads what the phone runs now: a switch moves the generation. */
export const readAbout = async (files: Files): Promise<About> => {
  const text = async (path: string) => (await files.readText(path)).unwrapOr("");
  const [osRelease, profiles, kernel, hardware] = await Promise.all([
    text("/etc/os-release"),
    files.readDir("/nix/var/nix/profiles"),
    text("/proc/sys/kernel/osrelease"),
    readHardware(files),
  ]);
  return {
    ...hardware,
    os: prettyName(osRelease),
    generation: newestGeneration(profiles.match({ Ok: (entries) => entries.map(({ name }) => name), Err: () => [] })),
    kernel: kernel.trim() || undefined,
  };
};
