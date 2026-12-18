import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { TREE, levelX, railOffset, stubWidth, subRailX, strokeLeft, stubSpan, subRailLeft } from '../along/mods/along-spaces/tree.js';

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

test('every level indents on one grid and rails land on the parent icon centre', () => {
  for (let level = 0; level < 5; level++) {
    assert.equal(levelX(level + 1) - levelX(level), TREE.step, '每级缩进一个步长');
    assert.equal(levelX(level + 1) + railOffset, levelX(level) + TREE.iconBox / 2, '子级竖线落在父级图标槽中心');
  }
  assert.equal(stubWidth, -railOffset, '横线从竖线接到子级图标槽左缘');
  assert.equal(strokeLeft, railOffset - TREE.line / 2, '竖线以父图标中心居中');
  assert.equal(stubSpan, stubWidth + TREE.line / 2, '横线从竖线左缘接到子级图标槽');
  for (let columns = 1; columns <= 4; columns++) {
    assert.equal(subRailX(columns, columns - 1), railOffset, '子级自己的分支列就是父级图标中心');
    for (let index = 0; index < columns; index++) {
      assert.equal(subRailX(columns, index), railOffset - (columns - 1 - index) * TREE.step, '祖先列各自对齐图标中心');
    }
  }
});

test('tree lines are one stroke: 2px border colour, square corners, drawn through treeLine', () => {
  const line = source.slice(source.indexOf('function treeLine('), source.indexOf('function treeLine(') + 400);
  assert.equal(TREE.line, 2, '树线 2px');
  assert.match(line, /\.w\(width\)/, '粗细由调用方给宽度');
  assert.match(line, /\.bg\(t\.border\)/, '统一用 border 色');
  assert.doesNotMatch(line, /rounded/, '树线不拐圆角');
  const agentRow = method('agentRow');
  const subRow = method('subRow');
  for (const [name, body] of [['agentRow', agentRow], ['subRow', subRow], ['agentGap', method('agentGap')]]) {
    assert.match(body, /treeLine\(t,/, `${name} 应使用 treeLine`);
    assert.doesNotMatch(body, /border_l\(1\.5\)|t\.input/, `${name} 不再用另一套粗树线`);
  }
  assert.match(agentRow, /strokeLeft/, 'agentRow 竖线以父图标中心居中');
  assert.match(agentRow, /width: stubSpan/, 'agentRow 横线等长');
  assert.match(subRow, /subRailLeft\(/, 'subRow 各列以祖先图标中心居中');
  assert.match(subRow, /width: stubSpan/, 'subRow 横线等长');
  assert.match(method('agentRows'), /kids\.length > 0 && !last[\s\S]*?treeLine\(t,/, '上一级竖线穿过子行继续向下');
});

test('agent and sub-agent rows share one set of row metrics and icon slots', () => {
  for (const name of ['agentRow', 'subRow']) {
    const body = method(name);
    assert.match(body, /\.h\(rowH\)/, `${name} 行高一致`);
    assert.match(body, /\.rounded\(TREE\.radius\)/, `${name} 圆角一致`);
    assert.match(body, /\.gap\(TREE\.gap\)/, `${name} 间距一致`);
    assert.match(body, /\.text_size\(TREE\.text\)/, `${name} 字号一致`);
    assert.match(body, /\.pr\(TREE\.pad\)/, `${name} 右留白一致`);
    assert.match(body, /\.ml\(levelX\(/, `${name} 缩进走同一套格子`);
    assert.match(body, /agentIcon\([^\n]*TREE\.icon, t\.muted\)/, `${name} 图标同尺寸同色`);
    assert.match(body, /\.size\(TREE\.iconBox\)/, `${name} 图标占固定槽`);
  }
  const space = source.slice(source.indexOf('  row('), source.indexOf('  compact('));
  assert.ok(space.includes('.h(TREE.spaceH)') || /\n      \.h\(TREE\.spaceH\)/.test(space), '找到 row 方法体');
  assert.match(space, /\.h\(TREE\.spaceH\)/, 'space 行高统一');
  assert.match(space, /\.gap\(TREE\.gap\)/, 'space 行内间距统一');
  assert.match(space, /\.size\(TREE\.iconBox\)/, 'space 图标槽与 agent 行一致');
  assert.match(space, /\.pl\(TREE\.step\)/, 'worktree 行缩进一个步长');
});

test('Needs you rows keep element ids distinct from the space tree rows', () => {
  const agentRow = method('agentRow');
  assert.match(agentRow, /agentRow\(t, a, tree, name, last = null, key = "ag"\)/, 'agentRow 接受 identity 前缀');
  assert.match(agentRow, /\.id\(\`\$\{key\}-\$\{a\.address\}\`\)/, '行 id 用前缀区分');
  assert.match(agentRow, /id\(\`\$\{key\}-fold-\$\{a\.address\}\`\)/, '折叠按钮 id 同样区分');
  const urgent = method('needsYouRows');
  assert.match(urgent, /"ag-urgent"\)/, '置顶行用独立前缀，免得和树里的同名行撞 identity');
});
