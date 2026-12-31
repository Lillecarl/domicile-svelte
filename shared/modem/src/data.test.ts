import { Ok } from "@cprussin/option-result";
import type { DbusCall } from "@domicile-desktop/sdk/system";
import { expect, test } from "bun:test";

import { MobileData, mobileDataOf, modemDeviceOf, type NmBus, DataOutcome, dataOutcomeOf, setMobileData } from "./data";
import { type Modem, ModemState } from "./mm";

const modem = (state: ModemState): Modem => ({
  path: "/m/0",
  state,
  signal: 70,
  operator: "3 SE",
  roaming: false,
  access: 0,
  ownNumbers: [],
  messaging: true,
  voice: true,
  emergencyOnly: false,
  modes: undefined,
  supportedModes: [],
  simAsk: undefined,
  simLock: undefined,
});

test("mobile data follows the modem's state", () => {
  expect(mobileDataOf(undefined)).toBe(MobileData.Unavailable);
  expect(mobileDataOf(modem(ModemState.Searching))).toBe(MobileData.Unavailable);
  expect(mobileDataOf(modem(ModemState.Registered))).toBe(MobileData.Off);
  expect(mobileDataOf(modem(ModemState.Connecting))).toBe(MobileData.Connecting);
  expect(mobileDataOf(modem(ModemState.Connected))).toBe(MobileData.On);
  expect(mobileDataOf(modem(ModemState.Disconnecting))).toBe(MobileData.Disconnecting);
});

test("a modem that was connecting and is off again was refused", () => {
  expect(dataOutcomeOf(MobileData.Connecting, MobileData.Off)).toBe(DataOutcome.Refused);
  expect(dataOutcomeOf(MobileData.Connecting, MobileData.On)).toBe(DataOutcome.Made);
  expect(dataOutcomeOf(undefined, MobileData.On)).toBe(DataOutcome.Made);
});

test("turning it off, a lost network and a change of the signal are neither", () => {
  expect(dataOutcomeOf(MobileData.Off, MobileData.Connecting)).toBeUndefined();
  expect(dataOutcomeOf(MobileData.Disconnecting, MobileData.Off)).toBeUndefined();
  expect(dataOutcomeOf(MobileData.On, MobileData.Off)).toBeUndefined();
  expect(dataOutcomeOf(MobileData.On, MobileData.On)).toBeUndefined();
  expect(dataOutcomeOf(MobileData.Connecting, MobileData.Unavailable)).toBeUndefined();
});

test("the modem device is the first of NetworkManager's modem type", () => {
  expect(
    modemDeviceOf([
      ["/d/1", 2],
      ["/d/2", 8],
      ["/d/3", 8],
    ]),
  ).toBe("/d/2");
  expect(modemDeviceOf([["/d/1", 2]])).toBeUndefined();
});

/** NetworkManager with a Wi-Fi device and a modem; `asked` holds each method call but Get. */
const nmBus = () => {
  const asked: string[] = [];
  const types: Record<string, number> = { "/d/1": 2, "/d/2": 8 };
  const bus: NmBus = {
    call: async ({ path, member, body }: DbusCall) => {
      if (member === "GetDevices") {
        return Ok({ signature: "ao", body: [Object.keys(types)] });
      }
      if (member === "Get") {
        return Ok({ signature: "v", body: [{ signature: "u", value: types[path] }] });
      }
      asked.push(`${path} ${member} ${JSON.stringify(body)}`);
      return Ok({ signature: "", body: [] });
    },
  };
  return { bus, asked };
};

test("off disconnects the modem device, and on activates its best connection", async () => {
  const { bus, asked } = nmBus();
  expect((await setMobileData(bus, false)).isOk()).toBe(true);
  expect((await setMobileData(bus, true)).isOk()).toBe(true);
  expect(asked).toEqual(["/d/2 Disconnect []", '/org/freedesktop/NetworkManager ActivateConnection ["/","/d/2","/"]']);
});
