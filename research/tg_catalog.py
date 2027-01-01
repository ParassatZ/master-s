#!/usr/bin/env python3
"""Каталог нот из экспорта канала Telegram (messages.html): кюй -> автор -> файлы."""
import sys, re, html, json
def parse(path):
    t = open(path, encoding='utf8').read(); out = []; cur = None
    for m in re.split(r'(?=<div class="message )', t)[1:]:
        cap = re.search(r'<div class="text">\s*(.*?)\s*</div>', m, re.S)
        cap = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', cap.group(1)))).strip() if cap else ''
        files = [html.unescape(x) for x in re.findall(r'<a class="(?:photo_wrap|media)[^"]*"\s+href="((?:photos|files)/[^"]+)"', m)]
        date = re.search(r'title="(\d\d)\.(\d\d)\.(\d{4})', m)
        if 'class="message service' in m: continue
        if cap:
            clean = re.sub(r'[^\w\s\-–—.,()«»“”"№:/+]', '', cap).strip()
            p = re.split(r'\s+[-–—]\s*|\s*[-–—]\s+', clean, maxsplit=1)
            cur = dict(composer=p[0].strip(' .') if len(p) == 2 else '', title=(p[1] if len(p) == 2 else clean).strip(' "“”«».'), caption=cap, date='-'.join(date.groups()[::-1]) if date else '', files=[])
            out.append(cur)
        if files:
            if cur is None or (not cap and 'joined' not in m): cur = dict(composer='', title=files[0].split('/')[-1].rsplit('.', 1)[0], caption='', date='', files=[]); out.append(cur)
            cur['files'] += files
    return [o for o in out if o['files']]
if __name__ == '__main__':
    c = parse(sys.argv[1]); json.dump(c, open(sys.argv[2], 'w'), ensure_ascii=False, indent=1)
    print(len(c), 'произведений,', sum(len(x['files']) for x in c), 'файлов')
    for x in c: print(x['composer'], '|', x['title'][:60], '|', len(x['files']), x['files'][0][-40:])
