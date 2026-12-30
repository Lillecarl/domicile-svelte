<!-- Do not disturb, from quick settings: no heads-up notifications but
     critical ones, and feedbackd silent, calls' rings included, until it is
     pressed again. -->
<script lang="ts">
  import { faBell, faBellSlash } from "@domicile-svelte/theme/glyphs";

  import QuickToggle from "./QuickToggle.svelte";

  const { on, ontoggle }: { on: boolean; ontoggle: () => void } = $props();
</script>

<QuickToggle {on} label="Do not disturb" icon={on ? faBellSlash : faBell} {ontoggle} />
