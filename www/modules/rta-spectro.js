/* =========================================================
   NEXTGEN MIX · modules/rta-spectro.js
   100-Bant RTA + Spectrograph Isı Haritası + XR18 Bus/LR GEQ/TEQ
   ========================================================= */
(() => {
  'use strict';
  const NG = window.NG = window.NG || {};
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const STORAGE_KEY = 'ngmix_rta_cfg_v2';

  const DEFAULT_CFG = {
    mode: 'both',       // 'both' (varsayılan tablette) | 'bar' | 'spec'
    pos: 'POST',        // 'PRE' | 'POST'
    sourceIdx: -1,      // -1 = Seçili Kanal / PAFL Takip Et
    soloPriority: true, // PAFL/Solo basılı kanalı otomatik analiz et
    decaySec: 2,        // 0.5 | 1 | 2 | 4 | 8 | 16
    peakHoldSec: 2,     // 0 (OFF) | 1 | 2 | 4 | 8
    rangeDb: 60,        // 30 | 60
    det: 'PEAK',        // 'PEAK' | 'RMS'
    autoGain: false,    // Otomatik tepe hizalama
    eqOverlay: true,    // GEQ/TEQ arkasına şeffaf bindirme
    sensitivity: 'MED'  // 'LOW' | 'MED' | 'HIGH'
  };

  function loadCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return Object.assign({}, DEFAULT_CFG, raw || {});
    } catch (_) {
      return Object.assign({}, DEFAULT_CFG);
    }
  }
  function saveCfg(cfg) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg)); } catch (_) {}
  }

  const CFG = loadCfg();

  // 256-seviye Pro-Audio Spectrogram LUT (Qu-Pad+ renk skalası: -70 siyah → mor → mavi → cyan → yeşil → sarı → turuncu → +18 kırmızı)
  const HEAT_LUT = new Array(256);
  const HEAT_RGB = new Uint8Array(256 * 3);
  (function buildHeatLut() {
    const stops = [
      [0.00,   5,   7,  14],
      [0.12,  28,   9,  52],
      [0.24,  24,  30, 184],
      [0.36,   0, 118, 255],
      [0.50,   0, 229, 255],
      [0.64,  28, 232,  92],
      [0.78, 255, 230,  25],
      [0.90, 255, 122,  15],
      [1.00, 255,  34,  44]
    ];
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let a = stops[0], b = stops[stops.length - 1];
      for (let k = 0; k < stops.length - 1; k++) {
        if (t >= stops[k][0] && t <= stops[k + 1][0]) { a = stops[k]; b = stops[k + 1]; break; }
      }
      const u = (b[0] - a[0]) > 0 ? (t - a[0]) / (b[0] - a[0]) : 0;
      const r = Math.round(a[1] + (b[1] - a[1]) * u);
      const g = Math.round(a[2] + (b[2] - a[2]) * u);
      const bl = Math.round(a[3] + (b[3] - a[3]) * u);
      HEAT_RGB[i * 3] = r;
      HEAT_RGB[i * 3 + 1] = g;
      HEAT_RGB[i * 3 + 2] = bl;
      HEAT_LUT[i] = `rgb(${r},${g},${bl})`;
    }
  })();

  function getMixerBandCount() {
    const m = NG.S && NG.S.mixer;
    if (m === 'qu24') return 31;
    return 100; // XR18 / MR18 (/meters/4) ve X32 / M32 (/meters/15)
  }

  // Her canvas kimliği için hafif izole durum (Tools RTA + Stereo Spec + XR GEQ)
  const CANVAS_STATES = new Map();
  function getCanvasState(id) {
    let st = CANVAS_STATES.get(id);
    if (!st) {
      st = {
        cur: new Float32Array(100),
        curR: new Float32Array(100),
        peak: new Float32Array(100),
        peakTs: new Float32Array(100),
        off: document.createElement('canvas'),
        offCtx: null,
        rowImg: null,
        offR: document.createElement('canvas'),
        offCtxR: null,
        rowImgR: null,
        lastSpecTs: 0,
        agGain: 1.0
      };
      CANVAS_STATES.set(id, st);
    }
    return st;
  }

  function getRtaSourcesForMixer() {
    const m = (NG.S && NG.S.mixer) || 'xr18';
    const S = NG.S;
    if (m === 'qu24') {
      const list = [{ idx: -1, lbl: 'PAFL / SEL' }];
      for (let i = 0; i < 24; i++) list.push({ idx: i, lbl: 'CH' + String(i + 1).padStart(2, '0') });
      list.push({ idx: 24, lbl: 'ST1' }, { idx: 25, lbl: 'ST2' }, { idx: 26, lbl: 'ST3' });
      list.push({ idx: 31, lbl: 'MAIN LR' });
      return list;
    }
    if (m === 'x32') {
      const list = [{ idx: -1, lbl: 'AUTO (SEL)' }];
      for (let i = 0; i < 32; i++) list.push({ idx: i, lbl: 'CH' + String(i + 1).padStart(2, '0') });
      for (let b = 0; b < 16; b++) list.push({ idx: 40 + b, lbl: 'BUS ' + (b + 1) });
      list.push({ idx: 63, lbl: 'MAIN LR' });
      return list;
    }
    return [
      { idx: -1, lbl: 'AUTO (SEL)' },
      ...Array.from({ length: 16 }, (_, i) => ({ idx: i, lbl: 'CH' + String(i + 1).padStart(2, '0') })),
      { idx: 16, lbl: 'AUX IN' },
      { idx: 17, lbl: 'FX1 RET' }, { idx: 18, lbl: 'FX2 RET' },
      { idx: 19, lbl: 'FX3 RET' }, { idx: 20, lbl: 'FX4 RET' },
      { idx: 21, lbl: 'AUX 1' }, { idx: 22, lbl: 'AUX 2' }, { idx: 23, lbl: 'AUX 3' },
      { idx: 24, lbl: 'AUX 4' }, { idx: 25, lbl: 'AUX 5' }, { idx: 26, lbl: 'AUX 6' },
      { idx: 31, lbl: 'MAIN LR' }
    ];
  }

  function formatTargetWithName(kind, idx) {
    const S = NG.S;
    if (!S) return 'MAIN LR';
    if (kind === 'main') return 'MAIN LR';
    if (kind === 'ch') {
      const c = S.ch && S.ch[idx];
      const code = NG.chCode ? NG.chCode(idx) : ('CH' + String(idx + 1).padStart(2, '0'));
      const nm = c && c.name && c.name.trim() && c.name.trim().toUpperCase() !== code.toUpperCase() ? ` · ${c.name.trim()}` : '';
      return code + nm;
    }
    if (kind === 'bus') {
      const b = S.buses && S.buses[idx];
      const code = (b && b.code) || (S.mixer === 'qu24' ? `MIX ${idx + 1}` : `BUS ${idx + 1}`);
      const nm = b && b.name && b.name.trim() && b.name.trim().toUpperCase() !== code.toUpperCase() ? ` · ${b.name.trim()}` : '';
      return code + nm;
    }
    if (kind === 'fxret') return `FX${idx + 1} RET`;
    if (kind === 'fxsend') return `FX${idx + 1} SEND`;
    return 'MAIN LR';
  }

  function getActiveSourceLabel() {
    const S = NG.S;
    if (CFG.soloPriority && S && S.pafl) {
      const p = String(S.pafl);
      const mCh = p.match(/^ch:(\d+)$/);
      const mBus = p.match(/^bus:(\d+)$/);
      if (mCh) return `PAFL · ${formatTargetWithName('ch', +mCh[1])}`;
      if (mBus) return `PAFL · ${formatTargetWithName('bus', +mBus[1])}`;
      if (p === 'main') return 'PAFL · MAIN LR';
      return `PAFL · ${p.toUpperCase()}`;
    }
    if (CFG.sourceIdx >= 0) {
      const list = getRtaSourcesForMixer();
      const found = list.find(s => s.idx === CFG.sourceIdx);
      if (found) {
        if (S && S.ch && CFG.sourceIdx < S.ch.length && /^CH\d+|^AUX|^ST\d/.test(found.lbl)) {
          return formatTargetWithName('ch', CFG.sourceIdx);
        }
        return found.lbl;
      }
    }
    if (S) {
      const k = S.selKind || 'ch';
      const idx = k === 'bus' ? (S.selBus || 0) : (k === 'fxret' ? (S.selFx || 0) : (S.sel || 0));
      return formatTargetWithName(k, idx);
    }
    return 'MAIN LR';
  }

  function syncSourceToMixer() {
    const br = NG.MixerBridge;
    const S = NG.S;
    if (!br) return;
    if (CFG.soloPriority && S && S.pafl) {
      const mCh = String(S.pafl).match(/^ch:(\d+)$/);
      const mBus = String(S.pafl).match(/^bus:(\d+)$/);
      if (mCh && br.setRtaSource) { br.setRtaSource('ch', +mCh[1]); return; }
      if (mBus && br.setRtaSource) { br.setRtaSource('bus', +mBus[1]); return; }
      if (S.pafl === 'main' && br.setRtaSource) { br.setRtaSource('main', 0); return; }
    }
    if (CFG.sourceIdx >= 0 && br.setRtaSourceIdx) {
      br.setRtaSourceIdx(CFG.sourceIdx);
    } else if (S && br.setRtaSource) {
      const k = S.selKind || 'ch';
      const idx = k === 'bus' ? (S.selBus || 0) : (k === 'main' ? 0 : (S.sel || 0));
      br.setRtaSource(k, idx);
    }
  }

  // 100-bant canlı spektrum verisini üret (gerçek XR18/X32/Qu-24 veya hafif stereo demo simülasyonu)
  function sample100Bands(outArr, timeSec, side) {
    const br = NG.MixerBridge;
    const m = br && br.meters;
    const liveArr = side === 'R'
      ? ((m && m.rtaR && m.rtaR.length >= 31) ? m.rtaR : (m && m.rta))
      : ((m && m.rtaL && m.rtaL.length >= 31) ? m.rtaL : (m && m.rta));
    const hasLive = !!(br && br.connected && (br.mode === 'udp' || br.mode === 'tcp') && liveArr && liveArr.length >= 31 && m && m.live);
    const rangeNorm = CFG.rangeDb === 30 ? 2.0 : 1.0;

    if (hasLive) {
      const n = liveArr.length;
      for (let i = 0; i < 100; i++) {
        const srcPos = (i / 99) * (n - 1);
        const i0 = Math.floor(srcPos);
        const i1 = Math.min(n - 1, i0 + 1);
        const frac = srcPos - i0;
        let raw = (liveArr[i0] || -90) * (1 - frac) + (liveArr[i1] || -90) * frac;
        // dBFS (-90..0) geliyorsa 0..1 normalize et; 0..1 geliyorsa doğrudan kullan
        let v = raw < 0 ? clamp((raw + 78) / 66, 0, 1) : clamp(raw, 0, 1);
        if (CFG.rangeDb === 30) v = clamp((v - 0.5) * 2.0, 0, 1);
        outArr[i] = clamp(v, 0, 1);
      }
      return;
    }

    // DEMO kapalıysa (ve canlı mikser yoksa) RTA / Spectrogram tamamen sessiz (0)
    const isDemo = typeof NG.isDemoActive === 'function' && NG.isDemoActive();
    if (!isDemo) {
      outArr.fill(0);
      return;
    }

    // Hafif, sıfır-alloc müzikal Stereo DEMO spektrumu (Sol/Sağ hafif faz farklı, doğal sahne enerjisi)
    const S = NG.S;
    const ch = (S && S.ch && S.ch[S.sel || 0]) || null;
    const baseLv = ch ? clamp(((ch._lv || 0) * 0.78), 0.0, 0.90) : 0;
    if (baseLv <= 0.01) {
      outArr.fill(0);
      return;
    }
    const ph = side === 'R' ? 1.37 : 0.0;
    const kick = Math.pow(Math.max(0, Math.sin(timeSec * 5.4 + ph * 0.15)), 5) * 0.24;
    for (let i = 0; i < 100; i++) {
      const u = i / 99;
      const rollLow = clamp((u - 0.05) / 0.14, 0, 1);
      const rollHi = clamp((0.97 - u) / 0.12, 0, 1);
      const env = rollLow * rollHi;
      const body = Math.exp(-Math.pow((u - 0.28) / 0.16, 2)) * (0.28 + kick)
                 + Math.exp(-Math.pow((u - 0.54) / 0.18, 2)) * 0.24
                 + Math.exp(-Math.pow((u - 0.76) / 0.12, 2)) * 0.16;
      const wave1 = Math.sin(timeSec * 2.9 + i * 0.21 + ph) * 0.07;
      const wave2 = Math.cos(timeSec * 4.8 - i * 0.37 - ph * 0.7) * 0.05;
      const v = clamp((baseLv * 0.42 + body + wave1 + wave2) * env * (rangeNorm > 1 ? 1.2 : 1.0), 0.0, 0.98);
      outArr[i] = v;
    }
  }

  const _tmpRaw = new Float32Array(100);
  const _tmpRawR = new Float32Array(100);

  function applySensitivity(v) {
    if (CFG.sensitivity === 'LOW') return clamp(Math.pow(clamp(v, 0, 1), 1.38) * 0.76, 0, 1);
    if (CFG.sensitivity === 'HIGH') return clamp(Math.pow(clamp(v, 0, 1), 0.76) * 1.24, 0, 1);
    return clamp(Math.pow(clamp(v, 0, 1), 1.04) * 1.02, 0, 1);
  }

  function pushWaterfallRow(off, offCtx, rowImg, ow, oh, vals) {
    const stepY = 2;
    offCtx.drawImage(off, 0, 0, ow, oh - stepY, 0, stepY, ow, oh - stepY);
    const data = rowImg.data;
    for (let x = 0; x < ow; x++) {
      const pos = (x / Math.max(1, ow - 1)) * 99;
      const i0 = Math.floor(pos);
      const i1 = Math.min(99, i0 + 1);
      const f = pos - i0;
      // Smoothstep yatay enterpolasyon → bloklaşmasız ipek gibi akış
      const s = f * f * (3 - 2 * f);
      const v = applySensitivity(vals[i0] * (1 - s) + vals[i1] * s);
      const ci = clamp(Math.round(v * 255), 0, 255) * 3;
      const r = HEAT_RGB[ci], g = HEAT_RGB[ci + 1], b = HEAT_RGB[ci + 2];
      for (let y = 0; y < stepY; y++) {
        const p = (y * ow + x) * 4;
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
        data[p + 3] = 255;
      }
    }
    offCtx.putImageData(rowImg, 0, 0);
  }

  function stepSpectrumState(st, nowMs, freeze, stereo) {
    if (freeze) return;
    const tSec = nowMs * 0.001;
    sample100Bands(_tmpRaw, tSec, 'L');
    if (stereo) sample100Bands(_tmpRawR, tSec, 'R');

    let rawMax = 0.05;
    for (let i = 0; i < 100; i++) if (_tmpRaw[i] > rawMax) rawMax = _tmpRaw[i];
    const targetAg = CFG.autoGain ? clamp(0.82 / rawMax, 0.6, 2.6) : 1.0;
    st.agGain += (targetAg - st.agGain) * 0.08;

    const dt = 1 / 30;
    const decayRate = clamp(dt / Math.max(0.25, CFG.decaySec), 0.002, 0.25);
    const riseRate = CFG.det === 'RMS' ? 0.22 : 0.72;
    const holdMs = CFG.peakHoldSec * 1000;

    for (let i = 0; i < 100; i++) {
      const v = clamp(_tmpRaw[i] * st.agGain, 0, 1);
      if (v >= st.cur[i]) st.cur[i] += (v - st.cur[i]) * riseRate;
      else st.cur[i] = Math.max(v, st.cur[i] - decayRate);

      if (stereo) {
        const vR = clamp(_tmpRawR[i] * st.agGain, 0, 1);
        if (vR >= st.curR[i]) st.curR[i] += (vR - st.curR[i]) * riseRate;
        else st.curR[i] = Math.max(vR, st.curR[i] - decayRate);
      }

      if (CFG.peakHoldSec > 0) {
        if (st.cur[i] >= st.peak[i]) {
          st.peak[i] = st.cur[i];
          st.peakTs[i] = nowMs;
        } else if (nowMs - st.peakTs[i] > holdMs) {
          st.peak[i] = Math.max(st.cur[i], st.peak[i] - decayRate * 0.7);
        }
      } else {
        st.peak[i] = st.cur[i];
      }
    }
  }

  function findPeak(arr) {
    let pIdx = 0, pVal = 0;
    for (let i = 0; i < 100; i++) {
      if (arr[i] > pVal) { pVal = arr[i]; pIdx = i; }
    }
    const peakHz = Math.round(20 * Math.pow(1000, pIdx / 99));
    const peakDb = -CFG.rangeDb + pVal * CFG.rangeDb;
    return { peakHz, peakDb };
  }

  /**
   * 100-bant / 31-bant (miksere göre) RTA veya tek panel Spectrograph çizer.
   */
  function draw(id, ctx, W, H, nowMs, opts = {}) {
    if (!ctx || W < 16 || H < 16) return { peakHz: 1000, peakDb: -60 };
    const st = getCanvasState(id);
    const mode = opts.forceMode || CFG.mode;
    const padB = opts.bottomPad || 0;
    const drawH = Math.max(12, H - padB);
    const alpha = opts.alpha !== undefined ? opts.alpha : 1;

    stepSpectrumState(st, nowMs, !!opts.freeze, false);
    const pk = findPeak(st.cur);

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = alpha;

    if (mode === 'spec') {
      const ow = Math.max(140, Math.min(480, Math.round(W)));
      const oh = Math.max(60, Math.min(260, Math.round(drawH)));
      if (st.off.width !== ow || st.off.height !== oh || !st.offCtx || !st.rowImg) {
        st.off.width = ow;
        st.off.height = oh;
        st.offCtx = st.off.getContext('2d', { alpha: false });
        st.offCtx.fillStyle = '#05070e';
        st.offCtx.fillRect(0, 0, ow, oh);
        st.rowImg = st.offCtx.createImageData(ow, 2);
      }
      if (!opts.freeze && (nowMs - st.lastSpecTs >= 32)) {
        st.lastSpecTs = nowMs;
        pushWaterfallRow(st.off, st.offCtx, st.rowImg, ow, oh, st.cur);
      }
      ctx.drawImage(st.off, 0, 0, W, drawH);
    } else {
      // Miksere göre gerçek bant sayısı (Qu-24: 31 bant, XR18/X32: 100 bant) + opsiyonel net dB & Hz eksenleri
      const nBars = opts.bandCount || getMixerBandCount();
      const showAxes = !!opts.drawAxes;
      const padL = showAxes ? 36 : 0;
      const padR = showAxes ? 12 : 0;
      const padT = showAxes ? 10 : 2;
      const padAxB = showAxes ? 20 : 0;
      const plotX = padL;
      const plotW = Math.max(20, W - padL - padR);
      const plotH = Math.max(20, drawH - padT - padAxB);
      const plotBot = padT + plotH;

      const logMin = Math.log10(20), logSpan = Math.log10(20000) - logMin;

      if (opts.drawGrid || showAxes) {
        // Yatay dB ızgarası + sol dB etiketleri
        const rng = CFG.rangeDb === 30 ? 30 : 60;
        const steps = 5;
        ctx.font = '400 9.5px monospace';
        ctx.textAlign = 'right';
        for (let g = 0; g <= steps; g++) {
          const frac = g / steps;
          const gy = Math.round(padT + frac * plotH) + 0.5;
          ctx.strokeStyle = g === 0 ? 'rgba(90, 130, 168, 0.45)' : 'rgba(42, 66, 92, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(plotX, gy); ctx.lineTo(plotX + plotW, gy); ctx.stroke();
          if (showAxes) {
            const dbVal = Math.round(-frac * rng);
            ctx.fillStyle = g === 0 ? '#d8ebfc' : '#8fb0ce';
            ctx.fillText(dbVal === 0 ? '0 dB' : String(dbVal), plotX - 5, gy + 3);
          }
        }

        // Dikey frekans ızgarası + alt Hz etiketleri
        if (showAxes) {
          const barFreqs = [
            { f: 20, l: '20' }, { f: 31.5, l: '31' }, { f: 63, l: '63' }, { f: 125, l: '125' },
            { f: 250, l: '250' }, { f: 500, l: '500' }, { f: 1000, l: '1k' }, { f: 2000, l: '2k' },
            { f: 4000, l: '4k' }, { f: 8000, l: '8k' }, { f: 16000, l: '16k' }, { f: 20000, l: '20k' }
          ];
          ctx.font = '400 9.5px monospace';
          ctx.textAlign = 'center';
          for (let i = 0; i < barFreqs.length; i++) {
            const fr = barFreqs[i];
            const tx = Math.round(plotX + ((Math.log10(fr.f) - logMin) / logSpan) * plotW) + 0.5;
            ctx.strokeStyle = 'rgba(42, 66, 92, 0.34)';
            ctx.beginPath(); ctx.moveTo(tx, padT); ctx.lineTo(tx, plotBot); ctx.stroke();
            ctx.fillStyle = '#c4d9ec';
            ctx.fillText(fr.l, tx, plotBot + 13);
          }
          ctx.strokeStyle = 'rgba(110, 150, 188, 0.4)';
          ctx.strokeRect(plotX + 0.5, padT + 0.5, plotW - 1, plotH - 1);
        }
      }

      const grad = ctx.createLinearGradient(0, plotBot, 0, padT);
      grad.addColorStop(0.00, '#008cff');
      grad.addColorStop(0.32, '#00e5ff');
      grad.addColorStop(0.58, '#2ee673');
      grad.addColorStop(0.78, '#ffd026');
      grad.addColorStop(0.90, '#ff8a1c');
      grad.addColorStop(0.98, '#ff2d3c');

      const slotW = plotW / nBars;
      const gap = nBars <= 36 ? Math.max(2, slotW * 0.18) : Math.max(0.9, slotW * 0.16);
      const barW = Math.max(1.4, slotW - gap);
      for (let i = 0; i < nBars; i++) {
        const s0 = Math.floor((i / nBars) * 100);
        const s1 = Math.max(s0 + 1, Math.floor(((i + 1) / nBars) * 100));
        let v = 0, p = 0;
        for (let k = s0; k < s1 && k < 100; k++) {
          if (st.cur[k] > v) v = st.cur[k];
          if (st.peak[k] > p) p = st.peak[k];
        }
        const bh = Math.max(1, v * (plotH - 2));
        const x = plotX + i * slotW + gap * 0.5;
        ctx.fillStyle = grad;
        ctx.fillRect(x, plotBot - bh, barW, bh);
        if (CFG.peakHoldSec > 0) {
          const py = plotBot - Math.max(2, p * (plotH - 2));
          ctx.fillStyle = p >= 0.85 ? '#ff5a67' : (p >= 0.65 ? '#ffe066' : '#8ef0ff');
          ctx.fillRect(x, py - 1.8, barW, 2);
        }
      }
    }

    ctx.restore();
    return pk;
  }

  /**
   * Qu-Pad+ Stüdyo Kalitesinde İkili Left | Right Stereo Spectrogram
   * (Sol/Sağ şelale + 0–8 secs zaman ekseni + 20Hz–20kHz + orta Colour Scale)
   */
  const SPEC_FREQS = [
    { f: 20, l: '20' }, { f: 50, l: '50' }, { f: 100, l: '100' }, { f: 250, l: '250' },
    { f: 500, l: '500' }, { f: 1000, l: '1k' }, { f: 2500, l: '2k5' },
    { f: 5000, l: '5k' }, { f: 10000, l: '10k' }, { f: 20000, l: '20k' }
  ];

  function drawStereoSpec(id, ctx, W, H, nowMs, opts = {}) {
    if (!ctx || W < 120 || H < 80) return { peakHz: 1000, peakDb: -60 };
    const st = getCanvasState(id);
    stepSpectrumState(st, nowMs, !!opts.freeze, true);
    const pk = findPeak(st.cur);

    const padT = 22, padB = 28, padR = 12;
    const axisW = 34;
    const scaleW = 66;
    const plotH = Math.max(48, H - padT - padB);
    const panelW = Math.max(60, Math.floor((W - padR - axisW * 2 - scaleW) / 2));

    const leftX = axisW;
    const scaleX = leftX + panelW + 8;
    const rightX = scaleX + scaleW + axisW - 8;

    const ow = Math.max(160, Math.min(420, panelW));
    const oh = Math.max(80, Math.min(240, Math.round(plotH)));

    if (st.off.width !== ow || st.off.height !== oh || !st.offCtx || !st.rowImg) {
      st.off.width = ow; st.off.height = oh;
      st.offCtx = st.off.getContext('2d', { alpha: false });
      st.offCtx.fillStyle = '#05070e'; st.offCtx.fillRect(0, 0, ow, oh);
      st.rowImg = st.offCtx.createImageData(ow, 2);
    }
    if (st.offR.width !== ow || st.offR.height !== oh || !st.offCtxR || !st.rowImgR) {
      st.offR.width = ow; st.offR.height = oh;
      st.offCtxR = st.offR.getContext('2d', { alpha: false });
      st.offCtxR.fillStyle = '#05070e'; st.offCtxR.fillRect(0, 0, ow, oh);
      st.rowImgR = st.offCtxR.createImageData(ow, 2);
    }

    if (!opts.freeze && (nowMs - st.lastSpecTs >= 32)) {
      st.lastSpecTs = nowMs;
      pushWaterfallRow(st.off, st.offCtx, st.rowImg, ow, oh, st.cur);
      pushWaterfallRow(st.offR, st.offCtxR, st.rowImgR, ow, oh, st.curR);
    }

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    // İki şelale panelini çiz
    const drawPanel = (px, offCv, title) => {
      ctx.drawImage(offCv, px, padT, panelW, plotH);
      ctx.strokeStyle = 'rgba(130, 170, 210, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, padT + 0.5, panelW - 1, plotH - 1);

      // Başlık (Left / Right)
      ctx.fillStyle = '#e4f0fb';
      ctx.font = '500 12px Roboto, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(title, px + panelW, padT - 6);

      // Dikey zaman ekseni (0..8 secs, üstte 8 altta 0)
      ctx.fillStyle = '#b9cde0';
      ctx.font = '400 10px monospace';
      ctx.textAlign = 'right';
      for (let s = 0; s <= 8; s += 2) {
        const y = padT + plotH - (s / 8) * plotH;
        ctx.fillText(String(s), px - 5, y + 3.5);
        ctx.strokeStyle = 'rgba(180, 210, 240, 0.45)';
        ctx.beginPath(); ctx.moveTo(px - 3, y); ctx.lineTo(px, y); ctx.stroke();
      }
      ctx.save();
      ctx.translate(px - 22, padT + 22);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#9db5cc';
      ctx.font = '400 10px Roboto, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('secs', 0, 0);
      ctx.restore();

      // Alt logaritmik frekans ekseni (20 Hz .. 20 kHz)
      ctx.fillStyle = '#c8dcee';
      ctx.font = '400 9.5px monospace';
      ctx.textAlign = 'center';
      const logMin = Math.log10(20), logSpan = Math.log10(20000) - logMin;
      for (let i = 0; i < SPEC_FREQS.length; i++) {
        const fr = SPEC_FREQS[i];
        const rx = (Math.log10(fr.f) - logMin) / logSpan;
        const tx = px + rx * panelW;
        ctx.strokeStyle = 'rgba(180, 210, 240, 0.4)';
        ctx.beginPath(); ctx.moveTo(tx, padT + plotH); ctx.lineTo(tx, padT + plotH + 3); ctx.stroke();
        ctx.fillText(fr.l, tx, padT + plotH + 13);
      }
      ctx.fillStyle = '#9db5cc';
      ctx.textAlign = 'right';
      ctx.fillText('Hz', px + panelW, padT + plotH + 24);
    };

    drawPanel(leftX, st.off, 'Left');
    drawPanel(rightX, st.offR, 'Right');

    // Orta dikey Colour Scale (-70 .. +18 dB)
    const barW = 12;
    const barX = scaleX + Math.floor(scaleW * 0.56);
    const barGrad = ctx.createLinearGradient(0, padT + plotH, 0, padT);
    barGrad.addColorStop(0.00, '#05070e');
    barGrad.addColorStop(0.12, '#1c0934');
    barGrad.addColorStop(0.24, '#181eb8');
    barGrad.addColorStop(0.36, '#0076ff');
    barGrad.addColorStop(0.50, '#00e5ff');
    barGrad.addColorStop(0.64, '#1ce85c');
    barGrad.addColorStop(0.78, '#ffe619');
    barGrad.addColorStop(0.90, '#ff7a0f');
    barGrad.addColorStop(1.00, '#ff222c');
    ctx.fillStyle = barGrad;
    ctx.fillRect(barX, padT, barW, plotH);
    ctx.strokeStyle = 'rgba(160, 195, 225, 0.45)';
    ctx.strokeRect(barX + 0.5, padT + 0.5, barW - 1, plotH - 1);

    const scaleTicks = [
      { p: 1.00, l: '18' },
      { p: 0.80, l: '0dB' },
      { p: 0.58, l: '-20' },
      { p: 0.35, l: '-40' },
      { p: 0.00, l: '-70' }
    ];
    ctx.fillStyle = '#c8dcee';
    ctx.font = '400 9.5px monospace';
    ctx.textAlign = 'right';
    scaleTicks.forEach(tk => {
      const y = padT + plotH - tk.p * plotH;
      ctx.fillText(tk.l, barX - 4, y + 3);
      ctx.strokeStyle = 'rgba(200, 220, 240, 0.55)';
      ctx.beginPath(); ctx.moveTo(barX - 2, y); ctx.lineTo(barX, y); ctx.stroke();
    });
    ctx.fillStyle = '#9db5cc';
    ctx.font = '400 9px Roboto, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Colour Scale', scaleX + scaleW * 0.5, padT + plotH + 16);

    ctx.restore();
    return pk;
  }

  /**
   * Bölünmüş Mod (İKİSİ — Tablet Varsayılanı):
   * Üst %46: dB & Hz eksenli miksere göre RTA barları | Alt %54: İkili Left/Right Stereo Spectrogram
   */
  function drawSplitRtaAndSpec(id, ctx, W, H, nowMs, opts = {}) {
    if (!ctx || W < 120 || H < 140) return { peakHz: 1000, peakDb: -60 };
    const topH = Math.max(82, Math.floor(H * 0.46));
    const botY = topH + 5;
    const botH = Math.max(82, H - botY);

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    // Üst: dB + Hz eksenli miksere göre gerçek bant sayısında RTA barları
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, topH);
    ctx.clip();
    const pk = draw(id + '_bar', ctx, W, topH, nowMs, {
      forceMode: 'bar',
      freeze: opts.freeze,
      drawGrid: true,
      drawAxes: true
    });
    ctx.restore();

    // Ayırıcı ince çizgi
    ctx.strokeStyle = 'rgba(46, 76, 108, 0.72)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, topH + 2.5);
    ctx.lineTo(W, topH + 2.5);
    ctx.stroke();

    // Alt: İkili Left / Right Stereo Spectrogram
    ctx.save();
    ctx.translate(0, botY);
    drawStereoSpec(id + '_spec', ctx, W, botH, nowMs, { freeze: opts.freeze });
    ctx.restore();

    ctx.restore();
    return pk;
  }

  /* ---------------- Dokunmatik RTA Ayarları Yüzer Penceresi ---------------- */
  let popEl = null;

  function ensurePopup() {
    if (popEl) return popEl;
    popEl = document.createElement('div');
    popEl.className = 'rta-pop-back hidden';
    popEl.id = 'rtaCfgModal';
    popEl.addEventListener('click', (e) => {
      if (e.target === popEl) closeSettings();
    });
    document.body.appendChild(popEl);
    return popEl;
  }

  function renderPopup() {
    const el = ensurePopup();
    const nBands = getMixerBandCount();
    const sources = getRtaSourcesForMixer();
    el.innerHTML = `
      <div class="rta-pop-box" role="dialog" aria-modal="true">
        <div class="rta-pop-head">
          <b>📊 RTA &amp; SPECTROGRAM AYARLARI · ${getActiveSourceLabel()}</b>
          <button type="button" class="rta-pop-close" id="rtaPopClose">✕</button>
        </div>

        <div class="rta-pop-grid">
          <div class="rta-pop-card">
            <h6>GÖRÜNÜM MODU</h6>
            <div class="rta-seg-row">
              <button type="button" class="rta-opt-btn ${CFG.mode === 'bar' ? 'on' : ''}" data-rc="mode" data-v="bar">${nBands}-BANT RTA</button>
              <button type="button" class="rta-opt-btn ${CFG.mode === 'spec' ? 'on-am' : ''}" data-rc="mode" data-v="spec">L/R SPEC</button>
              ${!(document.getElementById('app') && document.getElementById('app').classList.contains('is-phone')) ? `<button type="button" class="rta-opt-btn ${CFG.mode === 'both' ? 'on-gr' : ''}" data-rc="mode" data-v="both">İKİSİ</button>` : ''}
            </div>
          </div>

          <div class="rta-pop-card">
            <h6>SPECTROGRAM HASSASİYETİ (SENSITIVITY)</h6>
            <div class="rta-seg-row">
              <button type="button" class="rta-opt-btn ${CFG.sensitivity === 'LOW' ? 'on-gr' : ''}" data-rc="sensitivity" data-v="LOW">LOW</button>
              <button type="button" class="rta-opt-btn ${CFG.sensitivity === 'MED' ? 'on-gr' : ''}" data-rc="sensitivity" data-v="MED">MED</button>
              <button type="button" class="rta-opt-btn ${CFG.sensitivity === 'HIGH' ? 'on-gr' : ''}" data-rc="sensitivity" data-v="HIGH">HIGH</button>
            </div>
          </div>

          <div class="rta-pop-card">
            <h6>RTA KONUMU (PRE / POST) &amp; DEDEKTÖR</h6>
            <div class="rta-seg-row">
              <button type="button" class="rta-opt-btn ${CFG.pos === 'PRE' ? 'on-am' : ''}" data-rc="pos" data-v="PRE">PRE EQ</button>
              <button type="button" class="rta-opt-btn ${CFG.pos === 'POST' ? 'on' : ''}" data-rc="pos" data-v="POST">POST EQ</button>
              <button type="button" class="rta-opt-btn ${CFG.det === 'PEAK' ? 'on' : ''}" data-rc="det" data-v="PEAK">PEAK</button>
              <button type="button" class="rta-opt-btn ${CFG.det === 'RMS' ? 'on-gr' : ''}" data-rc="det" data-v="RMS">RMS</button>
            </div>
          </div>

          <div class="rta-pop-card">
            <h6>DİNAMİK ARALIK &amp; YARDIMCILAR</h6>
            <div class="rta-seg-row">
              <button type="button" class="rta-opt-btn ${CFG.rangeDb === 30 ? 'on' : ''}" data-rc="rangeDb" data-v="30">30 dB</button>
              <button type="button" class="rta-opt-btn ${CFG.rangeDb === 60 ? 'on' : ''}" data-rc="rangeDb" data-v="60">60 dB</button>
              <button type="button" class="rta-opt-btn ${CFG.autoGain ? 'on-gr' : ''}" data-rc="autoGain" data-v="tog">AUTO GAIN</button>
              <button type="button" class="rta-opt-btn ${CFG.soloPriority ? 'on-am' : ''}" data-rc="soloPriority" data-v="tog">PAFL / SOLO TAKİP</button>
            </div>
          </div>

          <div class="rta-pop-card">
            <h6>DECAY (DÜŞÜŞ SÜRESİ)</h6>
            <div class="rta-seg-row">
              ${[0.5, 1, 2, 4, 8, 16].map(sec => `
                <button type="button" class="rta-opt-btn ${CFG.decaySec === sec ? 'on' : ''}" data-rc="decaySec" data-v="${sec}">${sec}s</button>
              `).join('')}
            </div>
          </div>

          <div class="rta-pop-card">
            <h6>PEAK HOLD (TEPE TUTMA)</h6>
            <div class="rta-seg-row">
              ${[0, 1, 2, 4, 8].map(sec => `
                <button type="button" class="rta-opt-btn ${CFG.peakHoldSec === sec ? 'on-am' : ''}" data-rc="peakHoldSec" data-v="${sec}">${sec === 0 ? 'OFF' : sec + 's'}</button>
              `).join('')}
            </div>
          </div>

          <div class="rta-pop-card full">
            <h6>RTA SOURCE (ANALİZ KAYNAĞI)</h6>
            <div class="rta-src-grid">
              ${sources.map(src => `
                <button type="button" class="rta-src-btn ${CFG.sourceIdx === src.idx ? 'on' : ''}" data-rsrc="${src.idx}">${src.lbl}</button>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    $('#rtaPopClose', el).onclick = closeSettings;
    $$('[data-rc]', el).forEach(btn => btn.onclick = () => {
      const k = btn.dataset.rc;
      const v = btn.dataset.v;
      if (v === 'tog') CFG[k] = !CFG[k];
      else if (k === 'decaySec' || k === 'peakHoldSec' || k === 'rangeDb') CFG[k] = Number(v);
      else CFG[k] = v;

      if (k === 'pos') {
        if (NG.G) NG.G.rtaPost = (CFG.pos === 'POST');
        if (NG.MixerBridge && NG.MixerBridge.setRtaPos) NG.MixerBridge.setRtaPos(CFG.pos === 'POST');
      }
      if (k === 'soloPriority') syncSourceToMixer();
      saveCfg(CFG);
      renderPopup();
      if (NG.renderTools && NG.S && NG.S.screen === 'tools') NG.renderTools();
    });

    $$('[data-rsrc]', el).forEach(btn => btn.onclick = () => {
      CFG.sourceIdx = Number(btn.dataset.rsrc);
      saveCfg(CFG);
      syncSourceToMixer();
      renderPopup();
      if (NG.renderTools && NG.S && NG.S.screen === 'tools') NG.renderTools();
    });
  }

  function openSettings() {
    renderPopup();
    ensurePopup().classList.remove('hidden');
  }
  function closeSettings() {
    if (popEl) popEl.classList.add('hidden');
  }

  /* ---------------- XR18 Bus 1–6 & Main LR: PEQ / GEQ / TEQ (31-Bant) ---------------- */
  let xrGeqBuilt = false;
  let xrGeqActiveBand = 17; // 1kHz
  let xrGeqDragging = false;
  let xrGeqCtx = null;

  function isXrBusOrMain() {
    const S = NG.S;
    if (!S || S.mixer !== 'xr18') return false;
    return S.selKind === 'main' || S.selKind === 'bus';
  }

  function getActiveOutTarget() {
    const S = NG.S;
    if (!S) return null;
    if (S.selKind === 'main') return { kind: 'main', idx: 0, obj: S.mainLr };
    if (S.selKind === 'bus') return { kind: 'bus', idx: S.selBus || 0, obj: S.buses[S.selBus || 0] };
    return null;
  }

  function buildXrGeqUi() {
    if (xrGeqBuilt) return;
    const vPeq = $('#v-peq');
    const quPeqWrap = $('#quPeqWrap');
    if (!vPeq || !quPeqWrap) return;
    xrGeqBuilt = true;

    const modeBar = document.createElement('div');
    modeBar.className = 'xr-eq-modebar hidden';
    modeBar.id = 'xrEqModeBar';
    modeBar.innerHTML = `
      <div class="xr-eq-seg">
        <button type="button" class="on" data-xreq="peq">6-BAND PEQ</button>
        <button type="button" data-xreq="geq">31-BAND GEQ</button>
        <button type="button" data-xreq="teq">31-BAND TEQ</button>
      </div>
      <div class="xr-eq-tools">
        <span class="xr-geq-read hidden" id="xrGeqRead">1k Hz · 0.0 dB</span>
        <button type="button" class="xr-eq-tbtn on-gr" id="xrGeqInBtn">● EQ IN</button>
        <button type="button" class="xr-eq-tbtn on-cy" id="xrGeqRtaBtn">RTA</button>
        <button type="button" class="xr-eq-tbtn" id="xrGeqSpecBtn">SPEC</button>
        <button type="button" class="xr-eq-tbtn hidden" id="xrGeqFlatBtn">↺ FLAT</button>
        <button type="button" class="xr-eq-tbtn" id="xrGeqCfgBtn">⚙ RTA</button>
      </div>
    `;
    vPeq.insertBefore(modeBar, quPeqWrap);

    const geqWrap = document.createElement('div');
    geqWrap.className = 'xr-geq31-wrap hidden';
    geqWrap.id = 'xrGeq31Wrap';
    const freqs = NG.XR_GEQ31_FREQS || Array.from({ length: 31 }, (_, i) => String(i + 1));
    geqWrap.innerHTML = `
      <canvas id="xrGeqRtaCanvas"></canvas>
      <div class="xr-geq31-zero"><span>0 dB</span></div>
      <div class="xr-geq31-bands" id="xrGeq31Bands">
        ${freqs.map((f, i) => `
          <div class="xr-gb" data-xg="${i}">
            <div class="xr-gb-track">
              <div class="xr-gb-rail"></div>
              <div class="xr-gb-fill"></div>
              <div class="xr-gb-thumb"></div>
            </div>
            <span class="xr-gb-lbl">${f}</span>
          </div>
        `).join('')}
      </div>
    `;
    vPeq.appendChild(geqWrap);

    $$('[data-xreq]', modeBar).forEach(btn => btn.onclick = () => {
      const tgt = getActiveOutTarget();
      if (!tgt || !tgt.obj || !tgt.obj.eq) return;
      const mStr = btn.dataset.xreq;
      const mVal = mStr === 'teq' ? 2 : (mStr === 'geq' ? 1 : 0);
      tgt.obj.eq.mode = mVal;
      if (NG.ensureGeq31) NG.ensureGeq31(tgt.obj);
      if (NG.MixerBridge && NG.MixerBridge.setEqMode) NG.MixerBridge.setEqMode(tgt.kind, tgt.idx, mVal);
      renderXrBusEqMode();
    });

    $('#xrGeqInBtn').onclick = () => {
      const tgt = getActiveOutTarget();
      if (!tgt || !tgt.obj || !tgt.obj.eq) return;
      tgt.obj.eq.on = !tgt.obj.eq.on;
      if (NG.MixerBridge && NG.MixerBridge.setEqOn) NG.MixerBridge.setEqOn(tgt.idx, tgt.obj.eq.on, tgt.kind);
      renderXrBusEqMode();
    };
    $('#xrGeqRtaBtn').onclick = () => {
      CFG.eqOverlay = !CFG.eqOverlay;
      saveCfg(CFG);
      renderXrBusEqMode();
    };
    $('#xrGeqSpecBtn').onclick = () => {
      CFG.mode = CFG.mode === 'spec' ? 'bar' : 'spec';
      saveCfg(CFG);
      updatePeqPillBar();
      renderXrBusEqMode();
    };
    $('#xrGeqCfgBtn').onclick = openSettings;
    $('#xrGeqFlatBtn').onclick = () => {
      const tgt = getActiveOutTarget();
      if (!tgt || !tgt.obj) return;
      const g31 = NG.ensureGeq31(tgt.obj);
      for (let i = 0; i < 31; i++) {
        g31[i] = 0;
        if (NG.MixerBridge && NG.MixerBridge.setBusGeqBand) NG.MixerBridge.setBusGeqBand(tgt.kind, tgt.idx, i, 0);
      }
      renderXrGeq31Bands();
    };

    // Parmakla çizilebilir 31-bant GEQ/TEQ etkileşimi
    const bandsEl = $('#xrGeq31Bands');
    const applyPointer = (ev) => {
      const tgt = getActiveOutTarget();
      if (!tgt || !tgt.obj) return;
      const g31 = NG.ensureGeq31(tgt.obj);
      const rect = bandsEl.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 20) return;
      const xRel = clamp((ev.clientX - rect.left) / rect.width, 0, 0.999);
      const bIdx = clamp(Math.floor(xRel * 31), 0, 30);
      const trackH = Math.max(20, rect.height - 26);
      const yRel = clamp((ev.clientY - rect.top - 6) / trackH, 0, 1);
      let db = Math.round(((1 - yRel) * 30 - 15) * 2) / 2; // 0.5 dB adım
      if (Math.abs(db) < 0.4) db = 0;
      g31[bIdx] = clamp(db, -15, 15);
      xrGeqActiveBand = bIdx;
      if (NG.MixerBridge && NG.MixerBridge.setBusGeqBand) NG.MixerBridge.setBusGeqBand(tgt.kind, tgt.idx, bIdx, g31[bIdx]);
      renderXrGeq31Bands();
    };

    bandsEl.addEventListener('pointerdown', (e) => {
      xrGeqDragging = true;
      bandsEl.setPointerCapture(e.pointerId);
      applyPointer(e);
    });
    bandsEl.addEventListener('pointermove', (e) => {
      if (!xrGeqDragging) return;
      applyPointer(e);
    });
    const endDrag = () => { xrGeqDragging = false; };
    bandsEl.addEventListener('pointerup', endDrag);
    bandsEl.addEventListener('pointercancel', endDrag);
    bandsEl.addEventListener('dblclick', (e) => {
      const col = e.target.closest('.xr-gb');
      const tgt = getActiveOutTarget();
      if (!col || !tgt || !tgt.obj) return;
      const idx = +col.dataset.xg;
      const g31 = NG.ensureGeq31(tgt.obj);
      g31[idx] = 0;
      if (NG.MixerBridge && NG.MixerBridge.setBusGeqBand) NG.MixerBridge.setBusGeqBand(tgt.kind, tgt.idx, idx, 0);
      renderXrGeq31Bands();
    });
  }

  function renderXrGeq31Bands() {
    const tgt = getActiveOutTarget();
    const bandsEl = $('#xrGeq31Bands');
    if (!tgt || !tgt.obj || !bandsEl) return;
    const g31 = NG.ensureGeq31(tgt.obj);
    const freqs = NG.XR_GEQ31_FREQS || [];
    const cols = bandsEl.children;
    for (let i = 0; i < 31 && i < cols.length; i++) {
      const db = clamp(g31[i] || 0, -15, 15);
      const pct = ((15 - db) / 30) * 100; // 0%=+15, 50%=0, 100%=-15
      const col = cols[i];
      col.classList.toggle('active', i === xrGeqActiveBand);
      const thumb = $('.xr-gb-thumb', col);
      const fill = $('.xr-gb-fill', col);
      if (thumb) thumb.style.top = pct + '%';
      if (fill) {
        fill.classList.toggle('neg', db < 0);
        if (db >= 0) {
          fill.style.top = pct + '%';
          fill.style.height = Math.max(0, 50 - pct) + '%';
        } else {
          fill.style.top = '50%';
          fill.style.height = Math.max(0, pct - 50) + '%';
        }
      }
    }
    const readEl = $('#xrGeqRead');
    if (readEl) {
      const fLbl = freqs[xrGeqActiveBand] || '1k';
      const v = g31[xrGeqActiveBand] || 0;
      readEl.textContent = `${fLbl} Hz · ${v > 0 ? '+' : ''}${v.toFixed(1)} dB`;
    }
  }

  function renderXrBusEqMode() {
    buildXrGeqUi();
    const modeBar = $('#xrEqModeBar');
    const geqWrap = $('#xrGeq31Wrap');
    const quPeqWrap = $('#quPeqWrap');
    if (!modeBar || !geqWrap || !quPeqWrap) return;

    const show = isXrBusOrMain();
    modeBar.classList.toggle('hidden', !show);
    if (!show) {
      geqWrap.classList.add('hidden');
      if (NG.S && NG.S.mixer !== 'qu24') quPeqWrap.classList.remove('hidden');
      return;
    }

    const tgt = getActiveOutTarget();
    const mode = (tgt && tgt.obj && tgt.obj.eq && tgt.obj.eq.mode) ? tgt.obj.eq.mode : 0; // 0=PEQ, 1=GEQ, 2=TEQ
    const isGraphic = mode === 1 || mode === 2;

    $$('[data-xreq]', modeBar).forEach(b => {
      const m = b.dataset.xreq === 'teq' ? 2 : (b.dataset.xreq === 'geq' ? 1 : 0);
      b.classList.toggle('on', m === mode);
    });

    const inBtn = $('#xrGeqInBtn');
    const eqOn = !!(tgt && tgt.obj && tgt.obj.eq && tgt.obj.eq.on);
    if (inBtn) {
      inBtn.classList.toggle('on-gr', eqOn);
      inBtn.textContent = eqOn ? '● EQ IN' : '○ EQ BYPASS';
    }
    const rtaBtn = $('#xrGeqRtaBtn');
    if (rtaBtn) rtaBtn.classList.toggle('on-cy', !!CFG.eqOverlay);
    const specBtn = $('#xrGeqSpecBtn');
    if (specBtn) specBtn.classList.toggle('on-am', CFG.mode === 'spec');
    const flatBtn = $('#xrGeqFlatBtn');
    if (flatBtn) flatBtn.classList.toggle('hidden', !isGraphic);
    const readEl = $('#xrGeqRead');
    if (readEl) readEl.classList.toggle('hidden', !isGraphic);

    quPeqWrap.classList.toggle('hidden', isGraphic);
    geqWrap.classList.toggle('hidden', !isGraphic);
    geqWrap.classList.toggle('is-teq', mode === 2);

    if (isGraphic) renderXrGeq31Bands();
  }

  function tickXrGeqRta(nowMs) {
    const geqWrap = $('#xrGeq31Wrap');
    if (!geqWrap || geqWrap.classList.contains('hidden')) return;
    if (!NG.S || NG.S.screen !== 'processing' || NG.S.view !== 'peq') return;
    const cv = $('#xrGeqRtaCanvas');
    if (!cv) return;
    const w = cv.clientWidth | 0;
    const h = cv.clientHeight | 0;
    if (w < 20 || h < 20) return;
    if (cv.width !== w || cv.height !== h || !xrGeqCtx) {
      cv.width = w;
      cv.height = h;
      xrGeqCtx = cv.getContext('2d');
    }
    if (!CFG.eqOverlay) {
      xrGeqCtx.clearRect(0, 0, w, h);
      return;
    }
    draw('xrGeq', xrGeqCtx, w, h, nowMs, { alpha: 0.72 });
  }

  NG.RtaEngine = {
    cfg: CFG,
    saveCfg: () => saveCfg(CFG),
    openSettings,
    closeSettings,
    draw,
    drawStereoSpec,
    drawSplitRtaAndSpec,
    getMixerBandCount,
    getActiveSourceLabel,
    syncSourceToMixer,
    renderXrBusEqMode,
    tickXrGeqRta
  };

  function boot() {
    buildXrGeqUi();
    // NG.renderAll çağrıldığında XR18 Bus/LR EQ modunu senkronize et
    if (typeof NG.renderAll === 'function' && !NG._xrGeqWrapped) {
      NG._xrGeqWrapped = true;
      const origRenderAll = NG.renderAll;
      NG.renderAll = function(...args) {
        const res = origRenderAll.apply(this, args);
        renderXrBusEqMode();
        return res;
      };
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
})();
