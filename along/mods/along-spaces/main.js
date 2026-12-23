// Workspace spaces: stable colored avatars, worktrees under their checkout,
// grouped by machine when more than one is known. After a space's name, the repo
// its first terminal is in now, only where unusual: branch, ahead/behind.
// Each space carries its own agents under its row: program icon, name, machine
// when remote, and a state mark; a worktree's agents sit one level past its
// branch icon. Agents of no listed space (a machine away) gather under
// "Elsewhere". Click to switch, right-click for its menu, drag to reorder.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, InputState, Input } from "gpui-base";
import { spaces, machines, agents, terminals, focused, panes, run, openOverlay, exec, hc, theme, shared, setShared, setAgentOrder, watchFolder, window, layout, knownAgents, notify } from "herdr";
import { createParkedOpener } from "./keep.js";
import { TREE, levelX, railOffset, stubWidth, subRailX, strokeLeft, stubSpan, subRailLeft } from "./tree.js";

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

function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}
const RAIL_CELL = 32;
// A space's name and its git tail never shrink below this, so a short one ("api")
// stays readable instead of turning into an ellipsis next to a long branch.
const SIDE_MIN = 48;
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
// 树线只有一种：TREE.line（2px）的 border 色，横平竖直，没有圆角。画在拥有它
// 的行（或包着子级的容器）里；height 省略时从 top 一直通到容器底部。
function treeLine(t, { left, top = 0, width = TREE.line, height = null }) {
  return div().absolute().left(left).top(top).w(width)
    .when(height === null, (el) => el.bottom(0))
    .when(height !== null, (el) => el.h(height))
    .bg(t.border);
}
const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

