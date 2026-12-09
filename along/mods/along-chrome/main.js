// Along's fork of the shipped workspace-chrome: the brand row gains a Settings
// button to the left of the search button (with the update-ready dot). The
// footer branch is gone — Along's Add machine lives in the tab bar, next to
// Machines. Everything else matches the shipped mod.

import { View, div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, window, shared, setShared, updates, layout, settings, openOverlay } from "herdr";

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

export default class AlongChrome extends View {
  // label 是画出来的东西（图标或「⋯」），name 是读屏软件念的名字。
  button(id, label, name, action) {
    const t = theme();
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).role("button").accessibility_label(name).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
  }
  render() {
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
