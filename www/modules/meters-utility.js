/* =========================================================
   NEXTGEN MIX · modules/meters-utility.js
   Üst Menü Qu-Pad Tarzı Canlı Meters Sayfası
   ========================================================= */
(() => {
  'use strict';
  const NG = window.NG = window.NG || {};
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let metersHostEl = null;
  let metersBuiltMixer = '';
  let metersPeakHold = false;
  let metersRafId = 0;
  let lastMeterFrame = 0;
  let meterStrips = []; // { el, grp, idx, tk, ti, defCode, fill, pk, gr, fdr, flgM, flgP, ledG, ledC, tag, peakVal }

  function getActiveMixerFam() {
    const m = (NG.S && NG.S.mixer) || 'xr18';
    if (m === 'qu24') return 'qu24';
    if (m === 'x32') return 'x32';
    return 'xr18';
  }

  /* ---------------- 1) TOOLS İÇİ KOMPAKT QU-24 TARZI METER BRIDGE ---------------- */
  function buildMetersScreen(hostEl) {
    const scr = hostEl || metersHostEl;
    const fam = getActiveMixerFam();
    if (!scr) return;
    metersHostEl = scr;
    metersBuiltMixer = fam;

    const paflText = fam === 'qu24' ? 'PAFL' : 'SOLO';
    const mkStrips = (grp, items, cls, split8 = false) => items.map((it, i) => `
      <div class="mt-strip ${cls}${split8 && ((i + 1) % 8 === 0) && (i + 1 < items.length) ? ' mt-blk-end' : ''}" data-ms-grp="${grp}" data-ms-idx="${i}" data-tk="${it.tk || ''}" data-ti="${it.ti ?? -1}" data-def="${it.def || (it.top + it.bot)}">
        <span class="mt-flg m">Mute</span>
        <div class="mt-head"><small>${it.top}</small><b>${it.bot}</b></div>
        <div class="mt-meter-box">
          <div class="mt-track">
            <div class="mt-fill"></div>
            <div class="mt-pk"></div>
            <div class="mt-fdr-mark"></div>
          </div>
          <div class="mt-gr-track"><div class="mt-gr-fill"></div></div>
        </div>
        <div class="mt-dyn">
          <span class="mt-dled g">G</span>
          <span class="mt-dled c">C</span>
        </div>
        <div class="mt-tag empty">·</div>
        <span class="mt-flg p">${paflText}</span>
      </div>`).join('');
    const mkBankBars = (labels) => `<div class="mt-bank-bars">${labels.map(l => `<span class="mt-bank-seg">${l}</span>`).join('')}</div>`;

    let title = '';
    let groupsHtml = '';
    const paflLbl = fam === 'qu24' ? 'PAFL' : 'SOLO';

    if (fam === 'qu24') {
      title = 'QU-24 METERS';
      const mono = Array.from({ length: 24 }, (_, i) => ({ top: 'CH', bot: String(i + 1), tk: 'ch', ti: i }));
      const st = [0, 1, 2].map(i => ({ top: 'ST', bot: String(i + 1), tk: 'ch', ti: 24 + i }));
      const fxRet = [0, 1, 2, 3].map(i => ({ top: 'FX Ret', bot: String(i + 1), tk: 'fx', ti: i }));
      const grps = [{ top: 'Grp', bot: '1-2', tk: 'bus', ti: 7 }, { top: 'Grp', bot: '3-4', tk: 'bus', ti: 8 }];
      const mixes = [
        { top: 'Mix', bot: '1', tk: 'bus', ti: 0 }, { top: 'Mix', bot: '2', tk: 'bus', ti: 1 },
        { top: 'Mix', bot: '3', tk: 'bus', ti: 2 }, { top: 'Mix', bot: '4', tk: 'bus', ti: 3 },
        { top: 'St Mix', bot: '5-6', tk: 'bus', ti: 4 }, { top: 'St Mix', bot: '7-8', tk: 'bus', ti: 5 },
        { top: 'St Mix', bot: '9-10', tk: 'bus', ti: 6 }
      ];
      const main = [{ top: 'Main', bot: 'LR', tk: 'main', ti: 0 }];
      const mtx = [{ top: 'MTX', bot: '1-2', tk: 'bus', ti: 9 }, { top: 'MTX', bot: '3-4', tk: 'bus', ti: 10 }];
      const pafl = [{ top: 'PAFL', bot: 'L', tk: 'solo', ti: 0 }, { top: 'PAFL', bot: 'R', tk: 'solo', ti: 1 }];
      groupsHtml = `
        <div class="mt-row">
          <div class="mt-cluster grow">
            <div class="mt-bars" style="grid-template-columns:repeat(24,minmax(30px,1fr))">${mkStrips('in', mono, 'mt-c-in', true)}</div>
            ${mkBankBars(['CH 1–8', 'CH 9–16', 'CH 17–24'])}
          </div>
        </div>
        <div class="mt-row mt-row-groups">
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(3,34px)">${mkStrips('st', st, 'mt-c-in')}</div>
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(4,34px)">${mkStrips('fx', fxRet, 'mt-c-fx')}</div>
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(2,34px)">${mkStrips('grp', grps, 'mt-c-grp')}</div>
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(7,34px)">${mkStrips('bus', mixes, 'mt-c-bus')}</div>
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(1,38px)">${mkStrips('main', main, 'mt-c-lr')}</div>
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(2,34px)">${mkStrips('mtx', mtx, 'mt-c-mtx')}</div>
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(2,32px)">${mkStrips('solo', pafl, 'mt-c-solo')}</div>
          </div>
        </div>
      `;
    } else if (fam === 'x32') {
      title = 'X32 / M32 METERS';
      const ins = Array.from({ length: 32 }, (_, i) => ({ top: 'CH', bot: String(i + 1), tk: 'ch', ti: i }));
      const aux = Array.from({ length: 8 }, (_, i) => ({ top: 'AUX', bot: String(i + 1), tk: 'ch', ti: 32 + i }));
      const fxRet = Array.from({ length: 8 }, (_, i) => ({ top: 'FX Ret', bot: String(i + 1), tk: 'fx', ti: i }));
      const buses = Array.from({ length: 16 }, (_, i) => ({ top: 'BUS', bot: String(i + 1), tk: 'bus', ti: i }));
      const main = [{ top: 'Main', bot: 'LR', tk: 'main', ti: 0 }];
      const solo = [{ top: 'SOLO', bot: 'L', tk: 'solo', ti: 0 }, { top: 'SOLO', bot: 'R', tk: 'solo', ti: 1 }];
      groupsHtml = `
        <div class="mt-row">
          <div class="mt-cluster grow">
            <div class="mt-bars" style="grid-template-columns:repeat(32,minmax(28px,1fr))">${mkStrips('in', ins, 'mt-c-in', true)}</div>
            ${mkBankBars(['CH 1–8', 'CH 9–16', 'CH 17–24', 'CH 25–32'])}
          </div>
        </div>
        <div class="mt-row mt-row-groups">
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(8,34px)">${mkStrips('st', aux, 'mt-c-in')}</div>
            ${mkBankBars(['AUX 1–8'])}
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(16,32px)">${mkStrips('bus', buses, 'mt-c-bus', true)}</div>
            ${mkBankBars(['BUS 1–8', 'BUS 9–16'])}
          </div>
        </div>
        <div class="mt-row mt-row-groups">
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(8,36px)">${mkStrips('fx', fxRet, 'mt-c-fx')}</div>
            ${mkBankBars(['FX Ret 1–8'])}
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(1,44px)">${mkStrips('main', main, 'mt-c-lr')}</div>
            ${mkBankBars(['Main LR'])}
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(2,36px)">${mkStrips('solo', solo, 'mt-c-solo')}</div>
            ${mkBankBars(['SOLO'])}
          </div>
        </div>
      `;
    } else {
      title = 'XR18 / MR18 METERS';
      const ins = Array.from({ length: 16 }, (_, i) => ({ top: 'CH', bot: String(i + 1), tk: 'ch', ti: i }));
      const aux = [{ top: 'AUX', bot: 'IN', tk: 'ch', ti: 16 }];
      const fxRet = [0, 1, 2, 3].map(i => ({ top: 'FX Ret', bot: String(i + 1), tk: 'fx', ti: i }));
      const buses = Array.from({ length: 6 }, (_, i) => ({ top: 'AUX', bot: String(i + 1), tk: 'bus', ti: i }));
      const main = [{ top: 'Main', bot: 'LR', tk: 'main', ti: 0 }];
      const solo = [{ top: 'SOLO', bot: 'L', tk: 'solo', ti: 0 }, { top: 'SOLO', bot: 'R', tk: 'solo', ti: 1 }];
      groupsHtml = `
        <div class="mt-row">
          <div class="mt-cluster grow">
            <div class="mt-bars" style="grid-template-columns:repeat(16,minmax(32px,1fr))">${mkStrips('in', ins, 'mt-c-in', true)}</div>
            ${mkBankBars(['CH 1–8', 'CH 9–16'])}
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(1,40px)">${mkStrips('st', aux, 'mt-c-in')}</div>
            ${mkBankBars(['AUX'])}
          </div>
        </div>
        <div class="mt-row mt-row-groups">
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(4,38px)">${mkStrips('fx', fxRet, 'mt-c-fx')}</div>
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(6,38px)">${mkStrips('bus', buses, 'mt-c-bus')}</div>
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(1,42px)">${mkStrips('main', main, 'mt-c-lr')}</div>
          </div>
          <div class="mt-cluster">
            <div class="mt-bars" style="grid-template-columns:repeat(2,34px)">${mkStrips('solo', solo, 'mt-c-solo')}</div>
          </div>
        </div>
      `;
    }

    scr.innerHTML = `
      <div class="mt-topbar">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <b>📊 ${title}</b>
          <span class="mt-legend">
            <i class="mt-lg-m">M:MUTE</i>
            <i class="mt-lg-p">${paflLbl}</i>
            <i class="mt-lg-g">G:GATE</i>
            <i class="mt-lg-c">C:COMP</i>
            <i class="mt-lg-a">GR:AKTİF</i>
          </span>
        </div>
        <div class="mt-top-acts">
          <button type="button" class="mt-btn ${metersPeakHold ? 'on' : ''}" id="mtPkBtn">PEAK TUT</button>
          <button type="button" class="mt-btn" id="mtPkRstBtn">↺ PEAK SIFIRLA</button>
        </div>
      </div>
      <div class="mt-grid">${groupsHtml}</div>
    `;

    meterStrips = $$('.mt-strip', scr).map(el => ({
      el,
      grp: el.dataset.msGrp,
      idx: +el.dataset.msIdx,
      tk: el.dataset.tk,
      ti: +el.dataset.ti,
      defCode: el.dataset.def || '',
      fill: $('.mt-fill', el),
      pk: $('.mt-pk', el),
      gr: $('.mt-gr-fill', el),
      fdr: $('.mt-fdr-mark', el),
      flgM: $('.mt-flg.m', el),
      flgP: $('.mt-flg.p', el),
      ledG: $('.mt-dled.g', el),
      ledC: $('.mt-dled.c', el),
      tag: $('.mt-tag', el),
      peakVal: 0
    }));

    const pkBtn = $('#mtPkBtn', scr);
    if (pkBtn) pkBtn.onclick = () => {
      togglePeakHold();
      pkBtn.classList.toggle('on', metersPeakHold);
    };
    const pkRst = $('#mtPkRstBtn', scr);
    if (pkRst) pkRst.onclick = () => resetPeaks();
  }

  function dbToMarkPct(db) {
    if (typeof db !== 'number' || db <= -90) return 0;
    return clamp(((db + 60) / 70) * 100, 0, 100);
  }

  function isDefaultLabel(name, defCode) {
    if (!name) return true;
    const n = String(name).trim().toUpperCase().replace(/[\s_-]+/g, '');
    const d = String(defCode).trim().toUpperCase().replace(/[\s_-]+/g, '');
    if (!n || n === d) return true;
    return /^(CH0?\d+|ST\d+|AUXIN|BUS0?\d+|MIX\d+|FX\d+(RET|SND|SEND)?|MAINLR|LR)$/.test(n);
  }

  function tickMeters(nowMs) {
    if (!metersHostEl || !metersHostEl.isConnected) {
      metersRafId = 0;
      return;
    }
    if (nowMs - lastMeterFrame >= 36) { // ~28 fps hafif güncelleme
      lastMeterFrame = nowMs;
      const fam = getActiveMixerFam();
      if (metersBuiltMixer !== fam) buildMetersScreen(metersHostEl);

      const S = NG.S || {};
      const G = NG.G || {};
      const br = NG.MixerBridge;
      const live = br && br.connected && br.mode === 'udp' && br.meters && br.meters.live ? br.meters : null;
      const isDemo = !live && typeof NG.isDemoActive === 'function' && NG.isDemoActive();
      const t = nowMs * 0.001;
      const normDb = (v) => (typeof v === 'number' && v <= 0) ? clamp((v + 60) / 60, 0.01, 1) : clamp(v || 0, 0.01, 1);

      for (let i = 0; i < meterStrips.length; i++) {
        const s = meterStrips[i];
        let lv = 0;
        let grDb = 0;
        let gateGrDb = 0;
        let muted = false;
        let pafl = false;
        let gateOn = false;
        let compOn = false;
        let fdrDb = -100;
        let customName = '';
        let chColor = '';

        if (s.tk === 'ch') {
          const ci = s.ti;
          const ch = S.ch && S.ch[ci];
          if (ch) {
            muted = !!ch.mute;
            pafl = S.pafl === ('ch:' + ci) || !!ch.pafl;
            gateOn = !!(ch.gate && ch.gate.on);
            compOn = !!(ch.comp && ch.comp.on);
            fdrDb = typeof ch.db === 'number' ? ch.db : -100;
            customName = ch.name || '';
            chColor = ch.color || '';
          }
          if (live && live.ch && live.ch[ci] !== undefined) {
            lv = normDb(live.ch[ci]);
            if (live.compGr && live.compGr[ci] > 0) grDb = live.compGr[ci];
            if (live.gateGr && live.gateGr[ci] > 0) gateGrDb = live.gateGr[ci];
          } else if (isDemo && ch) {
            const inDb = clamp(-24 + 12 * Math.sin(t * (0.9 + ci * 0.11) + ci) + 7 * Math.sin(t * 2.7 + ci * 1.7) - 6 * Math.max(0, Math.sin(t * 0.4 + ci * 2.3)), -70, -2);
            lv = normDb(inDb);
            if (compOn && lv > 0.50) grDb = clamp((lv - 0.48) * 14, 0, 12);
            if (gateOn && lv < 0.28) gateGrDb = 12;
          }
        } else if (s.tk === 'bus') {
          const bi = s.ti;
          const b = S.buses && S.buses[bi];
          muted = !!(G.busMute && G.busMute[bi]);
          pafl = S.pafl === ('bus:' + bi) || !!(G.busPafl && G.busPafl[bi]);
          compOn = !!(b && b.comp && b.comp.on);
          fdrDb = (G.busDb && typeof G.busDb[bi] === 'number') ? G.busDb[bi] : -100;
          customName = (b && b.name) || '';
          chColor = (b && b.color) || '#ff9f1c';
          if (live && live.bus && live.bus[bi] !== undefined) {
            lv = normDb(live.bus[bi]);
            if (live.busCompGr && live.busCompGr[bi] > 0) grDb = live.busCompGr[bi];
          } else if (isDemo && b) {
            const bDb = clamp(-24 + 10 * Math.sin(t * (1.1 + bi * 0.19) + bi * 1.3) + 5 * Math.sin(t * 2.9 + bi), -64, -2);
            lv = normDb(bDb);
            if (compOn && lv > 0.50) grDb = clamp((lv - 0.48) * 12, 0, 10);
          }
        } else if (s.tk === 'main') {
          muted = !!G.mmute;
          pafl = S.pafl === 'main';
          compOn = !!(S.mainLr && S.mainLr.comp && S.mainLr.comp.on);
          fdrDb = typeof G.mdb === 'number' ? G.mdb : -100;
          chColor = '#1ec8ff';
          const isR = s.idx === 1;
          if (live) {
            lv = normDb(live.lr ? live.lr[isR ? 1 : 0] : (isR ? (live.mainR || -60) : (live.mainL || -60)));
            if (live.lrCompGr > 0) grDb = live.lrCompGr;
          } else if (isDemo && S.mainLr) {
            const lrDb = clamp(-18 + 8 * Math.sin(t * 1.45 + (isR ? 0.35 : 0)) + 5 * Math.sin(t * 3.15 + (isR ? 1.1 : 0.6)), -64, -1);
            lv = normDb(lrDb);
            if (compOn && lv > 0.52) grDb = clamp((lv - 0.50) * 10, 0, 8);
          }
        } else if (s.tk === 'solo') {
          pafl = !!S.pafl;
          fdrDb = 0;
          chColor = '#ffd026';
          const isR = s.ti === 1;
          lv = live && (isR ? live.soloR : live.soloL) !== undefined
            ? normDb(isR ? live.soloR : live.soloL)
            : ((isDemo && pafl) ? clamp(0.46 + Math.sin(t * 3.5 + s.ti) * 0.14, 0.05, 0.9) : 0);
        } else if (s.tk === 'fxsend') {
          const fi = s.ti;
          muted = !!(G.fxSendMute && G.fxSendMute[fi]);
          fdrDb = (G.fxSendDb && typeof G.fxSendDb[fi] === 'number') ? G.fxSendDb[fi] : -100;
          customName = (S.fxRack && S.fxRack[fi] && S.fxRack[fi].name) || '';
          chColor = '#c97aff';
          const sl = S.fxRack && S.fxRack[fi];
          lv = live && live.fxSend && live.fxSend[fi] !== undefined
            ? normDb(live.fxSend[fi])
            : ((isDemo && sl && sl.active && !sl.mute) ? normDb(clamp(-26 + 8 * Math.sin(t * (1.25 + fi * 0.22) + fi), -64, -3)) : 0);
        } else if (s.tk === 'fx') {
          const fi = s.ti;
          muted = !!(G.fxMute && G.fxMute[fi]);
          fdrDb = (G.fxDb && typeof G.fxDb[fi] === 'number') ? G.fxDb[fi] : -100;
          customName = (S.fxRack && S.fxRack[fi] && S.fxRack[fi].name) || '';
          chColor = '#ffd026';
          const sl = S.fxRack && S.fxRack[fi];
          lv = live && live.fx && live.fx[fi] !== undefined
            ? normDb(live.fx[fi])
            : ((isDemo && sl && sl.active && !sl.mute) ? normDb(clamp(-26 + 8 * Math.cos(t * (1.2 + fi * 0.22) + fi), -64, -3)) : 0);
        } else if (s.tk === 'usb') {
          const ch = S.ch && S.ch[Math.min(16, s.ti)];
          fdrDb = 0;
          lv = (live || isDemo) && ch && ch.src === 'USB B' ? normDb(clamp(-24 + 10 * Math.sin(t * 1.6 + s.ti), -64, -3)) : 0;
        } else if (s.tk === 'p16') {
          const io = S.xrIo;
          const srcIdx = (io && io.p16Src && io.p16Src[s.ti] !== undefined) ? io.p16Src[s.ti] : s.ti;
          const ch = S.ch && S.ch[Math.min(16, srcIdx)];
          fdrDb = 0;
          lv = (live || isDemo) && ch ? normDb(clamp(-24 + 10 * Math.sin(t * (1.0 + srcIdx * 0.12) + srcIdx), -64, -3)) : 0;
        }

        // GPU scaleY metre + Sonsuz Peak Hold (↺ PEAK SIFIRLA ile temizlenir)
        if (s.fill) s.fill.style.transform = `scaleY(${clamp(lv, 0.01, 1).toFixed(3)})`;
        if (metersPeakHold && s.pk) {
          if (lv > s.peakVal) s.peakVal = lv;
          s.pk.style.bottom = (clamp(s.peakVal, 0, 0.98) * 100).toFixed(1) + '%';
          s.pk.style.opacity = s.peakVal > 0.04 ? '0.95' : '0';
        }
        // Fader konum çentiği
        if (s.fdr) s.fdr.style.bottom = dbToMarkPct(fdrDb).toFixed(1) + '%';
        // GR çubuğu (Comp + Gate toplam düşüşü)
        const totalGr = Math.max(grDb, gateGrDb * 0.6);
        if (s.gr) s.gr.style.transform = `scaleY(${clamp(totalGr / 20, 0, 1).toFixed(3)})`;

        // Durum sınıfları
        s.el.classList.toggle('is-muted', muted);
        s.el.classList.toggle('is-pafl', pafl);
        if (s.flgM) s.flgM.classList.toggle('on', muted);
        if (s.flgP) s.flgP.classList.toggle('on', pafl);
        if (s.ledG) {
          s.ledG.classList.toggle('on', gateOn && gateGrDb < 0.5);
          s.ledG.classList.toggle('act', gateOn && gateGrDb >= 0.5);
        }
        if (s.ledC) {
          s.ledC.classList.toggle('on', compOn && grDb < 0.5);
          s.ledC.classList.toggle('act', compOn && grDb >= 0.5);
        }
        if (s.tag) {
          const hasCustom = !isDefaultLabel(customName, s.defCode);
          const txt = hasCustom ? customName : '·';
          if (s.tag.textContent !== txt) s.tag.textContent = txt;
          s.tag.classList.toggle('empty', !hasCustom);
          if (chColor && hasCustom) s.tag.style.borderTopColor = chColor;
        }
      }
    }
    metersRafId = requestAnimationFrame(tickMeters);
  }

  function mountInto(hostEl) {
    if (!hostEl) return;
    buildMetersScreen(hostEl);
    if (!metersRafId) metersRafId = requestAnimationFrame(tickMeters);
  }

  function stopMetersLoop() {
    if (metersRafId) {
      cancelAnimationFrame(metersRafId);
      metersRafId = 0;
    }
  }

  function boot() {
    // Meters açıkken sol raydaki (DSP / Katman) tuşuna basınca anında Processing'e dön
    ['#railTop', '#railBot'].forEach(sel => {
      const el = $(sel);
      if (el) {
        el.addEventListener('click', () => {
          if (NG.S && NG.S.screen === 'meters' && typeof NG.setScreen === 'function') {
            NG.setScreen('processing');
          }
        }, true);
      }
    });
  }

  function togglePeakHold() {
    metersPeakHold = !metersPeakHold;
    if (!metersPeakHold) resetPeaks();
    return metersPeakHold;
  }

  function resetPeaks() {
    meterStrips.forEach(s => { s.peakVal = 0; if (s.pk) s.pk.style.opacity = '0'; });
  }

  NG.MetersUtility = {
    mountInto,
    stopMetersLoop,
    togglePeakHold,
    resetPeaks,
    isPeakHold: () => metersPeakHold
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
})();
