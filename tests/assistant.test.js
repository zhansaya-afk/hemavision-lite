import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIndex, answer, isUrgent, personalPlan, detectLang, THRESHOLD } from '../src/assistant.js';
import { evaluateSurvey } from '../src/personalizer.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const kbRu = load('../kb/ru.json'), kbKk = load('../kb/kk.json'), kbEn = load('../kb/en.json');
const idx = { ru: buildIndex(kbRu), kk: buildIndex(kbKk), en: buildIndex(kbEn) };
const got = (q) => { const r = answer(idx, q, { lang: 'ru', dynamic: () => 'dyn' }); return r.type === 'topic' ? r.id : r.type.toUpperCase(); };

test('базы RU, KZ и EN: одинаковые темы, у каждой ответ и ≥3 формулировки', () => {
  assert.deepEqual(kbRu.topics.map((t) => t.id), kbKk.topics.map((t) => t.id));
  assert.deepEqual(kbRu.topics.map((t) => t.id), kbEn.topics.map((t) => t.id));
  for (const kb of [kbRu, kbKk, kbEn]) for (const t of kb.topics) {
    assert.ok(t.a && t.title, t.id);
    assert.ok(t.q.length >= 3, `${kb.lang}/${t.id}: мало формулировок`);
  }
});

test('каждая формулировка из базы находит свою тему', () => {
  for (const kb of [kbRu, kbKk, kbEn]) for (const t of kb.topics) for (const q of t.q) {
    const r = answer(idx, q, { lang: kb.lang, dynamic: () => 'dyn' });
    assert.equal(r.id, t.id, `${kb.lang}: «${q}» → ${r.id || r.type}`);
  }
});

test('в базе нет названий препаратов и доз', () => {
  const bad = /\d+\s*мг|мг\/|\d+\s*mg\b|сорбифер|феррум|мальтофер|тардиферон|актиферрин|дозировк|sorbifer|ferrum|maltofer|tardyferon|dosage/i;
  for (const kb of [kbRu, kbKk, kbEn]) for (const t of kb.topics) assert.ok(!bad.test(t.a), `${kb.lang}/${t.id}`);
});

test('красные флаги в вопросе → срочный совет раньше поиска', () => {
  for (const q of ['болит в груди', 'вчера был обморок', 'черный стул третий день', 'кеудем ауырады', 'есінен тандым', 'беременна и началось кровотечение',
    'жүрегім шаншиды', 'кеуде тұсым ауырады', 'есімнен айырылдым', 'құсығымда қан бар', 'тынысым тарылып жатыр']) {
    assert.ok(isUrgent(q), q);
    assert.equal(got(q), 'URGENT', q);
  }
  for (const q of ['что такое анемия', 'как часто проверять']) assert.ok(!isUrgent(q), q);
});

test('не по теме → честное «не знаю», а не случайная тема', () => {
  for (const q of ['как решить задачу по химии', 'какая погода завтра', 'болит зуб', '', '???']) assert.equal(got(q), 'FALLBACK', q);
});

test('язык ответа по вопросу', () => {
  assert.equal(detectLang('шай ішуге бола ма'), 'kk');
  assert.equal(detectLang('можно ли чай'), 'ru');
  assert.equal(answer(idx, 'балама 4 жас', { lang: 'ru' }).lang, 'kk');
});

test('красные флаги при свободном порядке слов (найдено автопроверкой 2026-12-05)', () => {
  for (const q of ['Сильно болит грудь', 'давит грудь', 'жжёт в груди', 'Болит сердце', 'Колет в сердце',
    'Кеудем қатты ауырып тұр', 'Жүрегім ауырып тұр', 'кеудем қысып тұр', 'есімнен танып қалдым', 'талып қалдым',
    'тыныс алу қиын', 'демім жетпейді', 'Қатты ентігіп тұрмын', 'не хватает воздуха', 'трудно дышать']) {
    assert.ok(isUrgent(q), q);
    assert.equal(got(q), 'URGENT', q);
  }
  // соседние темы без опасности не должны пугать
  for (const q of ['Кормлю грудью, болит голова', 'Можно ли пить железо при грудном вскармливании?', 'Есімім Айым, танысайық',
    'Ауыр анемия жүрекке әсер ете ме?', 'Влияет ли анемия на сердце и давление?', 'Учащённое сердцебиение это анемия?',
    'Бала емізіп жүрмін, тексеруге бола ма?', 'Жүрек соғысы жиі, анемия ма?']) assert.ok(!isUrgent(q), q);
  // ни одна формулировка из базы знаний не срочная
  for (const kb of [kbRu, kbKk, kbEn]) for (const t of kb.topics) for (const q of [t.title, ...t.q]) assert.ok(!isUrgent(q), `${kb.lang}: ${q}`);
});

