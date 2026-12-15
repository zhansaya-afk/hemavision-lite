"""Сравнение наборов признаков шкалы риска на одних фолдах (A — текущий, B — без L*).

Зачем: в обученной модели коэффициент L* отрицательный (темнее веко → выше риск), что противоречит
физиологии бледности. Гипотеза: L* ловит страну (кадры Индии темнее и там 71% анемии), а не анемию.

Проверка — та же, что в train_model.py: StratifiedGroupKFold по пациенту (фолды манифеста),
пороги зон — вложенной CV только на обучающих фолдах. Для каждого набора:
  * AUC общий, по Индии, по Италии (OOF общей модели) — бутстрэп по пациентам;
  * «внутри страны» — среднее AUC двух стран (страна не может помочь);
  * чувствительность / специфичность при p ≥ low (ДИ Уилсона), зоны (монотонность);
  * парная разница ΔAUC (B − A) — бутстрэп по пациентам;
  * модели, обученные и проверенные внутри одной страны (есть ли сигнал цвета в стране вообще);
  * базовая модель «только страна».
Пациенты и признаки в репозиторий не пишутся — только сводные цифры.

Запуск:  python tools/compare_features.py --manifest <manifest.csv> --data <корень> [--out model/feature_compare.md]
"""
import argparse
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

sys.path.insert(0, str(Path(__file__).resolve().parent))
import train_model as tm  # noqa: E402

SETS = {
    'A: EI, a*, L*, HHR (сейчас)': ['EI_p50', 'a_p50', 'L_p50', 'HHR'],
    'B: EI, a*, HHR (без L*)': ['EI_p50', 'a_p50', 'HHR'],
    # C добавлен после прогона A/B: в B коэффициент EI сменил знак на «краснее → риск выше» (EI и a* сильно
    # коррелируют). C — только признаки с физиологически верным знаком. Пост-хок вариант, не подбор под тест.
    'C: a*, HHR (без L* и EI)': ['a_p50', 'HHR'],
    # D добавлен после того, как увидели средние по странам: HHR в Индии ≈ 0 у всех (оттенок кадров вне окна ±10°),
    # в Италии ≈ 0,28 — то есть HHR почти флаг страны и чувствителен к свету. D — классические индексы бледности
    # без L* и HHR; оба коэффициента с физиологическим знаком. Тоже пост-хок.
    'D: EI, a* (без L* и HHR)': ['EI_p50', 'a_p50'],
}


def oof(X, y, g, outer, seed):
    p = np.zeros(len(y))
    zone = np.empty(len(y), dtype=object)
    for tr, te in outer:
        m = tm.fit(X[tr], y[tr])
        lo, hi = tm.inner_thresholds(X[tr], y[tr], g[tr], seed)
        p[te] = tm.predict(m, X[te])
        zone[te] = np.where(p[te] < lo, 'low', np.where(p[te] >= hi, 'high', 'mid'))
    return p, zone


def paired_delta(y, pa, pb, g, masks, n_boot=2000, seed=0):
    """ΔAUC (B − A) по группам masks (имя → булев массив) с одним набором бутстрэп-выборок пациентов."""
    rng = np.random.default_rng(seed)
    ug = np.unique(g)
    idx = {k: np.where(g == k)[0] for k in ug}
    vals = {k: [] for k in masks}
    for _ in range(n_boot):
        s = np.concatenate([idx[k] for k in rng.choice(ug, len(ug))])
        for name, m in masks.items():
            ss = s[m[s]]
            if len(np.unique(y[ss])) == 2:
                vals[name].append(roc_auc_score(y[ss], pb[ss]) - roc_auc_score(y[ss], pa[ss]))
    out = {}
    for name, m in masks.items():
        d = roc_auc_score(y[m], pb[m]) - roc_auc_score(y[m], pa[m])
        out[name] = (d, float(np.percentile(vals[name], 2.5)), float(np.percentile(vals[name], 97.5)))
    return out


