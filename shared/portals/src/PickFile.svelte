<!--
  One file to open, in the shell's file chooser, for a control the shell
  draws itself. Mount it to ask; `onchosen` gets the file's path, or
  undefined when the chooser is cancelled.
-->
<script lang="ts">
  import {
    type FileChooserFilter,
    FileChooserMode,
    type PortalAnswer,
    PortalAnswerKind,
  } from "@domicile-desktop/sdk/portal";
  import { useDomicile } from "@domicile-svelte/svelte";

  import FileChooser from "./FileChooser.svelte";

  const {
    title,
    filter,
    onchosen,
  }: { title: string; filter: FileChooserFilter; onchosen: (path: string | undefined) => void } = $props();

  const { files } = useDomicile();
  // The chooser's places start at the home, which "." resolves to.
  let home = $state<string>();
  $effect(() => {
    void files.stat(".").then((stat) => (home = stat.match({ Ok: ({ realPath }) => realPath ?? "/", Err: () => "/" })));
  });

  const answered = (answer: PortalAnswer) =>
    onchosen(answer.kind === PortalAnswerKind.FileChooser ? answer.chosen.paths[0] : undefined);
</script>

{#if home !== undefined}
  <FileChooser
    body={{
      acceptLabel: "Choose",
      choices: [],
      currentFilter: 0,
      currentFolder: undefined,
      currentName: undefined,
      directory: false,
      files: [],
      filters: [filter],
      home,
      mode: FileChooserMode.Open,
      multiple: false,
      title,
    }}
    answer={answered}
  />
{/if}
