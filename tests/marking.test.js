import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import * as M from '../src/marking.js';
import { scoreMark, scoreMasks, toCsv, COLUMNS } from '../src/score.js';

globalThis.crypto ??= webcrypto;   // Node 18
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const model = JSON.parse(read('model/model.json'));
const hex = (i) => i.toString(16).padStart(64, '0');

/** Все модули, которые тянет за собой файл. */
function graph(path, seen = new Set()) {
  if (seen.has(path)) return seen;
  seen.add(path);
  const dir = new URL(`../${path}`, import.meta.url);
  for (const m of read(path).matchAll(/from '(\.[^']+)'/g)) {
    graph(new URL(m[1], dir).pathname.slice(new URL('../', import.meta.url).pathname.length), seen);
  }
  return seen;
}

/** Снимок 120×80: сверху белок, снизу веко, шум как у камеры. */
function picture(lidRgb) {
  const width = 120, height = 80, data = new Uint8ClampedArray(width * height * 4);
  const lid = new Uint8Array(width * height), sclera = new Uint8Array(width * height);
  let s = 1;
  const noise = () => { s = (s * 16807) % 2147483647; return (s % 9) - 4; };
  for (let i = 0; i < width * height; i++) {
    const y = (i / width) | 0, c = y < 40 ? [215, 210, 205] : lidRgb;
    const d = noise();
    for (let k = 0; k < 3; k++) data[4 * i + k] = c[k] + d;
    data[4 * i + 3] = 255;
    (y < 40 ? sclera : lid)[i] = 1;
  }
  return { img: { data, width, height }, lid, sclera };
}

test('страница разметки не подключает модель и расчёт риска', () => {
  const files = graph('src/pilot.js');
  assert.ok(files.has('src/marking.js') && files.has('src/roi.js'));
  for (const f of ['src/risk.js', 'src/score.js', 'app.js']) assert.ok(!files.has(f), f);
  for (const f of files) assert.ok(!read(f).includes('model.json'), f);
  assert.ok(!/model\.json|zone/.test(read('pilot.html')));
});

test('файлы пилота есть в офлайн-кэше', () => {
  const sw = read('sw.js');
  for (const f of ['pilot.html', 'pilot-score.html', 'styles/pilot.css', ...graph('src/pilot.js'), ...graph('src/pilot-score.js')]) {
    assert.ok(existsSync(new URL(`../${f}`, import.meta.url)) && sw.includes(`'${f}'`), f);
  }
});

test('имя файла приложения сбора', () => {
  assert.deepEqual(M.parseName('P1a2b3c_R_2.png'), { pid: 'P1a2b3c', eye: 'R', n: 2 });
  for (const s of ['IMG_1.png', 'P1a2b3c_R_0.png', 'P1a2b3c_R_1.jpg', 'P1a2b3c_R.png']) assert.equal(M.parseName(s), null, s);
});

test('маска кодируется и восстанавливается; повреждённая не принимается', () => {
  for (const m of [[0, 0, 1, 1, 0], [1, 1, 0], [0, 0], [1]]) {
    assert.deepEqual([...M.decodeMask(M.encodeMask(Uint8Array.from(m)), m.length)], m);
  }
  assert.throws(() => M.decodeMask([2, 2], 5));
  assert.throws(() => M.decodeMask([-1, 6], 5));
});

test('очередь: без повторов и готовых, порядок случайный, основная роль — все снимки', () => {
  const photos = Array.from({ length: 30 }, (_, i) => ({ n: (i % 3) + 1, sha256: hex(i) }));
  const { total, queue } = M.buildQueue([...photos, photos[0]], 'primary', new Set([hex(5)]));
  assert.equal(total, 30);
  assert.deepEqual(queue.map((p) => p.sha256).sort(), photos.map((p) => p.sha256).filter((s) => s !== hex(5)));
  assert.notDeepEqual(M.shuffle(photos), photos);
});

test('второй исполнитель: 20% снимков 1, выбор не меняется от порядка файлов и продолжения работы', () => {
  const photos = Array.from({ length: 33 }, (_, i) => ({ n: (i % 3) + 1, sha256: hex((i * 7) % 33) }));
  const pick = (list, done) => M.buildQueue(list, 'second', done);
  const a = pick(photos), b = pick([...photos].reverse());
  assert.equal(a.total, 3);   // 11 снимков 1 → ceil(2,2)
  assert.ok(a.queue.every((p) => p.n === 1));
  const ids = (q) => q.map((p) => p.sha256).sort();
  assert.deepEqual(ids(a.queue), ids(b.queue));
  const rest = pick(photos, new Set([a.queue[0].sha256]));
  assert.deepEqual([rest.total, rest.queue.length], [3, 2]);
});

test('файл разметки: проходит проверку, лишнего поля риска нет, чужой файл отклоняется', () => {
  const rec = { key: 'k', file: 'P1a2b3c_R_1.png', sha256: hex(1), status: 'unmarkable', reason: 'blur' };
  const d = M.buildExport([rec], { marker: 'R1', role: 'primary' });
  assert.deepEqual(M.parseExport(JSON.stringify(d)).marks, [{ file: rec.file, sha256: rec.sha256, status: 'unmarkable', reason: 'blur' }]);
  assert.throws(() => M.parseExport('[]'));
  assert.throws(() => M.parseExport(JSON.stringify({ ...d, marks: [rec, rec] })), /дважды/);
});

test('расчёт по сохранённой разметке = расчёт по исходным маскам', () => {
  const { img, lid, sclera } = picture([190, 90, 95]);
  const mark = { file: 'P1a2b3c_R_3.png', status: 'marked', width: 120, height: 80, lid: M.encodeMask(lid), sclera: M.encodeMask(sclera) };
  const row = scoreMark(model, mark, img), direct = scoreMasks(model, img, lid, sclera);
  assert.notEqual(row.zone, 'na');
  assert.deepEqual([row.zone, row.p, row.photo], [direct.zone, direct.p, 3]);
  assert.throws(() => scoreMark(model, { ...mark, width: 80, height: 120 }, img), /размер/);
});

test('отказ остаётся строкой таблицы, вероятности в нём нет', () => {
  const { img } = picture([190, 90, 95]);
  const row = scoreMark(model, { file: 'P1a2b3c_R_1.png', status: 'unmarkable', reason: 'lid' }, img);
  const [head, line] = toCsv([row]).trim().split('\n').map((l) => l.split(','));
  assert.deepEqual(head, COLUMNS);
  const get = (c) => line[head.indexOf(c)];
  assert.deepEqual([get('zone'), get('p'), get('reasons'), get('EI_p50')], ['na', '', 'unmarkable.lid', '']);
});
