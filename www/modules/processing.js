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

/* ---------------- Alt Fader Bankası (Inputs veya Custom 1-3) ---------------- */
function getLayerFaderIds() {
  if (S.layer === 'c1' || S.layer === 'c2' || S.layer === 'c3') {
    return S.custom[S.layer];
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
    }, () => {
      if (meta.kind === 'ch') { S.sel = meta.chIdx; NG.renderAll(); }
    });

    $('.mute', el).onclick = e => {
      e.stopPropagation();
      meta.toggleMute();
      renderStrips();
      if (meta.kind !== 'ch') renderMaster();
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
    b.onclick = () => { G.mTarget = b.dataset.mt; renderMaster(); };
    g.appendChild(b);
  });
  $('#mainSel').onclick = () => { G.mTarget = 'main'; renderMaster(); };

  const getCurMasterDb = () => {
    if (G.mTarget === 'main') return G.mdb;
    if (G.mTarget.startsWith('fx')) return G.fxDb[+G.mTarget.slice(2)];
    return G.busDb[+G.mTarget.slice(3)];
  };
  const setCurMasterDb = v => {
    if (G.mTarget === 'main') G.mdb = v;
    else if (G.mTarget.startsWith('fx')) G.fxDb[+G.mTarget.slice(2)] = v;
    else G.busDb[+G.mTarget.slice(3)] = v;
  };

  bindFader($('#mTrack'), getCurMasterDb, v => { setCurMasterDb(v); renderMaster(); renderStrips(); });
  $('#mMute').onclick = () => {
    if (G.mTarget === 'main') G.mmute = !G.mmute;
    else if (G.mTarget.startsWith('fx')) { const k = +G.mTarget.slice(2); G.fxMute[k] = !G.fxMute[k]; }
    else { const k = +G.mTarget.slice(3); G.busMute[k] = !G.busMute[k]; }
    renderMaster(); renderStrips();
  };
  $('#sendsFdr').onclick = () => { G.sendsFdr = !G.sendsFdr; renderMaster(); };

  const dd = $('#dotsMg'); for (let k = 0; k < 4; k++) { const e = document.createElement('i'); e.className = 'd'; e.textContent = k + 1; e.onclick = () => { cur().mg[k] ^= 1; NG.renderAll(); }; dd.appendChild(e); }

  const dc = $('#dotsCl');
  ['c1', 'c2', 'c3'].forEach((ck, k) => {
    const e = document.createElement('i');
    e.className = 'd';
    e.textContent = 'C' + (k + 1);
    e.title = `Custom ${k + 1} katmanına ekle/çıkar`;
    e.onclick = () => {
      const fid = 'ch:' + S.sel;
      const arr = S.custom[ck];
      const pos = arr.indexOf(fid);
      if (pos !== -1) arr.splice(pos, 1);
      else arr.push(fid);
      if (S.layer === ck) NG.buildStrips();
      NG.renderAll();
    };
    dc.appendChild(e);
  });

  const dca = $('#dcaCircs'); for (let k = 0; k < 4; k++) { const b = document.createElement('button'); b.className = 'circ dca'; b.textContent = k + 1; b.onclick = e => { e.stopPropagation(); cur().dca[k] ^= 1; NG.renderAll(); }; dca.appendChild(b); }
  const mg = $('#mgSqs'); for (let k = 0; k < 4; k++) { const b = document.createElement('button'); b.className = 'sqb'; b.textContent = k + 1; b.onclick = e => { e.stopPropagation(); cur().mg[k] ^= 1; NG.renderAll(); }; mg.appendChild(b); }
  const bb = $('#busBars');
  for (let k = 0; k < 10; k++) { const r = document.createElement('div'); r.className = 'bb'; r.innerHTML = `<span>${k < 6 ? 'B' + (k + 1) : 'F' + (k - 5)}</span><i><u></u></i>`; bb.appendChild(r); }

  const pm = $('#preMeter'); for (let k = 0; k < 18; k++) pm.appendChild(document.createElement('i'));
  const pr = $('#namePresets'); [['VOKAL', '🎤'], ['KÜRSÜ', '🎤'], ['SAZ', '🎸'], ['GİTAR', '🎸'], ['HDMI/PC', '💻']].forEach(([n, ic]) => {
    const b = document.createElement('button'); b.textContent = n; b.onclick = () => { $('#nameIn').value = n; cur().icon = ic; }; pr.appendChild(b);
  });
  const sw = $('#swatches');
  const none = document.createElement('button'); none.className = 'sw none'; none.textContent = 'NÖTR'; none.onclick = () => { cur().color = null; NG.renderAll(); }; sw.appendChild(none);
  COLORS.forEach(c => { const b = document.createElement('button'); b.className = 'sw'; b.style.background = c; b.dataset.c = c; b.onclick = () => { cur().color = c; NG.renderAll(); }; sw.appendChild(b); });
  for (let k = 0; k < 4; k++) {
    const a = document.createElement('button'); a.className = 'chipb dca'; a.textContent = 'DCA ' + (k + 1); a.onclick = () => { cur().dca[k] ^= 1; NG.renderAll(); }; $('#dcaAssign').appendChild(a);
    const m = document.createElement('button'); m.className = 'chipb mg'; m.textContent = 'MG ' + (k + 1); m.onclick = () => { cur().mg[k] ^= 1; NG.renderAll(); }; $('#mgAssign').appendChild(m);
  }
  $('#nameSave').onclick = () => { const v = $('#nameIn').value.trim().toUpperCase(); if (v) cur().name = v; NG.renderAll(); };
  $('#insSlots').innerHTML = ''; INSERT_FX.forEach((n, k) => { const b = document.createElement('button'); b.className = 'chipb'; b.innerHTML = `FX ${k + 1}<small>${n}</small>`; b.onclick = () => { cur().insSlot = k; cur().insOn = true; NG.renderAll(); }; b.dataset.slot = k; $('#insSlots').appendChild(b); });
  $('#insClear').onclick = () => { cur().insSlot = -1; cur().insOn = false; NG.renderAll(); };

  [['EXP2', 'EXP 2:1'], ['EXP3', 'EXP 3:1'], ['EXP4', 'EXP 4:1'], ['GATE', 'GATE'], ['DUCK', 'DUCKER']].forEach(([v, l]) => {
    const b = document.createElement('button'); b.textContent = l; b.dataset.m = v; b.onclick = () => { cur().gate.mode = v; NG.renderAll(); }; $('#gateModes').appendChild(b);
  });

  const br = $('#busRows'), fr = $('#fxRows');
  for (let k = 0; k < 6; k++) br.appendChild(sendRow('bus', k));
  for (let k = 0; k < 4; k++) fr.appendChild(sendRow('fx', k));

  buildPeq();
  buildGateComp();
  initDropdownsAndCompPages();
  NG.wireRouting();
}

