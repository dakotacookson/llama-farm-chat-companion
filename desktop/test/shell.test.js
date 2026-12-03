const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('alerts body state does not reuse the panel class', () => {
  const js = fs.readFileSync(path.join(root, 'shell.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'shell.html'), 'utf8');
  assert.match(js, /classList\.toggle\('alerts-open'/);
  assert.doesNotMatch(js, /classList\.toggle\('notif-view'/);
  assert.match(html, /body\.alerts-open \.notif-view/);
});
