<!--
  The sound mixer, a replacement for pavucontrol and pulsemixer, ported from
  manganese's. Speakers and Microphone: where sound goes or comes from, as
  people name it, over the volume of the one in use, then a volume for each
  role WirePlumber's role sinks keep apart, such as media and ring; the microphone is
  metered, so a person can see it hears them. Apps: each app playing or
  recording, with one volume for all of its sound and where it plays or
  records. Sound card modes, which rarely change, are folded away.
-->
<script lang="ts">
  import type { Audio, AudioDevice, AudioStream } from "@domicile-desktop/system-audio/audio";
  import type { Levels, Meters, SoundServer } from "@domicile-desktop/system-audio/sound-server";
  import { faMicrophone, faMicrophoneSlash } from "@domicile-svelte/theme/glyphs";

  import { ask, byApp, onTheMeter, primary, profileName, ROLE_LABELS, type Route, roleSinks, routesOf } from "./mixer";

  const { audio, sound }: { audio: Audio; sound: SoundServer } = $props();

  // The most a slider goes to, as pavucontrol's.
  const MOST = 1.5;

  const output = $derived(primary(audio.outputs));
  const input = $derived(primary(audio.inputs.filter((device) => !device.monitor)));
  const outputRoutes = $derived(routesOf(audio.outputs));
  const inputRoutes = $derived(routesOf(audio.inputs));
  const apps = $derived(byApp(audio.playback, audio.recording));
  // Media first, as a person reaches for it most.
  const roles = $derived(roleSinks(audio.outputs).toReversed());

  // Metering a microphone records it: only while the mixer is open.
  let levels = $state.raw<Levels>(new Map());
  let meters = $state.raw<Meters>();
  $effect(() => {
    const running = sound.meters((peaks) => {
      levels = new Map([...peaks].map(([id, peak]) => [id, onTheMeter(peak)]));
    });
    meters = running;
    return () => running.stop();
  });
  $effect(() => {
    const source = input === undefined ? undefined : audio.meters.get(input.id);
    meters?.meter(new Map(input === undefined || source === undefined ? [] : [[input.id, source]]));
  });

  const pick = (routes: readonly Route[], key: string) => {
    const route = routes.find((each) => each.key === key);
    if (route === undefined) {
      return;
    }
    if (!route.device.default) {
      ask(sound.setDefault(route.device.id));
    }
    if (route.port !== undefined && route.port.name !== route.device.port) {
      ask(sound.setPort(route.device.id, route.port.name));
    }
  };

  const setVolume = (ids: readonly string[], volume: number) => {
    for (const id of ids) {
      ask(sound.setVolume(id, volume));
    }
  };
  const setMuted = (ids: readonly string[], muted: boolean) => {
    for (const id of ids) {
      ask(sound.setMuted(id, muted));
    }
  };
  const moveAll = (streams: readonly AudioStream[], device: string) => {
    for (const stream of streams) {
      ask(sound.moveStream(stream.id, device));
    }
  };

  const percent = (volume: number) => `${Math.round(volume * 100)}%`;
  const label = (route: Route) => (route.detail === undefined ? route.label : `${route.label} (${route.detail})`);
</script>