function sendRow(kind, k) {
  const r = document.createElement('div'); r.className = 'srow' + (kind === 'fx' ? ' fxr' : (k >= 4 ? ' amb' : ''));
  const nm = kind === 'bus' ? `BUS ${k + 1}<small>${BUS_NAMES[k]}</small>` : `FX ${k + 1} · ${FX_NAMES[k][0]}<small>${FX_NAMES[k][1]}</small>`;
  r.innerHTML = `<div class="nm">${nm}</div><button class="tp">TAP</button><button class="sel"></button><div class="lv"><u></u><span></span></div><button class="on">ON</button>`;
  const sd = () => cur().sends[kind][k];
  $('.sel', r).onclick = () => { const s = sd(); if (kind === 'bus') s.tap = TAPS[(TAPS.indexOf(s.tap) + 1) % TAPS.length]; else s.tap = s.tap === 'POST' ? 'PRE' : 'POST'; renderSends(); };
  $('.on', r).onclick = () => { sd().on = !sd().on; NG.renderAll(); };
  const lv = $('.lv', r); let dr = false;
  const up = e => { const b = lv.getBoundingClientRect(), t = clamp((e.clientX - b.left) / b.width, 0, 1); let db = -60 + t * 70; if (db < -57) db = -100; sd().db = Math.round(db * 2) / 2; NG.renderAll(); };
  lv.addEventListener('pointerdown', e => { dr = true; lv.setPointerCapture(e.pointerId); up(e); });
  lv.addEventListener('pointermove', e => { if (dr) up(e); });
  lv.addEventListener('pointerup', () => dr = false);
  return r;
}

function initDropdownsAndCompPages() {
  const ddData = {
    scType:  { path: 'comp.scType',  lbl: '#scTypeLbl', items: ['HPF', 'LPF', 'BPF', 'PEAK'] },
    scKey:   { path: 'comp.key',     lbl: '#scKeyLbl',  items: ['SELF', 'CH01', 'CH02', 'MIX1', 'MIX2'] },
    gateFlt: { path: 'gate.fltType', lbl: '#gFlt',      items: ['HPF', 'LPF', 'BPF'] },
    gateKey: { path: 'gate.keySrc',  lbl: '#gKey',      items: ['SELF', 'CH01', 'CH02', 'MIX1'] }
  };
  Object.entries(ddData).forEach(([k, cfg]) => {
    const menu = document.getElementById('dd-' + k);
    if (!menu) return;
    menu.innerHTML = cfg.items.map(v => `<button data-v="${v}">${v}</button>`).join('');
    menu.addEventListener('click', e => {
      const btn = e.target.closest('button'); if (!btn) return;
      const val = btn.dataset.v; setP(cfg.path, val);
      document.querySelector(cfg.lbl).textContent = val + ' ▾';
      menu.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.v === val));
      menu.classList.remove('open'); NG.renderAll();
    });
  });
  document.addEventListener('click', e => {
    const trigger = e.target.closest('.dd-btn');
    document.querySelectorAll('.dd-menu').forEach(m => {
      if (trigger && m.id === 'dd-' + trigger.dataset.dd) m.classList.toggle('open');
      else m.classList.remove('open');
    });
  });
  const setCompPage = idx => {
    S.page.comp = (idx + 2) % 2;
    $$('.cpage').forEach(p => p.classList.toggle('on', +p.dataset.cpage === S.page.comp));
    const lbl = $('#compPageLbl'); if (lbl) lbl.textContent = (S.page.comp + 1) + ' / 2';
  };
  $('#compPrev').onclick = () => setCompPage(S.page.comp - 1);
  $('#compNext').onclick = () => setCompPage(S.page.comp + 1);
}

