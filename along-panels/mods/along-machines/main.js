import { View, div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, Input, InputState } from "gpui-base";
import * as fs from "fs/promises";
import { checking, appHome, closeOverlay, openOverlay, props, setShared, shared, theme, exec, window } from "herdr";

const STORE = "along.machines.disabled";

function saved() {
  const value = shared(STORE);
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function save(value) {
  setShared(STORE, value);
}

async function migrateLegacy() {
  if (shared(STORE) != null) return;
  const value = {};
  try {
    const dir = `${appHome()}/data/along-machines`;
    const files = await fs.readdir(dir);
    for (const file of files.filter(name => /^store.*\.json$/.test(name))) {
      try {
        const outer = JSON.parse(await fs.readFile(`${dir}/${file}`, "utf8"));
        const profiles = JSON.parse(outer[STORE] ?? "{}");
        if (profiles && typeof profiles === "object" && !Array.isArray(profiles)) Object.assign(value, profiles);
      } catch {}
    }
  } catch {}
  if (shared(STORE) != null) return;
  save(value);
}

// hc --json reports a failure as {"error":{kind,message,hint}}; show its
// message (and hint when it is not a login) instead of raw JSON.
function hcFailure(result, fallback) {
  const raw = (result.stderr || result.stdout || "").trim();
  try {
    const why = JSON.parse(raw).error;
    if (why?.message) {
      const needsLogin = ["needs_login", "login_needed", "auth_failed"].includes(why.kind);
      return why.hint && !needsLogin ? `${why.message}. ${why.hint}` : why.message;
    }
  } catch {}
  return raw || fallback;
}

function shellQuote(value) {
  return /^[a-z0-9_@%+=:,./-]+$/i.test(value) ? value : "'" + value.replace(/'/g, "'\\''") + "'";
}

function commandLine(args) {
  return ["hc", ...args].map(shellQuote).join(" ");
}

function addArgs(machine) {
  const args = ["machine", "add", "--name", machine.name];
  if (machine.session) args.push("--session", machine.session);
  if (machine.temporary) args.push("--temp");
  if (machine.via) args.push("--via", machine.target);
  else args.push(machine.target);
  return args;
}

export default class AlongMachines extends View {
  init(_props, cx) {
    if (props()?.terminalTitle) return;
    this.scroll = ScrollHandle.new();
    this.at = -1;
    this.edit = null;
    this.input = InputState.new();
    this.input.on("submit", (_e, cx) => {
      if (this.edit?.action === "rename") this.act(this.edit.machine, "rename", cx);
    });
    this.machines = [];
    this.error = null;
    this.listError = null;
    this.fix = null;
    this.copiedFix = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (checking()) return;
    this.refresh(cx);
    // A machine added through the machine-add dialog should appear here when it
    // closes, without closing and reopening this one: look again while shown.
    cx.timer.every(2000, (cx) => { if (window()?.visible) this.refresh(cx); });
  }

  async list() {
    const result = await exec("hc", ["machine", "ls", "--json"]);
    if (result.code !== 0) throw new Error(hcFailure(result, "Cannot list machines"));
    const current = JSON.parse(result.stdout).machines ?? [];
    const disabled = saved();
    const names = new Set(current.map((machine) => machine.name));
    return [...current, ...Object.values(disabled)
      .filter(machine => !names.has(machine.name))
      .map(machine => ({ ...machine, legacy: true, state: "saved" }))];
  }

  refresh(cx) {
    if (this.loading || this.busy) return;
    this.loading = true;
    cx.spawn(async cx => {
      try {
        await migrateLegacy();
        const list = await this.list();
        this.machines = list;
        this.listError = null;
        const old = this.edit?.machine;
        if (old && !list.some(m => m.name === old.name && m.target === old.target && m.legacy === old.legacy)) {
          this.select(null, null, cx);
        }
      } catch (e) { this.listError = String(e); }
      finally { this.loading = false; cx.notify(); }
    });
  }

  select(machine, action, cx) {
    this.edit = machine ? { machine, action } : null;
    if (action === "rename") {
      this.input.set_value(machine.name);
      this.input.focus();
    } else this.handle.focus();
    cx.notify();
  }

  act(machine, action, cx) {
    const { name } = machine;
    if (this.busy) return;
    const args = ["machine", action, "--json", name];
    if (action === "rename") {
      const next = this.input.value().trim();
      if (!next || next === name) return;
      args.push(next);
    }
    // Only the launcher uses JSON. SSH prompts need the child terminal.
    const interactive = action === "add" ? addArgs(machine)
      : action === "login" ? ["machine", "login", name] : null;
    const command = interactive
      ? ["run", "--bg", "--json", "--no-parent", "--", "hc", ...interactive] : args;
    this.busy = name;
    this.error = this.fix = null;
    this.copiedFix = false;
    this.select(null, null, cx);
    cx.spawn(async cx => {
      try {
        const result = await exec("hc", command);
        if (result.code !== 0) throw new Error(hcFailure(result, `Cannot ${action} ${name}`));
        if (interactive) {
          const terminal = JSON.parse(result.stdout).address;
          if (!terminal) throw new Error("Could not open a terminal.");
          const terminalTitle = action === "add" ? `Add ${name}` : `Log in to ${name}`;
          openOverlay({ kind: "dialog", width: 560, height: 260, layout: {
            type: "column", children: [
              { type: "block", size: { px: 32 }, content: { mod: "along-machines", props: { terminalTitle } } },
              { type: "block", content: { terminal } },
            ],
          } });
        } else {
          // A manual add can also have brought an old disabled profile back.
          const profiles = saved();
          if (Object.hasOwn(profiles, name)) {
            delete profiles[name];
            save(profiles);
          }
        }
      } catch (e) {
        this.error = String(e);
        if (interactive) this.fix = commandLine(interactive);
        this.scroll.scroll_to_item(0);
      } finally {
        this.busy = null;
        this.refresh(cx);
        cx.notify();
      }
    });
  }

  row(m, i, t) {
    const active = this.edit?.machine.name === m.name ? this.edit.action : null;
    const state = (m.state || "registered").replace(/_/g, " ");
    const color = ["connected", "online"].includes(state) ? t.ansi2
      : ["connecting", "reconnecting"].includes(state) ? t.working
      : ["needs login", "unreachable", "error"].includes(state) ? t.blocked : t.muted;
    const button = (id, label, click, ink = t.foreground) => div().id(`machine-${id}-${m.name}`)
      .role("button").accessibility_label(`${label} · ${m.name}`).flex_none().px(8).py(4).rounded(5)
      .text_size(12).text_color(ink).cursor_pointer().hover(s => s.bg(t.hover))
      .on_click((_e, cx) => click(cx)).child(label);
    const cancel = button("cancel", "Cancel", cx => this.select(null, null, cx), t.muted);
    const line = h_flex().h(36).gap(10).items_center()
      .child(div().w(7).h(7).rounded(4).flex_none().bg(color))
      .child(div().flex_1().min_w(0).truncate().tooltip([m.target, m.version && "hc " + m.version].filter(Boolean).join(" · ") || m.name).child(m.name))
      .child(div().w(108).truncate().text_size(12).text_color(color).tooltip(m.why || state)
        .child(state[0].toUpperCase() + state.slice(1)));
    const tools = h_flex().w(96).justify_end().items_center();
    if (this.busy === m.name) tools.child(div().text_size(11).text_color(t.muted).child("Working…"));
    else if (m.legacy) tools.child(button("add", "Add", cx => this.act(m, "add", cx), t.accent));
    else {
      if (m.state === "needs_login") tools.child(button("login", "Login", cx => this.act(m, "login", cx), t.accent));
      tools.child(button("more", "•••", cx => this.select(active ? null : m, "menu", cx), active ? t.accent : t.muted)
        .tooltip("Machine actions").accessibility_label(`Actions for ${m.name}`));
    }
    const row = v_flex().id(`along-machine-${m.name}`).flex_none().px(9).rounded(7)
      .when(active || i === this.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
      .child(line.child(tools));
    if (!active) return row;
    const actions = h_flex().items_center().justify_end().gap(5).pb(7);
    if (active === "menu") {
      actions.child(button("rename", "Rename", cx => this.select(m, "rename", cx)));
      if (m.target) actions.child(button("copy", m.via ? "Copy command" : "Copy SSH target", cx => {
        cx.write_to_clipboard(m.target);
        this.select(null, null, cx);
      }));
      actions.child(button("remove", "Remove…", cx => this.select(m, "remove", cx), t.ansi1));
    } else if (active === "remove") {
      row.child(div().text_size(12).pb(6).child(`Remove ${m.name}? Remote terminals will keep running.`));
      actions.child(cancel).child(button("confirm", "Remove machine", cx => this.act(m, "rm", cx), t.ansi1));
    } else {
      actions.child(Input.new(this.input).flex_1().min_w(0).h(28).px(8).rounded(5).bg(t.background).text_color(t.foreground))
        .child(cancel).child(button("save", "Save", cx => this.act(m, "rename", cx), t.accent));
    }
    return row.child(actions);
  }

  render(cx) {
    const t = theme(), list = this.machines;
    if (props()?.terminalTitle) return h_flex().size_full().px(12).items_center().bg(t.chrome).text_color(t.foreground)
      .child(div().flex_1().truncate().child(props().terminalTitle))
      .child(div().id("close-terminal").cursor_pointer().on_click(() => closeOverlay(props().overlay)).child("Close"));
    return v_flex()
      .id("along-machines")
      .track_focus(this.handle)
      .size_full()
      .min_h(0)
      .p(12)
      .gap(8)
      .bg(t.popover)
      .text_color(t.foreground)
      .text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          if (this.edit) this.select(null, null, cx);
          else closeOverlay(props()?.overlay);
        } else if (this.edit?.action === "rename") return;
        else if (["down", "up"].includes(e.key) && list.length) {
          this.edit = null;
          this.at = e.key === "down" ? (this.at + 1) % list.length : (this.at <= 0 ? list.length : this.at) - 1;
          this.scroll.scroll_to_item(this.at + Number(Boolean(this.error || this.listError)));
        } else if (e.key === "enter" && list[this.at] && !list[this.at].legacy) {
          this.select(this.edit ? null : list[this.at], "menu", cx);
        } else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().flex_none().items_center().gap(8)
        .child(div().font_semibold().flex_1().child("Machines"))
        .child(h_flex().id("along-machines-add").px(8).py(3).rounded(5).gap(4).items_center().text_size(11).text_color(t.ansi2)
          .cursor_pointer().hover(s => s.bg(t.hover)).on_click(() => openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }))
          .child("+ Add machine")))
      .child(v_flex().id("along-machines-list").flex_1().min_h(0).gap(4).pr(6)
        .overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
        .when(Boolean(this.error || this.listError), el => el.child(v_flex().gap(5).p(8).rounded(7).flex_none()
          .bg(t.blocked + "14").border_1().border_color(t.blocked + "40")
          .child(div().text_size(11).line_height("16px").text_color(t.foreground).child(this.error || this.listError))
          .when(Boolean(this.fix), card => card.child(div().text_size(11).text_color(t.muted).child("Run this in a local terminal"))
            .child(h_flex().gap(6).items_center()
              .child(div().flex_1().min_w(0).text_size(11).text_color(t.foreground).child(this.fix))
            .child(div().id("along-machines-copy-fix").flex_none().px(6).py(2).rounded(4).bg(t.raised)
              .text_size(11).text_color(t.foreground).cursor_pointer().hover(s => s.bg(t.hover))
              .on_click((_e, cx) => { cx.write_to_clipboard(this.fix); this.copiedFix = true; cx.notify(); })
              .child(this.copiedFix ? "Copied" : "Copy"))))))
        .children(list.map((m, i) => this.row(m, i, t))))
      .when(!list.length && !this.error && !this.listError, el => el.child(div().p(8).text_color(t.muted)
        .child(this.loading ? "Loading…" : "No saved machines")));
  }
}
