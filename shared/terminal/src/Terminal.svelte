<!-- The terminal: a login shell on a terminal of its own, drawn by xterm.js
     over the whole window. On a touch screen a row of the keys a phone's
     keyboard lacks sits under it; Ctrl and Alt there hold for the next key. -->
<script lang="ts">
  import { failed, showScreenKeyboard } from "@domicile-svelte/svelte";
  import { followPageTheme, themeOf } from "@domicile-svelte/theme";
  import Root from "@domicile-svelte/theme/root";
  import { FitAddon } from "@xterm/addon-fit";
  import { Terminal } from "@xterm/xterm";
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";

  import { terminalColors } from "./colors";
  import { type Arrow, arrow, type Held, NOTHING_HELD, typedWith } from "./keys";
  import { Session, type Start } from "./session";

  const { start }: { start: Start } = $props();
  const page = followPageTheme();

  const touch = new MediaQuery("(pointer: coarse)");

  let terminal: Terminal | undefined = $state.raw();
  let session: Session | undefined;
  let refit = () => {};
  let held: Held = $state(NOTHING_HELD);
  let title = $state("Terminal");

  const type = (data: string) => {
    session?.type(typedWith(data, held));
    held = NOTHING_HELD;
  };

  const mountTerminal = (screen: HTMLDivElement) => {
    const term = new Terminal({
      cursorBlink: true,
      fontFamily: untrack(() => page.mono),
      // Read once: a new pointer must not restart the shell.
      fontSize: untrack(() => touch.current) ? 13 : 14,
      scrollback: 10_000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(screen);
    // The engine shows the on-screen keyboard for a field tapped itself; a
    // tap here lands on xterm's screen, and xterm focuses its textarea.
    term.textarea?.setAttribute("virtualkeyboardpolicy", "manual");
    fit.fit();
    refit = () => fit.fit();

    const own = new Session(start, {
      size: () => ({ cols: term.cols, rows: term.rows }),
      write: (data) => term.write(data),
    });
    session = own;
    const typed = term.onData(type);
    const resized = term.onResize(({ cols, rows }) => own.resize({ cols, rows }));
    const titled = term.onTitleChange((named) => (title = named === "" ? "Terminal" : named));
    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown" || !event.ctrlKey || !event.shiftKey) return true;
      if (event.code === "KeyC") {
        navigator.clipboard.writeText(term.getSelection()).catch(failed("[terminal] copy"));
        return false;
      }
      if (event.code === "KeyV") {
        navigator.clipboard
          .readText()
          .then((text) => term.paste(text))
          .catch(failed("[terminal] paste"));
        return false;
      }
      return true;
    });
    const tapped = () => {
      term.focus();
      showScreenKeyboard();
    };
    screen.addEventListener("pointerdown", tapped);
    const watched = new ResizeObserver(() => fit.fit());
    watched.observe(screen);
    terminal = term;
    term.focus();
    void own.open();

    return () => {
      screen.removeEventListener("pointerdown", tapped);
      watched.disconnect();
      typed.dispose();
      resized.dispose();
      titled.dispose();
      own.close();
      session = undefined;
      terminal = undefined;
      term.dispose();
    };
  };

  $effect(() => {
    if (terminal === undefined) return;
    terminal.options.theme = terminalColors(themeOf(page.scheme));
  });
  // A new font changes each cell's size, so the rows and columns are fitted again.
  $effect(() => {
    if (terminal === undefined || terminal.options.fontFamily === page.mono) return;
    terminal.options.fontFamily = page.mono;
    refit();
  });

  /** A key on the row: it types, and the terminal keeps the keyboard. */
  const keep = (event: PointerEvent) => event.preventDefault();

  const sendArrow = (key: Arrow) => {
    session?.type(arrow(key, terminal?.modes.applicationCursorKeysMode ?? false));
    held = NOTHING_HELD;
  };

  const ARROWS: readonly { key: Arrow; label: string; name: string }[] = [
    { key: "left", label: "←", name: "Left" },
    { key: "down", label: "↓", name: "Down" },
    { key: "up", label: "↑", name: "Up" },
    { key: "right", label: "→", name: "Right" },
  ];
  const CHARACTERS: readonly string[] = ["|", "~", "/", "-"];
</script>

<svelte:head><title>{title}</title></svelte:head>

<Root />

<div class="terminal">
  <div class="screen" {@attach mountTerminal}></div>
  {#if touch.current}
    <div class="keys" role="toolbar" aria-label="Extra keys">
      <button type="button" onpointerdown={keep} onclick={() => type("\x1b")}>Esc</button>
      <button type="button" onpointerdown={keep} onclick={() => type("\t")}>Tab</button>
      <button
        type="button"
        aria-pressed={held.ctrl}
        onpointerdown={keep}
        onclick={() => (held = { ...held, ctrl: !held.ctrl })}
      >
        Ctrl
      </button>
      <button
        type="button"
        aria-pressed={held.alt}
        onpointerdown={keep}
        onclick={() => (held = { ...held, alt: !held.alt })}
      >
        Alt
      </button>
      {#each ARROWS as { key, label, name } (key)}
        <button type="button" aria-label={name} onpointerdown={keep} onclick={() => sendArrow(key)}>{label}</button>
      {/each}
      {#each CHARACTERS as character (character)}
        <button type="button" onpointerdown={keep} onclick={() => type(character)}>{character}</button>
      {/each}
    </div>
  {/if}
</div>

<style>
  :global(html),
  :global(body) {
    margin: 0;
    block-size: 100%;
    background: var(--ui-global-normal-background);
  }

  .terminal {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-rows: 1fr auto;
  }

  .screen {
    min-block-size: 0;
    padding: 0.25rem;
  }

  .keys {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    border-block-start: 1px solid var(--ui-border-normal);
    background: var(--ui-global-normal-background);
  }

  .keys button {
    min-block-size: 2.75rem;
    border: none;
    background: none;
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: var(--ui-text-small);
  }

  .keys button[aria-pressed="true"] {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .keys button:focus-visible {
    outline: 2px solid var(--ui-accent-normal);
    outline-offset: -2px;
  }
</style>
