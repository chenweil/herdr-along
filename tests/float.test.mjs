import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { SourceTextModule, SyntheticModule } from "node:vm";
import { createFloat } from "../along/mods/along-pane/float.js";

// In-memory Herdr host adapter for testing full Float lifecycles without node:vm.
function createFakeHost(initial = {}) {
  const state = {
    spaces: initial.spaces ?? [{ id: "sp-1", name: "work", tabs: [{ id: "tab-1", name: "1" }] }],
    panes: [...(initial.panes ?? [])],
    terminals: [...(initial.terminals ?? [])],
    focused: initial.focused ?? null,
    shared: { ...(initial.shared ?? {}) },
    viewport: initial.viewport ?? { width: 1920, height: 1600 },
    zoom: initial.zoom ?? 1,
    neighbors: initial.neighbors ?? {}, // `${pane}:${dir}` -> neighborPaneId
    failPark: initial.failPark ?? false,
    failKeep: initial.failKeep ?? false,
    staleTabPanesOnce: initial.staleTabPanesOnce ?? false,
    failFocusPanes: new Set(initial.failFocusPanes ?? []),
  };

  let tabJustSelected = false;
  let nextPaneId = 1;
  const commands = [];
  const overlays = [];
  const closedOverlays = [];
  const notifications = [];

  const findTabSpace = (tabId) =>
    state.spaces.find((s) => (s.tabs ?? []).some((t) => t.id === tabId))?.id ?? null;

  const host = {
    panes() {
      if (tabJustSelected && state.staleTabPanesOnce) {
        state.staleTabPanesOnce = false;
        return [];
      }
      return state.panes.map((p) => ({ ...p }));
    },
    spaces() {
      return state.spaces.map((s) => ({ ...s, tabs: (s.tabs ?? []).map((t) => ({ ...t })) }));
    },
    terminals() {
      return state.terminals.map((t) => ({ ...t }));
    },
    focused() {
      return state.focused ? { ...state.focused } : null;
    },
    viewport() {
      return { ...state.viewport };
    },
    zoom() {
      return state.zoom;
    },
    shared(key) {
      return state.shared[key];
    },
    setShared(key, value) {
      state.shared[key] = value;
    },
    openOverlay(options) {
      const id = `ov-${overlays.length + 1}`;
      overlays.push({ id, ...options });
      return id;
    },
    closeOverlay(id) {
      closedOverlays.push(id);
    },
    notify(value) {
      notifications.push(value);
    },
    run(name, args = {}) {
      commands.push({ name, args });
      if (name === "space.select") {
        const sp = state.spaces.find((s) => s.id === args.id);
        for (const s of state.spaces) s.active = s.id === args.id;
        if (sp) state.focused = { space: sp.id, tab: sp.tabs?.[0]?.id ?? null, pane: null };
      } else if (name === "space.new") {
        const id = `sp-new-${state.spaces.length + 1}`;
        const tabId = `tab-new-${state.spaces.length + 1}`;
        for (const s of state.spaces) s.active = false;
        state.spaces.push({ id, name: args.machine || "new", machine: args.machine || null, active: true, tabs: [{ id: tabId, name: "1" }] });
        state.focused = { space: id, tab: tabId, pane: null };
      } else if (name === "tab.select") {
        tabJustSelected = true;
        const space = findTabSpace(args.id);
        const first = state.panes.find((p) => p.tab === args.id);
        state.focused = { space, tab: args.id, pane: first?.pane ?? null };
      } else if (name === "pane.focus") {
        if (args.pane && state.failFocusPanes.has(args.pane)) return;
        const p = args.pane
          ? state.panes.find((x) => x.pane === args.pane)
          : state.panes.find((x) => x.terminal === args.terminal);
        if (p) state.focused = { space: findTabSpace(p.tab), tab: p.tab, pane: p.pane };
      } else if (name === "pane.go") {
        const cur = state.focused?.pane;
        const next = cur ? state.neighbors[`${cur}:${args.direction}`] : null;
        if (next) {
          const p = state.panes.find((x) => x.pane === next);
          if (p) state.focused = { space: findTabSpace(p.tab), tab: p.tab, pane: p.pane };
        }
      } else if (name === "terminal.park") {
        if (!state.failPark) {
          state.panes = state.panes.filter((p) => p.terminal !== args.terminal);
        }
      } else if (name === "terminal.keep") {
        const termMachine = args.terminal.includes("/") ? args.terminal.split("/")[0] : null;
        const curSpace = state.spaces.find((s) => s.id === state.focused?.space) ?? state.spaces.find((s) => s.active) ?? state.spaces[0];
        const curMachine = curSpace?.machine ?? null;
        if (termMachine !== curMachine) {
          throw new Error("A terminal's pane must stay on its own machine");
        }
        if (!state.failKeep) {
          const tab = args.place === "tab" ? `new-tab-${nextPaneId}` : state.focused?.tab ?? "tab-1";
          const pane = `returned-${nextPaneId++}`;
          state.panes.push({ pane, tab, terminal: args.terminal });
        }
      }
    },
  };

  return { host, state, commands, overlays, closedOverlays, notifications, sleep: async () => {} };
}

