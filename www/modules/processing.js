/* =========================================================
   NEXTGEN MIX · modules/processing.js
   Processing Ekranı, DSP Görünümleri ve Alt Fader Bankası
   ========================================================= */
(() => {
'use strict';
const NG = window.NG;
const { $, $$, clamp, NS, COLORS, INSERT_FX, BUS_NAMES, FX_NAMES, TAPS,
        mkCh, S, G, cur, chCode, getFaderMeta, resolve, getP, setP,
        hz, FMT, toT, fromT, dbToT, tToDb, topCss, dbTxt } = NG;

const app = $('#app');

function fit() {
  S.scale = 1;
  app.style.width = '100%';
  app.style.height = '100%';
  app.style.transform = 'none';
}
addEventListener('resize', () => { fit(); if (S.view === 'peq') layoutPeq(); });
fit();

/* ---------------- Alt Fader Bankası (Inputs, Mix, FX, MG, DCA, Custom 1-3) ---------------- */
function getLayerFaderIds() {
  if (S.layer === 'c1' || S.layer === 'c2' || S.layer === 'c3') {
    return S.custom[S.layer];
  }
  if (S.layer === 'mix') {
    // Seçili mikserin tüm ana çıkış fader'ları (XR18: Bus 1–6 + FX 1–4 + Main LR; ileride Matrix/Group eklenir)
    return ['bus:0', 'bus:1', 'bus:2', 'bus:3', 'bus:4', 'bus:5', 'fx:0', 'fx:1', 'fx:2', 'fx:3', 'main'];
  }
  if (S.layer === 'fx') {
    return ['fx:0', 'fx:1', 'fx:2', 'fx:3', 'main'];
  }
  if (S.layer === 'mg') {
    return ['mg:0', 'mg:1', 'mg:2', 'mg:3'];
  }
  if (S.layer === 'dca') {
    return ['dca:0', 'dca:1', 'dca:2', 'dca:3'];
  }
  return S.ch.map((_, i) => 'ch:' + i);
}

NG.buildStrips = function() {
  const box = $('#strips');
  box.innerHTML = '';
  const ids = getLayerFaderIds();

  if (ids.length === 0) {
    box.innerHTML = `<div class="bank-empty-msg" id="openRtEmpty">
      <b>${S.layer.toUpperCase()} KATMANI BOŞ</b>
      <span>Fader eklemek için buraya dokunun veya üstten Routing sekmesine geçin</span>
    </div>`;
    $('#openRtEmpty').onclick = () => {
      S.rt.layer = S.layer;
      S.rt.tab = 'custom';
      NG.setScreen('routing');
    };
    return;
  }

  ids.forEach(fid => {
    const meta = getFaderMeta(fid);
    if (!meta) return;

    const el = document.createElement('div');
    el.className = 'strip';
    el.dataset.fid = fid;
    if (meta.kind === 'ch') el.dataset.i = meta.chIdx;

    let ticks = '';
    [[10, '+10'], [5, ''], [0, ''], [-5, ''], [-10, ''], [-20, ''], [-40, '']].forEach(([d]) => {
      ticks += `<div class="tk${d === 0 ? ' z' : ''}" style="top:${topCss(dbToT(d))}">${d === 0 ? '<b>0dB</b>' : ''}</div>`;
    });

    el.innerHTML = `<button class="mute">MUTE</button><div class="sname"></div>
      <div class="fbody">
        <div class="lside"><span class="dcasq">DCA</span><span class="mgsq">MG</span></div>
        <div class="ftrack"><div class="groove"><div class="fill"></div></div>${ticks}<div class="cap"><i></i></div></div>
        <div class="side"><div class="gr"><u></u></div><div class="gsq">G<s></s></div><div class="chid">${meta.code}</div></div>
      </div>
      <div class="dbv"></div><button class="pafl">PAFL</button>`;
    box.appendChild(el);

    const tr = $('.ftrack', el);
    bindFader(tr, () => meta.getDb(), v => {
      meta.setDb(v);
      renderStrips();
      if (meta.kind !== 'ch') renderMaster();
      else if (G.mTarget !== 'main') renderSends();
    }, () => {
      if (meta.kind === 'ch') { S.sel = meta.chIdx; NG.renderAll(); }
    });

    $('.mute', el).onclick = e => {
      e.stopPropagation();
      meta.toggleMute();
      renderStrips();
      if (meta.kind !== 'ch') renderMaster();
      else if (G.mTarget !== 'main') renderSends();
    };
    $('.pafl', el).onclick = e => {
      e.stopPropagation();
      meta.togglePafl();
      renderStrips();
    };
    el.addEventListener('click', e => {
      if (box.dataset.dragged === '1' || e.target.closest('.ftrack,.mute,.pafl')) return;
      if (meta.kind === 'ch') {
        S.sel = meta.chIdx;
        NG.renderAll();
      } else if (meta.kind === 'main') {
        G.mTarget = 'main';
        renderMaster();
      } else {
        G.mTarget = meta.id.replace(':', '');
        renderMaster();
      }
    });
  });
  renderStrips();
};

function bindFader(track, getDb, setDb, onDown) {
  let drag = false;
  const upd = e => {
    const r = track.getBoundingClientRect(), s = S.scale, Hh = r.height / s, y = (e.clientY - r.top) / s;
    const t = clamp((y - 14) / (Hh - 28), 0, 1);
    let db = tToDb(t); if (Math.abs(db) < 0.9) db = 0; if (db < -80) db = -100;
    setDb(Math.round(db * 10) / 10);
  };
  track.addEventListener('pointerdown', e => { drag = true; track.setPointerCapture(e.pointerId); onDown && onDown(); upd(e); });
  track.addEventListener('pointermove', e => { if (drag) upd(e); });
  const end = () => { drag = false; };
  track.addEventListener('pointerup', end); track.addEventListener('pointercancel', end);
}

function buildStatic() {
  [[10, '+10'], [5, '+5'], [0, '0dB'], [-5, '-5'], [-10, '-10'], [-20, '-20'], [-40, '-40'], [-100, '-∞']].forEach(([d, l]) => {
    const s = document.createElement('span'); s.textContent = l; if (d === 0) s.className = 'z'; s.style.top = topCss(dbToT(d)); $('#mScale').appendChild(s);
  });
  const g = $('#mGrid');
  ['FX 1', 'FX 2', 'FX 3', 'FX 4', 'BUS 1', 'BUS 2', 'BUS 3', 'BUS 4', 'BUS 5', 'BUS 6'].forEach((n, idx) => {
    const b = document.createElement('button');
    b.textContent = n;
    const isFx = idx < 4;
    b.className = isFx ? 'fxb' : 'busb';
    b.dataset.mt = isFx ? ('fx' + idx) : ('bus' + (idx - 4));
    b.onclick = () => {
      const mt = b.dataset.mt;
      if (G.mTarget === mt) {
        // Aynı BUS/FX butonuna tekrar basınca MAIN LR'ye dön
        G.mTarget = 'main';
        G.sendsFdr = false;
      } else {
        G.mTarget = mt;
        G.lastSendTarget = mt;
        G.sendsFdr = true;
      }
      renderMaster();
      renderStrips();
    };
    g.appendChild(b);
  });
  $('#mainSel').onclick = () => {
    G.mTarget = 'main';
    G.sendsFdr = false;
    renderMaster();
    renderStrips();
  };

  const getCurMasterDb = () => {
    if (G.mTarget === 'main') return G.mdb;
    if (G.mTarget.startsWith('fx')) return G.fxDb[+G.mTarget.slice(2)];
    return G.busDb[+G.mTarget.slice(3)];
  };
  const setCurMasterDb = v => {
    const br = NG.MixerBridge;
    if (G.mTarget === 'main') {
      G.mdb = v;
      if (br) br.setStripFader('main', 0, v);
    } else if (G.mTarget.startsWith('fx')) {
      const k = +G.mTarget.slice(2);
      G.fxDb[k] = v;
      if (br) br.setStripFader('fx', k, v);
    } else {
      const k = +G.mTarget.slice(3);
      G.busDb[k] = v;
      if (br) br.setStripFader('bus', k, v);
    }
  };

  bindFader($('#mTrack'), getCurMasterDb, v => { setCurMasterDb(v); renderMaster(); renderStrips(); });
  $('#mMute').onclick = () => {
    const br = NG.MixerBridge;
    if (G.mTarget === 'main') {
      G.mmute = !G.mmute;
      if (br) br.setStripMute('main', 0, G.mmute);
    } else if (G.mTarget.startsWith('fx')) {
      const k = +G.mTarget.slice(2);
      G.fxMute[k] = !G.fxMute[k];
      if (br) br.setStripMute('fx', k, G.fxMute[k]);
    } else {
      const k = +G.mTarget.slice(3);
      G.busMute[k] = !G.busMute[k];
      if (br) br.setStripMute('bus', k, G.busMute[k]);
    }
    renderMaster(); renderStrips();
  };
  $('#sendsFdr').onclick = () => {
    if (G.mTarget === 'main') {
      G.mTarget = G.lastSendTarget || 'bus0';
      G.sendsFdr = true;
    } else {
      G.mTarget = 'main';
      G.sendsFdr = false;
    }
    renderMaster();
    renderStrips();
  };

  const syncChMg = () => { if (NG.MixerBridge) NG.MixerBridge.setChMuteGroups(S.sel, cur().mg); };

  const dca = $('#dcaCircs'); for (let k = 0; k < 4; k++) { const b = document.createElement('button'); b.className = 'circ dca'; b.textContent = k + 1; b.onclick = e => { e.stopPropagation(); cur().dca[k] ^= 1; NG.renderAll(); }; dca.appendChild(b); }
  const mg = $('#mgSqs'); for (let k = 0; k < 4; k++) { const b = document.createElement('button'); b.className = 'sqb'; b.textContent = k + 1; b.onclick = e => { e.stopPropagation(); cur().mg[k] ^= 1; syncChMg(); NG.renderAll(); }; mg.appendChild(b); }
  const cl = $('#clAssign');
  if (cl) {
    ['c1', 'c2', 'c3'].forEach((ck, k) => {
      const b = document.createElement('button');
      b.className = 'sqb cl';
      b.textContent = 'C' + (k + 1);
      b.title = `Custom ${k + 1} katmanına ekle/çıkar`;
      b.onclick = e => {
        e.stopPropagation();
        const fid = 'ch:' + S.sel;
        const arr = S.custom[ck];
        const pos = arr.indexOf(fid);
        if (pos !== -1) arr.splice(pos, 1);
        else arr.push(fid);
        if (S.layer === ck) NG.buildStrips();
        NG.renderAll();
      };
      cl.appendChild(b);
    });
  }
  const bb = $('#busBars');
  for (let k = 0; k < 10; k++) {
    const isBus = k < 6;
    const sendIdx = isBus ? k : (k - 6);
    const sendNum = k + 1;
    const r = document.createElement('div');
    r.className = 'bb';
    r.innerHTML = `<span title="Send ON/MUTE">${isBus ? 'B' + (k + 1) : 'F' + (k - 5)}</span><i><u></u><b class="bb-thumb"></b></i><em></em>`;
    const getSd = () => isBus ? cur().sends.bus[sendIdx] : cur().sends.fx[sendIdx];
    $('span', r).onclick = e => {
      e.stopPropagation();
      const s = getSd();
      s.on = !s.on;
      if (NG.MixerBridge) NG.MixerBridge.setSendOn(S.sel, sendNum, s.on);
      NG.renderAll();
    };
    const bar = $('i', r);
    let bdr = false;
    const updBar = e => {
      const rect = bar.getBoundingClientRect();
      const t = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      let db = -60 + t * 70;
      if (db < -57) db = -100;
      const rounded = Math.round(db * 2) / 2;
      const s = getSd();
      s.db = rounded;
      s.on = rounded > -99;
      if (NG.MixerBridge) {
        NG.MixerBridge.setSendLevel(S.sel, sendNum, rounded);
        NG.MixerBridge.setSendOn(S.sel, sendNum, s.on);
      }
      NG.renderAll();
    };
    bar.addEventListener('pointerdown', e => { e.stopPropagation(); bdr = true; bar.setPointerCapture(e.pointerId); updBar(e); });
    bar.addEventListener('pointermove', e => { if (bdr) updBar(e); });
    const endBar = () => { bdr = false; };
    bar.addEventListener('pointerup', endBar);
    bar.addEventListener('pointercancel', endBar);
    bb.appendChild(r);
  }

  const pm = $('#preMeter'); for (let k = 0; k < 18; k++) pm.appendChild(document.createElement('i'));

  // İkon seçici popup (klasik ses mikseri ikonları)
  const MIXER_ICONS = ['', '🎤', '🎙️', '🎸', '🎹', '🥁', '🎻', '🎷', '🎺', '🎧', '💻', '📺', '🔌', '🔊', '🎶', '✨'];
  const ipop = $('#iconPop');
  if (ipop) {
    ipop.innerHTML = '';
    MIXER_ICONS.forEach(ic => {
      const b = document.createElement('button');
      b.className = 'icon-opt' + (ic === '' ? ' none' : '');
      b.textContent = ic || 'YOK';
      b.dataset.ic = ic;
      b.onclick = e => {
        e.stopPropagation();
        cur().icon = ic;
        ipop.classList.add('hidden');
        NG.renderAll();
      };
      ipop.appendChild(b);
    });
    const pickBtn = $('#btnIconPick');
    if (pickBtn) {
      pickBtn.onclick = e => {
        e.stopPropagation();
        ipop.classList.toggle('hidden');
      };
    }
    document.addEventListener('click', e => {
      if (!e.target.closest('#iconPop,#btnIconPick')) ipop.classList.add('hidden');
    });
  }

  const sw = $('#swatches');
  const none = document.createElement('button'); none.className = 'sw none'; none.textContent = 'NÖTR'; none.onclick = () => { cur().color = null; if (NG.MixerBridge) NG.MixerBridge.setChannelColor('ch', S.sel, null); NG.renderAll(); }; sw.appendChild(none);
  COLORS.forEach(c => { const b = document.createElement('button'); b.className = 'sw'; b.style.background = c; b.dataset.c = c; b.onclick = () => { cur().color = c; if (NG.MixerBridge) NG.MixerBridge.setChannelColor('ch', S.sel, c); NG.renderAll(); }; sw.appendChild(b); });
  for (let k = 0; k < 4; k++) {
    const a = document.createElement('button'); a.className = 'circ dca'; a.textContent = String(k + 1); a.onclick = () => { cur().dca[k] ^= 1; NG.renderAll(); }; $('#dcaAssign').appendChild(a);
    const m = document.createElement('button'); m.className = 'sqb'; m.textContent = String(k + 1); m.onclick = () => { cur().mg[k] ^= 1; syncChMg(); NG.renderAll(); }; $('#mgAssign').appendChild(m);
  }
  const preCl = $('#preClAssign');
  if (preCl) {
    ['c1', 'c2', 'c3'].forEach((ck, k) => {
      const b = document.createElement('button');
      b.className = 'sqb cl';
      b.textContent = 'C' + (k + 1);
      b.onclick = () => {
        const fid = 'ch:' + S.sel;
        const arr = S.custom[ck];
        const pos = arr.indexOf(fid);
        if (pos !== -1) arr.splice(pos, 1);
        else arr.push(fid);
        if (S.layer === ck) NG.buildStrips();
        NG.renderAll();
      };
      preCl.appendChild(b);
    });
  }
  $('#nameSave').onclick = () => { const v = $('#nameIn').value.trim().toUpperCase().slice(0, 8); if (v) { cur().name = v; if (NG.MixerBridge) NG.MixerBridge.setChannelName('ch', S.sel, v); } NG.renderAll(); };
  $('#insSlots').innerHTML = ''; INSERT_FX.forEach((n, k) => { const b = document.createElement('button'); b.className = 'chipb'; b.innerHTML = `FX ${k + 1}<small>${n}</small>`; b.onclick = () => { cur().insSlot = k; cur().insOn = true; if (NG.MixerBridge) NG.MixerBridge.setChannelInsert(S.sel, true, k); NG.renderAll(); }; b.dataset.slot = k; $('#insSlots').appendChild(b); });
  $('#insClear').onclick = () => { cur().insSlot = -1; cur().insOn = false; if (NG.MixerBridge) NG.MixerBridge.setChannelInsert(S.sel, false, -1); NG.renderAll(); };

  const maBtn = $('#mainAssign');
  if (maBtn) maBtn.onclick = e => {
    e.stopPropagation();
    cur().lrAssign = cur().lrAssign === false ? true : false;
    if (NG.MixerBridge) NG.MixerBridge.setMainAssign(S.sel, cur().lrAssign);
    NG.renderAll();
  };

  [['EXP2', 'EXP 2:1'], ['EXP3', 'EXP 3:1'], ['EXP4', 'EXP 4:1'], ['GATE', 'GATE'], ['DUCK', 'DUCKER']].forEach(([v, l]) => {
    const b = document.createElement('button'); b.textContent = l; b.dataset.m = v; b.onclick = () => { cur().gate.mode = v; if (NG.MixerBridge) NG.MixerBridge.setGate(S.sel, { mode: v }, true); NG.renderAll(); }; $('#gateModes').appendChild(b);
  });

  const br = $('#busRows'), fr = $('#fxRows');
  for (let k = 0; k < 6; k++) br.appendChild(sendRow('bus', k));
  for (let k = 0; k < 4; k++) fr.appendChild(sendRow('fx', k));
  const sofInSends = $('#v-sends .b2 .btn.cyan');
  if (sofInSends) sofInSends.onclick = () => {
    if (G.mTarget === 'main') {
      G.mTarget = G.lastSendTarget || 'bus0';
      G.sendsFdr = true;
    } else {
      G.mTarget = 'main';
      G.sendsFdr = false;
    }
    renderMaster();
    renderStrips();
  };

  buildPeq();
  buildGateComp();
  initDropdownsAndCompPages();
  NG.wireRouting();
}

function sendRow(kind, k) {
  const r = document.createElement('div'); r.className = 'srow' + (kind === 'fx' ? ' fxr' : (k >= 4 ? ' amb' : ''));
  const nm = kind === 'bus' ? `BUS ${k + 1}<small>${BUS_NAMES[k]}</small>` : `FX ${k + 1} · ${FX_NAMES[k][0]}<small>${FX_NAMES[k][1]}</small>`;
  const sendNum = kind === 'bus' ? (k + 1) : (7 + k);
  r.innerHTML = `<div class="nm">${nm}</div><button class="tp">TAP</button><button class="sel"></button><div class="lv"><u></u><span></span></div><button class="on">ON</button>`;
  const sd = () => cur().sends[kind][k];
  const cycleTap = () => {
    const s = sd();
    if (kind === 'bus') s.tap = TAPS[(TAPS.indexOf(s.tap) + 1) % TAPS.length];
    else s.tap = s.tap === 'POST' ? 'PRE' : 'POST';
    if (NG.MixerBridge) NG.MixerBridge.setSendTap(S.sel, sendNum, s.tap);
    renderSends();
  };
  $('.tp', r).onclick = cycleTap;
  $('.sel', r).onclick = cycleTap;
  $('.on', r).onclick = () => {
    sd().on = !sd().on;
    if (NG.MixerBridge) NG.MixerBridge.setSendOn(S.sel, sendNum, sd().on);
    NG.renderAll();
  };
  const lv = $('.lv', r); let dr = false;
  const up = e => {
    const b = lv.getBoundingClientRect(), t = clamp((e.clientX - b.left) / b.width, 0, 1);
    let db = -60 + t * 70; if (db < -57) db = -100;
    sd().db = Math.round(db * 2) / 2;
    if (NG.MixerBridge) NG.MixerBridge.setSendLevel(S.sel, sendNum, sd().db);
    NG.renderAll();
  };
  lv.addEventListener('pointerdown', e => { dr = true; lv.setPointerCapture(e.pointerId); up(e); });
  lv.addEventListener('pointermove', e => { if (dr) up(e); });
  lv.addEventListener('pointerup', () => dr = false);
  return r;
}

function getKeySourceLabel(code) {
  if (!code || code === 'SELF') return 'SELF';
  const chM = String(code).match(/^CH(\d{2})$/);
  if (chM) {
    const idx = +chM[1] - 1;
    const ch = S.ch[idx];
    return ch ? `${code} · ${ch.name}` : code;
  }
  const busM = String(code).match(/^(?:BUS|MIX)(\d+)$/);
  if (busM) {
    const bi = +busM[1] - 1;
    return `BUS ${bi + 1}${BUS_NAMES[bi] ? ' · ' + BUS_NAMES[bi] : ''}`;
  }
  return code;
}

function populateKeySourceMenu(menu, curVal) {
  if (!menu) return;
  const items = [{ v: 'SELF', lbl: 'SELF · (Kendi Kanalı)' }];
  for (let i = 0; i < 16; i++) {
    const code = 'CH' + String(i + 1).padStart(2, '0');
    items.push({ v: code, lbl: `${code} · ${S.ch[i].name}` });
  }
  for (let b = 0; b < 6; b++) {
    const code = 'BUS' + (b + 1);
    items.push({ v: code, lbl: `BUS ${b + 1} · ${BUS_NAMES[b] || ''}` });
  }
  const normCur = String(curVal || 'SELF').replace(/^MIX(\d+)$/, 'BUS$1');
  menu.innerHTML = items.map(it => `<button data-v="${it.v}" class="${it.v === normCur ? 'sel' : ''}">${it.lbl}</button>`).join('');
}

function initDropdownsAndCompPages() {
  const ddData = {
    scType:  { path: 'comp.scType',  lbl: '#scTypeLbl', items: ['HPF', 'LPF', 'BPF', 'PEAK'] },
    scKey:   { path: 'comp.key',     lbl: '#scKeyLbl',  dynamicKey: true },
    gateFlt: { path: 'gate.fltType', lbl: '#gFlt',      items: ['HPF', 'LPF', 'BPF', 'PEAK'] },
    gateKey: { path: 'gate.keySrc',  lbl: '#gKey',      dynamicKey: true }
  };
  Object.entries(ddData).forEach(([k, cfg]) => {
    const menu = document.getElementById('dd-' + k);
    if (!menu) return;
    if (cfg.dynamicKey) {
      populateKeySourceMenu(menu, getP(cfg.path));
    } else {
      menu.innerHTML = cfg.items.map(v => `<button data-v="${v}">${v}</button>`).join('');
    }
    menu.addEventListener('click', e => {
      const btn = e.target.closest('button'); if (!btn) return;
      const val = btn.dataset.v; setP(cfg.path, val);
      if (NG.MixerBridge) NG.MixerBridge.syncControlPath(S.sel, cfg.path, val);
      document.querySelector(cfg.lbl).textContent = (cfg.dynamicKey ? getKeySourceLabel(val) : val) + ' ▾';
      menu.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.v === val));
      menu.classList.remove('open'); NG.renderAll();
    });
  });
  document.addEventListener('click', e => {
    const trigger = e.target.closest('.dd-btn');
    document.querySelectorAll('.dd-menu').forEach(m => {
      if (trigger && m.id === 'dd-' + trigger.dataset.dd) {
        const opening = !m.classList.contains('open');
        if (opening && (trigger.dataset.dd === 'gateKey' || trigger.dataset.dd === 'scKey')) {
          const path = trigger.dataset.dd === 'gateKey' ? 'gate.keySrc' : 'comp.key';
          populateKeySourceMenu(m, getP(path));
        }
        m.classList.toggle('open');
      } else {
        m.classList.remove('open');
      }
    });
  });
  const compPrev = $('#compPrev'), compNext = $('#compNext');
  if (compPrev && compNext) {
    const setCompPage = idx => {
      S.page.comp = (idx + 2) % 2;
      $$('.cpage').forEach(p => p.classList.toggle('on', +p.dataset.cpage === S.page.comp));
      const lbl = $('#compPageLbl'); if (lbl) lbl.textContent = (S.page.comp + 1) + ' / 2';
    };
    compPrev.onclick = () => setCompPage(S.page.comp - 1);
    compNext.onclick = () => setCompPage(S.page.comp + 1);
  }
}