def within_mean_auc(y, p, country):
    return float(np.mean([roc_auc_score(y[country == c], p[country == c]) for c in np.unique(country)]))


def within_mean_ci(y, p, g, country, n_boot=2000, seed=0):
    rng = np.random.default_rng(seed)
    ug = np.unique(g)
    idx = {k: np.where(g == k)[0] for k in ug}
    vals = []
    for _ in range(n_boot):
        s = np.concatenate([idx[k] for k in rng.choice(ug, len(ug))])
        ok = all(len(np.unique(y[s][country[s] == c])) == 2 for c in np.unique(country))
        if ok:
            vals.append(within_mean_auc(y[s], p[s], country[s]))
    return within_mean_auc(y, p, country), float(np.percentile(vals, 2.5)), float(np.percentile(vals, 97.5))


def zones_line(y, zone):
    parts, shares = [], []
    for z in ('low', 'mid', 'high'):
        n = int((zone == z).sum())
        sh = float(y[zone == z].mean()) if n else float('nan')
        shares.append(sh)
        parts.append(f'{n} ({tm.fmt(sh)})')
    mono = all(np.isnan(a) or np.isnan(b) or a <= b for a, b in zip(shares, shares[1:]))
    return ' | '.join(parts), 'да' if mono else '**нет**'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--manifest', required=True)
    ap.add_argument('--data', required=True)
    ap.add_argument('--dataset', default='eyes_defy')
    ap.add_argument('--out', default=str(tm.ROOT / 'model' / 'feature_compare.md'))
    ap.add_argument('--seed', type=int, default=0)
    a = ap.parse_args()

    man = pd.read_csv(a.manifest)
    if 'dataset' in man.columns:
        man = man[man.dataset == a.dataset]
    df = tm.build_table(man, a.data)
    y, g = df.anemic.to_numpy(int), df.group.to_numpy()
    country = df.country.to_numpy()
    outer = ([(np.where(df.fold != k)[0], np.where(df.fold == k)[0]) for k in sorted(df.fold.unique())]
             if (df.fold >= 0).all() else tm.folds(y, g, a.seed))
    countries = sorted(np.unique(country))

    res = {}
    for name, feats in SETS.items():
        X = df[feats].to_numpy(float)
        p, zone = oof(X, y, g, outer, a.seed)
        final = tm.fit(X, y)
        within = {}
        for c in countries:  # обучение и проверка внутри одной страны (свои фолды по пациенту)
            s = country == c
            fo = tm.folds(y[s], g[s], a.seed)
            pc, _ = oof(X[s], y[s], g[s], fo, a.seed)
            within[c] = tm.auc_ci(y[s], pc, g[s])
        res[name] = {'p': p, 'zone': zone, 'coef': dict(zip(feats, final['coef'])), 'within_trained': within}

    # базовая «только страна»: доля анемии страны на обучающих фолдах
    pc = np.zeros(len(y))
    for tr, te in outer:
        rate = {c: y[tr][country[tr] == c].mean() for c in countries}
        pc[te] = [rate[c] for c in country[te]]

    groups = {'Все': np.ones(len(y), bool), **{f'Только {c}': country == c for c in countries}}
    names = list(SETS)
    A = names[0]
    deltas = {n: paired_delta(y, res[A]['p'], res[n]['p'], g, groups, seed=a.seed) for n in names[1:]}

    L = ['# Сравнение признаков шкалы риска: с L* и без L* (tools/compare_features.py)', '',
         f'Дата: {date.today().isoformat()}. Eyes-defy-anemia, врачебные маски конъюнктивы, {len(df)} снимков = '
         f'{len(np.unique(g))} пациентов ({", ".join(f"{c} {int((country == c).sum())}" for c in countries)}). '
         'Фолды манифеста (StratifiedGroupKFold по пациенту, 5); пороги зон — вложенной CV на train. '
         'Макронасадка + LED, **не смартфон**. Положительный класс — анемия по ВОЗ.', '',
         '## AUC [95% ДИ, бутстрэп по пациентам]', '',
         '| Набор | Все | ' + ' | '.join(countries) + ' | Внутри страны (среднее) |',
         '|---|---|' + '---|' * len(countries) + '---|']
    for n in names:
        p = res[n]['p']
        cells = [tm.ci(tm.auc_ci(y[m], p[m], g[m])) for m in groups.values()]
        L.append(f'| {n} | ' + ' | '.join(cells) + f' | {tm.ci(within_mean_ci(y, p, g, country))} |')
    L.append(f'| База «только страна» | {tm.ci(tm.auc_ci(y, pc, g))} | ' + ' | '.join('0,50' for _ in countries)
             + ' | 0,50 |')
    L += ['', '**Парная разница ΔAUC с набором A** [95% ДИ, те же бутстрэп-выборки]:', '']
    for n, d in deltas.items():
        L.append(f"- {n.split(':')[0]} − A: " + '; '.join(f'{k} {tm.ci(v)}' for k, v in d.items()) + '.')
    L += ['', '## Чувствительность / специфичность при p ≥ low (порог с train)', '',
          '| Набор | Группа | TP/FP/FN/TN | Чувств. | Спец. | Зоны: низкий / средний / высокий (доля анемии) | Монотонно |',
          '|---|---|---|---|---|---|---|']
    for n in names:
        for gname, m in groups.items():
            b = tm.block(gname, y[m], res[n]['p'][m], res[n]['zone'][m], g[m])
            zl, mono = zones_line(y[m], res[n]['zone'][m])
            L.append(f"| {n.split(':')[0]} | {gname} | {'/'.join(map(str, b['tp_fp_fn_tn']))} | {tm.ci(b['sens'])} | "
                     f"{tm.ci(b['spec'])} | {zl} | {mono} |")
    L += ['', '## Средние признаков по странам (почему L* и HHR ловят страну)', '',
          '| Страна | Пациентов | Доля анемии | EI | a* | L* | HHR |', '|---|---|---|---|---|---|---|']
    for c in countries:
        s = country == c
        L.append(f'| {c} | {int(s.sum())} | {tm.fmt(y[s].mean())} | ' +
                 ' | '.join(tm.fmt(df.loc[s, f].mean(), 3) for f in ['EI_p50', 'a_p50', 'L_p50', 'HHR']) + ' |')
    L += ['', '## Модель, обученная внутри одной страны (CV по пациенту внутри страны)', '',
          '| Набор | ' + ' | '.join(countries) + ' |', '|---|' + '---|' * len(countries)]
    for n in names:
        L.append(f'| {n} | ' + ' | '.join(tm.ci(res[n]['within_trained'][c]) for c in countries) + ' |')
    L += ['', '## Коэффициенты финальной модели (на стандартизованных признаках)', '',
          '| Набор | ' + ' | '.join(SETS[A]) + ' |', '|---|' + '---|' * len(SETS[A])]
    for n in names:
        L.append(f'| {n} | ' + ' | '.join(tm.fmt(res[n]['coef'].get(f, float('nan'))) for f in SETS[A]) + ' |')
    L += ['', 'Ожидаемый знак при бледности: EI, a*, HHR — минус (краснее → риск ниже); L* — плюс (светлее → риск выше).',
          '', '**Ограничения.** Один набор, одна насадка, один протокол; Индия 89 и Италия 122 пациента — ДИ широкие. '
          'Это не проверка на смартфоне и не измерение Hb.', '']
    L[-2] = L[-2].replace('Индия 89 и Италия 122 пациента', ', '.join(f'{c} {len(np.unique(g[country == c]))}' for c in countries) + ' пациентов')
    Path(a.out).write_text('\n'.join(L), encoding='utf-8')
    print(Path(a.out).read_text(encoding='utf-8'))


if __name__ == '__main__':
    main()
