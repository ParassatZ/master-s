"""Сборка событий пьес из постраничных результатов распознавания -> pieces.json"""
import json, glob, os, sys, numpy as np
import omr, corpus as C
P = 'data/work/pages_json/'; TG = 'data/channel/'
def page(key):
    f = P + key + '.json'
    if not os.path.exists(f): return None
    r = json.load(open(f)); return [] if isinstance(r, dict) else r
def add(out, src, title, comp, systems, order=None, extra=None, missing=False):
    if missing: return
    ev = omr.to_events(systems)
    two = np.mean([len(e['p']) == 2 for e in ev]) if ev else 0
    out.append(dict(id=f'{src}:{title}', src=src, title=title, composer=comp, order=order, systems=len(systems), events=ev, two=float(two),
        fifths=omr.key_fifths(systems) if systems else 0, grade=C.lookup(C.GRADE, title, comp), grade2=C.lookup(C.GRADE2, title, comp), **(extra or {})))
def span(pref, pieces, out, src):
    for i, (t, c, p0, y0) in enumerate(pieces[:-1]):
        _, _, p1, y1 = pieces[i + 1]; s = []; miss = False
        for p in range(p0, p1 + 1):
            if p == p1 and y1 == 0: break
            r = page(f'{pref}_{p:03d}')
            if r is None: miss = True; continue
            s += [x for x in r if (p > p0 or x['y'] > y0) and (p < p1 or x['y'] < y1)]
        add(out, src, t, c, s, i + 1, missing=miss)
def main():
    out = []
    span('A', C.A, out, 'Учебник 1'); span('B', C.B, out, 'Учебник 2')
    # сборник Құрманғазы: начало пьесы в середине страницы узнаём по самому большому разрыву между системами
    st = []
    for t, pr in C.K:
        p = pr + C.K_OFFSET; r = page(f'K_{p:03d}'); y = 0
        if r and len(r) > 3:
            g = np.diff([x['y'] for x in r]); k = int(g.argmax())
            if g[k] > 1.5 * np.median(g): y = (r[k]['y'] + r[k + 1]['y']) / 2
        st.append((t, 'Құрманғазы', p, y))
    span('K', st, out, 'Сборник')
    for f, (t, c, tempo, a, b) in C.L.items():
        ps = sorted(glob.glob(f'{P}L_{f}_*.json')); s = sum((json.load(open(x)) for x in ps), [])
        add(out, 'Библиотека', t, c, s[a:b], extra=dict(tempo=tempo, file=f))
    cat = json.load(open(TG + 'catalog.json')); seen = set()
    for i, x in enumerate(cat):
        ps = sorted(glob.glob(f'{P}T_{i:03d}_*.json'))[:C.FIRST_PAGES.get(i)]
        if not ps or not C.in_corpus(x): continue
        s = []
        for q in ps:
            r = json.load(open(q)); s += [] if isinstance(r, dict) else r
        m = next((m for m in C.T if x['title'].lower().startswith(m[0].lower()) and m[1].lower() in x['composer'].lower() and 'дауыс' not in x['title'] and 'сандық' not in x['title'] and (m[2], m[3]) not in seen), None)
        if m: seen.add((m[2], m[3]))
        add(out, 'Канал', m[2] if m else x['title'], m[3] if m else x['composer'], s, extra=dict(cat=i, labelled=bool(m)))
    json.dump(out, open('data/work/pieces.json', 'w'), ensure_ascii=False)
    for o in out:
        if o['src'] != 'Канал' or o['labelled']: print(f"{o['src'][:9]:9s} {o['order'] or '':>3} {o['title'][:28]:28s} сист {o['systems']:3d} соб {len(o['events']):4d} двузв {o['two']:.2f} ключ {o['fifths']:+d} кл {o['grade']} / {o['grade2']}")
if __name__ == '__main__': main()
