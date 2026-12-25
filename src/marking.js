// Разметка снимков для пилота: чистые функции, без DOM, без модели и без расчёта риска.
// Экран — pilot.html (src/pilot.js); уровень риска потом считает отдельная страница pilot-score.html.

export const APP_VERSION = '1.4.0';
export const FORMAT = 'hemavision-marks-1';

/** Доля снимков 1, которые независимо размечает второй исполнитель (протокол, п. 6а). */
export const SECOND_SHARE = 0.2;

/** Почему снимок нельзя разметить. Такой снимок не выбрасывается: в расчёте это отказ. */
export const UNMARKABLE = { lid: 'Веко не видно', sclera: 'Белок не видно', blur: 'Снимок размыт' };

/** Имя файла приложения сбора: P1a2b3c_R_1.png → { pid, eye, n }. Чужое имя → null. */
export function parseName(name) {
  const m = /^(P[0-9a-f]{6})_([LR])_([1-9]\d*)\.png$/.exec(name);
  return m ? { pid: m[1], eye: m[2], n: Number(m[3]) } : null;
}

/** Код исполнителя, а не ФИО: латиница и цифры, до 8 знаков. */
export const validMarker = (s) => /^[A-Za-z0-9]{1,8}$/.test(s);

/** Случайная целая 0..n-1 без смещения. */
function randomInt(n) {
  const buf = new Uint32Array(1);
  const lim = Math.floor(2 ** 32 / n) * n;
  do globalThis.crypto.getRandomValues(buf); while (buf[0] >= lim);
  return buf[0] % n;
}

/** Новый массив в случайном порядке (Фишер–Йетс). */
export function shuffle(items, rnd = randomInt) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Снимки для второго исполнителя: SECOND_SHARE от снимков 1, с округлением вверх.
 * Отбор — по порядку SHA-256 файла: от имени, исполнителя и вида снимка не зависит,
 * а при том же наборе файлов повторяется, поэтому выбрать «удобные» снимки нельзя.
 */
export function secondSample(photos, share = SECOND_SHARE) {
  const first = photos.filter((p) => p.n === 1).sort((a, b) => (a.sha256 < b.sha256 ? -1 : 1));
  return first.slice(0, Math.ceil(first.length * share));
}

/**
 * Очередь разметки: нужные роли снимки без повторов и без уже размеченных, в случайном порядке.
 * done — множество sha256, которые этот исполнитель уже разметил.
 */
export function buildQueue(photos, role, done = new Set(), rnd = randomInt) {
  const seen = new Set();
  const unique = photos.filter((p) => !seen.has(p.sha256) && seen.add(p.sha256));
  const need = role === 'second' ? secondSample(unique) : unique;
  return { total: need.length, queue: shuffle(need.filter((p) => !done.has(p.sha256)), rnd) };
}

/** Маска 0/1 → длины серий, первая серия — нули. */
export function encodeMask(mask) {
  const runs = [];
  let value = 0, len = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === value) { len++; continue; }
    runs.push(len);
    value = mask[i]; len = 1;
  }
  runs.push(len);
  return runs;
}

export function decodeMask(runs, size) {
  const ok = Array.isArray(runs) && runs.every((r) => Number.isInteger(r) && r >= 0) && runs.reduce((s, r) => s + r, 0) === size;
  if (!ok) throw new Error('маска повреждена');
  const mask = new Uint8Array(size);
  let at = 0;
  runs.forEach((r, k) => { if (k % 2) mask.fill(1, at, at + r); at += r; });
  return mask;
}

/** Файл разметки: только отметки и служебные поля. */
export function buildExport(records, { marker, role }, now = new Date()) {
  return {
    format: FORMAT, app_version: APP_VERSION, marker, role, exported_at: now.toISOString(),
    marks: records.map(({ key, ...r }) => r).sort((a, b) => (a.file < b.file ? -1 : 1)),
  };
}

/** Проверка файла разметки перед расчётом. Возвращает разобранный объект или бросает понятную ошибку. */
export function parseExport(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('это не файл разметки'); }
  if (!d || d.format !== FORMAT || !Array.isArray(d.marks)) throw new Error('это не файл разметки');
  if (!['primary', 'second'].includes(d.role) || !validMarker(d.marker)) throw new Error('нет кода или роли исполнителя');
  const seen = new Set();
  for (const m of d.marks) {
    if (!parseName(String(m.file)) || !/^[0-9a-f]{64}$/.test(m.sha256)) throw new Error('запись без имени или контрольной суммы снимка');
    if (seen.has(m.sha256)) throw new Error(`снимок размечен дважды: ${m.file}`);
    seen.add(m.sha256);
  }
  return d;
}

/** SHA-256 байтов в шестнадцатеричном виде. */
export async function sha256(bytes) {
  const h = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
