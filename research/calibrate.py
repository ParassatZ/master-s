"""Калибровка модели: 1) k = медианы признаков по корпусу; 2) веса групп по классам программы; 3) границы уровней."""
import collections, json, subprocess, sys, numpy as np
from scipy.optimize import nnls
ENG = '../backend/services/difficulty/'
G = ['left', 'strings', 'right', 'rhythm', 'volume']
GRID = (.03, .1, .3, 1, 3, 10, 30)
# заведомо неполные распознавания: скан «Адая» из библиотеки читается на 6 систем из 24
EXCLUDE = {'Библиотека:Адай'}
def run(q, eng=ENG, **kw):
    p = subprocess.run(['node', eng + 'cli.js'], input='\n'.join(json.dumps(dict(x, **kw)) for x in q), capture_output=True, text=True, check=True)
    return [json.loads(l) for l in p.stdout.strip().split('\n')]
def usable(P): return [p for p in P if len(p['events']) >= 40 and p['id'] not in EXCLUDE]
def base(t): return t.replace(' (II)', '').replace(' (III)', '')
def kuis(P):
    """Записи одного кюя из разных изданий объединяются"""
    d = collections.defaultdict(list)
    for p in P: d[(base(p['title']), p['composer'][:5])].append(p)
    return d
def fit(X, y, lam):
    """Неотрицательная гребневая регрессия со стягиванием весов групп к равным; возвращает веса с суммой 1"""
    X, y = np.asarray(X, float), np.asarray(y, float); A = X - X.mean(0); b = y - y.mean(); k = X.shape[1]
    sc = A.std(); C = np.eye(k) - 1 / k
    w, _ = nnls(np.vstack([A / sc, np.sqrt(lam * len(y)) * C]), np.r_[b, np.zeros(k)])
    return w / w.sum() if w.sum() > 0 else np.full(k, 1 / k)
def loo(X, y, lam):
    X, y = np.asarray(X), np.asarray(y); out = []
    for i in range(len(y)):
        m = np.arange(len(y)) != i; out.append(X[i] @ fit(X[m], y[m], lam))
    return np.array(out)
def choose(X, y):
    """Правило одной стандартной ошибки: самая сильная регуляризация, не уступающая лучшей больше чем на SE"""
    from scipy.stats import spearmanr
    s = np.nan_to_num([spearmanr(loo(X, y, l), y)[0] for l in GRID]); b = s.max(); se = (1 - b * b) / np.sqrt(len(y) - 1)
    return max(l for l, v in zip(GRID, s) if v >= b - se)
def main():
    P = usable(json.load(open('data/work/pieces.json'))); q = [dict(events=p['events']) for p in P]
    R = run(q); names = list(R[0]['features'])
    half = {n: round(float(np.median([r['features'][n] for r in R])), 4) for n in names}
    half = {k: v if v > 0 else round(float(np.mean([r['features'][k] for r in R])), 4) for k, v in half.items()}
    cal = dict(note='', half=half, cut=[4, 6]); save = lambda: json.dump(cal, open(ENG + 'calibration.json', 'w'), indent=1, ensure_ascii=False)
    save()
    for p, r in zip(P, run(q)): p['x'] = [r['groups'][g] for g in G]
    K = [v for v in kuis(P).values() if v[0]['grade']]; X = [np.mean([p['x'] for p in v], 0) for v in K]; y = [v[0]['grade'] for v in K]
    lam = choose(X, y); cal['weights'] = {g: round(float(w), 3) for g, w in zip(G, fit(X, y, lam))}; save()
    I = [r['index'] for r in run(q)]; cal['cut'] = [round(float(np.quantile(I, v)), 2) for v in (1 / 3, 2 / 3)]
    cal['note'] = f'медианы по {len(P)} записям; веса по {len(y)} кюям школьной программы, lambda={lam}; границы уровней — терцили индекса'; save()
    print(cal, 'индекс', min(I), max(I), np.std(I))
if __name__ == '__main__': main()
