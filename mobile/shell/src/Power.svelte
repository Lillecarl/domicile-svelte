<!-- The power button in quick settings, and the sheet it opens: lock, log
     out, restart, power off. A tap on one is the choice; the sheet is the
     question, as Android's power menu is. -->
<script lang="ts">
  import { useDomicile } from "@domicile-svelte/svelte";
  import { mdLock, mdLogout, mdPower, mdRestart } from "@domicile-svelte/theme/glyphs";

  const { onchosen }: { /** The sheet closed on a choice: close what opened it. */ onchosen: () => void } = $props();

  const domicile = useDomicile();
  let open = $state(false);

  const failed = (what: string) => (error: unknown) => console.error(`[power] ${what}`, error);
  const run = (what: string, argv: readonly string[]) => {
    domicile.processes
      .run(argv)
      .then((result) =>
        result.match({
          Ok: ({ code, stderr }) => (code === 0 ? undefined : failed(what)(stderr)),
          Err: failed(what),
        }),
      )
      .catch(failed(what));
  };

  // `-i`: the person just chose it, so an inhibitor must not refuse it, as
  // `domicile power-off` does after its dialog. Log out ends this login
  // session, which returns to the greeter.
  const CHOICES = [
    { label: "Lock", icon: mdLock, run: () => domicile.session.lock() },
    {
      label: "Log out",
      icon: mdLogout,
      run: () => run("log out", ["sh", "-c", 'exec loginctl terminate-session "$XDG_SESSION_ID"']),
    },
    { label: "Restart", icon: mdRestart, run: () => run("restart", ["systemctl", "-i", "reboot"]) },
    { label: "Power off", icon: mdPower, run: () => run("power off", ["systemctl", "-i", "poweroff"]) },
  ];

  const choose = (choice: (typeof CHOICES)[number]) => {
    open = false;
    onchosen();
    choice.run();
  };
</script>

<button class="power" type="button" aria-label="Power" aria-expanded={open} onclick={() => (open = !open)}>
  {mdPower}
</button>

{#if open}
  <div class="scrim" role="presentation" onclick={() => (open = false)}></div>
  <div class="sheet" role="menu" aria-label="Power">
    {#each CHOICES as choice (choice.label)}
      <button type="button" role="menuitem" onclick={() => choose(choice)}>
        <span class="icon" aria-hidden="true">{choice.icon}</span>
        {choice.label}
      </button>
    {/each}
  </div>
{/if}

<style>
  .power {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: 20px;
  }

  .scrim {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: color-mix(in srgb, var(--palette-black) 45%, transparent);
  }

  .sheet {
    position: fixed;
    inset: auto 16px 50%;
    z-index: 21;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    padding: 16px;
    translate: 0 50%;
    border-radius: 24px;
    background: var(--ui-global-dark-background);
  }

  .sheet button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 18px 8px;
    border: none;
    border-radius: 18px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: 15px;
  }

  .icon {
    font-size: 26px;
  }
</style>
