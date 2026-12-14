import { KeymapChoice } from "@domicile-desktop/sdk/keymap-choice";
import type { useDomicile } from "@domicile-svelte/svelte";
import { failed } from "@domicile-svelte/svelte";

type Keyboard = ReturnType<typeof useDomicile>["keyboard"];

const fail = failed("could not switch the keymap");

/** Switch to the next of the config's keymaps. */
export const nextKeymap = (keyboard: Keyboard): void => {
  keyboard
    .selectKeymap(KeymapChoice.Next())
    .then((result) => result.match({ Err: fail, Ok: () => undefined }))
    .catch(fail);
};
