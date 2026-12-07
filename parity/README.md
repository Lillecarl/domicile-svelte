# Manganese parity

`manganese.toml` records what of manganese, the shell domicile ships, this
shell has, lacks or does not want. Each `[[feature]]` names the manganese
package it comes from, a status, and the package here that has it.

| status    | meaning                                  |
| --------- | ---------------------------------------- |
| `done`    | we have it                               |
| `partial` | some of it; `notes` says what is missing |
| `todo`    | worth porting                            |
| `skip`    | not for this shell; `notes` says why     |
| `open`    | not decided yet                          |

A `todo` names its issue in `issue`. File one when you add a `todo`.

`source.checked` is the upstream commit the entries were last compared
against.

## Find what is new upstream

1. Fetch the domicile checkout (`~/Code/domicile` by default):
   `jj git fetch --remote origin`.
2. Run `bun run parity`. It prints JSON:
   - `commits`: upstream commits since `checked` that touched manganese,
     each with the packages it touched;
   - `changesets`: release notes added since `checked` that mention
     manganese, the shortest description of a new feature;
   - `unlisted`: manganese packages with no entry; the exit status is 1;
   - `stale`: entries whose package is gone upstream, as after a rename;
   - `problems`: a bad status, or a `skip` or `partial` with no notes.
3. For each commit or changeset that adds a feature, add or update an entry.
   Read a changeset with `git -C ~/Code/domicile show origin/main:<path>`.
4. Set `checked` to the `head` the report printed, and `checked_on` to
   today.

`--since REV` looks further back than `checked`. `--checkout DIR` reads
another clone.

## Search manganese by hand

Manganese lives in `shells/manganese/` upstream: bar items in
`bar-modules/`, inboxes in `inboxes/`, the xdg portal dialogs in
`portal-dialogs/`, and the assembly in `desktop/shell/`. Useful places:

- `desktop/shell/src/default-bars.tsx`: which bar items it shows.
- `window-management/src/keyboard/commands.ts`: default keybindings.
- `window-management/src/keyboard/command.ts`: shell commands.
- `docs/use/`: the user guide, one page per area.
- `docs/use/RELEASE-NOTES.md` and each package's `CHANGELOG.md`.

To search the upstream tree without checking it out:

```sh
git -C ~/Code/domicile grep -n -i 'night light' origin/main -- shells/manganese
git -C ~/Code/domicile log --oneline origin/main -- shells/manganese/bar-modules/volume
```
