# The hflow switch gates the display, not the install

> [ADR 0002](0002-hflow-local-setup.md) supersedes the installation and readiness decisions for Along 0.4.34.

Along is a public repo; the hflow runtime it can show is not. A layout option can only patch node fields — it cannot run a command, copy a file, or refuse a value — and herdr never unmounts a mod that has started. So the switch cannot mean "install" or "unload": it can only mean "show, and let it work" or "hide, and make it stop".

## Decision

1. The **hflow switch** is a display switch. On shows the **hflow Board** and lets it run; off hides it and stops its work. It never installs, updates, removes or uninstalls anything.
2. Both hflow mods treat only an explicit `false` as off (`layoutOptions().hflow === false`). Any layout that does not declare the key gets `undefined` and behaves exactly as before, so the mods stay usable outside Along.
3. Along never installs the runtime. It probes two facts — `hflow --version` succeeds, and both mod directories exist under `appHome()/mods/` — and only when the switch is on and the probe fails does it show a guide.
4. The guide's command comes from `~/.config/herdr-app/hflow.json` (`installCommand`). With no such file, Along says the runtime is missing and nothing else: no URL, no download, no credentials enter this public repo.
5. The guide is state-driven, not edge-driven. A persisted `shared()` flag records that it was shown, so a restart with the switch already on does not lose it; the flag clears once the runtime is ready, so a later removal guides again.
6. Off also hides the progress block. On herdr-app 0.1.21 the stack then falls back to its first visible child: with the right panel showing the progress chart, switching off showed Files (verified 2026-12-14 by screenshot).

## Consequences

- Turning the switch off stops the work; it does not free anything. The mods, the CLI, the skill link and `~/.local/state/hflow` all stay, because the ledger there is the only record of what hflow owns.
- A machine that boots with the switch off never starts the mods at all: a copy starts the first time it shows. The guard exists for the on → off case, where the copy is already alive and its timers would otherwise keep running.
- Installing is a separate, explicit act performed outside Along; Along's job ends at telling the user it is missing.

## Considered options

- **Two layouts (with and without hflow)**: rejected. It duplicates the whole tree to hide one block, and `ctrl-shift-l` is a heavier gesture than a switch for something the user toggles while working.
- **Disabling the switch when the runtime is absent**: impossible. Options are declarative and cannot be validated; the value is written to settings.json regardless.
- **Along running the installer**: rejected. It needs the network, it would carry a private location in a public repo, and a mis-click would then mutate the machine.
