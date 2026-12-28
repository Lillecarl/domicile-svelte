/**
 * Window stills in the shell page's IndexedDB, so Recents has a picture of a
 * restored window before it draws. Not localStorage: a still is a full-size
 * PNG of about 140 kB, and localStorage holds 5 MB and blocks the page.
 */

import { failed } from "@domicile-svelte/svelte";

import type { KeptStills } from "./stills.svelte";

const STORE = "stills";

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });

const opened = (name: string): Promise<IDBDatabase> => {
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  return done(request);
};

/** Stills kept in the IndexedDB database `name`; a failure loses a picture, never the window. */
export const indexedStills = (name: string): KeptStills => {
  let database: Promise<IDBDatabase> | undefined;
  const store = async (mode: IDBTransactionMode) => {
    database ??= opened(name);
    return (await database).transaction(STORE, mode).objectStore(STORE);
  };
  const write = (change: (into: IDBObjectStore) => IDBRequest) =>
    void store("readwrite")
      .then((into) => done(change(into)))
      .catch(failed("[windows] kept still"));
  return {
    get: (key) =>
      store("readonly")
        .then((from) => done<unknown>(from.get(key)))
        .then((still) => (typeof still === "string" ? still : undefined))
        .catch(failed("[windows] kept still")),
    put: (key, still) => write((into) => into.put(still, key)),
    delete: (key) => write((into) => into.delete(key)),
    keys: () =>
      store("readonly")
        .then((from) => done(from.getAllKeys()))
        .then((keys) => keys.filter((key): key is string => typeof key === "string"))
        .catch((error: unknown) => failed("[windows] kept still")(error) ?? []),
  };
};
