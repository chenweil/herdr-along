import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { SourceTextModule, SyntheticModule } from "node:vm";
import { createParkedOpener, machineOf, resolveTargetSpace } from "../along/mods/along-spaces/keep.js";
import * as tree from "../along/mods/along-spaces/tree.js";

function createFakeHost(initial = {}) {
  const initialSpaces = (initial.spaces ?? [
    { id: "sp-local", name: "herdr-along", machine: null, folder: "/Users/me/herdr-along", active: true, tabs: [{ id: "tab-local", name: "1" }] },
  ]).map((s) => ({ ...s, tabs: (s.tabs ?? []).map((t) => ({ ...t })) }));
  const initialActive = initialSpaces.find((s) => s.active) ?? initialSpaces[0] ?? null;
  const state = {
    spaces: initialSpaces,
    panes: [...(initial.panes ?? [])],
    terminals: [...(initial.terminals ?? [])],
    machines: [...(initial.machines ?? [])],
    focused: initial.focused !== undefined
      ? initial.focused
      : (initialActive ? { space: initialActive.id, tab: initialActive.tabs?.[0]?.id ?? null, pane: null } : null),
    selectDelay: initial.selectDelay ?? 0,
    newSpaceDelay: initial.newSpaceDelay ?? 0,
    failSpaceNew: initial.failSpaceNew ?? false,
    failKeep: initial.failKeep ?? false,
  };

  let nextSpaceId = 1;
  let nextPaneId = 1;
  const commands = [];
  const notifications = [];
  const pendingActions = [];

  const setActiveSpace = (spaceId) => {
    for (const s of state.spaces) s.active = s.id === spaceId;
    const sp = state.spaces.find((s) => s.id === spaceId);
    state.focused = sp ? { space: sp.id, tab: sp.tabs?.[0]?.id ?? null, pane: null } : null;
  };

  const activeSpace = () => state.spaces.find((s) => s.active) ?? state.spaces.find((s) => s.id === state.focused?.space) ?? null;

  const tick = () => {
    for (let i = pendingActions.length - 1; i >= 0; i--) {
      pendingActions[i].left -= 1;
      if (pendingActions[i].left <= 0) {
        const action = pendingActions.splice(i, 1)[0];
        action.run();
      }
    }
  };

  const host = {
    spaces() {
      return state.spaces.map((s) => ({ ...s, tabs: (s.tabs ?? []).map((t) => ({ ...t })) }));
    },
    panes() {
      return state.panes.map((p) => ({ ...p }));
    },
    terminals() {
      return state.terminals.map((t) => ({ ...t }));
    },
    machines() {
      return state.machines.map((m) => ({ ...m }));
    },
    focused() {
      return state.focused ? { ...state.focused } : null;
    },
    notify(value) {
      notifications.push(value);
    },
    run(name, args = {}) {
      commands.push({ name, args });
      if (name === "space.select") {
        const apply = () => setActiveSpace(args.id);
        if (state.selectDelay > 0) pendingActions.push({ left: state.selectDelay, run: apply });
        else apply();
      } else if (name === "space.new") {
        if (state.failSpaceNew) return;
        const machine = args.machine || null;
        const apply = () => {
          const id = `sp-new-${nextSpaceId++}`;
          const tabId = `tab-new-${nextSpaceId}`;
          state.spaces.push({
            id,
            name: machine ? "root" : "new",
            machine,
            folder: machine ? "/root" : "/Users/me",
            active: false,
            tabs: [{ id: tabId, name: "1" }],
          });
          setActiveSpace(id);
        };
        if (state.newSpaceDelay > 0) pendingActions.push({ left: state.newSpaceDelay, run: apply });
        else apply();
      } else if (name === "pane.focus") {
        const p = args.pane
          ? state.panes.find((x) => x.pane === args.pane)
          : state.panes.find((x) => x.terminal === args.terminal);
        if (p) {
          const sp = state.spaces.find((s) => (s.tabs ?? []).some((t) => t.id === p.tab));
          if (sp) setActiveSpace(sp.id);
          state.focused = { space: sp?.id ?? null, tab: p.tab, pane: p.pane };
        }
      } else if (name === "terminal.keep") {
        const termMachine = machineOf(args.terminal);
        const cur = activeSpace();
        const curMachine = cur?.machine ?? null;
        // Mirror Herdr core's real cross-machine invariant.
        if (termMachine !== curMachine) {
          throw new Error("A terminal's pane must stay on its own machine");
        }
        if (!state.failKeep) {
          const tab = args.place === "tab" ? `kept-tab-${nextPaneId}` : (state.focused?.tab ?? cur.tabs[0]?.id ?? "tab-1");
          if (args.place === "tab" && cur) cur.tabs.push({ id: tab, name: String(cur.tabs.length + 1) });
          const pane = `kept-pane-${nextPaneId++}`;
          state.panes.push({ pane, tab, terminal: args.terminal });
        }
      }
    },
  };

  const sleep = async () => {
    tick();
  };

  return { host, state, commands, notifications, sleep };
}

