// What a tab shows. A tab someone named keeps its name; an unnamed tab (its
// position, "1", "2", ...) borrows the name its agent carries in the Spaces
// list — custom rename, then the live agent title, then the terminal's own
// name, then the program. The tab itself is never renamed, so the label
// follows the agent and the stored tab name stays the position.

// Drop what an agent puts before its title: a status glyph or spinner and the
// separator after it, and Codex's blinking "[ ! ] " / "[ . ] " mark.
export const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// The pane that speaks for a tab: its first agent, else its focused terminal,
// else its first terminal.
export function leadPane(tabId, all) {
  const own = (all ?? []).filter((p) => p.tab === tabId && p.terminal);
  return own.find((p) => p.program?.agent) ?? own.find((p) => p.focused) ?? own[0] ?? null;
}

export function tabTitle(tab, lead, { custom, agent, terminal } = {}) {
  if (tab.named) return tab.name;
  const mine = (custom ?? "").trim();
  if (mine) return mine;
  if (terminal?.parent) {
    const sub = (terminal.name ?? "").trim() || terminal.template;
    if (sub) return sub;
  } else if (agent) {
    const live = clean(agent.title);
    if (live) return live;
  }
  const term = clean(terminal?.name) || terminal?.template;
  if (term) return term;
  if (/^tb\d+$/.test(tab.name)) return lead?.program?.name ?? "Terminal";
  return tab.name;
}
