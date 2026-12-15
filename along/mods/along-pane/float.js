// Deep Float lifecycle module: sizing, neighbor probing, parking, target
// memory, directional return with fallback, and immutable shared-state updates.
// All host calls cross the injected `host` seam so production (herdr) and
// in-memory tests exercise the exact same interface.

const FLOAT_WIDTH = 1200;
const FLOAT_HEIGHT = 1100;
const FLOAT_MAX_HEIGHT_FRACTION = 0.8;

const PENDING_KEY = "along.floats.pending";
const ORIGINS_KEY = "along.floats.origins";
const TARGETS_KEY = "along.floats.targets";

const DIRECTIONS = ["left", "up", "right", "down"];
const FALLBACK_PLANS = {
  left: ["left", "up", "right", "down"],
  up: ["up", "left", "right", "down"],
  right: ["right", "left", "up", "down"],
  down: ["down", "left", "up", "right"],
};

const SETTLE_INTERVAL_MS = 25;
const PARK_KEEP_INTERVAL_MS = 100;
const MAX_PARK_KEEP_TRIES = 30;

function toObject(raw) {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

function matchByIdOrName(list, id, name) {
  return list.find((x) => x.id === id) ?? (name ? list.find((x) => x.name === name) : null);
}

function machineOf(address) {
  if (!address || typeof address !== "string") return null;
  const slash = address.indexOf("/");
  return slash > 0 ? address.slice(0, slash) : null;
}

function omitKey(map, key) {
  if (!(key in map)) return null;
  const next = { ...map };
  delete next[key];
  return next;
}

export function createFloat(host) {
  const backing = new Set();

  const readMap = (key) => toObject(host.shared(key));

  const putEntry = (key, entryKey, value) => {
    host.setShared(key, { ...readMap(key), [entryKey]: value });
  };

  const dropEntry = (key, entryKey) => {
    const next = omitKey(readMap(key), entryKey);
    if (next) host.setShared(key, next);
  };

  const settleFocus = async (sleep, pred, tries = 20) => {
    for (let i = 0; i < tries; i++) {
      await sleep(SETTLE_INTERVAL_MS);
      const current = host.focused();
      if (pred(current)) return current;
    }
    return null;
  };

  const waitForPane = async (sleep, terminal, errorMessage) => {
    for (let i = 0; i < MAX_PARK_KEEP_TRIES; i++) {
      await sleep(PARK_KEEP_INTERVAL_MS);
      const found = host.panes().find((p) => p.terminal === terminal);
      if (found) return found;
    }
    throw new Error(errorMessage);
  };

  const waitForTabPanes = async (sleep, tabId, tries = 20) => {
    for (let i = 0; i < tries; i++) {
      await sleep(SETTLE_INTERVAL_MS);
      const current = host.panes().filter((p) => p.tab === tabId);
      if (current.length) return current;
    }
    return [];
  };

  const probeNeighbors = async (sleep, pane) => {
    const neighbors = { left: null, up: null, right: null, down: null };
    try {
      await host.run("pane.focus", { pane: pane.pane });
      if (!(await settleFocus(sleep, (f) => f?.pane === pane.pane))) return neighbors;
      for (const dir of DIRECTIONS) {
        await host.run("pane.go", { direction: dir });
        const moved = await settleFocus(sleep, (f) => Boolean(f?.pane) && f.pane !== pane.pane && f.tab === pane.tab);
        await host.run("pane.focus", { pane: pane.pane });
        if (!(await settleFocus(sleep, (f) => f?.pane === pane.pane))) break;
        neighbors[dir] = moved?.pane ?? null;
      }
    } catch {
      return { left: null, up: null, right: null, down: null };
    }
    return neighbors;
  };

  const restoreAt = async (sleep, terminal, target, direction) => {
    host.run("pane.focus", { pane: target.pane });
    if (!(await settleFocus(sleep, (f) => f?.pane === target.pane))) {
      throw new Error("target pane focus did not settle");
    }
    const place = direction === "left" ? "right" : direction === "up" ? "down" : direction;
    host.run("terminal.keep", { terminal, place });
    const returned = await waitForPane(sleep, terminal, "terminal.keep did not create a pane");
    if (direction === "left" || direction === "up") {
      host.run("pane.focus", { pane: returned.pane });
      if (!(await settleFocus(sleep, (f) => f?.pane === returned.pane))) {
        throw new Error("returned pane focus did not settle");
      }
      host.run("pane.swap", { direction });
    }
  };

  const pruneOrigins = () => {
    const live = new Set(host.terminals().map((t) => t.address));
    const origins = readMap(ORIGINS_KEY);
    const next = {};
    let changed = false;
    for (const [terminal, origin] of Object.entries(origins)) {
      if (live.has(terminal)) next[terminal] = origin;
      else changed = true;
    }
    if (changed) host.setShared(ORIGINS_KEY, next);
  };

  const finish = (terminal, overlay) => {
    dropEntry(PENDING_KEY, terminal);
    const origins = readMap(ORIGINS_KEY);
    const origin = origins[terminal];
    if (origin) {
      dropEntry(ORIGINS_KEY, terminal);
      if (origin.tab) dropEntry(TARGETS_KEY, origin.tab);
    }
    host.closeOverlay(overlay);
  };

  const isPending = (terminal) => {
    if (!terminal || !readMap(PENDING_KEY)[terminal]) return false;
    if (!host.panes().some((p) => p.terminal === terminal)) {
      dropEntry(PENDING_KEY, terminal);
      return false;
    }
    return true;
  };

  const recordTarget = (tab, pane, now = Date.now()) => {
    if (!tab || !pane) return;
    putEntry(TARGETS_KEY, tab, { pane, at: now });
  };

  const open = async (pane, sleep) => {
    const terminal = pane?.terminal;
    if (!terminal) return;
    pruneOrigins();
    const viewport = host.viewport();
    const zoom = host.zoom();
    putEntry(PENDING_KEY, terminal, true);
    let overlay = null;
    try {
      overlay = host.openOverlay({
        kind: "window",
        key: `along-float-${terminal}`,
        width: Math.min(FLOAT_WIDTH, viewport.width / zoom),
        height: Math.min(FLOAT_HEIGHT, (viewport.height * FLOAT_MAX_HEIGHT_FRACTION) / zoom),
        layout: {
          id: "along-float",
          type: "column",
          border: { width: 1, color: "accent" },
          radius: 10,
          children: [
            { id: "along-float-bar", type: "block", size: { px: 34 }, content: { mod: "along-pane", props: { mode: "float", terminal } } },
            { id: "along-float-term", type: "block", weight: 1, content: { terminal } },
          ],
        },
      });
      const space = host.spaces().find((s) => (s.tabs ?? []).some((t) => t.id === pane.tab));
      const tab = space?.tabs?.find((t) => t.id === pane.tab);
      if (space && tab) {
        const neighbors = await probeNeighbors(sleep, pane);
        putEntry(ORIGINS_KEY, terminal, {
          space: space.id,
          tab: tab.id,
          spaceName: space.name,
          tabName: tab.name,
          neighbors,
        });
      }
      host.run("terminal.park", { terminal });
      for (let i = 0; i < MAX_PARK_KEEP_TRIES && host.panes().some((x) => x.terminal === terminal); i++) {
        await sleep(PARK_KEEP_INTERVAL_MS);
      }
      if (host.panes().some((x) => x.terminal === terminal)) {
        throw new Error("terminal.park did not complete");
      }
    } catch (e) {
      if (overlay) host.closeOverlay(overlay);
      host.notify({ title: "Float failed", body: String(e?.message ?? e) });
    } finally {
      dropEntry(PENDING_KEY, terminal);
    }
  };

  const ensureSpaceOnMachine = async (sleep, terminal, preferredSpace = null) => {
    const targetMachine = machineOf(terminal);
    const list = host.spaces();
    const isSettled = (spaceId) => {
      const curList = host.spaces();
      const target = curList.find((s) => s.id === spaceId);
      if (!target) return false;
      const hasActive = curList.some((s) => s.active);
      const focusedSpace = host.focused()?.space ?? null;
      const activeOk = hasActive ? Boolean(target.active) : true;
      const focusOk = focusedSpace !== null ? focusedSpace === spaceId : true;
      return (hasActive || focusedSpace !== null) && activeOk && focusOk;
    };
    const waitSpace = async (spaceId) => {
      if (isSettled(spaceId)) return true;
      for (let i = 0; i < 40; i++) {
        await sleep(SETTLE_INTERVAL_MS);
        if (isSettled(spaceId)) return true;
      }
      return false;
    };

    const current = list.find((s) => s.active) ?? list.find((s) => s.id === host.focused()?.space) ?? null;
    const candidate =
      (preferredSpace && (preferredSpace.machine ?? null) === targetMachine ? preferredSpace : null) ??
      (current && (current.machine ?? null) === targetMachine ? current : null) ??
      list.find((s) => (s.machine ?? null) === targetMachine) ??
      null;

    if (candidate) {
      if (!isSettled(candidate.id)) {
        host.run("space.select", { id: candidate.id });
        if (!(await waitSpace(candidate.id))) {
          throw new Error("target space did not settle");
        }
      }
      return;
    }

    const beforeIds = new Set(list.map((s) => s.id));
    host.run("space.new", { machine: targetMachine ?? "" });
    for (let i = 0; i < MAX_PARK_KEEP_TRIES; i++) {
      await sleep(PARK_KEEP_INTERVAL_MS);
      const created = host.spaces().find(
        (s) => (s.machine ?? null) === targetMachine && !beforeIds.has(s.id) && isSettled(s.id),
      );
      if (created) return;
    }
    throw new Error(`could not create a space on ${targetMachine ?? "this computer"}`);
  };

  const keepInNewTab = async (sleep, terminal, overlay, errorMessage) => {
    host.run("terminal.keep", { terminal, place: "tab" });
    await waitForPane(sleep, terminal, errorMessage);
    finish(terminal, overlay);
  };

  const resolveDropTarget = (tabId, tabPanes, initialFocus) => {
    const focusedTarget =
      initialFocus?.tab === tabId && initialFocus.pane
        ? tabPanes.find((p) => p.pane === initialFocus.pane)
        : null;
    const picked = readMap(TARGETS_KEY)[tabId];
    const rememberedTarget = picked ? tabPanes.find((p) => p.pane === picked.pane) : null;
    if (picked && !rememberedTarget) dropEntry(TARGETS_KEY, tabId);
    return focusedTarget ?? rememberedTarget ?? null;
  };

  const sendBack = async ({ terminal, overlay, direction = "right" } = {}, sleep) => {
    if (!terminal || backing.has(terminal) || isPending(terminal)) return false;
    backing.add(terminal);
    try {
      const initialFocus = host.focused();
      if (host.panes().some((p) => p.terminal === terminal)) {
        host.run("pane.focus", { terminal });
        finish(terminal, overlay);
        return true;
      }
      const origin = readMap(ORIGINS_KEY)[terminal];
      const space = origin && matchByIdOrName(host.spaces(), origin.space, origin.spaceName);
      const tab = space && origin && matchByIdOrName(space.tabs ?? [], origin.tab, origin.tabName);
      if (!space) {
        await ensureSpaceOnMachine(sleep, terminal, null);
        await keepInNewTab(sleep, terminal, overlay, "terminal.keep did not create a pane");
        return true;
      }
      if (!tab) {
        await ensureSpaceOnMachine(sleep, terminal, space);
        await keepInNewTab(sleep, terminal, overlay, "terminal.keep did not create a pane");
        return true;
      }
      host.run("space.select", { id: space.id });
      host.run("tab.select", { id: tab.id });
      if (!(await settleFocus(sleep, (f) => f?.space === space.id && f?.tab === tab.id, 12))) {
        throw new Error("origin tab did not settle");
      }
      const tabPanes = await waitForTabPanes(sleep, tab.id);
      if (tabPanes.length === 0) {
        await keepInNewTab(sleep, terminal, overlay, "terminal.keep did not create a pane");
        return true;
      }
      const target = resolveDropTarget(tab.id, tabPanes, initialFocus);
      if (target) {
        try {
          await restoreAt(sleep, terminal, target, direction);
          finish(terminal, overlay);
          return true;
        } catch {
          // Target pane may have just closed; fall through to recorded source neighbors.
        }
      }
      const plan = FALLBACK_PLANS[direction] ?? FALLBACK_PLANS.right;
      for (const side of plan) {
        const neighbor = origin?.neighbors?.[side];
        if (!neighbor || !tabPanes.some((p) => p.pane === neighbor)) continue;
        try {
          await restoreAt(sleep, terminal, { pane: neighbor }, side);
          finish(terminal, overlay);
          return true;
        } catch {
          // Stale neighbor; try the next direction.
        }
      }
      await keepInNewTab(sleep, terminal, overlay, "terminal.keep did not create a fallback tab");
      return true;
    } catch (e) {
      host.notify({ title: "Could not return the float", body: String(e?.message ?? e) });
      return false;
    } finally {
      backing.delete(terminal);
    }
  };

  const dismiss = ({ terminal, overlay } = {}) => {
    if (terminal) {
      dropEntry(PENDING_KEY, terminal);
      dropEntry(ORIGINS_KEY, terminal);
    }
    pruneOrigins();
    host.closeOverlay(overlay);
  };

  return { open, sendBack, dismiss, recordTarget, isPending, pruneOrigins };
}
