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

// 探测两个事实：hflow --version 成功，且 appHome()/mods/ 下两个 mod 目录都存在。
export async function probeHflowReady(host) {
  const home = host?.appHome?.();
  if (!home || typeof host?.exec !== "function") return false;

  let cliOk = false;
  try {
    const res = await host.exec("hflow", ["--version"]);
    cliOk = res?.code === 0;
  } catch {
    cliOk = false;
  }
  if (!cliOk) return false;

  const statusDir = joinPath(home, "mods", HFLOW_MOD_DIRS[0]);
  const progressDir = joinPath(home, "mods", HFLOW_MOD_DIRS[1]);

  try {
    if (host.platform === "windows") {
      const q = (s) => `'${s.replaceAll("'", "''")}'`;
      const cmd = `if ((Test-Path -LiteralPath ${q(statusDir)} -PathType Container) -and (Test-Path -LiteralPath ${q(progressDir)} -PathType Container)) { exit 0 } else { exit 1 }`;
      const res = await host.exec("powershell", ["-NoProfile", "-Command", cmd]);
      return res?.code === 0;
    }
    const res = await host.exec("sh", ["-c", 'test -d "$1" && test -d "$2"', "hflow-probe", statusDir, progressDir]);
    return res?.code === 0;
  } catch {
    return false;
  }
}

// 从 ~/.config/herdr-app/hflow.json（appHome()/hflow.json）读取 installCommand。
export async function readInstallCommand(host) {
  const home = host?.appHome?.();
  if (!home || typeof host?.readTextFile !== "function") return null;
  try {
    const raw = await host.readTextFile(joinPath(home, "hflow.json"));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const cmd = typeof parsed?.installCommand === "string" ? parsed.installCommand.trim() : "";
    return cmd || null;
  } catch {
    return null;
  }
}

// 构造交给 along-menu 的引导弹窗数据；未配置命令时不出现任何地址。
export function buildGuideTarget(installCommand) {
  const cmd = typeof installCommand === "string" ? installCommand.trim() : "";
  if (cmd) {
    return {
      title: "hflow is not installed",
      message: "Install herdr-flow 0.20.0 or later; the board appears automatically once installed.",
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
    title: "hflow is not installed",
    message: "herdr-flow 0.20.0 or later is not installed on this machine.",
    actions: [
      {
        label: "Dismiss",
        accessibilityLabel: "Dismiss hflow guide",
      },
    ],
  };
}
