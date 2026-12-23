// hflow 就绪判定、探测与未安装引导的纯逻辑模块。

export const HFLOW_GUIDED_KEY = "along.hflow.guided";
export const HFLOW_MOD_DIRS = ["hflow-status", "hflow-progress"];
export const HFLOW_RECHECK_MS = 60_000;

// 纯判定：输入开关值（undefined / true / false）、探测结果（true / false / null）、
// 已引导标志（boolean），输出是否启用、是否弹出引导、是否清除已引导标志。
export function evaluateHflowGuide({ switchValue, ready, guided }) {
  const enabled = switchValue !== false;
  const showGuide = switchValue === true && ready === false && !guided;
  const clearGuided = ready === true && Boolean(guided);
  return { enabled, showGuide, clearGuided };
}

// 仅在开关显式打开且探测未就绪时安排低频复检；就绪或开关关闭后停止。
export function shouldScheduleRecheck({ switchValue, ready }) {
  const { enabled } = evaluateHflowGuide({ switchValue, ready, guided: false });
  return enabled && switchValue === true && ready === false;
}

export function joinPath(base, ...parts) {
  const sep = base.includes("\\") || /^[A-Za-z]:/.test(base) ? "\\" : "/";
  const cleanBase = base.replace(/[\\/]+$/, "");
  const cleanParts = parts.map((p) => String(p).replace(/^[\\/]+|[\\/]+$/g, "")).filter(Boolean);
  return [cleanBase, ...cleanParts].join(sep);
}

// 检查 CLI 最低版本和两个面板的运行文件。
export async function probeHflowReady(host) {
  const home = host?.appHome?.();
  if (!home || typeof host?.exec !== "function") return false;

  try {
    const res = await host.exec("hflow", ["--version"]);
    const version = /^(?:hflow\s+)?(\d+)\.(\d+)\.\d+$/.exec(res?.stdout?.trim());
    if (res?.code !== 0 || !version || (Number(version[1]) === 0 && Number(version[2]) < 22)) return false;
  } catch {
    return false;
  }

  const statusDir = joinPath(home, "mods", HFLOW_MOD_DIRS[0]);
  const progressDir = joinPath(home, "mods", HFLOW_MOD_DIRS[1]);

  try {
    if (host.platform === "windows") {
      const q = (s) => `'${s.replaceAll("'", "''")}'`;
      const cmd = `foreach ($dir in @(${q(statusDir)}, ${q(progressDir)})) {
        foreach ($file in 'mod.json', 'main.js', 'lib.js') {
          if (!(Test-Path -LiteralPath (Join-Path $dir $file) -PathType Leaf)) { exit 1 }
        }
      }`;
      const res = await host.exec("powershell", ["-NoProfile", "-Command", cmd]);
      return res?.code === 0;
    }
    const res = await host.exec("sh", ["-c", `
      for dir do
        for file in mod.json main.js lib.js; do
          test -f "$dir/$file" || exit 1
        done
      done`, "hflow-probe", statusDir, progressDir]);
    return res?.code === 0;
  } catch {
    return false;
  }
}

// Only the local app configuration can supply a checkout. installCommand stays copy-only.
export async function readHflowConfig(host) {
  let config;
  try {
    config = JSON.parse(await host.readTextFile(joinPath(host.appHome(), "hflow.json")));
  } catch {
    // Missing or malformed configuration falls back to the manual setup guide.
  }
  const path = config?.sourceDir;
  const local = host.platform !== "windows" && typeof path === "string" &&
    /^\/[^/]/.test(path) && !path.includes("\\") && !/[\x00-\x1f\x7f]/.test(path);
  return {
    sourceDir: local ? path : null,
    installCommand: typeof config?.installCommand === "string" ? config.installCommand.trim() || null : null,
  };
}

export async function installHflow(host, confirmedDir, enabled) {
  const { sourceDir } = await readHflowConfig(host);
  if (!sourceDir || sourceDir !== confirmedDir || !enabled()) {
    throw new Error("Setup changed. Turn hflow off and on to reopen setup.");
  }
  const result = await host.exec(joinPath(sourceDir, "scripts", "hflow"),
    ["install", "--json", "--app-home", host.appHome()], { timeout: 120_000 });
  if (result.code !== 0) {
    throw new Error(result.stderr?.trim() || result.stdout?.trim() || `Installer exited with code ${result.code}.`);
  }
  if (!await probeHflowReady(host)) {
    throw new Error("Setup could not verify hflow 0.22.0+ on PATH and both panels. Check Herdr’s PATH and your Python version.");
  }
}

// 构造交给 along-menu 的引导弹窗数据；未配置命令时不出现任何地址。
export function buildGuideTarget(installCommand) {
  const cmd = typeof installCommand === "string" ? installCommand.trim() : "";
  if (cmd) {
    return {
      title: "Set up hflow",
      message: "Install herdr-flow 0.22.0 or later and reinstall both panels. Progress badges will appear automatically.",
      actions: [
        {
          label: "Copy install command",
          accessibilityLabel: "Copy hflow install command",
          icon: "mods/along-menu/copy.svg",
          copy: cmd,
        },
        {
          label: "Dismiss",
          accessibilityLabel: "Dismiss hflow guide",
        },
      ],
    };
  }
  return {
    title: "Set up hflow",
    message: "Install herdr-flow 0.22.0+ and reinstall both panels, or set sourceDir in hflow.json and turn hflow off and on.",
    actions: [
      {
        label: "Dismiss",
        accessibilityLabel: "Dismiss hflow guide",
      },
    ],
  };
}
