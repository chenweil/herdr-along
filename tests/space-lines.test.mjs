import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../along/mods/along-spaces/main.js', import.meta.url), 'utf8');

// 取一个方法体：从 `name(` 到下一个 `  // ` 开头的注释之前。找不到就抛错，
// 避免起止标记改名后 slice 静默截空、断言空跑通过。
function method(name) {
  const start = source.indexOf(`  ${name}(`);
  assert.ok(start >= 0, `找不到方法 ${name}`);
  const end = source.indexOf('\n  // ', start);
  assert.ok(end > start, `找不到 ${name} 之后的注释边界`);
  return source.slice(start, end);
}

test('space agent connectors meet at a square corner, without a rounded elbow', () => {
  const agentRow = method('agentRow');
  assert.match(agentRow, /\.when\(last !== null,[^\n]*\.w\(1\)\.bg\(t\.border\)/, '竖线应是 1px 直线');
  assert.match(agentRow, /\.when\(last !== null,[^\n]*\.w\(16\)\.h\(1\)\.bg\(t\.border\)/, '横线应延伸到父 agent 内容');
  assert.doesNotMatch(agentRow, /rounded_/, 'agent 行连接线不应有圆角');
});

test('sub-agent tree lines join at right angles', () => {
  const subRow = method('subRow');
  assert.match(subRow, /border_l\(1\.5\)\.border_color\(t\.input\)/, '竖线');
  assert.match(subRow, /\.when\(l === "└" \|\| l === "├", el => el\.border_b\(1\.5\)/, '└ ├ 的横线');
  assert.doesNotMatch(subRow, /rounded_/, 'sub agent 行连接线不应有圆角');
});

test('parent connector continues beside its sub-agent rows', () => {
  const agentRows = source.slice(source.indexOf('  agentRows('), source.indexOf('  beginRename('));
  assert.match(agentRows, /top\(22\)\.bottom\(0\)\.w\(1\)\.bg\(t\.border\)/);
});
