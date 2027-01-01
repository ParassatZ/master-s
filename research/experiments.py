"""Проверка модели сложности без привлечения экспертов. Результат: results.json и таблица в stdout.

Э1 точность распознавания (bench.py)        Э4 повторяемость на разных изданиях одного кюя
Э2 согласие с программой и учебниками        Э5 устойчивость к весам и ошибкам распознавания
Э3 метаморфные тесты                         Э6 вклад групп признаков; Э7 имитация адаптивного подбора
"""
import json, os, collections, numpy as np
from scipy.stats import spearmanr, kendalltau
import corpus as C
from calibrate import run, usable, base, kuis, fit, choose, G, EXCLUDE
rng = np.random.default_rng(2027)
V1 = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'baseline_v1') + '/'

def rho(x, y, n=10000):
    """Спирмен, односторонний перестановочный p и 95% бутстреп-интервал."""
    x, y = np.asarray(x, float), np.asarray(y, float); r = spearmanr(x, y)[0]
    rx, ry = (np.argsort(np.argsort(x)), y)
    perm = np.array([spearmanr(x, rng.permutation(y))[0] for _ in range(n // 5)])
    bs = []
    for _ in range(n // 5):
        i = rng.integers(0, len(x), len(x))
        if len(set(y[i])) > 1 and len(set(x[i])) > 1: bs.append(spearmanr(x[i], y[i])[0])
    return dict(rho=float(r), p=float((np.sum(perm >= r) + 1) / (len(perm) + 1)), ci=[float(v) for v in np.percentile(bs, [2.5, 97.5])], n=len(x), tau=float(kendalltau(x, y)[0]))

def pair_acc(x, y):
    a = [(x[i] - x[j]) * (y[i] - y[j]) > 0 for i in range(len(x)) for j in range(i) if y[i] != y[j]]
    return float(np.mean(a)), len(a)

def icc(groups):
    """ICC(1): доля дисперсии, приходящаяся на различия между кюями, а не между изданиями"""
    g = [v for v in groups if len(v) > 1]; N = sum(map(len, g)); k = len(g); gm = np.mean(sum(g, []))
    msb = sum(len(v) * (np.mean(v) - gm) ** 2 for v in g) / (k - 1); msw = sum(((np.array(v) - np.mean(v)) ** 2).sum() for v in g) / (N - k)
    n0 = (N - sum(len(v) ** 2 for v in g) / N) / (k - 1); return dict(icc=float((msb - msw) / (msb + (n0 - 1) * msw)), sd_within=float(msw ** .5), kui=k, records=N)

def main():
    P = usable(json.load(open('data/work/pieces.json'))); q = [dict(events=p['events']) for p in P]
    R = run(q); R1 = run(q, eng=V1); R0 = run([dict(x, skip=9) for x in q])
    for p, r, r1, r0 in zip(P, R, R1, R0):
        p.update(index=r['index'], g=r['groups'], f=r['features'], placed=r['meta']['placed'], v1=r1['index'], f0=r0['features'], eq=10 * float(np.mean([r['groups'][g] for g in G])), x=[r['groups'][g] for g in G])
    out = dict(n_records=len(P), events=sum(len(p['events']) for p in P), sources={s: sum(p['src'] == s for p in P) for s in sorted({p['src'] for p in P})}, excluded=sorted(EXCLUDE))
    out['skipped'] = float(1 - sum(p['placed'] for p in P) / out['events'])

    # --- Э2. Внешняя проверка. Единица анализа — кюй: записи из разных изданий усредняются
    kui = kuis(P); out['n_kui'] = len(kui); mean = lambda v, fn: float(np.mean([fn(p) for p in v]))
    lab = [(k, v) for k, v in kui.items() if v[0]['grade']]; y = np.array([v[0]['grade'] for _, v in lab]); X = np.array([np.mean([p['x'] for p in v], 0) for _, v in lab])
    L = lambda p: np.log(p['f']['length'])
    cols = dict(v1=lambda p: p['v1'], equal=lambda p: p['eq'], length=L, density=lambda p: p['f']['density'], register=lambda p: p['f']['register'])
    for i, g in enumerate(G): cols['g_' + g] = lambda p, i=i: p['x'][i]
    out['grade'] = {c: rho([mean(v, fn) for _, v in lab], y) for c, fn in cols.items()}
    # вложенная перекрёстная проверка: и веса, и сила регуляризации подбираются без проверяемого кюя
    cv = np.array([X[i] @ fit(X[m], y[m], choose(X[m], y[m])) for i in range(len(y)) for m in [np.arange(len(y)) != i]])
    out['grade']['calibrated_cv'] = rho(cv, y); ln = np.array([mean(v, L) for _, v in lab])
    out['grade_pairs'] = {n: pair_acc(x, y) for n, x in (('v1', [mean(v, cols['v1']) for _, v in lab]), ('equal', [mean(v, cols['equal']) for _, v in lab]), ('calibrated_cv', cv), ('length', ln))}
    d = [spearmanr(cv[i], y[i])[0] - spearmanr(ln[i], y[i])[0] for i in (rng.integers(0, len(y), len(y)) for _ in range(2000))]
    out['cv_minus_length'] = [float(v) for v in np.percentile(d, [2.5, 50, 97.5])]
    x = [mean(v, lambda p: p['index']) for _, v in lab]
    out['grade_table'] = sorted([(int(y[i]), lab[i][0][0], lab[i][1][0]['composer'], round(x[i], 2), round(float(10 * cv[i]), 2), round(float(np.exp(ln[i]))), len(lab[i][1])) for i in range(len(lab))])
    pc = lambda a, b, c: float((a - b * c) / np.sqrt((1 - b * b) * (1 - c * c))); sp = lambda a, b: spearmanr(a, b)[0]
    out['partial'] = {}
    for f in P[0]['f']:
        v = [mean(k, lambda p: p['f'][f]) for _, k in lab]; out['partial'][f] = [float(sp(v, y)), pc(sp(v, y), sp(v, ln), sp(ln, y)) if f != 'length' else None]
    for s_, n in (('Учебник 1', 'book1'), ('Учебник 2', 'book2')):
        t = [p for p in P if p['src'] == s_]; names = {(base(p['title']), p['composer'][:5]) for p in t}
        m = np.array([k not in names for k, _ in lab]); w = fit(X[m], y[m], choose(X[m], y[m])); o = [p['order'] for p in t]
        out[n] = {c: rho([fn(p) for p in t], o) for c, fn in cols.items()}; out[n]['calibrated_ext'] = rho([p['x'] @ w for p in t], o)
        out[n + '_points'] = [(p['order'], p['title'], round(float(10 * (p['x'] @ w)), 2)) for p in t]; out[n + '_train'] = int(m.sum())
    g2 = [(k, v) for k, v in kui.items() if v[0]['grade2']]; names = {k for k, _ in g2}; m = np.array([k not in names for k, _ in lab]); w = fit(X[m], y[m], choose(X[m], y[m])); y2 = [v[0]['grade2'] for _, v in g2]
    out['grade2'] = {c: rho([mean(v, fn) for _, v in g2], y2) for c, fn in cols.items()}; out['grade2']['calibrated_ext'] = rho([mean(v, lambda p: p['x'] @ w) for _, v in g2], y2); out['grade2_train'] = int(m.sum())
    out['grade_on2'] = rho([v[0]['grade'] or np.nan for _, v in g2 if v[0]['grade']], [v[0]['grade2'] for _, v in g2 if v[0]['grade']])
    t2 = {n.partition('|')[0]: g for g, l in C.GRADE2.items() for n in l}; t1 = {n.partition('|')[0]: g for g, l in C.GRADE.items() for n in l}
    both = sorted(set(t1) & set(t2)); out['programmes'] = dict(rho([t1[b] for b in both], [t2[b] for b in both]), items=[(b, t1[b], t2[b]) for b in both], exact=float(np.mean([t1[b] == t2[b] for b in both])))

    # --- Э3. Метаморфные тесты: изменение нот с заранее известным направлением эффекта
    def mod(fn): return [dict(events=fn(p['events'])) for p in P]
    hi = lambda e: [dict(q, p=[v + 5 if len(q['p']) == 1 or v == max(q['p']) else v for v in q['p']]) if i % 8 in (4, 5) else q for i, q in enumerate(e)]
    T = {
        'Темп выше на 25%': ('right', 1, run(q, tempo=140)),
        'Пьеса повторена дважды': ('volume', 1, run(mod(lambda e: e + [dict(q, bar=q['bar'] + e[-1]['bar'] + 1) for q in e]))),
        'Сдвиг на кварту каждые восемь событий': ('left', 1, run(mod(hi))),
        'Каждая нота раздроблена на две': ('right', 1, run(mod(lambda e: [dict(q, d=q['d'] / 2) for q in e for _ in (0, 1)]))),
        'Оставлен только верхний голос': ('strings', -1, run(mod(lambda e: [dict(q, p=[max(q['p'])]) for q in e]))),
        'Оставлена первая половина': ('volume', -1, run(mod(lambda e: e[:len(e) // 2]))),
        'Все длительности равны': ('rhythm', -1, run(mod(lambda e: [dict(q, d=.5) for q in e]))),
    }
    out['meta'] = {}
    for k, (g, sg, r) in T.items():
        dg = np.array([sg * (b['groups'][g] - p['g'][g]) for p, b in zip(P, r) if b]); di = np.array([sg * (b['index'] - p['index']) for p, b in zip(P, r) if b])
        out['meta'][k] = dict(group=g, sign=sg, ok=float(np.mean(dg > 1e-9)), same=float(np.mean(abs(dg) <= 1e-9)), index_ok=float(np.mean(di > -.011)), index_mean=float(sg * di.mean()), group_mean=float(10 * sg * dg.mean()), n=len(dg))

    # --- Э4. Повторяемость на разных изданиях
    rep = {k: v for k, v in kui.items() if len(v) > 1}; one = lambda fn: icc([[fn(p) for p in v] for v in rep.values()])
    out['icc'] = dict(v1=one(lambda p: p['v1']), equal=one(lambda p: p['eq']), index=one(lambda p: p['index']), sd_all=float(np.std([p['index'] for p in P], ddof=1)),
        features={f: [one(lambda p: np.log1p(p['f0'][f]))['icc'], one(lambda p: np.log1p(p['f'][f]))['icc']] for f in P[0]['f']},
        items=[(k[0], [(p['src'], round(p['index'], 2)) for p in v]) for k, v in rep.items()])

    # --- Э5. Устойчивость
    bw = np.array([fit(X[i], y[i], choose(X[i], y[i])) for i in (rng.integers(0, len(y), len(y)) for _ in range(300))])
    full = fit(X, y, choose(X, y)); GX = np.array([p['x'] for p in P])
    out['weights'] = dict(full={g: float(v) for g, v in zip(G, full)}, lam=choose(X, y), ci={g: [float(v) for v in np.percentile(bw[:, i], [2.5, 97.5])] for i, g in enumerate(G)},
        rank=[float(v) for v in np.percentile([sp(GX @ w, GX @ full) for w in bw], [2.5, 50, 97.5])])
    dr = rng.dirichlet(np.ones(5), 5000); rd = np.array([sp(X @ w, y) for w in dr]); out['random_weights'] = dict(share_ge=float(np.mean(rd >= sp(cv, y))), pct=[float(v) for v in np.percentile(rd, [2.5, 50, 97.5])], by_volume=[[float(a), float(b)] for a, b in zip(dr[:400, 4], rd[:400])])
    out['noise'] = []
    for lvl in (.05, .1, .2, .3):
        rs, ds = [], []
        for _ in range(5):
            def noisy(e):
                o = []
                for q in e:
                    if rng.random() < lvl: continue
                    p = [v + int(rng.choice([-2, -1, 1, 2])) if rng.random() < lvl / 2 else v for v in q['p']]
                    if len(p) == 2 and rng.random() < lvl: p = [p[int(rng.integers(2))]]
                    o.append(dict(q, p=p, d=float(rng.choice([.25, .5, 1])) if rng.random() < lvl else q['d']))
                return o
            r = [q['index'] for q in run(mod(noisy))]; rs.append(spearmanr(r, [p['index'] for p in P])[0]); ds.append(np.mean(np.abs(np.array(r) - [p['index'] for p in P])))
        out['noise'].append(dict(level=lvl, rank=float(np.mean(rs)), shift=float(np.mean(ds))))

    out['group_corr'] = np.corrcoef(GX.T).round(2).tolist()

    # --- Э7. Имитация: виртуальные ученики, сложности — реальные индексы корпуса
    D = np.array(sorted(mean(v, lambda p: p['index']) for v in kui.values())); S = .6
    sig = lambda t, d: 1 / (1 + np.exp((d - t) / S))
    def sim(policy, peak, n=400, steps=30):
        gain, zone, err = [], [], []
        for _ in range(n):
            t = t0 = rng.normal(np.percentile(D, 20), .5); est = np.percentile(D, 33) - .5; left = list(range(len(D))); z = 0
            for k in range(min(steps, len(D))):
                if policy == 'random': j = left[int(rng.integers(len(left)))]
                elif policy == 'fixed': j = left[0]
                else: j = min(left, key=lambda q: abs(D[q] - (est - S * np.log(.7 / .3))))
                left.remove(j); p = sig(t, D[j]); z += .5 <= p <= .9
                u = rng.random(); score = 0 if u > p else (1 if rng.random() < p else .7)
                est = float(np.clip(est + (.8 if k < 5 else .5 if k < 15 else .3) * S * 2 * (score - sig(est, D[j])), 0, 10))
                t += .06 * np.exp(-((p - peak) / .2) ** 2)
            gain.append(t - t0); zone.append(z / min(steps, len(D))); err.append(abs(est - t))
        return dict(gain=float(np.mean(gain)), gain_sd=float(np.std(gain)), zone=float(np.mean(zone)), err=float(np.mean(err)))
    out['sim'] = {str(pk): {po: sim(po, pk) for po in ('random', 'fixed', 'adaptive')} for pk in (.5, .7, .85)}
    out['bench'] = json.load(open('bench.json'))
    out['all'] = [dict(id=p['id'], title=p['title'], composer=p['composer'], src=p['src'], index=p['index'], grade=p['grade'], two=p['two'], events=len(p['events']), groups=p['g'], f=p['f']) for p in P]
    json.dump(out, open('results.json', 'w'), ensure_ascii=False, indent=1)
    s = lambda d: f"rho={d['rho']:.2f} p={d['p']:.4f} CI[{d['ci'][0]:.2f};{d['ci'][1]:.2f}] n={d['n']}"
    print('записей', len(P), 'кюев', len(kui), 'событий', out['events'], out['sources'], 'пропущено', out['skipped'])
    for k in ('grade', 'book1', 'book2', 'grade2'):
        print('==', k); [print(f'  {c:14s}', s(d)) for c, d in out[k].items()]
    for k in ('grade_pairs', 'cv_minus_length', 'partial', 'weights', 'noise', 'group_corr', 'book1_train', 'book2_train', 'grade2_train', 'sim'): print(k, json.dumps(out[k], ensure_ascii=False))
    print('random', {k: v for k, v in out['random_weights'].items() if k != 'by_volume'})
    print('программы', s(out['programmes']), out['programmes']['exact'])
    for k, v in out['meta'].items(): print('  ', k, v)
    for k in ('v1', 'equal', 'index'): print('ICC', k, out['icc'][k])
    for k, v in out['icc']['features'].items(): print('   ', k, np.round(v, 2))

if __name__ == '__main__': main()
