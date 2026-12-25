import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('номер версии одинаковый в app.js, sw.js, package.json и CHANGELOG.md', () => {
  const app = read('app.js').match(/APP_VERSION = '([\d.]+)'/)[1];
  const sw = read('sw.js').match(/VERSION = 'hv-lite-([\d.]+)'/)[1];
  const pkg = JSON.parse(read('package.json')).version;
  const log = read('CHANGELOG.md').match(/^## (\d+\.\d+\.\d+)/m)[1];
  assert.equal(sw, app, 'sw.js');
  assert.equal(pkg, app, 'package.json');
  assert.equal(log, app, 'первая версия в CHANGELOG.md');
  assert.equal(read('src/marking.js').match(/APP_VERSION = '([\d.]+)'/)[1], app, 'src/marking.js');
  const badge = read('README.md').match(/badge\/[^)]*?-(\d+\.\d+\.\d+)-blue/)[1];
  assert.equal(badge, app, 'бейдж версии в README.md');
});
