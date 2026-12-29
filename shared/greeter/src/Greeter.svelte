<!--
  The login screen, as greetd's greeter: user and passphrase, then the
  session the config names. Once greetd has it, this desktop ends its own
  login session, and greetd starts the person's.
-->
<script lang="ts">
  import {
    answer,
    begin,
    connectGreetd,
    type Greetd,
    type Login,
    type Phase,
    reply,
    leave,
    type Step,
  } from "@domicile-svelte/greetd";
  import FieldKeymap from "@domicile-svelte/bar-keymap/field";
  import { ClockFace, SecretField } from "@domicile-svelte/lock";
  import { useDomicile, watch } from "@domicile-svelte/svelte";
  import Root from "@domicile-svelte/theme/root";
  import { onDestroy, untrack } from "svelte";

  import { CONFIG_PATH, type GreeterConfig, parseConfig, sessionEnv } from "./config";
  import { formBoxOf } from "./screen";

  const {
    bottom = 0,
    pinPad = false,
    pinLength = 0,
  }: {
    /** Pixels at the screen's bottom left free, such as for an on-screen keyboard. */
    bottom?: number;
    /** Digit keys under a passphrase field, for a touchscreen. */
    pinPad?: boolean;
    /** Log in as soon as the passphrase is this long; 0 waits for Enter. */
    pinLength?: number;
  } = $props();

  const id = $props.id();
  const domicile = useDomicile();
  const { files, processes, windows } = domicile;
  const displays = watch(domicile.displays, "change", () => domicile.displays.list);
  const box = $derived(formBoxOf(displays.current));

  let config = $state<GreeterConfig>();
  let problem = $state<string>();
  let username = $state("");
  let passphrase = $state("");
  let answerText = $state("");
  let phase = $state<Phase>();
  let note = $state<string>();
  let busy = $state(false);
  // Off at every start: debug mode is never remembered.
  let debug = $state(false);

  let userField = $state<HTMLInputElement | null>();
  let passField = $state<HTMLInputElement | null>();
  let answerField = $state<HTMLInputElement | null>();

  let greetd: Greetd | undefined;
  let login: Login | undefined;

  files.readText(CONFIG_PATH).then((read) =>
    read.match({
      Ok: (text) => {
        try {
          config = parseConfig(text);
          username = config.username ?? "";
        } catch (error) {
          problem = String(error);
        }
      },
      Err: (error) => {
        problem = `${CONFIG_PATH}: ${error.message}`;
      },
    }),
  );

  // The page takes the keyboard; the first empty field gets it. Not on each
  // keystroke in the user field, or the first letter would jump to the next.
  $effect(() => {
    // Again once the config fills in the user.
    void config;
    const field = phase?.kind === "asked" ? answerField : untrack(() => username) === "" ? userField : passField;
    if (field !== undefined && field !== null && !busy) {
      windows.focusShell();
      field.focus();
    }
  });

  const connection = async (): Promise<Greetd> => {
    if (greetd === undefined) {
      const connected = await connectGreetd(processes.spawn);
      greetd = connected.match({
        Ok: (client) => client,
        Err: (error) => {
          throw new Error(`greetd: ${error.message}`);
        },
      });
    }
    return greetd;
  };

  /** Send each step's request and take greetd's answer, until one needs the person. */
  const run = async (first: Step) => {
    if (login === undefined) {
      return;
    }
    busy = true;
    let step = first;
    try {
      const client = await connection();
      for (;;) {
        phase = step.phase;
        if (step.note !== undefined) {
          note = step.note;
        }
        if (step.send === undefined) {
          break;
        }
        step = answer(login, step.phase, await client.request(step.send));
      }
    } catch (error) {
      greetd?.close();
      greetd = undefined;
      phase = { kind: "failed", reason: String(error) };
    } finally {
      busy = false;
    }
    if (phase?.kind === "failed") {
      passphrase = "";
    }
    if (phase?.kind === "started") {
      void leave(processes.spawn);
    }
  };

  const logIn = () => {
    if (busy || config === undefined) {
      return;
    }
    if (username === "") {
      userField?.focus();
      return;
    }
    if (passphrase === "") {
      passField?.focus();
      return;
    }
    note = undefined;
    login = { username, passphrase, command: config.command, env: sessionEnv(config, debug) };
    void run(begin(login));
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    logIn();
  };

  const sendAnswer = () => {
    if (!busy && phase?.kind === "asked") {
      const text = answerText;
      answerText = "";
      void run(reply(text));
    }
  };
  const submitAnswer = (event: SubmitEvent) => {
    event.preventDefault();
    sendAnswer();
  };

  onDestroy(() => greetd?.close());

  const message = $derived(
    problem ??
      (phase?.kind === "failed"
        ? phase.reason
        : phase?.kind === "starting" || phase?.kind === "started"
          ? "Starting…"
          : busy
            ? "Checking…"
            : (note ?? "")),
  );