test("machineOf extracts remote machine prefix or null for local terminals", () => {
  assert.equal(machineOf("t1r4"), null);
  assert.equal(machineOf("qiniu/t1d"), "qiniu");
  assert.equal(machineOf("monitor89/t5"), "monitor89");
  assert.equal(machineOf(""), null);
  assert.equal(machineOf(null), null);
});

test("resolveTargetSpace prioritizes agent space, then cwd match, then active space on machine, then first on machine", () => {
  const list = [
    { id: "sp-local", machine: null, folder: "/Users/me/app", active: true },
    { id: "sp-q-root", machine: "qiniu", folder: "/root", active: false },
    { id: "sp-q-proj", machine: "qiniu", folder: "/root/project", active: false },
  ];

  // Explicit space id on the right machine wins.
  assert.deepEqual(
    resolveTargetSpace(list, list[0], { machine: "qiniu", spaceId: "sp-q-root", cwd: "/root/project/sub" }),
    { space: list[1], needsCreate: false },
  );

  // Elsewhere (no spaceId): deepest matching folder on target machine wins.
  assert.deepEqual(
    resolveTargetSpace(list, list[0], { machine: "qiniu", spaceId: null, cwd: "/root/project/sub" }),
    { space: list[2], needsCreate: false },
  );

  // Elsewhere with unmatched cwd while active space is on another machine: first space on target machine.
  assert.deepEqual(
    resolveTargetSpace(list, list[0], { machine: "qiniu", spaceId: null, cwd: "/tmp" }),
    { space: list[1], needsCreate: false },
  );

  // Active space already on target machine with no cwd match: stay on active space.
  assert.deepEqual(
    resolveTargetSpace(list, list[2], { machine: "qiniu", spaceId: null, cwd: "/tmp" }),
    { space: list[2], needsCreate: false },
  );

  // Stale spaceId from wrong machine is ignored.
  assert.deepEqual(
    resolveTargetSpace(list, list[0], { machine: "qiniu", spaceId: "sp-local", cwd: "/root" }),
    { space: list[1], needsCreate: false },
  );

  // No space exists on target machine yet.
  assert.deepEqual(
    resolveTargetSpace(list, list[0], { machine: "monitor89", spaceId: null, cwd: "/home/monitor" }),
    { space: null, needsCreate: true },
  );
});

test("Elsewhere remote agent selects existing space on that machine, waits for focus, then keeps in a new tab", async () => {
  const fake = createFakeHost({
    spaces: [
      { id: "sp-local", name: "herdr-along", machine: null, folder: "/Users/me/herdr-along", active: true, tabs: [{ id: "tab-l1", name: "1" }] },
      { id: "sp-qiniu", name: "root", machine: "qiniu", folder: "/root", active: false, tabs: [{ id: "tab-q1", name: "1" }] },
    ],
    terminals: [{ address: "qiniu/t1d", cwd: "/root", state: "live", status: "idle" }],
    selectDelay: 2,
  });

  const opener = createParkedOpener(fake.host);
  const ok = await opener.open({ address: "qiniu/t1d", space: null }, fake.sleep);

  assert.equal(ok, true);
  assert.deepEqual(fake.commands, [
    { name: "space.select", args: { id: "sp-qiniu" } },
    { name: "terminal.keep", args: { terminal: "qiniu/t1d", place: "tab" } },
  ]);
  assert.equal(fake.state.panes.length, 1);
  assert.equal(fake.state.panes[0].terminal, "qiniu/t1d");
  assert.equal(fake.notifications.length, 0);
});

