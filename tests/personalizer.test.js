import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSurvey, advice } from '../src/personalizer.js';

const base = { age: 30, sex: 'f', pregnant: 'no', weak: false, breath: false, dizzy: false, periods: false, chest: false, stool: false, faint: false };

test('возраст до 5 лет → отказ', () => {
  assert.equal(evaluateSurvey({ ...base, age: 4 }).refuse, 'survey.refuse_u5');
});

test('красные флаги → плашка; анализ не блокируется', () => {
  const s = evaluateSurvey({ ...base, chest: true, stool: true });
  assert.deepEqual(s.redFlags, ['chest', 'stool']);
  assert.equal(s.refuse, null);
});

test('5–17 лет и беременность → отказ без зоны (М4), красные флаги сохраняются', () => {
  assert.equal(evaluateSurvey({ ...base, age: 5 }).refuse, 'survey.refuse_minor');
  assert.equal(evaluateSurvey({ ...base, age: 17 }).refuse, 'survey.refuse_minor');
  assert.equal(evaluateSurvey({ ...base, age: 18 }).refuse, null);
  assert.equal(evaluateSurvey({ ...base, pregnant: 'yes' }).refuse, 'survey.refuse_pregnant');
  assert.equal(evaluateSurvey({ ...base, sex: 'm', pregnant: 'yes' }).refuse, null);
  assert.deepEqual(evaluateSurvey({ ...base, age: 15, chest: true }).redFlags, ['chest']);
  assert.deepEqual(evaluateSurvey({ ...base, pregnant: 'yes', faint: true }).redFlags, ['faint']);
  assert.deepEqual(evaluateSurvey({ ...base, age: 3, stool: true }).redFlags, ['stool']);
});

test('беременность «не знаю» → предупреждение, не отказ', () => {
  const s = evaluateSurvey({ ...base, pregnant: 'unknown' });
  assert.equal(s.refuse, null);
  assert.deepEqual(s.notes, ['survey.pregnant_unknown_note']);
  assert.deepEqual(evaluateSurvey(base).notes, []);
});

test('месячные не учитываются у мужчин', () => {
  assert.deepEqual(evaluateSurvey({ ...base, sex: 'm', periods: true }).symptoms, []);
});

test('зона по фото не меняется: совет зависит от зоны, симптомы только добавляют текст', () => {
  const many = evaluateSurvey({ ...base, weak: true, breath: true });
  assert.ok(advice('low', many).includes('res.advice_low'));
  assert.ok(advice('low', many).includes('res.symptoms_boost'));
  assert.ok(!advice('low', evaluateSurvey({ ...base, weak: true })).includes('res.symptoms_boost'));
  assert.deepEqual(advice('na', many), ['res.advice_na']);
  assert.equal(advice('high', evaluateSurvey({ ...base, faint: true }))[0], 'survey.redflag_title');
});
