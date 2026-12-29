<!-- The time and date over the lock screen's and the greeters' fields. -->
<script lang="ts">
  import { now } from "@domicile-svelte/svelte";

  const { small = false }: { /** Small and low, out of a picture's way. */ small?: boolean } = $props();

  const clock = now();
</script>

<!-- 24-hour, as the bar's clock: the engine's locale comes from LANG
     (en_US, AM/PM), and it does not read LC_TIME. -->
<time class={{ small }} data-solid>
  {clock.current.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
</time>
<p class={["date", { small }]} data-solid>
  {clock.current.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}
</p>

<style>
  time {
    font-size: 96px;
    font-weight: 300;
    line-height: 1;
  }

  time.small {
    font-size: 32px;
  }

  .date {
    margin: 0 0 32px;
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-heading);
  }

  .date.small {
    margin-bottom: 8px;
    font-size: var(--ui-text);
  }
</style>
