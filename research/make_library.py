"""Каталог библиотеки: исходные ноты платформы и традиционные кюи из канала с рассчитанной сложностью."""
import json, glob, os, subprocess, sys, io
from PIL import Image, ImageOps
import omr, corpus as C
from calibrate import run
W = 'data/work/'; TG = 'data/channel/'; LIB = '../library/'
SRC = 'data/library/'
ORIG = {'1745211972159-mwmdj':'qairan-ake','1746316526537-c0bit':'adai','1746316593968-qdcapj':'balbyrauyn','1746316743430-fz1dmi':'jumyr-qylysh','1746316775942-4vn3yr':'alatau',
'1746316807746-rkgb7u':'qudasha','1746316886624-ba0aml':'korogly','1746316973683-9rgfs7':'ake-tolgauy','1746317029846-1pdoke':'aqsaq-qulan'}
# Ноты канала идут в отдельный пакет, а не в открытый репозиторий: многие страницы — сканы современных изданий.
# номер в каталоге канала -> (название, автор). Без ансамблей, партитур, цифровой записи, учебников и неподписанных снимков
def pub():
    K, D, S, N, A, J, Y = 'Құрманғазы', 'Дина Нұрпейісова', 'Сүгір', 'Н. Тілендиев', 'Қ. Ахмедияров', 'А. Жайымов', 'Қазанғап'
    t = {0:('Ілме',S),1:('Пиала','Халық күйі'),2:('Хайтарма','А. Спендиаров'),3:('Вечное движение','Ю. Шишаков'),4:('Талас','М. Әубәкіров'),6:('Мұнайшы Ақжелең',A),7:('Келіншек','Халық күйі'),8:('Түрмеден қашқан',K),
    9:('Қазақстанға 30 жыл',D),10:('Алтыныма','Б. Бекмұханбет'),12:('Күй ана',J),13:('Күнтай','Есір'),14:('Еркін елім',J),15:('Қызыл қайың',K),17:('Ақжелең',Y),19:('Шалқыма','Жантөре'),20:('Шабыт',A),21:('Жем суының тасқыны','Боғда'),
    23:('Кербез керік','Құлшар'),24:('Өмір толғауы','Б. Бекмұханбет'),25:('Қаратау шертпесі',S),26:('Бұлбұл',D),27:('Адай (II)',K),28:('Тойбастар',D),30:('Әлқисса',N),31:('Көроғлы (II)','Дәулеткерей'),32:('Балбырауын (II)',K),33:('Көкіл',Y),
    34:('Қосбасар',S),35:('Аңшының зары','Раздық'),36:('Жолаушы','Бәзғалам'),37:('Терісқақпай',K),39:('Қайран Нарын','Махамбет'),40:('Жекпе-жек',N),42:('Салтанат','Т. Момбеков'),43:('Өрлеу','С. Аубакиров'),44:('Күйбасы','Қартбай'),
    46:('Секіртпе','Белгісіз автор'),47:('Көңілді бикеш','Белгісіз автор'),53:('Дарабоз','С. Тұрысбеков'),54:('Серпер',K),55:('Он алтыншы жыл',D),56:('Науаи',D),57:('Аққу',N),58:('Детство','А. Енсепов'),59:('Бөгелек','Есбай'),
    60:('Көңіл толқыны','С. Тұрысбеков'),61:('Ақсақ құлан, Жошы хан','Халық күйі'),63:('Отпан тау',J),66:('Қуаныш',A),68:('Той бастар','Сейтек'),70:('Соқыр Есжан','Есжан'),71:('Қарасай','Халық күйі'),72:('Көне Тараз','Белгісіз автор'),
    75:('Бес жорға',S),77:('Баламишка',N),78:('Ташауыз','Шалмырза'),79:('Кең жайлау','Б. Қошмағанбетов'),80:('Ата толғауы',N),81:('Ақ қайың',A),82:('Телқоңыр',S),83:('Арпалыс',A),84:('Жұмыр қылыш (II)','Махамбет'),
    87:('Тоғыз түйеші','Есір'),89:('Жеңгем сүйер','Дәулеткерей'),90:('Жібек Жетісу',A),91:('Ыңғайтөк',S),92:('Күй ұран',A),93:('18 жасар Балжан қыз',Y),95:('Торы жорғаның бөгелек қақпайы',Y),96:('Терісқақпай','Есбай'),
    99:('Азамат қожа','Ә. Хасенов'),100:('Темірбектің төкпесі',N),102:('Күткенде',A),103:('Қосбасар V','Тәттімбет'),104:('Қосбасар VI','Тәттімбет'),105:('Ана толғауы',A),107:('Көңіл ашар','Түркеш'),111:('Хамаң толғауы',A),
    112:('Аңшылық','Дәулеткерей'),114:('Аңсау',N),115:('Би күйі','А. Жұбанов'),116:('Ақ жауын','С. Тұрысбеков'),117:('Атырау',A),120:('Ирең','Есір'),121:('Кәрі ақжелең',Y),122:('Ақжелең','Алтынай'),123:('Шалқыма',J),127:('Үлкен Қаратөс',Y),
    128:('Әке арманы','Белгісіз автор'),131:('Шалқыма',S),133:('Інілеріме','Т. Момбеков'),135:('Шәкәрім шаңырағы','А. Бекбосын'),137:('Бақтыбайдың әуені','Белгісіз автор'),138:('Домалатпай ақжелең',Y),139:('Ақсақ киік',K),
    140:('Мұраттың төкпесі','Белгісіз автор'),142:('Аман бол, шешем, аман бол',K),143:('Сылқым қыз','Қыздарбек'),144:('Назқоңыр',S),145:('Тоғыз тарау',S),148:('Көш керуен','Белгісіз автор'),150:('Жима',K),151:('Арман','Ахмет Байтұрсынұлы'),
    170:('Домбыра','А. Сұлтанбеков'),171:('Күрішшілер биі','Белгісіз автор'),174:('Әсем қоңыр',D)}
    return t
