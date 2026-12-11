import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';

async function openFloat(viewport, zoom = 1) {
  const context = createContext({ window: { viewport_size: () => viewport } });
  let overlay;
  const modules = {
    herdr: {
      openOverlay(options) { overlay = options; return 'float'; },
      panes: () => [], spaces: () => [], shared: () => null, settings: () => ({ zoom }),
      setShared() {}, run() {}, notify: ({ body }) => assert.fail(body),
      props() {}, closeOverlay() {}, theme() {}, home() {}, layout() {}, focused() {},
    },
    'gpui-kit': { View: class {}, div() {}, svg() {}, image() {} },
    'gpui-base': { h_flex() {}, v_flex() {}, Popover: {}, InputState: {}, Input: {} },
  };
  const url = new URL('../along/mods/along-pane/main.js', import.meta.url);
  const mod = new SourceTextModule(await readFile(url, 'utf8'), { context, identifier: url.href });
  await mod.link((specifier) => new SyntheticModule(Object.keys(modules[specifier]), function () {
    for (const [key, value] of Object.entries(modules[specifier])) this.setExport(key, value);
  }, { context }));
  await mod.evaluate();

  const pane = new mod.namespace.default();
  let task;
  pane.float({ pane: 'pane', terminal: 'term' }, { spawn(body) { task = body({}); } });
  await task;

  const { kind, width, height } = overlay;
  return { kind, width, height };
}

test('Float opens a 1200-wide, 1100-tall terminal window when there is room', async () => {
  const result = await openFloat({ width: 1920, height: 1600 });
  assert.deepEqual(result, { kind: 'window', width: 1200, height: 1100 });
});

test('Float leaves 20% of a short window free without narrowing the terminal', async () => {
  const result = await openFloat({ width: 1440, height: 900 });
  assert.deepEqual(result, { kind: 'window', width: 1200, height: 720 });
});

test('the vertical margin is preserved when the interface is zoomed out', async () => {
  const result = await openFloat({ width: 1440, height: 900 }, 0.8);
  assert.deepEqual(result, { kind: 'window', width: 1200, height: 900 });
});

test('a narrow viewport limits the float width at the current app zoom', async () => {
  const result = await openFloat({ width: 1000, height: 2000 }, 1.25);
  assert.deepEqual(result, { kind: 'window', width: 800, height: 1100 });
});
