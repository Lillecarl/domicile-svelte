<!-- Messages: the conversations, one conversation's texts, and a new text.
     Back, the on-screen button or the phone's, goes up one view. -->
<script lang="ts">
  import { isRegistered, MessageState, numberKey, segments, talkingQuery, when } from "@domicile-svelte/modem";
  import { every, failed, followRequests, typeNow, useTimers } from "@domicile-svelte/svelte";
  import { followPageTheme } from "@domicile-svelte/theme";
  import Root from "@domicile-svelte/theme/root";
  import { tick, untrack } from "svelte";
  import { on } from "svelte/events";

  import type { Inbox } from "./inbox.svelte";

  const { inbox }: { inbox: Inbox } = $props();
  followPageTheme();

  /** `held`: the text whose actions show, so Back puts them away first. */
  type View = { kind: "list" } | { kind: "thread"; number: string; held?: string } | { kind: "new" };
  let views = $state.raw<View[]>([{ kind: "list" }]);
  const view = $derived<View>(views.at(-1) ?? { kind: "list" });
  // Each view is a history entry: the phone shell's Back steps an app
  // window's page back through its history, and leaves for Home at its start.
  const open = (next: View) => {
    views = [...views, next];
    history.pushState(views.length, "");
  };
  /** Show `next` in place of the view on top, as a sent new text becomes its thread. */
  const replace = (next: View) => {
    views = [...views.slice(0, -1), next];
  };
  const back = () => history.back();
  $effect(() => {
    const onPop = () => {
      // Null: a request's entry, which followRequests below reads.
      if (typeof history.state === "number") {
        views = views.slice(0, Math.max(1, history.state));
      }
    };
    history.replaceState(1, "");
    const stopPops = on(window, "popstate", onPop);
    // Opened as `messages.js#sms:<number>`, as the shell's T9 keypad and a
    // text's notification do: the conversation with that number, empty if
    // there is none yet, ready for a reply.
    const stopRequests = followRequests((request, added) =>
      untrack(() => {
        const number = request.startsWith("sms:") ? request.slice("sms:".length) : undefined;
        if (number === undefined || (view.kind === "thread" && numberKey(view.number) === numberKey(number))) {
          // The entry the request added shows nothing new.
          if (added) {
            history.back();
          }
        } else if (added) {
          views = [...views, { kind: "thread", number }];
          history.replaceState(views.length, "");
        } else {
          open({ kind: "thread", number });
        }
        void tick().then(() => composer?.focus());
      }),
    );
    return () => {
      stopPops();
      stopRequests();
    };
  });

  // The address of each view's entry says whose conversation it is, for the
  // shell. After the effect above, which reads a request from the address first.
  $effect(() => {
    const query = view.kind === "thread" ? talkingQuery(view.number) : "";
    history.replaceState(history.state, "", `${location.pathname}${query}`);
  });

  $effect(() => inbox.start());

  let now = $state(new Date());
  $effect(() => every(30_000, () => (now = new Date())));

  const online = $derived(inbox.modem !== undefined && isRegistered(inbox.modem));
  const network = $derived(
    !inbox.heard
      ? "Looking for the modem…"
      : inbox.modem === undefined
        ? "No modem"
        : online
          ? inbox.modem.operator || "Network"
          : "No network",
  );

  const thread = $derived(
    view.kind === "thread" ? inbox.conversations.find((each) => each.key === numberKey(view.number)) : undefined,
  );

  const held = $derived(
    view.kind === "thread" && view.held !== undefined
      ? thread?.messages.find((message) => message.id === view.held)
      : undefined,
  );
  const hold = (id: string) => {
    if (view.kind === "thread") {
      const next = { ...view, held: id };
      if (view.held === undefined) {
        open(next);
      } else {
        replace(next);
      }
    }
  };
  const COPIED_MS = 2_000;
  /** What the last copy came to, for a moment. */
  let copied = $state<string>();
  const telling = useTimers().slot();
  const tell = (outcome: string) => {
    copied = outcome;
    telling.start(COPIED_MS, () => (copied = undefined));
  };
  const copy = (text: string) => {
    navigator.clipboard.writeText(text).then(
      () => tell("Copied"),
      (error: unknown) => {
        failed("[messages] copy")(error);
        tell("Not copied");
      },
    );
    back();
  };

  // Reading a conversation marks it read, and so does a text arriving while it shows.
  $effect(() => {
    if (thread !== undefined && thread.unread > 0) {
      void inbox.markRead(thread.key);
    }
  });

  // A text half written stays with its conversation, as a notification opens another.
  let drafts = $state.raw<Readonly<Record<string, string>>>({});
  const draftKey = $derived(view.kind === "thread" ? numberKey(view.number) : "new");
  const draft = $derived(drafts[draftKey] ?? "");
  const write = (text: string) => {
    drafts = { ...drafts, [draftKey]: text };
  };
  let to = $state("");
  const length = $derived(segments(draft));

  const suggestions = $derived.by(() => {
    const query = to.trim().toLowerCase();
    if (query === "") {
      return [];
    }
    const digits = query.replace(/\D/g, "");
    return inbox.contacts
      .flatMap((contact) => contact.numbers.map((number) => ({ name: contact.name, number })))
      .filter(
        ({ name, number }) =>
          name.toLowerCase().includes(query) || (digits !== "" && number.replace(/\D/g, "").includes(digits)),
      )
      .slice(0, 6);
  });

  const send = (number: string) => {
    const text = draft.trim();
    if (text === "" || number.trim() === "") {
      return;
    }
    write("");
    void inbox.send(number.trim(), text);
    if (view.kind === "new") {
      replace({ kind: "thread", number: number.trim() });
      to = "";
    }
  };

  const initial = (name: string) => (/^[+\d]/.test(name) ? "#" : name.slice(0, 1).toUpperCase());

  const day = (at: string) => new Date(at).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

  let scroller = $state<HTMLElement>();
  let composer = $state<HTMLTextAreaElement>();
  $effect(() => {
    // Follow the newest text.
    void thread?.messages.length;
    scroller?.scrollTo({ top: scroller.scrollHeight });
  });
  // The keyboard coming up shrinks the texts after that scroll: the newest
  // stays in view.
  $effect(() => {
    if (scroller === undefined) {
      return;
    }
    const texts = scroller;
    const observer = new ResizeObserver(() => texts.scrollTo({ top: texts.scrollHeight }));
    observer.observe(texts);
    return () => observer.disconnect();
  });

  const stateText = {
    [MessageState.Sending]: "Sending…",
    [MessageState.Sent]: "Sent",
    [MessageState.Failed]: "Not sent. Tap to try again.",
    [MessageState.Received]: "",
  };