function wireControls() {
  $$('[data-ctl]').forEach(el => {
    let dr = false;
    const up = e => {
      const b = el.getBoundingClientRect(), t = clamp((e.clientX - b.left) / b.width, 0, 1);
      const mn = +el.dataset.min, mx = +el.dataset.max, log = el.dataset.log === '1';
      let v = fromT(t, mn, mx, log); const st = parseFloat(el.dataset.step);
      v = st ? Math.round(v / st) * st : (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
      setP(el.dataset.ctl, clamp(v, mn, mx)); NG.renderAll();
    };
    el.addEventListener('pointerdown', e => { dr = true; el.classList.add('drag'); el.setPointerCapture(e.pointerId); up(e); });
    el.addEventListener('pointermove', e => { if (dr) up(e); });
    const end = () => { dr = false; el.classList.remove('drag'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  });
  document.addEventListener('click', e => {
    const tg = e.target.closest('[data-tog]'); if (tg) { e.stopPropagation(); const p = tg.dataset.tog; setP(p, !getP(p)); NG.renderAll(); return; }
    const op = e.target.closest('[data-opt]');
    if (op) {
      e.stopPropagation(); const p = op.dataset.opt, v = op.dataset.val;
      if (p === 'comp.scOn') setP(p, getP(p) ? 0 : 1);
      else if (op.classList.contains('two')) { const cu = getP(p); setP(p, p === 'comp.knee' ? (cu === 'HARD' ? 'SOFT' : 'HARD') : (cu === 'COMP' ? 'LIMITER' : 'COMP')); }
      else if (p === 'amix') setP(p, getP(p) === v ? '' : v);
      else if (p === 'src' && S.sel >= 16 && v === 'USB B') {
        S.ch[16].src = 'USB B';
        S.ch[17].src = 'USB B';
      }
      else setP(p, v);
      NG.renderAll();
    }
    const go = e.target.closest('[data-go]'); if (go && !e.target.closest('button,.pantrack')) setView(go.dataset.go);
  });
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
    const mt = meta.getMute() || S.safeMute;
    const isSel = meta.kind === 'ch' ? (meta.chIdx === S.sel) : (G.mTarget === fid.replace(':', ''));

    el.classList.toggle('sel', isSel);
    el.classList.toggle('m', mt);
    el.style.setProperty('--sc', meta.color);

    const cap = $('.cap', el);
    cap.style.top = topCss(dbToT(db));
    cap.style.setProperty('--cc', mt ? '#ff3b47' : meta.color);

    $('.mute', el).classList.toggle('on', mt);
    $('.pafl', el).classList.toggle('on', meta.getPafl());
    $('.sname', el).innerHTML = `${meta.icon ? meta.icon + ' ' : ''}${meta.name}`;
    $('.dbv', el).textContent = dbTxt(db);
    $('.dbv', el).style.color = isSel ? 'var(--cy)' : (mt ? '' : '#fff');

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
  $('#sendsFdr').classList.toggle('on', G.sendsFdr);
}

NG.renderControls = function() {
  const c = cur();
  $$('[data-bind]').forEach(el => { const p = el.dataset.bind, v = getP(p); el.textContent = FMT[el.dataset.fmt](v, p); });
  $$('[data-ctl]').forEach(el => {
    const p = el.dataset.ctl, v = getP(p), t = clamp(toT(v, +el.dataset.min, +el.dataset.max, el.dataset.log === '1'), 0, 1);
    const val = $('.val', el); if (val) val.textContent = FMT[el.dataset.fmt](v, p);
    const u = $('.bar u', el); if (u) u.style.width = (t * 100) + '%';
    const nd = $('#panNeedle'); if (el.classList.contains('pantrack') && nd) nd.style.left = (t * 100) + '%';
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
      const other = p === 'comp.knee' ? (v === 'HARD' ? 'SOFT KNEE' : 'HARD KNEE') : (v === 'COMP' ? 'LIMITER' : 'COMP');
      el.innerHTML = `<small>${p === 'comp.knee' ? 'KNEE' : 'TYPE'}</small><b>${v}</b><em>${other}</em>`;
    }
    el.classList.toggle('on', on);
  });

  $('#chTitle').textContent = `${c.icon ? c.icon + ' ' : ''}${chCode(S.sel)} · ${c.name}`;
  $('#nameIn').value !== c.name && document.activeElement !== $('#nameIn') && ($('#nameIn').value = c.name);
  $$('#dotsMg .d').forEach((e, k) => e.classList.toggle('on', !!c.mg[k]));
  $$('#dotsCl .d').forEach((e, k) => e.classList.toggle('on', S.custom['c' + (k + 1)].includes('ch:' + S.sel)));
  $$('#dcaCircs .circ').forEach((e, k) => e.classList.toggle('on', !!c.dca[k]));
  $$('#mgSqs .sqb').forEach((e, k) => e.classList.toggle('on', !!c.mg[k]));
  $$('#dcaAssign .chipb').forEach((e, k) => e.classList.toggle('on', !!c.dca[k]));
  $$('#mgAssign .chipb').forEach((e, k) => e.classList.toggle('on', !!c.mg[k]));
  $$('#swatches .sw').forEach(e => e.classList.toggle('on', (e.dataset.c || null) === c.color));
  $$('#insSlots .chipb').forEach(e => e.classList.toggle('on', c.insOn && +e.dataset.slot === c.insSlot));
  $$('#gateModes button').forEach(b => b.classList.toggle('on', b.dataset.m === c.gate.mode));
  $('#gateModeLbl').textContent = c.gate.mode;
  $('#dlyDist').textContent = (c.dlyMs * 0.343).toFixed(2) + ' m  /  ' + (c.dlyMs * 0.343 * 3.281).toFixed(1) + ' ft';
  $('#gainFill').style.height = (clamp(toT(c.gain, -12, 60), 0, 1) * 96) + '%';
  $('#lcFill').style.height = (clamp(toT(c.lcFreq, 20, 400, true), 0, 1) * 96) + '%';
  $('#lcBtn').textContent = 'LOW CUT · ' + Math.round(c.lcFreq) + ' Hz';
  $('#gateThrKnob').style.top = (clamp(-c.gate.thr / 80, 0, 1) * 82) + '%';
  $('#compThrKnob').style.top = (clamp(-c.comp.thr / 60, 0, 1) * 82) + '%';
  $('#gKey').textContent = (c.gate.keySrc || 'SELF') + ' ▾';
  $('#gFlt').textContent = (c.gate.fltType || 'HPF') + ' ▾';
  $('#scTypeLbl').textContent = (c.comp.scType || 'HPF') + ' ▾';
  $('#scKeyLbl').textContent = (c.comp.key || 'SELF') + ' ▾';
  $('#mainAssign').classList.add('on');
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
    $('span', r).style.color = t > 0 ? u.style.background : '';
  });
}

function renderPages() {
  $$('#v-preamp .page').forEach(p => p.classList.toggle('on', +p.dataset.page === S.page.preamp));
  const tag = $('#preTagL'); const p = S.page.preamp;
  tag.parentNode.style.right = p === 0 ? '2px' : 'auto'; tag.parentNode.style.left = p === 0 ? 'auto' : '2px';
  tag.innerHTML = p === 0 ? 'DELAY<br>LINK/INS' : 'INPUT<br>MAIN';
}

NG.renderAll = function() {
  renderStrips(); renderMaster(); NG.renderControls(); renderSends(); renderPages(); drawGateComp(); drawPeq();
};

function setView(v) {
  S.view = v;
  $$('#panel .view').forEach(el => el.classList.toggle('on', el.id === 'v-' + v));
  $$('#railTop .rb').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  $('#center').classList.toggle('detail', v !== 'overview');
  app.classList.toggle('detail', v !== 'overview');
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
      if (s === 'access') S.settings.activeTab = isAdminUser() ? 'users' : 'system';
      else if (s === 'setup' && S.settings.activeTab === 'users') S.settings.activeTab = 'system';
    }
    NG.renderSettings();
  }
  else if (s !== 'processing') { $('#phTitle').textContent = s.toUpperCase(); }
};

