// Расчёт уровня риска по сохранённой разметке. Чистые функции, без DOM.
// Шаги и порядок те же, что в app.js → analyze(): своих порогов и правил здесь нет.

import { fromImageData, extractFeatures } from './features.js';
import { roiCheck, sharpnessGrade, toGray, maskBBox } from './quality.js';
import { assess } from './risk.js';
import { decodeMask, parseName } from './marking.js';

/** Снимок (ImageData) + две маски → { zone, p, reasons, sharpness, features }. */
export function scoreMasks(model, imageData, lid, sclera) {
  const { data, width, height } = imageData;
  const img = fromImageData(imageData);
  const features = extractFeatures(img, lid, sclera);
  const a = assess(model, features, roiCheck(img, lid, sclera, features));
  const sharpness = sharpnessGrade(toGray(data, width * height), width, height, maskBBox(lid, width));
  return { zone: a.zone, p: a.p, reasons: a.reasons, sharpness, features: features[model.feature_set || 'wb'] };
}

/** Одна запись разметки → строка таблицы. Неразмеченный снимок остаётся в таблице как отказ. */
export function scoreMark(model, mark, imageData) {
  const id = parseName(mark.file);
  const row = { patient_id: id.pid, eye: id.eye, photo: id.n, file: mark.file, status: mark.status };
  if (mark.status !== 'marked') {
    return { ...row, zone: 'na', p: null, reasons: [`unmarkable.${mark.reason}`], sharpness: '', features: null };
  }
  const { width, height } = imageData;
  if (mark.width !== width || mark.height !== height) throw new Error(`размер снимка не совпал с разметкой: ${mark.file}`);
  const n = width * height;
  return { ...row, ...scoreMasks(model, imageData, decodeMask(mark.lid, n), decodeMask(mark.sclera, n)) };
}

export const COLUMNS = ['patient_id', 'eye', 'photo', 'file', 'role', 'marker', 'status', 'zone', 'p', 'reasons', 'sharpness',
  'EI_p50', 'a_p50', 'pixels_match', 'marked_at', 'marks_app_version', 'score_app_version', 'model_version', 'model_sha256', 'marks_sha256'];

const cell = (x) => {
  const s = x === null || x === undefined ? '' : String(x);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(rows) {
  const line = (r) => COLUMNS.map((c) => {
    if (c === 'reasons') return cell(r.reasons.join(';'));
    if (c === 'EI_p50' || c === 'a_p50') return cell(r.features && r.features[c]);
    return cell(r[c]);
  }).join(',');
  return [COLUMNS.join(','), ...rows.map(line)].join('\n') + '\n';
}
