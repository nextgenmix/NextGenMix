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
  app.style.width = '';
  app.style.height = '';
  app.style.transform = 'none';
}
addEventListener('resize', () => { fit(); if (S.view === 'peq') layoutPeq(); });
fit();

/* ---------------- Hedef Seçimi (Kanal / Bus / FX Send / FX Ret / Main LR) ---------------- */
function getSelTarget() {
  return S.selTarget || { kind: 'ch', idx: S.sel };
}

function getLinkedPartnerTarget(tgt) {
  const t = tgt || getSelTarget();
  if (!t) return null;
  if (t.kind === 'ch' && typeof NG.getLinkedChannelPartner === 'function') {
    const pi = NG.getLinkedChannelPartner(t.idx);
    return (pi >= 0 && S.ch[pi]) ? { kind: 'ch', idx: pi, obj: S.ch[pi] } : null;
  }
  if (t.kind === 'bus' && typeof NG.getLinkedBusPartner === 'function') {
    const pi = NG.getLinkedBusPartner(t.idx);
    return (pi >= 0 && S.buses && S.buses[pi]) ? { kind: 'bus', idx: pi, obj: S.buses[pi] } : null;
  }
  return null;
}

const LINKABLE_DSP_TOP = new Set(['gain', 'trim', 'v48', 'pad', 'phase', 'lc', 'lcFreq', 'insOn', 'insSlot']);
function isLinkableDspPath(path) {
  if (!path || path === 'pan') return false;
  if (LINKABLE_DSP_TOP.has(path)) return true;
  return path.startsWith('eq.') || path.startsWith('gate.') || path.startsWith('comp.');
}

function mirrorControlToPartner(tgt, path, val) {
  if (!isLinkableDspPath(path)) return;
  const p = getLinkedPartnerTarget(tgt);
  if (!p || !p.obj) return;
  const parts = path.split('.');
  let o = p.obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!o[parts[i]]) return;
    o = o[parts[i]];
  }
  o[parts[parts.length - 1]] = val;
  if (NG.MixerBridge) NG.MixerBridge.syncControlPath(p.idx, path, val, p.kind);
}

function mirrorEqBandToPartner(tgt, bandIdx, patch, flush = false) {
  const p = getLinkedPartnerTarget(tgt);
  if (!p || !p.obj || !p.obj.eq || !p.obj.eq.bands || !p.obj.eq.bands[bandIdx]) return;
  const srcB = cur() && cur().eq && cur().eq.bands[bandIdx];
  const dstB = p.obj.eq.bands[bandIdx];
  if (srcB) dstB.on = srcB.on;
  if (patch.f !== undefined) dstB.f = patch.f;
  if (patch.g !== undefined) dstB.g = patch.g;
  if (patch.q !== undefined) dstB.q = patch.q;
  if (patch.shape !== undefined) dstB.shape = patch.shape;
  if (NG.MixerBridge) NG.MixerBridge.setEqBand(p.idx, bandIdx, patch, flush, p.kind);
}

function mirrorHpfToPartner(tgt, lcOn, lcFreq) {
  const p = getLinkedPartnerTarget(tgt);
  if (!p || p.kind !== 'ch' || !p.obj) return;
  if (lcOn !== undefined) {
    p.obj.lc = !!lcOn;
    if (NG.MixerBridge) NG.MixerBridge.setHpfOn(p.idx, p.obj.lc);
  }
  if (lcFreq !== undefined) {
    p.obj.lcFreq = lcFreq;
    if (NG.MixerBridge) NG.MixerBridge.setHpfFreq(p.idx, lcFreq);
  }
}

function mirrorInsertToPartner(tgt, on, slot) {
  const p = getLinkedPartnerTarget(tgt);
  if (!p || !p.obj) return;
  p.obj.insOn = !!on;
  p.obj.insSlot = slot;
  if (NG.MixerBridge) NG.MixerBridge.setChannelInsert(p.idx, !!on, slot, p.kind);
}

function mirrorBlockToPartner(tgt, block) {
  const p = getLinkedPartnerTarget(tgt);
  const src = cur();
  if (!p || !p.obj || !src) return;
  if (block === 'eq' && src.eq) {
    p.obj.eq = JSON.parse(JSON.stringify(src.eq));
    if (NG.MixerBridge) {
      NG.MixerBridge.setEqOn(p.idx, p.obj.eq.on, p.kind);
      p.obj.eq.bands.forEach((b, k) => NG.MixerBridge.setEqBand(p.idx, k, { shape: b.shape || 'bell', f: b.f, g: b.g, q: b.q }, true, p.kind));
    }
  } else if (block === 'gate' && p.kind === 'ch' && src.gate) {
    p.obj.gate = JSON.parse(JSON.stringify(src.gate));
    if (NG.MixerBridge) NG.MixerBridge.setGate(p.idx, p.obj.gate, true);
  } else if (block === 'comp' && src.comp) {
    p.obj.comp = JSON.parse(JSON.stringify(src.comp));
    if (NG.MixerBridge) NG.MixerBridge.setComp(p.idx, p.obj.comp, true, p.kind);
  }
}

function syncLinkedBusPair(pairIdx) {
  const oddK = pairIdx * 2, evenK = oddK + 1;
  S.ch.forEach(ch => {
    if (ch.sends && ch.sends.bus && ch.sends.bus[oddK] && ch.sends.bus[evenK]) {
      ch.sends.bus[evenK].db = ch.sends.bus[oddK].db;
      ch.sends.bus[evenK].on = ch.sends.bus[oddK].on;
      ch.sends.bus[evenK].tap = ch.sends.bus[oddK].tap;
    }
  });
  if (evenK < G.busDb.length) G.busDb[evenK] = G.busDb[oddK];
  if (evenK < G.busMute.length) G.busMute[evenK] = G.busMute[oddK];
  if (S.buses && S.buses[oddK] && S.buses[evenK]) {
    S.buses[evenK].eq = JSON.parse(JSON.stringify(S.buses[oddK].eq));
    S.buses[evenK].comp = JSON.parse(JSON.stringify(S.buses[oddK].comp));
    S.buses[evenK].insOn = S.buses[oddK].insOn;
    S.buses[evenK].insSlot = S.buses[oddK].insSlot;
  }
  const br = NG.MixerBridge;
  if (br) {
    br.setStripFader('bus', evenK, G.busDb[evenK]);
    br.setStripMute('bus', evenK, G.busMute[evenK]);
    if (S.buses && S.buses[evenK]) {
      br.setEqOn(evenK, S.buses[evenK].eq.on, 'bus');
      S.buses[evenK].eq.bands.forEach((b, k) => br.setEqBand(evenK, k, { shape: b.shape || 'bell', f: b.f, g: b.g, q: b.q }, true, 'bus'));
      br.setComp(evenK, S.buses[evenK].comp, true, 'bus');
    }
  }
}

function isSofTarget(mt) {
  return /^(bus|fx)\d+$/.test(mt || '');
}

function parseMasterTarget(mt) {
  const m = mt || 'main';
  if (m === 'main') return { type: 'main', idx: 0 };
  if (m.startsWith('bus')) return { type: 'bus', idx: +m.slice(3) };
  if (m.startsWith('fxret')) return { type: 'fxret', idx: +m.slice(5) };
  if (m.startsWith('fx')) return { type: 'fx', idx: +m.slice(2) };
  return { type: 'main', idx: 0 };
}

function openActiveMasterDsp() {
  const p = parseMasterTarget(G.mTarget);
  if (p.type === 'main') selectTarget('main', 0);
  else if (p.type === 'bus') selectTarget('bus', p.idx);
  else if (p.type === 'fxret') selectTarget('fx', p.idx);
  else if (p.type === 'fx') {
    // FX1–4 SEND'in ayrı DSP ekranı yok; yalnızca SOF + Master Fader güncellenir
    renderMaster();
    renderStrips();
    renderSends();
  }
}

function selectTarget(kind, idx) {
  if (kind === 'fxsend') return; // FX SEND DSP ekranı kaldırıldı
  const prevBands = (cur() && cur().eq && cur().eq.bands) ? cur().eq.bands.length : 4;
  S.selTarget = { kind, idx: idx || 0 };
  if (kind === 'ch') S.sel = idx || 0;
  const caps = NG.getTargetCaps(S.selTarget);
  if ((caps.isOutput || !caps.insert) && S.page.preamp !== 0) S.page.preamp = 0;
  const nextBands = caps.eqBands || 4;
  const monoN = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
  const nextHasHpf = !caps.isOutput && (kind === 'ch' && ((idx || 0) < monoN || S.mixer === 'qu24'));
  if (typeof ensurePeqBandCount === 'function' && (nextBands !== prevBands || nextBands !== curPeqBandCount || nextHasHpf !== curPeqHasHpf)) {
    ensurePeqBandCount(nextBands, nextHasHpf);
  }
  const viewCapMap = { overview: 'overview', preamp: 'preamp', peq: 'peq', gate: 'gate', comp: 'comp', ducker: 'ducker', sends: 'sends', automix: 'automix' };
  const req = viewCapMap[S.view];
  if (req && !caps[req]) {
    const fallback = caps.peq ? 'peq' : 'preamp';
    setView(fallback);
    return;
  }
  NG.renderAll();
  if (S.view === 'peq') layoutPeq(false);
  if (G.rta && NG.MixerBridge && typeof NG.MixerBridge.setRtaSource === 'function') {
    NG.MixerBridge.setRtaSource(kind, idx || 0);
  }
}

/* ---------------- Hızlı MG / DCA Düzenleme Paneli (Üst DSP Alanında) ---------------- */
let grpEditPrevView = 'mixer';
let grpEditAutoFromMixer = false;
let lastMgEditIdx = 0;

function openGrpEdit(kind, idx, opts) {
  const forceOpen = !!(opts && opts.forceOpen);
  if (!forceOpen && S.grpEdit && S.grpEdit.kind === kind && S.grpEdit.idx === idx && S.view === 'grpedit') {
    closeGrpEdit();
    return;
  }
  if (S.view !== 'grpedit') grpEditPrevView = S.view || 'mixer';
  if (kind === 'mg') lastMgEditIdx = idx;
  S.grpEdit = { kind, idx };
  setView('grpedit');
}

function closeGrpEdit() {
  const prev = grpEditPrevView && grpEditPrevView !== 'grpedit' ? grpEditPrevView : 'mixer';
  grpEditAutoFromMixer = false;
  S.grpEdit = null;
  setView(prev);
}

function renderGrpEdit() {
  const host = $('#v-grpedit');
  if (!host || !S.grpEdit) return;
  const { kind, idx } = S.grpEdit;
  const isMg = kind === 'mg';
  const curName = isMg ? (G.mgNames[idx] || ('MUTE GRP ' + (idx + 1))) : (G.dcaNames[idx] || ('DCA ' + (idx + 1)));
  const count = S.ch.filter(c => isMg ? (c.mg && c.mg[idx]) : (c.dca && c.dca[idx])).length;
  const code = isMg ? ('MG ' + (idx + 1)) : ('DCA ' + (idx + 1));

  host.innerHTML = `<div class="ge-wrap">
    <div class="ge-head">
      <span class="ge-badge${isMg ? '' : ' dca'}">${code} DÜZENLE</span>
      <input class="ge-name-in" id="geNameIn" type="text" maxlength="12" value="${esc(curName)}" placeholder="${code}">
      <button type="button" class="btn cyan ge-btn" id="geNameSave">AD KAYDET</button>
      <span class="ge-stat">BAĞLI KANAL: <b>${count} / ${S.ch.length}</b></span>
      <button type="button" class="btn redo ge-btn" id="geClearAll">✕ TÜMÜNÜ KALDIR</button>
      <button type="button" class="btn flat ge-btn" id="geBackProc">◀ PROCESSING'E DÖN</button>
    </div>
    <div class="ge-grid" id="geGrid">
      ${S.ch.map((c, ci) => {
        const on = isMg ? !!(c.mg && c.mg[idx]) : !!(c.dca && c.dca[idx]);
        const cCode = chCode(ci);
        const cName = (c.name && c.name.trim()) ? c.name.trim() : cCode;
        return `<button type="button" class="ge-ch${on ? (' on ' + kind) : ''}" data-ci="${ci}">
          <small>${cCode}</small>
          <b>${c.icon ? c.icon + ' ' : ''}${esc(cName)}</b>
        </button>`;
      }).join('')}
    </div>
  </div>`;

  $('#geNameSave').onclick = () => {
    const raw = $('#geNameIn').value.trim().toUpperCase().slice(0, 12);
    const finalNm = raw || (isMg ? ('MUTE GRP ' + (idx + 1)) : ('DCA ' + (idx + 1)));
    if (isMg) G.mgNames[idx] = finalNm;
    else G.dcaNames[idx] = finalNm;
    renderGrpEdit();
    renderStrips();
  };
  $('#geClearAll').onclick = () => {
    S.ch.forEach((c, ci) => {
      if (isMg) {
        c.mg[idx] = 0;
        if (NG.MixerBridge) NG.MixerBridge.setChMuteGroups(ci, c.mg);
      } else {
        c.dca[idx] = 0;
      }
    });
    if (!isMg && S.layer === 'dca' && G.dcaSpill === idx) NG.buildStrips();
    renderGrpEdit();
    NG.renderAll();
  };
  $('#geBackProc').onclick = () => closeGrpEdit();
  $$('#geGrid .ge-ch').forEach(btn => {
    btn.onclick = () => {
      const ci = +btn.dataset.ci;
      const c = S.ch[ci];
      if (!c) return;
      if (isMg) {
        c.mg[idx] ^= 1;
        if (NG.MixerBridge) NG.MixerBridge.setChMuteGroups(ci, c.mg);
      } else {
        c.dca[idx] ^= 1;
        if (S.layer === 'dca' && G.dcaSpill === idx) NG.buildStrips();
      }
      renderGrpEdit();
      NG.renderAll();
    };
  });
}

/* ---------------- Alt Fader Bankası (Inputs, Mix, FX, MG, DCA, Custom 1-3) ---------------- */
function getLayerFaderIds() {
  const acc = NG.Access;
  const restrictedLayers = acc && !acc.isAdmin() && !acc.canLayers();
  const activeLayer = restrictedLayers ? 'inputs' : S.layer;
  if (activeLayer === 'c1' || activeLayer === 'c2' || activeLayer === 'c3') {
    return S.custom[activeLayer];
  }
  const caps = NG.getMixerCaps ? NG.getMixerCaps() : { buses: 6, dcas: 4, mgs: 4 };
  if (activeLayer === 'mix') {
    const drv = NG.MixerBridge && NG.MixerBridge.getDriver ? NG.MixerBridge.getDriver() : null;
    if (drv && Array.isArray(drv.mixLayerIds)) return drv.mixLayerIds;
    return Array.from({ length: caps.buses }, (_, i) => 'bus:' + i).concat(['main']);
  }
  if (activeLayer === 'fx') {
    return ['fx:0', 'fx:1', 'fx:2', 'fx:3', 'fxsend:0', 'fxsend:1', 'fxsend:2', 'fxsend:3'];
  }
  if (activeLayer === 'mg') {
    return Array.from({ length: caps.mgs }, (_, i) => 'mg:' + i);
  }
  if (activeLayer === 'dca') {
    if (G.dcaSpill >= 0 && G.dcaSpill < caps.dcas) {
      const members = [];
      S.ch.forEach((c, idx) => {
        if (c.dca && c.dca[G.dcaSpill] && (!acc || acc.canChannel(idx))) members.push('ch:' + idx);
      });
      return ['dca:' + G.dcaSpill, ...members];
    }
    return Array.from({ length: caps.dcas }, (_, i) => 'dca:' + i);
  }
  const allCh = S.ch.map((_, i) => 'ch:' + i);
  if (acc && !acc.isAdmin()) {
    return allCh.filter((_, i) => acc.canChannel(i));
  }
  return allCh;
}

let cachedStripMeters = [];
let activeFaderDragCount = 0;

NG.buildStrips = function() {
  const box = $('#strips');
  box.innerHTML = '';
  cachedStripMeters = [];
  const ids = getLayerFaderIds();

  if (ids.length === 0) {
    const canRt = !NG.Access || NG.Access.canScreen('routing');
    box.innerHTML = `<div class="bank-empty-msg" id="openRtEmpty">
      <b>${canRt ? (S.layer.toUpperCase() + ' KATMANI BOŞ') : 'ATANMIŞ KANAL YOK'}</b>
      <span>${canRt ? 'Fader eklemek için buraya dokunun veya üstten Routing sekmesine geçin' : 'Admin, Setup → User Access bölümünden bu kullanıcıya kanal açabilir.'}</span>
    </div>`;
    if (canRt) {
      $('#openRtEmpty').onclick = () => {
        S.rt.layer = S.layer;
        S.rt.tab = 'custom';
        NG.setScreen('routing');
      };
    }
    return;
  }

  ids.forEach(fid => {
    const meta = getFaderMeta(fid);
    if (!meta) return;

    if (meta.kind === 'blank') {
      const el = document.createElement('div');
      el.className = 'strip blank-strip';
      el.dataset.fid = 'blank';
      el.innerHTML = '<div class="blank-slot" aria-hidden="true"><span></span></div>';
      box.appendChild(el);
      return;
    }

    // Fadersız, üye özetli ve hızlı düzenlemeli MG (Mute Group) Kartı
    if (meta.kind === 'mg') {
      const el = document.createElement('div');
      el.className = 'strip mg-card';
      el.dataset.fid = fid;
      el.innerHTML = `<button class="mute mg-card-mute">MUTE</button>
        <div class="mg-card-head">
          <span class="mg-card-code">${meta.code}</span>
          <b class="mg-card-name"></b>
          <span class="mg-card-cnt">0 KANAL</span>
        </div>
        <div class="mg-card-chips"></div>
        <button class="grp-edit-btn" type="button">⚙ DÜZENLE</button>`;
      box.appendChild(el);
      $('.mute', el).onclick = e => {
        e.stopPropagation();
        if (NG.haptic) NG.haptic(12);
        meta.toggleMute();
        NG.renderAll();
      };
      $('.grp-edit-btn', el).onclick = e => {
        e.stopPropagation();
        openGrpEdit('mg', meta.mgIdx);
      };
      el.onclick = () => {
        if (S.view === 'grpedit' && S.grpEdit && S.grpEdit.kind === 'mg' && S.grpEdit.idx !== meta.mgIdx) {
          openGrpEdit('mg', meta.mgIdx, { forceOpen: true });
        }
      };
      return;
    }

    const el = document.createElement('div');
    el.className = 'strip';
    el.dataset.fid = fid;
    if (meta.kind === 'ch') el.dataset.i = meta.chIdx;
    if (meta.kind === 'fx' || meta.kind === 'fxsend') el.classList.add('fx-strip');
    if (meta.kind === 'bus') el.classList.add('bus-strip');
    if (meta.kind === 'main') el.classList.add('main-strip');
    if (meta.kind === 'dca' && G.dcaSpill === meta.dcaIdx) el.classList.add('spill-master');

    let ticks = '';
    [[10, '+10'], [5, ''], [0, ''], [-5, ''], [-10, ''], [-20, ''], [-40, '']].forEach(([d]) => {
      ticks += `<div class="tk${d === 0 ? ' z' : ''}" style="top:${topCss(dbToT(d))}">${d === 0 ? '<b>0dB</b>' : ''}</div>`;
    });

    const stripCode = (meta.kind === 'ch') ? chCode(meta.chIdx) : meta.code;
    const isDcaStrip = meta.kind === 'dca';
    const isPhoneBuild = app.classList.contains('is-phone') || (NG.Mobile && typeof NG.Mobile.isPhone === 'function' && NG.Mobile.isPhone());
    const hasMixerDsp = !isPhoneBuild && (meta.kind === 'ch' || meta.kind === 'bus' || meta.kind === 'main' || meta.kind === 'fx');
    const mixerStripHtml = hasMixerDsp ? `
      <div class="st-mixer" data-mixerstrip="1">
        <div class="sm-blk b-pre" data-minigo="preamp" title="Preamp / Config aç">
          <div class="sm-hd"><b class="sm-chcode">${esc(stripCode)}</b><span class="sm-src-tag" title="Qu-24 Kanal Kaynağı">LOC</span><em class="sm-gain">+18dB</em></div>
          <div class="sm-pre-pills">
            <span class="sm-p p48">${meta.kind === 'ch' ? '48V' : 'INS'}</span>
            <span class="sm-p ppad">PAD</span>
            <span class="sm-p ppol">${meta.kind === 'ch' ? 'Ø' : 'LR'}</span>
            <span class="sm-p phpf">${meta.kind === 'ch' ? 'HPF' : 'ST'}</span>
          </div>
        </div>
        <div class="sm-blk b-gate" data-minigo="gate" title="Gate aç">
          <div class="sm-hd"><b>GATE</b><span class="sm-dk-tag" data-minigo="ducker" title="Qu-24 Ducker aç">DK</span><span class="sm-st sm-g-st">OFF</span></div>
          <div class="sm-sub sm-g-sub">-50 dB</div>
          <div class="sm-bar sm-g-bar"><i></i></div>
        </div>
        <div class="sm-blk b-peq" data-minigo="peq" title="PEQ aç">
          <div class="sm-hd"><b>PEQ</b><span class="sm-st sm-e-st">IN</span></div>
          <div class="sm-eq-wrap">
            <svg class="sm-eq" viewBox="0 0 72 48" preserveAspectRatio="none">
              <line x1="0" y1="12" x2="72" y2="12" stroke="#112131" stroke-width="0.8"/>
              <line x1="0" y1="24" x2="72" y2="24" stroke="#223b54" stroke-width="1"/>
              <line x1="0" y1="36" x2="72" y2="36" stroke="#112131" stroke-width="0.8"/>
              <path class="sm-eq-fill" d="" fill="rgba(30,200,255,.20)"/>
              <path class="sm-eq-line" d="" fill="none" stroke="#38d4ff" stroke-width="1.6"/>
            </svg>
          </div>
        </div>
        <div class="sm-blk b-comp" data-minigo="comp" title="Comp / Dynamics aç">
          <div class="sm-hd"><b>COMP</b><span class="sm-st sm-c-st">OFF</span></div>
          <div class="sm-sub sm-c-sub">-18 · 3:1</div>
          <div class="sm-bar sm-c-bar"><i></i></div>
        </div>
        <div class="sm-blk b-sends" data-minigo="sends" title="Sends &amp; Pan aç">
          <div class="sm-pan-row"><div class="sm-pan"><i class="sm-pan-dot"></i></div><span class="sm-pan-txt">C</span></div>
          <div class="sm-sends-bars">${Array.from({ length: 10 }, (_, k) => `<span class="sm-sb${k >= 6 ? ' fx' : ''}"><i></i></span>`).join('')}</div>
        </div>
      </div>` : `
      <div class="st-mixer" data-mixerstrip="1">
        <div class="st-mixer-meta">
          <b class="sm-meta-title">${esc(stripCode)}</b>
          <small class="sm-meta-sub">${isDcaStrip ? 'DCA GRUBU' : 'FX SEND'}</small>
          <div class="sm-meta-chips"></div>
        </div>
      </div>`;
    const botBtnHtml = isDcaStrip
      ? `<div class="dca-bot-row"><button class="pafl spill-btn${G.dcaSpill === meta.dcaIdx ? ' on' : ''}" title="Bu DCA grubuna bağlı kanalları yanına aç">SPILL</button><button class="pafl grp-edit-btn" title="Bu DCA grubunun kanallarını düzenle">⚙ DÜZ</button></div>`
      : `<button class="pafl">PAFL</button>`;
    el.innerHTML = `${mixerStripHtml}<button class="mute">MUTE</button><div class="sname"></div>
      <div class="fbody">
        <div class="lside"><span class="dcasq">DCA</span><span class="mgsq">MG</span></div>
        <div class="ftrack"><div class="groove"><div class="fill"></div></div>${ticks}<div class="cap"><i></i></div></div>
        <div class="side"><div class="cwrap"><span class="c-lbl">C</span><div class="gr"><u></u></div></div><div class="gwrap"><span class="g-lbl">G</span><div class="gsq"><s></s></div></div><div class="chid">${stripCode}</div></div>
      </div>
      <div class="dbv"></div>${botBtnHtml}`;
    box.appendChild(el);

    // Birleşik MIXER şeridindeki DSP bloklarına dokununca doğrudan o DSP ekranını aç
    if (hasMixerDsp) {
      $$('[data-minigo]', el).forEach(mBtn => {
        mBtn.onclick = e => {
          e.stopPropagation();
          const goView = mBtn.dataset.minigo;
          if (meta.kind === 'ch') selectTarget('ch', meta.chIdx);
          else if (meta.kind === 'bus') selectTarget('bus', meta.busIdx);
          else if (meta.kind === 'fx') selectTarget('fx', meta.fxIdx);
          else if (meta.kind === 'main') selectTarget('main', 0);
          const caps = NG.getTargetCaps(getSelTarget());
          setView(caps[goView] !== false ? goView : (caps.peq ? 'peq' : 'preamp'));
        };
      });
    } else if (meta.kind === 'fxsend') {
      const mMeta = $('.st-mixer-meta', el);
      if (mMeta) {
        mMeta.style.cursor = 'pointer';
        mMeta.onclick = e => {
          e.stopPropagation();
          S.fxSel = meta.fxIdx;
          NG.setScreen('fx');
        };
      }
    } else if (isDcaStrip) {
      const mMeta = $('.st-mixer-meta', el);
      if (mMeta) {
        mMeta.style.cursor = 'pointer';
        mMeta.onclick = e => {
          e.stopPropagation();
          openGrpEdit('dca', meta.dcaIdx);
        };
      }
    }

    const tr = $('.ftrack', el);
    const capEl = $('.cap', el);
    const dbvEl = $('.dbv', el);
    cachedStripMeters.push({
      el,
      kind: meta.kind,
      idx: meta.kind === 'ch' ? meta.chIdx : (meta.kind === 'bus' ? meta.busIdx : ((meta.kind === 'fx' || meta.kind === 'fxsend') ? meta.fxIdx : 0)),
      fill: $('.fill', el),
      gr: $('.gr u', el),
      gsq: $('.gsq s', el),
      smG: $('.sm-g-bar i', el),
      smC: $('.sm-c-bar i', el),
      meta
    });
    let deferredSelect = false;
    bindFader(tr, () => meta.getDb(), v => {
      meta.setDb(v);
      if (dbvEl) dbvEl.textContent = dbTxt(v);
      if (meta.kind === 'bus' || meta.kind === 'main' || meta.kind === 'fx' || meta.kind === 'fxsend') {
        renderMaster();
      } else if (meta.kind === 'ch' && G.mTarget !== 'main' && S.view === 'sends') {
        renderSends();
      }
    }, () => {
      deferredSelect = false;
      const curT = getSelTarget();
      const alreadySel = (meta.kind === 'main' && curT.kind === 'main')
        || (meta.kind === 'ch' && curT.kind === 'ch' && curT.idx === meta.chIdx)
        || (meta.kind === 'bus' && curT.kind === 'bus' && curT.idx === meta.busIdx)
        || (meta.kind === 'fx' && curT.kind === 'fx' && curT.idx === meta.fxIdx);
      if (alreadySel) return;
      // Tüm görünümlerde anında O(1) şerit vurgusu — ağır selectTarget/renderAll parmak kalkınca (pointerup) çalışır
      const prevSel = $('#strips .strip.sel');
      if (prevSel && prevSel !== el) prevSel.classList.remove('sel');
      el.classList.add('sel');
      if (meta.kind === 'ch') { S.sel = meta.chIdx; S.selTarget = { kind: 'ch', idx: meta.chIdx }; }
      else if (meta.kind === 'bus') { S.selTarget = { kind: 'bus', idx: meta.busIdx }; }
      else if (meta.kind === 'fx') { S.selTarget = { kind: 'fx', idx: meta.fxIdx }; }
      else if (meta.kind === 'main') { S.selTarget = { kind: 'main', idx: 0 }; }
      else if (meta.kind === 'fxsend') {
        G.mTarget = 'fx' + meta.fxIdx;
        G.lastSendTarget = G.mTarget;
        G.sendsFdr = true;
        renderMaster();
      }
      deferredSelect = true;
    }, (wasTap) => {
      if (deferredSelect) {
        deferredSelect = false;
        if (meta.kind === 'ch') selectTarget('ch', meta.chIdx);
        else if (meta.kind === 'bus') selectTarget('bus', meta.busIdx);
        else if (meta.kind === 'fx') selectTarget('fx', meta.fxIdx);
        else if (meta.kind === 'main') selectTarget('main', 0);
        else renderStrips();
      } else if (wasTap) {
        const curT = getSelTarget();
        if (meta.kind === 'ch' && (curT.kind !== 'ch' || curT.idx !== meta.chIdx)) selectTarget('ch', meta.chIdx);
        else if (meta.kind === 'bus' && (curT.kind !== 'bus' || curT.idx !== meta.busIdx)) selectTarget('bus', meta.busIdx);
        else if (meta.kind === 'fx' && (curT.kind !== 'fx' || curT.idx !== meta.fxIdx)) selectTarget('fx', meta.fxIdx);
        else if (meta.kind === 'main' && curT.kind !== 'main') selectTarget('main', 0);
      } else if (meta.kind === 'dca' || (meta.kind === 'ch' && G.mTarget !== 'main')) {
        renderStrips();
        if (G.mTarget !== 'main') renderSends();
      }
    }, capEl);

    $('.mute', el).onclick = e => {
      e.stopPropagation();
      if (NG.haptic) NG.haptic(12);
      meta.toggleMute();
      renderStrips();
      if (meta.kind !== 'ch') renderMaster();
      else renderSends();
    };
    if (isDcaStrip) {
      $('.spill-btn', el).onclick = e => {
        e.stopPropagation();
        G.dcaSpill = (G.dcaSpill === meta.dcaIdx) ? -1 : meta.dcaIdx;
        NG.buildStrips();
        NG.renderAll();
      };
      $('.grp-edit-btn', el).onclick = e => {
        e.stopPropagation();
        openGrpEdit('dca', meta.dcaIdx);
      };
    } else {
      $('.pafl', el).onclick = e => {
        e.stopPropagation();
        if (NG.haptic) NG.haptic(12);
        meta.togglePafl();
        renderStrips();
        renderMaster();
      };
    }
    if (meta.kind === 'ch') {
      el.addEventListener('contextmenu', e => {
        if (!isCprAllowedView() || e.target.closest('.ftrack,.mute,.pafl')) return;
        e.preventDefault();
        e.stopPropagation();
        selectTarget('ch', meta.chIdx);
        openCprModal();
      });
    }
    el.addEventListener('click', e => {
      if (box.dataset.dragged === '1' || e.target.closest('.ftrack,.mute,.pafl,.grp-edit-btn,.st-mixer')) return;
      const hitNameOrNum = !!e.target.closest('.sname,.chid');
      const openProcFromMixer = () => {
        if (S.view !== 'mixer' || app.classList.contains('is-phone') || !hitNameOrNum) return;
        const caps = NG.getTargetCaps(getSelTarget());
        setView(caps.preamp !== false ? 'preamp' : 'peq');
      };
      if (meta.kind === 'ch') {
        const now = performance.now();
        const isDbl = (e.detail >= 2) || (lastStripClick.idx === meta.chIdx && (now - lastStripClick.ts) < 460);
        lastStripClick.idx = meta.chIdx;
        lastStripClick.ts = isDbl ? 0 : now;
        selectTarget('ch', meta.chIdx);
        openProcFromMixer();
        if (isDbl && isCprAllowedView()) {
          openCprModal();
        }
      } else if (meta.kind === 'main') {
        G.mTarget = 'main';
        G.sendsFdr = false;
        selectTarget('main', 0);
        openProcFromMixer();
        renderMaster();
      } else if (meta.kind === 'bus') {
        G.mTarget = 'bus' + meta.busIdx;
        G.lastSendTarget = G.mTarget;
        G.sendsFdr = true;
        selectTarget('bus', meta.busIdx);
        openProcFromMixer();
        renderMaster();
      } else if (meta.kind === 'fxsend') {
        const now = performance.now();
        const isDbl = (e.detail >= 2) || (lastFxClick.id === fid && (now - lastFxClick.ts) < 420);
        lastFxClick.id = fid; lastFxClick.ts = isDbl ? 0 : now;
        if (isDbl) {
          S.fxSel = meta.fxIdx;
          NG.setScreen('fx');
          return;
        }
        G.mTarget = 'fx' + meta.fxIdx;
        G.lastSendTarget = G.mTarget;
        G.sendsFdr = true;
        renderMaster();
        renderStrips();
        renderSends();
      } else if (meta.kind === 'fx') {
        const now = performance.now();
        const isDbl = (e.detail >= 2) || (lastFxClick.id === fid && (now - lastFxClick.ts) < 420);
        lastFxClick.id = fid; lastFxClick.ts = isDbl ? 0 : now;
        if (isDbl) {
          S.fxSel = meta.fxIdx;
          NG.setScreen('fx');
          return;
        }
        if (!G.mTarget.startsWith('bus')) {
          G.mTarget = 'fxret' + meta.fxIdx;
          G.sendsFdr = false;
        }
        selectTarget('fx', meta.fxIdx);
        openProcFromMixer();
        renderMaster();
      }
    });
  });

  if (S.layer === 'dca' && G.dcaSpill >= 0 && ids.length === 1) {
    const hint = document.createElement('div');
    hint.className = 'spill-hint';
    hint.innerHTML = `<b>DCA ${G.dcaSpill + 1} BOŞ</b><span>Kanal atamak için DCA üzerindeki <b>⚙ DÜZ</b> butonuna tıklayın.</span>`;
    box.appendChild(hint);
  }
  renderStrips();
  if (typeof updatePeqJumpBar === 'function') updatePeqJumpBar();
};
const lastFxClick = { id: '', ts: 0 };

/* Hafif dokunsal titreşim (destekleyen cihazlarda) */
NG.haptic = function(ms = 10) {
  try {
    if (navigator && typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  } catch (_) {}
};

/* Telefon yatay modda fader sürüklerken yüzen dB baloncuğu (#phFaderHud) */
let phHudEl = null;
function showPhFaderHud(track, db) {
  const appEl = $('#app');
  if (!appEl || !appEl.classList.contains('is-phone')) return;
  if (!phHudEl) {
    phHudEl = document.getElementById('phFaderHud');
    if (!phHudEl) {
      phHudEl = document.createElement('div');
      phHudEl.id = 'phFaderHud';
      phHudEl.className = 'hidden';
      appEl.appendChild(phHudEl);
    }
  }
  const strip = track.closest('.strip');
  let label = '';
  let isMuted = false;
  if (strip) {
    const chid = $('.chid', strip);
    const sname = $('.sname', strip);
    label = (chid && chid.textContent.trim()) || (sname && sname.textContent.trim()) || 'CH';
    isMuted = strip.classList.contains('m');
  } else if (track.id === 'mTrack') {
    const badge = $('#mfBadge');
    label = (badge && badge.textContent.trim()) || 'LR';
    const mm = $('#mMute');
    isMuted = !!(mm && mm.classList.contains('on'));
  } else {
    label = 'LVL';
  }
  const dbStr = db <= -80 ? '-∞' : `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
  phHudEl.textContent = `${label} · ${dbStr}`;
  phHudEl.classList.toggle('unity', !isMuted && Math.abs(db) < 0.05);
  phHudEl.classList.toggle('muted', isMuted);
  phHudEl.classList.remove('hidden');

  const anchor = strip || track;
  const r = anchor.getBoundingClientRect();
  const cx = clamp(r.left + r.width * 0.5, 58, window.innerWidth - 58);
  const topPx = Math.max(42, r.top - 2);
  phHudEl.style.left = cx.toFixed(1) + 'px';
  phHudEl.style.top = topPx.toFixed(1) + 'px';
}
function hidePhFaderHud() {
  if (phHudEl) phHudEl.classList.add('hidden');
}

function bindFader(track, getDb, setDb, onDown, onEnd, capEl) {
  let activePtrId = null;
  let startY = 0;
  let startT = 0;
  let rectTop = 0;
  let rectH = 120;
  let baseTopPx = 0;
  let capHalfH = 21;
  let lastDb = NaN;
  let lastTapTs = 0;
  let lastTapY = 0;
  let lastTapMoved = false;
  let downX = 0;
  let downY = 0;
  let dragEngaged = false;
  const prepCapGpu = () => {
    if (!capEl) return;
    capEl.dataset.dragging = '1';
    capHalfH = (capEl.offsetHeight || 42) * 0.5;
    baseTopPx = 14 + (rectH - 28) * dbToT(getDb());
    capEl.style.top = baseTopPx.toFixed(1) + 'px';
    capEl.style.transform = `translate3d(-50%,${(-capHalfH).toFixed(1)}px,0)`;
  };
  const moveCapGpu = t => {
    if (!capEl) return;
    const curTopPx = 14 + (rectH - 28) * t;
    const yShift = (curTopPx - baseTopPx) - capHalfH;
    capEl.style.transform = `translate3d(-50%,${yShift.toFixed(1)}px,0)`;
  };
  const commitCapTop = () => {
    if (!capEl) return;
    delete capEl.dataset.dragging;
    capEl.style.top = topCss(dbToT(getDb()));
    capEl.style.transform = '';
  };
  const applyDb = rawDb => {
    let db = rawDb;
    if (Math.abs(db) < 0.15) db = 0;
    if (db < -80) db = -100;
    if (NG.Access && typeof NG.Access.clampFaderDb === 'function') {
      db = NG.Access.clampFaderDb(db);
    }
    const qDb = Math.round(db * 10) / 10;
    if (qDb === lastDb) return;
    const prevDb = lastDb;
    lastDb = qDb;
    if (activePtrId !== null && !Number.isNaN(prevDb) && ((prevDb < 0 && qDb >= 0) || (prevDb > 0 && qDb <= 0))) {
      NG.haptic(8);
    }
    if (activePtrId !== null) {
      moveCapGpu(dbToT(qDb));
      showPhFaderHud(track, qDb);
    }
    setDb(qDb);
  };
  const upd = (e) => {
    const s = S.scale || 1;
    const sys = (S.settings && S.settings.system) || {};
    const absJump = sys.faderTouch === 'absolute';
    const sens = sys.fineFader ? 0.45 : (Number(sys.faderSens) > 0 ? Number(sys.faderSens) : 1.0);
    let t;
    if (!absJump) {
      const dy = (e.clientY - startY) / s;
      t = clamp(startT + (dy / (rectH - 28)) * sens, 0, 1);
    } else {
      const y = (e.clientY - rectTop) / s;
      t = clamp((y - 14) / (rectH - 28), 0, 1);
    }
    applyDb(tToDb(t));
  };
  let axisLock = ''; // '' | 'y' (fader) | 'x' (yatay kanal bankası kaydırma)
  let stripScroller = null;
  let scrollStartLeft = 0;
  track.addEventListener('touchstart', e => {
    // Mobil tarayıcıda yatay/dikey kaydırma beklemesini (scroll disambiguation) sıfırla
    e.preventDefault();
  }, { passive: false });
  track.addEventListener('pointerdown', e => {
    e.stopPropagation();
    e.preventDefault();
    if (activePtrId !== null) return;
    const nowTs = performance.now();
    const allowDbl = !(S.settings && S.settings.system && S.settings.system.dblTapZero === false);
    if (allowDbl && !lastTapMoved && (nowTs - lastTapTs) < 240 && Math.abs(e.clientY - lastTapY) < 10) {
      lastTapTs = 0;
      lastDb = NaN;
      onDown && onDown();
      applyDb(0);
      NG.haptic(8);
      commitCapTop();
      onEnd && onEnd(false);
      return;
    }
    lastTapTs = nowTs;
    lastTapY = e.clientY;
    lastTapMoved = false;
    downX = e.clientX;
    downY = e.clientY;
    const hitCap = !!(capEl && (e.target === capEl || capEl.contains(e.target)));
    axisLock = hitCap ? 'y' : '';
    dragEngaged = hitCap;
    stripScroller = track.closest ? track.closest('#strips') : null;
    scrollStartLeft = stripScroller ? stripScroller.scrollLeft : 0;
    activePtrId = e.pointerId;
    if (dragEngaged) activeFaderDragCount++;
    try { track.setPointerCapture(e.pointerId); } catch (_) {}
    onDown && onDown();
    const r = track.getBoundingClientRect();
    rectTop = r.top;
    rectH = Math.max(40, r.height / (S.scale || 1));
    startY = e.clientY;
    const initDb = getDb();
    startT = dbToT(initDb);
    if (dragEngaged) {
      prepCapGpu();
      showPhFaderHud(track, initDb);
    }
    lastDb = initDb;
  });
  track.addEventListener('pointermove', e => {
    if (activePtrId === null || e.pointerId !== activePtrId) return;
    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    const dxAbs = Math.abs(dx);
    const dyAbs = Math.abs(dy);

    // Yatay sürükleme modundaysa kanal şeritlerini pürüzsüz kaydır (Qu-24 hissi)
    if (axisLock === 'x') {
      if (stripScroller) {
        stripScroller.scrollLeft = scrollStartLeft - dx;
        stripScroller.dataset.dragged = '1';
      }
      lastTapMoved = true;
      return;
    }

    // Boş kanala dokunulduysa önce eksen kararını ver: yatay → şerit kaydır, dikey → fader
    if (!dragEngaged) {
      if (stripScroller && dxAbs >= 8 && dxAbs > dyAbs * 1.15) {
        axisLock = 'x';
        lastTapMoved = true;
        stripScroller.classList.add('scrolling');
        stripScroller.scrollLeft = scrollStartLeft - dx;
        stripScroller.dataset.dragged = '1';
        return;
      }
      if (dyAbs < 8 || dyAbs < dxAbs * 1.15) return;
      axisLock = 'y';
      dragEngaged = true;
      activeFaderDragCount++;
      lastTapMoved = true;
      startY = e.clientY;
      const curDb = getDb();
      startT = dbToT(curDb);
      prepCapGpu();
      showPhFaderHud(track, curDb);
    } else if (dyAbs >= 6) {
      lastTapMoved = true;
    }
    upd(e);
  });
  const end = e => {
    if (activePtrId === null || (e && e.pointerId !== undefined && e.pointerId !== activePtrId)) return;
    const endX = (e && typeof e.clientX === 'number') ? e.clientX : downX;
    const endY = (e && typeof e.clientY === 'number') ? e.clientY : downY;
    const wasTap = !lastTapMoved && axisLock !== 'x' && Math.abs(endY - downY) < 6 && Math.abs(endX - downX) < 10;
    const hadDrag = dragEngaged;
    const wasHScroll = axisLock === 'x';
    activePtrId = null;
    dragEngaged = false;
    axisLock = '';
    if (hadDrag && activeFaderDragCount > 0) activeFaderDragCount--;
    lastDb = NaN;
    hidePhFaderHud();
    if (wasHScroll && stripScroller) {
      stripScroller.classList.remove('scrolling');
      setTimeout(() => { if (stripScroller) stripScroller.dataset.dragged = '0'; }, 30);
    }
    if (hadDrag) commitCapTop();
    else if (capEl) delete capEl.dataset.dragging;
    onEnd && onEnd(wasTap);
  };
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
  track.addEventListener('lostpointercapture', () => end());
}

function rebuildMixRail() {
  const rail = $('#mixRail');
  if (!rail) return;
  rail.innerHTML = '';
  const caps = NG.getMixerCaps ? NG.getMixerCaps() : { buses: 6 };
  const addDiv = () => {
    const d = document.createElement('div');
    d.className = 'mr-div';
    rail.appendChild(d);
  };
  const mkBtn = (label, cls, mt, onClick, onDbl) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mr-btn ' + cls;
    b.textContent = label;
    b.dataset.mt = mt;
    if (mt === 'main') b.id = 'mainSel';
    b.onclick = onClick;
    if (onDbl) b.ondblclick = onDbl;
    rail.appendChild(b);
    return b;
  };

  // 1) MAIN LR
  mkBtn('LR', 'main on', 'main', () => {
    G.mTarget = 'main';
    G.sendsFdr = false;
    if (S.screen !== 'processing') {
      S.layer = 'inputs';
      G.dcaSpill = -1;
      $$('#railBot [data-layer]').forEach(x => x.classList.toggle('on', x.dataset.layer === 'inputs'));
      NG.setScreen('processing');
      NG.buildStrips();
    }
    selectTarget('main', 0);
  });

  addDiv();

  // 2) BUS 1–N (XR18: 6 Bus · X32: 16 Bus · Qu-24: MIX 1–10, GRP 1–4, MTX 1–4)
  for (let i = 0; i < caps.buses; i++) {
    const mt = 'bus' + i;
    const bCode = NG.getBusCode ? NG.getBusCode(i) : ('BUS ' + (i + 1));
    const bCls = (caps.id === 'qu24' && i >= 9) ? 'bus mtx' : ((caps.id === 'qu24' && i >= 7) ? 'bus grp' : 'bus');
    mkBtn(bCode, bCls, mt, () => {
      if (S.screen !== 'processing') {
        G.mTarget = mt;
        G.lastSendTarget = mt;
        G.sendsFdr = true;
        NG.setScreen('processing');
        openActiveMasterDsp();
        return;
      }
      if (G.mTarget === mt) {
        G.mTarget = 'main';
        G.sendsFdr = false;
      } else {
        G.mTarget = mt;
        G.lastSendTarget = mt;
        G.sendsFdr = true;
      }
      openActiveMasterDsp();
    });
  }

  addDiv();

  // 3) FX 1–4 SEND
  for (let i = 0; i < 4; i++) {
    const mt = 'fx' + i;
    mkBtn('FX' + (i + 1) + ' SND', 'fx', mt, () => {
      if (S.screen === 'fx') {
        S.fxSel = i;
        G.mTarget = mt;
        G.lastSendTarget = mt;
        G.sendsFdr = true;
        if (NG.renderFx) NG.renderFx();
        renderMaster();
        return;
      }
      if (S.screen !== 'processing') {
        G.mTarget = mt;
        G.lastSendTarget = mt;
        G.sendsFdr = true;
        NG.setScreen('processing');
        if (getSelTarget().kind !== 'ch') selectTarget('ch', S.sel);
        else { renderMaster(); renderStrips(); renderSends(); }
        return;
      }
      if (G.mTarget === mt) {
        G.mTarget = 'main';
        G.sendsFdr = false;
      } else {
        G.mTarget = mt;
        G.lastSendTarget = mt;
        G.sendsFdr = true;
      }
      if (getSelTarget().kind !== 'ch') selectTarget('ch', S.sel);
      else { renderMaster(); renderStrips(); renderSends(); }
    }, e => {
      e.stopPropagation();
      S.fxSel = i;
      NG.setScreen('fx');
    });
  }

  addDiv();

  // 4) FX 1–4 RETURN
  for (let i = 0; i < 4; i++) {
    const mt = 'fxret' + i;
    mkBtn('FX' + (i + 1) + ' RET', 'fxret', mt, () => {
      if (S.screen === 'fx') {
        S.fxSel = i;
        G.mTarget = mt;
        G.sendsFdr = false;
        if (NG.renderFx) NG.renderFx();
        renderMaster();
        return;
      }
      if (S.screen !== 'processing') {
        G.mTarget = mt;
        G.sendsFdr = false;
        NG.setScreen('processing');
        openActiveMasterDsp();
        return;
      }
      if (G.mTarget === mt) {
        G.mTarget = 'main';
        G.sendsFdr = false;
      } else {
        G.mTarget = mt;
        G.sendsFdr = false;
      }
      openActiveMasterDsp();
    }, e => {
      e.stopPropagation();
      S.fxSel = i;
      NG.setScreen('fx');
    });
  }
}
NG.rebuildMixRail = rebuildMixRail;

function buildStatic() {
  const mScaleEl = $('#mScale');
  if (mScaleEl) {
    [[10, '+10'], [5, '+5'], [0, '0dB'], [-5, '-5'], [-10, '-10'], [-20, '-20'], [-40, '-40'], [-100, '-∞']].forEach(([d, l]) => {
      const s = document.createElement('span'); s.textContent = l; if (d === 0) s.className = 'z'; s.style.top = topCss(dbToT(d)); mScaleEl.appendChild(s);
    });
  }
  rebuildMixRail();
  const mPaflBtn = $('#mPafl');
  const mPaflPhBtn = $('#mPaflPh');
  const toggleMasterPafl = e => {
    if (e) e.stopPropagation();
    if (NG.haptic) NG.haptic(12);
    const p = parseMasterTarget(G.mTarget);
    const idx = p.idx || 0;
    if (p.type === 'bus') {
      G.busPafl[idx] = !G.busPafl[idx];
      if (NG.MixerBridge && NG.MixerBridge.setSolo) NG.MixerBridge.setSolo('bus', idx, G.busPafl[idx]);
      const partnerBus = typeof NG.getLinkedBusPartner === 'function' ? NG.getLinkedBusPartner(idx) : -1;
      if (partnerBus >= 0) {
        G.busPafl[partnerBus] = G.busPafl[idx];
        if (NG.MixerBridge && NG.MixerBridge.setSolo) NG.MixerBridge.setSolo('bus', partnerBus, G.busPafl[partnerBus]);
      }
    } else if (p.type === 'fxret') {
      G.fxPafl[idx] = !G.fxPafl[idx];
      if (NG.MixerBridge && NG.MixerBridge.setSolo) NG.MixerBridge.setSolo('fx', idx, G.fxPafl[idx]);
    } else if (p.type === 'fx') {
      if (!Array.isArray(G.fxSendPafl)) G.fxSendPafl = [false, false, false, false];
      G.fxSendPafl[idx] = !G.fxSendPafl[idx];
      if (NG.MixerBridge && NG.MixerBridge.setSolo) NG.MixerBridge.setSolo('fxsend', idx, G.fxSendPafl[idx]);
    } else {
      G.mpafl = !G.mpafl;
      if (NG.MixerBridge && NG.MixerBridge.setSolo) NG.MixerBridge.setSolo('main', 0, G.mpafl);
    }
    renderMaster();
    renderStrips();
  };
  if (mPaflBtn) mPaflBtn.onclick = toggleMasterPafl;
  if (mPaflPhBtn) mPaflPhBtn.onclick = toggleMasterPafl;
  const masterPanel = $('#master');
  if (masterPanel) {
    masterPanel.addEventListener('click', e => {
      if (e.target.closest('#mMute,#mTrack,#mPafl,.mf-ph-foot')) return;
      openActiveMasterDsp();
    });
  }
  const mfBadge = $('#mfBadge');
  if (mfBadge) {
    mfBadge.style.cursor = 'pointer';
    mfBadge.title = 'Üst Processing ekranında bu çıkışı aç';
  }
  const fxJumpBtn = $('#preFxRackBtn');
  if (fxJumpBtn) {
    fxJumpBtn.onclick = () => {
      const t = getSelTarget();
      if (t.kind === 'fx') S.fxSel = t.idx;
      NG.setScreen('fx');
    };
  }
  const outBusLinkBtn = $('#preOutBusLinkBtn');
  if (outBusLinkBtn) {
    outBusLinkBtn.onclick = () => {
      const t = getSelTarget();
      if (t.kind !== 'bus') return;
      if (!Array.isArray(G.busLink)) G.busLink = [false, false, false];
      const pairIdx = Math.floor(t.idx / 2);
      G.busLink[pairIdx] = !G.busLink[pairIdx];
      if (G.busLink[pairIdx]) syncLinkedBusPair(pairIdx);
      if (NG.MixerBridge) NG.MixerBridge.setBusLink(pairIdx, G.busLink[pairIdx]);
      NG.renderAll();
    };
  }
  $$('#prePanQuick button').forEach(b => {
    b.onclick = () => {
      const val = +b.dataset.panq;
      const t = getSelTarget();
      setP('pan', val);
      if (NG.MixerBridge) NG.MixerBridge.syncControlPath(t.idx, 'pan', val, t.kind);
      NG.renderAll();
    };
  });

  const getCurMasterDb = () => {
    const p = parseMasterTarget(G.mTarget);
    if (p.type === 'main') return G.mdb;
    if (p.type === 'fx') return G.fxSendDb[p.idx];
    if (p.type === 'fxret') return G.fxDb[p.idx];
    return G.busDb[p.idx];
  };
  const setCurMasterDb = v => {
    const br = NG.MixerBridge;
    const p = parseMasterTarget(G.mTarget);
    if (p.type === 'main') {
      G.mdb = v;
      if (br) br.setStripFader('main', 0, v);
    } else if (p.type === 'fx') {
      G.fxSendDb[p.idx] = v;
      if (br) br.setStripFader('fxsend', p.idx, v);
    } else if (p.type === 'fxret') {
      G.fxDb[p.idx] = v;
      if (br) br.setStripFader('fx', p.idx, v);
    } else {
      const prevDb = G.busDb[p.idx];
      G.busDb[p.idx] = v;
      if (br) br.setStripFader('bus', p.idx, v);
      const partnerBus = typeof NG.getLinkedBusPartner === 'function' ? NG.getLinkedBusPartner(p.idx) : -1;
      if (partnerBus >= 0) {
        const delta = v - prevDb;
        G.busDb[partnerBus] = clamp(Math.round((G.busDb[partnerBus] + delta) * 10) / 10, -100, 10);
        if (br) br.setStripFader('bus', partnerBus, G.busDb[partnerBus]);
      }
    }
  };

  const mCapEl = $('#mCap');
  const mReadEl = $('#mRead');
  const mTrackEl = $('#mTrack');
  if (mTrackEl) {
    bindFader(mTrackEl, getCurMasterDb, v => {
      setCurMasterDb(v);
      if (mReadEl) {
        const suffix = mReadEl.textContent.split(' · ')[1] || 'LR';
        mReadEl.textContent = dbTxt(v) + ' · ' + suffix;
      }
    }, null, () => {
      renderMaster();
      if (S.layer === 'mix' || S.layer === 'fx' || S.layer === 'c1' || S.layer === 'c2' || S.layer === 'c3') renderStrips();
    }, mCapEl);
  }
  const mMuteEl = $('#mMute');
  if (mMuteEl) mMuteEl.onclick = () => {
    if (NG.haptic) NG.haptic(12);
    const br = NG.MixerBridge;
    const p = parseMasterTarget(G.mTarget);
    if (p.type === 'main') {
      G.mmute = !G.mmute;
      if (br) br.setStripMute('main', 0, G.mmute);
    } else if (p.type === 'fx') {
      G.fxSendMute[p.idx] = !G.fxSendMute[p.idx];
      if (br) br.setStripMute('fxsend', p.idx, G.fxSendMute[p.idx]);
    } else if (p.type === 'fxret') {
      G.fxMute[p.idx] = !G.fxMute[p.idx];
      if (br) br.setStripMute('fx', p.idx, G.fxMute[p.idx]);
    } else {
      G.busMute[p.idx] = !G.busMute[p.idx];
      if (br) br.setStripMute('bus', p.idx, G.busMute[p.idx]);
      const partnerBus = typeof NG.getLinkedBusPartner === 'function' ? NG.getLinkedBusPartner(p.idx) : -1;
      if (partnerBus >= 0) {
        G.busMute[partnerBus] = G.busMute[p.idx];
        if (br) br.setStripMute('bus', partnerBus, G.busMute[partnerBus]);
      }
    }
    renderMaster(); renderStrips();
  };
  const toggleSof = e => {
    if (e) e.stopPropagation();
    if (!isSofTarget(G.mTarget)) {
      G.mTarget = isSofTarget(G.lastSendTarget) ? G.lastSendTarget : 'bus0';
      G.sendsFdr = true;
    } else {
      G.mTarget = 'main';
      G.sendsFdr = false;
    }
    openActiveMasterDsp();
    renderMaster();
    renderStrips();
    renderSends();
  };
  const sofTop = $('#sendsFdr');
  const sofPh = $('#sendsFdrPh');
  if (sofTop) sofTop.onclick = toggleSof;
  if (sofPh) sofPh.onclick = toggleSof;

  const syncChMg = () => { if (NG.MixerBridge) NG.MixerBridge.setChMuteGroups(S.sel, cur().mg); };

  const pm = $('#preMeter'); if (pm) for (let k = 0; k < 18; k++) pm.appendChild(document.createElement('i'));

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
  if (sw) {
    const none = document.createElement('button'); none.className = 'sw none'; none.textContent = 'NÖTR'; none.onclick = () => { const t = getSelTarget(); cur().color = null; if (NG.MixerBridge) NG.MixerBridge.setChannelColor(t.kind, t.idx, null); NG.renderAll(); }; sw.appendChild(none);
    COLORS.forEach(c => { const b = document.createElement('button'); b.className = 'sw'; b.style.background = c; b.dataset.c = c; b.onclick = () => { const t = getSelTarget(); cur().color = c; if (NG.MixerBridge) NG.MixerBridge.setChannelColor(t.kind, t.idx, c); NG.renderAll(); }; sw.appendChild(b); });
  }
  const dcaAsg = $('#dcaAssign'), mgAsg = $('#mgAssign');
  for (let k = 0; k < 4; k++) {
    if (dcaAsg) { const a = document.createElement('button'); a.className = 'circ dca'; a.textContent = String(k + 1); a.onclick = () => { cur().dca[k] ^= 1; NG.renderAll(); }; dcaAsg.appendChild(a); }
    if (mgAsg) { const m = document.createElement('button'); m.className = 'sqb'; m.textContent = String(k + 1); m.onclick = () => { cur().mg[k] ^= 1; syncChMg(); NG.renderAll(); }; mgAsg.appendChild(m); }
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
        if (NG.saveCustomLayers) NG.saveCustomLayers();
        if (S.layer === ck) NG.buildStrips();
        NG.renderAll();
      };
      preCl.appendChild(b);
    });
  }
  const nameSaveBtn = $('#nameSave');
  if (nameSaveBtn) nameSaveBtn.onclick = () => {
    const t = getSelTarget();
    const raw = $('#nameIn').value.trim().toUpperCase().slice(0, 10);
    const finalName = raw || NG.getDefaultName(t.kind, t.idx);
    cur().name = finalName;
    if (t.kind === 'bus') NG.BUS_NAMES[t.idx] = finalName;
    if (NG.MixerBridge) NG.MixerBridge.setChannelName(t.kind, t.idx, finalName);
    NG.renderAll();
  };
  const insSlotsEl = $('#insSlots');
  if (insSlotsEl) { insSlotsEl.innerHTML = ''; INSERT_FX.forEach((n, k) => { const b = document.createElement('button'); b.className = 'chipb'; b.innerHTML = `FX ${k + 1}<small>${n}</small>`; b.onclick = () => { const t = getSelTarget(); cur().insSlot = k; cur().insOn = true; if (NG.MixerBridge) NG.MixerBridge.setChannelInsert(t.idx, true, k, t.kind); mirrorInsertToPartner(t, true, k); NG.renderAll(); }; b.dataset.slot = k; insSlotsEl.appendChild(b); }); }
  const insClearEl = $('#insClear');
  if (insClearEl) insClearEl.onclick = () => { const t = getSelTarget(); cur().insSlot = -1; cur().insOn = false; if (NG.MixerBridge) NG.MixerBridge.setChannelInsert(t.idx, false, -1, t.kind); mirrorInsertToPartner(t, false, -1); NG.renderAll(); };

  const outIns = $('#outInsSlots');
  if (outIns) {
    outIns.innerHTML = '';
    for (let k = 0; k < 4; k++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chipb';
      b.dataset.slot = k;
      const fxNm = (S.fxRack && S.fxRack[k] && S.fxRack[k].name) ? S.fxRack[k].name : (INSERT_FX[k] || ('FX ' + (k + 1)));
      b.innerHTML = `FX ${k + 1}<small>${fxNm}</small>`;
      b.onclick = () => {
        const t = getSelTarget();
        cur().insSlot = k;
        cur().insOn = true;
        if (NG.MixerBridge) NG.MixerBridge.setChannelInsert(t.idx, true, k, t.kind);
        mirrorInsertToPartner(t, true, k);
        NG.renderAll();
      };
      outIns.appendChild(b);
    }
  }
  const outInsClr = $('#outInsClear');
  if (outInsClr) outInsClr.onclick = () => {
    const t = getSelTarget();
    cur().insSlot = -1;
    cur().insOn = false;
    if (NG.MixerBridge) NG.MixerBridge.setChannelInsert(t.idx, false, -1, t.kind);
    mirrorInsertToPartner(t, false, -1);
    NG.renderAll();
  };
  const outInsJmp = $('#outInsJump');
  if (outInsJmp) outInsJmp.onclick = () => {
    const cObj = cur();
    if (cObj && cObj.insSlot >= 0) S.fxSel = cObj.insSlot;
    NG.setScreen('fx');
  };

  const gateModesEl = $('#gateModes');
  if (gateModesEl) [['EXP2', 'EXP 2:1'], ['EXP3', 'EXP 3:1'], ['EXP4', 'EXP 4:1'], ['GATE', 'GATE'], ['DUCK', 'DUCKER']].forEach(([v, l]) => {
    const b = document.createElement('button'); b.textContent = l; b.dataset.m = v; b.onclick = () => { const t = getSelTarget(); cur().gate.mode = v; if (NG.MixerBridge) NG.MixerBridge.setGate(S.sel, { mode: v }, true); mirrorControlToPartner(t, 'gate.mode', v); NG.renderAll(); }; gateModesEl.appendChild(b);
  });

  const rebuildSendsPanel = () => {
    const br = $('#busRows'), fr = $('#fxRows');
    if (!br || !fr) return;
    br.innerHTML = '';
    fr.innerHTML = '';
    const caps = NG.getMixerCaps ? NG.getMixerCaps() : { id: 'xr18', buses: 6 };
    const busN = caps.buses || 6;
    const ttl = $('#sendsBusTitle');
    if (ttl) {
      ttl.textContent = caps.id === 'x32'
        ? 'MIXBUS 1–16 SENDS'
        : (caps.id === 'qu24' ? 'MIX 1–10 · GRP 1–4 SENDS' : 'AUX 1–6 SENDS');
    }
    for (let k = 0; k < busN; k++) br.appendChild(sendRow('bus', k));
    for (let k = 0; k < 4; k++) fr.appendChild(sendRow('fx', k));
    br.style.overflowY = busN > 6 ? 'auto' : '';
    initBusLinkPanPop();
  };
  NG.rebuildSendsPanel = rebuildSendsPanel;
  rebuildSendsPanel();
  const sofInSends = $('#sendsSofBtn');
  if (sofInSends) sofInSends.onclick = () => {
    if (!isSofTarget(G.mTarget)) {
      G.mTarget = isSofTarget(G.lastSendTarget) ? G.lastSendTarget : 'bus0';
      G.sendsFdr = true;
    } else {
      G.mTarget = 'main';
      G.sendsFdr = false;
    }
    renderMaster();
    renderStrips();
    renderSends();
  };
  initBusLinkPanPop();

  try { buildPeq(); } catch (e) { console.error('[NG BOOT] buildPeq:', e); }
  try { buildGateComp(); } catch (e) { console.error('[NG BOOT] buildGateComp:', e); }
  try { initDropdownsAndCompPages(); } catch (e) { console.error('[NG BOOT] initDropdowns:', e); }
  try { if (typeof NG.wireRouting === 'function') NG.wireRouting(); } catch (e) { console.error('[NG BOOT] wireRouting:', e); }
}

/* Gerçek Behringer XR18 / X-Air logaritmik fader/send eğrisi (-∞=0%, -60=6.25%, -30=25%, -20=37.5%, -10=50%, 0dB=75%, +10=100%) */
function sendDbToT(db) {
  if (NG.xr18 && typeof NG.xr18.faderDbToFloat === 'function') return NG.xr18.faderDbToFloat(db);
  if (db <= -90) return 0;
  if (db >= 10) return 1;
  if (db >= -10) return (db + 30) / 40;
  if (db >= -30) return (db + 50) / 80;
  if (db >= -60) return (db + 70) / 160;
  return Math.max(0, (db + 90) / 480);
}
function tToSendDb(t) {
  const n = clamp(t, 0, 1);
  if (n < 0.015) return -100;
  let db = (NG.xr18 && typeof NG.xr18.floatToFaderDb === 'function')
    ? NG.xr18.floatToFaderDb(n)
    : (n >= 0.5 ? n * 40 - 30 : (n >= 0.25 ? n * 80 - 50 : (n >= 0.0625 ? n * 160 - 70 : n * 480 - 90)));
  if (Math.abs(db) <= 0.4) return 0; // Unity 0 dB mıknatıs yakalama
  return db > -20 ? Math.round(db * 2) / 2 : Math.round(db);
}
function normalizeSendTap(tap, kind) {
  if (tap === 'POST') return 'POST-FD';
  if (tap === 'PRE') return 'PRE-FD';
  if (kind === 'fx' && tap === 'SUBGRP') return 'POST-FD';
  return tap || (kind === 'fx' ? 'POST-FD' : 'PRE-FD');
}
function getStereoPartnerIdx(chIdx) {
  return typeof NG.getLinkedChannelPartner === 'function' ? NG.getLinkedChannelPartner(chIdx) : -1;
}
function syncSendPartner(chIdx, kind, k, fields) {
  const pIdx = getStereoPartnerIdx(chIdx);
  if (pIdx < 0 || !S.ch[pIdx]) return;
  const dst = S.ch[pIdx].sends[kind][k];
  if (!dst) return;
  if (fields.db !== undefined) dst.db = fields.db;
  if (fields.on !== undefined) dst.on = fields.on;
  if (fields.tap !== undefined) dst.tap = fields.tap;
}

function sendRow(kind, k) {
  const r = document.createElement('div');
  r.className = 'srow' + (kind === 'fx' ? ' fxr' : '');
  const targetId = kind === 'bus' ? ('bus' + k) : ('fx' + k);
  const sendNum = kind === 'bus' ? (k + 1) : (NG.getFxSendNum ? NG.getFxSendNum(k) : (7 + k));
  const tapOpts = kind === 'bus' ? (NG.TAPS || ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD', 'SUBGRP'])
                                 : (NG.FX_TAPS || ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD']);
  const dotsHtml = tapOpts.map((_, idx) => `<i data-d="${idx}"></i>`).join('');
  const busLbl = (S.buses && S.buses[k] && S.buses[k].name) ? S.buses[k].name : (BUS_NAMES[k] || ('MIX BUS ' + (k + 1)));
  const busCode = NG.getBusCode ? NG.getBusCode(k) : ('BUS ' + (k + 1));
  const titleHtml = kind === 'bus'
    ? `<span>${busCode}<i class="s-link-tag hidden">ST</i></span><small>${busLbl}</small>`
    : `<span>FX ${k + 1}</span><small>${(S.fxRack && S.fxRack[k] && S.fxRack[k].name) || FX_NAMES[k][0]}</small>`;

  r.innerHTML = `<button type="button" class="nm" title="Sends on Fader hedefi seç">${titleHtml}</button>`
    + `<div class="twheel t-pre" title="Sağa/sola kaydır veya oklarla çevir">`
      + `<div class="tw-top"><button type="button" class="tw-arr" data-dir="-1" aria-label="Önceki tap">◂</button><span class="tw-lbl">PRE-FD</span><button type="button" class="tw-arr" data-dir="1" aria-label="Sonraki tap">▸</button></div>`
      + `<div class="tw-dots">${dotsHtml}</div>`
    + `</div>`
    + `<div class="lv" title="Sürükle · Çift tıkla: 0 dB"><div class="s-track"><u></u><i class="stk" style="left:25%"></i><i class="stk" style="left:50%"></i><i class="stk z" style="left:75%"></i></div><b class="s-thumb"></b><span class="s-dbv"></span></div>`;

  const sd = () => cur().sends && cur().sends[kind] ? cur().sends[kind][k] : null;
  const applyTap = nextTap => {
    const s = sd();
    if (!s) return;
    const tgt = getSelTarget();
    s.tap = nextTap;
    if (tgt.kind === 'ch') syncSendPartner(S.sel, kind, k, { tap: nextTap });
    // Bus stereo link aktifse eş bus'ın tap noktasını da uyumlu tut
    if (kind === 'bus' && Array.isArray(G.busLink) && G.busLink[Math.floor(k / 2)]) {
      const pairK = (k % 2 === 0) ? k + 1 : k - 1;
      if (cur().sends.bus[pairK]) {
        cur().sends.bus[pairK].tap = nextTap;
        if (tgt.kind === 'ch') syncSendPartner(S.sel, 'bus', pairK, { tap: nextTap });
        if (NG.MixerBridge) NG.MixerBridge.setSendTap(tgt.idx, pairK + 1, nextTap, tgt.kind);
      }
    }
    if (NG.MixerBridge) NG.MixerBridge.setSendTap(tgt.idx, sendNum, nextTap, tgt.kind);
    renderSends();
  };
  const stepTap = dir => {
    const s = sd();
    if (!s) return;
    const curTap = normalizeSendTap(s.tap, kind);
    const curIdx = Math.max(0, tapOpts.indexOf(curTap));
    const nextIdx = (curIdx + dir + tapOpts.length) % tapOpts.length;
    applyTap(tapOpts[nextIdx]);
  };

  // Bus / FX rozetine basınca doğrudan o Bus/FX için Sends on Fader'a geç
  $('.nm', r).onclick = () => {
    if (G.mTarget === targetId) {
      G.mTarget = 'main';
      G.sendsFdr = false;
    } else {
      G.mTarget = targetId;
      G.lastSendTarget = targetId;
      G.sendsFdr = true;
    }
    renderMaster();
    renderStrips();
    renderSends();
  };

  // Dokunmatik Tap Tekerleği (her noktadan sağa/sola kaydır, oklara bas veya fare tekerleği)
  const wheel = $('.twheel', r);
  let wDown = false, wMoved = false, wStartX = 0, wLastStepX = 0, wArrDir = 0;
  wheel.addEventListener('pointerdown', e => {
    const arr = e.target.closest('.tw-arr');
    wArrDir = arr ? (+arr.dataset.dir) : 0;
    wDown = true;
    wMoved = false;
    wStartX = e.clientX;
    wLastStepX = e.clientX;
    wheel.classList.add('drag');
    wheel.setPointerCapture(e.pointerId);
  });
  wheel.addEventListener('pointermove', e => {
    if (!wDown) return;
    const dx = e.clientX - wLastStepX;
    if (Math.abs(e.clientX - wStartX) > 6) wMoved = true;
    if (Math.abs(dx) >= 16) {
      stepTap(dx > 0 ? 1 : -1);
      wLastStepX = e.clientX;
    }
  });
  const endWheel = () => {
    if (!wDown) return;
    const wasClick = !wMoved;
    const dir = wArrDir || 1;
    wDown = false;
    wArrDir = 0;
    wheel.classList.remove('drag');
    if (wasClick) stepTap(dir);
  };
  wheel.addEventListener('pointerup', endWheel);
  wheel.addEventListener('pointercancel', () => { wDown = false; wArrDir = 0; wheel.classList.remove('drag'); });
  wheel.addEventListener('wheel', e => {
    e.preventDefault();
    stepTap(e.deltaY > 0 || e.deltaX > 0 ? 1 : -1);
  }, { passive: false });

  // Seviye barı sürükleme + çift tıkla 0 dB Unity
  const lv = $('.lv', r);
  let dr = false;
  let lastTapTs = 0;

  const setLevel = dbVal => {
    const s = sd();
    if (!s) return;
    const tgt = getSelTarget();
    if (kind === 'bus' && normalizeSendTap(s.tap, kind) === 'SUBGRP') return;
    s.db = dbVal;
    s.on = dbVal > -99;
    if (tgt.kind === 'ch') syncSendPartner(S.sel, kind, k, { db: dbVal, on: s.on });
    if (kind === 'bus' && Array.isArray(G.busLink) && G.busLink[Math.floor(k / 2)]) {
      const pairK = (k % 2 === 0) ? k + 1 : k - 1;
      if (cur().sends.bus[pairK]) {
        cur().sends.bus[pairK].db = dbVal;
        cur().sends.bus[pairK].on = s.on;
        if (tgt.kind === 'ch') syncSendPartner(S.sel, 'bus', pairK, { db: dbVal, on: s.on });
        if (NG.MixerBridge) {
          NG.MixerBridge.setSendLevel(tgt.idx, pairK + 1, dbVal, tgt.kind);
          NG.MixerBridge.setSendOn(tgt.idx, pairK + 1, s.on, tgt.kind);
        }
      }
    }
    if (NG.MixerBridge) {
      NG.MixerBridge.setSendLevel(tgt.idx, sendNum, dbVal, tgt.kind);
      NG.MixerBridge.setSendOn(tgt.idx, sendNum, s.on, tgt.kind);
    }
    renderSends();
    if (G.mTarget !== 'main') renderStrips();
  };

  const up = e => {
    const b = lv.getBoundingClientRect();
    const t = clamp((e.clientX - b.left) / b.width, 0, 1);
    setLevel(tToSendDb(t));
  };

  lv.addEventListener('pointerdown', e => {
    const s = sd();
    if (!s) return;
    if (kind === 'bus' && normalizeSendTap(s.tap, kind) === 'SUBGRP') return;
    const now = performance.now();
    if (now - lastTapTs < 300) {
      lastTapTs = 0;
      setLevel(0);
      NG.renderAll();
      return;
    }
    lastTapTs = now;
    dr = true;
    lv.classList.add('drag');
    lv.setPointerCapture(e.pointerId);
    up(e);
  });
  lv.addEventListener('pointermove', e => { if (dr) up(e); });
  const endDrag = () => {
    if (!dr) return;
    dr = false;
    lv.classList.remove('drag');
    NG.renderAll();
  };
  lv.addEventListener('pointerup', endDrag);
  lv.addEventListener('pointercancel', endDrag);
  lv.addEventListener('dblclick', e => {
    e.preventDefault();
    setLevel(0);
    NG.renderAll();
  });

  return r;
}

function initBusLinkPanPop() {
  const rowsEl = $('#busLinkRows');
  if (!rowsEl) return;

  const caps = NG.getMixerCaps ? NG.getMixerCaps() : { id: 'xr18', buses: 6 };
  const pairCnt = caps.id === 'x32' ? 8 : (caps.id === 'qu24' ? 2 : 3);
  if (!Array.isArray(G.busLink)) G.busLink = Array(pairCnt).fill(false);
  while (G.busLink.length < pairCnt) G.busLink.push(false);
  rowsEl.innerHTML = '';
  rowsEl.style.overflowY = pairCnt > 3 ? 'auto' : '';

  const pairs = [];
  for (let pi = 0; pi < pairCnt; pi++) {
    const oddBus = pi * 2 + 1;
    const pfx = caps.id === 'qu24' ? 'MIX' : 'BUS';
    pairs.push({ idx: pi, oddBus, lbl: `${pfx} ${oddBus}–${oddBus + 1}` });
  }

  pairs.forEach(p => {
    const card = document.createElement('div');
    card.className = 'bpp-card';
    card.dataset.pair = p.idx;
    card.innerHTML = `<div class="bpp-ctop"><span class="bpp-lbl">${p.lbl}</span><button type="button" class="bpp-lnk">MONO</button><span class="bpp-val">OFF</span></div>`
      + `<div class="bpp-track" title="Sürükle · Çift tıkla: CENTER"><s class="bpp-mid"></s><u class="bpp-fill"></u><b class="bpp-thumb"></b></div>`;

    $('.bpp-lnk', card).onclick = () => {
      G.busLink[p.idx] = !G.busLink[p.idx];
      if (G.busLink[p.idx]) syncLinkedBusPair(p.idx);
      if (NG.MixerBridge) NG.MixerBridge.setBusLink(p.idx, G.busLink[p.idx]);
      NG.renderAll();
    };

    const tr = $('.bpp-track', card);
    let dragging = false;
    let lastTap = 0;

    const setPanVal = pv => {
      const c = cur();
      if (!Array.isArray(c.sends.busPan)) c.sends.busPan = Array(pairCnt).fill(0);
      while (c.sends.busPan.length < pairCnt) c.sends.busPan.push(0);
      c.sends.busPan[p.idx] = pv;
      const partner = getStereoPartnerIdx(S.sel);
      if (partner >= 0 && S.ch[partner]) {
        if (!Array.isArray(S.ch[partner].sends.busPan)) S.ch[partner].sends.busPan = Array(pairCnt).fill(0);
        while (S.ch[partner].sends.busPan.length < pairCnt) S.ch[partner].sends.busPan.push(0);
        S.ch[partner].sends.busPan[p.idx] = pv;
      }
      if (NG.MixerBridge) NG.MixerBridge.setSendPan(S.sel, p.oddBus, pv);
      renderSends();
    };

    const upd = e => {
      const r = tr.getBoundingClientRect();
      const t = clamp((e.clientX - r.left) / r.width, 0, 1);
      let pv = Math.round(t * 200 - 100);
      if (Math.abs(pv) <= 4) pv = 0;
      setPanVal(pv);
    };

    tr.addEventListener('pointerdown', e => {
      if (!G.busLink[p.idx]) return;
      const now = performance.now();
      if (now - lastTap < 300) {
        lastTap = 0;
        setPanVal(0);
        return;
      }
      lastTap = now;
      dragging = true;
      tr.setPointerCapture(e.pointerId);
      upd(e);
    });
    tr.addEventListener('pointermove', e => { if (dragging) upd(e); });
    const end = () => { dragging = false; };
    tr.addEventListener('pointerup', end);
    tr.addEventListener('pointercancel', end);
    tr.addEventListener('dblclick', () => { if (G.busLink[p.idx]) setPanVal(0); });

    rowsEl.appendChild(card);
  });

  const zeroBus = $('#sendsZeroBus');
  if (zeroBus) zeroBus.onclick = () => {
    const c = cur();
    c.sends.bus.forEach((s, k) => {
      if (normalizeSendTap(s.tap, 'bus') === 'SUBGRP') return;
      s.db = -100;
      s.on = false;
      syncSendPartner(S.sel, 'bus', k, { db: -100, on: false });
      if (NG.MixerBridge) {
        NG.MixerBridge.setSendLevel(S.sel, k + 1, -100);
        NG.MixerBridge.setSendOn(S.sel, k + 1, false);
      }
    });
    NG.renderAll();
  };
  const zeroFx = $('#sendsZeroFx');
  if (zeroFx) zeroFx.onclick = () => {
    const c = cur();
    c.sends.fx.forEach((s, k) => {
      s.db = -100;
      s.on = false;
      syncSendPartner(S.sel, 'fx', k, { db: -100, on: false });
      if (NG.MixerBridge) {
        const fxNum = NG.getFxSendNum ? NG.getFxSendNum(k) : (7 + k);
        NG.MixerBridge.setSendLevel(S.sel, fxNum, -100);
        NG.MixerBridge.setSendOn(S.sel, fxNum, false);
      }
    });
    NG.renderAll();
  };
}

function getKeySourceLabel(code) {
  if (!code || code === 'SELF') return 'SELF';
  const chM = String(code).match(/^CH(\d{2})$/);
  if (chM) {
    const idx = +chM[1] - 1;
    const ch = S.ch[idx];
    return ch ? `${code} · ${ch.name}` : code;
  }
  const busM = String(code).match(/^(?:BUS|MIX|AUX)(\d+)$/);
  if (busM) {
    const bi = +busM[1] - 1;
    const bCode = NG.getBusCode ? NG.getBusCode(bi) : ('AUX ' + (bi + 1));
    const nm = (S.buses && S.buses[bi] && S.buses[bi].name) ? S.buses[bi].name : '';
    return (nm && nm.toUpperCase() !== bCode.toUpperCase()) ? `${bCode} · ${nm}` : bCode;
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
    const bCode = NG.getBusCode ? NG.getBusCode(b) : ('AUX ' + (b + 1));
    const nm = (S.buses && S.buses[b] && S.buses[b].name) ? S.buses[b].name : '';
    items.push({ v: code, lbl: (nm && nm.toUpperCase() !== bCode.toUpperCase()) ? `${bCode} · ${nm}` : bCode });
  }
  const normCur = String(curVal || 'SELF').replace(/^MIX(\d+)$/, 'BUS$1');
  menu.innerHTML = items.map(it => `<button data-v="${it.v}" class="${it.v === normCur ? 'sel' : ''}">${it.lbl}</button>`).join('');
}

function ensureScPickModal() {
  let m = $('#scPickModal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'scPickModal';
    m.className = 'scpk-back hidden';
    m.addEventListener('click', e => {
      if (e.target === m) m.classList.add('hidden');
    });
    document.body.appendChild(m);
  }
  return m;
}

function syncQuDuckerGang(srcObj) {
  if (!srcObj || !srcObj.ducker || !srcObj.ducker.gang) return;
  const d = srcObj.ducker;
  const copyFields = (target) => {
    if (!target || target === srcObj || !target.ducker || !target.ducker.gang) return;
    target.ducker.trigger = d.trigger;
    target.ducker.thr = d.thr;
    target.ducker.depth = d.depth;
    target.ducker.att = d.att;
    target.ducker.hold = d.hold;
    target.ducker.rel = d.rel;
  };
  if (Array.isArray(S.ch)) S.ch.forEach(copyFields);
  if (Array.isArray(S.buses)) S.buses.forEach(copyFields);
}

function getDuckerTriggerLabel(code) {
  const s = String(code || 'CH01').toUpperCase();
  const mCh = s.match(/^CH(\d+)$/);
  if (mCh) {
    const idx = Math.max(0, +mCh[1] - 1);
    const ch = S.ch && S.ch[idx];
    const nm = (ch && ch.name) ? ch.name : chCode(idx);
    return `${chCode(idx)} · ${nm}`;
  }
  const mSt = s.match(/^ST(\d+)$/);
  if (mSt) {
    const caps = NG.getMixerCaps ? NG.getMixerCaps() : { monoCh: 24 };
    const idx = caps.monoCh + (+mSt[1] - 1);
    const ch = S.ch && S.ch[idx];
    return `ST${mSt[1]}${ch && ch.name && ch.name !== 'ST' + mSt[1] ? ' · ' + ch.name : ''}`;
  }
  const mBus = s.match(/^BUS(\d+)$/);
  if (mBus) {
    const bIdx = +mBus[1] - 1;
    const bCode = NG.getBusCode ? NG.getBusCode(bIdx) : ('BUS ' + mBus[1]);
    return bCode;
  }
  return s;
}

function openScPickModal(cfg) {
  const modal = ensureScPickModal();
  const curVal = String(getP(cfg.path) || (cfg.dynamicKey ? (cfg.noSelf ? 'CH01' : 'SELF') : 'HPF')).replace(/^MIX(\d+)$/, 'BUS$1');
  const tgt = getSelTarget();
  const chTitle = (tgt.kind === 'ch' && S.ch[tgt.idx])
    ? `${chCode(tgt.idx)} · ${S.ch[tgt.idx].name}`
    : (tgt.kind === 'main' ? 'MAIN LR' : `${NG.getTargetCode(tgt)}`);

  const applyPick = val => {
    setP(cfg.path, val);
    if (cfg.path && cfg.path.startsWith('ducker.')) syncQuDuckerGang(cur());
    if (NG.MixerBridge) NG.MixerBridge.syncControlPath(tgt.idx, cfg.path, val, tgt.kind);
    mirrorControlToPartner(tgt, cfg.path, val);
    const lblEl = document.querySelector(cfg.lbl);
    if (lblEl) {
      const txt = cfg.noSelf ? getDuckerTriggerLabel(val) : (cfg.dynamicKey ? getKeySourceLabel(val) : val);
      lblEl.textContent = txt + ' ▾';
    }
    modal.classList.add('hidden');
    NG.renderAll();
  };

  if (cfg.dynamicKey) {
    const caps = NG.getMixerCaps ? NG.getMixerCaps() : { monoCh: 16, buses: 6, auxCh: 1 };
    const chCards = Array.from({ length: caps.monoCh }, (_, i) => {
      const code = 'CH' + String(i + 1).padStart(2, '0');
      const disp = chCode(i);
      const ch = S.ch[i];
      const nm = (ch && ch.name) ? ch.name : disp;
      const col = (ch && ch.color) || '#2ee673';
      return `<button type="button" class="scpk-ch${curVal === code ? ' on' : ''}" data-v="${code}" style="--cc:${col}">
        <b>${disp}</b><span>${esc(nm)}</span>
      </button>`;
    }).join('');
    const stCards = (cfg.noSelf && S.mixer === 'qu24') ? Array.from({ length: 3 }, (_, k) => {
      const code = 'ST' + (k + 1);
      const ch = S.ch[caps.monoCh + k];
      const nm = (ch && ch.name) ? ch.name : code;
      return `<button type="button" class="scpk-ch${curVal === code ? ' on' : ''}" data-v="${code}" style="--cc:#c97aff">
        <b>${code}</b><span>${esc(nm)}</span>
      </button>`;
    }).join('') : '';
    const busCards = Array.from({ length: caps.buses }, (_, b) => {
      const code = 'BUS' + (b + 1);
      const bLbl = NG.getBusCode ? NG.getBusCode(b) : ('BUS ' + (b + 1));
      const bo = S.buses && S.buses[b];
      const nm = (bo && bo.name) ? bo.name : (BUS_NAMES[b] || bLbl);
      return `<button type="button" class="scpk-bus${curVal === code ? ' on' : ''}" data-v="${code}">
        <b>${bLbl}</b><span>${esc(nm)}</span>
      </button>`;
    }).join('');

    modal.innerHTML = `
      <div class="scpk-win" role="dialog" aria-modal="true">
        <div class="scpk-head">
          <div>
            <b>🎯 ${cfg.title}</b>
            <small>${esc(chTitle)} · ${cfg.noSelf ? 'Priority Trigger Source' : ((caps.monoCh + caps.buses + 1) + ' Sidechain / Key Source')}</small>
          </div>
          <button type="button" class="scpk-x" id="scpkClose">✕</button>
        </div>
        ${cfg.noSelf ? '' : `<button type="button" class="scpk-self${curVal === 'SELF' ? ' on' : ''}" data-v="SELF">
          ● SELF — KENDİ KANAL SİNYALİ (${esc(chTitle)})
        </button>`}
        <div class="scpk-sub">GİRİŞ KANALLARI (CH1 – CH${caps.monoCh}${stCards ? ' · ST1–ST3' : ''})</div>
        <div class="scpk-chgrid">${chCards}${stCards}</div>
        <div class="scpk-sub">${S.mixer === 'qu24' ? 'MIX / GRP / MTX ÇIKIŞLARI' : ('MONİTÖR / AUX BUS (BUS 1 – ' + caps.buses + ')')}</div>
        <div class="scpk-busgrid">${busCards}</div>
      </div>`;
  } else {
    const fltDescs = {
      HPF: 'High Pass · Basları keser, tiz/vokal tetikler',
      LPF: 'Low Pass · Tizleri keser, kick/bas tetikler',
      BPF: 'Band Pass · Sadece seçili frekans bandı',
      PEAK: 'Bell / Peak · Dar merkez frekans vurgusu'
    };
    modal.innerHTML = `
      <div class="scpk-win compact" role="dialog" aria-modal="true">
        <div class="scpk-head">
          <div>
            <b>🎚 ${cfg.title}</b>
            <small>${esc(chTitle)} · Sidechain Filtre Tipi</small>
          </div>
          <button type="button" class="scpk-x" id="scpkClose">✕</button>
        </div>
        <div class="scpk-fltgrid">
          ${cfg.items.map(v => `
            <button type="button" class="scpk-flt${curVal === v ? ' on' : ''}" data-v="${v}">
              <b>${v}</b>
              <small>${fltDescs[v] || v}</small>
            </button>`).join('')}
        </div>
      </div>`;
  }

  modal.classList.remove('hidden');
  const closeBtn = $('#scpkClose', modal);
  if (closeBtn) closeBtn.onclick = () => modal.classList.add('hidden');
  modal.querySelectorAll('[data-v]').forEach(btn => {
    btn.onclick = () => applyPick(btn.dataset.v);
  });
}

function initDropdownsAndCompPages() {
  const ddData = {
    scType:     { path: 'comp.scType',    lbl: '#scTypeLbl', title: 'COMP · SIDECHAIN FILTER TYPE', items: ['HPF', 'LPF', 'BPF', 'PEAK'] },
    scKey:      { path: 'comp.key',       lbl: '#scKeyLbl',  title: 'COMP · SIDECHAIN / KEY SOURCE', dynamicKey: true },
    gateFlt:    { path: 'gate.fltType',   lbl: '#gFlt',      title: 'GATE · KEY FILTER TYPE',       items: ['HPF', 'LPF', 'BPF', 'PEAK'] },
    gateKey:    { path: 'gate.keySrc',    lbl: '#gKey',      title: 'GATE · SIDECHAIN / KEY SOURCE', dynamicKey: true },
    duckerTrig: { path: 'ducker.trigger', lbl: '#dkTrigLbl', title: 'QU-24 DUCKER · PRIORITY TRIGGER', dynamicKey: true, noSelf: true }
  };
  document.addEventListener('click', e => {
    const trigger = e.target.closest('.dd-btn');
    if (!trigger) return;
    const cfg = ddData[trigger.dataset.dd];
    if (!cfg) return;
    e.preventDefault();
    e.stopPropagation();
    openScPickModal(cfg);
  });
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
      if (el.dataset.ctl && el.dataset.ctl.startsWith('ducker.')) syncQuDuckerGang(cur());
      const tgt = getSelTarget();
      if (NG.MixerBridge) NG.MixerBridge.syncControlPath(tgt.idx, el.dataset.ctl, val, tgt.kind);
      mirrorControlToPartner(tgt, el.dataset.ctl, val);
      NG.renderAll();
    };
    el.addEventListener('pointerdown', e => { if (el.classList.contains('pantrack')) e.stopPropagation(); dr = true; el.classList.add('drag'); el.setPointerCapture(e.pointerId); up(e); });
    if (el.dataset.ctl === 'pan') {
      el.addEventListener('dblclick', e => {
        e.stopPropagation();
        setP('pan', 0);
        const tgt = getSelTarget();
        if (NG.MixerBridge) NG.MixerBridge.syncControlPath(tgt.idx, 'pan', 0, tgt.kind);
        NG.renderAll();
      });
    }
    el.addEventListener('pointermove', e => { if (dr) up(e); });
    const end = () => { dr = false; el.classList.remove('drag'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  });
  document.addEventListener('click', e => {
    const tg = e.target.closest('[data-tog]');
    if (tg) {
      e.stopPropagation();
      const p = tg.dataset.tog;
      const tgt = getSelTarget();
      const monoCnt = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
      if (p === 'link' && tgt.kind === 'ch' && tgt.idx >= monoCnt) return; // Stereo AUX / ST girişler donanımsal olarak sabit stereo
      const nv = !getP(p);
      setP(p, nv);
      if (p === 'link' && tgt.kind === 'ch') {
        const partnerIdx = (tgt.idx % 2 === 0) ? (tgt.idx + 1) : (tgt.idx - 1);
        const chA = S.ch[tgt.idx];
        const chB = (partnerIdx >= 0 && partnerIdx < monoCnt) ? S.ch[partnerIdx] : null;
        if (chA) chA.link = nv;
        if (chB) chB.link = nv;
        if (nv && chA && chB) {
          chB.db = chA.db;
          chB.mute = chA.mute;
          chB.gain = chA.gain;
          chB.trim = chA.trim;
          chB.v48 = chA.v48;
          chB.pad = chA.pad;
          chB.phase = chA.phase;
          chB.lc = chA.lc;
          chB.lcFreq = chA.lcFreq;
          chB.eq = JSON.parse(JSON.stringify(chA.eq));
          chB.gate = JSON.parse(JSON.stringify(chA.gate));
          chB.comp = JSON.parse(JSON.stringify(chA.comp));
          chB.sends = JSON.parse(JSON.stringify(chA.sends));
          if ((chA.pan || 0) === 0 && (chB.pan || 0) === 0) {
            const oddIdx = Math.min(tgt.idx, partnerIdx);
            const evenIdx = Math.max(tgt.idx, partnerIdx);
            S.ch[oddIdx].pan = -100;
            S.ch[evenIdx].pan = 100;
          }
          if (NG.MixerBridge) {
            NG.MixerBridge.syncControlPath(tgt.idx, 'link', true, 'ch');
            NG.MixerBridge.setStripFader('ch', partnerIdx, chB.db);
            NG.MixerBridge.setStripMute('ch', partnerIdx, chB.mute);
            NG.MixerBridge.setPhantom(partnerIdx, chB.v48);
            if (NG.MixerBridge.setUsbTrim) NG.MixerBridge.setUsbTrim(partnerIdx, chB.trim);
            NG.MixerBridge.pushFullChannel(partnerIdx, chB, { pre: true, pan: true, peq: true, gate: true, comp: true, sends: true });
            NG.MixerBridge.setPan(tgt.idx, chA.pan);
            NG.MixerBridge.setPan(partnerIdx, chB.pan);
          }
        } else if (NG.MixerBridge) {
          NG.MixerBridge.syncControlPath(tgt.idx, 'link', false, 'ch');
        }
        NG.renderAll();
        return;
      }
      if (p === 'pad' && tgt.kind === 'ch' && S.mixer === 'qu24') {
        const chObj = cur();
        if (chObj) {
          const nextG = clamp((Number(chObj.gain) || 0) + (nv ? -20 : 20), nv ? -15 : 5, nv ? 40 : 60);
          chObj.gain = Math.round(nextG);
          mirrorControlToPartner(tgt, 'gain', chObj.gain);
        }
      }
      if (p === 'lrAssign') {
        if (NG.MixerBridge) NG.MixerBridge.setMainAssign(tgt.idx, nv, tgt.kind);
      } else if (NG.MixerBridge) {
        NG.MixerBridge.syncControlPath(tgt.idx, p, nv, tgt.kind);
      }
      mirrorControlToPartner(tgt, p, nv);
      NG.renderAll();
      return;
    }
    const op = e.target.closest('[data-opt]');
    if (op) {
      e.stopPropagation(); const p = op.dataset.opt, v = op.dataset.val;
      const tgt = getSelTarget();
      let nextVal = v;
      if (p === 'comp.scOn') { nextVal = getP(p) ? 0 : 1; setP(p, nextVal); }
      else if (op.classList.contains('two')) {
        const cu = getP(p);
        nextVal = p === 'comp.knee' ? (cu === 'HARD' ? 'SOFT' : 'HARD') : (cu === 'COMP' ? 'LIMITER' : 'COMP');
        setP(p, nextVal);
      }
      else if (p === 'amix') { nextVal = getP(p) === v ? '' : v; setP(p, nextVal); }
      else { setP(p, v); }
      if (p && p.startsWith('ducker.')) syncQuDuckerGang(cur());
      if (NG.MixerBridge) NG.MixerBridge.syncControlPath(tgt.idx, p, nextVal, tgt.kind);
      mirrorControlToPartner(tgt, p, nextVal);
      NG.renderAll();
    }
  });
  const x32SrcBtn = $('#x32PreSrcBtn');
  if (x32SrcBtn) x32SrcBtn.onclick = () => openX32SrcModal('pick');
  const x32SwapBtn = $('#x32PreSwapBtn');
  if (x32SwapBtn) x32SwapBtn.onclick = () => openX32SrcModal('swap');

  const preTog = $('#prePageToggle');
  if (preTog) preTog.onclick = () => {
    S.page.preamp = S.page.preamp === 0 ? 1 : 0;
    renderPages();
  };
  $$('[data-pgnav]').forEach(b => b.onclick = () => {
    if (S.view !== 'preamp') return; S.page.preamp = clamp(S.page.preamp + +b.dataset.pgnav, 0, 1); renderPages();
  });
}

const MINI_EQ_FREQS = Array.from({ length: 21 }, (_, i) => 20 * Math.pow(1000, i / 20));
function buildMiniEqSvgPaths(eqObj, lcOn, lcFreq) {
  const bands = (eqObj && Array.isArray(eqObj.bands)) ? eqObj.bands : [];
  const eqOn = !!(eqObj && eqObj.on);
  let d = '';
  for (let i = 0; i < MINI_EQ_FREQS.length; i++) {
    const f = MINI_EQ_FREQS[i];
    let g = 0;
    if (eqOn) {
      for (let b = 0; b < bands.length; b++) g += bandGainAt(bands[b], f);
    }
    if (lcOn && lcFreq > 20 && f < lcFreq * 3.5) {
      const x = f / lcFreq;
      const ord = S.mixer === 'qu24' ? 6 : 4;
      const xp = Math.pow(x, ord), m = xp / (1 + xp);
      g += 10 * Math.log10(m + 1e-9);
    }
    const xPos = (i / 20) * 72;
    const yPos = 24 - clamp(g, -15, 15) * (20 / 15);
    d += (i === 0 ? 'M' : 'L') + xPos.toFixed(1) + ',' + yPos.toFixed(1) + ' ';
  }
  const line = d.trim();
  return { line, fill: line ? (line + ' L72,24 L0,24 Z') : '' };
}

function renderMixerStripDsp(el, meta) {
  const box = $('.st-mixer', el);
  if (!box) return;

  // DCA / FX SEND bilgi alanı
  if (meta.kind === 'dca' || meta.kind === 'fxsend') {
    const mTitle = $('.sm-meta-title', box);
    const mSub = $('.sm-meta-sub', box);
    const mChips = $('.sm-meta-chips', box);
    if (meta.kind === 'dca') {
      const di = meta.dcaIdx;
      const mems = S.ch.map((ch, ci) => (ch.dca && ch.dca[di]) ? chCode(ci) : null).filter(Boolean);
      if (mTitle) mTitle.textContent = meta.name || ('DCA ' + (di + 1));
      if (mSub) mSub.textContent = mems.length ? `${mems.length} KANAL BAĞLI` : 'KANAL ATANMAMIŞ';
      if (mChips) mChips.innerHTML = mems.slice(0, 12).map(code => `<span>${code}</span>`).join('');
    } else {
      const slot = S.fxRack && S.fxRack[meta.fxIdx];
      if (mTitle) mTitle.textContent = `FX${meta.fxIdx + 1} SEND`;
      if (mSub) mSub.textContent = slot ? slot.name : 'FX SLOT';
      if (mChips) mChips.innerHTML = slot && slot.sub ? `<span>${esc(slot.sub)}</span>` : '';
    }
    return;
  }

  let obj = null;
  const monoN = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
  const isCh = meta.kind === 'ch';
  const isAux = isCh && meta.chIdx >= monoN;
  const isBus = meta.kind === 'bus';
  const isMain = meta.kind === 'main';
  const isFxRet = meta.kind === 'fx';

  if (isCh) obj = S.ch[meta.chIdx];
  else if (isBus) obj = S.buses && S.buses[meta.busIdx];
  else if (isMain) obj = S.mainLr;
  else if (isFxRet) obj = S.fxRets && S.fxRets[meta.fxIdx];
  if (!obj) return;

  const caps = NG.getTargetCaps({ kind: meta.kind, idx: isCh ? meta.chIdx : (isBus ? meta.busIdx : (isFxRet ? meta.fxIdx : 0)) });

  // 1) PREAMP / CONFIG (+ Qu-24 Kaynak Rozeti LOC / dSN / USB)
  const preBlk = $('.b-pre', box);
  if (preBlk) {
    const gainEl = $('.sm-gain', preBlk);
    const srcTag = $('.sm-src-tag', preBlk);
    const p48 = $('.p48', preBlk);
    const ppad = $('.ppad', preBlk);
    const ppol = $('.ppol', preBlk);
    const phpf = $('.phpf', preBlk);
    let qSrc = 'local';
    if (srcTag) {
      if (isCh && S.mixer === 'qu24') {
        qSrc = (S.qu24 && Array.isArray(S.qu24.chSrc) && S.qu24.chSrc[meta.chIdx]) || (obj.src === 'USB B' ? 'usb' : (obj.src === 'dSNAKE' ? 'dsnake' : 'local'));
        const lbl = qSrc === 'usb' ? 'USB' : (qSrc === 'dsnake' ? 'dSN' : 'LOC');
        const cls = qSrc === 'usb' ? 's-usb' : (qSrc === 'dsnake' ? 's-dsn' : 's-loc');
        srcTag.textContent = lbl;
        srcTag.className = 'sm-src-tag show ' + cls;
      } else {
        srcTag.className = 'sm-src-tag';
      }
    }
    if (isCh) {
      const isQu = S.mixer === 'qu24';
      const isQuTrim = isQu && (isAux || qSrc === 'usb');
      const gVal = Math.round(Number(isQuTrim ? obj.trim : obj.gain) || 0);
      if (gainEl) gainEl.textContent = `${isQuTrim ? 'T' : ''}${gVal > 0 ? '+' : ''}${gVal}dB`;
      const no48v = isAux || (isQu && qSrc === 'usb');
      if (p48) { p48.textContent = '48V'; p48.classList.toggle('na', no48v); p48.classList.toggle('on', !no48v && !!obj.v48); }
      if (ppad) {
        const showPad = isQu && !isAux && qSrc === 'dsnake' && !!obj.pad;
        ppad.classList.toggle('show', showPad);
      }
      const noPolHpf = isAux && !isQu;
      if (ppol) { ppol.textContent = 'Ø'; ppol.classList.toggle('na', noPolHpf); ppol.classList.toggle('on', !noPolHpf && !!obj.phase); }
      if (phpf) {
        phpf.classList.toggle('na', noPolHpf);
        phpf.classList.toggle('on', !noPolHpf && !!obj.lc);
        phpf.textContent = (!noPolHpf && obj.lc) ? `${Math.round(obj.lcFreq || 80)}` : 'HPF';
      }
    } else {
      if (ppad) ppad.classList.remove('show');
      if (gainEl) gainEl.textContent = isMain ? 'MAIN' : (isBus ? 'OUT' : 'FX');
      if (p48) { p48.textContent = 'INS'; p48.classList.toggle('na', !caps.insert); p48.classList.toggle('on', !!caps.insert && !!obj.insOn); }
      if (ppol) { ppol.textContent = 'LR'; ppol.classList.toggle('na', !caps.hasLrAssign); ppol.classList.toggle('on', !!caps.hasLrAssign && obj.lrAssign !== false); }
      if (phpf) {
        const linked = isBus && G.busLink && G.busLink[Math.floor(meta.busIdx / 2)];
        phpf.textContent = isMain ? 'ST' : (isBus ? 'LNK' : 'FX');
        phpf.classList.toggle('na', isBus && !caps.hasBusLink);
        phpf.classList.toggle('on', isMain || (isBus && !!linked) || isFxRet);
      }
    }
  }

  // 2) GATE (+ Qu-24 Ducker rozeti)
  const gBlk = $('.b-gate', box);
  if (gBlk) {
    const isQu = S.mixer === 'qu24';
    const hasGate = !!caps.gate && !!obj.gate;
    gBlk.classList.toggle('na', !hasGate);
    const gOn = hasGate && !!obj.gate.on;
    const isDuck = !isQu && hasGate && obj.gate.mode === 'DUCK';
    const dkOn = isQu && !!caps.ducker && !!(obj.ducker && obj.ducker.on);
    gBlk.classList.toggle('on', gOn && !isDuck);
    gBlk.classList.toggle('duck', (gOn && isDuck) || dkOn);
    const dkTag = $('.sm-dk-tag', gBlk);
    if (dkTag) dkTag.classList.toggle('show', dkOn);
    const gSt = $('.sm-g-st', gBlk);
    if (gSt) {
      gSt.textContent = !hasGate ? '—' : (gOn ? (isDuck ? 'DUCK' : 'ON') : 'OFF');
      gSt.className = 'sm-st sm-g-st' + (gOn ? (isDuck ? ' on-am' : ' on-gr') : '');
    }
    const gSub = $('.sm-g-sub', gBlk);
    if (gSub) gSub.textContent = hasGate ? `THR ${Math.round(obj.gate.thr)} dB` : '—';
    const gBar = $('.sm-g-bar i', gBlk);
    if (gBar && !gOn) gBar.style.width = '0%';
  }

  // 3) PEQ
  const eBlk = $('.b-peq', box);
  if (eBlk) {
    const eqOn = !!(obj.eq && obj.eq.on);
    const hasHpf = isCh && !isAux;
    eBlk.classList.toggle('on', eqOn);
    eBlk.classList.toggle('bypass', !eqOn && !(hasHpf && obj.lc));
    const eSt = $('.sm-e-st', eBlk);
    if (eSt) {
      eSt.textContent = eqOn ? ((caps.eqBands >= 6) ? '6B IN' : 'IN') : 'OFF';
      eSt.className = 'sm-st sm-e-st' + (eqOn ? ' on-cy' : '');
    }
    const bands = (obj.eq && Array.isArray(obj.eq.bands)) ? obj.eq.bands : [];
    const eqKey = `${eqOn ? 1 : 0}|${(hasHpf && obj.lc) ? Math.round(obj.lcFreq || 80) : 0}|${S.mixer}|` +
      bands.map(b => `${b.on ? 1 : 0}:${Math.round(b.f)}:${Math.round(b.g * 10)}:${Math.round((b.q || 1.4) * 10)}:${b.shape || ''}`).join(';');
    if (eBlk._eqKey !== eqKey) {
      eBlk._eqKey = eqKey;
      const paths = buildMiniEqSvgPaths(obj.eq, hasHpf && obj.lc, obj.lcFreq || 80);
      const lEl = $('.sm-eq-line', eBlk);
      const fEl = $('.sm-eq-fill', eBlk);
      if (lEl) lEl.setAttribute('d', paths.line);
      if (fEl) fEl.setAttribute('d', paths.fill);
    }
  }

  // 4) COMP / DYNAMICS
  const cBlk = $('.b-comp', box);
  if (cBlk) {
    const isQu = S.mixer === 'qu24';
    const hasComp = !!caps.comp && !!obj.comp;
    cBlk.classList.toggle('na', !hasComp);
    const cOn = hasComp && !!obj.comp.on;
    const isLim = !isQu && hasComp && obj.comp.mode === 'LIMITER';
    const quShort = { PEAK: 'PEAK', RMS: 'RMS', OPTO: 'OPTO', PUNCH: 'PNCH' }[obj.comp && obj.comp.quType] || 'PEAK';
    cBlk.classList.toggle('on', cOn && !isLim);
    cBlk.classList.toggle('lim', cOn && isLim);
    const cSt = $('.sm-c-st', cBlk);
    if (cSt) {
      cSt.textContent = !hasComp ? '—' : (cOn ? (isQu ? quShort : (isLim ? 'LIM' : 'ON')) : 'OFF');
      cSt.className = 'sm-st sm-c-st' + (cOn ? (isLim ? ' on-am' : ' on-cy') : '');
    }
    const cSub = $('.sm-c-sub', cBlk);
    if (cSub) {
      cSub.textContent = hasComp
        ? `${Math.round(obj.comp.thr)}dB · ${isLim ? '∞:1' : (Number(obj.comp.ratio || 3).toFixed(1) + ':1')}`
        : '—';
    }
    const cBar = $('.sm-c-bar i', cBlk);
    if (cBar && !cOn) cBar.style.width = '0%';
  }

  // 5) PAN & SENDS
  const sBlk = $('.b-sends', box);
  if (sBlk) {
    const panBox = $('.sm-pan', sBlk);
    const panDot = $('.sm-pan-dot', sBlk);
    const panTxt = $('.sm-pan-txt', sBlk);
    const pv = Math.round(clamp(Number(obj.pan) || 0, -100, 100));
    if (panBox && panDot) {
      panBox.classList.toggle('pan-c', Math.abs(pv) <= 2);
      panDot.style.left = clamp((pv + 100) / 2, 8, 92).toFixed(1) + '%';
    }
    if (panTxt) panTxt.textContent = Math.abs(pv) <= 2 ? 'C' : (pv < 0 ? ('L' + Math.abs(pv)) : ('R' + pv));
    const barsWrap = $('.sm-sends-bars', sBlk);
    if (barsWrap) {
      const hasSends = !!caps.sends && obj.sends;
      barsWrap.style.visibility = hasSends ? 'visible' : 'hidden';
      if (hasSends) {
        const busArr = obj.sends.bus || [];
        const fxArr = obj.sends.fx || [];
        for (let k = 0; k < 10; k++) {
          const cell = barsWrap.children[k];
          if (!cell) continue;
          const sd = k < 6 ? busArr[k] : (caps.sendsFx ? fxArr[k - 6] : null);
          const fill = cell.firstElementChild;
          if (!fill) continue;
          if (!sd || (!sd.on && sd.tap !== 'SUBGRP') || sd.db <= -95) {
            fill.style.height = '0%';
          } else {
            const pct = sd.tap === 'SUBGRP' ? 78 : clamp(dbToT(sd.db) * 100, 8, 100);
            fill.style.height = pct.toFixed(0) + '%';
          }
        }
      }
    }
  }
}

function renderStrips() {
  const selT = getSelTarget();
  const selFid = selT.kind === 'main' ? 'main' : (selT.kind + ':' + selT.idx);
  $$('#strips .strip').forEach(el => {
    const fid = el.dataset.fid;
    const meta = getFaderMeta(fid);
    if (!meta || meta.kind === 'blank') return;

    // Fadersız MG Kartı güncellemesi
    if (meta.kind === 'mg') {
      const mi = meta.mgIdx;
      const muted = !!G.mgMute[mi];
      const isEd = !!(S.view === 'grpedit' && S.grpEdit && S.grpEdit.kind === 'mg' && S.grpEdit.idx === mi);
      const members = S.ch.map((c, ci) => (c.mg && c.mg[mi]) ? { ci, code: chCode(ci), name: c.name } : null).filter(Boolean);
      el.classList.toggle('m', muted);
      el.classList.toggle('editing', isEd);
      const mBtn = $('.mute', el);
      if (mBtn) {
        mBtn.classList.toggle('on', muted);
        mBtn.textContent = muted ? 'MUTE · AKTİF' : 'MUTE';
      }
      const nmEl = $('.mg-card-name', el);
      if (nmEl) nmEl.textContent = meta.name;
      const cntEl = $('.mg-card-cnt', el);
      if (cntEl) cntEl.textContent = `${members.length} KANAL BAĞLI`;
      const chipsEl = $('.mg-card-chips', el);
      if (chipsEl) {
        chipsEl.innerHTML = members.length
          ? members.map(m => `<span class="mg-chip" title="${esc(m.name)}">${m.code}</span>`).join('')
          : '<span class="mg-chip-empty">Kanal atanmamış</span>';
      }
      const edBtn = $('.grp-edit-btn', el);
      if (edBtn) {
        edBtn.classList.toggle('active', isEd);
        edBtn.textContent = isEd ? "◀ PROCESSING'E DÖN" : '⚙ DÜZENLE';
      }
      return;
    }

    const db = meta.getDb();
    const isSofCh = (meta.kind === 'ch' && isSofTarget(G.mTarget));
    const isSofFx = isSofCh && /^fx\d+$/.test(G.mTarget);
    const isSofBusCh = isSofCh && G.mTarget.startsWith('bus');
    const isSofBusFxRet = (meta.kind === 'fx' && G.mTarget && G.mTarget.startsWith('bus'));
    const isSofBus = isSofBusCh || isSofBusFxRet;

    let mgMuted = false;
    let dcaActive = false;
    if (meta.kind === 'ch') {
      const chObj = S.ch[meta.chIdx];
      mgMuted = !!(chObj && chObj.mg && G.mgMute && chObj.mg.some((on, k) => on && G.mgMute[k]));
      dcaActive = !!(chObj && chObj.dca && G.dcaMute && chObj.dca.some((on, k) => on && (G.dcaMute[k] || Math.abs(G.dcaDb[k]) > 0.2)));
    }
    const mt = meta.getMute() || mgMuted || S.safeMute;
    const isSel = (fid === selFid);
    const stripCol = isSofFx ? '#c97aff' : (isSofBus ? '#ff9f1c' : meta.color);

    el.classList.toggle('sel', isSel);
    el.classList.toggle('m', mt);
    el.classList.toggle('sof-fx', isSofFx);
    el.classList.toggle('sof-bus', isSofBus);
    el.style.setProperty('--sc', stripCol);

    const cap = $('.cap', el);
    cap.style.top = topCss(dbToT(db));
    cap.style.setProperty('--cc', mt ? '#ff3b47' : stripCol);

    // Maksimum ses tavanı çizgisi (Kiosk / Junior limit aktifken)
    const maxCapDb = (NG.Access && !NG.Access.isAdmin()) ? NG.Access.getMaxFaderDb() : 10;
    const ftr = $('.ftrack', el);
    if (ftr) {
      let limEl = $('.fader-lim', ftr);
      if (maxCapDb < 10) {
        if (!limEl) {
          limEl = document.createElement('div');
          limEl.className = 'fader-lim';
          ftr.appendChild(limEl);
        }
        limEl.style.top = topCss(dbToT(maxCapDb));
        limEl.title = `Maksimum Ses Limiti: ${maxCapDb} dB`;
      } else if (limEl) {
        limEl.remove();
      }
    }

    $('.mute', el).classList.toggle('on', mt);
    $('.mute', el).textContent = 'MUTE';
    if (meta.kind === 'dca') {
      const isSp = G.dcaSpill === meta.dcaIdx;
      const isEd = !!(S.view === 'grpedit' && S.grpEdit && S.grpEdit.kind === 'dca' && S.grpEdit.idx === meta.dcaIdx);
      $('.spill-btn', el)?.classList.toggle('on', isSp);
      const edBtn = $('.grp-edit-btn', el);
      if (edBtn) {
        edBtn.classList.toggle('active', isEd);
        edBtn.textContent = isEd ? '◀ DÖN' : '⚙ DÜZ';
      }
    } else {
      $('.pafl', el)?.classList.toggle('on', meta.getPafl());
    }
    const snEl = $('.sname', el);
    const snTxt = `${meta.icon ? meta.icon + ' ' : ''}${meta.name}`;
    if (snEl && snEl.textContent !== snTxt) snEl.textContent = snTxt;
    $('.dbv', el).textContent = dbTxt(db);
    const isFxKind = (meta.kind === 'fx' || meta.kind === 'fxsend');
    const isBusKind = (meta.kind === 'bus');
    $('.dbv', el).style.color = (isSofCh || isSofBusFxRet || isFxKind || isBusKind) ? '' : (isSel ? 'var(--cy)' : (mt ? '' : '#fff'));

    const gWrap = $('.gwrap', el);
    const cWrap = $('.cwrap', el);
    const dcaEl = $('.dcasq', el);
    const mgEl = $('.mgsq', el);

    if (meta.kind === 'ch') {
      const c = S.ch[meta.chIdx];
      const monoN = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
      const isAux = meta.chIdx >= monoN;
      if (gWrap) {
        gWrap.style.visibility = isAux ? 'hidden' : 'visible';
        gWrap.classList.toggle('on', !isAux && !!c.gate.on);
      }
      if (cWrap) {
        cWrap.style.visibility = isAux ? 'hidden' : 'visible';
        cWrap.classList.toggle('on', !isAux && !!c.comp.on);
      }
      if (dcaEl) {
        const hasDca = c.dca.some(Boolean);
        dcaEl.classList.toggle('on', hasDca);
        dcaEl.classList.toggle('act', hasDca && dcaActive);
      }
      if (mgEl) {
        const hasMg = c.mg.some(Boolean);
        mgEl.classList.toggle('on', hasMg);
        mgEl.classList.toggle('act', hasMg && mgMuted);
      }
    } else {
      const hasComp = (meta.kind === 'bus' || meta.kind === 'main');
      const compOn = meta.kind === 'bus'
        ? !!(S.buses && S.buses[meta.busIdx] && S.buses[meta.busIdx].comp.on)
        : (meta.kind === 'main' ? !!(S.mainLr && S.mainLr.comp.on) : false);
      if (gWrap) gWrap.style.visibility = 'hidden';
      if (cWrap) {
        cWrap.style.visibility = hasComp ? 'visible' : 'hidden';
        cWrap.classList.toggle('on', hasComp && compOn);
      }
      if (dcaEl) { dcaEl.classList.remove('on', 'act'); }
      if (mgEl) { mgEl.classList.remove('on', 'act'); }
    }
    if (!app.classList.contains('is-phone') && (S.view === 'mixer' || app.classList.contains('is-mixer-view'))) {
      renderMixerStripDsp(el, meta);
    }
  });
}

function renderMaster() {
  const mt = G.mTarget || 'main';
  const p = parseMasterTarget(mt);
  const isMain = p.type === 'main';
  const isBus = p.type === 'bus';
  const isFx = p.type === 'fx';
  const isFxRet = p.type === 'fxret';
  const idx = p.idx;

  const db = isMain ? G.mdb : (isFx ? G.fxSendDb[idx] : (isFxRet ? G.fxDb[idx] : G.busDb[idx]));
  const muted = isMain ? G.mmute : (isFx ? G.fxSendMute[idx] : (isFxRet ? G.fxMute[idx] : G.busMute[idx]));
  const type = p.type;
  const col = isMain ? '#1ec8ff' : (isFx ? '#c97aff' : (isFxRet ? '#ea6bff' : '#ff9f1c'));
  const busCode = NG.getBusCode ? NG.getBusCode(idx) : `BUS ${idx + 1}`;
  const label = isMain ? 'LR' : (isFx ? `FX${idx + 1} SND` : (isFxRet ? `FX${idx + 1} RET` : busCode));
  const shortLbl = isMain ? 'LR' : (isFx ? `F${idx + 1}S` : (isFxRet ? `F${idx + 1}R` : (S.mixer === 'qu24' ? busCode.replace(/\s+/g, '') : `B${idx + 1}`)));

  $('#master').dataset.mtype = type;
  $$('#mixRail .mr-btn').forEach(b => b.classList.toggle('on', b.dataset.mt === mt));

  $('#mfBadge').textContent = isMain ? 'LR · ST' : label;
  $('#mfVlab').textContent = shortLbl;
  const mCapDom = $('#mCap');
  if (mCapDom) {
    if (!mCapDom.dataset.dragging) mCapDom.style.top = topCss(dbToT(db));
    mCapDom.style.setProperty('--cc', muted ? '#ff3b47' : col);
  }
  const mMaxDb = (NG.Access && !NG.Access.isAdmin()) ? NG.Access.getMaxFaderDb() : 10;
  const mTr = $('#mTrack');
  if (mTr) {
    let mLim = $('.fader-lim', mTr);
    if (mMaxDb < 10) {
      if (!mLim) {
        mLim = document.createElement('div');
        mLim.className = 'fader-lim';
        mTr.appendChild(mLim);
      }
      mLim.style.top = topCss(dbToT(mMaxDb));
      mLim.title = `Maksimum Ses Limiti: ${mMaxDb} dB`;
    } else if (mLim) {
      mLim.remove();
    }
  }
  $('#mRead').textContent = dbTxt(db) + ' · ' + shortLbl;
  $('#mMute').classList.toggle('on', muted);

  const mCompWrap = $('#mCompWrap');
  if (mCompWrap) {
    const mCompOn = (isMain && S.mainLr && S.mainLr.comp.on) || (isBus && S.buses && S.buses[idx] && S.buses[idx].comp.on);
    mCompWrap.classList.toggle('on', !!mCompOn);
  }
  const activePafl = isMain ? !!G.mpafl
    : (isBus ? !!G.busPafl[idx]
    : (isFxRet ? !!G.fxPafl[idx]
    : !!(G.fxSendPafl && G.fxSendPafl[idx])));
  const mPaflBtn = $('#mPafl');
  if (mPaflBtn) {
    mPaflBtn.classList.toggle('on', activePafl);
    mPaflBtn.title = `${label} PAFL Dinleme`;
  }
  const mPaflPhBtn = $('#mPaflPh');
  if (mPaflPhBtn) {
    mPaflPhBtn.classList.toggle('on', activePafl);
    mPaflPhBtn.title = `${label} PAFL Dinleme`;
  }

  const anyPafl = !!(G.mpafl || S.ch.some(ch => ch.pafl) || G.busPafl.some(Boolean) || G.fxPafl.some(Boolean) || (G.fxSendPafl && G.fxSendPafl.some(Boolean)));
  const srcLbl = $('#mmSrcLbl');
  if (srcLbl) {
    srcLbl.textContent = anyPafl ? 'PAFL' : 'LR';
    srcLbl.classList.toggle('pafl-on', anyPafl);
  }

  const activeSof = isSofTarget(mt);
  G.sendsFdr = activeSof;
  [$('#sendsFdr'), $('#sendsFdrPh')].forEach(sofBtn => {
    if (!sofBtn) return;
    sofBtn.classList.toggle('on', activeSof);
    sofBtn.classList.toggle('sof-fx-btn', activeSof && isFx);
    sofBtn.classList.toggle('sof-bus-btn', activeSof && isBus);
    sofBtn.textContent = activeSof ? (isFx ? `F${idx + 1}` : `B${idx + 1}`) : 'SOF';
    sofBtn.title = activeSof ? `Sends on Fader Aktif (${label}) · Çıkmak için tıkla` : 'Sends on Fader';
  });
}

NG.renderControls = function() {
  const c = cur();
  const _tgtPre = getSelTarget();
  const _isQuPre = S.mixer === 'qu24';
  const _monoNPre = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
  const _isStChPre = _isQuPre && _tgtPre.kind === 'ch' && _tgtPre.idx >= _monoNPre;
  const _quSrcPre = (_isQuPre && _tgtPre.kind === 'ch' && S.qu24)
    ? ((Array.isArray(S.qu24.chSrc) && S.qu24.chSrc[_tgtPre.idx]) || (c.src === 'USB B' ? 'usb' : (c.src === 'dSNAKE' ? 'dsnake' : 'local')))
    : 'local';

  // v86: Tek Akıllı GAIN / TRIM sürgüsü ve HPF üst sınırı [data-ctl] çizilmeden ÖNCE ayarlanır
  const preGainHsl = $('#preGainHsl');
  const preGainLbl = $('#preGainLbl');
  if (preGainHsl) {
    if (_isQuPre && _tgtPre.kind === 'ch') {
      if (_isStChPre || _quSrcPre === 'usb') {
        preGainHsl.dataset.ctl = 'trim';
        preGainHsl.dataset.min = '-24';
        preGainHsl.dataset.max = '24';
        preGainHsl.dataset.step = '1';
        preGainHsl.dataset.c = 'cyan';
        if (preGainLbl) preGainLbl.textContent = _isStChPre ? 'TRIM (STEREO)' : `TRIM (${S.qu24 && S.qu24.usbGlobal === 'usbb' ? 'USB-B' : 'QU-DRIVE'})`;
      } else if (_quSrcPre === 'dsnake') {
        const padOn = !!c.pad;
        preGainHsl.dataset.ctl = 'gain';
        preGainHsl.dataset.min = padOn ? '-15' : '5';
        preGainHsl.dataset.max = padOn ? '40' : '60';
        preGainHsl.dataset.step = '1';
        preGainHsl.dataset.c = 'amber';
        if (preGainLbl) preGainLbl.textContent = padOn ? 'GAIN (dSNAKE · -20dB PAD)' : 'GAIN (dSNAKE)';
      } else {
        preGainHsl.dataset.ctl = 'gain';
        preGainHsl.dataset.min = '-5';
        preGainHsl.dataset.max = '60';
        preGainHsl.dataset.step = '1';
        preGainHsl.dataset.c = 'red';
        if (preGainLbl) preGainLbl.textContent = 'GAIN (LOCAL · PADLESS)';
      }
    } else {
      preGainHsl.dataset.ctl = 'gain';
      preGainHsl.dataset.min = '-12';
      preGainHsl.dataset.max = '60';
      preGainHsl.dataset.step = '0.5';
      preGainHsl.dataset.c = 'red';
      if (preGainLbl) preGainLbl.textContent = 'GAIN (ANALOG)';
    }
  }
  const _hpfMaxPre = _isQuPre ? 2000 : 400;
  $$('[data-ctl="lcFreq"]').forEach(el => { el.dataset.max = String(_hpfMaxPre); });
  const _isQuOutDly = _isQuPre && (_tgtPre.kind === 'main' || _tgtPre.kind === 'bus');
  const _preDlyHsl = $('#preDlyHsl');
  if (_preDlyHsl) _preDlyHsl.dataset.max = _isQuOutDly ? '170' : '85';
  if ($('#preDlyTitle')) $('#preDlyTitle').textContent = _isQuOutDly ? 'OUTPUT DELAY (170 ms)' : 'CHANNEL DELAY';
  if ($('#preHpfLbl')) $('#preHpfLbl').textContent = _isQuPre ? 'HPF FREQ (18 dB/oct)' : 'HPF FREQ';
  const _isQuStereoOut = _isQuPre && (_tgtPre.kind === 'main' || (_tgtPre.kind === 'bus' && (_tgtPre.idx >= 4 || !!(G.busLink && G.busLink[Math.floor(_tgtPre.idx / 2)]))));
  if ($('#prePanLbl')) $('#prePanLbl').textContent = (_isStChPre || _isQuStereoOut) ? 'BALANCE (L / R)' : 'PAN (L / R)';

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
  });
  $$('[data-tog]').forEach(el => {
    const p = el.dataset.tog, on = !!getP(p); el.classList.toggle('on', on);
    if (el.dataset.on) { const tgt = el.querySelector('span,b') || el; tgt.innerHTML = on ? el.dataset.on : el.dataset.off; }
  });
  $$('[data-opt]').forEach(el => {
    const p = el.dataset.opt, v = el.dataset.val;
    if (p === 'src' && S.sel >= 16) {
      el.innerHTML = v === 'LOCAL XLR' ? '<small>SOURCE</small>LINE 17/18' : '<small>SOURCE</small>USB 17/18 ST';
    } else if (p === 'src') {
      el.innerHTML = v === 'LOCAL XLR' ? '<small>SOURCE</small>LOCAL XLR' : '<small>SOURCE</small>USB B';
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

  const tgt = getSelTarget();
  const caps = NG.getTargetCaps(tgt);
  const tgtCode = NG.getTargetCode(tgt);
  $('#chTitle').textContent = (c.name && c.name.trim() && c.name.trim().toUpperCase() !== tgtCode.toUpperCase())
    ? `${c.icon ? c.icon + ' ' : ''}${tgtCode} · ${c.name}`
    : `${c.icon ? c.icon + ' ' : ''}${tgtCode}`;
  $('#nameIn').value !== c.name && document.activeElement !== $('#nameIn') && ($('#nameIn').value = c.name || '');

  // Sol üst menüde sadece seçili şeridin sahip olduğu bloklar görünür (olmayanlar tamamen gizlenir)
  $$('#railTop .rb[data-view]').forEach(b => {
    const vw = b.dataset.view;
    if (vw === 'mixer') {
      b.classList.remove('dis');
      return;
    }
    b.classList.toggle('dis', caps[vw] === false);
    if (vw === 'preamp') b.textContent = tgtCode;
    if (vw === 'peq') b.textContent = (_isQuPre && (tgt.kind === 'main' || tgt.kind === 'bus')) ? 'PEQ / GEQ' : 'PEQ';
  });
  const ovT = $('#ovTitle');
  if (ovT && S.view === 'preamp') {
    ovT.textContent = caps.isOutput ? 'OUTPUT CONFIG · AD, RENK, PAN & ROUTING' : VIEW_TITLES.preamp;
  } else if (ovT && S.view === 'peq') {
    if (isQu24OutputTarget() && quEqSubMode === 'geq') {
      ovT.textContent = '28-BAND GRAPHIC EQUALIZER & RTA';
    } else {
      ovT.textContent = (caps.eqBands >= 6) ? '6-BAND PARAMETRIC EQUALIZER & RTA' : '4-BAND PARAMETRIC EQUALIZER & RTA';
    }
  }

  // PREAMP / CONFIG çıktı görünümü
  const preEl = $('#v-preamp');
  if (preEl) {
    preEl.classList.toggle('out-mode', !!caps.isOutput);
    preEl.classList.toggle('out-bus', tgt.kind === 'bus');
    preEl.classList.toggle('out-fx', tgt.kind === 'fx');
    preEl.classList.toggle('out-main', tgt.kind === 'main');
    preEl.classList.toggle('no-ins', !caps.insert);
  }
  if ($('#preMeterLbl')) $('#preMeterLbl').textContent = caps.isOutput ? 'OUT' : 'IN';
  if ($('#preSlidersTitle')) {
    if (caps.isOutput) {
      if (_isQuPre && tgt.kind === 'bus' && tgt.idx < 4) $('#preSlidersTitle').textContent = 'MONO MIX · LINK & SEND MODE';
      else if (_isQuPre && tgt.kind === 'bus' && tgt.idx < 7) $('#preSlidersTitle').textContent = 'STEREO MIX · BALANCE & SEND';
      else if (_isQuPre && tgt.kind === 'bus' && tgt.idx < 9) $('#preSlidersTitle').textContent = 'GROUP · BALANCE & MODE';
      else if (_isQuPre && tgt.kind === 'bus') $('#preSlidersTitle').textContent = 'MATRIX · BALANCE & SOURCES';
      else if (_isQuPre && tgt.kind === 'main') $('#preSlidersTitle').textContent = 'MAIN LR · BALANCE & OUTPUT';
      else $('#preSlidersTitle').textContent = 'OUTPUT PAN & ROUTING';
    } else {
      $('#preSlidersTitle').textContent = _isQuPre
        ? (_isStChPre ? 'TRIM · HPF · BALANCE' : (_quSrcPre === 'usb' ? 'TRIM (USB) · HPF · PAN' : 'GAIN · HPF · PAN'))
        : 'GAIN · TRIM · HPF · PAN';
    }
  }
  if ($('#preIdentTitle')) $('#preIdentTitle').textContent = caps.isOutput ? 'OUTPUT LABEL, ICON & COLOR' : 'CHANNEL LABEL, ICON & ASSIGN';
  if ($('#preOutLrBox')) $('#preOutLrBox').style.display = (caps.isOutput && caps.hasLrAssign) ? 'flex' : 'none';
  const soloBox = $('#xrSoloBox');
  if (soloBox) {
    const showSolo = (S.mixer === 'xr18' && tgt.kind === 'main');
    soloBox.style.display = showSolo ? 'flex' : 'none';
    if (showSolo) {
      if (!S.solo) S.solo = { active: false, keySolo: false, levelDb: 0, source: 3, sourceTrimDb: 0, dim: false, dimAttDb: -20, mono: false };
      const XR_SOLO_SRCS = ['OFF', 'LR', 'LR+PFL', 'LR AFL', 'AUX IN', 'AUX 1', 'AUX 2', 'AUX 3', 'AUX 4', 'AUX 5', 'AUX 6', 'AUX 1-2', 'AUX 3-4', 'AUX 5-6', 'USB 17/18'];
      const lv = Math.max(-60, Math.min(10, Number(S.solo.levelDb) || 0));
      if ($('#xrSoloLv')) $('#xrSoloLv').value = lv;
      if ($('#xrSoloLvVal')) $('#xrSoloLvVal').textContent = (lv <= -59.5 ? '-∞ dB' : (lv > 0 ? '+' : '') + lv.toFixed(1) + ' dB');
      if ($('#xrSoloSrcBtn')) $('#xrSoloSrcBtn').textContent = 'SRC: ' + (XR_SOLO_SRCS[S.solo.source | 0] || 'LR AFL');
      if ($('#xrSoloDimBtn')) $('#xrSoloDimBtn').classList.toggle('on', !!S.solo.dim);
      if ($('#xrSoloMonoBtn')) $('#xrSoloMonoBtn').classList.toggle('on', !!S.solo.mono);
    }
  }
  const rtaPosBtn = $('#rtaPosBtn');
  if (rtaPosBtn) {
    const showRtaPos = (S.mixer === 'xr18' && G.rta);
    rtaPosBtn.style.display = showRtaPos ? 'inline-flex' : 'none';
    if (showRtaPos) rtaPosBtn.textContent = (G.rtaPost !== false) ? 'RTA: POST' : 'RTA: PRE';
  }
  if ($('#btnReset')) $('#btnReset').textContent = caps.isOutput ? '↺ RESET OUT' : '↺ RESET CH';

  const panVal = Math.round(c.pan || 0);
  $$('#prePanQuick button').forEach(b => b.classList.toggle('on', +b.dataset.panq === panVal));

  // BUS / MIX Stereo Link durumu (XR18/X32 tum Bus ciftleri; Qu-24 yalnizca mono MIX 1-4)
  const blBox = $('#preOutBusLinkBox');
  if (blBox) {
    const showLink = tgt.kind === 'bus' && !!caps.hasBusLink;
    blBox.style.display = showLink ? 'flex' : 'none';
    if (showLink) {
      const pairIdx = Math.floor(tgt.idx / 2);
      const linked = !!(G.busLink && G.busLink[pairIdx]);
      const pairPfx = S.mixer === 'qu24' ? 'MIX' : 'BUS';
      if ($('#preOutBusPair')) $('#preOutBusPair').textContent = `${pairPfx} ${pairIdx * 2 + 1}–${pairIdx * 2 + 2}`;
      const blBtn = $('#preOutBusLinkBtn');
      if (blBtn) {
        blBtn.classList.toggle('on', linked);
        blBtn.textContent = linked ? 'LINK · ON' : 'LINK · OFF';
      }
    }
  }

  // Çıkış canlı seviye / MUTE özet çipi
  const outStatEl = $('#preOutStatVal');
  if (outStatEl && caps.isOutput) {
    let oDb = G.mdb, oMt = G.mmute;
    if (tgt.kind === 'bus') { oDb = G.busDb[tgt.idx]; oMt = G.busMute[tgt.idx]; }
    else if (tgt.kind === 'fx') { oDb = G.fxDb[tgt.idx]; oMt = G.fxMute[tgt.idx]; }
    outStatEl.textContent = `${dbTxt(oDb)} · ${oMt ? 'MUTE' : 'AÇIK'}`;
    outStatEl.classList.toggle('is-muted', !!oMt);
  }

  if ($('#preFxRackBtn')) $('#preFxRackBtn').textContent = `🎛 FX ${tgt.idx + 1} RACK AYARLARI`;
  if (tgt.kind === 'fx') {
    const slot = S.fxRack && S.fxRack[tgt.idx];
    if ($('#preFxSlotSub')) $('#preFxSlotSub').textContent = slot ? `SLOT ${tgt.idx + 1} · ${slot.name} (${slot.sub})` : `FX SLOT ${tgt.idx + 1}`;
    const rDb = dbTxt(G.fxDb[tgt.idx]);
    const rMt = G.fxMute[tgt.idx] ? 'MUTE' : 'AÇIK';
    if ($('#preFxRetStat')) $('#preFxRetStat').textContent = `FX${tgt.idx + 1} RET → LR: ${rDb} · ${rMt}`;
  }

  // Çıkış tek-ekran Insert FX slotları (canlı FX adlarıyla)
  $$('#outInsSlots .chipb').forEach((e, k) => {
    const slot = S.fxRack && S.fxRack[k];
    const sm = e.querySelector('small');
    if (sm && slot && slot.name) sm.textContent = slot.name;
    e.classList.toggle('on', !!(c.insOn && +e.dataset.slot === c.insSlot));
  });

  // CH VIEW bloklarını hedef yeteneklerine göre vurgula / kilitle
  if ($('#curIconGlyph')) $('#curIconGlyph').textContent = c.icon || '＋';
  $$('#iconPop .icon-opt').forEach(b => b.classList.toggle('on', (b.dataset.ic || '') === (c.icon || '')));
  if ($('#preLinkPair')) {
    const monoCnt = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
    if (S.sel >= monoCnt) {
      $('#preLinkPair').textContent = S.mixer === 'qu24' ? chCode(S.sel) : '17/18 STEREO';
    } else {
      const oddIdx = (S.sel % 2 === 0 ? S.sel : S.sel - 1);
      $('#preLinkPair').textContent = `${chCode(oddIdx)}–${chCode(oddIdx + 1)}`;
    }
  }
  $$('#dcaAssign .circ').forEach((e, k) => e.classList.toggle('on', !!c.dca[k]));
  $$('#mgAssign .sqb').forEach((e, k) => e.classList.toggle('on', !!c.mg[k]));
  $$('#preClAssign .sqb').forEach((e, k) => e.classList.toggle('on', S.custom['c' + (k + 1)].includes('ch:' + S.sel)));
  $$('#swatches .sw').forEach(e => e.classList.toggle('on', (e.dataset.c || null) === c.color));
  $$('#insSlots .chipb').forEach(e => e.classList.toggle('on', c.insOn && +e.dataset.slot === c.insSlot));
  const isQu24 = S.mixer === 'qu24';
  const isX32 = S.mixer === 'x32';
  const isQuMonoMix = isQu24 && tgt.kind === 'bus' && tgt.idx < 4 && !(G.busLink && G.busLink[Math.floor(tgt.idx / 2)]);
  const vPreEl = $('#v-preamp');
  if (vPreEl) {
    vPreEl.classList.toggle('qu24-mode', isQu24);
    vPreEl.classList.toggle('x32-mode', isX32);
    vPreEl.classList.toggle('is-st-ch', _isStChPre);
    vPreEl.classList.toggle('out-mono-mix', isQuMonoMix);
  }
  if (isX32 && tgt.kind === 'ch') {
    const srcId = (typeof c.x32Src === 'number') ? c.x32Src : (tgt.idx < 32 ? tgt.idx + 1 : 33 + (tgt.idx - 32));
    const x32Lbl = $('#x32PreSrcLbl');
    if (x32Lbl) x32Lbl.textContent = x32SrcLabel(srcId) + ' ▾';
  }
  // Qu-24 Çıkış Özel Kutuları (MIX Pre/Post · GRP Mode · MTX Sources)
  const quMixBox = $('#quOutMixBox');
  const quGrpBox = $('#quOutGrpBox');
  const quMtxBox = $('#quOutMtxBox');
  const isQuMix = isQu24 && tgt.kind === 'bus' && tgt.idx < 7;
  const isQuGrp = isQu24 && tgt.kind === 'bus' && (tgt.idx === 7 || tgt.idx === 8);
  const isQuMtx = isQu24 && tgt.kind === 'bus' && (tgt.idx === 9 || tgt.idx === 10);
  if (quMixBox) {
    quMixBox.classList.toggle('show', isQuMix);
    if (isQuMix) {
      const pp = c.quPrePost || 'PRE';
      const tp = c.quSendTap || 'POST-EQ';
      $$('#quOutPrePostSeg button').forEach(b => b.classList.toggle('on', b.dataset.qumixpp === pp));
      $$('#quOutTapSeg button').forEach(b => b.classList.toggle('on', b.dataset.qumixtap === tp));
    }
  }
  if (quGrpBox) {
    quGrpBox.classList.toggle('show', isQuGrp);
    if (isQuGrp) {
      const gm = c.quGrpMode || 'SUBGROUP';
      $$('#quOutGrpSeg button').forEach(b => b.classList.toggle('on', b.dataset.qugrpmode === gm));
    }
  }
  if (quMtxBox) {
    quMtxBox.classList.toggle('show', isQuMtx);
    if (isQuMtx) {
      if (!c.quMtxSrc || typeof c.quMtxSrc !== 'object') {
        c.quMtxSrc = { lr: true, grp12: false, grp34: false, mix1: false, mix2: false, mix3: false, mix4: false, mix56: false, mix78: false, mix910: false };
      }
      const grid = $('#quOutMtxGrid');
      if (grid) {
        const mtxDefs = [
          ['lr', 'MAIN LR'], ['grp12', 'GRP 1–2'], ['grp34', 'GRP 3–4'],
          ['mix1', 'MIX 1'], ['mix2', 'MIX 2'], ['mix3', 'MIX 3'],
          ['mix4', 'MIX 4'], ['mix56', 'MIX 5–6'], ['mix78', 'MIX 7–8'], ['mix910', 'MIX 9–10']
        ];
        grid.innerHTML = mtxDefs.map(([k, lbl]) => {
          const on = !!c.quMtxSrc[k];
          return `<button type="button" class="qu-mtx-btn${on ? ' on' : ''}" data-qumtxsrc="${k}"><span>${lbl}</span><em>${on ? 'ON' : 'OFF'}</em></button>`;
        }).join('');
        $$('[data-qumtxsrc]', grid).forEach(b => {
          b.onclick = () => {
            const k = b.dataset.qumtxsrc;
            c.quMtxSrc[k] = !c.quMtxSrc[k];
            showCprToast(`${tgtCode} ← ${b.querySelector('span').textContent}: ${c.quMtxSrc[k] ? 'AÇIK' : 'KAPALI'}`);
            NG.renderAll();
          };
        });
      }
    }
  }
  const preSwRow = $('#preSwRow');
  if (preSwRow) {
    const showQuPad = isQu24 && tgt.kind === 'ch' && !_isStChPre && _quSrcPre === 'dsnake';
    const hide48v = isQu24 && tgt.kind === 'ch' && (_isStChPre || _quSrcPre === 'usb');
    preSwRow.classList.toggle('has-pad', showQuPad);
    preSwRow.classList.toggle('no-48v', hide48v);
  }
  const vGateEl = $('#v-gate');
  if (vGateEl) vGateEl.classList.toggle('qu24-mode', isQu24);
  const vCompEl = $('#v-comp');
  if (vCompEl) vCompEl.classList.toggle('qu24-mode', isQu24);

  // Qu-24 Preamp Kanal İçi Kaynak Seçici (LOCAL / dSNAKE / USB + Global USB)
  if (isQu24 && tgt.kind === 'ch' && S.qu24) {
    if (!Array.isArray(S.qu24.chSrc)) S.qu24.chSrc = Array(S.ch.length).fill('local');
    const qSrc = S.qu24.chSrc[tgt.idx] || (c.src === 'USB B' ? 'usb' : (c.src === 'dSNAKE' ? 'dsnake' : 'local'));
    const gUsb = S.qu24.usbGlobal === 'usbb' ? 'usbb' : 'qudrive';
    $$('#quPreSrcBox [data-qupresrc]').forEach(b => b.classList.toggle('on', b.dataset.qupresrc === qSrc));
    $$('#quPreSrcBox [data-qugusb]').forEach(b => b.classList.toggle('on', b.dataset.qugusb === gUsb));
    const actEl = $('#quPreSrcActive');
    if (actEl) {
      const txt = qSrc === 'dsnake'
        ? '● dSNAKE · Stagebox'
        : (qSrc === 'usb'
            ? (gUsb === 'usbb' ? '● USB · USB-B (PC)' : '● USB · Qu-Drive')
            : '● LOCAL · Arka XLR');
      actEl.textContent = txt;
      actEl.className = 'qu-src-active ' + (qSrc === 'dsnake' ? 's-dsn' : (qSrc === 'usb' ? 's-usb' : 's-loc'));
    }
  }

  const GATE_MODE_LBL = { EXP2: 'EXP 2:1', EXP3: 'EXP 3:1', EXP4: 'EXP 4:1', GATE: 'GATE', DUCK: 'DUCKER' };
  const isDuck = !isQu24 && c.gate.mode === 'DUCK';
  const normGateKey = String(c.gate.keySrc || 'SELF').replace(/^MIX(\d+)$/, 'BUS$1');
  const isExtKey = normGateKey !== 'SELF';
  $$('#gateModes button').forEach(b => b.classList.toggle('on', b.dataset.m === c.gate.mode));
  $('#gateModeLbl').textContent = isQu24 ? 'QU-24 NOISE GATE' : (GATE_MODE_LBL[c.gate.mode] || c.gate.mode);
  const gCurveHdr = $('.gate-curve-hdr');
  if (gCurveHdr) gCurveHdr.classList.toggle('duck', isDuck);
  if ($('#gateRangeLbl')) $('#gateRangeLbl').textContent = isQu24 ? 'DEPTH (0–60 dB)' : (isDuck ? 'DUCK DEPTH (KISMA)' : 'RANGE (DEPTH)');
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

  // COMP durum ve görsel vurgular (Behringer vs Qu-24 4-Tip)
  const quType = (c.comp && c.comp.quType) || 'PEAK';
  const quTypeNames = { PEAK: 'PEAK MANUAL', RMS: 'RMS MANUAL', OPTO: 'SLOW OPTO', PUNCH: 'PUNCH BAG' };
  const isQuAutoAr = isQu24 && (quType === 'OPTO' || quType === 'PUNCH');
  const isLim = !isQu24 && c.comp.mode === 'LIMITER';
  const normCompKey = String(c.comp.key || 'SELF').replace(/^MIX(\d+)$/, 'BUS$1');
  const isCompExt = normCompKey !== 'SELF';
  if ($('#compModeLbl')) {
    if (isQu24) {
      $('#compModeLbl').textContent = `${quTypeNames[quType] || 'PEAK MANUAL'} · ${Number(c.comp.ratio || 3).toFixed(1)}:1 · ${c.comp.knee || 'HARD'}`;
    } else {
      $('#compModeLbl').textContent = isLim ? 'LIMITER · ∞:1' : `${Number(c.comp.ratio || 3).toFixed(1)}:1 · ${c.comp.knee || 'HARD'}`;
    }
  }
  if ($('#compRightTitle')) $('#compRightTitle').textContent = isQu24 ? 'QU-24 DYNAMICS · THRESHOLD · RATIO · GAIN' : 'DYNAMICS · ENVELOPE · MIX';
  if ($('#compGainLbl')) $('#compGainLbl').textContent = isQu24 ? 'GAIN' : 'MAKEUP';
  const cAttBox = $('#compAttBox'), cRelBox = $('#compRelBox');
  if (cAttBox) cAttBox.classList.toggle('auto-locked', isQuAutoAr);
  if (cRelBox) cRelBox.classList.toggle('auto-locked', isQuAutoAr);
  if (isQuAutoAr) {
    if ($('#compAttVal')) $('#compAttVal').textContent = 'AUTO';
    if ($('#compRelVal')) $('#compRelVal').textContent = 'AUTO';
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

  // Qu-24 Ayrı DUCKER UI senkronu
  if (!c.ducker && NG.mkDucker) c.ducker = NG.mkDucker();
  if (c.ducker) {
    const dk = c.ducker;
    if ($('#dkModeSingle')) $('#dkModeSingle').classList.toggle('on', !dk.gang);
    if ($('#dkModeGang')) $('#dkModeGang').classList.toggle('on', !!dk.gang);
    if ($('#dkTrigLbl')) $('#dkTrigLbl').textContent = getDuckerTriggerLabel(dk.trigger) + ' ▾';
    if ($('#dkCurveLbl')) $('#dkCurveLbl').textContent = `DEPTH -${Math.round(dk.depth)} dB · ${dk.att}/${dk.hold}/${dk.rel}`;
    const gangMembers = (S.ch || []).filter(ch => ch && ch.ducker && ch.ducker.gang).map((_, idx) => idx);
    const gangCodes = [];
    (S.ch || []).forEach((ch, ci) => { if (ch && ch.ducker && ch.ducker.gang) gangCodes.push(chCode(ci)); });
    (S.buses || []).forEach((bu, bi) => { if (bu && bu.ducker && bu.ducker.gang) gangCodes.push(NG.getBusCode ? NG.getBusCode(bi) : ('BUS ' + (bi + 1))); });
    const gBadge = $('#dkGangBadge');
    if (gBadge) {
      gBadge.textContent = dk.gang ? `GANG (${gangCodes.length})` : 'SINGLE';
      gBadge.style.borderColor = dk.gang ? '#1ec8ff' : '#ff9f1c';
      gBadge.style.color = dk.gang ? '#9ceeff' : '#ffd48a';
      gBadge.style.background = dk.gang ? '#082b3e' : '#362006';
    }
    const gPickBtn = $('#dkGangPickBtn');
    if (gPickBtn) {
      gPickBtn.classList.toggle('hidden', !dk.gang);
      gPickBtn.textContent = `🎛 GANG KANALLARINI SEÇ (${gangCodes.length})`;
    }
    const gInfo = $('#dkGangInfo');
    if (gInfo) {
      gInfo.textContent = dk.gang
        ? (gangCodes.length > 1
            ? `GANG aktif: ${gangCodes.slice(0, 8).join(', ')}${gangCodes.length > 8 ? '…' : ''} aynı tetik ve derinlik ayarını paylaşır.`
            : 'GANG aktif: Başka kanallarda da GANG seçerek ortak ducking grubu oluşturun.')
        : 'SINGLE mod: Tetik kaynağı eşiği geçtiğinde yalnızca bu kanal otomatik kısılır.';
    }
  }
  if ($('#compKeyListen')) $('#compKeyListen').classList.toggle('on', !!G.scListen);
  if ($('#dlyDist')) $('#dlyDist').textContent = (c.dlyMs * 0.343).toFixed(2) + ' m  /  ' + (c.dlyMs * 0.343 * 3.281).toFixed(1) + ' ft';
  if ($('#gKey')) $('#gKey').textContent = getKeySourceLabel(normGateKey) + ' ▾';
  if ($('#gFlt')) $('#gFlt').textContent = (c.gate.fltType || 'HPF') + ' ▾';
  if ($('#scTypeLbl')) $('#scTypeLbl').textContent = (c.comp.scType || 'HPF') + ' ▾';
  if ($('#scKeyLbl')) $('#scKeyLbl').textContent = getKeySourceLabel(c.comp.key || 'SELF') + ' ▾';
};

function renderSends() {
  const c = cur();
  const busLinks = Array.isArray(G.busLink) ? G.busLink : [false, false, false];
  const chMgMuted = !!(c.mg && G.mgMute && c.mg.some((on, k) => on && G.mgMute[k]));
  const chMuted = !!(c.mute || chMgMuted || S.safeMute);

  const busHdr = $('#sendsBusHdr');
  if (busHdr) {
    busHdr.textContent = chMuted ? 'KANAL MUTE AKTİF' : 'TAP · ÇİFT TIK: 0 dB';
    busHdr.classList.toggle('ch-muted-tag', chMuted);
  }

  const tgt = getSelTarget();
  const caps = NG.getTargetCaps(tgt);
  const vSends = $('#v-sends');
  if (vSends) vSends.classList.toggle('no-fx-sends', !caps.sendsFx);

  ['bus', 'fx'].forEach(kind => $$(kind === 'bus' ? '#busRows .srow' : '#fxRows .srow').forEach((r, k) => {
    const arr = c.sends && c.sends[kind];
    const s = arr ? arr[k] : null;
    // Qu-24 gerçek donanım kuralı: Giriş kanalları doğrudan Matrix'e (MTX 1-2 / 3-4, k >= 9) gönderilemez!
    if (!s || (S.mixer === 'qu24' && kind === 'bus' && k >= 9)) {
      r.style.display = 'none';
      return;
    }
    r.style.display = '';
    r.style.opacity = '';
    r.style.pointerEvents = '';
    const tap = normalizeSendTap(s.tap, kind);
    const isSubgrp = kind === 'bus' && tap === 'SUBGRP';
    const effDb = isSubgrp ? 0 : s.db;
    const isOff = !isSubgrp && effDb <= -99;
    const t = isOff ? 0 : clamp(sendDbToT(effDb), 0, 1);
    const targetId = kind === 'bus' ? ('bus' + k) : ('fx' + k);

    // Dinamik Bus/FX isimleri + Stereo Link etiketi
    const subEl = $('.nm small', r);
    if (subEl) subEl.textContent = kind === 'bus' ? (NG.BUS_NAMES[k] || ('BUS ' + (k + 1))) : (NG.FX_NAMES[k][0] || '');
    const stTag = $('.s-link-tag', r);
    if (stTag) stTag.classList.toggle('hidden', !(kind === 'bus' && busLinks[Math.floor(k / 2)]));

    // Dokunmatik Tap Tekerleği (label, renk durumu ve konum noktaları)
    const tapOpts = kind === 'bus' ? (NG.TAPS || ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD', 'SUBGRP'])
                                   : (NG.FX_TAPS || ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD']);
    const tapIdx = Math.max(0, tapOpts.indexOf(tap));
    const isPre = tap === 'IN/LC' || tap === 'PRE-EQ' || tap === 'PRE-FD';
    const wheel = $('.twheel', r);
    if (wheel) {
      wheel.classList.toggle('t-pre', isPre && !isSubgrp);
      wheel.classList.toggle('t-post', !isPre && !isSubgrp);
      wheel.classList.toggle('t-grp', isSubgrp);
      const lbl = $('.tw-lbl', wheel);
      if (lbl) lbl.textContent = tap;
      $$('.tw-dots i', wheel).forEach((dot, dIdx) => dot.classList.toggle('act', dIdx === tapIdx));
    }

    // Seviye barı dolumu + tutma tuşu + dB değeri
    $('.lv u', r).style.width = (t * 100) + '%';
    const th = $('.s-thumb', r);
    if (th) th.style.left = clamp(t * 100, 1.5, 98.5) + '%';
    $('.s-dbv', r).textContent = isSubgrp ? 'GRP · 0dB' : FMT.db1(s.db);

    // Durum sınıfları (Kanal Mute / -∞ / Subgroup / SOF Aktif)
    r.classList.toggle('ch-muted', chMuted);
    r.classList.toggle('off-lv', isOff && !chMuted);
    r.classList.toggle('subgrp', isSubgrp);
    r.classList.toggle('sof-active', G.mTarget === targetId);
  }));

  // SENDS içindeki SENDS ON FADER butonu canlı durum senkronu
  const sofInSends = $('#sendsSofBtn');
  if (sofInSends) {
    const isSof = isSofTarget(G.mTarget);
    const isFx = isSof && /^fx\d+$/.test(G.mTarget);
    const tIdx = !isSof ? 0 : +G.mTarget.slice(isFx ? 2 : 3);
    const tLbl = isFx ? `FX ${tIdx + 1}` : `BUS ${tIdx + 1}`;
    sofInSends.classList.toggle('sof-fx-btn', isSof && isFx);
    sofInSends.classList.toggle('sof-bus-btn', isSof && !isFx);
    sofInSends.innerHTML = !isSof
      ? '<b>🎚 SENDS ON FADER</b><small>Tek Bus / FX Üzerinden Miksle</small>'
      : `<b>🎚 SOF AKTİF · ${tLbl}</b><small>Çıkıp LR\'ye dön</small>`;
  }

  // Sağ kolon: Doğrudan açık Stereo Bus Link & Pan kartları
  if (!Array.isArray(c.sends.busPan)) c.sends.busPan = [0, 0, 0];
  $$('#busLinkRows .bpp-card').forEach(card => {
    const pIdx = +card.dataset.pair;
    const isLinked = !!busLinks[pIdx];
    const pv = Math.round(c.sends.busPan[pIdx] || 0);
    const t = clamp((pv + 100) / 200, 0, 1);
    card.classList.toggle('linked', isLinked);
    const lnkBtn = $('.bpp-lnk', card);
    lnkBtn.classList.toggle('on', isLinked);
    lnkBtn.textContent = isLinked ? 'LINKED' : 'MONO';
    const tr = $('.bpp-track', card);
    tr.classList.toggle('dis', !isLinked);
    const fill = $('.bpp-fill', card);
    if (pv === 0) { fill.style.left = '50%'; fill.style.width = '0%'; }
    else if (pv < 0) { const w = Math.abs(pv) / 2; fill.style.left = (50 - w) + '%'; fill.style.width = w + '%'; }
    else { fill.style.left = '50%'; fill.style.width = (pv / 2) + '%'; }
    $('.bpp-thumb', card).style.left = clamp(t * 100, 4, 96) + '%';
    $('.bpp-val', card).textContent = !isLinked ? 'MONO' : (pv === 0 ? 'CENTER' : (pv < 0 ? 'L ' + Math.abs(pv) : 'R ' + pv));
  });

  // (CH VIEW kaldırıldığı için eski #busBars güncellemesi temizlendi)
}

function renderPages() {
  $$('#v-preamp .page').forEach(p => p.classList.toggle('on', +p.dataset.page === S.page.preamp));
  const p = S.page.preamp;
  if ($('#prePageLbl')) $('#prePageLbl').textContent = (p + 1) + ' / 2';
  if ($('#preNavArr')) $('#preNavArr').textContent = p === 0 ? '▸' : '◂';
  if ($('#preNavSub')) $('#preNavSub').innerHTML = p === 0 ? 'FX<br>INS' : 'INPUT<br>MAIN';
}

function syncRailAndHeader() {
  const c = cur();
  const tgt = getSelTarget();
  const caps = NG.getTargetCaps(tgt);
  const tgtCode = NG.getTargetCode(tgt);
  const isQuPre = S.mixer === 'qu24';
  const chTitleEl = $('#chTitle');
  if (chTitleEl) {
    chTitleEl.textContent = (c.name && c.name.trim() && c.name.trim().toUpperCase() !== tgtCode.toUpperCase())
      ? `${c.icon ? c.icon + ' ' : ''}${tgtCode} · ${c.name}`
      : `${c.icon ? c.icon + ' ' : ''}${tgtCode}`;
  }
  $$('#railTop .rb[data-view]').forEach(b => {
    const vw = b.dataset.view;
    if (vw === 'mixer') {
      b.classList.remove('dis');
      return;
    }
    b.classList.toggle('dis', caps[vw] === false);
    if (vw === 'preamp') b.textContent = tgtCode;
    if (vw === 'peq') b.textContent = (isQuPre && (tgt.kind === 'main' || tgt.kind === 'bus')) ? 'PEQ / GEQ' : 'PEQ';
  });
}

NG.renderAll = function(opts) {
  const t0 = NG._diagOn ? performance.now() : 0;
  const o = opts || {};
  const isProc = S.screen === 'processing';
  const isPhoneFaderOnly = app.classList.contains('is-phone') && app.dataset.phonePane !== 'dsp';
  const dspVisible = isProc && S.view !== 'mixer' && !isPhoneFaderOnly;

  if (isProc && !o.skipStrips) renderStrips();
  if (!o.skipMaster) renderMaster();
  syncRailAndHeader();
  if (S.screen === 'fx' && typeof NG.renderFx === 'function') NG.renderFx();

  if (dspVisible) {
    const v = S.view;
    if (v === 'preamp' || v === 'gate' || v === 'comp' || v === 'ducker' || v === 'peq' || v === 'sends') {
      NG.renderControls();
    }
    if (v === 'preamp') renderPages();
    else if (v === 'sends') renderSends();
    else if (v === 'gate' || v === 'comp') drawGateComp();
    else if (v === 'ducker') drawDucker();
    else if (v === 'peq') { drawPeq(); renderQuGeq28(); }
    else if (v === 'automix' && typeof NG.syncAutomixUi === 'function') NG.syncAutomixUi();
    else if (v === 'kiosk' && NG.Access && typeof NG.Access.renderKioskPanel === 'function') NG.Access.renderKioskPanel();
  } else if (NG._diagStats) {
    NG._diagStats.skippedHiddenRenders++;
  }
  if (NG._diagOn && NG._diagStats) {
    NG._diagStats.renderAllCount++;
    NG._diagStats.lastRenderAllMs = performance.now() - t0;
  }
};

const VIEW_TITLES = {
  overview: 'CHANNEL OVERVIEW (TAP ANY BLOCK)',
  preamp:   'PREAMP · INPUT, PHANTOM, HPF & LABEL',
  gate:     'NOISE GATE / EXPANDER',
  peq:      '4-BAND PARAMETRIC EQUALIZER & RTA',
  comp:     'COMPRESSOR / DYNAMICS',
  ducker:   'QU-24 CHANNEL DUCKER · PRIORITY TRIGGER',
  sends:    'AUX 1–6 & FX 1–4 SENDS',
  automix:  'AUTOMIX · 16-CH GAIN SHARING (X / Y)'
};

const clipByBlock = { gate: null, peq: null, comp: null };
const CPR_LABELS = { peq: 'PEQ', gate: 'GATE', comp: 'COMP' };
const lastStripClick = { idx: -1, ts: 0 };
let cprToastTimer = null;

function isCprAllowedView() {
  return S.view === 'gate' || S.view === 'peq' || S.view === 'comp';
}

function showCprToast(msg) {
  const t = $('#cprToast');
  if (!t) return;
  t.textContent = msg;
  t.classList.remove('hidden');
  if (cprToastTimer) clearTimeout(cprToastTimer);
  cprToastTimer = setTimeout(() => t.classList.add('hidden'), 2400);
}
NG.showToast = showCprToast;

function copyActiveBlock() {
  if (!isCprAllowedView()) return;
  const blk = CPR_LABELS[S.view] || S.view.toUpperCase();
  if (S.view === 'gate') clipByBlock.gate = { fromIdx: S.sel, from: chCode(S.sel), data: JSON.parse(JSON.stringify(cur().gate)) };
  else if (S.view === 'peq') clipByBlock.peq = { fromIdx: S.sel, from: chCode(S.sel), data: JSON.parse(JSON.stringify(cur().eq)) };
  else if (S.view === 'comp') clipByBlock.comp = { fromIdx: S.sel, from: chCode(S.sel), data: JSON.parse(JSON.stringify(cur().comp)) };
  updateCopyPasteBar();
  showCprToast(`✓ ${chCode(S.sel)} ${blk} hafızaya alındı`);
}

function pasteActiveBlock() {
  if (!isCprAllowedView()) return;
  const entry = clipByBlock[S.view];
  if (!entry || entry.fromIdx === S.sel) return;
  const blk = CPR_LABELS[S.view] || S.view.toUpperCase();
  const tgt = getSelTarget();
  if (S.view === 'gate') {
    cur().gate = JSON.parse(JSON.stringify(entry.data));
    if (NG.MixerBridge) NG.MixerBridge.setGate(S.sel, cur().gate, true);
    mirrorBlockToPartner(tgt, 'gate');
  } else if (S.view === 'peq') {
    cur().eq = JSON.parse(JSON.stringify(entry.data));
    if (NG.MixerBridge) {
      if (tgt.kind === 'ch') NG.MixerBridge.pushFullChannel(S.sel, cur(), { peq: true });
      else {
        NG.MixerBridge.setEqOn(tgt.idx, cur().eq.on, tgt.kind);
        cur().eq.bands.forEach((b, k) => NG.MixerBridge.setEqBand(tgt.idx, k, { shape: b.shape || 'bell', f: b.f, g: b.g, q: b.q }, true, tgt.kind));
      }
    }
    mirrorBlockToPartner(tgt, 'eq');
  } else if (S.view === 'comp') {
    cur().comp = JSON.parse(JSON.stringify(entry.data));
    if (NG.MixerBridge) NG.MixerBridge.setComp(tgt.idx, cur().comp, true, tgt.kind);
    mirrorBlockToPartner(tgt, 'comp');
  }
  NG.renderAll();
  showCprToast(`✓ ${entry.from} → ${chCode(S.sel)} ${blk} yapıştırıldı`);
}

function resetActiveBlock() {
  if (!isCprAllowedView()) return;
  const blk = CPR_LABELS[S.view] || S.view.toUpperCase();
  const tgt = getSelTarget();
  if (S.view === 'gate') {
    Object.assign(cur().gate, mkCh(S.sel).gate);
    if (NG.MixerBridge) NG.MixerBridge.setGate(S.sel, cur().gate, true);
    mirrorBlockToPartner(tgt, 'gate');
  } else if (S.view === 'peq') {
    const defFreqs = [110, 420, 3200, 9500];
    cur().eq.on = true;
    cur().eq.bands.forEach((b, k) => {
      b.on = true;
      b.shape = 'bell';
      b.f = defFreqs[k] || b.f;
      b.g = 0;
      b.q = 1.5;
    });
    if (NG.MixerBridge) {
      if (tgt.kind === 'ch') NG.MixerBridge.pushFullChannel(S.sel, cur(), { peq: true });
      else {
        NG.MixerBridge.setEqOn(tgt.idx, cur().eq.on, tgt.kind);
        cur().eq.bands.forEach((b, k) => NG.MixerBridge.setEqBand(tgt.idx, k, { shape: b.shape || 'bell', f: b.f, g: b.g, q: b.q }, true, tgt.kind));
      }
    }
    mirrorBlockToPartner(tgt, 'eq');
  } else if (S.view === 'comp') {
    Object.assign(cur().comp, mkCh(S.sel).comp);
    if (NG.MixerBridge) NG.MixerBridge.setComp(tgt.idx, cur().comp, true, tgt.kind);
    mirrorBlockToPartner(tgt, 'comp');
  }
  NG.renderAll();
  showCprToast(`↺ ${chCode(S.sel)} ${blk} sıfırlandı`);
}

function openCprModal() {
  if (!isCprAllowedView()) return;
  const modal = $('#cprModal');
  if (!modal) return;
  const c = cur();
  const code = chCode(S.sel);
  const blk = CPR_LABELS[S.view] || S.view.toUpperCase();
  const entry = clipByBlock[S.view];
  const has = !!entry;
  const canPaste = has && entry.fromIdx !== S.sel;

  $('#cprTitle').textContent = `${c.icon ? c.icon + ' ' : ''}${code} · ${c.name}`;
  $('#cprScope').textContent = `${blk} BLOĞU · ${has ? ('HAFIZA: ' + entry.from) : 'HAFIZA BOŞ'}`;
  $('#cprCopySub').textContent = `${code} Hafızaya Al`;
  $('#cprResetSub').textContent = `${code} Sıfırla`;

  const pBtn = $('#cprPaste');
  pBtn.disabled = !canPaste;
  pBtn.classList.toggle('paste-ready', canPaste);
  $('#cprPasteSub').textContent = !has ? 'Hafıza Boş' : (canPaste ? `${code} Yapıştır` : 'Aynı Kanal');

  modal.classList.remove('hidden');
}

function closeCprModal() {
  const modal = $('#cprModal');
  if (modal) modal.classList.add('hidden');
}

function updateCopyPasteBar() {
  const show = isCprAllowedView();
  const menuBtn = $('#cprMenuBtn');
  if (menuBtn) menuBtn.classList.toggle('hidden', !show);
  const chip = $('#clipChip');
  if (!chip) return;
  const entry = show ? clipByBlock[S.view] : null;
  chip.classList.toggle('hidden', !entry);
  if (entry) {
    const blk = CPR_LABELS[S.view] || S.view.toUpperCase();
    const txtEl = $('#clipChipTxt');
    if (txtEl) txtEl.textContent = `📋 HAFIZA: ${entry.from} ${blk}`;
  }
}

function setView(v) {
  if (v === 'overview' || v === 'fader' || v === 'fader-mini') v = 'mixer';
  if (NG.Access && !NG.Access.canDsp()) v = 'kiosk';
  if (v !== 'grpedit') {
    S.grpEdit = null;
    grpEditAutoFromMixer = false;
  }
  S.view = v;
  closeCprModal();
  const isMixerView = (v === 'mixer');
  // Başka ekrana geçince PEQ / Automix genişletilmiş modlarını otomatik kapat
  const centerEl = $('#center');
  if (v !== 'peq' && centerEl) {
    if (centerEl.classList.contains('nobank')) centerEl.classList.remove('nobank');
    if (centerEl.classList.contains('peq-expanded')) setPeqExpanded(false);
  }
  if (v !== 'automix' && centerEl && centerEl.classList.contains('ax-expanded')) {
    setAxExpanded(false);
  }
  $$('#panel .view').forEach(el => el.classList.toggle('on', !isMixerView && el.id === 'v-' + v));
  $$('#railTop .rb').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  if (centerEl) {
    centerEl.classList.toggle('mixer-view', isMixerView);
    centerEl.classList.toggle('detail', !isMixerView && v !== 'kiosk');
  }
  app.classList.toggle('is-mixer-view', isMixerView);
  app.classList.toggle('detail', !isMixerView && v !== 'kiosk');
  const ovT = $('#ovTitle');
  if (ovT && !isMixerView) {
    if (v === 'grpedit' && S.grpEdit) {
      ovT.textContent = S.grpEdit.kind === 'mg'
        ? `MUTE GROUP ${S.grpEdit.idx + 1} · HIZLI KANAL ATAMA`
        : `DCA ${S.grpEdit.idx + 1} · HIZLI KANAL ATAMA`;
    } else if (v === 'automix') {
      ovT.textContent = S.mixer === 'qu24'
        ? 'AMM · 16-CH AUTO MIC MIXER (PRIORITY ±15 dB)'
        : (S.mixer === 'x32' ? 'AUTOMIX · 8-CH GAIN SHARING (X / Y)' : VIEW_TITLES.automix);
    } else if (v === 'sends') {
      ovT.textContent = S.mixer === 'qu24'
        ? 'MIX 1–10 · GRP 1–4 & FX 1–4 SENDS'
        : (S.mixer === 'x32' ? 'MIXBUS 1–16 & FX 1–4 SENDS' : VIEW_TITLES.sends);
    } else {
      ovT.textContent = VIEW_TITLES[v] || v.toUpperCase();
    }
  }
  updateCopyPasteBar();
  if (v === 'automix' && typeof NG.renderAutomixInto === 'function') {
    NG.renderAutomixInto('#v-automix');
  }
  if (v === 'grpedit') renderGrpEdit();
  if (v === 'kiosk' && NG.Access && typeof NG.Access.renderKioskPanel === 'function') {
    NG.Access.renderKioskPanel();
  }
  NG.renderAll({ skipStrips: !isMixerView, skipMaster: true });
  if (v === 'peq') {
    layoutPeq(false);
    const t = getSelTarget();
    if (NG.MixerBridge && typeof NG.MixerBridge.setRtaSource === 'function') {
      NG.MixerBridge.setRtaSource(t.kind, t.idx);
    }
  }
}
NG.setView = setView;

NG.applyProcViewPrefs = function(opts = {}) {
  if (S.view !== 'kiosk' && (opts.applyStartView || S.view === 'overview')) {
    setView('mixer');
  } else {
    renderStrips();
  }
};

NG.setScreen = function(s) {
  if (NG.Access && s !== 'access' && !NG.Access.canScreen(s)) {
    s = 'processing';
  }
  if (s !== 'processing') {
    if (typeof setPeqExpanded === 'function') setPeqExpanded(false);
    if (typeof setAxExpanded === 'function') setAxExpanded(false);
  }
  S.screen = s; app.dataset.screen = s;
  $$('#tabs .tab').forEach(t => t.classList.toggle('on', t.dataset.screen === s));
  $('#routingScreen').classList.toggle('hidden', s !== 'routing');
  if ($('#fxScreen')) $('#fxScreen').classList.toggle('hidden', s !== 'fx');
  if ($('#metersScreen')) $('#metersScreen').classList.toggle('hidden', s !== 'meters');
  if ($('#scenesScreen')) $('#scenesScreen').classList.toggle('hidden', s !== 'scenes');
  if ($('#toolsScreen')) $('#toolsScreen').classList.toggle('hidden', s !== 'tools');
  const isSetupOrAccess = (s === 'setup' || s === 'access' || s === 'settings');
  if ($('#settingsScreen')) $('#settingsScreen').classList.toggle('hidden', !isSetupOrAccess);
  $('#placeholder').classList.toggle('hidden', ['processing', 'routing', 'fx', 'meters', 'scenes', 'tools', 'setup', 'access', 'settings'].includes(s));
  if (s !== 'fx' && typeof NG.stopFxAnim === 'function') NG.stopFxAnim();
  if (s !== 'tools' && typeof NG.stopToolsAnim === 'function') NG.stopToolsAnim();
  if (s !== 'meters' && NG.MetersUtility && NG.MetersUtility.stopMetersLoop) NG.MetersUtility.stopMetersLoop();
  if (s === 'routing') NG.renderRouting();
  else if (s === 'fx' && NG.renderFx) NG.renderFx();
  else if (s === 'meters' && NG.MetersUtility && NG.MetersUtility.mountInto) NG.MetersUtility.mountInto($('#metersScreen'));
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

/* ---------------- Grafikler (Gate / Comp / Qu-24 Ducker / PEQ) ---------------- */
function gateOut(i, g) {
  const m = (S.mixer === 'qu24') ? 'GATE' : (g.mode || 'GATE');
  if (m === 'DUCK') {
    return i > g.thr ? Math.max(-80, i - g.range) : i;
  }
  if (i >= g.thr) return i;
  if (m === 'EXP2') return Math.max(-80, i - g.range, g.thr - (g.thr - i) * 2);
  if (m === 'EXP3') return Math.max(-80, i - g.range, g.thr - (g.thr - i) * 3);
  if (m === 'EXP4') return Math.max(-80, i - g.range, g.thr - (g.thr - i) * 4);
  return Math.max(-80, i - g.range);
}
function duckerOut(trigDb, dk) {
  if (!dk) return trigDb;
  return trigDb > dk.thr ? Math.max(-72, trigDb - dk.depth) : trigDb;
}
function compOutRaw(i, p) {
  const isQu = S.mixer === 'qu24';
  const r = (!isQu && p.mode === 'LIMITER') ? 100 : Math.max(1.05, p.ratio || 3);
  const thr = p.thr;
  const softW = (isQu && p.quType === 'OPTO') ? 16 : 12;
  const isSoft = p.knee === 'SOFT' || (isQu && p.quType === 'OPTO');
  let out;
  if (isSoft) {
    const W = softW;
    if (i < thr - W / 2) out = i;
    else if (i > thr + W / 2) out = thr + (i - thr) / r;
    else out = i + ((1 / r - 1) * Math.pow(i - thr + W / 2, 2)) / (2 * W);
  } else {
    out = i <= thr ? i : thr + (i - thr) / r;
  }
  const wet = isQu ? 1 : clamp((p.mix == null ? 100 : p.mix) / 100, 0, 1);
  return i * (1 - wet) + out * wet;
}
function compOut(i, p) {
  return clamp(compOutRaw(i, p) + (p.makeup || 0), -60, 0);
}
function mkPath(arr) { return arr.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '); }

function buildGateComp() {
  const gSvg = $('#gateBig');
  const cSvg = $('#compBig');
  if (!gSvg || !cSvg) return;
  gSvg.innerHTML = '<g id="gGrid"></g><line id="gThrGuide" stroke="rgba(255,159,28,.45)" stroke-width="1.2" stroke-dasharray="3 3"/><path id="gFill" fill="rgba(46,230,115,.15)"/><path id="gLine" fill="none" stroke="#2ee673" stroke-width="2.5" vector-effect="non-scaling-stroke"/><circle id="gThr" r="6" fill="#fff" stroke="#ff9f1c" stroke-width="2.2"/><text id="gThrT" fill="#ff9f1c" font-size="11" font-weight="500"></text><text id="gRngT" fill="#ff6b74" font-size="11" font-weight="500"></text><circle id="gLive" r="4.5" fill="#2ee673"/>';
  cSvg.innerHTML = '<g id="cGrid"></g><line id="cThrGuide" stroke="rgba(255,159,28,.45)" stroke-width="1.2" stroke-dasharray="3 3"/><path id="cFill" fill="rgba(30,200,255,.15)"/><path id="cLine" fill="none" stroke="#1ec8ff" stroke-width="2.5" vector-effect="non-scaling-stroke"/><circle id="cThr" r="6" fill="#fff" stroke="#ff9f1c" stroke-width="2.2"/><text id="cThrT" fill="#ff9f1c" font-size="11" font-weight="500"></text><text id="cInfoT" fill="#2ee673" font-size="10.5" font-weight="500"></text><circle id="cLive" r="4.5" fill="#2ee673"/>';
  let cg = '';
  for (let k = 1; k < 4; k++) {
    const pos = k * 75;
    const dbLbl = -60 + k * 15;
    cg += `<line x1="${pos}" y1="0" x2="${pos}" y2="300" stroke="#152536"/><line x1="0" y1="${pos}" x2="300" y2="${pos}" stroke="#152536"/>`;
    cg += `<text x="${pos}" y="294" text-anchor="middle" fill="#6b839c" font-size="10" font-weight="500">${dbLbl}</text>`;
    cg += `<text x="5" y="${300 - pos - 3}" fill="#6b839c" font-size="10" font-weight="500">${dbLbl}</text>`;
  }
  $('#cGrid').innerHTML = cg + '<line x1="0" y1="300" x2="300" y2="0" stroke="#2d4660" stroke-dasharray="4 4"/>';
  let gg = '';
  for (let k = 1; k < 4; k++) {
    const pos = k * 75;
    const dbLbl = -80 + k * 20;
    gg += `<line x1="${pos}" y1="0" x2="${pos}" y2="300" stroke="#152536"/><line x1="0" y1="${pos}" x2="300" y2="${pos}" stroke="#152536"/>`;
    gg += `<text x="${pos}" y="294" text-anchor="middle" fill="#6b839c" font-size="10" font-weight="500">${dbLbl}</text>`;
    gg += `<text x="5" y="${300 - pos - 3}" fill="#6b839c" font-size="10" font-weight="500">${dbLbl}</text>`;
  }
  $('#gGrid').innerHTML = gg + '<line x1="0" y1="300" x2="300" y2="0" stroke="#2d4660" stroke-dasharray="4 4"/>';

  // Qu-24 Ayrı Ducker Grafiği (#duckBig, -72..+18 dB)
  const dSvg = $('#duckBig');
  if (dSvg) {
    dSvg.innerHTML = '<g id="dGrid"></g><line id="dThrGuide" stroke="rgba(255,159,28,.55)" stroke-width="1.3" stroke-dasharray="3 3"/><path id="dFill" fill="rgba(255,159,28,.16)"/><path id="dLine" fill="none" stroke="#ff9f1c" stroke-width="2.5" vector-effect="non-scaling-stroke"/><circle id="dThr" r="6" fill="#fff" stroke="#ff9f1c" stroke-width="2.2"/><text id="dThrT" fill="#ff9f1c" font-size="11" font-weight="500"></text><text id="dDepT" fill="#ff6b74" font-size="11" font-weight="500"></text><circle id="dLive" r="4.8" fill="#ffae2b"/>';
    let dg = '';
    for (let k = 1; k < 4; k++) {
      const pos = k * 75;
      const dbLbl = -72 + Math.round(k * 22.5);
      dg += `<line x1="${pos}" y1="0" x2="${pos}" y2="300" stroke="#1c2430"/><line x1="0" y1="${pos}" x2="300" y2="${pos}" stroke="#1c2430"/>`;
      dg += `<text x="${pos}" y="294" text-anchor="middle" fill="#7c8fa6" font-size="10" font-weight="500">${dbLbl}</text>`;
      dg += `<text x="5" y="${300 - pos - 3}" fill="#7c8fa6" font-size="10" font-weight="500">${dbLbl}</text>`;
    }
    $('#dGrid').innerHTML = dg + '<line x1="0" y1="300" x2="300" y2="0" stroke="#364558" stroke-dasharray="4 4"/>';

    let dDrag = false;
    const updDuckThrFromPtr = e => {
      const r = dSvg.getBoundingClientRect();
      if (r.width < 10) return;
      const t = clamp((e.clientX - r.left) / r.width, 0, 1);
      const thr = Math.round((-72 + t * 90) * 2) / 2;
      const obj = cur();
      if (!obj.ducker && NG.mkDucker) obj.ducker = NG.mkDucker();
      obj.ducker.thr = clamp(thr, -72, 18);
      syncQuDuckerGang(obj);
      const tgt = getSelTarget();
      if (NG.MixerBridge) NG.MixerBridge.syncControlPath(tgt.idx, 'ducker.thr', obj.ducker.thr, tgt.kind);
      NG.renderAll();
    };
    dSvg.addEventListener('pointerdown', e => { e.stopPropagation(); dDrag = true; dSvg.setPointerCapture(e.pointerId); updDuckThrFromPtr(e); });
    dSvg.addEventListener('pointermove', e => { if (dDrag) updDuckThrFromPtr(e); });
    const endD = () => { dDrag = false; };
    dSvg.addEventListener('pointerup', endD);
    dSvg.addEventListener('pointercancel', endD);
  }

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
    const tgt = getSelTarget();
    if (NG.MixerBridge) NG.MixerBridge.syncControlPath(tgt.idx, 'comp.thr', cur().comp.thr, tgt.kind);
    NG.renderAll();
  };
  cSvg.addEventListener('pointerdown', e => { e.stopPropagation(); cDrag = true; cSvg.setPointerCapture(e.pointerId); updCompThrFromPtr(e); });
  cSvg.addEventListener('pointermove', e => { if (cDrag) updCompThrFromPtr(e); });
  const endC = () => { cDrag = false; };
  cSvg.addEventListener('pointerup', endC);
  cSvg.addEventListener('pointercancel', endC);
}

function drawGateComp() {
  if (!$('#gLine') || !$('#cLine')) {
    if ($('#gateBig') && $('#compBig')) buildGateComp();
    if (!$('#gLine') || !$('#cLine')) return;
  }
  const c = cur(), g = c.gate, p = c.comp;
  const isQu = S.mixer === 'qu24';
  const isDuck = !isQu && g.mode === 'DUCK';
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
  const rt = $('#gRngT'); rt.setAttribute('x', 8); rt.setAttribute('y', 16); rt.textContent = (isQu ? 'DEPTH -' : (isDuck ? 'DUCK -' : 'RNG -')) + Math.round(g.range) + ' dB';
  $('#gateBig').style.opacity = g.on ? '1' : '0.42';

  const isLim = !isQu && p.mode === 'LIMITER';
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
  if (cit) { cit.setAttribute('x', 8); cit.setAttribute('y', 16); cit.textContent = `${isQu ? 'GAIN' : 'MAKEUP'} +${(p.makeup || 0).toFixed(1)} dB`; }
  $('#compBig').style.opacity = p.on ? '1' : '0.42';
}

function drawDucker() {
  const dSvg = $('#duckBig');
  if (!dSvg) return;
  const c = cur();
  if (!c) return;
  if (!c.ducker && NG.mkDucker) c.ducker = NG.mkDucker();
  const dk = c.ducker;
  const dx = v => clamp((v + 72) / 90 * 300, 0, 300);
  const dy = v => clamp(300 - (v + 72) / 90 * 300, 0, 300);
  const pts = [];
  for (let i = -72; i <= 18; i += 1) pts.push([dx(i), dy(duckerOut(i, dk))]);
  const pathD = mkPath(pts);
  if ($('#dLine')) $('#dLine').setAttribute('d', pathD);
  if ($('#dFill')) $('#dFill').setAttribute('d', pathD + ' L300,300 L0,300 Z');
  const tx = dx(dk.thr), ty = dy(dk.thr);
  if ($('#dThr')) { $('#dThr').setAttribute('cx', tx); $('#dThr').setAttribute('cy', ty); }
  const tg = $('#dThrGuide');
  if (tg) { tg.setAttribute('x1', tx); tg.setAttribute('x2', tx); tg.setAttribute('y1', 0); tg.setAttribute('y2', 300); }
  const tt = $('#dThrT');
  if (tt) { tt.setAttribute('x', clamp(tx + 8, 8, 206)); tt.setAttribute('y', clamp(ty - 10, 16, 275)); tt.textContent = 'THR ' + Math.round(dk.thr) + ' dB'; }
  const dt = $('#dDepT');
  if (dt) { dt.setAttribute('x', 8); dt.setAttribute('y', 16); dt.textContent = 'DEPTH -' + Math.round(dk.depth) + ' dB'; }
  dSvg.style.opacity = dk.on ? '1' : '0.42';
}

let PW = 800, PH = 260, lastPeqW = 0, lastPeqH = 0, selBand = 1, selParam = 'f'; // selBand: 0..(N-1) veya -1 (HPF)
let peqRtaCtx = null, peqRtaGradCanvas = null, peqRtaCw = 0, peqRtaCh = 0;
let curPeqBandCount = 4;
let curPeqHasHpf = true;
const QU_COLS = ['#2ee673', '#c97aff', '#1ec8ff', '#3b82f6', '#ff9f1c', '#ff5c8a'];
const BAND_SHORT_4 = ['B1 · LF', 'B2 · LM', 'B3 · HM', 'B4 · HF'];
const BAND_SHORT_QU4 = ['B1 · LF', 'B2 · LMF', 'B3 · HMF', 'B4 · HF'];
const BAND_SHORT_6 = ['B1 · LF', 'B2 · LM', 'B3 · ML', 'B4 · MH', 'B5 · HM', 'B6 · HF'];
function getHpfMaxFreq() {
  return S.mixer === 'qu24' ? 2000 : 400;
}
function qToQuOct(q) {
  // Gerçek Qu-24 genişlik gösterimi: 1.5 Oct .. 1/9 Oct
  const qv = clamp(Number(q) || 1.4, 0.3, 14);
  const oct = (2 / Math.LN2) * Math.asinh(1 / (2 * qv));
  if (oct >= 1.35) return '1.5 Oct';
  if (oct >= 0.92) return '1.0 Oct';
  if (oct >= 0.65) return '3/4 Oct';
  if (oct >= 0.44) return '1/2 Oct';
  if (oct >= 0.29) return '1/3 Oct';
  if (oct >= 0.19) return '1/4 Oct';
  if (oct >= 0.14) return '1/6 Oct';
  return '1/9 Oct';
}
function getBandShort(idx, count) {
  if (count >= 6) return BAND_SHORT_6[idx] || ('B' + (idx + 1));
  if (S.mixer === 'qu24') return BAND_SHORT_QU4[idx] || ('B' + (idx + 1));
  return BAND_SHORT_4[idx] || ('B' + (idx + 1));
}
function getBandAllowedShapes(idx, count) {
  if (S.mixer === 'qu24') {
    if (idx === 0) return ['lshelf', 'bell'];
    if (idx === count - 1) return ['bell', 'hshelf'];
    return ['bell'];
  }
  if (idx === 0) return ['lcut', 'lshelf', 'bell', 'veq'];
  if (idx === count - 1) return ['bell', 'veq', 'hshelf', 'hcut'];
  return ['bell', 'veq'];
}
const px = f => toT(f, 20, 20000, true) * PW;
const GH = () => (PH / 2 - 18) / 15;
const py = g => PH / 2 - clamp(g, -15, 15) * GH();

function bandGainAt(b, f) {
  if (!b || !b.on) return 0;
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
  if (c && c.eq && Array.isArray(c.eq.bands)) {
    c.eq.bands.forEach(b => { g += bandGainAt(b, f); });
  }
  return g;
}

const PEQ_SHAPE_META = {
  lcut:   { lbl: 'LCut', svg: '<path d="M3 13 L9 3 H22" fill="none" stroke="currentColor" stroke-width="2"/>' },
  lshelf: { lbl: 'LShv', svg: '<path d="M2 11 H8 C11 11, 13 3, 16 3 H22" fill="none" stroke="currentColor" stroke-width="2"/>' },
  bell:   { lbl: 'PEQ',  svg: '<path d="M2 10 H6 C9 10, 10 2, 12 2 C14 2, 15 10, 18 10 H22" fill="none" stroke="currentColor" stroke-width="2"/>' },
  veq:    { lbl: 'VEQ',  svg: '<path d="M2 10 H7 C10 10, 11 2, 12 2 C13 2, 14 10, 17 10 H22" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2 1"/>' },
  hshelf: { lbl: 'HShv', svg: '<path d="M2 3 H8 C11 3, 13 11, 16 11 H22" fill="none" stroke="currentColor" stroke-width="2"/>' },
  hcut:   { lbl: 'HCut', svg: '<path d="M2 3 H15 L21 13" fill="none" stroke="currentColor" stroke-width="2"/>' }
};
let curPeqCardsMixer = '';
let curPeqJumpKey = '';

function isPeqExpanded() {
  const c = $('#center');
  return !!(c && c.classList.contains('peq-expanded') && !app.classList.contains('is-phone'));
}

function setPeqExpanded(on) {
  const c = $('#center');
  if (!c) return;
  const want = !!on && !app.classList.contains('is-phone') && S.view === 'peq' && quEqSubMode !== 'geq';
  const was = c.classList.contains('peq-expanded');
  if (was !== want) {
    c.classList.toggle('peq-expanded', want);
  }
  const btn = $('#peqExpandBtn');
  if (btn) {
    btn.textContent = want ? '▴ FADERLAR' : '▾ TÜM BANTLAR';
    btn.title = want ? 'Normal 50/50 fader düzenine dön' : 'Tüm bant kartlarını geniş ekranda aç';
  }
  updatePeqJumpBar();
  if (was !== want) {
    requestAnimationFrame(() => layoutPeq(true));
  }
}

let curVisibleFaders = 10;

NG.applyVisibleFaders = function(count) {
  const raw = count != null ? Number(count) : Number(S.settings?.system?.visibleFaders);
  const valid = (raw === 8 || raw === 10 || raw === 12) ? raw : 10;
  curVisibleFaders = valid;
  if (app) app.style.setProperty('--strip-count', String(valid));
  if (S.settings && S.settings.system) S.settings.system.visibleFaders = valid;
  curPeqJumpKey = '';
  updatePeqJumpBar();
  return valid;
};

function updatePeqJumpBar() {
  const bar = $('#peqJumpBar');
  const btns = $('#peqJumpBtns');
  if (!bar || !btns) return;
  const show = isPeqExpanded() && S.ch.length > 17 && S.layer === 'inputs';
  bar.classList.toggle('show', show);
  if (!show) return;

  const isX32 = S.mixer === 'x32' || S.ch.length >= 36;
  const step = (curVisibleFaders === 8 || curVisibleFaders === 10 || curVisibleFaders === 12) ? curVisibleFaders : 10;
  const key = `${S.mixer}:${S.ch.length}:${step}`;
  if (curPeqJumpKey !== key || !btns.children.length) {
    curPeqJumpKey = key;
    const monoCount = isX32 ? Math.min(32, S.ch.length) : Math.min(24, S.ch.length);
    const blocks = [];
    for (let s = 0; s < monoCount; s += step) {
      const e = Math.min(monoCount, s + step);
      blocks.push({ lbl: `${s + 1}–${e}`, idx: s });
    }
    if (S.ch.length > monoCount) {
      blocks.push({ lbl: isX32 ? 'AUX' : 'ST 1–3', idx: monoCount });
    }
    btns.innerHTML = '';
    blocks.forEach((blk, bi) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'peq-jump-btn' + (bi === 0 ? ' on' : '');
      b.dataset.jidx = blk.idx;
      b.textContent = blk.lbl;
      b.onclick = () => {
        const strips = $('#strips');
        if (!strips) return;
        const targetEl = strips.querySelector(`.strip[data-i="${blk.idx}"]`) || strips.children[blk.idx];
        const left = targetEl ? Math.max(0, targetEl.offsetLeft) : 0;
        strips.scrollTo({ left, behavior: 'smooth' });
        $$('.peq-jump-btn', btns).forEach(x => x.classList.toggle('on', x === b));
      };
      btns.appendChild(b);
    });
  }
}

function applyPeqBandParam(bandIdx, param, tNorm, flush = false) {
  const tgt = getSelTarget();
  const t = clamp(tNorm, 0, 1);
  if (bandIdx < 0) {
    if (param !== 'f' || !curPeqHasHpf) return;
    const f = Math.round(fromT(t, 20, getHpfMaxFreq(), true));
    cur().lcFreq = f;
    cur().lc = true;
    if (NG.MixerBridge && tgt.kind === 'ch') {
      NG.MixerBridge.setHpfOn(tgt.idx, true);
      NG.MixerBridge.setHpfFreq(tgt.idx, f);
    }
    mirrorHpfToPartner(tgt, true, f);
    updateQuMatrix(); drawPeq();
    return;
  }
  const b = cur().eq.bands[bandIdx];
  if (!b) return;
  selBand = bandIdx;
  selParam = param;
  b.on = true;
  const patch = {};
  if (param === 'f') {
    b.f = Math.round(fromT(t, 20, 20000, true));
    patch.f = b.f;
  } else if (param === 'q') {
    b.q = Math.round(fromT(t, 0.3, 10, true) * 10) / 10;
    patch.q = b.q;
    if (S.mixer === 'qu24' && (bandIdx === 0 || bandIdx === cur().eq.bands.length - 1)) {
      if (b.q <= 0.42) { b.shape = bandIdx === 0 ? 'lshelf' : 'hshelf'; patch.shape = b.shape; }
      else if (b.shape === 'lshelf' || b.shape === 'hshelf') { b.shape = 'bell'; patch.shape = b.shape; }
    }
  } else {
    b.g = Math.round((-15 + t * 30) * 10) / 10;
    patch.g = b.g;
  }
  if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, bandIdx, patch, flush, tgt.kind);
  mirrorEqBandToPartner(tgt, bandIdx, patch, flush);
  updateQuMatrix(); drawPeq();
}

function bindPeqDragControl(el, getBandIdx, param) {
  if (!el) return;
  let dragging = false;
  let ptrId = null;
  const applyEv = (e, flush) => {
    const r = el.getBoundingClientRect();
    if (r.width < 4) return;
    const t = clamp((e.clientX - r.left) / r.width, 0, 1);
    applyPeqBandParam(getBandIdx(), param, t, flush);
  };
  el.addEventListener('pointerdown', e => {
    dragging = true;
    ptrId = e.pointerId;
    el.classList.add('dragging');
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    applyEv(e, false);
  });
  el.addEventListener('pointermove', e => {
    if (!dragging || e.pointerId !== ptrId) return;
    applyEv(e, false);
  });
  const onEnd = e => {
    if (!dragging || (e && e.pointerId !== ptrId)) return;
    dragging = false;
    ptrId = null;
    el.classList.remove('dragging');
    const bIdx = getBandIdx();
    const tgt = getSelTarget();
    if (bIdx >= 0 && cur().eq.bands[bIdx] && NG.MixerBridge) {
      const b = cur().eq.bands[bIdx];
      NG.MixerBridge.setEqBand(tgt.idx, bIdx, { [param]: b[param] }, true, tgt.kind);
      mirrorEqBandToPartner(tgt, bIdx, { [param]: b[param] }, true);
    }
    NG.renderAll({ skipStrips: true, skipMaster: true });
  };
  el.addEventListener('pointerup', onEnd);
  el.addEventListener('pointercancel', onEnd);
  el.addEventListener('dblclick', e => {
    e.stopPropagation();
    const bIdx = getBandIdx();
    const tgt = getSelTarget();
    if (bIdx < 0) {
      if (param === 'f' && curPeqHasHpf) {
        cur().lcFreq = 100;
        if (NG.MixerBridge && tgt.kind === 'ch') NG.MixerBridge.setHpfFreq(tgt.idx, 100);
        mirrorHpfToPartner(tgt, undefined, 100);
      }
    } else if (cur().eq.bands[bIdx]) {
      const b = cur().eq.bands[bIdx];
      if (param === 'g') {
        b.g = 0;
        if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, bIdx, { g: 0 }, true, tgt.kind);
        mirrorEqBandToPartner(tgt, bIdx, { g: 0 }, true);
      } else if (param === 'q') {
        b.q = 1.5;
        if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, bIdx, { q: 1.5 }, true, tgt.kind);
        mirrorEqBandToPartner(tgt, bIdx, { q: 1.5 }, true);
      }
    }
    updateQuMatrix(); drawPeq();
  });
}

function buildPeqAllBandCards(n) {
  const wrap = $('#peqAllBands');
  if (!wrap) return;
  curPeqCardsMixer = S.mixer;
  wrap.classList.toggle('b6', n === 6);
  wrap.innerHTML = '';

  for (let b = 0; b < n; b++) {
    const col = QU_COLS[b];
    const allowed = getBandAllowedShapes(b, n);
    const card = document.createElement('div');
    card.className = 'peq-bcard';
    card.dataset.bc = b;
    card.style.setProperty('--bc', col);

    const shpHtml = allowed.map(s => {
      const m = PEQ_SHAPE_META[s] || PEQ_SHAPE_META.bell;
      return `<button type="button" class="peq-bc-shp" data-shape="${s}" title="${m.lbl}"><svg viewBox="0 0 24 14">${m.svg}</svg><span>${m.lbl}</span></button>`;
    }).join('');

    card.innerHTML = `
      <div class="peq-bc-hd">
        <div class="peq-bc-title"><i class="peq-bc-dot"></i><span class="peq-bc-name">${getBandShort(b, n)}</span></div>
        <button type="button" class="peq-bc-zero" title="0 dB">0 dB</button>
      </div>
      <div class="peq-bc-shapes">${shpHtml}</div>
      <div class="peq-bc-ctls">
        <div class="peq-bc-ctl" data-bp="f"><div class="peq-bc-row"><span>FRQ</span><b class="v-f">1 kHz</b></div><div class="peq-bc-bar"><span class="peq-bc-rail"><i class="f-f"></i></span><b class="peq-thumb t-f"></b></div></div>
        <div class="peq-bc-ctl" data-bp="q"><div class="peq-bc-row"><span>Q</span><b class="v-q">1.4</b></div><div class="peq-bc-bar"><span class="peq-bc-rail"><i class="f-q"></i></span><b class="peq-thumb t-q"></b></div></div>
        <div class="peq-bc-ctl" data-bp="g"><div class="peq-bc-row"><span>dB</span><b class="v-g">0.0 dB</b></div><div class="peq-bc-bar bi"><span class="peq-bc-rail"><s class="peq-dc-mid"></s><i class="f-g"></i></span><b class="peq-thumb t-g"></b></div></div>
      </div>`;
    wrap.appendChild(card);

    $('.peq-bc-hd', card).onclick = e => {
      if (e.target.closest('.peq-bc-zero')) return;
      selBand = b;
      if (cur().eq.bands[b]) cur().eq.bands[b].on = true;
      updateQuMatrix(); drawPeq();
    };
    $('.peq-bc-zero', card).onclick = e => {
      e.stopPropagation();
      const band = cur().eq.bands[b];
      if (!band) return;
      selBand = b;
      band.g = 0;
      const tgt = getSelTarget();
      if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, b, { g: 0 }, true, tgt.kind);
      mirrorEqBandToPartner(tgt, b, { g: 0 }, true);
      updateQuMatrix(); drawPeq();
    };
    $$('.peq-bc-shp', card).forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const band = cur().eq.bands[b];
        if (!band) return;
        selBand = b;
        band.shape = btn.dataset.shape || 'bell';
        band.on = true;
        const tgt = getSelTarget();
        if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, b, { shape: band.shape }, true, tgt.kind);
        mirrorEqBandToPartner(tgt, b, { shape: band.shape }, true);
        updateQuMatrix(); drawPeq();
      };
    });
    bindPeqDragControl($('[data-bp="f"]', card), () => b, 'f');
    bindPeqDragControl($('[data-bp="q"]', card), () => b, 'q');
    bindPeqDragControl($('[data-bp="g"]', card), () => b, 'g');
  }
}

function ensurePeqBandCount(count, hasHpf = true) {
  const n = (count >= 6) ? 6 : 4;
  curPeqBandCount = n;
  curPeqHasHpf = !!hasHpf;
  if (selBand >= n) selBand = n - 1;
  if (!curPeqHasHpf && selBand < 0) selBand = 0;

  const mx = $('#quMatrix');
  if (mx) {
    mx.classList.toggle('b6', n === 6);
    mx.innerHTML = '';
    const hpHdr = document.createElement('button');
    hpHdr.className = 'peq-mh';
    hpHdr.dataset.bh = '-1';
    hpHdr.style.setProperty('--bc', '#7ab8d9');
    hpHdr.textContent = curPeqHasHpf ? 'HP' : 'EQ';
    hpHdr.disabled = !curPeqHasHpf;
    hpHdr.title = curPeqHasHpf ? 'HPF Frekansı seç' : '6-Band Output PEQ';
    hpHdr.onclick = () => { if (!curPeqHasHpf) return; selBand = -1; selParam = 'f'; updateQuMatrix(); drawPeq(); };
    mx.appendChild(hpHdr);

    for (let b = 0; b < n; b++) {
      const h = document.createElement('button');
      h.className = 'peq-mh';
      h.dataset.bh = b;
      h.style.setProperty('--bc', QU_COLS[b]);
      h.textContent = getBandShort(b, n);
      h.onclick = () => { selBand = b; if (cur().eq.bands[b]) cur().eq.bands[b].on = true; updateQuMatrix(); drawPeq(); };
      mx.appendChild(h);
    }

    const rowDefs = [['f', 'FRQ'], ['q', 'Q'], ['g', 'dB']];
    rowDefs.forEach(([p, rLbl]) => {
      const rl = document.createElement('div');
      rl.className = 'peq-rlbl';
      rl.textContent = rLbl;
      mx.appendChild(rl);
      for (let b = 0; b < n; b++) {
        const cell = document.createElement('button');
        cell.className = 'qu-cell'; cell.dataset.b = b; cell.dataset.p = p;
        cell.style.setProperty('--bc', QU_COLS[b]);
        cell.onclick = () => { selBand = b; selParam = p; if (cur().eq.bands[b]) cur().eq.bands[b].on = true; updateQuMatrix(); drawPeq(); };
        mx.appendChild(cell);
      }
    });
  }

  buildPeqAllBandCards(n);

  const bfg = $('#bandFillsG');
  const bsg = $('#bandStrokesG');
  const ng = $('#nodesG');
  if (bfg && bsg && ng) {
    bfg.innerHTML = '';
    bsg.innerHTML = '';
    ng.innerHTML = '';
    for (let k = 0; k < n; k++) {
      const p = document.createElementNS(NS, 'path'); p.id = 'bFill' + k; p.setAttribute('fill', QU_COLS[k]); bfg.appendChild(p);
      const s = document.createElementNS(NS, 'path'); s.id = 'bStroke' + k; s.setAttribute('fill', 'none'); s.setAttribute('stroke', QU_COLS[k]); s.setAttribute('vector-effect', 'non-scaling-stroke'); bsg.appendChild(s);
    }
    const hpG = document.createElementNS(NS, 'g');
    hpG.classList.add('node-grp'); hpG.dataset.n = '-1'; hpG.style.setProperty('--nc', '#7ab8d9'); hpG.style.cursor = 'ew-resize';
    hpG.innerHTML = `<circle r="22" fill="transparent"/><circle class="halo" r="14" fill="#7ab8d9" fill-opacity="0.16"/><circle class="ring" r="9.5" fill="rgba(8,14,22,0.88)" stroke="#7ab8d9" stroke-width="2.2"/><text y="3.2" text-anchor="middle" fill="#7ab8d9" font-size="8.5" font-weight="500" pointer-events="none">HP</text>`;
    ng.appendChild(hpG);
    for (let k = 0; k < n; k++) {
      const g = document.createElementNS(NS, 'g');
      g.classList.add('node-grp'); g.dataset.n = k; g.style.setProperty('--nc', QU_COLS[k]); g.style.cursor = 'grab';
      g.innerHTML = `<circle r="24" fill="transparent"/><circle class="halo" r="15" fill="${QU_COLS[k]}" fill-opacity="0.16"/><circle class="ring" r="9.5" fill="rgba(8,14,22,0.85)" stroke="${QU_COLS[k]}" stroke-width="2.6"/><text y="3.5" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="500" pointer-events="none">${k + 1}</text>`;
      ng.appendChild(g);
    }
  }
  const hpBtn = $('#peqHpfBtn');
  if (hpBtn) hpBtn.style.display = curPeqHasHpf ? '' : 'none';
}

const PEQ_RTA_BANDS = 64;
const peqRtaCur = new Float32Array(PEQ_RTA_BANDS);
const peqRtaSeed = Array.from({ length: PEQ_RTA_BANDS }, (_, i) => ((i * 2654435761) >>> 0) % 1000 / 1000);

/* ---- Allen & Heath Qu-24 Çıkış İçi Gömülü 28-Bant GEQ + Dikey RTA ---- */
let quEqSubMode = 'peq'; // 'peq' | 'geq'
let quGeqSelBand = 15;   // 1 kHz
let quGeqBuilt = false;
const quGeqRtaCur = new Float32Array(28);
const quGeqRtaPk = new Float32Array(28);
const quGeqRtaSeed = Array.from({ length: 28 }, (_, i) => ((i * 2654435761) >>> 0) % 1000 / 1000);

function isQu24OutputTarget() {
  const t = getSelTarget();
  return S.mixer === 'qu24' && (t.kind === 'main' || t.kind === 'bus');
}

function wireQuGeq28Once() {
  if (quGeqBuilt) return;
  const bandsEl = $('#quGeq28Bands');
  const modeBar = $('#quEqModeBar');
  if (!bandsEl || !modeBar) return;
  quGeqBuilt = true;

  const freqs = NG.QU24_GEQ_FREQS || Array.from({ length: 28 }, (_, i) => String(i + 1));
  bandsEl.innerHTML = freqs.map((f, i) => `
    <div class="qu-gb" data-qg="${i}">
      <div class="qu-gb-track">
        <div class="qu-gb-rail"></div>
        <div class="qu-gb-fill"></div>
        <div class="qu-gb-thumb"></div>
      </div>
      <span class="qu-gb-lbl">${f}</span>
    </div>`).join('');

  $$('[data-queq]', modeBar).forEach(b => b.onclick = () => {
    quEqSubMode = b.dataset.queq === 'geq' ? 'geq' : 'peq';
    if (quEqSubMode === 'geq') setPeqExpanded(false);
    renderQuGeq28();
  });

  const inBtn = $('#quGeqInBtn');
  if (inBtn) inBtn.onclick = () => {
    const obj = cur();
    const g28 = NG.ensureGeq28 ? NG.ensureGeq28(obj) : null;
    if (!g28) return;
    g28.on = !g28.on;
    const tgt = getSelTarget();
    if (NG.MixerBridge && NG.MixerBridge.setQuOutGeqOn) NG.MixerBridge.setQuOutGeqOn(tgt.kind, tgt.idx, g28.on);
    renderQuGeq28();
  };

  const rtaBtn = $('#quGeqRtaBtn');
  if (rtaBtn) rtaBtn.onclick = () => {
    const obj = cur();
    const g28 = NG.ensureGeq28 ? NG.ensureGeq28(obj) : null;
    if (!g28) return;
    g28.rta = !g28.rta;
    renderQuGeq28();
  };

  const flatBtn = $('#quGeqFlatBtn');
  if (flatBtn) flatBtn.onclick = () => {
    const obj = cur();
    const g28 = NG.ensureGeq28 ? NG.ensureGeq28(obj) : null;
    if (!g28) return;
    const tgt = getSelTarget();
    for (let i = 0; i < 28; i++) {
      g28.bands[i] = 0;
      if (NG.MixerBridge && NG.MixerBridge.setQuOutGeqBand) NG.MixerBridge.setQuOutGeqBand(tgt.kind, tgt.idx, i, 0);
    }
    renderQuGeq28();
  };

  // Parmakla 28 bant boyunca akıcı çizim (draw-with-finger) + çift tıkla 0 dB
  let drawing = false;
  const applyAtPoint = (clientX, clientY) => {
    const obj = cur();
    const g28 = NG.ensureGeq28 ? NG.ensureGeq28(obj) : null;
    if (!g28) return;
    const rectAll = bandsEl.getBoundingClientRect();
    if (!rectAll.width) return;
    const bi = clamp(Math.floor(((clientX - rectAll.left) / rectAll.width) * 28), 0, 27);
    const bandEl = bandsEl.children[bi];
    const trEl = bandEl && bandEl.querySelector('.qu-gb-track');
    if (!trEl) return;
    const tr = trEl.getBoundingClientRect();
    const t01 = clamp(1 - (clientY - tr.top) / tr.height, 0, 1);
    const db = Math.round((t01 * 24 - 12) * 2) / 2; // ±12 dB, 0.5 dB adım
    g28.bands[bi] = db;
    quGeqSelBand = bi;
    const tgt = getSelTarget();
    if (NG.MixerBridge && NG.MixerBridge.setQuOutGeqBand) NG.MixerBridge.setQuOutGeqBand(tgt.kind, tgt.idx, bi, db);
    renderQuGeq28();
  };

  bandsEl.addEventListener('pointerdown', e => {
    drawing = true;
    bandsEl.setPointerCapture(e.pointerId);
    applyAtPoint(e.clientX, e.clientY);
  });
  bandsEl.addEventListener('pointermove', e => {
    if (!drawing) return;
    applyAtPoint(e.clientX, e.clientY);
  });
  bandsEl.addEventListener('pointerup', () => { drawing = false; });
  bandsEl.addEventListener('pointercancel', () => { drawing = false; });
  bandsEl.addEventListener('dblclick', e => {
    const bEl = e.target.closest('.qu-gb');
    if (!bEl) return;
    const bi = +bEl.dataset.qg;
    const g28 = NG.ensureGeq28 ? NG.ensureGeq28(cur()) : null;
    if (!g28) return;
    g28.bands[bi] = 0;
    quGeqSelBand = bi;
    const tgt = getSelTarget();
    if (NG.MixerBridge && NG.MixerBridge.setQuOutGeqBand) NG.MixerBridge.setQuOutGeqBand(tgt.kind, tgt.idx, bi, 0);
    renderQuGeq28();
  });
}

function renderQuGeq28() {
  const modeBar = $('#quEqModeBar');
  const peqWrap = $('#quPeqWrap');
  const geqWrap = $('#quGeq28Wrap');
  const toolsEl = $('#quGeqTools');
  if (!modeBar || !peqWrap || !geqWrap) return;

  const showSwitch = isQu24OutputTarget();
  modeBar.classList.toggle('hidden', !showSwitch);

  if (!showSwitch) {
    peqWrap.classList.remove('hidden');
    geqWrap.classList.add('hidden');
    if (toolsEl) toolsEl.classList.add('hidden');
    return;
  }

  wireQuGeq28Once();
  const isGeq = quEqSubMode === 'geq';
  $$('[data-queq]', modeBar).forEach(b => b.classList.toggle('on', b.dataset.queq === quEqSubMode));
  peqWrap.classList.toggle('hidden', isGeq);
  geqWrap.classList.toggle('hidden', !isGeq);
  if (toolsEl) toolsEl.classList.toggle('hidden', !isGeq);
  if (S.view === 'peq' && $('#ovTitle')) {
    $('#ovTitle').textContent = isGeq ? '28-BAND GRAPHIC EQUALIZER & RTA' : '4-BAND PARAMETRIC EQUALIZER & RTA';
  }
  if (!isGeq) return;

  const g28 = NG.ensureGeq28 ? NG.ensureGeq28(cur()) : null;
  if (!g28) return;

  const inBtn = $('#quGeqInBtn');
  if (inBtn) {
    inBtn.textContent = g28.on ? '● GEQ IN' : '○ BYPASS';
    inBtn.classList.toggle('on-gr', !!g28.on);
    inBtn.classList.toggle('on-rd', !g28.on);
  }
  const rtaBtn = $('#quGeqRtaBtn');
  if (rtaBtn) rtaBtn.classList.toggle('on-cy', g28.rta !== false);

  const freqs = NG.QU24_GEQ_FREQS || [];
  const selDb = g28.bands[quGeqSelBand] || 0;
  const readEl = $('#quGeqRead');
  if (readEl) {
    readEl.textContent = `${NG.getTargetCode(getSelTarget())} · ${freqs[quGeqSelBand] || ''} Hz: ${selDb > 0 ? '+' : ''}${selDb.toFixed(1)} dB`;
  }

  const bandsEl = $('#quGeq28Bands');
  if (!bandsEl) return;
  for (let i = 0; i < 28; i++) {
    const col = bandsEl.children[i];
    if (!col) continue;
    const db = clamp(g28.bands[i] || 0, -12, 12);
    const pctFromTop = ((12 - db) / 24) * 100;
    const thumb = col.querySelector('.qu-gb-thumb');
    const fill = col.querySelector('.qu-gb-fill');
    col.classList.toggle('sel', i === quGeqSelBand);
    if (thumb) thumb.style.top = pctFromTop.toFixed(1) + '%';
    if (fill) {
      const h = (Math.abs(db) / 24) * 100;
      fill.classList.toggle('neg', db < 0);
      fill.style.top = (db >= 0 ? pctFromTop : 50).toFixed(1) + '%';
      fill.style.height = h.toFixed(1) + '%';
    }
  }
}

let _quGeqCv = null, _quGeqGrad = null, _quGeqGradKey = '';
function drawQuGeq28Rta(t) {
  if (!_quGeqCv || !_quGeqCv.isConnected) _quGeqCv = $('#quGeqRtaCanvas');
  const cv = _quGeqCv;
  if (!cv) return;
  const W = cv.clientWidth, H = cv.clientHeight;
  if (W < 10 || H < 10) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(W * dpr);
  const ph = Math.round(H * dpr);
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; _quGeqGradKey = ''; }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const g28 = NG.ensureGeq28 ? NG.ensureGeq28(cur()) : null;
  if (!g28 || g28.rta === false || !g28.on) return;

  const bw = (W - 12) / 28;
  const bottomY = H - 18;
  const maxH = Math.max(24, H - 28);
  const gKey = `${bottomY}:${maxH}`;
  if (!_quGeqGrad || _quGeqGradKey !== gKey) {
    _quGeqGrad = ctx.createLinearGradient(0, bottomY, 0, bottomY - maxH);
    _quGeqGrad.addColorStop(0.00, 'rgba(30, 200, 255, 0.28)');
    _quGeqGrad.addColorStop(0.55, 'rgba(46, 230, 115, 0.30)');
    _quGeqGrad.addColorStop(0.76, 'rgba(255, 208, 38, 0.34)');
    _quGeqGrad.addColorStop(0.90, 'rgba(255, 159, 28, 0.38)');
    _quGeqGrad.addColorStop(1.00, 'rgba(255, 59, 71, 0.44)');
    _quGeqGradKey = gKey;
  }
  const grad = _quGeqGrad;

  // Gerçek Qu-24 31-bant canlı RTA (7f 24 -> rta31[2..29] = 31.5 Hz..16 kHz birebir!) veya DEMO
  const br = NG.MixerBridge;
  const lm = (br && br.mode === 'udp' && br.connected && br.meters && br.meters.live) ? br.meters : null;
  const hasRealRta31 = !!(lm && lm.rta31);
  const isDemo = !hasRealRta31 && typeof NG.isDemoActive === 'function' && NG.isDemoActive();
  const kickPulse = isDemo ? Math.pow(Math.max(0, Math.sin(t * 6.4)), 6) * 0.36 : 0;
  const vocalPulse = isDemo ? (0.5 + 0.5 * Math.sin(t * 3.1) * Math.cos(t * 1.9)) * 0.25 : 0;
  const hatPulse = isDemo ? Math.pow(Math.max(0, Math.sin(t * 12.8 + 0.7)), 8) * 0.22 : 0;

  for (let i = 0; i < 28; i++) {
    let tgt = 0;
    if (hasRealRta31) {
      tgt = clamp((lm.rta31[i + 2] + 75) / 70, 0.02, 0.96);
    } else if (isDemo) {
      const u = i / 27;
      const sd = quGeqRtaSeed[i];
      const lowB = Math.exp(-Math.pow((u - 0.14) / 0.14, 2)) * (0.30 + kickPulse);
      const midB = Math.exp(-Math.pow((u - 0.45) / 0.22, 2)) * (0.28 + vocalPulse);
      const hiB  = Math.exp(-Math.pow((u - 0.80) / 0.16, 2)) * (0.14 + hatPulse);
      const jit  = (Math.sin(t * (7.2 + sd * 5.8) + sd * 17.1) * 0.5 + 0.5) * 0.13;
      const eqBias = (g28.bands[i] || 0) / 36;
      tgt = clamp(0.06 + lowB + midB + hiB + jit + eqBias, 0.04, 0.92);
    }

    const prev = quGeqRtaCur[i] || 0;
    const v = tgt > prev ? (prev + (tgt - prev) * 0.46) : (prev + (tgt - prev) * 0.14);
    quGeqRtaCur[i] = v;

    if (v >= quGeqRtaPk[i]) quGeqRtaPk[i] = v;
    else quGeqRtaPk[i] = Math.max(v, quGeqRtaPk[i] - 0.008);

    const bh = v * maxH;
    const x = 6 + i * bw + 2;
    const w = Math.max(2, bw - 4);
    ctx.fillStyle = grad;
    ctx.fillRect(x, bottomY - bh, w, bh);

    const py = bottomY - quGeqRtaPk[i] * maxH;
    ctx.fillStyle = quGeqRtaPk[i] >= 0.78 ? 'rgba(255, 84, 96, 0.72)' : 'rgba(130, 232, 255, 0.55)';
    ctx.fillRect(x, py - 1.5, w, 1.5);
  }
}

function buildPeq() {
  const svg = $('#peqSvg');
  if (!svg) return;
  svg.innerHTML = `<g id="gridG"></g><path id="hpfAreaP" fill="rgba(122,184,217,0.14)"/><path id="hpfLineP" fill="none" stroke="#7ab8d9" stroke-width="1.8" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/><g id="bandFillsG"></g><g id="bandStrokesG"></g><path id="eqLineP" fill="none" stroke="#eaff38" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><g id="freqLblG" pointer-events="none"></g><g id="nodesG"></g>`;
  ensurePeqBandCount(4, true);

  $$('#peqShapes .qu-shp, #peqSingleShapes .qu-shp').forEach(btn => {
    btn.onclick = () => {
      if (selBand < 0) selBand = 0;
      const b = cur().eq.bands[selBand];
      if (!b) return;
      const map = { lcut: 'lcut', lshelf: 'lshelf', bell: 'bell', veq: 'veq', hshelf: 'hshelf', hcut: 'hcut' };
      b.shape = map[btn.dataset.shape] || 'bell'; b.on = true;
      const tgt = getSelTarget();
      if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, selBand, { shape: b.shape }, true, tgt.kind);
      mirrorEqBandToPartner(tgt, selBand, { shape: b.shape }, true);
      updateQuMatrix(); drawPeq();
    };
  });

  const selBadge = $('#peqSelBadge');
  if (selBadge) {
    selBadge.onclick = () => {
      const bands = (cur() && cur().eq && Array.isArray(cur().eq.bands)) ? cur().eq.bands : [];
      const n = bands.length || 4;
      if (selBand < 0) selBand = 0;
      else if (selBand < n - 1) selBand += 1;
      else selBand = curPeqHasHpf ? -1 : 0;
      if (selBand >= 0 && bands[selBand]) bands[selBand].on = true;
      updateQuMatrix(); drawPeq();
    };
  }

  const singleZero = $('#peqSingleZero');
  if (singleZero) {
    singleZero.onclick = () => {
      const tgt = getSelTarget();
      if (selBand < 0 && curPeqHasHpf) {
        cur().lcFreq = 100;
        if (NG.MixerBridge && tgt.kind === 'ch') NG.MixerBridge.setHpfFreq(tgt.idx, 100);
        mirrorHpfToPartner(tgt, undefined, 100);
      } else {
        const b = cur().eq.bands[selBand];
        if (!b) return;
        b.g = 0;
        if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, selBand, { g: 0 }, true, tgt.kind);
        mirrorEqBandToPartner(tgt, selBand, { g: 0 }, true);
      }
      updateQuMatrix(); NG.renderAll({ skipStrips: true, skipMaster: true });
    };
  }

  bindPeqDragControl($('#peqSingleFreq'), () => selBand, 'f');
  bindPeqDragControl($('#peqSingleQ'), () => selBand, 'q');
  bindPeqDragControl($('#peqSingleGain'), () => selBand, 'g');

  const expBtn = $('#peqExpandBtn');
  if (expBtn) expBtn.onclick = () => setPeqExpanded(!isPeqExpanded());
  const jumpClose = $('#peqJumpClose');
  if (jumpClose) jumpClose.onclick = () => setPeqExpanded(false);

  const zeroBtn = $('#peqBandZero');
  if (zeroBtn) {
    zeroBtn.onclick = () => {
      const tgt = getSelTarget();
      if (selBand < 0) {
        cur().lcFreq = 100;
        if (NG.MixerBridge && tgt.kind === 'ch') NG.MixerBridge.setHpfFreq(tgt.idx, 100);
        mirrorHpfToPartner(tgt, undefined, 100);
      } else {
        const b = cur().eq.bands[selBand];
        if (!b) return;
        if (selParam === 'q') {
          b.q = 1.5;
          if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, selBand, { q: 1.5 }, true, tgt.kind);
          mirrorEqBandToPartner(tgt, selBand, { q: 1.5 }, true);
        } else {
          b.g = 0;
          if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, selBand, { g: 0 }, true, tgt.kind);
          mirrorEqBandToPartner(tgt, selBand, { g: 0 }, true);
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
      const tgt = getSelTarget();
      if (selBand < 0) {
        const f = Math.round(fromT(t, 20, getHpfMaxFreq(), true));
        cur().lcFreq = f;
        cur().lc = true;
        if (NG.MixerBridge && tgt.kind === 'ch') { NG.MixerBridge.setHpfOn(tgt.idx, true); NG.MixerBridge.setHpfFreq(tgt.idx, f); }
        mirrorHpfToPartner(tgt, true, f);
        updateQuMatrix(); drawPeq();
        return;
      }
      const b = cur().eq.bands[selBand];
      if (!b) return;
      const patch = {};
      if (selParam === 'f') { b.f = Math.round(fromT(t, 20, 20000, true)); patch.f = b.f; }
      else if (selParam === 'q') {
        b.q = Math.round(fromT(t, 0.3, 10, true) * 10) / 10;
        patch.q = b.q;
        // Qu-24 gerçek davranışı: LF veya HF genişliği en sona alınınca otomatik SHELF olur
        if (S.mixer === 'qu24' && (selBand === 0 || selBand === cur().eq.bands.length - 1)) {
          if (b.q <= 0.42) { b.shape = selBand === 0 ? 'lshelf' : 'hshelf'; patch.shape = b.shape; }
          else if (b.shape === 'lshelf' || b.shape === 'hshelf') { b.shape = 'bell'; patch.shape = b.shape; }
        }
      }
      else { b.g = Math.round((-15 + t * 30) * 10) / 10; patch.g = b.g; }
      if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, selBand, patch, false, tgt.kind);
      mirrorEqBandToPartner(tgt, selBand, patch, false);
      updateQuMatrix(); drawPeq();
    };
    sl.addEventListener('pointerdown', e => { sDrag = true; sl.setPointerCapture(e.pointerId); applySl(e); });
    sl.addEventListener('pointermove', e => { if (sDrag) applySl(e); });
    const sEnd = () => { if (sDrag) { sDrag = false; NG.renderAll(); } };
    sl.addEventListener('pointerup', sEnd); sl.addEventListener('pointercancel', sEnd);
  }

  let drag = null;
  let dragPtrId = null;
  const activePtrs = new Map();
  let pinchState = null;

  svg.style.touchAction = 'none';

  const pickNearestBandForMidX = (clientX) => {
    const bands = (cur() && cur().eq && Array.isArray(cur().eq.bands)) ? cur().eq.bands : [];
    if (!bands.length) return -1;
    const r = svg.getBoundingClientRect();
    const mx = clamp((clientX - r.left) / r.width, 0, 1) * PW;
    let best = 0, bestD = Infinity;
    bands.forEach((b, k) => {
      const d = Math.abs(px(b.f) - mx);
      if (d < bestD) { bestD = d; best = k; }
    });
    return best;
  };

  svg.addEventListener('pointerdown', e => {
    activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { svg.setPointerCapture(e.pointerId); } catch (_) {}

    // 2 parmak algılandı -> Pinch ile Q (bant genişliği) ayarı başlat!
    if (activePtrs.size === 2) {
      const pts = Array.from(activePtrs.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const bands = (cur() && cur().eq && Array.isArray(cur().eq.bands)) ? cur().eq.bands : [];
      let bIdx = (drag !== null && drag >= 0) ? drag : (selBand >= 0 ? selBand : pickNearestBandForMidX((pts[0].x + pts[1].x) * 0.5));
      if (bIdx < 0 || !bands[bIdx]) bIdx = 0;
      if (bands[bIdx]) {
        drag = null;
        dragPtrId = null;
        $$('#nodesG .node-grp').forEach(el => el.classList.remove('dragging'));
        selBand = bIdx;
        selParam = 'q';
        pinchState = { bandIdx: bIdx, initDist: Math.max(16, dist), initQ: bands[bIdx].q || 1.4 };
        updateQuMatrix(); drawPeq();
      }
      return;
    }

    if (activePtrs.size > 2) return;
    const n = e.target.closest('[data-n]'); if (!n) return;
    const idx = +n.dataset.n;
    if (idx === -1 && !curPeqHasHpf) return;
    drag = idx; dragPtrId = e.pointerId; selBand = drag; n.classList.add('dragging'); updateQuMatrix(); drawPeq();
  });

  svg.addEventListener('pointermove', e => {
    if (activePtrs.has(e.pointerId)) {
      activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // İki parmak Pinch-Q hareketi (parmakları aç -> daha geniş / düşük Q, sıkıştır -> daha dar / yüksek Q)
    if (pinchState && activePtrs.size >= 2) {
      const pts = Array.from(activePtrs.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const b = cur().eq.bands[pinchState.bandIdx];
      if (!b) return;
      const ratio = pinchState.initDist / Math.max(12, dist);
      const nextQ = clamp(Math.round(pinchState.initQ * Math.pow(ratio, 1.35) * 10) / 10, 0.3, 10.0);
      if (nextQ !== b.q) {
        b.q = nextQ;
        b.on = true;
        const tgt = getSelTarget();
        if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, pinchState.bandIdx, { q: b.q }, false, tgt.kind);
        mirrorEqBandToPartner(tgt, pinchState.bandIdx, { q: b.q }, false);
        updateQuMatrix(); drawPeq();
      }
      return;
    }

    if (drag === null || e.pointerId !== dragPtrId) return;
    const tgt = getSelTarget();
    const r = svg.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1) * PW, y = clamp((e.clientY - r.top) / r.height, 0, 1) * PH;
    if (drag === -1) {
      const f = clamp(Math.round(fromT(x / PW, 20, 20000, true)), 20, getHpfMaxFreq());
      cur().lcFreq = f; cur().lc = true;
      if (NG.MixerBridge && tgt.kind === 'ch') { NG.MixerBridge.setHpfOn(tgt.idx, true); NG.MixerBridge.setHpfFreq(tgt.idx, f); }
      mirrorHpfToPartner(tgt, true, f);
      updateQuMatrix(); drawPeq();
      return;
    }
    const b = cur().eq.bands[drag];
    if (!b) return;
    b.f = Math.round(fromT(x / PW, 20, 20000, true));
    const shp = b.shape || 'bell';
    if (shp !== 'lcut' && shp !== 'hcut') {
      const directDb = clamp((PH / 2 - y) / GH(), -15, 15);
      const mult = (shp === 'lshelf' || shp === 'hshelf') ? 2 : 1;
      b.g = Math.round(clamp(directDb * mult, -15, 15) * 10) / 10;
    }
    b.on = true;
    if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, drag, { f: b.f, g: b.g }, false, tgt.kind);
    mirrorEqBandToPartner(tgt, drag, { f: b.f, g: b.g }, false);
    updateQuMatrix(); drawPeq();
  });
  svg.addEventListener('dblclick', e => {
    const n = e.target.closest('[data-n]'); if (!n) return;
    const idx = +n.dataset.n;
    const tgt = getSelTarget();
    if (idx === -1 && curPeqHasHpf) {
      cur().lc = !cur().lc;
      if (NG.MixerBridge && tgt.kind === 'ch') NG.MixerBridge.setHpfOn(tgt.idx, cur().lc);
      mirrorHpfToPartner(tgt, cur().lc, undefined);
    } else if (cur().eq.bands[idx]) {
      cur().eq.bands[idx].g = 0;
      if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, idx, { g: 0 }, true, tgt.kind);
      mirrorEqBandToPartner(tgt, idx, { g: 0 }, true);
    }
    updateQuMatrix(); NG.renderAll();
  });
  const end = (e) => {
    if (e && activePtrs.has(e.pointerId)) activePtrs.delete(e.pointerId);
    if (pinchState && activePtrs.size < 2) {
      const b = cur().eq.bands[pinchState.bandIdx];
      const tgt = getSelTarget();
      if (b && NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, pinchState.bandIdx, { q: b.q }, true, tgt.kind);
      if (b) mirrorEqBandToPartner(tgt, pinchState.bandIdx, { q: b.q }, true);
      pinchState = null;
      NG.renderAll();
    }
    if (drag !== null && (!e || e.pointerId === dragPtrId)) {
      $$('#nodesG .node-grp').forEach(el => el.classList.remove('dragging'));
      drag = null;
      dragPtrId = null;
      NG.renderAll();
    }
  };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  svg.addEventListener('wheel', e => {
    const bands = (cur() && cur().eq && Array.isArray(cur().eq.bands)) ? cur().eq.bands : [];
    const bIdx = selBand >= 0 ? selBand : 0;
    const b = bands[bIdx];
    if (!b) return;
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1; // Yukarı kaydır -> daralt (Q artar), aşağı -> genişlet (Q azalır)
    const nextQ = clamp(Math.round(b.q * (dir > 0 ? 1.12 : 0.89) * 10) / 10, 0.3, 10.0);
    if (nextQ !== b.q) {
      selBand = bIdx; selParam = 'q';
      b.q = nextQ; b.on = true;
      const tgt = getSelTarget();
      if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, bIdx, { q: b.q }, false, tgt.kind);
      mirrorEqBandToPartner(tgt, bIdx, { q: b.q }, false);
      updateQuMatrix(); drawPeq();
    }
  }, { passive: false });
  const eqFlatBtn = $('#eqFlat');
  if (eqFlatBtn) eqFlatBtn.onclick = () => {
    const tgt = getSelTarget();
    cur().eq.bands.forEach((b, k) => {
      b.g = 0; b.shape = 'bell';
      if (NG.MixerBridge) NG.MixerBridge.setEqBand(tgt.idx, k, { g: 0, shape: 'bell' }, true, tgt.kind);
      mirrorEqBandToPartner(tgt, k, { g: 0, shape: 'bell' }, true);
    });
    updateQuMatrix(); NG.renderAll();
  };
  if (!$('#peqHud')) { const hud = document.createElement('div'); hud.id = 'peqHud'; hud.className = 'qu-hud'; $('.qu-graph-wrap').appendChild(hud); }
  updateQuMatrix();
  if (window.ResizeObserver) new ResizeObserver(() => layoutPeq()).observe(svg);
}

function updateQuMatrix() {
  const c = cur();
  const isQu = S.mixer === 'qu24';
  const bands = (c && c.eq && Array.isArray(c.eq.bands)) ? c.eq.bands : [];
  const count = bands.length || 4;
  if (selBand >= count) selBand = Math.max(0, count - 1);
  if (!curPeqHasHpf && selBand < 0) selBand = 0;

  $$('#quMatrix .peq-mh').forEach(h => {
    const bh = +h.dataset.bh;
    h.classList.toggle('sel', bh === selBand);
    if (bh >= 0 && bh < count) h.textContent = getBandShort(bh, count);
  });
  $$('#quMatrix .qu-cell').forEach(cell => {
    const bIdx = +cell.dataset.b, p = cell.dataset.p, b = bands[bIdx];
    if (!b) return;
    cell.classList.toggle('band-active', bIdx === selBand);
    cell.classList.toggle('sel', bIdx === selBand && p === selParam);
    cell.classList.toggle('off', !b.on);
    if (p === 'f') cell.textContent = hz(b.f);
    else if (p === 'q') {
      if (isQu) cell.textContent = (b.shape === 'lshelf' || b.shape === 'hshelf') ? 'SHELF' : qToQuOct(b.q);
      else cell.textContent = b.q.toFixed(1);
    }
    else cell.textContent = (b.g > 0 ? '+' : '') + b.g.toFixed(1) + ' dB';
  });

  const hpBtn = $('#peqHpfBtn');
  if (hpBtn) hpBtn.textContent = c.lc ? `HPF ${hz(c.lcFreq)}` : 'HPF OFF';

  const isHpf = selBand < 0 && curPeqHasHpf;
  const sb = isHpf ? null : bands[selBand];
  // Qu-24'te desteklenmeyen LCut/HCut/VEQ şekillerini güvenli şekilde BELL'e normalize et
  let shp = sb ? (sb.shape || 'bell') : '';
  const allowed = isHpf ? [] : getBandAllowedShapes(selBand, count);
  if (isQu && sb && !allowed.includes(shp)) {
    shp = 'bell';
    sb.shape = 'bell';
  }
  $$('#peqShapes .qu-shp').forEach(btn => {
    const s = btn.dataset.shape;
    const ok = !isHpf && !!sb && allowed.includes(s);
    btn.classList.toggle('hidden', !ok);
    btn.classList.toggle('on', ok && s === shp);
  });
  const hpTag = $('#peqHpfTag');
  if (hpTag) {
    hpTag.classList.toggle('hidden', !isHpf);
    if (isHpf) hpTag.textContent = isQu ? 'HPF · 18 dB/oct (20Hz–2kHz)' : 'HPF · 12 dB/oct (20–400Hz)';
  }

  let t = 0.5, valTxt = '', lblTxt = '';
  if (isHpf) {
    t = toT(c.lcFreq, 20, getHpfMaxFreq(), true);
    valTxt = hz(c.lcFreq);
    lblTxt = isQu ? 'HPF · 18dB/oct' : 'HPF · FREQ';
    if ($('#peqBandZero')) $('#peqBandZero').textContent = '100Hz';
  } else if (sb) {
    lblTxt = `${getBandShort(selBand, count)} · `;
    if (selParam === 'f') { t = toT(sb.f, 20, 20000, true); valTxt = hz(sb.f); lblTxt += 'FREQ'; }
    else if (selParam === 'q') {
      t = toT(sb.q, 0.3, 10, true);
      valTxt = isQu
        ? ((sb.shape === 'lshelf' || sb.shape === 'hshelf') ? 'SHELF' : `${qToQuOct(sb.q)} (Q${sb.q.toFixed(1)})`)
        : ('Q ' + sb.q.toFixed(1));
      lblTxt += 'WIDTH';
    }
    else { t = (sb.g + 15) / 30; valTxt = (sb.g > 0 ? '+' : '') + sb.g.toFixed(1) + ' dB'; lblTxt += 'GAIN'; }
    if ($('#peqBandZero')) $('#peqBandZero').textContent = selParam === 'q' ? (isQu ? '1/2 Oct' : 'Q 1.5') : '0 dB';
  }
  if ($('#quSlLbl')) $('#quSlLbl').textContent = lblTxt;
  if ($('#quSlVal')) $('#quSlVal').textContent = valTxt;
  if ($('#quSlThumb')) $('#quSlThumb').style.left = (clamp(t, 0, 1) * 100) + '%';
  if ($('#quSlFill')) $('#quSlFill').style.width = (clamp(t, 0, 1) * 100) + '%';

  // ---- Tablet Normal Mod: Seçili Tek Bant Ferah Barı (#peqSingleBar) ----
  const sBar = $('#peqSingleBar');
  if (sBar) {
    const activeCol = isHpf ? '#7ab8d9' : (QU_COLS[selBand] || '#1ec8ff');
    sBar.style.setProperty('--bc', activeCol);
    const badge = $('#peqSelBadge');
    if (badge) badge.textContent = isHpf ? 'HPF' : getBandShort(selBand, count);
    $$('#peqSingleShapes .qu-shp').forEach(btn => {
      const s = btn.dataset.shape;
      const ok = !isHpf && !!sb && allowed.includes(s);
      btn.classList.toggle('hidden', !ok);
      btn.classList.toggle('on', ok && s === shp);
    });
    const sHpTag = $('#peqSingleHpfTag');
    if (sHpTag) {
      sHpTag.classList.toggle('hidden', !isHpf);
      if (isHpf) sHpTag.textContent = isQu ? 'HPF · 18 dB/oct (20Hz–2kHz)' : 'HPF · 12 dB/oct (20–400Hz)';
    }
    const sZero = $('#peqSingleZero');
    if (sZero) sZero.textContent = isHpf ? '100 Hz' : '0 dB';

    const fEl = $('#peqSingleFreq'), qEl = $('#peqSingleQ'), gEl = $('#peqSingleGain');
    const fVal = $('#peqSingleFreqVal'), fFill = $('#peqSingleFreqFill'), fThumb = $('#peqSingleFreqThumb');
    const qVal = $('#peqSingleQVal'), qFill = $('#peqSingleQFill'), qThumb = $('#peqSingleQThumb');
    const gVal = $('#peqSingleGainVal'), gFill = $('#peqSingleGainFill'), gThumb = $('#peqSingleGainThumb');
    if (isHpf) {
      const ft = clamp(toT(c.lcFreq, 20, getHpfMaxFreq(), true), 0, 1);
      if (fEl) fEl.classList.remove('disabled');
      if (fVal) fVal.textContent = hz(c.lcFreq);
      if (fFill) fFill.style.width = (ft * 100) + '%';
      if (fThumb) { fThumb.style.left = clamp(ft * 100, 4, 96) + '%'; fThumb.classList.remove('hidden'); }
      if (qEl) qEl.classList.add('disabled');
      if (qVal) qVal.textContent = isQu ? '18 dB/o' : '12 dB/o';
      if (qFill) qFill.style.width = '0%';
      if (qThumb) qThumb.classList.add('hidden');
      if (gEl) gEl.classList.add('disabled');
      if (gVal) gVal.textContent = c.lc ? 'IN' : 'OFF';
      if (gFill) { gFill.style.left = '50%'; gFill.style.width = '0%'; }
      if (gThumb) gThumb.classList.add('hidden');
    } else if (sb) {
      const ft = clamp(toT(sb.f, 20, 20000, true), 0, 1);
      const qt = clamp(toT(sb.q, 0.3, 10, true), 0, 1);
      const gt = clamp(((sb.g + 15) / 30) * 100, 4, 96);
      const isCut = (shp === 'lcut' || shp === 'hcut');
      if (fEl) fEl.classList.remove('disabled');
      if (fVal) fVal.textContent = hz(sb.f);
      if (fFill) fFill.style.width = (ft * 100) + '%';
      if (fThumb) { fThumb.style.left = clamp(ft * 100, 4, 96) + '%'; fThumb.classList.remove('hidden'); }
      if (qEl) qEl.classList.toggle('disabled', isCut);
      if (qVal) qVal.textContent = isQu
        ? ((shp === 'lshelf' || shp === 'hshelf') ? 'SHELF' : qToQuOct(sb.q))
        : ('Q ' + sb.q.toFixed(1));
      if (qFill) qFill.style.width = (qt * 100) + '%';
      if (qThumb) { qThumb.style.left = clamp(qt * 100, 4, 96) + '%'; qThumb.classList.toggle('hidden', isCut); }
      if (gEl) gEl.classList.toggle('disabled', isCut);
      if (gVal) gVal.textContent = isCut ? 'CUT' : ((sb.g > 0 ? '+' : '') + sb.g.toFixed(1) + ' dB');
      if (gFill) {
        const half = clamp(Math.abs(sb.g) / 15, 0, 1) * 50;
        gFill.style.left = (sb.g >= 0 ? 50 : 50 - half) + '%';
        gFill.style.width = (isCut ? 0 : half) + '%';
      }
      if (gThumb) { gThumb.style.left = gt + '%'; gThumb.classList.toggle('hidden', isCut); }
    }
  }

  // ---- Geniş Mod: Tüm Bant Kartları (#peqAllBands) ----
  const cardsWrap = $('#peqAllBands');
  if (cardsWrap) {
    if (curPeqCardsMixer !== S.mixer || cardsWrap.children.length !== count) {
      buildPeqAllBandCards(count);
    }
    $$('.peq-bcard', cardsWrap).forEach((card, k) => {
      const b = bands[k];
      if (!b) return;
      const bShp = b.shape || 'bell';
      const bCut = (bShp === 'lcut' || bShp === 'hcut');
      const ft = clamp(toT(b.f, 20, 20000, true), 0, 1);
      const qt = clamp(toT(b.q, 0.3, 10, true), 0, 1);
      const gt = clamp(((b.g + 15) / 30) * 100, 4, 96);
      card.classList.toggle('sel', selBand === k);
      card.classList.toggle('off', !b.on);
      const nameEl = $('.peq-bc-name', card);
      if (nameEl) nameEl.textContent = getBandShort(k, count);
      $$('.peq-bc-shp', card).forEach(sBtn => sBtn.classList.toggle('on', sBtn.dataset.shape === bShp));
      const qCtl = $('[data-bp="q"]', card), gCtl = $('[data-bp="g"]', card);
      if (qCtl) qCtl.classList.toggle('disabled', bCut);
      if (gCtl) gCtl.classList.toggle('disabled', bCut);
      const vf = $('.v-f', card), ff = $('.f-f', card), tf = $('.t-f', card);
      const vq = $('.v-q', card), fq = $('.f-q', card), tq = $('.t-q', card);
      const vg = $('.v-g', card), fg = $('.f-g', card), tg = $('.t-g', card);
      if (vf) vf.textContent = hz(b.f);
      if (ff) ff.style.width = (ft * 100) + '%';
      if (tf) tf.style.left = clamp(ft * 100, 4, 96) + '%';
      if (vq) vq.textContent = isQu
        ? ((bShp === 'lshelf' || bShp === 'hshelf') ? 'SHELF' : qToQuOct(b.q))
        : ('Q ' + b.q.toFixed(1));
      if (fq) fq.style.width = (qt * 100) + '%';
      if (tq) { tq.style.left = clamp(qt * 100, 4, 96) + '%'; tq.classList.toggle('hidden', bCut); }
      if (vg) vg.textContent = bCut ? 'CUT' : ((b.g > 0 ? '+' : '') + b.g.toFixed(1) + ' dB');
      if (fg) {
        const half = clamp(Math.abs(b.g) / 15, 0, 1) * 50;
        fg.style.left = (b.g >= 0 ? 50 : 50 - half) + '%';
        fg.style.width = (bCut ? 0 : half) + '%';
      }
      if (tg) { tg.style.left = gt + '%'; tg.classList.toggle('hidden', bCut); }
    });
  }
  updatePeqJumpBar();
}

function syncPeqRtaCanvasSize() {
  const cv = $('#peqRtaCanvas');
  if (!cv || PW < 10 || PH < 10) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(PW * dpr);
  const ph = Math.round(PH * dpr);
  if (cv.width !== pw || cv.height !== ph || !peqRtaCtx) {
    cv.width = pw;
    cv.height = ph;
    peqRtaCw = PW;
    peqRtaCh = PH;
    peqRtaCtx = cv.getContext('2d');
    if (peqRtaCtx) {
      peqRtaCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const grad = peqRtaCtx.createLinearGradient(0, PH - 16, 0, 10);
      grad.addColorStop(0.00, '#1ec8ff');
      grad.addColorStop(0.56, '#2ee673');
      grad.addColorStop(0.76, '#ffd026');
      grad.addColorStop(0.88, '#ff9f1c');
      grad.addColorStop(0.96, '#ff3b47');
      peqRtaGradCanvas = grad;
    }
  }
}

function layoutPeq(forceDraw = true) {
  const svg = $('#peqSvg'), r = svg.getBoundingClientRect();
  if (r.width < 10 || r.height < 10) return;
  const nextW = Math.round(r.width / S.scale), nextH = Math.round(r.height / S.scale);
  if (nextW === lastPeqW && nextH === lastPeqH) {
    syncPeqRtaCanvasSize();
    if (forceDraw) drawPeq();
    return;
  }
  PW = lastPeqW = nextW;
  PH = lastPeqH = nextH;
  svg.setAttribute('viewBox', `0 0 ${PW} ${PH}`);
  let h = '';
  let fg = '';
  // Eksiksiz pro-audio Hz ızgarası & ön plan (RTA/eğri üstü) net frekans etiketleri
  const freqLines = [20, 30, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000, 15000, 20000];
  const majorFreqs = new Set([50, 100, 200, 500, 1000, 2000, 5000, 10000]);
  const labelStyle = 'paint-order:stroke;stroke:#060d15;stroke-width:3px;stroke-linejoin:round;';
  freqLines.forEach(f => {
    const x = px(f);
    const maj = majorFreqs.has(f);
    if (f > 20 && f < 20000) {
      h += `<line x1="${x.toFixed(1)}" y1="0" x2="${x.toFixed(1)}" y2="${PH}" stroke="${maj ? '#1f3347' : '#111d2a'}"/>`;
    }
    const anchor = f === 20 ? 'start' : (f === 20000 ? 'end' : 'middle');
    const lx = f === 20 ? 5 : (f === 20000 ? (PW - 5) : x);
    const lbl = f >= 1000 ? (f / 1000 + 'k') : String(f);
    fg += `<text x="${lx.toFixed(1)}" y="${PH - 5}" text-anchor="${anchor}" fill="${maj ? '#d4e6f7' : '#8aa5bf'}" font-size="${maj ? '10' : '9.3'}" font-weight="500" style="${labelStyle}">${lbl}</text>`;
  });
  [12, 6, 0, -6, -12].forEach(g => {
    const y = py(g);
    const isZero = g === 0;
    h += `<line x1="0" y1="${y}" x2="${PW}" y2="${y}" stroke="${isZero ? '#6e94ba' : '#142230'}" stroke-width="${isZero ? '1.5' : '1'}"/>`;
    fg += `<text x="6" y="${y - 4}" fill="${isZero ? '#e2f1ff' : '#96aec6'}" font-size="${isZero ? '10' : '9.5'}" font-weight="500" style="${labelStyle}">${isZero ? '0 dB' : (g > 0 ? '+' + g : g)}</text>`;
  });
  $('#gridG').innerHTML = h;
  const fLbl = $('#freqLblG');
  if (fLbl) fLbl.innerHTML = fg;
  syncPeqRtaCanvasSize();
  // Boyut gerçekten değiştiğinde PEQ eğrisi ve düğümler yeni viewBox'a göre mutlaka yeniden çizilir
  drawPeq();
}

function drawPeq() {
  const c = cur(), midY = PH / 2, N = 140, freqs = [];
  const isQu = S.mixer === 'qu24';
  const bands = (c && c.eq && Array.isArray(c.eq.bands)) ? c.eq.bands : [];
  for (let i = 0; i <= N; i++) freqs.push(20 * Math.pow(1000, i / N));
  // HPF kendi bağımsız kesikli çizgisiyle çizilir (Qu-24: 18 dB/oct, XR18/X32: 12 dB/oct)
  if (curPeqHasHpf && c.lc) {
    const cutPts = [];
    const maxF = Math.min(20000, c.lcFreq * 4);
    const ord = isQu ? 6 : 4;
    for (let i = 0; i <= 48; i++) {
      const f = 20 * Math.pow(maxF / 20, i / 48);
      const x = f / c.lcFreq, xp = Math.pow(x, ord), m = xp / (1 + xp);
      cutPts.push([px(f), py(10 * Math.log10(m + 1e-9))]);
    }
    const dLine = mkPath(cutPts);
    $('#hpfAreaP').setAttribute('d', `${dLine} L${px(maxF)},${midY} L0,${midY} Z`);
    if ($('#hpfLineP')) $('#hpfLineP').setAttribute('d', dLine);
  } else {
    $('#hpfAreaP').setAttribute('d', '');
    if ($('#hpfLineP')) $('#hpfLineP').setAttribute('d', '');
  }
  bands.forEach((b, k) => {
    const el = $('#bFill' + k);
    const st = $('#bStroke' + k);
    if (!el) return;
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
    hpN.style.display = curPeqHasHpf ? '' : 'none';
    if (curPeqHasHpf) {
      const isSelHp = selBand === -1, isDragHp = hpN.classList.contains('dragging');
      hpN.setAttribute('transform', `translate(${px(c.lcFreq)},${midY})`);
      hpN.style.opacity = c.lc ? 1 : 0.35;
      $('.halo', hpN).setAttribute('r', isDragHp ? '20' : (isSelHp ? '16' : '11'));
      $('.ring', hpN).setAttribute('fill', isSelHp ? '#7ab8d9' : 'rgba(8,14,22,0.88)');
      $('text', hpN).setAttribute('fill', isSelHp ? '#04121a' : '#7ab8d9');
    }
  }
  bands.forEach((b, k) => {
    const n = $(`[data-n="${k}"]`, ng);
    if (!n) return;
    const isSel = selBand === k, isDrag = n.classList.contains('dragging');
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
    if (selBand < 0 && curPeqHasHpf) {
      hud.style.setProperty('--hc', '#7ab8d9');
      hud.textContent = `HPF · ${c.lc ? 'IN' : 'OFF'} · ${hz(c.lcFreq)} (${isQu ? '18 dB/oct' : '12 dB/oct'})`;
    } else if (bands[selBand]) {
      const sb = bands[selBand];
      const shpName = isQu
        ? ((sb.shape === 'lshelf' || sb.shape === 'hshelf') ? 'SHELF' : 'BELL')
        : ({ lcut: 'LCut', lshelf: 'LShv', bell: 'PEQ', veq: 'VEQ', hshelf: 'HShv', hcut: 'HCut' }[sb.shape || 'bell'] || 'PEQ');
      const wTxt = isQu
        ? ((sb.shape === 'lshelf' || sb.shape === 'hshelf') ? 'SHELF' : qToQuOct(sb.q))
        : ('Q ' + sb.q.toFixed(1));
      hud.style.setProperty('--hc', QU_COLS[selBand]);
      hud.textContent = `${getBandShort(selBand, bands.length)} · ${shpName} · ${hz(sb.f)} · ${(sb.g > 0 ? '+' : '') + sb.g.toFixed(1)} dB · ${wTxt}`;
    }
  }
}

/* ---------------- Mikser Seçim Penceresi ---------------- */
let discoveredDevs = [];
let activeDevFilter = 'all';

const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function getModalDevices() {
  const base = ((NG.Drivers && NG.Drivers.profiles) ? NG.Drivers.profiles : []).filter(p => p && p.id !== 'demo');
  const merged = base.map(p => ({
    uid: p.id,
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

  // Ağda bulunan TÜM gerçek mikserleri (aynı modelden 2-3+ cihaz dahil) ayrı ayrı en üste ekle
  const foundCards = [];
  const seenKeys = new Set();
  discoveredDevs.forEach((d, idx) => {
    if (!d || d.simulated) return;
    const key = `${d.driverId || 'xr18'}@${d.ip}:${d.port || ''}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    const prof = base.find(p => p.id === d.driverId) || base[0];
    if (!prof) return;
    const pNum = d.port || prof.port;
    foundCards.push({
      uid: `disc:${key}:${idx}`,
      id: prof.id,
      name: d.name || d.model || prof.name,
      sub: `${prof.short}${d.firmware ? ' · FW ' + d.firmware : ''}${d.mac ? ' · ' + d.mac : ''}`,
      ip: d.ip,
      grp: prof.grp,
      portNum: pNum,
      port: pNum ? `${pNum} · ${prof.proto}` : `— · ${prof.proto}`,
      proto: prof.proto,
      short: prof.short,
      pic: prof.pic,
      ready: true,
      saved: true,
      discovered: true,
      fw: d.firmware || '',
      mac: d.mac || ''
    });
  });

  return [...foundCards, ...merged];
}

function updateTopMixerChip() {
  const br = NG.MixerBridge;
  const chip = $('#mixchip');
  const led = $('#mixchip .led');
  const pill = $('#mixchip .mn-pill');
  const nameEl = $('#mixname');
  const prof = NG.Drivers ? NG.Drivers.getProfile(S.mixer) : null;
  const shortName = prof ? prof.short : 'XR18';

  if (!br) return;
  let col = '#2ee673';
  let label = shortName;
  let stateCls = 'st-ok';
  if (br.health === 'OK') {
    col = '#2ee673';
    label = (br.mixerInfo && br.mixerInfo.model) || shortName;
    stateCls = 'st-ok';
  } else if (br.health === 'DEMO') {
    col = '#1ec8ff';
    label = `${shortName} · DEMO`;
    stateCls = 'st-demo';
  } else if (br.health === 'CONNECTING' || br.health === 'WEAK' || br.health === 'RECONNECTING') {
    col = '#ff9f1c';
    label = br.health === 'RECONNECTING' ? `${shortName} · BAĞLAN` : (br.health === 'CONNECTING' ? `${shortName}…` : `${shortName} · ZAYIF`);
    stateCls = 'st-warn';
  } else if (br.health === 'ERROR') {
    col = '#ff3b47';
    label = `${shortName} · KOPUK`;
    stateCls = 'st-err';
  } else {
    col = '#5b6e82';
    label = `${shortName} · OFFLINE`;
    stateCls = 'st-idle';
  }
  if (chip) {
    chip.title = br.healthMsg || 'Mikser seç';
  }
  if (pill) {
    pill.classList.remove('st-ok', 'st-demo', 'st-warn', 'st-err', 'st-idle');
    pill.classList.add(stateCls);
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
    const isLiveConn = br && br.connected && br.mode === 'udp' && br.driverId === d.id && (!d.discovered || br.host === d.ip);
    const isAct = d.discovered ? isLiveConn : (S.mixer === d.id);
    const stTxt = isLiveConn
      ? '● CANLI BAĞLI'
      : (d.discovered ? '● AĞDA BULUNDU' : (d.ready ? (isAct ? '● SEÇİLİ' : '● HAZIR') : '○ YAKINDA'));
    const stCol = isLiveConn ? '#2ee673' : (d.discovered ? '#1ec8ff' : (d.ready ? '#ff9f1c' : '#5b6e82'));
    const btnLbl = isLiveConn ? '✓ BAĞLI' : (d.id === 'demo' ? 'DEMO AÇ' : (d.discovered ? 'BAĞLAN' : (d.ready ? (isAct ? 'SEÇİLİ' : 'SEÇ') : 'YAKINDA')));
    const badgeHtml = (typeof NG.getMixerBadgeSvg === 'function') ? NG.getMixerBadgeSvg(d.id) : esc(d.pic);

    const el = document.createElement('div');
    el.className = 'dev' + (isAct ? ' act' : '');
    if (!d.ready) el.style.opacity = '0.68';
    el.innerHTML = `
      <div class="st"><span style="color:${stCol}">${stTxt}</span><span style="color:var(--mu)">${esc(d.proto)}</span></div>
      <div class="pic">${badgeHtml}</div>
      <b>${esc(d.name)}</b>
      <div class="sub">${esc(d.sub)}</div>
      <div class="ip">${esc(d.ip)}${d.portNum ? ':' + d.portNum : ''}</div>
      <button class="btn ${isAct ? 'cyan' : 'flat'}">${btnLbl}</button>`;
    el.onclick = () => selectMixer(d.uid || d.id);
    box.appendChild(el);
  });
}

function selectMixer(idOrUid) {
  const list = getModalDevices();
  const d = list.find(x => x.uid === idOrUid || x.id === idOrUid) || list[0];
  if (!d) return;
  $('#portRo').textContent = d.port;
  $('#ipIn').value = d.ip.split(' ')[0];

  if (d.id === 'demo') {
    if (typeof NG.applyMixerLayout === 'function') NG.applyMixerLayout('demo');
    S.mixer = 'demo';
    if (NG.MixerBridge) NG.MixerBridge.connect('127.0.0.1', 10024, 'demo');
    $('#mStat').innerHTML = '<i class="led" style="background:var(--cy);box-shadow:0 0 6px var(--cy)"></i><span>Durum: <b>DEMO / OFFLINE</b> sanal motor aktif · Tarayıcı önizleme ve test hazır</span>';
  } else if (!d.ready) {
    S.mixer = d.id;
    $('#mStat').innerHTML = `<i class="led" style="background:var(--am);box-shadow:0 0 6px var(--am)"></i><span><b>${esc(d.name)}</b> sürücüsü XR18 stabil olduktan sonra eklenecek (protokol: <b>${esc(d.port)}</b>)</span>`;
  } else {
    if (NG.MixerBridge) {
      NG.MixerBridge.driverId = d.id;
      NG.MixerBridge.port = d.portNum || (d.id === 'x32' ? 10023 : (d.id === 'qu24' ? 51325 : 10024));
      if (typeof NG.MixerBridge._save === 'function') NG.MixerBridge._save();
    }
    if (typeof NG.applyMixerLayout === 'function') NG.applyMixerLayout(d.id);
    else S.mixer = d.id;
    $('#mStat').innerHTML = `<i class="led"></i><span><b>${esc(d.name)}</b> seçildi · IP adresini doğrulayıp <b>BAĞLAN</b> butonuna dokunun</span>`;
  }
  if (S.settings && S.settings.system) {
    S.settings.system.consoleModel = d.name;
  }
  updateTopMixerChip();
  renderDevs(activeDevFilter);
  NG.renderAll();
}

NG.syncDemoUi = function () {
  const isDemo = typeof NG.isDemoActive === 'function' && NG.isDemoActive();
  const btn = $('#mDemoToggle');
  const lbl = $('#mDemoLbl');
  if (btn) btn.classList.toggle('on', isDemo);
  if (lbl) lbl.textContent = isDemo ? 'AÇIK' : 'KAPALI';
  updateTopMixerChip();
};

NG.openMixerModal = function () {
  if (NG.Access && !NG.Access.canScreen('setup')) {
    showCprToast('🔒 Mikser seçimi aktif profilde kilitlidir');
    return;
  }
  if (NG.MixerBridge && NG.MixerBridge.host) $('#ipIn').value = NG.MixerBridge.host;
  NG.syncDemoUi();
  renderDevs(activeDevFilter);
  $('#modal').classList.remove('hidden');
};

function wireModal() {
  $('#mixchip').onclick = () => NG.openMixerModal();
  const mDemoBtn = $('#mDemoToggle');
  if (mDemoBtn) {
    mDemoBtn.onclick = () => {
      if (typeof NG.setDemoMode === 'function') NG.setDemoMode(!NG.isDemoActive());
    };
  }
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
    const rawIp = $('#ipIn').value.trim();
    const ip = rawIp.replace(/,/g, '.');
    if (ip !== rawIp) $('#ipIn').value = ip;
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
  const ks = String(keyCode || 'SELF').toUpperCase().replace(/^MIX(\d+)$/, 'BUS$1');
  if (ks === 'SELF') return c._in;
  const chM = ks.match(/^CH(\d{1,2})$/);
  if (chM) {
    const srcCh = S.ch[+chM[1] - 1];
    if (srcCh) return srcCh._in;
  }
  const stM = ks.match(/^ST(\d+)$/);
  if (stM) {
    const caps = NG.getMixerCaps ? NG.getMixerCaps() : { monoCh: 24 };
    const srcSt = S.ch[caps.monoCh + (+stM[1] - 1)];
    if (srcSt) return srcSt._in;
  }
  const busM = ks.match(/^BUS(\d+)$/);
  if (busM) {
    const bObj = S.buses && S.buses[+busM[1] - 1];
    if (bObj && typeof bObj._in === 'number') return bObj._in;
    return (S.ch[0]._in + S.ch[1]._in) / 2;
  }
  return c._in;
}
function getGateKeyDb(c) { return resolveKeyDb(c, c.gate && c.gate.keySrc); }
function getCompKeyDb(c) { return resolveKeyDb(c, c.comp && c.comp.key); }

let _tickDom = null;
function getTickDom() {
  if (!_tickDom) {
    _tickDom = {
      strips: $('#strips'),
      mmL: $('#mmL'), mmR: $('#mmR'),
      pkL: $('#mmPeakL'), pkR: $('#mmPeakR'),
      clip: $('#mmClip'),
      mfSig: $('#mfSig'), mfSigR: $('#mfSigR'),
      mGr: $('#mGr'),
      preSegs: null,
      preMeterDb: $('#preMeterDb'),
      gateGrBig: $('#gateGrBig'), gateGrVal: $('#gateGrVal'),
      gateStat: $('#gateStat'), gsT: $('#gsT'),
      compGrBig: $('#compGrBig'), compGrVal: $('#compGrVal'),
      grNow: $('#grNow'), grHistPath: $('#grHistPath'),
      duckGrBig: $('#duckGrBig'), duckGrVal: $('#duckGrVal'),
      duckStat: $('#duckStat'), dkStatT: $('#dkStatT')
    };
  }
  if (!_tickDom.preSegs || !_tickDom.preSegs.length) {
    _tickDom.preSegs = $$('#preMeter i');
  }
  return _tickDom;
}

function tick(now) {
  requestAnimationFrame(tick);
  // Automix havuz barı ve zıplayan top fiziği 60fps akıcılıkta çalışır
  if (S.view === 'automix' && typeof NG.updateAutomixMeters === 'function') {
    NG.updateAutomixMeters(now);
  }
  const tickGap = activeFaderDragCount > 0 ? 45 : 30;
  if (now - last < tickGap) return; last = now;
  const t = (now - T0) / 1000;
  const br = NG.MixerBridge;
  const isLiveUdp = !!(br && br.mode === 'udp' && br.connected);
  const isDemo = !isLiveUdp && typeof NG.isDemoActive === 'function' && NG.isDemoActive();
  const lm = br ? br.meters : null;
  const isProcScreen = S.screen === 'processing';
  const fdrGain = db => (db <= -99 ? 0 : clamp(Math.pow(10, db / 20), 0, 3.16));

  if (isProcScreen) {
  S.ch.forEach((c, i) => {
    if (isLiveUdp && lm) {
      const sigDb = lm.live ? lm.ch[i] : -90;
      c._in = clamp(sigDb, -80, 0);
      const tgtLv = (c.mute || S.safeMute) ? 0 : dbToMeter01(c._in);
      c._lv += (tgtLv - c._lv) * (tgtLv > c._lv ? 0.7 : 0.35);
      const gGr = (lm.live && i < lm.gateGr.length) ? lm.gateGr[i] : 0;
      const cGr = (lm.live && i < lm.compGr.length) ? lm.compGr[i] : 0;
      c._open = clamp(1 - gGr / Math.max(6, c.gate.range || 24), 0, 1);
      c._gr += (cGr - c._gr) * 0.6;
    } else if (isDemo) {
      // DEMO: Giriş kanallarında pre-fader sinyal görünür; fader/mute kendiliğinden açılmaz
      let inDb = -24 + 12 * Math.sin(t * (0.9 + i * 0.11) + i) + 7 * Math.sin(t * 2.7 + i * 1.7) - 6 * Math.max(0, Math.sin(t * 0.4 + i * 2.3));
      c._in = clamp(inDb, -70, -2);
      const tgtLv = dbToMeter01(c._in);
      c._lv += (tgtLv - c._lv) * 0.55;
    } else {
      c._in = -90;
      c._lv = 0;
      c._open = 1;
      c._gr = 0;
      c._duckGr = 0;
    }
  });
  if (!isLiveUdp && isDemo) {
    let lrSumLin = 0;
    for (let i = 0; i < S.ch.length; i++) {
      const c = S.ch[i];
      if (c.gate && c.gate.on) {
        const keyDb = getGateKeyDb(c);
        const outDb = gateOut(keyDb, c.gate);
        const atten = Math.max(0, keyDb - outDb);
        const tgtOpen = clamp(1 - atten / Math.max(3, c.gate.range || 24), 0, 1);
        c._open += (tgtOpen - c._open) * (tgtOpen > c._open ? 0.45 : 0.16);
      } else {
        c._open = 1;
      }
      if (c.comp && c.comp.on) {
        const cKeyDb = getCompKeyDb(c);
        const gr = Math.max(0, cKeyDb - compOutRaw(cKeyDb, c.comp));
        c._gr += (gr - c._gr) * 0.5;
      } else {
        c._gr = 0;
      }
      // Sadece MUTE kapalı ve fader kaldırılmış kanallar LR çıkışına sinyal gönderir
      if (!c.mute && !S.safeMute && c.lrAssign !== false && c.db > -99) {
        const chLin = Math.pow(10, c._in / 20) * fdrGain(c.db) * (c.gate && c.gate.on ? c._open : 1);
        lrSumLin += chLin;
      }
    }
    if (Array.isArray(S.buses)) {
      S.buses.forEach((b, bi) => {
        const preDb = clamp(-24 + 10 * Math.sin(t * (1.1 + bi * 0.19) + bi * 1.3) + 5 * Math.sin(t * 2.9 + bi), -64, -2);
        b._in = preDb;
        const tgtLv = dbToMeter01(b._in);
        b._lv += (tgtLv - (b._lv || 0)) * 0.5;
        const gr = (b.comp && b.comp.on) ? Math.max(0, b._in - compOutRaw(b._in, b.comp)) : 0;
        b._gr += (gr - (b._gr || 0)) * 0.45;
      });
    }
    if (S.mainLr) {
      const preLrDb = clamp(-18 + 8 * Math.sin(t * 1.45) + 5 * Math.sin(t * 3.15 + 0.6), -64, -1);
      S.mainLr._in = preLrDb;
      const tgtLrLv = dbToMeter01(S.mainLr._in);
      S.mainLr._lv += (tgtLrLv - (S.mainLr._lv || 0)) * 0.55;
      const mgr = (S.mainLr.comp && S.mainLr.comp.on) ? Math.max(0, S.mainLr._in - compOutRaw(S.mainLr._in, S.mainLr.comp)) : 0;
      S.mainLr._gr += (mgr - (S.mainLr._gr || 0)) * 0.45;
    }
    if (Array.isArray(S.fxRets)) {
      S.fxRets.forEach((r, fi) => {
        const sl = S.fxRack && S.fxRack[fi];
        if (sl && sl.active && !sl.mute && !S.safeMute) {
          r._in = clamp(-26 + 8 * Math.sin(t * (1.25 + fi * 0.22) + fi), -64, -3);
          const tgtLv = dbToMeter01(r._in);
          r._lv += (tgtLv - (r._lv || 0)) * 0.5;
        } else {
          r._in = -90;
          r._lv = 0;
        }
      });
    }
  } else if (!isLiveUdp) {
    if (Array.isArray(S.buses)) S.buses.forEach(b => { b._in = -90; b._lv = 0; b._gr = 0; b._duckGr = 0; });
    if (S.mainLr) { S.mainLr._in = -90; S.mainLr._lv = 0; S.mainLr._gr = 0; S.mainLr._duckGr = 0; }
    if (Array.isArray(S.fxRets)) S.fxRets.forEach(r => { r._in = -90; r._lv = 0; r._gr = 0; });
  } else if (lm && lm.live) {
    if (Array.isArray(S.buses)) {
      S.buses.forEach((b, bi) => {
        b._in = lm.bus[bi] ?? -90;
        b._lv = (G.busMute[bi] || S.safeMute) ? 0 : dbToMeter01(b._in);
        b._gr += ((lm.busCompGr[bi] || 0) - b._gr) * 0.5;
      });
    }
    if (S.mainLr) {
      S.mainLr._in = Math.max(lm.lr[0], lm.lr[1]);
      S.mainLr._lv = (G.mmute || S.safeMute) ? 0 : dbToMeter01(S.mainLr._in);
      S.mainLr._gr += ((lm.lrCompGr || 0) - S.mainLr._gr) * 0.5;
    }
    if (Array.isArray(S.fxRets)) {
      S.fxRets.forEach((r, fi) => {
        r._in = lm.fx[fi] ?? -90;
        r._lv = (G.fxMute[fi] || S.safeMute) ? 0 : dbToMeter01(r._in);
      });
    }
  }
  }

  const td = getTickDom();
  if (S.screen === 'processing') {
  const stripWrap = td.strips;
  const sl = stripWrap ? stripWrap.scrollLeft : 0;
  const sw = stripWrap ? stripWrap.clientWidth : 9999;
  const firstEl = cachedStripMeters.length ? cachedStripMeters[0].el : null;
  const stepW = (firstEl && firstEl.offsetWidth) ? (firstEl.offsetWidth + 4) : 72;
  const showMiniMeters = !app.classList.contains('is-phone') && S.view === 'mixer';
  const monoN = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
  for (let si = 0; si < cachedStripMeters.length; si++) {
    const ox = si * stepW;
    if (ox + stepW < sl - 40 || ox > sl + sw + 40) continue; // Ekran dışı şeritleri boyama!
    const it = cachedStripMeters[si];
    if (it.kind === 'ch') {
      const c = S.ch[it.idx];
      if (!c) continue;
      if (it.fill) it.fill.style.setProperty('--inv', clamp(1 - c._lv * 0.96, 0, 1).toFixed(3));
      const grPct = c.comp.on ? clamp(c._gr / 12, 0, 1) * 100 : 0;
      if (it.gr) it.gr.style.height = grPct + '%';
      const gClosePct = (c.gate.on && it.idx < monoN) ? (clamp(1 - c._open, 0, 1) * 100) : 0;
      if (it.gsq) it.gsq.style.height = gClosePct + '%';
      if (showMiniMeters) {
        if (it.smG) it.smG.style.width = gClosePct.toFixed(0) + '%';
        if (it.smC) it.smC.style.width = grPct.toFixed(0) + '%';
      }
    } else if (isLiveUdp && lm) {
      let lv = 0, outGr = 0;
      if (!it.meta.getMute() && !S.safeMute && lm.live) {
        if (it.kind === 'bus') { lv = dbToMeter01(lm.bus[it.idx] ?? -90); outGr = lm.busCompGr[it.idx] || 0; }
        else if (it.kind === 'fx' || it.kind === 'fxsend') lv = dbToMeter01(lm.fx[it.idx] ?? -90);
        else if (it.kind === 'main') { lv = dbToMeter01(Math.max(lm.lr[0], lm.lr[1])); outGr = lm.lrCompGr || 0; }
      }
      if (it.fill) it.fill.style.setProperty('--inv', clamp(1 - lv * 0.96, 0, 1).toFixed(3));
      if (it.gr) it.gr.style.height = clamp(outGr / 12, 0, 1) * 100 + '%';
    } else {
      let lv = 0, outGr = 0;
      if (isDemo && !S.safeMute) {
        if (it.kind === 'bus' && S.buses[it.idx]) {
          lv = S.buses[it.idx]._lv || 0;
          if (S.buses[it.idx].comp && S.buses[it.idx].comp.on) outGr = S.buses[it.idx]._gr || 0;
        } else if (it.kind === 'main' && S.mainLr) {
          lv = S.mainLr._lv || 0;
          if (S.mainLr.comp && S.mainLr.comp.on) outGr = S.mainLr._gr || 0;
        } else if ((it.kind === 'fx' || it.kind === 'fxsend') && S.fxRets[it.idx]) {
          lv = S.fxRets[it.idx]._lv || 0;
        }
      }
      if (it.fill) it.fill.style.setProperty('--inv', clamp(1 - lv * 0.94, 0, 1).toFixed(3));
      if (it.gr) it.gr.style.height = clamp(outGr / 12, 0, 1) * 100 + '%';
    }
  }
  }

  const c = cur();
  const mp = parseMasterTarget(G.mTarget);
  const paflChIdx = S.ch.findIndex(ch => ch.pafl);
  const paflBusIdx = G.busPafl.findIndex(Boolean);
  const paflFxIdx = G.fxPafl.findIndex(Boolean);
  const paflFxsIdx = G.fxSendPafl ? G.fxSendPafl.findIndex(Boolean) : -1;

  // 1) Üst Bağımsız Stereo L / R Metre (her zaman Main LR veya aktif PAFL gösterir)
  let lrL = 0, lrR = 0, mfLv = 0, mGrRatio = 0;
  if (isLiveUdp && lm) {
    if (lm.live) {
      if (paflChIdx >= 0) {
        lrL = lrR = dbToMeter01(lm.ch[paflChIdx] ?? -90);
      } else if (paflBusIdx >= 0) {
        lrL = lrR = dbToMeter01(lm.bus[paflBusIdx] ?? -90);
      } else if (paflFxIdx >= 0) {
        lrL = lrR = dbToMeter01(lm.fx[paflFxIdx] ?? -90);
      } else {
        lrL = (G.mmute || S.safeMute) ? 0 : dbToMeter01(lm.lr[0]);
        lrR = (G.mmute || S.safeMute) ? 0 : dbToMeter01(lm.lr[1]);
      }
      if (mp.type === 'bus') mfLv = G.busMute[mp.idx] ? 0 : dbToMeter01(lm.bus[mp.idx]);
      else if (mp.type === 'fx') mfLv = G.fxSendMute[mp.idx] ? 0 : dbToMeter01(lm.fx[mp.idx]);
      else if (mp.type === 'fxret') mfLv = G.fxMute[mp.idx] ? 0 : dbToMeter01(lm.fx[mp.idx]);
      mGrRatio = (mp.type === 'main' || mp.type === 'bus') ? clamp(lm.lrCompGr / 12, 0, 1) : 0;
    }
  } else if (isDemo) {
    // Processing dışı ekranlarda (Meters/FX/Tools) da üst Stereo LR metre canlı kalsın
    const fallbackLr = dbToMeter01(clamp(-18 + 8 * Math.sin(t * 1.45) + 5 * Math.sin(t * 3.15 + 0.6), -64, -1));
    if (paflChIdx >= 0) {
      lrL = clamp(S.ch[paflChIdx]._lv || fallbackLr, 0, 1);
      lrR = clamp(lrL * (0.94 + 0.04 * Math.sin(t * 4.1)), 0, 1);
    } else if (paflBusIdx >= 0 && S.buses[paflBusIdx]) {
      lrL = lrR = clamp(S.buses[paflBusIdx]._lv || fallbackLr * 0.85, 0, 1);
    } else if (paflFxIdx >= 0 && S.fxRets[paflFxIdx]) {
      lrL = lrR = clamp(S.fxRets[paflFxIdx]._lv || 0, 0, 1);
    } else if (paflFxsIdx >= 0 && S.fxRets[paflFxsIdx]) {
      lrL = lrR = clamp(S.fxRets[paflFxsIdx]._lv || 0, 0, 1);
    } else {
      const baseLr = isProcScreen && S.mainLr ? (S.mainLr._lv || 0) : fallbackLr;
      lrL = baseLr > 0 ? clamp(baseLr * (0.97 + 0.03 * Math.sin(t * 3.1)), 0, 1) : 0;
      lrR = baseLr > 0 ? clamp(baseLr * (0.95 + 0.03 * Math.cos(t * 2.7)), 0, 1) : 0;
    }
    if (mp.type === 'bus' && S.buses[mp.idx]) mfLv = S.buses[mp.idx]._lv || 0;
    else if ((mp.type === 'fx' || mp.type === 'fxret') && S.fxRets[mp.idx]) mfLv = S.fxRets[mp.idx]._lv || 0;

    if (mp.type === 'main' && S.mainLr?.comp.on) mGrRatio = clamp(S.mainLr._gr / 12, 0, 1);
    else if (mp.type === 'bus' && S.buses[mp.idx]?.comp.on) mGrRatio = clamp(S.buses[mp.idx]._gr / 12, 0, 1);
  }

  // Peak-Hold & Clip takipçisi (Stereo L/R metre)
  if (!NG._mmPk) NG._mmPk = { l: 0, r: 0, tl: 0, tr: 0, clipUntil: 0 };
  const pk = NG._mmPk;
  const nowMs = performance.now();
  if (lrL >= pk.l) { pk.l = lrL; pk.tl = nowMs + 850; }
  else if (nowMs > pk.tl) pk.l = Math.max(lrL, pk.l - 0.014);
  if (lrR >= pk.r) { pk.r = lrR; pk.tr = nowMs + 850; }
  else if (nowMs > pk.tr) pk.r = Math.max(lrR, pk.r - 0.014);
  if (lrL >= 0.94 || lrR >= 0.94) pk.clipUntil = nowMs + 1400;

  const mmLEl = td.mmL, mmREl = td.mmR;
  if (mmLEl) mmLEl.style.setProperty('--inv', clamp(1 - lrL, 0, 1).toFixed(3));
  if (mmREl) mmREl.style.setProperty('--inv', clamp(1 - lrR, 0, 1).toFixed(3));
  const pkLEl = td.pkL, pkREl = td.pkR;
  if (pkLEl) {
    pkLEl.style.opacity = pk.l > 0.03 ? '1' : '0';
    pkLEl.style.bottom = clamp(pk.l * 98, 0, 98).toFixed(1) + '%';
    pkLEl.classList.toggle('hot', pk.l >= 0.86);
  }
  if (pkREl) {
    pkREl.style.opacity = pk.r > 0.03 ? '1' : '0';
    pkREl.style.bottom = clamp(pk.r * 98, 0, 98).toFixed(1) + '%';
    pkREl.classList.toggle('hot', pk.r >= 0.86);
  }
  if (td.clip) td.clip.classList.toggle('on', nowMs < pk.clipUntil);

  if (mp.type === 'main') {
    if (td.mfSig) td.mfSig.style.setProperty('--inv', clamp(1 - lrL * 0.96, 0, 1).toFixed(3));
    if (td.mfSigR) td.mfSigR.style.setProperty('--inv', clamp(1 - lrR * 0.96, 0, 1).toFixed(3));
  } else {
    if (td.mfSig) td.mfSig.style.setProperty('--inv', clamp(1 - mfLv * 0.96, 0, 1).toFixed(3));
    if (td.mfSigR) td.mfSigR.style.setProperty('--inv', '1');
  }
  if (td.mGr) td.mGr.style.height = (mGrRatio * 100) + '%';

  const gmin = c.gate.on ? (1 - c._open) * c.gate.range : 0;
  if (S.screen !== 'processing') return;

  if (S.view === 'preamp') {
    const lv = clamp(c._lv || 0, 0, 1);
    const segs = td.preSegs, n = Math.round(lv * 18);
    for (let k = 0; k < segs.length; k++) {
      segs[k].style.background = k < n ? (k > 14 ? '#ff3b47' : k > 11 ? '#ffb81c' : '#2ee673') : '#0d1722';
    }
    if (td.preMeterDb) {
      const sigDb = lv > 0.01 ? (c._in ?? -60) : -90;
      td.preMeterDb.textContent = sigDb <= -65 ? '-∞' : (Math.round(sigDb) + '');
      td.preMeterDb.classList.toggle('hot', sigDb > -6);
    }
  }
  if (S.view === 'gate') {
    const isQu = S.mixer === 'qu24';
    const keyDb = isQu ? c._in : getGateKeyDb(c);
    const isDuck = !isQu && c.gate.mode === 'DUCK';
    const gx = (keyDb + 80) / 80 * 300, gy = 300 - (gateOut(keyDb, c.gate) + 80) / 80 * 300;
    const lvC = $('#gLive');
    if (lvC) {
      lvC.setAttribute('cx', clamp(gx, 0, 300));
      lvC.setAttribute('cy', clamp(gy, 0, 300));
      lvC.setAttribute('fill', isDuck ? '#ff9f1c' : '#2ee673');
    }
    if (td.gateGrBig) td.gateGrBig.style.height = clamp(gmin / 40, 0, 1) * 96 + '%';
    if (td.gateGrVal) td.gateGrVal.textContent = gmin >= 0.5 ? ('-' + Math.round(gmin)) : '0';
    if (td.gateStat) {
      td.gateStat.classList.remove('closed', 'ducking', 'bypass');
      if (!c.gate.on) {
        td.gateStat.classList.add('bypass');
        if (td.gsT) td.gsT.textContent = 'BYPASS · GATE KAPALI';
      } else if (isDuck) {
        const ducking = keyDb > c.gate.thr;
        td.gateStat.classList.toggle('ducking', ducking);
        if (td.gsT) td.gsT.textContent = ducking ? `DUCKING AKTİF · -${Math.round(gmin)} dB` : 'DUCKER HAZIR · SİNYAL GEÇİYOR';
      } else {
        const open = keyDb >= c.gate.thr;
        td.gateStat.classList.toggle('closed', !open);
        if (td.gsT) td.gsT.textContent = open ? 'GATE OPEN · SİNYAL GEÇİYOR' : 'GATE CLOSED · SİNYAL KESİLDİ';
      }
    }
  }
  if (S.view === 'comp') {
    const isQu = S.mixer === 'qu24';
    const p = c.comp, cKey = clamp(isQu ? c._in : getCompKeyDb(c), -60, 0);
    const cx = (cKey + 60) / 60 * 300, cy = 300 - (compOut(cKey, p) + 60) / 60 * 300;
    const cLv = $('#cLive');
    if (cLv) {
      cLv.setAttribute('cx', clamp(cx, 0, 300)); cLv.setAttribute('cy', clamp(cy, 0, 300));
      cLv.setAttribute('fill', (!isQu && p.mode === 'LIMITER') ? '#ff9f1c' : '#2ee673');
    }
    if (td.compGrBig) td.compGrBig.style.height = clamp(c._gr / 18, 0, 1) * 96 + '%';
    if (td.compGrVal) td.compGrVal.textContent = c._gr >= 0.05 ? ('-' + c._gr.toFixed(1)) : '0.0';
    if (td.grNow) td.grNow.textContent = c._gr >= 0.05 ? ('-' + c._gr.toFixed(1) + ' dB') : '0.0 dB';
    hist.push(c._gr); hist.shift();
    const hp = hist.map((v, k) => [k * 2, clamp(v / 18, 0, 1) * 20 + 2]);
    if (td.grHistPath) td.grHistPath.setAttribute('d', mkPath(hp));
  }
  if (S.view === 'ducker') {
    if (!c.ducker && NG.mkDucker) c.ducker = NG.mkDucker();
    const dk = c.ducker;
    const trigDb = clamp(resolveKeyDb(c, dk.trigger || 'CH01'), -72, 18);
    const ducking = dk.on && trigDb > dk.thr;
    const tgtDuckGr = ducking ? clamp(dk.depth, 0, 60) : 0;
    const spdK = dk.att === 'FAST' ? 0.55 : (dk.att === 'SLOW' ? 0.16 : 0.32);
    const relK = dk.rel === 'FAST' ? 0.45 : (dk.rel === 'SLOW' ? 0.10 : 0.22);
    c._duckGr = (c._duckGr || 0) + (tgtDuckGr - (c._duckGr || 0)) * (tgtDuckGr > (c._duckGr || 0) ? spdK : relK);
    const dx = clamp((trigDb + 72) / 90 * 300, 0, 300);
    const dy = clamp(300 - (duckerOut(trigDb, dk) + 72) / 90 * 300, 0, 300);
    const dLv = $('#dLive');
    if (dLv) {
      dLv.setAttribute('cx', dx);
      dLv.setAttribute('cy', dy);
      dLv.setAttribute('fill', ducking ? '#ff3b47' : '#ffae2b');
    }
    if (td.duckGrBig) td.duckGrBig.style.height = clamp((c._duckGr || 0) / 60, 0, 1) * 96 + '%';
    if (td.duckGrVal) td.duckGrVal.textContent = (c._duckGr || 0) >= 0.5 ? ('-' + Math.round(c._duckGr)) : '0';
    if (td.duckStat) {
      td.duckStat.classList.remove('closed', 'ducking', 'bypass');
      if (!dk.on) {
        td.duckStat.classList.add('bypass');
        if (td.dkStatT) td.dkStatT.textContent = 'BYPASS · QU-24 DUCKER KAPALI';
      } else if (ducking) {
        td.duckStat.classList.add('ducking');
        if (td.dkStatT) td.dkStatT.textContent = `DUCKING AKTİF · -${Math.round(c._duckGr || dk.depth)} dB (${getDuckerTriggerLabel(dk.trigger)})`;
      } else {
        if (td.dkStatT) td.dkStatT.textContent = `DUCKER HAZIR · TETİK: ${getDuckerTriggerLabel(dk.trigger)}`;
      }
    }
  }
  if (S.view === 'peq') {
    if (isQu24OutputTarget() && quEqSubMode === 'geq') {
      drawQuGeq28Rta(t);
      return;
    }
    if (NG.RtaEngine && NG.RtaEngine.tickXrGeqRta) {
      const xrWrap = $('#xrGeq31Wrap');
      if (xrWrap && !xrWrap.classList.contains('hidden')) {
        NG.RtaEngine.tickXrGeqRta(performance.now());
        return;
      }
    }
    syncPeqRtaCanvasSize();
    const ctx = peqRtaCtx;
    const nBars = PEQ_RTA_BANDS;
    let pk = 0, pi = 0;
    // Sabit yerde dikey sıçrayan müzik/vokal enerjisi (yana akan dalga yok!)
    const kickPulse = Math.pow(Math.max(0, Math.sin(t * 6.4)), 6) * 0.34;
    const vocalPulse = (0.5 + 0.5 * Math.sin(t * 3.1) * Math.cos(t * 1.9)) * 0.24;
    const hatPulse = Math.pow(Math.max(0, Math.sin(t * 12.8 + 0.7)), 8) * 0.22;
    for (let i = 0; i < nBars; i++) {
      let tgt = 0;
      if (G.rta) {
        if (isLiveUdp && lm && lm.live) {
          // X-Air Edit 1/12-oktav 100-bin RTA ölçeği: -82 dBFS taban, -53 dBFS = 0 dB çizgisi, -24 dBFS tavan
          const rStart = Math.min(99, Math.floor((i / nBars) * 100));
          const rEnd = Math.min(100, Math.max(rStart + 1, Math.floor(((i + 1) / nBars) * 100)));
          let binDb = -90;
          for (let ri = rStart; ri < rEnd; ri++) {
            if (lm.rta[ri] > binDb) binDb = lm.rta[ri];
          }
          tgt = binDb <= -89 ? 0 : clamp((binDb + 82) / 58, 0.02, 1.0);
        } else {
          const f = 20 * Math.pow(1000, (i + 0.5) / nBars);
          const logF = Math.log10(f);
          const sub = Math.exp(-Math.pow((logF - 1.82) / 0.16, 2)) * (0.28 + kickPulse);
          const lowMid = Math.exp(-Math.pow((logF - 2.45) / 0.24, 2)) * (0.36 + vocalPulse * 0.85);
          const pres = Math.exp(-Math.pow((logF - 3.22) / 0.28, 2)) * (0.30 + vocalPulse);
          const air = Math.exp(-Math.pow((logF - 3.92) / 0.22, 2)) * (0.14 + hatPulse);
          const jitter = (Math.random() - 0.35) * 0.14 + Math.sin(t * (3.5 + peqRtaSeed[i] * 5.5) + peqRtaSeed[i] * 19) * 0.06;
          tgt = clamp(0.08 + sub + lowMid + pres + air + jitter + eqResp(f) / 36, 0.03, 0.95);
        }
      }
      const prev = peqRtaCur[i] || 0;
      const v = tgt > prev ? (prev + (tgt - prev) * 0.48) : (prev + (tgt - prev) * 0.15);
      peqRtaCur[i] = v;
      if (v > pk) { pk = v; pi = i; }
    }
    if (ctx && peqRtaCw > 0 && peqRtaCh > 0) {
      ctx.clearRect(0, 0, peqRtaCw, peqRtaCh);
      if (G.rta) {
        const rtaStep = peqRtaCw / nBars;
        const rtaGap = rtaStep >= 9 ? 2.4 : 1.6;
        const rtaW = Math.max(2, rtaStep - rtaGap);
        const baseY = peqRtaCh - 16;
        const maxH = Math.max(10, peqRtaCh - 22);
        ctx.fillStyle = peqRtaGradCanvas || '#1ec8ff';
        for (let i = 0; i < nBars; i++) {
          const hh = peqRtaCur[i] * maxH;
          if (hh <= 0.5) continue;
          const isHot = (i === pi && pk >= 0.78);
          if (isHot) ctx.fillStyle = '#ff3b47';
          ctx.fillRect(i * rtaStep + rtaGap * 0.5, baseY - hh, rtaW, hh);
          if (isHot) ctx.fillStyle = peqRtaGradCanvas || '#1ec8ff';
        }
      }
    }
    const f = 20 * Math.pow(1000, (pi + 0.5) / nBars);
    $('#peqPeak').textContent = G.rta ? `RTA 64-Band · ${NG.getTargetCode(getSelTarget())} · PEAK: ${hz(f)} (${(-30 + pk * 25).toFixed(1)} dB)` : 'RTA OFF';
  }
}

/* ---------------- Navigasyon ---------------- */
function x32SrcLabel(id) {
  const n = Number(id) | 0;
  if (n <= 0) return 'OFF';
  if (n <= 32) return 'IN ' + String(n).padStart(2, '0');
  if (n <= 38) return 'AUX ' + (n - 32);
  if (n === 39) return 'USB L';
  if (n === 40) return 'USB R';
  if (n <= 48) return 'FX ' + Math.ceil((n - 40) / 2) + ((n % 2) ? 'L' : 'R');
  if (n <= 64) return 'BUS ' + String(n - 48).padStart(2, '0');
  return 'SRC ' + n;
}

function openX32SrcModal(mode) {
  const tgt = getSelTarget();
  if (tgt.kind !== 'ch' || !S.ch[tgt.idx]) return;
  const chObj = S.ch[tgt.idx];
  const curSrc = (typeof chObj.x32Src === 'number') ? chObj.x32Src : (tgt.idx < 32 ? tgt.idx + 1 : 33 + (tgt.idx - 32));
  const modal = ensureScPickModal();
  const curChTitle = `${chCode(tgt.idx)} · ${chObj.name || chCode(tgt.idx)}`;

  if (mode === 'swap') {
    const chBtns = S.ch.map((other, oi) => {
      const oSrc = (typeof other.x32Src === 'number') ? other.x32Src : (oi < 32 ? oi + 1 : 33 + (oi - 32));
      const isSelf = oi === tgt.idx;
      return `<button type="button" class="scpk-ch${isSelf ? ' on' : ''}" data-x32sw="${oi}" style="--cc:${other.color || (oi >= 32 ? '#c97aff' : '#1ec8ff')}" ${isSelf ? 'disabled' : ''}>
        <b>${chCode(oi)} · ${x32SrcLabel(oSrc)}</b><span>${esc(other.name || chCode(oi))}</span>
      </button>`;
    }).join('');
    modal.innerHTML = `
      <div class="scpk-win wide-x32">
        <div class="scpk-head">
          <div>
            <b>⇄ X32 FİZİKSEL KAYNAK SWAP · ${esc(curChTitle)} (${x32SrcLabel(curSrc)})</b>
            <small>Kablo sökmeden hangi kanalla giriş kaynağını yer değiştirmek istediğinizi seçin</small>
          </div>
          <button type="button" class="scpk-x">✕</button>
        </div>
        <div class="scpk-body">
          <div class="scpk-sub">HEDEF KANAL (CH 1–32 · AUX 1–8)</div>
          <div class="scpk-chgrid x32-src-grid">${chBtns}</div>
        </div>
      </div>`;
    modal.classList.remove('hidden');
    $('.scpk-x', modal).onclick = () => modal.classList.add('hidden');
    $$('[data-x32sw]', modal).forEach(b => b.onclick = () => {
      const oi = +b.dataset.x32sw;
      const other = S.ch[oi];
      if (!other || oi === tgt.idx) return;
      const oSrc = (typeof other.x32Src === 'number') ? other.x32Src : (oi < 32 ? oi + 1 : 33 + (oi - 32));
      chObj.x32Src = oSrc;
      other.x32Src = curSrc;
      if (NG.MixerBridge && NG.MixerBridge.setX32ChSource) {
        NG.MixerBridge.setX32ChSource(tgt.idx, oSrc);
        NG.MixerBridge.setX32ChSource(oi, curSrc);
      }
      modal.classList.add('hidden');
      showCprToast(`⇄ ${chCode(tgt.idx)} (${x32SrcLabel(oSrc)}) ↔ ${chCode(oi)} (${x32SrcLabel(curSrc)})`);
      NG.renderAll();
    });
    return;
  }

  const mkBtn = (id, sub) => `<button type="button" class="scpk-ch${curSrc === id ? ' on' : ''}" data-x32s="${id}" style="--cc:${id === 0 ? '#ff4d5a' : (id <= 32 ? '#2ee673' : (id <= 38 ? '#ffae2b' : (id <= 40 ? '#1ec8ff' : '#c97aff')))}">
    <b>${x32SrcLabel(id)}</b><span>${sub}</span>
  </button>`;
  const inBtns = Array.from({ length: 32 }, (_, i) => mkBtn(i + 1, 'Block In')).join('');
  const auxBtns = [
    ...Array.from({ length: 6 }, (_, i) => mkBtn(33 + i, 'Aux In')),
    mkBtn(39, 'USB Stereo L'),
    mkBtn(40, 'USB Stereo R')
  ].join('');
  const fxBtns = Array.from({ length: 8 }, (_, i) => mkBtn(41 + i, 'FX Return')).join('');

  modal.innerHTML = `
    <div class="scpk-win wide-x32">
      <div class="scpk-head">
        <div>
          <b>X32 INPUT SOURCE · ${esc(curChTitle)}</b>
          <small>/ch/XX/config/source · Herhangi bir fiziksel girişi, AUX veya USB kaynağını bu kanala atayın</small>
        </div>
        <button type="button" class="scpk-x">✕</button>
      </div>
      <div class="scpk-body">
        <div class="scpk-toprow">
          <button type="button" class="scpk-self${curSrc === 0 ? ' on' : ''}" data-x32s="0">✕ OFF (KAYNAK YOK)</button>
          <button type="button" class="scpk-self" data-x32s="${tgt.idx < 32 ? tgt.idx + 1 : 33 + (tgt.idx - 32)}">↺ 1:1 VARSAYILAN (${x32SrcLabel(tgt.idx < 32 ? tgt.idx + 1 : 33 + (tgt.idx - 32))})</button>
        </div>
        <div class="scpk-sub">PHYSICAL INPUTS (IN 01–32)</div>
        <div class="scpk-chgrid x32-src-grid">${inBtns}</div>
        <div class="scpk-sub">AUX IN (1–6) &amp; USB RECORDER (L/R)</div>
        <div class="scpk-chgrid x32-src-grid">${auxBtns}</div>
        <div class="scpk-sub">FX RETURNS (FX 1L – 4R)</div>
        <div class="scpk-chgrid x32-src-grid">${fxBtns}</div>
      </div>
    </div>`;
  modal.classList.remove('hidden');
  $('.scpk-x', modal).onclick = () => modal.classList.add('hidden');
  $$('[data-x32s]', modal).forEach(b => b.onclick = () => {
    const id = +b.dataset.x32s;
    chObj.x32Src = id;
    if (NG.MixerBridge && NG.MixerBridge.setX32ChSource) NG.MixerBridge.setX32ChSource(tgt.idx, id);
    modal.classList.add('hidden');
    showCprToast(`✓ ${chCode(tgt.idx)} SOURCE → ${x32SrcLabel(id)}`);
    NG.renderAll();
  });
}

function wireNav() {
  $$('#railTop .rb[data-view], #railBot .rb[data-view]').forEach(b => {
    b.onclick = () => {
      const vw = b.dataset.view;
      if (vw === 'mixer') {
        setView('mixer');
        return;
      }
      if (S.view === vw && !app.classList.contains('is-phone')) {
        // Aktif DSP butonuna ikinci kez dokununca birleşik MIXER görünümüne dön
        setView('mixer');
        return;
      }
      const caps = NG.getTargetCaps(getSelTarget());
      if (caps[vw] === false) return;
      setView(vw);
    };
  });
  $$('#tabs .tab').forEach(b => b.onclick = () => NG.setScreen(b.dataset.screen));
  $('#phBack').onclick = () => NG.setScreen('processing');
  const stepTarget = dir => {
    const t = getSelTarget();
    const bn = (S.buses && S.buses.length) || 6;
    if (t.kind === 'bus') selectTarget('bus', (t.idx + bn + dir) % bn);
    else if (t.kind === 'fx') selectTarget('fx', (t.idx + 4 + dir) % 4);
    else if (t.kind === 'main') selectTarget('bus', dir > 0 ? 0 : bn - 1);
    else { const n = S.ch.length; selectTarget('ch', (S.sel + n + dir) % n); syncBank(); }
  };
  $('#prevCh').onclick = () => stepTarget(-1);
  $('#nextCh').onclick = () => stepTarget(1);

  const stripBox = $('#strips');
  let scrollPtrId = null, startX = 0, startY = 0, scrollLeft = 0;
  stripBox.addEventListener('pointerdown', e => {
    if (scrollPtrId !== null || e.target.closest('.ftrack,.mute,.pafl')) return;
    scrollPtrId = e.pointerId; stripBox.dataset.dragged = '0'; stripBox.classList.add('scrolling');
    startX = e.pageX; startY = e.pageY; scrollLeft = stripBox.scrollLeft;
  });
  window.addEventListener('pointermove', e => {
    if (scrollPtrId === null || e.pointerId !== scrollPtrId) return;
    const dx = e.pageX - startX;
    const dy = e.pageY - startY;
    if (Math.abs(dx) > 10) {
      stripBox.dataset.dragged = '1';
      stripBox.scrollLeft = scrollLeft - dx;
    } else if (Math.abs(dy) >= 6) {
      stripBox.dataset.dragged = '1';
    }
  });
  const endStripScroll = e => {
    if (scrollPtrId === null || e.pointerId !== scrollPtrId) return;
    scrollPtrId = null; stripBox.classList.remove('scrolling');
    setTimeout(() => { stripBox.dataset.dragged = '0'; }, 30);
  };
  window.addEventListener('pointerup', endStripScroll);
  window.addEventListener('pointercancel', endStripScroll);
  // Masaüstü fare tekerleğiyle kanal bankasında pürüzsüz yatay kaydırma
  stripBox.addEventListener('wheel', e => {
    if (stripBox.scrollWidth <= stripBox.clientWidth) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (delta !== 0) {
      e.preventDefault();
      stripBox.scrollLeft += delta;
    }
  }, { passive: false });

  $$('#railBot [data-layer]').forEach(b => b.onclick = () => {
    const lyr = b.dataset.layer;
    $$('#railBot [data-layer]').forEach(x => x.classList.toggle('on', x === b));
    if (['inputs', 'mix', 'fx', 'mg', 'dca', 'c1', 'c2', 'c3'].includes(lyr)) {
      if (lyr !== 'dca') G.dcaSpill = -1;
      S.layer = lyr;
      const isPhone = app.classList.contains('is-phone');
      const canDsp = !NG.Access || NG.Access.canDsp();
      if (lyr === 'mg') {
        if (!isPhone && canDsp && S.view === 'mixer') {
          const mgMax = (G.mgMute && G.mgMute.length) ? G.mgMute.length : 4;
          const idx = (lastMgEditIdx >= 0 && lastMgEditIdx < mgMax) ? lastMgEditIdx : 0;
          grpEditAutoFromMixer = true;
          openGrpEdit('mg', idx, { forceOpen: true });
        }
      } else if (grpEditAutoFromMixer && S.view === 'grpedit' && S.grpEdit && S.grpEdit.kind === 'mg') {
        grpEditAutoFromMixer = false;
        S.grpEdit = null;
        setView('mixer');
      }
      NG.buildStrips();
      NG.renderAll();
    }
  });

  $('#clrPafl').onclick = () => {
    S.ch.forEach(c => c.pafl = false);
    G.mpafl = false; G.busPafl.fill(false); G.fxPafl.fill(false);
    if (G.fxSendPafl) G.fxSendPafl.fill(false);
    if (NG.MixerBridge) NG.MixerBridge.clearSolo();
    renderStrips();
  };
  const ensureSolo = () => {
    if (!S.solo) S.solo = { active: false, keySolo: false, levelDb: 0, source: 3, sourceTrimDb: 0, dim: false, dimAttDb: -20, mono: false };
    return S.solo;
  };
  const xrSoloLvEl = $('#xrSoloLv');
  if (xrSoloLvEl) {
    xrSoloLvEl.oninput = e => {
      const s = ensureSolo();
      s.levelDb = Number(e.target.value);
      if ($('#xrSoloLvVal')) $('#xrSoloLvVal').textContent = (s.levelDb <= -59.5 ? '-∞ dB' : (s.levelDb > 0 ? '+' : '') + s.levelDb.toFixed(1) + ' dB');
      if (NG.MixerBridge && NG.MixerBridge.setSolo) NG.MixerBridge.setSolo({ levelDb: s.levelDb <= -59.5 ? -100 : s.levelDb });
    };
  }
  const xrSoloSrcBtn = $('#xrSoloSrcBtn');
  if (xrSoloSrcBtn) {
    xrSoloSrcBtn.onclick = () => {
      const s = ensureSolo();
      s.source = ((s.source | 0) + 1) % 15;
      if (NG.MixerBridge && NG.MixerBridge.setSolo) NG.MixerBridge.setSolo({ source: s.source });
      renderControls();
    };
  }
  const xrSoloDimBtn = $('#xrSoloDimBtn');
  if (xrSoloDimBtn) {
    xrSoloDimBtn.onclick = () => {
      const s = ensureSolo();
      s.dim = !s.dim;
      if (NG.MixerBridge && NG.MixerBridge.setSolo) NG.MixerBridge.setSolo({ dim: s.dim });
      renderControls();
    };
  }
  const xrSoloMonoBtn = $('#xrSoloMonoBtn');
  if (xrSoloMonoBtn) {
    xrSoloMonoBtn.onclick = () => {
      const s = ensureSolo();
      s.mono = !s.mono;
      if (NG.MixerBridge && NG.MixerBridge.setSolo) NG.MixerBridge.setSolo({ mono: s.mono });
      renderControls();
    };
  }
  const rtaPosBtnEl = $('#rtaPosBtn');
  if (rtaPosBtnEl) {
    rtaPosBtnEl.onclick = () => {
      G.rtaPost = (G.rtaPost === false);
      if (NG.MixerBridge && NG.MixerBridge.setRtaPos) NG.MixerBridge.setRtaPos(G.rtaPost);
      renderControls();
    };
  }
  $('#safeMute').onclick = () => { S.safeMute = !S.safeMute; $('#safeMute').classList.toggle('on', S.safeMute); renderStrips(); };
  if ($('#btnReset')) {
    $('#btnReset').onclick = () => {
      const t = getSelTarget();
      const obj = cur();
      const keep = { name: obj.name, color: obj.color, icon: obj.icon };
      if (t.kind === 'bus') {
        Object.assign(obj, NG.mkBus(t.idx), keep);
        if (NG.MixerBridge) {
          NG.MixerBridge.syncControlPath(t.idx, 'pan', obj.pan, 'bus');
          NG.MixerBridge.setMainAssign(t.idx, obj.lrAssign, 'bus');
          NG.MixerBridge.setChannelInsert(t.idx, false, -1, 'bus');
        }
      } else if (t.kind === 'fx') {
        Object.assign(obj, NG.mkFxRet(t.idx), keep);
        if (NG.MixerBridge) {
          NG.MixerBridge.syncControlPath(t.idx, 'pan', obj.pan, 'fx');
          NG.MixerBridge.setMainAssign(t.idx, obj.lrAssign, 'fx');
        }
      } else if (t.kind === 'main') {
        Object.assign(obj, NG.mkMainLr(), keep);
        if (NG.MixerBridge) {
          NG.MixerBridge.syncControlPath(0, 'pan', obj.pan, 'main');
          NG.MixerBridge.setChannelInsert(0, false, -1, 'main');
        }
      } else {
        Object.assign(obj, mkCh(S.sel, keep));
        if (NG.MixerBridge) NG.MixerBridge.pushFullChannel(S.sel, obj);
      }
      NG.renderAll();
    };
  }
  const cprMenuBtn = $('#cprMenuBtn');
  if (cprMenuBtn) cprMenuBtn.onclick = () => openCprModal();
  const clipChipEl = $('#clipChip');
  if (clipChipEl) clipChipEl.onclick = e => {
    if (e.target.closest('#clipChipClr')) return;
    openCprModal();
  };
  const clipClrEl = $('#clipChipClr');
  if (clipClrEl) clipClrEl.onclick = e => {
    e.stopPropagation();
    if (isCprAllowedView()) {
      clipByBlock[S.view] = null;
      updateCopyPasteBar();
      showCprToast('Hafıza temizlendi');
    }
  };
  const chTitleEl = $('#chTitle');
  if (chTitleEl) {
    let lastHdrClickTs = 0;
    chTitleEl.addEventListener('click', () => {
      const now = performance.now();
      if (now - lastHdrClickTs < 460) {
        lastHdrClickTs = 0;
        openCprModal();
      } else {
        lastHdrClickTs = now;
      }
    });
    chTitleEl.addEventListener('contextmenu', e => {
      if (!isCprAllowedView()) return;
      e.preventDefault();
      openCprModal();
    });
  }
  const cprModal = $('#cprModal');
  if (cprModal) {
    cprModal.onclick = e => { if (e.target === cprModal) closeCprModal(); };
    $('#cprClose').onclick = () => closeCprModal();
    $('#cprCopy').onclick = () => { copyActiveBlock(); closeCprModal(); };
    $('#cprPaste').onclick = () => { pasteActiveBlock(); closeCprModal(); };
    $('#cprReset').onclick = () => { resetActiveBlock(); closeCprModal(); };
  }
  updateCopyPasteBar();
  if ($('#gateReset')) {
    $('#gateReset').onclick = () => {
      const tgt = getSelTarget();
      Object.assign(cur().gate, mkCh(S.sel).gate);
      if (NG.MixerBridge) NG.MixerBridge.setGate(S.sel, cur().gate, true);
      mirrorBlockToPartner(tgt, 'gate');
      NG.renderAll();
    };
  }
  $('#compReset').onclick = () => {
    const tgt = getSelTarget();
    Object.assign(cur().comp, mkCh(S.sel).comp);
    if (NG.MixerBridge) NG.MixerBridge.setComp(tgt.idx, cur().comp, true, tgt.kind);
    mirrorBlockToPartner(tgt, 'comp');
    NG.renderAll();
  };
  const quGatePresetMap = {
    vocal:  { on: true, thr: -46, range: 18, att: 8,  hold: 120, rel: 320 },
    speech: { on: true, thr: -42, range: 24, att: 6,  hold: 160, rel: 280 },
    kick:   { on: true, thr: -34, range: 45, att: 1,  hold: 60,  rel: 140 },
    tom:    { on: true, thr: -38, range: 35, att: 2,  hold: 85,  rel: 260 }
  };
  $$('#quGatePresets [data-qugpre]').forEach(btn => {
    btn.onclick = () => {
      const p = quGatePresetMap[btn.dataset.qugpre];
      if (!p) return;
      const tgt = getSelTarget();
      Object.assign(cur().gate, p, { mode: 'GATE' });
      if (NG.MixerBridge) NG.MixerBridge.setGate(S.sel, cur().gate, true);
      mirrorBlockToPartner(tgt, 'gate');
      NG.renderAll();
      showCprToast(`✓ Qu-24 Gate Preset: ${btn.dataset.qugpre.toUpperCase()}`);
    };
  });
  const btnJumpDk = $('#btnJumpDucker');
  if (btnJumpDk) btnJumpDk.onclick = () => setView('ducker');
  const setDuckerGang = isGang => {
    const obj = cur();
    if (!obj.ducker && NG.mkDucker) obj.ducker = NG.mkDucker();
    obj.ducker.gang = !!isGang;
    if (obj.ducker.gang) {
      // Mevcut bir Gang üyesi varsa ayarlarını miras al, yoksa bu kanalın ayarlarını yay
      const existing = (S.ch || []).find(ch => ch && ch !== obj && ch.ducker && ch.ducker.gang);
      if (existing) {
        const d = existing.ducker;
        obj.ducker.trigger = d.trigger;
        obj.ducker.thr = d.thr;
        obj.ducker.depth = d.depth;
        obj.ducker.att = d.att;
        obj.ducker.hold = d.hold;
        obj.ducker.rel = d.rel;
      } else {
        syncQuDuckerGang(obj);
      }
    }
    const tgt = getSelTarget();
    if (NG.MixerBridge) NG.MixerBridge.syncControlPath(tgt.idx, 'ducker.gang', obj.ducker.gang, tgt.kind);
    NG.renderAll();
  };
  if ($('#dkModeSingle')) $('#dkModeSingle').onclick = () => setDuckerGang(false);
  if ($('#dkModeGang')) $('#dkModeGang').onclick = () => setDuckerGang(true);
  const dkGangPick = $('#dkGangPickBtn');
  if (dkGangPick) {
    dkGangPick.onclick = () => {
      const modal = ensureScPickModal();
      const renderGangModal = () => {
        const curObj = cur();
        if (!curObj.ducker && NG.mkDucker) curObj.ducker = NG.mkDucker();
        const caps = NG.getMixerCaps ? NG.getMixerCaps() : { monoCh: 24, totalCh: 27 };
        const chBtns = Array.from({ length: S.ch.length }, (_, i) => {
          const ch = S.ch[i];
          if (!ch.ducker && NG.mkDucker) ch.ducker = NG.mkDucker();
          const on = !!ch.ducker.gang;
          return `<button type="button" class="scpk-ch${on ? ' on' : ''}" data-gch="${i}" style="--cc:${ch.color || '#2ee673'}">
            <b>${chCode(i)}</b><span>${esc(ch.name || chCode(i))}</span>
          </button>`;
        }).join('');
        const grpIdxs = S.mixer === 'qu24' ? [7, 8] : [];
        const grpBtns = grpIdxs.map(bi => {
          const bo = S.buses && S.buses[bi];
          if (!bo) return '';
          if (!bo.ducker && NG.mkDucker) bo.ducker = NG.mkDucker();
          const on = !!bo.ducker.gang;
          const bLbl = NG.getBusCode ? NG.getBusCode(bi) : ('BUS ' + (bi + 1));
          return `<button type="button" class="scpk-bus${on ? ' on' : ''}" data-gbus="${bi}">
            <b>${bLbl}</b><span>${esc(bo.name || bLbl)}</span>
          </button>`;
        }).join('');
        modal.innerHTML = `
          <div class="scpk-win" role="dialog" aria-modal="true">
            <div class="scpk-head">
              <div>
                <b>🎛 QU-24 DUCKER GANG · KANALLARI SEÇ</b>
                <small>GANG'e alınan tüm kanallar aynı tetik kaynağı, Threshold, Depth ve Attack/Hold/Release ile birlikte kısılır</small>
              </div>
              <button type="button" class="scpk-x" id="scpkClose">✓ TAMAM</button>
            </div>
            <div class="scpk-sub">GİRİŞ KANALLARI (CH1–CH${caps.monoCh} · ST1–ST3) — ÇOKLU SEÇİM</div>
            <div class="scpk-chgrid">${chBtns}</div>
            ${grpBtns ? `<div class="scpk-sub">STEREO GRUPLAR (GRP 1-2 · GRP 3-4)</div><div class="scpk-busgrid">${grpBtns}</div>` : ''}
          </div>`;
        const closeBtn = $('#scpkClose', modal);
        if (closeBtn) closeBtn.onclick = () => modal.classList.add('hidden');
        modal.querySelectorAll('[data-gch]').forEach(btn => {
          btn.onclick = () => {
            const ci = +btn.dataset.gch;
            const ch = S.ch[ci];
            if (!ch) return;
            if (!ch.ducker && NG.mkDucker) ch.ducker = NG.mkDucker();
            ch.ducker.gang = !ch.ducker.gang;
            if (ch.ducker.gang) {
              ch.ducker.on = true;
              syncQuDuckerGang(curObj);
            }
            if (NG.MixerBridge) NG.MixerBridge.syncControlPath(ci, 'ducker.gang', ch.ducker.gang, 'ch');
            NG.renderAll();
            renderGangModal();
          };
        });
        modal.querySelectorAll('[data-gbus]').forEach(btn => {
          btn.onclick = () => {
            const bi = +btn.dataset.gbus;
            const bo = S.buses && S.buses[bi];
            if (!bo) return;
            if (!bo.ducker && NG.mkDucker) bo.ducker = NG.mkDucker();
            bo.ducker.gang = !bo.ducker.gang;
            if (bo.ducker.gang) {
              bo.ducker.on = true;
              syncQuDuckerGang(curObj);
            }
            if (NG.MixerBridge) NG.MixerBridge.syncControlPath(bi, 'ducker.gang', bo.ducker.gang, 'bus');
            NG.renderAll();
            renderGangModal();
          };
        });
      };
      renderGangModal();
      modal.classList.remove('hidden');
    };
  }
  $$('#quPreSrcBox [data-qupresrc]').forEach(btn => {
    btn.onclick = () => {
      const mode = btn.dataset.qupresrc;
      const tgt = getSelTarget();
      if (tgt.kind !== 'ch' || !S.qu24) return;
      if (!Array.isArray(S.qu24.chSrc)) S.qu24.chSrc = Array(S.ch.length).fill('local');
      S.qu24.chSrc[tgt.idx] = mode;
      if (S.ch[tgt.idx]) S.ch[tgt.idx].src = mode === 'usb' ? 'USB B' : (mode === 'dsnake' ? 'dSNAKE' : 'LOCAL XLR');
      if (NG.MixerBridge && NG.MixerBridge.setQuChInputSource) NG.MixerBridge.setQuChInputSource(tgt.idx, mode);
      NG.renderAll();
      if (S.screen === 'routing' && NG.renderRouting) NG.renderRouting();
      showCprToast(`${chCode(tgt.idx)} → ${mode === 'dsnake' ? 'dSNAKE' : (mode === 'usb' ? ('USB (' + (S.qu24.usbGlobal === 'usbb' ? 'USB-B' : 'Qu-Drive') + ')') : 'LOCAL XLR')}`);
    };
  });
  $$('#quPreSrcBox [data-qugusb]').forEach(btn => {
    btn.onclick = () => {
      if (!S.qu24) return;
      S.qu24.usbGlobal = btn.dataset.qugusb === 'usbb' ? 'usbb' : 'qudrive';
      if (NG.MixerBridge && NG.MixerBridge.setQuGlobalUsbSource) NG.MixerBridge.setQuGlobalUsbSource(S.qu24.usbGlobal);
      NG.renderAll();
      if (S.screen === 'routing' && NG.renderRouting) NG.renderRouting();
      showCprToast(`Global USB Source: ${S.qu24.usbGlobal === 'usbb' ? 'USB-B (PC / DAW)' : 'Qu-Drive (USB Disk)'}`);
    };
  });
  $$('#quOutPrePostSeg [data-qumixpp]').forEach(btn => {
    btn.onclick = () => {
      const tgt = getSelTarget();
      if (tgt.kind !== 'bus' || !S.buses[tgt.idx]) return;
      const pp = btn.dataset.qumixpp === 'POST' ? 'POST' : 'PRE';
      S.buses[tgt.idx].quPrePost = pp;
      const tapVal = pp === 'POST' ? 'POST-FD' : 'PRE-FD';
      S.ch.forEach((ch, ci) => {
        if (ch.sends && ch.sends.bus && ch.sends.bus[tgt.idx]) {
          ch.sends.bus[tgt.idx].tap = tapVal;
          if (NG.MixerBridge && NG.MixerBridge.setSendTap) NG.MixerBridge.setSendTap(ci, tgt.idx + 1, tapVal);
        }
      });
      NG.renderAll();
      showCprToast(`${NG.getTargetCode(tgt)} → Tüm kanallar ${pp === 'POST' ? 'POST-FADE' : 'PRE-FADE (MON)'}`);
    };
  });
  $$('#quOutTapSeg [data-qumixtap]').forEach(btn => {
    btn.onclick = () => {
      const tgt = getSelTarget();
      if (tgt.kind !== 'bus' || !S.buses[tgt.idx]) return;
      const tp = btn.dataset.qumixtap;
      S.buses[tgt.idx].quSendTap = tp;
      NG.renderAll();
      showCprToast(`${NG.getTargetCode(tgt)} Kanal Tap → ${tp}`);
    };
  });
  $$('#quOutGrpSeg [data-qugrpmode]').forEach(btn => {
    btn.onclick = () => {
      const tgt = getSelTarget();
      if (tgt.kind !== 'bus' || !S.buses[tgt.idx]) return;
      const gm = btn.dataset.qugrpmode === 'MIX' ? 'MIX' : 'SUBGROUP';
      S.buses[tgt.idx].quGrpMode = gm;
      NG.renderAll();
      showCprToast(`${NG.getTargetCode(tgt)} Modu → ${gm === 'MIX' ? 'MIX / AUX (Seviyeli)' : 'SUBGROUP (LR)'}`);
    };
  });
  if ($('#dkReset')) {
    $('#dkReset').onclick = () => {
      const obj = cur();
      const tgt = getSelTarget();
      obj.ducker = NG.mkDucker ? NG.mkDucker() : { on: false, gang: false, trigger: 'CH01', thr: -30, depth: 18, att: 'FAST', hold: 'MED', rel: 'MED' };
      if (NG.MixerBridge) NG.MixerBridge.setDucker(tgt.idx, obj.ducker, true, tgt.kind);
      NG.renderAll();
      showCprToast('↺ Qu-24 Ducker sıfırlandı');
    };
  }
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
NG.selectChannel = idx => {
  if (!S || !Array.isArray(S.ch) || !S.ch.length) return;
  const i = clamp(Number(idx) || 0, 0, S.ch.length - 1);
  selectTarget('ch', i);
  syncBank();
};

/* ---------------- Başlat ---------------- */
const runBootStep = (name, fn) => {
  try { fn(); } catch (err) { console.error('[NG BOOT]', name, err); }
};
runBootStep('loadSaved', () => {
  if (NG.MixerBridge && typeof NG.MixerBridge._loadSaved === 'function') {
    NG.MixerBridge._loadSaved();
    const savedDrv = NG.MixerBridge.driverId;
    if (savedDrv && savedDrv !== 'xr18' && typeof NG.applyMixerLayout === 'function') {
      NG.applyMixerLayout(savedDrv, { silent: true });
    }
  }
});
runBootStep('buildStatic', () => buildStatic());
runBootStep('buildStrips', () => NG.buildStrips());
runBootStep('wireControls', () => wireControls());
runBootStep('wireNav', () => wireNav());
const libRailBtn = $('#btnRailLib');
if (libRailBtn) {
  libRailBtn.onclick = () => {
    if (NG.ChannelLibrary && typeof NG.ChannelLibrary.open === 'function') {
      NG.ChannelLibrary.open({ chIdx: S.sel || 0 });
    }
  };
}
runBootStep('wireModal', () => wireModal());
runBootStep('updateTopMixerChip', () => updateTopMixerChip());
runBootStep('renderMaster', () => renderMaster());
runBootStep('applyVisibleFaders', () => NG.applyVisibleFaders(S.settings?.system?.visibleFaders));
runBootStep('setView', () => setView('mixer'));
requestAnimationFrame(tick);

/* ---------------- Automix (16-CH Gain Sharing · X / Y) ---------------- */
const AX_COLS = ['#1ec8ff', '#2ee673', '#f5b82e', '#ff9f1c', '#c97aff', '#26a3ff', '#2ecc71', '#ff6b74'];
const axPhys = Array.from({ length: 16 }, () => ({ bar: 0, barVel: 0, ball: 0, ballVel: 0, dispDb: 0 }));
let axLastNow = 0;

function ensureAutomixState() {
  if (!S.automix) S.automix = { xOn: true, yOn: true, on: true, bank: 0 };
  if (typeof S.automix.xOn !== 'boolean') S.automix.xOn = S.automix.on !== false;
  if (typeof S.automix.yOn !== 'boolean') S.automix.yOn = S.automix.on !== false;
  S.automix.on = !!(S.automix.xOn || S.automix.yOn);
  if (!S.automix.pro || typeof S.automix.pro !== 'object') {
    S.automix.pro = {
      followFader: false,
      followThr: -30,
      muteAutoOut: false,
      chairmanOn: false,
      chairmanChs: [0],
      chairmanDropDb: -6,
      savedWeights: null,
      profiles: [
        { name: 'KÜRSÜ', data: null },
        { name: 'PANEL', data: null },
        { name: 'SORU-CEVAP', data: null }
      ]
    };
  }
  const pro = S.automix.pro;
  if (typeof pro.followFader !== 'boolean') pro.followFader = false;
  if (![-20, -30, -40].includes(pro.followThr)) pro.followThr = -30;
  if (typeof pro.muteAutoOut !== 'boolean') pro.muteAutoOut = false;
  if (typeof pro.chairmanOn !== 'boolean') pro.chairmanOn = false;
  if (!Array.isArray(pro.chairmanChs)) pro.chairmanChs = [0];
  if (pro.chairmanDropDb !== -6 && pro.chairmanDropDb !== -12) pro.chairmanDropDb = -6;
  if (!Array.isArray(pro.profiles) || pro.profiles.length !== 3) {
    const defNames = ['KÜRSÜ', 'PANEL', 'SORU-CEVAP'];
    pro.profiles = defNames.map((nm, i) => (pro.profiles && pro.profiles[i]) ? pro.profiles[i] : { name: nm, data: null });
  }
  S.ch.forEach((c, idx) => {
    if (typeof c.amixW !== 'number') c.amixW = 0;
    if (idx < 16 && !c.color) c.color = AX_COLS[idx % AX_COLS.length];
  });
  return S.automix;
}

function getAmixLimit() {
  return S.mixer === 'x32' ? 8 : 16;
}

function getAmixMaxWeight() {
  return S.mixer === 'qu24' ? 15 : 12;
}

function setAxExpanded(on) {
  const c = $('#center');
  if (!c) return;
  const want = !!on && !app.classList.contains('is-phone') && S.view === 'automix';
  const was = c.classList.contains('ax-expanded');
  if (was !== want) c.classList.toggle('ax-expanded', want);
  const btn = $('#axProBtn');
  if (btn) {
    const lbl = $('.ax-pro-lbl', btn);
    if (lbl) lbl.textContent = want ? '▴ FADERLAR' : '▾ PRO';
    btn.classList.toggle('exp', want);
    btn.title = want ? 'Normal 50/50 fader düzenine dön' : 'PRO AMM otomasyon, moderatör ve profil panelini aç';
  }
}

/* ---- Olay Tabanlı PRO AMM Motoru (tick() içi 0 yük) ---- */
function evalAutomixAutoOutForCh(chIdx) {
  const limit = getAmixLimit();
  if (chIdx < 0 || chIdx >= limit) return false;
  const c = S.ch[chIdx];
  if (!c) return false;
  const pro = ensureAutomixState().pro;
  const mutedCond = !!(pro.muteAutoOut && isChMutedForAmix(c));
  const faderDb = typeof c.db === 'number' ? c.db : 0;
  const faderCond = !!(pro.followFader && faderDb <= (pro.followThr ?? -30));
  const shouldSuspend = mutedCond || faderCond;

  if (shouldSuspend) {
    if (c.amix) {
      c._amixSuspendedGrp = c.amix;
      c.amix = '';
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(chIdx, '');
      return true;
    }
    return false;
  }
  if (!c.amix && c._amixSuspendedGrp) {
    const restGrp = c._amixSuspendedGrp;
    c._amixSuspendedGrp = '';
    c.amix = restGrp;
    if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(chIdx, restGrp);
    return true;
  }
  return false;
}

function evalAllAutomixAutoOut() {
  const limit = getAmixLimit();
  let changed = false;
  for (let i = 0; i < limit; i++) {
    if (evalAutomixAutoOutForCh(i)) changed = true;
  }
  if (changed && S.screen === 'processing' && S.view === 'automix') {
    NG.syncAutomixUi();
  }
  return changed;
}

NG.onAutomixChannelEvent = function(kind, idx) {
  const pro = ensureAutomixState().pro;
  if (!pro.followFader && !pro.muteAutoOut) return;
  let changed = false;
  if (kind === 'mg') {
    const limit = getAmixLimit();
    for (let i = 0; i < limit; i++) {
      const c = S.ch[i];
      if (c && c.mg && c.mg[idx]) {
        if (evalAutomixAutoOutForCh(i)) changed = true;
      }
    }
  } else {
    changed = evalAutomixAutoOutForCh(idx);
  }
  if (changed && S.screen === 'processing' && S.view === 'automix') {
    NG.syncAutomixUi();
  }
};

function applyChairmanWeights() {
  const ax = ensureAutomixState();
  const pro = ax.pro;
  const limit = getAmixLimit();
  const maxW = getAmixMaxWeight();
  const isQu24 = S.mixer === 'qu24';
  const chairs = (pro.chairmanChs || []).filter(i => i >= 0 && i < limit).slice(0, 2);
  if (!chairs.length) return false;

  const chairSet = new Set(chairs);
  const chairPools = new Set();
  chairs.forEach(ci => {
    const ch = S.ch[ci];
    if (ch && ch.amix) chairPools.add(isQu24 ? 'X' : ch.amix);
  });
  const dropDb = pro.chairmanDropDb === -12 ? -12 : -6;

  for (let i = 0; i < limit; i++) {
    const c = S.ch[i];
    if (!c) continue;
    let targetW = null;
    if (chairSet.has(i)) {
      targetW = maxW;
    } else if (c.amix) {
      const pool = isQu24 ? 'X' : c.amix;
      if (chairPools.size === 0 || chairPools.has(pool)) {
        targetW = dropDb;
      } else if (pro.savedWeights && typeof pro.savedWeights[i] === 'number') {
        targetW = pro.savedWeights[i];
      }
    } else if (pro.savedWeights && typeof pro.savedWeights[i] === 'number') {
      targetW = pro.savedWeights[i];
    }
    if (targetW !== null && Math.abs((c.amixW || 0) - targetW) > 0.01) {
      c.amixW = targetW;
      if (NG.MixerBridge) NG.MixerBridge.setAutomixWeight(i, targetW);
    }
  }
  return true;
}

function setChairmanMode(wantOn) {
  const ax = ensureAutomixState();
  const pro = ax.pro;
  const limit = getAmixLimit();

  if (wantOn) {
    const chairs = (pro.chairmanChs || []).filter(i => i >= 0 && i < limit).slice(0, 2);
    if (!chairs.length) {
      showCprToast('⚠ Önce en az 1 moderatör kanalı seçin');
      return;
    }
    if (!pro.chairmanOn) {
      const backup = {};
      for (let i = 0; i < limit; i++) {
        if (S.ch[i]) backup[i] = typeof S.ch[i].amixW === 'number' ? S.ch[i].amixW : 0;
      }
      pro.savedWeights = backup;
      pro.chairmanOn = true;
    }
    applyChairmanWeights();
    showCprToast(`🎙 Chairman aktif (${chairs.map(i => chCode(i)).join(' & ')})`);
  } else {
    pro.chairmanOn = false;
    if (pro.savedWeights && typeof pro.savedWeights === 'object') {
      for (let i = 0; i < limit; i++) {
        const c = S.ch[i];
        if (!c || typeof pro.savedWeights[i] !== 'number') continue;
        const orig = pro.savedWeights[i];
        if (Math.abs((c.amixW || 0) - orig) > 0.01) {
          c.amixW = orig;
          if (NG.MixerBridge) NG.MixerBridge.setAutomixWeight(i, orig);
        }
      }
    }
    pro.savedWeights = null;
    showCprToast('🎙 Chairman kapatıldı · ağırlıklar geri yüklendi');
  }
  NG.syncAutomixUi();
}

function saveAutomixProfile(slotIdx) {
  const ax = ensureAutomixState();
  const pro = ax.pro;
  const prof = pro.profiles[slotIdx];
  if (!prof) return;
  const limit = getAmixLimit();
  const channels = [];
  for (let i = 0; i < limit; i++) {
    const c = S.ch[i];
    const grp = c ? (c.amix || c._amixSuspendedGrp || '') : '';
    const w = (pro.chairmanOn && pro.savedWeights && typeof pro.savedWeights[i] === 'number')
      ? pro.savedWeights[i]
      : (c ? (c.amixW || 0) : 0);
    channels.push({ amix: grp, amixW: w });
  }
  prof.data = {
    xOn: !!ax.xOn,
    yOn: !!ax.yOn,
    limit,
    channels,
    savedAt: Date.now()
  };
  if (typeof NG.saveAutomixPro === 'function') NG.saveAutomixPro();
  const cnt = channels.filter(x => x.amix).length;
  showCprToast(`💾 ${prof.name} profili kaydedildi (${cnt} CH)`);
  NG.syncAutomixUi();
}

function loadAutomixProfile(slotIdx) {
  const ax = ensureAutomixState();
  const pro = ax.pro;
  const prof = pro.profiles[slotIdx];
  if (!prof || !prof.data || !Array.isArray(prof.data.channels)) {
    showCprToast(`⚠ ${prof ? prof.name : 'Profil'} slotu henüz boş`);
    return;
  }
  if (pro.chairmanOn) {
    pro.chairmanOn = false;
    pro.savedWeights = null;
  }
  const d = prof.data;
  const isQu24 = S.mixer === 'qu24';
  const limit = getAmixLimit();
  const maxW = getAmixMaxWeight();

  if (ax.xOn !== !!d.xOn) {
    ax.xOn = !!d.xOn;
    if (NG.MixerBridge) NG.MixerBridge.setAutomixGroupEnable('X', ax.xOn);
  }
  if (!isQu24 && ax.yOn !== !!d.yOn) {
    ax.yOn = !!d.yOn;
    if (NG.MixerBridge) NG.MixerBridge.setAutomixGroupEnable('Y', ax.yOn);
  }
  ax.on = !!(ax.xOn || ax.yOn);

  for (let i = 0; i < limit; i++) {
    const c = S.ch[i];
    if (!c) continue;
    c._amixSuspendedGrp = '';
    const item = d.channels[i] || { amix: '', amixW: 0 };
    const newGrp = isQu24 ? (item.amix ? 'X' : '') : (item.amix || '');
    const newW = clamp(Number(item.amixW) || 0, -maxW, maxW);
    if ((c.amix || '') !== newGrp) {
      c.amix = newGrp;
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(i, newGrp);
    }
    if (Math.abs((c.amixW || 0) - newW) > 0.01) {
      c.amixW = newW;
      if (NG.MixerBridge) NG.MixerBridge.setAutomixWeight(i, newW);
    }
  }
  if (pro.followFader || pro.muteAutoOut) evalAllAutomixAutoOut();
  showCprToast(`✓ ${prof.name} AMM profili yüklendi`);
  NG.syncAutomixUi();
  NG.renderControls();
}

function isChMutedForAmix(c) {
  if (!c) return true;
  const mgMuted = !!(c.mg && G.mgMute && c.mg.some((on, k) => on && G.mgMute[k]));
  return !!(c.mute || mgMuted || S.safeMute);
}

function isGroupEnabled(ax, grp) {
  if (grp === 'X') return !!ax.xOn;
  if (grp === 'Y') return !!ax.yOn;
  return false;
}

function applyWeightBarVisual(box, w, maxW = 12) {
  const span = Math.max(12, maxW || 12);
  const pct = clamp(((w + span) / (span * 2)) * 100, 0, 100);
  const valEl = $('.ax-wval', box);
  const fillEl = $('.ax-wfill', box);
  const thumbEl = $('.ax-wthumb', box);
  if (valEl) {
    valEl.textContent = `${w > 0 ? '+' : ''}${w.toFixed(1)}dB`;
    valEl.classList.toggle('pos', w > 0.05);
    valEl.classList.toggle('neg', w < -0.05);
  }
  if (fillEl) {
    fillEl.classList.toggle('neg', w < 0);
    if (Math.abs(w) < 0.05) {
      fillEl.style.left = '50%';
      fillEl.style.width = '0%';
    } else if (w > 0) {
      fillEl.style.left = '50%';
      fillEl.style.width = (pct - 50) + '%';
    } else {
      fillEl.style.left = pct + '%';
      fillEl.style.width = (50 - pct) + '%';
    }
  }
  if (thumbEl) thumbEl.style.left = clamp(pct, 5, 95) + '%';
}

NG.syncAutomixUi = function() {
  const host = $('#v-automix');
  if (!host || host.dataset.axBuilt !== '1') return;
  const ax = ensureAutomixState();
  const isX32 = S.mixer === 'x32';
  const isQu24 = S.mixer === 'qu24';
  const maxW = isQu24 ? 15 : 12;
  const amixLimit = isX32 ? 8 : 16;
  if (isX32 && ax.bank !== 0) ax.bank = 0;
  const startIdx = ax.bank === 0 ? 0 : 8;

  // Aktif mikserin gerçek Automix kanal sayısı (X32: 8-CH, XR18/Qu-24: 16-CH) üzerinden sayım
  let xAll = 0, yAll = 0, activeAll = 0, b0Cnt = 0, b1Cnt = 0;
  for (let i = 0; i < amixLimit; i++) {
    const c = S.ch[i];
    if (!c || !c.amix) continue;
    const effGrp = isQu24 ? 'X' : c.amix;
    if (effGrp === 'X') xAll++;
    else if (effGrp === 'Y') yAll++;
    if (i < 8) b0Cnt++; else b1Cnt++;
    if (isGroupEnabled(ax, effGrp) && !isChMutedForAmix(c)) activeAll++;
  }

  const xBtn = $('#axXOn', host);
  if (xBtn) {
    xBtn.classList.toggle('x-on', !!ax.xOn);
    xBtn.textContent = isQu24 ? (ax.xOn ? '● AMM ON' : '○ AMM OFF') : (ax.xOn ? '● X ON' : '○ X OFF');
  }
  const yBtn = $('#axYOn', host);
  if (yBtn) {
    yBtn.style.display = isQu24 ? 'none' : '';
    yBtn.classList.toggle('y-on', !!ax.yOn);
    yBtn.textContent = ax.yOn ? '● Y ON' : '○ Y OFF';
  }
  const allXBtn = $('#axAllX', host);
  if (allXBtn) allXBtn.textContent = isQu24 ? 'TÜMÜ IN' : 'TÜMÜ X';
  const splitBtn = $('#axSplitXY', host);
  if (splitBtn) splitBtn.style.display = isQu24 ? 'none' : '';
  const zeroWBtn = $('#axZeroW', host);
  if (zeroWBtn) zeroWBtn.textContent = isQu24 ? '↺ PRIO 0dB' : '↺ W 0dB';

  const bk0 = $('[data-axbank="0"]', host);
  const bk1 = $('[data-axbank="1"]', host);
  if (bk0) {
    bk0.classList.toggle('act', ax.bank === 0);
    bk0.innerHTML = `CH 1–8${b0Cnt ? `<em>(${b0Cnt})</em>` : ''}`;
  }
  if (bk1) {
    bk1.style.display = isX32 ? 'none' : '';
    bk1.classList.toggle('act', !isX32 && ax.bank === 1);
    bk1.innerHTML = `CH 9–16${b1Cnt ? `<em>(${b1Cnt})</em>` : ''}`;
  }

  const statEl = $('#axStat', host);
  if (statEl) {
    if (isQu24) {
      statEl.innerHTML = `<span>16-CH Qu-24 AMM</span><span class="sep">|</span><span class="sx">IN:${xAll}</span><span class="sep">|</span><span class="so">AKTİF:${activeAll}</span>`;
    } else {
      const amLbl = isX32 ? '8-CH X32 AMM' : '16-CH AMM';
      statEl.innerHTML = `<span>${amLbl}</span><span class="sep">|</span><span class="sx">X:${xAll}</span><span class="sep">|</span><span class="sy">Y:${yAll}</span><span class="sep">|</span><span class="so">AKTİF:${activeAll}</span>`;
    }
  }

  $$('.ax-card', host).forEach((card, slot) => {
    const idx = startIdx + slot;
    card.dataset.ch = idx;
    const c = S.ch[idx];
    if (!c) return;
    const grp = isQu24 ? (c.amix ? 'X' : '') : (c.amix || '');
    const grpOn = isGroupEnabled(ax, grp);
    const muted = isChMutedForAmix(c);
    const active = !!grp && grpOn && !muted;
    const hdrCol = c.color || AX_COLS[slot % AX_COLS.length];

    card.classList.toggle('grp-x', grp === 'X' && grpOn && !muted);
    card.classList.toggle('grp-y', !isQu24 && grp === 'Y' && grpOn && !muted);
    card.classList.toggle('is-off', !grp || !grpOn);
    card.classList.toggle('is-muted', muted);
    card.classList.toggle('is-sel', S.sel === idx);
    if (!active) card.classList.remove('is-lead');

    const hdr = $('.ax-hdr', card);
    if (hdr) {
      hdr.style.setProperty('--hc', hdrCol);
      $('b', hdr).textContent = chCode(idx);
      $('small', hdr).textContent = c.name || chCode(idx);
    }

    const xyWrap = $('.ax-xy', card);
    if (xyWrap) xyWrap.style.display = isQu24 ? 'none' : '';
    const bx = $('.ax-gbtn.gx', card);
    const by = $('.ax-gbtn.gy', card);
    if (bx) bx.classList.toggle('act', grp === 'X');
    if (by) by.classList.toggle('act', !isQu24 && grp === 'Y');

    const tog = $('.ax-tog', card);
    if (tog) {
      tog.classList.toggle('on-x', grp === 'X' && grpOn);
      tog.classList.toggle('on-y', !isQu24 && grp === 'Y' && grpOn);
      tog.classList.toggle('paused', !!grp && !grpOn);
      if (isQu24) {
        if (!grp) tog.textContent = '○ OUT';
        else if (!grpOn) tog.textContent = '⏸ PAUSE';
        else tog.textContent = '● IN';
      } else {
        if (!grp) tog.textContent = '○ OFF';
        else if (!grpOn) tog.textContent = `⏸ ${grp} PAUSE`;
        else tog.textContent = `● ON (${grp})`;
      }
    }

    const wBox = $('.ax-wbox', card);
    if (wBox) {
      const wLbl = $('.ax-wtop span:first-child', wBox);
      if (wLbl) wLbl.textContent = isQu24 ? 'PRIORITY' : 'WEIGHT';
      applyWeightBarVisual(wBox, clamp(c.amixW || 0, -maxW, maxW), maxW);
    }
  });

  // PRO AMM buton göstergesi ve genişletilmiş panel senkronu
  const pro = ax.pro;
  const proBtn = $('#axProBtn', host);
  if (proBtn) {
    const exp = !!($('#center') && $('#center').classList.contains('ax-expanded') && !app.classList.contains('is-phone'));
    const hasAuto = !!(pro.followFader || pro.muteAutoOut);
    const hasChair = !!pro.chairmanOn;
    proBtn.classList.toggle('exp', exp);
    proBtn.classList.toggle('has-auto', hasAuto && !hasChair);
    proBtn.classList.toggle('has-chair', hasChair);
    const lbl = $('.ax-pro-lbl', proBtn);
    if (lbl) lbl.textContent = exp ? '▴ FADERLAR' : '▾ PRO';
  }

  const proPanel = $('#axProPanel', host);
  if (proPanel) {
    const fBtn = $('#axProFollow', proPanel);
    if (fBtn) {
      fBtn.classList.toggle('on', !!pro.followFader);
      fBtn.textContent = pro.followFader ? '● FOLLOW FADER: AÇIK' : '○ FOLLOW FADER: KAPALI';
    }
    $$('[data-axthr]', proPanel).forEach(b => {
      b.classList.toggle('on', Number(b.dataset.axthr) === pro.followThr);
      b.classList.toggle('dim', !pro.followFader);
    });
    const mBtn = $('#axProMuteOut', proPanel);
    if (mBtn) {
      mBtn.classList.toggle('on', !!pro.muteAutoOut);
      mBtn.textContent = pro.muteAutoOut ? '● MUTE → AUTO-OUT: AÇIK' : '○ MUTE → AUTO-OUT: KAPALI';
    }
    const autoBadge = $('#axProAutoState', proPanel);
    if (autoBadge) {
      const anyAuto = !!(pro.followFader || pro.muteAutoOut);
      autoBadge.textContent = anyAuto ? 'AKTİF' : 'KAPALI';
      autoBadge.classList.toggle('on', anyAuto);
    }

    const cBtn = $('#axProChairBtn', proPanel);
    if (cBtn) {
      cBtn.classList.toggle('on', !!pro.chairmanOn);
      cBtn.textContent = pro.chairmanOn
        ? `● CHAIRMAN AKTİF (+${maxW} / ${pro.chairmanDropDb} dB)`
        : `○ CHAIRMAN KAPALI (+${maxW} dB)`;
    }
    $$('[data-axdrop]', proPanel).forEach(b => {
      b.classList.toggle('on', Number(b.dataset.axdrop) === pro.chairmanDropDb);
    });

    const chWrap = $('#axProChairChs', proPanel);
    if (chWrap) {
      if (Number(chWrap.dataset.limit) !== amixLimit) {
        chWrap.dataset.limit = String(amixLimit);
        chWrap.classList.toggle('lim8', amixLimit <= 8);
        chWrap.innerHTML = Array.from({ length: amixLimit }, (_, ci) =>
          `<button type="button" class="axp-ch" data-chairch="${ci}">CH${ci + 1}</button>`
        ).join('');
      }
      const validChairs = (pro.chairmanChs || []).filter(i => i >= 0 && i < amixLimit).slice(0, 2);
      $$('.axp-ch', chWrap).forEach(b => {
        const ci = Number(b.dataset.chairch);
        const isSel = validChairs.includes(ci);
        b.classList.toggle('on', isSel);
        const nm = (S.ch[ci] && S.ch[ci].name) ? S.ch[ci].name : ('CH' + (ci + 1));
        b.title = `CH${ci + 1} · ${nm}`;
      });
    }

    // 3 Hızlı AMM Profili özeti
    (pro.profiles || []).forEach((pf, pi) => {
      const row = $(`.axp-prof[data-pslot="${pi}"]`, proPanel);
      if (!row) return;
      const meta = $('.axp-pmeta', row);
      const loadBtn = $('[data-axpload]', row);
      const hasData = !!(pf && pf.data && Array.isArray(pf.data.channels));
      if (meta) {
        if (!hasData) {
          meta.textContent = 'BOŞ';
          meta.classList.remove('has');
        } else {
          const chs = pf.data.channels.slice(0, amixLimit);
          const cnt = chs.filter(x => x && x.amix).length;
          meta.textContent = `${cnt} CH`;
          meta.classList.add('has');
        }
      }
      if (loadBtn) loadBtn.disabled = !hasData;
    });
  }
};

NG.renderAutomixInto = function(sel) {
  const host = $(sel);
  if (!host) return;
  const ax = ensureAutomixState();

  if (host.dataset.axBuilt === '1') {
    NG.syncAutomixUi();
    NG.updateAutomixMeters(performance.now());
    return;
  }

  host.innerHTML = `
    <div class="ax-root">
      <div class="ax-top">
        <button type="button" class="ax-btn" id="axXOn" title="XR18 Automix X Grubu Aç/Kapa">● X ON</button>
        <button type="button" class="ax-btn" id="axYOn" title="XR18 Automix Y Grubu Aç/Kapa">● Y ON</button>
        <button type="button" class="ax-btn ax-act-x" id="axAllX">TÜMÜ X</button>
        <button type="button" class="ax-btn ax-act-xy" id="axSplitXY">1–4 X · 5–8 Y</button>
        <button type="button" class="ax-btn ax-act-off" id="axAllOff">TÜMÜ OFF</button>
        <button type="button" class="ax-btn ax-act-w" id="axZeroW" title="Ekrandaki 8 kanalın Weight değerini 0.0 dB yap">↺ W 0dB</button>
        <div class="ax-right">
          <div class="ax-banks">
            <button type="button" class="ax-bank" data-axbank="0">CH 1–8</button>
            <button type="button" class="ax-bank" data-axbank="1">CH 9–16</button>
          </div>
          <div class="ax-stat" id="axStat"></div>
          <button type="button" class="ax-btn ax-pro-btn" id="axProBtn" title="PRO AMM otomasyon, moderatör ve profil panelini aç"><i class="ax-pro-dot"></i><span class="ax-pro-lbl">▾ PRO</span></button>
        </div>
      </div>
      <div class="ax-grid">
        ${Array.from({ length: 8 }, (_, slot) => `
          <div class="ax-card" data-slot="${slot}">
            <button type="button" class="ax-hdr" title="Kanalı seç"><b>CH0${slot + 1}</b><small></small></button>
            <div class="ax-mid">
              <div class="ax-ctrl">
                <div class="ax-xy">
                  <button type="button" class="ax-gbtn gx" data-axgrp="X">X</button>
                  <button type="button" class="ax-gbtn gy" data-axgrp="Y">Y</button>
                </div>
                <div class="ax-scale" aria-hidden="true">
                  <span>0</span><span>-6</span><span>-12</span><span>-24</span>
                </div>
              </div>
              <div class="ax-meter">
                <div class="ax-mgrid"></div>
                <div class="ax-mfill"><i class="ax-msurf"></i></div>
                <div class="ax-mball"></div>
              </div>
            </div>
            <div class="ax-dbread">BYPASS</div>
            <button type="button" class="ax-tog">○ OFF</button>
            <div class="ax-wbox" title="Sürükle · Çift tıkla: 0.0 dB">
              <div class="ax-wtop"><span>WEIGHT</span><span class="ax-wval">0.0dB</span></div>
              <div class="ax-wtrack">
                <div class="ax-wrail"><s class="ax-wmid"></s><div class="ax-wfill"></div></div>
                <div class="ax-wthumb"></div>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
      <div class="ax-pro-panel" id="axProPanel">
        <div class="axp-col">
          <div class="axp-hd"><span>OTOMASYON</span><em class="axp-badge" id="axProAutoState">KAPALI</em></div>
          <div class="axp-row">
            <button type="button" class="axp-tog" id="axProFollow">○ FOLLOW FADER: KAPALI</button>
          </div>
          <div class="axp-thr-row">
            <span class="axp-lbl">EŞİK</span>
            <button type="button" class="axp-seg" data-axthr="-20">-20 dB</button>
            <button type="button" class="axp-seg" data-axthr="-30">-30 dB</button>
            <button type="button" class="axp-seg" data-axthr="-40">-40 dB</button>
          </div>
          <div class="axp-row">
            <button type="button" class="axp-tog" id="axProMuteOut">○ MUTE → AUTO-OUT: KAPALI</button>
          </div>
          <div class="axp-note">Fader eşik altına inince veya kanal/MG susturulunca AMM'den çıkarır, açılınca geri alır.</div>
        </div>
        <div class="axp-col">
          <div class="axp-hd">
            <span>MODERATÖR (CHAIRMAN)</span>
            <div class="axp-drop-grp">
              <button type="button" class="axp-seg" data-axdrop="-6">-6 dB</button>
              <button type="button" class="axp-seg" data-axdrop="-12">-12 dB</button>
            </div>
          </div>
          <button type="button" class="axp-chair-btn" id="axProChairBtn">○ CHAIRMAN KAPALI (+12 dB)</button>
          <div class="axp-ch-grid" id="axProChairChs"></div>
          <div class="axp-note">Maks. 2 moderatör kanalı · Kapatınca önceki ağırlıklar eksiksiz geri yüklenir.</div>
        </div>
        <div class="axp-col">
          <div class="axp-hd"><span>HIZLI AMM PROFİLLERİ</span><em class="axp-badge">SADECE AMM</em></div>
          <div class="axp-profs">
            ${(ax.pro.profiles || []).map((pf, pi) => `
              <div class="axp-prof" data-pslot="${pi}">
                <div class="axp-pinfo">
                  <span class="axp-pname">${pf.name}</span>
                  <span class="axp-pmeta">BOŞ</span>
                </div>
                <div class="axp-pacts">
                  <button type="button" class="axp-pbtn load" data-axpload="${pi}" disabled>YÜKLE</button>
                  <button type="button" class="axp-pbtn save" data-axpsave="${pi}">KAYDET</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
  host.dataset.axBuilt = '1';

  // Üst bar olayları (DOM yıkmadan anında 0ms güncelleme + XR18 OSC)
  $('#axXOn', host).onclick = () => {
    ax.xOn = !ax.xOn;
    ax.on = !!(ax.xOn || ax.yOn);
    if (NG.MixerBridge) NG.MixerBridge.setAutomixGroupEnable('X', ax.xOn);
    NG.syncAutomixUi();
  };
  $('#axYOn', host).onclick = () => {
    ax.yOn = !ax.yOn;
    ax.on = !!(ax.xOn || ax.yOn);
    if (NG.MixerBridge) NG.MixerBridge.setAutomixGroupEnable('Y', ax.yOn);
    NG.syncAutomixUi();
  };
  $('#axAllX', host).onclick = () => {
    const startIdx = ax.bank === 0 ? 0 : 8;
    for (let k = startIdx; k < startIdx + 8; k++) {
      S.ch[k]._amixSuspendedGrp = '';
      S.ch[k].amix = 'X';
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(k, 'X');
    }
    if (!ax.xOn) {
      ax.xOn = true;
      ax.on = true;
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroupEnable('X', true);
    }
    NG.syncAutomixUi();
    NG.renderControls();
  };
  $('#axSplitXY', host).onclick = () => {
    const startIdx = ax.bank === 0 ? 0 : 8;
    for (let k = 0; k < 8; k++) {
      const g = k < 4 ? 'X' : 'Y';
      S.ch[startIdx + k]._amixSuspendedGrp = '';
      S.ch[startIdx + k].amix = g;
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(startIdx + k, g);
    }
    ax.xOn = true;
    ax.yOn = true;
    ax.on = true;
    if (NG.MixerBridge) {
      NG.MixerBridge.setAutomixGroupEnable('X', true);
      NG.MixerBridge.setAutomixGroupEnable('Y', true);
    }
    NG.syncAutomixUi();
    NG.renderControls();
  };
  $('#axAllOff', host).onclick = () => {
    const startIdx = ax.bank === 0 ? 0 : 8;
    for (let k = startIdx; k < startIdx + 8; k++) {
      S.ch[k]._amixSuspendedGrp = '';
      S.ch[k].amix = '';
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(k, '');
    }
    NG.syncAutomixUi();
    NG.renderControls();
  };
  $('#axZeroW', host).onclick = () => {
    const startIdx = ax.bank === 0 ? 0 : 8;
    for (let k = startIdx; k < startIdx + 8; k++) {
      S.ch[k].amixW = 0;
      if (NG.MixerBridge) NG.MixerBridge.setAutomixWeight(k, 0);
    }
    NG.syncAutomixUi();
  };

  $$('[data-axbank]', host).forEach(b => b.onclick = () => {
    ax.bank = +b.dataset.axbank;
    NG.syncAutomixUi();
  });

  // PRO AMM genişletme butonu ve 3 kolonlu PRO panel olayları
  const proBtn = $('#axProBtn', host);
  if (proBtn) {
    proBtn.onclick = () => {
      const c = $('#center');
      setAxExpanded(!(c && c.classList.contains('ax-expanded')));
      NG.syncAutomixUi();
    };
  }
  const proPanel = $('#axProPanel', host);
  if (proPanel) {
    const fBtn = $('#axProFollow', proPanel);
    if (fBtn) fBtn.onclick = () => {
      const pro = ensureAutomixState().pro;
      pro.followFader = !pro.followFader;
      if (typeof NG.saveAutomixPro === 'function') NG.saveAutomixPro();
      evalAllAutomixAutoOut();
      NG.syncAutomixUi();
    };
    $$('[data-axthr]', proPanel).forEach(b => b.onclick = () => {
      const pro = ensureAutomixState().pro;
      pro.followThr = Number(b.dataset.axthr) || -30;
      if (typeof NG.saveAutomixPro === 'function') NG.saveAutomixPro();
      if (pro.followFader) evalAllAutomixAutoOut();
      NG.syncAutomixUi();
    });
    const mBtn = $('#axProMuteOut', proPanel);
    if (mBtn) mBtn.onclick = () => {
      const pro = ensureAutomixState().pro;
      pro.muteAutoOut = !pro.muteAutoOut;
      if (typeof NG.saveAutomixPro === 'function') NG.saveAutomixPro();
      evalAllAutomixAutoOut();
      NG.syncAutomixUi();
    };
    const cBtn = $('#axProChairBtn', proPanel);
    if (cBtn) cBtn.onclick = () => {
      const pro = ensureAutomixState().pro;
      setChairmanMode(!pro.chairmanOn);
    };
    $$('[data-axdrop]', proPanel).forEach(b => b.onclick = () => {
      const pro = ensureAutomixState().pro;
      pro.chairmanDropDb = Number(b.dataset.axdrop) === -12 ? -12 : -6;
      if (typeof NG.saveAutomixPro === 'function') NG.saveAutomixPro();
      if (pro.chairmanOn) applyChairmanWeights();
      NG.syncAutomixUi();
    });
    const chWrap = $('#axProChairChs', proPanel);
    if (chWrap) {
      chWrap.onclick = e => {
        const btn = e.target.closest('.axp-ch');
        if (!btn) return;
        const ci = Number(btn.dataset.chairch);
        const pro = ensureAutomixState().pro;
        const limit = getAmixLimit();
        let list = (pro.chairmanChs || []).filter(i => i >= 0 && i < limit);
        const pos = list.indexOf(ci);
        if (pos >= 0) {
          if (list.length > 1) list.splice(pos, 1);
          else showCprToast('⚠ En az 1 moderatör kanalı seçili kalmalıdır');
        } else {
          if (list.length >= 2) list.shift();
          list.push(ci);
        }
        pro.chairmanChs = list;
        if (typeof NG.saveAutomixPro === 'function') NG.saveAutomixPro();
        if (pro.chairmanOn) applyChairmanWeights();
        NG.syncAutomixUi();
      };
    }
    $$('[data-axpload]', proPanel).forEach(b => b.onclick = () => loadAutomixProfile(Number(b.dataset.axpload)));
    $$('[data-axpsave]', proPanel).forEach(b => b.onclick = () => saveAutomixProfile(Number(b.dataset.axpsave)));
  }

  // 8 sabit kart slotuna olay bağlama (banka değişince dinamik ch indeksini okur)
  $$('.ax-card', host).forEach(card => {
    const getIdx = () => +card.dataset.ch;

    $('.ax-hdr', card).onclick = () => {
      const idx = getIdx();
      S.sel = idx;
      syncBank();
      NG.renderAll();
    };

    $$('.ax-gbtn', card).forEach(btn => btn.onclick = () => {
      const idx = getIdx();
      const g = btn.dataset.axgrp;
      S.ch[idx]._amixSuspendedGrp = '';
      S.ch[idx].amix = S.ch[idx].amix === g ? '' : g;
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(idx, S.ch[idx].amix);
      NG.syncAutomixUi();
      NG.renderControls();
    });

    $('.ax-tog', card).onclick = () => {
      const idx = getIdx();
      const c = S.ch[idx];
      c._amixSuspendedGrp = '';
      const effGrp = S.mixer === 'qu24' ? (c.amix ? 'X' : '') : (c.amix || '');
      if (!effGrp) {
        c.amix = 'X';
        if (!ax.xOn) {
          ax.xOn = true; ax.on = true;
          if (NG.MixerBridge) NG.MixerBridge.setAutomixGroupEnable('X', true);
        }
      } else if (!isGroupEnabled(ax, effGrp)) {
        if (effGrp === 'X') ax.xOn = true;
        else ax.yOn = true;
        ax.on = true;
        if (NG.MixerBridge) NG.MixerBridge.setAutomixGroupEnable(effGrp, true);
      } else {
        c.amix = '';
      }
      if (NG.MixerBridge) NG.MixerBridge.setAutomixGroup(idx, c.amix);
      NG.syncAutomixUi();
      NG.renderControls();
    };

    // Yatay WEIGHT / PRIORITY sürgüsü: çift yönlü dolum, 0 dB mıknatıs, çift tıkla 0.0 dB
    const wBox = $('.ax-wbox', card);
    let dr = false, lastTapTs = 0;
    const setWeight = wVal => {
      const idx = getIdx();
      const maxW = S.mixer === 'qu24' ? 15 : 12;
      S.ch[idx].amixW = clamp(wVal, -maxW, maxW);
      applyWeightBarVisual(wBox, S.ch[idx].amixW, maxW);
      if (NG.MixerBridge) NG.MixerBridge.setAutomixWeight(idx, S.ch[idx].amixW);
    };
    const updW = e => {
      const r = wBox.getBoundingClientRect();
      const t = clamp((e.clientX - r.left - 6) / Math.max(20, r.width - 12), 0, 1);
      const maxW = S.mixer === 'qu24' ? 15 : 12;
      let w = clamp(Math.round((-maxW + t * (maxW * 2)) * 2) / 2, -maxW, maxW);
      if (Math.abs(w) <= 0.4) w = 0;
      setWeight(w);
    };
    wBox.addEventListener('pointerdown', e => {
      const now = performance.now();
      if (now - lastTapTs < 300) {
        lastTapTs = 0;
        setWeight(0);
        return;
      }
      lastTapTs = now;
      dr = true;
      wBox.classList.add('drag');
      wBox.setPointerCapture(e.pointerId);
      updW(e);
    });
    wBox.addEventListener('pointermove', e => { if (dr) updW(e); });
    const endW = () => { dr = false; wBox.classList.remove('drag'); };
    wBox.addEventListener('pointerup', endW);
    wBox.addEventListener('pointercancel', endW);
    wBox.addEventListener('dblclick', e => { e.preventDefault(); setWeight(0); });
  });

  NG.syncAutomixUi();
  axLastNow = performance.now();
  NG.updateAutomixMeters(axLastNow);
};

/* Organik konuşma zarfı (Demo modda gerçek konuşmacı nöbetleşmesi + ses darbesi) */
function demoSpeechDb(i, sec) {
  // Her mikrofon farklı ritimle nefes alıp konuşur, böylece gerçek Gain Sharing nöbetleşmesi görünür
  const phrase = Math.sin(sec * (0.58 + (i % 5) * 0.13) + i * 1.95);
  const talking = phrase > -0.15 ? Math.pow((phrase + 0.15) / 1.15, 0.7) : 0.04;
  const syll = 0.55 + 0.45 * Math.abs(Math.sin(sec * (3.1 + (i % 4) * 0.55) + i * 2.4));
  const kick = Math.pow(Math.max(0, Math.sin(sec * (1.85 + (i % 3) * 0.37) + i * 1.1)), 3);
  return -48 + talking * (24 * syll + 14 * kick);
}

NG.updateAutomixMeters = function(nowMs) {
  const host = $('#v-automix');
  if (!host || host.dataset.axBuilt !== '1') return;
  const ax = ensureAutomixState();
  const now = typeof nowMs === 'number' && nowMs > 1000 ? nowMs : performance.now();
  const dt = axLastNow ? clamp((now - axLastNow) / 1000, 0.004, 0.045) : 0.016;
  axLastNow = now;
  const sec = (now - T0) / 1000;

  const br = NG.MixerBridge;
  const isLiveUdp = !!(br && br.mode === 'udp' && br.connected);
  const isDemo = !isLiveUdp && typeof NG.isDemoActive === 'function' && NG.isDemoActive();
  const lm = br ? br.meters : null;
  const hasHwAmix = !!(isLiveUdp && lm && lm.amixLive);

  // Aktif mikserin Automix kanalları (X32: 8-CH, XR18/Qu-24: 16-CH) üzerinden grup enerjisi & lider tespiti
  const isQu24 = S.mixer === 'qu24';
  const amixLimit = S.mixer === 'x32' ? 8 : 16;
  const grpEnergy = { X: 0.00008, Y: 0.00008 };
  const grpCount = { X: 0, Y: 0 };
  const sigDbArr = new Float32Array(16);
  const linArr = new Float32Array(16);
  const leadIdx = { X: -1, Y: -1 };
  const leadLin = { X: 0, Y: 0 };

  for (let i = 0; i < amixLimit; i++) {
    const c = S.ch[i];
    const effGrp = isQu24 ? (c && c.amix ? 'X' : '') : (c ? (c.amix || '') : '');
    if (!c || !effGrp || !isGroupEnabled(ax, effGrp) || isChMutedForAmix(c)) continue;
    const rawDb = (isLiveUdp && lm && lm.live) ? clamp(lm.ch[i], -80, 0) : (isDemo ? demoSpeechDb(i, sec) : -90);
    sigDbArr[i] = rawDb;
    const lin = Math.pow(10, (rawDb + (c.amixW || 0)) / 20);
    linArr[i] = lin;
    grpEnergy[effGrp] += lin;
    grpCount[effGrp]++;
    if (lin > leadLin[effGrp]) {
      leadLin[effGrp] = lin;
      leadIdx[effGrp] = i;
    }
  }

  // 60fps havuz barı + yaylı şişme-top fiziği (16 kanalın tamamı güncellenir)
  const riseK = 1 - Math.exp(-15.0 * dt);
  const fallK = 1 - Math.exp(-5.4 * dt);
  const drag = Math.exp(-1.55 * dt);
  const GRAVITY = 72; // yumuşak, havada tatlı süzülen hafif şişme top yerçekimi

  for (let i = 0; i < amixLimit; i++) {
    const c = S.ch[i];
    const ph = axPhys[i];
    const grp = isQu24 ? (c && c.amix ? 'X' : '') : (c ? (c.amix || '') : '');
    const active = !!(c && grp && isGroupEnabled(ax, grp) && !isChMutedForAmix(c));

    let targetBar = 0;
    let gainDb = 0;

    if (active) {
      if (hasHwAmix) {
        gainDb = clamp(lm.amixGain[i], -24, 3);
      } else {
        const share = grpCount[grp] <= 1 ? 1 : clamp(linArr[i] / grpEnergy[grp], 0.05, 1);
        gainDb = clamp(20 * Math.log10(share), -24, 0);
      }
      // Havuz bar yüksekliği: Gain Sharing kazancı + anlık ses enerjisi nefesi
      const gainNorm = clamp((gainDb + 24) / 24, 0.06, 1);
      const voiceNorm = clamp((sigDbArr[i] + 54) / 44, 0.08, 1);
      const combined = grpCount[grp] <= 1
        ? (0.28 + 0.64 * voiceNorm)
        : (0.14 + 0.56 * gainNorm + 0.30 * voiceNorm * (0.35 + 0.65 * gainNorm));
      targetBar = clamp(combined * 84, 6, 86);
      ph.dispDb += (gainDb - ph.dispDb) * (1 - Math.exp(-10 * dt));
    } else {
      targetBar = 0;
      ph.dispDb = 0;
    }

    const prevBar = ph.bar;
    const k = targetBar > ph.bar ? riseK : fallK;
    ph.bar += (targetBar - ph.bar) * k;
    if (!active && ph.bar < 0.4) ph.bar = 0;
    ph.barVel = (ph.bar - prevBar) / dt;

    // Şişme top fiziği: bar yukarı vurunca hafifçe zıplar, yumuşakça süzülüp bar üstüne konar
    const floorY = active ? (ph.bar + 2.5) : 0;
    ph.ballVel = ph.ballVel * drag - GRAVITY * dt;
    ph.ball += ph.ballVel * dt;

    if (ph.ball <= floorY) {
      ph.ball = floorY;
      if (active && ph.barVel > 7) {
        // Bas / ses vuruşu: topu tatlı bir ivmeyle yukarı fırlat
        ph.ballVel = clamp(ph.barVel * 0.72 + 12, 12, 54);
      } else if (active && ph.ballVel < -14) {
        // Yumuşak yastıklama sekmesi
        ph.ballVel = -ph.ballVel * 0.28;
      } else {
        ph.ballVel = Math.max(0, ph.barVel * 0.5);
      }
    }
    if (ph.ball > 92) {
      ph.ball = 92;
      if (ph.ballVel > 0) ph.ballVel = -ph.ballVel * 0.25;
    }
    if (!active && ph.ball < 0.6) {
      ph.ball = 0;
      ph.ballVel = 0;
    }
  }

  // Ekrandaki 8 karta uygula
  $$('.ax-card', host).forEach(card => {
    const idx = +card.dataset.ch;
    const c = S.ch[idx];
    const ph = axPhys[idx];
    if (!c || !ph) return;
    const grp = isQu24 ? (c.amix ? 'X' : '') : (c.amix || '');
    const grpOn = isGroupEnabled(ax, grp);
    const muted = isChMutedForAmix(c);
    const active = !!grp && grpOn && !muted;

    const fill = $('.ax-mfill', card);
    const ball = $('.ax-mball', card);
    const dbEl = $('.ax-dbread', card);
    if (!fill || !ball || !dbEl) return;

    fill.style.height = ph.bar.toFixed(2) + '%';
    ball.style.bottom = (ph.ball + 2).toFixed(2) + '%';
    ball.style.opacity = (active || ph.ball > 1) ? '1' : '0';

    card.classList.toggle('is-lead', active && grpCount[grp] > 1 && leadIdx[grp] === idx);

    if (muted) {
      dbEl.textContent = 'CH MUTE';
    } else if (!grp) {
      dbEl.textContent = isQu24 ? 'OUT' : 'BYPASS';
    } else if (!grpOn) {
      dbEl.textContent = isQu24 ? 'AMM KAPALI' : `${grp} KAPALI`;
    } else {
      const d = ph.dispDb;
      dbEl.textContent = (d > 0.05 ? '+' : '') + d.toFixed(1) + ' dB';
    }
  });
};

/* ---------------- Geliştirici Sistem Gözlemcisi (Ctrl+Shift+D veya ?diag=1 · Kapalıyken 0 Yük) ---------------- */
NG._diagOn = false;
NG._diagStats = {
  renderAllCount: 0,
  lastRenderAllMs: 0,
  skippedHiddenRenders: 0,
  lastTickMs: 0,
  fps: 0,
  frameMs: 0,
  lastDragDownMs: 0
};

(function initDevDiag() {
  let hudEl = null;
  let diagRaf = 0;
  let lastNow = 0;
  let frameAcc = 0;
  let frameCnt = 0;
  let lastHudUpd = 0;

  function snapshot() {
    const stripsEl = $('#strips');
    return {
      screen: S.screen,
      view: S.view,
      mixer: S.mixer,
      phone: app.classList.contains('is-phone'),
      activeDrags: activeFaderDragCount,
      fps: NG._diagStats.fps,
      frameMs: +NG._diagStats.frameMs.toFixed(2),
      renderAllCount: NG._diagStats.renderAllCount,
      lastRenderAllMs: +NG._diagStats.lastRenderAllMs.toFixed(2),
      skippedHiddenRenders: NG._diagStats.skippedHiddenRenders,
      domTotal: document.getElementsByTagName('*').length,
      domStrips: stripsEl ? stripsEl.getElementsByTagName('*').length : 0,
      cachedMeters: cachedStripMeters.length,
      peqCanvas: `${peqRtaCw}x${peqRtaCh}`,
      peqSize: `${PW}x${PH}`
    };
  }

  function stepDiag(now) {
    if (!NG._diagOn) { diagRaf = 0; return; }
    diagRaf = requestAnimationFrame(stepDiag);
    if (lastNow) {
      const dt = now - lastNow;
      frameAcc += dt;
      frameCnt++;
      if (now - lastHudUpd >= 250) {
        const avg = frameAcc / Math.max(1, frameCnt);
        NG._diagStats.frameMs = avg;
        NG._diagStats.fps = Math.round(1000 / Math.max(1, avg));
        frameAcc = 0; frameCnt = 0; lastHudUpd = now;
        if (hudEl) {
          const s = snapshot();
          hudEl.textContent =
            `NG_DIAG · ${s.fps} FPS (${s.frameMs}ms) · ${s.mixer.toUpperCase()} ${s.phone ? 'PHONE' : 'TAB'}\n` +
            `SCR:${s.screen}/${s.view} · DRAG:${s.activeDrags} · PEQ:${s.peqSize}\n` +
            `RENDER:${s.renderAllCount} (${s.lastRenderAllMs}ms) · SKIP:${s.skippedHiddenRenders}\n` +
            `DOM:${s.domTotal} (strips:${s.domStrips}, meters:${s.cachedMeters})`;
        }
      }
    }
    lastNow = now;
  }

  function setDiag(on) {
    NG._diagOn = !!on;
    if (NG._diagOn) {
      if (!hudEl) {
        hudEl = document.createElement('pre');
        hudEl.id = 'ngDiagHud';
        hudEl.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;margin:0;padding:6px 9px;border-radius:6px;background:rgba(4,10,18,0.88);border:1px solid rgba(30,200,255,0.45);color:#7ee8ff;font:700 10.5px/1.35 monospace;pointer-events:none;white-space:pre;';
        document.body.appendChild(hudEl);
      }
      hudEl.style.display = 'block';
      lastNow = 0; frameAcc = 0; frameCnt = 0; lastHudUpd = 0;
      if (!diagRaf) diagRaf = requestAnimationFrame(stepDiag);
    } else {
      if (diagRaf) { cancelAnimationFrame(diagRaf); diagRaf = 0; }
      if (hudEl) hudEl.style.display = 'none';
    }
  }

  window.addEventListener('keydown', e => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
      e.preventDefault();
      setDiag(!NG._diagOn);
    }
  });

  window.NG_DIAG = {
    toggle: () => setDiag(!NG._diagOn),
    enable: () => setDiag(true),
    disable: () => setDiag(false),
    snapshot
  };

  if (/[?&]diag=1\b/.test(location.search)) setDiag(true);
})();

/* =========================================================
   SAHNE KİLİDİ (TABLET & TELEFON) + 4 KADEMELİ GERİ TUŞU
   ========================================================= */
(() => {
  S.stageLocked = !!S.stageLocked;
  let lastLockToastTs = 0;

  function syncStageLockUi() {
    const btn = $('#stageLockBtn');
    const appEl = $('#app');
    if (btn) {
      btn.classList.toggle('locked', !!S.stageLocked);
      btn.textContent = S.stageLocked ? '🔒 KİLİT' : '🔓';
    }
    if (appEl) appEl.classList.toggle('stage-locked', !!S.stageLocked);
  }

  NG.setStageLocked = function(on) {
    S.stageLocked = !!on;
    syncStageLockUi();
  };

  const lockBtn = $('#stageLockBtn');
  if (lockBtn) {
    lockBtn.addEventListener('click', e => {
      e.stopPropagation();
      S.stageLocked = !S.stageLocked;
      if (NG.haptic) NG.haptic(12);
      syncStageLockUi();
      if (NG.showToast) {
        NG.showToast(S.stageLocked ? '🔒 Sahne Kilidi aktif' : '🔓 Sahne Kilidi açıldı');
      }
    });
  }
  syncStageLockUi();

  const stageEl = $('#stage');
  if (stageEl) {
    const isAllowedWhileLocked = (target, evType) => {
      if (!target || typeof target.closest !== 'function') return false;
      if (target.closest('#stageLockBtn, #mixchip, #tabs, #modal')) return true;
      // #strips üzerinde yatay kaydırmayı serbest bırak, ama fader/buton dokunuşlarını kilitle
      if (target.closest('#strips')) {
        if (evType === 'pointerdown' && !target.closest('.ftrack, .mute, .pafl, .spill-btn, .grp-edit-btn, .st-mixer, button')) {
          return true;
        }
      }
      return false;
    };

    const guardStageLock = (e) => {
      if (!S.stageLocked) return;
      if (isAllowedWhileLocked(e.target, e.type)) return;
      e.stopImmediatePropagation();
      e.stopPropagation();
      e.preventDefault();
      const now = performance.now();
      if (now - lastLockToastTs > 900) {
        lastLockToastTs = now;
        if (NG.showToast) NG.showToast('🔒 Sahne Kilidi aktif · Açmak için üstteki kilit tuşuna basın');
      }
    };

    stageEl.addEventListener('pointerdown', guardStageLock, true);
    stageEl.addEventListener('click', guardStageLock, true);
    stageEl.addEventListener('touchstart', e => {
      if (!S.stageLocked) return;
      if (e.target && e.target.closest && e.target.closest('#strips .ftrack')) {
        // bindFader'ın preventDefault() çağrısını durdur ki #strips yatay kaydırılabilsin
        e.stopPropagation();
      }
    }, true);
  }

  /* ---- Tablet & Telefon Ortak 4 Kademeli Geri Tuşu ---- */
  let lastBackPressTs = 0;

  window.handleNativeBack = function() {
    const appEl = $('#app');
    const centerEl = $('#center');

    // 1. Açık modal / popover / çekmece varsa kapat
    if (NG.MixKing && typeof NG.MixKing.isOpen === 'function' && NG.MixKing.isOpen()) {
      NG.MixKing.close();
      return true;
    }
    const cprM = $('#cprModal');
    if (cprM && !cprM.classList.contains('hidden')) {
      closeCprModal();
      return true;
    }
    const scM = $('#scPickModal');
    if (scM && !scM.classList.contains('hidden')) {
      scM.classList.add('hidden');
      return true;
    }
    const mainM = $('#modal');
    if (mainM && !mainM.classList.contains('hidden')) {
      mainM.classList.add('hidden');
      return true;
    }
    const iconP = $('#iconPop');
    if (iconP && !iconP.classList.contains('hidden')) {
      iconP.classList.add('hidden');
      return true;
    }
    if (NG.ChannelLibrary && typeof NG.ChannelLibrary.close === 'function' && document.querySelector('.cl-back:not(.hidden)')) {
      NG.ChannelLibrary.close();
      return true;
    }
    if (NG.FxLibrary && typeof NG.FxLibrary.close === 'function' && document.querySelector('.fxl-back:not(.hidden)')) {
      NG.FxLibrary.close();
      return true;
    }
    const extraOverlays = document.querySelectorAll('.cpr-back:not(.hidden), .scpk-back:not(.hidden), #rtX32Modal:not(.hidden), #accessModal:not(.hidden), #devTestModal:not(.hidden)');
    if (extraOverlays.length) {
      extraOverlays.forEach(el => el.classList.add('hidden'));
      return true;
    }
    const openMwin = Array.from(document.querySelectorAll('.mwin')).find(el => {
      const p = el.parentElement;
      return p && !p.classList.contains('hidden') && getComputedStyle(p).display !== 'none';
    });
    if (openMwin && openMwin.parentElement) {
      openMwin.parentElement.classList.add('hidden');
      return true;
    }
    if (appEl && appEl.classList.contains('ph-mix-open') && NG.Mobile && typeof NG.Mobile.closeMixDrawer === 'function') {
      NG.Mobile.closeMixDrawer();
      return true;
    }

    // 2. Alt görünümden ana Fader / Mixer görünümüne dön
    const isPhone = !!(appEl && appEl.classList.contains('is-phone'));
    if (S.screen === 'processing') {
      if (isPhone) {
        if (S.view === 'grpedit') {
          closeGrpEdit();
          return true;
        }
        if (NG.Mobile && typeof NG.Mobile.getPane === 'function' && NG.Mobile.getPane() === 'dsp') {
          NG.Mobile.setPane('faders');
          return true;
        }
      } else {
        if (centerEl && centerEl.classList.contains('peq-expanded')) {
          setPeqExpanded(false);
          return true;
        }
        if (centerEl && centerEl.classList.contains('ax-expanded')) {
          setAxExpanded(false);
          return true;
        }
        if (S.view === 'grpedit') {
          closeGrpEdit();
          return true;
        }
        if (S.view && S.view !== 'mixer') {
          setView('mixer');
          return true;
        }
      }
    }

    // 3. Yan sekmedeyse ana ekrana (Processing) dön
    if (S.screen !== 'processing') {
      NG.setScreen('processing');
      return true;
    }

    // 4. Ana ekranda çift dokunuşla arka plana al (canlı bağlıysa) veya çık (Demo/Çevrimdışı)
    const now = performance.now();
    const isLive = !!(NG.MixerBridge && NG.MixerBridge.connected && NG.MixerBridge.mode !== 'demo');
    if (now - lastBackPressTs < 2200) {
      lastBackPressTs = 0;
      if (isLive) {
        if (window.NativeApp && typeof window.NativeApp.moveToBackground === 'function') {
          window.NativeApp.moveToBackground();
        }
      } else {
        if (window.NativeApp && typeof window.NativeApp.exitApp === 'function') {
          window.NativeApp.exitApp();
        } else {
          window.close();
        }
      }
      return true;
    }

    lastBackPressTs = now;
    if (NG.showToast) {
      NG.showToast(isLive
        ? '◀ Arka plana almak için tekrar geri basın (Bağlantı korunur)'
        : '◀ Çıkmak için tekrar geri basın');
    }
    return true;
  };

  /* ---- Android Fiziksel Ses Tuşu İnce Fader Kontrolü (±0.5 dB) ---- */
  window.onNativeVolumeKey = function(dir) {
    if (S.stageLocked) {
      if (NG.showToast) NG.showToast('🔒 Sahne Kilidi aktif · Fiziksel tuş kilitli');
      return;
    }
    const tgt = getSelTarget();
    if (!tgt) return;
    const step = (Number(dir) >= 0) ? 0.5 : -0.5;
    const calcNext = (curDb) => {
      const base = (typeof curDb === 'number' && Number.isFinite(curDb)) ? curDb : -100;
      let next = (base <= -99.5 && step > 0) ? -60 : clamp(base + step, -100, 10);
      if (NG.Access && typeof NG.Access.clampFaderDb === 'function') {
        next = NG.Access.clampFaderDb(next);
      }
      return Math.round(next * 10) / 10;
    };

    const br = NG.MixerBridge;
    let prevDb = 0;
    let nextDb = 0;
    let changed = false;

    if (tgt.kind === 'ch' && S.ch && S.ch[tgt.idx]) {
      const c = S.ch[tgt.idx];
      prevDb = c.db;
      nextDb = calcNext(prevDb);
      if (nextDb !== prevDb) {
        const delta = nextDb - prevDb;
        c.db = nextDb;
        if (br) br.setStripFader('ch', tgt.idx, nextDb);
        const partner = getLinkedPartnerTarget(tgt);
        if (partner && partner.obj) {
          let pNext = clamp((typeof partner.obj.db === 'number' ? partner.obj.db : -100) + delta, -100, 10);
          if (NG.Access && typeof NG.Access.clampFaderDb === 'function') pNext = NG.Access.clampFaderDb(pNext);
          partner.obj.db = Math.round(pNext * 10) / 10;
          if (br) br.setStripFader('ch', partner.idx, partner.obj.db);
        }
        changed = true;
      }
    } else if (tgt.kind === 'bus' && G.busDb && tgt.idx < G.busDb.length) {
      prevDb = G.busDb[tgt.idx];
      nextDb = calcNext(prevDb);
      if (nextDb !== prevDb) {
        G.busDb[tgt.idx] = nextDb;
        if (br) br.setStripFader('bus', tgt.idx, nextDb);
        const partner = getLinkedPartnerTarget(tgt);
        if (partner && partner.idx < G.busDb.length) {
          G.busDb[partner.idx] = nextDb;
          if (br) br.setStripFader('bus', partner.idx, nextDb);
        }
        changed = true;
      }
    } else if (tgt.kind === 'fx' && G.fxRetDb && tgt.idx < G.fxRetDb.length) {
      prevDb = G.fxRetDb[tgt.idx];
      nextDb = calcNext(prevDb);
      if (nextDb !== prevDb) {
        G.fxRetDb[tgt.idx] = nextDb;
        if (br) br.setStripFader('fx', tgt.idx, nextDb);
        changed = true;
      }
    } else if (tgt.kind === 'fxsend' && G.fxSendDb && tgt.idx < G.fxSendDb.length) {
      prevDb = G.fxSendDb[tgt.idx];
      nextDb = calcNext(prevDb);
      if (nextDb !== prevDb) {
        G.fxSendDb[tgt.idx] = nextDb;
        if (br) br.setStripFader('fxsend', tgt.idx, nextDb);
        changed = true;
      }
    } else if (tgt.kind === 'main') {
      prevDb = G.mdb;
      nextDb = calcNext(prevDb);
      if (nextDb !== prevDb) {
        G.mdb = nextDb;
        if (br) br.setStripFader('main', 0, nextDb);
        changed = true;
      }
    }

    if (changed) {
      if ((prevDb < 0 && nextDb >= 0) || (prevDb > 0 && nextDb <= 0)) {
        NG.haptic(8);
      }
      renderStrips();
      renderMaster();
    }
  };
})();
})();