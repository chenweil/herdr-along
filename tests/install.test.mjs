import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

function setup(t) {
  const home = mkdtempSync(join(tmpdir(), "along install "));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const install = (script = "install.sh", ...args) => execFileSync("sh", [script, ...args], {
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
  assert.throws(() => install(), /--update/);
  assert.equal(readFileSync(layout, "utf8"), "custom");
});

test("update backs up and replaces existing Along files, preserving other mods and CLI settings", t => {
  const { home, install, config } = setup(t);
  install();
  const custom = { run: ["my-buddy", "--flag"], match: ["custom"], name: "Buddy" };
  writeFileSync(config, JSON.stringify({ programs: { codebuddy: custom, other: { name: "Other" } } }));
  writeFileSync(join(home, "layouts/along.json"), "old layout");
  writeFileSync(join(home, "mods/along-spaces/main.js"), "old main");
  writeFileSync(join(home, "mods/along-spaces/stale.js"), "stale");
  mkdirSync(join(home, "mods/unrelated"), { recursive: true });
  writeFileSync(join(home, "mods/unrelated/main.js"), "keep me");
  mkdirSync(join(home, "mods/along-local-fixture"), { recursive: true });
  writeFileSync(join(home, "mods/along-local-fixture/main.js"), "keep along custom");

  const out = install("install.sh", "--update");
  assert.match(String(out), /Backed up existing Along files to/);
  const backups = readdirSync(home).filter(name => name.startsWith("along-backup-"));
  assert.equal(backups.length, 1);
  const backup = join(home, backups[0]);
  assert.equal(readFileSync(join(backup, "layouts/along.json"), "utf8"), "old layout");
  assert.equal(readFileSync(join(backup, "mods/along-spaces/main.js"), "utf8"), "old main");
  assert.equal(readFileSync(join(backup, "mods/along-spaces/stale.js"), "utf8"), "stale");

  assert.equal(readFileSync(join(home, "layouts/along.json"), "utf8"),
    readFileSync(new URL("../along/layouts/along.json", import.meta.url), "utf8"));
  assert.equal(readFileSync(join(home, "mods/along-spaces/main.js"), "utf8"),
    readFileSync(new URL("../along/mods/along-spaces/main.js", import.meta.url), "utf8"));
  assert.equal(existsSync(join(home, "mods/along-spaces/stale.js")), false, "旧 mod 的陈旧文件应清掉");
  assert.equal(readFileSync(join(home, "mods/unrelated/main.js"), "utf8"), "keep me");
  assert.equal(readFileSync(join(home, "mods/along-local-fixture/main.js"), "utf8"), "keep along custom");
  const { programs } = JSON.parse(readFileSync(config));
  assert.deepEqual(programs.other, { name: "Other" });
  assert.equal(programs.codebuddy.run[0], "my-buddy");
  assert.equal(programs.codebuddy.name, "Buddy");
});

test("update on a machine without Along installs fresh without a backup", t => {
  const { home, install } = setup(t);
  install("install.sh", "--update");
  assert.ok(existsSync(join(home, "layouts/along.json")));
  assert.ok(existsSync(join(home, "mods/along-spaces/main.js")));
  assert.equal(readdirSync(home).filter(name => name.startsWith("along-backup-")).length, 0);
});

test("every Along mod manifest carries the package version", async t => {
  const { home, install } = setup(t);
  install();
  const version = readFileSync(new URL("../along/VERSION", import.meta.url), "utf8").trim();
  const mods = readdirSync(join(home, "mods")).filter(name => name.startsWith("along-"));
  assert.ok(mods.length >= 10, "应拷入全部 along-* mod");
  for (const name of mods) {
    const manifest = JSON.parse(readFileSync(join(home, "mods", name, "mod.json"), "utf8"));
    assert.equal(manifest.version, version, name);
  }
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
