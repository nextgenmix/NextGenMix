#!/usr/bin/env python3
"""
NEXTGEN MIX · tools/perf-audit.py (v2)
Node.js olmayan makinelerde de tools/perf-audit.js ile birebir aynı
ölü kod, sahipsiz HTML, 60fps tick() hot-path ve Android eşitleme denetimini çalıştırır.
Kullanım: python tools/perf-audit.py
"""
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
WWW = os.path.join(ROOT, 'www')
ANDROID_SW = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public', 'sw.js')


def walk(base, exts):
    out = []
    for r, _, fs in os.walk(base):
        for f in fs:
            if os.path.splitext(f)[1].lower() in exts:
                out.append(os.path.join(r, f))
    return sorted(out)


html_files = walk(WWW, {'.html'})
js_files = [f for f in walk(WWW, {'.js'}) if not f.endswith('sw.js')]
css_files = walk(WWW, {'.css'})

id_def_re = re.compile(r'\bid\s*=\s*["\x27`]([A-Za-z_][A-Za-z0-9_-]*)["\x27`]')
js_id_assign_re = re.compile(r'\.id\s*=\s*["\x27`]([A-Za-z_][A-Za-z0-9_-]*)["\x27`]')
id_query_re = re.compile(
    r'(?:\$\$?\(\s*[\x27"]#([A-Za-z_][A-Za-z0-9_-]*)|'
    r'getElementById\(\s*[\x27"]([A-Za-z_][A-Za-z0-9_-]*)[\x27"]|'
    r'querySelector(?:All)?\(\s*[\x27"]#([A-Za-z_][A-Za-z0-9_-]*))'
)
forbidden_re = re.compile(r'\b(v-overview|mgEq|mgGate|mgComp|gateGrMini|compGrMini|dugan)\b', re.I)

defined_ids = set()
html_only_ids = set()
for f in html_files:
    txt = open(f, encoding='utf-8', errors='ignore').read()
    for ident in id_def_re.findall(txt):
        defined_ids.add(ident)
        html_only_ids.add(ident)

all_js_text = '\n'.join(open(f, encoding='utf-8', errors='ignore').read() for f in js_files)
all_css_text = '\n'.join(open(f, encoding='utf-8', errors='ignore').read() for f in css_files)

for f in js_files:
    txt = open(f, encoding='utf-8', errors='ignore').read()
    defined_ids.update(id_def_re.findall(txt))
    defined_ids.update(js_id_assign_re.findall(txt))

missing_ids = {}
loops = []
forbidden_hits = []
tick_hot_hits = []
file_stats = []

for f in html_files + js_files:
    rel = os.path.relpath(f, ROOT).replace('\\', '/')
    raw = open(f, encoding='utf-8', errors='ignore').read()
    lines = raw.splitlines()
    is_js = f.endswith('.js')
    if is_js:
        file_stats.append((rel, len(lines), round(len(raw.encode('utf-8')) / 1024, 1)))

    in_tick = False
    tick_depth = 0
    for ln, line in enumerate(lines, 1):
        trimmed = line.strip()
        if trimmed.startswith('//') or trimmed.startswith('*'):
            continue
        fm = forbidden_re.search(line)
        if fm:
            forbidden_hits.append(f'{rel}:{ln} -> "{fm.group(1)}"')
        if not is_js:
            continue

        for m in id_query_re.finditer(line):
            ident = m.group(1) or m.group(2) or m.group(3)
            after = line[m.end():]
            if ident and re.match(r'^[\x27"\s,.)\]]', after) and ident not in defined_ids:
                missing_ids.setdefault(ident, []).append(f'{rel}:{ln}')

        if re.search(r'\b(requestAnimationFrame|setInterval)\s*\(', line):
            loops.append(f'{rel}:{ln}  ->  {trimmed[:96]}')

        if re.match(r'^function\s+tick\s*\(', trimmed):
            in_tick = True
            tick_depth = 0
        if in_tick:
            tick_depth += line.count('{') - line.count('}')
            if re.search(r'\.innerHTML\s*=|\$\$\s*\(', trimmed):
                tick_hot_hits.append(f'{rel}:{ln}  ->  {trimmed[:90]}')
            if tick_depth <= 0 and not re.match(r'^function\s+tick\s*\(', trimmed):
                in_tick = False

orphan_html_ids = []
for ident in sorted(html_only_ids):
    in_js = re.search(rf'\b{re.escape(ident)}\b', all_js_text) is not None
    in_css = re.search(rf'#{re.escape(ident)}(?![A-Za-z0-9_-])', all_css_text) is not None
    if not in_js and not in_css:
        orphan_html_ids.append(ident)

