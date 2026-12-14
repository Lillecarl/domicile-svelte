<!--
  The default output and input. Scroll changes the output by `step`; a click,
  left or right, opens the mixer under the item, and a middle click mutes the
  output. `up`, `down`, `mute` and `micMute` are for the media keys: each
  shows the level it asked for in a toast at the bottom of the screen.
  `bare` drops the bar item and keeps only the keys and their toast;
  `--volume-level-bottom` places the toast. Where the host has WirePlumber's
  role sinks, the keys change the role that plays now (see `keyRole`), and
  the default output during a `call`.
-->
<script lang="ts">
  import { soundServer } from "@domicile-desktop/system-audio/sound-server";
  import { BarItem, BarPanel } from "@domicile-svelte/bar";
  import { listen, useDomicile } from "@domicile-svelte/svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import { faMicrophone, faMicrophoneSlash } from "@domicile-svelte/theme/glyphs";

  import { ask, keyRole, keyStep, ROLE_LABELS, roleSinks } from "./mixer";
  import Mixer from "./Mixer.svelte";

  const {
    step = 0.01,
    keyStepBy = 0.05,
    bare = false,
    call = false,
    onclose,
  }: {
    step?: number;
    /** How far a volume key moves the output. */
    keyStepBy?: number;
    /** Only the volume keys and their toast, with no bar item. */
    bare?: boolean;
    /** A call is on: the keys change the output, which carries it. */
    call?: boolean;
    /** The mixer closed with the keyboard in the shell: hand it back. */
    onclose?: () => void;
  } = $props();

  const domicile = useDomicile();
  const sound = soundServer(domicile);
  const audio = listen(sound.watch);
  const output = $derived(audio.current?.outputs.find((device) => device.default));
  const roles = $derived(roleSinks(audio.current?.outputs ?? []));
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

  const setTarget = (id: string, volume: number) => {
    target = volume;
    sound
      .setVolume(id, volume)
      .then((result) => result.match({ Err: failed, Ok: () => undefined }))
      .catch(failed);
  };

  const scrolled = (event: WheelEvent) => {
    if (output !== undefined && event.deltaY !== 0) {
      const from = target ?? output.volume;
      setTarget(output.id, Math.round(Math.max(0, Math.min(1.5, from - Math.sign(event.deltaY) * step)) * 100) / 100);
    }
  };

  /** What a media key set, as the toast shows it. */
  type Level = { label: string; microphone?: boolean; level: number; muted: boolean };
  /** How long the toast stays after the last press. */
  const SHOWN_MS = 1500;
  let level = $state<Level>();
  let hide: ReturnType<typeof setTimeout> | undefined;
  const showLevel = (shown: Level) => {
    level = shown;
    clearTimeout(hide);
    hide = setTimeout(() => (level = undefined), SHOWN_MS);
  };
  $effect(() => () => clearTimeout(hide));

  // The role sink a key steps, and its volume asked for until the server
  // reports it, as `target` is for the output.
  let roleTarget = $state<{ id: string; volume: number }>();
  const stepBy = (by: number) => {
    const role = call ? undefined : keyRole(roles, audio.current?.playback ?? []);
    if (role !== undefined) {
      const { device } = role;
      const volume = keyStep(roleTarget?.id === device.id ? roleTarget.volume : device.volume, by);
      roleTarget = { id: device.id, volume };
      ask(sound.setVolume(device.id, volume));
      showLevel({ label: ROLE_LABELS[role.role], level: volume, muted: device.muted });
    } else if (output !== undefined) {
      const volume = keyStep(target ?? output.volume, by);
      setTarget(output.id, volume);
      showLevel({ label: call ? "Call" : "Volume", level: volume, muted: output.muted });
    }
  };
  $effect(() => {
    const asked = roleTarget;
    const device = roles.find((each) => each.device.id === asked?.id)?.device;
    if (asked !== undefined && device !== undefined && Math.abs(device.volume - asked.volume) < step / 2) {
      roleTarget = undefined;
    }
  });

  /** Raise the output by `keyStepBy`. */
  export const up = () => stepBy(keyStepBy);
  /** Lower the output by `keyStepBy`. */
  export const down = () => stepBy(-keyStepBy);
  /** Mute or unmute the output. */
  export const mute = () => {
    if (output !== undefined) {
      ask(sound.setMuted(output.id, !output.muted));
      showLevel({ label: "Volume", level: shown, muted: !output.muted });
    }
  };
  /** Mute or unmute the microphone. */
  export const micMute = () => {
    if (input !== undefined) {
      ask(sound.setMuted(input.id, !input.muted));
      showLevel({ label: "Microphone", microphone: true, level: input.volume, muted: !input.muted });
    }
  };

  let open = $state(false);
  let item = $state<HTMLElement>();

  const shut = () => {
    open = false;
    onclose?.();
  };
  const toggle = (event: MouseEvent) => {
    event.preventDefault();
    if (open) {
      shut();
    } else {
      open = true;
    }
  };
  const middle = (event: MouseEvent) => {
    if (event.button === 1 && output !== undefined) {
      ask(sound.setMuted(output.id, !output.muted));
    }
  };
