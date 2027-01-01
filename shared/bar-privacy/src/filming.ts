import { type Objects, propsOf, text } from "@domicile-svelte/patchbay/graph";

/**
 * A program's name without what a Nix wrapper puts around it.
 * `.chrome-unwrapped` gives `chrome`; `wrapped-app` stays as it is.
 * `name`: the program's own name.
 */
const WRAPPED = /^\.(?<name>.+?)-(?:un)?wrapped$/u;

const plain = (program: string): string => WRAPPED.exec(program)?.groups?.name ?? program;

/**
 * The apps that a camera's picture goes to now, each named once in the order
 * PipeWire lists them. A shared screen is a video source too, but not with
 * the role of a camera, and does not count.
 */
export const filmingApps = (objects: Objects): string[] => {
  const apps = [...objects.values()].flatMap(({ type, info }) => {
    if (type !== "PipeWire:Interface:Link" || info?.state !== "active") return [];
    const from = objects.get(Number(info["output-node-id"]));
    const to = objects.get(Number(info["input-node-id"]));
    if (from === undefined || to === undefined) return [];
    const source = propsOf(from);
    if (source["media.class"] !== "Video/Source" || source["media.role"] !== "Camera") return [];
    const client = objects.get(Number(propsOf(to)["client.id"]));
    const name = (client && text(propsOf(client), "application.name")) ?? text(propsOf(to), "node.name");
    return [name === undefined ? "An app" : plain(name)];
  });
  return [...new Set(apps)];
};
