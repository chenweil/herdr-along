// A pane's header AND the float bar on top of a floated pane:
//   header mode (default): { pane, terminal }
//   float mode: { mode: "float", terminal, overlay }
// Along's fork of the shipped pane mod: split, zoom, close, in-place rename,
// and explicit Float / directional return controls backed by ./float.js.

import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex, Popover, InputState, Input } from "gpui-base";
import {
  agents, terminals, panes, props, run, openOverlay, closeOverlay, theme,
  home, layout, spaces, focused, shared, setShared, notify, settings,
} from "herdr";
import { createFloat } from "./float.js";

// 头部宽度小于这个值就把按钮收进一个「⋯」菜单：按钮条太宽时会撞上
// app 画在 pane 顶边中央的拖拽把手（grip），窄 pane 里点不到按钮。
const NARROW = 320;

const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const WORDS = { working: "working", blocked: "needs you", done: "finished", idle: "idle" };

// 状态色与 along-spaces 一致：都是红绿灯三色。名字的颜色跟着状态变，一眼能看出哪个 pane 在等你。
// 深色主题用饱和原色；浅色主题（白底）用同色相的深墨——亮色在白底上只有 1.7:1。
const STATE = {
  dark:  { working: "#4ade80", blocked: "#e3814f", done: "#3fae6a", idle: "#9b9b9b", error: "#ff5f66" },
  light: { working: "#146b30", blocked: "#855700", done: "#2a7a2e", idle: "#636a74", error: "#c62a2a" },
};

// 背景亮不亮决定用哪一套色。
const onLight = (hex) => {
  const h = (hex ?? "").replace("#", "").slice(0, 6);
  if (h.length < 6) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (r + g + b) / 3 > 140;
};

let lastBg = null;
let lastState = STATE.dark;
const stateColor = (t, status) => {
  if (t.background !== lastBg) {
    lastBg = t.background;
    lastState = onLight(t.background) ? STATE.light : STATE.dark;
  }
  return lastState[status] ?? lastState.idle;
};

// Along keeps its own names for panes and agents: the core has no name for a
// pane, so the name lives in shared state, where every mod sees it. The key
// is the terminal's address (a pane with no terminal keys on the pane itself),
// so the pane header, the agents list and the float bar name one thing.
const NAMES = "along.names";
function nameMap() {
  const raw = shared(NAMES);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}
function nameKey(pane) {
  return pane.terminal ? `t:${pane.terminal}` : `p:${pane.pane}`;
}
function customName(key) {
  return key ? (nameMap()[key] ?? "") : "";
}
function saveName(key, text) {
  if (!key) return;
  const next = { ...nameMap() };
  const clean = (text ?? "").trim();
  if (clean) next[key] = clean; else delete next[key];
  setShared(NAMES, next);
}

// Match the first visible tab frame, including the active child of a stack.
function paneFrame(node) {
  if (!node || node.hidden) return null;
  if (node.content?.tab && node.content.pane) return node.content.pane;
  let children = node.children ?? [];
  if (node.type === "stack") {
    const visible = children.filter((child) => !child.hidden);
    children = [visible.find((child) => child.id === node.active) ?? visible[0]];
  }
  for (const child of children) {
    const frame = paneFrame(child);
    if (frame) return frame;
  }
  return null;
}

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

function paneName(p) {
  return ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
}

function makeFloatController() {
  return createFloat({
    panes,
    spaces,
    terminals,
    focused,
    run,
    openOverlay,
    closeOverlay,
    shared,
    setShared,
    notify,
    viewport: () => window.viewport_size(),
    zoom: () => settings().zoom,
  });
}

export default class Pane extends View {
  init(p, cx) {
    this.floats = makeFloatController();
    if (p?.mode === "float") {
      this.floats.pruneOrigins();
      return;
    }
    this.hovered = false;
    this.width = 0;
    this.menu = false;
    // Clicking the header's name edits it in place. The input is kept on the
    // view: InputState.new needs a live host call, so it can't be made in render.
    this.editing = false;
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Pane name" });
    this.input.on("submit", (_e, cx) => this.commitName(cx));
    this.input.on("blur", (_e, cx) => { if (this.editing) this.commitName(cx, false); });
  }

  controller() {
    this.floats ??= makeFloatController();
    return this.floats;
  }

  me() {
    return panes().find((p) => p.pane === props()?.pane);
  }

  beginName(p, cx) {
    this.editing = true;
    this.input.set_value(customName(nameKey(p)) || paneName(p));
    cx.notify();
    this.input.focus();
  }

  commitName(cx, refocus = true) {
    if (!this.editing) return;
    const p = this.me();
    this.editing = false;
    if (p) saveName(nameKey(p), this.input.value());
    cx.notify();
    // Enter commits and hands the keyboard back to the pane, so typing goes
    // to the terminal again instead of the input. A blur commits too, but
    // leaves focus where the click put it (another pane's name, say).
    if (refocus && p) run("pane.focus", { pane: p.pane });
  }

