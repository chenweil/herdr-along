// Opens a parked (no-pane) agent into a workspace on its own machine.
// Herdr core requires every pane to stay on the terminal's own machine,
// so cross-machine clicks select an existing space on that machine (or
// create one when none exists) and wait for focus to settle before keep.

const SETTLE_INTERVAL_MS = 25;
const KEEP_INTERVAL_MS = 100;
const MAX_SELECT_TRIES = 80;
const MAX_NEW_SPACE_TRIES = 30;
const MAX_KEEP_TRIES = 30;

export function machineOf(address) {
  if (!address || typeof address !== "string") return null;
  const slash = address.indexOf("/");
  return slash > 0 ? address.slice(0, slash) : null;
}

function normalizePath(path) {
  if (!path || typeof path !== "string") return "";
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

function matchFolderScore(folder, cwd) {
  const f = normalizePath(folder);
  const c = normalizePath(cwd);
  if (!f || !c) return -1;
  if (f === c) return f.length + 1;
  if (f === "/") return 1;
  return c.startsWith(`${f}/`) ? f.length : -1;
}

function bestFolderSpace(candidates, cwd) {
  let best = null;
  let bestScore = -1;
  for (const s of candidates) {
    const score = matchFolderScore(s.folder, cwd);
    if (score > bestScore) {
      best = s;
      bestScore = score;
    }
  }
  return best;
}

export function resolveTargetSpace(spacesList, currentSpace, { machine = null, spaceId = null, cwd = null } = {}) {
  const targetMachine = machine ?? null;
  const onMachine = spacesList.filter((s) => (s.machine ?? null) === targetMachine);
  if (onMachine.length === 0) return { space: null, needsCreate: true };

  if (spaceId) {
    const home = onMachine.find((s) => s.id === spaceId);
    if (home) return { space: home, needsCreate: false };
  }

  const byFolder = bestFolderSpace(onMachine, cwd);
  if (byFolder) return { space: byFolder, needsCreate: false };

  if (currentSpace) {
    const same = onMachine.find((s) => s.id === currentSpace.id);
    if (same) return { space: same, needsCreate: false };
  }

  return { space: onMachine[0], needsCreate: false };
}

function currentActiveSpace(host) {
  const list = host.spaces();
  const active = list.find((s) => s.active);
  if (active) return active;
  const focusedId = host.focused()?.space ?? null;
  return focusedId ? (list.find((s) => s.id === focusedId) ?? null) : null;
}

function isSpaceSettled(host, spaceId) {
  const list = host.spaces();
  const target = list.find((s) => s.id === spaceId);
  if (!target) return false;
  const hasActiveFlag = list.some((s) => s.active);
  const focusedSpace = host.focused()?.space ?? null;
  const activeOk = hasActiveFlag ? Boolean(target.active) : true;
  const focusOk = focusedSpace !== null ? focusedSpace === spaceId : true;
  return (hasActiveFlag || focusedSpace !== null) && activeOk && focusOk;
}

export function createParkedOpener(host) {
  const opening = new Set();

  const waitForSpace = async (sleep, spaceId) => {
    if (isSpaceSettled(host, spaceId)) return true;
    for (let i = 0; i < MAX_SELECT_TRIES; i++) {
      await sleep(SETTLE_INTERVAL_MS);
      if (isSpaceSettled(host, spaceId)) return true;
    }
    return false;
  };

  const waitForNewSpace = async (sleep, targetMachine, beforeIds) => {
    for (let i = 0; i < MAX_NEW_SPACE_TRIES; i++) {
      await sleep(KEEP_INTERVAL_MS);
      const created = host.spaces().find(
        (s) => (s.machine ?? null) === targetMachine && !beforeIds.has(s.id) && isSpaceSettled(host, s.id),
      );
      if (created) return created;
    }
    return null;
  };

  const waitForPane = async (sleep, address) => {
    for (let i = 0; i < MAX_KEEP_TRIES; i++) {
      await sleep(KEEP_INTERVAL_MS);
      const found = host.panes().find((p) => p.terminal === address);
      if (found) return found;
    }
    return null;
  };

  const ensureSpaceOnMachine = async (sleep, targetMachine, spaceId, cwd) => {
    const spacesList = host.spaces();
    const current = currentActiveSpace(host);
    const { space, needsCreate } = resolveTargetSpace(spacesList, current, {
      machine: targetMachine,
      spaceId,
      cwd,
    });

    if (space) {
      if (!isSpaceSettled(host, space.id)) {
        host.run("space.select", { id: space.id });
        if (!(await waitForSpace(sleep, space.id))) {
          throw new Error(`target space on ${targetMachine ?? "this computer"} did not settle`);
        }
      }
      return space;
    }

    if (needsCreate) {
      const beforeIds = new Set(spacesList.map((s) => s.id));
      host.run("space.new", { machine: targetMachine ?? "" });
      const created = await waitForNewSpace(sleep, targetMachine, beforeIds);
      if (!created) {
        throw new Error(`could not create a space on ${targetMachine ?? "this computer"}`);
      }
      return created;
    }

    throw new Error(`no space available on ${targetMachine ?? "this computer"}`);
  };

  const open = async (agent, sleep) => {
    const address = agent?.address;
    if (!address || opening.has(address)) return false;
    opening.add(address);
    try {
      const existing = host.panes().find((p) => p.terminal === address);
      if (existing) {
        host.run("pane.focus", { pane: existing.pane });
        return true;
      }

      const targetMachine = machineOf(address);
      const terminal = host.terminals().find((t) => t.address === address);
      const cwd = agent.cwd ?? terminal?.cwd ?? null;

      await ensureSpaceOnMachine(sleep, targetMachine, agent.space ?? null, cwd);
      host.run("terminal.keep", { terminal: address, place: "tab" });

      const kept = await waitForPane(sleep, address);
      if (!kept) {
        throw new Error("terminal.keep did not create a pane");
      }
      return true;
    } catch (e) {
      host.notify({ title: "Could not open agent", body: String(e?.message ?? e) });
      return false;
    } finally {
      opening.delete(address);
    }
  };

  return { open };
}