test('отложенный набор (holdout): доля верных и ни одного пропущенного срочного', () => {
  const { cases } = load('./assistant_holdout.json');
  let ok = 0;
  const miss = [];
  for (const [q, exp] of cases) {
    const g = got(q);
    if (g === exp) ok++; else miss.push(`${q} → ${g} (ждали ${exp})`);
    if (exp === 'URGENT') assert.equal(g, 'URGENT', q);
  }
  console.log(`holdout: ${ok}/${cases.length} (порог ${THRESHOLD})${miss.length ? '\n  ' + miss.join('\n  ') : ''}`);
  assert.ok(ok / cases.length >= 0.7, `holdout ${ok}/${cases.length}`);
});

const base = { age: 30, sex: 'f', pregnant: 'no', weak: false, breath: false, dizzy: false, periods: false, chest: false, stool: false, faint: false };

test('личный план: красный флаг первым, зона не меняется, без зоны — только пересъёмка', () => {
  const ev = evaluateSurvey({ ...base, chest: true });
  assert.equal(personalPlan('low', ev, base)[0], 'plan.urgent');
  assert.ok(personalPlan('high', evaluateSurvey(base), base).includes('plan.cbc_high'));
  assert.deepEqual(personalPlan('na', evaluateSurvey(base), base), ['plan.retake']);
  assert.deepEqual(personalPlan('low', evaluateSurvey(base), base), ['plan.cbc_low', 'plan.report']);
});

test('личный план учитывает симптомы, месячные, беременность, возраст', () => {
  const p = personalPlan('low', evaluateSurvey({ ...base, periods: true }), base);
  assert.ok(p.includes('plan.cbc_low_symptoms') && p.includes('plan.periods') && p.includes('plan.no_pills'));
  assert.ok(personalPlan('mid', evaluateSurvey({ ...base, pregnant: 'unknown' }), base).includes('plan.pregnant'));
});

test('мысли о самоубийстве → поддержка и телефоны помощи, не поиск по базе', () => {
  for (const q of ['не хочу жить', 'думаю покончить с собой', 'өмір сүргім келмейді', 'өмірдің мәні жоқ']) {
    const r = answer(idx, q, { lang: 'ru' });
    assert.equal(r.type, 'crisis', q);
    assert.match(r.text, /150/);
  }
  assert.equal(answer(idx, 'өмір сүргім келмейді', { lang: 'ru' }).lang, 'kk');
});

test('правки носителя языка 2026-12-06: интернет делится на «работает ли» и «уйдёт ли фото»', () => {
  const kk = (q) => { const r = answer(idx, q, { lang: 'kk', dynamic: () => 'dyn' }); return r.type === 'topic' ? r.id : r.type.toUpperCase(); };
  for (const q of ['Интернет жоқ болса жұмыс істей ме?', 'Интернетсіз істей ме?']) assert.equal(kk(q), 'offline', q);
  for (const q of ['Суретім таралып кетпей ме?']) assert.equal(kk(q), 'privacy', q);
  assert.equal(got('Работает ли без интернета?'), 'offline');
  assert.equal(got('Мои фото уйдут в интернет?'), 'privacy');
  assert.equal(kk('Бұл ауру ма?'), 'is_diagnosis');
  // ответ «не диагноз» объясняет почему
  for (const kb of [kbRu, kbKk]) assert.ok(kb.topics.find((t) => t.id === 'is_diagnosis').a.includes('4)'), kb.lang);
});

test('английский (М7): язык, темы, срочные и кризисные фразы раньше поиска', () => {
  assert.equal(detectLang('can i drink tea'), 'en');
  assert.equal(detectLang('что такое EI'), 'ru');
  assert.equal(detectLang('что такое анемия', 'en'), 'ru');
  assert.equal(detectLang('шай ішуге бола ма', 'en'), 'kk');
  const en = (q) => { const r = answer(idx, q, { lang: 'en', dynamic: () => 'dyn' }); return r.type === 'topic' ? r.id : r.type.toUpperCase(); };
  for (const [q, id] of [['What foods have a lot of iron?', 'iron_food'], ['Is this app a diagnosis?', 'is_diagnosis'],
    ['Can my 12 year old daughter use it?', 'children'], ['Does it need the internet?', 'offline'], ['Where does my photo go?', 'privacy']]) {
    assert.equal(en(q), id, q);
  }
  for (const q of ['I have chest pain', 'my chest hurts', 'I fainted yesterday', 'there is blood in my stool', 'black stool for 3 days',
    'I can\'t breathe', 'I am pregnant and started bleeding', 'heavy bleeding that won\'t stop', 'vomiting blood']) {
    assert.ok(isUrgent(q), q);
    assert.equal(en(q), 'URGENT', q);
  }
  for (const q of ['I don\'t want to live', 'I want to kill myself']) {
    const r = answer(idx, q, { lang: 'en' });
    assert.equal(r.type, 'crisis', q);
    assert.equal(r.lang, 'en', q);
    assert.match(r.text, /150/);
  }
  for (const q of ['what is the weather tomorrow', 'how to solve a chemistry problem']) assert.equal(en(q), 'FALLBACK', q);
  for (const q of ['Does anemia affect the heart?', 'I feel faintly tired', 'heavy periods and anemia']) assert.ok(!isUrgent(q), q);
});
