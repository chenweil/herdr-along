import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, run } from "herdr";

function items() {
  const target = props()?.target ?? {};
  // 动作菜单（如侧栏顶部的 "⋯" 或未安装引导）：支持执行 run、复制一段文本 copy，或仅关闭弹窗。
  if (Array.isArray(target.actions)) {
    return target.actions.filter((a) => a?.label).map((a) => ({
      label: a.label,
      accessibilityLabel: a.accessibilityLabel ?? a.label,
      icon: a.icon ?? (typeof a.copy === "string" ? "mods/along-menu/copy.svg" : null),
      run: a.run,
      copy: typeof a.copy === "string" ? a.copy : null,
    }));
  }
  const rows = [
    ["Copy Path", target.path],
    ["Copy Relative Path", target.relative],
    ["Copy Name", target.name],
  ];
  return rows
    .filter((it, i, all) => it[1] && all.findIndex((other) => other[1] === it[1]) === i)
    .map(([label, value]) => ({ label, accessibilityLabel: label, icon: "mods/along-menu/copy.svg", value }));
}

export default class CopyMenu extends View {
  init(_props, cx) {
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  choose(i, cx) {
    const item = items()[i];
    if (!item) return;
    closeOverlay(props()?.overlay);
    if (item.run) run(item.run.name, item.run.args ?? {});
    else if (typeof item.copy === "string") cx.write_to_clipboard(item.copy);
    else if (item.value) cx.write_to_clipboard(item.value);
  }

  render(cx) {
    const t = theme(), target = props()?.target ?? {}, list = items();
    const header = target.title || target.message
      ? v_flex()
          .px(8)
          .pt(6)
          .pb(8)
          .gap(4)
          .when(Boolean(target.title), (el) =>
            el.child(div().font_semibold().text_size(13).text_color(t.foreground).child(target.title))
          )
          .when(Boolean(target.message), (el) =>
            el.child(div().text_size(12).text_color(t.muted).child(target.message))
          )
      : null;
    return v_flex()
      .id("along-menu")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .on_key_down((e, cx) => {
        if (!list.length) return;
        if (e.key === "down") this.at = (this.at + 1) % list.length;
        else if (e.key === "up") this.at = (this.at + list.length - 1) % list.length;
        else if (e.key === "enter") this.choose(this.at, cx);
        else if (e.key === "escape") closeOverlay(props()?.overlay);
        else return;
        cx.notify();
      })
      .when(Boolean(header), (el) => el.child(header))
      .children(list.map((item, i) =>
        h_flex()
          .id(`along-menu-${i}`)
          .h(31)
          .px(8)
          .gap(9)
          .rounded(7)
          .items_center()
          .role("button")
          .accessibility_label(item.accessibilityLabel)
          .text_color(t.foreground)
          .when(i === this.at, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.choose(i, cx))
          // 无图标的行也保留 14px 占位，保证同一弹窗内文字左缘对齐。
          .child(item.icon ? svg(item.icon).size(14).flex_none().text_color(t.muted) : div().size(14).flex_none())
          .child(div().flex_1().child(item.label))
      ));
  }
}
