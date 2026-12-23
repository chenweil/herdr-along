# Offer local hflow setup after enabling the board

Herdr 0.1.21 blocks a switch position that would reveal a missing mod.
Along therefore declares both hflow blocks hidden, keeps the off patches
and leaves on without a visibility patch. The existing brand mod observes
the preference and shows the blocks with `layout.show` after checking the
CLI version and panel files. It leaves the right panel selection alone.

An absolute `sourceDir` in the local app home's `hflow.json` selects a
trusted checkout on macOS or Linux. The dialog shows the path and asks
before running its `scripts/hflow` with fixed arguments. Along checks the
path and switch again at confirmation. The installer owns the runtime,
skill and panel installation. Along rechecks readiness before reporting
success. A failed install can leave partial files and can be retried.

The public layout carries no private path. The existing `installCommand`
remains copy-only. Cancel dismisses the dialog, and turning the switch
off and back on requests setup again. Off keeps the runtime and ledger.

> Update (Along 0.4.35/0.4.36): the sidebar `hflow` block is now a 1px background refresh
> slot rather than a visible board. Readiness still shows it (`layout.show`) so
> Herdr starts its copy and keeps its timers alive while hidden; the visible UI
> lives in `along-spaces` row badges and the `hflow-progress` stack child.
> Readiness also checks both panel `mod.json` versions, and `install.sh --update`
> backs up and replaces an existing Along layout and mods.
