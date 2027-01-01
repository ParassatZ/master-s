"""Пакетное распознавание страниц корпуса с сохранением результата по каждой странице."""
import json, os, sys, glob, subprocess, multiprocessing as mp
import cv2, omr
OUT = 'data/work/pages_json'; os.makedirs(OUT, exist_ok=True)
T = 'data/channel/'
def job(j):
    key, path, page = j; o = f'{OUT}/{key}.json'
    if os.path.exists(o): return key
    try:
        if path.lower().endswith('.pdf'):
            t = f'/tmp/pg_{os.getpid()}'; subprocess.run(['pdftoppm', '-r', '220', '-gray', '-png', '-f', str(page), '-l', str(page), '-singlefile', path, t], check=True); g = cv2.imread(t + '.png', 0)
        else: g = cv2.imread(path, 0)
        if max(g.shape) > 3600: k = 3600 / max(g.shape); g = cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        r = omr.read_image(g)
    except Exception as e: r = dict(error=str(e))
    json.dump(r, open(o, 'w')); return key
def npages(p): return int([l for l in subprocess.run(['pdfinfo', p], capture_output=True, text=True).stdout.split('\n') if l.startswith('Pages')][0].split()[1])
if __name__ == '__main__':
    cv2.setNumThreads(1)
    A = glob.glob(T + 'files/9_*.pdf')[0]; B = glob.glob(T + 'files/10_*.pdf')[0]; K = sorted(glob.glob(T + 'files/А_Т*.pdf'))[0]
    J = [(f'A_{p:03d}', A, p) for p in range(52, 97)] + [(f'B_{p:03d}', B, p) for p in range(112, 155)]
    for f in sorted(glob.glob('data/library/*.pdf')):
        J += [(f'L_{os.path.basename(f)[:-4]}_{p:02d}', f, p) for p in range(1, npages(f) + 1)]
    import corpus as C
    for (t, p), (_, q) in zip(C.K[:-1], C.K[1:]):
        if C.lookup(C.GRADE, t, 'Құрманғазы') or C.lookup(C.GRADE2, t, 'Құрманғазы'):
            J += [(f'K_{k:03d}', K, k) for k in range(p + C.K_OFFSET, q + C.K_OFFSET + 1)]
    FREE = ('Құрм', 'Дәул', 'Тәттімбет', 'Қазанғап', 'Сейтек', 'Түркеш', 'Есбай', 'Есір', 'Дина', 'Махамбет', 'Құлшар', 'Боғда', 'Халық', 'Х.', 'Алтынай', 'Раздық')
    for i, x in enumerate(json.load(open(T + 'catalog.json'))):
        n = 0; cap = x['title'] + x['caption']
        lab = any(x['title'].lower().startswith(m[0].lower()) and m[1].lower() in x['composer'].lower() for m in C.T)
        if not (lab or x['composer'].startswith(FREE)) or 'дауыс' in cap or 'сандық' in cap or 'ансамбль' in cap or len(x['files']) > 8: continue
        for f in x['files']:
            if 'А_Т' in f or f.startswith(('files/9_', 'files/10_')) or f.endswith(('.m4a', '.docx', '.mp3')): continue
            if f.endswith('.pdf'):
                q = npages(T + f)
                if q > 8: continue
                for p in range(1, q + 1): J.append((f'T_{i:03d}_{n:02d}', T + f, p)); n += 1
            else: J.append((f'T_{i:03d}_{n:02d}', T + f, 1)); n += 1
    J = list(dict.fromkeys(J))
    print(len(J), flush=True)
    with mp.Pool(2, maxtasksperchild=40) as P:
        for n, k in enumerate(P.imap(job, J)):
            if n % 25 == 0: print(n, k, flush=True)
