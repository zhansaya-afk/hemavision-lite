// Страница расчёта: снимки + файлы разметки → таблица CSV. Уровни риска на экран не выводятся.

import { loadFile } from './camera.js';
import { validateModel } from './risk.js';
import { APP_VERSION, parseExport, sha256 } from './marking.js';
import { scoreMark, toCsv } from './score.js';

const $ = (s) => document.querySelector(s);
let model = null, modelSha = '', csv = '';

function fail(text) {
  $('#err').textContent = text;
  $('#err').hidden = !text;
}

const refresh = () => {
  $('#run').disabled = !(model && $('#finished').checked && $('#photos').files.length && $('#marks').files.length);
};
for (const id of ['#finished', '#photos', '#marks']) {
  $(id).addEventListener('change', () => { csv = ''; $('#result').hidden = true; fail(''); refresh(); });
}

$('#run').addEventListener('click', async () => {
  $('#run').disabled = true;
  fail('Считаем…');
  try {
    const exports = [];
    for (const f of $('#marks').files) {
      const buf = await f.arrayBuffer();
      try { exports.push({ ...parseExport(new TextDecoder().decode(buf)), sum: await sha256(buf) }); } catch (e) { throw new Error(`${f.name}: ${e.message}`); }
    }
    const seen = new Set();
    for (const e of exports) for (const m of e.marks) {
      const k = `${e.role}:${m.sha256}`;
      if (seen.has(k)) throw new Error(`снимок ${m.file} есть в двух файлах разметки с одной ролью`);
      seen.add(k);
    }
    const primary = new Map(exports.filter((e) => e.role === 'primary').flatMap((e) => e.marks.map((m) => [m.sha256, e.marker])));
    const photos = new Map();
    for (const f of $('#photos').files) photos.set(await sha256(await f.arrayBuffer()), f);

    const rows = [], missing = [], notes = new Set();
    const canvas = document.createElement('canvas');
    for (const e of exports) for (const m of e.marks) {
      const file = photos.get(m.sha256);
      if (!file) { missing.push(m.file); continue; }
      await loadFile(file, canvas);
      const img = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
      const match = (await sha256(img.data)) === m.pixels_sha256;
      if (!match) notes.add('Часть снимков этот браузер прочитал не так, как при разметке (столбец pixels_match = false). Считайте в том же браузере, где размечали.');
      if (m.app_version !== APP_VERSION) notes.add(`Разметка сделана в версии ${m.app_version}, а расчёт идёт в ${APP_VERSION}.`);
      if (e.role === 'second' && primary.get(m.sha256) === e.marker) notes.add(`Исполнитель ${e.marker} разметил один и тот же снимок в обеих ролях: повторная разметка не независимая.`);
      rows.push({
        ...scoreMark(model, m, img), role: e.role, marker: e.marker, pixels_match: match, marked_at: m.marked_at,
        marks_app_version: m.app_version, score_app_version: APP_VERSION, model_version: model.version, model_sha256: modelSha, marks_sha256: e.sum,
      });
    }
    if (missing.length) throw new Error(`не выбраны снимки, на которые есть разметка: ${missing.length} шт., например ${missing[0]}`);
    const marked = new Set(exports.flatMap((e) => (e.role === 'primary' ? e.marks.map((m) => m.sha256) : [])));
    const without = [...photos.keys()].filter((k) => !marked.has(k)).length;
    if (without) notes.add(`Снимков без основной разметки: ${without}. В таблицу они не попали.`);
    csv = toCsv(rows);
    fail('');
    $('#count').textContent = `Посчитано строк: ${rows.length}. Уровни риска записаны в файл, на экране их нет.`;
    $('#notes').textContent = [...notes].join('\n');
    $('#notes').hidden = !notes.size;
    $('#result').hidden = false;
  } catch (e) {
    fail(`Не посчитано: ${e.message}`);
  }
  refresh();
});

$('#save').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `app_risk_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
});

const bytes = await (await fetch('model/model.json')).arrayBuffer();
const parsed = JSON.parse(new TextDecoder().decode(bytes));
if (validateModel(parsed).length) fail('Файл модели повреждён.');
else { model = parsed; modelSha = await sha256(bytes); }
$('#version').textContent = `HemaVision Lite ${APP_VERSION}, модель ${parsed.version}`;
$('#model-sum').textContent = `SHA-256 модели: ${modelSha}`;
refresh();