/* ---------------- Grafikler (Gate / Comp / PEQ) ---------------- */
const gateOut = (i, g) => i < g.thr ? Math.max(-80, i - g.range) : i;
const compOut = (i, c) => i < c.thr ? i : c.thr + (i - c.thr) / c.ratio;
function mkPath(arr) { return arr.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '); }

function buildGateComp() {
  $('#gateBig').innerHTML = '<g id="gGrid"></g><path id="gFill" fill="rgba(46,230,115,.15)"/><path id="gLine" fill="none" stroke="#2ee673" stroke-width="2.5" vector-effect="non-scaling-stroke"/><circle id="gThr" r="5" fill="#fff" stroke="#ff9f1c" stroke-width="2"/><text id="gThrT" fill="#ff9f1c" font-size="11" font-weight="800"></text><text id="gRngT" fill="#ff6b74" font-size="11" font-weight="800"></text><circle id="gLive" r="4" fill="#2ee673"/>';
  $('#compBig').innerHTML = '<g id="cGrid"></g><path id="cFill" fill="rgba(30,200,255,.15)"/><path id="cLine" fill="none" stroke="#1ec8ff" stroke-width="2.5" vector-effect="non-scaling-stroke"/><circle id="cThr" r="5" fill="#fff" stroke="#ff9f1c" stroke-width="2"/><circle id="cLive" r="3.5" fill="#2ee673"/>';
  let g = ''; for (let k = 1; k < 4; k++) { g += `<line x1="${k * 50}" y1="0" x2="${k * 50}" y2="200" stroke="#142230"/><line x1="0" y1="${k * 50}" x2="200" y2="${k * 50}" stroke="#142230"/>`; }
  $('#cGrid').innerHTML = g + '<line x1="0" y1="200" x2="200" y2="0" stroke="#2a4058" stroke-dasharray="4 4"/>';
  let gg = ''; for (let k = 1; k < 4; k++) { gg += `<line x1="${k * 75}" y1="0" x2="${k * 75}" y2="300" stroke="#142230"/><line x1="0" y1="${k * 75}" x2="300" y2="${k * 75}" stroke="#142230"/>`; }
  $('#gGrid').innerHTML = gg + '<line x1="0" y1="300" x2="300" y2="0" stroke="#2a4058" stroke-dasharray="4 4"/>';
}

function drawGateComp() {
  const c = cur(), g = c.gate, p = c.comp;
  const gx = v => (v + 80) / 80 * 300, gy = v => 300 - (v + 80) / 80 * 300;
  const pts = []; for (let i = -80; i <= 0; i += 1) pts.push([gx(i), gy(gateOut(i, g))]);
  $('#gLine').setAttribute('d', mkPath(pts)); $('#gFill').setAttribute('d', mkPath(pts) + ' L300,300 L0,300 Z');
  $('#gThr').setAttribute('cx', gx(g.thr)); $('#gThr').setAttribute('cy', gy(g.thr));
  const tt = $('#gThrT'); tt.setAttribute('x', clamp(gx(g.thr) + 8, 4, 220)); tt.setAttribute('y', gy(g.thr) - 8); tt.textContent = 'THR ' + Math.round(g.thr) + ' dB';
  const rt = $('#gRngT'); rt.setAttribute('x', 8); rt.setAttribute('y', 292); rt.textContent = 'RNG -' + Math.round(g.range) + ' dB';
  const mg = []; for (let i = -80; i <= 0; i += 2) mg.push([(i + 80) / 80 * 100, 60 - (gateOut(i, g) + 80) / 80 * 60]); $('#mgGate path').setAttribute('d', mkPath(mg));

  const cx = v => (v + 60) / 60 * 200, cy = v => 200 - (v + 60) / 60 * 200;
  const cp = []; for (let i = -60; i <= 0; i += 1) cp.push([cx(i), cy(compOut(i, p))]);
  $('#cLine').setAttribute('d', mkPath(cp)); $('#cFill').setAttribute('d', mkPath(cp) + ' L200,200 L0,200 Z');
  $('#cThr').setAttribute('cx', cx(p.thr)); $('#cThr').setAttribute('cy', cy(p.thr));
  const mc = []; for (let i = -60; i <= 0; i += 2) mc.push([(i + 60) / 60 * 100, 60 - (compOut(i, p) + 60) / 60 * 60]); $('#mgComp path').setAttribute('d', mkPath(mc));

  const sc = [];
  for (let k = 0; k <= 100; k++) {
    const f = 20 * Math.pow(1000, k / 100), x = f / p.scFreq;
    let m = Math.pow(x, 4) / (1 + Math.pow(x, 4));
    if (p.scType === 'LPF') m = 1 / (1 + Math.pow(x, 4));
    else if (p.scType === 'BPF') m = (x * x) / Math.pow(1 + x * x, 2) * 4;
    sc.push([k * 2, 120 - Math.sqrt(clamp(m, 0, 1)) * 108]);
  }
  const sx = toT(p.scFreq, 20, 20000, true) * 200;
  $('#scSvg').innerHTML = `<line x1="66" y1="0" x2="66" y2="130" stroke="#142230"/><line x1="133" y1="0" x2="133" y2="130" stroke="#142230"/><path d="${mkPath(sc)}" fill="none" stroke="#2ee673" stroke-width="2.5" vector-effect="non-scaling-stroke"/><line x1="${sx}" y1="0" x2="${sx}" y2="130" stroke="#fff" stroke-width="2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`;
}

let PW = 800, PH = 260, selBand = 1, selParam = 'f';
const QU_COLS = ['#2ee673', '#c97aff', '#1ec8ff', '#3b82f6'];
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
  const w = 0.35 / Math.pow(b.q, 0.7);
  return b.g * Math.exp(-Math.pow(Math.log10(f / b.f) / w, 2));
}
function eqResp(f) {
  const c = cur(); let g = 0;
  if (c.lc) { const x = f / c.lcFreq, m = Math.pow(x, 4) / (1 + Math.pow(x, 4)); g += 10 * Math.log10(m + 1e-9); }
  c.eq.bands.forEach(b => { g += bandGainAt(b, f); });
  return g;
}

