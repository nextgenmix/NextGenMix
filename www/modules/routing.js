/* =========================================================
   NEXTGEN MIX · modules/routing.js
   I/O Patch (X-Point & Liste), Custom Layer ve DCA/MG Modülü
   ========================================================= */
(() => {
'use strict';
const NG = window.NG;
const { $, $$, S, BUS_NAMES, FX_NAMES, TAPS, chCode, getFaderMeta, getAllFaderIds } = NG;

// Varsayılan Routing alt durumları
/* routing.js üst kısmındaki S.rt içine quickIdx: -1 ekle */
S.rt = Object.assign({
  tab: 'io',       // 'io' | 'custom' | 'groups'
  ioSub: 'inputs', // 'inputs' | 'outputs' | 'usb'
  ioView: 'list',  // 'list' | 'matrix'
  ioPort: 'xlr',   // 'xlr' | 'usb'
  layer: 'c1',     // 'c1' | 'c2' | 'c3'
  filter: 'all',   // 'all' | 'ch' | 'aux' | 'busfx'
  grpSub: 'dca',   // 'dca' | 'mg'
  quickIdx: -1     // -1: kapalı, 0..3: hızlı atama seçili grup
}, S.rt);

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
    rail.innerHTML = `
      <div class="rt-rtitle">I/O PATCH<br>ALT MENÜ</div>
      <button class="rb cyan ${S.rt.ioSub === 'inputs' ? 'on' : ''}" data-iosub="inputs">INPUTS<br>(1–18)</button>
      <button class="rb ${S.rt.ioSub === 'outputs' ? 'on' : ''}" data-iosub="outputs">AUX / MAIN<br>OUTPUTS</button>
      <button class="rb ${S.rt.ioSub === 'usb' ? 'on' : ''}" data-iosub="usb">USB /<br>ULTRANET</button>
      <div class="grow"></div>
      <button class="rb amber o2" id="rtMacroAnalog">1:1<br>ANALOG</button>
      <button class="rb cyan o2" id="rtMacroVsc">VIRTUAL<br>S.CHECK</button>`;

    $$('[data-iosub]', rail).forEach(b => b.onclick = () => {
      S.rt.ioSub = b.dataset.iosub;
      NG.renderRouting();
    });
    $('#rtMacroAnalog', rail).onclick = () => {
      S.ch.forEach(c => c.src = 'LOCAL XLR');
      if (NG.MixerBridge) NG.MixerBridge.setAllChannelsInputSource(false);
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    };
    $('#rtMacroVsc', rail).onclick = () => {
      S.ch.forEach(c => c.src = 'USB B');
      if (NG.MixerBridge) NG.MixerBridge.setAllChannelsInputSource(true);
      NG.renderRouting();
      if (NG.renderAll) NG.renderAll();
    };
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
        c1: ['ch:0', 'ch:1', 'ch:2', 'ch:8', 'ch:3', 'ch:4', 'ch:5', 'bus:0', 'fx:0', 'main'],
        c2: ['ch:3', 'ch:4', 'ch:5', 'ch:9', 'ch:10', 'ch:11', 'bus:1', 'bus:2', 'main'],
        c3: ['ch:0', 'ch:1', 'ch:2', 'ch:6', 'ch:7', 'ch:16', 'ch:17', 'bus:4', 'main']
      };
      S.custom[S.rt.layer] = [...presets[S.rt.layer]];
      NG.renderRouting();
    };
    $('#rtClearLayer', rail).onclick = () => {
      S.custom[S.rt.layer] = [];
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
      S.ch.forEach((c, idx) => {
        if (S.rt.grpSub === 'dca') c.dca = [0, 0, 0, 0];
        else {
          c.mg = [0, 0, 0, 0];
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
function renderIoScreen(center) {
  const mixerLabels = {
    xr18: ['XR18 · LOCAL XLR (1–16) & AUX', 'XR18 · USB 2.0 RETURN (1–18)'],
    x32:  ['X32 · LOCAL / AES50-A (1–32)', 'X32 · CARD / USB RETURN (1–32)'],
    qu24: ['Qu-24 · dSNAKE / LOCAL (1–24)', 'Qu-Drive / USB-B STREAM (1–24)'],
    demo: ['OFFLINE · STAGEBOX IN', 'OFFLINE · VIRTUAL SOUNDCHECK']
  };
  const [src1Lbl, src2Lbl] = mixerLabels[S.mixer] || mixerLabels.xr18;

  const shell = document.createElement('div');
  shell.className = 'rt-io-shell';
  shell.innerHTML = `
    <section class="rt-card cyan-b rt-io-top">
      <div class="rt-head">
        <div class="rt-title">
          <b>${S.rt.ioSub === 'inputs' ? 'INPUT PATCH · ANALOG SAHNE ↔ USB VIRTUAL SOUNDCHECK' : S.rt.ioSub === 'outputs' ? 'AUX / MAIN OUTPUT PATCH · FİZİKSEL XLR ÇIKIŞLARI' : 'USB 18x18 & ULTRANET P16 ROUTING'}</b>
          <span>${S.rt.ioView === 'matrix' ? 'X-Point Çapraz Nokta Matrisi: Kesişim kutusuna dokunarak port atayın' : 'Hızlı Kanal Patch: Her kanal için fiziksel XLR veya USB kaynağını seçin'}</span>
        </div>
        <div class="rt-actions">
          ${S.rt.ioSub === 'inputs' ? `
            <button class="rt-btn ${S.rt.ioView === 'list' ? 'on' : ''}" id="ioViewList">☰ LİSTE</button>
            <button class="rt-btn ${S.rt.ioView === 'matrix' ? 'on' : ''}" id="ioViewMat">⊞ X-MATRİS</button>
          ` : ''}
        </div>
      </div>

      ${S.rt.ioSub === 'inputs' ? `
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

  if ($('#ioViewList', shell)) {
    $('#ioViewList', shell).onclick = () => { S.rt.ioView = 'list'; NG.renderRouting(); };
    $('#ioViewMat', shell).onclick = () => { S.rt.ioView = 'matrix'; NG.renderRouting(); };
  }
  $$('[data-ioport]', shell).forEach(b => b.onclick = () => {
    S.rt.ioPort = b.dataset.ioport;
    NG.renderRouting();
  });

  wireSaveAndBack(shell);

  const body = $('#rtIoBody', shell);
  if (S.rt.ioSub === 'inputs') {
    if (S.rt.ioView === 'matrix') renderInputMatrix(body);
    else renderInputList(body);
  } else if (S.rt.ioSub === 'outputs') {
    renderOutputList(body);
  } else {
    renderUsbList(body);
  }
}

function renderInputList(body) {
  const grid = document.createElement('div');
  grid.className = 'rt-io-grid';
  S.ch.forEach((c, i) => {
    const isUsb = c.src === 'USB B';
    const isAux18 = !!c.auxIn || i >= 16;
    const lblAnalog = isAux18 ? 'RCA (LALE)' : `IN ${String(i + 1).padStart(2, '0')}`;
    const lblUsb = isAux18 ? 'USB 17/18 ST' : `USB ${String(i + 1).padStart(2, '0')}`;

    const row = document.createElement('div');
    row.className = 'rt-io-row' + (isUsb ? ' is-usb' : '');
    row.style.setProperty('--sc', c.color || '#1ec8ff');
    row.innerHTML = `
      <div class="rt-io-ch">
        <b>${chCode(i)}</b>
        <span>${c.icon ? c.icon + ' ' : ''}${isAux18 ? (i === 16 ? 'AUX IN L' : 'AUX IN R') : c.name}</span>
      </div>
      <div class="rt-io-sw">
        <button class="rt-ptbtn ${!isUsb ? 'on-xlr' : ''}" data-s="LOCAL XLR">${lblAnalog}</button>
        <button class="rt-ptbtn ${isUsb ? 'on-usb' : ''}" data-s="USB B">${lblUsb}</button>
      </div>`;

    $$('.rt-ptbtn', row).forEach(b => b.onclick = () => {
      const nextSrc = b.dataset.s;
      if (isAux18) {
        S.ch[16].src = nextSrc;
        S.ch[17].src = nextSrc;
      } else {
        c.src = nextSrc;
      }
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
  const count = 18;
  let head = '<tr><th style="text-align:left;padding-left:6px">KANAL \\ PORT</th>';
  for (let p = 1; p <= count; p++) head += `<th>${p}</th>`;
  head += '</tr>';

  let rows = '';
  S.ch.forEach((c, rIdx) => {
    const isUsb = c.src === 'USB B';
    rows += `<tr><td class="row-lbl">${chCode(rIdx)} · ${c.name}</td>`;
    for (let p = 0; p < count; p++) {
      const matched = rIdx === p;
      const cls = matched ? (isUsb ? 'active-usb' : 'active-xlr') : '';
      rows += `<td class="rt-xcell ${cls}" data-r="${rIdx}" data-p="${p}">${matched ? '●' : ''}</td>`;
    }
    rows += '</tr>';
  });

  wrap.innerHTML = `<table class="rt-xtable"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
  $$('.rt-xcell', wrap).forEach(cell => cell.onclick = () => {
    const r = +cell.dataset.r;
    const isUsb = S.rt.ioPort === 'usb';
    S.ch[r].src = isUsb ? 'USB B' : 'LOCAL XLR';
    if (NG.MixerBridge) NG.MixerBridge.setInputSource(r, isUsb);
    NG.renderRouting();
    if (NG.renderAll) NG.renderAll();
  });
  body.appendChild(wrap);
}

function renderOutputList(body) {
  const grid = document.createElement('div');
  grid.className = 'rt-io-grid';
  const outs = [
    ...BUS_NAMES.map((n, k) => ({ auxNum: k + 1, out: `AUX OUT ${k + 1} (XLR)`, src: `BUS ${k + 1} · ${n}`, tap: 'POST-FD' })),
    { auxNum: 0, out: 'MAIN OUT L (XLR)', src: 'MAIN LR · LEFT', tap: 'POST-FD' },
    { auxNum: 0, out: 'MAIN OUT R (XLR)', src: 'MAIN LR · RIGHT', tap: 'POST-FD' }
  ];
  outs.forEach(o => {
    const row = document.createElement('div');
    row.className = 'rt-io-row';
    row.innerHTML = `
      <div class="rt-io-ch"><b>${o.out}</b><span>${o.src}</span></div>
      <div class="rt-io-sw"><button class="rt-ptbtn on-xlr">${o.tap}</button></div>`;
    row.querySelector('button').onclick = e => {
      const idx = TAPS.indexOf(e.target.textContent);
      const nextTap = TAPS[(idx + 1) % TAPS.length];
      e.target.textContent = nextTap;
      if (o.auxNum > 0 && NG.MixerBridge) NG.MixerBridge.setAuxOutTap(o.auxNum, nextTap);
    };
    grid.appendChild(row);
  });
  body.appendChild(grid);
}

function renderUsbList(body) {
  const grid = document.createElement('div');
  grid.className = 'rt-io-grid';
  const USB_TAPS = ['ANALOG PRE', 'INPUT', 'PRE-EQ', 'POST-EQ', 'PRE-FADER', 'POST-FADER'];
  for (let i = 0; i < 18; i++) {
    const c = S.ch[i];
    const tapIdx = typeof c.usbTapIdx === 'number' ? c.usbTapIdx : 0;
    const row = document.createElement('div');
    row.className = 'rt-io-row';
    row.innerHTML = `
      <div class="rt-io-ch"><b>USB ${String(i + 1).padStart(2, '0')}</b><span>${chCode(i)} · ${c.name}</span></div>
      <div class="rt-io-sw"><button class="rt-ptbtn on-usb">${USB_TAPS[tapIdx]}</button></div>`;
    row.querySelector('button').onclick = e => {
      c.usbTapIdx = ((typeof c.usbTapIdx === 'number' ? c.usbTapIdx : 0) + 1) % USB_TAPS.length;
      e.target.textContent = USB_TAPS[c.usbTapIdx];
      if (NG.MixerBridge) NG.MixerBridge.setUsbSendTap(i + 1, c.usbTapIdx);
    };
    grid.appendChild(row);
  }
  body.appendChild(grid);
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
          <span>Kanal, AUX, BUS, FX veya MAIN LR öğesini tutup aşağıdaki alana sürükleyin</span>
        </div>
        <div class="rt-filter-grp">
          <button class="rt-fbtn ${S.rt.filter === 'all' ? 'on' : ''}" data-rfilt="all">TÜMÜ</button>
          <button class="rt-fbtn ${S.rt.filter === 'ch' ? 'on' : ''}" data-rfilt="ch">CH 1–16</button>
          <button class="rt-fbtn ${S.rt.filter === 'aux' ? 'on' : ''}" data-rfilt="aux">AUX</button>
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
        <div class="rt-slot-hint">Sıralamak için faderı sağa/sola kaydırın · Çıkarmak için dışarı bırakın</div>
        <div class="rt-actions">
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
  wireSaveAndBack(center);

  // Üst Havuz Kutuları
  const pool = $('#rtPoolGrid', center);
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
    stripBox.innerHTML = `<div class="rt-drop-empty">Bu katman boş — Yukarıdan faderları sürükleyip buraya bırakın</div>`;
    return;
  }

  list.forEach((id, idx) => {
    const meta = getFaderMeta(id);
    if (!meta) return;
    const slot = document.createElement('div');
    slot.className = 'rt-slot';
    slot.style.setProperty('--sc', meta.color);
    slot.innerHTML = `
      <span class="rt-slot-num">${String(idx + 1).padStart(2, '0')}</span>
      <div class="rt-slot-box">${meta.name}</div>
      <div class="rt-slot-fader-vis"><div class="rt-slot-cap"></div></div>
      <span class="rt-slot-ch">${meta.code}</span>`;
    slot.addEventListener('pointerdown', e => startDrag(e, id, idx));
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
        ${[0, 1, 2, 3].map(k => `
          <button class="rt-qbtn ${qIdx === k ? (isDca ? 'on-dca' : 'on-mg') : ''}" data-qidx="${k}">
            ${qIdx === k ? '✓ ' : ''}${tagName} ${k + 1}
          </button>
        `).join('')}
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

  S.ch.forEach((c, i) => {
    const arr = isDca ? c.dca : c.mg;
    const isHit = qIdx >= 0 && !!arr[qIdx];
    const row = document.createElement('div');
    row.className = 'rt-grp-row'
      + (qIdx >= 0 ? ' quick-tap' : '')
      + (isHit ? (isDca ? ' quick-hit-dca' : ' quick-hit-mg') : '');
    row.style.setProperty('--sc', c.color || '#1ec8ff');
    row.innerHTML = `
      <div class="rt-io-ch"><b>${chCode(i)}</b><span>${c.icon ? c.icon + ' ' : ''}${c.name}</span></div>
      <div class="rt-grp-btns">
        ${[0, 1, 2, 3].map(k => `<button class="rt-gbtn ${arr[k] ? (isDca ? 'on-dca' : 'on-mg') : ''}" data-k="${k}">${k + 1}</button>`).join('')}
      </div>`;

    if (qIdx >= 0) {
      row.onclick = e => {
        if (e.target.closest('.rt-gbtn')) return;
        arr[qIdx] ^= 1;
        if (!isDca && NG.MixerBridge) NG.MixerBridge.setChMuteGroups(i, c.mg);
        NG.renderRouting();
        if (NG.renderAll) NG.renderAll();
      };
    }

    $$('.rt-gbtn', row).forEach(b => b.onclick = e => {
      e.stopPropagation();
      arr[+b.dataset.k] ^= 1;
      if (!isDca && NG.MixerBridge) NG.MixerBridge.setChMuteGroups(i, c.mg);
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

/* ---------------- Sürükle-Bırak Motoru ---------------- */
function startDrag(e, id, fromIndex) {
  e.preventDefault();
  const meta = getFaderMeta(id);
  if (!meta) return;

  const ghost = document.createElement('div');
  ghost.className = 'rt-drag-ghost';
  ghost.innerHTML = `<span>${meta.code}</span><b>${meta.name}</b><span>● SÜRÜKLE</span>`;
  ghost.style.left = e.clientX + 'px';
  ghost.style.top = e.clientY + 'px';
  document.body.appendChild(ghost);

  dragState = { id, fromIndex, ghostEl: ghost, insertIdx: -1, insideZone: false };

  if (fromIndex >= 0) {
    const slotEls = $$('#rtSlotsStrips .rt-slot');
    if (slotEls[fromIndex]) slotEls[fromIndex].classList.add('is-dragging');
  }
  updateDragPreview(e.clientX, e.clientY);
}

function onDragMove(e) {
  if (!dragState) return;
  dragState.ghostEl.style.left = e.clientX + 'px';
  dragState.ghostEl.style.top = e.clientY + 'px';
  updateDragPreview(e.clientX, e.clientY);
}

function updateDragPreview(clientX, clientY) {
  if (!dragState) return;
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
  const { id, fromIndex, ghostEl, insertIdx, insideZone } = dragState;
  const arr = S.custom[S.rt.layer];

  if (insideZone && insertIdx !== -1) {
    if (fromIndex >= 0) {
      arr.splice(fromIndex, 1);
      const targetIdx = insertIdx > fromIndex ? insertIdx - 1 : insertIdx;
      arr.splice(targetIdx, 0, id);
    } else if (!arr.includes(id)) {
      arr.splice(insertIdx, 0, id);
    }
  } else if (!insideZone && fromIndex >= 0) {
    arr.splice(fromIndex, 1);
  }

  ghostEl.remove();
  const zone = $('#rtDropZone');
  if (zone) zone.classList.remove('drag-over');
  dragState = null;

  if (S.layer === S.rt.layer && NG.buildStrips) NG.buildStrips();
  if (NG.renderControls) NG.renderControls();
  NG.renderRouting();
}
})();