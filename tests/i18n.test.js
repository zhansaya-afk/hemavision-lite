import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { joinReasons } from '../src/i18n.js';

const load = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const LANGS = ['ru', 'kk', 'en'];
const dicts = Object.fromEntries(LANGS.map((l) => [l, load(`i18n/${l}.json`)]));
const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('тексты интерфейса KZ / RU / EN: одинаковые ключи, ни одного пустого', () => {
  const keys = Object.keys(dicts.ru).sort();
  for (const l of LANGS) {
    assert.deepEqual(Object.keys(dicts[l]).sort(), keys, `${l}: набор ключей`);
    for (const k of keys) assert.ok(dicts[l][k].trim(), `${l}/${k} пустой`);
  }
});

test('подстановки {x} совпадают во всех языках', () => {
  for (const k of Object.keys(dicts.ru)) {
    for (const l of ['kk', 'en']) assert.deepEqual(vars(dicts[l][k]), vars(dicts.ru[k]), `${l}/${k}`);
  }
});

test('английский текст без кириллицы (не забыт непереведённый кусок)', () => {
  for (const [k, v] of Object.entries(dicts.en)) assert.ok(!/[а-яё]/i.test(v), `en/${k}: ${v}`);
  const kb = load('kb/en.json');
  for (const s of [kb.fallback, kb.urgent, kb.disclaimer, kb.crisis, ...kb.topics.flatMap((t) => [t.title, t.a, ...t.q])]) {
    assert.ok(!/[а-яё]/i.test(s), s);
  }
});

test('«не диагноз» и отказы есть на каждом языке', () => {
  for (const l of LANGS) {
    for (const k of ['common.footer', 'start.warning', 'rep.disclaimer_full', 'survey.refuse_u5_title',
      'survey.refuse_minor_title', 'survey.refuse_pregnant_title', 'survey.refuse_why']) assert.ok(dicts[l][k], `${l}/${k}`);
  }
  assert.match(dicts.en['common.footer'], /not a diagnosis/i);
});

test('каждый ключ текста, который берёт код, есть в словаре', () => {
  const code = ['app.js', 'index.html', 'src/personalizer.js', 'src/assistant.js', 'src/report.js', 'src/quality.js', 'src/risk.js']
    .map((p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')).join('\n');
  const used = new Set([...code.matchAll(/['"`]((?:survey|res|cam|roi|rep|plan|asst|about|start|common|hist|sys|qc|consent)\.[a-z0-9_]+)['"`]/g)].map((m) => m[1]));
  // ключи отказа — основа: код добавляет _title / _text
  for (const k of used) assert.ok(k in dicts.ru || (`${k}_title` in dicts.ru && `${k}_text` in dicts.ru), `нет ключа ${k}`);
});

test('офлайн-кэш содержит файлы всех трёх языков', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const l of LANGS) for (const p of [`i18n/${l}.json`, `kb/${l}.json`]) assert.ok(sw.includes(`'${p}'`), p);
});

test('причины отказа склеиваются без «.;» и «..» на всех языках, для любой пары причин', () => {
  const quality = readFileSync(new URL('../src/quality.js', import.meta.url), 'utf8');
  const keys = [...new Set([...quality.matchAll(/reasons\.push\('([^']+)'\)/g)].map((m) => m[1]))];
  assert.ok(keys.length >= 6);
  for (const l of LANGS) {
    for (const a of keys) for (const b of keys) {
      const list = a === b ? [a] : [a, b];
      const s = dicts[l]['res.advice_na'].replace('{reason}', joinReasons(list.map((k) => dicts[l][k])));
      assert.ok(!/\.\s*[;.,]/.test(s), `${l}: ${s}`);
    }
  }
});
