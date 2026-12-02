import { describe, expect, test } from "bun:test";

import { applied, Carries, carriesOf, Column, columnOf, graphOf, type Objects } from "./graph";
// pymux's own PipeWire with `pw-loopback` running: its microphone feeds the
// loopback, which plays into its speaker.
import dump from "./pw-dump.fixture.json";

const read = (...batches: unknown[]): Objects => batches.reduce<Objects>(applied, new Map());

describe("graphOf", () => {
  const graph = graphOf(read(dump));
  const node = (name: string) => graph.nodes.find((node) => node.name === name);

  test("a node with no ports is left out", () => {
    expect(node("pymux-clock")).toBeUndefined();
  });

  test("nodes go to columns by what they do, each column by title", () => {
    expect(graph.nodes.map(({ name, column }) => [name, column])).toEqual([
      ["output.pw-loopback-805742", Column.Gives],
      ["pymux-microphone", Column.Gives],
      ["input.pw-loopback-805742", Column.Takes],
      ["pymux-speaker", Column.Takes],
    ]);
  });

  test("a sink takes on its playback ports and gives on its monitors", () => {
    const speaker = node("pymux-speaker");
    expect(speaker?.inputs.map(({ name, monitor }) => [name, monitor])).toEqual([
      ["playback_FL", false],
      ["playback_FR", false],
    ]);
    expect(speaker?.outputs.map(({ name, monitor }) => [name, monitor])).toEqual([
      ["monitor_FL", true],
      ["monitor_FR", true],
    ]);
  });

  test("links join output ports to input ports", () => {
    expect(graph.links.map(({ output, input, active }) => [output, input, active]).sort()).toEqual([
      [37, 53, true],
      [49, 38, true],
      [52, 39, true],
    ]);
  });

  test("a port of a node the dump has not named yet keeps its links out", () => {
    const linkOnly = read([
      { id: 9, type: "PipeWire:Interface:Link", info: { "output-port-id": 1, "input-port-id": 2 } },
    ]);
    expect(graphOf(linkOnly)).toEqual({ nodes: [], links: [] });
  });
});

describe("applied", () => {
  test("a null info removes the object, and its link with it", () => {
    const before = read(dump);
    const after = applied(before, [{ id: 54, info: null }]);
    expect(graphOf(after).links.map(({ id }) => id)).not.toContain(54);
    expect(graphOf(before).links.map(({ id }) => id)).toContain(54);
  });

  test("a node that goes takes its ports out of the drawing once they go too", () => {
    const gone = applied(read(dump), [
      { id: 48, info: null },
      { id: 49, info: null },
      { id: 52, info: null },
    ]);
    expect(graphOf(gone).nodes.map(({ name }) => name)).not.toContain("output.pw-loopback-805742");
    expect(graphOf(gone).links.map(({ input }) => input)).toEqual([53]);
  });

  test("a later report replaces the earlier one", () => {
    const paused = applied(read(dump), [
      { id: 54, type: "PipeWire:Interface:Link", info: { "output-port-id": 49, "input-port-id": 38, state: "paused" } },
    ]);
    expect(graphOf(paused).links.find(({ id }) => id === 54)?.active).toBe(false);
  });

  test("what is not an array of objects changes nothing", () => {
    const objects = read(dump);
    expect(applied(objects, { id: 1 })).toBe(objects);
    expect(graphOf(applied(objects, [42, "x", { id: "1" }]))).toEqual(graphOf(objects));
  });
});

describe("columnOf", () => {
  test.each([
    ["Audio/Source", Column.Gives],
    ["Audio/Source/Virtual", Column.Gives],
    ["Video/Source", Column.Gives],
    ["Stream/Output/Audio", Column.Gives],
    ["Audio/Sink", Column.Takes],
    ["Stream/Input/Audio", Column.Takes],
    ["Midi/Bridge", Column.Both],
    ["Audio/Duplex", Column.Both],
    ["", Column.Both],
  ])("%s", (mediaClass, column) => {
    expect(columnOf(mediaClass)).toBe(column);
  });
});

describe("carriesOf", () => {
  test.each([
    ["32 bit float mono audio", Carries.Audio],
    ["8 bit raw midi", Carries.Midi],
    ["32 bit raw UMP", Carries.Midi],
    ["32 bit float RGBA video", Carries.Video],
    [undefined, Carries.Other],
  ])("%s", (format, carries) => {
    expect(carriesOf(format)).toBe(carries);
  });

  test("a port with no format carries what its node's class says", () => {
    // A V4L2 camera's port has no `format.dsp`.
    expect(carriesOf(undefined, "Video/Source")).toBe(Carries.Video);
    expect(carriesOf("32 bit float mono audio", "Video/Source")).toBe(Carries.Audio);
  });
});
