// The PipeWire graph from `pw-dump`'s objects: nodes with their ports, and the
// links between ports. Only `PipeWire:Interface:{Node,Port,Link}` matter here.

/** What a port carries, from its `format.dsp`. */
export enum Carries {
  Audio = "audio",
  Midi = "midi",
  Video = "video",
  Other = "other",
}

/** Where a node is drawn: what makes sound on the left, what takes it on the right. */
export enum Column {
  Gives = 0,
  Both = 1,
  Takes = 2,
}

export type Port = {
  id: number;
  nodeId: number;
  name: string;
  /** A sink's monitor: a copy of what it plays. */
  monitor: boolean;
  carries: Carries;
};

export type Node = {
  id: number;
  /** `node.name`, which `pw-link` takes. */
  name: string;
  /** What a person calls it: `node.description`, else its nick or name. */
  title: string;
  /** `media.class`, such as `Audio/Sink`; empty when it has none. */
  mediaClass: string;
  column: Column;
  inputs: Port[];
  outputs: Port[];
};

export type Link = {
  id: number;
  output: number;
  input: number;
  /** Whether it passes data now; `paused` while nothing plays. */
  active: boolean;
};

export type Graph = { nodes: Node[]; links: Link[] };

/** An object `pw-dump` reports; `info` is null once it is gone. */
type Reported = { id: number; type: string; info: Record<string, unknown> | null };

/** Every object `pw-dump` has reported and not removed, by id. */
export type Objects = ReadonlyMap<number, Reported>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const reported = (value: unknown): Reported | undefined => {
  if (!isRecord(value) || typeof value.id !== "number") return undefined;
  const info = value.info === null ? null : isRecord(value.info) ? value.info : undefined;
  if (info === undefined) return undefined;
  return { id: value.id, type: typeof value.type === "string" ? value.type : "", info };
};

/**
 * `objects` after one batch of `pw-dump --monitor`: each object it names
 * replaces the one with its id, and one with a null `info` is removed. A
 * removal names no type, so it takes the type it had.
 */
export const applied = (objects: Objects, batch: unknown): Objects => {
  if (!Array.isArray(batch)) return objects;
  const next = new Map(objects);
  for (const value of batch) {
    const object = reported(value);
    if (object === undefined) continue;
    if (object.info === null) next.delete(object.id);
    else next.set(object.id, { ...object, type: object.type || (next.get(object.id)?.type ?? "") });
  }
  return next;
};

/** A property that holds text, when it has any. */
export const text = (props: Record<string, unknown>, key: string): string | undefined => {
  const value = props[key];
  return typeof value === "string" && value !== "" ? value : undefined;
};

/** What an object says of itself. */
export const propsOf = (object: Reported): Record<string, unknown> => {
  const props = object.info?.props;
  return isRecord(props) ? props : {};
};

/**
 * From the port's `format.dsp`, or, when it has none (a V4L2 camera's port),
 * from its node's `media.class`.
 */
export const carriesOf = (formatDsp: string | undefined, mediaClass = ""): Carries => {
  const format = (formatDsp ?? mediaClass).toLowerCase();
  if (format.includes("midi") || format.includes("ump")) return Carries.Midi;
  if (format.includes("audio")) return Carries.Audio;
  if (format.includes("video")) return Carries.Video;
  return Carries.Other;
};

export const columnOf = (mediaClass: string): Column => {
  if (mediaClass.startsWith("Stream/Output/") || /\/Source(\/|$)/u.test(mediaClass)) return Column.Gives;
  if (mediaClass.startsWith("Stream/Input/") || /\/Sink(\/|$)/u.test(mediaClass)) return Column.Takes;
  return Column.Both;
};

const byPortId = (a: { order: number }, b: { order: number }) => a.order - b.order;

/** The nodes that have ports, each column's by title, and the links between ports both known. */
export const graphOf = (objects: Objects): Graph => {
  const classes = new Map<number, string>();
  for (const object of objects.values()) {
    if (object.type === "PipeWire:Interface:Node") classes.set(object.id, text(propsOf(object), "media.class") ?? "");
  }
  const ports = new Map<number, { port: Port; output: boolean; order: number }>();
  for (const object of objects.values()) {
    if (object.type !== "PipeWire:Interface:Port") continue;
    const props = propsOf(object);
    const nodeId = props["node.id"];
    const direction = object.info?.direction;
    if (typeof nodeId !== "number" || (direction !== "input" && direction !== "output")) continue;
    ports.set(object.id, {
      port: {
        id: object.id,
        nodeId,
        name: text(props, "port.name") ?? `port ${object.id}`,
        monitor: props["port.monitor"] === true,
        carries: carriesOf(text(props, "format.dsp"), classes.get(nodeId)),
      },
      output: direction === "output",
      order: typeof props["port.id"] === "number" ? props["port.id"] : object.id,
    });
  }

  const nodes: Node[] = [];
  for (const object of objects.values()) {
    if (object.type !== "PipeWire:Interface:Node") continue;
    const own = [...ports.values()].filter(({ port }) => port.nodeId === object.id).sort(byPortId);
    if (own.length === 0) continue;
    const props = propsOf(object);
    const name = text(props, "node.name") ?? `node ${object.id}`;
    const mediaClass = classes.get(object.id) ?? "";
    nodes.push({
      id: object.id,
      name,
      title: text(props, "node.description") ?? text(props, "node.nick") ?? name,
      mediaClass,
      column: columnOf(mediaClass),
      inputs: own.filter(({ output }) => !output).map(({ port }) => port),
      outputs: own.filter(({ output }) => output).map(({ port }) => port),
    });
  }
  nodes.sort((a, b) => a.column - b.column || a.title.localeCompare(b.title) || a.id - b.id);

  const links: Link[] = [];
  for (const object of objects.values()) {
    if (object.type !== "PipeWire:Interface:Link" || object.info === null) continue;
    const output = object.info["output-port-id"];
    const input = object.info["input-port-id"];
    if (typeof output !== "number" || typeof input !== "number") continue;
    if (!ports.has(output) || !ports.has(input)) continue;
    links.push({ id: object.id, output, input, active: object.info.state === "active" });
  }
  return { nodes, links };
};
