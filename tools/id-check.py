#!/usr/bin/env python3
# Tek seferlik hedefli tarama: kirik DOM ID + eksik dosya linki + sw.js esitleme
import os, re, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
WWW = os.path.join(ROOT, 'www')

def walk(base, exts):
    out = []
    for r, _, fs in os.walk(base):
        for f in fs:
            if os.path.splitext(f)[1].lower() in exts:
                out.append(os.path.join(r, f))
    return sorted(out)

html = walk(WWW, {'.html'})
js = [f for f in walk(WWW, {'.js'}) if not f.endswith('sw.js')]
id_def = re.compile(r'\bid\s*=\s*["\'`]([A-Za-z_][\w-]*)["\'`]')
js_assign = re.compile(r'\.id\s*=\s*["\'`]([A-Za-z_][\w-]*)["\'`]')
query = re.compile(r'(?:\$\$?\(\s*[\'"]#([A-Za-z_][\w-]*)|getElementById\(\s*[\'"]([A-Za-z_][\w-]*)[\'"]|querySelector(?:All)?\(\s*[\'"]#([A-Za-z_][\w-]*))')

defined = set()
for f in html + js:
    t = open(f, encoding='utf-8', errors='ignore').read()
    defined.update(id_def.findall(t))
    if f.endswith('.js'):
        defined.update(js_assign.findall(t))

print('=== KIRIK ID REFERANSLARI (JS + HTML inline -> tanimsiz) ===')
n = 0
for f in js + html:
    rel = os.path.relpath(f, ROOT).replace('\\', '/')
    for i, line in enumerate(open(f, encoding='utf-8', errors='ignore'), 1):
        s = line.strip()
        if s.startswith('//') or s.startswith('*'):
            continue
        for m in query.finditer(line):
            ident = m.group(1) or m.group(2) or m.group(3)
            after = line[m.end():m.end()+1]
            if ident and ident not in defined and after in '\'" ,.)]\n\r':
                print(f'{rel}:{i}  #{ident}')
                n += 1
print(f'TOPLAM: {n}')

print('=== INDEX.HTML DOSYA LINKLERI ===')
idx = open(os.path.join(WWW, 'index.html'), encoding='utf-8', errors='ignore').read()
for m in re.finditer(r'(?<![\w-])(?:src|href)\s*=\s*["\']([^"\'#]+)["\']', idx):
    u = m.group(1)
    if u.startswith(('http', 'data:', 'manifest', 'icons/', 'javascript')):
        continue
    p = os.path.join(WWW, u.split('?')[0])
    if not os.path.exists(p):
        print('EKSIK DOSYA:', u)
print('(listelenen yoksa tamam)')

print('=== SW.JS ESITLEME ===')
a = os.path.join(WWW, 'sw.js')
b = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public', 'sw.js')
if os.path.exists(b):
    ta, tb = open(a, 'rb').read(), open(b, 'rb').read()
    print('AYNI' if ta == tb else 'FARKLI! www vs android sw.js')
    print('www CACHE:', re.search(r"ngmix-shell-v\d+", ta.decode('utf8', 'ignore')).group(0))
    print('android CACHE:', re.search(r"ngmix-shell-v\d+", tb.decode('utf8', 'ignore')).group(0))
else:
    print('android sw.js yok')

print('=== SAHIPSIZ HTML ID (ne JS ne CSS kullanmiyor) ===')
all_js = '\n'.join(open(f, encoding='utf-8', errors='ignore').read() for f in js)
all_css = '\n'.join(open(f, encoding='utf-8', errors='ignore').read() for f in walk(WWW, {'.css'}))
html_ids = set()
for f in html:
    html_ids.update(id_def.findall(open(f, encoding='utf-8', errors='ignore').read()))
orphans = []
for ident in sorted(html_ids):
    esc = re.escape(ident)
    if not re.search(r'\b' + esc + r'\b', all_js) and not re.search(r'#' + esc + r'(?![\w-])', all_css):
        orphans.append(ident)
print(', '.join(orphans) if orphans else '(yok)')
print(f'TOPLAM: {len(orphans)}')