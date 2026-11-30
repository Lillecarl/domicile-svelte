<!--
  The default output and input. Scroll changes the output by `step`; a click,
  left or right, opens the mixer under the item, and a middle click mutes the
  output.
-->
<script lang="ts">
  import { soundServer } from "@domicile-desktop/system-audio/sound-server";
  import { BarItem } from "@domicile-svelte/bar";
  import { listen, useDomicile } from "@domicile-svelte/svelte";

  import { ask } from "./mixer";
  import Mixer from "./Mixer.svelte";

  const {
    step = 0.01,
    onclose,
  }: {
    step?: number;
    /** The mixer closed with the keyboard in the shell: hand it back. */
    onclose?: () => void;
  } = $props();

  const domicile = useDomicile();
  const sound = soundServer(domicile);
  const audio = listen(sound.watch);
  const output = $derived(audio.current?.outputs.find((device) => device.default));
  const input = $derived(audio.current?.inputs.find((device) => device.default && !device.monitor));

  const percent = (volume: number) => `${Math.round(volume * 100)}%`;

  // The volume the wheel asked for, until the sound server reports it. Each
  // notch steps from here and not from the reported volume, which lags a
  // pactl run behind: stepping from that made fast scrolling move one step
  // per round trip. The library coalesces the requests that queue up.
  let target = $state<number | undefined>();
  const shown = $derived(target ?? output?.volume ?? 0);

  $effect(() => {
    if (target !== undefined && output !== undefined && Math.abs(output.volume - target) < step / 2) {
      target = undefined;
    }
  });

  const failed = (error: unknown) => {
    console.error("could not set the volume", error);
    target = undefined;
  };

  const scrolled = (event: WheelEvent) => {
    if (output !== undefined && event.deltaY !== 0) {
      const from = target ?? output.volume;
      const volume = Math.round(Math.max(0, Math.min(1.5, from - Math.sign(event.deltaY) * step)) * 100) / 100;
      target = volume;
      sound
        .setVolume(output.id, volume)
        .then((result) => result.match({ Err: failed, Ok: () => undefined }))
        .catch(failed);
    }
  };

  let open = $state(false);
  // The panel's right edge, under the item's.
  let right = $state(8);
  let item = $state<HTMLElement>();
  let panel = $state<HTMLElement | null>();

  const shut = () => {
    open = false;
    onclose?.();
  };
  const toggle = (event: MouseEvent) => {
    event.preventDefault();
    if (open) {
      shut();
      return;
    }
    const box = item?.getBoundingClientRect();
    right = box === undefined ? 8 : Math.max(8, innerWidth - box.right);
    open = true;
  };
  const middle = (event: MouseEvent) => {
    if (event.button === 1 && output !== undefined) {
      ask(sound.setMuted(output.id, !output.muted));
    }
  };

  $effect(() => {
    if (panel === undefined || panel === null) {
      return;
    }
    const box = panel;
    domicile.windows.focusShell();
    box.focus();
    const outside = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && !box.contains(target) && item?.contains(target) !== true) {
        shut();
      }
    };
    // A press in a webview reaches this page only as its focus.
    const focused = (event: Event) => {
      if (event.target instanceof Element && event.target.localName === "webview") {
        shut();
      }
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", focused);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", focused);
    };
  });
</script>

{#if output !== undefined}
  <span class="volume" bind:this={item}>
    <BarItem title={output.description} onclick={toggle} oncontextmenu={toggle} onauxclick={middle} onwheel={scrolled}>
      <span>{output.muted ? "🔇" : "🔊"} {percent(shown)}</span>
      {#if input !== undefined}
        <span title={input.description}>{input.muted ? "\u{f131}" : "\u{f130}"} {percent(input.volume)}</span>
      {/if}
    </BarItem>
  </span>
{/if}

{#if open && audio.current !== undefined}
  <div
    class="panel"
    role="dialog"
    aria-label="Sound mixer"
    tabindex="-1"
    style:right="{right}px"
    bind:this={panel}
    onkeydown={(event) => event.key === "Escape" && shut()}
  >
    <Mixer audio={audio.current} {sound} />
  </div>
{/if}

<style>
  .volume {
    display: inline-flex;
  }

  .panel {
    position: fixed;
    top: calc(var(--bar-height, 32px) + 8px);
    z-index: 20;
    width: min(440px, calc(100vw - 16px));
    max-height: calc(100vh - var(--bar-height, 32px) - 16px);
    padding: 12px;
    border: 1px solid #45475a;
    border-radius: 10px;
    background: #181825;
    color: #cdd6f4;
    font:
      13px "Hack Nerd Font",
      monospace;
    white-space: normal;
    box-sizing: border-box;
    overflow-y: auto;
    outline: none;
    filter: drop-shadow(0 4px 12px #0008);
  }
</style>