function buildPeq() {
  const mx = $('#quMatrix');
  if (mx) {
    mx.innerHTML = '';
    ['f', 'q', 'g'].forEach(p => {
      for (let b = 0; b < 4; b++) {
        const cell = document.createElement('button');
        cell.className = 'qu-cell'; cell.dataset.b = b; cell.dataset.p = p;
        cell.style.setProperty('--bc', QU_COLS[b]);
        cell.onclick = () => { selBand = b; selParam = p; cur().eq.bands[b].on = true; updateQuMatrix(); drawPeq(); };
        mx.appendChild(cell);
      }
    });
  }
  $$('.qu-shp').forEach(btn => {
    btn.onclick = () => {
      const b = cur().eq.bands[selBand];
      const map = { lshelf: 'lshelf', bell: 'bell', lcut: 'lcut', hshelf: 'hshelf', bell2: 'bell', hcut: 'hcut' };
      b.shape = map[btn.dataset.shape] || 'bell'; b.on = true; updateQuMatrix(); drawPeq();
    };
  });
  const sl = $('#quSlider');
  if (sl) {
    let sDrag = false;
    const applySl = e => {
      const r = sl.getBoundingClientRect(), t = clamp((e.clientX - r.left) / r.width, 0, 1), b = cur().eq.bands[selBand];
      if (selParam === 'f') b.f = Math.round(fromT(t, 20, 20000, true));
      else if (selParam === 'q') b.q = Math.round(fromT(t, 0.3, 10, true) * 10) / 10;
      else b.g = Math.round((-15 + t * 30) * 10) / 10;
      updateQuMatrix(); drawPeq();
    };
    sl.addEventListener('pointerdown', e => { sDrag = true; sl.setPointerCapture(e.pointerId); applySl(e); });
    sl.addEventListener('pointermove', e => { if (sDrag) applySl(e); });
    const sEnd = () => { if (sDrag) { sDrag = false; NG.renderAll(); } };
    sl.addEventListener('pointerup', sEnd); sl.addEventListener('pointercancel', sEnd);
  }
  const svg = $('#peqSvg');
  svg.innerHTML = `<g id="gridG"></g><g id="rtaG" opacity="0.38"></g><path id="hpfAreaP" fill="rgba(46,230,115,0.28)"/><g id="bandFillsG"></g><path id="eqLineP" fill="none" stroke="#eaff38" stroke-width="2.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><g id="nodesG"></g>`;
  const rg = $('#rtaG');
  for (let i = 0; i < 31; i++) { const r = document.createElementNS(NS, 'rect'); r.setAttribute('rx', '1.5'); r.setAttribute('fill', '#e6b800'); rg.appendChild(r); }
  const bfg = $('#bandFillsG');
  [0, 1, 2, 3].forEach(k => { const p = document.createElementNS(NS, 'path'); p.id = 'bFill' + k; p.setAttribute('fill', QU_COLS[k]); bfg.appendChild(p); });
  const ng = $('#nodesG');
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
    const r = svg.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1) * PW, y = clamp((e.clientY - r.top) / r.height, 0, 1) * PH, b = cur().eq.bands[drag];
    b.f = Math.round(fromT(x / PW, 20, 20000, true)); b.g = Math.round(clamp((PH / 2 - y) / GH(), -15, 15) * 10) / 10; b.on = true;
    updateQuMatrix(); drawPeq();
  });
  const end = () => { if (drag !== null) { $$('#nodesG .node-grp').forEach(el => el.classList.remove('dragging')); drag = null; NG.renderAll(); } };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  $('#eqFlat').onclick = () => { cur().eq.bands.forEach(b => { b.g = 0; b.shape = 'bell'; }); updateQuMatrix(); NG.renderAll(); };
  if (!$('#peqHud')) { const hud = document.createElement('div'); hud.id = 'peqHud'; hud.className = 'qu-hud'; $('.qu-graph-wrap').appendChild(hud); }
  updateQuMatrix();
  if (window.ResizeObserver) new ResizeObserver(() => layoutPeq()).observe(svg);
}

function updateQuMatrix() {
  const c = cur();
  $$('#quMatrix .qu-cell').forEach(cell => {
    const bIdx = +cell.dataset.b, p = cell.dataset.p, b = c.eq.bands[bIdx];
    cell.classList.toggle('sel', bIdx === selBand && p === selParam); cell.classList.toggle('off', !b.on);
    if (p === 'f') cell.textContent = hz(b.f);
    else if (p === 'q') cell.textContent = b.q.toFixed(1);
    else cell.textContent = (b.g > 0 ? '+' : '') + b.g.toFixed(1) + ' dB';
  });
  const sb = c.eq.bands[selBand], shp = sb.shape || 'bell';
  $$('.qu-shp').forEach(btn => { const s = btn.dataset.shape; btn.classList.toggle('on', s === shp || (s === 'bell2' && shp === 'bell')); });
  let t = 0.5, valTxt = '', lblTxt = `BAND ${selBand + 1} · `;
  if (selParam === 'f') { t = toT(sb.f, 20, 20000, true); valTxt = hz(sb.f); lblTxt += 'FREQ'; }
  else if (selParam === 'q') { t = toT(sb.q, 0.3, 10, true); valTxt = sb.q.toFixed(1) + ' Q'; lblTxt += 'WIDTH'; }
  else { t = (sb.g + 15) / 30; valTxt = (sb.g > 0 ? '+' : '') + sb.g.toFixed(1) + ' dB'; lblTxt += 'GAIN'; }
  if ($('#quSlLbl')) $('#quSlLbl').textContent = lblTxt;
  if ($('#quSlVal')) $('#quSlVal').textContent = valTxt;
  if ($('#quSlBandTag')) $('#quSlBandTag').textContent = 'BAND ' + (selBand + 1);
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
    h += `<line x1="0" y1="${y}" x2="${PW}" y2="${y}" stroke="${g === 0 ? '#39536e' : '#142230'}"/><text x="6" y="${y - 3}" fill="#8fa6bd" font-size="9.5" font-weight="800">${Math.abs(g)}</text>`;
  });
  $('#gridG').innerHTML = h;
  $$('#rtaG rect').forEach((r2, i) => { r2.setAttribute('width', Math.max(3, PW / 31 - 3)); r2.setAttribute('x', i * PW / 31 + 1.5); });
  drawPeq();
}