// What a stored color name looks like on an avatar (the same in every mod
// that draws space avatars): one strong color per hue, light and dark alike.
// These are the space's own identity, so they stay put when the theme changes
// — but they must not be the same value as a state colour: an orange avatar,
// an orange "needs you" badge and an orange blocked agent all sit on one
// space row, and one colour for all three says nothing. ansi3 and ansi2 used
// to be exactly the blocked and done colours; they are ochre and olive now,
// the nearest state colour 49 and 78 away in RGB.
const MARK = { ansi6: "#22a99a", ansi3: "#c08a2e", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#6f9e2f", ansi1: "#d9649a" };
// 头像里的字母用深墨:白字压在这些饱和色上只有 2.8:1,深墨是 5.3 到 6.1:1。
const MARK_INK = "#15181d";

// 状态色是红绿灯三色：工作中绿、需要人橙、完成绿、空闲灰、报错红。
// 深色主题用饱和原色；浅色主题（白底）用同色相的深墨——亮色在白底上只有 1.7:1。
// 数字不是随手挑的：agent 的名字就用状态色写，所以每套色都得在两种底上
// （面板底 chrome、抬起的行底 raised）过 AA 的 4.5:1。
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

// Agents sort urgent-first inside their space; pinned ones always first.
const RANK = { error: 5, blocked: 4, done: 3, working: 2, idle: 1 };
// An agent that reports no status (no OSC 7501) counts as idle: it is running,
// only its state is unknown. One shared rank keeps the list and the rail's
// mini marks in step.
const stateRank = (status) => (status == null ? RANK.idle : RANK[status] ?? 0);
// 需要人:agent 报了 blocked 或 error。sidebar 的承诺就是一眼看出谁在等你。
const needsYou = (status) => status === "blocked" || status === "error";
// A sub-agent without a pane isn't in agents(): its raw word, error kept as
// error so it reads red. It's never done: it reports to its parent, and the
// parent's done is the news.
const kidStatus = (k, listed) => {
  const s = listed.get(k.address) ?? k.status;
  return s === "done" ? "idle" : s;
};
// Drop what an agent puts before its title: a status glyph or spinner and the
// separator after it ("✦  Working"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// Custom names live in shared state (see along-pane): keyed by terminal
// address, so a renamed pane header and its agent row read the same name.
const NAMES = "along.names";
function nameMap() {
  const raw = shared(NAMES);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}
function customName(address) {
  return address ? (nameMap()[`t:${address}`] ?? "") : "";
}
function saveName(address, text) {
  if (!address) return;
  const all = nameMap();
  const cleanText = (text ?? "").trim();
  if (cleanText) all[`t:${address}`] = cleanText; else delete all[`t:${address}`];
  setShared(NAMES, all);
}

// A space speaks up only when something in it needs you.
export function glyph(status) {
  return status === "blocked" || status === "done" || status === "error" ? "●" : "·";
}

export function tone(t, status) {
  return stateColor(t, status);
}

export default class Spaces extends View {
  init(_props, cx) {
    this.git = {}; // where() -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // where() -> when it was last looked at
    this.unsure = new Set(); // where()s git couldn't answer for (a machine away)
    this.pending = new Set(); // where()s to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its where() at the last look
    this.watching = new Map(); // local repos' pending folder watches
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    // Sub-agent trees fold per parent agent, like the agents list did.
    this.agentFolded = new Set();
    this.bySpace = new Map(); // space id -> its top-level agents, sorted urgent-first
    this.orphans = []; // agents of spaces not in the list (a machine away)
    this.listed = new Map(); // agent address -> its raw status, for kidStatus
    this.shownAgent = null; // the focused agent's address, highlighted in its space
    this.scroll = ScrollHandle.new(); // the list's position: the active space is brought into view through it
    this.activeAt = -1; // the active space's place among the list's children (headers and rows), -1 when not drawn
    this.machines = [];
    // Right-clicking an agent row edits its name in place. Each edit gets its
    // own input state, so a blur from the row being replaced can't commit the
    // row that just took its place.
    this.handle = cx.focus_handle();
    this.renaming = null; // { address, input } while a row's name is edited
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    try { this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]")); } catch { this.folded = new Set(); }
    // 每个 space 的 agent 行折叠状态，跨重启记住。
    try { this.spaceFolded = new Set(JSON.parse(localStorage.getItem("spaces.folded") ?? "[]")); } catch { this.spaceFolded = new Set(); }
    // Where each agent sat while it was live: a parked one (a float, "Send
    // back") has no pane, so agents() drops it and this is the only home left.
    try { this.homes = JSON.parse(localStorage.getItem("agent.homes") ?? "{}"); } catch { this.homes = {}; }
    if (!this.homes || typeof this.homes !== "object" || Array.isArray(this.homes)) this.homes = {};
    // The programs the app can start as agents (programs.json's `run` entries).
    // `program.agent` marks a terminal an agent started; a CLI added to
    // programs.json by hand is only known here, so a pane running one still
    // gets a row.
    this.agentPrograms = new Set();
    this.loadAgentPrograms(cx);
    this.refreshMachines(cx);
    cx.timer.every(15000, cx => { if (window()?.visible) this.refreshMachines(cx); });
    // The table can change while the window is open (a new agent CLI added by
    // hand), so the list is read again now and then. The app answers from a
    // minute-long cache, so this rarely costs a shell.
    cx.timer.every(45000, cx => { if (window()?.visible) this.loadAgentPrograms(cx); });
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, (cx) => { if (window()?.visible) this.checkNew(cx); });
  }

  loadAgentPrograms(cx) {
    cx.spawn(async (cx) => {
      try {
        const list = await knownAgents();
        this.agentPrograms = new Set(list.map((a) => a.key));
        cx.notify();
      } catch {}
    });
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const ps = panes();
    const due = this.due(now, sp, ps);
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now)) cx.notify();
    // Rows under spaces follow agents and terminals, but nothing above re-rendered
    // when one started, ended, moved space or changed status: the list sat stale
    // (five shown four) until some other event notified. Render reads agents()
    // fresh, so only the trigger was missing. A signature catches each: address,
    // status/state, where it sits (its own space, or the tab its pane is in),
    // and how it sorts and reads (pinned, focused, seq).
    const tabSpace = new Map(sp.flatMap((s) => (s.tabs ?? []).map((tb) => [tb.id, s.id])));
    const seatOf = new Map(ps.filter((p) => p.terminal).map((p) => [p.terminal, tabSpace.get(p.tab) ?? ""]));
    const sig = [...agents(), ...terminals()]
      .map((a) => [a.address, a.status ?? a.state ?? "", seatOf.get(a.address) ?? a.space ?? a.parent ?? "", a.pinned, a.focused, a.seq])
      .sort().join("|");
    if (sig !== this.agentSig) { this.agentSig = sig; cx.notify(); }
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps) {
    // Moved there: what it knew of that place may be old.
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window()?.active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try { const r = await hc(["machine", "ls", "--json"]); if (r.code === 0) this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary); } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""), repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repo.endsWith("/.git") ? base(repo.slice(0, -5)) : base(repo).replace(/\.git$/, "");
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: repo !== `${top}/.git` };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  // The agent's icon from the app's program table: a one-color glyph or a picture.
  agentIcon(p, size, color) {
    if (!p?.icon) return null;
    return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
  }

  // A small state mark: spinner while working, a red ! when blocked, a dot when
  // done, an open ring when idle. Compact, so it fits under a space's row.
  // 小状态标：工作中转圈、报错红点、需要人橙 `!`、完成绿点、空闲灰环。均按状态色。
  agentStatus(t, a) {
    const c = stateColor(t, a.status);
    // 所有标记都放进同一个 14px 的槽里居中：转圈 12px、圆环/圆点 7px、! 14px，
    // 中心都落在槽心，右边一列才会对着同一条竖线。
    const slot = (mark) => h_flex().size(TREE.status).flex_none().items_center().justify_center().child(mark);
    // No status: an agent program that doesn't report (no OSC 7501).
    if (a.status == null) return slot(div().size(7).flex_none().rounded(4).bg(c + "cc"));
    if (a.status === "working") return slot(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(c).spin(900));
    if (a.status === "blocked") return slot(div().size(14).flex_none().rounded(4).bg(c + "26").text_size(10.5).font_bold().text_color(c).flex().items_center().justify_center().child("!"));
    if (a.status === "done") return slot(div().size(7).flex_none().rounded(4).bg(c));
    if (a.status === "error") return slot(div().size(7).flex_none().rounded(4).bg(c));
    return slot(div().size(7).flex_none().rounded(4).border(1.5).border_color(c));
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it.
  subTree(all, addr, lead = []) {
    const kids = all.filter((k) => k.parent === addr && k.state === "live");
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.subTree(all, k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  // 子 agent 行：缩进和上一级共用同一套格子（TREE），树线 1px 直角，
  // 与 agentRow 的行高、圆角、字号、图标槽、右留白完全一致。
  subRow(t, s, level) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const pic = this.agentIcon(k.program, TREE.icon, t.muted);
    const on = this.shownAgent === k.address;
    const rowH = TREE.rowH;
    const depth = level + s.lines.length;
    const drop = (rowH - TREE.iconBox) / 2;
    return h_flex()
      .relative()
      .id(`ag-sub-${k.address}`)
      .ml(levelX(depth) - TREE.pad)
      .pr(TREE.pad)
      .h(rowH)
      .flex_none()
      .gap(TREE.gap)
      .items_center()
      .rounded(TREE.radius)
      .text_size(TREE.text)
      .when(on, (el) => el.bg(t.raised))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => (this.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : run("terminal.peek", { terminal: k.address })))
      .children(s.lines.flatMap((l, j) => {
        if (!l) return [];
        const x = subRailLeft(s.lines.length, j);
        const out = [treeLine(t, { left: x, top: -drop, height: l === "└" ? rowH / 2 + drop + TREE.line / 2 : null })];
        if (l === "└" || l === "├") out.push(treeLine(t, { left: x + TREE.line, top: rowH / 2 - TREE.line / 2, width: stubSpan - TREE.line, height: TREE.line }));
        return out;
      }))
      .child(h_flex().size(TREE.iconBox).flex_none().items_center().justify_center().when(Boolean(pic), el => el.child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_color(stateColor(t, st)).child(k.name || k.template || k.program?.name || k.address.split("/").pop()))
      .child(this.agentStatus(t, { status: st }));
  }

  // One agent under its space's row. `tree`: the space is a worktree, whose row
  // sits one level deeper past its branch icon; a main checkout's agents sit at
  // level 1, a worktree's at level 2. `last` is null for rows with no tree line
  // (Needs you, Elsewhere): no connector, just the row.
  agentRow(t, a, tree, name, last = null, key = "ag") {
    const pic = this.agentIcon(a.program, TREE.icon, t.muted);
    const on = this.shownAgent === a.address || Boolean(a.focused);
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    const subs = a.kids?.length ?? 0;
    const rowH = TREE.rowH;
    return h_flex()
      .relative()
      .id(`${key}-${a.address}`)
      .ml(levelX(tree ? 2 : 1) - TREE.pad)
      .pr(TREE.pad)
      .h(rowH)
      .flex_none()
      .rounded(TREE.radius)
      .items_center()
      .gap(TREE.gap)
      .text_size(TREE.text)
      // 与子级同一套树线：竖线沿上一级图标中心垂下，最后一行在行中收口，
      // 横线在行中接到图标槽左缘（1px、border 色、直角）。
      .when(last !== null, el => el.child(treeLine(t, { left: strokeLeft, height: last ? rowH / 2 + TREE.line / 2 : null })))
      .when(last !== null, el => el.child(treeLine(t, { left: strokeLeft + TREE.line, top: rowH / 2 - TREE.line / 2, width: stubSpan - TREE.line, height: TREE.line })))
      .role("list_box_option")
      .aria_selected(on)
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => (a.parked ? this.openParked(a, cx) : run("pane.focus", { pane: a.pane })))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.beginRename(a, cx);
      })
      .child(div().id(`${key}-fold-${a.address}`).size(TREE.iconBox).flex_none().flex().items_center().justify_center()
        .when(subs > 0, el => el.role("button").accessibility_label(this.agentFolded.has(a.address) ? "Expand sub-agents" : "Collapse sub-agents"))
        .when(subs > 0, el => el.on_click((_e, cx) => {
          cx.stop_propagation();
          this.agentFolded.has(a.address) ? this.agentFolded.delete(a.address) : this.agentFolded.add(a.address);
          cx.notify();
        }))
        .when(Boolean(pic), el => el.child(pic)))
      .when(this.renaming?.address === a.address, el => el.child(div()
        .flex_1()
        .min_w(0)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(Input.new(this.renaming.input)
          .h(20)
          .px(4)
          .rounded(4)
          .border(1)
          .border_color(t.accent)
          .bg(t.background)
          .text_size(12)
          .text_color(t.foreground))))
      .when(this.renaming?.address !== a.address, el => el.child(div().flex_1().min_w(0).truncate().text_color(stateColor(t, a.status)).tooltip("Right-click to rename").child(name ?? a.rowName)))
      .when(Boolean(machine), el => el.child(div().flex_none().text_size(10).text_color(t.muted).child(machine)))
      .when(Boolean(a.parked), el => el.child(div().flex_none().text_size(11).text_color(t.muted).tooltip("Floated · click to bring it back").child("⤢")))
      .when(subs > 0 && this.agentFolded.has(a.address), el => el.child(div().flex_none().text_size(10.5).text_color(t.muted).child(String(subs))))
      .child(this.agentStatus(t, a));
  }

  // space 行与它的第一个 agent 行之间的空隙：竖线从 space 图标槽底边垂到
  // 第一个 agent 行，和 agentRow 里那段竖线接成一条。
  agentGap(tree, t) {
    return div()
      .h(4)
      .flex_none()
      .relative()
      .ml(levelX(tree ? 2 : 1) - TREE.pad)
      .child(treeLine(t, { left: strokeLeft, top: -(TREE.spaceH - TREE.iconBox) / 2 }));
  }

  // The rows under one space's row: each agent, then its live sub-agents unless
  // folded. A space folded by its chevron shows none of them.
  agentRows(w, tree, t) {
    if (this.spaceFolded.has(w.id)) return [];
    const list = this.bySpace.get(w.id);
    if (!list?.length) return [];
    const level = tree ? 2 : 1;
    const rows = [];
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const last = i === list.length - 1;
      const kids = this.agentFolded.has(a.address) ? [] : (a.kids ?? []);
      rows.push(v_flex()
        .relative()
        .flex_none()
        // 这一支还有下一个 agent 时，上一级的竖线要穿过它的子 agent 行继续向下。
        .when(kids.length > 0 && !last, el => el.child(treeLine(t, {
          left: levelX(level) - TREE.pad + strokeLeft,
          top: TREE.rowH,
        })))
        .children([
          this.agentRow(t, a, tree, undefined, last),
          ...kids.map((s) => this.subRow(t, s, level)),
        ]));
    }
    return rows;
  }

  beginRename(a, cx) {
    const input = InputState.new({ value: customName(a.address) || a.rowName || "", placeholder: "Agent name" });
    this.renaming = { address: a.address, input };
    input.on("submit", (_e, cx) => this.commitRename(cx));
    input.on("blur", (_e, cx) => { if (this.renaming?.input === input) this.commitRename(cx); });
    cx.notify();
    input.focus();
  }

  commitRename(cx) {
    const r = this.renaming;
    if (!r) return;
    saveName(r.address, r.input.value());
    this.renaming = null;
    cx.notify();
  }

  cancelRename(cx) {
    this.renaming = null;
    cx.notify();
  }

  openParked(a, cx) {
    this.parked ??= createParkedOpener({ spaces, panes, terminals, machines, focused, run, notify });
    cx.spawn((task) => this.parked.open(a, (ms) => task.sleep(ms)));
  }

  menu(w) {
    // A popup is as tall as its items; height is only the most.
    openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: w.id } } });
  }

  orderingDue(now) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => machines().some(m => m.name === name && m.layout === "ready"));
  }

  // Spaces in order, each worktree space moved under its main checkout's.
  ordered() {
    const sp = spaces(), ps = panes();
    const ready = (w) => this.shown.has(w.id) || where(w, ps) in this.git || Date.now() - (this.born[w.id] ??= Date.now()) > 1500;
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const list = sp.map((w, i) => ({ w, i, g: this.git[where(w, ps)] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: null });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      const kids = list.filter((k) => nested(k) && k.g.repo === r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, machines()]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (this.ordering?.key !== key || this.orderingDue(Date.now())) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return out.filter(r => this.shown.has(r.w.id));
  }

  // The rows, under a header per machine once one isn't this computer.
  // 需要人的 agent 汇总在列表最上面:每行带它所属 space 的名字。
  needsYouRows(t, collapsed) {
    if (collapsed || !this.urgent?.length) return [];
    const c = stateColor(t, "blocked");
    const head = h_flex().id("agents-needs-you").px(8).pt(8).h(26).flex_none().gap(6).items_center()
      .child(div().text_size(11).font_semibold().text_color(c).child("Needs you"))
      .child(div().px(5).rounded(4).bg(c + "26").text_size(10).font_semibold().text_color(c).child(String(this.urgent.length)));
    // 置顶行和 space 树里的同名行是两个元素：element id 要用不同的前缀，
    // 否则同一个 agent 的置顶行与原地行会共用 identity，原地行的点击不生效。
    return [head, ...this.urgent.map((u) => this.agentRow(t, u.agent, false, `${u.space ? `${u.space} · ` : ""}${u.agent.rowName}`, null, "ag-urgent"))];
  }

  // 这个 space 里在等人的 agent 数(含子 agent)。
  needCount(id) {
    let n = 0;
    for (const a of this.bySpace.get(id) ?? []) {
      if (needsYou(a.status)) n++;
      for (const k of a.kids ?? []) if (needsYou(kidStatus(k.t, this.listed))) n++;
    }
    return n;
  }

  grouped(t, collapsed) {
    const rows = this.ordered();
    const urgent = this.needsYouRows(t, collapsed);
    // Each space's row, then its agents; a worktree row keeps its place after
    // the main checkout's agents and carries its own agents one level deeper.
    const draw = (r) => {
      if (collapsed) return [this.compact(r, t)];
      const kids = this.agentRows(r.w, r.tree, t);
      // space 行的圆角背景块和第一个 agent 行之间留一道缝，否则两块粘在
      // 一起像一块；缝里把树线接上，线不断。
      return kids.length ? [this.row(r, t), this.agentGap(r.tree, t), ...kids] : [this.row(r, t)];
    };
    // Where the active space's row lands among the children this returns: the list scrolls by its direct
    // children, and machine headers, login notes and loading rows count too.
    this.activeAt = -1;
    let before = 0;
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    const loading = m => {
      const layout = machines().find(k => k.name === m)?.layout;
      return layout === "loading" || (!layout && this.machines.some(k => k.name === m && k.state === "connected"))
        || spaces().some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const loadingRow = m => h_flex().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).items_center().when(collapsed, el => el.justify_center()).text_size(12).text_color(t.muted).child(collapsed ? "…" : "Loading…");
    if (!remote.length) {
      if (loading(null) && !rows.length) return [...urgent, loadingRow(null)];
      this.activeAt = rows.findIndex(r => r.w.active);
      if (this.activeAt >= 0) this.activeAt += urgent.length;
      return [...urgent, ...rows.flatMap(draw)];
    }
    const machineNames = [null, ...remote];
    const list = machineNames.flatMap((m) => {
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      const repair = this.reconnecting[m];
      const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const rebuilt = this.rebuilt(machine) || !!repair;
      const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
      const folded = this.folded.has(m);
      const icon = svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`).size(13).flex_none();
      const badge = div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.chrome).bg(connected ? t.ansi2 : t.muted);
      const head = h_flex().id(`machine-${m ?? "local"}`).h(26).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().text_size(11).text_color(t.muted)
        .when(collapsed, el => el.mt(4).w(RAIL_CELL).justify_center().rounded(6).tooltip(login ? `${m} needs a login: run ${login}. Click for Copy.` : m ? `${m} · ${connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ")}` : "This computer"))
        .cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => {
          if (collapsed && login) { run("app.settings", { section: "machines" }); return; }
          folded ? this.folded.delete(m) : this.folded.add(m);
          localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
          cx.notify();
        })
        .when(machine?.keeps_running_after_logout === false, el => el.child(div().id(`machine-logout-${m}`)
          .flex_none().text_color(t.blocked).tooltip("Agents stop when you disconnect. Click for the fix.")
          .role("button").accessibility_label("Agents stop when you disconnect")
          .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }); }).child("⚠")))
        .when(!collapsed, el => el.child(icon))
        .when(collapsed, el => el.child(div().relative().flex_none().child(icon).when(Boolean(m), el => el.child(badge))))
        .when(!collapsed, el => el.child(div().flex_1().truncate().child(m ?? "This computer"))
          .when(!connected && !rebuilt && !login, el => el.child(div().flex_none().child((machine?.state ?? "asleep").replace(/_/g, " "))))
          .when(rebuilt, el => el.child(h_flex().flex_none().gap(3).items_center()
            .child(div().max_w(140).truncate().child(repair?.error || "rebuilt ·"))
            .child(div().id(`machine-connect-${m}`).text_color(repair?.error ? t.blocked : t.muted)
              .hover(s => s.text_color(t.foreground))
              .tooltip(repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.")
              .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(machine, cx); })
              .child(repair?.busy ? "Connecting…" : "Connect"))))
          .when(connected, el => el.child(div().id(`machine-add-${m ?? "local"}`).flex_none().px(4).rounded(4).hover(s => s.bg(t.hover).text_color(t.foreground))
            .role("button").accessibility_label(`New space on ${m ?? "this computer"}`)
            .on_click((_e, cx) => { cx.stop_propagation(); run("space.new", { machine: m ?? "" }); }).child("+")))
          .child(div().size(6).rounded(3).flex_none().bg(connected ? t.ansi2 : t.muted))
          .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none()));
      const empty = h_flex().id(`machine-new-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().rounded(7)
        .text_size(12).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
        .role("button").accessibility_label(`New space on ${m ?? "this computer"}`)
        .on_click(() => run("space.new", { machine: m ?? "" }))
        .when(collapsed, el => el.w(RAIL_CELL).rounded(6).justify_center().tooltip(`New space on ${m ?? "this computer"}`)
          .child(h_flex().size(18).rounded(5).border_1().border_color(t.muted).items_center().justify_center()
            .child(svg("mods/workspace-chrome/plus.svg").size(10))))
        .when(!collapsed, el => el.child(svg("mods/workspace-chrome/plus.svg").size(12)).child("New space there"));
      if (!collapsed && rebuilt) { before += 1; return [head]; }
      const cell = collapsed ? railCell : (el) => el;
      const guidance = !collapsed && login ? [v_flex().px(8).pb(6).gap(3).flex_none()
        .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().min_w(0).truncate().tooltip(login).text_size(11).text_color(t.muted).child(login))
          .child(div().id(`machine-login-copy-${m}`).flex_none().px(5).py(2).rounded(4)
            .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
            .child(this.copiedLogin === login ? "Copied" : "Copy")))] : [];
      const items = [cell(head), ...guidance, ...(folded ? [] : mine.length ? mine.flatMap(draw) : [loading(m) ? loadingRow(m) : cell(empty)])];
      const first = folded ? -1 : mine.findIndex(r => r.w.active);
      if (first >= 0) this.activeAt = before + 1 + guidance.length + first;
      before += items.length;
      return items;
    });
    // Agents of no listed space: a machine away, or a space that closed under
    // them. Gathered at the end, each still named by its space.
    if (!collapsed && this.orphans.length) {
      const head = h_flex().id("agents-elsewhere").px(8).pt(8).h(26).flex_none().items_center().text_size(11).text_color(t.muted).child("Elsewhere");
      list.push(head, ...this.orphans.map(a => this.agentRow(t, a, false, `${a.space_name ? `${a.space_name} · ` : ""}${a.rowName}`)));
    }
    if (this.activeAt >= 0) this.activeAt += urgent.length;
    return [...urgent, ...list];
  }

  // Generic per-space places for row badges: linked tells a worktree apart from
  // its main checkout before badges are placed on it. Published only on change
  // because setShared re-renders every mod.
  publishPlaces(sp, ps) {
    const places = {};
    for (const s of sp) {
      if (!s || s.id == null || s.machine != null) continue;
      const key = where(s, ps);
      const g = key in this.git ? this.git[key] : undefined;
      places[s.id] = {
        linked: g === undefined ? null : Boolean(g?.linked),
        branch: g?.branch ?? null,
        cwd: place(s, ps) ?? null,
      };
    }
    const json = JSON.stringify(places);
    if (json !== this.placesJson) {
      this.placesJson = json;
      setShared("space.places", places);
    }
  }

  // Generic trailing row badge supplied by any mod via shared("space.badges"):
  // { text, tone, tooltip, panel, stack?, container? }. Clicking switches to the
  // row's space and opens the described panel without running row mouse handlers.
  // True when this badge's panel is already on screen for the active space, so
  // clicking the badge again can close it instead of doing nothing.
  badgeOpen(w, b) {
    const active = spaces().find((s) => s && s.active);
    if (!active || active.id !== w.id) return false;
    const root = layout();
    const container = typeof b.container === "string" && b.container ? b.container : "panel";
    const panel = find(root, container);
    if (!panel || panel.hidden) return false;
    const stack = typeof b.stack === "string" && b.stack ? b.stack : "panel-body";
    return find(root, stack)?.active === b.panel;
  }

  openBadge(w, b, cx) {
    cx.stop_propagation();
    if (!b || typeof b.panel !== "string" || !b.panel) return;
    const container = typeof b.container === "string" && b.container ? b.container : "panel";
    if (this.badgeOpen(w, b)) {
      run("layout.hide", { id: container });
      return;
    }
    setShared("space.panelIntent", {
      space: w.id, panel: b.panel,
      stack: typeof b.stack === "string" ? b.stack : null,
      container: typeof b.container === "string" ? b.container : null,
      cwd: place(w, panes()) || null,
      at: Date.now(),
    });
    run("space.select", { id: w.id });
    if (typeof b.stack === "string" && b.stack) run("layout.select", { stack: b.stack, child: b.panel });
    run("layout.show", { id: b.panel });
    if (typeof b.container === "string" && b.container) run("layout.show", { id: b.container });
  }

  rowBadge(w) {
    const badges = shared("space.badges");
    const b = badges && typeof badges === "object" ? badges[w.id] : null;
    return b && typeof b.text === "string" && b.text ? b : null;
  }

  badgeColor(b, t) {
    return b.tone === "healthy" ? t.ansi2
      : b.tone === "needs_human" ? t.blocked
        : b.tone === "degraded" ? t.ansi3
          : b.tone === "read_error" ? t.ansi1 : t.muted;
  }

  badgeChip(w, t) {
    const b = this.rowBadge(w);
    if (!b) return null;
    const color = this.badgeColor(b, t);
    return div().id(`space-badge-${w.id}`).flex_none().h(18).px(5).gap(4).rounded(4)
      .flex().items_center()
      .text_size(10).font_semibold().text_color(color)
      .bg(color + "1a")
      .cursor_pointer()
      .role("button")
      .accessibility_label(typeof b.tooltip === "string" && b.tooltip ? `${w.name}: ${b.tooltip.split("\n")[0]}` : `${w.name}: ${b.text}`)
      .tooltip(typeof b.tooltip === "string" && b.tooltip ? b.tooltip : b.text)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_mouse_up("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => this.openBadge(w, b, cx))
      .child(div().size(5).rounded(2.5).bg(color))
      .child(b.text);
  }

  // The compact rail has no room for the text chip: keep a clickable tone dot
  // in the corner so the progress panel stays reachable on a narrow sidebar.
  railBadge(w, t) {
    const b = this.rowBadge(w);
    if (!b) return null;
    const color = this.badgeColor(b, t);
    const label = typeof b.tooltip === "string" && b.tooltip ? `${w.name}: ${b.tooltip.split("\n")[0]}` : `${w.name}: ${b.text}`;
    return div().id(`space-rail-badge-${w.id}`).absolute().top(1).right(1)
      .size(10).rounded(5).flex().items_center().justify_center()
      .cursor_pointer().role("button").accessibility_label(label)
      .tooltip(typeof b.tooltip === "string" && b.tooltip ? b.tooltip : b.text)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_mouse_up("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => this.openBadge(w, b, cx))
      .child(div().size(5).rounded(2.5).bg(color));
  }

  // Only what's unusual, after the name: "herdr \u00b7 spike \u21912 \u21931". The repo or
  // branch goes when the name already says it (a worktree is named after its branch),
  // and master/main go: nearly every space is on one. When the row is full, it
  // and the name both start from their text's width and give way in proportion.
  gitTail(g, tree, name, t) {
    const raw = g.branch ?? "detached";
    const same = (a) => a.toLowerCase() === name.toLowerCase();
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = tree || same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" \u00b7 ");
    return h_flex()
      .flex_auto()
      .min_w(where ? SIDE_MIN : 0)
      .gap(5)
      .justify_end()
      .items_center()
      .text_size(11.5)
      .text_color(t.muted)
      .when(Boolean(where), (el) => el.child(div().min_w(0).truncate().child(where)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`\u2191${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`\u2193${g.behind}`)));
  }

  row({ w, i, g, tree }, t) {
    const on = w.active;
    const fromIndex = this.pressed === null ? -1 : spaces().findIndex(s => s.id === this.pressed);
    const colors = shared("space.colors") ?? {};
    const color = colors[w.id] ?? "ansi6";
    const fill = color.startsWith("#") ? color : (MARK[color] ?? t[color]);
    const hasKids = (this.bySpace.get(w.id) ?? []).length > 0;
    const need = this.needCount(w.id);
    const needColor = stateColor(t, "blocked");
    const badge = this.badgeChip(w, t);
    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(TREE.pad)
      .h(TREE.spaceH)
      .flex_none()
      .justify_center()
      .rounded(TREE.spaceRadius)
      .role("list_box_option")
      .aria_selected(on)
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .when(this.pressed === w.id && this.over !== w.id, (el) => el.opacity(0.5))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(fromIndex < i, line => line.bottom(0))
          .when(fromIndex > i, line => line.top(0)),
      ))
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
      })
      .on_mouse_move((_e, cx) => {
        const source = spaces().find(s => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.pressed !== null && this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          const index = spaces().findIndex(s => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        } else if (from === w.id) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .gap(TREE.gap)
          .items_center()
          // 图标槽（18px）与 agent 行同一套：worktree 的 branch 图标占同样的槽，
          // 名字从同一列开始，竖线才能从槽的中心垂直落下。
          .when(Boolean(tree), el => el.pl(TREE.step).child(h_flex().size(TREE.iconBox).flex_none().items_center().justify_center().child(svg("mods/workspace-chrome/branch.svg").size(TREE.icon).flex_none().text_color(t.muted))))
          .when(!tree, el => el.child(h_flex().size(TREE.iconBox).flex_none().rounded(5).bg(fill).items_center().justify_center().text_size(10.5).font_bold().text_color(MARK_INK).child([...w.name][0]?.toUpperCase() ?? "?")))
          .child(div().flex_initial().min_w(SIDE_MIN).truncate().text_color(t.foreground).child(w.name))
          // 需要人的 agent 数:不展开这个 space 也知道它要找你。
          .when(need > 0, el => el.child(div().id(`ag-need-${w.id}`).flex_none().px(5).h(16).rounded(4).bg(needColor + "26").text_size(10).font_semibold().text_color(needColor).items_center().justify_center().tooltip(`${need} need you`).accessibility_label(`${need} need you`).child(String(need))))
          // 折叠箭头贴在名字后面：有 agent 的 space 才有，点击只折叠这组行。
          .when(hasKids, el => el.child(div().id(`ag-fold-${w.id}`).flex_none().flex().items_center()
            .role("button")
            .accessibility_label(this.spaceFolded.has(w.id) ? "Expand agents" : "Collapse agents")
            .text_color(t.muted).hover(s => s.text_color(t.foreground))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => {
              cx.stop_propagation();
              this.spaceFolded.has(w.id) ? this.spaceFolded.delete(w.id) : this.spaceFolded.add(w.id);
              localStorage.setItem("spaces.folded", JSON.stringify([...this.spaceFolded]));
              cx.notify();
            })
            .child(svg(`mods/workspace-chrome/chevron-${this.spaceFolded.has(w.id) ? "right" : "down"}.svg`).size(11))))
          .child(g ? this.gitTail(g, tree, w.name, t) : div().flex_1())
          .when(Boolean(badge), (el) => el.child(badge)),
      );
  }

  compact({ w, i }, t) {
    // The rail has no room for agent rows: the space's cell carries a strip of
    // mini marks at its bottom instead, at most eight in two rows of four,
    // urgent ones first (a blocked agent shows even when more sit behind it).
    // Idle dots are dim; working spins; done is a dot in the theme's done color.
    const ags = [...(this.bySpace.get(w.id) ?? [])].sort((x, y) => stateRank(y.status) - stateRank(x.status));
    const marks = ags.slice(0, 8).map((a) => a.status === "working"
      ? svg("mods/workspace-chrome/spinner.svg").size(8).flex_none().text_color(stateColor(t, "working")).spin(900)
      : div().size(5).flex_none().rounded(2.5).bg(stateColor(t, a.status)));
    const rows = [];
    for (let n = 0; n < marks.length; n += 4) rows.push(marks.slice(n, n + 4));
    // The rail has no background block behind a space's number: the number's
    // colour alone says which space is active, and the marks below stay.
    const badge = this.railBadge(w, t);
    return railCell(v_flex()
      .id(`space-${w.id}`)
      .relative()
      .w(RAIL_CELL)
      .h(rows.length > 1 ? 34 : 26)
      .on_click(() => run("space.select", { id: w.id }))
      .child(h_flex()
        .flex_1()
        .relative()
        .items_center()
        .justify_center()
        .child(div().text_color(w.active ? t.foreground : t.muted).child(String(i + 1)))
        .child(div().absolute().right(5).text_color(tone(t, w.status)).child(glyph(w.status))))
      .when(rows.length > 0, (el) => el.child(v_flex()
        .flex_none()
        .pb(3)
        .gap(2)
        .items_center()
        .children(rows.map((row) => h_flex().flex_none().gap(2).items_center().justify_center().children(row)))))
      .when(Boolean(badge), (el) => el.child(badge)));
  }

  render() {
    const t = theme();
    const collapsed = narrow();
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const sp = spaces();
    const ids = new Set(sp.map(p => p.id));
    const kept = Object.fromEntries(Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(shared("space.colors") ?? {}).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = c => Object.values(kept).filter(v => v === c).length;
      kept[p.id] = palette.reduce((best, c) => uses(c) < uses(best) ? c : best);
      changed = true;
    }
    if (changed) setShared("space.colors", kept);
    // Agents by space, each render: top-level agents under their space's row,
    // sub-agents kept in their parent's tree (agentRows). Pinned ones first,
    // then urgent-first, most recent change breaking ties. Each agent carries
    // its kids and row name here, so the row methods stay cheap.
    const ags = [...agents()];
    const all = terminals();
    this.shownAgent = focused()?.agent;
    const tabNames = new Map(sp.flatMap(s => s.tabs).map(tb => [tb.id, tb.name]));
    const tabSpace = new Map(sp.flatMap(s => s.tabs.map(tb => [tb.id, s])));
    // A parked agent's terminal has no pane, so agents() drops it and it would
    // vanish from its space. The float bar records the source space and tab in
    // along.floats.origins while it floats (dismissed with the window), and
    // agent.homes remembers where every live agent sat: recover parked agents
    // from either, so they stay in the list until brought back.
    const homes = this.homes;
    for (const a of ags) {
      if (!a.space) continue;
      if (homes[a.address]?.space !== a.space) homes[a.address] = { space: a.space, name: a.space_name ?? "" };
    }
    const origins = shared("along.floats.origins") ?? {};
    const shown = new Set(ags.map((a) => a.address));
    const paneByTerminal = new Map(panes().filter((p) => p.terminal).map((p) => [p.terminal, p]));
    for (const tr of all) {
      // Finished programs and sub-agents (drawn in their parent's tree) stay out.
      if (shown.has(tr.address) || tr.state === "finished" || tr.parent) continue;
      // An agent program that reports no status (no OSC 7501) still gets a row
      // while it has a pane: it is running, only its state is unknown. A terminal
      // with neither is no agent; one with no pane and no status is not shown.
      const pane = paneByTerminal.get(tr.address);
      const agentProgram = tr.program?.agent || this.agentPrograms.has(tr.program?.key);
      if (!tr.status && !(agentProgram && pane)) continue;
      // Where its pane lives, when it has one; else where it was parked from.
      const here = pane ? tabSpace.get(pane.tab) : null;
      const o = origins[tr.address];
      const home = o?.space ? { space: o.space, name: o.spaceName ?? "" } : homes[tr.address];
      ags.push({
        address: tr.address,
        pane: pane?.pane ?? null,
        space: here?.id ?? home?.space ?? null,
        space_name: here?.name ?? home?.name ?? "",
        tab: pane?.tab ?? o?.tab,
        tab_name: pane ? tabNames.get(pane.tab) ?? "" : o?.tabName ?? "",
        // An empty word is no status: the row shows a plain dim mark.
        status: tr.status || null,
        app: tr.app ?? pane?.app ?? null,
        program: tr.program ?? pane?.program,
        title: tr.title ?? pane?.title ?? tr.name ?? "",
        seq: 0,
        pinned: Boolean(tr.labels?.["herdr.pinned"]),
        focused: Boolean(pane?.focused),
        parked: !pane,
      });
    }
    // Homes of terminals that are gone are dead weight.
    const known = new Set(all.map((tr) => tr.address));
    const saved = JSON.stringify(homes);
    for (const addr of Object.keys(homes)) if (!known.has(addr)) delete homes[addr];
    if (JSON.stringify(homes) !== saved) localStorage.setItem("agent.homes", JSON.stringify(homes));
    this.listed = new Map(ags.map((a) => [a.address, a.status]));
    const nested = new Set();
    for (const a of ags) for (const s of this.subTree(all, a.address)) nested.add(s.t.address);
    const nameOf = (a) => clean(a.title) || tabNames.get(a.tab) || a.program?.name || a.address.split("/").pop();
    this.bySpace = new Map();
    this.orphans = [];
    for (const a of ags) {
      // A kept sub-agent (one with a pane) is in agents() too: where its
      // parent's tree shows it, it gets no row of its own, unless pinned.
      if (!a.pinned && nested.has(a.address)) continue;
      a.kids = this.subTree(all, a.address);
      a.rowName = customName(a.address) || nameOf(a);
      if (ids.has(a.space)) {
        if (!this.bySpace.has(a.space)) this.bySpace.set(a.space, []);
        this.bySpace.get(a.space).push(a);
      } else this.orphans.push(a);
    }
    const rank = (a) => (a.pinned ? 5 : stateRank(a.status));
    const byUrgency = (x, y) => rank(y) - rank(x) || y.seq - x.seq;
    for (const l of this.bySpace.values()) l.sort(byUrgency);
    this.orphans.sort(byUrgency);
    // 需要人的 agent 汇总:跨 space 也能一眼看到,不用逐个 space 展开去找。
    this.urgent = [];
    const seen = new Set();
    const addUrgent = (a, spaceName) => {
      if (seen.has(a.address) || !needsYou(a.status)) return;
      seen.add(a.address);
      this.urgent.push({ agent: a, space: spaceName });
    };
    for (const [id, list] of this.bySpace) {
      const name = sp.find((s) => s.id === id)?.name ?? "";
      for (const a of list) addUrgent(a, name);
    }
    for (const a of this.orphans) addUrgent(a, a.space_name ?? "");
    this.urgent.sort((x, y) => stateRank(y.agent.status) - stateRank(x.agent.status));
    setAgentOrder([...sp.flatMap(s => this.bySpace.get(s.id) ?? []), ...this.orphans].map(a => a.address));
    this.publishPlaces(sp, panes());
    const list = this.grouped(t, collapsed);
    // Bring the active space into view when it, or its place in the list, changes; a row already in view stays put.
    const active = sp.find(p => p.active)?.id;
    if (active !== this.revealed || this.activeAt !== this.revealedAt) {
      this.revealed = active;
      this.revealedAt = this.activeAt;
      if (this.activeAt >= 0) this.scroll.scroll_to_item(this.activeAt);
    }
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (this.renaming && e.key === "escape") {
          cx.stop_propagation();
          this.cancelRename(cx);
        }
      })
      .child(h_flex().h(31).pl(16).pr(10).items_center().justify_between().text_size(11.5).text_color(t.muted)
        .when(collapsed, el => el.pl(0).pr(0).gap(3).justify_center())
        .when(!collapsed, el => el.child("Spaces"))
        .when(collapsed, el => el.child(div().id("sidebar-expand").size(26).flex_none().flex().items_center().justify_center().rounded(6)
          .role("button").accessibility_label("Expand sidebar")
          .text_size(13).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(toggleSidebar).child("»")))
        .child(div().id("space-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).hover(s => s.bg(t.hover).text_color(t.foreground))
          .role("button").accessibility_label("New space")
          .on_click(() => run("space.new")).child(svg("mods/workspace-chrome/plus.svg").size(14))))
      .child(v_flex().flex_1().min_h(0).px(collapsed ? 0 : 8).pb(14).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
        // A block above (another mod's) growing, or the window resizing, shrinks this list and can push the active space out.
        .on_size_change((_size, cx) => { if (this.activeAt >= 0) { this.scroll.scroll_to_item(this.activeAt); cx.notify(); } })
        .on_mouse_up("left", (_e, cx) => { this.pressed = null; cx.notify(); })
        .children(list));
  }
}