</script>

{#if output !== undefined && !bare}
  <span class="volume" bind:this={item}>
    <BarItem
      title={output.description}
      expanded={open}
      onclick={toggle}
      oncontextmenu={toggle}
      onauxclick={middle}
      onwheel={scrolled}
    >
      <span>
        <span role="img" aria-label={output.muted ? "Volume, muted" : "Volume"}>{output.muted ? "🔇" : "🔊"}</span>
        {percent(shown)}
      </span>
      {#if input !== undefined}
        <span title={input.description}>
          <span role="img" aria-label={input.muted ? "Microphone, muted" : "Microphone"}>
            {input.muted ? faMicrophoneSlash : faMicrophone}
          </span>
          {percent(input.volume)}
        </span>
      {/if}
    </BarItem>
  </span>
{/if}

{#if level !== undefined}
  <div class="level" role="status" transition:fade={{ duration: prefersReducedMotion.current ? 0 : 150 }}>
    <span class="icon" aria-hidden="true">
      {#if !level.microphone}{level.muted ? "🔇" : "🔊"}{:else}{level.muted ? faMicrophoneSlash : faMicrophone}{/if}
    </span>
    <span class="label">{level.muted ? `${level.label} muted` : level.label}</span>
    <span class="percent">{percent(level.level)}</span>
    <span class="meter" class:muted={level.muted}><span style:width="{Math.min(100, level.level * 100)}%"></span></span>
  </div>
{/if}

{#if open && audio.current !== undefined}
  <BarPanel {item} label="Sound mixer" onclose={shut}>
    <Mixer audio={audio.current} {sound} />
  </BarPanel>
{/if}

<style>
  .volume {
    display: inline-flex;
  }
  .level {
    position: fixed;
    z-index: 30;
    bottom: var(--volume-level-bottom, 48px);
    left: 50%;
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 4px 10px;
    align-items: center;
    width: 280px;
    padding: 10px 14px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 8px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    transform: translateX(-50%);
    pointer-events: none;
    filter: drop-shadow(var(--ui-shadow-drop));
  }
  .icon {
    grid-row: span 2;
    font-size: 24px;
  }
  .label {
    font-weight: bold;
  }
  .percent {
    grid-row: span 2;
    font-variant-numeric: tabular-nums;
  }
  .meter {
    height: 6px;
    overflow: hidden;
    border-radius: 3px;
    background: var(--ui-global-light-background);
  }
  .meter > span {
    display: block;
    height: 100%;
    background: var(--ui-accent-normal);
  }
  .meter.muted > span {
    background: var(--palette-gray);
  }
</style>
