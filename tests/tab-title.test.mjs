import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leadPane, tabTitle } from '../along/mods/along-tabs/title.js';

test('lead pane is the first agent, else the focused terminal, else the first', () => {
  const tab = 't1';
  const agent = { tab, terminal: 'a', program: { agent: true }, focused: false };
  const shell = { tab, terminal: 's', program: {}, focused: true };
  const plain = { tab, terminal: 'p', program: {} };
  assert.equal(leadPane(tab, [shell, agent, plain]), agent);
  assert.equal(leadPane(tab, [shell, plain]), shell);
  assert.equal(leadPane(tab, [plain]), plain);
  assert.equal(leadPane(tab, []), null);
});

test('an unnamed tab borrows the name its agent shows in the Spaces list', () => {
  const tab = { name: '2', named: false };
  assert.equal(tabTitle(tab, null, { agent: { title: '✦  workflow-safety-02-dev-1' } }), 'workflow-safety-02-dev-1');
  assert.equal(tabTitle(tab, null, { agent: { title: '' }, terminal: { name: 'workflow-safety-02-dev-1' } }), 'workflow-safety-02-dev-1');
});

test('a custom rename wins, and a tab the person named keeps its own name', () => {
  const tab = { name: '2', named: false };
  const agent = { title: 'agent title' };
  assert.equal(tabTitle(tab, null, { custom: 'my-name', agent }), 'my-name');
  assert.equal(tabTitle({ name: 'spec', named: true }, null, { custom: 'my-name', agent }), 'spec');
});

test('a sub-agent terminal shows its terminal name', () => {
  const tab = { name: '2', named: false };
  assert.equal(tabTitle(tab, null, {
    agent: { title: 'π - unrelated' },
    terminal: { name: 'workflow-safety-02-dev-1', parent: 't1' },
  }), 'workflow-safety-02-dev-1');
});

test('a tab with no agent keeps its position, and a legacy tb name shows the program', () => {
  assert.equal(tabTitle({ name: '1', named: false }, { program: { name: 'zsh' } }, {}), '1');
  assert.equal(tabTitle({ name: 'tb12', named: false }, { program: { name: 'zsh' } }, {}), 'zsh');
  assert.equal(tabTitle({ name: 'tb12', named: false }, { program: { name: 'zsh' } }, { terminal: { name: 'my shell' } }), 'my shell');
});
