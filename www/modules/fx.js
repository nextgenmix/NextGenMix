/* =========================================================
   NEXTGEN MIX · modules/fx.js
   SQ / Rack Esintili Dokunmatik FX Rack + Front Panel Modülü
   ========================================================= */
(() => {
'use strict';
const NG = window.NG;
const { $, $$, clamp, S, G } = NG;

const PRESETS_BY_KIND = {
  reverb: ['WARM HALL', 'VOCAL PLATE', 'CHURCH TAIL', 'AMBIENT ROOM'],
  delay:  ['1/8 DOTTED', 'SLAPBACK', 'PING PONG', 'QUARTER ECHO'],
  mod:    ['THICK VOCAL', 'WIDE CHORUS', 'ADT DOUBLER', 'DETUNE PAIR']
};

const SEND_CH_INDICES = [0, 1, 2, 3, 4, 5, 8, 9];
let fxBankOffset = 0;

/* Her FX slotu için varsayılan 12 detaylı parametre + 4 anahtar (Python OSC eşlemesine hazır) */
function ensureExtParams(fx) {
  if (!fx.ext) {
    fx.ext = [
      { key: 'decay',    lbl: 'DECAY / TIME',   val: 62, min: 0, max: 100, unit: '%' },
      { key: 'predelay', lbl: 'PRE-DELAY',      val: 28, min: 0, max: 120, unit: ' ms' },
      { key: 'size',     lbl: 'ROOM SIZE',      val: 74, min: 0, max: 100, unit: '%' },
      { key: 'density',  lbl: 'DIFFUSION',      val: 80, min: 0, max: 100, unit: '%' },
      { key: 'early',    lbl: 'EARLY REFL.',    val: 45, min: 0, max: 100, unit: '%' },
      { key: 'tail',     lbl: 'TAIL LEVEL',     val: 68, min: 0, max: 100, unit: '%' },
      { key: 'hidamp',   lbl: 'HIGH DAMP',      val: 42, min: 0, max: 100, unit: '%' },
      { key: 'lodamp',   lbl: 'LOW DAMP',       val: 25, min: 0, max: 100, unit: '%' },
      { key: 'modrate',  lbl: 'MOD RATE',       val: 35, min: 0, max: 100, unit: '%' },
      { key: 'moddepth', lbl: 'MOD DEPTH',      val: 20, min: 0, max: 100, unit: '%' },
      { key: 'spread',   lbl: 'STEREO SPREAD',  val: 92, min: 0, max: 100, unit: '%' },
      { key: 'output',   lbl: 'OUT GAIN',       val: 50, min: 0, max: 100, unit: '%' }
    ];
  }
  if (!fx.switches) {
    fx.switches = [
      { key: 'sync',   lbl: 'TEMPO SYNC', on: true },
      { key: 'duck',   lbl: 'AUTO DUCK',  on: false },
      { key: 'bright', lbl: 'HI BOOST',   on: true },
      { key: 'mono',   lbl: 'MONO SUM',   on: false }
    ];
  }
}

NG.renderFx = function() {
  const root = $('#fxScreen');
  if (!root) return;

  const idx = S.fxSel || 0;
  const fx = S.fxRack[idx];
  ensureExtParams(fx);

  const isFront = !!S.fxFrontPanel;
  const presets = PRESETS_BY_KIND[fx.kind] || PRESETS_BY_KIND.reverb;
  const glyphs = { reverb: ')))', delay: '||||', mod: '∿' };

  const mainMeta = fx.kind === 'delay'
    ? { lbl: 'DELAY TIME', min: 40, max: 1000, val: fx.main, txt: Math.round(fx.main) + ' ms' }
    : fx.kind === 'mod'
      ? { lbl: 'DEPTH', min: 0, max: 100, val: fx.main, txt: Math.round(fx.main) + ' %' }
      : { lbl: 'DECAY TIME', min: 0.4, max: 6.0, val: fx.main, txt: fx.main.toFixed(2) + ' s' };

  const p1Meta = fx.kind === 'delay'
    ? { lbl: 'FEEDBACK', min: 0, max: 90, val: fx.p1, txt: Math.round(fx.p1) + ' %', col: '#1ec8ff' }
    : { lbl: 'PRE-DELAY', min: 0, max: 120, val: fx.p1, txt: Math.round(fx.p1) + ' ms', col: '#1ec8ff' };

  const p2Meta = { lbl: 'HI CUT', min: 1500, max: 16000, val: fx.p2, txt: (fx.p2 / 1000).toFixed(1) + ' kHz', col: '#2ee673' };
  const p3Meta = { lbl: 'WET MIX', min: 0, max: 100, val: fx.p3, txt: Math.round(fx.p3) + ' %', col: '#ff9f1c' };

  const chList = fxBankOffset === 0 ? SEND_CH_INDICES : [6, 7, 10, 11, 12, 13, 14, 15];

  const centerBodyHtml = isFront ? `
    <!-- FRONT PANEL DETAY GÖRÜNÜMÜ (12 KAYDIRICI + 4 ANAHTAR) -->
    <section class="fx-fp-shell">
      <div class="fx-fp-head">
        <div>
          <b>${fx.code} · ${fx.name} (${fx.sub}) — FRONT PANEL</b>
          <span>Tüm ince parametreler parmakla yatay kaydırılabilir · Python OSC eşlemesine hazır</span>
        </div>
        <button class="fx-action-btn cyan-b" style="flex:0 0 120px;height:28px" id="fxFpReset">↺ VARSAYILAN</button>
      </div>

      <div class="fx-fp-grid">
        ${fx.ext.map((item, k) => {
          const pct = clamp((item.val - item.min) / (item.max - item.min), 0, 1) * 100;
          return `
            <div class="fx-fp-cell" data-fpidx="${k}">
              <div class="fx-fp-ctop"><span>${item.lbl}</span><b>${Math.round(item.val)}${item.unit}</b></div>
              <div class="fx-fp-ctrack"><div class="fx-fp-cfill" style="width:${pct}%"></div></div>
            </div>`;
        }).join('')}
      </div>

      <div class="fx-fp-switches">
        ${fx.switches.map((sw, k) => `
          <button class="fx-fp-sw ${sw.on ? 'on' : ''}" data-fpsw="${k}">
            <small>${sw.on ? 'ACTIVE' : 'OFF'}</small>
            <span>${sw.lbl}</span>
          </button>
        `).join('')}
      </div>
    </section>
  ` : `
    <!-- ANA HIZLI SAHNE GÖRÜNÜMÜ -->
    <section class="fx-hero-card">
      <div class="fx-knobs-zone">
        <div class="fx-knobs-row">
          ${buildKnobHtml('main', mainMeta, 84, fx.color)}
          ${buildKnobHtml('p1', p1Meta, 54, p1Meta.col)}
          ${buildKnobHtml('p2', p2Meta, 54, p2Meta.col)}
          ${buildKnobHtml('p3', p3Meta, 54, p3Meta.col)}
        </div>
        <div class="fx-hero-btns">
          <button class="fx-action-btn cyan-b" id="fxTapBtn">⏱ TAP TEMPO</button>
          <button class="fx-action-btn green-b" id="fxModeBtn">MODE: ${fx.mode}</button>
        </div>
      </div>

      <div class="fx-right-zone">
        <div class="fx-preset-grid">
          ${presets.map(pr => `<button class="fx-pbtn ${fx.preset === pr ? 'on' : ''}" data-fxpr="${pr}">${pr}</button>`).join('')}
        </div>
        <div class="fx-graph-box">
          <span class="fx-graph-tag">${fx.preset}</span>
          ${buildFxCurveSvg(fx)}
        </div>
      </div>
    </section>

    <div class="fx-sliders-bar">
      ${buildSlimSlider('damp', 'HI DAMP', fx.damp, 0, 100, Math.round(fx.damp) + '%')}
      ${buildSlimSlider('lc', 'LOW CUT', fx.lc, 20, 500, Math.round(fx.lc) + ' Hz')}
      ${buildSlimSlider('width', 'WIDTH', fx.width, 0, 150, Math.round(fx.width) + '%')}
      ${buildSlimSlider('ret', 'FX RETURN', G.fxDb[idx], -40, 10, (G.fxDb[idx] > 0 ? '+' : '') + G.fxDb[idx].toFixed(1) + ' dB')}
    </div>

    <section class="fx-sends-card">
      <div class="fx-send-side">
        <button class="fx-ss-btn ${fxBankOffset === 0 ? 'on' : ''}" data-fxbank="0">CH 1–10<br>SAHNE</button>
        <button class="fx-ss-btn ${fxBankOffset === 1 ? 'on' : ''}" data-fxbank="1">CH 7–16<br>ENSTR.</button>
        <button class="fx-ss-btn" id="fxSendClear">SEND<br>SIFIRLA</button>
      </div>
      <div class="fx-faders-grid">
        ${chList.map(chIdx => {
          const c = S.ch[chIdx];
          const sd = c.sends.fx[idx];
          const t = sd.db <= -99 ? 0 : (NG.xr18 ? NG.xr18.faderDbToFloat(sd.db) : clamp((sd.db + 60) / 70, 0, 1));
          const col = c.color || '#2ee673';
          return `
            <div class="fx-fstrip" style="--sc:${col}">
              <div class="fx-fs-hdr">${c.name}</div>
              <div class="fx-fs-track" data-fxsendch="${chIdx}">
                <div class="fx-fs-groove"><div class="fx-fs-fill" style="height:${t * 100}%"></div></div>
                <div class="fx-fs-cap" style="top:${(1 - t) * 86 + 7}%"></div>
              </div>
              <div class="fx-fs-val">${sd.db <= -99 ? '-∞' : sd.db.toFixed(1)}</div>
            </div>`;
        }).join('')}
      </div>
    </section>
  `;

  root.innerHTML = `
    <aside class="fx-slots-rail">
      ${S.fxRack.map((slot, k) => `
        <div class="fx-slot-card ${k === idx ? 'sel' : ''} ${slot.mute ? 'is-muted' : ''}" data-fxsel="${k}" style="--fc:${slot.color}">
          <div class="fx-sc-head">
            <span>${slot.code}</span>
            <i class="fx-sc-led"></i>
          </div>
          <div class="fx-sc-banner">
            <b>${slot.name}</b>
            <span>${slot.sub}</span>
            <span class="fx-sc-glyph">${glyphs[slot.kind]}</span>
          </div>
          <div class="fx-sc-meter"><u style="width:${slot.mute ? 0 : clamp((G.fxDb[k] + 40) * 2, 12, 95)}%"></u></div>
          <div class="fx-sc-btns">
            <button class="fx-sc-btn ${slot.active ? 'on' : ''}" data-fxact="${k}">${slot.active ? 'ON' : 'OFF'}</button>
            <button class="fx-sc-btn ${slot.mute ? 'mute-on' : ''}" data-fxmute="${k}">MUTE</button>
          </div>
        </div>
      `).join('')}
    </aside>

    <div class="fx-main-area" style="--fc:${fx.color}">
      <div class="fx-topbar">
        ${S.fxRack.map((slot, k) => `
          <button class="fx-top-tab ${k === idx ? 'on' : ''}" data-fxsel="${k}" style="--fc:${slot.color}">
            ${slot.code} · ${slot.name}
          </button>
        `).join('')}
        <button class="fx-top-fp ${isFront ? 'on' : ''}" id="fxToggleFront">⚙ FRONT PANEL</button>
        <button class="fx-top-back" id="fxBackProc">◀ PROCESSING</button>
      </div>
      ${centerBodyHtml}
    </div>
  `;

  wireFxEvents(root, idx);
};

function buildKnobHtml(key, meta, size, color) {
  const t = clamp((meta.val - meta.min) / (meta.max - meta.min), 0, 1);
  const r = size / 2 - 6;
  const cx = size / 2, cy = size / 2;
  const circ = 2 * Math.PI * r;
  const arcLen = circ * 0.75;
  const dash = arcLen * t;
  const angle = -135 + t * 270;

  return `
    <div class="fx-knob-box" data-fxknob="${key}" data-min="${meta.min}" data-max="${meta.max}" style="--kc:${color}">
      <svg class="fx-knob-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="#0b111b" stroke="#1e2d3f" stroke-width="5"
          stroke-dasharray="${arcLen} ${circ}" transform="rotate(135 ${cx} ${cy})" stroke-linecap="round"/>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="5"
          stroke-dasharray="${dash} ${circ}" transform="rotate(135 ${cx} ${cy})" stroke-linecap="round"/>
        <circle cx="${cx}" cy="${cy}" r="${r - 6}" fill="#131e2c" stroke="#2c4159" stroke-width="1.5"/>
        <line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - (r - 9)}" stroke="${color}" stroke-width="2.5"
          stroke-linecap="round" transform="rotate(${angle} ${cx} ${cy})"/>
      </svg>
      <div class="fx-knob-pill">${meta.txt}</div>
      <span class="fx-knob-lbl">${meta.lbl}</span>
    </div>`;
}

function buildSlimSlider(key, label, val, min, max, txt) {
  const pct = clamp((val - min) / (max - min), 0, 1) * 100;
  return `
    <div class="fx-slim-ctl" data-fxslim="${key}" data-min="${min}" data-max="${max}">
      <div class="fx-slim-top"><span>${label}</span><b>${txt}</b></div>
      <div class="fx-slim-track"><div class="fx-slim-fill" style="width:${pct}%"></div></div>
    </div>`;
}

function buildFxCurveSvg(fx) {
  const W = 220, H = 90;
  let path = '';
  if (fx.kind === 'reverb') {
    const decayRatio = clamp(fx.main / 6.0, 0.12, 0.92);
    const endX = 18 + decayRatio * 185;
    path = `M 10,16 Q ${10 + (endX - 10) * 0.42},55 ${endX},78 L 212,78`;
  } else if (fx.kind === 'delay') {
    const step = clamp((fx.main / 1000) * 44, 14, 46);
    const fb = clamp(fx.p1 / 100, 0.15, 0.88);
    let d = 'M 10,78 ';
    let amp = 62;
    for (let x = 18; x < 205; x += step) {
      d += `L ${x},78 L ${x},${78 - amp} L ${x + 4},${78 - amp} L ${x + 4},78 `;
      amp *= fb;
    }
    path = d;
  } else {
    path = 'M 10,48 Q 45,14 80,48 T 150,48 T 212,48';
  }

  return `
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <line x1="0" y1="30" x2="${W}" y2="30" stroke="#132030"/>
      <line x1="0" y1="60" x2="${W}" y2="60" stroke="#132030"/>
      <line x1="73" y1="0" x2="73" y2="${H}" stroke="#132030"/>
      <line x1="146" y1="0" x2="146" y2="${H}" stroke="#132030"/>
      <path d="${path} L ${W},${H} L 10,${H} Z" fill="${fx.color}" fill-opacity="0.18"/>
      <path d="${path}" fill="none" stroke="${fx.color}" stroke-width="2.2"/>
    </svg>`;
}

function wireFxEvents(root, idx) {
  const fx = S.fxRack[idx];

  $$('[data-fxsel]', root).forEach(el => el.onclick = e => {
    if (e.target.closest('[data-fxact],[data-fxmute]')) return;
    S.fxSel = +el.dataset.fxsel;
    NG.renderFx();
  });

  $$('[data-fxact]', root).forEach(b => b.onclick = e => {
    e.stopPropagation();
    const k = +b.dataset.fxact;
    S.fxRack[k].active = !S.fxRack[k].active;
    if (NG.MixerBridge) NG.MixerBridge.setStripMute('fx', k, !S.fxRack[k].active || S.fxRack[k].mute);
    NG.renderFx();
  });

  $$('[data-fxmute]', root).forEach(b => b.onclick = e => {
    e.stopPropagation();
    const k = +b.dataset.fxmute;
    S.fxRack[k].mute = !S.fxRack[k].mute;
    G.fxMute[k] = S.fxRack[k].mute;
    if (NG.MixerBridge) NG.MixerBridge.setStripMute('fx', k, G.fxMute[k]);
    if (NG.renderAll) NG.renderAll();
    NG.renderFx();
  });

  $('#fxToggleFront', root).onclick = () => {
    S.fxFrontPanel = !S.fxFrontPanel;
    NG.renderFx();
  };

  $('#fxBackProc', root).onclick = () => NG.setScreen('processing');

  // Front Panel 12 kaydırıcı + 4 anahtar olayları (DOM yıkmadan akıcı sürükleme)
  $$('[data-fpidx]', root).forEach(cell => {
    const k = +cell.dataset.fpidx;
    const item = fx.ext[k];
    let dragging = false;
    const upd = e => {
      const r = cell.getBoundingClientRect();
      const t = clamp((e.clientX - r.left) / r.width, 0, 1);
      item.val = Math.round(item.min + t * (item.max - item.min));
      const fill = $('.fx-fp-cfill', cell);
      const valB = $('.fx-fp-ctop b', cell);
      if (fill) fill.style.width = (t * 100) + '%';
      if (valB) valB.textContent = `${Math.round(item.val)}${item.unit}`;
      if (NG.MixerBridge) NG.MixerBridge.setFxParam(idx, k + 1, t);
    };
    cell.addEventListener('pointerdown', e => { dragging = true; cell.setPointerCapture(e.pointerId); upd(e); });
    cell.addEventListener('pointermove', e => { if (dragging) upd(e); });
    const end = () => { dragging = false; };
    cell.addEventListener('pointerup', end);
    cell.addEventListener('pointercancel', end);
  });

  $$('[data-fpsw]', root).forEach(btn => btn.onclick = () => {
    const k = +btn.dataset.fpsw;
    fx.switches[k].on = !fx.switches[k].on;
    if (NG.MixerBridge) NG.MixerBridge.setFxParam(idx, 13 + k, fx.switches[k].on ? 1 : 0);
    NG.renderFx();
  });

  if ($('#fxFpReset', root)) {
    $('#fxFpReset', root).onclick = () => {
      delete fx.ext;
      delete fx.switches;
      NG.renderFx();
    };
  }

  // Ana Görünüm olayları
  $$('[data-fxpr]', root).forEach(b => b.onclick = () => {
    fx.preset = b.dataset.fxpr;
    NG.renderFx();
  });

  if ($('#fxModeBtn', root)) {
    $('#fxModeBtn', root).onclick = () => {
      fx.mode = fx.mode === 'SEND' ? 'INSERT' : 'SEND';
      NG.renderFx();
    };
  }

  let lastTap = 0;
  if ($('#fxTapBtn', root)) {
    $('#fxTapBtn', root).onclick = e => {
      const now = performance.now();
      if (lastTap && now - lastTap < 2000) {
        const ms = clamp(now - lastTap, 60, 1000);
        if (fx.kind === 'delay') {
          fx.main = Math.round(ms);
          if (NG.MixerBridge) NG.MixerBridge.setFxParam(idx, 2, clamp(fx.main / 3000, 0, 1));
        } else {
          fx.p1 = Math.round(clamp(ms / 6, 5, 120));
          if (NG.MixerBridge) NG.MixerBridge.setFxParam(idx, 1, clamp(fx.p1 / 120, 0, 1));
        }
      }
      lastTap = now;
      e.currentTarget.classList.add('tap-flash');
      setTimeout(() => NG.renderFx(), 120);
    };
  }

  const FX_PAR_MAP = { p1: 1, main: 2, damp: 3, lc: 4, p2: 5, width: 6, p3: 7 };

  $$('[data-fxknob]', root).forEach(kb => {
    const key = kb.dataset.fxknob;
    const min = +kb.dataset.min, max = +kb.dataset.max;
    let startY = 0, startVal = fx[key], dragging = false;

    const fmtKnob = (k, v) => {
      if (k === 'main') return fx.kind === 'delay' ? Math.round(v) + ' ms' : (fx.kind === 'mod' ? Math.round(v) + ' %' : v.toFixed(2) + ' s');
      if (k === 'p1') return fx.kind === 'delay' ? Math.round(v) + ' %' : Math.round(v) + ' ms';
      if (k === 'p2') return (v / 1000).toFixed(1) + ' kHz';
      return Math.round(v) + ' %';
    };

    kb.addEventListener('pointerdown', e => {
      dragging = true;
      startY = e.clientY;
      startVal = fx[key];
      kb.setPointerCapture(e.pointerId);
    });
    kb.addEventListener('pointermove', e => {
      if (!dragging) return;
      const delta = (startY - e.clientY) / 140;
      const next = clamp(startVal + delta * (max - min), min, max);
      fx[key] = key === 'main' && fx.kind === 'reverb' ? Math.round(next * 100) / 100 : Math.round(next);
      const t = clamp((fx[key] - min) / (max - min), 0, 1);
      const pill = $('.fx-knob-pill', kb);
      if (pill) pill.textContent = fmtKnob(key, fx[key]);
      const svg = $('.fx-knob-svg', kb);
      if (svg) {
        const size = +svg.getAttribute('width') || 54;
        const r = size / 2 - 6, cx = size / 2, cy = size / 2, circ = 2 * Math.PI * r, arcLen = circ * 0.75;
        const arcs = svg.querySelectorAll('circle');
        if (arcs[1]) arcs[1].setAttribute('stroke-dasharray', `${arcLen * t} ${circ}`);
        const ln = svg.querySelector('line');
        if (ln) ln.setAttribute('transform', `rotate(${-135 + t * 270} ${cx} ${cy})`);
      }
      if (NG.MixerBridge && FX_PAR_MAP[key]) {
        NG.MixerBridge.setFxParam(idx, FX_PAR_MAP[key], t);
      }
    });
    const end = () => { if (dragging) { dragging = false; NG.renderFx(); } };
    kb.addEventListener('pointerup', end);
    kb.addEventListener('pointercancel', end);
  });

  $$('[data-fxslim]', root).forEach(sl => {
    const key = sl.dataset.fxslim;
    const min = +sl.dataset.min, max = +sl.dataset.max;
    let dragging = false;
    const upd = e => {
      const r = sl.getBoundingClientRect();
      const t = clamp((e.clientX - r.left) / r.width, 0, 1);
      const val = min + t * (max - min);
      const fill = $('.fx-slim-fill', sl);
      const valB = $('.fx-slim-top b', sl);
      if (fill) fill.style.width = (t * 100) + '%';
      if (key === 'ret') {
        G.fxDb[idx] = Math.round(val * 10) / 10;
        if (valB) valB.textContent = (G.fxDb[idx] > 0 ? '+' : '') + G.fxDb[idx].toFixed(1) + ' dB';
        if (NG.MixerBridge) NG.MixerBridge.setStripFader('fx', idx, G.fxDb[idx]);
        if (NG.renderAll) NG.renderAll();
      } else {
        fx[key] = Math.round(val);
        if (valB) valB.textContent = key === 'lc' ? (Math.round(val) + ' Hz') : (Math.round(val) + '%');
        if (NG.MixerBridge && FX_PAR_MAP[key]) NG.MixerBridge.setFxParam(idx, FX_PAR_MAP[key], t);
      }
    };
    sl.addEventListener('pointerdown', e => { dragging = true; sl.setPointerCapture(e.pointerId); upd(e); });
    sl.addEventListener('pointermove', e => { if (dragging) upd(e); });
    const end = () => { if (dragging) { dragging = false; NG.renderFx(); } };
    sl.addEventListener('pointerup', end);
    sl.addEventListener('pointercancel', end);
  });

  $$('[data-fxbank]', root).forEach(b => b.onclick = () => {
    fxBankOffset = +b.dataset.fxbank;
    NG.renderFx();
  });

  if ($('#fxSendClear', root)) {
    $('#fxSendClear', root).onclick = () => {
      S.ch.forEach((c, chIdx) => {
        c.sends.fx[idx].db = -100;
        c.sends.fx[idx].on = false;
        if (NG.MixerBridge) {
          NG.MixerBridge.setSendLevel(chIdx, 7 + idx, -100);
          NG.MixerBridge.setSendOn(chIdx, 7 + idx, false);
        }
      });
      if (NG.renderAll) NG.renderAll();
      NG.renderFx();
    };
  }

  $$('[data-fxsendch]', root).forEach(tr => {
    const chIdx = +tr.dataset.fxsendch;
    const strip = tr.closest('.fx-fstrip');
    let dragging = false;
    const upd = e => {
      const r = tr.getBoundingClientRect();
      const t = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
      let db = t < 0.015 ? -100 : (NG.xr18 ? NG.xr18.floatToFaderDb(t) : (-60 + t * 70));
      if (Math.abs(db) <= 0.4) db = 0;
      const rounded = db <= -99 ? -100 : (db > -20 ? Math.round(db * 2) / 2 : Math.round(db));
      S.ch[chIdx].sends.fx[idx].db = rounded;
      S.ch[chIdx].sends.fx[idx].on = rounded > -99;
      const effT = rounded <= -99 ? 0 : t;
      const fill = $('.fx-fs-fill', tr);
      const cap = $('.fx-fs-cap', tr);
      const valEl = strip ? $('.fx-fs-val', strip) : null;
      if (fill) fill.style.height = (effT * 100) + '%';
      if (cap) cap.style.top = ((1 - effT) * 86 + 7) + '%';
      if (valEl) valEl.textContent = rounded <= -99 ? '-∞' : rounded.toFixed(1);
      if (NG.MixerBridge) {
        NG.MixerBridge.setSendLevel(chIdx, 7 + idx, rounded);
        NG.MixerBridge.setSendOn(chIdx, 7 + idx, rounded > -99);
      }
    };
    tr.addEventListener('pointerdown', e => { dragging = true; tr.setPointerCapture(e.pointerId); upd(e); });
    tr.addEventListener('pointermove', e => { if (dragging) upd(e); });
    const end = () => { if (dragging) { dragging = false; if (NG.renderAll) NG.renderAll(); } };
    tr.addEventListener('pointerup', end);
    tr.addEventListener('pointercancel', end);
  });
}
})();