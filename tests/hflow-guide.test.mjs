import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HFLOW_RECHECK_MS,
  evaluateHflowGuide,
  shouldScheduleRecheck,
  probeHflowReady,
  readHflowConfig,
  buildGuideTarget,
} from "../along/mods/along-chrome/hflow-guide.js";

// 覆盖开关三态（undefined / true / false）× 就绪/未就绪 × 已引导/未引导，共 12 组。
const matrix = [
  { switchValue: undefined, ready: true, guided: false, expected: { enabled: true, showGuide: false, clearGuided: false } },
  { switchValue: undefined, ready: true, guided: true, expected: { enabled: true, showGuide: false, clearGuided: true } },
  { switchValue: undefined, ready: false, guided: false, expected: { enabled: true, showGuide: false, clearGuided: false } },
  { switchValue: undefined, ready: false, guided: true, expected: { enabled: true, showGuide: false, clearGuided: false } },
  { switchValue: true, ready: true, guided: false, expected: { enabled: true, showGuide: false, clearGuided: false } },
  { switchValue: true, ready: true, guided: true, expected: { enabled: true, showGuide: false, clearGuided: true } },
  { switchValue: true, ready: false, guided: false, expected: { enabled: true, showGuide: true, clearGuided: false } },
  { switchValue: true, ready: false, guided: true, expected: { enabled: true, showGuide: false, clearGuided: false } },
  { switchValue: false, ready: true, guided: false, expected: { enabled: false, showGuide: false, clearGuided: false } },
  { switchValue: false, ready: true, guided: true, expected: { enabled: false, showGuide: false, clearGuided: true } },
  { switchValue: false, ready: false, guided: false, expected: { enabled: false, showGuide: false, clearGuided: false } },
  { switchValue: false, ready: false, guided: true, expected: { enabled: false, showGuide: false, clearGuided: false } },
];

for (const row of matrix) {
  test(`evaluateHflowGuide(switch=${String(row.switchValue)}, ready=${row.ready}, guided=${row.guided})`, () => {
    assert.deepEqual(
      evaluateHflowGuide({ switchValue: row.switchValue, ready: row.ready, guided: row.guided }),
      row.expected,
    );
  });
}

test("evaluateHflowGuide does not show guide or clear flag while probe is pending (ready=null)", () => {
  assert.deepEqual(evaluateHflowGuide({ switchValue: true, ready: null, guided: false }), {
    enabled: true,
    showGuide: false,
    clearGuided: false,
  });
  assert.deepEqual(evaluateHflowGuide({ switchValue: true, ready: null, guided: true }), {
    enabled: true,
    showGuide: false,
    clearGuided: false,
  });
});

test("guide lifecycle self-heals after runtime becomes ready and is later removed", () => {
  let guided = false;

  // 1. 开关开 + 未就绪 -> 弹出一次引导，持久化 guided。
  let d = evaluateHflowGuide({ switchValue: true, ready: false, guided });
  assert.equal(d.showGuide, true);
  guided = true;

  // 2. 重启后仍未就绪 -> 不重复弹。
  d = evaluateHflowGuide({ switchValue: true, ready: false, guided });
  assert.equal(d.showGuide, false);

  // 3. 运行时就绪 -> 清除 guided。
  d = evaluateHflowGuide({ switchValue: true, ready: true, guided });
  assert.equal(d.showGuide, false);
  assert.equal(d.clearGuided, true);
  guided = false;

  // 4. 运行时被移除 -> 能再次引导。
  d = evaluateHflowGuide({ switchValue: true, ready: false, guided });
  assert.equal(d.showGuide, true);
});