test("Elsewhere remote agent on a machine with no spaces creates a space on that machine first", async () => {
  const fake = createFakeHost({
    spaces: [
      { id: "sp-local", name: "herdr-along", machine: null, folder: "/Users/me/herdr-along", active: true, tabs: [{ id: "tab-l1", name: "1" }] },
    ],
    terminals: [{ address: "monitor89/t5", cwd: "/home/monitor", state: "live", status: "idle" }],
    machines: [{ name: "monitor89", layout: "ready" }],
    newSpaceDelay: 2,
  });

  const opener = createParkedOpener(fake.host);
  const ok = await opener.open({ address: "monitor89/t5", space: null }, fake.sleep);

  assert.equal(ok, true);
  assert.deepEqual(fake.commands, [
    { name: "space.new", args: { machine: "monitor89" } },
    { name: "terminal.keep", args: { terminal: "monitor89/t5", place: "tab" } },
  ]);
  assert.equal(fake.state.spaces.some((s) => s.machine === "monitor89" && s.active), true);
  assert.equal(fake.state.panes.some((p) => p.terminal === "monitor89/t5"), true);
});

test("parked agent with a home space on another machine switches to its home space before keeping", async () => {
  const fake = createFakeHost({
    spaces: [
      { id: "sp-local", name: "herdr-along", machine: null, folder: "/Users/me/herdr-along", active: true, tabs: [{ id: "tab-l1", name: "1" }] },
      { id: "sp-q1", name: "root", machine: "qiniu", folder: "/root", active: false, tabs: [{ id: "tab-q1", name: "1" }] },
      { id: "sp-q2", name: "api", machine: "qiniu", folder: "/root/api", active: false, tabs: [{ id: "tab-q2", name: "1" }] },
    ],
    terminals: [{ address: "qiniu/t20", cwd: "/root/api", state: "live", status: "blocked" }],
  });

  const opener = createParkedOpener(fake.host);
  const ok = await opener.open({ address: "qiniu/t20", space: "sp-q2" }, fake.sleep);

  assert.equal(ok, true);
  assert.deepEqual(fake.commands, [
    { name: "space.select", args: { id: "sp-q2" } },
    { name: "terminal.keep", args: { terminal: "qiniu/t20", place: "tab" } },
  ]);
});

test("same-machine parked agent in another space switches to its home space; in active space skips select", async () => {
  const fake = createFakeHost({
    spaces: [
      { id: "sp-a", name: "a", machine: null, folder: "/a", active: true, tabs: [{ id: "tab-a", name: "1" }] },
      { id: "sp-b", name: "b", machine: null, folder: "/b", active: false, tabs: [{ id: "tab-b", name: "1" }] },
    ],
    terminals: [
      { address: "t-in-a", cwd: "/a", state: "live", status: "idle" },
      { address: "t-in-b", cwd: "/b", state: "live", status: "idle" },
    ],
  });

  const opener = createParkedOpener(fake.host);

  assert.equal(await opener.open({ address: "t-in-a", space: "sp-a" }, fake.sleep), true);
  assert.deepEqual(fake.commands, [
    { name: "terminal.keep", args: { terminal: "t-in-a", place: "tab" } },
  ]);

  fake.commands.length = 0;
  assert.equal(await opener.open({ address: "t-in-b", space: "sp-b" }, fake.sleep), true);
  assert.deepEqual(fake.commands, [
    { name: "space.select", args: { id: "sp-b" } },
    { name: "terminal.keep", args: { terminal: "t-in-b", place: "tab" } },
  ]);
});

test("already-kept terminal focuses its existing pane instead of calling terminal.keep", async () => {
  const fake = createFakeHost({
    panes: [{ pane: "p-existing", tab: "tab-local", terminal: "t1" }],
    terminals: [{ address: "t1", state: "live" }],
  });

  const opener = createParkedOpener(fake.host);
  const ok = await opener.open({ address: "t1", space: "sp-local" }, fake.sleep);

  assert.equal(ok, true);
  assert.deepEqual(fake.commands, [{ name: "pane.focus", args: { pane: "p-existing" } }]);
});