function drawPeq() {
  const c = cur(), midY = PH / 2, N = 140, freqs = [];
  for (let i = 0; i <= N; i++) freqs.push(20 * Math.pow(1000, i / N));
  if (c.lc) {
    const cutPts = [];
    for (let i = 0; i <= 40; i++) { const f = 20 * Math.pow(c.lcFreq / 20, i / 40), x = f / c.lcFreq, m = Math.pow(x, 4) / (1 + Math.pow(x, 4)); cutPts.push([px(f), py(10 * Math.log10(m + 1e-9))]); }
    $('#hpfAreaP').setAttribute('d', `${mkPath(cutPts)} L${px(c.lcFreq)},${midY} L0,${midY} Z`);
  } else $('#hpfAreaP').setAttribute('d', '');
  c.eq.bands.forEach((b, k) => {
    const el = $('#bFill' + k); if (!b.on) { el.setAttribute('d', ''); return; }
    const pts = freqs.map((f, i) => [i / N * PW, py(bandGainAt(b, f))]);
    el.setAttribute('d', `${mkPath(pts)} L${PW},${midY} L0,${midY} Z`); el.setAttribute('fill-opacity', selBand === k ? '0.44' : '0.24');
  });
  $('#eqLineP').setAttribute('d', mkPath(freqs.map((f, i) => [i / N * PW, py(eqResp(f))])));
  const ng = $('#nodesG');
  c.eq.bands.forEach((b, k) => {
    const n = $(`[data-n="${k}"]`, ng), isSel = selBand === k, isDrag = n.classList.contains('dragging');
    n.classList.toggle('active', isSel); n.setAttribute('transform', `translate(${px(b.f)},${py(b.g)})`); n.style.opacity = b.on ? 1 : 0.35;
    $('.halo', n).setAttribute('r', isDrag ? '22' : (isSel ? '17' : '12')); $('.halo', n).setAttribute('fill-opacity', isDrag ? '0.35' : (isSel ? '0.24' : '0.10'));
    $('.ring', n).setAttribute('r', isDrag ? '12.5' : (isSel ? '11' : '9')); $('.ring', n).setAttribute('fill', isSel ? QU_COLS[k] : 'rgba(8,14,22,0.88)');
    $('text', n).setAttribute('fill', isSel ? '#04080e' : '#ffffff');
  });
  $('#peqSvg').style.opacity = c.eq.on ? 1 : 0.45;
  updateQuMatrix();
  const sb = c.eq.bands[selBand], hud = $('#peqHud');
  if (hud) { hud.style.setProperty('--hc', QU_COLS[selBand]); hud.textContent = `BAND ${selBand + 1} · ${hz(sb.f)} · ${(sb.g > 0 ? '+' : '') + sb.g.toFixed(1)} dB · Q ${sb.q.toFixed(1)}`; }
  const mp = [];
  for (let i = 0; i <= 60; i++) { const f = 20 * Math.pow(1000, i / 60); mp.push([i / 60 * 100, 25 - clamp(c.eq.on ? eqResp(f) : 0, -15, 15) * (22 / 15)]); }
  $('#mgEq path').setAttribute('d', mkPath(mp));
}

