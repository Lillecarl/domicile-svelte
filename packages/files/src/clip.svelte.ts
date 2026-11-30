/** What Ctrl+C or Ctrl+X took in any file window, for Ctrl+V in any other. */
class Clip {
  taken = $state.raw<{ how: "copy" | "move"; paths: readonly string[] }>();
}

export const clip = new Clip();
