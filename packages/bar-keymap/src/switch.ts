import { KeymapChoice } from "@domicile-desktop/sdk/keymap-choice";
import type { useDomicile } from "@domicile-svelte/svelte";

type Keyboard = ReturnType<typeof useDomicile>["keyboard"];

const failed = (error: unknown) => console.error("could not switch the keymap", error);

/** Switch to the next of the config's keymaps. */
export const nextKeymap = (keyboard: Keyboard): void => {
  keyboard
    .selectKeymap(KeymapChoice.Next())
    .then((result) => result.match({ Err: failed, Ok: () => undefined }))
    .catch(failed);
};
