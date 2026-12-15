/* =========================================================
   NEXTGEN MIX · modules/routing.js
   I/O Patch (X-Point & Liste), Custom Layer ve DCA/MG Modülü
   ========================================================= */
(() => {
'use strict';
const NG = window.NG;
const { $, $$, S, G, BUS_NAMES, FX_NAMES, TAPS, OUT_TAPS, chCode, getFaderMeta, getAllFaderIds } = NG;

// Varsayılan Routing alt durumları
/* routing.js üst kısmındaki S.rt içine quickIdx: -1 ekle */
S.rt = Object.assign({
  tab: 'io',          // 'io' | 'custom' | 'groups'
  ioSub: 'inputs',    // 'inputs' | 'outputs' | 'usb'
  ioView: 'dots',     // 'dots' (varsayılan kompakt noktalı matris) | 'matrix' (16x16 X-Point) | 'list'
  ioPort: 'xlr',      // 'xlr' | 'usb'
  patchLocked: false, // true: sahnede yanlış dokunma koruması
  quDsnakeZoom: 0,    // 0: ekrana tam sığdır, 1: orta, 2: büyük
  quDsnakeInZoom: 0,  // 0: ekrana tam sığdır (24x24), 1: orta, 2: büyük
  layer: 'c1',        // 'c1' | 'c2' | 'c3'
  filter: 'all',      // 'all' | 'ch' | 'aux' | 'busfx'
  grpSub: 'dca',      // 'dca' | 'mg'
  quickIdx: -1        // -1: kapalı, 0..3: hızlı atama seçili grup
}, S.rt);
if (S.rt.ioView === 'list' && !S.rt._userPickedView) S.rt.ioView = 'dots';

function isPatchLockedGuard() {
  if (!S.rt.patchLocked) return false;
  if (typeof NG.showToast === 'function') NG.showToast('🔒 Patch Kilidi aktif · Değiştirmek için kilidi açın');
  return true;
}
function patchLockBtnHtml() {
  return `<button type="button" class="rt-patch-lock${S.rt.patchLocked ? ' locked' : ''}" data-patchlock="1" title="Sahnede yanlış dokunmayı önlemek için I/O Patch'i kilitle/aç">${S.rt.patchLocked ? '🔒 KİLİTLİ' : '🔓 PATCH AÇIK'}</button>`;
}
function wirePatchLock(root) {
  const b = $('[data-patchlock]', root);
  if (b) {
    b.onclick = () => {
      S.rt.patchLocked = !S.rt.patchLocked;
      if (typeof NG.showToast === 'function') NG.showToast(S.rt.patchLocked ? '🔒 I/O Patch Kilitlendi' : '🔓 I/O Patch Kilidi Açıldı');
      NG.renderRouting();
    };
  }
}

let dragState = null;

NG.wireRouting = function() {
  $$('[data-rtab]').forEach(b => b.onclick = () => {
    S.rt.tab = b.dataset.rtab;
    $$('[data-rtab]').forEach(x => x.classList.toggle('on', x === b));
    NG.renderRouting();
  });

  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragEnd);
  window.addEventListener('pointercancel', onDragEnd);
};

/* ---------------- Sol Alt Raf: Seçili Moda Göre Dinamik ---------------- */
function renderBotRail() {
  const rail = $('#rtBotRail');
  rail.innerHTML = '';

  if (S.rt.tab === 'io') {
    if (S.mixer === 'x32') {
      const sub = (S.x32Io && S.x32Io.sub) || 'inputs';
      rail.innerHTML = `
        <div class="rt-rtitle">X32 I/O<br>ROUTING</div>
        <button class="rb cyan ${sub === 'inputs' ? 'on' : ''}" data-x32io="inputs">INPUTS<br>(1–32 CH)</button>
        <button class="rb amber ${sub === 'aes50' ? 'on' : ''}" data-x32io="aes50">STAGEBOX<br>AES50 A/B</button>
        <button class="rb ${sub === 'card' ? 'on' : ''}" data-x32io="card">CARD /<br>DANTE</button>
        <button class="rb ${sub === 'p16' ? 'on' : ''}" data-x32io="p16">ULTRANET<br>P16 (1–16)</button>
        <div class="grow"></div>
        <button class="rb amber o2" id="rtX32Local">1:1<br>LOCAL</button>
        <button class="rb cyan o2" id="rtX32Aes50">STAGEBOX<br>AES50 A</button>
        <button class="rb o2" id="rtX32Card">CARD /<br>DANTE</button>`;
      $$('[data-x32io]', rail).forEach(b => b.onclick = () => {
        S.x32Io.sub = b.dataset.x32io;
        NG.renderRouting();
      });
      const applyInPreset = (baseIdx, label) => {
        const blks = ['1-8', '9-16', '17-24', '25-32'];
        for (let i = 0; i < 4; i++) {
          S.x32Io.inBlocks[i] = baseIdx + i;
          if (NG.MixerBridge && NG.MixerBridge.setX32RoutingBlock) NG.MixerBridge.setX32RoutingBlock('IN', blks[i], baseIdx + i);
        }
        if (typeof NG.showToast === 'function') NG.showToast(`✓ X32 Inputs 1–32 → ${label}`);
        NG.renderRouting();
      };
      $('#rtX32Local', rail).onclick = () => applyInPreset(0, 'LOCAL 1–32');
      $('#rtX32Aes50', rail).onclick = () => applyInPreset(4, 'AES50 A 1–32 (Stagebox)');
      $('#rtX32Card', rail).onclick = () => applyInPreset(16, `${S.x32Io.cardType || 'CARD'} 1–32 (VSC)`);
      return;
    }

    if (S.mixer === 'qu24' && S.qu24) {
      const sub = S.qu24.ioSub || 'inputs';
      rail.innerHTML = `
        <div class="rt-rtitle">QU-24 I/O<br>dSNAKE</div>
        <button class="rb cyan ${sub === 'inputs' ? 'on' : ''}" data-quio="inputs">INPUT<br>SOURCE</button>
        <button class="rb amber ${sub === 'dsnakeIn' ? 'on' : ''}" data-quio="dsnakeIn">dSNAKE IN<br>(1–24)</button>
        <button class="rb green ${sub === 'dsnake' ? 'on' : ''}" data-quio="dsnake">dSNAKE OUT<br>(1–12)</button>
        <button class="rb ${sub === 'qudrive' ? 'on' : ''}" data-quio="qudrive">Qu-DRIVE<br>18-CH</button>
        <div class="grow"></div>
        <button class="rb amber o2" id="rtQuLocal">1:1<br>LOCAL</button>
        <button class="rb cyan o2" id="rtQuDsnake">dSNAKE<br>STAGEBOX</button>
        <button class="rb o2" id="rtQuUsb">Qu-DRIVE<br>USB VSC</button>`;
      $$('[data-quio]', rail).forEach(b => b.onclick = () => {
        S.qu24.ioSub = b.dataset.quio;
        NG.renderRouting();
      });
      const applyAllQuSrc = (mode, count, lbl) => {
        S.qu24.globalSrc = mode;
        for (let i = 0; i < count; i++) {
          S.qu24.chSrc[i] = mode;
          if (S.ch[i]) S.ch[i].src = mode === 'usb' ? 'USB B' : (mode === 'dsnake' ? 'dSNAKE' : 'LOCAL XLR');
          if (NG.MixerBridge && NG.MixerBridge.setQuChInputSource) NG.MixerBridge.setQuChInputSource(i, mode);
        }
        if (typeof NG.showToast === 'function') NG.showToast(`✓ Qu-24 Girişler → ${lbl}`);
        NG.renderRouting();
        if (NG.renderAll) NG.renderAll();
      };
      $('#rtQuLocal', rail).onclick = () => applyAllQuSrc('local', 27, 'LOCAL XLR (1–24 · ST1–3)');
      $('#rtQuDsnake', rail).onclick = () => applyAllQuSrc('dsnake', 27, 'dSNAKE STAGEBOX (AR2412/AB168)');
      $('#rtQuUsb', rail).onclick = () => applyAllQuSrc('usb', 18, 'Qu-DRIVE / USB-B 18-CH VSC');
      return;
    }

    rail.innerHTML = `
      <div class="rt-rtitle">XR18 I/O<br>(6 SEKME)</div>
      <button class="rb cyan ${S.rt.ioSub === 'inputs' ? 'on' : ''}" data-iosub="inputs">1·INPUT<br>(1–16·AUX)</button>
      <button class="rb ${S.rt.ioSub === 'usbret' ? 'on' : ''}" data-iosub="usbret">2·USB<br>RETURNS</button>
      <button class="rb ${S.rt.ioSub === 'usb' ? 'on' : ''}" data-iosub="usb">3·USB<br>SENDS</button>
      <button class="rb amber ${S.rt.ioSub === 'p16' ? 'on' : ''}" data-iosub="p16">4·P16<br>ULTRANET</button>
      <button class="rb ${S.rt.ioSub === 'auxout' || S.rt.ioSub === 'outputs' ? 'on' : ''}" data-iosub="auxout">5·AUX<br>OUT (1–6)</button>
      <button class="rb ${S.rt.ioSub === 'mainout' ? 'on' : ''}" data-iosub="mainout">6·MAIN /<br>PHONES</button>
      <div class="grow"></div>
      <button class="rb green o2" id="rtIoPresetsBtn">💾 I/O<br>PRESETS</button>`;

    $$('[data-iosub]', rail).forEach(b => b.onclick = () => {
      S.rt.ioSub = b.dataset.iosub;
      NG.renderRouting();
    });
    if ($('#rtIoPresetsBtn', rail)) {
      $('#rtIoPresetsBtn', rail).onclick = () => openIoPresetsModal();
    }
  }
  else if (S.rt.tab === 'custom') {
    rail.innerHTML = `
      <div class="rt-rtitle">HEDEF<br>KATMAN</div>
      <button class="rb cyan ${S.rt.layer === 'c1' ? 'on' : ''}" data-rtlayer="c1">CUSTOM 1</button>
      <button class="rb ${S.rt.layer === 'c2' ? 'on' : ''}" data-rtlayer="c2">CUSTOM 2</button>
      <button class="rb ${S.rt.layer === 'c3' ? 'on' : ''}" data-rtlayer="c3">CUSTOM 3</button>
      <div class="grow"></div>
      <button class="rb amber o2" id="rtPresetBtn">SAHNE<br>ÖNERİSİ</button>
      <button class="rb red o2" id="rtClearLayer">KATMANI<br>TEMİZLE</button>`;

    $$('[data-rtlayer]', rail).forEach(b => b.onclick = () => {
      S.rt.layer = b.dataset.rtlayer;
      NG.renderRouting();
    });
    $('#rtPresetBtn', rail).onclick = () => {
      const presets = {
        c1: ['ch:0', 'ch:1', 'ch:2', 'blank', 'ch:3', 'ch:4', 'ch:5', 'blank', 'bus:0', 'fx:0', 'main'],
        c2: ['ch:3', 'ch:4', 'ch:5', 'blank', 'ch:9', 'ch:10', 'ch:11', 'blank', 'bus:1', 'bus:2', 'main'],
        c3: ['ch:0', 'ch:1', 'ch:2', 'blank', 'ch:6', 'ch:7', 'ch:16', 'blank', 'bus:4', 'main']
      };
      S.custom[S.rt.layer] = [...presets[S.rt.layer]];
      if (NG.saveCustomLayers) NG.saveCustomLayers();
      if (S.layer === S.rt.layer && NG.buildStrips) NG.buildStrips();
      NG.renderRouting();
    };
    $('#rtClearLayer', rail).onclick = () => {
      S.custom[S.rt.layer] = [];
      if (NG.saveCustomLayers) NG.saveCustomLayers();
      if (S.layer === S.rt.layer && NG.buildStrips) NG.buildStrips();
      NG.renderRouting();
    };
  }
  else {
    rail.innerHTML = `
      <div class="rt-rtitle">GRUP<br>TÜRÜ</div>
      <button class="rb amber ${S.rt.grpSub === 'dca' ? 'on' : ''}" data-grpsub="dca">DCA<br>GROUPS</button>
      <button class="rb red ${S.rt.grpSub === 'mg' ? 'on' : ''}" data-grpsub="mg">MUTE<br>GROUPS</button>
      <div class="grow"></div>
      <button class="rb red o2" id="rtClearGrp">TÜMÜNÜ<br>TEMİZLE</button>`;

    $$('[data-grpsub]', rail).forEach(b => b.onclick = () => {
      S.rt.grpSub = b.dataset.grpsub;
      NG.renderRouting();
    });
    $('#rtClearGrp', rail).onclick = () => {
      const cnt = S.rt.grpSub === 'dca'
        ? (G.dcaNames ? G.dcaNames.length : 4)
        : (G.mgNames ? G.mgNames.length : 4);
      S.ch.forEach((c, idx) => {
        if (S.rt.grpSub === 'dca') {
          c.dca = Array(cnt).fill(0);
          if (NG.MixerBridge && NG.MixerBridge.setChDcaGroups) NG.MixerBridge.setChDcaGroups(idx, c.dca);
        } else {
          c.mg = Array(cnt).fill(0);
          if (NG.MixerBridge) NG.MixerBridge.setChMuteGroups(idx, c.mg);
        }
      });
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    };
  }
}

/* ---------------- Ana Render Yönlendiricisi ---------------- */
NG.renderRouting = function() {
  $$('[data-rtab]').forEach(x => x.classList.toggle('on', x.dataset.rtab === S.rt.tab));
  renderBotRail();

  const center = $('#rtCenter');
  center.innerHTML = '';

  if (S.rt.tab === 'io') renderIoScreen(center);
  else if (S.rt.tab === 'custom') renderCustomScreen(center);
  else renderGroupsScreen(center);
};

/* ---------------- 1) I/O PATCH EKRANI ---------------- */
const X32_IN_SOURCES = [
  'Local 1–8', 'Local 9–16', 'Local 17–24', 'Local 25–32',
  'AES50 A 1–8', 'AES50 A 9–16', 'AES50 A 17–24', 'AES50 A 25–32', 'AES50 A 33–40', 'AES50 A 41–48',
  'AES50 B 1–8', 'AES50 B 9–16', 'AES50 B 17–24', 'AES50 B 25–32', 'AES50 B 33–40', 'AES50 B 41–48',
  'Card 1–8', 'Card 9–16', 'Card 17–24', 'Card 25–32'
];
const X32_OUT_SOURCES = [
  'Local 1–8', 'Local 9–16', 'Local 17–24', 'Local 25–32',
  'AES50 A 1–8', 'AES50 A 9–16', 'AES50 A 17–24', 'AES50 A 25–32',
  'AES50 B 1–8', 'AES50 B 9–16', 'AES50 B 17–24', 'AES50 B 25–32',
  'Card 1–8', 'Card 9–16', 'Card 17–24', 'Card 25–32',
  'Out 1–8', 'Out 9–16', 'P16 1–8', 'P16 9–16'
];
const X32_P16_TAPS = ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD'];

function x32P16SrcLabel(srcIdx) {
  if (srcIdx === 0) return 'OFF';
  if (srcIdx >= 1 && srcIdx <= 16) return `BUS ${srcIdx}`;
  if (srcIdx === 17) return 'MAIN L';
  if (srcIdx === 18) return 'MAIN R';
  if (srcIdx >= 27 && srcIdx <= 58) {
    const ci = srcIdx - 27;
    const nm = S.ch[ci] ? S.ch[ci].name : ('CH' + String(ci + 1).padStart(2, '0'));
    return `DIR CH${String(ci + 1).padStart(2, '0')} · ${nm}`;
  }
  return `SRC ${srcIdx}`;
}

let x32PickModal = null; // { kind: 'block'|'p16', section, idx, title, curVal }

function renderX32IoScreen(center) {
  const io = S.x32Io;
  const sub = io.sub || 'inputs';
  const cardLbl = io.cardType || 'X-USB';
  const fmtSrc = s => s.replace(/^Card /, `${cardLbl} `);

  const shell = document.createElement('div');
  shell.className = 'rt-io-shell';

  if (sub === 'inputs') {
    const blocks = ['1-8', '9-16', '17-24', '25-32'];
    const x32View = io.ioView === 'blocks' ? 'blocks' : 'matrix';
    const x32Rows = [
      { key: 'loc',  cls: 'r-loc',  lbl: 'LOCAL',   sub: 'XLR 1–32',      base: 0,  min: 0,  max: 3 },
      { key: 'aesa', cls: 'r-dsn',  lbl: 'AES50 A', sub: 'Stagebox A',    base: 4,  min: 4,  max: 9 },
      { key: 'aesb', cls: 'r-aesb', lbl: 'AES50 B', sub: 'Stagebox B',    base: 10, min: 10, max: 15 },
      { key: 'card', cls: 'r-usb',  lbl: cardLbl,   sub: 'USB / Dante',   base: 16, min: 16, max: 19 }
    ];
    const bodyHtml = x32View === 'matrix' ? `
      <div class="rt-qu-mx-scroll${S.rt.patchLocked ? ' locked' : ''}">
        <div class="rt-qu-mx" style="grid-template-columns: 112px repeat(4, minmax(120px, 1fr)); grid-template-rows: 38px repeat(4, 48px);">
          <div class="rt-qu-mx-corner">KAYNAK ↓ / BLOK →</div>
          ${blocks.map((blk, bi) => {
            const val = io.inBlocks[bi] ?? bi;
            return `<div class="rt-qu-mx-ch" style="--sc:#1ec8ff"><b>CH ${blk}</b><span>${fmtSrc(X32_IN_SOURCES[val] || '')}</span></div>`;
          }).join('')}
          ${x32Rows.map(row => `
            <div class="rt-qu-mx-rlbl ${row.cls}">
              <b>${row.lbl}</b>
              <small>${row.sub}</small>
            </div>
            ${blocks.map((blk, bi) => {
              const val = io.inBlocks[bi] ?? bi;
              const isOn = val >= row.min && val <= row.max;
              const targetVal = row.base + bi;
              return `<button type="button" class="rt-qu-dot ${row.cls}${isOn ? ' on' : ''}" data-x32dot="${bi}:${blk}:${targetVal}" title="CH ${blk} → ${row.lbl} ${blk}">
                <i></i>${isOn ? `<span class="rt-x32-mx-sub">${fmtSrc(X32_IN_SOURCES[val] || '')}</span>` : ''}
              </button>`;
            }).join('')}
          `).join('')}
        </div>
      </div>` : `
      <div class="rt-x32-blkgrid">
        ${blocks.map((blk, bi) => {
          const val = io.inBlocks[bi] ?? bi;
          const srcTxt = fmtSrc(X32_IN_SOURCES[val] || X32_IN_SOURCES[0]);
          const cls = val >= 16 ? 'is-card' : (val >= 4 ? 'is-aes' : 'is-loc');
          return `
            <button type="button" class="rt-x32-blk ${cls}" data-x32blk="IN|${bi}|${blk}">
              <small>INPUTS CH ${blk}</small>
              <b>${srcTxt}</b>
              <span>Dokun · Kaynak Değiştir ▾</span>
            </button>`;
        }).join('')}
      </div>`;

    shell.innerHTML = `
      <section class="rt-card cyan-b rt-io-top">
        <div class="rt-head">
          <div class="rt-title">
            <b>X32 / M32 INPUT BLOCK ROUTING · LOCAL / STAGEBOX AES50 / ${cardLbl}</b>
            <span>/config/routing/IN/1-8..25-32 · Standart noktalı matris veya detaylı 8'li ofset seçimi</span>
          </div>
          <div class="rt-head-tools">
            ${patchLockBtnHtml()}
            <div class="rt-qu-vswitch">
              <button type="button" class="${x32View === 'matrix' ? 'on' : ''}" data-x32iov="matrix">● MATRİS</button>
              <button type="button" class="${x32View === 'blocks' ? 'on' : ''}" data-x32iov="blocks">☰ BLOK SEÇ</button>
            </div>
          </div>
        </div>
        ${bodyHtml}
        <div class="rt-x32-note">
          💡 <b>S16 / S32 / DL16 / DL32 Stagebox:</b> Matriste tek dokunuşla 8'li bloğu değiştirin; özel ofset (örn. AES50 A 33–40) için <b>☰ BLOK SEÇ</b> sekmesini kullanın.
        </div>
      </section>`;

    wirePatchLock(shell);
    $$('[data-x32iov]', shell).forEach(b => b.onclick = () => {
      io.ioView = b.dataset.x32iov === 'blocks' ? 'blocks' : 'matrix';
      NG.renderRouting();
    });
    $$('[data-x32dot]', shell).forEach(b => b.onclick = () => {
      if (isPatchLockedGuard()) return;
      const [biStr, blk, valStr] = b.dataset.x32dot.split(':');
      const bi = +biStr, v = +valStr;
      io.inBlocks[bi] = v;
      if (NG.MixerBridge && NG.MixerBridge.setX32RoutingBlock) NG.MixerBridge.setX32RoutingBlock('IN', blk, v);
      NG.renderRouting();
    });
  } else if (sub === 'aes50') {
    const blocks6 = ['1-8', '9-16', '17-24', '25-32', '33-40', '41-48'];
    const x32View = io.ioView === 'blocks' ? 'blocks' : 'matrix';
    const port = io.aesPort === 'B' ? 'B' : 'A';
    const portSec = port === 'B' ? 'AES50B' : 'AES50A';
    const portArr = port === 'B' ? io.aes50B : io.aes50A;
    const outRows = [
      { cls: 'r-loc',  lbl: 'LOCAL',    sub: 'XLR 1–32',    base: 0,  min: 0,  max: 3,  span: 4 },
      { cls: 'r-dsn',  lbl: 'AES50 A',  sub: 'Stagebox A',  base: 4,  min: 4,  max: 7,  span: 4 },
      { cls: 'r-aesb', lbl: 'AES50 B',  sub: 'Stagebox B',  base: 8,  min: 8,  max: 11, span: 4 },
      { cls: 'r-usb',  lbl: cardLbl,    sub: 'Card / DAW',  base: 12, min: 12, max: 15, span: 4 },
      { cls: 'r-out',  lbl: 'OUT 1–16', sub: 'Mix Outputs', base: 16, min: 16, max: 17, span: 2 },
      { cls: 'r-p16',  lbl: 'P16 1–16', sub: 'Ultranet',    base: 18, min: 18, max: 19, span: 2 }
    ];

    const bodyHtml = x32View === 'matrix' ? `
      <div class="rt-qu-ctrlbar" style="margin-bottom:6px;">
        <div class="rt-qu-gusb">
          <span>STAGEBOX PORTU:</span>
          <button type="button" class="${port === 'A' ? 'on' : ''}" data-x32port="A">● AES50 A (1–48 CH)</button>
          <button type="button" class="${port === 'B' ? 'on' : ''}" data-x32port="B">● AES50 B (1–48 CH)</button>
        </div>
        <div class="rt-qu-bulk">
          <button type="button" class="b-dsn" data-x32aesbulk="out">OUT 1–16 + LOCAL</button>
          <button type="button" class="b-loc" data-x32aesbulk="local">1:1 LOCAL</button>
          <button type="button" class="b-usb" data-x32aesbulk="p16">P16 1–16 + OUT</button>
        </div>
      </div>
      <div class="rt-qu-mx-scroll${S.rt.patchLocked ? ' locked' : ''}">
        <div class="rt-qu-mx" style="grid-template-columns: 108px repeat(6, minmax(0, 1fr)); grid-template-rows: 36px repeat(6, 44px);">
          <div class="rt-qu-mx-corner">AES50-${port} ↓</div>
          ${blocks6.map((blk, bi) => {
            const val = portArr[bi] ?? (bi < 2 ? 16 + bi : bi);
            return `<div class="rt-qu-mx-ch" style="--sc:${port === 'A' ? '#ffae2b' : '#2ee673'}"><b>${port} ${blk}</b><span>${fmtSrc(X32_OUT_SOURCES[val] || 'Out 1–8')}</span></div>`;
          }).join('')}
          ${outRows.map(row => `
            <div class="rt-qu-mx-rlbl ${row.cls}">
              <b>${row.lbl}</b>
              <small>${row.sub}</small>
            </div>
            ${blocks6.map((blk, bi) => {
              const val = portArr[bi] ?? (bi < 2 ? 16 + bi : bi);
              const isOn = val >= row.min && val <= row.max;
              const targetVal = row.base + (bi % row.span);
              return `<button type="button" class="rt-qu-dot ${row.cls}${isOn ? ' on' : ''}" data-x32odot="${portSec}:${bi}:${blk}:${targetVal}" title="AES50-${port} ${blk} → ${fmtSrc(X32_OUT_SOURCES[targetVal] || '')}">
                <i></i>${isOn ? `<span class="rt-x32-mx-sub">${fmtSrc(X32_OUT_SOURCES[val] || '')}</span>` : ''}
              </button>`;
            }).join('')}
          `).join('')}
        </div>
      </div>` : `
      <div class="rt-x32-aeswrap">
        <div class="rt-x32-aescol">
          <div class="rt-x32-subh">AES50 A PORT (STAGEBOX A · 48 CH)</div>
          <div class="rt-x32-outgrid">
            ${blocks6.map((blk, bi) => {
              const val = io.aes50A[bi] ?? (bi < 2 ? 16 + bi : bi);
              return `<button type="button" class="rt-x32-obtn" data-x32blk="AES50A|${bi}|${blk}"><small>AES50-A ${blk}</small><b>${fmtSrc(X32_OUT_SOURCES[val] || 'Out 1–8')}</b></button>`;
            }).join('')}
          </div>
        </div>
        <div class="rt-x32-aescol">
          <div class="rt-x32-subh">AES50 B PORT (STAGEBOX B / FOH LINK · 48 CH)</div>
          <div class="rt-x32-outgrid">
            ${blocks6.map((blk, bi) => {
              const val = io.aes50B[bi] ?? (bi < 2 ? 16 + bi : bi);
              return `<button type="button" class="rt-x32-obtn" data-x32blk="AES50B|${bi}|${blk}"><small>AES50-B ${blk}</small><b>${fmtSrc(X32_OUT_SOURCES[val] || 'Out 1–8')}</b></button>`;
            }).join('')}
          </div>
        </div>
      </div>`;

    shell.innerHTML = `
      <section class="rt-card amber-b rt-io-top">
        <div class="rt-head">
          <div class="rt-title">
            <b>STAGEBOX OUTPUTS · AES50 A &amp; AES50 B (S16 / S32 / DL16 / DL32)</b>
            <span>/config/routing/AES50A|B/1-8..41-48 · Standart noktalı matris veya detaylı 8'li ofset seçimi</span>
          </div>
          <div class="rt-head-tools">
            ${patchLockBtnHtml()}
            <div class="rt-qu-vswitch">
              <button type="button" class="${x32View === 'matrix' ? 'on' : ''}" data-x32iov="matrix">● MATRİS</button>
              <button type="button" class="${x32View === 'blocks' ? 'on' : ''}" data-x32iov="blocks">☰ BLOK SEÇ</button>
            </div>
          </div>
        </div>
        ${bodyHtml}
      </section>`;

    wirePatchLock(shell);
    $$('[data-x32iov]', shell).forEach(b => b.onclick = () => {
      io.ioView = b.dataset.x32iov === 'blocks' ? 'blocks' : 'matrix';
      NG.renderRouting();
    });
    $$('[data-x32port]', shell).forEach(b => b.onclick = () => {
      io.aesPort = b.dataset.x32port === 'B' ? 'B' : 'A';
      NG.renderRouting();
    });
    $$('[data-x32odot]', shell).forEach(b => b.onclick = () => {
      if (isPatchLockedGuard()) return;
      const [sec, biStr, blk, valStr] = b.dataset.x32odot.split(':');
      const bi = +biStr, v = +valStr;
      if (sec === 'AES50B') io.aes50B[bi] = v;
      else io.aes50A[bi] = v;
      if (NG.MixerBridge && NG.MixerBridge.setX32RoutingBlock) NG.MixerBridge.setX32RoutingBlock(sec, blk, v);
      NG.renderRouting();
    });
    $$('[data-x32aesbulk]', shell).forEach(b => b.onclick = () => {
      if (isPatchLockedGuard()) return;
      const mode = b.dataset.x32aesbulk;
      const vals = mode === 'local' ? [0, 1, 2, 3, 4, 5] : (mode === 'p16' ? [18, 19, 16, 17, 0, 1] : [16, 17, 0, 1, 2, 3]);
      vals.forEach((v, bi) => {
        portArr[bi] = v;
        if (NG.MixerBridge && NG.MixerBridge.setX32RoutingBlock) NG.MixerBridge.setX32RoutingBlock(portSec, blocks6[bi], v);
      });
      if (typeof NG.showToast === 'function') NG.showToast(`✓ AES50-${port} 1–48 güncellendi`);
      NG.renderRouting();
    });
  } else if (sub === 'card') {
    const blocks4 = ['1-8', '9-16', '17-24', '25-32'];
    const cards = ['X-USB', 'X-DANTE', 'X-LIVE', 'X-MADI'];
    const x32View = io.ioView === 'blocks' ? 'blocks' : 'matrix';
    const outRows = [
      { cls: 'r-loc',  lbl: 'LOCAL',    sub: 'XLR 1–32',    base: 0,  min: 0,  max: 3,  span: 4 },
      { cls: 'r-dsn',  lbl: 'AES50 A',  sub: 'Stagebox A',  base: 4,  min: 4,  max: 7,  span: 4 },
      { cls: 'r-aesb', lbl: 'AES50 B',  sub: 'Stagebox B',  base: 8,  min: 8,  max: 11, span: 4 },
      { cls: 'r-usb',  lbl: cardLbl,    sub: 'Loop / Card', base: 12, min: 12, max: 15, span: 4 },
      { cls: 'r-out',  lbl: 'OUT 1–16', sub: 'Mix Outputs', base: 16, min: 16, max: 17, span: 2 },
      { cls: 'r-p16',  lbl: 'P16 1–16', sub: 'Ultranet',    base: 18, min: 18, max: 19, span: 2 }
    ];

    const bodyHtml = x32View === 'matrix' ? `
      <div class="rt-qu-mx-scroll${S.rt.patchLocked ? ' locked' : ''}">
        <div class="rt-qu-mx" style="grid-template-columns: 112px repeat(4, minmax(120px, 1fr)); grid-template-rows: 36px repeat(6, 44px);">
          <div class="rt-qu-mx-corner">${cardLbl} OUT →</div>
          ${blocks4.map((blk, bi) => {
            const val = io.cardOut[bi] ?? bi;
            return `<div class="rt-qu-mx-ch" style="--sc:#2bc8ff"><b>OUT ${blk}</b><span>${fmtSrc(X32_OUT_SOURCES[val] || 'Local 1–8')}</span></div>`;
          }).join('')}
          ${outRows.map(row => `
            <div class="rt-qu-mx-rlbl ${row.cls}">
              <b>${row.lbl}</b>
              <small>${row.sub}</small>
            </div>
            ${blocks4.map((blk, bi) => {
              const val = io.cardOut[bi] ?? bi;
              const isOn = val >= row.min && val <= row.max;
              const targetVal = row.base + (bi % row.span);
              return `<button type="button" class="rt-qu-dot ${row.cls}${isOn ? ' on' : ''}" data-x32cdot="${bi}:${blk}:${targetVal}" title="${cardLbl} OUT ${blk} → ${fmtSrc(X32_OUT_SOURCES[targetVal] || '')}">
                <i></i>${isOn ? `<span class="rt-x32-mx-sub">${fmtSrc(X32_OUT_SOURCES[val] || '')}</span>` : ''}
              </button>`;
            }).join('')}
          `).join('')}
        </div>
      </div>` : `
      <div class="rt-x32-blkgrid">
        ${blocks4.map((blk, bi) => {
          const val = io.cardOut[bi] ?? bi;
          return `
            <button type="button" class="rt-x32-blk is-card" data-x32blk="CARD|${bi}|${blk}">
              <small>${cardLbl} OUT ${blk}</small>
              <b>${fmtSrc(X32_OUT_SOURCES[val] || 'Local 1–8')}</b>
              <span>Dokun · Çıkış Bloğu Seç ▾</span>
            </button>`;
        }).join('')}
      </div>`;

    shell.innerHTML = `
      <section class="rt-card cyan-b rt-io-top">
        <div class="rt-head">
          <div class="rt-title">
            <b>EXPANSION CARD &amp; DANTE / USB OUTPUTS (32×32)</b>
            <span>/config/routing/CARD/1-8..25-32 · Çok kanallı DAW kaydı, Dante ağı veya X-Live SD kart çıkışları</span>
          </div>
          <div class="rt-head-tools">
            ${patchLockBtnHtml()}
            <div class="rt-qu-vswitch">
              <button type="button" class="${x32View === 'matrix' ? 'on' : ''}" data-x32iov="matrix">● MATRİS</button>
              <button type="button" class="${x32View === 'blocks' ? 'on' : ''}" data-x32iov="blocks">☰ BLOK SEÇ</button>
            </div>
          </div>
        </div>
        <div class="rt-qu-ctrlbar" style="margin-bottom:6px;">
          <div class="rt-qu-gusb">
            <span>KART TİPİ:</span>
            ${cards.map(c => `<button type="button" class="${cardLbl === c ? 'on' : ''}" data-x32card="${c}">${c}</button>`).join('')}
          </div>
          <div class="rt-qu-bulk">
            <button type="button" class="b-loc" data-x32cbulk="local">1:1 LOCAL</button>
            <button type="button" class="b-dsn" data-x32cbulk="aesa">AES50 A 1–32</button>
            <button type="button" class="b-usb" data-x32cbulk="out">OUT 1–16 + LOC</button>
          </div>
        </div>
        ${bodyHtml}
        <div class="rt-x32-note">
          🌐 <b>${cardLbl} Aktif:</b> Dante Controller veya DAW kullanırken saat senkronunu <b>Setup → SYSTEM SETUP → CLOCK SYNC</b> üzerinden <b>CARD / DANTE</b> veya <b>INT 48 kHz</b> olarak ayarlayabilirsiniz.
        </div>
      </section>`;

    wirePatchLock(shell);
    $$('[data-x32iov]', shell).forEach(b => b.onclick = () => {
      io.ioView = b.dataset.x32iov === 'blocks' ? 'blocks' : 'matrix';
      NG.renderRouting();
    });
    $$('[data-x32cdot]', shell).forEach(b => b.onclick = () => {
      if (isPatchLockedGuard()) return;
      const [biStr, blk, valStr] = b.dataset.x32cdot.split(':');
      const bi = +biStr, v = +valStr;
      io.cardOut[bi] = v;
      if (NG.MixerBridge && NG.MixerBridge.setX32RoutingBlock) NG.MixerBridge.setX32RoutingBlock('CARD', blk, v);
      NG.renderRouting();
    });
    $$('[data-x32cbulk]', shell).forEach(b => b.onclick = () => {
      if (isPatchLockedGuard()) return;
      const mode = b.dataset.x32cbulk;
      const vals = mode === 'aesa' ? [4, 5, 6, 7] : (mode === 'out' ? [16, 17, 0, 1] : [0, 1, 2, 3]);
      vals.forEach((v, bi) => {
        io.cardOut[bi] = v;
        if (NG.MixerBridge && NG.MixerBridge.setX32RoutingBlock) NG.MixerBridge.setX32RoutingBlock('CARD', blocks4[bi], v);
      });
      if (typeof NG.showToast === 'function') NG.showToast(`✓ ${cardLbl} OUT 1–32 güncellendi`);
      NG.renderRouting();
    });
  } else {
    const mkP16Bank = (start, end, title) => `
      <div class="rt-p16-bank">
        <div class="rt-p16-bhead">${title}</div>
        ${io.p16.slice(start, end).map((item, k) => {
          const pi = start + k;
          return `
            <div class="rt-p16-row">
              <span class="rt-p16-num">P16-${String(pi + 1).padStart(2, '0')}</span>
              <button type="button" class="rt-p16-src" data-p16src="${pi}">${x32P16SrcLabel(item.src)} ▾</button>
              <button type="button" class="rt-p16-tap" data-p16tap="${pi}">${X32_P16_TAPS[item.tap] || 'PRE-FD'}</button>
            </div>`;
        }).join('')}
      </div>`;

    shell.innerHTML = `
      <section class="rt-card cyan-b rt-io-top">
        <div class="rt-head">
          <div class="rt-title">
            <b>ULTRANET P16 PERSONAL MONITOR OUTPUTS (1–16)</b>
            <span>/outputs/p16/01..16/src &amp; pos · Müzisyen P16-M mikserlerine giden 16 kanalın kaynağı ve Tap noktası</span>
          </div>
          <div class="rt-head-tools">
            ${patchLockBtnHtml()}
            <button type="button" class="rt-btn" id="rtX32P16Reset">1:1 CH 1–16</button>
          </div>
        </div>
        <div class="rt-p16-banks${S.rt.patchLocked ? ' locked' : ''}">
          ${mkP16Bank(0, 8, 'ULTRANET BANK A · P16 01 – 08')}
          ${mkP16Bank(8, 16, 'ULTRANET BANK B · P16 09 – 16')}
        </div>
      </section>`;

    wirePatchLock(shell);
    const p16Reset = $('#rtX32P16Reset', shell);
    if (p16Reset) p16Reset.onclick = () => {
      if (isPatchLockedGuard()) return;
      for (let pi = 0; pi < 16; pi++) {
        io.p16[pi].src = 27 + pi;
        io.p16[pi].tap = 3;
        if (NG.MixerBridge && NG.MixerBridge.setX32P16Out) NG.MixerBridge.setX32P16Out(pi + 1, 27 + pi, 3);
      }
      if (typeof NG.showToast === 'function') NG.showToast('✓ Ultranet P16 1–16 → 1:1 Direct Out CH01–16');
      NG.renderRouting();
    };
  }

  // Yüzer Dokunmatik Seçici Modal (Blok veya P16 Kaynağı)
  if (x32PickModal) {
    const m = x32PickModal;
    let body = '';
    if (m.kind === 'block') {
      const list = m.section === 'IN' ? X32_IN_SOURCES : X32_OUT_SOURCES;
      body = `<div class="rt-x32-mgrid">${list.map((s, vi) => `
        <button type="button" class="rt-x32-mbtn ${m.curVal === vi ? 'on' : ''}" data-x32mpick="${vi}">${fmtSrc(s)}</button>`).join('')}</div>`;
    } else {
      const p16BusBtns = Array.from({ length: 16 }, (_, b) => `<button type="button" class="rt-x32-mbtn ${m.curVal === b + 1 ? 'on' : ''}" data-x32mpick="${b + 1}">BUS ${b + 1}</button>`).join('');
      const p16ChBtns = Array.from({ length: 32 }, (_, ci) => {
        const v = 27 + ci;
        const nm = S.ch[ci] ? S.ch[ci].name : ('CH' + String(ci + 1).padStart(2, '0'));
        return `<button type="button" class="rt-x32-mbtn ${m.curVal === v ? 'on' : ''}" data-x32mpick="${v}">CH${String(ci + 1).padStart(2, '0')} · ${nm}</button>`;
      }).join('');
      body = `
        <div class="rt-x32-msub">MAIN &amp; BUS (1–16)</div>
        <div class="rt-x32-mgrid">
          <button type="button" class="rt-x32-mbtn ${m.curVal === 0 ? 'on' : ''}" data-x32mpick="0">✕ OFF</button>
          <button type="button" class="rt-x32-mbtn ${m.curVal === 17 ? 'on' : ''}" data-x32mpick="17">MAIN L</button>
          <button type="button" class="rt-x32-mbtn ${m.curVal === 18 ? 'on' : ''}" data-x32mpick="18">MAIN R</button>
          ${p16BusBtns}
        </div>
        <div class="rt-x32-msub">DIRECT OUT CHANNELS (CH01–CH32)</div>
        <div class="rt-x32-mgrid">${p16ChBtns}</div>`;
    }
    const mod = document.createElement('div');
    mod.className = 'rt-x32-mback';
    mod.id = 'rtX32Modal';
    mod.innerHTML = `<div class="rt-x32-mwin"><div class="rt-x32-mhead"><b>${m.title}</b><button type="button" class="rt-btn" id="rtX32MClose">✕ KAPAT</button></div>${body}</div>`;
    shell.appendChild(mod);
  }

  center.appendChild(shell);

  $$('[data-x32card]', shell).forEach(b => b.onclick = () => {
    io.cardType = b.dataset.x32card;
    NG.renderRouting();
  });
  $$('[data-x32blk]', shell).forEach(b => b.onclick = () => {
    if (isPatchLockedGuard()) return;
    const [section, idxStr, blk] = b.dataset.x32blk.split('|');
    const idx = +idxStr;
    const arr = section === 'IN' ? io.inBlocks : (section === 'AES50A' ? io.aes50A : (section === 'AES50B' ? io.aes50B : io.cardOut));
    x32PickModal = { kind: 'block', section, idx, blk, title: `${section} · BLOCK ${blk}`, curVal: arr[idx] ?? 0 };
    NG.renderRouting();
  });
  $$('[data-p16src]', shell).forEach(b => b.onclick = () => {
    if (isPatchLockedGuard()) return;
    const pi = +b.dataset.p16src;
    x32PickModal = { kind: 'p16', idx: pi, title: `ULTRANET P16-${String(pi + 1).padStart(2, '0')} SOURCE`, curVal: io.p16[pi].src };
    NG.renderRouting();
  });
  $$('[data-p16tap]', shell).forEach(b => b.onclick = () => {
    if (isPatchLockedGuard()) return;
    const pi = +b.dataset.p16tap;
    io.p16[pi].tap = (io.p16[pi].tap + 1) % X32_P16_TAPS.length;
    if (NG.MixerBridge && NG.MixerBridge.setX32P16Out) NG.MixerBridge.setX32P16Out(pi + 1, undefined, io.p16[pi].tap);
    NG.renderRouting();
  });
  const mClose = $('#rtX32MClose', shell);
  if (mClose) mClose.onclick = () => { x32PickModal = null; NG.renderRouting(); };
  const mBack = $('#rtX32Modal', shell);
  if (mBack) mBack.onclick = e => { if (e.target === mBack) { x32PickModal = null; NG.renderRouting(); } };
  $$('[data-x32mpick]', shell).forEach(b => b.onclick = () => {
    const v = +b.dataset.x32mpick;
    if (!x32PickModal) return;
    if (x32PickModal.kind === 'block') {
      const { section, idx, blk } = x32PickModal;
      const arr = section === 'IN' ? io.inBlocks : (section === 'AES50A' ? io.aes50A : (section === 'AES50B' ? io.aes50B : io.cardOut));
      arr[idx] = v;
      if (NG.MixerBridge && NG.MixerBridge.setX32RoutingBlock) NG.MixerBridge.setX32RoutingBlock(section, blk, v);
    } else {
      const pi = x32PickModal.idx;
      io.p16[pi].src = v;
      if (NG.MixerBridge && NG.MixerBridge.setX32P16Out) NG.MixerBridge.setX32P16Out(pi + 1, v, undefined);
    }
    x32PickModal = null;
    NG.renderRouting();
  });
}

const QU_DSNAKE_OUT_OPTS = [
  'MIX 1', 'MIX 2', 'MIX 3', 'MIX 4',
  'MIX 5-6 L', 'MIX 5-6 R', 'MIX 7-8 L', 'MIX 7-8 R', 'MIX 9-10 L', 'MIX 9-10 R',
  'GRP 1-2 L', 'GRP 1-2 R', 'GRP 3-4 L', 'GRP 3-4 R',
  'MTX 1-2 L', 'MTX 1-2 R', 'MTX 3-4 L', 'MTX 3-4 R',
  'MAIN L', 'MAIN R'
];
let quRecArmUntil = 0;
let quOutPickIdx = -1;

function renderQu24IoScreen(center) {
  const qu = S.qu24;
  const sub = qu.ioSub || 'inputs';
  const shell = document.createElement('div');
  shell.className = 'rt-io-shell rt-qu-wrap';

  if (sub === 'inputs') {
    const viewMode = qu.ioView === 'list' ? 'list' : 'matrix';
    const gUsb = qu.usbGlobal === 'usbb' ? 'usbb' : 'qudrive';
    const gUsbLbl = gUsb === 'usbb' ? 'USB-B (PC)' : 'QU-DRIVE';
    const setChSrc = (idx, mode) => {
      if (!Array.isArray(qu.chSrc)) qu.chSrc = Array(S.ch.length).fill('local');
      qu.chSrc[idx] = mode;
      if (S.ch[idx]) S.ch[idx].src = mode === 'usb' ? 'USB B' : (mode === 'dsnake' ? 'dSNAKE' : 'LOCAL XLR');
      if (NG.MixerBridge && NG.MixerBridge.setQuChInputSource) NG.MixerBridge.setQuChInputSource(idx, mode);
    };

    const matrixRows = [
      { key: 'local',  cls: 'r-loc', lbl: 'LOCAL',  sub: 'Arka XLR' },
      { key: 'dsnake', cls: 'r-dsn', lbl: 'dSNAKE', sub: 'Stagebox' },
      { key: 'usb',    cls: 'r-usb', lbl: 'USB',    sub: gUsbLbl }
    ];

    const mkQuMatrixBlock = (startIdx, endIdx, blockTitle, colCount = 9) => {
      const slice = [];
      for (let i = startIdx; i < Math.min(endIdx, S.ch.length); i++) slice.push(i);
      const padCnt = Math.max(0, colCount - slice.length);
      return `
        <div class="rt-qu-mx-scroll${S.rt.patchLocked ? ' locked' : ''}">
          <div class="rt-qu-mx qu-9col" style="grid-template-columns: 92px repeat(${colCount}, minmax(0, 84px));">
            <div class="rt-qu-mx-corner">${blockTitle}</div>
            ${slice.map(i => {
              const c = S.ch[i];
              return `<div class="rt-qu-mx-ch" style="--sc:${c.color || '#1ec8ff'}" title="${chCode(i)} · ${c.name || ''}">
                <b>${chCode(i)}</b>
                <span>${(c.name || chCode(i)).slice(0, 9)}</span>
              </div>`;
            }).join('')}${Array(padCnt).fill('<div class="rt-qu-mx-pad"></div>').join('')}
            ${matrixRows.map(row => `
              <div class="rt-qu-mx-rlbl ${row.cls}">
                <b>${row.lbl}</b>
                <small>${row.sub}</small>
              </div>
              ${slice.map(i => {
                const cur = (qu.chSrc && qu.chSrc[i]) || 'local';
                const isOn = cur === row.key;
                return `<button type="button" class="rt-qu-dot ${row.cls}${isOn ? ' on' : ''}" data-qusrc="${i}:${row.key}" title="${chCode(i)} → ${row.lbl}"><i></i></button>`;
              }).join('')}${Array(padCnt).fill('<div class="rt-qu-mx-pad"></div>').join('')}
            `).join('')}
          </div>
        </div>`;
    };

    const bodyHtml = viewMode === 'matrix' ? `
      <div class="rt-qu-mx-stack">
        ${mkQuMatrixBlock(0, 9, 'CH1 – CH9', 9)}
        ${mkQuMatrixBlock(9, 18, 'CH10 – CH18', 9)}
        ${mkQuMatrixBlock(18, S.ch.length, 'CH19–24 · ST', 9)}
      </div>` : `
      <div class="rt-qu-ingrid">
        ${S.ch.map((c, i) => {
          const cur = (qu.chSrc && qu.chSrc[i]) || 'local';
          return `
            <div class="rt-qu-inrow" style="--sc:${c.color || '#1ec8ff'}">
              <div class="rt-qu-inlbl"><b>${chCode(i)}</b><span>${c.name || chCode(i)}</span></div>
              <div class="rt-qu-srcbtns">
                <button type="button" class="${cur === 'local' ? 'on-loc' : ''}" data-qusrc="${i}:local">LOCAL</button>
                <button type="button" class="${cur === 'dsnake' ? 'on-dsn' : ''}" data-qusrc="${i}:dsnake">dSNAKE</button>
                <button type="button" class="${cur === 'usb' ? 'on-usb' : ''}" data-qusrc="${i}:usb">USB</button>
              </div>
            </div>`;
        }).join('')}
      </div>`;

    shell.innerHTML = `
      <div class="rt-x32-head rt-qu-inhead">
        <div>
          <b>QU-24 INPUT SOURCE PATCH · CH1–24 &amp; ST1–3</b>
          <small>LOCAL (Kırmızı) · dSNAKE (Sarı) · USB (Mavi · ${gUsbLbl}) · 3 Blok Parmak Dostu Matris</small>
        </div>
        <div class="rt-head-tools">
          ${patchLockBtnHtml()}
          <div class="rt-qu-vswitch">
            <button type="button" class="${viewMode === 'matrix' ? 'on' : ''}" data-quiov="matrix">● MATRİS</button>
            <button type="button" class="${viewMode === 'list' ? 'on' : ''}" data-quiov="list">☰ LİSTE</button>
          </div>
        </div>
      </div>
      <div class="rt-qu-ctrlbar">
        <div class="rt-qu-gusb">
          <span>GLOBAL USB SOURCE:</span>
          <button type="button" class="${gUsb === 'qudrive' ? 'on' : ''}" data-qugusb="qudrive">💾 QU-DRIVE (DİSK)</button>
          <button type="button" class="${gUsb === 'usbb' ? 'on' : ''}" data-qugusb="usbb">💻 USB-B (PC / DAW)</button>
        </div>
        <div class="rt-qu-bulk">
          <button type="button" class="b-loc" data-qubulk="local">TÜMÜ LOCAL</button>
          <button type="button" class="b-dsn" data-qubulk="dsnake">TÜMÜ dSNAKE</button>
          <button type="button" class="b-usb" data-qubulk="usb18">1–18 USB</button>
        </div>
      </div>
      ${bodyHtml}`;

    wirePatchLock(shell);
    $$('[data-quiov]', shell).forEach(btn => btn.onclick = () => {
      qu.ioView = btn.dataset.quiov === 'list' ? 'list' : 'matrix';
      NG.renderRouting();
    });
    $$('[data-qugusb]', shell).forEach(btn => btn.onclick = () => {
      if (isPatchLockedGuard()) return;
      qu.usbGlobal = btn.dataset.qugusb === 'usbb' ? 'usbb' : 'qudrive';
      if (NG.MixerBridge && NG.MixerBridge.setQuGlobalUsbSource) NG.MixerBridge.setQuGlobalUsbSource(qu.usbGlobal);
      if (typeof NG.showToast === 'function') NG.showToast(`Global USB Source: ${qu.usbGlobal === 'usbb' ? 'USB-B (PC / DAW)' : 'Qu-Drive (USB Disk)'}`);
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    });
    $$('[data-qubulk]', shell).forEach(btn => btn.onclick = () => {
      if (isPatchLockedGuard()) return;
      const m = btn.dataset.qubulk;
      const cnt = m === 'usb18' ? Math.min(18, S.ch.length) : S.ch.length;
      const tgtMode = m === 'usb18' ? 'usb' : m;
      for (let i = 0; i < cnt; i++) setChSrc(i, tgtMode);
      if (typeof NG.showToast === 'function') NG.showToast(`✓ ${m === 'usb18' ? 'CH1–18 → USB' : ('Tüm kanallar → ' + tgtMode.toUpperCase())}`);
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    });
    $$('[data-qusrc]', shell).forEach(btn => btn.onclick = () => {
      if (isPatchLockedGuard()) return;
      const [idxStr, mode] = btn.dataset.qusrc.split(':');
      setChSrc(+idxStr, mode);
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    });
  } else if (sub === 'dsnakeIn') {
    if (!Array.isArray(qu.dsnakeIn) || qu.dsnakeIn.length < 24) {
      qu.dsnakeIn = Array.from({ length: 24 }, (_, i) => i + 1);
    }
    const zLvl = Math.max(0, Math.min(2, Number(S.rt.quDsnakeInZoom ?? 0)));
    const sockets = Array.from({ length: 24 }, (_, i) => i + 1);
    const colTpl = zLvl === 0
      ? '128px repeat(24, minmax(0, 1fr))'
      : `128px repeat(24, minmax(var(--dl-ch, 36px), 1fr))`;
    shell.innerHTML = `
      <div class="rt-x32-head rt-qu-inhead">
        <div>
          <b>dSNAKE STAGEBOX INPUTS (SOKET 1–24 → CH1–24) · CROSSPOINT X-MATRİS</b>
          <small>AR2412 / AB168 sahne soketlerini (sütun) istediğiniz Qu-24 giriş kanalına (satır) serbestçe patch'leyin (çift patch destekli)</small>
        </div>
        <div class="rt-head-tools">
          <button type="button" class="rt-btn o-amber" id="rtQuDsnIn11" style="height:30px;padding:0 9px;font-size:9px;">1:1 SIFIRLA</button>
          <div class="rt-dl-zoom" title="Matris hücre boyutunu büyüt / küçült">
            <button type="button" id="rtDlInZoomIn">+</button>
            <button type="button" id="rtDlInZoomOut">−</button>
          </div>
          ${patchLockBtnHtml()}
        </div>
      </div>
      <div class="rt-dl-wrap${S.rt.patchLocked ? ' locked' : ''}">
        <div class="rt-dl-mx is-in z${zLvl}" style="grid-template-columns: ${colTpl};">
          <div class="rt-dl-corner">CH ↓ / SOKET →</div>
          ${sockets.map(s => `<div class="rt-dl-colh" style="--cc:#ffae2b"><b>${s}</b><small>IN</small></div>`).join('')}
          ${sockets.map((_, ci) => {
            const c = S.ch[ci] || {};
            const curS = qu.dsnakeIn[ci] || (ci + 1);
            const nm = (c.name && c.name !== chCode(ci)) ? c.name.slice(0, 7) : '';
            return `
              <div class="rt-dl-rowh"><b>${chCode(ci)}</b><em>${nm}</em><span>✓ ${curS}</span></div>
              ${sockets.map(s => `
                <button type="button" class="rt-dl-cell${curS === s ? ' on' : ''}" data-quinxpt="${ci}|${s}" title="${chCode(ci)} ← dSNAKE IN ${s}"></button>
              `).join('')}`;
          }).join('')}
        </div>
      </div>`;
    wirePatchLock(shell);
    if ($('#rtDlInZoomIn', shell)) $('#rtDlInZoomIn', shell).onclick = () => { S.rt.quDsnakeInZoom = Math.min(2, zLvl + 1); NG.renderRouting(); };
    if ($('#rtDlInZoomOut', shell)) $('#rtDlInZoomOut', shell).onclick = () => { S.rt.quDsnakeInZoom = Math.max(0, zLvl - 1); NG.renderRouting(); };
    if ($('#rtQuDsnIn11', shell)) {
      $('#rtQuDsnIn11', shell).onclick = () => {
        if (isPatchLockedGuard()) return;
        qu.dsnakeIn = Array.from({ length: 24 }, (_, i) => i + 1);
        if (NG.MixerBridge && typeof NG.MixerBridge.setQuDsnakeIn === 'function') {
          for (let i = 0; i < 24; i++) NG.MixerBridge.setQuDsnakeIn(i, i + 1);
        }
        if (typeof NG.showToast === 'function') NG.showToast('✓ dSNAKE IN 1:1 sıfırlandı (CH1–24 ← IN 1–24)');
        NG.renderRouting();
      };
    }
    $$('[data-quinxpt]', shell).forEach(btn => btn.onclick = () => {
      if (isPatchLockedGuard()) return;
      const [ciStr, sStr] = btn.dataset.quinxpt.split('|');
      const ci = +ciStr, sock = +sStr;
      qu.dsnakeIn[ci] = sock;
      if (NG.MixerBridge && typeof NG.MixerBridge.setQuDsnakeIn === 'function') {
        NG.MixerBridge.setQuDsnakeIn(ci, sock);
      }
      if (typeof NG.showToast === 'function') NG.showToast(`✓ ${chCode(ci)} ← dSNAKE IN ${sock}`);
      NG.renderRouting();
    });
  } else if (sub === 'dsnake') {
    const zLvl = Math.max(0, Math.min(2, Number(S.rt.quDsnakeZoom ?? 0)));
    const shortOpt = opt => opt.replace('MIX ', 'M').replace('GRP ', 'G').replace('MTX ', 'X').replace('MAIN ', 'LR ');
    const colHtml = opt => {
      const s = shortOpt(opt);
      const parts = s.split(' ');
      return parts.length > 1 ? `<b>${parts[0]}</b><small>${parts[1]}</small>` : `<b>${s}</b>`;
    };
    const optCol = opt => opt.startsWith('MAIN') ? '#1ec8ff' : (opt.startsWith('MTX') ? '#38bdf8' : (opt.startsWith('GRP') ? '#2ee673' : '#ffae2b'));
    const colTpl = zLvl === 0
      ? `112px repeat(${QU_DSNAKE_OUT_OPTS.length}, minmax(0, 1fr))`
      : `112px repeat(${QU_DSNAKE_OUT_OPTS.length}, minmax(var(--dl-ch, 42px), 1fr))`;
    const altAesOpts = ['LR POST', 'LR PRE', 'MTX 1-2', 'MTX 3-4', 'GRP 1-2', 'GRP 3-4', 'PAFL'];
    const curAlt = qu.altOutSrc || 'LR POST';
    const curAes = qu.aesOutSrc || 'LR POST';
    shell.innerHTML = `
      <div class="rt-x32-head rt-qu-inhead">
        <div>
          <b>dSNAKE STAGEBOX OUTPUTS (OUT 1–12) · CROSSPOINT X-MATRİS</b>
          <small>AR2412 / AB168 / AR84 fiziksel XLR çıkışlarını (satır) Mix / Grp / Matrix / Main L-R kaynaklarına (sütun) tek dokunuşla patch'leyin</small>
        </div>
        <div class="rt-head-tools">
          <div class="rt-dl-zoom" title="Matris hücre boyutunu büyüt / küçült">
            <button type="button" id="rtDlZoomIn">+</button>
            <button type="button" id="rtDlZoomOut">−</button>
          </div>
          ${patchLockBtnHtml()}
        </div>
      </div>
      <div class="rt-dl-wrap${S.rt.patchLocked ? ' locked' : ''}">
        <div class="rt-dl-mx z${zLvl}" style="grid-template-columns: ${colTpl};">
          <div class="rt-dl-corner">OUT ↓ / BUS →</div>
          ${QU_DSNAKE_OUT_OPTS.map(opt => `<div class="rt-dl-colh" style="--cc:${optCol(opt)}">${colHtml(opt)}</div>`).join('')}
          ${qu.dsnakeOut.map((val, oi) => `
            <div class="rt-dl-rowh"><b>OUT ${oi + 1}</b><span>✓ ${shortOpt(val)}</span></div>
            ${QU_DSNAKE_OUT_OPTS.map(opt => `
              <button type="button" class="rt-dl-cell${val === opt ? ' on' : ''}" data-quxpt="${oi}|${opt}" title="dSNAKE OUT ${oi + 1} ← ${opt}"></button>
            `).join('')}
          `).join('')}
        </div>
      </div>
      <div class="rt-qu-rearouts${S.rt.patchLocked ? ' locked' : ''}">
        <div class="rt-qu-rearblk">
          <div class="rt-qu-rearhd"><b>LOCAL · ALT OUT (TRS)</b><span>${curAlt}</span></div>
          <div class="rt-qu-rearpills">
            ${altAesOpts.map(o => `<button type="button" class="${curAlt === o ? 'on' : ''}" data-qualtaes="alt|${o}">${o}</button>`).join('')}
          </div>
        </div>
        <div class="rt-qu-rearblk is-aes">
          <div class="rt-qu-rearhd"><b>LOCAL · AES OUT (XLR)</b><span>${curAes}</span></div>
          <div class="rt-qu-rearpills">
            ${altAesOpts.map(o => `<button type="button" class="${curAes === o ? 'on' : ''}" data-qualtaes="aes|${o}">${o}</button>`).join('')}
          </div>
        </div>
      </div>`;
    wirePatchLock(shell);
    if ($('#rtDlZoomIn', shell)) $('#rtDlZoomIn', shell).onclick = () => { S.rt.quDsnakeZoom = Math.min(2, zLvl + 1); NG.renderRouting(); };
    if ($('#rtDlZoomOut', shell)) $('#rtDlZoomOut', shell).onclick = () => { S.rt.quDsnakeZoom = Math.max(0, zLvl - 1); NG.renderRouting(); };
    $$('[data-quxpt]', shell).forEach(btn => btn.onclick = () => {
      if (isPatchLockedGuard()) return;
      const [oiStr, opt] = btn.dataset.quxpt.split('|');
      const oi = +oiStr;
      qu.dsnakeOut[oi] = opt;
      if (NG.MixerBridge && typeof NG.MixerBridge.setQuDsnakeOut === 'function') {
        NG.MixerBridge.setQuDsnakeOut(oi, opt);
      }
      if (typeof NG.showToast === 'function') NG.showToast(`✓ dSNAKE OUT ${oi + 1} ← ${opt}`);
      NG.renderRouting();
    });
    $$('[data-qualtaes]', shell).forEach(btn => btn.onclick = () => {
      if (isPatchLockedGuard()) return;
      const [kind, src] = btn.dataset.qualtaes.split('|');
      if (kind === 'alt') qu.altOutSrc = src;
      else qu.aesOutSrc = src;
      if (typeof NG.showToast === 'function') NG.showToast(`✓ Qu-24 ${kind === 'alt' ? 'ALT OUT' : 'AES OUT'} ← ${src}`);
      NG.renderRouting();
    });
  } else {
    const qd = qu.quDrive || (qu.quDrive = { mode: 'multitrack', state: 'stopped', trackName: 'QU-MTK-001 (18-CH · 48kHz)', elapsedSec: 0 });
    const armed = Date.now() < quRecArmUntil;
    const isRec = qd.state === 'recording';
    const isPlay = qd.state === 'playing';
    const isPause = qd.state === 'paused';
    const usbCount = (qu.chSrc || []).slice(0, 18).filter(s => s === 'usb').length;
    const stLabel = isRec ? '● KAYITTA (18-CH WAV)' : (isPlay ? '▶ OYNATILIYOR' : (isPause ? '⏸ DURAKLATILDI' : '⏹ DURDURULDU · HAZIR'));

    shell.innerHTML = `
      <div class="rt-x32-head">
        <div>
          <b>QU-DRIVE · 18-KANALLI MULTITRACK &amp; STEREO USB KAYIT / OYNATMA</b>
          <small>Doğrudan Qu-24 ön panel USB diskine 48 kHz 24-bit WAV kayıt ve tek tuşla 18 kanallı Virtual Soundcheck</small>
        </div>
      </div>
      <div class="rt-qd-shell">
        <div class="rt-qd-top">
          <div class="rt-qd-mode">
            <button type="button" class="${qd.mode === 'multitrack' ? 'on' : ''}" data-qdmode="multitrack">🎚 18-CH MULTITRACK (48 kHz)</button>
            <button type="button" class="${qd.mode === 'stereo' ? 'on' : ''}" data-qdmode="stereo">💿 2-CH STEREO WAV (LR)</button>
          </div>
          <div class="rt-qd-status ${isRec ? 'rec' : (isPlay ? 'play' : '')}">${stLabel}</div>
        </div>

        <div class="rt-qd-track">
          <span>AKTİF KAYIT / PARÇA</span>
          <b>${qd.mode === 'multitrack' ? 'QU-MTK-001 · 18-CH MULTITRACK (CH 01–18)' : 'QU-ST-001 · MAIN LR STEREO WAV'}</b>
          <em>USB VSC Aktif Kanal: ${usbCount} / 18</em>
        </div>

        <div class="rt-qd-transport">
          <button type="button" class="rt-qd-btn" data-qdact="stop">⏹ STOP</button>
          <button type="button" class="rt-qd-btn play ${isPlay ? 'on' : ''}" data-qdact="play">▶ PLAY</button>
          <button type="button" class="rt-qd-btn ${isPause ? 'on' : ''}" data-qdact="pause">⏸ PAUSE</button>
          <button type="button" class="rt-qd-btn rec ${isRec ? 'on' : (armed ? 'arm' : '')}" data-qdact="rec">
            ${isRec ? '● KAYITTA' : (armed ? '⚠ TEKRAR DOKUN · BAŞLAT' : '● REC (ÇİFT DOKUN)')}
          </button>
        </div>

        <div class="rt-qd-vsc">
          <div>
            <b>⚡ 18-CH VIRTUAL SOUNDCHECK (CH 01–18)</b>
            <span>Kayıttaki 18 kanalı tek tuşla Qu-Drive USB'den dinleyin veya canlı sahne için Local XLR'ye dönün</span>
          </div>
          <div class="rt-qd-vscbtns">
            <button type="button" class="${usbCount >= 18 ? 'on' : ''}" id="rtQdVscOn">USB 18-CH VSC AÇ</button>
            <button type="button" class="${usbCount === 0 ? 'on' : ''}" id="rtQdVscOff">CANLI LOCAL XLR</button>
          </div>
        </div>
      </div>`;

    $$('[data-qdmode]', shell).forEach(b => b.onclick = () => {
      qd.mode = b.dataset.qdmode;
      NG.renderRouting();
    });
    $$('[data-qdact]', shell).forEach(b => b.onclick = () => {
      const act = b.dataset.qdact;
      if (act === 'rec' && qd.state !== 'recording') {
        if (Date.now() > quRecArmUntil) {
          quRecArmUntil = Date.now() + 4000;
          NG.renderRouting();
          setTimeout(() => { if (S.screen === 'routing') NG.renderRouting(); }, 4100);
          return;
        }
        quRecArmUntil = 0;
        qd.state = 'recording';
      } else if (act === 'play') { qd.state = 'playing'; quRecArmUntil = 0; }
      else if (act === 'pause') { qd.state = 'paused'; quRecArmUntil = 0; }
      else { qd.state = 'stopped'; quRecArmUntil = 0; }
      if (NG.MixerBridge && NG.MixerBridge.setQuDriveTransport) NG.MixerBridge.setQuDriveTransport(act, qd.mode);
      if (typeof NG.showToast === 'function') NG.showToast(`Qu-Drive (${qd.mode === 'multitrack' ? '18-CH' : 'Stereo'}): ${act.toUpperCase()}`);
      NG.renderRouting();
    });
    $('#rtQdVscOn', shell).onclick = () => {
      for (let i = 0; i < 18; i++) {
        qu.chSrc[i] = 'usb';
        if (S.ch[i]) S.ch[i].src = 'USB B';
        if (NG.MixerBridge && NG.MixerBridge.setQuChInputSource) NG.MixerBridge.setQuChInputSource(i, 'usb');
      }
      if (typeof NG.showToast === 'function') NG.showToast('✓ CH 01–18 → Qu-Drive 18-CH VSC Aktif');
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    };
    $('#rtQdVscOff', shell).onclick = () => {
      for (let i = 0; i < 18; i++) {
        qu.chSrc[i] = 'local';
        if (S.ch[i]) S.ch[i].src = 'LOCAL XLR';
        if (NG.MixerBridge && NG.MixerBridge.setQuChInputSource) NG.MixerBridge.setQuChInputSource(i, 'local');
      }
      if (typeof NG.showToast === 'function') NG.showToast('✓ CH 01–18 → Canlı Local XLR');
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    };
  }

  center.appendChild(shell);
}

function renderXr18DotsMatrix(body) {
  const rows = [
    { key: 'LOCAL XLR', cls: 'r-loc', lbl: 'LOCAL', sub: 'XLR / Line' },
    { key: 'USB B',     cls: 'r-usb', lbl: 'USB B', sub: '18-CH Return' }
  ];
  body.innerHTML = `
    <div class="rt-qu-ctrlbar" style="margin-bottom:6px;">
      <div class="rt-qu-gusb">
        <span>XR18 / MR18 HIZLI KAYNAK SEÇİMİ:</span>
      </div>
      <div class="rt-qu-bulk">
        <button type="button" class="b-loc" data-xrbulk="LOCAL XLR">TÜMÜ LOCAL XLR</button>
        <button type="button" class="b-usb" data-xrbulk="USB B">TÜMÜ USB (VSC)</button>
      </div>
    </div>
    <div class="rt-qu-mx-scroll${S.rt.patchLocked ? ' locked' : ''}">
      <div class="rt-qu-mx" style="grid-template-columns: 88px repeat(${S.ch.length}, minmax(0, 1fr)); grid-template-rows: 38px repeat(2, 46px);">
        <div class="rt-qu-mx-corner">CH1–16 · AUX</div>
        ${S.ch.map((c, i) => `
          <div class="rt-qu-mx-ch" style="--sc:${c.color || '#1ec8ff'}" title="${chCode(i)} · ${c.name || ''}">
            <b>${chCode(i)}</b>
            <span>${(c.name || chCode(i)).slice(0, 6)}</span>
          </div>`).join('')}
        ${rows.map(row => `
          <div class="rt-qu-mx-rlbl ${row.cls}">
            <b>${row.lbl}</b>
            <small>${row.sub}</small>
          </div>
          ${S.ch.map((c, i) => {
            const isOn = (c.src || 'LOCAL XLR') === row.key;
            return `<button type="button" class="rt-qu-dot ${row.cls}${isOn ? ' on' : ''}" data-xrsrc="${i}|${row.key}" title="${chCode(i)} → ${row.lbl}"><i></i></button>`;
          }).join('')}
        `).join('')}
      </div>
    </div>`;

  $$('[data-xrbulk]', body).forEach(b => b.onclick = () => {
    if (isPatchLockedGuard()) return;
    const target = b.dataset.xrbulk;
    const isUsb = target === 'USB B';
    S.ch.forEach((ch, idx) => {
      ch.src = target;
      if (NG.MixerBridge) NG.MixerBridge.setInputSource(idx, isUsb);
    });
    if (typeof NG.showToast === 'function') NG.showToast(`✓ Tüm kanallar → ${target}`);
    NG.renderRouting();
    if (NG.renderAll) NG.renderAll();
  });
  $$('[data-xrsrc]', body).forEach(b => b.onclick = () => {
    if (isPatchLockedGuard()) return;
    const [iStr, target] = b.dataset.xrsrc.split('|');
    const idx = +iStr;
    if (S.ch[idx]) {
      S.ch[idx].src = target;
      if (NG.MixerBridge) NG.MixerBridge.setInputSource(idx, target === 'USB B');
    }
    NG.renderRouting();
    if (NG.renderAll) NG.renderAll();
  });
}

function renderIoScreen(center) {
  if (S.mixer === 'x32') { renderX32IoScreen(center); return; }
  if (S.mixer === 'qu24' && S.qu24) { renderQu24IoScreen(center); return; }
  const mixerLabels = {
    xr18: ['XR18 · LOCAL XLR (1–16) & AUX', 'XR18 · USB 2.0 RETURN (1–18)'],
    x32:  ['X32 · LOCAL / AES50-A (1–32)', 'X32 · CARD / USB RETURN (1–32)'],
    qu24: ['Qu-24 · dSNAKE / LOCAL (1–24)', 'Qu-Drive / USB-B STREAM (1–24)'],
    demo: ['OFFLINE · STAGEBOX IN', 'OFFLINE · VIRTUAL SOUNDCHECK']
  };
  const [src1Lbl, src2Lbl] = mixerLabels[S.mixer] || mixerLabels.xr18;
  const ioV = ['dots', 'matrix', 'list'].includes(S.rt.ioView) ? S.rt.ioView : 'dots';

  const subMeta = {
    inputs:  ['1 · INPUT PATCH · ANALOG 1–16 / LINE 17–18 / OFF', ioV === 'dots' ? 'Standart Noktalı Matris: LOCAL XLR ↔ USB B tek dokunuşla seçin' : 'X-Point veya Liste görünümüyle kanal girişlerini atayın'],
    usbret:  ['2 · USB RETURNS (1–18) · CH 1–16, AUX L/R & FX 1–4', 'Tek tık makrolar veya kanal bazlı USB Return kaynağı (USB 1–18) seçin'],
    usb:     ['3 · USB SENDS (18 CH) · RENK KODLU TAP NOKTALARI & ŞABLONLAR', 'Kayıt / DAW çıkış kaynağı ve renk kodlu Tap noktalarını belirleyin'],
    p16:     ['4 · ULTRANET P16 (1–16) · KİŞİSEL MONİTÖR DAĞITIMI', 'Her P16 kanalının kaynağını ve renk kodlu Tap noktasını seçin'],
    auxout:  ['5 · AUX OUT (1–6) · FİZİKSEL XLR ÇIKIŞ ATAMALARI', 'Aux 1–6 fiziksel çıkış kaynaklarını ve çıkış Tap noktalarını atayın'],
    outputs: ['5 · AUX OUT (1–6) · FİZİKSEL XLR ÇIKIŞ ATAMALARI', 'Aux 1–6 fiziksel çıkış kaynaklarını ve çıkış Tap noktalarını atayın'],
    mainout: ['6 · MAIN OUT & PHONES / MONITOR · ÇIKIŞ YÖNLENDİRME', 'Main L/R ve Phones/Monitor çıkışlarını Main, Monitor veya USB çiftlerine atayın']
  };
  const [subTitle, subDesc] = subMeta[S.rt.ioSub] || subMeta.inputs;

  const shell = document.createElement('div');
  shell.className = 'rt-io-shell';
  shell.innerHTML = `
    <section class="rt-card cyan-b rt-io-top">
      <div class="rt-head">
        <div class="rt-title">
          <b>${subTitle}</b>
          <span>${subDesc}</span>
        </div>
        <div class="rt-head-tools">
          ${patchLockBtnHtml()}
          ${S.rt.ioSub === 'inputs' ? `
            <div class="rt-qu-vswitch">
              <button type="button" class="${ioV === 'dots' ? 'on' : ''}" id="ioViewDots">● MATRİS</button>
              <button type="button" class="${ioV === 'matrix' ? 'on' : ''}" id="ioViewMat">⊞ X-MATRİS</button>
              <button type="button" class="${ioV === 'list' ? 'on' : ''}" id="ioViewList">☰ LİSTE</button>
            </div>
          ` : ''}
        </div>
      </div>

      ${S.rt.ioSub === 'inputs' && ioV !== 'dots' ? `
        <div class="rt-src-bar">
          <button class="rt-stab ${S.rt.ioPort === 'xlr' ? 'on' : ''}" data-ioport="xlr">
            <span>🎤 ${src1Lbl}</span>
            <small>Canlı Sahne Preamp Girişleri</small>
          </button>
          <button class="rt-stab ${S.rt.ioPort === 'usb' ? 'on' : ''}" data-ioport="usb">
            <span>💻 ${src2Lbl}</span>
            <small>DAW Kayıt / Virtual Soundcheck</small>
          </button>
        </div>
      ` : ''}

      <div id="rtIoBody" style="flex:1;min-height:0;display:flex;flex-direction:column;"></div>
    </section>

    <div class="rt-io-foot">
      <div class="rt-io-stat">
        <i class="led"></i>
        <span>Aktif Kaynak Özeti: <b>${S.ch.filter(c => c.src === 'LOCAL XLR').length} ANALOG</b> · <b>${S.ch.filter(c => c.src === 'USB B').length} USB</b></span>
      </div>
      <div class="rt-actions">
        <button class="rt-btn green" id="rtSaveBtn">✓ KAYDET / UYGULA</button>
        <button class="rt-btn o-cyan" id="rtBackBtn">◀ PROCESSING'E DÖN</button>
      </div>
    </div>`;

  center.appendChild(shell);

  wirePatchLock(shell);
  if ($('#ioViewDots', shell)) {
    $('#ioViewDots', shell).onclick = () => { S.rt.ioView = 'dots'; S.rt._userPickedView = true; NG.renderRouting(); };
  }
  if ($('#ioViewList', shell)) {
    $('#ioViewList', shell).onclick = () => { S.rt.ioView = 'list'; S.rt._userPickedView = true; NG.renderRouting(); };
    $('#ioViewMat', shell).onclick = () => { S.rt.ioView = 'matrix'; S.rt._userPickedView = true; NG.renderRouting(); };
  }
  $$('[data-ioport]', shell).forEach(b => b.onclick = () => {
    S.rt.ioPort = b.dataset.ioport;
    NG.renderRouting();
  });

  wireSaveAndBack(shell);

  const body = $('#rtIoBody', shell);
  if (S.rt.ioSub === 'inputs') {
    if (ioV === 'dots') renderXr18DotsMatrix(body);
    else if (ioV === 'matrix') renderInputMatrix(body);
    else renderInputList(body);
  } else if (S.rt.ioSub === 'usbret') {
    renderUsbReturnsList(body);
  } else if (S.rt.ioSub === 'auxout' || S.rt.ioSub === 'outputs') {
    renderOutputList(body, 'aux');
  } else if (S.rt.ioSub === 'mainout') {
    renderMainOutList(body);
  } else if (S.rt.ioSub === 'p16') {
    renderP16List(body);
  } else {
    renderUsbList(body);
  }
}

function renderInputList(body) {
  const grid = document.createElement('div');
  grid.className = 'rt-io-grid';
  S.ch.forEach((c, i) => {
    const isUsb = c.src === 'USB B';
    const isAux = !!c.auxIn || i >= 16;
    const lblAnalog = isAux ? 'LINE 17/18' : `IN ${String(i + 1).padStart(2, '0')}`;
    const lblUsb = isAux ? 'USB 17/18 ST' : `USB ${String(i + 1).padStart(2, '0')}`;

    const row = document.createElement('div');
    row.className = 'rt-io-row' + (isUsb ? ' is-usb' : '') + (isAux ? ' is-aux' : '');
    row.style.setProperty('--sc', c.color || '#1ec8ff');
    row.innerHTML = `
      <div class="rt-io-ch">
        <b>${chCode(i)}</b>
        <span>${c.icon ? c.icon + ' ' : ''}${isAux ? `${c.name} (17/18 ST)` : c.name}</span>
      </div>
      <div class="rt-io-sw">
        <button class="rt-ptbtn ${!isUsb ? 'on-xlr' : ''}" data-s="LOCAL XLR">${lblAnalog}</button>
        <button class="rt-ptbtn ${isUsb ? 'on-usb' : ''}" data-s="USB B">${lblUsb}</button>
      </div>`;

    $$('.rt-ptbtn', row).forEach(b => b.onclick = () => {
      const nextSrc = b.dataset.s;
      c.src = nextSrc;
      if (NG.MixerBridge) NG.MixerBridge.setInputSource(i, nextSrc === 'USB B');
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    });
    grid.appendChild(row);
  });
  body.appendChild(grid);
}

function renderInputMatrix(body) {
  const wrap = document.createElement('div');
  wrap.className = 'rt-xmatrix-wrap';
  const count = S.ch.length; // XR18: 16 mono CH + 1 stereo AUX IN (17/18)
  let head = '<tr><th style="text-align:left;padding-left:6px">KANAL \\ PORT (XR18 1:1)</th>';
  for (let p = 0; p < count; p++) head += `<th>${p >= 16 ? '17/18' : (p + 1)}</th>`;
  head += '</tr>';

  let rows = '';
  S.ch.forEach((c, rIdx) => {
    const isUsb = c.src === 'USB B';
    const isAux = rIdx >= 16;
    rows += `<tr><td class="row-lbl">${chCode(rIdx)} · ${isAux ? '17/18 ST' : c.name}</td>`;
    for (let p = 0; p < count; p++) {
      const matched = rIdx === p;
      const cls = matched ? (isUsb ? 'active-usb' : 'active-xlr') : 'locked';
      rows += `<td class="rt-xcell ${cls}" data-r="${rIdx}" data-p="${p}" title="${matched ? 'Analog ↔ USB değiştir' : 'XR18 donanım 1:1 eşleşmesi'}">${matched ? (isUsb ? 'USB' : 'IN') : ''}</td>`;
    }
    rows += '</tr>';
  });

  wrap.innerHTML = `<table class="rt-xtable"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
  $$('.rt-xcell:not(.locked)', wrap).forEach(cell => cell.onclick = () => {
    const r = +cell.dataset.r;
    const isUsb = S.ch[r].src !== 'USB B';
    S.ch[r].src = isUsb ? 'USB B' : 'LOCAL XLR';
    if (NG.MixerBridge) NG.MixerBridge.setInputSource(r, isUsb);
    NG.renderRouting();
    if (NG.renderAll) NG.renderAll();
  });
  body.appendChild(wrap);
}

const XR_OUT_SRCS = [
  ...Array.from({ length: 16 }, (_, i) => ({ idx: i, lbl: 'CH ' + String(i + 1).padStart(2, '0') })),
  { idx: 16, lbl: 'AUX L' }, { idx: 17, lbl: 'AUX R' },
  { idx: 18, lbl: 'FX1 L' }, { idx: 19, lbl: 'FX1 R' },
  { idx: 20, lbl: 'FX2 L' }, { idx: 21, lbl: 'FX2 R' },
  { idx: 22, lbl: 'FX3 L' }, { idx: 23, lbl: 'FX3 R' },
  { idx: 24, lbl: 'FX4 L' }, { idx: 25, lbl: 'FX4 R' },
  { idx: 26, lbl: 'BUS 1' }, { idx: 27, lbl: 'BUS 2' }, { idx: 28, lbl: 'BUS 3' },
  { idx: 29, lbl: 'BUS 4' }, { idx: 30, lbl: 'BUS 5' }, { idx: 31, lbl: 'BUS 6' },
  { idx: 36, lbl: 'MAIN L' }, { idx: 37, lbl: 'MAIN R' },
  { idx: 38, lbl: 'MON L' }, { idx: 39, lbl: 'MON R' }
];
const XR_MAIN_SRCS = [
  { idx: 0, lbl: 'MAIN L' }, { idx: 1, lbl: 'MAIN R' },
  { idx: 2, lbl: 'MON L' }, { idx: 3, lbl: 'MON R' }
];
function xrSrcLabel(idx) {
  const f = XR_OUT_SRCS.find(x => x.idx === (idx | 0));
  return f ? f.lbl : ('SRC ' + (idx | 0));
}
function ensureXrIoState() {
  if (!S.xrIo) {
    S.xrIo = {
      mainSrc: [0, 1],
      auxSrc: [26, 27, 28, 29, 30, 31],
      usbSrc: Array.from({ length: 18 }, (_, i) => i),
      p16Src: Array.from({ length: 16 }, (_, i) => i),
      p16Pos: Array.from({ length: 16 }, () => 3)
    };
  }
  return S.xrIo;
}

function tapColorClass(lbl) {
  const s = String(lbl || '').toUpperCase();
  if (s.includes('ANALOG')) return 'tap-ana';
  if (s.includes('IN') || s.includes('LC')) return 'tap-in';
  if (s.includes('PRE-EQ')) return 'tap-preeq';
  if (s.includes('POST-EQ')) return 'tap-posteq';
  if (s.includes('PRE-F')) return 'tap-prefd';
  if (s.includes('POST-F')) return 'tap-postfd';
  return 'tap-in';
}

function renderOutputList(body, onlyKind) {
  const io = ensureXrIoState();
  const grid = document.createElement('div');
  grid.className = 'rt-io-grid';
  if (!Array.isArray(S.outTaps) || S.outTaps.length < 6) {
    S.outTaps = ['POST-FD', 'POST-FD', 'POST-FD', 'POST-FD', 'POST-FD', 'POST-FD'];
  }
  const tapList = ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD', 'POST-FD+M'];
  const outs = [
    ...BUS_NAMES.map((n, k) => ({ auxNum: k + 1, mainNum: 0, out: `AUX OUT ${k + 1} (XLR)`, sub: `Varsayılan: BUS ${k + 1} · ${n}`, tap: S.outTaps[k] || 'POST-FD' })),
    ...(onlyKind === 'aux' ? [] : [
      { auxNum: 0, mainNum: 1, out: 'MAIN OUT L (XLR)', sub: 'Ana Çıkış Sol', tap: 'POST-FD' },
      { auxNum: 0, mainNum: 2, out: 'MAIN OUT R (XLR)', sub: 'Ana Çıkış Sağ', tap: 'POST-FD' }
    ])
  ];
  outs.forEach(o => {
    const row = document.createElement('div');
    row.className = 'rt-io-row';
    if (o.auxNum > 0) {
      const srcIdx = io.auxSrc[o.auxNum - 1] ?? (25 + o.auxNum);
      row.innerHTML = `
        <div class="rt-io-ch"><b>${o.out}</b><span>${o.sub}</span></div>
        <div class="rt-io-sw" style="gap:6px">
          <button type="button" class="rt-ptbtn on-usb" data-role="src" title="Çıkış kaynağını değiştir">${xrSrcLabel(srcIdx)}</button>
          <button type="button" class="rt-ptbtn on-xlr" data-role="tap" title="Çıkış tap noktasını değiştir">${o.tap}</button>
        </div>`;
      row.querySelector('[data-role="src"]').onclick = e => {
        if (isPatchLockedGuard()) return;
        const curPos = Math.max(0, XR_OUT_SRCS.findIndex(x => x.idx === (io.auxSrc[o.auxNum - 1] ?? (25 + o.auxNum))));
        const next = XR_OUT_SRCS[(curPos + 1) % XR_OUT_SRCS.length];
        io.auxSrc[o.auxNum - 1] = next.idx;
        e.target.textContent = next.lbl;
        if (NG.MixerBridge && NG.MixerBridge.setAuxOutSrc) NG.MixerBridge.setAuxOutSrc(o.auxNum, next.idx);
      };
      row.querySelector('[data-role="tap"]').onclick = e => {
        if (isPatchLockedGuard()) return;
        const idx = tapList.indexOf(S.outTaps[o.auxNum - 1] || 'POST-FD');
        const nextTap = tapList[(idx + 1) % tapList.length];
        S.outTaps[o.auxNum - 1] = nextTap;
        e.target.textContent = nextTap;
        if (NG.MixerBridge) NG.MixerBridge.setAuxOutTap(o.auxNum, nextTap);
      };
    } else {
      const mIdx = io.mainSrc[o.mainNum - 1] ?? (o.mainNum - 1);
      const mObj = XR_MAIN_SRCS.find(x => x.idx === mIdx) || XR_MAIN_SRCS[0];
      row.innerHTML = `
        <div class="rt-io-ch"><b>${o.out}</b><span>${o.sub}</span></div>
        <div class="rt-io-sw"><button type="button" class="rt-ptbtn on-xlr" data-role="msrc" title="Main XLR kaynağını değiştir">${mObj.lbl}</button></div>`;
      row.querySelector('[data-role="msrc"]').onclick = e => {
        if (isPatchLockedGuard()) return;
        const curPos = Math.max(0, XR_MAIN_SRCS.findIndex(x => x.idx === (io.mainSrc[o.mainNum - 1] ?? 0)));
        const next = XR_MAIN_SRCS[(curPos + 1) % XR_MAIN_SRCS.length];
        io.mainSrc[o.mainNum - 1] = next.idx;
        e.target.textContent = next.lbl;
        if (NG.MixerBridge && NG.MixerBridge.setMainOutSrc) NG.MixerBridge.setMainOutSrc(o.mainNum, next.idx);
      };
    }
    grid.appendChild(row);
  });
  body.appendChild(grid);
}

function renderUsbReturnsList(body) {
  const mbar = document.createElement('div');
  mbar.className = 'rt-macro-bar';
  mbar.innerHTML = `
    <span class="rt-macro-lbl">⚡ HIZLI MAKROLAR:</span>
    <button type="button" class="rt-mbtn" data-usbm="off">Off (Analog)</button>
    <button type="button" class="rt-mbtn cy" data-usbm="ch16">Chn 1–16</button>
    <button type="button" class="rt-mbtn am" data-usbm="plugin">USB Plugin</button>
    <button type="button" class="rt-mbtn gr" data-usbm="aux12">USB 1–2 → Aux</button>
  `;
  body.appendChild(mbar);

  $$('[data-usbm]', mbar).forEach(btn => btn.onclick = () => {
    if (isPatchLockedGuard()) return;
    const m = btn.dataset.usbm;
    if (m === 'off') {
      S.ch.forEach((c, i) => {
        c.src = 'LOCAL XLR';
        if (NG.MixerBridge) NG.MixerBridge.setInputSource(i, false);
      });
    } else if (m === 'ch16') {
      for (let i = 0; i < 16 && i < S.ch.length; i++) {
        S.ch[i].src = 'USB B';
        S.ch[i].rtnSrc = i;
        if (NG.MixerBridge) {
          NG.MixerBridge.setInputSource(i, true);
          if (NG.MixerBridge.setChUsbRtnSrc) NG.MixerBridge.setChUsbRtnSrc(i, i);
        }
      }
    } else if (m === 'plugin') {
      for (let i = 0; i < 16 && i < S.ch.length; i++) {
        S.ch[i].src = 'USB B';
        S.ch[i].rtnSrc = i;
        S.ch[i].usbTapIdx = 2; // PRE-EQ DAW insert döngüsü
        if (NG.MixerBridge) {
          NG.MixerBridge.setInputSource(i, true);
          if (NG.MixerBridge.setChUsbRtnSrc) NG.MixerBridge.setChUsbRtnSrc(i, i);
          NG.MixerBridge.setUsbSendTap(i + 1, 2);
        }
      }
    } else if (m === 'aux12') {
      if (S.ch[16]) {
        S.ch[16].src = 'USB B';
        S.ch[16].rtnSrc = 0; // USB 1/2
        if (NG.MixerBridge) {
          NG.MixerBridge.setInputSource(16, true);
          if (NG.MixerBridge.setChUsbRtnSrc) NG.MixerBridge.setChUsbRtnSrc(16, 0);
        }
      }
    }
    NG.renderRouting();
    if (NG.renderAll) NG.renderAll();
  });

  const grid = document.createElement('div');
  grid.className = 'rt-io-grid';
  S.ch.forEach((c, i) => {
    const isAux = i >= 16;
    const rtnIdx = typeof c.rtnSrc === 'number' ? c.rtnSrc : (isAux ? 16 : i);
    const isUsb = c.src === 'USB B';
    const row = document.createElement('div');
    row.className = 'rt-io-row' + (isAux ? ' is-aux' : '');
    row.innerHTML = `
      <div class="rt-io-ch"><b>${chCode(i)}</b><span>${isAux ? 'AUX IN L/R (USB 17–18)' : c.name}</span></div>
      <div class="rt-io-sw" style="gap:6px">
        <button type="button" class="rt-ptbtn ${isUsb ? 'on-usb' : 'on-xlr'}" data-role="sw">${isUsb ? 'USB RETURN' : 'ANALOG'}</button>
        <button type="button" class="rt-ptbtn tap-preeq" data-role="rsrc">${isAux ? ('USB ' + ((rtnIdx % 17) + 1) + '/' + ((rtnIdx % 17) + 2)) : ('USB ' + String((rtnIdx % 18) + 1).padStart(2, '0'))}</button>
      </div>`;
    row.querySelector('[data-role="sw"]').onclick = () => {
      if (isPatchLockedGuard()) return;
      c.src = c.src === 'USB B' ? 'LOCAL XLR' : 'USB B';
      if (NG.MixerBridge) NG.MixerBridge.setInputSource(i, c.src === 'USB B');
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    };
    row.querySelector('[data-role="rsrc"]').onclick = () => {
      if (isPatchLockedGuard()) return;
      c.rtnSrc = ((typeof c.rtnSrc === 'number' ? c.rtnSrc : i) + 1) % 18;
      if (NG.MixerBridge && NG.MixerBridge.setChUsbRtnSrc) NG.MixerBridge.setChUsbRtnSrc(i, c.rtnSrc);
      NG.renderRouting();
    };
    grid.appendChild(row);
  });
  body.appendChild(grid);
}

function renderMainOutList(body) {
  const io = ensureXrIoState();
  if (!Array.isArray(io.phonesSrc)) io.phonesSrc = [0, 1];
  const MAIN_OPTS = [
    { idx: 0, lbl: 'MAIN L' }, { idx: 1, lbl: 'MAIN R' },
    { idx: 2, lbl: 'MON / SOLO L' }, { idx: 3, lbl: 'MON / SOLO R' },
    { idx: 4, lbl: 'USB 1' }, { idx: 5, lbl: 'USB 2' },
    { idx: 6, lbl: 'USB 17' }, { idx: 7, lbl: 'USB 18' }
  ];
  const grid = document.createElement('div');
  grid.className = 'rt-io-grid';
  const rows = [
    { kind: 'main', side: 0, title: 'MAIN OUT L (XLR)', sub: 'Ana PA Sol Çıkış' },
    { kind: 'main', side: 1, title: 'MAIN OUT R (XLR)', sub: 'Ana PA Sağ Çıkış' },
    { kind: 'phones', side: 0, title: 'PHONES / MONITOR L', sub: 'Kulaklık / Kontrol Odası Sol' },
    { kind: 'phones', side: 1, title: 'PHONES / MONITOR R', sub: 'Kulaklık / Kontrol Odası Sağ' }
  ];
  rows.forEach(r => {
    const arr = r.kind === 'main' ? io.mainSrc : io.phonesSrc;
    const curVal = arr[r.side] ?? r.side;
    const opt = MAIN_OPTS.find(x => x.idx === curVal) || MAIN_OPTS[r.side];
    const row = document.createElement('div');
    row.className = 'rt-io-row';
    row.innerHTML = `
      <div class="rt-io-ch"><b>${r.title}</b><span>${r.sub}</span></div>
      <div class="rt-io-sw">
        <button type="button" class="rt-ptbtn on-usb">${opt.lbl}</button>
      </div>`;
    row.querySelector('button').onclick = e => {
      if (isPatchLockedGuard()) return;
      const curPos = Math.max(0, MAIN_OPTS.findIndex(x => x.idx === (arr[r.side] ?? r.side)));
      const next = MAIN_OPTS[(curPos + 1) % MAIN_OPTS.length];
      arr[r.side] = next.idx;
      e.target.textContent = next.lbl;
      if (NG.MixerBridge) {
        if (r.kind === 'main' && NG.MixerBridge.setMainOutSrc) NG.MixerBridge.setMainOutSrc(r.side + 1, next.idx);
        if (r.kind === 'phones' && NG.MixerBridge.setPhonesSrc) NG.MixerBridge.setPhonesSrc(r.side, next.idx);
      }
    };
    grid.appendChild(row);
  });
  body.appendChild(grid);
}

function renderP16List(body) {
  const io = ensureXrIoState();
  const mbar = document.createElement('div');
  mbar.className = 'rt-macro-bar';
  mbar.innerHTML = `
    <span class="rt-macro-lbl">⚡ P16 ŞABLONLARI:</span>
    <button type="button" class="rt-mbtn cy" data-p16t="ch16">Chn 1–16</button>
    <button type="button" class="rt-mbtn" data-p16t="ch14lr">Chn 1–14 / LR</button>
    <button type="button" class="rt-mbtn am" data-p16t="plugin">USB Plugin</button>
    <button type="button" class="rt-mbtn gr" data-p16t="busfx">Buses / FX</button>
  `;
  body.appendChild(mbar);
  $$('[data-p16t]', mbar).forEach(btn => btn.onclick = () => {
    if (isPatchLockedGuard()) return;
    const t = btn.dataset.p16t;
    for (let i = 0; i < 16; i++) {
      if (t === 'ch16') { io.p16Src[i] = i; io.p16Pos[i] = 4; }
      else if (t === 'ch14lr') { io.p16Src[i] = i < 14 ? i : (i === 14 ? 32 : 33); io.p16Pos[i] = i < 14 ? 4 : 8; }
      else if (t === 'plugin') { io.p16Src[i] = i; io.p16Pos[i] = 2; }
      else if (t === 'busfx') { io.p16Src[i] = i < 6 ? (26 + i) : (i < 14 ? (18 + (i - 6)) : (i === 14 ? 32 : 33)); io.p16Pos[i] = 8; }
      if (NG.MixerBridge && NG.MixerBridge.setP16Out) NG.MixerBridge.setP16Out(i + 1, io.p16Src[i], io.p16Pos[i]);
    }
    NG.renderRouting();
  });

  const grid = document.createElement('div');
  grid.className = 'rt-io-grid';
  const P16_TAPS = ['IN/LC', 'IN/LC+M', 'PRE-EQ', 'PRE-EQ+M', 'POST-EQ', 'POST-EQ+M', 'PRE-FD', 'PRE-FD+M', 'POST-FD', 'POST-FD+M'];
  for (let i = 0; i < 16; i++) {
    const srcIdx = io.p16Src[i] ?? i;
    const posIdx = Math.max(0, Math.min(P16_TAPS.length - 1, io.p16Pos[i] ?? 3));
    const tapLbl = P16_TAPS[posIdx];
    const row = document.createElement('div');
    row.className = 'rt-io-row';
    row.innerHTML = `
      <div class="rt-io-ch"><b>P16 CH ${String(i + 1).padStart(2, '0')}</b><span>Ultranet Monitör Kanalı</span></div>
      <div class="rt-io-sw" style="gap:6px">
        <button type="button" class="rt-ptbtn on-usb" data-role="src">${xrSrcLabel(srcIdx)}</button>
        <button type="button" class="rt-ptbtn ${tapColorClass(tapLbl)}" data-role="pos">${tapLbl}</button>
      </div>`;
    row.querySelector('[data-role="src"]').onclick = e => {
      if (isPatchLockedGuard()) return;
      const curPos = Math.max(0, XR_OUT_SRCS.findIndex(x => x.idx === (io.p16Src[i] ?? i)));
      const next = XR_OUT_SRCS[(curPos + 1) % XR_OUT_SRCS.length];
      io.p16Src[i] = next.idx;
      e.target.textContent = next.lbl;
      if (NG.MixerBridge && NG.MixerBridge.setP16Out) NG.MixerBridge.setP16Out(i + 1, next.idx, undefined);
    };
    row.querySelector('[data-role="pos"]').onclick = e => {
      if (isPatchLockedGuard()) return;
      const nextPos = ((io.p16Pos[i] ?? 3) + 1) % P16_TAPS.length;
      io.p16Pos[i] = nextPos;
      e.target.textContent = P16_TAPS[nextPos];
      e.target.className = 'rt-ptbtn ' + tapColorClass(P16_TAPS[nextPos]);
      if (NG.MixerBridge && NG.MixerBridge.setP16Out) NG.MixerBridge.setP16Out(i + 1, undefined, nextPos);
    };
    grid.appendChild(row);
  }
  body.appendChild(grid);
}

function renderUsbList(body) {
  const io = ensureXrIoState();
  const mbar = document.createElement('div');
  mbar.className = 'rt-macro-bar';
  mbar.innerHTML = `
    <span class="rt-macro-lbl">⚡ USB SEND ŞABLONLARI:</span>
    <button type="button" class="rt-mbtn cy" data-usbt="ch18">Chn 1–18</button>
    <button type="button" class="rt-mbtn" data-usbt="ch16lr">Chn 1–16 / LR</button>
    <button type="button" class="rt-mbtn am" data-usbt="plugin">USB Plugin</button>
    <button type="button" class="rt-mbtn gr" data-usbt="busfx">Buses / FX</button>
  `;
  body.appendChild(mbar);
  $$('[data-usbt]', mbar).forEach(btn => btn.onclick = () => {
    if (isPatchLockedGuard()) return;
    const t = btn.dataset.usbt;
    for (let i = 0; i < 18; i++) {
      if (t === 'ch18') { io.usbSrc[i] = i; if (S.ch[Math.min(16, i)]) S.ch[Math.min(16, i)].usbTapIdx = 0; }
      else if (t === 'ch16lr') { io.usbSrc[i] = i < 16 ? i : (i === 16 ? 32 : 33); if (S.ch[Math.min(16, i)]) S.ch[Math.min(16, i)].usbTapIdx = i < 16 ? 0 : 8; }
      else if (t === 'plugin') { io.usbSrc[i] = i; if (S.ch[Math.min(16, i)]) S.ch[Math.min(16, i)].usbTapIdx = 2; }
      else if (t === 'busfx') { io.usbSrc[i] = i < 6 ? (26 + i) : (i < 14 ? (18 + (i - 6)) : (i === 14 ? 32 : 33)); if (S.ch[Math.min(16, i)]) S.ch[Math.min(16, i)].usbTapIdx = 8; }
      if (NG.MixerBridge) {
        if (NG.MixerBridge.setUsbSendSrc) NG.MixerBridge.setUsbSendSrc(i + 1, io.usbSrc[i]);
        NG.MixerBridge.setUsbSendTap(i + 1, S.ch[Math.min(16, i)] ? S.ch[Math.min(16, i)].usbTapIdx : 0);
      }
    }
    NG.renderRouting();
  });

  const grid = document.createElement('div');
  grid.className = 'rt-io-grid';
  const USB_TAPS = ['ANALOG', 'IN/LC', 'IN/LC+M', 'PRE-EQ', 'PRE-EQ+M', 'POST-EQ', 'POST-EQ+M', 'PRE-FD', 'PRE-FD+M', 'POST-FD', 'POST-FD+M'];
  for (let i = 0; i < 18; i++) {
    const chObj = S.ch[Math.min(16, i)];
    const tapIdx = Math.max(0, Math.min(USB_TAPS.length - 1, (chObj && typeof chObj.usbTapIdx === 'number') ? chObj.usbTapIdx : 0));
    const tapLbl = USB_TAPS[tapIdx];
    const srcIdx = io.usbSrc[i] ?? i;
    const row = document.createElement('div');
    row.className = 'rt-io-row' + (i >= 16 ? ' is-aux' : '');
    row.innerHTML = `
      <div class="rt-io-ch"><b>USB ${String(i + 1).padStart(2, '0')}</b><span>${xrSrcLabel(srcIdx)}</span></div>
      <div class="rt-io-sw" style="gap:6px">
        <button type="button" class="rt-ptbtn on-usb" data-role="usrc">${xrSrcLabel(srcIdx)}</button>
        <button type="button" class="rt-ptbtn ${tapColorClass(tapLbl)}" data-role="utap">${tapLbl}</button>
      </div>`;
    row.querySelector('[data-role="usrc"]').onclick = e => {
      if (isPatchLockedGuard()) return;
      const curPos = Math.max(0, XR_OUT_SRCS.findIndex(x => x.idx === (io.usbSrc[i] ?? i)));
      const next = XR_OUT_SRCS[(curPos + 1) % XR_OUT_SRCS.length];
      io.usbSrc[i] = next.idx;
      e.target.textContent = next.lbl;
      if (NG.MixerBridge && NG.MixerBridge.setUsbSendSrc) NG.MixerBridge.setUsbSendSrc(i + 1, next.idx);
    };
    row.querySelector('[data-role="utap"]').onclick = e => {
      if (isPatchLockedGuard()) return;
      const nextTap = (tapIdx + 1) % USB_TAPS.length;
      if (chObj) chObj.usbTapIdx = nextTap;
      e.target.textContent = USB_TAPS[nextTap];
      e.target.className = 'rt-ptbtn ' + tapColorClass(USB_TAPS[nextTap]);
      if (NG.MixerBridge) NG.MixerBridge.setUsbSendTap(i + 1, nextTap);
    };
    grid.appendChild(row);
  }
  body.appendChild(grid);
}

/* ---------------- I/O Patching Presets (Kaydet / Yükle / Sil) ---------------- */
const IO_PRESET_KEY = 'ngmix_xr_io_presets_v1';
function loadIoPresets() {
  try { return JSON.parse(localStorage.getItem(IO_PRESET_KEY) || '[]'); } catch (_) { return []; }
}
function saveIoPresets(list) {
  try { localStorage.setItem(IO_PRESET_KEY, JSON.stringify(list)); } catch (_) {}
}

function openIoPresetsModal() {
  let back = $('#rtIoPresetModal');
  if (!back) {
    back = document.createElement('div');
    back.id = 'rtIoPresetModal';
    back.className = 'rt-preset-back';
    back.onclick = (e) => { if (e.target === back) back.remove(); };
    document.body.appendChild(back);
  }
  const render = () => {
    const list = loadIoPresets();
    back.innerHTML = `
      <div class="rt-preset-box">
        <div class="rt-preset-head">
          <b>💾 XR18 I/O PATCHING PRESETS</b>
          <button type="button" class="rt-preset-x" id="rtPreClose">✕</button>
        </div>
        <div class="rt-preset-add">
          <input type="text" id="rtPreName" maxlength="28" placeholder="Preset adı (örn: Canlı Sahne + VSC)">
          <button type="button" class="rt-mbtn gr" id="rtPreSave">＋ KAYDET</button>
        </div>
        <div class="rt-preset-list">
          ${list.length ? list.map((p, idx) => `
            <div class="rt-preset-item">
              <div><b>${p.name}</b><small>${p.date || ''}</small></div>
              <div style="display:flex;gap:5px">
                <button type="button" class="rt-mbtn cy" data-pload="${idx}">YÜKLE</button>
                <button type="button" class="rt-mbtn" data-pdel="${idx}">SİL</button>
              </div>
            </div>
          `).join('') : '<div class="rt-preset-empty">Henüz kayıtlı I/O Patching preseti yok.</div>'}
        </div>
      </div>`;
    $('#rtPreClose', back).onclick = () => back.remove();
    $('#rtPreSave', back).onclick = () => {
      const nm = ($('#rtPreName', back).value || '').trim() || ('I/O Preset ' + (list.length + 1));
      const io = ensureXrIoState();
      const snap = {
        name: nm,
        date: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
        xrIo: JSON.parse(JSON.stringify(io)),
        chSrc: S.ch.map(c => ({ src: c.src, rtnSrc: c.rtnSrc || 0, usbTapIdx: c.usbTapIdx || 0 })),
        outTaps: [...(S.outTaps || [])]
      };
      list.unshift(snap);
      saveIoPresets(list.slice(0, 20));
      render();
    };
    $$('[data-pload]', back).forEach(b => b.onclick = () => {
      const p = list[+b.dataset.pload];
      if (!p) return;
      S.xrIo = JSON.parse(JSON.stringify(p.xrIo));
      if (Array.isArray(p.outTaps)) S.outTaps = [...p.outTaps];
      if (Array.isArray(p.chSrc)) {
        p.chSrc.forEach((cs, i) => {
          if (!S.ch[i]) return;
          S.ch[i].src = cs.src;
          S.ch[i].rtnSrc = cs.rtnSrc;
          S.ch[i].usbTapIdx = cs.usbTapIdx;
        });
      }
      back.remove();
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    });
    $$('[data-pdel]', back).forEach(b => b.onclick = () => {
      list.splice(+b.dataset.pdel, 1);
      saveIoPresets(list);
      render();
    });
  };
  render();
}

/* ---------------- 2) CUSTOM LAYER SÜRÜKLE-BIRAK EKRANI ---------------- */
function renderCustomScreen(center) {
  const activeLayer = S.rt.layer;
  const list = S.custom[activeLayer];

  center.innerHTML = `
    <section class="rt-card amber-b rt-pool-card">
      <div class="rt-head">
        <div class="rt-title">
          <b>CUSTOM LAYER (${activeLayer.toUpperCase()}) · KAYNAK FADER HAVUZU</b>
          <span>Tek tıkla ekleyin veya sürükleyip araya bırakın · Sınırsız BLANK (Boşluk) ekleyebilirsiniz</span>
        </div>
        <div class="rt-filter-grp">
          <button class="rt-fbtn ${S.rt.filter === 'all' ? 'on' : ''}" data-rfilt="all">TÜMÜ</button>
          <button class="rt-fbtn ${S.rt.filter === 'ch' ? 'on' : ''}" data-rfilt="ch">CH 1–16</button>
          <button class="rt-fbtn ${S.rt.filter === 'aux' ? 'on' : ''}" data-rfilt="aux">AUX IN</button>
          <button class="rt-fbtn ${S.rt.filter === 'busfx' ? 'on' : ''}" data-rfilt="busfx">BUS/FX/LR</button>
        </div>
      </div>
      <div class="rt-pool-grid" id="rtPoolGrid"></div>
    </section>

    <section class="rt-card amber-b rt-slots-card" id="rtDropZone">
      <div class="rt-head">
        <div class="rt-ltabs">
          <button class="rt-ltab ${activeLayer === 'c1' ? 'on' : ''}" data-rtlayer="c1">CUSTOM 1 <em>(${S.custom.c1.length})</em></button>
          <button class="rt-ltab ${activeLayer === 'c2' ? 'on' : ''}" data-rtlayer="c2">CUSTOM 2 <em>(${S.custom.c2.length})</em></button>
          <button class="rt-ltab ${activeLayer === 'c3' ? 'on' : ''}" data-rtlayer="c3">CUSTOM 3 <em>(${S.custom.c3.length})</em></button>
        </div>
        <div class="rt-slot-hint">Sıralamak için sürükleyin · Çıkarmak için ✕ basın veya dışarı bırakın</div>
        <div class="rt-actions">
          <button class="rt-btn o-amber" id="rtAddBlankBtn">＋ BOŞLUK</button>
          <button class="rt-btn green" id="rtSaveBtn">✓ KAYDET</button>
          <button class="rt-btn o-cyan" id="rtBackBtn">◀ PROCESSING'E DÖN</button>
        </div>
      </div>
      <div class="rt-slots-strips" id="rtSlotsStrips"></div>
    </section>`;

  $$('[data-rfilt]', center).forEach(b => b.onclick = () => {
    S.rt.filter = b.dataset.rfilt;
    NG.renderRouting();
  });
  $$('[data-rtlayer]', center).forEach(b => b.onclick = () => {
    S.rt.layer = b.dataset.rtlayer;
    NG.renderRouting();
  });
  const addBlankBtn = $('#rtAddBlankBtn', center);
  if (addBlankBtn) {
    addBlankBtn.onclick = () => {
      S.custom[activeLayer].push('blank');
      if (NG.saveCustomLayers) NG.saveCustomLayers();
      if (S.layer === activeLayer && NG.buildStrips) NG.buildStrips();
      NG.renderRouting();
    };
  }
  wireSaveAndBack(center);

  // Üst Havuz Kutuları (En başta her zaman sınırsız BLANK boşluk çipi)
  const pool = $('#rtPoolGrid', center);
  const blankChip = document.createElement('button');
  blankChip.className = 'rt-chip is-blank';
  blankChip.innerHTML = `
    <div class="rc-top"><span>＋ BLANK</span><span class="rc-badge">∞</span></div>
    <div class="rc-name">BOŞLUK (AYIRAÇ)</div>`;
  blankChip.addEventListener('pointerdown', e => startDrag(e, 'blank', -1));
  pool.appendChild(blankChip);

  getAllFaderIds().forEach(id => {
    const meta = getFaderMeta(id);
    if (!meta) return;
    if (S.rt.filter === 'ch' && (meta.kind !== 'ch' || meta.chIdx >= 16)) return;
    if (S.rt.filter === 'aux' && (meta.kind !== 'ch' || meta.chIdx < 16)) return;
    if (S.rt.filter === 'busfx' && meta.kind === 'ch') return;

    const isAssigned = list.includes(id);
    const chip = document.createElement('button');
    chip.className = 'rt-chip' + (isAssigned ? ' assigned' : '');
    chip.style.setProperty('--cc', meta.color);
    chip.innerHTML = `
      <div class="rc-top"><span>${meta.code}</span>${isAssigned ? '<span class="rc-badge">VAR</span>' : ''}</div>
      <div class="rc-name">${meta.icon ? meta.icon + ' ' : ''}${meta.name}</div>`;
    if (!isAssigned) chip.addEventListener('pointerdown', e => startDrag(e, id, -1));
    pool.appendChild(chip);
  });

  // Alt Fader Şeridi
  const stripBox = $('#rtSlotsStrips', center);
  if (list.length === 0) {
    stripBox.innerHTML = `<div class="rt-drop-empty">Bu katman boş — Yukarıdan fader veya BLANK ekleyin</div>`;
    return;
  }

  list.forEach((id, idx) => {
    const meta = getFaderMeta(id);
    if (!meta) return;
    const isBlank = id === 'blank' || meta.kind === 'blank';
    const slot = document.createElement('div');
    slot.className = 'rt-slot' + (isBlank ? ' is-blank' : '');
    slot.style.setProperty('--sc', meta.color);
    slot.innerHTML = isBlank
      ? `<div class="rt-slot-top"><span class="rt-slot-num">${String(idx + 1).padStart(2, '0')}</span><button type="button" class="rt-slot-del" title="Kaldır">✕</button></div>
         <div class="rt-slot-blank-mid"><span>BOŞLUK</span></div>
         <span class="rt-slot-ch">BLANK</span>`
      : `<div class="rt-slot-top"><span class="rt-slot-num">${String(idx + 1).padStart(2, '0')}</span><button type="button" class="rt-slot-del" title="Kaldır">✕</button></div>
         <div class="rt-slot-box">${meta.name}</div>
         <div class="rt-slot-fader-vis"><div class="rt-slot-cap"></div></div>
         <span class="rt-slot-ch">${meta.code}</span>`;
    const delBtn = $('.rt-slot-del', slot);
    if (delBtn) {
      delBtn.addEventListener('pointerdown', e => e.stopPropagation());
      delBtn.onclick = e => {
        e.stopPropagation();
        S.custom[activeLayer].splice(idx, 1);
        if (NG.saveCustomLayers) NG.saveCustomLayers();
        if (S.layer === activeLayer && NG.buildStrips) NG.buildStrips();
        if (NG.renderControls) NG.renderControls();
        NG.renderRouting();
      };
    }
    slot.addEventListener('pointerdown', e => {
      if (e.target.closest('.rt-slot-del')) return;
      startDrag(e, id, idx);
    });
    stripBox.appendChild(slot);
  });
}

/* ---------------- 3) DCA & MUTE GROUPS MATRİSİ ---------------- */
function renderGroupsScreen(center) {
  const isDca = S.rt.grpSub === 'dca';
  const qIdx = S.rt.quickIdx;
  const tagName = isDca ? 'DCA' : 'MG';

  center.innerHTML = `
    <section class="rt-card cyan-b" style="flex:1;min-height:0">
      <div class="rt-head">
        <div class="rt-title">
          <b>${isDca ? 'DCA GROUPS (1–4) · HIZLI KANAL ATAMA' : 'MUTE GROUPS (1–4) · HIZLI SESSİZLEME ATAMA'}</b>
          <span>${qIdx >= 0 ? `HIZLI MOD AKTİF: Alttaki kanal satırlarına dokunarak ${tagName} ${qIdx + 1} ekleyin/çıkarın` : 'Üstten bir grup seçip satırlara dokunabilir veya sağdaki 1–4 kutularını kullanabilirsiniz'}</span>
        </div>
        <div class="rt-actions">
          <button class="rt-btn green" id="rtSaveBtn">✓ KAYDET</button>
          <button class="rt-btn o-cyan" id="rtBackBtn">◀ PROCESSING'E DÖN</button>
        </div>
      </div>

      <div class="rt-quick-bar">
        <span class="rt-quick-lbl">HIZLI ATAMA SEÇ:</span>
        ${Array.from({ length: isDca ? (G.dcaNames ? G.dcaNames.length : 4) : (G.mgNames ? G.mgNames.length : 4) }, (_, k) => k).map(k => {
          const cnt = S.ch.filter(c => (isDca ? c.dca : c.mg)[k]).length;
          return `
          <button class="rt-qbtn ${qIdx === k ? (isDca ? 'on-dca' : 'on-mg') : ''}" data-qidx="${k}">
            ${qIdx === k ? '✓ ' : ''}${tagName} ${k + 1} <em>(${cnt})</em>
          </button>`;
        }).join('')}
      </div>

      <div class="rt-grp-grid" id="rtGrpGrid"></div>
    </section>`;

  $$('[data-qidx]', center).forEach(b => b.onclick = () => {
    const k = +b.dataset.qidx;
    S.rt.quickIdx = (S.rt.quickIdx === k) ? -1 : k;
    NG.renderRouting();
  });

  wireSaveAndBack(center);
  const grid = $('#rtGrpGrid', center);
  const grpCount = isDca ? (G.dcaNames ? G.dcaNames.length : 4) : (G.mgNames ? G.mgNames.length : 4);
  const grpList = Array.from({ length: grpCount }, (_, k) => k);

  S.ch.forEach((c, i) => {
    const arr = isDca ? c.dca : c.mg;
    while (arr.length < grpCount) arr.push(0);
    const isHit = qIdx >= 0 && !!arr[qIdx];
    const row = document.createElement('div');
    row.className = 'rt-grp-row'
      + (qIdx >= 0 ? ' quick-tap' : '')
      + (isHit ? (isDca ? ' quick-hit-dca' : ' quick-hit-mg') : '');
    row.style.setProperty('--sc', c.color || '#1ec8ff');
    row.innerHTML = `
      <div class="rt-io-ch"><b>${chCode(i)}</b><span>${c.icon ? c.icon + ' ' : ''}${c.name}</span></div>
      <div class="rt-grp-btns${grpCount > 4 ? ' many' : ''}">
        ${grpList.map(k => `<button class="rt-gbtn ${arr[k] ? (isDca ? 'on-dca' : 'on-mg') : ''}" data-k="${k}">${k + 1}</button>`).join('')}
      </div>`;

    if (qIdx >= 0) {
      row.onclick = e => {
        if (e.target.closest('.rt-gbtn')) return;
        arr[qIdx] ^= 1;
        if (isDca && NG.MixerBridge && NG.MixerBridge.setChDcaGroups) NG.MixerBridge.setChDcaGroups(i, c.dca);
        else if (!isDca && NG.MixerBridge) NG.MixerBridge.setChMuteGroups(i, c.mg);
        NG.renderRouting();
        if (NG.renderAll) NG.renderAll();
      };
    }

    $$('.rt-gbtn', row).forEach(b => b.onclick = e => {
      e.stopPropagation();
      arr[+b.dataset.k] ^= 1;
      if (isDca && NG.MixerBridge && NG.MixerBridge.setChDcaGroups) NG.MixerBridge.setChDcaGroups(i, c.dca);
      else if (!isDca && NG.MixerBridge) NG.MixerBridge.setChMuteGroups(i, c.mg);
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    });
    grid.appendChild(row);
  });
}

/* ---------------- Ortak Kaydet & Processing'e Dön Butonları ---------------- */
function wireSaveAndBack(root) {
  const saveBtn = $('#rtSaveBtn', root);
  if (saveBtn) {
    saveBtn.onclick = () => {
      if (S.rt.tab === 'custom') {
        if (NG.saveCustomLayers) NG.saveCustomLayers();
        S.layer = S.rt.layer;
        $$('#railBot [data-layer]').forEach(x => x.classList.toggle('on', x.dataset.layer === S.layer));
      }
      if (NG.buildStrips) NG.buildStrips();
      if (NG.renderAll) NG.renderAll();

      const oldTxt = saveBtn.textContent;
      saveBtn.textContent = '✓ KAYDEDİLDİ';
      saveBtn.classList.add('saved-flash');
      setTimeout(() => {
        saveBtn.textContent = oldTxt;
        saveBtn.classList.remove('saved-flash');
      }, 900);
    };
  }

  const backBtn = $('#rtBackBtn', root);
  if (backBtn) {
    backBtn.onclick = () => {
      if (NG.buildStrips) NG.buildStrips();
      if (NG.setScreen) NG.setScreen('processing');
    };
  }
}

/* ---------------- Sürükle-Bırak + Tek Tık Ekleme Motoru ---------------- */
function startDrag(e, id, fromIndex) {
  e.preventDefault();
  const meta = getFaderMeta(id);
  if (!meta) return;

  dragState = {
    id,
    fromIndex,
    startX: e.clientX,
    startY: e.clientY,
    moved: false,
    ghostEl: null,
    insertIdx: -1,
    insideZone: false
  };
}

function ensureDragGhost(clientX, clientY) {
  if (!dragState || dragState.ghostEl) return;
  const meta = getFaderMeta(dragState.id);
  const ghost = document.createElement('div');
  ghost.className = 'rt-drag-ghost';
  ghost.innerHTML = `<span>${meta.code}</span><b>${meta.name}</b><span>● SÜRÜKLE</span>`;
  ghost.style.left = clientX + 'px';
  ghost.style.top = clientY + 'px';
  document.body.appendChild(ghost);
  dragState.ghostEl = ghost;

  if (dragState.fromIndex >= 0) {
    const slotEls = $$('#rtSlotsStrips .rt-slot');
    if (slotEls[dragState.fromIndex]) slotEls[dragState.fromIndex].classList.add('is-dragging');
  }
}

function onDragMove(e) {
  if (!dragState) return;
  if (!dragState.moved) {
    const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
    if (dist < 8) return;
    dragState.moved = true;
    ensureDragGhost(e.clientX, e.clientY);
  }
  dragState.ghostEl.style.left = e.clientX + 'px';
  dragState.ghostEl.style.top = e.clientY + 'px';
  updateDragPreview(e.clientX, e.clientY);
}

function updateDragPreview(clientX, clientY) {
  if (!dragState || !dragState.ghostEl) return;
  const zone = $('#rtDropZone');
  const stripContainer = $('#rtSlotsStrips');
  if (!zone || !stripContainer) return;

  const rect = zone.getBoundingClientRect();
  const inside = clientX >= rect.left - 12 && clientX <= rect.right + 12 &&
                 clientY >= rect.top - 12 && clientY <= rect.bottom + 12;
  dragState.insideZone = inside;
  zone.classList.toggle('drag-over', inside);

  const oldMarker = $('.rt-insert-marker', stripContainer);
  if (oldMarker) oldMarker.remove();

  if (!inside) {
    dragState.insertIdx = -1;
    dragState.ghostEl.classList.remove('over-zone');
    if (dragState.fromIndex >= 0) {
      dragState.ghostEl.classList.add('will-remove');
      dragState.ghostEl.querySelector('span:last-child').textContent = '✕ ÇIKAR';
    } else {
      dragState.ghostEl.classList.remove('will-remove');
      dragState.ghostEl.querySelector('span:last-child').textContent = '↓ ALTA BIRAK';
    }
    return;
  }

  dragState.ghostEl.classList.remove('will-remove');
  dragState.ghostEl.classList.add('over-zone');
  dragState.ghostEl.querySelector('span:last-child').textContent = '▼ YERLEŞTİR';

  const slots = $$('.rt-slot', stripContainer);
  let insertIdx = slots.length;
  for (let i = 0; i < slots.length; i++) {
    const r = slots[i].getBoundingClientRect();
    if (clientX < r.left + r.width / 2) {
      insertIdx = i;
      break;
    }
  }
  dragState.insertIdx = insertIdx;

  const marker = document.createElement('div');
  marker.className = 'rt-insert-marker';
  marker.innerHTML = 'BURAYA<br>BIRAK';
  if (slots[insertIdx]) stripContainer.insertBefore(marker, slots[insertIdx]);
  else stripContainer.appendChild(marker);
}

function onDragEnd() {
  if (!dragState) return;
  const { id, fromIndex, moved, ghostEl, insertIdx, insideZone } = dragState;
  const arr = S.custom[S.rt.layer];
  const isBlank = id === 'blank';

  if (!moved) {
    // Havuzdan tek tık: doğrudan katmanın sonuna ekle (BLANK sınırsız eklenebilir!)
    if (fromIndex < 0 && (isBlank || !arr.includes(id))) {
      arr.push(id);
    }
  } else if (insideZone && insertIdx !== -1) {
    if (fromIndex >= 0) {
      arr.splice(fromIndex, 1);
      const targetIdx = insertIdx > fromIndex ? insertIdx - 1 : insertIdx;
      arr.splice(targetIdx, 0, id);
    } else if (isBlank || !arr.includes(id)) {
      arr.splice(insertIdx, 0, id);
    }
  } else if (!insideZone && fromIndex >= 0) {
    arr.splice(fromIndex, 1);
  }

  if (ghostEl) ghostEl.remove();
  const zone = $('#rtDropZone');
  if (zone) zone.classList.remove('drag-over');
  dragState = null;

  if (NG.saveCustomLayers) NG.saveCustomLayers();
  if (S.layer === S.rt.layer && NG.buildStrips) NG.buildStrips();
  if (NG.renderControls) NG.renderControls();
  NG.renderRouting();
}
})();