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

  const STORAGE_KEY = 'ngmix_rta_cfg_v1';

  const DEFAULT_CFG = {
    mode: 'bar',        // 'bar' | 'spec'
    pos: 'POST',        // 'PRE' | 'POST'
    sourceIdx: -1,      // -1 = Seçili Kanalı Takip Et, 0..15=CH1..16, 16=AUX, 17..20=FX1..4, 21..26=BUS1..6, 31=MAIN LR
    soloPriority: true, // PAFL/Solo basılı kanalı otomatik analiz et
    decaySec: 2,        // 0.5 | 1 | 2 | 4 | 8 | 16
    peakHoldSec: 2,     // 0 (OFF) | 1 | 2 | 4 | 8
    rangeDb: 60,        // 30 | 60
    det: 'PEAK',        // 'PEAK' | 'RMS'
    autoGain: false,    // Otomatik tepe hizalama
    eqOverlay: true     // PEQ arkasına şeffaf bindirme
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

  // 256-renklik önceden hesaplanmış Spectrograph LUT (mavi -> turkuaz -> sarı -> kırmızı)
  const HEAT_LUT = new Array(256);
  (function buildHeatLut() {
    const stops = [
      [0.00,   4,  10,  22],
      [0.18,   8,  42, 108],
      [0.38,  14, 155, 224],
      [0.58,  34, 226, 200],
      [0.74, 245, 215,  38],
      [0.88, 255, 136,  24],
      [1.00, 255,  42,  58]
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
      HEAT_LUT[i] = `rgb(${r},${g},${bl})`;
    }
  })();

  // Her canvas kimliği için hafif izole durum (Tools RTA + PEQ Overlay + XR GEQ)
  const CANVAS_STATES = new Map();
  function getCanvasState(id) {
    let st = CANVAS_STATES.get(id);
    if (!st) {
      st = {
        cur: new Float32Array(100),
        peak: new Float32Array(100),
        peakTs: new Float32Array(100),
        off: document.createElement('canvas'),
        offCtx: null,
        lastSpecTs: 0,
        agGain: 1.0
      };
      CANVAS_STATES.set(id, st);
    }
    return st;
  }

  // Kaynak listesi (XR18 /meters/4 gerçek indeksleri)
  const RTA_SOURCES = [
    { idx: -1, lbl: 'AUTO (SEL)' },
    ...Array.from({ length: 16 }, (_, i) => ({ idx: i, lbl: 'CH' + String(i + 1).padStart(2, '0') })),
    { idx: 16, lbl: 'AUX IN' },
    { idx: 17, lbl: 'FX1 RET' },
    { idx: 18, lbl: 'FX2 RET' },
    { idx: 19, lbl: 'FX3 RET' },
    { idx: 20, lbl: 'FX4 RET' },
    { idx: 21, lbl: 'BUS 1' },
    { idx: 22, lbl: 'BUS 2' },
    { idx: 23, lbl: 'BUS 3' },
    { idx: 24, lbl: 'BUS 4' },
    { idx: 25, lbl: 'BUS 5' },
    { idx: 26, lbl: 'BUS 6' },
    { idx: 31, lbl: 'MAIN LR' }
  ];

  function getActiveSourceLabel() {
    const S = NG.S;
    if (CFG.soloPriority && S && S.pafl) {
      return `SOLO (${String(S.pafl).toUpperCase()})`;
    }
    const found = RTA_SOURCES.find(s => s.idx === CFG.sourceIdx);
    return found ? found.lbl : 'AUTO (SEL)';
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

  // 100-bant canlı spektrum verisini üret (gerçek XR18 /meters/4 veya hafif demo simülasyonu)
  function sample100Bands(outArr, timeSec) {
    const br = NG.MixerBridge;
    const live = br && br.meters && br.meters.rta;
    const hasLive = !!(br && br.connected && br.mode === 'udp' && live && live.length >= 31);
    const rangeNorm = CFG.rangeDb === 30 ? 2.0 : 1.0; // 30 dB daha yakın zumlu görünüm

    if (hasLive) {
      const n = live.length;
      for (let i = 0; i < 100; i++) {
        const srcPos = (i / 99) * (n - 1);
        const i0 = Math.floor(srcPos);
        const i1 = Math.min(n - 1, i0 + 1);
        const frac = srcPos - i0;
        let v = (live[i0] || 0) * (1 - frac) + (live[i1] || 0) * frac;
        if (CFG.rangeDb === 30) v = clamp((v - 0.5) * 2.0, 0, 1);
        outArr[i] = clamp(v, 0, 1);
      }
      return;
    }

    // Hafif, sıfır-alloc DEMO spektrumu (müzikal pembe gürültü + formant)
    const S = NG.S;
    const ch = (S && S.ch && S.ch[S.sel || 0]) || null;
    const baseLv = ch && !ch.mute ? clamp(((ch._lv || 0.35) * 0.78 + 0.14), 0.08, 0.92) : 0.12;
    for (let i = 0; i < 100; i++) {
      const u = i / 99;
      const tilt = 0.82 - u * 0.44;
      const wave1 = Math.sin(timeSec * 3.1 + i * 0.24) * 0.09;
      const wave2 = Math.cos(timeSec * 5.7 - i * 0.41) * 0.06;
      const formant = Math.exp(-Math.pow((u - 0.26) / 0.14, 2)) * 0.18
                    + Math.exp(-Math.pow((u - 0.58) / 0.12, 2)) * 0.14;
      let v = clamp((baseLv * tilt + formant + wave1 + wave2) * (rangeNorm > 1 ? 1.25 : 1.0), 0.01, 0.98);
      outArr[i] = v;
    }
  }

  const _tmpRaw = new Float32Array(100);

  /**
   * 100-bant RTA veya Spectrograph (şelale ısı haritası) çizer.
   * @param {string} id - Canvas benzersiz anahtarı
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} W - Mantıksal genişlik
   * @param {number} H - Mantıksal yükseklik
   * @param {number} nowMs - performance.now()
   * @param {object} opts - { alpha, forceMode, freeze, bottomPad }
   */
  function draw(id, ctx, W, H, nowMs, opts = {}) {
    if (!ctx || W < 16 || H < 16) return { peakHz: 1000, peakDb: -60 };
    const st = getCanvasState(id);
    const mode = opts.forceMode || CFG.mode;
    const padB = opts.bottomPad || 0;
    const drawH = Math.max(12, H - padB);
    const alpha = opts.alpha !== undefined ? opts.alpha : 1;

    if (!opts.freeze) {
      sample100Bands(_tmpRaw, nowMs * 0.001);

      // Auto Gain: tepeyi ~0.82 seviyesine yumuşak ölçekle
      let rawMax = 0.05;
      for (let i = 0; i < 100; i++) if (_tmpRaw[i] > rawMax) rawMax = _tmpRaw[i];
      const targetAg = CFG.autoGain ? clamp(0.82 / rawMax, 0.6, 2.6) : 1.0;
      st.agGain += (targetAg - st.agGain) * 0.08;

      // Decay (0.5s - 16s) ve Peak/RMS yumuşatma
      const dt = 1 / 30;
      const decayRate = clamp(dt / Math.max(0.25, CFG.decaySec), 0.002, 0.25);
      const riseRate = CFG.det === 'RMS' ? 0.22 : 0.72;
      const holdMs = CFG.peakHoldSec * 1000;

      for (let i = 0; i < 100; i++) {
        const v = clamp(_tmpRaw[i] * st.agGain, 0, 1);
        if (v >= st.cur[i]) st.cur[i] += (v - st.cur[i]) * riseRate;
        else st.cur[i] = Math.max(v, st.cur[i] - decayRate);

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

    // Tepe frekansını bul (20 Hz .. 20 kHz logaritmik)
    let pIdx = 0, pVal = 0;
    for (let i = 0; i < 100; i++) {
      if (st.cur[i] > pVal) { pVal = st.cur[i]; pIdx = i; }
    }
    const peakHz = Math.round(20 * Math.pow(1000, pIdx / 99));
    const peakDb = -CFG.rangeDb + pVal * CFG.rangeDb;

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = alpha;

    if (mode === 'spec') {
      // Şelale (Spectrograph): offscreen canvas 2px aşağı kayar, üst 2px yeni satır boyanır
      const ow = Math.max(100, Math.min(400, Math.round(W)));
      const oh = Math.max(40, Math.min(220, Math.round(drawH)));
      if (st.off.width !== ow || st.off.height !== oh || !st.offCtx) {
        st.off.width = ow;
        st.off.height = oh;
        st.offCtx = st.off.getContext('2d', { alpha: false });
        st.offCtx.fillStyle = '#040a16';
        st.offCtx.fillRect(0, 0, ow, oh);
      }
      if (!opts.freeze && (nowMs - st.lastSpecTs >= 32)) {
        st.lastSpecTs = nowMs;
        const octx = st.offCtx;
        const stepY = 2;
        octx.drawImage(st.off, 0, 0, ow, oh - stepY, 0, stepY, ow, oh - stepY);
        const colW = ow / 100;
        for (let i = 0; i < 100; i++) {
          const ci = clamp(Math.round(st.cur[i] * 255), 0, 255);
          octx.fillStyle = HEAT_LUT[ci];
          octx.fillRect(i * colW, 0, Math.ceil(colW), stepY);
        }
      }
      ctx.drawImage(st.off, 0, 0, W, drawH);
    } else {
      // 100-Bant Bar Görünümü
      const grad = ctx.createLinearGradient(0, drawH, 0, 4);
      grad.addColorStop(0.00, '#1ec8ff');
      grad.addColorStop(0.54, '#2ee673');
      grad.addColorStop(0.76, '#ffd026');
      grad.addColorStop(0.89, '#ff9f1c');
      grad.addColorStop(0.97, '#ff3b47');
      ctx.fillStyle = grad;

      const slotW = W / 100;
      const barW = Math.max(1.2, slotW - 1.1);
      for (let i = 0; i < 100; i++) {
        const bh = Math.max(1, st.cur[i] * (drawH - 6));
        const x = i * slotW + 0.5;
        ctx.fillRect(x, drawH - bh, barW, bh);
      }

      if (CFG.peakHoldSec > 0) {
        ctx.fillStyle = 'rgba(255, 224, 120, 0.88)';
        for (let i = 0; i < 100; i++) {
          const py = drawH - Math.max(2, st.peak[i] * (drawH - 6));
          ctx.fillRect(i * slotW + 0.5, py - 1.5, barW, 1.6);
        }
      }
    }

    ctx.restore();
    return { peakHz, peakDb };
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
    el.innerHTML = `
      <div class="rta-pop-box" role="dialog" aria-modal="true">
        <div class="rta-pop-head">
          <b>📊 RTA &amp; SPECTROGRAPH AYARLARI · ${getActiveSourceLabel()}</b>
          <button type="button" class="rta-pop-close" id="rtaPopClose">✕</button>
        </div>

        <div class="rta-pop-grid">
          <div class="rta-pop-card">
            <h6>GÖRÜNÜM MODU</h6>
            <div class="rta-seg-row">
              <button type="button" class="rta-opt-btn ${CFG.mode === 'bar' ? 'on' : ''}" data-rc="mode" data-v="bar">100-BANT BAR</button>
              <button type="button" class="rta-opt-btn ${CFG.mode === 'spec' ? 'on-am' : ''}" data-rc="mode" data-v="spec">SPECTROGRAPH</button>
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
              <button type="button" class="rta-opt-btn ${CFG.eqOverlay ? 'on' : ''}" data-rc="eqOverlay" data-v="tog">EQ OVERLAY</button>
              <button type="button" class="rta-opt-btn ${CFG.soloPriority ? 'on-am' : ''}" data-rc="soloPriority" data-v="tog">SOLO PRIO</button>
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

          <div class="rta-pop-card full">
            <h6>PEAK HOLD (TEPE TUTMA)</h6>
            <div class="rta-seg-row">
              ${[0, 1, 2, 4, 8].map(sec => `
                <button type="button" class="rta-opt-btn ${CFG.peakHoldSec === sec ? 'on-am' : ''}" data-rc="peakHoldSec" data-v="${sec}">${sec === 0 ? 'OFF' : sec + 's'}</button>
              `).join('')}
            </div>
          </div>

          <div class="rta-pop-card full">
            <h6>RTA SOURCE (BAĞIMSIZ ANALİZ KAYNAĞI)</h6>
            <div class="rta-src-grid">
              ${RTA_SOURCES.map(src => `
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
      updatePeqPillBar();
      if (NG.renderTools && NG.S && NG.S.screen === 'tools') NG.renderTools();
    });

    $$('[data-rsrc]', el).forEach(btn => btn.onclick = () => {
      CFG.sourceIdx = Number(btn.dataset.rsrc);
      saveCfg(CFG);
      syncSourceToMixer();
      renderPopup();
      updatePeqPillBar();
    });
  }

  function openSettings() {
    renderPopup();
    ensurePopup().classList.remove('hidden');
  }
  function closeSettings() {
    if (popEl) popEl.classList.add('hidden');
  }

  /* ---------------- PEQ Üst Sağ Kompakt RTA/Spec Butonları ---------------- */
  function updatePeqPillBar() {
    const modeBtn = $('#peqRtaModeBtn');
    if (modeBtn) {
      modeBtn.textContent = CFG.mode === 'spec' ? 'SPEC' : 'RTA';
      modeBtn.classList.toggle('spec-on', CFG.mode === 'spec');
    }
    const posBtn = $('#rtaPosBtn');
    if (posBtn) {
      posBtn.textContent = CFG.pos === 'POST' ? 'POST' : 'PRE';
    }
  }

  function wirePeqRtaOverlayControls() {
    const quPeq = $('#quPeqWrap');
    const wrap = $('.qu-graph-wrap');
    if (!quPeq || !wrap || $('#peqRtaPillBar')) return;
    const bar = document.createElement('div');
    bar.className = 'peq-rta-pillbar';
    bar.id = 'peqRtaPillBar';
    const rightGrp = document.createElement('div');
    rightGrp.className = 'peq-rta-right';
    rightGrp.innerHTML = `
      <button type="button" class="peq-rta-pbtn" id="peqRtaModeBtn" title="100-Bant Bar / Spectrograph Geçişi">RTA</button>
      <button type="button" class="peq-rta-pbtn" id="peqRtaCfgBtn" title="RTA & Spectrograph Ayarları">⚙ RTA</button>
    `;
    const peakEl = $('#peqPeak');
    if (peakEl) {
      peakEl.classList.add('peq-peak-inline');
      bar.appendChild(peakEl);
    }
    const oldPos = $('#rtaPosBtn');
    if (oldPos) {
      oldPos.style.position = 'static';
      oldPos.style.display = 'inline-flex';
      oldPos.style.alignItems = 'center';
      oldPos.className = 'peq-rta-pbtn';
      rightGrp.insertBefore(oldPos, rightGrp.firstChild);
    }
    bar.appendChild(rightGrp);
    // PEQ grafiğinin İÇİNE değil, dış üst şeridine yerleştir (grafik %100 temiz!)
    quPeq.insertBefore(bar, wrap);

    $('#peqRtaModeBtn').onclick = () => {
      CFG.mode = CFG.mode === 'spec' ? 'bar' : 'spec';
      saveCfg(CFG);
      updatePeqPillBar();
    };
    $('#peqRtaCfgBtn').onclick = openSettings;
    updatePeqPillBar();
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
    openSettings,
    closeSettings,
    draw,
    getActiveSourceLabel,
    syncSourceToMixer,
    renderXrBusEqMode,
    tickXrGeqRta,
    wirePeqRtaOverlayControls
  };

  function boot() {
    wirePeqRtaOverlayControls();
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
