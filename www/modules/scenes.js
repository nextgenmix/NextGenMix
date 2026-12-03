/* =========================================================
   NEXTGEN MIX · modules/scenes.js
   Scenes, Cue Flow, Recall Filter ve Channel Presets Modülü
   ========================================================= */
(() => {
'use strict';
const NG = window.NG;
const { $, $$, clamp, S, G, cur, chCode, mkCh } = NG;

const RF_COLS = ['Processing', 'Mute', 'Level', 'Main On', 'Pan', 'Routing', 'Name & Colour'];
const RF_ROWS = ['Inputs 1–8', 'Inputs 9–16', 'Aux 17/18', 'Mixes / Aux', 'FX Units', 'DCAs', 'Mute Groups'];

function makeSnapshot() {
  return {
    ch: JSON.parse(JSON.stringify(S.ch)),
    g: JSON.parse(JSON.stringify(G))
  };
}

function nowTimeStr() {
  const d = new Date();
  return String(d.getDate()).padStart(2, '0') + '.' +
         String(d.getMonth() + 1).padStart(2, '0') + ' ' +
         String(d.getHours()).padStart(2, '0') + ':' +
         String(d.getMinutes()).padStart(2, '0');
}

function ensureScenesState() {
  if (S.scState) return;
  const baseSnap = makeSnapshot();
  S.scState = {
    tab: 'scenes',      // 'scenes' | 'filter' | 'presets' | 'show'
    subTab: 'scenes',   // 'scenes' | 'cue'
    selIdx: 0,
    loadedIdx: -1,
    search: '',
    undoSnap: null,
    list: [
      { id: '001', name: 'Walk In & Fon Müziği', locked: true,  fade: 2.0, follow: 0.0, midi: 'Off', time: '23.11 10:25', note: 'Salon giriş müziği açık, kürsü mikrofonları kapalı.', snap: baseSnap },
      { id: '002', name: 'Açılış & Protokol Konuşması', locked: false, fade: 1.5, follow: 0.0, midi: 'PC 02', time: '23.11 10:25', note: 'Kürsü 1 ve Telsiz 1 aktif, fon müziği -28 dB.', snap: baseSnap },
      { id: '003', name: 'Sunum & Video Gösterimi', locked: false, fade: 1.0, follow: 0.0, midi: 'PC 03', time: '23.11 10:25', note: 'PC L/R ve AUX IN açık, salon mikrofonları mute.', snap: baseSnap },
      { id: '004', name: 'Sahne 004 · Canlı Performans', locked: false, fade: 1.5, follow: 0.0, midi: 'Off', time: '23.11 12:41', note: 'Bağlama, gitar, piyano ve vokal efektleri devrede.', snap: baseSnap }
    ],
    // Recall Filter: true = KIRMIZI (SAFE / KORUNUR)
    rf: {
      'Inputs 1–8':  [false, true,  true,  false, false, false, false],
      'Inputs 9–16': [false, true,  true,  false, false, false, false],
      'Aux 17/18':   [false, true,  true,  false, false, false, false],
      'Mixes / Aux': [false, false, false, false, false, false, false],
      'FX Units':    [false, false, false, false, false, false, false],
      'DCAs':        [false, false, false, false, false, false, false],
      'Mute Groups': [false, false, false, false, false, false, false]
    },
    presetSel: 0,
    presetBlocks: { pre: true, gate: true, peq: true, comp: true, sends: false },
    presets: [
      { id: 'P01', name: 'Kürsü & Konuşmacı (Net Vokal)', cat: 'Vokal & Konuşma', locked: true,  time: '23.11 10:25', note: '100 Hz Low-Cut, 280 Hz kutu rezonansı temizliği, 3.2 kHz artikülasyon ve yumuşak 3:1 kompresyon.', data: { lc: true, lcFreq: 100, gateOn: true, eqOn: true, compOn: true, ratio: 3.0, thr: -18 } },
      { id: 'P02', name: 'Kick Drum / Cajon Punch',       cat: 'Davul & Perküsyon', locked: true,  time: '23.11 10:25', note: '60 Hz alt vurgu, 350 Hz çamur temizliği ve hızlı gate.', data: { lc: true, lcFreq: 45, gateOn: true, eqOn: true, compOn: true, ratio: 4.0, thr: -16 } },
      { id: 'P03', name: 'Akustik Gitar & Bağlama',       cat: 'Gitar & Enstrüman', locked: false, time: '23.11 10:25', note: '95 Hz HPF, parlak tel tınısı ve dengeli dinamik kontrol.', data: { lc: true, lcFreq: 95, gateOn: false, eqOn: true, compOn: true, ratio: 2.8, thr: -20 } }
    ]
  };
}

function applySceneSnapshot(sc) {
  if (!sc || !sc.snap) return;
  S.scState.undoSnap = makeSnapshot();

  const rf = S.scState.rf;
  const br = NG.MixerBridge;
  const isSafe = (rowName, colIdx) => !!(rf[rowName] && rf[rowName][colIdx]);

  sc.snap.ch.forEach((srcCh, i) => {
    const dst = S.ch[i];
    if (!dst) return;
    const rowName = i < 8 ? 'Inputs 1–8' : (i < 16 ? 'Inputs 9–16' : 'Aux 17/18');

    if (!isSafe(rowName, 0)) { // Processing
      dst.gain = srcCh.gain; dst.trim = srcCh.trim; dst.v48 = srcCh.v48; dst.phase = srcCh.phase;
      dst.lc = srcCh.lc; dst.lcFreq = srcCh.lcFreq;
      dst.gate = JSON.parse(JSON.stringify(srcCh.gate));
      dst.comp = JSON.parse(JSON.stringify(srcCh.comp));
      dst.eq = JSON.parse(JSON.stringify(srcCh.eq));
      if (br) br.pushFullChannel(i, dst, { pre: true, gate: true, peq: true, comp: true });
    }
    if (!isSafe(rowName, 1)) {
      dst.mute = srcCh.mute; // Mute
      if (br) br.setStripMute('ch', i, dst.mute);
    }
    if (!isSafe(rowName, 2)) {
      dst.db = srcCh.db;     // Level
      if (br) br.setStripFader('ch', i, dst.db);
    }
    if (!isSafe(rowName, 4)) {
      dst.pan = srcCh.pan;   // Pan
      if (br) br.setPan(i, dst.pan);
    }
    if (!isSafe(rowName, 5)) {                      // Routing
      dst.src = srcCh.src;
      dst.sends = JSON.parse(JSON.stringify(srcCh.sends));
      dst.dca = [...srcCh.dca];
      dst.mg = [...srcCh.mg];
      if (br) {
        br.setInputSource(i, dst.src === 'USB B');
        br.setChMuteGroups(i, dst.mg);
        dst.sends.bus.forEach((s, k) => { br.setSendLevel(i, k + 1, s.db); br.setSendOn(i, k + 1, s.on); });
        dst.sends.fx.forEach((s, k) => { br.setSendLevel(i, 7 + k, s.db); br.setSendOn(i, 7 + k, s.on); });
      }
    }
    if (!isSafe(rowName, 6)) {                      // Name & Colour
      dst.name = srcCh.name;
      dst.color = srcCh.color;
      dst.icon = srcCh.icon;
      if (br) {
        br.setChannelName('ch', i, dst.name);
        br.setChannelColor('ch', i, dst.color);
      }
    }
  });

  if (!isSafe('Mixes / Aux', 2)) {
    G.busDb = [...sc.snap.g.busDb];
    if (br) G.busDb.forEach((db, k) => br.setStripFader('bus', k, db));
  }
  if (!isSafe('Mixes / Aux', 1)) {
    G.busMute = [...sc.snap.g.busMute];
    if (br) G.busMute.forEach((m, k) => br.setStripMute('bus', k, m));
  }
  if (!isSafe('FX Units', 2)) {
    G.fxDb = [...sc.snap.g.fxDb];
    if (br) G.fxDb.forEach((db, k) => br.setStripFader('fx', k, db));
  }
  if (!isSafe('FX Units', 1)) {
    G.fxMute = [...sc.snap.g.fxMute];
    if (br) G.fxMute.forEach((m, k) => br.setStripMute('fx', k, m));
  }

  if (NG.buildStrips) NG.buildStrips();
  if (NG.renderAll) NG.renderAll();
}

NG.renderScenes = function() {
  ensureScenesState();
  const root = $('#scenesScreen');
  if (!root) return;
  const st = S.scState;

  let bodyHtml = '';
  if (st.tab === 'scenes') bodyHtml = buildScenesMainHtml(st);
  else if (st.tab === 'filter') bodyHtml = buildRecallFilterHtml(st);
  else if (st.tab === 'presets') bodyHtml = buildPresetsHtml(st);
  else bodyHtml = buildShowStorageHtml(st);

  root.innerHTML = `
    <aside class="sc-left-rail">
      <div class="sc-rail-title">SCENES MENÜ</div>
      <button class="sc-nav-btn ${st.tab === 'scenes' ? 'on' : ''}" data-sctab="scenes">Scenes</button>
      <button class="sc-nav-btn ${st.tab === 'filter' ? 'on' : ''}" data-sctab="filter">Recall Filter</button>
      <button class="sc-nav-btn ${st.tab === 'presets' ? 'on' : ''}" data-sctab="presets">Channel Presets</button>
      <button class="sc-nav-btn ${st.tab === 'show' ? 'on' : ''}" data-sctab="show">Kayıt / Show</button>
      <div class="grow"></div>
      <button class="rb cyan o2" id="scBackProc">◀ PROC.<br>DÖN</button>
    </aside>
    <div class="sc-main">${bodyHtml}</div>
  `;

  wireScenesEvents(root, st);
};

function buildScenesMainHtml(st) {
  const q = st.search.toLowerCase();
  const filtered = st.list.map((item, idx) => ({ item, idx }))
    .filter(({ item }) => !q || item.name.toLowerCase().includes(q) || item.note.toLowerCase().includes(q) || item.id.includes(q));
  const curSc = st.list[st.selIdx] || st.list[0];

  return `
    <div class="sc-col-left">
      <div class="sc-top-bar">
        <button class="sc-tab-btn ${st.subTab === 'scenes' ? 'on' : ''}" data-scsub="scenes">🎬 SCENES</button>
        <button class="sc-tab-btn ${st.subTab === 'cue' ? 'on' : ''}" data-scsub="cue">🎭 CUE FLOW</button>
        <button class="sc-new-btn" id="scNewBtn">+ YENİ SAHNE</button>
      </div>
      <div class="sc-search-row">
        <input class="sc-search-in" id="scSearchIn" placeholder="Sahne adı veya not ara..." value="${st.search}">
      </div>
      <div class="sc-table-wrap">
        <table class="sc-table">
          <thead>
            <tr><th>NO</th><th>SAHNE ADI</th><th>DURUM</th><th>FADE</th><th>SAAT</th></tr>
          </thead>
          <tbody>
            ${filtered.map(({ item, idx }) => `
              <tr class="${idx === st.selIdx ? 'sel' : ''} ${idx === st.loadedIdx ? 'active-loaded' : ''}" data-scrow="${idx}">
                <td>${item.id}</td>
                <td>${item.name}</td>
                <td>${item.locked ? '🔒 Kilitli' : (idx === st.loadedIdx ? '● AKTİF' : 'Hazır')}</td>
                <td>${item.fade.toFixed(1)} s</td>
                <td>${item.time}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="sc-foot-bar">
        <button class="sc-step-btn" id="scPrevBtn">▲</button>
        <button class="sc-step-btn" id="scNextBtn">▼</button>
        <span>Son Yüklenen: <b style="color:var(--cy)">${st.loadedIdx >= 0 && st.list[st.loadedIdx] ? st.list[st.loadedIdx].id + ' · ' + st.list[st.loadedIdx].name : 'Henüz yüklenmedi'}</b></span>
      </div>
    </div>

    <div class="sc-col-right">
      <div class="sc-name-row">
        <div class="sc-num-badge">${curSc.id}</div>
        <input class="sc-name-in" id="scNameIn" value="${curSc.name}" ${curSc.locked ? 'readonly' : ''}>
      </div>

      <div class="sc-timing-row">
        <div class="sc-tbox">
          <span>Fade: <b>${curSc.fade.toFixed(1)}s</b></span>
          <div class="sc-tstep"><button data-scfade="-0.5">-</button><button data-scfade="0.5">+</button></div>
        </div>
        <div class="sc-tbox">
          <span>Follow: <b>${curSc.follow.toFixed(1)}s</b></span>
          <div class="sc-tstep"><button data-scfol="-0.5">-</button><button data-scfol="0.5">+</button></div>
        </div>
        <div class="sc-tbox">
          <span>MIDI: <b>${curSc.midi}</b></span>
          <div class="sc-tstep"><button id="scMidiBtn">↻</button></div>
        </div>
      </div>

      <div class="sc-go-row">
        <button class="sc-go-btn" id="scGoBtn">▶ GO (YÜKLE)</button>
        <button class="sc-undo-btn" id="scUndoBtn" ${st.undoSnap ? '' : 'disabled'}>↩ UNDO GO</button>
      </div>

      <div class="sc-crud-row">
        <button class="sc-cbtn" id="scStoreBtn">💾 STORE</button>
        <button class="sc-cbtn" id="scCopyBtn">📋 KOPYALA</button>
        <button class="sc-cbtn cyan" id="scLockBtn">${curSc.locked ? '🔓 UNLOCK' : '🔒 LOCK'}</button>
        <button class="sc-cbtn red" id="scDelBtn">🗑 SİL</button>
      </div>

      <textarea class="sc-note-area" id="scNoteIn" placeholder="Sahne notları...">${curSc.note}</textarea>
    </div>
  `;
}

function buildRecallFilterHtml(st) {
  return `
    <div class="rf-shell">
      <div class="rf-head">
        <b>RECALL FILTER MATRİSİ (KIRMIZI = SAHNE GERİ ÇAĞIRMASINDA KORUNUR / SAFE)</b>
        <div style="display:flex;gap:5px">
          <button class="sc-cbtn red" id="rfBlockAll" style="padding:0 10px">Block All</button>
          <button class="sc-cbtn" id="rfAllowAll" style="padding:0 10px">Allow All</button>
        </div>
      </div>
      <div class="sc-table-wrap">
        <table class="rf-table">
          <thead>
            <tr>
              <th>KANAL / GRUP</th>
              ${RF_COLS.map(c => `<th>${c}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${RF_ROWS.map(row => `
              <tr>
                <td><span class="rf-row-lbl">${row}</span></td>
                ${RF_COLS.map((_, cIdx) => {
                  const safe = st.rf[row][cIdx];
                  return `<td><button class="rf-dot ${safe ? 'safe' : ''}" data-rfrow="${row}" data-rfcol="${cIdx}"></button></td>`;
                }).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function buildPresetsHtml(st) {
  const p = st.presets[st.presetSel] || st.presets[0];
  const blkDefs = [
    ['pre', 'Preamp / HPF'],
    ['gate', 'Gate / Ducker'],
    ['peq', 'PEQ (EQ)'],
    ['comp', 'Compressor'],
    ['sends', 'Sends / Pan']
  ];

  return `
    <div class="sc-col-left">
      <div class="sc-top-bar">
        <b style="font-size:10.5px;color:var(--cy)">CHANNEL PRESET LIBRARY</b>
        <button class="sc-new-btn" id="cpSaveNew">+ KANAL PRESETİ KAYDET</button>
      </div>
      <div class="sc-table-wrap">
        <table class="sc-table">
          <thead>
            <tr><th>NO</th><th>PRESET ADI</th><th>KATEGORİ</th><th>TARİH</th></tr>
          </thead>
          <tbody>
            ${st.presets.map((item, idx) => `
              <tr class="${idx === st.presetSel ? 'sel' : ''}" data-cprow="${idx}">
                <td>${item.id}</td>
                <td>${item.locked ? '🔒 ' : ''}${item.name}</td>
                <td>${item.cat}</td>
                <td>${item.time}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="sc-col-right">
      <div class="sc-name-row">
        <div class="sc-num-badge">${p.id}</div>
        <input class="sc-name-in" value="${p.name}" readonly>
      </div>
      <div style="font-size:9.5px;font-weight:900;color:var(--gr)">HEDEF KANAL: ${chCode(S.sel)} · ${cur().name}</div>
      <div class="cp-blocks-row">
        ${blkDefs.map(([k, lbl]) => `
          <button class="cp-blk-btn ${st.presetBlocks[k] ? 'on' : ''}" data-cpblk="${k}">
            ${st.presetBlocks[k] ? '✓ ' : ''}${lbl}
          </button>
        `).join('')}
      </div>
      <div class="sc-go-row">
        <button class="sc-go-btn" id="cpApplyBtn">▶ KANALA UYGULA</button>
        <button class="sc-cbtn red" id="cpDelBtn" style="height:42px">🗑 PRESET SİL</button>
      </div>
      <textarea class="sc-note-area" readonly>${p.note}</textarea>
    </div>
  `;
}

function buildShowStorageHtml(st) {
  const hwSlot = st.hwSnapSlot || 1;
  const hwName = st.hwSnapName || 'Sahne_01';
  return `
    <div class="rf-shell">
      <div class="rf-head">
        <b>SHOW DOSYASI &amp; XR18 DAHİLİ SNAPSHOT (1–64)</b>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <button class="sc-go-btn" id="shSaveLocal" style="padding:0 16px">💾 TARAYICIYA KAYDET</button>
        <button class="sc-cbtn cyan" id="shExportJson" style="height:42px;padding:0 16px">⬇ JSON DIŞA AKTAR</button>
      </div>
      <div style="margin-top:10px;padding:10px;border:1px solid #1c2c3d;border-radius:8px;background:#0a121c;display:flex;flex-direction:column;gap:8px">
        <b style="font-size:10px;color:var(--cy);letter-spacing:.4px">XR18 DAHİLİ BELLEK SNAPSHOT (/-snap · 1–64)</b>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="sc-step-btn" id="hwSnapDec">−</button>
          <span style="font-family:var(--mono);font-size:12px;font-weight:900;min-width:68px;text-align:center;color:#fff">SLOT ${String(hwSlot).padStart(2, '0')}</span>
          <button class="sc-step-btn" id="hwSnapInc">+</button>
          <input class="sc-name-in" id="hwSnapName" value="${hwName}" maxlength="16" style="max-width:220px;height:34px" placeholder="Snapshot Adı">
          <button class="sc-go-btn" id="hwSnapLoad" style="height:34px;padding:0 14px">▶ MİKSERDEN YÜKLE</button>
          <button class="sc-cbtn cyan" id="hwSnapSave" style="height:34px;padding:0 14px">💾 MİKSERE KAYDET</button>
        </div>
      </div>
      <div style="font-size:10px;color:var(--mu);line-height:1.5;margin-top:6px">
        Toplam <b>${st.list.length} sahne</b> ve <b>${st.presets.length} kanal preseti</b> aktif bellekte tutuluyor. Dışa aktardığınız JSON dosyasını masaüstü Python uygulamasında doğrudan kullanabilirsiniz.
      </div>
    </div>
  `;
}

function wireScenesEvents(root, st) {
  $$('[data-sctab]', root).forEach(b => b.onclick = () => {
    st.tab = b.dataset.sctab;
    NG.renderScenes();
  });

  $('#scBackProc', root).onclick = () => NG.setScreen('processing');

  if (st.tab === 'scenes') {
    $$('[data-scsub]', root).forEach(b => b.onclick = () => {
      st.subTab = b.dataset.scsub;
      NG.renderScenes();
    });
    if ($('#scSearchIn', root)) {
      $('#scSearchIn', root).oninput = e => {
        st.search = e.target.value;
        NG.renderScenes();
      };
    }
    $$('[data-scrow]', root).forEach(tr => tr.onclick = () => {
      st.selIdx = +tr.dataset.scrow;
      NG.renderScenes();
    });
    $('#scPrevBtn', root).onclick = () => {
      st.selIdx = (st.selIdx - 1 + st.list.length) % st.list.length;
      NG.renderScenes();
    };
    $('#scNextBtn', root).onclick = () => {
      st.selIdx = (st.selIdx + 1) % st.list.length;
      NG.renderScenes();
    };
    $('#scNewBtn', root).onclick = () => {
      const num = String(st.list.length + 1).padStart(3, '0');
      st.list.push({
        id: num,
        name: 'Yeni Sahne ' + num,
        locked: false,
        fade: 1.5,
        follow: 0.0,
        midi: 'Off',
        time: nowTimeStr(),
        note: 'Mevcut mikser durumundan kaydedildi.',
        snap: makeSnapshot()
      });
      st.selIdx = st.list.length - 1;
      NG.renderScenes();
    };

    const curSc = st.list[st.selIdx];
    if (curSc) {
      $('#scNameIn', root).onchange = e => {
        if (!curSc.locked) curSc.name = e.target.value.trim() || curSc.name;
        NG.renderScenes();
      };
      $('#scNoteIn', root).onchange = e => { curSc.note = e.target.value; };
      $$('[data-scfade]', root).forEach(b => b.onclick = () => {
        curSc.fade = clamp(Math.round((curSc.fade + +b.dataset.scfade) * 10) / 10, 0, 10);
        NG.renderScenes();
      });
      $$('[data-scfol]', root).forEach(b => b.onclick = () => {
        curSc.follow = clamp(Math.round((curSc.follow + +b.dataset.scfol) * 10) / 10, 0, 30);
        NG.renderScenes();
      });
      $('#scMidiBtn', root).onclick = () => {
        const opts = ['Off', 'PC 01', 'PC 02', 'PC 03', 'PC 04'];
        curSc.midi = opts[(opts.indexOf(curSc.midi) + 1) % opts.length];
        NG.renderScenes();
      };
      $('#scGoBtn', root).onclick = () => {
        applySceneSnapshot(curSc);
        st.loadedIdx = st.selIdx;
        NG.renderScenes();
      };
      $('#scUndoBtn', root).onclick = () => {
        if (!st.undoSnap) return;
        S.ch = JSON.parse(JSON.stringify(st.undoSnap.ch));
        Object.assign(G, JSON.parse(JSON.stringify(st.undoSnap.g)));
        st.undoSnap = null;
        if (NG.MixerBridge) {
          S.ch.forEach((c, i) => {
            NG.MixerBridge.setStripFader('ch', i, c.db);
            NG.MixerBridge.setStripMute('ch', i, c.mute);
          });
          NG.MixerBridge.setLrDb(G.mdb);
          NG.MixerBridge.setLrMute(G.mmute);
        }
        if (NG.buildStrips) NG.buildStrips();
        if (NG.renderAll) NG.renderAll();
        NG.renderScenes();
      };
      $('#scStoreBtn', root).onclick = () => {
        if (curSc.locked) return;
        curSc.snap = makeSnapshot();
        curSc.time = nowTimeStr();
        NG.renderScenes();
      };
      $('#scCopyBtn', root).onclick = () => {
        const num = String(st.list.length + 1).padStart(3, '0');
        const clone = JSON.parse(JSON.stringify(curSc));
        clone.id = num;
        clone.name = curSc.name + ' (Kopya)';
        clone.locked = false;
        clone.time = nowTimeStr();
        st.list.push(clone);
        st.selIdx = st.list.length - 1;
        NG.renderScenes();
      };
      $('#scLockBtn', root).onclick = () => {
        curSc.locked = !curSc.locked;
        NG.renderScenes();
      };
      $('#scDelBtn', root).onclick = () => {
        if (curSc.locked || st.list.length <= 1) return;
        st.list.splice(st.selIdx, 1);
        st.selIdx = clamp(st.selIdx, 0, st.list.length - 1);
        NG.renderScenes();
      };
    }
  } else if (st.tab === 'filter') {
    $$('[data-rfrow]', root).forEach(b => b.onclick = () => {
      const r = b.dataset.rfrow, c = +b.dataset.rfcol;
      st.rf[r][c] = !st.rf[r][c];
      NG.renderScenes();
    });
    $('#rfBlockAll', root).onclick = () => {
      RF_ROWS.forEach(r => st.rf[r] = RF_COLS.map(() => true));
      NG.renderScenes();
    };
    $('#rfAllowAll', root).onclick = () => {
      RF_ROWS.forEach(r => st.rf[r] = RF_COLS.map(() => false));
      NG.renderScenes();
    };
  } else if (st.tab === 'presets') {
    $$('[data-cprow]', root).forEach(tr => tr.onclick = () => {
      st.presetSel = +tr.dataset.cprow;
      NG.renderScenes();
    });
    $$('[data-cpblk]', root).forEach(b => b.onclick = () => {
      const k = b.dataset.cpblk;
      st.presetBlocks[k] = !st.presetBlocks[k];
      NG.renderScenes();
    });
    $('#cpSaveNew', root).onclick = () => {
      const c = cur();
      const id = 'P' + String(st.presets.length + 1).padStart(2, '0');
      st.presets.push({
        id,
        name: c.name + ' Preseti',
        cat: 'Özel Kanal',
        locked: false,
        time: nowTimeStr(),
        note: `${chCode(S.sel)} kanalından kaydedildi.`,
        fullCh: JSON.parse(JSON.stringify(c))
      });
      st.presetSel = st.presets.length - 1;
      NG.renderScenes();
    };
    $('#cpApplyBtn', root).onclick = () => {
      const p = st.presets[st.presetSel];
      const c = cur();
      if (!p) return;
      if (p.fullCh) {
        if (st.presetBlocks.pre) { c.lc = p.fullCh.lc; c.lcFreq = p.fullCh.lcFreq; c.gain = p.fullCh.gain; }
        if (st.presetBlocks.gate) c.gate = JSON.parse(JSON.stringify(p.fullCh.gate));
        if (st.presetBlocks.peq) c.eq = JSON.parse(JSON.stringify(p.fullCh.eq));
        if (st.presetBlocks.comp) c.comp = JSON.parse(JSON.stringify(p.fullCh.comp));
      } else if (p.data) {
        if (st.presetBlocks.pre) { c.lc = p.data.lc; c.lcFreq = p.data.lcFreq; }
        if (st.presetBlocks.gate) c.gate.on = p.data.gateOn;
        if (st.presetBlocks.peq) c.eq.on = p.data.eqOn;
        if (st.presetBlocks.comp) { c.comp.on = p.data.compOn; c.comp.ratio = p.data.ratio; c.comp.thr = p.data.thr; }
      }
      if (NG.MixerBridge) NG.MixerBridge.pushFullChannel(S.sel, c, st.presetBlocks);
      if (NG.renderAll) NG.renderAll();
    };
    $('#cpDelBtn', root).onclick = () => {
      const p = st.presets[st.presetSel];
      if (!p || p.locked || st.presets.length <= 1) return;
      st.presets.splice(st.presetSel, 1);
      st.presetSel = clamp(st.presetSel, 0, st.presets.length - 1);
      NG.renderScenes();
    };
  } else {
    $('#shSaveLocal', root).onclick = () => {
      localStorage.setItem('ng_mix_show', JSON.stringify({ scenes: st.list, rf: st.rf, presets: st.presets }));
      $('#shSaveLocal', root).textContent = '✓ KAYDEDİLDİ';
    };
    $('#shExportJson', root).onclick = () => {
      const blob = new Blob([JSON.stringify({ scenes: st.list, rf: st.rf, presets: st.presets }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'nextgen_mix_show.json';
      a.click();
    };
    if ($('#hwSnapDec', root)) {
      $('#hwSnapDec', root).onclick = () => { st.hwSnapSlot = Math.max(1, (st.hwSnapSlot || 1) - 1); NG.renderScenes(); };
      $('#hwSnapInc', root).onclick = () => { st.hwSnapSlot = Math.min(64, (st.hwSnapSlot || 1) + 1); NG.renderScenes(); };
      $('#hwSnapName', root).onchange = e => { st.hwSnapName = e.target.value.trim() || 'Sahne'; };
      $('#hwSnapLoad', root).onclick = () => {
        const slot = st.hwSnapSlot || 1;
        if (NG.MixerBridge) {
          NG.MixerBridge.loadHardwareSnapshot(slot);
          setTimeout(() => NG.MixerBridge.requestFullSync(), 250);
        }
        $('#hwSnapLoad', root).textContent = `✓ SLOT ${slot} YÜKLENDİ`;
      };
      $('#hwSnapSave', root).onclick = () => {
        const slot = st.hwSnapSlot || 1;
        const name = ($('#hwSnapName', root).value || '').trim();
        st.hwSnapName = name;
        if (NG.MixerBridge) NG.MixerBridge.saveHardwareSnapshot(slot, name);
        $('#hwSnapSave', root).textContent = `✓ SLOT ${slot} KAYDEDİLDİ`;
      };
    }
  }
}
})();