test("float sizing caps at 1200x1100 and leaves 20% height free across zoom levels", async () => {
  const cases = [
    { viewport: { width: 1920, height: 1600 }, zoom: 1, expected: { width: 1200, height: 1100 } },
    { viewport: { width: 1440, height: 900 }, zoom: 1, expected: { width: 1200, height: 720 } },
    { viewport: { width: 1440, height: 900 }, zoom: 0.8, expected: { width: 1200, height: 900 } },
    { viewport: { width: 1000, height: 2000 }, zoom: 1.25, expected: { width: 800, height: 1100 } },
  ];
  for (const { viewport, zoom, expected } of cases) {
    const fake = createFakeHost({
      viewport,
      zoom,
      panes: [{ pane: "p1", tab: "tab-1", terminal: "t1" }],
      terminals: [{ address: "t1" }],
    });
    const floats = createFloat(fake.host);
    await floats.open({ pane: "p1", tab: "tab-1", terminal: "t1" }, fake.sleep);
    assert.equal(fake.overlays.length, 1);
    assert.equal(fake.overlays[0].kind, "window");
    assert.equal(fake.overlays[0].width, expected.width);
    assert.equal(fake.overlays[0].height, expected.height);
    assert.equal(fake.overlays[0].layout.children[0].content.mod, "along-pane");
    assert.deepEqual(fake.overlays[0].layout.children[0].content.props, { mode: "float", terminal: "t1" });
    assert.equal(floats.isPending("t1"), false);
  }
});

test("full round-trip: float probes neighbors, parks terminal, and returns to focused Drop Target", async () => {
  const fake = createFakeHost({
    panes: [
      { pane: "p-left", tab: "tab-1", terminal: "t-left" },
      { pane: "p-main", tab: "tab-1", terminal: "t-main" },
    ],
    terminals: [{ address: "t-left" }, { address: "t-main" }],
    focused: { space: "sp-1", tab: "tab-1", pane: "p-main" },
    neighbors: { "p-main:left": "p-left" },
  });
  const floats = createFloat(fake.host);

  await floats.open({ pane: "p-main", tab: "tab-1", terminal: "t-main" }, fake.sleep);
  assert.equal(fake.state.panes.some((p) => p.terminal === "t-main"), false);
  assert.deepEqual(fake.state.shared["along.floats.origins"]["t-main"], {
    space: "sp-1",
    tab: "tab-1",
    spaceName: "work",
    tabName: "1",
    neighbors: { left: "p-left", up: null, right: null, down: null },
  });

  // User clicks p-left, then sends float back to the left of p-left (mirrored swap).
  fake.state.focused = { space: "sp-1", tab: "tab-1", pane: "p-left" };
  floats.recordTarget("tab-1", "p-left", 1000);
  const ok = await floats.sendBack({ terminal: "t-main", overlay: fake.overlays[0].id, direction: "left" }, fake.sleep);

  assert.equal(ok, true);
  assert.deepEqual(fake.notifications, []);
  assert.deepEqual(fake.closedOverlays, [fake.overlays[0].id]);
  assert.equal(fake.state.panes.some((p) => p.terminal === "t-main"), true);
  assert.equal(fake.state.shared["along.floats.origins"]["t-main"], undefined);
  assert.equal(fake.state.shared["along.floats.targets"]["tab-1"], undefined);
  assert.ok(fake.commands.some((c) => c.name === "terminal.keep" && c.args.place === "right"));
  assert.ok(fake.commands.some((c) => c.name === "pane.swap" && c.args.direction === "left"));
});

