#!/usr/bin/env node
/* =========================================================
   NEXTGEN MIX · tools/perf-audit.js
   Geliştirici Sistem Gözlemcisi & Statik Sağlık Denetçisi
   Kullanım: node tools/perf-audit.js
   ========================================================= */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WWW = path.join(ROOT, 'www');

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
const idDefRe = /\bid\s*=\s*["'`]([A-Za-z_][A-Za-z0-9_-]*)["'`]/g;
const jsIdAssignRe = /\.id\s*=\s*['"`]([A-Za-z_][A-Za-z0-9_-]*)['"`]/g;

for (const f of [...htmlFiles, ...jsFiles]) {
  const txt = fs.readFileSync(f, 'utf8');
  let m;
  while ((m = idDefRe.exec(txt))) definedIds.add(m[1]);
  while ((m = jsIdAssignRe.exec(txt))) definedIds.add(m[1]);
}

// 2) JS dosyalarında sorgulanan #id referanslarını, RAF/setInterval döngülerini ve ağır kalıpları tara
const missingIds = new Map(); // id -> [file:line]
const loops = [];
const heavyHits = [];
const fileStats = [];

const idQueryRe = /(?:\$\$?\(\s*['"]#([A-Za-z_][A-Za-z0-9_-]*)|getElementById\(\s*['"]([A-Za-z_][A-Za-z0-9_-]*)['"]|querySelector(?:All)?\(\s*['"]#([A-Za-z_][A-Za-z0-9_-]*))/g;

for (const f of jsFiles) {
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  const txt = fs.readFileSync(f, 'utf8');
  const lines = txt.split(/\r?\n/);
  fileStats.push({ rel, lines: lines.length, kb: +(Buffer.byteLength(txt, 'utf8') / 1024).toFixed(1) });

  lines.forEach((line, idx) => {
    const ln = idx + 1;
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;

    // #id sorguları
    let m;
    idQueryRe.lastIndex = 0;
    while ((m = idQueryRe.exec(line))) {
      const id = m[1] || m[2] || m[3];
      if (!id) continue;
      // Dinamik prefix'leri (ör. bFill + k) hariç tut: sadece tam literal kapatanlar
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
  });
}

// 3) CSS içinde GPU dostu olmayan pahalı efektleri kontrol et
for (const f of cssFiles) {
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    const t = line.trim();
    if (t.startsWith('/*') || t.startsWith('*')) return;
    if (/clip-path\s*:|backdrop-filter\s*:/.test(t)) {
      heavyHits.push(`${rel}:${idx + 1}  →  ${t.slice(0, 90)}`);
    }
  });
}

fileStats.sort((a, b) => b.lines - a.lines);

console.log('===============================================================');
console.log('  NEXTGEN MIX · DEVELOPER PERFORMANCE & DEAD-DOM AUDIT');
console.log('===============================================================');
console.log(`\n[1] MODÜL BOYUTLARI (Top 10 / Toplam ${fileStats.length} JS dosya)`);
for (const st of fileStats.slice(0, 10)) {
  console.log(`  ${st.rel.padEnd(38)} ${String(st.lines).padStart(5)} satır  (${st.kb} KB)`);
}

console.log(`\n[2] ANİMASYON & ZAMANLAYICI DÖNGÜLERİ (${loops.length} adet)`);
for (const l of loops) console.log('  ' + l);

console.log(`\n[3] POTANSİYEL ÖLÜ / TANIMSIZ #ID SORGULARI (${missingIds.size} benzersiz ID)`);
if (missingIds.size === 0) {
  console.log('  ✓ Sıfır ölü/tanımsız #id sorgusu!');
} else {
  for (const [id, locs] of missingIds.entries()) {
    console.log(`  #${id.padEnd(26)} (${locs.length}x)  ${locs.slice(0, 3).join(', ')}`);
  }
}

console.log(`\n[4] AĞIR CSS KURALLARI (clip-path / backdrop-filter: ${heavyHits.length} adet)`);
if (heavyHits.length === 0) {
  console.log('  ✓ Sıfır ağır clip-path / backdrop-filter!');
} else {
  for (const h of heavyHits.slice(0, 15)) console.log('  ' + h);
}
console.log('\n===============================================================\n');
