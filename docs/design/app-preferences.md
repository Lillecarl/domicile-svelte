# App pages read the shell's shared preferences

Status: reviewed, for #102.

## Problem

The phone's apps (`mobile/apps/*`) are separate documents. Each runs on its own
origin (`domicile://app-<sha>/`), and the engine starts each one from a desktop
entry (`domicile open --app <module>`), so the shell never builds an app's
URL. An app gets an `AppDomicile` with only `dbus`, `files` (no `search`) and
`processes` (no `launch`). It gets no shell options, no session and no lock
state.

So the left-handed setting (#101) does not reach the Phone app's ⌫ key or the
Messages app's "New" button. The phone's Settings can override the configured
value (`phone.settings` in the shell's localStorage), so the configured value
alone is not the value in force.

## What exists

- `desktop/shell/src/Desktop.svelte:102-110` writes
  `~/.local/state/domicile-svelte/theme.json` through `stateWriter` "for
  programs that paint in the desk's colours". It is the same pattern, already
  in use.
- `shared/browser/src/session-file.ts`: `stateWriter` keeps one write in
  flight and writes the last text asked for. It creates the directory when a
  write fails with NotFound. A failed write is retried only at the next change.
  `readState` needs a `Session` for the lock, and apps have none.
- `files.write` is atomic (`dist/desktop/files.d.ts`). The engine writes a temp
  file beside the target, then renames it (`system.rs` `written_atomically`).
- `files.watch(path)`: a stream of `Heard(absolute path)` and `Missed` (the
  compositor restarted; read again). It ends with `Ok("stopped")` or `Err`.
  Watching a path that does not exist fails at once with NotFound.
- App file calls, the watch included, are refused while the desk is locked
  (`locked_out` in `system.rs`). An app cannot learn when the desk unlocks.
- The only push from the shell to every page is light or dark, through
  `prefers-color-scheme`. Apps get neither the desk's scheme nor its accent.
- `<Root touch />` (`shared/theme`) sets `data-touch` on the document root.

## Ways

1. **Read `/etc/domicile/phone.json`** (the shell config) from the app. Misses
   every Settings override. Refused.
2. **A query parameter, URL fragment or message from the shell.** The engine
   opens the app's page, and a `--app x.js#fragment` is fixed at open.
   Refused.
3. **A D-Bus service in the shell.** A shell page cannot export D-Bus objects
   (the open question in #49). Refused for now.
4. **A plugd `preferences` plugin on D-Bus.** It works, but it moves the
   settings store out of the shell and adds a plugd life cycle. It is worth it
   if the Settings overrides move out of localStorage later.
5. **An engine feature: a desk-wide preference push**, like `theme`. This is
   the cleanest, with no file and no watch, but it is engine work in domicile.
   It is a later option.
6. **The shell writes a file; apps read it.** Chosen: it is the `theme.json`
   pattern, it needs no new service, and it needs no engine change.

### Read on show only, or also watch?

Measured on fp4, 2026-12-28 (gen 275), with a `visibilitychange` logger in the
Phone app's page:

- The phone's Settings window over the app: the app page stays `visible`. A
  read on show alone would miss a change made in Settings until the app is
  hidden and shown again.
- Lock, then unlock: the page goes `hidden`, then `visible`.
- `domicile screenshot` also flips the page to `hidden` and back.

So apps watch the file for live changes. They also read again, and restart a
watch that ended, each time the page becomes visible. The second part covers
everything the lock refuses.

## Design

- File: `~/.local/state/domicile-svelte/preferences.json`, the relative path
  `.local/state/domicile-svelte/preferences.json` (paths resolve from home).
  Shell and apps share the name from one module.
  `{"version": 1, "hand": "right" | "left", "zoom": true | false}`: the values
  in force, meaning the config overlaid with the Settings overrides. `zoom` is
  the Zoom mode toggle in the shade (#143).
- Owner: the phone shell. It is the only writer, through `stateWriter`. It
  writes first after the first config values arrive, so open apps do not see
  the default and then the real value. After that it writes on each change.
  Apps never write the file.
- Apps: each app's `main` calls `followPreferences(domicile.files)`. It returns
  `stop`. It sets `data-hand` on `document.documentElement`, and its
  `touch-action` for the zoom (`shared/svelte/src/pinch-zoom.ts`).
- The shell sets `data-hand` on its document root, in place of `.phone`.
  `Home.svelte:166` and `Shade.svelte:548` change from
  `.phone[data-hand="left"]` to `:root[data-hand="left"]`. One selector then
  serves shell and apps.
- Parse: a pure `preferencesOf(text)`. Unknown keys are ignored. A missing or
  wrong-typed value, or unparsable text, gives the default (`right`). A later
  `version` is read for the keys it shares.

### `followPreferences`

1. Start the watch on the directory `.local/state/domicile-svelte`, not on the
   file: a rename replaces the file's inode. Only after `watch()` answers, read
   the file. A write between the read and the watch is then never lost.
2. On `Heard(path)` where `path` ends in
   `/.local/state/domicile-svelte/preferences.json`, and on `Missed`: read
   again. Other files in the directory (session, history, bookmarks, the temp
   files) are ignored.
3. One read in flight. A request during a read sets a "read again" flag, so an
   old answer never overwrites a newer one.
4. On `visibilitychange` to `visible`: read again. If the watch is not running
   (it failed to start, or ended with `Err`), start it again.
5. `stop()`: remove the listener, stop the watch, and drop any later answer.

Nothing waits for the file before the app mounts. The app shows with the
defaults; a read only changes an attribute later.

## Waits

| Wait                            | Ended by                         | Other side fails                                                                                                       |
| ------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `watch()` call                  | its answer                       | Err (NotFound before the shell's first write, Locked): no watch; the next `visible` tries again. A read is still made. |
| Watch stream                    | `stop()`                         | `Missed`: read again. Ends with `Err`: log once; the next `visible` starts it again.                                   |
| A read                          | its answer                       | Err (Locked, NotFound, other): keep the current values, log once per kind. The next event or `visible` reads again.    |
| A read when `stop()` came first | its answer                       | Dropped: nothing is set after stop.                                                                                    |
| Shell's write                   | `stateWriter` (waits for unlock) | Fails: logged by the shell, retried at the next change. Apps keep the last values.                                     |

There is no timer and no retry loop. Each retry is caused by an event: a
change, `Missed`, or the page being shown.

## What one bad party can do

- A broken or missing file: apps show the defaults. Nothing hangs.
- A shell that never writes: apps keep the last values.
- An app cannot change what another app or the shell reads.
- Many other writes in the directory: each costs one filtered event and no
  read.

## Seen from outside

- `cat ~/.local/state/domicile-svelte/preferences.json`.
- `[preferences]` lines in the app's console, at most one per kind of failure.

## Upgrade and way back

- An old app ignores the file. A new app with no file shows the defaults.
- Way back: revert; the file stays, unread and harmless.

## Tests

- `preferencesOf`: valid input, unknown keys, wrong types, unparsable text, a
  later version.
- `followPreferences` against a fake `files` and a fake document:
  - the watch answers, then the first read (order);
  - an event for another file reads nothing;
  - `Missed` reads again;
  - a read error keeps the values; the next event reads them;
  - two events during one read: one more read, and the last text wins;
  - `watch()` fails, then `visible`: the watch starts and a read is made;
  - the stream ends with `Err`, then `visible`: the watch restarts;
  - `stop()` with a read in flight: nothing set, the watch stopped, the
    listener removed.
- Shell: the first write comes only after the config values; a change of hand
  writes the new file.
- On fp4: set left-handed in Settings with the Phone app open behind it. The ⌫
  key moves left, without the app being reopened, and so does the Messages app's
  "New" button. Shown with real touch and a screenshot.

## Reviews

| Finding                                                                   | Verdict  | Reason                                                                           |
| ------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------- |
| Writes are atomic: drop the half-written-file handling                    | Accepted | `files.d.ts`, `written_atomically` (temp file, then rename)                      |
| A directory watch hears every file there                                  | Accepted | Filter on the file's absolute path                                               |
| Watching a missing directory fails at once                                | Accepted | Retry the watch on `visible`                                                     |
| A locked desk refuses app reads and watches, and apps cannot see the lock | Accepted | Measured: lock hides the page and unlock shows it; read and restart on `visible` |
| Read before watch loses a write; reads can answer out of order            | Accepted | Watch first; one read in flight with a "read again" flag                         |
| `Missed` must still read after the name filter                            | Accepted | Step 2                                                                           |
| `mountApp` has no `files`, and nothing unmounts                           | Accepted | Each `main` calls it; it returns `stop`                                          |
| Watch the directory, not the file: give the reason                        | Accepted | Rename replaces the inode                                                        |
| A write at start with the default flips open apps                         | Accepted | Write first after the config values                                              |
| Share the relative path from one module                                   | Accepted | Design                                                                           |
| Move `data-hand` to the root; two selectors change                        | Accepted | Design                                                                           |
| Cite `theme.json` as precedent                                            | Accepted | What exists                                                                      |
| Read on show only, with no watch (simpler)                                | Refused  | Measured: Settings over the app leaves it `visible`                              |
| An engine-wide preference push                                            | Deferred | Engine work; way 5                                                               |

### Review of the code

| Finding                                                                                                   | Verdict         | Reason                                                           |
| --------------------------------------------------------------------------------------------------------- | --------------- | ---------------------------------------------------------------- |
| The shell's first write carries the default: `shell.options` is `undefined` until the compositor sends it | Accepted, fixed | `preferencesSaver` saves only once the options are known; tested |
| The shell test in the list does not exist                                                                 | Accepted, fixed | The `preferencesSaver` test                                      |
| A `visible` during the first `watch()` call reads before the watch is up                                  | Accepted, fixed | `startWatch` returns the watch still starting; tested            |
| The logger throws on a `null` or `undefined` error                                                        | Accepted, fixed | `kindOf`; tested                                                 |
| `await started.ended` has no catch                                                                        | Accepted, fixed | try/catch                                                        |
| The state directory has two sources                                                                       | Accepted, fixed | `STATE_DIRECTORY`, imported by `session-file.ts`                 |
| Log-once has no test                                                                                      | Accepted, fixed | `failedOnce` test                                                |
