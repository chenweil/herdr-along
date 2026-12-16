import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = root => readFile(new URL(`../${root}/mods/along-machines/main.js`, import.meta.url), "utf8");
const code = await source("along");
test("standalone panels ship the same Machines dialog", async () => {
  assert.equal(await source("along-panels"), code);
});

async function dialog({ fail = false } = {}) {
  const calls = [], tasks = [], overlays = [], clicks = new Map();
  const saved = { old: { name: "old", target: "old.example", session: "work" } };
  const machines = [{ name: "a", state: "connected", target: "a.example" }, { name: "b", state: "needs_login" }];
  const cx = {
    spawn: fn => tasks.push(fn(cx)), notify() {}, timer: { every() {} },
    focus_handle: () => ({ focus() {} }), stop_propagation() {},
    write_to_clipboard: text => { cx.clipboard = text; },
  };
  const render = () => {
    clicks.clear();
    view.render(cx);
  };
  function element() {
    let id;
    const el = new Proxy({
      id(value) { id = value; return el; },
      on_key_down(fn) { cx.key = key => fn({ key }, cx); return el; },
      track_scroll(handle) { cx.scroll = handle; return el; },
      on_click(fn) { clicks.set(id, fn); return el; },
      when(cond, fn) { return cond ? fn(el) : el; },
    }, { get: (obj, k) => obj[k] ?? (() => el) });
    return el;
  }
  const api = {
    View: class {}, div: element, h_flex: element, v_flex: element, theme: () => ({}),
    checking: () => false, props: () => ({}), shared: () => saved, setShared() {},
    ScrollHandle: { new: () => ({ scroll_to_item(i) { cx.index = i; } }) },
    InputState: { new: () => ({ on() {}, focus() {}, set_value() {}, value: () => "new" }) },
    Input: { new: element }, openOverlay: spec => overlays.push(spec),
    async exec(program, args) {
      assert.equal(program, "hc");
      if (args[1] === "ls") return { code: 0, stdout: JSON.stringify({ machines }) };
      calls.push(args);
      if (fail) return { code: 1, stdout: '{"error":{"kind":"needs_login","message":"Login required"}}' };
      return { code: 0, stdout: '{"address":"t1"}' };
    },
  };
  const Dialog = Function(...Object.keys(api), code.replace(/^import .*$/gm, "").replace("export default", "return"))(...Object.values(api));
  const view = new Dialog();
  view.init({}, cx);
  async function settle() {
    while (tasks.length) await tasks.shift();
    render();
  }
  await settle();
  return { calls, saved, view, overlays, cx, machines, settle, async click(id) {
    const click = clicks.get("machine-" + id);
    assert.ok(click, id);
    click({}, cx);
    await settle();
  } };
}

test("only explicit confirmation forgets a machine, without creating a restore entry", async () => {
  const { click, calls, saved } = await dialog();
  await click("more-a");
  await click("remove-a");
  await click("cancel-a");
  assert.deepEqual(calls, []);
  await click("more-a");
  await click("remove-a");
  await click("confirm-a");
  assert.deepEqual(calls, [["machine", "rm", "--json", "a"]]);
  assert.deepEqual(Object.keys(saved), ["old"]);
});

test("copy, rename and login never remove or re-add a registered machine", async () => {
  const { click, calls, cx, overlays } = await dialog();
  await click("more-a");
  await click("copy-a");
  assert.equal(cx.clipboard, "a.example");
  await click("more-a");
  await click("rename-a");
  await click("save-a");
  await click("login-b");
  assert.deepEqual(calls[0], ["machine", "rename", "--json", "a", "new"]);
  assert.deepEqual(calls[1].slice(-4), ["hc", "machine", "login", "b"]);
  assert.equal(overlays[0].layout.children[1].content.terminal, "t1");
});

test("Saved Add launches interactive hc and waits for registration before hiding the shortcut", async () => {
  const { click, calls, view, saved, overlays, machines, cx, settle } = await dialog();
  await click("add-old");
  assert.deepEqual(calls, [["run", "--bg", "--json", "--no-parent", "--", "hc",
    "machine", "add", "--name", "old", "--session", "work", "old.example"]]);
  assert.equal(overlays[0].layout.children[1].content.terminal, "t1");
  assert.ok(saved.old);
  assert.equal(view.machines.at(-1).legacy, true);
  machines.push({ ...saved.old, state: "connected" });
  view.refresh(cx);
  await settle();
  assert.equal(view.machines.filter(m => m.name === "old").length, 1);
  assert.equal(view.machines.at(-1).state, "connected");
});

test("terminal launch failure preserves the saved profile and fallback command", async () => {
  const { click, view, saved } = await dialog({ fail: true });
  await click("add-old");
  assert.equal(saved.old.session, "work");
  assert.equal(view.fix, "hc machine add --name old --session work old.example");
  assert.match(view.error, /Login required/);
});

test("arrow keys reveal the selected row through the list scroll handle", async () => {
  const { cx, view, machines, settle } = await dialog();
  for (let i = 0; i < 20; i++) machines.push({ name: "extra-" + i });
  view.refresh(cx);
  await settle();
  assert.ok(cx.scroll);
  cx.key("up");
  assert.equal(cx.index, view.machines.length - 1);
  cx.key("down");
  assert.equal(cx.index, 0);
});
