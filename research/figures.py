import json, sys, numpy as np, matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt; from matplotlib.patches import FancyBboxPatch
sys.path.insert(0, '.')
INK, MUT, GRID = '#1f2933', '#5f6b76', '#e3e6ea'; B, O, A = '#257de0', '#00b894', '#f47230'
plt.rcParams.update({'font.family': 'Liberation Sans', 'font.size': 11, 'text.color': INK, 'axes.labelcolor': INK, 'xtick.color': MUT, 'ytick.color': MUT, 'axes.edgecolor': '#c5cbd1', 'axes.spines.top': False, 'axes.spines.right': False, 'axes.axisbelow': True, 'axes.unicode_minus': False, 'savefig.dpi': 200})
ru = lambda v, n=2: f'{v + 0.0 if abs(v) > 1e-9 else 0:.{n}f}'.replace('.', ',').replace('-', '−')
def save(f, n): f.savefig(f'fig/{n}.png', bbox_inches='tight', facecolor='white'); plt.close(f)
def box(ax, x, y, w, h, t, fc='#eef4fc', ec=B, fs=10.5, **k): ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle='round,pad=0,rounding_size=.08', fc=fc, ec=ec, lw=1.3)); ax.text(x + w / 2, y + h / 2, t, ha='center', va='center', fontsize=fs, linespacing=1.35, **k)
def arr(ax, a, b, **k): ax.annotate('', b, a, arrowprops=dict(arrowstyle='-|>', color=MUT, lw=1.3, shrinkA=0, shrinkB=0, **k))
def canvas(w, h): f, ax = plt.subplots(figsize=(w, h)); ax.set_xlim(0, w); ax.set_ylim(0, h); ax.axis('off'); return f, ax

def scheme():
    f, ax = canvas(10, 4.2)
    for i, (t, s) in enumerate([('Скан нот', 'PDF или фото'), ('Распознавание', 'нотные события'), ('Аппликатура', 'положение руки'), ('Признаки', 'пять групп'), ('Индекс', '0–10 и профиль')]):
        box(ax, .1 + i * 2, 2.9, 1.65, 1, f'{t}\n{s}'); i < 4 and arr(ax, (1.77 + i * 2, 3.4), (2.08 + i * 2, 3.4))
    box(ax, 2.1, 1.45, 1.65, .8, 'MusicXML\n(если есть)', fc='#f5f6f7', ec=MUT); arr(ax, (2.93, 2.27), (2.93, 2.88))
    box(ax, 5.1, 1.45, 2.65, .8, 'Корпус кюев: медианы,\nвеса групп', fc='#f5f6f7', ec=MUT); arr(ax, (7.77, 1.85), (8.6, 2.88))
    box(ax, 8.1, .1, 1.65, .9, 'Подбор\nследующего кюя', fc='#e9f8f2', ec=O); arr(ax, (8.92, 2.88), (8.92, 1.02))
    box(ax, 5.1, .1, 2.3, .9, 'Уровень ученика θ,\nсамооценка', fc='#e9f8f2', ec=O); arr(ax, (7.42, .68), (8.08, .68)); arr(ax, (8.08, .38), (7.42, .38)); save(f, 'scheme')

def flow():
    f, ax = canvas(10, 5.6); G = dict(fc='#f5f6f7', ec=MUT); box(ax, 3.9, 4.8, 2.2, .7, 'Главная страница', fontweight='bold')
    C = [('Ноты', ['Поиск, фильтр,\nсортировка', 'Страница кюя', 'Избранное,\nкомментарии']), ('Обучение', ['Вход', 'Видеоурок', 'Следующий урок\nпосле 80 %']), ('Жол картасы', ['Вход', 'Рекомендация', 'Самооценка\nи новый уровень']), ('Тюнер', ['Микрофон', 'Выбор строя', 'Настройка\nструны']), ('Загрузка нот', ['Вход', 'PDF или\nMusicXML', 'Расчёт\nсложности'])]
    for i, (t, r) in enumerate(C):
        x = .1 + i * 1.98; box(ax, x, 3.5, 1.75, .65, t, fontweight='bold'); arr(ax, (5, 4.78), (x + .87, 4.17))
        for j, q in enumerate(r): y = 2.35 - j * 1.12; box(ax, x, y, 1.75, .78, q, fs=9.5, **(dict(fc='#e9f8f2', ec=O) if (i, j) in ((2, 1), (2, 2), (4, 2)) else G)); arr(ax, (x + .87, y + (1.13 if j == 0 else 1.1)), (x + .87, y + .8))
    save(f, 'flow')

