# Along

Along extends Herdr's workspace with an integrated spaces-and-agents sidebar, copy-path file and change panels, machine management, and explicit pane floating.

## Language

### Workspace & Floating

**Space**:
A top-level work area on one machine, holding one or more **Tabs** and its live **Agents**.
_Avoid_: Project, workspace

**Tab**:
A unit of work inside a **Space** that arranges one or more **Panes**.

**Pane**:
A framed slot inside a **Tab** displaying a live **Terminal** or a mod view.

**Terminal**:
A persistent process managed by herdr-core that can live in a **Pane**, inside a **Float**, or as a **Parked Terminal**.
_Avoid_: Shell, session

**Parked Terminal**:
A running **Terminal** detached from any **Pane** so it stays alive without occupying layout space.

**Float**:
A draggable overlay window holding a **Parked Terminal** beneath a float bar with explicit directional return controls.
_Avoid_: Floating pane, popup terminal

**Float Origin**:
The recorded **Space**, **Tab**, and four directional neighbor **Panes** a **Terminal** occupied immediately before entering a **Float**, used both for fallback return and to keep the **Parked Terminal** listed under its **Space**.
_Avoid_: Source record, float metadata

**Drop Target**:
The main-layout **Pane** beside which a returning **Float** splits — chosen from the currently focused **Pane**, else the last clicked **Pane** in that **Tab**, else a surviving neighbor from the **Float Origin**.
_Avoid_: Landing pane, restore target

**Host Seam**:
The narrow adapter object injected into a pure logic module (such as `createFloat(host)`) that wraps Herdr runtime calls (`run`, `panes`, `spaces`, `shared`, `openOverlay`, etc.), letting production and in-memory tests exercise the same interface without `node:vm`.

### Agents

**Agent**:
A **Terminal** running a recognized coding agent or reporting agent status, shown under its **Space** with a state colour and mark.

**Sub-agent**:
A live **Terminal** spawned by a parent **Agent**, displayed nested beneath its parent in the sidebar tree.
_Avoid_: Helper, child terminal

### hflow

**hflow Switch**:
The layout option that decides whether Along shows the **hflow Board**; on lets it run, off hides it and stops its work. If setup is needed, Along offers installation from a configured local checkout. Only an explicit confirmation starts it.
_Avoid_: Plugin toggle, feature flag

**hflow Board**（0.4.35 起为行徽标 + 进度面板）:
Progress badges on Spaces rows plus the right-hand `hflow-progress` panel that project hflow's state; they hold no state of their own. The `hflow` sidebar block is only a 1px background refresh slot.
_Avoid_: hflow panel, dashboard

**hflow Ready**:
`hflow` 0.22.1+ is on `PATH`, both hflow mods have their runtime files, and both `mod.json` manifests declare a matching `version`; only then may the **hflow Board** render.
_Avoid_: Installed, available

**Install Command**:
The command Along copies to the clipboard when the runtime is not ready, read from `~/.config/herdr-app/hflow.json`. Along never runs it.
_Avoid_: Install button, download link
