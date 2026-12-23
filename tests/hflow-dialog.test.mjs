import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { SourceTextModule, SyntheticModule } from "node:vm";
import * as guide from "../along/mods/along-chrome/hflow-guide.js";

test("setup needs confirmation, can reopen after cancel, retries once and reveals both panels", async () => {
  const overlays = [], shown = [], jobs = [], shared = new Map();
  let enabled = true, ready = false, installs = 0;
  const cx = {
    spawn: fn => jobs.push(fn(cx)), notify() {},
    timer: { after: () => ({ cancel() {} }) },
  };
  const api = {
    appHome: () => "/app", checking: () => false, window: () => ({ platform: "macos" }),
    layoutOptions: () => ({ hflow: enabled }),
    layout: () => ({ children: [{ id: "hflow", hidden: true, size: { px: 1 } }, { id: "hflow-progress", hidden: true }] }),
    run(name, { id }) { shown.push([name, id]); },
    shared: key => shared.get(key), setShared: (key, value) => shared.set(key, value),
    openOverlay: o => overlays.push(o), closeOverlay: () => overlays.pop(),
    props: () => overlays.at(-1)?.props, readTextFile: async (path) =>
      path.endsWith("hflow.json") ? '{"sourceDir":"/checkout"}' : '{"version":"0.22.1"}',
    notify() {}, theme() {}, updates() {}, settings() {},
    async exec(cmd) {
      if (cmd === "hflow") return { code: ready ? 0 : 1, stdout: "hflow 0.22.1" };
      if (cmd === "sh") return { code: 0 };
      assert.equal(cmd, "/checkout/scripts/hflow");
      if (++installs === 1) return { code: 2, stderr: "Install failed" };
      ready = true;
      return { code: 0 };
    },
  };
  const modules = {
    herdr: api, "./hflow-guide.js": guide,
    "gpui-kit": { View: class {}, div() {}, image() {}, svg() {} },
    "gpui-base": { h_flex() {}, v_flex() {} },
  };
  const mod = new SourceTextModule(await readFile(new URL("../along/mods/along-chrome/main.js", import.meta.url), "utf8"));
  await mod.link(name => new SyntheticModule(Object.keys(modules[name]), function () {
    for (const [key, value] of Object.entries(modules[name])) this.setExport(key, value);
  }));
  await mod.evaluate();
  const chrome = new mod.namespace.default();
  chrome.init();
  chrome.syncHflowGuide(enabled, cx);
  await jobs.shift();
  assert.equal(api.props().mode, "hflow-setup");
  api.closeOverlay();
  chrome.syncHflowGuide(enabled = false, cx);
  chrome.syncHflowGuide(enabled = true, cx);
  await jobs.shift();
  assert.equal(api.props().sourceDir, "/checkout");
  assert.equal(installs, 0);
  assert.deepEqual(shown, []);

  const dialog = new mod.namespace.default();
  dialog.init();
  dialog.install(cx);
  dialog.install(cx);
  await jobs.shift();
  assert.equal(installs, 1);
  assert.equal(dialog.installError, "Install failed");
  assert.deepEqual(shown, []);
  dialog.install(cx);
  await jobs.shift();
  assert.equal(installs, 2);
  assert.equal(overlays.length, 0);
  assert.deepEqual(shown, [["layout.show", "hflow"], ["layout.show", "hflow-progress"]]);
});