/* ---------------- Mikser Seçim Penceresi ---------------- */
const DEVS = [
  { id: 'xr18', name: 'BEHRINGER XR18', sub: '18-Ch Digital Rack Mixer', ip: '192.168.1.54', grp: 'bm', st: 'BAĞLI', proto: 'OSC/UDP', port: '10024 · OSC', btn: 'AKTİF MİKSER', short: 'XR18', pic: 'XR18', saved: true },
  { id: 'x32', name: 'X32 COMPACT', sub: '40-Ch / 25-Bus Console', ip: '192.168.1.60', grp: 'bm', st: '● AĞDA BULUNDU', proto: '', port: '10023 · OSC', btn: 'GEÇİŞ YAP', short: 'X32', pic: 'X32', saved: false },
  { id: 'qu24', name: 'A&H Qu-24', sub: 'Chrome Edition · TCP/MIDI', ip: '192.168.1.72', grp: 'ah', st: '● KAYITLI PROFİL', proto: '', port: '51325 · TCP/MIDI', btn: 'BAĞLAN', short: 'Qu-24', pic: 'Qu-24', saved: true },
  { id: 'demo', name: 'DEMO / OFFLINE', sub: 'Sahne Öncesi Hazırlık', ip: '127.0.0.1 (Local)', grp: 'saved', st: '● SANAL MOTOR', proto: '', port: '— · LOCAL', btn: 'DEMO AÇ', short: 'DEMO', pic: 'OFFLINE DSP', saved: true },
];
const esc = s => s.replace(/&/g, '&amp;');
function renderDevs() {
  const box = $('#devs');
  box.innerHTML = '';
  const list = DEVS.filter(d => NG.state.devFilter === 'ALL' || d.brand === NG.state.devFilter);
  list.forEach(d => {
    const el = document.createElement('div');
    el.className = 'dev' + (NG.state.dev && NG.state.dev.id === d.id ? ' on' : '');
    el.innerHTML = `<div class="dev-top"><span class="dev-b ${d.brand === 'MIDAS' ? 'midas' : ''}">${d.brand}</span><span class="dev-ip">${d.ip}</span></div><div class="dev-n">${d.name}</div><div class="dev-m">${d.model} · ${d.ch}ch · ${d.bus} bus</div>`;
    el.onclick = () => {
      NG.state.dev = d;
      NG.state.connected = true;
      NG.state.demo = false;
      closeModal();
      NG.renderAll();
    };
    box.appendChild(el);
  });
}
function selectMixer(id) {
  const d = DEVS.find(x => x.id === id) || DEVS.find(x => x.id === 'demo') || DEVS[0];
  S.mixer = d.id;
  $('#mixname').textContent = d.short;
  $('#portRo').textContent = d.port;
  $('#ipIn').value = d.ip.split(' ')[0];
  $('#mStat').innerHTML = d.id === 'demo'
    ? '<i class="led" style="background:var(--cy);box-shadow:0 0 6px var(--cy)"></i><span>Durum: <b>DEMO / OFFLINE</b> sanal motor aktif · Canlı simülasyon çalışıyor</span>'
    : `<i class="led"></i><span>Durum: <b>${esc(d.name)}</b> profili seçildi · protokol: <b>${d.port}</b> · <b>demo motor</b></span>`;
  renderDevs($('#mTabs .on')?.dataset.f || 'all');
  NG.renderAll();
}
function wireModal() {
  $('#mixchip').onclick = () => { renderDevs(); $('#modal').classList.remove('hidden'); };
  $('#mClose').onclick = () => $('#modal').classList.add('hidden');
  $('#modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') $('#modal').classList.add('hidden'); });
  $$('#mTabs button').forEach(b => b.onclick = () => { $$('#mTabs button').forEach(x => x.classList.toggle('on', x === b)); renderDevs(b.dataset.f); });
  $('#btnScan').onclick = () => { $('#mStat').innerHTML = '<i class="led" style="background:var(--am);box-shadow:0 0 6px var(--am)"></i><span>Ağ taranıyor… 192.168.1.0/24</span>'; setTimeout(() => { $('#mStat').innerHTML = '<i class="led"></i><span>Tarama bitti · <b>3 cihaz</b> bulundu (XR18, X32, Qu-24)</span>'; }, 900); };
  $('#btnConn').onclick = async () => {
  const ip = $('#ipIn').value.trim();
  const ok = /^(\d{1,3}\.){3}\d{1,3}$/.test(ip) && ip.split('.').every(n => +n < 256);
  if (!ok) {
    $('#mStat').innerHTML = '<i class="led" style="background:var(--rd);box-shadow:0 0 6px var(--rd)"></i><span style="color:#ff6b74">Geçersiz IP adresi</span>';
    return;
  }
  $('#mStat').innerHTML = `<i class="led"></i><span><b>${ip}</b> adresine bağlanılıyor…</span>`;
  const portEl = $('#portRo');
  const portTxt = portEl ? portEl.textContent : '10024';
  const port = parseInt(String(portTxt).replace(/[^\d]/g, ''), 10) || 10024;
  if (window.NG && NG.MixerBridge) {
    const res = await NG.MixerBridge.connect(ip, port);
    if (res.ok) {
      const modeLabel = res.mode === 'demo' ? 'DEMO (UDP eklentisi yok)' : 'OSC/UDP';
      $('#mStat').innerHTML = `<i class="led"></i><span>Durum: <b>${ip}:${port}</b> · ${modeLabel} · senkron aktif</span>`;
      const nameEl = $('#mixname');
      if (nameEl) nameEl.textContent = 'XR18';
    } else {
      $('#mStat').innerHTML = `<i class="led" style="background:var(--rd);box-shadow:0 0 6px var(--rd)"></i><span style="color:#ff6b74">Bağlantı hatası: ${res.error || '?'}</span>`;
    }
  } else {
    $('#mStat').innerHTML = `<i class="led"></i><span><b>${ip}</b> (köprü yüklenmedi — demo)</span>`;
  }
}
}

