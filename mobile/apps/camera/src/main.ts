import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { mountApp } from "@domicile-svelte/svelte";

import Camera from "./Camera.svelte";

export const main = (root: HTMLElement, domicile: AppDomicile): void => {
  mountApp(Camera, root, { files: domicile.files });
};
