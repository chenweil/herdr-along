# Changelog

Earlier builds did not carry a version number; this log starts at 0.3.0.

## 0.4.29 - 2026-12-16

- Keep the Machines header fixed while rows and errors scroll together.
  Saved machines now offer Add in an interactive terminal for SSH prompts.

## 0.4.28 - 2026-12-16

- Machines shows connection status in a compact list. Open ••• to rename,
  copy the target or confirm removal. Login opens an interactive terminal.
  Previously disabled machines remain available through Restore.

## 0.4.25 - 2026-12-14

- Bump version in lockstep with `along/` (0.4.25); no functional changes to
  the standalone panels.

## 0.4.24 - 2026-12-11

- Sync the standalone panels with the Along layout, keeping a Machines button
  in both panel headers. The Machines dialog now offers “+ Add machine” and
  refreshes every two seconds while the app is visible.
- Changes stages paths from the displayed file list instead of using `git add -A`.
  Its Commit button shows the count for multiple files and is disabled for an
  empty list. Anything already staged is still included in the commit.
- Files previews follow the app zoom, and the back button has a screen-reader
  label. Files and Changes skip timed refreshes while the app is hidden.
  The popup menu can now run named Herdr actions as well as copy paths.

## 0.3.0 - 2026-11-04

- Disabled machines stay in the list across dialog opens, and toggling two
  machines at the same time no longer drops one of their saved profiles.
- Along panels now states its version in `VERSION` and records changes here.