/* ---------------- Demo Ses Motoru ---------------- */
let T0 = performance.now(), last = 0;
const hist = new Array(110).fill(0);
function tick(now) {
  requestAnimationFrame(tick); if (now - last < 50) return; last = now;
  const t = (now - T0) / 1000;
  S.ch.forEach((c, i) => {
    const demoBoost = S.mixer === 'demo' ? 6 : 0;
    let inDb = -28 + demoBoost + 12 * Math.sin(t * (0.9 + i * 0.11) + i) + 7 * Math.sin(t * 2.7 + i * 1.7) - 6 * Math.max(0, Math.sin(t * 0.4 + i * 2.3));
    c._in = clamp(inDb, -70, -2);
    const tgtOpen = c._in > c.gate.thr ? 1 : 0; const rate = tgtOpen ? 0.5 : 0.12;
    c._open += (tgtOpen - c._open) * rate;
    const gr = c.comp.on ? Math.max(0, (c._in - c.comp.thr) * (1 - 1 / c.comp.ratio)) : 0; c._gr += (gr - c._gr) * 0.5;
    c._lv += ((c.mute || S.safeMute ? 0 : clamp((c._in + 60) / 56, 0, 1)) - c._lv) * 0.6;
  });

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
    } else {
      const lv = meta.getMute() || S.safeMute ? 0 : clamp(0.45 + 0.25 * Math.sin(t * 2.5), 0.1, 0.9);
      $('.fill', el).style.height = (lv * 90) + '%';
    }
  });

  const c = cur(), lv = (S.ch[0]._lv + S.ch[1]._lv) / 2 * 0.85 + 0.1;
  const l = clamp(lv + 0.05 * Math.sin(t * 3), 0.04, 1);
  $('#mmL').style.height = (G.mTarget === 'main' ? l : clamp(lv * 0.9, 0.04, 1)) * 96 + '%';
  $('#mmR').style.height = (l * 0.95) * 96 + '%';
  $('#mGr').style.height = (c.comp.on ? clamp(c._gr / 14, 0, 1) * 96 : 0) + '%';

  const gmin = c.gate.on ? (1 - c._open) * c.gate.range : 0;
  $('#gateGrMini').style.height = clamp(gmin / 40, 0, 1) * 96 + '%';
  $('#compGrMini').style.height = clamp(c._gr / 14, 0, 1) * 96 + '%';
  $('#compGrTxt').textContent = 'GR -' + c._gr.toFixed(1);

  if (S.view === 'preamp') {
    const segs = $$('#preMeter i'), n = Math.round(c._lv * 18);
    segs.forEach((s, k) => s.style.background = k < n ? (k > 14 ? '#ff3b47' : k > 11 ? '#ffb81c' : '#2ee673') : '#0e1822');
  }
  if (S.view === 'gate') {
    const gx = (c._in + 80) / 80 * 300, gy = 300 - (gateOut(c._in, c.gate) + 80) / 80 * 300;
    const lvC = $('#gLive'); lvC.setAttribute('cx', gx); lvC.setAttribute('cy', gy);
    $('#gateGrBig').style.height = clamp(gmin / 40, 0, 1) * 96 + '%';
    $('#gateGrVal').textContent = '-' + Math.round(gmin);
    const open = c._in > c.gate.thr, st = $('#gateStat'); st.classList.toggle('closed', !open);
    $('#gsT').textContent = open ? 'GATE OPEN · SIGNAL PASSING' : 'GATE CLOSED · SIGNAL BLOCKED';
  }
  if (S.view === 'comp') {
    const p = c.comp, cx = (c._in + 60) / 60 * 200, cy = 200 - (compOut(c._in, p) + 60) / 60 * 200;
    $('#cLive').setAttribute('cx', clamp(cx, 0, 200)); $('#cLive').setAttribute('cy', clamp(cy, 0, 200));
    $('#compGrBig').style.height = clamp(c._gr / 18, 0, 1) * 96 + '%';
    $('#compGrVal').textContent = '-' + c._gr.toFixed(1);
    $('#grNow').textContent = '-' + c._gr.toFixed(1) + ' dB';
    hist.push(c._gr); hist.shift();
    const hp = hist.map((v, k) => [k * 2, clamp(v / 18, 0, 1) * 20 + 2]);
    $('#grHist').innerHTML = `<path d="${mkPath(hp)}" fill="none" stroke="#ff9f1c" stroke-width="1.8" vector-effect="non-scaling-stroke"/>`;
  }
  if (S.view === 'peq') {
    const rects = $$('#rtaG rect'); let pk = 0, pi = 0;
    rects.forEach((rc, i) => {
      const f = 20 * Math.pow(10, i * 0.1), base = Math.exp(-Math.pow((i - 14) / 8, 2)) * 0.45 + 0.12;
      const v = G.rta ? clamp(base + 0.18 * Math.sin(t * 4.2 + i * 0.7) + 0.1 * Math.cos(t * 7.1 + i * 1.3) + eqResp(f) / 40, 0.04, 0.92) : 0;
      if (v > pk) { pk = v; pi = i; }
      const hh = v * (PH - 22); rc.setAttribute('y', PH - 16 - hh); rc.setAttribute('height', Math.max(0, hh));
    });
    rects.forEach((rc, i) => rc.setAttribute('fill', i === pi ? '#ff3b47' : '#e6b800'));
    const f = 20 * Math.pow(10, pi * 0.1);
    $('#peqPeak').textContent = G.rta ? `RTA Source: ${chCode(S.sel)} · PEAK: ${hz(f)} (${(-30 + pk * 25).toFixed(1)} dB)` : 'RTA KAPALI';
	if (S.view === 'automix' && typeof NG.updateAutomixMeters === 'function') {
    NG.updateAutomixMeters(t);
  }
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
    if (lyr === 'inputs' || lyr === 'c1' || lyr === 'c2' || lyr === 'c3') {
      S.layer = lyr;
      NG.buildStrips();
      NG.renderAll();
    }
  });

  $('#clrPafl').onclick = () => {
    S.ch.forEach(c => c.pafl = false);
    G.mpafl = false; G.busPafl.fill(false); G.fxPafl.fill(false);
    renderStrips();
  };
  $('#safeMute').onclick = () => { S.safeMute = !S.safeMute; $('#safeMute').classList.toggle('on', S.safeMute); renderStrips(); };
  $('#btnReset').onclick = () => { const keep = { name: cur().name, color: cur().color, icon: cur().icon }; Object.assign(cur(), mkCh(S.sel, keep)); NG.renderAll(); };
  $('#btnCopy').onclick = () => {
    if (!S.clip) { S.clip = JSON.parse(JSON.stringify(cur())); $('#btnCopy').textContent = 'PASTE → ' + chCode(S.sel); $('#btnCopy').classList.add('cyan'); }
    else { const keep = { name: cur().name, color: cur().color, icon: cur().icon }; Object.assign(cur(), JSON.parse(JSON.stringify(S.clip)), keep); S.clip = null; $('#btnCopy').textContent = 'COPY / PASTE'; $('#btnCopy').classList.remove('cyan'); NG.renderAll(); }
  };
  $('#compReset').onclick = () => { Object.assign(cur().comp, mkCh(S.sel).comp); NG.renderAll(); };
  $('#keyListen').onclick = e => e.currentTarget.classList.toggle('on');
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
  $('#axMasterOn', host).onclick = () => { ax.on = !ax.on; NG.renderAutomixInto(sel); };
  $('#axModeBtn', host).onclick = () => { ax.mode = ax.mode === 'GAIN SHARING' ? 'LAST MIC HOLD' : 'GAIN SHARING'; NG.renderAutomixInto(sel); };

  $('#axAllX', host).onclick = () => {
    for (let k = startIdx; k < startIdx + 8; k++) S.ch[k].amix = 'X';
    ax.on = true;
    NG.renderAutomixInto(sel);
    NG.renderAll();
  };

  $('#axSplitXY', host).onclick = () => {
    for (let k = 0; k < 8; k++) S.ch[startIdx + k].amix = k < 4 ? 'X' : 'Y';
    ax.on = true;
    NG.renderAutomixInto(sel);
    NG.renderAll();
  };

  $('#axAllOff', host).onclick = () => {
    for (let k = startIdx; k < startIdx + 8; k++) S.ch[k].amix = '';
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
    NG.renderAutomixInto(sel);
    NG.renderAll();
  });

  $$('[data-axtoggle]', host).forEach(btn => btn.onclick = () => {
    const idx = +btn.dataset.axtoggle;
    S.ch[idx].amix = S.ch[idx].amix ? '' : 'X';
    NG.renderAutomixInto(sel);
    NG.renderAll();
  });

  // Yatay WEIGHT slider sürükleme
  $$('[data-axw]', host).forEach(el => {
    let dr = false;
    const idx = +el.dataset.axw;
    const upd = e => {
      const r = el.getBoundingClientRect();
      const t = clamp((e.clientX - r.left - 6) / (r.width - 12), 0, 1);
      S.ch[idx].amixW = clamp(Math.round((-12 + t * 24) * 2) / 2, -12, 12);
      NG.renderAutomixInto(sel);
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