test("probeHflowReady requires both hflow CLI, panel files, and matching mod versions", async () => {
  const makeHost = ({ cliCode = 0, cliThrows = false, modsCode = 0, platform = "macos", modVersion = "0.22.1" }) => ({
    appHome: () => "/Users/test/.config/herdr-app",
    platform,
    async readTextFile(path) {
      assert.match(path, /\/mods\/hflow-(status|progress)\/mod\.json$/);
      return JSON.stringify(modVersion === null ? { place: "none" } : { place: "none", version: modVersion });
    },
    async exec(cmd, args) {
      if (cmd === "hflow") {
        assert.deepEqual(args, ["--version"]);
        if (cliThrows) throw new Error("ENOENT");
        return { code: cliCode, stdout: "0.22.1", stderr: "" };
      }
      assert.equal(cmd, "sh");
      assert.equal(args[3], "/Users/test/.config/herdr-app/mods/hflow-status");
      assert.equal(args[4], "/Users/test/.config/herdr-app/mods/hflow-progress");
      return { code: modsCode, stdout: "", stderr: "" };
    },
  });

  assert.equal(await probeHflowReady(makeHost({ cliCode: 0, modsCode: 0 })), true);
  // 只有 CLI、没有 mod 时判为未就绪。
  assert.equal(await probeHflowReady(makeHost({ cliCode: 0, modsCode: 1 })), false);
  assert.equal(await probeHflowReady(makeHost({ cliCode: 1, modsCode: 0 })), false);
  assert.equal(await probeHflowReady(makeHost({ cliThrows: true, modsCode: 0 })), false);
  // 旧 mod 没有 version 字段或版本低于下限时也判未就绪，避免只升级一半。
  assert.equal(await probeHflowReady(makeHost({ modVersion: null })), false);
  assert.equal(await probeHflowReady(makeHost({ modVersion: "0.22.0" })), false);
  assert.equal(await probeHflowReady(makeHost({ modVersion: "0.22.1" })), true);
  assert.equal(await probeHflowReady(makeHost({ modVersion: "0.23.0" })), true);
});

test("readHflowConfig reads installCommand from appHome/hflow.json and handles missing/empty", async () => {
  const readWith = async (payload) => {
    const config = await readHflowConfig({
      appHome: () => "/Users/test/.config/herdr-app",
      async readTextFile(path) {
        assert.equal(path, "/Users/test/.config/herdr-app/hflow.json");
        return payload;
      },
    });
    return config.installCommand;
  };

  assert.equal(await readWith(JSON.stringify({ installCommand: "  brew install example  " })), "brew install example");
  assert.equal(await readWith(JSON.stringify({ installCommand: "   " })), null);
  assert.equal(await readWith(null), null);
  assert.equal(await readWith("{invalid json"), null);
});

test("buildGuideTarget provides copy action when configured and omits any URL when absent", () => {
  const withCmd = buildGuideTarget("my-install-cmd --flag");
  assert.equal(withCmd.actions.length, 2);
  assert.equal(withCmd.actions[0].copy, "my-install-cmd --flag");
  for (const a of withCmd.actions) {
    assert.ok(a.accessibilityLabel, "every action must carry accessibilityLabel");
  }

  const withoutCmd = buildGuideTarget(null);
  assert.equal(withoutCmd.actions.length, 1);
  assert.equal(withoutCmd.actions[0].copy, undefined);
  const serialized = JSON.stringify(withoutCmd);
  assert.doesNotMatch(serialized, /https?:\/\/|git@|\.git/i);
  assert.match(withoutCmd.title, /set up hflow/i);
  assert.ok(withoutCmd.actions[0].accessibilityLabel);
});

test("shouldScheduleRecheck only schedules 60s recheck when switch is on and runtime is not ready", () => {
  assert.equal(HFLOW_RECHECK_MS, 60_000);
  assert.equal(shouldScheduleRecheck({ switchValue: true, ready: false }), true);
  assert.equal(shouldScheduleRecheck({ switchValue: true, ready: true }), false);
  assert.equal(shouldScheduleRecheck({ switchValue: true, ready: null }), false);
  assert.equal(shouldScheduleRecheck({ switchValue: false, ready: false }), false);
  assert.equal(shouldScheduleRecheck({ switchValue: undefined, ready: false }), false);
});

test("only supported release versions can make the CLI ready", async () => {
  for (const [stdout, ready] of [
    ["hflow 0.19.99", false], ["hflow 0.20.0\n", false], ["hflow 0.21.1", false],
    ["hflow 0.22.0", false], ["hflow 0.22.1\n", true], ["0.22.1", true],
    ["hflow 1.0.0", true], ["hflow unknown", false], ["0.22.1-rc.1", false],
  ]) {
    assert.equal(await probeHflowReady({
      appHome: () => "/app",
      readTextFile: async () => JSON.stringify({ version: "0.22.1" }),
      exec: async (cmd) => cmd === "hflow" ? { code: 0, stdout } : { code: 0 },
    }), ready, stdout);
  }
});