function wireControls() {
  $$('[data-ctl]').forEach(el => {
    let dr = false;
    const up = e => {
      const targetRectEl = $('.bar', el) || el;
      const b = targetRectEl.getBoundingClientRect(), t = clamp((e.clientX - b.left) / b.width, 0, 1);
      const mn = +el.dataset.min, mx = +el.dataset.max, log = el.dataset.log === '1';
      let v = fromT(t, mn, mx, log); const st = parseFloat(el.dataset.step);
      v = st ? Math.round(v / st) * st : (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
      if (el.dataset.ctl === 'pan' && Math.abs(v) <= 3) v = 0;
      const val = clamp(v, mn, mx);
      setP(el.dataset.ctl, val);
      if (NG.MixerBridge) NG.MixerBridge.syncControlPath(S.sel, el.dataset.ctl, val);
      NG.renderAll();
    };
    el.addEventListener('pointerdown', e => { if (el.classList.contains('pantrack')) e.stopPropagation(); dr = true; el.classList.add('drag'); el.setPointerCapture(e.pointerId); up(e); });
    if (el.dataset.ctl === 'pan') {
      el.addEventListener('dblclick', e => {
        e.stopPropagation();
        setP('pan', 0);
        if (NG.MixerBridge) NG.MixerBridge.syncControlPath(S.sel, 'pan', 0);
        NG.renderAll();
      });
    }
    el.addEventListener('pointermove', e => { if (dr) up(e); });
    const end = () => { dr = false; el.classList.remove('drag'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  });
  // CH VIEW dikey mini kontrolleri (Preamp Gain, Gate THR, Low Cut Freq, Comp THR)
  $$('[data-vctl]').forEach(el => {
    let dr = false;
    const up = e => {
      const b = el.getBoundingClientRect();
      const t = clamp(1 - (e.clientY - b.top) / b.height, 0, 1);
      const mn = +el.dataset.min, mx = +el.dataset.max, log = el.dataset.log === '1';
      let v = fromT(t, mn, mx, log);
      const st = parseFloat(el.dataset.step);
      v = st ? Math.round(v / st) * st : (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
      const val = clamp(v, mn, mx);
      setP(el.dataset.vctl, val);
      if (NG.MixerBridge) NG.MixerBridge.syncControlPath(S.sel, el.dataset.vctl, val);
      NG.renderAll();
    };
    el.addEventListener('pointerdown', e => { e.stopPropagation(); dr = true; el.classList.add('drag'); el.setPointerCapture(e.pointerId); up(e); });
    el.addEventListener('pointermove', e => { if (dr) up(e); });
    const end = () => { dr = false; el.classList.remove('drag'); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  });
  document.addEventListener('click', e => {
    const tg = e.target.closest('[data-tog]');
    if (tg) {
      e.stopPropagation();
      const p = tg.dataset.tog;
      const nv = !getP(p);
      setP(p, nv);
      if (NG.MixerBridge) NG.MixerBridge.syncControlPath(S.sel, p, nv);
      NG.renderAll();
      return;
    }
    const op = e.target.closest('[data-opt]');
    if (op) {
      e.stopPropagation(); const p = op.dataset.opt, v = op.dataset.val;
      let nextVal = v;
      if (p === 'comp.scOn') { nextVal = getP(p) ? 0 : 1; setP(p, nextVal); }
      else if (op.classList.contains('two')) {
        const cu = getP(p);
        nextVal = p === 'comp.knee' ? (cu === 'HARD' ? 'SOFT' : 'HARD') : (cu === 'COMP' ? 'LIMITER' : 'COMP');
        setP(p, nextVal);
      }
      else if (p === 'amix') { nextVal = getP(p) === v ? '' : v; setP(p, nextVal); }
      else if (p === 'src' && S.sel >= 16 && v === 'USB B') {
        S.ch[16].src = 'USB B';
        S.ch[17].src = 'USB B';
        nextVal = 'USB B';
      }
      else { setP(p, v); }
      if (NG.MixerBridge) NG.MixerBridge.syncControlPath(S.sel, p, nextVal);
      NG.renderAll();
    }
    const go = e.target.closest('[data-go]'); if (go && !e.target.closest('button,.panbox,.pantrack,.vctl,.bb')) setView(go.dataset.go);
  });
  const preTog = $('#prePageToggle');
  if (preTog) preTog.onclick = () => {
    S.page.preamp = S.page.preamp === 0 ? 1 : 0;
    renderPages();
  };
  $$('[data-pgnav]').forEach(b => b.onclick = () => {
    if (S.view !== 'preamp') return; S.page.preamp = clamp(S.page.preamp + +b.dataset.pgnav, 0, 1); renderPages();
  });
}

function renderStrips() {
  $$('#strips .strip').forEach(el => {
    const fid = el.dataset.fid;
    const meta = getFaderMeta(fid);
    if (!meta) return;

    const db = meta.getDb();
    const isSofCh = (meta.kind === 'ch' && G.mTarget && G.mTarget !== 'main');
    const isSofFx = isSofCh && G.mTarget.startsWith('fx');
    const isSofBus = isSofCh && G.mTarget.startsWith('bus');

    let mgMuted = false;
    if (meta.kind === 'ch' && !isSofCh) {
      const chObj = S.ch[meta.chIdx];
      mgMuted = !!(chObj && chObj.mg && G.mgMute && chObj.mg.some((on, k) => on && G.mgMute[k]));
    }
    const mt = meta.getMute() || mgMuted || S.safeMute;
    const isSel = meta.kind === 'ch' ? (meta.chIdx === S.sel) : (G.mTarget === fid.replace(':', ''));
    const stripCol = isSofFx ? '#c97aff' : (isSofBus ? '#ff9f1c' : meta.color);

    el.classList.toggle('sel', isSel);
    el.classList.toggle('m', mt);
    el.classList.toggle('sof-fx', isSofFx);
    el.classList.toggle('sof-bus', isSofBus);
    el.style.setProperty('--sc', stripCol);

    const cap = $('.cap', el);
    cap.style.top = topCss(dbToT(db));
    cap.style.setProperty('--cc', mt ? '#ff3b47' : stripCol);

    $('.mute', el).classList.toggle('on', mt);
    $('.mute', el).textContent = isSofCh ? (mt ? 'OFF' : 'SEND') : 'MUTE';
    $('.pafl', el).classList.toggle('on', meta.getPafl());
    $('.sname', el).innerHTML = `${meta.icon ? meta.icon + ' ' : ''}${meta.name}`;
    $('.dbv', el).textContent = dbTxt(db);
    $('.dbv', el).style.color = isSofCh ? '' : (isSel ? 'var(--cy)' : (mt ? '' : '#fff'));

    if (meta.kind === 'ch') {
      const c = S.ch[meta.chIdx];
      $('.gsq', el)?.classList.toggle('on', c.gate.on);
      $('.dcasq', el)?.classList.toggle('on', c.dca.some(Boolean));
      $('.mgsq', el)?.classList.toggle('on', c.mg.some(Boolean));
    } else {
      $('.gsq', el).style.visibility = 'hidden';
      $('.gr', el).style.visibility = 'hidden';
    }
  });
}

function renderMaster() {
  const mt = G.mTarget;
  const isMain = mt === 'main', isFx = mt.startsWith('fx');
  const idx = isMain ? 0 : +mt.slice(isFx ? 2 : 3);
  const db = isMain ? G.mdb : (isFx ? G.fxDb[idx] : G.busDb[idx]);
  const muted = isMain ? G.mmute : (isFx ? G.fxMute[idx] : G.busMute[idx]);
  const type = isMain ? 'main' : (isFx ? 'fx' : 'bus');
  const col = isMain ? '#1ec8ff' : (isFx ? '#c97aff' : '#ff9f1c');
  const label = isMain ? 'MAIN LR' : (isFx ? `FX ${idx + 1}` : `BUS ${idx + 1}`);

  $('#master').dataset.mtype = type;
  $('#mainSel').classList.toggle('on', isMain);
  $$('#mGrid button').forEach(b => b.classList.toggle('on', b.dataset.mt === mt));

  $('#mfBadge').textContent = isMain ? 'MAIN LR · STEREO' : `${label} · MONO`;
  $('#mfVlab').textContent = label;
  $('#mCap').style.top = topCss(dbToT(db));
  $('#mCap').style.setProperty('--cc', muted ? '#ff3b47' : col);
  $('#mRead').textContent = dbTxt(db) + (isMain ? ' · LR' : ` · ${label}`);
  $('#mMute').classList.toggle('on', muted);
  const sofBtn = $('#sendsFdr');
  if (sofBtn) {
    const active = !isMain;
    G.sendsFdr = active;
    sofBtn.classList.toggle('on', active);
    sofBtn.classList.toggle('sof-fx-btn', isFx);
    sofBtn.classList.toggle('sof-bus-btn', !isMain && !isFx);
    sofBtn.textContent = isMain ? 'SENDS ON FADER' : `SOF · ${label}`;
  }
}

NG.renderControls = function() {
  const c = cur();
  $$('[data-bind]').forEach(el => { const p = el.dataset.bind, v = getP(p); el.textContent = FMT[el.dataset.fmt](v, p); });
  $$('[data-ctl]').forEach(el => {
    const p = el.dataset.ctl, v = getP(p), t = clamp(toT(v, +el.dataset.min, +el.dataset.max, el.dataset.log === '1'), 0, 1);
    const val = $('.val', el); if (val) val.textContent = FMT[el.dataset.fmt](v, p);
    const u = $('.bar u', el);
    const th = $('.hsl-thumb', el);
    if (el.classList.contains('pan-hsl')) {
      if (u) {
        if (Math.round(v) === 0) { u.style.left = '50%'; u.style.width = '0%'; }
        else if (v < 0) { const w = Math.abs(v) / 2; u.style.left = (50 - w) + '%'; u.style.width = w + '%'; }
        else { const w = v / 2; u.style.left = '50%'; u.style.width = w + '%'; }
      }
      if (th) th.style.left = clamp(t * 100, 3, 97) + '%';
    } else {
      if (u) u.style.width = (t * 100) + '%';
      if (th) th.style.left = clamp(t * 100, 3, 97) + '%';
    }
    const nd = $('#panNeedle');
    if (el.classList.contains('pantrack') && nd) {
      nd.style.left = clamp(t * 100, 4, 96) + '%';
      const pf = $('#panFill');
      if (pf) {
        if (Math.round(v) === 0) {
          pf.style.left = '50%';
          pf.style.width = '0%';
        } else if (v < 0) {
          const w = Math.abs(v) / 2;
          pf.style.left = (50 - w) + '%';
          pf.style.width = w + '%';
        } else {
          const w = v / 2;
          pf.style.left = '50%';
          pf.style.width = w + '%';
        }
      }
    }
  });
  $$('[data-tog]').forEach(el => {
    const p = el.dataset.tog, on = !!getP(p); el.classList.toggle('on', on);
    if (el.dataset.on) { const tgt = el.querySelector('span,b') || el; tgt.innerHTML = on ? el.dataset.on : el.dataset.off; }
  });
  $$('[data-opt]').forEach(el => {
    const p = el.dataset.opt, v = el.dataset.val;
    if (p === 'src' && S.sel >= 16) {
      el.textContent = v === 'LOCAL XLR' ? 'RCA (LALE)' : 'USB 17/18 ST';
    } else if (p === 'src') {
      el.textContent = v === 'LOCAL XLR' ? 'LOCAL XLR' : 'USB B';
    }
    const curVal = getP(p);
    let on = String(v) === String(curVal);
    if (el.classList.contains('two')) {
      on = true;
      const activeLbl = String(curVal || v);
      const other = p === 'comp.knee'
        ? (activeLbl === 'HARD' ? 'SOFT KNEE' : 'HARD KNEE')
        : (activeLbl === 'COMP' ? 'LIMITER' : 'COMP');
      el.innerHTML = `<small>${p === 'comp.knee' ? 'KNEE' : 'TYPE'}</small><b>${activeLbl}</b><em>${other}</em>`;
    }
    el.classList.toggle('on', on);
  });

  $('#chTitle').textContent = `${c.icon ? c.icon + ' ' : ''}${chCode(S.sel)} · ${c.name}`;
  $('#nameIn').value !== c.name && document.activeElement !== $('#nameIn') && ($('#nameIn').value = c.name);
  if ($('#curIconGlyph')) $('#curIconGlyph').textContent = c.icon || '＋';
  $$('#iconPop .icon-opt').forEach(b => b.classList.toggle('on', (b.dataset.ic || '') === (c.icon || '')));
  if ($('#preLinkPair')) {
    const oddIdx = S.sel >= 16 ? 16 : (S.sel % 2 === 0 ? S.sel : S.sel - 1);
    $('#preLinkPair').textContent = `${chCode(oddIdx)}–${chCode(oddIdx + 1)}`;
  }
  $$('#dcaCircs .circ').forEach((e, k) => e.classList.toggle('on', !!c.dca[k]));
  $$('#mgSqs .sqb').forEach((e, k) => e.classList.toggle('on', !!c.mg[k]));
  $$('#clAssign .sqb').forEach((e, k) => e.classList.toggle('on', S.custom['c' + (k + 1)].includes('ch:' + S.sel)));
  $$('#dcaAssign .circ').forEach((e, k) => e.classList.toggle('on', !!c.dca[k]));
  $$('#mgAssign .sqb').forEach((e, k) => e.classList.toggle('on', !!c.mg[k]));
  $$('#preClAssign .sqb').forEach((e, k) => e.classList.toggle('on', S.custom['c' + (k + 1)].includes('ch:' + S.sel)));
  $$('#swatches .sw').forEach(e => e.classList.toggle('on', (e.dataset.c || null) === c.color));
  $$('#insSlots .chipb').forEach(e => e.classList.toggle('on', c.insOn && +e.dataset.slot === c.insSlot));
  const GATE_MODE_LBL = { EXP2: 'EXP 2:1', EXP3: 'EXP 3:1', EXP4: 'EXP 4:1', GATE: 'GATE', DUCK: 'DUCKER' };
  const isDuck = c.gate.mode === 'DUCK';
  const normGateKey = String(c.gate.keySrc || 'SELF').replace(/^MIX(\d+)$/, 'BUS$1');
  const isExtKey = normGateKey !== 'SELF';
  $$('#gateModes button').forEach(b => b.classList.toggle('on', b.dataset.m === c.gate.mode));
  $('#gateModeLbl').textContent = GATE_MODE_LBL[c.gate.mode] || c.gate.mode;
  const gCurveHdr = $('.gate-curve-hdr');
  if (gCurveHdr) gCurveHdr.classList.toggle('duck', isDuck);
  if ($('#gateRangeLbl')) $('#gateRangeLbl').textContent = isDuck ? 'DUCK DEPTH (KISMA)' : 'RANGE (DEPTH)';
  if ($('#gateThrBox')) $('#gateThrBox').dataset.c = isDuck ? 'amber' : 'green';
  if ($('#gateScBox')) $('#gateScBox').classList.toggle('duck-focus', isDuck);
  if ($('#gKeyLbl')) $('#gKeyLbl').textContent = isDuck ? 'DUCKER TETİK KANALI (SIDECHAIN)' : 'KEY SOURCE (SIDECHAIN)';
  const gKeyBtn = $('#gKeyBtn');
  if (gKeyBtn) {
    gKeyBtn.classList.toggle('duck-warn', isDuck && !isExtKey);
    gKeyBtn.classList.toggle('ext-on', isExtKey);
  }
  const duckBadge = $('#gateDuckBadge');
  if (duckBadge) {
    if (isDuck && !isExtKey) {
      duckBadge.classList.remove('hidden');
      duckBadge.textContent = 'KANAL SEÇ';
      duckBadge.style.borderColor = '#ff9f1c';
      duckBadge.style.color = '#ff9f1c';
      duckBadge.style.background = '#362006';
    } else if (isExtKey) {
      duckBadge.classList.remove('hidden');
      duckBadge.textContent = 'EXT AKTİF';
      duckBadge.style.borderColor = '#1ec8ff';
      duckBadge.style.color = '#1ec8ff';
      duckBadge.style.background = '#082433';
    } else {
      duckBadge.classList.add('hidden');
    }
  }
  if ($('#gateKeyFreqBox')) $('#gateKeyFreqBox').classList.toggle('dim', !c.gate.keyOn);

  // COMP durum ve görsel vurgular
  const isLim = c.comp.mode === 'LIMITER';
  const normCompKey = String(c.comp.key || 'SELF').replace(/^MIX(\d+)$/, 'BUS$1');
  const isCompExt = normCompKey !== 'SELF';
  if ($('#compModeLbl')) {
    $('#compModeLbl').textContent = isLim ? 'LIMITER · ∞:1' : `${Number(c.comp.ratio || 3).toFixed(1)}:1 · ${c.comp.knee || 'HARD'}`;
  }
  const cCurveHdr = $('.comp-curve-hdr');
  if (cCurveHdr) cCurveHdr.classList.toggle('lim', isLim);
  if ($('#compThrBox')) $('#compThrBox').dataset.c = isLim ? 'amber' : 'cyan';
  if ($('#compRatioBox')) $('#compRatioBox').classList.toggle('dim', isLim);
  if ($('#compScFreqBox')) $('#compScFreqBox').classList.toggle('dim', !c.comp.scOn);
  if ($('#scKeyBtn')) $('#scKeyBtn').classList.toggle('ext-on', isCompExt);
  const compExtBadge = $('#compExtBadge');
  if (compExtBadge) {
    compExtBadge.classList.toggle('hidden', !isCompExt);
    if (isCompExt) {
      compExtBadge.textContent = 'EXT AKTİF';
      compExtBadge.style.borderColor = '#1ec8ff';
      compExtBadge.style.color = '#1ec8ff';
      compExtBadge.style.background = '#082433';
    }
  }
  if ($('#compKeyListen')) $('#compKeyListen').classList.toggle('on', !!G.scListen);
  $('#dlyDist').textContent = (c.dlyMs * 0.343).toFixed(2) + ' m  /  ' + (c.dlyMs * 0.343 * 3.281).toFixed(1) + ' ft';
  const gainT = clamp(toT(c.gain, -12, 60), 0, 1);
  $('#gainFill').style.height = (gainT * 96) + '%';
  if ($('#gainThumb')) $('#gainThumb').style.top = ((1 - gainT) * 86 + 7) + '%';

  const lcT = clamp(toT(c.lcFreq, 20, 400, true), 0, 1);
  $('#lcFill').style.height = (lcT * 96) + '%';
  if ($('#lcThumb')) $('#lcThumb').style.top = ((1 - lcT) * 86 + 7) + '%';
  if ($('#lcFreqVal')) $('#lcFreqVal').textContent = Math.round(c.lcFreq) + ' Hz';

  const gThrT = clamp(toT(c.gate.thr, -80, 0), 0, 1);
  $('#gateThrKnob').style.top = ((1 - gThrT) * 86 + 7) + '%';
  if ($('#gateThrFill')) $('#gateThrFill').style.height = (gThrT * 96) + '%';

  const cThrT = clamp(toT(c.comp.thr, -60, 0), 0, 1);
  $('#compThrKnob').style.top = ((1 - cThrT) * 86 + 7) + '%';
  if ($('#compThrFill')) $('#compThrFill').style.height = (cThrT * 96) + '%';
  $('#gKey').textContent = getKeySourceLabel(normGateKey) + ' ▾';
  $('#gFlt').textContent = (c.gate.fltType || 'HPF') + ' ▾';
  $('#scTypeLbl').textContent = (c.comp.scType || 'HPF') + ' ▾';
  $('#scKeyLbl').textContent = getKeySourceLabel(c.comp.key || 'SELF') + ' ▾';
  $('#mainAssign').classList.toggle('on', c.lrAssign !== false);
  $('#mainAssign').textContent = c.lrAssign !== false ? 'LR · MAIN' : 'LR · OFF';
};

function renderSends() {
  const c = cur();
  ['bus', 'fx'].forEach(kind => $$(kind === 'bus' ? '#busRows .srow' : '#fxRows .srow').forEach((r, k) => {
    const s = c.sends[kind][k], t = s.db <= -99 ? 0 : clamp((s.db + 60) / 70, 0, 1);
    $('.sel', r).textContent = s.tap + ' ▾'; $('.lv span', r).textContent = FMT.db1(s.db); $('.lv u', r).style.width = (t * 100) + '%';
    const b = $('.on', r); b.textContent = s.on ? 'ON' : 'MUTE'; b.classList.toggle('off', !s.on);
  }));
  $$('#busBars .bb').forEach((r, k) => {
    const s = k < 6 ? c.sends.bus[k] : c.sends.fx[k - 6], t = (!s.on || s.db <= -99) ? 0 : clamp((s.db + 60) / 70, 0, 1);
    const u = $('u', r); u.style.width = (t * 100) + '%'; u.style.background = k < 6 ? (k === 4 ? '#2ee673' : '#1ec8ff') : '#c97aff';
    const th = $('.bb-thumb', r);
    if (th) {
      th.style.left = clamp(t * 100, 5, 95) + '%';
      th.style.opacity = (!s.on || s.db <= -99) ? '0.45' : '1';
    }
    $('span', r).style.color = t > 0 ? u.style.background : '';
    const em = $('em', r);
    if (em) em.textContent = (!s.on || s.db <= -99) ? 'OFF' : (s.db > 0 ? '+' : '') + s.db.toFixed(0);
  });
}

function renderPages() {
  $$('#v-preamp .page').forEach(p => p.classList.toggle('on', +p.dataset.page === S.page.preamp));
  const p = S.page.preamp;
  if ($('#prePageLbl')) $('#prePageLbl').textContent = (p + 1) + ' / 2';
  if ($('#preNavArr')) $('#preNavArr').textContent = p === 0 ? '▸' : '◂';
  if ($('#preNavSub')) $('#preNavSub').innerHTML = p === 0 ? 'FX<br>INS' : 'INPUT<br>MAIN';
}

NG.renderAll = function() {
  renderStrips(); renderMaster(); NG.renderControls(); renderSends(); renderPages(); drawGateComp(); drawPeq();
};

const VIEW_TITLES = {
  overview: 'CHANNEL OVERVIEW (TAP ANY BLOCK)',
  preamp:   'PREAMP · INPUT, PHANTOM, HPF & LABEL',
  gate:     'NOISE GATE / EXPANDER',
  peq:      '4-BAND PARAMETRIC EQUALIZER & RTA',
  comp:     'COMPRESSOR / DYNAMICS',
  sends:    'BUS 1–6 & FX 1–4 SENDS',
  automix:  'AUTOMIX · DUGAN 8-CH GAIN SHARING'
};

const clipByBlock = { gate: null, peq: null, comp: null };

function updateCopyPasteBar() {
  const show = (S.view === 'gate' || S.view === 'peq' || S.view === 'comp');
  const cpBtn = $('#btnCopy');
  const psBtn = $('#btnPaste');
  if (cpBtn) cpBtn.classList.toggle('hidden', !show);
  if (psBtn) {
    psBtn.classList.toggle('hidden', !show);
    const has = show && !!clipByBlock[S.view];
    psBtn.disabled = !has;
    psBtn.classList.toggle('cyan', has);
    psBtn.textContent = has ? `PASTE (${clipByBlock[S.view].from})` : 'PASTE';
  }
}

function setView(v) {
  S.view = v;
  // Başka ekrana geçince PEQ tam ekran büyütmesini otomatik kapat
  if (v !== 'peq') {
    const center = $('#center');
    if (center && center.classList.contains('nobank')) {
      center.classList.remove('nobank');
      const expBtn = $('#peqExpandBtn');
      if (expBtn) { expBtn.classList.remove('on'); expBtn.textContent = '⤢ GENİŞ'; }
    }
  }
  $$('#panel .view').forEach(el => el.classList.toggle('on', el.id === 'v-' + v));
  $$('#railTop .rb').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  $('#center').classList.toggle('detail', v !== 'overview');
  app.classList.toggle('detail', v !== 'overview');
  const ovT = $('#ovTitle');
  if (ovT) ovT.textContent = VIEW_TITLES[v] || v.toUpperCase();
  updateCopyPasteBar();
  if (v === 'automix' && typeof NG.renderAutomixInto === 'function') {
    NG.renderAutomixInto('#v-automix');
  }
  NG.renderAll();
  if (v === 'peq') layoutPeq();
}

NG.setScreen = function(s) {
  S.screen = s; app.dataset.screen = s;
  $$('#tabs .tab').forEach(t => t.classList.toggle('on', t.dataset.screen === s));
  $('#routingScreen').classList.toggle('hidden', s !== 'routing');
  if ($('#fxScreen')) $('#fxScreen').classList.toggle('hidden', s !== 'fx');
  if ($('#scenesScreen')) $('#scenesScreen').classList.toggle('hidden', s !== 'scenes');
  if ($('#toolsScreen')) $('#toolsScreen').classList.toggle('hidden', s !== 'tools');
  const isSetupOrAccess = (s === 'setup' || s === 'access' || s === 'settings');
  if ($('#settingsScreen')) $('#settingsScreen').classList.toggle('hidden', !isSetupOrAccess);
  $('#placeholder').classList.toggle('hidden', ['processing', 'routing', 'fx', 'scenes', 'tools', 'setup', 'access', 'settings'].includes(s));
  if (s === 'routing') NG.renderRouting();
  else if (s === 'fx' && NG.renderFx) NG.renderFx();
  else if (s === 'scenes' && NG.renderScenes) NG.renderScenes();
  else if (s === 'tools' && NG.renderTools) NG.renderTools();
  else if (isSetupOrAccess && NG.renderSettings) {
    if (S.settings) {
      const acc = S.settings.access;
      const curUser = acc && acc.users ? acc.users.find(u => u.id === acc.activeUserId) : null;
      const isAdmin = !curUser || curUser.id === 'u-foh' || curUser.level === 'ADMIN';
      if (s === 'access') S.settings.activeTab = isAdmin ? 'users' : 'system';
      else if (s === 'setup' && S.settings.activeTab === 'users') S.settings.activeTab = 'system';
    }
    NG.renderSettings();
  }
  else if (s !== 'processing') { $('#phTitle').textContent = s.toUpperCase(); }
};

/* ---------------- Grafikler (Gate / Comp / PEQ) ---------------- */
function gateOut(i, g) {
  const m = g.mode || 'GATE';
  if (m === 'DUCK') {
    return i > g.thr ? Math.max(-80, i - g.range) : i;
  }
  if (i >= g.thr) return i;
  if (m === 'EXP2') return Math.max(-80, i - g.range, g.thr - (g.thr - i) * 2);
  if (m === 'EXP3') return Math.max(-80, i - g.range, g.thr - (g.thr - i) * 3);
  if (m === 'EXP4') return Math.max(-80, i - g.range, g.thr - (g.thr - i) * 4);
  return Math.max(-80, i - g.range);
}
function compOutRaw(i, p) {
  const r = p.mode === 'LIMITER' ? 100 : Math.max(1.05, p.ratio || 3);
  const thr = p.thr;
  let out;
  if (p.knee === 'SOFT') {
    const W = 12;
    if (i < thr - W / 2) out = i;
    else if (i > thr + W / 2) out = thr + (i - thr) / r;
    else out = i + ((1 / r - 1) * Math.pow(i - thr + W / 2, 2)) / (2 * W);
  } else {
    out = i <= thr ? i : thr + (i - thr) / r;
  }
  const wet = clamp((p.mix == null ? 100 : p.mix) / 100, 0, 1);
  return i * (1 - wet) + out * wet;
}
function compOut(i, p) {
  return clamp(compOutRaw(i, p) + (p.makeup || 0), -60, 0);
}
function mkPath(arr) { return arr.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '); }

function buildGateComp() {
  const gSvg = $('#gateBig');
  const cSvg = $('#compBig');
  gSvg.innerHTML = '<g id="gGrid"></g><line id="gThrGuide" stroke="rgba(255,159,28,.45)" stroke-width="1.2" stroke-dasharray="3 3"/><path id="gFill" fill="rgba(46,230,115,.15)"/><path id="gLine" fill="none" stroke="#2ee673" stroke-width="2.5" vector-effect="non-scaling-stroke"/><circle id="gThr" r="6" fill="#fff" stroke="#ff9f1c" stroke-width="2.2"/><text id="gThrT" fill="#ff9f1c" font-size="11" font-weight="800"></text><text id="gRngT" fill="#ff6b74" font-size="11" font-weight="800"></text><circle id="gLive" r="4.5" fill="#2ee673"/>';
  cSvg.innerHTML = '<g id="cGrid"></g><line id="cThrGuide" stroke="rgba(255,159,28,.45)" stroke-width="1.2" stroke-dasharray="3 3"/><path id="cFill" fill="rgba(30,200,255,.15)"/><path id="cLine" fill="none" stroke="#1ec8ff" stroke-width="2.5" vector-effect="non-scaling-stroke"/><circle id="cThr" r="6" fill="#fff" stroke="#ff9f1c" stroke-width="2.2"/><text id="cThrT" fill="#ff9f1c" font-size="11" font-weight="800"></text><text id="cInfoT" fill="#2ee673" font-size="10.5" font-weight="800"></text><circle id="cLive" r="4.5" fill="#2ee673"/>';
  let cg = '';
  for (let k = 1; k < 4; k++) {
    const pos = k * 75;
    const dbLbl = -60 + k * 15;
    cg += `<line x1="${pos}" y1="0" x2="${pos}" y2="300" stroke="#152536"/><line x1="0" y1="${pos}" x2="300" y2="${pos}" stroke="#152536"/>`;
    cg += `<text x="${pos}" y="294" text-anchor="middle" fill="#6b839c" font-size="9.5" font-weight="800">${dbLbl}</text>`;
    cg += `<text x="5" y="${300 - pos - 3}" fill="#6b839c" font-size="9.5" font-weight="800">${dbLbl}</text>`;
  }
  $('#cGrid').innerHTML = cg + '<line x1="0" y1="300" x2="300" y2="0" stroke="#2d4660" stroke-dasharray="4 4"/>';
  let gg = '';
  for (let k = 1; k < 4; k++) {
    const pos = k * 75;
    const dbLbl = -80 + k * 20;
    gg += `<line x1="${pos}" y1="0" x2="${pos}" y2="300" stroke="#152536"/><line x1="0" y1="${pos}" x2="300" y2="${pos}" stroke="#152536"/>`;
    gg += `<text x="${pos}" y="294" text-anchor="middle" fill="#6b839c" font-size="9.5" font-weight="800">${dbLbl}</text>`;
    gg += `<text x="5" y="${300 - pos - 3}" fill="#6b839c" font-size="9.5" font-weight="800">${dbLbl}</text>`;
  }
  $('#gGrid').innerHTML = gg + '<line x1="0" y1="300" x2="300" y2="0" stroke="#2d4660" stroke-dasharray="4 4"/>';

  // Gate eğrisi üzerinde dokunarak Threshold sürükleme
  let gDrag = false;
  const updGateThrFromPtr = e => {
    const r = gSvg.getBoundingClientRect();
    if (r.width < 10) return;
    const t = clamp((e.clientX - r.left) / r.width, 0, 1);
    const thr = Math.round((-80 + t * 80) * 2) / 2;
    cur().gate.thr = clamp(thr, -80, 0);
    if (NG.MixerBridge) NG.MixerBridge.syncControlPath(S.sel, 'gate.thr', cur().gate.thr);
    NG.renderAll();
  };
  gSvg.addEventListener('pointerdown', e => { e.stopPropagation(); gDrag = true; gSvg.setPointerCapture(e.pointerId); updGateThrFromPtr(e); });
  gSvg.addEventListener('pointermove', e => { if (gDrag) updGateThrFromPtr(e); });
  const endG = () => { gDrag = false; };
  gSvg.addEventListener('pointerup', endG);
  gSvg.addEventListener('pointercancel', endG);

  // Comp eğrisi üzerinde dokunarak Threshold sürükleme
  let cDrag = false;
  const updCompThrFromPtr = e => {
    const r = cSvg.getBoundingClientRect();
    if (r.width < 10) return;
    const t = clamp((e.clientX - r.left) / r.width, 0, 1);
    const thr = Math.round((-60 + t * 60) * 2) / 2;
    cur().comp.thr = clamp(thr, -60, 0);
    if (NG.MixerBridge) NG.MixerBridge.syncControlPath(S.sel, 'comp.thr', cur().comp.thr);
    NG.renderAll();
  };
  cSvg.addEventListener('pointerdown', e => { e.stopPropagation(); cDrag = true; cSvg.setPointerCapture(e.pointerId); updCompThrFromPtr(e); });
  cSvg.addEventListener('pointermove', e => { if (cDrag) updCompThrFromPtr(e); });
  const endC = () => { cDrag = false; };
  cSvg.addEventListener('pointerup', endC);
  cSvg.addEventListener('pointercancel', endC);
}

function drawGateComp() {
  const c = cur(), g = c.gate, p = c.comp;
  const isDuck = g.mode === 'DUCK';
  const gx = v => (v + 80) / 80 * 300, gy = v => 300 - (v + 80) / 80 * 300;
  const pts = []; for (let i = -80; i <= 0; i += 1) pts.push([gx(i), gy(gateOut(i, g))]);
  const gCol = isDuck ? '#ff9f1c' : '#2ee673';
  const gFillCol = isDuck ? 'rgba(255,159,28,.16)' : 'rgba(46,230,115,.15)';
  $('#gLine').setAttribute('d', mkPath(pts));
  $('#gLine').setAttribute('stroke', gCol);
  $('#gFill').setAttribute('d', mkPath(pts) + ' L300,300 L0,300 Z');
  $('#gFill').setAttribute('fill', gFillCol);
  const tx = gx(g.thr), ty = gy(g.thr);
  $('#gThr').setAttribute('cx', tx); $('#gThr').setAttribute('cy', ty);
  const tg = $('#gThrGuide');
  if (tg) { tg.setAttribute('x1', tx); tg.setAttribute('x2', tx); tg.setAttribute('y1', 0); tg.setAttribute('y2', 300); }
  const tt = $('#gThrT'); tt.setAttribute('x', clamp(tx + 8, 8, 206)); tt.setAttribute('y', clamp(ty - 10, 16, 275)); tt.textContent = 'THR ' + Math.round(g.thr) + ' dB';
  const rt = $('#gRngT'); rt.setAttribute('x', 8); rt.setAttribute('y', 16); rt.textContent = (isDuck ? 'DUCK -' : 'RNG -') + Math.round(g.range) + ' dB';
  $('#gateBig').style.opacity = g.on ? '1' : '0.42';
  const mg = []; for (let i = -80; i <= 0; i += 2) mg.push([(i + 80) / 80 * 100, 60 - (gateOut(i, g) + 80) / 80 * 60]);
  $('#mgGate path').setAttribute('d', mkPath(mg));
  $('#mgGate path').setAttribute('stroke', gCol);
  $('#mgGate').style.opacity = g.on ? '1' : '0.38';

  const isLim = p.mode === 'LIMITER';
  const cCol = isLim ? '#ff9f1c' : '#1ec8ff';
  const cFillCol = isLim ? 'rgba(255,159,28,.16)' : 'rgba(30,200,255,.15)';
  const cx = v => (v + 60) / 60 * 300, cy = v => 300 - (v + 60) / 60 * 300;
  const cp = []; for (let i = -60; i <= 0; i += 1) cp.push([cx(i), cy(compOut(i, p))]);
  $('#cLine').setAttribute('d', mkPath(cp));
  $('#cLine').setAttribute('stroke', cCol);
  $('#cFill').setAttribute('d', mkPath(cp) + ' L300,300 L0,300 Z');
  $('#cFill').setAttribute('fill', cFillCol);
  const ctx = cx(p.thr), cty = cy(compOut(p.thr, p));
  $('#cThr').setAttribute('cx', ctx); $('#cThr').setAttribute('cy', cty);
  const cgEl = $('#cThrGuide');
  if (cgEl) { cgEl.setAttribute('x1', ctx); cgEl.setAttribute('x2', ctx); cgEl.setAttribute('y1', 0); cgEl.setAttribute('y2', 300); }
  const ctt = $('#cThrT');
  if (ctt) { ctt.setAttribute('x', clamp(ctx - 84, 8, 206)); ctt.setAttribute('y', clamp(cty - 10, 16, 275)); ctt.textContent = 'THR ' + Math.round(p.thr) + ' dB'; }
  const cit = $('#cInfoT');
  if (cit) { cit.setAttribute('x', 8); cit.setAttribute('y', 16); cit.textContent = `MAKEUP +${(p.makeup || 0).toFixed(1)} dB`; }
  $('#compBig').style.opacity = p.on ? '1' : '0.42';

  const mc = []; for (let i = -60; i <= 0; i += 2) mc.push([(i + 60) / 60 * 100, 60 - (compOutRaw(i, p) + 60) / 60 * 60]);
  $('#mgComp path').setAttribute('d', mkPath(mc));
  $('#mgComp path').setAttribute('stroke', cCol);
  $('#mgComp').style.opacity = p.on ? '1' : '0.38';
}

let PW = 800, PH = 260, selBand = 1, selParam = 'f'; // selBand: 0..3 veya -1 (HPF)
const QU_COLS = ['#2ee673', '#c97aff', '#1ec8ff', '#3b82f6'];
const BAND_SHORT = ['B1 · LF', 'B2 · LM', 'B3 · HM', 'B4 · HF'];
const px = f => toT(f, 20, 20000, true) * PW;
const GH = () => (PH / 2 - 18) / 15;
const py = g => PH / 2 - clamp(g, -15, 15) * GH();

function bandGainAt(b, f) {
  if (!b.on) return 0;
  const shp = b.shape || 'bell';
  if (shp === 'lshelf') return b.g * (1 / (1 + Math.pow(f / b.f, 2)));
  if (shp === 'hshelf') return b.g * (1 / (1 + Math.pow(b.f / f, 2)));
  if (shp === 'lcut') { const x = f / b.f, m = Math.pow(x, 4) / (1 + Math.pow(x, 4)); return 10 * Math.log10(m + 1e-9); }
  if (shp === 'hcut') { const x = b.f / f, m = Math.pow(x, 4) / (1 + Math.pow(x, 4)); return 10 * Math.log10(m + 1e-9); }
  const effQ = shp === 'veq' ? (b.q * (1 + Math.abs(b.g) / 18)) : b.q;
  const w = 0.28 / Math.pow(effQ, 0.72);
  return b.g * Math.exp(-Math.pow(Math.log10(f / b.f) / w, 2));
}
function eqResp(f) {
  const c = cur(); let g = 0;
  c.eq.bands.forEach(b => { g += bandGainAt(b, f); });
  return g;
}

const BAND_ALLOWED_SHAPES = [
  ['lcut', 'lshelf', 'bell', 'veq'],  // B1 · LF (Low)
  ['bell', 'veq'],                    // B2 · LM (Low-Mid)
  ['bell', 'veq'],                    // B3 · HM (High-Mid)
  ['bell', 'veq', 'hshelf', 'hcut']   // B4 · HF (High)
];

function buildPeq() {
  const mx = $('#quMatrix');
  if (mx) {
    mx.innerHTML = '';
    // Üst başlık satırı: [HPF] [B1 · LF] [B2 · LM] [B3 · HM] [B4 · HF]
    const hpHdr = document.createElement('button');
    hpHdr.className = 'peq-mh';
    hpHdr.dataset.bh = '-1';
    hpHdr.style.setProperty('--bc', '#7ab8d9');
    hpHdr.textContent = 'HP';
    hpHdr.title = 'HPF Frekansı seç';
    hpHdr.onclick = () => { selBand = -1; selParam = 'f'; updateQuMatrix(); drawPeq(); };
    mx.appendChild(hpHdr);

    for (let b = 0; b < 4; b++) {
      const h = document.createElement('button');
      h.className = 'peq-mh';
      h.dataset.bh = b;
      h.style.setProperty('--bc', QU_COLS[b]);
      h.textContent = BAND_SHORT[b];
      h.onclick = () => { selBand = b; cur().eq.bands[b].on = true; updateQuMatrix(); drawPeq(); };
      mx.appendChild(h);
    }

    const rowDefs = [['f', 'FRQ'], ['q', 'Q'], ['g', 'dB']];
    rowDefs.forEach(([p, rLbl]) => {
      const rl = document.createElement('div');
      rl.className = 'peq-rlbl';
      rl.textContent = rLbl;
      mx.appendChild(rl);
      for (let b = 0; b < 4; b++) {
        const cell = document.createElement('button');
        cell.className = 'qu-cell'; cell.dataset.b = b; cell.dataset.p = p;
        cell.style.setProperty('--bc', QU_COLS[b]);
        cell.onclick = () => { selBand = b; selParam = p; cur().eq.bands[b].on = true; updateQuMatrix(); drawPeq(); };
        mx.appendChild(cell);
      }
    });
  }

  $$('#peqShapes .qu-shp').forEach(btn => {
    btn.onclick = () => {
      if (selBand < 0) selBand = 0;
      const b = cur().eq.bands[selBand];
      const map = { lcut: 'lcut', lshelf: 'lshelf', bell: 'bell', veq: 'veq', hshelf: 'hshelf', hcut: 'hcut' };
      b.shape = map[btn.dataset.shape] || 'bell'; b.on = true;
      if (NG.MixerBridge) NG.MixerBridge.setEqBand(S.sel, selBand, { shape: b.shape }, true);
      updateQuMatrix(); drawPeq();
    };
  });

  const zeroBtn = $('#peqBandZero');
  if (zeroBtn) {
    zeroBtn.onclick = () => {
      if (selBand < 0) {
        cur().lcFreq = 100;
        if (NG.MixerBridge) NG.MixerBridge.setHpfFreq(S.sel, 100);
      } else {
        const b = cur().eq.bands[selBand];
        if (selParam === 'q') {
          b.q = 1.5;
          if (NG.MixerBridge) NG.MixerBridge.setEqBand(S.sel, selBand, { q: 1.5 }, true);
        } else {
          b.g = 0;
          if (NG.MixerBridge) NG.MixerBridge.setEqBand(S.sel, selBand, { g: 0 }, true);
        }
      }
      updateQuMatrix(); NG.renderAll();
    };
  }

  const sl = $('#quSlider');
  if (sl) {
    let sDrag = false;
    const applySl = e => {
      const r = sl.getBoundingClientRect(), t = clamp((e.clientX - r.left) / r.width, 0, 1);
      if (selBand < 0) {
        const f = Math.round(fromT(t, 20, 400, true));
        cur().lcFreq = f;
        cur().lc = true;
        if (NG.MixerBridge) { NG.MixerBridge.setHpfOn(S.sel, true); NG.MixerBridge.setHpfFreq(S.sel, f); }
        updateQuMatrix(); drawPeq();
        return;
      }
      const b = cur().eq.bands[selBand];
      if (selParam === 'f') b.f = Math.round(fromT(t, 20, 20000, true));
      else if (selParam === 'q') b.q = Math.round(fromT(t, 0.3, 10, true) * 10) / 10;
      else b.g = Math.round((-15 + t * 30) * 10) / 10;
      if (NG.MixerBridge) NG.MixerBridge.setEqBand(S.sel, selBand, { [selParam]: b[selParam] });
      updateQuMatrix(); drawPeq();
    };
    sl.addEventListener('pointerdown', e => { sDrag = true; sl.setPointerCapture(e.pointerId); applySl(e); });
    sl.addEventListener('pointermove', e => { if (sDrag) applySl(e); });
    const sEnd = () => { if (sDrag) { sDrag = false; NG.renderAll(); } };
    sl.addEventListener('pointerup', sEnd); sl.addEventListener('pointercancel', sEnd);
  }

  const svg = $('#peqSvg');
  svg.innerHTML = `<g id="gridG"></g><g id="rtaG" opacity="0.38"></g><path id="hpfAreaP" fill="rgba(122,184,217,0.14)"/><path id="hpfLineP" fill="none" stroke="#7ab8d9" stroke-width="1.8" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/><g id="bandFillsG"></g><g id="bandStrokesG"></g><path id="eqLineP" fill="none" stroke="#eaff38" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><g id="nodesG"></g>`;
  const rg = $('#rtaG');
  for (let i = 0; i < 31; i++) { const r = document.createElementNS(NS, 'rect'); r.setAttribute('rx', '1.5'); r.setAttribute('fill', '#e6b800'); rg.appendChild(r); }
  const bfg = $('#bandFillsG');
  const bsg = $('#bandStrokesG');
  [0, 1, 2, 3].forEach(k => {
    const p = document.createElementNS(NS, 'path'); p.id = 'bFill' + k; p.setAttribute('fill', QU_COLS[k]); bfg.appendChild(p);
    const s = document.createElementNS(NS, 'path'); s.id = 'bStroke' + k; s.setAttribute('fill', 'none'); s.setAttribute('stroke', QU_COLS[k]); s.setAttribute('vector-effect', 'non-scaling-stroke'); bsg.appendChild(s);
  });
  const ng = $('#nodesG');

  // Sürüklenebilir HPF (Low Cut) düğümü — PEQ bantlarından bağımsız mavi-gri renk
  const hpG = document.createElementNS(NS, 'g');
  hpG.classList.add('node-grp'); hpG.dataset.n = '-1'; hpG.style.setProperty('--nc', '#7ab8d9'); hpG.style.cursor = 'ew-resize';
  hpG.innerHTML = `<circle r="22" fill="transparent"/><circle class="halo" r="14" fill="#7ab8d9" fill-opacity="0.16"/><circle class="ring" r="9.5" fill="rgba(8,14,22,0.88)" stroke="#7ab8d9" stroke-width="2.2"/><text y="3.2" text-anchor="middle" fill="#7ab8d9" font-size="8" font-weight="900" pointer-events="none">HP</text>`;
  ng.appendChild(hpG);

  [0, 1, 2, 3].forEach(k => {
    const g = document.createElementNS(NS, 'g');
    g.classList.add('node-grp'); g.dataset.n = k; g.style.setProperty('--nc', QU_COLS[k]); g.style.cursor = 'grab';
    g.innerHTML = `<circle r="24" fill="transparent"/><circle class="halo" r="15" fill="${QU_COLS[k]}" fill-opacity="0.16"/><circle class="ring" r="9.5" fill="rgba(8,14,22,0.85)" stroke="${QU_COLS[k]}" stroke-width="2.6"/><text y="3.5" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="900" pointer-events="none">${k + 1}</text>`;
    ng.appendChild(g);
  });

  let drag = null;
  svg.addEventListener('pointerdown', e => {
    const n = e.target.closest('[data-n]'); if (!n) return;
    drag = +n.dataset.n; selBand = drag; n.classList.add('dragging'); svg.setPointerCapture(e.pointerId); updateQuMatrix(); drawPeq();
  });
  svg.addEventListener('pointermove', e => {
    if (drag === null) return;
    const r = svg.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1) * PW, y = clamp((e.clientY - r.top) / r.height, 0, 1) * PH;
    if (drag === -1) {
      const f = clamp(Math.round(fromT(x / PW, 20, 20000, true)), 20, 400);
      cur().lcFreq = f; cur().lc = true;
      if (NG.MixerBridge) { NG.MixerBridge.setHpfOn(S.sel, true); NG.MixerBridge.setHpfFreq(S.sel, f); }
      updateQuMatrix(); drawPeq();
      return;
    }
    const b = cur().eq.bands[drag];
    b.f = Math.round(fromT(x / PW, 20, 20000, true));
    const shp = b.shape || 'bell';
    if (shp !== 'lcut' && shp !== 'hcut') {
      const directDb = clamp((PH / 2 - y) / GH(), -15, 15);
      const mult = (shp === 'lshelf' || shp === 'hshelf') ? 2 : 1;
      b.g = Math.round(clamp(directDb * mult, -15, 15) * 10) / 10;
    }
    b.on = true;
    if (NG.MixerBridge) NG.MixerBridge.setEqBand(S.sel, drag, { f: b.f, g: b.g });
    updateQuMatrix(); drawPeq();
  });
  svg.addEventListener('dblclick', e => {
    const n = e.target.closest('[data-n]'); if (!n) return;
    const idx = +n.dataset.n;
    if (idx === -1) {
      cur().lc = !cur().lc;
      if (NG.MixerBridge) NG.MixerBridge.setHpfOn(S.sel, cur().lc);
    } else if (cur().eq.bands[idx]) {
      cur().eq.bands[idx].g = 0;
      if (NG.MixerBridge) NG.MixerBridge.setEqBand(S.sel, idx, { g: 0 }, true);
    }
    updateQuMatrix(); NG.renderAll();
  });
  const end = () => { if (drag !== null) { $$('#nodesG .node-grp').forEach(el => el.classList.remove('dragging')); drag = null; NG.renderAll(); } };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  $('#eqFlat').onclick = () => {
    cur().eq.bands.forEach((b, k) => {
      b.g = 0; b.shape = 'bell';
      if (NG.MixerBridge) NG.MixerBridge.setEqBand(S.sel, k, { g: 0, shape: 'bell' }, true);
    });
    updateQuMatrix(); NG.renderAll();
  };
  if (!$('#peqHud')) { const hud = document.createElement('div'); hud.id = 'peqHud'; hud.className = 'qu-hud'; $('.qu-graph-wrap').appendChild(hud); }
  updateQuMatrix();
  if (window.ResizeObserver) new ResizeObserver(() => layoutPeq()).observe(svg);
}

function updateQuMatrix() {
  const c = cur();
  $$('#quMatrix .peq-mh').forEach(h => h.classList.toggle('sel', +h.dataset.bh === selBand));
  $$('#quMatrix .qu-cell').forEach(cell => {
    const bIdx = +cell.dataset.b, p = cell.dataset.p, b = c.eq.bands[bIdx];
    cell.classList.toggle('band-active', bIdx === selBand);
    cell.classList.toggle('sel', bIdx === selBand && p === selParam);
    cell.classList.toggle('off', !b.on);
    if (p === 'f') cell.textContent = hz(b.f);
    else if (p === 'q') cell.textContent = b.q.toFixed(1);
    else cell.textContent = (b.g > 0 ? '+' : '') + b.g.toFixed(1) + ' dB';
  });

  const hpBtn = $('#peqHpfBtn');
  if (hpBtn) hpBtn.textContent = c.lc ? `HPF ${Math.round(c.lcFreq)}` : 'HPF OFF';

  const isHpf = selBand < 0;
  const sb = isHpf ? null : c.eq.bands[selBand];
  const shp = sb ? (sb.shape || 'bell') : '';
  const allowed = isHpf ? [] : (BAND_ALLOWED_SHAPES[selBand] || ['bell', 'veq']);
  $$('#peqShapes .qu-shp').forEach(btn => {
    const s = btn.dataset.shape;
    const ok = !isHpf && allowed.includes(s);
    btn.classList.toggle('hidden', !ok);
    btn.classList.toggle('on', ok && s === shp);
  });
  const hpTag = $('#peqHpfTag');
  if (hpTag) hpTag.classList.toggle('hidden', !isHpf);

  let t = 0.5, valTxt = '', lblTxt = '';
  if (isHpf) {
    t = toT(c.lcFreq, 20, 400, true);
    valTxt = hz(c.lcFreq);
    lblTxt = 'HPF · FREQ';
    if ($('#peqBandZero')) $('#peqBandZero').textContent = '100Hz';
  } else {
    lblTxt = `${BAND_SHORT[selBand]} · `;
    if (selParam === 'f') { t = toT(sb.f, 20, 20000, true); valTxt = hz(sb.f); lblTxt += 'FREQ'; }
    else if (selParam === 'q') { t = toT(sb.q, 0.3, 10, true); valTxt = 'Q ' + sb.q.toFixed(1); lblTxt += 'WIDTH'; }
    else { t = (sb.g + 15) / 30; valTxt = (sb.g > 0 ? '+' : '') + sb.g.toFixed(1) + ' dB'; lblTxt += 'GAIN'; }
    if ($('#peqBandZero')) $('#peqBandZero').textContent = selParam === 'q' ? 'Q 1.5' : '0 dB';
  }
  if ($('#quSlLbl')) $('#quSlLbl').textContent = lblTxt;
  if ($('#quSlVal')) $('#quSlVal').textContent = valTxt;
  if ($('#quSlThumb')) $('#quSlThumb').style.left = (clamp(t, 0, 1) * 100) + '%';
  if ($('#quSlFill')) $('#quSlFill').style.width = (clamp(t, 0, 1) * 100) + '%';
}

function layoutPeq() {
  const svg = $('#peqSvg'), r = svg.getBoundingClientRect();
  if (r.width < 10 || r.height < 10) return;
  PW = Math.round(r.width / S.scale); PH = Math.round(r.height / S.scale);
  svg.setAttribute('viewBox', `0 0 ${PW} ${PH}`);
  let h = '';
  [30, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 15000].forEach(f => {
    const x = px(f), maj = [50, 100, 200, 500, 1000, 2000, 5000, 10000].includes(f);
    h += `<line x1="${x}" y1="0" x2="${x}" y2="${PH}" stroke="${maj ? '#1c2c3d' : '#101a26'}"/>`;
    if (maj) h += `<text x="${x}" y="${PH - 5}" text-anchor="middle" fill="#b8cbe0" font-size="10" font-weight="800">${f >= 1000 ? f / 1000 + 'k' : f}</text>`;
  });
  [12, 6, 0, -6, -12].forEach(g => {
    const y = py(g);
    const isZero = g === 0;
    h += `<line x1="0" y1="${y}" x2="${PW}" y2="${y}" stroke="${isZero ? '#6e94ba' : '#142230'}" stroke-width="${isZero ? '1.5' : '1'}"/>` +
         `<text x="6" y="${y - 4}" fill="${isZero ? '#d8ecff' : '#8fa6bd'}" font-size="${isZero ? '10' : '9.5'}" font-weight="900">${isZero ? '0 dB' : (g > 0 ? '+' + g : g)}</text>`;
  });
  $('#gridG').innerHTML = h;
  $$('#rtaG rect').forEach((r2, i) => { r2.setAttribute('width', Math.max(3, PW / 31 - 3)); r2.setAttribute('x', i * PW / 31 + 1.5); });
  drawPeq();
}

function drawPeq() {
  const c = cur(), midY = PH / 2, N = 140, freqs = [];
  for (let i = 0; i <= N; i++) freqs.push(20 * Math.pow(1000, i / N));
  // HPF kendi bağımsız kesikli çizgisiyle çizilir — 4 bantlık PEQ eğrisini aşağı çekmez
  if (c.lc) {
    const cutPts = [];
    const maxF = Math.min(20000, c.lcFreq * 4);
    for (let i = 0; i <= 48; i++) {
      const f = 20 * Math.pow(maxF / 20, i / 48);
      const x = f / c.lcFreq, m = Math.pow(x, 4) / (1 + Math.pow(x, 4));
      cutPts.push([px(f), py(10 * Math.log10(m + 1e-9))]);
    }
    const dLine = mkPath(cutPts);
    $('#hpfAreaP').setAttribute('d', `${dLine} L${px(maxF)},${midY} L0,${midY} Z`);
    if ($('#hpfLineP')) $('#hpfLineP').setAttribute('d', dLine);
  } else {
    $('#hpfAreaP').setAttribute('d', '');
    if ($('#hpfLineP')) $('#hpfLineP').setAttribute('d', '');
  }
  c.eq.bands.forEach((b, k) => {
    const el = $('#bFill' + k);
    const st = $('#bStroke' + k);
    if (!b.on) {
      el.setAttribute('d', '');
      if (st) st.setAttribute('d', '');
      return;
    }
    const pts = freqs.map((f, i) => [i / N * PW, py(bandGainAt(b, f))]);
    const pathD = mkPath(pts);
    el.setAttribute('d', `${pathD} L${PW},${midY} L0,${midY} Z`);
    el.setAttribute('fill-opacity', selBand === k ? '0.38' : '0.16');
    if (st) {
      st.setAttribute('d', pathD);
      st.setAttribute('stroke-width', selBand === k ? '2.2' : '1');
      st.setAttribute('stroke-opacity', selBand === k ? '0.95' : '0.32');
    }
  });
  $('#eqLineP').setAttribute('d', mkPath(freqs.map((f, i) => [i / N * PW, py(eqResp(f))])));
  const ng = $('#nodesG');
  const hpN = $('[data-n="-1"]', ng);
  if (hpN) {
    const isSelHp = selBand === -1, isDragHp = hpN.classList.contains('dragging');
    hpN.setAttribute('transform', `translate(${px(c.lcFreq)},${midY})`);
    hpN.style.opacity = c.lc ? 1 : 0.35;
    $('.halo', hpN).setAttribute('r', isDragHp ? '20' : (isSelHp ? '16' : '11'));
    $('.ring', hpN).setAttribute('fill', isSelHp ? '#7ab8d9' : 'rgba(8,14,22,0.88)');
    $('text', hpN).setAttribute('fill', isSelHp ? '#04121a' : '#7ab8d9');
  }
  c.eq.bands.forEach((b, k) => {
    const n = $(`[data-n="${k}"]`, ng), isSel = selBand === k, isDrag = n.classList.contains('dragging');
    const ownDb = bandGainAt(b, b.f);
    const nodeY = py(ownDb);
    n.classList.toggle('active', isSel); n.setAttribute('transform', `translate(${px(b.f)},${nodeY})`); n.style.opacity = b.on ? 1 : 0.35;
    $('.halo', n).setAttribute('r', isDrag ? '22' : (isSel ? '17' : '12')); $('.halo', n).setAttribute('fill-opacity', isDrag ? '0.35' : (isSel ? '0.24' : '0.10'));
    $('.ring', n).setAttribute('r', isDrag ? '12.5' : (isSel ? '11' : '9')); $('.ring', n).setAttribute('fill', isSel ? QU_COLS[k] : 'rgba(8,14,22,0.88)');
    $('text', n).setAttribute('fill', isSel ? '#04080e' : '#ffffff');
  });
  $('#peqSvg').style.opacity = c.eq.on ? 1 : 0.45;
  updateQuMatrix();
  const hud = $('#peqHud');
  if (hud) {
    if (selBand < 0) {
      hud.style.setProperty('--hc', '#7ab8d9');
      hud.textContent = `HPF · ${c.lc ? 'IN' : 'OFF'} · ${hz(c.lcFreq)} (12 dB/oct)`;
    } else {
      const sb = c.eq.bands[selBand];
      const shpName = { lcut: 'LCut', lshelf: 'LShv', bell: 'PEQ', veq: 'VEQ', hshelf: 'HShv', hcut: 'HCut' }[sb.shape || 'bell'] || 'PEQ';
      hud.style.setProperty('--hc', QU_COLS[selBand]);
      hud.textContent = `${BAND_SHORT[selBand]} · ${shpName} · ${hz(sb.f)} · ${(sb.g > 0 ? '+' : '') + sb.g.toFixed(1)} dB · Q ${sb.q.toFixed(1)}`;
    }
  }
  const mp = [];
  for (let i = 0; i <= 60; i++) { const f = 20 * Math.pow(1000, i / 60); mp.push([i / 60 * 100, 25 - clamp(c.eq.on ? eqResp(f) : 0, -15, 15) * (22 / 15)]); }
  $('#mgEq path').setAttribute('d', mkPath(mp));
}

/* ---------------- Mikser Seçim Penceresi ---------------- */
let discoveredDevs = [];
let activeDevFilter = 'all';

const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function getModalDevices() {
  const base = (NG.Drivers && NG.Drivers.profiles) ? NG.Drivers.profiles : [];
  const merged = base.map(p => ({
    id: p.id,
    name: p.name,
    sub: p.sub,
    ip: (p.id === 'xr18' && NG.MixerBridge && NG.MixerBridge.host) ? NG.MixerBridge.host : p.defaultIp,
    grp: p.grp,
    portNum: p.port,
    port: p.port ? `${p.port} · ${p.proto}` : `— · ${p.proto}`,
    proto: p.proto,
    short: p.short,
    pic: p.pic,
    ready: p.ready,
    saved: p.saved,
    discovered: false
  }));

  // Gerçek ağ taramasından bulunan cihazları eşle veya ekle
  discoveredDevs.forEach(d => {
    const existing = merged.find(x => x.id === d.driverId);
    if (existing) {
      existing.ip = d.ip;
      existing.discovered = true;
      existing.fw = d.firmware;
      if (d.name) existing.sub = `${d.name}${d.firmware ? ' · FW ' + d.firmware : ''}`;
    }
  });
  return merged;
}

function updateTopMixerChip() {
  const br = NG.MixerBridge;
  const led = $('#mixchip .led');
  const nameEl = $('#mixname');
  const prof = NG.Drivers ? NG.Drivers.getProfile(S.mixer) : null;
  const shortName = prof ? prof.short : 'XR18';

  if (!br) return;
  let col = '#2ee673';
  let label = shortName;
  if (br.health === 'OK') {
    col = '#2ee673';
    label = (br.mixerInfo && br.mixerInfo.model) || shortName;
  } else if (br.health === 'DEMO') {
    col = '#1ec8ff';
    label = `${shortName} · DEMO`;
  } else if (br.health === 'CONNECTING' || br.health === 'WEAK') {
    col = '#ff9f1c';
    label = br.health === 'CONNECTING' ? `${shortName}…` : `${shortName} · ZAYIF`;
  } else if (br.health === 'RECONNECTING' || br.health === 'ERROR') {
    col = '#ff3b47';
    label = br.health === 'RECONNECTING' ? `${shortName} · YENİLE` : `${shortName} · KOPUK`;
  } else {
    col = '#5b6e82';
    label = `${shortName} · OFFLINE`;
  }
  if (led) {
    led.style.background = col;
    led.style.boxShadow = `0 0 7px ${col}`;
  }
  if (nameEl) nameEl.textContent = label;
}

function renderDevs(filter) {
  if (filter) activeDevFilter = filter;
  const box = $('#devs');
  if (!box) return;
  box.innerHTML = '';

  const br = NG.MixerBridge;
  const all = getModalDevices();
  const list = all.filter(d => {
    if (activeDevFilter === 'all') return true;
    if (activeDevFilter === 'saved') return d.saved || d.discovered;
    return d.grp === activeDevFilter;
  });

  list.forEach(d => {
    const isAct = S.mixer === d.id;
    const isLiveConn = isAct && br && br.connected && br.mode === 'udp';
    const stTxt = isLiveConn
      ? '● CANLI BAĞLI'
      : (d.discovered ? '● AĞDA BULUNDU' : (d.ready ? (isAct ? '● SEÇİLİ' : '● HAZIR') : '○ YAKINDA'));
    const stCol = isLiveConn ? '#2ee673' : (d.discovered ? '#1ec8ff' : (d.ready ? '#ff9f1c' : '#5b6e82'));
    const btnLbl = isLiveConn ? 'BAĞLI' : (d.id === 'demo' ? 'DEMO AÇ' : (d.ready ? (isAct ? 'SEÇİLİ' : 'SEÇ') : 'YAKINDA'));

    const el = document.createElement('div');
    el.className = 'dev' + (isAct ? ' act' : '');
    if (!d.ready) el.style.opacity = '0.68';
    el.innerHTML = `
      <div class="st"><span style="color:${stCol}">${stTxt}</span><span style="color:var(--mu)">${esc(d.proto)}</span></div>
      <div class="pic">${esc(d.pic)}</div>
      <b>${esc(d.name)}</b>
      <div class="sub">${esc(d.sub)}</div>
      <div class="ip">${esc(d.ip)}${d.portNum ? ':' + d.portNum : ''}</div>
      <button class="btn ${isAct ? 'cyan' : (d.ready ? 'flat' : 'flat')}">${btnLbl}</button>`;
    el.onclick = () => selectMixer(d.id);
    box.appendChild(el);
  });
}

function selectMixer(id) {
  const list = getModalDevices();
  const d = list.find(x => x.id === id) || list[0];
  if (!d) return;
  S.mixer = d.id;
  $('#portRo').textContent = d.port;
  $('#ipIn').value = d.ip.split(' ')[0];

  if (d.id === 'demo') {
    if (NG.MixerBridge) NG.MixerBridge.connect('127.0.0.1', 10024, 'demo');
    $('#mStat').innerHTML = '<i class="led" style="background:var(--cy);box-shadow:0 0 6px var(--cy)"></i><span>Durum: <b>DEMO / OFFLINE</b> sanal motor aktif · Tarayıcı önizleme ve test hazır</span>';
  } else if (!d.ready) {
    $('#mStat').innerHTML = `<i class="led" style="background:var(--am);box-shadow:0 0 6px var(--am)"></i><span><b>${esc(d.name)}</b> sürücüsü XR18 stabil olduktan sonra eklenecek (protokol: <b>${esc(d.port)}</b>)</span>`;
  } else {
    $('#mStat').innerHTML = `<i class="led"></i><span><b>${esc(d.name)}</b> seçildi · IP adresini doğrulayıp <b>BAĞLAN</b> butonuna dokunun</span>`;
  }
  updateTopMixerChip();
  renderDevs(activeDevFilter);
  NG.renderAll();
}

function wireModal() {
  $('#mixchip').onclick = () => {
    if (NG.MixerBridge && NG.MixerBridge.host) $('#ipIn').value = NG.MixerBridge.host;
    renderDevs(activeDevFilter);
    $('#modal').classList.remove('hidden');
  };
  $('#mClose').onclick = () => $('#modal').classList.add('hidden');
  $('#modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') $('#modal').classList.add('hidden'); });
  $$('#mTabs button').forEach(b => b.onclick = () => {
    $$('#mTabs button').forEach(x => x.classList.toggle('on', x === b));
    renderDevs(b.dataset.f);
  });

  $('#btnScan').onclick = async () => {
    $('#mStat').innerHTML = '<i class="led" style="background:var(--am);box-shadow:0 0 6px var(--am)"></i><span>Yerel ağ taranıyor… (UDP /xinfo broadcast)</span>';
    if (!NG.MixerBridge) return;
    const found = await NG.MixerBridge.discover(1500);
    discoveredDevs = found;
    renderDevs(activeDevFilter);
    if (found.length > 0) {
      const names = found.map(f => `${f.model} (${f.ip})`).join(', ');
      const firstXr = found.find(f => f.driverId === 'xr18');
      if (firstXr) $('#ipIn').value = firstXr.ip;
      $('#mStat').innerHTML = `<i class="led"></i><span>Tarama bitti · <b>${found.length} cihaz</b> bulundu: <b>${esc(names)}</b></span>`;
    } else {
      $('#mStat').innerHTML = '<i class="led" style="background:var(--am);box-shadow:0 0 6px var(--am)"></i><span>Otomatik taramada mikser yanıt vermedi · Manuel IP girip BAĞLAN deneyin</span>';
    }
  };

  $('#btnConn').onclick = async () => {
    const ip = $('#ipIn').value.trim();
    const ok = /^(\d{1,3}\.){3}\d{1,3}$/.test(ip) && ip.split('.').every(n => +n < 256);
    if (!ok) {
      $('#mStat').innerHTML = '<i class="led" style="background:var(--rd);box-shadow:0 0 6px var(--rd)"></i><span style="color:#ff6b74">Geçersiz IP adresi</span>';
      return;
    }
    const portEl = $('#portRo');
    const portTxt = portEl ? portEl.textContent : '10024';
    const port = parseInt(String(portTxt).replace(/[^\d]/g, ''), 10) || 10024;
    const driverId = S.mixer === 'demo' ? 'xr18' : (S.mixer || 'xr18');

    $('#mStat').innerHTML = `<i class="led" style="background:var(--am);box-shadow:0 0 6px var(--am)"></i><span><b>${esc(ip)}:${port}</b> adresinde /xinfo el sıkışması bekleniyor…</span>`;
    if (NG.MixerBridge) {
      const res = await NG.MixerBridge.connect(ip, port, driverId);
      if (res.ok) {
        const fw = res.info && res.info.firmware ? ` · FW ${res.info.firmware}` : '';
        const modeLabel = res.mode === 'demo' ? 'DEMO (Masaüstü Tarayıcı Modu)' : `OSC/UDP CANLI${fw}`;
        $('#mStat').innerHTML = `<i class="led"></i><span>Durum: <b>${esc(ip)}:${port}</b> · <b>${esc(modeLabel)}</b> · çift yönlü senkron aktif</span>`;
      } else {
        $('#mStat').innerHTML = `<i class="led" style="background:var(--rd);box-shadow:0 0 6px var(--rd)"></i><span style="color:#ff6b74">${esc(res.error || 'Bağlantı başarısız')}</span>`;
      }
      renderDevs(activeDevFilter);
      updateTopMixerChip();
    }
  };

  if (NG.MixerBridge) {
    NG.MixerBridge.on((ev, data) => {
      if (ev === 'status') {
        updateTopMixerChip();
        const st = $('#mStat');
        if (st && data.sync && data.sync.active) {
          st.innerHTML = `<i class="led" style="background:var(--cy);box-shadow:0 0 6px var(--cy)"></i><span>XR18 senkronize ediliyor… <b>${data.sync.done} / ${data.sync.total}</b></span>`;
        } else if (st && data.health === 'WEAK') {
          st.innerHTML = `<i class="led" style="background:var(--am);box-shadow:0 0 6px var(--am)"></i><span>${esc(data.healthMsg)}</span>`;
        } else if (st && data.health === 'RECONNECTING') {
          st.innerHTML = `<i class="led" style="background:var(--rd);box-shadow:0 0 6px var(--rd)"></i><span>${esc(data.healthMsg)}</span>`;
        }
      }
    });
    updateTopMixerChip();
  }
}

/* ---------------- Canlı (XR18) + Demo Ses Metre Motoru ---------------- */
let T0 = performance.now(), last = 0;
const hist = new Array(110).fill(0);
function dbToMeter01(db) {
  return clamp((db + 60) / 56, 0, 1);
}

function resolveKeyDb(c, keyCode) {
  const ks = String(keyCode || 'SELF').replace(/^MIX(\d+)$/, 'BUS$1');
  if (ks === 'SELF') return c._in;
  const chM = ks.match(/^CH(\d{2})$/);
  if (chM) {
    const srcCh = S.ch[+chM[1] - 1];
    if (srcCh) return srcCh._in;
  }
  const busM = ks.match(/^BUS(\d+)$/);
  if (busM) return (S.ch[0]._in + S.ch[1]._in) / 2;
  return c._in;
}
function getGateKeyDb(c) { return resolveKeyDb(c, c.gate && c.gate.keySrc); }
function getCompKeyDb(c) { return resolveKeyDb(c, c.comp && c.comp.key); }

function tick(now) {
  requestAnimationFrame(tick); if (now - last < 50) return; last = now;
  const t = (now - T0) / 1000;
  const br = NG.MixerBridge;
  const isLiveUdp = !!(br && br.mode === 'udp' && br.connected);
  const lm = br ? br.meters : null;

  S.ch.forEach((c, i) => {
    if (isLiveUdp && lm) {
      const sigDb = lm.live ? lm.ch[i] : -90;
      c._in = clamp(sigDb, -80, 0);
      const tgtLv = (c.mute || S.safeMute) ? 0 : dbToMeter01(c._in);
      c._lv += (tgtLv - c._lv) * (tgtLv > c._lv ? 0.7 : 0.35);
      const gGr = (lm.live && i < 16) ? lm.gateGr[i] : 0;
      const cGr = (lm.live && i < 16) ? lm.compGr[i] : 0;
      c._open = clamp(1 - gGr / Math.max(6, c.gate.range || 24), 0, 1);
      c._gr += (cGr - c._gr) * 0.6;
    } else {
      const demoBoost = S.mixer === 'demo' ? 6 : 0;
      let inDb = -28 + demoBoost + 12 * Math.sin(t * (0.9 + i * 0.11) + i) + 7 * Math.sin(t * 2.7 + i * 1.7) - 6 * Math.max(0, Math.sin(t * 0.4 + i * 2.3));
      c._in = clamp(inDb, -70, -2);
      c._lv += ((c.mute || S.safeMute ? 0 : clamp((c._in + 60) / 56, 0, 1)) - c._lv) * 0.6;
    }
  });
  if (!isLiveUdp) {
    S.ch.forEach(c => {
      const keyDb = getGateKeyDb(c);
      const outDb = gateOut(keyDb, c.gate);
      const atten = Math.max(0, keyDb - outDb);
      const tgtOpen = clamp(1 - atten / Math.max(3, c.gate.range || 24), 0, 1);
      const rate = tgtOpen > c._open ? 0.45 : 0.16;
      c._open += (tgtOpen - c._open) * rate;

      const cKeyDb = getCompKeyDb(c);
      const gr = c.comp.on ? Math.max(0, cKeyDb - compOutRaw(cKeyDb, c.comp)) : 0;
      c._gr += (gr - c._gr) * 0.5;
    });
  }

  $$('#strips .strip').forEach(el => {
    const fid = el.dataset.fid;
    const meta = getFaderMeta(fid);
    if (!meta) return;
    if (meta.kind === 'ch') {
      const c = S.ch[meta.chIdx];
      $('.fill', el).style.height = (c._lv * 94) + '%';
      $('.gr u', el).style.height = c.comp.on ? clamp(c._gr / 14, 0, 1) * 96 + '%' : '0';
      const s = $('.gsq s', el);
      if (c.gate.on) { s.style.display = 'block'; s.style.height = ((1 - c._open) * 100) + '%'; s.style.top = '0'; s.style.background = 'repeating-linear-gradient(#0b1a12 0 3px,transparent 3px 5px)'; }
      else s.style.display = 'none';
    } else if (isLiveUdp && lm) {
      let lv = 0;
      if (!meta.getMute() && !S.safeMute && lm.live) {
        if (meta.kind === 'bus') lv = dbToMeter01(lm.bus[meta.busIdx] ?? -90);
        else if (meta.kind === 'fx') lv = dbToMeter01(lm.fx[meta.fxIdx] ?? -90);
        else if (meta.kind === 'main') lv = dbToMeter01(Math.max(lm.lr[0], lm.lr[1]));
      }
      $('.fill', el).style.height = (lv * 92) + '%';
    } else {
      const lv = meta.getMute() || S.safeMute ? 0 : clamp(0.45 + 0.25 * Math.sin(t * 2.5), 0.1, 0.9);
      $('.fill', el).style.height = (lv * 90) + '%';
    }
  });

  const c = cur();
  if (isLiveUdp && lm) {
    let lvL = 0, lvR = 0;
    if (lm.live) {
      if (G.mTarget === 'main') {
        lvL = G.mmute ? 0 : dbToMeter01(lm.lr[0]);
        lvR = G.mmute ? 0 : dbToMeter01(lm.lr[1]);
      } else if (G.mTarget.startsWith('bus')) {
        const bi = +G.mTarget.slice(3);
        lvL = lvR = G.busMute[bi] ? 0 : dbToMeter01(lm.bus[bi]);
      } else if (G.mTarget.startsWith('fx')) {
        const fi = +G.mTarget.slice(2);
        lvL = lvR = G.fxMute[fi] ? 0 : dbToMeter01(lm.fx[fi]);
      }
    }
    $('#mmL').style.height = (lvL * 96) + '%';
    $('#mmR').style.height = (lvR * 96) + '%';
    $('#mGr').style.height = (lm.live ? clamp(lm.lrCompGr / 14, 0, 1) * 96 : 0) + '%';
  } else {
    const lv = (S.ch[0]._lv + S.ch[1]._lv) / 2 * 0.85 + 0.1;
    const l = clamp(lv + 0.05 * Math.sin(t * 3), 0.04, 1);
    $('#mmL').style.height = (G.mTarget === 'main' ? l : clamp(lv * 0.9, 0.04, 1)) * 96 + '%';
    $('#mmR').style.height = (l * 0.95) * 96 + '%';
    $('#mGr').style.height = (c.comp.on ? clamp(c._gr / 14, 0, 1) * 96 : 0) + '%';
  }

  const gmin = c.gate.on ? (1 - c._open) * c.gate.range : 0;
  $('#gateGrMini').style.height = clamp(gmin / 40, 0, 1) * 96 + '%';
  $('#compGrMini').style.height = clamp(c._gr / 14, 0, 1) * 96 + '%';
  $('#compGrTxt').textContent = 'GR -' + c._gr.toFixed(1);
  const mgGateDot = $('#mgGateDot');
  if (mgGateDot) {
    mgGateDot.style.display = c.gate.on ? '' : 'none';
    if (c.gate.on) {
      mgGateDot.setAttribute('cx', clamp((c._in + 80) / 80 * 100, 2, 98));
      mgGateDot.setAttribute('cy', clamp(60 - (gateOut(c._in, c.gate) + 80) / 80 * 60, 2, 58));
    }
  }
  const mgCompDot = $('#mgCompDot');
  if (mgCompDot) {
    mgCompDot.style.display = c.comp.on ? '' : 'none';
    if (c.comp.on) {
      mgCompDot.setAttribute('cx', clamp((c._in + 60) / 60 * 100, 2, 98));
      mgCompDot.setAttribute('cy', clamp(60 - (compOutRaw(c._in, c.comp) + 60) / 60 * 60, 2, 58));
    }
  }

  if (S.view === 'preamp') {
    const segs = $$('#preMeter i'), n = Math.round(c._lv * 18);
    segs.forEach((s, k) => s.style.background = k < n ? (k > 14 ? '#ff3b47' : k > 11 ? '#ffb81c' : '#2ee673') : '#0e1822');
  }
  if (S.view === 'gate') {
    const keyDb = getGateKeyDb(c);
    const isDuck = c.gate.mode === 'DUCK';
    const gx = (keyDb + 80) / 80 * 300, gy = 300 - (gateOut(keyDb, c.gate) + 80) / 80 * 300;
    const lvC = $('#gLive');
    lvC.setAttribute('cx', clamp(gx, 0, 300));
    lvC.setAttribute('cy', clamp(gy, 0, 300));
    lvC.setAttribute('fill', isDuck ? '#ff9f1c' : '#2ee673');
    $('#gateGrBig').style.height = clamp(gmin / 40, 0, 1) * 96 + '%';
    $('#gateGrVal').textContent = gmin >= 0.5 ? ('-' + Math.round(gmin)) : '0';
    const st = $('#gateStat');
    st.classList.remove('closed', 'ducking', 'bypass');
    if (!c.gate.on) {
      st.classList.add('bypass');
      $('#gsT').textContent = 'BYPASS · GATE KAPALI';
    } else if (isDuck) {
      const ducking = keyDb > c.gate.thr;
      st.classList.toggle('ducking', ducking);
      $('#gsT').textContent = ducking ? `DUCKING AKTİF · -${Math.round(gmin)} dB` : 'DUCKER HAZIR · SİNYAL GEÇİYOR';
    } else {
      const open = keyDb >= c.gate.thr;
      st.classList.toggle('closed', !open);
      $('#gsT').textContent = open ? 'GATE OPEN · SİNYAL GEÇİYOR' : 'GATE CLOSED · SİNYAL KESİLDİ';
    }
  }
  if (S.view === 'comp') {
    const p = c.comp, cKey = clamp(getCompKeyDb(c), -60, 0);
    const cx = (cKey + 60) / 60 * 300, cy = 300 - (compOut(cKey, p) + 60) / 60 * 300;
    const cLv = $('#cLive');
    cLv.setAttribute('cx', clamp(cx, 0, 300)); cLv.setAttribute('cy', clamp(cy, 0, 300));
    cLv.setAttribute('fill', p.mode === 'LIMITER' ? '#ff9f1c' : '#2ee673');
    $('#compGrBig').style.height = clamp(c._gr / 18, 0, 1) * 96 + '%';
    $('#compGrVal').textContent = c._gr >= 0.05 ? ('-' + c._gr.toFixed(1)) : '0.0';
    $('#grNow').textContent = c._gr >= 0.05 ? ('-' + c._gr.toFixed(1) + ' dB') : '0.0 dB';
    hist.push(c._gr); hist.shift();
    const hp = hist.map((v, k) => [k * 2, clamp(v / 18, 0, 1) * 20 + 2]);
    $('#grHist').innerHTML = `<path d="${mkPath(hp)}" fill="none" stroke="#ff9f1c" stroke-width="1.8" vector-effect="non-scaling-stroke"/>`;
  }
  if (S.view === 'peq') {
    const rects = $$('#rtaG rect'); let pk = 0, pi = 0;
    rects.forEach((rc, i) => {
      let v = 0;
      if (G.rta) {
        if (isLiveUdp && lm && lm.live) {
          // XR18 100-bant RTA'yı 31 ekrana eşle
          const rIdx = Math.min(99, Math.floor((i / 31) * 100));
          v = clamp((lm.rta[rIdx] + 75) / 70, 0.02, 0.96);
        } else {
          const f = 20 * Math.pow(10, i * 0.1), base = Math.exp(-Math.pow((i - 14) / 8, 2)) * 0.45 + 0.12;
          v = clamp(base + 0.18 * Math.sin(t * 4.2 + i * 0.7) + 0.1 * Math.cos(t * 7.1 + i * 1.3) + eqResp(f) / 40, 0.04, 0.92);
        }
      }
      if (v > pk) { pk = v; pi = i; }
      const hh = v * (PH - 22); rc.setAttribute('y', PH - 16 - hh); rc.setAttribute('height', Math.max(0, hh));
    });
    rects.forEach((rc, i) => rc.setAttribute('fill', i === pi ? '#ff3b47' : '#e6b800'));
    const f = 20 * Math.pow(10, pi * 0.1);
    $('#peqPeak').textContent = G.rta ? `RTA Source: ${chCode(S.sel)} · PEAK: ${hz(f)} (${(-30 + pk * 25).toFixed(1)} dB)` : 'RTA KAPALI';
  }
  if (S.view === 'automix' && typeof NG.updateAutomixMeters === 'function') {
    NG.updateAutomixMeters(t);
  }
}

/* ---------------- Navigasyon ---------------- */
function wireNav() {
  $$('#railTop .rb[data-view], #railBot .rb[data-view]').forEach(b => {
  b.onclick = () => setView(b.dataset.view);
});
  $$('#tabs .tab').forEach(b => b.onclick = () => NG.setScreen(b.dataset.screen));
  $('#phBack').onclick = () => NG.setScreen('processing');
  $('#prevCh').onclick = () => { S.sel = (S.sel + 17) % 18; syncBank(); NG.renderAll(); };
  $('#nextCh').onclick = () => { S.sel = (S.sel + 1) % 18; syncBank(); NG.renderAll(); };

  const stripBox = $('#strips');
  let isDown = false, startX = 0, scrollLeft = 0;
  stripBox.addEventListener('pointerdown', e => {
    if (e.target.closest('.ftrack,.mute,.pafl')) return;
    isDown = true; stripBox.dataset.dragged = '0'; stripBox.classList.add('scrolling');
    startX = e.pageX; scrollLeft = stripBox.scrollLeft;
  });
  window.addEventListener('pointermove', e => {
    if (!isDown) return;
    const dx = e.pageX - startX;
    if (Math.abs(dx) > 5) stripBox.dataset.dragged = '1';
    stripBox.scrollLeft = scrollLeft - dx;
  });
  window.addEventListener('pointerup', () => {
    if (!isDown) return; isDown = false; stripBox.classList.remove('scrolling');
    setTimeout(() => { stripBox.dataset.dragged = '0'; }, 30);
  });

  $$('#railBot [data-layer]').forEach(b => b.onclick = () => {
    const lyr = b.dataset.layer;
    $$('#railBot [data-layer]').forEach(x => x.classList.toggle('on', x === b));
    if (['inputs', 'mix', 'fx', 'mg', 'dca', 'c1', 'c2', 'c3'].includes(lyr)) {
      S.layer = lyr;
      NG.buildStrips();
      NG.renderAll();
    }
  });

  $('#clrPafl').onclick = () => {
    S.ch.forEach(c => c.pafl = false);
    G.mpafl = false; G.busPafl.fill(false); G.fxPafl.fill(false);
    if (NG.MixerBridge) NG.MixerBridge.clearSolo();
    renderStrips();
  };
  $('#safeMute').onclick = () => { S.safeMute = !S.safeMute; $('#safeMute').classList.toggle('on', S.safeMute); renderStrips(); };
  if ($('#btnReset')) {
    $('#btnReset').onclick = () => {
      const keep = { name: cur().name, color: cur().color, icon: cur().icon };
      Object.assign(cur(), mkCh(S.sel, keep));
      if (NG.MixerBridge) NG.MixerBridge.pushFullChannel(S.sel, cur());
      NG.renderAll();
    };
  }
  if ($('#btnCopy')) {
    $('#btnCopy').onclick = () => {
      if (S.view === 'gate') clipByBlock.gate = { from: chCode(S.sel), data: JSON.parse(JSON.stringify(cur().gate)) };
      else if (S.view === 'peq') clipByBlock.peq = { from: chCode(S.sel), data: JSON.parse(JSON.stringify(cur().eq)) };
      else if (S.view === 'comp') clipByBlock.comp = { from: chCode(S.sel), data: JSON.parse(JSON.stringify(cur().comp)) };
      updateCopyPasteBar();
    };
  }
  if ($('#btnPaste')) {
    $('#btnPaste').onclick = () => {
      const entry = clipByBlock[S.view];
      if (!entry) return;
      if (S.view === 'gate') {
        cur().gate = JSON.parse(JSON.stringify(entry.data));
        if (NG.MixerBridge) NG.MixerBridge.setGate(S.sel, cur().gate, true);
      } else if (S.view === 'peq') {
        cur().eq = JSON.parse(JSON.stringify(entry.data));
        if (NG.MixerBridge) NG.MixerBridge.pushFullChannel(S.sel, cur(), { peq: true });
      } else if (S.view === 'comp') {
        cur().comp = JSON.parse(JSON.stringify(entry.data));
        if (NG.MixerBridge) NG.MixerBridge.setComp(S.sel, cur().comp, true);
      }
      NG.renderAll();
    };
  }
  updateCopyPasteBar();
  if ($('#gateReset')) {
    $('#gateReset').onclick = () => {
      Object.assign(cur().gate, mkCh(S.sel).gate);
      if (NG.MixerBridge) NG.MixerBridge.setGate(S.sel, cur().gate, true);
      NG.renderAll();
    };
  }
  $('#compReset').onclick = () => {
    Object.assign(cur().comp, mkCh(S.sel).comp);
    if (NG.MixerBridge) NG.MixerBridge.setComp(S.sel, cur().comp, true);
    NG.renderAll();
  };
  $('#keyListen').onclick = e => e.currentTarget.classList.toggle('on');
  if ($('#compKeyListen')) {
    $('#compKeyListen').onclick = () => {
      G.scListen = !G.scListen;
      $('#compKeyListen').classList.toggle('on', G.scListen);
    };
  }
}

function syncBank() {
  const box = $('#strips');
  const el = $(`.strip[data-i="${S.sel}"]`, box);
  if (!box || !el) return;
  const targetLeft = el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2;
  box.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
}

/* ---------------- Başlat ---------------- */
buildStatic();
NG.buildStrips();
wireControls();
wireNav();
const ammBtn = $('[data-view="automix"]', $('#railTop')) || $('#btnAutomix');
if (ammBtn) ammBtn.onclick = () => setView('automix');
wireModal();
NG.renderAll();
requestAnimationFrame(tick);

/* ---------------- Automix (Dugan-Style Gain Sharing) ---------------- */
/* ---------------- Automix (Dugan-Style 8-CH AMM) ---------------- */
NG.renderAutomixInto = function(sel) {
  const host = $(sel);
  if (!host) return;

  if (!S.automix) {
    S.automix = { on: true, mode: 'GAIN SHARING', bank: 0 };
  }
  const ax = S.automix;

  const defaultCols = ['#2ee673', '#f5b82e', '#2684ff', '#9b59b6', '#00bcd4', '#e74c3c', '#2ecc71', '#f1c40f'];
  S.ch.forEach((c, idx) => {
    if (typeof c.amixW !== 'number') c.amixW = 0;
    if (!c.color) c.color = defaultCols[idx % defaultCols.length];
  });

  const startIdx = ax.bank === 0 ? 0 : 8;
  const slice = S.ch.slice(startIdx, startIdx + 8);
  const xCount = slice.filter(c => c.amix === 'X').length;
  const yCount = slice.filter(c => c.amix === 'Y').length;
  const openCount = ax.on ? (xCount + yCount) : 0;

  host.innerHTML = `
    <div style="display:flex;flex-direction:column;height:100%;gap:6px;overflow:hidden;user-select:none;">
      <!-- ÜST KONTROL ÇUBUĞU -->
      <div style="display:flex;align-items:center;gap:6px;flex:none;height:30px;">
        <button id="axMasterOn" style="height:28px;padding:0 14px;border-radius:5px;font-weight:900;font-size:10px;cursor:pointer;
          background:${ax.on ? '#0e3a20' : '#18222f'};
          border:1.5px solid ${ax.on ? '#2ee673' : '#32465e'};
          color:${ax.on ? '#2ee673' : '#8fa6bd'};
          box-shadow:${ax.on ? '0 0 10px rgba(46,230,115,.22)' : 'none'};">
          ● ${ax.on ? 'AMM ON' : 'AMM OFF'}
        </button>

        <div id="axModeBtn" style="height:28px;padding:0 12px;border-radius:5px;display:flex;align-items:center;font-weight:800;font-size:9.5px;letter-spacing:.4px;cursor:pointer;
          background:#0c141e;border:1px solid #1e324a;color:#4da6ff;">
          ${ax.mode}
        </div>

        <button id="axAllX" style="height:28px;padding:0 11px;border-radius:5px;font-weight:900;font-size:9.5px;cursor:pointer;
          background:#0e331d;border:1px solid #2ee673;color:#2ee673;">
          TÜMÜ X (ON)
        </button>

        <button id="axSplitXY" style="height:28px;padding:0 11px;border-radius:5px;font-weight:900;font-size:9.5px;cursor:pointer;
          background:#0c2238;border:1px solid #2684ff;color:#5cb3ff;">
          1–4 X | 5–8 Y
        </button>

        <button id="axAllOff" style="height:28px;padding:0 11px;border-radius:5px;font-weight:900;font-size:9.5px;cursor:pointer;
          background:#381216;border:1px solid #ff3b47;color:#ff6b74;">
          TÜMÜ OFF
        </button>

        <div style="margin-left:auto;display:flex;align-items:center;gap:6px;">
          <div style="display:flex;gap:3px;">
            <button data-axbank="0" style="height:26px;padding:0 8px;border-radius:4px;font-size:9px;font-weight:900;cursor:pointer;
              background:${ax.bank === 0 ? '#12324d' : '#0b1119'};border:1px solid ${ax.bank === 0 ? '#1ec8ff' : '#1e2d3f'};color:${ax.bank === 0 ? '#1ec8ff' : '#7b92aa'};">CH 1–8</button>
            <button data-axbank="1" style="height:26px;padding:0 8px;border-radius:4px;font-size:9px;font-weight:900;cursor:pointer;
              background:${ax.bank === 1 ? '#12324d' : '#0b1119'};border:1px solid ${ax.bank === 1 ? '#1ec8ff' : '#1e2d3f'};color:${ax.bank === 1 ? '#1ec8ff' : '#7b92aa'};">CH 9–16</button>
          </div>

          <div style="height:28px;padding:0 12px;border-radius:5px;background:#090f17;border:1px solid #1c2c3d;
            display:flex;align-items:center;gap:8px;font-family:var(--mono);font-size:9.5px;font-weight:800;color:#4da6ff;">
            <span>8-CH AMM</span><span style="color:#26384d;">|</span>
            <span>X: ${xCount}</span><span style="color:#26384d;">|</span>
            <span>Y: ${yCount}</span><span style="color:#26384d;">|</span>
            <span style="color:#2ee673;">AÇIK MİK: ${openCount}</span>
          </div>
        </div>
      </div>

      <!-- 8 KANAL ŞERİDİ -->
      <div style="flex:1;display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px;min-height:0;">
        ${slice.map((c, offset) => {
          const i = startIdx + offset;
          const grp = c.amix || '';
          const active = !!grp && ax.on;
          const w = c.amixW || 0;
          const wPct = clamp(((w + 12) / 24) * 100, 0, 100);
          const frameBorder = active ? '#2ee673' : '#b82832';
          const frameBg = active ? 'linear-gradient(180deg,#0b1716 0%,#081014 100%)' : 'linear-gradient(180deg,#160d12 0%,#0b0e14 100%)';
          const hdrCol = c.color || defaultCols[offset];

          return `
            <div data-axstrip="${i}" style="display:flex;flex-direction:column;justify-content:space-between;min-height:0;
              border:1.5px solid ${frameBorder};border-radius:7px;background:${frameBg};padding:5px;gap:4px;">

              <!-- KANAL BAŞLIK BANTI -->
              <div style="height:22px;border-radius:4px;background:${hdrCol};color:#061018;font-weight:900;font-size:10px;
                display:flex;align-items:center;justify-content:center;letter-spacing:.3px;flex:none;box-shadow:inset 0 1px 0 rgba(255,255,255,.35);">
                ${chCode(i)}
              </div>

              <!-- ORTA ALAN: SOLDA X/Y + ÖLÇEK, SAĞDA METER -->
              <div style="flex:1;display:flex;gap:5px;min-height:0;padding:2px 2px 0;">
                <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;">
                  <div style="display:flex;flex-direction:column;gap:4px;">
                    <button data-axgrp="X" data-i="${i}" style="height:24px;border-radius:4px;font-weight:900;font-size:10px;cursor:pointer;
                      background:${grp === 'X' ? '#1382d6' : '#0f1c2b'};
                      border:1.5px solid ${grp === 'X' ? '#6ec2ff' : '#1f354d'};
                      color:${grp === 'X' ? '#fff' : '#4d88c4'};">X</button>
                    <button data-axgrp="Y" data-i="${i}" style="height:24px;border-radius:4px;font-weight:900;font-size:10px;cursor:pointer;
                      background:${grp === 'Y' ? '#c97a10' : '#1c1810'};
                      border:1.5px solid ${grp === 'Y' ? '#ffca6e' : '#3d3018'};
                      color:${grp === 'Y' ? '#fff' : '#b88635'};">Y</button>
                  </div>

                  <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;font-size:7px;font-weight:900;line-height:1;padding-right:1px;">
                    <span style="color:#ff4d57;">MAX</span>
                    <span style="color:#f5b82e;">MID</span>
                    <span style="color:#2ee673;">LOW</span>
                  </div>
                </div>

                <!-- DİKEY DUGAN GAIN METER -->
                <div style="width:28px;background:#060a10;border:1px solid #1b2838;border-radius:4px;position:relative;overflow:hidden;flex:none;">
                  <div style="position:absolute;inset:0;background:repeating-linear-gradient(180deg,transparent 0,transparent 24%,#14202e 25%);pointer-events:none;"></div>
                  <div class="ax-mfill" style="position:absolute;left:2px;right:2px;bottom:2px;height:${active ? '45%' : '0%'};border-radius:2px;
                    background:linear-gradient(0deg,#2ee673 0%,#2ee673 48%,#f5b82e 78%,#ff3b47 100%);transition:height .08s linear;"></div>
                  <div class="ax-mcap" style="position:absolute;left:2px;right:2px;bottom:${active ? '47%' : '2px'};height:2px;
                    background:${active ? '#e6f4ff' : 'transparent'};transition:bottom .08s linear;"></div>
                  <div class="ax-mpeak" style="position:absolute;left:2px;right:2px;bottom:${active ? '66%' : '2px'};height:2px;
                    background:${active ? (grp === 'Y' ? '#f5b82e' : '#1ec8ff') : 'transparent'};"></div>
                </div>
              </div>

              <!-- KAZANÇ / BYPASS OKUMASI -->
              <div class="ax-dbread" style="text-align:center;font-family:var(--mono);font-size:9.5px;font-weight:900;height:14px;line-height:14px;flex:none;
                color:${active ? '#2ee673' : '#e03e48'};">
                ${active ? '0.0 dB' : 'BYPASS'}
              </div>

              <!-- ON (X/Y) / OFF BUTONU -->
              <button data-axtoggle="${i}" style="height:24px;border-radius:4px;font-weight:900;font-size:9.5px;cursor:pointer;flex:none;
                background:${active ? '#127a3d' : '#7a1921'};
                border:1.5px solid ${active ? '#2ee673' : '#e03e48'};
                color:#fff;">
                ● ${active ? `ON (${grp})` : 'OFF'}
              </button>

              <!-- ALT PRIORITY WEIGHT SLIDER -->
              <div data-axw="${i}" style="background:#080d14;border:1px solid #1a2736;border-radius:4px;padding:4px 5px 5px;cursor:ew-resize;flex:none;">
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:8px;font-weight:900;margin-bottom:4px;">
                  <span style="color:#7c93ab;">WEIGHT</span>
                  <span class="ax-wval" style="font-family:var(--mono);color:${active ? '#2ee673' : '#ff4d57'};">${w >= 0 ? '+' : ''}${w.toFixed(1)}dB</span>
                </div>
                <div style="position:relative;height:10px;display:flex;align-items:center;">
                  <div style="width:100%;height:5px;border-radius:3px;background:#121b26;overflow:hidden;">
                    <div class="ax-wfill" style="width:${wPct}%;height:100%;background:${active ? 'linear-gradient(90deg,#116634,#2ee673)' : 'linear-gradient(90deg,#6e161d,#e03e48)'};"></div>
                  </div>
                  <div class="ax-wthumb" style="position:absolute;left:calc(${wPct}% - 7px);width:14px;height:9px;border-radius:5px;
                    background:#ffffff;box-shadow:0 1px 4px rgba(0,0,0,.75);"></div>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  // Üst bar olayları
  $('#axMasterOn', host).onclick = () => {
    ax.on = !ax.on;
    if (NG.MixerBridge) NG.MixerBridge.setAutomixEnable(ax.on);
    NG.renderAutomixInto(sel);
  };
  $('#axModeBtn', host).onclick = () => { ax.mode = ax.mode === 'GAIN SHARING' ? 'LAST MIC HOLD' : 'GAIN SHARING'; NG.renderAutomixInto(sel); };

  $('#axAllX', host).onclick = () => {
    for (let k = startIdx; k < startIdx + 8; k++) {
      S.ch[k].amix = 'X';
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(k, 'X');
    }
    ax.on = true;
    if (NG.MixerBridge) NG.MixerBridge.setAutomixEnable(true);
    NG.renderAutomixInto(sel);
    NG.renderAll();
  };

  $('#axSplitXY', host).onclick = () => {
    for (let k = 0; k < 8; k++) {
      const g = k < 4 ? 'X' : 'Y';
      S.ch[startIdx + k].amix = g;
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(startIdx + k, g);
    }
    ax.on = true;
    if (NG.MixerBridge) NG.MixerBridge.setAutomixEnable(true);
    NG.renderAutomixInto(sel);
    NG.renderAll();
  };

  $('#axAllOff', host).onclick = () => {
    for (let k = startIdx; k < startIdx + 8; k++) {
      S.ch[k].amix = '';
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(k, '');
    }
    NG.renderAutomixInto(sel);
    NG.renderAll();
  };

  $$('[data-axbank]', host).forEach(b => b.onclick = () => {
    ax.bank = +b.dataset.axbank;
    NG.renderAutomixInto(sel);
  });

  // Kanal içi X / Y ve ON/OFF butonları
  $$('[data-axgrp]', host).forEach(btn => btn.onclick = () => {
    const idx = +btn.dataset.i;
    const g = btn.dataset.axgrp;
    S.ch[idx].amix = S.ch[idx].amix === g ? '' : g;
    if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(idx, S.ch[idx].amix);
    NG.renderAutomixInto(sel);
    NG.renderAll();
  });

  $$('[data-axtoggle]', host).forEach(btn => btn.onclick = () => {
    const idx = +btn.dataset.axtoggle;
    S.ch[idx].amix = S.ch[idx].amix ? '' : 'X';
    if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(idx, S.ch[idx].amix);
    NG.renderAutomixInto(sel);
    NG.renderAll();
  });

  // Yatay WEIGHT slider sürükleme (DOM'u yıkmadan akıcı güncelleme + XR18 OSC)
  $$('[data-axw]', host).forEach(el => {
    let dr = false;
    const idx = +el.dataset.axw;
    const upd = e => {
      const r = el.getBoundingClientRect();
      const t = clamp((e.clientX - r.left - 6) / (r.width - 12), 0, 1);
      const w = clamp(Math.round((-12 + t * 24) * 2) / 2, -12, 12);
      S.ch[idx].amixW = w;
      const pct = clamp(((w + 12) / 24) * 100, 0, 100);
      const valEl = $('.ax-wval', el);
      const fillEl = $('.ax-wfill', el);
      const thumbEl = $('.ax-wthumb', el);
      if (valEl) valEl.textContent = `${w >= 0 ? '+' : ''}${w.toFixed(1)}dB`;
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (thumbEl) thumbEl.style.left = `calc(${pct}% - 7px)`;
      if (NG.MixerBridge) NG.MixerBridge.setAutomixWeight(idx, w);
    };
    el.addEventListener('pointerdown', e => { dr = true; el.setPointerCapture(e.pointerId); upd(e); });
    el.addEventListener('pointermove', e => { if (dr) upd(e); });
    const end = () => { dr = false; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  });

  NG.updateAutomixMeters();
};

NG.updateAutomixMeters = function() {
  const host = $('#v-automix');
  if (!host || !S.automix) return;
  const ax = S.automix;
  const startIdx = ax.bank === 0 ? 0 : 8;

  // Grup bazlı Dugan Gain Sharing hesaplaması
  const groupEnergy = { X: 0.0001, Y: 0.0001 };
  for (let k = 0; k < 8; k++) {
    const c = S.ch[startIdx + k];
    if (!c || !c.amix || !ax.on) continue;
    const lin = Math.pow(10, ((c._in || -40) + (c.amixW || 0)) / 20);
    groupEnergy[c.amix] += lin;
  }

  $$('[data-axstrip]', host).forEach(card => {
    const idx = +card.dataset.axstrip;
    const c = S.ch[idx];
    const active = !!(c && c.amix && ax.on);
    const fill = $('.ax-mfill', card);
    const cap = $('.ax-mcap', card);
    const peak = $('.ax-mpeak', card);
    const dbEl = $('.ax-dbread', card);
    if (!fill || !dbEl) return;

    if (!active) {
      fill.style.height = '0%';
      cap.style.bottom = '2px';
      peak.style.bottom = '2px';
      dbEl.textContent = 'BYPASS';
      dbEl.style.color = '#e03e48';
      return;
    }

    const lin = Math.pow(10, ((c._in || -40) + (c.amixW || 0)) / 20);
    const share = clamp(lin / groupEnergy[c.amix], 0.04, 1);
    const gainDb = clamp(20 * Math.log10(share), -28, 3);
    const barPct = clamp(((gainDb + 28) / 31) * 86 + 8, 8, 94);
    const peakPct = clamp(barPct + 14, 12, 96);

    fill.style.height = barPct.toFixed(1) + '%';
    cap.style.bottom = (barPct + 1.5).toFixed(1) + '%';
    peak.style.bottom = peakPct.toFixed(1) + '%';

    dbEl.textContent = (gainDb > 0 ? '+' : '') + gainDb.toFixed(1) + ' dB';
    dbEl.style.color = gainDb > -6 ? '#2ee673' : (gainDb > -16 ? '#f5b82e' : '#4da6ff');
  });
};
})();