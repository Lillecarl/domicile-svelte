/**
 * The app on a fake reader holding a tag with a link and a text, and a fake
 * eMRTD plugin that finds a CAN on any photo: no phone, no plugd. The
 * viewfinder uses the browser's own camera.
 */
import { mount } from "svelte";

import { fakeEmrtd, fakeReader, SAMPLE_NDEF } from "./fake";
import { Identity } from "./identity.svelte";
import Nfc from "./Nfc.svelte";
import { Scanner } from "./scanner.svelte";

// ICAO 9303-11 appendix D's made-up passport.
const DEMO_MRZ = { document: "L898902C", birth: "690806", expiry: "940623" };

export const main = (root: HTMLElement): void => {
  const reader = fakeReader({ uid: Uint8Array.of(0x04, 0x6f, 0x3a, 0xb2, 0x51, 0x29, 0x80), ndef: SAMPLE_NDEF });
  mount(Nfc, {
    target: root,
    props: {
      scanner: new Scanner(reader),
      identity: new Identity(fakeEmrtd("123456", undefined, undefined, DEMO_MRZ)),
    },
  });
};
