# Consolidate the Float lifecycle into a deep module inside along-pane

Floating a pane and returning it previously spanned two separate mods: `along-pane` probed neighbors, parked the terminal, opened the overlay, and wrote shared state; `along-float` rendered the float bar, read those shared keys, resolved the **Drop Target**, and ran the directional return fallback. Both mods also duplicated the state-colour palette and shared-name lookup, and unit tests had to load GPUI view source files through `node:vm` with synthetic mocks.

## Decision

1. Remove `along/mods/along-float/` and move its `back.svg` asset into `along/mods/along-pane/`. `along-pane/main.js` serves both the pane header (default props) and the float bar (`props: { mode: "float", terminal, overlay }`).
2. Extract the entire **Float** lifecycle into a pure logic module, `along/mods/along-pane/float.js` (`createFloat(host)`), covering overlay sizing, neighbor probing, parking, **Drop Target** recording and resolution, directional return with neighbor fallback, per-terminal re-entrancy locking, immutable `shared()` updates, and stale **Float Origin** pruning.
3. Route all Herdr runtime interactions through an injected **Host Seam** (with `task.sleep` passed per async operation), so `float.js` has zero GPUI or `herdr` imports and can be imported directly in Node tests with an in-memory fake host.
4. Preserve the `shared("along.floats.origins")` contract unchanged so `along-spaces` continues to list **Parked Terminals** under their source **Space**.
5. Keep `along-pane/main.js` strictly as a thin GPUI view layer that delegates float actions to `createFloat(...)` and prunes origins in `init()` rather than mutating `shared()` from `render()`.

## Consequences

- The entire **Float** state machine lives in one module with one owner for all three `along.floats.*` shared keys (`pending`, `origins`, `targets`), eliminating cross-mod drift and duplicated helpers.
- Tests exercise full open → park → target → return → fallback → error-recovery lifecycles directly against `float.js` without fragile `node:vm` shims; one lightweight link test remains to guard `along-pane/main.js`'s imports.
- `along/` ships ten mods instead of eleven; `along/layouts/along.json` needs no change because it never referenced `along-float` directly.

## Considered options

- **Keep `along-float` as a separate mod sharing a helper file**: rejected. Herdr mods load independently per folder, so cross-mod relative imports are fragile and still leave two mods coordinating over private shared keys.
- **Keep `node:vm` tests against `along-pane/main.js`**: rejected. Mocking GPUI and `herdr` via `SyntheticModule` couples tests to view internals instead of the lifecycle contract.