def arch():
    f, ax = canvas(10, 4.6); G = dict(fc='#f5f6f7', ec=MUT)
    box(ax, .1, 1.9, 1.7, 1.1, 'Браузер\nтюнер (YIN)\nсамооценка', **G)
    box(ax, 2.6, 1.9, 1.9, 1.1, 'Клиентская часть\nNext.js, React'); arr(ax, (1.82, 2.45), (2.58, 2.45))
    box(ax, 5.3, 1.9, 1.9, 1.1, 'Сервер\nExpress API'); arr(ax, (4.52, 2.45), (5.28, 2.45))
    ax.text(2.19, 2.62, 'HTTPS', ha='center', fontsize=8.5, color=MUT); ax.text(4.9, 2.62, '/api', ha='center', fontsize=8.5, color=MUT)
    box(ax, 8, 3.4, 1.9, 1, 'PostgreSQL\nданные', **G); box(ax, 8, 1.95, 1.9, 1, 'Том файлов\nноты, видео', **G)
    arr(ax, (7.22, 2.7), (7.98, 3.7)); arr(ax, (7.22, 2.45), (7.98, 2.45))
    box(ax, 5.3, .1, 1.9, 1, 'Очередь анализа\nPython, OpenCV', fc='#e9f8f2', ec=O); box(ax, 8, .1, 1.9, 1, 'Ядро модели\nаппликатура,\nиндекс', fc='#e9f8f2', ec=O)
    arr(ax, (6.25, 1.88), (6.25, 1.12)); arr(ax, (7.22, .6), (7.98, .6)); box(ax, 2.6, .1, 1.9, 1, 'Эксперименты\nглавы 3', fc='#e9f8f2', ec=O)
    ax.plot([3.55, 3.55, 8.95], [.08, -.25, -.25], color=MUT, lw=1.3, ls='--'); arr(ax, (8.95, -.25), (8.95, .08)); ax.text(6.25, -.5, 'тот же код модели', ha='center', fontsize=8.5, color=MUT); ax.set_ylim(-.6, 4.6); save(f, 'arch')