  cancelName(cx) {
    this.editing = false;
    this.input.set_value("");
    cx.notify();
    const p = this.me();
    if (p) run("pane.focus", { pane: p.pane });
  }

  // 图标按钮没有文字，读屏软件念不出任何东西：role 加 label 才是它唯一的名字。
  button(t, id, iconName, label, onClick) {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .role("button")
      .accessibility_label(label)
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
      })
      .child(svg(`mods/along-pane/${iconName}.svg`).size(14));
  }

  // 浮动条按钮：iconName 为 mods/along-pane/ 下的 svg 名。label 是画出来的字，
  // name 才是读屏软件念的名字。
  floatButton(t, id, label, name, onClick, iconName, disabled = false) {
    const el = h_flex()
      .id(id)
      .px(8)
      .py(2)
      .gap(5)
      .items_center()
      .rounded(5)
      .role("button")
      .accessibility_label(name)
      .text_color(disabled ? t.dim : t.muted)
      .opacity(disabled ? 0.45 : 1)
      .cursor_pointer()
      .disabled(disabled)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { if (!disabled) onClick(_e, cx); });
    if (iconName) el.child(svg(`mods/along-pane/${iconName}.svg`).size(12).flex_none());
    return el.child(label);
  }

  // 窄 pane 时的「⋯」按钮：所有动作收进一个弹出菜单。
  more(t, pane, p) {
    const trigger = div()
      .id(`ph-m-${pane}`)
      .p(3)
      .rounded(4)
      .role("button")
      .accessibility_label("More pane actions")
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .child(svg("mods/along-pane/more.svg").size(14));
    return Popover.new(`ph-pop-${pane}`)
      .trigger(trigger)
      .content(this.menuContent(t, pane, p))
      .open(this.menu)
      .on_open_change((open, cx) => { this.menu = open; cx.notify(); });
  }

  menuContent(t, pane, p) {
    const item = (id, iconName, label, onClick) =>
      div()
        .id(id)
        .flex()
        .items_center()
        .gap(8)
        .px(8)
        .py(4)
        .rounded(4)
        .text_color(t.foreground)
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onClick(cx);
          this.menu = false;
          cx.notify();
        })
        .child(svg(`mods/along-pane/${iconName}.svg`).size(14).flex_none())
        .child(div().text_size(12).child(label));
    return v_flex()
      .p(4)
      .gap(2)
      .w(150)
      .bg(t.surface)
      .border_b(1)
      .border_color(t.border)
      .rounded(6)
      .shadow_md()
      .child(item(`pm-f-${pane}`, "float", "Float", (cx) => this.float(p, cx)))
      .child(item(`pm-r-${pane}`, "split-right", "Split right", () => run("pane.split", { direction: "right", pane })))
      .child(item(`pm-d-${pane}`, "split-down", "Split down", () => run("pane.split", { direction: "down", pane })))
      .child(item(`pm-z-${pane}`, p.zoomed ? "unzoom" : "zoom", p.zoomed ? "Unzoom" : "Zoom", () => run("pane.zoom", { pane })))
      .child(item(`pm-x-${pane}`, "close", "Close", () => run("pane.close", { pane })));
  }

  // 头部宽度（= pane 宽度）不够放一排按钮时，折叠成「⋯」。
  narrow() {
    return this.width > 0 && this.width < NARROW;
  }

  float(p, cx) {
    if (!p?.terminal) return;
    cx.spawn((task) => this.controller().open(p, (ms) => task.sleep(ms)));
  }

  back(cx, direction = "right") {
    const { terminal, overlay } = props() ?? {};
    if (!terminal) return;
    cx.spawn((task) => this.controller().sendBack({ terminal, overlay, direction }, (ms) => task.sleep(ms)));
  }

  renderFloatBar(t) {
    const { terminal, overlay } = props() ?? {};
    const k = terminals().find((x) => x.address === terminal);
    const st = agents().find((a) => a.address === terminal)?.status ?? k?.status ?? null;
    const pic = icon(k?.program, 14, t.foreground);
    const pending = this.controller().isPending(terminal);
    const glyph = st === "working" ? "⠋" : st === "idle" ? "○" : st ? "●" : "·";
    const name = customName(terminal ? `t:${terminal}` : "") || k?.name || k?.template || k?.program?.name || terminal || "";
    return h_flex()
      .size_full()
      .px(12)
      .gap(8)
      .items_center()
      .bg(t.surface)
      .border_b(1)
      .border_color(t.border)
      .text_size(12)
      .child(div().w(12).flex_none().text_color(st ? stateColor(t, st) : t.dim).when(st === "working", (el) => el.frames(SPIN, 90)).child(glyph))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().truncate().font_semibold().text_color(st ? stateColor(t, st) : t.foreground).child(name))
      .when(Boolean(st), (el) => el.child(div().flex_none().text_color(stateColor(t, st)).child(WORDS[st] ?? st)))
      .child(div().flex_1())
      .child(this.floatButton(t, "drop", "", "Return to the focused pane", (_e, cx) => this.back(cx), "back", pending)
        .tooltip(pending ? "Preparing the float" : "Return to the focused pane, or the source pane if there is none"))
      .child(this.floatButton(t, "back-left", "←", "Return to the left of the focused pane", (_e, cx) => this.back(cx, "left"), null, pending).tooltip("Return to the left of the target pane; the source pane if there is none"))
      .child(this.floatButton(t, "back-right", "→", "Return to the right of the focused pane", (_e, cx) => this.back(cx, "right"), null, pending).tooltip("Return to the right of the target pane; the source pane if there is none"))
      .child(this.floatButton(t, "back-up", "↑", "Return above the focused pane", (_e, cx) => this.back(cx, "up"), null, pending).tooltip("Return above the target pane; the source pane if there is none"))
      .child(this.floatButton(t, "back-down", "↓", "Return below the focused pane", (_e, cx) => this.back(cx, "down"), null, pending).tooltip("Return below the target pane; the source pane if there is none"))
      .child(this.floatButton(t, "close", "✕", "Close the float", () => this.controller().dismiss({ terminal, overlay })));
  }

  render() {
    const t = theme();
    if (props()?.mode === "float") return this.renderFloatBar(t);
    const p = this.me();
    if (!p) return div();
    const key = nameKey(p);
    const name = customName(key) || paneName(p);
    const pic = icon(p.program, 14, t.muted);
    const st = p.status;
    // 有状态就用状态色，没有（普通程序）就保持原色。
    const nameTone = st ? stateColor(t, st) : t.foreground;
    const pane = p.pane;
    const bottom = paneFrame(layout())?.header?.position === "bottom";
    return h_flex()
      .id(`pane-head-${pane}`)
      .size_full()
      .px(10)
      .gap(8)
      .items_center()
      .bg(t.background)
      .when(bottom, (el) => el.border_t(1))
      .when(!bottom, (el) => el.border_b(1))
      .border_color(t.border)
      .text_size(12)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (this.editing && e.key === "escape") {
          cx.stop_propagation();
          this.cancelName(cx);
        }
      })
      .on_mouse_move((e, cx) => {
        // 头部宽度就是 pane 宽度：窄了才把按钮折叠起来。
        const w = e.bounds?.width ?? 0;
        if (w && Math.abs(w - this.width) > 0.5) {
          this.width = w;
          cx.notify();
        }
      })
      .on_click(() => {
        // 记录用户最后点击的主布局 pane，悬浮窗的方向按钮以它为落点。
        this.controller().recordTarget(p.tab, pane);
        run("pane.focus", { pane });
      })
      .when(Boolean(pic), (el) => el.child(pic))
      .when(this.editing, (el) => el.child(div()
        .id(`ph-n-${pane}`)
        .w(180)
        .flex_none()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(Input.new(this.input)
          .h(20)
          .px(4)
          .rounded(4)
          .border(1)
          .border_color(t.accent)
          .bg(t.background)
          .text_size(12)
          .text_color(t.foreground))))
      .when(!this.editing, (el) => el.child(div()
        .id(`ph-n-${pane}`)
        .flex_none()
        .truncate()
        .max_w(260)
        .font_medium()
        .text_color(nameTone)
        .cursor_text()
        .tooltip("Click to rename")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.beginName(p, cx);
        })
        .child(name)))
      .child(div().flex_1().truncate().text_color(t.muted).child(folder(p.cwd)))
      .when(st === "working", (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(stateColor(t, "working")).spin(900)))
      .when(st === "blocked", (el) => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(stateColor(t, "blocked") + "26").text_size(10.5).font_semibold().text_color(stateColor(t, "blocked")).child("Needs you")))
      .when(st === "done", (el) => el.child(div().size(7).flex_none().rounded(4).bg(stateColor(t, "done"))))
      .when(this.hovered || this.menu, (el) => el
        .when(this.narrow(), (el2) => el2.child(this.more(t, pane, p)))
        .when(!this.narrow(), (el2) => el2
          .when(Boolean(p.terminal), (el3) => el3.child(this.button(t, `ph-f-${pane}`, "float", "Float pane", (cx) => this.float(p, cx))))
          .child(this.button(t, `ph-r-${pane}`, "split-right", "Split right", () => run("pane.split", { direction: "right", pane })))
          .child(this.button(t, `ph-d-${pane}`, "split-down", "Split down", () => run("pane.split", { direction: "down", pane })))
          .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", p.zoomed ? "Unzoom pane" : "Zoom pane", () => run("pane.zoom", { pane })))
          .child(this.button(t, `ph-x-${pane}`, "close", "Close pane", () => run("pane.close", { pane })))));
  }
}
