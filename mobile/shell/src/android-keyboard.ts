import { failed } from "@domicile-svelte/svelte";

/**
 * Tells Android how high the on-screen keyboard is, as no Wayland protocol
 * does. Android's side is croshome's `waydroid-keyboard`: an input method
 * that draws nothing and is as high as this says, so an app makes room.
 */
export class AndroidKeyboard {
  // The property is absent until told, which Android reads as hidden.
  #told = 0;
  #wanted = 0;
  #telling = false;
  readonly #run: (argv: string[]) => Promise<string | undefined>;

  /** `run` runs a command and gives what went wrong, if anything. */
  constructor(run: (argv: string[]) => Promise<string | undefined>) {
    this.#run = run;
  }

  /** The keyboard covers `pixels` of an Android window's bottom, in Android's pixels; 0 while hidden. */
  tell(pixels: number): void {
    this.#wanted = pixels;
    if (!this.#telling) {
      void this.#tellAll();
    }
  }

  // One command at a time, or an older height could land last.
  async #tellAll(): Promise<void> {
    this.#telling = true;
    while (this.#told !== this.#wanted) {
      this.#told = this.#wanted;
      await this.#run(["waydroid", "prop", "set", "waydroid.keyboard_height", String(this.#told)])
        .then((error) => (error === undefined ? undefined : failed("[phone] keyboard height for Android")(error)))
        .catch(failed("[phone] keyboard height for Android"));
    }
    this.#telling = false;
  }
}
