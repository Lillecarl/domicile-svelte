import { Err, Ok } from "@cprussin/option-result";
import { Listened, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { expect, test } from "bun:test";

import { AndroidText, keyboardHeightOf, watchWaydroid } from "./android";

/** Commands that end when the test says so; `told` has the last word of each. */
const held = () => {
  const told: string[] = [];
  const ends: (() => void)[] = [];
  const run = (argv: string[]) => {
    told.push(argv.at(-1) ?? "");
    return new Promise<undefined>((done) => ends.push(() => done(undefined)));
  };
  const end = async () => {
    ends.shift()?.();
    await Bun.sleep(0);
  };
  return { run, told, end };
};

test("Android is told each new height, and nothing while it stays", async () => {
  const { run, told, end } = held();
  const keyboard = keyboardHeightOf(run);
  keyboard.tell("0");
  expect(told).toEqual([]);
  keyboard.tell("650");
  await end();
  keyboard.tell("650");
  keyboard.tell("0");
  await end();
  expect(told).toEqual(["650", "0"]);
});

test("heights that pass while a command runs are skipped, and the last one lands", async () => {
  const { run, told, end } = held();
  const keyboard = keyboardHeightOf(run);
  keyboard.tell("650");
  keyboard.tell("0");
  keyboard.tell("800");
  expect(told).toEqual(["650"]);
  await end();
  await end();
  expect(told).toEqual(["650", "800"]);
});

test("a command that fails does not stop the next", async () => {
  const told: string[] = [];
  const keyboard = keyboardHeightOf((argv) => {
    told.push(argv.at(-1) ?? "");
    return Promise.reject(new Error("no waydroid"));
  });
  keyboard.tell("650");
  await Bun.sleep(0);
  keyboard.tell("0");
  await Bun.sleep(0);
  expect(told).toEqual(["650", "0"]);
});

test("each session of Waydroid is told the text size, and a change while it runs", async () => {
  const { run, told, end } = held();
  const text = new AndroidText(run);
  text.scale(1.3);
  expect(told).toEqual([]);
  text.session(":1.7");
  expect(told).toEqual(["1.3"]);
  await end();
  text.session(":1.7");
  text.scale(1.3);
  expect(told).toEqual(["1.3"]);
  text.scale(1);
  await end();
  text.session(undefined);
  text.scale(1.5);
  text.session(":1.9");
  await end();
  expect(told).toEqual(["1.3", "1", "1.5"]);
});

test("a session of Waydroid is seen as it starts and as it ends", async () => {
  let owner: string | undefined;
  let say: (name: string) => void = () => undefined;
  const dbus = {
    call: async () =>
      owner === undefined
        ? Err({ kind: SystemErrorKind.Dbus, message: "NameHasNoOwner" })
        : Ok({ signature: "s", body: [owner] }),
    match: async () => {
      const items = new ReadableStream({
        start: (controller) => {
          say = (name) =>
            controller.enqueue(Listened.Heard({ member: "NameOwnerChanged", body: [name, "", owner ?? ""] } as never));
        },
      });
      return Ok({ items, stop: () => undefined, ended: new Promise(() => undefined) });
    },
  };
  const seen: (string | undefined)[] = [];
  const stop = watchWaydroid(dbus as never, (session) => seen.push(session));
  await Bun.sleep(5);
  owner = ":1.7";
  say("org.other");
  await Bun.sleep(5);
  expect(seen).toEqual([undefined]);
  say("id.waydro.Session");
  await Bun.sleep(5);
  owner = undefined;
  say("id.waydro.Session");
  await Bun.sleep(5);
  expect(seen).toEqual([undefined, ":1.7", undefined]);
  stop();
});