for (const side of ["left", "up", "right", "down"]) {
  test(`sendBack falls back to recorded ${side} neighbor after tab.select settles`, async () => {
    const fake = createFakeHost({
      panes: [{ pane: "neighbor", tab: "tab-1", terminal: "other" }],
      terminals: [{ address: "other" }, { address: "t1" }],
      focused: { space: "other-sp", tab: "other-tab", pane: null },
      staleTabPanesOnce: true,
      shared: {
        "along.floats.origins": {
          t1: { space: "sp-1", tab: "tab-1", spaceName: "work", tabName: "1", neighbors: { [side]: "neighbor" } },
        },
      },
    });
    const floats = createFloat(fake.host);

    const ok = await floats.sendBack({ terminal: "t1", overlay: "ov-1", direction: side }, fake.sleep);
    assert.equal(ok, true);
    assert.deepEqual(fake.notifications, []);
    assert.deepEqual(fake.closedOverlays, ["ov-1"]);
    const keep = fake.commands.find((c) => c.name === "terminal.keep");
    assert.equal(keep.args.place, side === "up" || side === "down" ? "down" : "right");
    const swapped = fake.commands.some((c) => c.name === "pane.swap" && c.args.direction === side);
    assert.equal(swapped, side === "left" || side === "up");
  });
}

test("sendBack recovers cleanly to a new tab when origin space or all neighbors are gone", async () => {
  const fake = createFakeHost({
    spaces: [{ id: "sp-new", name: "other", tabs: [{ id: "tab-new", name: "1" }] }],
    panes: [],
    terminals: [{ address: "t1" }],
    shared: {
      "along.floats.origins": {
        t1: { space: "sp-gone", tab: "tab-gone", spaceName: "deleted", tabName: "1", neighbors: {} },
      },
    },
  });
  const floats = createFloat(fake.host);

  const ok = await floats.sendBack({ terminal: "t1", overlay: "ov-1", direction: "right" }, fake.sleep);
  assert.equal(ok, true);
  assert.deepEqual(fake.closedOverlays, ["ov-1"]);
  assert.ok(fake.commands.some((c) => c.name === "terminal.keep" && c.args.place === "tab"));
});

test("sendBack switches to a space on the terminal's machine when origin space is gone and focus is on another machine", async () => {
  const fake = createFakeHost({
    spaces: [
      { id: "sp-local", name: "local", machine: null, active: true, tabs: [{ id: "tab-l", name: "1" }] },
      { id: "sp-qiniu", name: "root", machine: "qiniu", active: false, tabs: [{ id: "tab-q", name: "1" }] },
    ],
    focused: { space: "sp-local", tab: "tab-l", pane: null },
    panes: [],
    terminals: [{ address: "qiniu/t9" }],
    shared: {
      "along.floats.origins": {
        "qiniu/t9": { space: "sp-deleted", tab: "tab-gone", spaceName: "deleted", tabName: "1", neighbors: {} },
      },
    },
  });
  const floats = createFloat(fake.host);

  const ok = await floats.sendBack({ terminal: "qiniu/t9", overlay: "ov-1", direction: "right" }, fake.sleep);
  assert.equal(ok, true);
  assert.deepEqual(fake.closedOverlays, ["ov-1"]);
  assert.deepEqual(fake.commands, [
    { name: "space.select", args: { id: "sp-qiniu" } },
    { name: "terminal.keep", args: { terminal: "qiniu/t9", place: "tab" } },
  ]);
});

test("sendBack keeps overlay open and notifies on failure, then allows retry", async () => {
  const fake = createFakeHost({
    panes: [{ pane: "p1", tab: "tab-1", terminal: "other" }],
    terminals: [{ address: "other" }, { address: "t1" }],
    focused: { space: "sp-1", tab: "tab-1", pane: "p1" },
    failKeep: true,
    shared: {
      "along.floats.origins": {
        t1: { space: "sp-1", tab: "tab-1", spaceName: "work", tabName: "1", neighbors: {} },
      },
    },
  });
  const floats = createFloat(fake.host);

  const first = await floats.sendBack({ terminal: "t1", overlay: "ov-1", direction: "right" }, fake.sleep);
  assert.equal(first, false);
  assert.equal(fake.notifications.length, 1);
  assert.deepEqual(fake.closedOverlays, []);

  // Retry succeeds once terminal.keep works.
  fake.state.failKeep = false;
  const second = await floats.sendBack({ terminal: "t1", overlay: "ov-1", direction: "right" }, fake.sleep);
  assert.equal(second, true);
  assert.deepEqual(fake.closedOverlays, ["ov-1"]);
});

