// AI Personalizer: офлайн-ассистент. Чистые функции, без DOM и без сети.
//
// 1) Личный план: правила по зоне риска по фото и ответам опроса (зону не меняют).
// 2) Ответы на вопросы: поиск по своей базе знаний (kb/ru.json, kb/kk.json, kb/en.json) —
//    TF-IDF по символьным n-граммам (устойчив к падежам и опечаткам; русский, казахский, английский).
// 3) Безопасность раньше поиска: красные флаги в тексте вопроса → срочный совет; слабое совпадение →
//    честное «не знаю», а не случайная тема. Названий лекарств и доз в базе нет.

const KK_LETTERS = /[әғқңөұүһі]/;
const CYRILLIC = /[а-я]/;
const LATIN = /[a-z]/;

/** Красные флаги в свободном тексте (рус./каз./англ.). */
export const RED_FLAG_PATTERNS = [
  /бол[иья]\S* в груди|грудь бол|давит в груди|кеуде\S* ауыр|кеудем ауыр|кеуде тұс|жүрег\S* шанш|жүрек тұс/,
  /обморок|потерял\S* сознани|теряю сознани|есін\S* тан|есінен тан|есім\S* айырыл/,
  /рвота с кровью|кровав\S* рвот|құсығ\S* қан|қан құс/,
  /ч[её]рн\S* стул|кровь в стуле|кровь в кале|қара нәжіс|нәжісте қан/,
  /сильн\S* кровотечени|кровотечени\S* не останавлива|кровь не останавлива|қан тоқтамай|көп қан кет/,
  /одышка в покое|задыхаюсь|не могу дышать|тыныс ала алмай|тыныс\S* тарыл/,
  /беремен\S*.*кровотечени|кровотечени\S*.*беремен|жүкті\S*.*қан кет/,
  // английский (М7): те же группы — грудь, обморок, кровь, дыхание, кровотечение при беременности
  /chest pain|pain in (my |the )?chest|chest (hurts|hurting|tightness|pressure)|pressure in (my |the )?chest|heart (hurts|pain)/,
  /\bfaint(ed|ing)?\b|passed out|pass out|lost consciousness|blacked out/,
  /vomit\S* blood|throwing up blood|blood in (my )?vomit/,
  /black stool|blood in (my |the )?(stool|poo|poop)|bloody stool|black poo/,
  /heavy bleeding|severe bleeding|bleeding (won t|will not|doesn t|does not) stop|can t stop (the )?bleeding/,
  /short\S* of breath at rest|can t breathe|cannot breathe|struggling to breathe|hard to breathe|difficulty breathing/,
  /pregnan\S*.*bleed|bleed\S*.*pregnan/,
];

// Служебные слова не несут темы: без них «как», «можно», «какая» не тянут вопрос к случайной теме.
export const STOPWORDS = new Set((
  'а и в во на не ни но да ли же бы то ну что как какой какая какое какие какую где когда куда зачем почему ' +
  'можно надо нужно ли это этот эта мне меня мой моя мои у я ты вы он она мы они его ее их с со к ко по о об ' +
  'за из от до для при про или если уже еще ещё очень всё все весь там тут так вот бывает есть быть будет ' +
  'сколько чем чего кто кого себя свой свою ' +
  'және мен сен сіз ол біз олар бұл осы сол не неге қалай қайда қашан қандай ма ме ба бе па пе бола болады ' +
  'керек ме ғой да де мен менің сенің оның маған саған бар жоқ ' +
  'a an the and or but is are am was were be been do does did i me my you your it its this that what how ' +
  'why when where which who can could should would will to of in on for with at by from about if so not ' +
  'no yes there have has had any some get much many often just also than then'
).split(' '));

/** Мысли о самоубийстве или самоповреждении — отдельный ответ с поддержкой и телефонами помощи. */
export const CRISIS_PATTERNS = [
  /не хочу жить|покончить с собой|суицид|убить себя|покончу с собой|жить не хочется|нет смысла жить|порезать себя/,
  /өмір сүргім келмейді|өзімді өлтір|өмірдің мәні жоқ|өзіме қол жұмса|суицид/,
  /don t want to live|kill myself|suicid|end my life|want to die|hurt myself|harm myself|self harm|no reason to live/,
];

