<!-- The back camera, with a card-shaped guide: the shutter crops the frame
     to the guide and hands the photo on as a JPEG. -->
<script lang="ts">
  import { rectOf, useTimers } from "@domicile-svelte/svelte";
  import { on } from "svelte/events";

  import { CARD_ASPECT, fitWidth, frameBox, PHOTO_WIDTH } from "./capture";

  const {
    hint,
    onphoto,
    oncancel,
  }: { hint: string | undefined; onphoto: (jpeg: Uint8Array) => void; oncancel: () => void } = $props();
  const timers = useTimers();

  let video = $state<HTMLVideoElement>();
  let guide = $state<HTMLDivElement>();
  let problem = $state<string>();
  let ready = $state(false);
  let taking = $state(false);

  let stream: MediaStream | undefined;
  // Counts opens and stops: an open whose count is no longer current was
  // superseded, and stops the stream it got. Two live getUserMedia calls
  // stop each other's streams (the Camera app, 2026-12-08).
  let attempt = 0;
  const stop = () => {
    attempt += 1;
    ready = false;
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = undefined;
  };

  // WirePlumber shows the cameras to a new PipeWire connection a moment
  // after it connects: an open that comes first finds none (the Camera app).
  const RETRIES = 8;
  const RETRY_MS = 250;
  const open = async (mine: number, tries = 0): Promise<void> => {
    try {
      const opened = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      });
      if (mine !== attempt) {
        for (const track of opened.getTracks()) track.stop();
        return;
      }
      stream = opened;
      problem = undefined;
      if (video !== undefined) video.srcObject = stream;
    } catch (error) {
      if (mine !== attempt) return;
      if (error instanceof Error && error.name === "NotFoundError" && tries < RETRIES) {
        await timers.sleep(RETRY_MS);
        if (!timers.ended) await open(mine, tries + 1);
        return;
      }
      problem = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    }
  };

  // The software ISP debayers every frame on the CPU, on the cores OCR
  // needs next: the camera runs only while the page shows.
  $effect(() => {
    const shown = () => {
      stop();
      if (document.visibilityState === "visible") void open(attempt);
    };
    shown();
    const stopShown = on(document, "visibilitychange", shown);
    return () => {
      stopShown();
      stop();
    };
  });

  // A card held a little off the guide still fits whole.
  const MARGIN = 0.08;
  const JPEG_QUALITY = 0.92;

  const shoot = async () => {
    if (video === undefined || guide === undefined || video.videoWidth === 0 || taking) return;
    taking = true;
    const view = rectOf(video);
    const card = rectOf(guide);
    const box = frameBox(
      { width: video.videoWidth, height: video.videoHeight },
      { width: view.width, height: view.height },
      { x: card.left - view.left, y: card.top - view.top, width: card.width, height: card.height },
      MARGIN,
    );
    const size = fitWidth(box, PHOTO_WIDTH);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext("2d")?.drawImage(video, box.x, box.y, box.width, box.height, 0, 0, size.width, size.height);
    stop();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    taking = false;
    if (blob === null) {
      problem = "The photo would not encode. Try again.";
      void open(attempt);
      return;
    }
    onphoto(new Uint8Array(await blob.arrayBuffer()));
  };
</script>

<div class="viewfinder">
  <video bind:this={video} autoplay playsinline muted onplaying={() => (ready = true)}></video>
  <div class="guide" bind:this={guide} style:aspect-ratio={CARD_ASPECT}></div>
  <p class="hint" aria-live="polite">
    {problem ?? hint ?? "Fill the frame with the front of the ID card, where the CAN is printed."}
  </p>
  <div class="controls">
    <button type="button" class="cancel" onclick={oncancel}>Cancel</button>
    <button
      type="button"
      class="shutter"
      aria-label="Take the photo"
      disabled={!ready || taking}
      onclick={() => void shoot()}
    ></button>
    <span></span>
  </div>
</div>

<style>
  .viewfinder {
    position: fixed;
    inset: 0;
    overflow: hidden;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font: var(--ui-text)/1.35 var(--ui-font);
  }
  video {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .guide {
    position: absolute;
    inset-block-start: 40%;
    inset-inline-start: 50%;
    inline-size: 90%;
    translate: -50% -50%;
    border: 2px solid var(--ui-accent-normal);
    border-radius: 0.75rem;
    /* Dims the frame around the guide. */
    box-shadow: 0 0 0 100vmax var(--ui-scrim);
  }
  .hint {
    position: absolute;
    inset: 1rem 1rem auto;
    margin: 0;
    text-align: center;
  }
  .controls {
    position: absolute;
    inset: auto 0 0;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    justify-items: center;
    padding: 1.5rem 1.5rem 2rem;
  }
  .cancel {
    padding: 0.5rem 1rem;
    border: 0;
    border-radius: 999px;
    background: var(--ui-global-normal-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
  }
  .shutter {
    inline-size: 4.75rem;
    block-size: 4.75rem;
    border: 0.3rem solid var(--ui-global-normal-foreground);
    border-radius: 50%;
    background: var(--ui-accent-normal);
  }
  .shutter:disabled {
    opacity: 0.4;
  }
  button:focus-visible {
    outline: 2px solid var(--ui-accent-normal);
    outline-offset: 2px;
  }
</style>