</script>

<svelte:head><title>Messages</title></svelte:head>

<Root touch />

<div class="app">
  {#if view.kind === "list"}
    <header>
      <h1>Messages</h1>
      <span class={["network", { offline: inbox.heard && !online }]}>{network}</span>
    </header>
    {#if inbox.problem !== undefined}
      <button class="problem" onclick={() => inbox.dismissProblem()}>{inbox.problem}</button>
    {/if}
    <ul class="conversations">
      {#each inbox.conversations as conversation (conversation.key)}
        {const last = $derived(conversation.messages.at(-1))}
        {const name = $derived(inbox.nameOf(conversation.number))}
        <li>
          <button class="conversation" onclick={() => open({ kind: "thread", number: conversation.number })}>
            <span class="avatar" aria-hidden="true">{initial(name)}</span>
            <span class="lines">
              <span class="top">
                <span class={["name", { unread: conversation.unread > 0 }]}>{name}</span>
                <span class="when">{last === undefined ? "" : when(last.at, now)}</span>
              </span>
              <span class="bottom">
                <span class={["preview", { unread: conversation.unread > 0 }]}>
                  {last?.state === MessageState.Received ? "" : "You: "}{last?.text ?? ""}
                </span>
                {#if conversation.unread > 0}<span class="badge" role="img" aria-label="{conversation.unread} unread">
                    {conversation.unread}
                  </span>{/if}
              </span>
            </span>
          </button>
        </li>
      {:else}
        <li class="empty">{inbox.loaded ? "No messages yet." : ""}</li>
      {/each}
    </ul>
    <button class="new" onclick={() => open({ kind: "new" })} disabled={!inbox.loaded}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75zM20.7 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75z"
        />
      </svg>
      New
    </button>
  {:else}
    <header>
      {#if held !== undefined}
        <button class="back" aria-label="Close" onclick={back}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"
            />
          </svg>
        </button>
        <span class="gap"></span>
        <button class="action" onclick={() => copy(held.text)}>Copy</button>
      {:else}
        <button class="back" aria-label="Back" onclick={back}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20z" />
          </svg>
        </button>
        {#if view.kind === "thread"}
          {const name = $derived(inbox.nameOf(view.number))}
          <div class="title">
            <h1>{name}</h1>
            {#if name !== view.number}<span class="sub">{view.number}</span>{/if}
          </div>
        {:else}
          <h1>New message</h1>
        {/if}
      {/if}
    </header>

    {#if view.kind === "new"}
      <label class="to">
        <span>To</span>
        <!-- A new text starts at the recipient, with the keyboard up. -->
        <input bind:value={to} inputmode="tel" autocomplete="off" placeholder="Name or number" {@attach typeNow} />
      </label>
      <ul class="suggestions">
        {#each suggestions as { name, number } (`${name}:${number}`)}
          <li>
            <button onclick={() => replace({ kind: "thread", number })}>
              <span class="avatar small" aria-hidden="true">{initial(name)}</span>
              <span class="lines"><span>{name}</span><span class="sub">{number}</span></span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    <div class="texts" bind:this={scroller}>
      {#if view.kind === "thread" && thread !== undefined}
        {#each thread.messages as message, at (message.id)}
          {const before = $derived(thread.messages[at - 1])}
          {#if before === undefined || new Date(before.at).toDateString() !== new Date(message.at).toDateString()}
            <div class="day">{day(message.at)}</div>
          {/if}
          {const out = $derived(message.state !== MessageState.Received)}
          <!-- A finger's tap does nothing; a key's press, whose detail is 0, stands for the hold. -->
          <button
            type="button"
            class={["bubble", { out, failed: message.state === MessageState.Failed, held: message.id === held?.id }]}
            oncontextmenu={(event) => {
              event.preventDefault();
              hold(message.id);
            }}
            onclick={(event) => {
              if (event.detail === 0) {
                hold(message.id);
              }
            }}
          >
            <span class="body">{message.text}</span>
            <span class="time">
              {new Date(message.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
            </span>
          </button>
          {#if out && (at === thread.messages.length - 1 || message.state !== MessageState.Sent)}
            {#if message.state === MessageState.Failed}
              <button class="state failed" onclick={() => void inbox.retry(message.id)}>
                {stateText[message.state]}
              </button>
            {:else}
              <span class="state">{stateText[message.state]}</span>
            {/if}
          {/if}
        {/each}
      {/if}
    </div>
    <div class="copied" role="status">
      {#if copied !== undefined}<span>{copied}</span>{/if}
    </div>

    <form
      class="composer"
      onsubmit={(event) => {
        event.preventDefault();
        send(view.kind === "thread" ? view.number : to);
      }}
    >
      <textarea
        bind:this={composer}
        bind:value={() => draft, write}
        rows="1"
        aria-label="Text message"
        placeholder={online ? "Text message" : "Text message (no network)"}
        onkeydown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}></textarea>
      {#if length.parts > 1 || length.left < 20}
        <span class="count">{length.left}{length.parts > 1 ? ` / ${length.parts}` : ""}</span>
      {/if}
      <button
        class="send"
        aria-label="Send"
        disabled={draft.trim() === "" || (view.kind === "new" && to.trim() === "") || !inbox.loaded}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z" /></svg>
      </button>
    </form>
  {/if}
</div>

<style>
  .app {
    --bg: var(--ui-global-dark-background);
    --surface: var(--ui-global-normal-background);
    --raised: var(--ui-global-light-background);
    --text: var(--ui-global-normal-foreground);
    --muted: var(--ui-global-dark-foreground);
    --accent: var(--ui-accent-normal);
    --danger: var(--ui-status-error);
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    color: var(--text);
    font: var(--ui-text)/1.35 var(--ui-font);
    overflow: hidden;
  }
  button,
  input,
  textarea {
    font: inherit;
    color: inherit;
  }
  button {
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
  }
  svg {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 56px;
    padding: 0 16px;
  }
  h1 {
    margin: 0;
    font-size: var(--ui-text-heading);
    font-weight: 600;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .title {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .title h1 {
    font-size: var(--ui-text-title);
  }
  .sub {
    color: var(--muted);
    font-size: var(--ui-text-small);
  }
  .back {
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    border-radius: 50%;
  }
  .gap {
    flex: 1;
  }
  .action {
    min-height: var(--ui-target);
    padding-inline: 1rem;
    border-radius: calc(var(--ui-target) / 2);
    color: var(--accent);
    font-weight: 600;
  }
  .action:active {
    background: var(--surface);
  }
  .network {
    font-size: var(--ui-text-small);
    color: var(--muted);
  }
  .network.offline {
    color: var(--danger);
  }
  .problem {
    margin: 0 16px 8px;
    padding: 10px 12px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--danger) 20%, transparent);
    text-align: left;
    font-size: var(--ui-text-small);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .conversations {
    flex: 1;
    overflow-y: auto;
  }
  .conversation,
  .suggestions button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 16px;
    text-align: left;
    min-height: 72px;
  }
  .conversation:active,
  .suggestions button:active {
    background: var(--surface);
  }
  .avatar {
    flex: none;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--raised);
    font-weight: 600;
  }
  .avatar.small {
    width: 36px;
    height: 36px;
  }
  .lines {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .top,
  .bottom {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .when {
    color: var(--muted);
    font-size: var(--ui-text-small);
  }
  .preview {
    flex: 1;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-text-small);
  }
  .unread {
    color: var(--text);
    font-weight: 600;
  }
  .badge {
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    border-radius: 10px;
    background: var(--accent);
    color: var(--ui-accent-on);
    font-size: var(--ui-text-small);
    display: grid;
    place-items: center;
  }
  .empty {
    padding: 48px 16px;
    text-align: center;
    color: var(--muted);
  }
  .new {
    position: absolute;
    right: 16px;
    bottom: 16px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 14px 20px;
    border-radius: 16px;
    background: var(--accent);
    color: var(--ui-accent-on);
    font-weight: 600;
    box-shadow: var(--ui-shadow-md);
  }
  :global(:root[data-hand="left"]) .new {
    right: auto;
    left: 16px;
  }
  .to {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0 16px;
    padding: 4px 0;
    border-bottom: 1px solid var(--raised);
  }
  .to span {
    color: var(--muted);
  }
  .to input {
    flex: 1;
    background: none;
    border: 0;
    outline: none;
    padding: 10px 0;
  }
  .to:has(input:focus-visible) {
    border-bottom-color: var(--accent);
  }
  .texts {
    flex: 1;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 12px;
  }
  .day {
    align-self: center;
    margin: 12px 0 4px;
    color: var(--muted);
    font-size: var(--ui-text-small);
  }
  .bubble {
    align-self: flex-start;
    max-width: 80%;
    padding: 8px 12px;
    border-radius: 18px 18px 18px 4px;
    text-align: start;
    cursor: default;
    background: var(--surface);
    display: flex;
    flex-direction: column;
  }
  .bubble.out {
    align-self: flex-end;
    border-radius: 18px 18px 4px 18px;
    background: var(--accent);
    color: var(--ui-accent-on);
  }
  .bubble.failed {
    background: color-mix(in srgb, var(--danger) 45%, var(--surface));
  }
  .bubble.held {
    outline: 2px solid var(--text);
    outline-offset: 2px;
  }
  .copied {
    position: relative;
    height: 0;
  }
  .copied span {
    position: absolute;
    inset-block-end: 0.5rem;
    inset-inline-start: 50%;
    translate: -50% 0;
    padding: 0.5rem 1rem;
    border-radius: 1rem;
    background: var(--raised);
    box-shadow: var(--ui-shadow-md);
    font-size: var(--ui-text-small);
  }
  .bubble .body {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .time {
    align-self: flex-end;
    font-size: var(--ui-text-small);
    opacity: 0.7;
  }
  .state {
    align-self: flex-end;
    font-size: var(--ui-text-small);
    color: var(--muted);
    margin-bottom: 4px;
  }
  .state.failed {
    color: var(--danger);
  }
  .composer {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    padding: 8px 12px 12px;
  }
  .composer textarea {
    flex: 1;
    resize: none;
    max-height: 30vh;
    field-sizing: content;
    padding: 12px 16px;
    border: 0;
    border-radius: 22px;
    background: var(--surface);
    outline: none;
  }
  .composer textarea:focus-visible {
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .count {
    align-self: center;
    color: var(--muted);
    font-size: var(--ui-text-small);
  }
  .send {
    flex: none;
    width: 46px;
    height: 46px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--accent);
    color: var(--ui-accent-on);
  }
  .send:disabled {
    background: var(--raised);
    color: var(--muted);
  }
</style>