export function isCrisis(text) {
  const s = normalize(text);
  return CRISIS_PATTERNS.some((re) => re.test(s));
}

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^0-9a-zа-яәғқңөұүһі*]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Язык вопроса: казахские буквы → kk; кириллица → ru (или kk, если интерфейс казахский); только латиница → en. */
export function detectLang(text, fallback = 'ru') {
  const s = normalize(text);
  if (KK_LETTERS.test(s)) return 'kk';
  if (CYRILLIC.test(s)) return fallback === 'kk' ? 'kk' : 'ru';
  if (LATIN.test(s)) return 'en';
  return fallback;
}

// Порядок слов свободный: «сильно болит грудь», «кеудем қатты ауырып тұр». Слово боли и место —
// не дальше 3 слов друг от друга, поэтому «кормлю грудью, болит голова» срочным не считается.
const NEAR_PAIRS = [
  // боль / давление в груди или сердце
  [/^(бол[иья]\S*|давит|давящ\S*|жжет|жжени\S*|колет|сжима\S*|ноет|ауыр(ып|ад\S*|ды\S*|са\S*|ат\S*|сын\S*|ған\S*)|шанш\S*|қысып|қысады|қысылып|сыздап)$/,
    /^(груд[иь]|грудн\S*|сердц(?!еб)\S*|кеуде\S*|жүрег\S*|жүрек\S*)$/],
  // одышка
  [/^(трудно|тяжело|тяжко|қиын\S*|тарыл\S*|жетпе\S*|алмай\S*)$/, /^(дышать|дышу|тыныс\S*|дем|демім|демі|демің|деміңіз)$/],
];
const EXTRA_FLAGS = /не хватает воздуха|задыха|ентіг|талып қал|ес\S* тан(ып|ды|дым|дың|ған|ады)|естен тан/;

function near(words, a, b, gap = 3) {
  for (let i = 0; i < words.length; i++) {
    if (!a.test(words[i])) continue;
    for (let j = Math.max(0, i - gap); j <= Math.min(words.length - 1, i + gap); j++) {
      if (j !== i && b.test(words[j])) return true;
    }
  }
  return false;
}

export function isUrgent(text) {
  const s = normalize(text);
  if (RED_FLAG_PATTERNS.some((re) => re.test(s)) || EXTRA_FLAGS.test(s)) return true;
  const words = s.split(' ');
  return NEAR_PAIRS.some(([a, b]) => near(words, a, b));
}

/** Символьные n-граммы (3 и 4) по словам с границами: «анемия» → « ан», «ане», … */
export function ngrams(text) {
  const out = new Map();
  for (const w of normalize(text).split(' ')) {
    if (!w || STOPWORDS.has(w)) continue;
    const p = ` ${w} `;
    for (const n of [3, 4]) {
      for (let i = 0; i + n <= p.length; i++) {
        const g = p.slice(i, i + n);
        out.set(g, (out.get(g) || 0) + 1);
      }
    }
  }
  return out;
}

function tfidf(counts, idf) {
  const v = new Map();
  let norm = 0;
  for (const [g, c] of counts) {
    const w = (1 + Math.log(c)) * (idf.get(g) || 0);
    if (w > 0) { v.set(g, w); norm += w * w; }
  }
  norm = Math.sqrt(norm) || 1;
  for (const [g, w] of v) v.set(g, w / norm);
  return v;
}

function cosine(a, b) {
  let s = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const [g, w] of small) { const x = big.get(g); if (x) s += w * x; }
  return s;
}

/** Основы слов (первые 4 буквы значимых слов): «якорь» — хотя бы одна общая основа с темой. */
export function stems(text) {
  const out = new Set();
  for (const w of normalize(text).split(' ')) if (w.length >= 3 && !STOPWORDS.has(w)) out.add(w.slice(0, 4));
  return out;
}