dyn_prefixes = set(re.findall(r'id=["\x27`]([A-Za-z_][A-Za-z0-9_-]*)\$\{', all_js_text))
hex_col_re = re.compile(r'^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$')

heavy_hits = []
dead_css_ids = {}
for f in css_files:
    rel = os.path.relpath(f, ROOT).replace('\\', '/')
    for ln, line in enumerate(open(f, encoding='utf-8', errors='ignore').read().splitlines(), 1):
        t = line.strip()
        if t.startswith('/*') or t.startswith('*'):
            continue
        if re.search(r'clip-path\s*:|backdrop-filter\s*:', t):
            heavy_hits.append(f'{rel}:{ln}  ->  {t[:90]}')
        sel_part = t.split('{')[0] if '{' in t else ('' if (':' in t and ';' in t) else t)
        if not sel_part or sel_part.startswith('@'):
            continue
        for cm in re.finditer(r'#([A-Za-z_][A-Za-z0-9_-]{2,})', sel_part):
            cid = cm.group(1)
            if hex_col_re.match(cid) or cid in defined_ids:
                continue
            if any(cid.startswith(px) for px in dyn_prefixes):
                continue
            dead_css_ids.setdefault(cid, []).append(f'{rel}:{ln}')


def get_sw_ver(p):
    if not os.path.exists(p):
        return 'YOK'
    m = re.search(r'CACHE\s*=\s*[\x27"]([^\x27"]+)[\x27"]', open(p, encoding='utf-8', errors='ignore').read())
    return m.group(1) if m else 'BILINMIYOR'


www_sw = get_sw_ver(os.path.join(WWW, 'sw.js'))
and_sw = get_sw_ver(ANDROID_SW)
file_stats.sort(key=lambda x: x[1], reverse=True)

print('===============================================================')
print('  NEXTGEN MIX · OLU KOD & SISTEM YUKU TAKIP RAPORU (v2)')
print('===============================================================')
print(f'\n[1] MODUL BOYUTLARI (Top 10 / Toplam {len(file_stats)} JS dosya)')
for rel, cnt, kb in file_stats[:10]:
    print(f'  {rel:<38} {cnt:>5} satir  ({kb} KB)')

print(f'\n[2] ANIMASYON & ZAMANLAYICI DONGULERI ({len(loops)} adet)')
for l in loops:
    print('  ' + l)

print(f'\n[3] JS -> HTML OLU / TANIMSIZ #ID SORGULARI ({len(missing_ids)} adet)')
if not missing_ids:
    print('  OK: Sifir olu #id sorgusu!')
else:
    for ident, locs in missing_ids.items():
        print(f'  ERR: #{ident:<24} ({len(locs)}x)  {", ".join(locs[:3])}')

print(f'\n[4] HTML -> JS/CSS SAHIPSIZ #ID ELEMANLARI ({len(orphan_html_ids)} adet)')
if not orphan_html_ids:
    print('  OK: Tum HTML #id elemanlari aktif olarak kullaniliyor!')
else:
    print('  WARN: ' + ', '.join(orphan_html_ids[:20]))

print(f'\n[5] KALDIRILAN OZELLIK / YASAKLI IZ TARAMASI ({len(forbidden_hits)} adet)')
if not forbidden_hits:
    print('  OK: Sifir eski CH VIEW veya yasakli ibare kalintisi!')
else:
    for h in forbidden_hits[:15]:
        print('  ERR: ' + h)

print('\n[6] 60FPS tick() HOT-PATH, OLU CSS #ID & AGIR CSS DENETIMI')
if not tick_hot_hits:
    print('  OK: tick() icinde innerHTML / $$() yok!')
else:
    for h in tick_hot_hits:
        print('  ERR: tick() hot-path: ' + h)
if not dead_css_ids:
    print('  OK: Sifir olu CSS #id secicisi!')
else:
    for cid, locs in dead_css_ids.items():
        print(f'  ERR: CSS #{cid:<22} ({len(locs)}x)  {", ".join(locs[:3])}')
print(f'  - clip-path / backdrop-filter: {len(heavy_hits)} adet')

print('\n[7] ANDROID ASSETS ESITLEME DURUMU')
status_sw = 'ESIT' if www_sw == and_sw else 'ESITLEME GEREKLI'
print(f'  - www/sw.js: {www_sw} | android/.../sw.js: {and_sw} -> {status_sw}')

crit = len(missing_ids) + len(forbidden_hits) + len(tick_hot_hits) + len(dead_css_ids)
print('\n---------------------------------------------------------------')
print(f'  GENEL DURUM: {"TEMIZ (0 kritik bulgu)" if crit == 0 else f"{crit} KRITIK BULGU VAR"}')
print('===============================================================\n')
sys.exit(0 if crit == 0 else 1)
