"""Оценка точности распознавания на эталонных строках открытого корпуса mula."""
import sys, glob, os, json, xml.etree.ElementTree as ET
import numpy as np, cv2
import omr
ROOT = sys.argv[1]; dbg = len(sys.argv) > 2
PC = dict(C=0, D=1, E=2, F=3, G=4, A=5, B=6)
def gold(f):
    """События эталона: набор диатонических ступеней и длительность по типу ноты."""
    T = dict(quarter=1, eighth=.5, half=2, whole=4); T['16th']=.25; T['32nd']=.125
    out = {}; bar = 0
    for m in ET.parse(f).getroot().iter('measure'):
        t = 0; last = 0; div = div if 'div' in dir() else 1
        for n in m:
            if n.tag == 'attributes' and n.findtext('divisions'): div = float(n.findtext('divisions'))
            if n.tag == 'backup': t -= float(n.findtext('duration')) / div
            if n.tag == 'forward': t += float(n.findtext('duration')) / div
            if n.tag == 'note':
                if n.find('grace') is not None: continue
                d = float(n.findtext('duration') or 0) / div
                if n.find('chord') is not None: on = last
                else: on = t; last = t; t += d
                p = n.find('pitch')
                if p is not None:
                    st = PC[p.findtext('step')] + 7 * int(p.findtext('octave')) - (6 + 28)
                    e = out.setdefault((bar, round(on, 3)), dict(p=set(), t=[]))
                    e['p'].add(st); e['t'].append(T.get(n.findtext('type'), 1))
        bar += 1
    return [(tuple(sorted(v['p'])), min(v['t'])) for k, v in sorted(out.items())], bar
def align(g, r):
    """Выравнивание по расстоянию Левенштейна, стоимость — доля несовпавших высот."""
    n, m = len(g), len(r)
    D = np.zeros((n + 1, m + 1)); D[:, 0] = np.arange(n + 1); D[0] = np.arange(m + 1)
    c = lambda a, b: 1.01 * (1 - 2 * len(set(a) & set(b)) / (len(a) + len(b)))
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            D[i, j] = min(D[i-1, j] + .6, D[i, j-1] + .6, D[i-1, j-1] + c(g[i-1][0], r[j-1][0]))
    i, j, P = n, m, []
    while i and j:
        if abs(D[i, j] - D[i-1, j-1] - c(g[i-1][0], r[j-1][0])) < 1e-9: P.append((i-1, j-1)); i -= 1; j -= 1
        elif abs(D[i, j] - D[i-1, j] - .6) < 1e-9: i -= 1
        else: j -= 1
    return P
def score(pairs):
    a = dict(tp=0, g=0, r=0, ev=0, dok=0, ge=0, re=0)
    for g, r in pairs:
        P = align(g, r)
        a['tp'] += sum(len(set(g[i][0]) & set(r[j][0])) for i, j in P)
        a['g'] += sum(len(x[0]) for x in g); a['r'] += sum(len(x[0]) for x in r)
        a['ev'] += len(P); a['dok'] += sum(g[i][1] == r[j][1] for i, j in P); a['ge'] += len(g); a['re'] += len(r)
    p, q = a['tp'] / max(1, a['r']), a['tp'] / max(1, a['g'])
    return dict(P=p, R=q, F1=2*p*q/max(1e-9, p+q), onset_ratio=a['re']/a['ge'], dur=a['dok']/max(1, a['ev']), notes=a['g'], events=a['ge'])
def main():
    S = {}
    def add(name, img, xml):
        g, _ = gold(xml); im = cv2.imread(img, 0)
        im = cv2.copyMakeBorder(im, 60, 60, 20, 20, cv2.BORDER_CONSTANT, value=255)
        sy = omr.read_image(im, debug=f'data/work/dbg/{os.path.basename(img)[:-4]}' if dbg else None)
        r = [(tuple(e['step']), e['d']) for s in sy for e in s['events']]
        S.setdefault(name + ('|dev' if int(''.join(c for c in os.path.basename(xml).split('sys_')[-1].replace('stress_','')[:3] if c.isdigit())) % 2 else '|test'), []).append((g, r)); return score([(g, r)])
    for x in sorted(glob.glob(ROOT + '/dombra_dataset/musicxml/*.musicxml')):
        b = os.path.basename(x)[:-9]; gx = f'{ROOT}/benchmarks/gold_corrected/{b}.musicxml'
        q = add('book_aman' if 'aman' in b else 'book_qosalqa', f'{ROOT}/dombra_dataset/images/{b}.png', gx if os.path.exists(gx) else x)
        if dbg and int(''.join(c for c in b.split('sys_')[-1].replace('stress_','')[:3] if c.isdigit())) % 2: print(b, {k: round(v, 3) for k, v in q.items()})
    for x in sorted(glob.glob(ROOT + '/benchmarks/pdf_twin_stress_30/musicxml/*.musicxml')):
        b = os.path.basename(x)[:-9]; q = add('stress_' + b[11:], f'{ROOT}/benchmarks/pdf_twin_stress_30/images/{b}.png', x)
        if dbg and int(''.join(c for c in b.split('sys_')[-1].replace('stress_','')[:3] if c.isdigit())) % 2: print(b, {k: round(v, 3) for k, v in q.items()})
    R = {k: score(v) for k, v in S.items()}
    for sp in ('dev', 'test'):
        for g in ('book', 'stress', ''): R[f'ALL_{g or "both"}|{sp}'] = score(sum((v for k, v in S.items() if k.startswith(g) and k.endswith(sp)), []))
    for k, v in R.items(): print(f"{k:32s}", ' '.join(f'{a}={b:.3f}' if isinstance(b, float) else f'{a}={b}' for a, b in v.items()))
    return R
if __name__ == '__main__': json.dump(main(), open('bench.json', 'w'), indent=1)
