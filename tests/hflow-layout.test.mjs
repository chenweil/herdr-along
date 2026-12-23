import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const layout = JSON.parse(
  await readFile(new URL("../along/layouts/along.json", import.meta.url), "utf8"),
);

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

test("hflow layout option defaults to false and states herdr-flow 0.22.0 precondition", () => {
  const opt = layout.options?.hflow;
  assert.ok(opt, "options.hflow must exist");
  assert.equal(opt.kind, "switch");
  assert.equal(opt.default, false);
  assert.match(opt.description, /herdr-flow/i);
  assert.match(opt.description, /0\.22\.0/);
  assert.match(opt.description, /install/i);
});

test("hflow sidebar node is a 1px background refresh slot, not a sidebar board", () => {
  const node = findNode(layout, "hflow");
  assert.equal(node.content?.mod, "hflow-status");
  assert.deepEqual(node.size, { px: 1 });
  assert.equal(node.max, 1);
});

test("hflow off branch hides both hflow sidebar block and hflow-progress right panel block", () => {
  const opt = layout.options?.hflow;
  assert.ok(findNode(layout, "hflow"), "layout must contain hflow node");
  assert.ok(findNode(layout, "hflow-progress"), "layout must contain hflow-progress node");
  assert.deepEqual(opt.set?.off, {
    hflow: { hidden: true },
    "hflow-progress": { hidden: true },
  });
  // Herdr 0.1.21 blocks On when a visibility patch reveals a missing mod.
  for (const id of ["hflow", "hflow-progress"]) {
    assert.equal(findNode(layout, id).hidden, true);
    assert.equal(opt.set?.on?.[id], undefined);
  }
});
