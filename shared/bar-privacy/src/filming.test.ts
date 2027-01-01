import { describe, expect, test } from "bun:test";

import { applied, type Objects } from "@domicile-svelte/patchbay/graph";

import { filmingApps } from "./filming";

const object = (id: number, type: string, props: object, info: object = {}) => ({
  id,
  type: `PipeWire:Interface:${type}`,
  info: { ...info, props },
});
const camera = object(68, "Node", { "media.class": "Video/Source", "media.role": "Camera" });
const screen = object(69, "Node", { "media.class": "Video/Source", "node.name": "screen" });
const client = object(77, "Client", { "application.name": ".chrome-unwrapped" });
const stream = object(78, "Node", { "client.id": 77, "media.class": "Stream/Input/Video", "node.name": "stream" });
const link = (id: number, from: number, to: number, state = "active") =>
  object(id, "Link", {}, { "output-node-id": from, "input-node-id": to, state });

const read = (...objects: object[]): Objects => applied(new Map(), objects);

describe("filmingApps", () => {
  test("names the program a camera's picture goes to, without its wrapper", () => {
    expect(filmingApps(read(camera, client, stream, link(80, 68, 78)))).toEqual(["chrome"]);
  });

  test("an app with two cameras is named once", () => {
    const front = { ...camera, id: 70 };
    expect(filmingApps(read(camera, front, client, stream, link(80, 68, 78), link(81, 70, 78)))).toEqual(["chrome"]);
  });

  test("not a shared screen, a link that waits, or a camera nothing takes", () => {
    expect(filmingApps(read(screen, client, stream, link(80, 69, 78)))).toEqual([]);
    expect(filmingApps(read(camera, client, stream, link(80, 68, 78, "paused")))).toEqual([]);
    expect(filmingApps(read(camera))).toEqual([]);
  });

  test("a stream of no known client goes by its node", () => {
    expect(filmingApps(read(camera, stream, link(80, 68, 78)))).toEqual(["stream"]);
  });

  test("nothing films once the link is gone", () => {
    const filming = read(camera, client, stream, link(80, 68, 78));
    expect(filmingApps(applied(filming, [{ id: 80, info: null }]))).toEqual([]);
  });
});
