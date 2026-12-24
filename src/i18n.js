// Тексты интерфейса по ключам: i18n/ru.json, i18n/kk.json, i18n/en.json. Нет ключа → берём ru.

export const LANGS = ['kk', 'ru', 'en'];
const dict = {};
let lang = 'ru';

function stored() {
  try { return localStorage.getItem('hv.lang'); } catch { return null; }
}

export async function loadI18n() {
  for (const l of LANGS) {
    const r = await fetch(`i18n/${l}.json`);
    dict[l] = await r.json();
  }
  const s = stored();
  lang = LANGS.includes(s) ? s : 'ru';
}

export const getLang = () => lang;

export function setLang(l) {
  lang = LANGS.includes(l) ? l : 'ru';
  try { localStorage.setItem('hv.lang', lang); } catch { /* приватный режим — язык не запоминаем */ }
  document.documentElement.lang = lang;
  applyI18n();
}

/** Текст по ключу с подстановкой {x}. */
export function t(key, vars = {}) {
  return tIn(lang, key, vars);
}

/** Текст на заданном языке (ответ ассистента на языке вопроса). */
export function tIn(l, key, vars = {}) {
  const s = (dict[l] && dict[l][key]) || (dict.ru && dict.ru[key]) || key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

export function applyI18n(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const b of root.querySelectorAll('[data-lang]')) {
    b.classList.toggle('on', b.dataset.lang === lang);
    b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
  }
}

/** Причины отказа одной строкой: каждая — своё предложение; точку в конце ставит шаблон (иначе «.;» и «..»). */
export function joinReasons(texts) {
  return texts.map((s) => s.trim().replace(/\.$/, '')).join('. ');
}

/** Локаль для дат. */
export const dateLocale = (l = lang) => ({ kk: 'kk-KZ', ru: 'ru-RU', en: 'en-GB' }[l] || 'ru-RU');

/** Число: с запятой для RU/KZ, с точкой для EN. */
export function num(x, digits = 2, l = lang) {
  if (!Number.isFinite(x)) return '—';
  const s = x.toFixed(digits);
  return l === 'en' ? s : s.replace('.', ',');
}