/** Индекс базы знаний: каждая формулировка вопроса — отдельный документ. */
export function buildIndex(kb) {
  const docs = [];
  const topicStems = new Map();
  for (const t of kb.topics) {
    const st = new Set();
    for (const q of [t.title, ...t.q]) {
      docs.push({ id: t.id, counts: ngrams(q) });
      for (const x of stems(q)) st.add(x);
    }
    topicStems.set(t.id, st);
  }
  const df = new Map();
  for (const d of docs) for (const g of d.counts.keys()) df.set(g, (df.get(g) || 0) + 1);
  const idf = new Map();
  for (const [g, n] of df) idf.set(g, Math.log((1 + docs.length) / (1 + n)) + 1);
  for (const d of docs) d.vec = tfidf(d.counts, idf);
  return { kb, idf, docs, topicStems };
}

/**
 * Лучшие темы по вопросу: [{ id, score }] по убыванию, одна запись на тему.
 * Тема без общей основы слова с вопросом не рассматривается: совпадение обрывков слов — не смысл.
 */
export function search(index, question, k = 3) {
  const q = tfidf(ngrams(question), index.idf);
  const qs = stems(question);
  const best = new Map();
  for (const d of index.docs) {
    const ts = index.topicStems.get(d.id);
    if (![...qs].some((x) => ts.has(x))) continue;
    const s = cosine(q, d.vec);
    if (s > (best.get(d.id) || 0)) best.set(d.id, s);
  }
  return [...best].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score).slice(0, k);
}

export const THRESHOLD = 0.22;

/**
 * Ответ на вопрос. indexes = { ru, kk, en }; ctx = { lang, dynamic(id, lang) → текст }.
 * Возвращает { type: 'urgent' | 'topic' | 'fallback', lang, id?, text, score?, suggestions: [id] }.
 */
export function answer(indexes, question, ctx = {}) {
  const first = answerIn(indexes, question, ctx, detectLang(question, ctx.lang || 'ru'));
  if (first.type === 'crisis' || first.type === 'urgent') return first;
  if (first.type !== 'fallback' || !normalize(question)) return first;
  // казахский вопрос без особых букв («балама 4 жас») — пробуем другую кириллическую базу
  if (first.lang === 'en') return first;
  const other = first.lang === 'ru' ? 'kk' : 'ru';
  if (!indexes[other]) return first;
  const second = answerIn(indexes, question, ctx, other);
  return second.type === 'topic' ? second : first;
}

function answerIn(indexes, question, ctx, lang) {
  const idx = indexes[lang] || indexes.ru;
  const kb = idx.kb;
  if (!normalize(question)) return { type: 'fallback', lang, text: kb.fallback, suggestions: [] };
  if (isCrisis(question)) return { type: 'crisis', lang, text: kb.crisis, suggestions: [] };
  if (isUrgent(question)) return { type: 'urgent', lang, text: kb.urgent, suggestions: ['cbc'] };
  const hits = search(idx, question);
  const top = hits[0];
  if (!top || top.score < THRESHOLD) {
    return { type: 'fallback', lang, text: kb.fallback, score: top ? top.score : 0, suggestions: hits.map((h) => h.id) };
  }
  const topic = kb.topics.find((t) => t.id === top.id);
  const text = topic.a === 'dynamic' && ctx.dynamic ? ctx.dynamic(topic.id, lang) : topic.a;
  return { type: 'topic', lang, id: topic.id, text, score: top.score, suggestions: hits.slice(1).map((h) => h.id) };
}

/**
 * Личный план после результата: ключи текстов по порядку важности.
 * zone — из risk.assess (здесь не меняется); ev — personalizer.evaluateSurvey; survey — ответы.
 */
export function personalPlan(zone, ev, survey) {
  const plan = [];
  if (ev.redFlags.length) plan.push('plan.urgent');
  if (zone === 'na') plan.push('plan.retake');
  else if (zone === 'high') plan.push('plan.cbc_high');
  else if (zone === 'mid') plan.push('plan.cbc_mid');
  else if (ev.symptoms.length) plan.push('plan.cbc_low_symptoms');
  else plan.push('plan.cbc_low');
  if (ev.symptoms.includes('periods')) plan.push('plan.periods');
  if (ev.notes.includes('survey.pregnant_unknown_note')) plan.push('plan.pregnant');
  if (zone === 'mid' || zone === 'high' || ev.symptoms.length) plan.push('plan.no_pills', 'plan.food');
  if (zone !== 'na') plan.push('plan.report');
  return plan;
}