{#snippet level(
  name: string,
  ids: readonly string[],
  volume: number,
  muted: boolean,
  kind: "output" | "input",
  meter: number | undefined,
)}
  <div class="level" class:muted>
    <button
      type="button"
      class="mute"
      aria-pressed={muted}
      aria-label="Mute {name}"
      title={muted ? `Unmute ${name}` : `Mute ${name}`}
      onclick={() => setMuted(ids, !muted)}
    >
      {#if kind === "output"}{muted ? "🔇" : "🔊"}{:else}{muted ? faMicrophoneSlash : faMicrophone}{/if}
    </button>
    <span class="track" style:--full={1 / MOST}>
      <span class="full" title="100%"></span>
      {#if meter !== undefined}
        <span class="meter" style:width="{meter * 100}%"></span>
      {/if}
      <input
        type="range"
        min="0"
        max={MOST}
        step="0.01"
        value={volume}
        aria-label={name}
        style:--fill="{(Math.min(volume, MOST) / MOST) * 100}%"
        oninput={(event) => setVolume(ids, Number(event.currentTarget.value))}
      />
    </span>
    <span class="percent">{percent(volume)}</span>
  </div>
{/snippet}

{#snippet routes(title: string, all: readonly Route[], device: AudioDevice, kind: "output" | "input")}
  <section>
    <header>
      <h2>{title}</h2>
      {#if all.length > 1}
        <select
          aria-label={kind === "output" ? "Play sound on" : "Record from"}
          value={all.find(({ picked }) => picked)?.key}
          onchange={(event) => pick(all, event.currentTarget.value)}
        >
          {#each all as route (route.key)}
            <option value={route.key}>{label(route)}</option>
          {/each}
        </select>
      {:else}
        <span class="device">{all[0] === undefined ? device.description : label(all[0])}</span>
      {/if}
    </header>
    {@render level(
      title,
      [device.id],
      device.volume,
      device.muted,
      kind,
      kind === "input" ? (levels.get(device.id) ?? 0) : undefined,
    )}
  </section>
{/snippet}

{#snippet streams(app: string, list: readonly AudioStream[], devices: readonly AudioDevice[], kind: "output" | "input")}
  {@const [first] = list}
  {#if first !== undefined}
    <div class="stream">
      <span class="where">{kind === "output" ? "Plays on" : "Records from"}</span>
      <select
        aria-label="{app} {kind === 'output' ? 'plays on' : 'records from'}"
        value={first.device}
        onchange={(event) => moveAll(list, event.currentTarget.value)}
      >
        {#each devices as device (device.id)}
          <option value={device.id}>{device.description}</option>
        {/each}
      </select>
    </div>
    {@render level(
      `${app} ${kind === "output" ? "playing" : "recording"}`,
      list.map(({ id }) => id),
      first.volume,
      first.muted,
      kind,
      undefined,
    )}
  {/if}
{/snippet}

<div class="mixer">
  {#if output === undefined && input === undefined}
    <p class="empty">No speakers or microphones.</p>
  {/if}
  {#if output !== undefined}
    {@render routes("Speakers", outputRoutes, output, "output")}
  {/if}
  {#if roles.length > 0}
    <section>
      <header><h2>Volumes</h2></header>
      {#each roles as { role, device } (device.id)}
        <span class="name">{ROLE_LABELS[role]}</span>
        {@render level(ROLE_LABELS[role], [device.id], device.volume, device.muted, "output", undefined)}
      {/each}
    </section>
  {/if}
  {#if input !== undefined}
    {@render routes("Microphone", inputRoutes, input, "input")}
  {/if}
  {#if apps.length > 0}
    <section>
      <header><h2>Apps</h2></header>
      {#each apps as app (app.name)}
        <div class="app">
          <span class="name" title={app.name}>{app.name}</span>
          {@render streams(app.name, app.playback, audio.outputs, "output")}
          {@render streams(app.name, app.recording, audio.inputs, "input")}
        </div>
      {/each}
    </section>
  {/if}
  {#if audio.cards.length > 0}
    <details>
      <summary>Sound card modes</summary>
      {#each audio.cards as card (card.id)}
        <label class="card">
          <span class="name" title={card.description}>{card.description}</span>
          <select
            value={card.profile}
            onchange={(event) => {
              const profile = event.currentTarget.value;
              if (profile !== card.profile) {
                ask(sound.setProfile(card.id, profile));
              }
            }}
          >
            {#each card.profiles as profile (profile.name)}
              <option value={profile.name}>
                {profileName(profile)}{profile.available ? "" : " (unavailable)"}
              </option>
            {/each}
          </select>
        </label>
      {/each}
    </details>
  {/if}
</div>

<style>
  .mixer {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  section,
  .app {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .app {
    padding-top: 6px;
    border-top: 1px solid var(--ui-global-light-background);
  }

  header {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    min-width: 0;
  }

  h2 {
    margin: 0;
    color: var(--ui-accent-normal);
    font-size: 12px;
    font-weight: bold;
    text-transform: uppercase;
  }

  .name,
  .device {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .device,
  .where {
    color: var(--ui-global-dark-foreground);
  }

  select {
    min-width: 0;
    max-width: 260px;
    padding: 3px 6px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
  }

  .stream,
  .card {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    min-width: 0;
  }

  .level {
    display: grid;
    grid-template-columns: auto 1fr 5ch;
    gap: 8px;
    align-items: center;
  }

  .mute {
    width: 28px;
    padding: 2px 0;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .mute:hover {
    background: var(--ui-global-light-background);
  }

  .muted .track,
  .muted .percent {
    opacity: 0.4;
  }

  .track {
    position: relative;
    display: flex;
    align-items: center;
    height: 18px;
  }

  /* Where 100% is: the thumb's centre travels from 7px to 7px short of the end. */
  .full {
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: calc(7px + (100% - 14px) * var(--full));
    width: 2px;
    margin-left: -1px;
    background: var(--palette-gray);
    pointer-events: none;
  }

  .meter {
    position: absolute;
    bottom: 0;
    left: 0;
    height: 3px;
    border-radius: 2px;
    background: var(--ui-status-success);
    transition: width 80ms linear;
  }

  @media (prefers-reduced-motion: reduce) {
    .meter {
      transition: none;
    }
  }

  input[type="range"] {
    width: 100%;
    height: 6px;
    margin: 0;
    border-radius: 3px;
    background: linear-gradient(to right, var(--ui-accent-normal) var(--fill), var(--ui-border-normal) var(--fill));
    appearance: none;
    cursor: pointer;
  }

  input[type="range"]::-webkit-slider-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--ui-global-normal-foreground);
    appearance: none;
  }

  .percent {
    color: var(--ui-global-dark-foreground);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  details summary {
    color: var(--ui-accent-normal);
    font-size: 12px;
    font-weight: bold;
    text-transform: uppercase;
    cursor: pointer;
  }

  details[open] summary {
    margin-bottom: 6px;
  }

  details .card + .card {
    margin-top: 6px;
  }

  .empty {
    margin: 0;
    color: var(--ui-global-dark-foreground);
  }
</style>