def er():
    f, ax = canvas(10, 6); ax.set_ylim(.6, 6)
    def t(x, y, n, rows, new=()):
        h = .34 + .27 * len(rows); ax.add_patch(plt.Rectangle((x, y - h), 2.35, h, fc='white', ec=B, lw=1.2)); ax.add_patch(plt.Rectangle((x, y - .34), 2.35, .34, fc='#eef4fc', ec=B, lw=1.2)); ax.text(x + .1, y - .17, n, va='center', fontweight='bold', fontsize=9.5)
        for i, r in enumerate(rows): ax.text(x + .1, y - .34 - .27 * (i + .5), r, va='center', fontsize=8.8, color='#0b6b49' if r in new else INK, fontweight='bold' if r in new else 'normal')
        return y - h
    t(3.8, 3.9, 'users', ['id', 'username, email', 'password (хеш), role', 'skill'], ['skill'])
    t(7.5, 5.9, 'sheet_music', ['id, title, composer', 'file_path, pages, tempo', 'difficulty', 'difficulty_index', 'difficulty_data', 'analysis_status', 'user_id'], ['difficulty_index', 'difficulty_data', 'analysis_status'])
    t(7.5, 2.9, 'practice_attempts', ['user_id, sheet_music_id', 'rating', 'difficulty_index', 'skill_before, skill_after', 'created_at'], ['rating', 'difficulty_index', 'skill_before, skill_after', 'user_id, sheet_music_id', 'created_at'])
    t(3.8, 1.9, 'user_achievements', ['user_id, code', 'earned_at'], ['user_id, code', 'earned_at']); t(.1, 5.9, 'video_lessons', ['id, title, video_url', 'duration'])
    t(.1, 4.3, 'video_views', ['user_id, video_id', 'progress', 'watched_seconds'], ['watched_seconds']); t(.1, 2.5, 'favorites', ['user_id', 'sheet_music_id']); t(3.8, 5.9, 'comments, comment_likes', ['user_id, content', 'sheet_music_id, video_id', 'parent_id'])
    L = lambda *p: ax.plot(*zip(*p), color=MUT, lw=1.1, zorder=0)
    L((4.97, 3.9), (4.97, 4.75)); L((6.15, 3.4), (7.5, 3.95)); L((6.15, 2.9), (7.5, 2.4)); L((4.97, 2.48), (4.97, 1.9)); L((3.8, 3.3), (2.45, 3.7)); L((3.8, 2.9), (2.45, 2.1)); L((1.27, 5.02), (1.27, 4.3)); L((8.67, 3.67), (8.67, 2.9)); L((6.15, 5.3), (7.5, 5.3))
    ax.text(.1, .75, 'Зелёным выделены поля и таблицы, добавленные для научной части и честного учёта занятий', fontsize=9, color=MUT); save(f, 'er')

def omr():
    import cv2, subprocess, glob, os, omr as M
    subprocess.run(['pdftoppm', '-r', '220', '-gray', '-png', '-f', '1', '-l', '1', '-singlefile', '../library/sheets/balbyrauyn.pdf', '/tmp/ob']); g = cv2.imread('/tmp/ob.png', 0)
    [os.remove(x) for x in glob.glob('/tmp/dbgf_*')]; r = M.read_image(g, debug='/tmp/dbgf'); y = [s['y'] for s in r]; i = 2; h = g.shape[0]; d = (y[i + 1] - y[i]) * h
    f, ax = plt.subplots(2, 1, figsize=(10, 4.4)); c = g[int(y[i] * h - .5 * d):int(y[i] * h + .5 * d)]; ax[0].imshow(c, cmap='gray', vmin=0, vmax=255, aspect='equal')
    fs = sorted(glob.glob('/tmp/dbgf_L140_*.png')); im = cv2.imread(fs[i])[..., ::-1]; ax[1].imshow(im[70:290]); [a.axis('off') for a in ax]; f.subplots_adjust(hspace=.05); save(f, 'omr')

def skip():
    from calibrate import ENG; import subprocess
    P = json.load(open('data/work/pieces.json')); p = next(p for p in P if p['id'] == 'Учебник 1:Сарыарқа')
    js = "const e=require('%sengine.js');const q=JSON.parse(require('fs').readFileSync(0));const o=[9,0.15].map(s=>{const r=e.features(q,{skip:s});return r.path.map(x=>[x.i,x.hand])});console.log(JSON.stringify(o))" % ENG
    a, b = json.loads(subprocess.run(['node', '-e', js], input=json.dumps(p['events']), capture_output=True, text=True, check=True).stdout)
    def jumps(w0, s): v = [h for i, h in s if w0 <= i < w0 + 120]; return np.abs(np.diff(v)).sum()
    w0 = max(range(0, len(p['events']) - 120, 20), key=lambda w: jumps(w, a) - jumps(w, b) - abs(jumps(w, b) - 40))
    f, ax = plt.subplots(2, 1, figsize=(10, 4.4), sharex=True, sharey=True)
    for x, s, t, c in ((ax[0], a, 'Без отбраковки', MUT), (ax[1], b, 'С отбраковкой', B)):
        v = [(i - w0, h) for i, h in s if w0 <= i < w0 + 120]; x.step(*zip(*v), where='mid', color=c, lw=2); x.set_title(t, loc='left', fontsize=11); x.grid(axis='y', color=GRID); x.set_ylabel('Положение, лад')
    ax[1].set_xlabel('Номер события во фрагменте'); save(f, 'skip')

