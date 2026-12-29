<!-- The camera: the viewfinder fills the window; the shutter saves a JPEG to
     ~/Pictures/Camera, and the switch steps through the cameras. -->
<script lang="ts">
  import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
  import { failed, useTimers } from "@domicile-svelte/svelte";
  import { mdCameraSwitch } from "@domicile-svelte/theme/glyphs";

  import { nextCamera, PHOTOS, photoName } from "./photos";

  const { files }: { files: AppDomicile["files"] } = $props();
  const timers = useTimers();

  let video = $state<HTMLVideoElement>();
  let cameras = $state.raw<readonly string[]>([]);
  let camera = $state<string>();
  // The open camera's name, as the system gives it, such as "Built-in Front Camera".
  let label = $state("");
  // The two back cameras share a name: the place in the list tells them apart.
  const place = $derived(camera === undefined ? -1 : cameras.indexOf(camera));
  let problem = $state<string>();
  let flash = $state(false);
  let last = $state<string>();
  let saving = $state(false);

  // The camera's stream, while one is open.
  let stream: MediaStream | undefined;
  // Counts opens and stops. An open whose count is no longer current was
  // superseded: the visibility handler and the switch overlap, and two live
  // getUserMedia calls each ask for permission, and one stops the other's
  // stream ("NotReadableError: Could not start video source").
  let attempt = 0;
  const stop = () => {
    attempt += 1;
    for (const track of stream?.getTracks() ?? []) {
      track.stop();
    }
    stream = undefined;
  };

  const list = async () => {
    const devices = await navigator.mediaDevices.enumerateDevices();
    cameras = devices.filter(({ kind }) => kind === "videoinput").map(({ deviceId: id }) => id);
  };

  // Which way the camera looks, for when the engine hides the cameras' ids.
  let facing = $state<"environment" | "user">("environment");

  // One getUserMedia at a time: each live call raises its own prompt.
  let opening: Promise<void> = Promise.resolve();
  const open = (deviceId: string | undefined) => {
    stop();
    const mine = attempt;
    opening = opening.then(() => (mine === attempt ? openNow(deviceId, mine) : undefined));
    return opening;
  };

  // Each open gets a PipeWire connection of its own through the camera
  // portal, and WirePlumber lets it see the cameras a moment after it
  // connects: an open that comes first finds none, as most did on the FP4
  // on 2026-12-08.
  const RETRIES = 8;
  const RETRY_MS = 250;
  const openNow = async (deviceId: string | undefined, mine: number, tries = 0): Promise<void> => {
    try {
      const opened = await navigator.mediaDevices.getUserMedia({
        video: {
          ...(deviceId === undefined || deviceId === "" ? { facingMode: facing } : { deviceId: { exact: deviceId } }),
          width: { ideal: 1920 },
          height: { ideal: 1440 },
        },
        audio: false,
      });
      if (mine !== attempt) {
        for (const track of opened.getTracks()) {
          track.stop();
        }
        return;
      }
      stream = opened;
      problem = undefined;
      if (video !== undefined) {
        video.srcObject = stream;
      }
      const track = opened.getVideoTracks()[0];
      // The id asked for, not the track's: nextCamera steps from it, and the
      // track's id need not be one enumerateDevices() lists.
      camera = deviceId === undefined || deviceId === "" ? track?.getSettings().deviceId : deviceId;
      label = track?.label ?? "";
      // The list comes after the first permission.
      await list();
    } catch (error) {
      // An id from an earlier list names no camera once PipeWire renumbers
      // them, as a WirePlumber restart does: look by which way it faces.
      const missing = error instanceof Error && error.name === "NotFoundError";
      if (mine === attempt && missing && deviceId !== undefined) {
        camera = undefined;
        await openNow(undefined, mine, tries);
        return;
      }
      if (mine === attempt && missing && tries < RETRIES) {
        await timers.sleep(RETRY_MS);
        if (timers.ended) {
          return;
        }
        await openNow(undefined, mine, tries + 1);
        return;
      }
      if (mine === attempt) {
        problem = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      }
    }
  };

  // The software ISP debayers every frame on the CPU: a stream nobody sees
  // heats the phone (three open camera windows reached its critical
  // temperature, 2026-12-08). It runs only while the page shows.
  $effect(() => {
    const shown = () => {
      if (document.visibilityState === "visible") {
        void open(camera);
      } else {
        stop();
      }
    };
    shown();
    document.addEventListener("visibilitychange", shown);
    return () => {
      document.removeEventListener("visibilitychange", shown);
      stop();
    };
  });

  // PipeWire's cameras arrive one by one, after the first is open.
  $effect(() => {
    const changed = () => void list().catch(failed("[camera] could not list cameras"));
    navigator.mediaDevices.addEventListener("devicechange", changed);
    return () => navigator.mediaDevices.removeEventListener("devicechange", changed);
  });

  const switchCamera = async () => {
    await list().catch(failed("[camera] could not list cameras"));
    // An engine that hides the ids lists each camera with an empty one.
    if (cameras.every((id) => id === "")) {
      facing = facing === "environment" ? "user" : "environment";
      await open(undefined);
    } else {
      await open(nextCamera(cameras, camera));
    }
  };

  const shoot = async () => {
    if (video === undefined || video.videoWidth === 0 || saving) {
      return;
    }
    saving = true;
    flash = true;
    timers.after(120, () => (flash = false));
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
      if (blob === null) {
        throw new Error("the frame would not encode");
      }
      // Fails when the folder is there already, which is fine.
      await files.createDir("Pictures");
      await files.createDir(PHOTOS);
      const written = await files.write(`${PHOTOS}/${photoName(new Date())}`, new Uint8Array(await blob.arrayBuffer()));
      written.match({
        Ok: () => {
          if (last !== undefined) {
            URL.revokeObjectURL(last);
          }
          last = URL.createObjectURL(blob);
          problem = undefined;
        },
        Err: (error) => (problem = `Not saved: ${error.message}`),
      });
    } catch (error) {
      problem = `Not saved: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      saving = false;
    }
  };
</script>

<svelte:head><title>Camera</title></svelte:head>

<div class="camera">
  <video bind:this={video} autoplay playsinline muted></video>
  {#if flash}<div class="flash"></div>{/if}
  {#if problem !== undefined}<p class="problem">{problem}</p>{/if}
  {#if label !== ""}<p class="label">
      {label}{place >= 0 && cameras.length > 1 ? ` · ${place + 1} of ${cameras.length}` : ""}
    </p>{/if}
  <div class="controls">
    <div class="last">
      {#if last !== undefined}<img src={last} alt="Last taken" />{/if}
    </div>
    <button class="shutter" type="button" aria-label="Take a photo" disabled={saving} onclick={() => void shoot()}
    ></button>
    <button class="switch" type="button" aria-label="Switch camera" onclick={() => void switchCamera()}>
      {mdCameraSwitch}
    </button>
  </div>
</div>

<style>
  :global(html),
  :global(body) {
    margin: 0;
    height: 100%;
    background: #000;
    font-family: system-ui, sans-serif, "Hack Nerd Font";
  }

  .camera {
    position: fixed;
    inset: 0;
    overflow: hidden;
    background: #000;
    color: #fff;
  }

  video {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .flash {
    position: absolute;
    inset: 0;
    background: #fff;
    opacity: 0.8;
  }

  .problem {
    position: absolute;
    inset: 16px 16px auto;
    margin: 0;
    padding: 10px 14px;
    border-radius: 12px;
    background: rgb(0 0 0 / 60%);
    font-size: 14px;
  }

  .label {
    position: absolute;
    inset: auto 0 132px;
    margin: 0;
    color: rgb(255 255 255 / 80%);
    font-size: 13px;
    text-align: center;
    text-shadow: 0 1px 3px #000;
  }

  .controls {
    position: absolute;
    inset: auto 0 0;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    justify-items: center;
    padding: 24px 24px 32px;
    background: linear-gradient(transparent, rgb(0 0 0 / 55%));
  }

  .last {
    width: 52px;
    height: 52px;
    overflow: hidden;
    border-radius: 50%;
    background: rgb(255 255 255 / 15%);
  }

  .last img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .shutter {
    width: 76px;
    height: 76px;
    border: 5px solid #fff;
    border-radius: 50%;
    background: rgb(255 255 255 / 25%);
  }

  .shutter:active {
    background: #fff;
  }

  .switch {
    width: 52px;
    height: 52px;
    border: none;
    border-radius: 50%;
    background: rgb(255 255 255 / 15%);
    color: #fff;
    font-family: inherit;
    font-size: 24px;
  }

  button:disabled {
    opacity: 0.4;
  }
</style>
