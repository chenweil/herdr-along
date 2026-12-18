import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import * as tree from '../along/mods/along-spaces/tree.js';

test('spaces due skips the active-window refresh when no window exists', async () => {
  const api = {
    spaces: () => [],
    panes: () => [],
    machines: () => [],
    window: () => null,
  };
  const modules = {
    herdr: Object.fromEntries([
      'spaces', 'panes', 'machines', 'window', 'agents', 'terminals', 'focused',
      'run', 'openOverlay', 'exec', 'hc', 'theme', 'shared', 'setShared',
      'setAgentOrder', 'watchFolder', 'layout', 'knownAgents', 'notify',
    ].map((name) => [name, api[name] ?? (() => undefined)])),
    'gpui-kit': { View: class {}, div() {}, image() {}, svg() {} },
    'gpui-base': { v_flex() {}, h_flex() {}, ScrollHandle: {}, InputState: {}, Input: {} },
    './keep.js': { createParkedOpener: () => ({ open: async () => true }) },
    './tree.js': tree,
  };
  const source = await readFile(new URL('../along/mods/along-spaces/main.js', import.meta.url), 'utf8');
  const mod = new SourceTextModule(source);
  await mod.link((specifier) => new SyntheticModule(Object.keys(modules[specifier]), function () {
    for (const [key, value] of Object.entries(modules[specifier])) this.setExport(key, value);
  }));
  await mod.evaluate();

  const instance = new mod.namespace.default();
  Object.assign(instance, {
    git: {}, checked: {}, unsure: new Set(), watching: new Map(), pending: new Set(),
    at: {}, busy: {}, ready: {}, folded: new Set(),
  });
  assert.deepEqual([...instance.due(0, [], [])], []);
});