def results():
    R = json.load(open('results.json')); N = {'shift': 'Перемещение', 'bigShift': 'Крупные скачки', 'stretch': 'Растяжка', 'register': 'Регистр', 'fretted2': 'Две прижатые струны*', 'independence': 'Независимость голосов', 'density': 'Плотность', 'fast': 'Мелкие длительности', 'rhythmEntropy': 'Разнообразие ритма', 'meterVar': 'Переменность размера', 'length': 'Длина', 'vocabulary': 'Словарь'}
    f, ax = plt.subplots(figsize=(9, 4.8)); ks = list(N)[::-1]
    for i, k in enumerate(ks):
        a, b = R['icc']['features'][k]; ax.plot([a, b], [i, i], color='#c5cbd1', lw=2, zorder=1); ax.scatter(a, i, s=64, color=MUT, zorder=2, label='без отбраковки' if not i else None, edgecolor='white'); ax.scatter(b, i, s=64, color=B, zorder=3, label='с отбраковкой' if not i else None, edgecolor='white')
    ax.set_yticks(range(len(ks)), [N[k] for k in ks], color=INK); ax.set_xlabel('Повторяемость между изданиями, ICC'); ax.grid(axis='x', color=GRID); ax.legend(frameon=False, loc='upper center', ncol=2, bbox_to_anchor=(.5, 1.1)); ax.set_xlim(min(-.05, min(min(v) for v in R['icc']['features'].values()) - .03), 1); ax.xaxis.set_major_formatter(lambda v, _: ru(v, 1)); save(f, 'icc')
    T = R['grade_table']; f, ax = plt.subplots(1, 2, figsize=(10, 4.3)); rg = np.random.default_rng(3)
    for x, j, t in ((ax[0], 4, 'Калиброванный индекс, оценка вне выборки'), (ax[1], 5, 'Длина, событий')):
        g = np.array([r[0] for r in T]); v = np.array([r[j] for r in T]); x.scatter(g + rg.uniform(-.13, .13, len(g)), v, s=36, color=B, alpha=.65, edgecolor='white', lw=.5)
        for c in sorted(set(g)): x.plot([c - .3, c + .3], [np.median(v[g == c])] * 2, color=INK, lw=2)
        x.set_xlabel('Класс ДМШ по программе'); x.set_title(t, loc='left', fontsize=11); x.grid(axis='y', color=GRID); x.set_xticks(range(1, 6))
    ax[0].yaxis.set_major_formatter(lambda v, _: ru(v, 1)); f.tight_layout(w_pad=3); save(f, 'grade')
    M = [('equal', 'Равные веса', MUT), ('length', 'Только длина', A), (None, 'Калиброванный индекс', B)]; S = [('grade', 'Программа 1\n(перекрёстно)', 'calibrated_cv'), ('book1', 'Порядок,\nУчебник 1', 'calibrated_ext'), ('book2', 'Порядок,\nУчебник 2', 'calibrated_ext'), ('grade2', 'Программа 2', 'calibrated_ext')]
    f, ax = plt.subplots(figsize=(10, 4.3))
    for m, (k, t, c) in enumerate(M):
        for i, (s, _, cal) in enumerate(S):
            d = R[s][k or cal]; x = i + (m - 1) * .22; ax.plot([x, x], d['ci'], color=c, lw=2, alpha=.8); ax.scatter(x, d['rho'], s=70, color=c, zorder=3, edgecolor='white', label=t if not i else None); ax.text(x + .035, d['rho'], ru(d['rho']), fontsize=9.5, va='center')
    ax.axhline(0, color='#9aa3ab', lw=1); ax.set_xticks(range(4), [s[1] for s in S], color=INK); ax.set_ylabel('ρ Спирмена, 95 % ДИ'); ax.set_yticks(np.arange(-.8, 1.01, .2)); ax.grid(axis='y', color=GRID); ax.yaxis.set_major_formatter(lambda v, _: ru(v, 1)); ax.legend(frameon=False, ncol=3, loc='upper center', bbox_to_anchor=(.5, 1.13)); save(f, 'external')
    f, ax = plt.subplots(figsize=(8.5, 4)); w, r = np.array(R['random_weights']['by_volume']).T; ax.scatter(w, r, s=22, color=B, alpha=.55, edgecolor='white', lw=.4); ax.axhline(R['grade']['length']['rho'], color=A, lw=2); ax.text(w.max(), R['grade']['length']['rho'] + .03, 'только длина', ha='right', fontsize=10); ax.set_ylim(None, .8)
    ax.axhline(0, color='#9aa3ab', lw=1); ax.set_xlabel('Вес группы «Объём» в случайном наборе весов'); ax.set_ylabel('ρ с классом'); ax.grid(color=GRID); [q.set_major_formatter(lambda v, _: ru(v, 1)) for q in (ax.xaxis, ax.yaxis)]; save(f, 'weights')
    f, ax = plt.subplots(1, 2, figsize=(10, 3.9)); P = [('random', 'Случайный', MUT), ('fixed', 'От простого к сложному', A), ('adaptive', 'Адаптивный', B)]; pk = list(R['sim'])
    for x, key, t in ((ax[0], 'zone', 'Доля кюев посильной трудности'), (ax[1], 'gain', 'Прирост уровня за курс')):
        for m, (k, n, c) in enumerate(P):
            v = [R['sim'][p][k][key] for p in pk]; x.bar(np.arange(3) + (m - 1) * .27, v, .25, color=c, label=n); [x.text(i + (m - 1) * .27, q + .01 * max(1, x.get_ylim()[1]), ru(q), ha='center', fontsize=9) for i, q in enumerate(v)]
        x.set_title(t, loc='left', fontsize=11); x.set_xticks(range(3), [ru(float(p)) for p in pk]); x.set_xlabel('Вероятность успеха, при которой учатся быстрее всего'); x.grid(axis='y', color=GRID); x.yaxis.set_major_formatter(lambda v, _: ru(v, 1))
    h, l = ax[0].get_legend_handles_labels(); f.legend(h, l, frameon=False, ncol=3, loc='upper center', bbox_to_anchor=(.5, 1.08)); f.tight_layout(w_pad=3); save(f, 'sim')
def shots():
    from PIL import Image
    D = 'data/work/shots/'
    def crop(n, o, h): im = Image.open(D + n).convert('RGB'); im.crop((0, 0, im.width, min(h, im.height))).save(f'fig/{o}.png')
    crop('02-library.png', 's_lib', 820); crop('03-piece.png', 's_piece', 1420); crop('06-learn-start.png', 's_learn', 1420)
    ims = [Image.open(D + n).convert('RGB').crop((0, 0, 390, 1040)) for n in ('11-m-home.png', '13-m-learn.png', '14-m-tuner.png')]; s = Image.new('RGB', (390 * 3 + 80, 1040), 'white'); [s.paste(im, (i * 430, 0)) for i, im in enumerate(ims)]; s.save('fig/s_mob.png')
if __name__ == '__main__':
    import os; os.makedirs('fig', exist_ok=True)
    for n in sys.argv[1:] or ['scheme', 'flow', 'arch', 'er', 'omr', 'skip', 'results', 'shots']: globals()[n](); print(n)