PUB = pub(); PACK = W + 'channel/'
def pages_of(files):
    out = []
    for f in files:
        f = TG + f
        if f.endswith('.pdf'):
            t = '/tmp/lib_pg'; [os.remove(x) for x in glob.glob(t + '*')]
            subprocess.run(['pdftoppm', '-r', '160', '-gray', '-png', f, t], check=True); out += [Image.open(x).convert('L').copy() for x in sorted(glob.glob(t + '*.png'))]
        else: out.append(ImageOps.exif_transpose(Image.open(f)).convert('L'))
    return out
# ноты с партией фортепиано или второй домбры: модель рассчитана на одну партию, сложность не указывается
NO_SCORE = {2, 3, 47, 63, 100, 105, 123}
def omr_rest():
    """Распознаёт страницы пакета, которых не было в исследовательском корпусе; те же файлы и имена, что у run_pages"""
    import run_pages as R, multiprocessing as mp; cat = json.load(open(TG + 'catalog.json')); J = []
    for i in PUB:
        if glob.glob(f'{R.OUT}/T_{i:03d}_*.json'): continue
        n = 0
        for f in cat[i]['files']:
            if f.endswith(('.m4a', '.docx', '.mp3')): continue
            for p in range(1, (R.npages(TG + f) if f.endswith('.pdf') else 1) + 1): J.append((f'T_{i:03d}_{n:02d}', TG + f, p)); n += 1
    print('страниц', len(J), flush=True)
    with mp.Pool(2, maxtasksperchild=40) as P: list(P.imap(R.job, J))
def events(i):
    s = []
    for q in sorted(glob.glob(f'{W}pages_json/T_{i:03d}_*.json'))[:C.FIRST_PAGES.get(i)]:
        r = json.load(open(q)); s += [] if isinstance(r, dict) else r
    return omr.to_events(s)
def score(m, ev, tempo=None):
    r = run([dict(events=ev, **({'tempo': tempo} if tempo else {}))])[0] if ev and len(ev) >= 40 else None
    m['difficulty'] = {k: r[k] for k in ('level', 'index', 'groups', 'features', 'meta')} if r else None
    print(f"{m['title'][:30]:30s} {m['composer'][:18]:18s} {m['pages']} стр. событий {len(ev or []):5d} {r and (r['index'], r['level'])}"); return m
def main():
    by = {p['id']: p for p in json.load(open(W + 'pieces.json'))}; out = []
    for k, slug in ORIG.items():
        t, c, tempo, *_ = C.L[k]; n = int(subprocess.run(['pdfinfo', SRC + k + '.pdf'], capture_output=True, text=True).stdout.split('Pages:')[1].split()[0])
        # скан «Адая» в библиотеке не распознаётся: сложность берётся по тому же кюю из печатного сборника
        ev = by['Сборник:Адай' if slug == 'adai' else f'Библиотека:{t}']['events']
        out.append(score(dict(title=t, composer='Белгісіз автор' if c == 'Белгісіз' else c, file=slug + '.pdf', tempo=tempo or None, pages=n), ev, tempo))
    json.dump(out, open(LIB + 'catalog.json', 'w'), ensure_ascii=False, indent=1)
    if sys.argv[1:] == ['base']: return
    os.makedirs(PACK, exist_ok=True); cat = json.load(open(TG + 'catalog.json')); out = []
    for i, (t, c) in PUB.items():
        name = f'kanal-{i:03d}.pdf'; im = pages_of([f for f in cat[i]['files'] if not f.endswith(('.m4a', '.mp3', '.docx'))])[:C.FIRST_PAGES.get(i)]
        if not os.path.exists(PACK + name):
            im = [x.resize((1240, round(x.height * 1240 / x.width)), Image.LANCZOS) for x in im]
            im[0].save(PACK + name, save_all=True, append_images=im[1:], resolution=150, quality=45)
        out.append(score(dict(title=t, composer=c, file=name, tempo=None, pages=len(im)), events(i) if i not in NO_SCORE and len(events(i)) >= 80 * len(im) else []))
    json.dump(out, open(PACK + 'catalog.json', 'w'), ensure_ascii=False, indent=1); print('пакет', len(out), 'без оценки', sum(not m['difficulty'] for m in out))
if __name__ == '__main__': omr_rest() if sys.argv[1:] == ['omr'] else main()
