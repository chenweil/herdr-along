// Along's fork of the shipped workspace-chrome: the brand row gains a Settings
// button to the left of the search button (with the update-ready dot). The
// footer branch is gone — Along's Add machine lives in the tab bar, next to
// Machines. Everything else matches the shipped mod.

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, window, shared, setShared, updates, layout, layoutOptions, settings, props, openOverlay, closeOverlay, notify, exec, readTextFile, appHome, checking } from "herdr";
import { HFLOW_GUIDED_KEY, HFLOW_RECHECK_MS, evaluateHflowGuide, shouldScheduleRecheck, probeHflowReady, installHflow, readHflowConfig, buildGuideTarget } from "./hflow-guide.js";

const UNSET = Symbol("unset");

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

function hflowHost() {
  return { exec, readTextFile, appHome, platform: window()?.platform };
}

// `hflow` is a 1px background refresh slot (never a visible sidebar board);
// `hflow-progress` starts hidden so Settings can enable hflow before its mods exist.
// Revealing the stack child leaves Files / Changes and the panel itself alone.
function showHflow() {
  const root = layout();
  for (const id of ["hflow", "hflow-progress"]) {
    if (find(root, id)?.hidden) run("layout.show", { id });
  }
  const slot = find(root, "hflow");
  if (slot && slot.size?.px !== 1) run("layout.resize", { id: "hflow", px: 1 });
}

export default class AlongChrome extends View {
  init() {
    // 只保留会被读取的实例状态：上次见到的开关值、异步探测序号、未就绪复检任务。
    this.lastSwitch = UNSET;
    this.probeSeq = 0;
    this.recheckTask = null;
  }

  close() {
    this.probeSeq++;
    this.stopRecheck();
  }

  stopRecheck() {
    if (!this.recheckTask) return;
    this.recheckTask.cancel();
    this.recheckTask = null;
  }

  scheduleRecheck(cx) {
    this.stopRecheck();
    // 未就绪时每 60s 低频复检一次；就绪或关掉开关后立刻停止，不留常驻定时器。
    this.recheckTask = cx.timer.after(HFLOW_RECHECK_MS, (timerCx) => {
      this.recheckTask = null;
      if (checking()) return;
      const switchValue = layoutOptions()?.hflow;
      const { enabled } = evaluateHflowGuide({ switchValue, ready: null, guided: false });
      if (!enabled || switchValue !== true) return;
      if (window()?.visible === false) {
        this.scheduleRecheck(timerCx);
        return;
      }
      this.probeHflow(timerCx);
    });
  }

  syncHflowGuide(switchValue, cx) {
    // 第一道闸门：herdr-app check 会真跑 exec，必须跳过。
    if (checking()) return;
    // 第二道闸门：边沿比较挡住常规重绘，只在首次渲染或开关值变化时进入。
    if (switchValue === this.lastSwitch) return;
    const turnedOn = this.lastSwitch === false && switchValue === true;
    this.lastSwitch = switchValue;
    // A deliberate off → on is a new request, even after Cancel or a config edit.
    if (turnedOn && shared(HFLOW_GUIDED_KEY)) setShared(HFLOW_GUIDED_KEY, false);
    const { enabled } = evaluateHflowGuide({ switchValue, ready: null, guided: false });
    if (!enabled || switchValue !== true) {
      this.probeSeq++;
      this.stopRecheck();
      return;
    }
    this.stopRecheck();
    this.probeHflow(cx);
  }

  probeHflow(cx) {
    const seq = ++this.probeSeq;
    const host = hflowHost();
    cx.spawn(async (spawnCx) => {
      const ready = await probeHflowReady(host);
      if (seq !== this.probeSeq) return;
      const currentSwitch = layoutOptions()?.hflow;
      const guided = Boolean(shared(HFLOW_GUIDED_KEY));
      const decision = evaluateHflowGuide({ switchValue: currentSwitch, ready, guided });
      if (!decision.enabled || currentSwitch !== true) {
        this.stopRecheck();
        return;
      }
      if (ready) {
        showHflow();
        this.stopRecheck();
        if (decision.clearGuided) setShared(HFLOW_GUIDED_KEY, false);
        return;
      }
      if (decision.showGuide) {
        const { sourceDir, installCommand } = await readHflowConfig(host);
        if (seq !== this.probeSeq || layoutOptions()?.hflow !== true) return;
        // 再次核对持久化标志，避免重复弹框；状态单一事实源留在 shared()。
        if (!shared(HFLOW_GUIDED_KEY)) {
          setShared(HFLOW_GUIDED_KEY, true);
          openOverlay(sourceDir ? {
            mod: "along-chrome", kind: "dialog", width: 440, height: 268,
            props: { mode: "hflow-setup", sourceDir },
          } : {
            mod: "along-menu",
            kind: "dialog",
            width: 360,
            height: installCommand ? 156 : 124,
            props: { target: buildGuideTarget(installCommand) },
          });
        }
      }
      if (shouldScheduleRecheck({ switchValue: currentSwitch, ready })) {
        this.scheduleRecheck(spawnCx);
      }
    });
  }

  install(cx) {
    if (this.installing || checking() || layoutOptions()?.hflow !== true) return;
    const { sourceDir, overlay } = props();
    this.installing = true;
    this.installError = null;
    cx.notify();
    cx.spawn(async cx => {
      try {
        await installHflow(hflowHost(), sourceDir, () => layoutOptions()?.hflow === true);
      } catch (error) {
        this.installing = false;
        this.installError = error.message || String(error);
        cx.notify();
        return;
      }
      if (layoutOptions()?.hflow === true) showHflow();
      setShared(HFLOW_GUIDED_KEY, false);
      notify({ title: "hflow installed", level: "success" });
      closeOverlay(overlay);
    });
  }

