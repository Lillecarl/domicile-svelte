<!-- The desk's base rules and the tokens that do not change with the scheme.
     `paint` sets the scheme's colours and `--ui-font` on the root; this
     cascades them into every element. Render it once at the top of a shell. -->
<!-- Without a TypeScript script block, svelte-check types an import of it as `any`. -->
<script lang="ts"></script>

<style>
  :global(:root) {
    /* A shell sets its own on the element that holds its bar. Nothing here
       derives from it: a var() resolves where it is declared, so a derived
       token would keep this value under that element. */
    --bar-height: 32px;

    /* Shadows are black whatever the scheme: a light scheme's dark colour
       would lift a panel off a light page by too little. */
    --ui-shadow-sm: 0 2px 10px #0007;
    --ui-shadow-md: 0 4px 16px #0008;
    --ui-shadow-lg: 0 8px 24px #000a;
    --ui-shadow-xl: 0 12px 48px #000c;
    /* For `filter: drop-shadow()`, which follows a panel's arrow. */
    --ui-shadow-drop: 0 4px 12px #0008;
    --ui-scrim: #0008;

    font-family: var(--ui-font);
    color: var(--ui-global-normal-foreground);
    accent-color: var(--ui-accent-normal);
    scrollbar-color: var(--ui-border-normal) transparent;
  }

  /* Not inherited, unlike the colour. */
  :global(*) {
    scrollbar-width: thin;
  }

  /* Form controls take the engine's own face, not the page's, so an icon
     glyph in a button would have no font. */
  :global(button),
  :global(input),
  :global(select),
  :global(textarea) {
    font-family: inherit;
  }

  /* Every tooltip the shell draws, a page's or its own, looks the same. Its
     owner places it and sets nothing else here. */
  :global([role="tooltip"]) {
    box-sizing: border-box;
    width: max-content;
    padding: 5px 9px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    background: color-mix(in srgb, var(--ui-tooltip-background) 85%, transparent);
    color: var(--ui-tooltip-foreground);
    font: 12px var(--ui-font);
    white-space: pre-line;
    overflow-wrap: anywhere;
    box-shadow: var(--ui-shadow-md);
    pointer-events: none;
  }

  /* Read by a screen reader, drawn nowhere. Not `display: none`, which hides
     it from the reader too. */
  :global(.visually-hidden) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