test("open closes overlay, clears pending, and notifies if terminal.park fails", async () => {
  const fake = createFakeHost({
    panes: [{ pane: "p1", tab: "tab-1", terminal: "t1" }],
    terminals: [{ address: "t1" }],
    failPark: true,
  });
  const floats = createFloat(fake.host);

  await floats.open({ pane: "p1", tab: "tab-1", terminal: "t1" }, fake.sleep);
  assert.equal(fake.notifications.length, 1);
  assert.equal(fake.notifications[0].title, "Float failed");
  assert.deepEqual(fake.closedOverlays, [fake.overlays[0].id]);
  assert.equal(floats.isPending("t1"), false);
});

test("shared state updates are immutable and stale pending/origins self-heal", () => {
  const originalPending = Object.freeze({ t1: true });
  const originalOrigins = Object.freeze({
    dead: { space: "sp-1", tab: "tab-1", spaceName: "work", tabName: "1", neighbors: {} },
    live: { space: "sp-1", tab: "tab-1", spaceName: "work", tabName: "1", neighbors: {} },
  });
  const originalTargets = Object.freeze({ "tab-1": { pane: "p-old", at: 1 } });

  const fake = createFakeHost({
    panes: [],
    terminals: [{ address: "live" }],
    shared: {
      "along.floats.pending": originalPending,
      "along.floats.origins": originalOrigins,
      "along.floats.targets": originalTargets,
    },
  });
  const floats = createFloat(fake.host);

  assert.equal(floats.isPending("t1"), false);
  assert.deepEqual(fake.state.shared["along.floats.pending"], {});

  floats.pruneOrigins();
  assert.deepEqual(Object.keys(fake.state.shared["along.floats.origins"]), ["live"]);

  floats.recordTarget("tab-1", "p-new", 42);
  assert.deepEqual(fake.state.shared["along.floats.targets"], { "tab-1": { pane: "p-new", at: 42 } });

  floats.dismiss({ terminal: "live", overlay: "ov-9" });
  assert.deepEqual(fake.state.shared["along.floats.origins"], {});
  assert.deepEqual(fake.closedOverlays, ["ov-9"]);
});

test("sendBack blocks re-entrant calls while already returning", async () => {
  let releaseSleep;
  const firstSleep = () => new Promise((resolve) => { releaseSleep = resolve; });
  const fake = createFakeHost({
    panes: [{ pane: "p1", tab: "tab-1", terminal: "other" }],
    terminals: [{ address: "other" }, { address: "t1" }],
    focused: { space: "sp-1", tab: "tab-1", pane: "p1" },
    shared: {
      "along.floats.origins": {
        t1: { space: "sp-1", tab: "tab-1", spaceName: "work", tabName: "1", neighbors: {} },
      },
    },
  });
  const floats = createFloat(fake.host);

  let sleptOnce = false;
  const p1 = floats.sendBack({ terminal: "t1", overlay: "ov-1", direction: "right" }, async () => {
    if (!sleptOnce) {
      sleptOnce = true;
      await firstSleep();
    }
  });
  const p2 = floats.sendBack({ terminal: "t1", overlay: "ov-1", direction: "right" }, fake.sleep);
  assert.equal(await p2, false);

  releaseSleep();
  assert.equal(await p1, true);
  assert.equal(fake.commands.filter((c) => c.name === "terminal.keep").length, 1);
});

test("along-pane/main.js links cleanly against herdr, gpui-kit, gpui-base, and ./float.js", async () => {
  const herdrExports = [
    "agents", "terminals", "panes", "props", "run", "openOverlay", "closeOverlay",
    "theme", "home", "layout", "spaces", "focused", "shared", "setShared", "notify", "settings",
  ];
  const modules = {
    herdr: Object.fromEntries(herdrExports.map((k) => [k, () => undefined])),
    "gpui-kit": { View: class {}, div() {}, svg() {}, image() {} },
    "gpui-base": { h_flex() {}, v_flex() {}, Popover: {}, InputState: {}, Input: {} },
    "./float.js": { createFloat },
  };
  const url = new URL("../along/mods/along-pane/main.js", import.meta.url);
  const mod = new SourceTextModule(await readFile(url, "utf8"), { identifier: url.href });
  await mod.link((specifier) => {
    const exports = modules[specifier];
    assert.ok(exports, `unexpected import in along-pane/main.js: ${specifier}`);
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [k, v] of Object.entries(exports)) this.setExport(k, v);
    });
  });
  await mod.evaluate();
  assert.equal(typeof mod.namespace.default, "function");
});
