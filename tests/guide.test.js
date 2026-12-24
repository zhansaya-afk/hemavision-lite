import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('овал на экране (app.css) и область снимка (camera.js) совпадают', () => {
  const g = read('src/camera.js').match(/GUIDE = \{ left: ([\d.]+), top: ([\d.]+), width: ([\d.]+), height: ([\d.]+) \}/).slice(1).map(Number);
  const css = read('styles/app.css').match(/\.guide \{[^}]*?left: (\d+)%; width: (\d+)%; top: (\d+)%; height: (\d+)%/).slice(1).map(Number);
  const [left, width, top, height] = css;
  assert.deepEqual([left, top, width, height], g.map((x) => Math.round(x * 100)));
  assert.equal(2 * left + width, 100, 'овал по центру');
});

test('живая проверка кадра идёт по прежней площади 80 × 40 % экрана (пороги подобраны под неё)', () => {
  const cam = read('src/camera.js');
  const [, w, h] = cam.match(/width: ([\d.]+), height: ([\d.]+) \}/).map(Number);
  const k = 0.80 / w;
  assert.match(cam, /CHECK_MARGIN = \(0\.80 \/ GUIDE\.width - 1\) \/ 2/);
  assert.match(cam, /guideRect\(video, CHECK_MARGIN\)/);
  assert.ok(Math.abs(h * k - 0.40) < 1e-9);
});

test('рисунки, на которые ссылаются экраны, лежат в офлайн-кэше', () => {
  const sw = read('sw.js');
  for (const m of read('index.html').matchAll(/assets\/howto\/[a-z0-9]+\.svg/g)) assert.ok(sw.includes(`'${m[0]}'`), m[0]);
  assert.ok(sw.includes("'assets/howto/step2.svg'"));
});
