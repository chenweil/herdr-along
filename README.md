# Along

Along adds practical file and machine tools to Herdr. Its sidebar puts each
space's agents under the space's own row, one list with a state mark per
agent, joined to the space by a tree line. Each state has its own colour —
working green, done a deeper green, blocked orange, error red, idle grey —
and the agent's name carries it too, in the sidebar, the pane header and the
float bar. Agents that need you also gather at the top of the list under
"Needs you", each named by its space, and the space that holds them carries
the count. The list keeps itself up to date: an agent that starts, ends,
moves space or changes state redraws on its own, and an agent program that
reports no status still gets a row. Panes and agent rows can be renamed in
place, and an unnamed tab shows the name its agent has in the sidebar. Its panels add
right-click path copying to Files and Changes plus a Machines button. That
dialog shows connection status, offers Login when needed and keeps
"+ Add machine" in the header. Open ••• to rename a machine, copy its
target or confirm removal. Previously disabled machines show Add to open an
interactive terminal with their saved connection details. The full layout also adds
explicit pane floating and left/right/up/down controls for returning a float
to the workspace; a float's window carries the focused pane's accent border,
and the pane right-click menu uses the pane header's own split and zoom
icons.

Two packages, one repo:

| Folder | Kind | Version | What it is |
| --- | --- | --- | --- |
| [`along/`](along/) | layout | 0.4.37 | The complete Along window: Files, Changes, Machines, explicit pane floating controls and pane renaming. Start here. |
| [`along-panels/`](along-panels/) | mod | 0.4.29 | Four mods without a layout, for a window you already arranged. Files and Changes carry their own Machines button. Files docks on the right; Changes is there for you to place. |

Each folder has its own `RECIPE.md` (the brief another agent builds it from)
`preview.png`, `VERSION` and `CHANGELOG.md`. Neither folder is installed by
Herdr automatically.

## Versions

Each package has a `VERSION` file and a `CHANGELOG.md`. When a package
changes, bump both together and add the entry to the top of its changelog.
`along/` and `along-panels/` carry the same version for the same change.

## Install

For a fresh install, run this from the repository root (requires a POSIX
shell and Python 3):

```sh
sh along/install.sh
```

Restart Herdr and select the `along` layout. The installer includes the
CodeBuddy and MiniMax Code (`mcode`) icons. It uses `HERDR_APP_HOME` or
`~/.config/herdr-app` and stops if an Along layout or mod already exists.

Already using Along? Update in place with `sh along/install.sh --update`
from the repository root: it backs up the existing Along layout and mods to
`~/.config/herdr-app/along-backup-<timestamp>/`, then replaces the layout,
mods and icons while keeping other mods and custom `programs.json` entries.

To add both icons without reinstalling the layout, run
`sh along/program-icons/install.sh`. This backs up `programs.json` and
updates the two icon mappings live. See the [manual steps](along/program-icons/README.md)
for systems without a shell or Python.

Or tell your agent:

```
Read ~/.config/herdr-app/AGENTS.md, then install this layout including
the CodeBuddy and MiniMax Code program icons as described in RECIPE.md:
https://github.com/chenweil/herdr-along/tree/main/along
```

For the panels alone:

```
Read ~/.config/herdr-app/AGENTS.md, then add this mod:
https://github.com/chenweil/herdr-along/tree/main/along-panels
```

By hand: copy `along/layouts/` (`along.json` and its `along.svg` thumbnail) into `~/.config/herdr-app/layouts/`
and each folder in `along/mods/` into `~/.config/herdr-app/mods/`,
install both [program icons](along/program-icons/README.md), then
restart Herdr and switch to the `along` layout. For the panels alone, copy
`along-panels/mods/` into `~/.config/herdr-app/mods/` instead and add a block
that shows `along-files` to your layout.

Choose `along/` when you want the complete layout. Choose `along-panels/` when
you already have a layout and only want the Files, Changes and Machines tools.

## Optional hflow progress badges and panel

On macOS or Linux, set `sourceDir` in `$HERDR_APP_HOME/hflow.json`
(default `~/.config/herdr-app/hflow.json`) to the absolute path of a trusted
local herdr-flow checkout. Use Python 3.11+ and herdr-flow 0.22.1+. Reinstall both mods after upgrading herdr-flow, and update Along with `sh along/install.sh --update` when upgrading Along.

```json
{ "sourceDir": "/absolute/path/to/herdr-flow" }
```

Turn on **Settings → Look → Layout → hflow**. If setup is needed, review
the path and choose **Install**. The checkout's installer can replace the
CLI, agent skill and both mod copies. Along checks the result and enables
the background refresh slot. Along verifies the CLI and both panel manifests carry matching versions, so upgrading only one side shows the setup guide instead of silently breaking. When herdr-flow 0.22.1+ is installed, Spaces
shows compact progress badges at row ends: main checkouts show a summary
(`done/total`), and worktrees show a ticket badge only when it clearly
matches that worktree. Clicking a badge switches to that space and opens
the progress panel on the right. **Cancel** leaves the switch on for manual installation. Turn it
off and on again to reopen setup. Turning it off preserves workflow data.

Without a supported local path, Along shows manual instructions. An optional
`installCommand` string can be copied there. Along never executes that string.

## What it runs

These mods are trusted code, not sandboxed. They run local programs and read
files:

- `sh` or `powershell` to list a folder, and `git` for the repository root,
  status and diffs.
- `hc` (herdr-core) for the Machines dialog, for status, login, rename, removal,
  legacy profile recovery and "+ Add machine"
  (`hc machine add`, then `hc machine ls` every two seconds while the dialog is
  open).
- `readTextFile` for previews, the local hflow configuration, and both panel
  `mod.json` manifests (version pairing).
- `hflow --version` and panel file checks via `sh` or `powershell` when hflow
  is on. While setup is incomplete, Along checks again every 60 seconds.
  After confirmation, it runs `<sourceDir>/scripts/hflow install --json
  --app-home <appHome>` locally. Checks and installation are skipped during
  `herdr-app check`.
- **The Changes panel commits.** Its Commit button stages the paths in the
  displayed list with `git add -- <paths>`, then runs `git commit -m <message>`
  in the repository root. Anything you already staged is also committed.

Nothing here uses the network.

## License

Along is Apache-2.0 licensed; see [LICENSE](LICENSE). `along-files` and
`along-changes` are modified copies of Herdr's shipped `files` and `changes`
panels, which are Apache 2.0 licensed; see [NOTICE](NOTICE) for attribution.
