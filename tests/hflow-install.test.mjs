import assert from "node:assert/strict";
import { test } from "node:test";
import { installHflow, readHflowConfig } from "../along/mods/along-chrome/hflow-guide.js";

const sourceDir = "/local/my project; echo test";
function fixture(config = { sourceDir }) {
  const calls = [];
  const host = {
    appHome: () => "/app home", platform: "macos", calls,
    readTextFile: async (path) => path.endsWith("hflow.json") ? JSON.stringify(config) : '{"version":"0.22.1"}',
    async exec(cmd, args, opts) {
      calls.push({ cmd, args, opts });
      if (cmd === "hflow") return { code: 0, stdout: "hflow 0.22.1" };
      if (cmd === "sh") return { code: 0 };
      return { code: 0, stdout: '{"version":"0.21.1"}' };
    },
  };
  return host;
}

test("only a local absolute source is executable and the legacy command stays copy-only", async () => {
  for (const path of ["relative", "~/project", "https://example.org", "/tmp/x\nother", 1, null]) {
    const host = fixture({ sourceDir: path, installCommand: "echo copy" });
    assert.deepEqual(await readHflowConfig(host), { sourceDir: null, installCommand: "echo copy" });
    await assert.rejects(installHflow(host, path, () => true));
    assert.deepEqual(host.calls, []);
  }
});

test("install uses a fixed argv in the selected app home, then verifies PATH and mods", async () => {
  const host = fixture();
  await installHflow(host, sourceDir, () => true);
  assert.deepEqual(host.calls[0], {
    cmd: sourceDir + "/scripts/hflow",
    args: ["install", "--json", "--app-home", "/app home"],
    opts: { timeout: 120000 },
  });
  assert.deepEqual(host.calls.slice(1).map(c => c.cmd), ["hflow", "sh"]);
});

test("an obsolete dialog cannot install after a config or switch change", async () => {
  const host = fixture();
  await assert.rejects(installHflow(host, "/another", () => true));
  await assert.rejects(installHflow(host, sourceDir, () => false));
  assert.deepEqual(host.calls, []);
});

test("installer failures and failed post-install probes are visible", async () => {
  const host = fixture();
  host.exec = async () => ({ code: 2, stderr: "Python 3.11 required" });
  await assert.rejects(installHflow(host, sourceDir, () => true), /Python 3.11 required/);
  host.exec = async () => ({ code: 0, stdout: "hflow 0.19.0" });
  await assert.rejects(installHflow(host, sourceDir, () => true), /PATH/);
});
