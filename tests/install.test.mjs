import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

function setup(t) {
  const home = mkdtempSync(join(tmpdir(), "along install "));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const install = (script = "install.sh") => execFileSync("sh", [script], {
    cwd: new URL("../along/", import.meta.url),
    env: { ...process.env, HERDR_APP_HOME: home },
    stdio: "pipe",
  });
  return { home, install, config: join(home, "programs.json") };
}

test("full install includes both CLI icons and protects existing layouts", t => {
  const { home, install, config } = setup(t);
  install();
  const { programs } = JSON.parse(readFileSync(config));
  for (const [cli, file, match] of [
    ["codebuddy", "codebuddy.png", "codebuddy-code"],
    ["mcode", "minimax-code.png", "minimax-code"],
  ]) {
    const p = programs[cli];
    assert.ok(p.run.includes(cli) && p.match.includes(match));
    assert.equal(p.tint, false);
    assert.deepEqual(readFileSync(join(home, p.icon)), readFileSync(new URL("../along/program-icons/" + file, import.meta.url)));
  }
  assert.ok(existsSync(join(home, "mods/along-spaces/main.js")));
  const layout = join(home, "layouts/along.json");
  assert.ok(existsSync(layout));
  writeFileSync(layout, "custom");
  assert.throws(() => install(), /already exists/);
  assert.equal(readFileSync(layout, "utf8"), "custom");
});

test("install and icon refresh preserve existing CLI settings", t => {
  const { home, config, install } = setup(t);
  const custom = { run: ["my-buddy", "--flag"], match: ["custom"], name: "Buddy" };
  writeFileSync(config, JSON.stringify({ programs: { codebuddy: custom, other: { name: "Other" } } }));
  const original = readFileSync(config, "utf8");
  install();
  install("program-icons/install.sh");
  const backups = readdirSync(home).filter(name => name.startsWith("programs.json.bak-along-"));
  assert.equal(backups.length, 2);
  assert.ok(backups.some(name => readFileSync(join(home, name), "utf8") === original));
  const { programs } = JSON.parse(readFileSync(config));
  assert.deepEqual(programs.other, { name: "Other" });
  assert.deepEqual(programs.codebuddy.run, custom.run);
  assert.equal(programs.codebuddy.name, custom.name);
  assert.deepEqual(programs.codebuddy.match, ["custom", "codebuddy-code"]);
  assert.equal(programs.codebuddy.icon, "my-icons/codebuddy.png");
});
