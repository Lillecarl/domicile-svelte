import { failed } from "./failure";
import { useTimers } from "./timers";

const NOTE_MS = 2_000;

/** Puts text on the clipboard, and says for a moment what came of it. */
export type Copying = {
  /** What the last copy came to, for `CopyNote` of the theme. */
  readonly note: string | undefined;
  copy(text: string): void;
};

/** An app's own copying; `app` names it in the log. In a component, as its timer ends with it. */
export const useCopying = (app: string): Copying => {
  let note = $state<string>();
  const telling = useTimers().slot();
  const tell = (outcome: string) => {
    note = outcome;
    telling.start(NOTE_MS, () => (note = undefined));
  };
  return {
    get note() {
      return note;
    },
    copy: (text) => {
      navigator.clipboard.writeText(text).then(
        () => tell("Copied"),
        (error: unknown) => {
          failed(`[${app}] copy`)(error);
          tell("Not copied");
        },
      );
    },
  };
};
