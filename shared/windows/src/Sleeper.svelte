<!-- A page that is not loaded: unloaded to free its memory, or of the last session. -->
<script lang="ts">
  const { page, onwake }: { page: { url: string; title: string }; onwake: () => void } = $props();

  const host = $derived(URL.canParse(page.url) ? new URL(page.url).hostname : page.url);
</script>

<button type="button" onclick={onwake}>
  <span class="title">{page.title || host}</span>
  <span>{host}</span>
</button>

<style>
  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 100%;
    height: 100%;
    padding: 16px;
    border: 0;
    background: var(--ui-global-dark-background);
    color: var(--ui-muted-foreground);
    font: var(--ui-text) sans-serif;
    text-align: center;
    overflow-wrap: anywhere;
  }

  .title {
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-title);
  }
</style>
