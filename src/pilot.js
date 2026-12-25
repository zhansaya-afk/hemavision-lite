// Экран разметки для пилота. Модель сюда не подключена: уровень риска не считается, не показывается и не сохраняется.

import { loadFile } from './camera.js';
import { createRoi } from './roi.js';
import { APP_VERSION, UNMARKABLE, buildExport, buildQueue, encodeMask, parseName, sha256, validMarker } from './marking.js';
import { addMark, deleteMarks, listMarks } from './pilot-store.js';

const $ = (s) => document.querySelector(s);
const photo = document.createElement('canvas');
const session = { marker: '', role: 'primary', queue: [], total: 0, exported: false };
let roi = null;

function show(name) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.dataset.screen !== name;
  window.scrollTo(0, 0);
}

function fail(el, text) {
  el.textContent = text;
  el.hidden = !text;
}

const mine = async () => (await listMarks()).filter((r) => r.marker === session.marker && r.role === session.role);

/* ---------- начало ---------- */

function pickRole(role) {
  session.role = role;
  $('#role-primary').classList.toggle('on', role === 'primary');
  $('#role-second').classList.toggle('on', role === 'second');
  $('#role-note').hidden = role !== 'second';
}
$('#role-primary').addEventListener('click', () => pickRole('primary'));
$('#role-second').addEventListener('click', () => pickRole('second'));

const ready = () => validMarker($('#marker').value.trim()) && $('#blind').checked;
const refresh = () => { $('#files').disabled = !ready(); $('#files-btn').classList.toggle('off', !ready()); };
$('#marker').addEventListener('input', refresh);
$('#blind').addEventListener('change', refresh);

$('#files').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  const err = $('#start-err');
  session.marker = $('#marker').value.trim();
  fail(err, 'Читаем снимки…');
  try {
    const photos = [];
    for (const file of files) {
      const id = parseName(file.name);
      if (id) photos.push({ file, n: id.n, sha256: await sha256(await file.arrayBuffer()) });
    }
    if (!photos.length) { fail(err, 'Нет подходящих снимков. Нужны файлы приложения сбора из папки pilot/images.'); return; }
    const done = new Set((await mine()).map((r) => r.sha256));
    const { total, queue } = buildQueue(photos, session.role, done);
    session.total = total;
    session.queue = queue;
    session.exported = false;
    if (!total) { fail(err, 'Среди выбранных файлов нет снимков 1.'); return; }
    const skipped = files.length - photos.length;
    fail(err, '');
    $('#skipped').textContent = skipped ? `Пропущено посторонних файлов: ${skipped}.` : '';
    await next();
  } catch {
    fail(err, 'Не получилось прочитать снимки. Выберите их ещё раз.');
  }
});

/* ---------- разметка ---------- */

function setMode(m) {
  roi.setMode(m);
  $('#mode-lid').classList.toggle('on', m === 'lid');
  $('#mode-sclera').classList.toggle('on', m === 'sclera');
}

function showUnmarkable(on) {
  $('#unmarkable').hidden = !on;
  $('#cannot').hidden = on;
}

async function next() {
  if (!session.queue.length) { await finish(); return; }
  const item = session.queue[0];
  fail($('#roi-err'), '');
  try {
    await loadFile(item.file, photo);
  } catch {
    fail($('#start-err'), `Файл ${item.file.name} не открылся. Проверьте его и выберите снимки снова: готовая разметка сохранена.`);
    show('start');
    return;
  }
  const old = $('#roi-draw');
  const fresh = old.cloneNode(false);   // новый холст без старых обработчиков
  old.replaceWith(fresh);
  let autoSwitch = true;
  roi = createRoi($('#roi-photo'), fresh, photo);
  setMode('lid');
  roi.onChange = (c) => {
    $('#roi-step').textContent = `1. Проведите по розовой внутренней части нижнего века${c.lid ? ' ✓' : ''}\n2. Коснитесь белка сбоку от радужки${c.sclera ? ' ✓' : ''}`;
    if (autoSwitch && c.lid && !c.sclera && roi.getMode() === 'lid') { autoSwitch = false; setMode('sclera'); }
  };
  $('#number').textContent = `Снимок ${session.total - session.queue.length + 1} из ${session.total}`;
  showUnmarkable(false);
  setBusy(false);
  show('mark');
}

function setBusy(on) {
  for (const b of document.querySelectorAll('[data-screen="mark"] button')) b.disabled = on;
}

$('#mode-lid').addEventListener('click', () => setMode('lid'));
$('#mode-sclera').addEventListener('click', () => setMode('sclera'));
$('#roi-undo').addEventListener('click', () => roi.undo());
$('#roi-reset').addEventListener('click', () => { roi.reset(); setMode('lid'); });
$('#cannot').addEventListener('click', () => showUnmarkable(true));
$('#cannot-back').addEventListener('click', () => showUnmarkable(false));

async function save(fields) {
  const item = session.queue[0];
  setBusy(true);
  try {
    const { width, height } = photo;
    const px = photo.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
    await addMark({
      key: `${session.role}:${session.marker}:${item.sha256}`, marker: session.marker, role: session.role,
      file: item.file.name, sha256: item.sha256, width, height, pixels_sha256: await sha256(px),
      marked_at: new Date().toISOString(), app_version: APP_VERSION, ...fields,
    });
  } catch {
    setBusy(false);
    fail($('#roi-err'), 'Разметка не сохранилась. Проверьте место на диске и нажмите ещё раз.');
    return;
  }
  session.queue.shift();
  await next();
}

$('#roi-done').addEventListener('click', () => {
  const c = roi.counts();
  if (!c.lid) { fail($('#roi-err'), 'Отметьте веко.'); setMode('lid'); return; }
  if (!c.sclera) { fail($('#roi-err'), 'Отметьте белок глаза.'); setMode('sclera'); return; }
  const m = roi.masks();
  save({ status: 'marked', lid: encodeMask(m.lid), sclera: encodeMask(m.sclera) });
});

for (const [reason, label] of Object.entries(UNMARKABLE)) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn'; b.textContent = label; b.dataset.reason = reason;
  b.addEventListener('click', () => save({ status: 'unmarkable', reason }));
  $('#reasons').append(b);
}

/* ---------- конец ---------- */

async function finish() {
  const n = (await mine()).length;
  $('#done-count').textContent = `Размечено снимков: ${n}.`;
  $('#sum').textContent = '';
  $('#clear').disabled = !session.exported;
  resetClear();
  show('done');
}

$('#export').addEventListener('click', async () => {
  const text = JSON.stringify(buildExport(await mine(), session));
  const bytes = new TextEncoder().encode(text);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/json' }));
  a.download = `marks_${session.role}_${session.marker}_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  session.exported = true;
  $('#clear').disabled = false;
  $('#sum').textContent = `Контрольная сумма файла (SHA-256), запишите её в журнал: ${await sha256(bytes)}`;
});

let armed = false;
function resetClear() { armed = false; $('#clear').textContent = 'Удалить разметку из браузера'; }
$('#clear').addEventListener('click', async () => {
  if (!armed) { armed = true; $('#clear').textContent = 'Файл точно сохранён? Нажмите ещё раз, чтобы удалить'; return; }
  await deleteMarks((await mine()).map((r) => r.key));
  resetClear();
  show('start');
});
$('#more').addEventListener('click', () => show('start'));

$('#version').textContent = `HemaVision Lite ${APP_VERSION}, разметка для пилота`;
pickRole('primary');
refresh();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
