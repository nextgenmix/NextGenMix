#!/usr/bin/env node
/* =========================================================
   NEXTGEN MIX · tools/perf-audit.js (v2)
   Geliştirici Sistem Gözlemcisi & Ölü Kod / Yük Takip Sistemi
   Kullanım: node tools/perf-audit.js
   (Node yoksa aynı denetimi çalıştırır: python tools/perf-audit.py)
   ========================================================= */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WWW = path.join(ROOT, 'www');
const ANDROID_SW = path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public', 'sw.js');

function walk(dir, exts, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, exts, out);
    else if (exts.includes(path.extname(ent.name).toLowerCase())) out.push(p);
  }
  return out;
}

const htmlFiles = walk(WWW, ['.html']);
const jsFiles = walk(WWW, ['.js']).filter(f => !f.endsWith('sw.js'));
const cssFiles = walk(WWW, ['.css']);

// 1) Tüm tanımlı HTML & JS içi id="..." değerlerini topla
const definedIds = new Set();
const htmlOnlyIds = new Set();
const idDefRe = /\bid\s*=\s*["'`]([A-Za-z_][A-Za-z0-9_-]*)["'`]/g;
const jsIdAssignRe = /\.id\s*=\s*['"`]([A-Za-z_][A-Za-z0-9_-]*)['"`]/g;

for (const f of htmlFiles) {
  const txt = fs.readFileSync(f, 'utf8');
  let m;
  while ((m = idDefRe.exec(txt))) { definedIds.add(m[1]); htmlOnlyIds.add(m[1]); }
}
const allJsText = jsFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');
const allCssText = cssFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');

for (const f of jsFiles) {
  const txt = fs.readFileSync(f, 'utf8');
  let m;
  idDefRe.lastIndex = 0;
  jsIdAssignRe.lastIndex = 0;
  while ((m = idDefRe.exec(txt))) definedIds.add(m[1]);
  while ((m = jsIdAssignRe.exec(txt))) definedIds.add(m[1]);
}

// 2) JS taraması: ölü #id, döngüler, kaldırılan özellik izleri, tick() içi hot-path
const missingIds = new Map();
const loops = [];
const forbiddenHits = [];
const tickHotHits = [];
const fileStats = [];

const idQueryRe = /(?:\$\$?\(\s*['"]#([A-Za-z_][A-Za-z0-9_-]*)|getElementById\(\s*['"]([A-Za-z_][A-Za-z0-9_-]*)['"]|querySelector(?:All)?\(\s*['"]#([A-Za-z_][A-Za-z0-9_-]*))/g;
const forbiddenRe = /\b(v-overview|mgEq|mgGate|mgComp|gateGrMini|compGrMini|dugan)\b/i;

for (const f of [...htmlFiles, ...jsFiles]) {
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  const txt = fs.readFileSync(f, 'utf8');
  const lines = txt.split(/\r?\n/);
  const isJs = f.endsWith('.js');
  if (isJs) fileStats.push({ rel, lines: lines.length, kb: +(Buffer.byteLength(txt, 'utf8') / 1024).toFixed(1) });

  let inTick = false;
  let tickDepth = 0;

  lines.forEach((line, idx) => {
    const ln = idx + 1;
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;

    const fm = forbiddenRe.exec(line);
    if (fm) forbiddenHits.push(`${rel}:${ln} → "${fm[1]}"`);

    if (!isJs) return;

    // #id sorguları
    let m;
    idQueryRe.lastIndex = 0;
    while ((m = idQueryRe.exec(line))) {
      const id = m[1] || m[2] || m[3];
      if (!id) continue;
      const after = line.slice(m.index + m[0].length);
      if (/^['"\s,.)\]]/.test(after) && !definedIds.has(id)) {
        if (!missingIds.has(id)) missingIds.set(id, []);
        missingIds.get(id).push(`${rel}:${ln}`);
      }
    }

    // Animasyon & Zamanlayıcı döngüleri
    if (/\b(requestAnimationFrame|setInterval)\s*\(/.test(line)) {
      loops.push(`${rel}:${ln}  →  ${trimmed.slice(0, 96)}`);
    }

    // processing.js tick() içi pahalı çağrı denetimi
    if (/^function\s+tick\s*\(/.test(trimmed)) { inTick = true; tickDepth = 0; }
    if (inTick) {
      for (const ch of line) {
        if (ch === '{') tickDepth++;
        else if (ch === '}') tickDepth--;
      }
      if (/\.innerHTML\s*=|\$\$\s*\(/.test(trimmed)) {
        tickHotHits.push(`${rel}:${ln}  →  ${trimmed.slice(0, 90)}`);
      }
      if (tickDepth <= 0 && ln > 1 && !/^function\s+tick\s*\(/.test(trimmed)) inTick = false;
    }
  });
}

// 3) HTML'de durup hem JS hem CSS'te hiç kullanılmayan sahipsiz #id'ler
const orphanHtmlIds = [];
for (const id of htmlOnlyIds) {
  const escId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const inJs = new RegExp(`\\b${escId}\\b`).test(allJsText);
  const inCss = new RegExp(`#${escId}(?![A-Za-z0-9_-])`).test(allCssText);
  if (!inJs && !inCss) orphanHtmlIds.push(id);
}

// 4) CSS içinde GPU dostu olmayan pahalı efektler (clip-path / backdrop-filter) ve ölü #id seçicileri
const dynPrefixes = new Set();
const dynPrefRe = /id=["'`]([A-Za-z_][A-Za-z0-9_-]*)\$\{/g;
let dpm;
while ((dpm = dynPrefRe.exec(allJsText))) dynPrefixes.add(dpm[1]);
const hexColRe = /^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const heavyHits = [];
const deadCssIds = new Map();
for (const f of cssFiles) {
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    const t = line.trim();
    if (t.startsWith('/*') || t.startsWith('*')) return;
    if (/clip-path\s*:|backdrop-filter\s*:/.test(t)) {
      heavyHits.push(`${rel}:${idx + 1}  →  ${t.slice(0, 90)}`);
    }
    const selPart = t.includes('{') ? t.split('{')[0] : ((t.includes(':') && t.includes(';')) ? '' : t);
    if (!selPart || selPart.startsWith('@')) return;
    const cssIdRe = /#([A-Za-z_][A-Za-z0-9_-]{2,})/g;
    let cm;
    while ((cm = cssIdRe.exec(selPart))) {
      const cid = cm[1];
      if (hexColRe.test(cid) || definedIds.has(cid)) continue;
      if ([...dynPrefixes].some(px => cid.startsWith(px))) continue;
      if (!deadCssIds.has(cid)) deadCssIds.set(cid, []);
      deadCssIds.get(cid).push(`${rel}:${idx + 1}`);
    }
  });
}

// 5) www/sw.js <-> Android assets/public/sw.js sürüm uyumu
const getSwVer = p => {
  if (!fs.existsSync(p)) return 'YOK';
  const m = fs.readFileSync(p, 'utf8').match(/CACHE\s*=\s*['"]([^'"]+)['"]/);
  return m ? m[1] : 'BİLİNMİYOR';
};
const wwwSw = getSwVer(path.join(WWW, 'sw.js'));
const andSw = getSwVer(ANDROID_SW);
const swSynced = wwwSw === andSw;

fileStats.sort((a, b) => b.lines - a.lines);

console.log('===============================================================');
console.log('  NEXTGEN MIX · ÖLÜ KOD & SİSTEM YÜKÜ TAKİP RAPORU (v2)');
console.log('===============================================================');
console.log(`\n[1] MODÜL BOYUTLARI (Top 10 / Toplam ${fileStats.length} JS dosya)`);
for (const st of fileStats.slice(0, 10)) {
  console.log(`  ${st.rel.padEnd(38)} ${String(st.lines).padStart(5)} satır  (${st.kb} KB)`);
}

console.log(`\n[2] ANİMASYON & ZAMANLAYICI DÖNGÜLERİ (${loops.length} adet)`);
for (const l of loops) console.log('  ' + l);

console.log(`\n[3] JS → HTML ÖLÜ / TANIMSIZ #ID SORGULARI (${missingIds.size} adet)`);
if (missingIds.size === 0) console.log('  ✓ Sıfır ölü #id sorgusu!');
else for (const [id, locs] of missingIds.entries()) console.log(`  ✗ #${id.padEnd(24)} (${locs.length}x)  ${locs.slice(0, 3).join(', ')}`);

console.log(`\n[4] HTML → JS/CSS SAHİPSİZ #ID ELEMANLARI (${orphanHtmlIds.length} adet)`);
if (orphanHtmlIds.length === 0) console.log('  ✓ Tüm HTML #id elemanları aktif olarak kullanılıyor!');
else console.log('  ! ' + orphanHtmlIds.slice(0, 20).join(', '));

console.log(`\n[5] KALDIRILAN ÖZELLİK / YASAKLI İZ TARAMASI (${forbiddenHits.length} adet)`);
if (forbiddenHits.length === 0) console.log('  ✓ Sıfır eski CH VIEW veya yasaklı ibare kalıntısı!');
else for (const h of forbiddenHits.slice(0, 15)) console.log('  ✗ ' + h);

console.log(`\n[6] 60FPS tick() HOT-PATH, ÖLÜ CSS #ID & AĞIR CSS DENETİMİ`);
if (tickHotHits.length === 0) console.log('  ✓ tick() içinde innerHTML / $$() yok!');
else for (const h of tickHotHits) console.log('  ✗ tick() hot-path: ' + h);
if (deadCssIds.size === 0) console.log('  ✓ Sıfır ölü CSS #id seçicisi!');
else for (const [cid, locs] of deadCssIds.entries()) console.log(`  ✗ CSS #${cid.padEnd(22)} (${locs.length}x)  ${locs.slice(0, 3).join(', ')}`);
console.log(`  • clip-path / backdrop-filter: ${heavyHits.length} adet`);

console.log(`\n[7] ANDROID ASSETS EŞİTLEME DURUMU`);
console.log(`  • www/sw.js: ${wwwSw} | android/.../sw.js: ${andSw} → ${swSynced ? '✓ EŞİT' : '⚠ EŞİTLEME GEREKLİ'}`);

const crit = missingIds.size + forbiddenHits.length + tickHotHits.length + deadCssIds.size;
console.log(`\n---------------------------------------------------------------`);
console.log(`  GENEL DURUM: ${crit === 0 ? '✓ TEMİZ (0 kritik bulgu)' : `✗ ${crit} KRİTİK BULGU VAR`}`);
console.log(`===============================================================\n`);
process.exitCode = crit === 0 ? 0 : 1;
