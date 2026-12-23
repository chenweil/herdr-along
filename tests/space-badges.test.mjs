import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import * as tree from '../along/mods/along-spaces/tree.js';

async function loadModule(path, imports) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const mod = new SourceTextModule(source);
  await mod.link((specifier) => new SyntheticModule(Object.keys(imports[specifier]), function () {
    for (const [key, value] of Object.entries(imports[specifier])) this.setExport(key, value);
  }));
  await mod.evaluate();
  return mod.namespace.default;
}

function fakeElement() {
  const handlers = {};
  const el = new Proxy({ handlers }, {
    get(target, key) {
      if (key === 'handlers') return handlers;
      if (key === 'on_mouse_down' || key === 'on_mouse_up' || key === 'on_click') {
        return (button, fn) => { handlers[key] = typeof button === 'function' ? button : fn; return el; };
      }
      return () => el;
    },
  });
  return el;
}

async function loadSpacesClass(overrides = {}) {
  const calls = [];
  const sharedStore = {
    'space.badges': {
      s1: { text: '1/3', tone: 'needs_human', panel: 'hflow-progress', stack: 'panel-body', container: 'panel', tooltip: 'wf · needs_human' },
    },
  };
  const noop = () => undefined;
  const herdr = {
    spaces: () => [], panes: () => [], machines: () => [], window: () => null,
    agents: noop, terminals: noop, focused: noop, openOverlay: noop, exec: noop, hc: noop,
    theme: noop, setAgentOrder: noop, watchFolder: noop, layout: noop, knownAgents: noop, notify: noop,
    run: (...args) => calls.push(['run', ...args]),
    shared: (key) => sharedStore[key], setShared: (key, value) => { sharedStore[key] = value; calls.push(['setShared', key, value]); },
    ...overrides,
  };
  const Cls = await loadModule('../along/mods/along-spaces/main.js', {
    herdr,
    'gpui-kit': { View: class {}, div: fakeElement, image: fakeElement, svg: fakeElement },
    'gpui-base': { v_flex: fakeElement, h_flex: fakeElement, ScrollHandle: {}, InputState: {}, Input: {} },
    './keep.js': { createParkedOpener: () => ({}) },
    './tree.js': tree,
  });
  return { Cls, calls, sharedStore };
}

test('badgeChip renders nothing without a badge and opens panel after switching space on click', async () => {
  const { Cls, calls, sharedStore } = await loadSpacesClass();
  const spaces = new Cls();
  const t = { ansi2: '#0f0', blocked: '#f80', ansi3: '#fa0', ansi1: '#f00', muted: '#888' };
  assert.equal(spaces.badgeChip({ id: 'none', name: 'none' }, t), null);

  const chip = spaces.badgeChip({ id: 's1', name: 'app', folder: '/repo/app' }, t);
  assert.ok(chip);
  const cx = { stopped: 0, stop_propagation() { this.stopped += 1; } };
  chip.handlers.on_mouse_down(cx, cx);
  chip.handlers.on_mouse_up(cx, cx);
  chip.handlers.on_click(cx, cx);
  assert.equal(cx.stopped, 3, 'mouse down / up / click 全部拦截，不触发行的 space.select 或拖拽');

  const runs = calls.filter((c) => c[0] === 'run').map((c) => c.slice(1));
  assert.deepEqual(runs, [
    ['space.select', { id: 's1' }],
    ['layout.select', { stack: 'panel-body', child: 'hflow-progress' }],
    ['layout.show', { id: 'hflow-progress' }],
    ['layout.show', { id: 'panel' }],
  ]);
  assert.equal(sharedStore['space.panelIntent'].space, 's1');
  assert.equal(sharedStore['space.panelIntent'].panel, 'hflow-progress');
  assert.equal(sharedStore['space.panelIntent'].cwd, '/repo/app');
});

test('railBadge keeps a clickable tone dot in the compact rail', async () => {
  const { Cls, calls, sharedStore } = await loadSpacesClass();
  const spaces = new Cls();
  const t = { ansi2: '#0f0', blocked: '#f80', ansi3: '#fa0', ansi1: '#f00', muted: '#888' };
  assert.equal(spaces.railBadge({ id: 'none', name: 'none' }, t), null);

  const dot = spaces.railBadge({ id: 's1', name: 'app', folder: '/repo/app' }, t);
  assert.ok(dot);
  const cx = { stopped: 0, stop_propagation() { this.stopped += 1; } };
  dot.handlers.on_mouse_down(cx, cx);
  dot.handlers.on_mouse_up(cx, cx);
  dot.handlers.on_click(cx, cx);
  assert.equal(cx.stopped, 3);
  const runs = calls.filter((c) => c[0] === 'run').map((c) => c.slice(1));
  assert.deepEqual(runs, [
    ['space.select', { id: 's1' }],
    ['layout.select', { stack: 'panel-body', child: 'hflow-progress' }],
    ['layout.show', { id: 'hflow-progress' }],
    ['layout.show', { id: 'panel' }],
  ]);
  assert.equal(sharedStore['space.panelIntent'].space, 's1');
});