test("blocks re-entrant clicks while an open is in flight", async () => {
  let release;
  const barrier = new Promise((r) => { release = r; });
  const fake = createFakeHost({
    spaces: [
      { id: "sp-local", name: "herdr-along", machine: null, folder: "/a", active: true, tabs: [{ id: "tab-l", name: "1" }] },
      { id: "sp-qiniu", name: "root", machine: "qiniu", folder: "/root", active: false, tabs: [{ id: "tab-q", name: "1" }] },
    ],
    terminals: [{ address: "qiniu/t1d", cwd: "/root", state: "live" }],
    selectDelay: 1,
  });

  const opener = createParkedOpener(fake.host);
  let paused = false;
  const p1 = opener.open({ address: "qiniu/t1d", space: null }, async () => {
    if (!paused) {
      paused = true;
      await barrier;
    }
    await fake.sleep();
  });
  const p2 = opener.open({ address: "qiniu/t1d", space: null }, fake.sleep);

  assert.equal(await p2, false);
  release();
  assert.equal(await p1, true);
  assert.equal(fake.commands.filter((c) => c.name === "terminal.keep").length, 1);
});

test("notifies and never calls cross-machine terminal.keep if space.new fails to settle", async () => {
  const fake = createFakeHost({
    spaces: [
      { id: "sp-local", name: "herdr-along", machine: null, folder: "/a", active: true, tabs: [{ id: "tab-l", name: "1" }] },
    ],
    terminals: [{ address: "offline/t1", cwd: "/root", state: "live" }],
    failSpaceNew: true,
  });

  const opener = createParkedOpener(fake.host);
  const ok = await opener.open({ address: "offline/t1", space: null }, fake.sleep);

  assert.equal(ok, false);
  assert.equal(fake.commands.some((c) => c.name === "terminal.keep"), false);
  assert.equal(fake.notifications.length, 1);
  assert.match(fake.notifications[0].title, /Could not open/i);
});

test("notifies on terminal.keep failure and allows subsequent retry", async () => {
  const fake = createFakeHost({
    terminals: [{ address: "t1", cwd: "/Users/me/herdr-along", state: "live" }],
    failKeep: true,
  });

  const opener = createParkedOpener(fake.host);
  assert.equal(await opener.open({ address: "t1", space: "sp-local" }, fake.sleep), false);
  assert.equal(fake.notifications.length, 1);

  fake.state.failKeep = false;
  assert.equal(await opener.open({ address: "t1", space: "sp-local" }, fake.sleep), true);
  assert.equal(fake.state.panes.some((p) => p.terminal === "t1"), true);
});

test("along-spaces/main.js links cleanly against herdr, gpui-kit, gpui-base, and ./keep.js", async () => {
  const herdrExports = [
    "spaces", "machines", "agents", "terminals", "focused", "panes", "run",
    "openOverlay", "exec", "hc", "theme", "shared", "setShared", "setAgentOrder",
    "watchFolder", "window", "layout", "knownAgents", "notify",
  ];
  const modules = {
    herdr: Object.fromEntries(herdrExports.map((k) => [k, () => undefined])),
    "gpui-kit": { View: class {}, div() {}, image() {}, svg() {} },
    "gpui-base": { v_flex() {}, h_flex() {}, ScrollHandle: {}, InputState: {}, Input: {} },
    "./keep.js": { createParkedOpener },
    "./tree.js": tree,
  };
  const url = new URL("../along/mods/along-spaces/main.js", import.meta.url);
  const mod = new SourceTextModule(await readFile(url, "utf8"), { identifier: url.href });
  await mod.link((specifier) => {
    const exports = modules[specifier];
    assert.ok(exports, `unexpected import in along-spaces/main.js: ${specifier}`);
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [k, v] of Object.entries(exports)) this.setExport(k, v);
    });
  });
  await mod.evaluate();
  assert.equal(typeof mod.namespace.default, "function");
});
