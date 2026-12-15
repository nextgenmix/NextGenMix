/* =========================================================
   NEXTGEN MIX · modules/xr-dsp-plus.js
   Sends Tap Matrisi + All-Ch Kilidi + Gate/Comp Knee 0-5, Auto Time,
   Sidechain Filter Eğrisi & Hızlı Enstrüman Presetleri
   ========================================================= */
(() => {
  'use strict';
  const NG = window.NG = window.NG || {};
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let sendsAllCh = false;

  function getCurObj() {
    const S = NG.S;
    if (!S) return null;
    if (S.selKind === 'main') return S.mainLr;
    if (S.selKind === 'bus') return S.buses[S.selBus || 0];
    if (S.selKind === 'fxrtn' && S.fxRets) return S.fxRets[S.selFx || 0];
    return S.ch[S.sel || 0];
  }
  function getCurTarget() {
    const S = NG.S;
    if (!S) return { kind: 'ch', idx: 0 };
    if (S.selKind === 'main') return { kind: 'main', idx: 0 };
    if (S.selKind === 'bus') return { kind: 'bus', idx: S.selBus || 0 };
    return { kind: 'ch', idx: S.sel || 0 };
  }

  /* ---------------- 1) Sidechain Filter Canlı SVG Eğrisi ---------------- */
  function drawScFilterSvg(svgEl, on, fltType, freqHz) {
    if (!svgEl) return;
    const W = 220, H = 40, midY = 18;
    const f0 = clamp(Number(freqHz) || 200, 20, 20000);
    const t = String(fltType || 'HPF').toUpperCase();
    let pts = '';
    for (let i = 0; i <= 55; i++) {
      const x = (i / 55) * W;
      const f = 20 * Math.pow(1000, i / 55);
      const r = f / f0;
      let db = 0;
      if (on) {
        if (t.includes('LC') || t.includes('HPF') || t.includes('LC6') || t.includes('LC12')) {
          const slope = t.includes('6') ? 6 : 12;
          db = r < 1 ? Math.max(-24, slope * Math.log2(r)) : 0;
        } else if (t.includes('HC') || t.includes('LPF') || t.includes('HC6') || t.includes('HC12')) {
          const slope = t.includes('6') ? 6 : 12;
          db = r > 1 ? Math.max(-24, -slope * Math.log2(r)) : 0;
        } else {
          // Bandpass / Peak (1.0, 2.0, 3.0, 5.0)
          const bw = t.includes('5') ? 0.25 : (t.includes('3') ? 0.45 : (t.includes('2') ? 0.7 : 1.1));
          const oct = Math.log2(r);
          db = Math.max(-24, -12 * Math.pow(oct / bw, 2));
        }
      }
      const y = clamp(midY - db * 0.82, 4, H - 3);
      pts += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
    }
    const fx = (Math.log10(f0 / 20) / 3) * W;
    const stroke = on ? '#1ec8ff' : '#4a627a';
    const fill = on ? 'rgba(30,200,255,0.16)' : 'rgba(120,145,170,0.08)';
    svgEl.innerHTML = `
      <line x1="0" y1="${midY}" x2="${W}" y2="${midY}" stroke="rgba(255,255,255,0.1)" stroke-dasharray="2 2"/>
      <path d="${pts} L${W},${H} L0,${H} Z" fill="${fill}"/>
      <path d="${pts}" fill="none" stroke="${stroke}" stroke-width="1.8"/>
      <line x1="${fx.toFixed(1)}" y1="2" x2="${fx.toFixed(1)}" y2="${H - 2}" stroke="${on ? '#ffd066' : '#556c82'}" stroke-width="1" stroke-dasharray="2 2"/>
      <circle cx="${fx.toFixed(1)}" cy="${midY}" r="3" fill="${on ? '#ffd066' : '#556c82'}"/>
      <text x="5" y="11" fill="#8fb0cf" font-size="8.5" font-family="monospace">${on ? (t + ' · ' + (f0 >= 1000 ? (f0 / 1000).toFixed(1) + 'k' : Math.round(f0) + 'Hz')) : 'SC FILTER BYPASS'}</text>
    `;
  }

  /* ---------------- 2) Hızlı Enstrüman Presetleri (XR18 Gate & Comp) ---------------- */
  const GATE_PRESETS = {
    kick:     { on: true, mode: 'GATE', thr: -32, range: 48, att: 2,  hold: 45,  rel: 140, keyOn: true,  fltType: 'LPF', keyFreq: 180 },
    snare:    { on: true, mode: 'GATE', thr: -36, range: 30, att: 1,  hold: 35,  rel: 180, keyOn: true,  fltType: 'BPF', keyFreq: 350 },
    acoustic: { on: true, mode: 'EXP2', thr: -48, range: 16, att: 10, hold: 120, rel: 420, keyOn: true,  fltType: 'HPF', keyFreq: 140 },
    vocal:    { on: true, mode: 'EXP3', thr: -46, range: 18, att: 8,  hold: 150, rel: 380, keyOn: true,  fltType: 'HPF', keyFreq: 200 },
    bass:     { on: true, mode: 'EXP2', thr: -44, range: 24, att: 6,  hold: 100, rel: 280, keyOn: true,  fltType: 'LPF', keyFreq: 250 }
  };

  const COMP_PRESETS = {
    kick:     { on: true, mode: 'COMP', thr: -18, ratio: 4,   makeup: 3,   att: 12, hold: 15, rel: 120, knee: 1, det: 'PEAK', env: 'LOG', auto: false, mix: 100, scOn: true,  scType: 'HPF', scFreq: 60  },
    snare:    { on: true, mode: 'COMP', thr: -16, ratio: 4,   makeup: 2.5, att: 8,  hold: 10, rel: 110, knee: 2, det: 'PEAK', env: 'LOG', auto: false, mix: 100, scOn: true,  scType: 'HPF', scFreq: 120 },
    acoustic: { on: true, mode: 'COMP', thr: -20, ratio: 3,   makeup: 2,   att: 18, hold: 20, rel: 220, knee: 3, det: 'RMS',  env: 'LIN', auto: true,  mix: 100, scOn: true,  scType: 'HPF', scFreq: 100 },
    vocal:    { on: true, mode: 'COMP', thr: -22, ratio: 3.5, makeup: 3,   att: 10, hold: 15, rel: 180, knee: 3, det: 'RMS',  env: 'LOG', auto: true,  mix: 100, scOn: true,  scType: 'HPF', scFreq: 160 },
    bass:     { on: true, mode: 'COMP', thr: -20, ratio: 5,   makeup: 4,   att: 15, hold: 20, rel: 160, knee: 2, det: 'RMS',  env: 'LOG', auto: false, mix: 100, scOn: true,  scType: 'HPF', scFreq: 80  }
  };

  function renderDynExtras() {
    const isQu24 = !!(NG.S && NG.S.mixer === 'qu24');
    // Sends Tap Matrisi & All-Ch kilidi yalnızca XR18/X32 içindir (Qu-24'te gizle)
    const sendsTools = $('.sends-hdr-tools');
    if (sendsTools) sendsTools.style.display = isQu24 ? 'none' : '';
    if (isQu24) return;

    const obj = getCurObj();
    if (!obj) return;

    // Comp Knee 0..5
    if (obj.comp) {
      const kVal = typeof obj.comp.knee === 'number'
        ? clamp(Math.round(obj.comp.knee), 0, 5)
        : (obj.comp.knee === 'SOFT' ? 3 : 0);
      $$('#compKneeRow [data-cknee]').forEach(b => {
        b.classList.toggle('on', Number(b.dataset.cknee) === kVal);
      });
      const autoBtn = $('#compAutoBtn');
      if (autoBtn) {
        const isAuto = !!obj.comp.auto;
        autoBtn.classList.toggle('on', isAuto);
        autoBtn.textContent = isAuto ? 'AUTO · ON' : 'MANUAL';
      }
      drawScFilterSvg($('#compScCurve'), !!obj.comp.scOn, obj.comp.scType, obj.comp.scFreq);
    }

    // Gate Sidechain SVG
    if (obj.gate) {
      drawScFilterSvg($('#gateScCurve'), !!obj.gate.keyOn, obj.gate.fltType, obj.gate.keyFreq);
    }
  }

  /* ---------------- 3) Sends: All Channels Kilidi & Tap Noktası Matrisi ---------------- */
  const TAP_CLS = {
    'IN/LC': 'on-in',
    'PRE-EQ': 'on-preeq',
    'POST-EQ': 'on-posteq',
    'PRE-FD': 'on-prefd',
    'POST-FD': 'on-postfd',
    'SUBGRP': 'on-subgrp'
  };

  function applyTapToChannels(kind, k, tapVal) {
    const S = NG.S;
    if (!S) return;
    const targets = sendsAllCh
      ? S.ch.map((ch, idx) => ({ ch, idx }))
      : [{ ch: S.ch[S.sel || 0], idx: S.sel || 0 }];

    targets.forEach(({ ch, idx }) => {
      if (!ch || !ch.sends || !ch.sends[kind] || !ch.sends[kind][k]) return;
      ch.sends[kind][k].tap = tapVal;
      if (NG.MixerBridge && NG.MixerBridge.setSendTap) {
        NG.MixerBridge.setSendTap(idx, kind, k, tapVal);
      }
    });
    if (NG.renderAll) NG.renderAll();
  }

  function openTapMatrixModal() {
    let back = $('#sendsTapMatModal');
    if (back) back.remove();
    back = document.createElement('div');
    back.id = 'sendsTapMatModal';
    back.className = 'tapmat-back';
    back.onclick = (e) => { if (e.target === back) back.remove(); };
    document.body.appendChild(back);

    const busTaps = NG.TAPS || ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD', 'SUBGRP'];
    const fxTaps = NG.FX_TAPS || ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD'];

    const render = () => {
      const S = NG.S;
      const ch = S && S.ch[S.sel || 0];
      if (!ch || !ch.sends) return;
      const busNames = NG.BUS_NAMES || [];
      const fxNames = NG.FX_NAMES || [];

      const busRowsHtml = (ch.sends.bus || []).slice(0, 6).map((s, k) => `
        <div class="tapmat-row">
          <div class="tapmat-lbl">BUS ${k + 1} · ${busNames[k] || ''}</div>
          ${busTaps.map(tp => `
            <button type="button" class="tapmat-cell ${s.tap === tp ? (TAP_CLS[tp] || 'on-posteq') : ''}" data-tm-k="bus" data-tm-i="${k}" data-tm-v="${tp}">${tp}</button>
          `).join('')}
        </div>
      `).join('');

      const fxRowsHtml = (ch.sends.fx || []).slice(0, 4).map((s, k) => `
        <div class="tapmat-row">
          <div class="tapmat-lbl">FX ${k + 1} · ${(fxNames[k] && fxNames[k][0]) || ''}</div>
          ${fxTaps.map(tp => `
            <button type="button" class="tapmat-cell ${s.tap === tp ? (TAP_CLS[tp] || 'on-postfd') : ''}" data-tm-k="fx" data-tm-i="${k}" data-tm-v="${tp}">${tp}</button>
          `).join('')}
          <div></div>
        </div>
      `).join('');

      back.innerHTML = `
        <div class="tapmat-box">
          <div class="tapmat-head">
            <b>⊞ SENDS TAP NOKTASI MATRİSİ · ${sendsAllCh ? 'TÜM KANALLAR (ALL CH KİLİTLİ)' : (NG.chCode ? NG.chCode(S.sel || 0) : 'CH01')}</b>
            <div style="display:flex;gap:6px">
              <button type="button" class="sends-lock-btn ${sendsAllCh ? 'on' : ''}" id="tmAllChBtn">${sendsAllCh ? '🔒 ALL CHANNELS ON' : '🔓 ALL CHANNELS OFF'}</button>
              <button type="button" class="sends-lock-btn" id="tmCloseBtn">✕</button>
            </div>
          </div>
          <div class="tapmat-table">
            ${busRowsHtml}
            <div style="height:6px"></div>
            ${fxRowsHtml}
          </div>
        </div>`;

      $('#tmCloseBtn', back).onclick = () => back.remove();
      $('#tmAllChBtn', back).onclick = () => {
        sendsAllCh = !sendsAllCh;
        updateAllChBtn();
        render();
      };
      $$('[data-tm-k]', back).forEach(btn => btn.onclick = () => {
        applyTapToChannels(btn.dataset.tmK, Number(btn.dataset.tmI), btn.dataset.tmV);
        render();
      });
    };
    render();
  }

  function updateAllChBtn() {
    const btn = $('#sendsAllChBtn');
    if (!btn) return;
    btn.classList.toggle('on', sendsAllCh);
    btn.textContent = sendsAllCh ? '🔒 ALL CH ON' : '🔓 ALL CH';
  }

  function boot() {
    // Comp Knee 0-5
    $$('#compKneeRow [data-cknee]').forEach(btn => {
      btn.onclick = () => {
        const obj = getCurObj();
        const tgt = getCurTarget();
        if (!obj || !obj.comp) return;
        const kv = Number(btn.dataset.cknee);
        obj.comp.knee = kv;
        if (NG.MixerBridge && NG.MixerBridge.setComp) NG.MixerBridge.setComp(tgt.idx, { knee: kv }, true, tgt.kind);
        renderDynExtras();
      };
    });

    // Comp Auto Time
    const autoBtn = $('#compAutoBtn');
    if (autoBtn) {
      autoBtn.onclick = () => {
        const obj = getCurObj();
        const tgt = getCurTarget();
        if (!obj || !obj.comp) return;
        obj.comp.auto = !obj.comp.auto;
        if (NG.MixerBridge && NG.MixerBridge.setComp) NG.MixerBridge.setComp(tgt.idx, { auto: obj.comp.auto }, true, tgt.kind);
        renderDynExtras();
      };
    }

    // XR18 Gate Hızlı Presetleri
    $$('#xrGatePresets [data-xrgpre]').forEach(btn => {
      btn.onclick = () => {
        const p = GATE_PRESETS[btn.dataset.xrgpre];
        const obj = getCurObj();
        const tgt = getCurTarget();
        if (!p || !obj || !obj.gate) return;
        Object.assign(obj.gate, p);
        if (NG.MixerBridge && NG.MixerBridge.setGate) NG.MixerBridge.setGate(tgt.idx, obj.gate, true);
        if (NG.renderAll) NG.renderAll();
        btn.classList.add('flash');
        setTimeout(() => btn.classList.remove('flash'), 350);
      };
    });

    // XR18 Comp Hızlı Presetleri
    $$('#xrCompPresets [data-xrcpre]').forEach(btn => {
      btn.onclick = () => {
        const p = COMP_PRESETS[btn.dataset.xrcpre];
        const obj = getCurObj();
        const tgt = getCurTarget();
        if (!p || !obj || !obj.comp) return;
        Object.assign(obj.comp, p);
        if (NG.MixerBridge && NG.MixerBridge.setComp) NG.MixerBridge.setComp(tgt.idx, obj.comp, true, tgt.kind);
        if (NG.renderAll) NG.renderAll();
        btn.classList.add('flash');
        setTimeout(() => btn.classList.remove('flash'), 350);
      };
    });

    // Sends All-Ch Kilidi & Tap Matrisi
    const allBtn = $('#sendsAllChBtn');
    if (allBtn) {
      allBtn.onclick = () => {
        sendsAllCh = !sendsAllCh;
        updateAllChBtn();
      };
    }
    const matBtn = $('#sendsTapMatBtn');
    if (matBtn) matBtn.onclick = openTapMatrixModal;

    // Sends satırındaki mevcut tap tekerleğine basıldığında All-Ch açıksa tüm kanallara yay
    const vSends = $('#v-sends');
    if (vSends) {
      vSends.addEventListener('click', (e) => {
        if (!sendsAllCh) return;
        const tw = e.target.closest('.twheel');
        if (!tw) return;
        const row = tw.closest('.srow');
        if (!row) return;
        const isFx = !!row.closest('#fxRows');
        const kind = isFx ? 'fx' : 'bus';
        const rows = Array.from((isFx ? $('#fxRows') : $('#busRows')).querySelectorAll('.srow'));
        const k = rows.indexOf(row);
        if (k < 0) return;
        setTimeout(() => {
          const S = NG.S;
          const curCh = S && S.ch[S.sel || 0];
          const tapVal = curCh && curCh.sends && curCh.sends[kind] && curCh.sends[kind][k] && curCh.sends[kind][k].tap;
          if (tapVal) applyTapToChannels(kind, k, tapVal);
        }, 0);
      });
    }

    // NG.renderAll kancası
    if (typeof NG.renderAll === 'function' && !NG._xrDspPlusWrapped) {
      NG._xrDspPlusWrapped = true;
      const orig = NG.renderAll;
      NG.renderAll = function(...args) {
        const r = orig.apply(this, args);
        renderDynExtras();
        return r;
      };
    }
    renderDynExtras();
  }

  NG.XrDspPlus = { renderDynExtras, openTapMatrixModal };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
})();
