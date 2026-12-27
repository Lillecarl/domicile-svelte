/** The app on a fake reader holding a tag with a link and a text: no phone, no plugd. */
import { mount } from "svelte";

import { fakeReader, SAMPLE_NDEF } from "./fake";
import Nfc from "./Nfc.svelte";
import { Scanner } from "./scanner.svelte";

export const main = (root: HTMLElement): void => {
  const reader = fakeReader({ uid: Uint8Array.of(0x04, 0x6f, 0x3a, 0xb2, 0x51, 0x29, 0x80), ndef: SAMPLE_NDEF });
  mount(Nfc, { target: root, props: { scanner: new Scanner(reader) } });
};