test('publishPlaces only writes shared when linked/branch/cwd change', async () => {
  const writes = [];
  const { Cls } = await loadSpacesClass({
    setShared: (key, value) => writes.push([key, value]),
  });
  const spaces = new Cls();
  const sp = [{ id: 's1', folder: '/repo/app' }, { id: 'r1', folder: '/x', machine: 'm1' }];
  spaces.git = {};
  spaces.publishPlaces(sp, []);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][1].s1.linked, null, 'git 未返回时 linked 为 null');
  assert.equal(writes[0][1].r1, undefined, '远端 space 不发布');

  spaces.publishPlaces(sp, []);
  assert.equal(writes.length, 1, '内容未变不重写 shared');
  spaces.git = { [JSON.stringify([null, '/repo/app'])]: { linked: false, branch: 'main' } };
  spaces.publishPlaces(sp, []);
  assert.equal(writes.length, 2);
  assert.equal(writes[1][1].s1.linked, false);
});

test('along-tabs syncPanel lets badge panel intent win over remembered panel once', async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  const calls = [];
  const intent = { space: 's2', panel: 'hflow-progress', stack: 'panel-body', container: 'panel', at: Date.now() };
  const Tabs = await loadModule('../along/mods/along-tabs/main.js', {
    herdr: {
      spaces: () => [], panes: () => [], agents: () => [], terminals: () => [],
      run: (...args) => calls.push(args), openOverlay() {}, theme: () => ({}), window: () => null,
      shared: (key) => (key === 'space.panelIntent' ? intent : undefined), layout: () => ({}), settings: () => ({}),
    },
    gpui: {},
    'gpui-kit': { View: class {}, div: fakeElement, svg: fakeElement, image: fakeElement },
    'gpui-base': { h_flex: fakeElement },
    './title.js': { leadPane: () => null, tabTitle: () => '' },
  });
  const tabs = new Tabs();
  tabs.init();
  tabs.space = 's1';
  tabs.panels = { s2: 'files' };
  const panel = { hidden: true }, body = { active: 'files' };
  tabs.syncPanel({ id: 's2' }, panel, body, ['files', 'changes', 'hflow-progress']);
  assert.deepEqual(calls, [
    ['layout.select', { stack: 'panel-body', child: 'hflow-progress' }],
    ['layout.show', { id: 'hflow-progress' }],
    ['layout.show', { id: 'panel' }],
  ]);
  assert.equal(tabs.panels.s2, 'hflow-progress');
  // 同一个 intent 不会因为手动来回切 space 被二次消费。
  calls.length = 0;
  tabs.space = 's1';
  panel.hidden = false;
  body.active = 'hflow-progress';
  tabs.syncPanel({ id: 's2' }, panel, body, ['files', 'changes', 'hflow-progress']);
  assert.deepEqual(calls, []);
});

test('badge click closes the progress panel when it is already shown for the active space', async () => {
  const shown = (active) => () => ({
    id: 'root',
    children: [{ id: 'panel', hidden: false, children: [{ id: 'panel-body', active }] }],
  });
  const t = { ansi2: '#0f0', blocked: '#f80', ansi3: '#fa0', ansi1: '#f00', muted: '#888' };

  const { Cls, calls, sharedStore } = await loadSpacesClass({
    spaces: () => [{ id: 's1', active: true }],
    layout: shown('hflow-progress'),
  });
  const spaces = new Cls();
  const chip = spaces.badgeChip({ id: 's1', name: 'app', folder: '/repo/app' }, t);
  const cx = { stopped: 0, stop_propagation() { this.stopped += 1; } };
  chip.handlers.on_click(cx, cx);
  assert.deepEqual(calls.filter((c) => c[0] === 'run').map((c) => c.slice(1)), [
    ['layout.hide', { id: 'panel' }],
  ]);
  assert.equal(sharedStore['space.panelIntent'], undefined, '关闭时不写点击意图');

  // 面板显示的是别的页，或当前不是该 space：仍然打开 Progress。
  const other = await loadSpacesClass({
    spaces: () => [{ id: 's1', active: true }],
    layout: shown('files'),
  });
  const otherSpaces = new other.Cls();
  const otherChip = otherSpaces.badgeChip({ id: 's1', name: 'app', folder: '/repo/app' }, t);
  otherChip.handlers.on_click(cx, cx);
  assert.ok(other.calls.some((c) => c[0] === 'run' && c[1] === 'layout.show' && c[2].id === 'panel'));

  const away = await loadSpacesClass({
    spaces: () => [{ id: 's2', active: true }],
    layout: shown('hflow-progress'),
  });
  const awaySpaces = new away.Cls();
  const awayChip = awaySpaces.badgeChip({ id: 's1', name: 'app', folder: '/repo/app' }, t);
  awayChip.handlers.on_click(cx, cx);
  assert.ok(away.calls.some((c) => c[0] === 'run' && c[1] === 'layout.show' && c[2].id === 'panel'));
});