  renderSetup() {
    const t = theme();
    const { sourceDir, overlay } = props();
    const action = (id, label, primary, click) =>
      h_flex().id(id).h(32).px(14).rounded(7).items_center().role("button").accessibility_label(label)
        .bg(primary ? t.solid : t.raised).text_color(primary ? t.solid_foreground : t.foreground)
        .when(!this.installing, el => el.cursor_pointer().hover(s => s.opacity(0.88)).on_click(click))
        .child(label);
    return v_flex().id("hflow-setup").size_full().p(18).gap(12).rounded(10)
      .bg(t.popover).text_color(t.foreground).text_size(13)
      .child(div().font_semibold().text_size(16).child("Set up hflow"))
      .child(v_flex().id("hflow-details").flex_1().min_h(0).overflow_y_scrollbar().gap(8)
        .child(div().child("Run scripts/hflow install from this local checkout? This installs or replaces the CLI, agent skill and both Herdr panels."))
        .child(div().text_color(t.muted).child(sourceDir))
        .child(div().text_color(t.muted).child("Requires Python 3.11+ and herdr-flow 0.22.1+ (reinstall both panels after upgrading; update Along with sh along/install.sh --update if older than 0.4.36)."))
        .when(Boolean(this.installError), el => el.child(div().text_color(t.ansi1).child(this.installError))))
      .child(h_flex().justify_end().gap(8)
        .when(!this.installing, el => el.child(action("cancel", "Cancel", false, () => closeOverlay(overlay))))
        .child(action("install", this.installing ? "Installing…" : this.installError ? "Retry" : "Install",
          true, (_event, cx) => this.install(cx))));
  }

  // label 是画出来的东西（图标或「⋯」），name 是读屏软件念的名字。
  button(id, label, name, action) {
    const t = theme();
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).role("button").accessibility_label(name).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
  }
  render(cx) {
    if (props()?.mode === "hflow-setup") return this.renderSetup();
    // layoutOptions() 是响应式读接口，没有独立变更回调；spec 明确在首次渲染与开关值变化时触发探测。
    // 副作用由两道闸门守住：checking() 跳过检查期，lastSwitch 边沿比较挡住常规重绘。
    this.syncHflowGuide(layoutOptions()?.hflow, cx);
    const t = theme();
    const root = layout();
    const collapsed = narrow();
    const width = find(root, "sidebar")?.size?.px ?? Infinity;
    const w = window();
    // macOS draws its window buttons over the layout. Layout px shrink with zoom
    // while the buttons don't, so pad in window px and convert back — a fixed
    // 76 overlaps the green button below zoom 1.
    const pad = collapsed ? 6
      : w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
        ? Math.max(14, (root.traffic_lights[0] + 64) / settings().zoom)
        : 14;
    // The row is [brand][controls] with a 4px gap and 10px right padding. Fold
    // the three buttons into "⋯" as soon as they'd squeeze the name away, then
    // drop the name, then the icon, as the sidebar narrows.
    const GAP = 4, BTN = 26, PR = 10, NAME = 72, ICON = 20;
    const three = BTN * 3 + GAP * 3, one = BTN + GAP;
    const inner = width - pad - PR;
    const tight = !collapsed && inner - three < NAME;
    const room = inner - (tight ? one : three);
    const showText = !collapsed && room >= NAME;
    const showIcon = !collapsed && room >= ICON;
    const ready = div().size(6).rounded_full().bg(t.accent);
    const settingsButton = div().id("settings").relative().size(26).flex_none().flex().items_center().justify_center().rounded(6).role("button").accessibility_label("Settings").text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => run("app.settings"))
      .child(svg("mods/workspace-chrome/settings.svg").size(15))
      .when(Boolean(updates().app.ready), el => el.child(ready.absolute().top(5).right(6)));
    // 窄时把三个按钮收起来，留一个 "⋯"：菜单项和按钮一一对应。
    const to = window()?.platform === "macos" ? 76 : 44;
    const more = this.button("bar-more", div().text_size(15).child("⋯"), "More actions", () => {
      setShared("sidebar.width", width);
      openOverlay({
        mod: "along-menu",
        kind: "popup",
        width: 220,
        height: 120,
        props: { target: { actions: [
          { label: "Settings", icon: "mods/workspace-chrome/settings.svg", run: { name: "app.settings" } },
          { label: "Search", icon: "mods/workspace-chrome/search.svg", run: { name: "mod.open", args: { name: "picker" } } },
          { label: "Hide sidebar", icon: "mods/workspace-chrome/sidebar.svg", run: { name: "layout.resize", args: { id: "sidebar", px: to } } },
        ] } },
      });
    });
    return h_flex().size_full().bg(t.chrome).pl(pad).pr(PR).gap(GAP).items_center().text_size(13.5)
      .when(showIcon, el => el.child(h_flex().flex_1().min_w(0).gap(8).items_center()
        .child(image("frame/welcome/herdr.png").size(20).rounded(5))
        .when(showText, el => el.child(div().font_semibold().truncate().text_color(t.foreground).child("Herdr")))))
      .when(!collapsed && !tight, el => el.child(settingsButton))
      .when(!collapsed && !tight, el => el.child(this.button("search", svg("mods/workspace-chrome/search.svg").size(15), "Search", () => run("mod.open", { name: "picker" }))))
      .when(tight, el => el.child(more))
      // On the macOS rail the traffic lights fill the row; the agents list's » unfolds it.
      .when(!tight && !(collapsed && window()?.platform === "macos"), el => el.child(this.button("sidebar-toggle", svg("mods/workspace-chrome/sidebar.svg").size(15), collapsed ? "Show sidebar" : "Hide sidebar", toggleSidebar)));
  }
}
