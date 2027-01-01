#!/usr/bin/env python3
"""Извлечение нотных событий домбрового кюя из изображения или PDF.

Классический конвейер без обучения:
  бинаризация -> поиск нотоносцев (гребёнка + динамическое программирование)
  -> выпрямление -> удаление линеек -> головки -> штили/рёбра -> события.

Результат: JSON {"events":[{"p":[midi,...],"d":доля четверти,"bar":n,"sys":n}], ...}
"""
import argparse, json, os, subprocess, sys, tempfile
import cv2
import numpy as np

S = 20            # межлинейное расстояние после нормализации, px
HALF = 9          # полувысота полосы в межлинейных расстояниях
STEP_PC = [0, 2, 4, 5, 7, 9, 11]
SHARPS, FLATS = [3, 0, 4, 1, 5, 2, 6], [6, 2, 5, 1, 4, 0, 3]


def binarize(g, lim=140):
    g = cv2.GaussianBlur(g, (3, 3), 0)
    k = max(31, (min(g.shape[1], 2400) // 30) | 1)
    bg = cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
    bg = cv2.GaussianBlur(bg, (k, k), 0).astype(np.float32)
    n = np.clip(g / np.maximum(bg, 1) * 255, 0, 255).astype(np.uint8)
    # усиление тонких бледных линеек и штилей (чёрный top-hat в двух направлениях)
    q = max(7, (min(g.shape[1], 2400) // 200) | 1)
    f = n.astype(np.float32)
    for ker in ((q, 1), (1, q)):
        t = cv2.morphologyEx(n, cv2.MORPH_CLOSE, np.ones(ker, np.uint8)).astype(np.float32) - n
        long = cv2.blur(t, (41, 1) if ker[0] > 1 else (1, 15))
        v = long[long > 14]
        if v.size > 500:
            m = np.percentile(v, 85)
            f -= np.where(long > 9, t * min(3., max(0., 165 / m - 1)), 0)
    n = np.clip(f, 0, 255).astype(np.uint8)
    t, _ = cv2.threshold(n, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return n, (n < min(t + 12, lim)).astype(np.uint8)


def spacing(b):
    """Самая частая сумма соседних чёрного и белого вертикальных отрезков."""
    h = np.zeros(200, int)
    for x in range(0, b.shape[1], 3):
        e = np.flatnonzero(np.diff(np.r_[0, b[:, x], 0].astype(np.int8)))
        st, en = e[::2], e[1::2]
        if len(st) < 5:
            continue
        per, th = np.diff(st), (en - st)[:-1]
        ok = (th <= per * .4) & (per > 5) & (per < 90)
        q = per[ok]
        # четыре одинаковых периода подряд — признак нотоносца
        for i in range(len(per) - 3):
            w = per[i:i + 4]
            if w.max() - w.min() <= max(2, .15 * w.mean()) and 5 < w.mean() < 90:
                h[int(round(w.mean()))] += 4
        np.add.at(h, q, 0)
    if h.sum() == 0:
        return None
    sm = np.convolve(h, [1, 2, 1], 'same')
    k = int(sm.argmax())
    w = np.arange(max(0, k - 2), min(200, k + 3))
    return float((w * h[w]).sum() / h[w].sum())


def staves(b, s):
    H, W = b.shape
    # доказательство линейки: тонкий вертикальный отрезок
    L = np.zeros_like(b, np.float32)
    mx = max(3, int(round(s * .42)))
    thick = cv2.morphologyEx(b, cv2.MORPH_OPEN, np.ones((mx + 1, 1), np.uint8))
    L = (b & (1 - thick)).astype(np.float32)
    L = cv2.dilate(L, np.ones((3, 1)))
    L = cv2.blur(L, (int(2 * s), 1))
    st = max(2, int(s / 3))
    L = L[:, ::st]
    n = L.shape[1]
    best = []
    pad = int(4 * s)
    P = np.pad(L, ((pad, pad), (0, 0)))
    ys = np.arange(H) + pad
    def comb(sp):
        on = [P[np.round(ys + k * sp).astype(int)] for k in range(-2, 3)]
        off = [P[np.round(ys + k * sp).astype(int)] for k in (-3, -1.5, -.5, .5, 1.5, 3)]
        o = np.stack(on)
        return o.mean(0) * .6 + np.sort(o, 0)[1] * .4 - .5 * np.stack(off).mean(0)
    sps = [s * m for m in (.95, 1, 1.05)]
    C = np.max([comb(q) for q in sps], 0)
    res = []
    slope = max(1, int(round(.14 * st)) + 1)
    m0, m1 = int(n * .3), int(n * .7)
    bh = int(4.5 * s)
    for _ in range(40):
        # затравка по средней части страницы, затем динамическое программирование в узкой полосе
        seed = cv2.blur(C[:, m0:m1].mean(1).reshape(-1, 1), (1, max(3, int(s * .6)))).ravel()
        y0 = int(seed.argmax()); lo, hi = max(0, y0 - bh), min(H, y0 + bh + 1)
        Q = C[lo:hi]; h_ = hi - lo
        D = np.zeros((h_, n), np.float32); B = np.zeros((h_, n), np.int16)
        D[:, 0] = Q[:, 0]
        for x in range(1, n):
            c = np.full((2 * slope + 1, h_), -1e9, np.float32)
            for i, k in enumerate(range(-slope, slope + 1)):
                if k > 0: c[i, k:] = D[:-k, x - 1]
                elif k < 0: c[i, :k] = D[-k:, x - 1]
                else: c[i] = D[:, x - 1]
                c[i] -= .01 * abs(k)
            i = c.argmax(0); D[:, x] = c.max(0) + Q[:, x]; B[:, x] = i - slope
        y = int(D[:, -1].argmax())
        path = np.zeros(n, int)
        for x in range(n - 1, -1, -1):
            path[x] = y + lo
            y = int(np.clip(y - B[y, x], 0, h_ - 1))
        v = C[path, np.arange(n)]
        good = cv2.blur((v > .3).astype(np.float32).reshape(1, -1), (9, 1)).ravel() > .5
        # самый длинный участок с допуском разрывов
        idx = np.flatnonzero(good)
        for x in range(n):
            a = max(0, path[x] - int(3.6 * s)); C[a:path[x] + int(3.6 * s), x] = -1
        if len(idx) == 0:
            break
        cuts = np.flatnonzero(np.diff(idx) > 5 * s / st)
        seg = max(np.split(idx, cuts + 1), key=len)
        if len(seg) * st < max(.25 * W, 12 * s):
            if _ > 25: break
            if len(seg) * st < 6 * s: 
                best.append(1)
                if len(best) > 3: break
            continue
        x0, x1 = seg[0] * st, min(W - 1, seg[-1] * st + st)
        xs = np.arange(n) * st
        py = np.poly1d(np.polyfit(xs[seg], path[seg], 5 if len(seg) > 40 else 2))(np.arange(W))
        raw = np.interp(np.arange(W), xs, cv2.blur(path.astype(np.float32).reshape(1, -1), (9, 1)).ravel())
        cy = np.where(np.abs(py - raw) < .3 * s, .5 * py + .5 * raw, raw)
        cov = len(seg) / max(1, seg[-1] - seg[0] + 1)
        res.append(dict(x0=x0, x1=x1, cy=cy, cov=cov, q=float(v[seg].mean())))
    res = [r for r in res if r['q'] > .38]
    if res:
        mw = np.median([r['x1'] - r['x0'] for r in res])
        res = [r for r in res if r['x1'] - r['x0'] > .35 * mw]
    return sorted(res, key=lambda r: r['cy'][(r['x0'] + r['x1']) // 2])


def skew(b):
    """Угол наклона страницы в градусах: максимум контраста горизонтальной проекции тонких линий."""
    k = max(1, b.shape[1] // 900)
    thick = cv2.morphologyEx(b, cv2.MORPH_OPEN, np.ones((7, 1), np.uint8))
    l = (b & (1 - thick)).astype(np.float32)
    h, w = l.shape
    best = (-1, 0)
    for a in np.arange(-5, 5.01, .25):
        M = cv2.getRotationMatrix2D((w / 2, h / 2), a, 1)
        p = cv2.warpAffine(l, M, (w, h)).sum(1)
        v = float((np.diff(p) ** 2).sum())
        if v > best[0]: best = (v, a)
    return best[1]


def normalise(n, st, s):
    """Выпрямленная полоса нотоносца с шагом S и локальной подгонкой линеек."""
    def strip(sp, dy=0):
        w = int((st['x1'] - st['x0'] + 2 * sp) * S / sp)
        xs = st['x0'] - sp + np.arange(w) * sp / S
        yn = (np.arange(2 * HALF * S) - HALF * S) * sp / S
        cy = np.interp(xs, np.arange(len(st['cy'])), st['cy'])
        my = (cy[None, :] + yn[:, None] + dy).astype(np.float32)
        mx = np.repeat(xs[None, :].astype(np.float32), len(yn), 0)
        return cv2.remap(n, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=255)
    best = None
    for m in (.92, .94, .96, .98, 1, 1.02, 1.04, 1.06, 1.08):
        im = strip(s * m)
        d = 255 - im.astype(np.float32)
        prof = np.median(d, 1) + .5 * d.mean(1)
        for dy in range(-6, 7):
            c = HALF * S + dy
            v = sum(prof[c + k * S - 1:c + k * S + 2].mean() for k in range(-2, 3)) - \
                sum(prof[c + k * S + S // 2 - 1:c + k * S + S // 2 + 2].mean() for k in range(-3, 3))
            if best is None or v > best[0]:
                best = (v, s * m, dy * s * m / S)
    im = strip(best[1], best[2])
    # остаточный изгиб: локальный сдвиг по окнам
    d = 255 - im.astype(np.float32)
    w = im.shape[1]; xs, sh = [], []
    for x in range(0, w, 40):
        p = np.median(d[:, max(0, x - 50):x + 50], 1) + .3 * d[:, max(0, x - 50):x + 50].mean(1)
        vals = [sum(p[HALF * S + e + k * S - 1:HALF * S + e + k * S + 2].mean() for k in range(-2, 3)) for e in range(-6, 7)]
        xs.append(x); sh.append(int(np.argmax(vals)) - 6 if max(vals) > 60 else 0)
    sh = np.array(sh, float)
    if len(sh) > 4:
        sh = np.array([np.median(sh[max(0, i - 2):i + 3]) for i in range(len(sh))])
    f = np.interp(np.arange(w), xs, sh).astype(np.float32)
    my = np.arange(im.shape[0], dtype=np.float32)[:, None] + f[None, :]
    mx = np.repeat(np.arange(w, dtype=np.float32)[None, :], im.shape[0], 0)
    return cv2.remap(im, mx, my.astype(np.float32), cv2.INTER_LINEAR, borderValue=255)


def runs(col):
    d = np.zeros(len(col) + 2, np.int8)
    d[1:-1] = col
    e = np.flatnonzero(d[1:] != d[:-1]).tolist()
    return list(zip(e[::2], e[1::2]))


def remove_lines(b):
    o = b.copy(); c = HALF * S
    th = []
    for x in range(0, b.shape[1], 4):
        for k in range(-2, 3):
            for a, e in runs(b[c + k * S - 8:c + k * S + 9, x]):
                if a <= 10 and e >= 6 and e - a < 9: th.append(e - a)
    t = int(np.median(th)) if th else 3
    lim = t + 2
    for x in range(b.shape[1]):
        col = b[:, x]
        for a, e in runs(col):
            if e - a <= lim:
                m = (a + e - 1) / 2
                k = round((m - c) / S)
                if abs(k) <= 2 and abs(m - c - k * S) <= 4: o[a:e, x] = 0
    return o, t


def head_kernel(a, b_, ang=-22):
    w = 41; K = np.zeros((w, w), np.float32)
    yy, xx = np.mgrid[-20:21, -20:21].astype(np.float32)
    t = np.deg2rad(ang)
    u = xx * np.cos(t) + yy * np.sin(t); v = -xx * np.sin(t) + yy * np.cos(t)
    r = (u / a) ** 2 + (v / b_) ** 2
    inn = r <= 1
    K[inn] = 1 / inn.sum()
    ring = (r > 1.45) & (r < 2.5) & (np.abs(yy) < 9)
    K[ring] = -.45 / ring.sum()
    return K


KER = [head_kernel(12.2, 8.4), head_kernel(11, 9.2, -10), head_kernel(9.6, 7, -40)]


TH = [.70, .55, .94]


def true_stem(b, sx, y):
    """Настоящий штиль тонкий и выступает за головку не менее чем на 1.9 межлинейных."""
    x, a, e, d = sx
    if max(y - a, e - y) < 1.9 * S: return False
    lo, hi = (a + 14, y - 13) if y - a > e - y else (y + 13, e - 14)
    if hi - lo < 8: lo, hi = (a, y - 10) if y - a > e - y else (y + 10, e)
    w = []
    for yy in range(lo, hi):
        l = r = x
        while l > 0 and b[yy, l - 1] and x - l < 20: l -= 1
        while r < b.shape[1] - 1 and b[yy, r + 1] and r - x < 20: r += 1
        w.append(r - l + 1)
    return bool(w) and np.percentile(w, 20) <= 8


def analyse(im, skip=3.8, debug=None, ink=150):
    b = (im < ink).astype(np.uint8)
    nl, lt = remove_lines(b)
    H, W = b.shape; c = HALF * S
    R = np.max([cv2.filter2D(cv2.morphologyEx(nl, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)).astype(np.float32), -1, k) for k in KER], 0)
    Rf = np.max([cv2.filter2D(nl.astype(np.float32), -1, np.where(k > 0, k, 0)) for k in KER], 0)
    # вертикальные штрихи (штили, тактовые черты)
    bc = cv2.morphologyEx(b, cv2.MORPH_CLOSE, np.ones((5, 1), np.uint8))
    V = cv2.morphologyEx(bc, cv2.MORPH_OPEN, np.ones((int(2.1 * S), 1), np.uint8))
    steps = range(-11, 13)              # ступени от средней линейки (B4) вниз положительно
    cand = []
    x0 = int((1 + skip) * S)
    for p in steps:
        y = c + p * S // 2
        row = R[y - 3:y + 4].max(0)
        pen = np.abs(R[y - 3:y + 4].argmax(0) - 3) * .012
        row = row - pen
        for x in np.flatnonzero(((row > TH[0]) | ((row > TH[1]) & (Rf[y - 3:y + 4].max(0) > TH[2]))) & (row >= cv2.dilate(row.reshape(1, -1), np.ones((1, 9))).ravel() - 1e-6)):
            if x > x0: cand.append((float(row[x]), int(x), p))
    cand.sort(reverse=True)
    heads = []
    for sc, x, p in cand:
        bad = False
        for h in heads:
            dx, dp = abs(h['x'] - x), abs(h['p'] - p)
            if (dp == 0 and dx < 17) or (dp == 1 and dx < 18): bad = True; break
        if bad: continue
        # штиль рядом
        y = c + p * S // 2
        sx = None
        for d, lo, hi in ((1, 6, 17), (-1, 6, 17)):
            for dd in range(lo, hi):
                xx = x + d * dd
                if 0 <= xx < W and V[max(0, y - 10):y + 11, xx].sum() >= 7:
                    rr = [(a, e) for a, e in runs(V[:, xx]) if a <= y + 10 and e >= y - 10]
                    if rr and (sx is None or abs(dd - 11) < abs(abs(sx[0] - x) - 11)): sx = (xx, rr[0][0], rr[0][1], d)
        if sx is None or not true_stem(b, sx, y): continue
        heads.append(dict(x=x, p=p, sc=sc, stem=sx))
    # ложные головки внутри рёбер: широкий горизонтальный чёрный фрагмент
    bar = cv2.morphologyEx(nl, cv2.MORPH_OPEN, np.ones((5, int(2.8 * S)), np.uint8))
    out = []
    for h in heads:
        y = c + h['p'] * S // 2
        if bar[max(0, y - 5):y + 6, max(0, h['x'] - 9):h['x'] + 10].mean() > .5: continue
        # головка у самого конца штиля, но тонкая по вертикали, — это конец ребра
        if min(abs(y - h['stem'][1]), abs(h['stem'][2] - y)) < .8 * S:
            t = [next((e - a for a, e in runs(nl[:, xx]) if a - 2 <= y <= e + 2), 0) for xx in (h['x'] - 4, h['x'], min(W - 1, h['x'] + 4))]
            if max(t) < 14: continue
        out.append(h)
    # у штиля свободен ровно один конец: головка на втором конце — это обрывок ребра
    drop = set()
    for i, h in enumerate(out):
        for j in range(i):
            q = out[j]
            if abs(q['stem'][0] - h['stem'][0]) <= 3 and abs(q['p'] - h['p']) >= 4:
                yy = [c + t['p'] * S // 2 for t in (h, q)]
                a_, e_ = min(h['stem'][1], q['stem'][1]), max(h['stem'][2], q['stem'][2])
                if min(yy) - a_ < S and e_ - max(yy) < S:
                    drop.add(i if h['sc'] < q['sc'] else j)
    out = [h for i, h in enumerate(out) if i not in drop]
    heads = sorted(out, key=lambda h: h['x'])
    # группировка в события
    ev = []
    for h in heads:
        placed = False
        for g in ev[-3:]:
            gx = np.mean([q['x'] for q in g])
            same = any(abs(q['stem'][0] - h['stem'][0]) <= 4 and min(q['stem'][2], h['stem'][2]) - max(q['stem'][1], h['stem'][1]) > 0 for q in g)
            sec = any(abs(q['p'] - h['p']) <= 2 and q['stem'][3] != h['stem'][3] for q in g)
            if same or abs(gx - h['x']) < 12 or (sec and abs(gx - h['x']) < 31 and len(g) < 2):
                if abs(gx - h['x']) < 34: g.append(h); placed = True; break
        if not placed: ev.append([h])
    # у домбры две струны: в событии не больше двух звуков
    ev = [g if len(g) <= 2 else sorted(g, key=lambda h: -h['sc'])[:2] for g in ev]
    # тактовые черты
    bars = []
    top, bot = c - 2 * S, c + 2 * S
    for x in range(x0, W):
        for a, e in runs(V[:, x]):
            if abs(a - top) <= 8 and abs(e - bot) <= 9 and not any(abs(h['x'] - x) < 17 and -5 <= h['p'] <= 5 for h in heads):
                if not bars or x - bars[-1] > 14: bars.append(x)
                else: bars[-1] = x
    events = []
    for g in ev:
        n = 0
        for h in g:
            sx, a, e, d = h['stem']
            y = c + h['p'] * S // 2
            ys = [c + q['p'] * S // 2 for q in g if abs(q['stem'][0] - sx) <= 4] or [y]
            up = (min(ys) - a) >= (e - max(ys))
            best = 0
            for off in (-9, -7, 7, 9):
                xx = sx + off
                if not 0 <= xx < W: continue
                seg = nl[max(0, a - 6):max(0, min(ys) - 11), xx] if up else nl[max(ys) + 12:e + 7, xx]
                if not up: seg = seg[::-1]
                seg = seg[:int(3.1 * S)]
                k = 0
                for r0, r1 in runs(seg):
                    t = r1 - r0
                    if 5 <= t <= 15: k += 1
                    elif 15 < t <= 30: k += 2
                best = max(best, min(k, 3))
            n = max(n, best)
        events.append(dict(x=int(np.mean([h['x'] for h in g])), p=sorted({-h['p'] for h in g}), b=n,
                           sc=float(np.mean([h['sc'] for h in g]))))
    if debug:
        v = cv2.cvtColor(im, cv2.COLOR_GRAY2BGR)
        for g in ev:
            for h in g: cv2.circle(v, (h['x'], c + h['p'] * S // 2), 7, (0, 0, 255), 2)
        for e in events: cv2.putText(v, str(e['b']), (e['x'] - 5, 2 * HALF * S - 6), 0, .6, (200, 80, 0), 2)
        for x in bars: cv2.line(v, (x, c - 60), (x, c + 60), (0, 160, 0), 2)
        cv2.imwrite(debug, v)
    return events, bars


def key_mass(im):
    """Доля чернил у места первого диеза (F5) и первого бемоля (B4) сразу после ключа."""
    b = (im < 150).astype(np.uint8); nl, _ = remove_lines(b); c = HALF * S
    x0, x1 = int(4.4 * S), int(5.7 * S)
    return [float(nl[c - 3 * S:c - S + 1, x0:x1].mean()), float(nl[c - S:c + S + 1, x0:x1].mean())]


def key_fifths(systems):
    """Один диез, один бемоль или ничего — голосованием по системам."""
    v = [0 if max(s['key']) < .27 else (1 if s['key'][0] > s['key'][1] else -1) for s in systems]
    return max((0, 1, -1), key=v.count) if v else 0


def midi(step, fifths):
    i = 6 + 7 * 4 + step              # B4
    o, d = divmod(i, 7)
    a = 1 if fifths > 0 and d in SHARPS[:fifths] else -1 if fifths < 0 and d in FLATS[:-fifths] else 0
    return 12 * (o + 1) + STEP_PC[d] + a


def read_image(g, fifths=0, debug=None, skip=3.8):
    """g — серое изображение страницы. Порог подбирается без разметки: жирная и бледная
    печать требуют разных значений, берём тот, при котором найдено больше событий."""
    notes = lambda r: sum(len(e['p']) for x in r for e in x['events'])
    best = []
    for lim in (140, 200):
        r = read_mode(g, fifths, f'{debug}_L{lim}' if debug else None, skip, lim)
        if notes(r) > 1.05 * notes(best): best = r
    return best


def read_mode(g, fifths, debug, skip, lim):
    s0 = spacing(binarize(g, lim)[1])
    if s0 is None: return []
    if s0 < 11:                        # мелкий скан — увеличиваем
        k = 14 / s0
        g = cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    elif s0 > 32:
        g = cv2.resize(g, None, fx=20 / s0, fy=20 / s0, interpolation=cv2.INTER_AREA)
    n, b = binarize(g, lim)
    a = skew(b)
    if abs(a) >= .5:
        h, w = g.shape
        g = cv2.warpAffine(g, cv2.getRotationMatrix2D((w / 2, h / 2), a, 1), (w, h), flags=cv2.INTER_CUBIC, borderValue=255)
        n, b = binarize(g, lim)
    s = spacing(b)
    if s is None: return []
    out = []
    for i, st in enumerate(staves(b, s)):
        im = normalise(n, st, s)
        ev, bars = analyse(im, skip, f'{debug}_{i:02d}.png' if debug else None, 190 if lim > 150 else 150)
        if len(ev) < 3: continue
        out.append(dict(events=[dict(p=[midi(q, fifths) for q in e['p']], step=e['p'], d=[1, .5, .25, .125][e['b']], x=e['x']) for e in ev], bars=bars, y=float(st['cy'][(st['x0'] + st['x1']) // 2] / b.shape[0]), key=key_mass(im)))
    return out


def load(path, dpi=220):
    if path.lower().endswith('.pdf'):
        with tempfile.TemporaryDirectory() as t:
            subprocess.run(['pdftoppm', '-r', str(dpi), '-gray', '-png', path, t + '/p'], check=True, timeout=120)
            return [cv2.imread(os.path.join(t, f), 0) for f in sorted(os.listdir(t))]
    return [cv2.imread(path, 0)]


def to_events(systems, fifths=None):
    if fifths is None: fifths = key_fifths(systems)
    ev, bar = [], 0
    for si, s in enumerate(systems):
        k = 0
        for e in s['events']:
            while k < len(s['bars']) and s['bars'][k] < e['x']: k += 1; bar += 1
            ev.append(dict(p=[midi(q, fifths) for q in e['step']], d=e['d'], bar=bar, sys=si))
        bar += 1
    return ev


def main():
    a = argparse.ArgumentParser()
    a.add_argument('path'); a.add_argument('--fifths', type=int)
    a.add_argument('--systems', help='диапазон систем, например 5-20'); a.add_argument('--debug')
    o = a.parse_args()
    sysl = []
    for i, g in enumerate(load(o.path)):
        sysl += read_image(g, 0, f'{o.debug}_{i}' if o.debug else None)
    if o.systems:
        lo, hi = (o.systems.split('-') + [''])[:2]
        sysl = sysl[int(lo or 0):int(hi) if hi else None]
    json.dump(dict(systems=len(sysl), events=to_events(sysl, o.fifths), y=[s['y'] for s in sysl]), sys.stdout)


if __name__ == '__main__':
    main()