</script>

<Root />

<div class="backdrop"></div>
<div
  class="greeter"
  role="dialog"
  aria-label="Log in"
  style:left="{box?.x ?? 0}px"
  style:top="{box?.y ?? 0}px"
  style:width={box === undefined ? "100%" : `${box.width}px`}
  style:height={box === undefined ? `calc(100% - ${bottom}px)` : `${box.height - bottom}px`}
>
  <ClockFace />
  {#if phase?.kind === "asked" && phase.secret}
    <form onsubmit={submitAnswer}>
      <SecretField
        bind:field={answerField}
        bind:value={answerText}
        label={phase.prompt.trim()}
        pending={busy}
        {pinPad}
        enterLabel="Log in"
        autocomplete="one-time-code"
        describedby="{id}-message"
        onenter={sendAnswer}
      />
    </form>
  {:else if phase?.kind === "asked"}
    <form onsubmit={submitAnswer}>
      <label class="visually-hidden" for="{id}-answer">{phase.prompt.trim()}</label>
      <input
        bind:this={answerField}
        bind:value={answerText}
        id="{id}-answer"
        type="text"
        placeholder={phase.prompt.trim()}
        readonly={busy}
        aria-describedby="{id}-message"
      />
    </form>
  {:else}
    <form onsubmit={submit}>
      <label class="visually-hidden" for="{id}-user">User</label>
      <input
        bind:this={userField}
        bind:value={username}
        id="{id}-user"
        type="text"
        autocomplete="username"
        placeholder="User"
        readonly={busy}
        aria-describedby="{id}-message"
      />
      <SecretField
        bind:field={passField}
        bind:value={passphrase}
        label="Passphrase"
        pending={busy}
        {pinPad}
        {pinLength}
        enterLabel="Log in"
        describedby="{id}-message"
        onenter={logIn}
      />
      {#if (config?.debugEnv.length ?? 0) > 0}
        <label class="debug">
          <input
            type="checkbox"
            bind:checked={debug}
            disabled={busy}
            aria-describedby={debug ? `${id}-debug` : undefined}
          />
          Debug mode
        </label>
        {#if debug}
          <p class="debug-warning" id="{id}-debug">Not secure: programs on this desk can run script in its pages.</p>
        {/if}
      {/if}
      <!-- Enter in either field submits. -->
      <button type="submit" hidden>Log in</button>
    </form>
  {/if}
  <p
    class={["message", { failed: phase?.kind === "failed" || problem !== undefined }]}
    id="{id}-message"
    aria-live="polite"
  >
    {message}
  </p>
  <!-- As on the desk; the greeter binds no other keys. -->
  <FieldKeymap chord="Meta+space" />
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: var(--ui-global-dark-background);
  }

  .greeter {
    position: fixed;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
  }

  form {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  input:not([type="checkbox"]) {
    width: min(320px, 80vw);
    padding: 10px 14px;
    border: 2px solid var(--ui-global-light-background);
    border-radius: 10px;
    background: var(--ui-global-normal-background);
    color: inherit;
    font: inherit;
    font-size: var(--ui-text-title);
    text-align: center;
    outline: none;
  }

  input:focus-visible {
    border-color: var(--ui-accent-normal);
  }

  input:read-only {
    opacity: 0.6;
  }

  .debug {
    display: flex;
    align-items: center;
    gap: 0.5em;
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text);
  }

  .debug input {
    accent-color: var(--ui-status-error);
  }

  .debug-warning {
    margin: 0;
    color: var(--ui-status-error);
    font-size: var(--ui-text);
  }

  .message {
    min-height: 1.5em;
    margin: 0;
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text);
  }

  .failed {
    color: var(--ui-status-error);
  }
</style>
