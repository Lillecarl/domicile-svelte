<!-- Quick settings' brightness slider. It sets the backlight through logind,
     which lets the session's own user do it with no root; it follows the
     finger, the newest position going out once the one before is done. -->
<script lang="ts">
  import { Bus } from "@domicile-desktop/sdk/system";
  import { useDomicile, failed } from "@domicile-svelte/svelte";
  import { mdBrightness5, mdBrightness7 } from "@domicile-svelte/theme/glyphs";

  import { levelAt, positionOf } from "./brightness";

  const domicile = useDomicile();
  const BACKLIGHTS = "/sys/class/backlight";

  let device = $state<string>();
  // logind's session object by its ID: `session/auto` is unknown to a caller
  // outside a session. The audit session ID is logind's, and an object path
  // escapes its leading digit.
  let session = "/org/freedesktop/login1/session/auto";
  let max = $state(0);
  let position = $state(50);

  // Read on each mount: the shade mounts it as it opens.
  $effect(() => {
    void (async () => {
      const listed = (await domicile.files.readDir(BACKLIGHTS)).unwrapOr([]);
      const name = listed[0]?.name;
      if (name === undefined) {
        return;
      }
      const read = async (file: string) =>
        Number((await domicile.files.readText(`${BACKLIGHTS}/${name}/${file}`)).unwrapOr("0").trim());
      const [level, most, id] = await Promise.all([
        read("brightness"),
        read("max_brightness"),
        domicile.files.readText("/proc/self/sessionid"),
      ]);
      const own = id.unwrapOr("").trim();
      if (/^\d+$/.test(own)) {
        session = `/org/freedesktop/login1/session/_3${own}`;
      }
      device = name;
      max = most;
      position = positionOf(level, most);
    })();
  });

  let sending = false;
  let next: number | undefined;
  const send = async () => {
    if (sending || next === undefined || device === undefined) {
      return;
    }
    sending = true;
    const level = next;
    next = undefined;
    try {
      const set = await domicile.dbus.call({
        bus: Bus.System,
        destination: "org.freedesktop.login1",
        path: session,
        interface: "org.freedesktop.login1.Session",
        member: "SetBrightness",
        signature: "ssu",
        body: ["backlight", device, level],
      });
      set.match({ Ok: () => undefined, Err: failed("[brightness]") });
    } catch (error) {
      console.error("[brightness]", error);
    } finally {
      // A throw must not freeze the slider until the shade opens again.
      sending = false;
    }
    void send();
  };
</script>

<label class="brightness">
  <span class="sun" aria-hidden="true">{mdBrightness5}</span>
  <input
    type="range"
    aria-label="Brightness"
    min="0"
    max="100"
    bind:value={position}
    disabled={device === undefined}
    oninput={() => {
      next = levelAt(position, max);
      void send();
    }}
  />
  <span class="sun bright" aria-hidden="true">{mdBrightness7}</span>
</label>

<style>
  .brightness {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-basis: 100%;
    height: 44px;
    padding: 0 14px;
    border-radius: 22px;
    background: var(--ui-global-light-background);
  }
  input {
    flex: 1;
  }
  .sun {
    font-size: calc(var(--ui-icon) * 0.8);
  }
  .bright {
    font-size: var(--ui-icon);
  }
</style>
