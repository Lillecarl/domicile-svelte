import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { mount } from "svelte";

import Camera from "./Camera.svelte";

export const main = (root: HTMLElement, domicile: AppDomicile): void => {
  mount(Camera, { target: root, props: { files: domicile.files } });
};
