/**
 * What holds for every strip `normalized` returns. Each problem is a sentence;
 * none means the strip is whole. Tests check it after every step, and a dev
 * build after every action.
 */
import { cellsOf } from "./columns";
import type { Env, Strip } from "./strip";
import { windowsOf } from "./workspaces";

const repeated = (keys: readonly string[]): string[] => keys.filter((key, at) => keys.indexOf(key) !== at);

export const problemsOf = (strip: Strip, env: Env): string[] => {
  const problems: string[] = [];
  const open = new Set([...env.open.tiled, ...env.open.floating]);
  const parked = new Set(strip.parked);
  const screens = env.screens.length === 0 ? ["page"] : env.screens.map(({ name }) => name);

  const ids = strip.workspaces.map(({ id }) => id);
  for (const id of new Set(ids.filter((id, at) => ids.indexOf(id) !== at))) {
    problems.push(`workspace ${id} is there twice`);
  }

  const placed = strip.workspaces.flatMap(windowsOf);
  for (const key of new Set(repeated(placed))) {
    problems.push(`${key} is placed more than once`);
  }
  for (const key of placed) {
    if (!open.has(key)) {
      problems.push(`${key} is placed but not open`);
    } else if (parked.has(key)) {
      problems.push(`${key} is placed and parked`);
    }
  }
  for (const key of open) {
    if (!parked.has(key) && !placed.includes(key)) {
      problems.push(`${key} is open but has no place`);
    }
  }
  for (const workspace of strip.workspaces) {
    for (const key of workspace.floating) {
      if (!env.open.floating.includes(key)) {
        problems.push(`${key} floats on workspace ${workspace.id} but is not a floating window`);
      }
    }
    for (const column of workspace.columns) {
      for (const key of column.windows) {
        if (!env.open.tiled.includes(key)) {
          problems.push(`${key} is in a column on workspace ${workspace.id} but is not a tiled window`);
        }
      }
      const cells = cellsOf(column).flatMap(({ tabs }) => tabs);
      if (cells.length !== column.windows.length || column.windows.some((key) => !cells.includes(key))) {
        problems.push(`a column on workspace ${workspace.id} has cells that differ from its windows`);
      }
      if (!(column.width > 0)) {
        problems.push(`a column on workspace ${workspace.id} has width ${column.width}`);
      }
    }
  }

  for (const screen of screens) {
    const own = strip.workspaces.filter((each) => each.screen === screen);
    const end = own.at(-1);
    if (end === undefined || end.columns.length > 0 || end.floating.length > 0) {
      problems.push(`screen ${screen} has no empty workspace at its end`);
    }
    const shown = strip.shownOn.get(screen);
    if (shown !== undefined && !own.some(({ id }) => id === shown)) {
      problems.push(`screen ${screen} shows workspace ${shown}, which is not on it`);
    }
  }
  for (const workspace of strip.workspaces) {
    if (!screens.includes(workspace.screen)) {
      problems.push(`workspace ${workspace.id} is on ${workspace.screen}, which is no screen`);
    }
  }

  const active = strip.active;
  if (active !== undefined) {
    if (!open.has(active)) {
      problems.push(`the active window ${active} is not open`);
    } else if (parked.has(active)) {
      problems.push(`the active window ${active} is parked`);
    } else {
      const home = strip.workspaces.find((each) => windowsOf(each).includes(active));
      if (home !== undefined && strip.shownOn.get(home.screen) !== home.id) {
        problems.push(`the active window ${active} is on workspace ${home.id}, which its screen does not show`);
      }
    }
  }

  for (const [name, keys] of [
    ["history", strip.history],
    ["asked", strip.asked],
    ["fullscreen", strip.fullscreen],
  ] as const) {
    for (const key of keys) {
      if (!open.has(key)) {
        problems.push(`${key} is in ${name} but not open`);
      }
    }
  }
  for (const key of new Set(repeated(strip.history))) {
    problems.push(`${key} is in history twice`);
  }
  for (const key of new Set(repeated(strip.parked))) {
    problems.push(`${key} is parked twice`);
  }
  return problems;
};
