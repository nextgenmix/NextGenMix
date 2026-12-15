/* =========================================================
   NEXTGEN MIX · modules/drivers/xr18-driver.js
   Behringer XR18 / MR18 Tam Çift Yönlü OSC Sürücüsü
   (Masaüstü Python osc_engine.py & xr18_pro_utilities.py ile birebir uyumlu)
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};

/* ---------- XR18 Renk Haritası (Behringer 0..15 → UI Hex) ---------- */
// XR18 renk kodları: 0=OFF, 1=RED, 2=GN, 3=YE, 4=BL, 5=MG, 6=CY, 7=WH (8..15 ters renkler)
const XR_COLOR_TO_HEX = [
  '#5b6e82', '#ff3b47', '#2ee673', '#ffe14d', '#1ec8ff', '#c97aff', '#1ec8ff', '#eef4fa',
  '#5b6e82', '#ff3b47', '#2ee673', '#ff9f1c', '#1ec8ff', '#c97aff', '#1ec8ff', '#eef4fa'
];
const HEX_TO_XR_COLOR = {
  '#2ee673': 2,
  '#ff3b47': 1,
  '#ff9f1c': 11,
  '#ffe14d': 3,
  '#1ec8ff': 6,
  '#c97aff': 5,
  '#eef4fa': 7,
  '#5b6e82': 0
};

const COMP_RATIOS = [1.1, 1.3, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 7.0, 10.0, 20.0, 100.0];
const EQ_SHAPES = ['lcut', 'lshelf', 'bell', 'veq', 'hshelf', 'hcut'];
const GATE_MODES = ['EXP2', 'EXP3', 'EXP4', 'GATE', 'DUCK'];
const SC_FLT_MAP = { HPF: 1, LPF: 3, BPF: 5, PEAK: 7 };
const SC_FLT_REV = { 0: 'HPF', 1: 'HPF', 2: 'LPF', 3: 'LPF', 4: 'BPF', 5: 'BPF', 6: 'BPF', 7: 'PEAK', 8: 'PEAK' };
const KEY_SRC_MAP = { SELF: 0 };
const KEY_SRC_REV = { 0: 'SELF' };
for (let i = 1; i <= 16; i++) {
  const k = 'CH' + String(i).padStart(2, '0');
  KEY_SRC_MAP[k] = i;
  KEY_SRC_REV[i] = k;
}
for (let b = 1; b <= 6; b++) {
  const bk = 'BUS' + b;
  const mk = 'MIX' + b;
  KEY_SRC_MAP[bk] = 16 + b;
  KEY_SRC_MAP[mk] = 16 + b;
  KEY_SRC_REV[16 + b] = bk;
}
const BUS_TAP_MAP = { 'IN/LC': 0, 'PRE-EQ': 1, 'POST-EQ': 2, 'PRE-FD': 3, 'POST-FD': 4, 'SUBGRP': 5, PRE: 3, POST: 4 };
const BUS_TAP_REV = { 0: 'IN/LC', 1: 'PRE-EQ', 2: 'POST-EQ', 3: 'PRE-FD', 4: 'POST-FD', 5: 'SUBGRP' };
// XR18 /routing/aux|p16|usb/XX/pos gerçek 10-adımlı tap tablosu (0..9 + 10=POST-FD+M)
const AUX_OUT_TAP_MAP = {
  'IN/LC': 0, 'IN/LC+M': 1,
  'PRE-EQ': 2, 'PRE-EQ+M': 3,
  'POST-EQ': 4, 'POST-EQ+M': 5,
  'PRE-FD': 6, 'PRE-FD+M': 7,
  'POST-FD': 8, 'POST-FD+M': 9
};
const AUX_OUT_TAP_REV = {
  0: 'IN/LC', 1: 'IN/LC+M',
  2: 'PRE-EQ', 3: 'PRE-EQ+M',
  4: 'POST-EQ', 5: 'POST-EQ+M',
  6: 'PRE-FD', 7: 'PRE-FD+M',
  8: 'POST-FD', 9: 'POST-FD+M', 10: 'POST-FD+M'
};

/* ---------- XR18 Değer Dönüştürücüler (Python XR18Converter ile birebir) ---------- */
const conv = {
  // Resmi Behringer XR18 / X-Air 4-segment logaritmik fader eğrisi (1:1 donanım uyumlu)
  // +10dB=1.00, 0dB=0.75, -10dB=0.50, -30dB=0.25, -60dB=0.0625, -∞=0.00
  faderDbToFloat(db) {
    const d = Number(db);
    if (d <= -90.0) return 0.0;
    if (d >= 10.0) return 1.0;
    if (d >= -10.0) return (d + 30.0) / 40.0;
    if (d >= -30.0) return (d + 50.0) / 80.0;
    if (d >= -60.0) return (d + 70.0) / 160.0;
    return Math.max(0.0, (d + 90.0) / 480.0);
  },
  floatToFaderDb(norm) {
    const n = Math.max(0, Math.min(1, Number(norm)));
    if (n <= 0.001) return -100;
    let db;
    if (n >= 0.5) db = n * 40.0 - 30.0;
    else if (n >= 0.25) db = n * 80.0 - 50.0;
    else if (n >= 0.0625) db = n * 160.0 - 70.0;
    else db = n * 480.0 - 90.0;
    return Math.round(db * 10) / 10;
  },
  freqToFloat(hz) {
    const h = Math.max(20, Math.min(20000, Number(hz)));
    return Math.max(0, Math.min(1, Math.log10(h / 20) / 3));
  },
  floatToFreq(n) {
    const v = Math.max(0, Math.min(1, Number(n)));
    return Math.round(20 * Math.pow(1000, v));
  },
  eqGainToFloat(db) {
    const d = Math.max(-15, Math.min(15, Number(db)));
    return (d + 15) / 30;
  },
  floatToEqGain(n) {
    const v = Math.max(0, Math.min(1, Number(n)));
    return Math.round(((v - 0.5) * 30) * 10) / 10;
  },
  // XR18 gerçek EQ Q ölçeği ters logaritmiktir: norm=0.0 -> Q=10.0, norm=0.46479 -> Q=2.0, norm=1.0 -> Q=0.3
  qToFloat(q) {
    const qv = Math.max(0.3, Math.min(10, Number(q) || 2.0));
    return Math.max(0, Math.min(1, Math.log(qv / 10) / Math.log(0.03)));
  },
  floatToQ(n) {
    const v = Math.max(0, Math.min(1, Number(n)));
    return Math.round(10 * Math.pow(0.03, v) * 10) / 10;
  },
  gainDbToFloat(db) {
    const d = Math.max(-12, Math.min(60, Number(db)));
    return (d + 12) / 72;
  },
  floatToGainDb(n) {
    const v = Math.max(0, Math.min(1, Number(n)));
    return Math.round((-12 + v * 72) * 10) / 10;
  },
  usbTrimToFloat(db) {
    const d = Math.max(-18, Math.min(18, Number(db)));
    return (d + 18) / 36;
  },
  floatToUsbTrim(n) {
    const v = Math.max(0, Math.min(1, Number(n)));
    return Math.round((-18 + v * 36) * 10) / 10;
  },
  hpfToFloat(hz) {
    const h = Math.max(20, Math.min(400, Number(hz)));
    return Math.max(0, Math.min(1, Math.log(h / 20) / Math.log(20)));
  },
  floatToHpf(n) {
    const v = Math.max(0, Math.min(1, Number(n)));
    return Math.round(20 * Math.pow(20, v));
  },
  panToFloat(pan100) {
    const p = (Number(pan100) + 100) / 200;
    return Math.max(0, Math.min(1, p));
  },
  floatToPan(n) {
    const v = Math.max(0, Math.min(1, Number(n)));
    return Math.round((v * 200) - 100);
  },
  gateThrToFloat(db) { return Math.max(0, Math.min(1, (db + 80) / 80)); },
  floatToGateThr(n)  { return Math.round((-80 + Math.max(0, Math.min(1, n)) * 80) * 10) / 10; },
  gateRangeToFloat(db) { return Math.max(0, Math.min(1, db / 60)); },
  floatToGateRange(n)  { return Math.round((Math.max(0, Math.min(1, n)) * 60) * 10) / 10; },
  attMsToFloat(ms)   { return Math.max(0, Math.min(1, Number(ms) / 120)); },
  floatToAttMs(n)    { return Math.round(Math.max(0, Math.min(1, n)) * 120 * 2) / 2; },
  holdMsToFloat(ms)  {
    const v = Math.max(0.02, Math.min(2000, Number(ms) || 0.02));
    return Math.max(0, Math.min(1, Math.log(v / 0.02) / Math.log(2000 / 0.02)));
  },
  floatToHoldMs(n)   {
    const v = Math.max(0, Math.min(1, Number(n)));
    return Math.round(0.02 * Math.pow(2000 / 0.02, v));
  },
  relMsToFloat(ms)   {
    const v = Math.max(5, Math.min(4000, Number(ms) || 5));
    return Math.max(0, Math.min(1, Math.log(v / 5) / Math.log(4000 / 5)));
  },
  floatToRelMs(n)    {
    const v = Math.max(0, Math.min(1, Number(n)));
    return Math.round(5 * Math.pow(4000 / 5, v));
  },
  amixWeightToFloat(db) { return Math.max(0, Math.min(1, (Number(db) + 12) / 24)); },
  floatToAmixWeight(n)  { return Math.round((-12 + Math.max(0, Math.min(1, n)) * 24) * 2) / 2; },
  compThrToFloat(db) { return Math.max(0, Math.min(1, (db + 60) / 60)); },
  floatToCompThr(n)  { return Math.round((-60 + Math.max(0, Math.min(1, n)) * 60) * 10) / 10; },
  compMgainToFloat(db) { return Math.max(0, Math.min(1, db / 24)); },
  floatToCompMgain(n)  { return Math.round((Math.max(0, Math.min(1, n)) * 24) * 10) / 10; },
  compRatioToIdx(ratio) {
    let best = 0, bestDiff = Infinity;
    for (let i = 0; i < COMP_RATIOS.length; i++) {
      const diff = Math.abs(COMP_RATIOS[i] - ratio);
      if (diff < bestDiff) { bestDiff = diff; best = i; }
    }
    return best;
  },
  idxToCompRatio(idx) {
    return COMP_RATIOS[Math.max(0, Math.min(COMP_RATIOS.length - 1, idx | 0))];
  },
  eqShapeToIdx(shape) {
    if (shape === 'lcut') return 0;
    if (shape === 'lshelf') return 1;
    if (shape === 'veq') return 3;
    if (shape === 'hshelf') return 4;
    if (shape === 'hcut') return 5;
    return 2; // PEQ bell
  },
  idxToEqShape(idx) {
    return EQ_SHAPES[idx | 0] || 'bell';
  },
  xrColorToHex(id) {
    const idx = id | 0;
    return idx === 0 ? null : (XR_COLOR_TO_HEX[idx] || '#1ec8ff');
  },
  hexToXrColor(hex) {
    if (!hex) return 0;
    return HEX_TO_XR_COLOR[String(hex).toLowerCase()] ?? 6;
  }
};

function chPad(n) { return String(n).padStart(2, '0'); }

/** UI strip tipini ve 0-tabanlı indeksini XR18 OSC prefix'ine çevirir */
function stripPrefix(kind, idx0) {
  if (kind === 'main' || kind === 'lr') return '/lr';
  if (kind === 'bus') return `/bus/${idx0 + 1}`;
  if (kind === 'fx' || kind === 'fxrtn') return `/rtn/${idx0 + 1}`;
  if (kind === 'fxsend') return `/fxsend/${idx0 + 1}`;
  if (kind === 'aux' || (kind === 'ch' && idx0 >= 16)) return '/rtn/aux';
  return `/ch/${chPad(idx0 + 1)}`;
}

function linToDb(v) {
  if (!v || v <= 1e-6) return -90;
  return Math.max(-90, Math.min(6, 20 * Math.log10(v)));
}

/** XR18 /meters/* ikili blob paketini çözer (32-bit float LE veya int16 LE / 256.0 dB otomatik algılama) */
function parseMeterBlob(blob) {
  if (!(blob instanceof Uint8Array) || blob.length < 8) return null;
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const cLE = dv.getUint32(0, true);
  const cBE = dv.getUint32(0, false);
  if (cLE > 0 && 4 + cLE * 4 === blob.length) {
    const vals = new Float32Array(cLE);
    for (let i = 0; i < cLE; i++) {
      vals[i] = linToDb(dv.getFloat32(4 + i * 4, true));
    }
    return vals;
  }
  const maxItems = Math.floor((blob.length - 4) / 2);
  const n = (cLE > 0 && cLE <= maxItems) ? cLE : ((cBE > 0 && cBE <= maxItems) ? cBE : maxItems);
  const vals = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const raw = dv.getInt16(4 + i * 2, true);
    vals[i] = Math.max(-90, Math.min(6, raw / 256.0));
  }
  return vals;
}

const xr18Driver = {
  id: 'xr18',
  name: 'Behringer XR18 / MR18',
  defaultPort: 10024,
  protocol: 'osc-udp',
  hasHardwareDca: true,
  mixLayerIds: [
    'bus:0', 'bus:1', 'bus:2', 'bus:3', 'bus:4', 'bus:5',
    'main'
  ],
  conv,
  stripPrefix,

  /** Kimlik sorgu paketi */
  handshakeCmd() { return { address: '/xinfo', args: [] }; },
  /** Keep-alive paketi (2.5 sn'de bir) */
  keepAliveCmd() { return { address: '/xremote', args: [] }; },
  _rtaSrc: 31, // Varsayılan: Main LR (31 — XR18V2 FW 1.19 doğrulandı)
  /** Canlı metre abonelik paketleri (4.5 sn'de bir)
   *  NOT: XR18'de /meters/1 (84B, 40×int16) zaten CH1–16 + AUX + FX Rtn + BUS 1–6 + FX Send + MAIN LR + SOLO taşır.
   *  /meters/2 XR18'de yalnızca preamp ADC girişleridir (X32'den farklıdır); abone olunmaz! */
  meterSubscribeCmds() {
    const rtaSrc = typeof this._rtaSrc === 'number' ? this._rtaSrc : 31;
    return [
      { address: '/meters', args: [{ type: 's', value: '/meters/1' }] },
      { address: '/meters', args: [{ type: 's', value: '/meters/4' }, { type: 'i', value: rtaSrc }] },
      { address: '/meters', args: [{ type: 's', value: '/meters/6' }] },
      { address: '/meters', args: [{ type: 's', value: '/meters/7' }] }
    ];
  },

  /** Seçili kanal/bus/LR'ye göre XR18 RTA kaynağını yönlendirir:
   *  0..15 CH, 16 Aux, 17..20 FX Rtn, 21..26 Bus 1..6, 27..30 FX Send 1..4, 31 Main LR (XR18V2 FW 1.19 doğrulandı) */
  cmdRtaSource(kind, idx0) {
    let src = 31; // Main LR
    if (kind === 'ch') {
      const i = idx0 | 0;
      src = i >= 16 ? 16 : Math.max(0, Math.min(15, i));
    } else if (kind === 'bus') {
      src = 21 + Math.max(0, Math.min(5, idx0 | 0));
    } else if (kind === 'fx' || kind === 'fxrtn') {
      src = 17 + Math.max(0, Math.min(3, idx0 | 0));
    } else if (kind === 'fxsend') {
      src = 27 + Math.max(0, Math.min(3, idx0 | 0));
    }
    this._rtaSrc = src;
    return [
      { address: '/-stat/rta/source', args: [{ type: 'i', value: src }] },
      { address: '/meters', args: [{ type: 's', value: '/meters/4' }, { type: 'i', value: src }] }
    ];
  },
  cmdRtaPos(isPost) {
    return { address: '/-stat/rta/pos', args: [{ type: 'i', value: isPost ? 1 : 0 }] };
  },

  /** 2 Dalgalı tam senkronizasyon sorgu listesi (XR18 FW 1.19 tam protokol) */
  buildSyncQueries() {
    const wave1 = [
      '/lr/mix/fader', '/lr/mix/on', '/lr/config/name', '/lr/config/color',
      '/-stat/rta/source', '/-stat/rta/pos',
      '/-stat/solo', '/-stat/keysolo',
      '/config/solo/level', '/config/solo/source', '/config/solo/sourcetrim',
      '/config/solo/dim', '/config/solo/dimatt', '/config/solo/mono',
      '/-snap/index', '/-snap/name',
      '/rtn/aux/mix/fader', '/rtn/aux/mix/on', '/rtn/aux/config/name', '/rtn/aux/config/color',
      '/config/mute/1', '/config/mute/2', '/config/mute/3', '/config/mute/4'
    ];
    for (let d = 1; d <= 4; d++) {
      wave1.push(`/dca/${d}/fader`, `/dca/${d}/on`);
    }
    for (let ch = 1; ch <= 16; ch++) {
      const p = `/ch/${chPad(ch)}`;
      wave1.push(
        `${p}/mix/fader`, `${p}/mix/on`, `${p}/mix/lr`,
        `${p}/config/name`, `${p}/config/color`, `${p}/grp/mute`, `${p}/grp/dca`
      );
    }
    for (let b = 1; b <= 6; b++) {
      wave1.push(`/bus/${b}/mix/fader`, `/bus/${b}/mix/on`, `/bus/${b}/config/name`, `/bus/${b}/config/color`, `/bus/${b}/grp/mute`);
    }
    for (let f = 1; f <= 4; f++) {
      wave1.push(
        `/rtn/${f}/mix/fader`, `/rtn/${f}/mix/on`, `/rtn/${f}/config/name`, `/rtn/${f}/config/color`, `/rtn/${f}/grp/mute`,
        `/fxsend/${f}/mix/fader`, `/fxsend/${f}/mix/on`, `/fxsend/${f}/config/name`, `/fxsend/${f}/config/color`, `/fxsend/${f}/grp/mute`
      );
    }

    const wave2 = [];
    // Main LR tam DSP (PEQ 6-bant + GEQ/TEQ modu + Comp + Insert + Pan)
    wave2.push(
      '/lr/mix/pan', '/lr/eq/on', '/lr/eq/mode', '/lr/insert/on', '/lr/insert/sel',
      '/lr/dyn/on', '/lr/dyn/thr', '/lr/dyn/ratio', '/lr/dyn/mgain', '/lr/dyn/mix',
      '/lr/dyn/mode', '/lr/dyn/knee', '/lr/dyn/det', '/lr/dyn/env', '/lr/dyn/auto',
      '/lr/dyn/attack', '/lr/dyn/hold', '/lr/dyn/release'
    );
    for (let b = 1; b <= 6; b++) {
      wave2.push(`/lr/eq/${b}/type`, `/lr/eq/${b}/f`, `/lr/eq/${b}/g`, `/lr/eq/${b}/q`);
    }
    // Bus 1..6 tam DSP (PEQ 6-bant + GEQ/TEQ modu + Comp + Sidechain + Insert + Pan + LR)
    for (let bi = 1; bi <= 6; bi++) {
      const bp = `/bus/${bi}`;
      wave2.push(
        `${bp}/mix/pan`, `${bp}/mix/lr`, `${bp}/eq/on`, `${bp}/eq/mode`, `${bp}/insert/on`, `${bp}/insert/sel`,
        `${bp}/dyn/on`, `${bp}/dyn/thr`, `${bp}/dyn/ratio`, `${bp}/dyn/mgain`, `${bp}/dyn/mix`,
        `${bp}/dyn/mode`, `${bp}/dyn/knee`, `${bp}/dyn/det`, `${bp}/dyn/env`, `${bp}/dyn/auto`,
        `${bp}/dyn/attack`, `${bp}/dyn/hold`, `${bp}/dyn/release`,
        `${bp}/dyn/filter/on`, `${bp}/dyn/filter/type`, `${bp}/dyn/filter/f`, `${bp}/dyn/keysrc`
      );
      for (let b = 1; b <= 6; b++) {
        wave2.push(`${bp}/eq/${b}/type`, `${bp}/eq/${b}/f`, `${bp}/eq/${b}/g`, `${bp}/eq/${b}/q`);
      }
    }
    // FX Return 1..4 tam DSP (4-bant PEQ + Pan + LR + Bus Sends)
    for (let f = 1; f <= 4; f++) {
      const fp = `/rtn/${f}`;
      wave2.push(`${fp}/mix/pan`, `${fp}/mix/lr`, `${fp}/eq/on`);
      for (let b = 1; b <= 4; b++) {
        wave2.push(`${fp}/eq/${b}/type`, `${fp}/eq/${b}/f`, `${fp}/eq/${b}/g`, `${fp}/eq/${b}/q`);
      }
      for (let s = 1; s <= 6; s++) {
        wave2.push(`${fp}/mix/${chPad(s)}/level`, `${fp}/mix/${chPad(s)}/on`, `${fp}/mix/${chPad(s)}/tap`);
      }
    }
    // Channel 1..16 tam DSP
    for (let ch = 1; ch <= 16; ch++) {
      const p = `/ch/${chPad(ch)}`;
      wave2.push(
        `${p}/mix/pan`, `${p}/eq/on`, `${p}/dyn/on`, `${p}/gate/on`,
        `${p}/preamp/hpon`, `${p}/preamp/hpf`, `${p}/preamp/invert`, `${p}/preamp/rtnsw`, `${p}/preamp/rtntrim`,
        `${p}/config/insrc`,
        `/headamp/${chPad(ch)}/gain`, `/headamp/${chPad(ch)}/phantom`,
        `${p}/insert/on`, `${p}/insert/sel`,
        `${p}/gate/thr`, `${p}/gate/range`, `${p}/gate/mode`,
        `${p}/gate/attack`, `${p}/gate/hold`, `${p}/gate/release`,
        `${p}/gate/filter/on`, `${p}/gate/filter/type`, `${p}/gate/filter/f`, `${p}/gate/keysrc`,
        `${p}/dyn/thr`, `${p}/dyn/ratio`, `${p}/dyn/mgain`, `${p}/dyn/mix`,
        `${p}/dyn/mode`, `${p}/dyn/knee`, `${p}/dyn/det`, `${p}/dyn/env`, `${p}/dyn/auto`,
        `${p}/dyn/attack`, `${p}/dyn/hold`, `${p}/dyn/release`,
        `${p}/dyn/filter/on`, `${p}/dyn/filter/type`, `${p}/dyn/filter/f`, `${p}/dyn/keysrc`,
        `${p}/config/rtnsrc`,
        `${p}/automix/group`, `${p}/automix/weight`
      );
      for (let b = 1; b <= 4; b++) {
        wave2.push(`${p}/eq/${b}/type`, `${p}/eq/${b}/f`, `${p}/eq/${b}/g`, `${p}/eq/${b}/q`);
      }
      for (let s = 1; s <= 10; s++) {
        wave2.push(`${p}/mix/${chPad(s)}/level`, `${p}/mix/${chPad(s)}/on`, `${p}/mix/${chPad(s)}/tap`);
      }
      wave2.push(`${p}/mix/01/pan`, `${p}/mix/03/pan`, `${p}/mix/05/pan`);
    }
    // Aux In (17/18)
    for (let s = 1; s <= 10; s++) {
      wave2.push(`/rtn/aux/mix/${chPad(s)}/level`, `/rtn/aux/mix/${chPad(s)}/on`, `/rtn/aux/mix/${chPad(s)}/tap`);
    }
    wave2.push(
      '/rtn/aux/mix/01/pan', '/rtn/aux/mix/03/pan', '/rtn/aux/mix/05/pan',
      '/rtn/aux/mix/pan', '/rtn/aux/mix/lr', '/rtn/aux/preamp/rtnsw', '/rtn/aux/config/rtnsrc',
      '/rtn/aux/grp/mute', '/rtn/aux/grp/dca',
      '/rtn/aux/preamp/rtntrim', '/rtn/aux/preamp/invert', '/rtn/aux/eq/on'
    );
    for (let b = 1; b <= 4; b++) {
      wave2.push(`/rtn/aux/eq/${b}/type`, `/rtn/aux/eq/${b}/f`, `/rtn/aux/eq/${b}/g`, `/rtn/aux/eq/${b}/q`);
    }
    // Tam I/O Routing (Main + Aux 1..6 + USB 1..18 + Ultranet P16 1..16)
    wave2.push('/routing/main/01/src', '/routing/main/02/src');
    for (let a = 1; a <= 6; a++) wave2.push(`/routing/aux/${chPad(a)}/src`, `/routing/aux/${chPad(a)}/pos`);
    for (let u = 1; u <= 18; u++) wave2.push(`/routing/usb/${chPad(u)}/src`, `/routing/usb/${chPad(u)}/pos`);
    for (let p = 1; p <= 16; p++) wave2.push(`/routing/p16/${chPad(p)}/src`, `/routing/p16/${chPad(p)}/pos`);
    for (let ch = 1; ch <= 15; ch += 2) {
      wave2.push(`/config/chlink/${ch}-${ch + 1}`);
    }
    wave2.push('/config/buslink/1-2', '/config/buslink/3-4', '/config/buslink/5-6');
    wave2.push('/config/amixenable/X', '/config/amixenable/Y');
    // FX Rack 1..4 tam 64 parametre (GEQ / Dual GEQ / Combinator dahil; NaN otomatik atlanır)
    for (let f = 1; f <= 4; f++) {
      wave2.push(`/fx/${f}/type`, `/fx/${f}/insert`);
      for (let par = 1; par <= 64; par++) wave2.push(`/fx/${f}/par/${chPad(par)}`);
    }
    return { wave1, wave2 };
  },

  /** Kopma sonrası hızlı Delta-Sync sorguları (sadece kritik fader/mute/LR) */
  buildDeltaSyncQueries() {
    const list = ['/lr/mix/fader', '/lr/mix/on', '/rtn/aux/mix/fader', '/rtn/aux/mix/on'];
    for (let ch = 1; ch <= 16; ch++) {
      list.push(`/ch/${chPad(ch)}/mix/fader`, `/ch/${chPad(ch)}/mix/on`);
    }
    for (let b = 1; b <= 6; b++) list.push(`/bus/${b}/mix/fader`, `/bus/${b}/mix/on`);
    for (let f = 1; f <= 4; f++) list.push(`/rtn/${f}/mix/fader`, `/rtn/${f}/mix/on`);
    for (let m = 1; m <= 4; m++) list.push(`/config/mute/${m}`);
    return list;
  },

  /* ---------- Giden Komut Üreticileri ---------- */
  cmdFader(kind, idx0, db) {
    return { address: `${stripPrefix(kind, idx0)}/mix/fader`, args: [{ type: 'f', value: conv.faderDbToFloat(db) }] };
  },
  cmdMute(kind, idx0, muted) {
    return { address: `${stripPrefix(kind, idx0)}/mix/on`, args: [{ type: 'i', value: muted ? 0 : 1 }] };
  },
  cmdPan(kind, idx0, pan100) {
    return { address: `${stripPrefix(kind, idx0)}/mix/pan`, args: [{ type: 'f', value: conv.panToFloat(pan100) }] };
  },
  cmdMuteGroup(mgIdx0, muted) {
    return { address: `/config/mute/${mgIdx0 + 1}`, args: [{ type: 'i', value: muted ? 1 : 0 }] };
  },
  cmdChMuteGroupMask(chIdx0, mgArr) {
    let mask = 0;
    for (let k = 0; k < 4; k++) if (mgArr[k]) mask |= (1 << k);
    return { address: `${stripPrefix('ch', chIdx0)}/grp/mute`, args: [{ type: 'i', value: mask }] };
  },
  cmdSolo(kind, idx0, on) {
    let sw = 32; // Main LR
    if (kind === 'ch') sw = idx0 >= 16 ? 17 : Math.max(1, Math.min(16, (idx0 | 0) + 1));
    else if (kind === 'fx' || kind === 'fxrtn') sw = 18 + Math.max(0, Math.min(3, idx0 | 0));
    else if (kind === 'bus') sw = 22 + Math.max(0, Math.min(5, idx0 | 0));
    else if (kind === 'fxsend') sw = 28 + Math.max(0, Math.min(3, idx0 | 0));
    return { address: `/-stat/solosw/${chPad(sw)}`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdClearSolo() {
    return { address: '/-action/clearsolo', args: [{ type: 'i', value: 1 }] };
  },
  cmdSolo(params) {
    const cmds = [];
    if (!params) return cmds;
    if (params.levelDb !== undefined) cmds.push({ address: '/config/solo/level', args: [{ type: 'f', value: conv.faderDbToFloat(params.levelDb) }] });
    if (params.source !== undefined) cmds.push({ address: '/config/solo/source', args: [{ type: 'i', value: Math.max(0, Math.min(14, params.source | 0)) }] });
    if (params.sourceTrimDb !== undefined) cmds.push({ address: '/config/solo/sourcetrim', args: [{ type: 'f', value: conv.usbTrimToFloat(params.sourceTrimDb) }] });
    if (params.dim !== undefined) cmds.push({ address: '/config/solo/dim', args: [{ type: 'i', value: params.dim ? 1 : 0 }] });
    if (params.dimAttDb !== undefined) {
      const norm = Math.max(0, Math.min(1, (Number(params.dimAttDb) + 40) / 40));
      cmds.push({ address: '/config/solo/dimatt', args: [{ type: 'f', value: norm }] });
    }
    if (params.mono !== undefined) cmds.push({ address: '/config/solo/mono', args: [{ type: 'i', value: params.mono ? 1 : 0 }] });
    return cmds;
  },
  cmdDcaFader(dcaIdx0, db) {
    const d = Math.max(1, Math.min(4, (dcaIdx0 | 0) + 1));
    return { address: `/dca/${d}/fader`, args: [{ type: 'f', value: conv.faderDbToFloat(db) }] };
  },
  cmdDcaMute(dcaIdx0, muted) {
    const d = Math.max(1, Math.min(4, (dcaIdx0 | 0) + 1));
    return { address: `/dca/${d}/on`, args: [{ type: 'i', value: muted ? 0 : 1 }] };
  },
  cmdChDcaMask(chIdx0, dcaArr) {
    let mask = 0;
    for (let k = 0; k < 4; k++) if (dcaArr && dcaArr[k]) mask |= (1 << k);
    return { address: `${stripPrefix('ch', chIdx0)}/grp/dca`, args: [{ type: 'i', value: mask }] };
  },
  cmdTargetMuteGroupMask(kind, idx0, mgArr) {
    let mask = 0;
    for (let k = 0; k < 4; k++) if (mgArr && mgArr[k]) mask |= (1 << k);
    return { address: `${stripPrefix(kind, idx0)}/grp/mute`, args: [{ type: 'i', value: mask }] };
  },
  cmdPreampGain(chIdx0, gainDb) {
    if (chIdx0 >= 16) return null;
    return { address: `/headamp/${chPad(chIdx0 + 1)}/gain`, args: [{ type: 'f', value: conv.gainDbToFloat(gainDb) }] };
  },
  cmdUsbTrim(chIdx0, trimDb) {
    return { address: `${stripPrefix('ch', chIdx0)}/preamp/rtntrim`, args: [{ type: 'f', value: conv.usbTrimToFloat(trimDb) }] };
  },
  cmdPhantom(chIdx0, on) {
    if (chIdx0 >= 16) return null;
    return { address: `/headamp/${chPad(chIdx0 + 1)}/phantom`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdPhase(chIdx0, inverted) {
    return { address: `${stripPrefix('ch', chIdx0)}/preamp/invert`, args: [{ type: 'i', value: inverted ? 1 : 0 }] };
  },
  cmdHpfOn(chIdx0, on) {
    if (chIdx0 >= 16) return null;
    return { address: `/ch/${chPad(chIdx0 + 1)}/preamp/hpon`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdHpfFreq(chIdx0, hz) {
    if (chIdx0 >= 16) return null;
    return { address: `/ch/${chPad(chIdx0 + 1)}/preamp/hpf`, args: [{ type: 'f', value: conv.hpfToFloat(hz) }] };
  },
  cmdInputSource(chIdx0, isUsb) {
    if (chIdx0 >= 16) return { address: '/rtn/aux/preamp/rtnsw', args: [{ type: 'i', value: isUsb ? 1 : 0 }] };
    return { address: `/ch/${chPad(chIdx0 + 1)}/preamp/rtnsw`, args: [{ type: 'i', value: isUsb ? 1 : 0 }] };
  },
  cmdChannelName(kind, idx0, name) {
    return { address: `${stripPrefix(kind, idx0)}/config/name`, args: [{ type: 's', value: String(name || '').slice(0, 12) }] };
  },
  cmdChannelColor(kind, idx0, hex) {
    return { address: `${stripPrefix(kind, idx0)}/config/color`, args: [{ type: 'i', value: conv.hexToXrColor(hex) }] };
  },
  cmdEqOn(kindOrIdx, idxOrOn, maybeOn) {
    const isTyped = typeof kindOrIdx === 'string';
    const kind = isTyped ? kindOrIdx : 'ch';
    const idx0 = isTyped ? idxOrOn : kindOrIdx;
    const on = isTyped ? maybeOn : idxOrOn;
    return { address: `${stripPrefix(kind, idx0)}/eq/on`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdEqBand(kindOrIdx, idxOrBand, bandOrParams, maybeParams) {
    const isTyped = typeof kindOrIdx === 'string';
    const kind = isTyped ? kindOrIdx : 'ch';
    const idx0 = isTyped ? idxOrBand : kindOrIdx;
    const bandIdx0 = isTyped ? bandOrParams : idxOrBand;
    const { shape, f, g, q } = isTyped ? maybeParams : bandOrParams;
    const p = `${stripPrefix(kind, idx0)}/eq/${bandIdx0 + 1}`;
    const cmds = [];
    if (shape !== undefined) cmds.push({ address: `${p}/type`, args: [{ type: 'i', value: conv.eqShapeToIdx(shape) }] });
    if (f !== undefined) cmds.push({ address: `${p}/f`, args: [{ type: 'f', value: conv.freqToFloat(f) }] });
    if (g !== undefined) cmds.push({ address: `${p}/g`, args: [{ type: 'f', value: conv.eqGainToFloat(g) }] });
    if (q !== undefined) cmds.push({ address: `${p}/q`, args: [{ type: 'f', value: conv.qToFloat(q) }] });
    return cmds;
  },
  cmdGate(chIdx0, params) {
    if (chIdx0 >= 16) return [];
    const p = `/ch/${chPad(chIdx0 + 1)}/gate`;
    const cmds = [];
    if (params.on !== undefined) cmds.push({ address: `${p}/on`, args: [{ type: 'i', value: params.on ? 1 : 0 }] });
    if (params.thr !== undefined) cmds.push({ address: `${p}/thr`, args: [{ type: 'f', value: conv.gateThrToFloat(params.thr) }] });
    if (params.range !== undefined) cmds.push({ address: `${p}/range`, args: [{ type: 'f', value: conv.gateRangeToFloat(params.range) }] });
    if (params.att !== undefined) cmds.push({ address: `${p}/attack`, args: [{ type: 'f', value: conv.attMsToFloat(params.att) }] });
    if (params.hold !== undefined) cmds.push({ address: `${p}/hold`, args: [{ type: 'f', value: conv.holdMsToFloat(params.hold) }] });
    if (params.rel !== undefined) cmds.push({ address: `${p}/release`, args: [{ type: 'f', value: conv.relMsToFloat(params.rel) }] });
    if (params.mode !== undefined) {
      const mIdx = Math.max(0, GATE_MODES.indexOf(params.mode));
      cmds.push({ address: `${p}/mode`, args: [{ type: 'i', value: mIdx }] });
    }
    if (params.keyOn !== undefined) cmds.push({ address: `${p}/filter/on`, args: [{ type: 'i', value: params.keyOn ? 1 : 0 }] });
    if (params.fltType !== undefined) cmds.push({ address: `${p}/filter/type`, args: [{ type: 'i', value: SC_FLT_MAP[params.fltType] ?? 1 }] });
    if (params.keyFreq !== undefined) cmds.push({ address: `${p}/filter/f`, args: [{ type: 'f', value: conv.freqToFloat(params.keyFreq) }] });
    if (params.keySrc !== undefined) cmds.push({ address: `${p}/keysrc`, args: [{ type: 'i', value: KEY_SRC_MAP[params.keySrc] ?? 0 }] });
    return cmds;
  },
  cmdComp(kindOrIdx, idxOrParams, maybeParams) {
    const isTyped = typeof kindOrIdx === 'string';
    const kind = isTyped ? kindOrIdx : 'ch';
    const idx0 = isTyped ? idxOrParams : kindOrIdx;
    const params = isTyped ? maybeParams : idxOrParams;
    if (kind === 'ch' && idx0 >= 16) return [];
    if (kind === 'fx' || kind === 'fxsend') return [];
    const p = `${stripPrefix(kind, idx0)}/dyn`;
    const cmds = [];
    if (params.on !== undefined) cmds.push({ address: `${p}/on`, args: [{ type: 'i', value: params.on ? 1 : 0 }] });
    if (params.thr !== undefined) cmds.push({ address: `${p}/thr`, args: [{ type: 'f', value: conv.compThrToFloat(params.thr) }] });
    if (params.ratio !== undefined) cmds.push({ address: `${p}/ratio`, args: [{ type: 'i', value: conv.compRatioToIdx(params.ratio) }] });
    if (params.makeup !== undefined) cmds.push({ address: `${p}/mgain`, args: [{ type: 'f', value: conv.compMgainToFloat(params.makeup) }] });
    if (params.att !== undefined) cmds.push({ address: `${p}/attack`, args: [{ type: 'f', value: conv.attMsToFloat(params.att) }] });
    if (params.hold !== undefined) cmds.push({ address: `${p}/hold`, args: [{ type: 'f', value: conv.holdMsToFloat(params.hold) }] });
    if (params.rel !== undefined) cmds.push({ address: `${p}/release`, args: [{ type: 'f', value: conv.relMsToFloat(params.rel) }] });
    if (params.mix !== undefined) cmds.push({ address: `${p}/mix`, args: [{ type: 'f', value: Math.max(0, Math.min(1, params.mix / 100)) }] });
    if (params.knee !== undefined) {
      const kv = typeof params.knee === 'number'
        ? Math.max(0, Math.min(5, Math.round(params.knee)))
        : (params.knee === 'SOFT' ? 3 : 0);
      cmds.push({ address: `${p}/knee`, args: [{ type: 'i', value: kv }] });
    }
    if (params.mode !== undefined) cmds.push({ address: `${p}/mode`, args: [{ type: 'i', value: params.mode === 'COMP' ? 0 : 1 }] });
    if (params.det !== undefined) cmds.push({ address: `${p}/det`, args: [{ type: 'i', value: params.det === 'RMS' ? 1 : 0 }] });
    if (params.env !== undefined) cmds.push({ address: `${p}/env`, args: [{ type: 'i', value: params.env === 'LOG' ? 1 : 0 }] });
    if (params.auto !== undefined) cmds.push({ address: `${p}/auto`, args: [{ type: 'i', value: params.auto ? 1 : 0 }] });
    if (params.scOn !== undefined) cmds.push({ address: `${p}/filter/on`, args: [{ type: 'i', value: params.scOn ? 1 : 0 }] });
    if (params.scType !== undefined) cmds.push({ address: `${p}/filter/type`, args: [{ type: 'i', value: SC_FLT_MAP[params.scType] ?? 1 }] });
    if (params.scFreq !== undefined) cmds.push({ address: `${p}/filter/f`, args: [{ type: 'f', value: conv.freqToFloat(params.scFreq) }] });
    if (params.key !== undefined) cmds.push({ address: `${p}/keysrc`, args: [{ type: 'i', value: KEY_SRC_MAP[params.key] ?? 0 }] });
    return cmds;
  },
  cmdMainAssign(kindOrIdx, idxOrOn, maybeOn) {
    const isTyped = typeof kindOrIdx === 'string';
    const kind = isTyped ? kindOrIdx : 'ch';
    const idx0 = isTyped ? idxOrOn : kindOrIdx;
    const on = isTyped ? maybeOn : idxOrOn;
    if (kind === 'main' || kind === 'fxsend') return null;
    return { address: `${stripPrefix(kind, idx0)}/mix/lr`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdChannelLink(chIdx0, linked) {
    if (chIdx0 >= 16) return null;
    const odd = (chIdx0 % 2 === 0) ? (chIdx0 + 1) : chIdx0;
    return { address: `/config/chlink/${odd}-${odd + 1}`, args: [{ type: 'i', value: linked ? 1 : 0 }] };
  },
  cmdChannelInsert(kindOrIdx, idxOrOn, onOrSlot, maybeSlot, maybeSide) {
    const isTyped = typeof kindOrIdx === 'string';
    const kind = isTyped ? kindOrIdx : 'ch';
    const idx0 = isTyped ? idxOrOn : kindOrIdx;
    const on = isTyped ? onOrSlot : idxOrOn;
    const slotIdx0 = isTyped ? maybeSlot : onOrSlot;
    const side = isTyped ? (maybeSide ? 1 : 0) : (maybeSlot ? 1 : 0);
    if (kind === 'ch' && idx0 >= 16) return [];
    if (kind === 'fx' || kind === 'fxsend') return [];
    const p = `${stripPrefix(kind, idx0)}/insert`;
    const cmds = [];
    if (slotIdx0 !== undefined) {
      const selVal = (slotIdx0 >= 0 && slotIdx0 < 4) ? (slotIdx0 * 2 + 1 + side) : 0;
      cmds.push({ address: `${p}/sel`, args: [{ type: 'i', value: selVal }] });
    }
    if (on !== undefined) {
      cmds.push({ address: `${p}/on`, args: [{ type: 'i', value: on ? 1 : 0 }] });
    }
    return cmds;
  },
  cmdSendLevel(kindOrIdx, idxOrNum, numOrDb, maybeDb) {
    const isTyped = typeof kindOrIdx === 'string';
    const kind = isTyped ? kindOrIdx : 'ch';
    const idx0 = isTyped ? idxOrNum : kindOrIdx;
    const sendNum = isTyped ? numOrDb : idxOrNum;
    const db = isTyped ? maybeDb : numOrDb;
    return {
      address: `${stripPrefix(kind, idx0)}/mix/${chPad(sendNum)}/level`,
      args: [{ type: 'f', value: conv.faderDbToFloat(db) }]
    };
  },
  cmdSendOn(kindOrIdx, idxOrNum, numOrOn, maybeOn) {
    const isTyped = typeof kindOrIdx === 'string';
    const kind = isTyped ? kindOrIdx : 'ch';
    const idx0 = isTyped ? idxOrNum : kindOrIdx;
    const sendNum = isTyped ? numOrOn : idxOrNum;
    const on = isTyped ? maybeOn : numOrOn;
    return {
      address: `${stripPrefix(kind, idx0)}/mix/${chPad(sendNum)}/on`,
      args: [{ type: 'i', value: on ? 1 : 0 }]
    };
  },
  cmdSendTap(kindOrIdx, idxOrNum, numOrTap, maybeTap) {
    const isTyped = typeof kindOrIdx === 'string';
    const kind = isTyped ? kindOrIdx : 'ch';
    const idx0 = isTyped ? idxOrNum : kindOrIdx;
    const sendNum = isTyped ? numOrTap : idxOrNum;
    const tapName = isTyped ? maybeTap : numOrTap;
    let val = BUS_TAP_MAP[tapName];
    if (val === undefined) val = sendNum <= 6 ? 3 : 4;
    if (sendNum > 6 && val > 4) val = 4;
    return {
      address: `${stripPrefix(kind, idx0)}/mix/${chPad(sendNum)}/tap`,
      args: [{ type: 'i', value: val }]
    };
  },
  cmdSendPan(chIdx0, oddBus1To5, pan100) {
    const num = oddBus1To5 === 3 ? 3 : (oddBus1To5 === 5 ? 5 : 1);
    return {
      address: `${stripPrefix('ch', chIdx0)}/mix/${chPad(num)}/pan`,
      args: [{ type: 'f', value: conv.panToFloat(pan100) }]
    };
  },
  cmdBusLink(pairIdx0, linked) {
    const odd = (pairIdx0 | 0) * 2 + 1;
    if (odd < 1 || odd > 5) return null;
    return {
      address: `/config/buslink/${odd}-${odd + 1}`,
      args: [{ type: 'i', value: linked ? 1 : 0 }]
    };
  },
  cmdAutomixEnable(grpOrOn, on) {
    if (grpOrOn === 'X' || grpOrOn === 'Y') {
      return { address: `/config/amixenable/${grpOrOn}`, args: [{ type: 'i', value: on ? 1 : 0 }] };
    }
    const v = grpOrOn ? 1 : 0;
    return [
      { address: '/config/amixenable/X', args: [{ type: 'i', value: v }] },
      { address: '/config/amixenable/Y', args: [{ type: 'i', value: v }] }
    ];
  },
  cmdAutomixGroup(chIdx0, grpStr) {
    if (chIdx0 >= 16) return null;
    const v = grpStr === 'X' ? 1 : (grpStr === 'Y' ? 2 : 0);
    return { address: `/ch/${chPad(chIdx0 + 1)}/automix/group`, args: [{ type: 'i', value: v }] };
  },
  cmdAutomixWeight(chIdx0, weightDb) {
    if (chIdx0 >= 16) return null;
    return { address: `/ch/${chPad(chIdx0 + 1)}/automix/weight`, args: [{ type: 'f', value: conv.amixWeightToFloat(weightDb) }] };
  },

  /* ---------- Phase 3: FX Rack, Routing, Snapshots, Oscillator, System ---------- */
  cmdFxType(slotIdx0, typeId) {
    return { address: `/fx/${slotIdx0 + 1}/type`, args: [{ type: 'i', value: typeId | 0 }] };
  },
  cmdFxInsertMode(slotIdx0, isInsert) {
    return { address: `/fx/${slotIdx0 + 1}/insert`, args: [{ type: 'i', value: isInsert ? 1 : 0 }] };
  },
  cmdFxParam(slotIdx0, parIdx1To64, norm01) {
    const v = Math.max(0, Math.min(1, Number(norm01)));
    return { address: `/fx/${slotIdx0 + 1}/par/${chPad(parIdx1To64)}`, args: [{ type: 'f', value: v }] };
  },
  cmdUsbSendTap(usbCh1To18, tapIdx0To5) {
    return { address: `/routing/usb/${chPad(usbCh1To18)}/pos`, args: [{ type: 'i', value: tapIdx0To5 | 0 }] };
  },
  cmdUsbSendSrc(usbCh1To18, srcIdx) {
    return { address: `/routing/usb/${chPad(usbCh1To18)}/src`, args: [{ type: 'i', value: srcIdx | 0 }] };
  },
  cmdAuxOutTap(auxOut1To6, tapName) {
    return { address: `/routing/aux/${chPad(auxOut1To6)}/pos`, args: [{ type: 'i', value: AUX_OUT_TAP_MAP[tapName] ?? 8 }] };
  },
  cmdAuxOutSrc(auxOut1To6, srcIdx) {
    return { address: `/routing/aux/${chPad(auxOut1To6)}/src`, args: [{ type: 'i', value: srcIdx | 0 }] };
  },
  cmdMainOutSrc(out1To2, srcIdx) {
    return { address: `/routing/main/${chPad(out1To2)}/src`, args: [{ type: 'i', value: srcIdx | 0 }] };
  },
  cmdP16Out(p16_1To16, srcIdx, posIdx) {
    const p = `/routing/p16/${chPad(p16_1To16)}`;
    const cmds = [];
    if (srcIdx !== undefined) cmds.push({ address: `${p}/src`, args: [{ type: 'i', value: srcIdx | 0 }] });
    if (posIdx !== undefined) cmds.push({ address: `${p}/pos`, args: [{ type: 'i', value: posIdx | 0 }] });
    return cmds;
  },
  cmdOscillator(params) {
    const cmds = [];
    if (params.on !== undefined) cmds.push({ address: '/config/osc/on', args: [{ type: 'i', value: params.on ? 1 : 0 }] });
    if (params.wave !== undefined) {
      const tIdx = params.wave === 'PINK' ? 1 : (params.wave === 'WHITE' ? 2 : 0);
      cmds.push({ address: '/config/osc/type', args: [{ type: 'i', value: tIdx }] });
    }
    if (params.levelDbfs !== undefined) {
      const norm = Math.max(0, Math.min(1, (Number(params.levelDbfs) + 60) / 60));
      cmds.push({ address: '/config/osc/level', args: [{ type: 'f', value: norm }] });
    }
    if (params.freqHz !== undefined) {
      cmds.push({ address: '/config/osc/f1', args: [{ type: 'f', value: conv.freqToFloat(params.freqHz) }] });
    }
    if (params.target !== undefined) {
      let dest = 0; // Main LR
      const m = String(params.target).match(/(?:AUX|BUS)\s*(\d+)/i);
      if (m) dest = Math.max(1, Math.min(6, +m[1]));
      cmds.push({ address: '/config/osc/dest', args: [{ type: 'i', value: dest }] });
    }
    return cmds;
  },
  cmdLrEq(on, bands, kind = 'main', idx0 = 0) {
    const cmds = [];
    const pref = (kind === 'bus') ? `/bus/${(idx0 | 0) + 1}/eq` : '/lr/eq';
    if (on !== undefined) cmds.push({ address: `${pref}/on`, args: [{ type: 'i', value: on ? 1 : 0 }] });
    if (Array.isArray(bands)) {
      for (let i = 0; i < Math.min(6, bands.length); i++) {
        const b = bands[i];
        if (!b) continue;
        const p = `${pref}/${i + 1}`;
        cmds.push({ address: `${p}/type`, args: [{ type: 'i', value: 2 }] }); // PEQ Bell/Notch
        cmds.push({ address: `${p}/f`, args: [{ type: 'f', value: conv.freqToFloat(b.hz || 1000) }] });
        cmds.push({ address: `${p}/g`, args: [{ type: 'f', value: conv.eqGainToFloat(b.active ? (b.gain || 0) : 0) }] });
        cmds.push({ address: `${p}/q`, args: [{ type: 'f', value: conv.qToFloat(Math.min(10, b.q || 10)) }] });
      }
    }
    return cmds;
  },
  cmdSnapshotLoad(slot1To64) {
    const s = Math.max(1, Math.min(64, slot1To64 | 0));
    return [
      { address: '/-snap/load', args: [{ type: 'i', value: s }] },
      { address: '/-snap/index', args: [] },
      { address: '/-snap/name', args: [] }
    ];
  },
  cmdSnapshotSave(slot1To64, name) {
    const s = Math.max(1, Math.min(64, slot1To64 | 0));
    const clean = String(name || ('Snap_' + chPad(s))).slice(0, 16);
    return [
      { address: '/-snap/name', args: [{ type: 's', value: clean }] },
      { address: `/-snap/${chPad(s)}/name`, args: [{ type: 's', value: clean }] },
      { address: '/-snap/save', args: [{ type: 'i', value: s }] },
      { address: `/-snap/${chPad(s)}/name`, args: [{ type: 's', value: clean }] }
    ];
  },
  cmdSnapshotNameQueries() {
    const list = ['/-snap/index', '/-snap/name'];
    for (let s = 1; s <= 64; s++) list.push(`/-snap/${chPad(s)}/name`);
    return list;
  },
  cmdSampleRate(srStr) {
    const idx = String(srStr).includes('44.1') ? 1 : 0;
    return { address: '/config/audio/sr', args: [{ type: 'i', value: idx }] };
  },
  cmdRtaSourceIdx(srcIdx) {
    const s = Math.max(0, Math.min(39, srcIdx | 0));
    return [
      { address: '/-stat/rta/source', args: [{ type: 'i', value: s }] },
      { address: '/meters', args: [{ type: 's', value: '/meters/4' }, { type: 'i', value: s }] }
    ];
  },
  cmdEqMode(kind, idx0, mode) {
    const mVal = typeof mode === 'number'
      ? Math.max(0, Math.min(2, mode | 0))
      : (mode === 'TEQ' ? 2 : (mode === 'GEQ' ? 1 : 0));
    const pref = kind === 'bus' ? `/bus/${(idx0 | 0) + 1}` : (kind === 'main' ? '/lr' : null);
    if (!pref) return null;
    return { address: `${pref}/eq/mode`, args: [{ type: 'i', value: mVal }] };
  },
  cmdBusGeqBand(kind, idx0, bandIdx0, db) {
    const GEQ31 = ['20','25','31.5','40','50','63','80','100','125','160','200','250','315','400','500','630','800','1k','1k25','1k6','2k','2k5','3k15','4k','5k','6k3','8k','10k','12k5','16k','20k'];
    const tag = GEQ31[bandIdx0 | 0];
    const pref = kind === 'bus' ? `/bus/${(idx0 | 0) + 1}` : (kind === 'main' ? '/lr' : null);
    if (!tag || !pref) return null;
    const norm = Math.max(0, Math.min(1, (Number(db) + 15) / 30));
    return { address: `${pref}/geq/${tag}`, args: [{ type: 'f', value: norm }] };
  },
  cmdChUsbRtnSrc(chIdx0, usbIdx0) {
    const u = Math.max(0, Math.min(17, usbIdx0 | 0));
    if (chIdx0 >= 16) return { address: '/rtn/aux/config/rtnsrc', args: [{ type: 'i', value: u }] };
    return { address: `/ch/${chPad(chIdx0 + 1)}/config/rtnsrc`, args: [{ type: 'i', value: u }] };
  },
  cmdPhonesSrc(sideIdx0, srcIdx) {
    const ch = sideIdx0 ? '02' : '01';
    return { address: `/routing/phones/${ch}/src`, args: [{ type: 'i', value: Math.max(0, srcIdx | 0) }] };
  },
  cmdAccessPoint(cfg = {}) {
    const cmds = [];
    const SEC = { OPEN: 0, WEP: 1, WPA: 2, WPA2: 3 };
    if (cfg.security !== undefined) {
      const sv = typeof cfg.security === 'number' ? cfg.security : (SEC[String(cfg.security).toUpperCase()] ?? 3);
      cmds.push({ address: '/config/access/security', args: [{ type: 'i', value: sv }] });
    }
    if (cfg.ssid !== undefined) cmds.push({ address: '/config/access/ssid', args: [{ type: 's', value: String(cfg.ssid).slice(0, 32) }] });
    if (cfg.key !== undefined) cmds.push({ address: '/config/access/key', args: [{ type: 's', value: String(cfg.key).slice(0, 63) }] });
    if (cfg.channel !== undefined) cmds.push({ address: '/config/access/channel', args: [{ type: 'i', value: Math.max(1, Math.min(11, cfg.channel | 0)) }] });
    return cmds;
  },
  cmdWlanClient(cfg = {}) {
    const cmds = [];
    const SEC = { OPEN: 0, WEP: 1, WPA: 2, WPA2: 3, WPA3: 4 };
    if (cfg.security !== undefined) {
      const sv = typeof cfg.security === 'number' ? cfg.security : (SEC[String(cfg.security).toUpperCase()] ?? 3);
      cmds.push({ address: '/config/wlan/security', args: [{ type: 'i', value: sv }] });
    }
    if (cfg.ssid !== undefined) cmds.push({ address: '/config/wlan/ssid', args: [{ type: 's', value: String(cfg.ssid).slice(0, 32) }] });
    if (cfg.key !== undefined) cmds.push({ address: '/config/wlan/key', args: [{ type: 's', value: String(cfg.key).slice(0, 63) }] });
    if (cfg.mode !== undefined) {
      const mv = (cfg.mode === 'DHCP' || cfg.mode === 1 || cfg.mode === true) ? 1 : 0;
      cmds.push({ address: '/config/wlan/mode', args: [{ type: 'i', value: mv }] });
    }
    if (cfg.ip !== undefined) cmds.push({ address: '/config/wlan/ip/addr', args: [{ type: 's', value: String(cfg.ip).trim() }] });
    if (cfg.mask !== undefined) cmds.push({ address: '/config/wlan/ip/mask', args: [{ type: 's', value: String(cfg.mask).trim() }] });
    if (cfg.gateway !== undefined) cmds.push({ address: '/config/wlan/ip/gateway', args: [{ type: 's', value: String(cfg.gateway).trim() }] });
    return cmds;
  },

  /* ---------- Gelen Paket İşleme (XR18 → UI State & Metreler) ---------- */
  handleMeterPacket(address, args, meters) {
    if (!args || !(args[0] instanceof Uint8Array)) return false;
    const vals = parseMeterBlob(args[0]);
    if (!vals) return false;

    if (address === '/meters/7') {
      // 16 kanal canlı Automix gain-sharing değerleri (int16 LE / 256.0 dB)
      if (meters.amixGain) {
        const len = Math.min(16, vals.length);
        for (let i = 0; i < len; i++) meters.amixGain[i] = vals[i];
        meters.amixLive = true;
        meters.live = true;
        meters.lastMeterTs = performance.now();
      }
      return true;
    }

    if (address === '/meters/6') {
      // 16 Gate GR + 16 Ch Comp GR + 6 Bus Comp GR + Main LR Comp GR
      if (vals.length >= 32) {
        for (let i = 0; i < 16; i++) {
          meters.gateGr[i] = Math.min(60, Math.abs(vals[i]));
          meters.compGr[i] = Math.min(24, Math.abs(vals[16 + i]));
        }
        if (vals.length >= 38) {
          for (let b = 0; b < 6; b++) meters.busCompGr[b] = Math.min(24, Math.abs(vals[32 + b]));
        }
        if (vals.length >= 39) meters.lrCompGr = Math.min(24, Math.abs(vals[38]));
        meters.live = true;
        meters.lastMeterTs = performance.now();
      }
      return true;
    }

    if (address === '/meters/2') {
      // XR18'de /meters/2 yalnızca Preamp ADC girişleridir — Bus/Main LR'yi EZME!
      return true;
    }

    if (address === '/meters/4' || (address !== '/meters/1' && address !== '/meters/2' && address !== '/meters/6' && address !== '/meters/7' && vals.length >= 100)) {
      const len = Math.min(100, vals.length);
      for (let i = 0; i < len; i++) meters.rta[i] = vals[i];
      meters.live = true;
      meters.lastMeterTs = performance.now();
      return true;
    }

    // /meters/1 (40 x int16 = 84B):
    // 0..15 Ch, 16..17 Aux L/R, 18..25 FX Rtn 1..4 L/R, 26..31 Bus 1..6,
    // 32..35 FX Send 1..4, 36..37 Main L/R, 38..39 Monitor/Solo L/R
    for (let i = 0; i < 16 && i < vals.length; i++) meters.ch[i] = vals[i];
    if (vals.length >= 18) {
      meters.ch[16] = Math.max(vals[16], vals[17]);
      meters.ch[17] = vals[17];
    }
    for (let f = 0; f < 4; f++) {
      const idx = 18 + f * 2;
      if (vals.length >= idx + 2) meters.fx[f] = Math.max(vals[idx], vals[idx + 1]);
    }
    for (let b = 0; b < 6; b++) {
      if (vals.length > 26 + b) meters.bus[b] = vals[26 + b];
    }
    if (vals.length >= 36 && meters.fxSend) {
      for (let f = 0; f < 4; f++) meters.fxSend[f] = vals[32 + f];
    }
    if (vals.length >= 38) {
      meters.lr[0] = vals[36];
      meters.lr[1] = vals[37];
    } else if (vals.length >= 34) {
      meters.lr[0] = vals[32];
      meters.lr[1] = vals[33];
    }
    if (vals.length >= 40 && meters.solo) {
      meters.solo[0] = vals[38];
      meters.solo[1] = vals[39];
    }
    meters.live = true;
    meters.lastMeterTs = performance.now();
    return true;
  },

  /**
   * XR18'den gelen tek bir OSC parametresini NG.S / NG.G durumuna yazar.
   * @returns {boolean} UI güncellemesi gerekiyorsa true
   */
  applyParameter(address, args, S, G) {
    if (!args || args.length === 0 || !S || !G) return false;
    const val = args[0];

    // Main LR (/lr/...)
    if (address === '/lr/mix/fader') { G.mdb = conv.floatToFaderDb(val); return true; }
    if (address === '/lr/mix/on')    { G.mmute = !val; return true; }
    if (address.startsWith('/lr/') && S.mainLr) {
      const ml = S.mainLr;
      if (address === '/lr/config/name' && typeof val === 'string') { ml.name = val.trim() || 'LR'; return true; }
      if (address === '/lr/config/color') { ml.color = conv.xrColorToHex(val) || '#eef4fa'; return true; }
      if (address === '/lr/mix/pan') { ml.pan = conv.floatToPan(val); return true; }
      if (address === '/lr/eq/on') { ml.eq.on = !!val; return true; }
      const lreq = address.match(/^\/lr\/eq\/([1-6])\/(type|f|g|q)$/);
      if (lreq && ml.eq.bands[+lreq[1] - 1]) {
        const b = ml.eq.bands[+lreq[1] - 1];
        if (lreq[2] === 'type') b.shape = conv.idxToEqShape(val);
        else if (lreq[2] === 'f') b.f = conv.floatToFreq(val);
        else if (lreq[2] === 'g') b.g = conv.floatToEqGain(val);
        else if (lreq[2] === 'q') b.q = conv.floatToQ(val);
        return true;
      }
      if (address === '/lr/dyn/on') { ml.comp.on = !!val; return true; }
      if (address === '/lr/dyn/thr') { ml.comp.thr = conv.floatToCompThr(val); return true; }
      if (address === '/lr/dyn/ratio') { ml.comp.ratio = conv.idxToCompRatio(val); return true; }
      if (address === '/lr/dyn/mgain') { ml.comp.makeup = conv.floatToCompMgain(val); return true; }
      if (address === '/lr/dyn/attack') { ml.comp.att = conv.floatToAttMs(val); return true; }
      if (address === '/lr/dyn/hold') { ml.comp.hold = conv.floatToHoldMs(val); return true; }
      if (address === '/lr/dyn/release') { ml.comp.rel = conv.floatToRelMs(val); return true; }
      if (address === '/lr/dyn/mix') { ml.comp.mix = Math.round(Math.max(0, Math.min(1, val)) * 100); return true; }
      if (address === '/lr/dyn/knee') { const kv = Math.max(0, Math.min(5, val | 0)); ml.comp.knee = kv; return true; }
      if (address === '/lr/dyn/mode') { ml.comp.mode = (val | 0) === 0 ? 'COMP' : 'LIMITER'; return true; }
      if (address === '/lr/dyn/det') { ml.comp.det = (val | 0) === 1 ? 'RMS' : 'PEAK'; return true; }
      if (address === '/lr/dyn/env') { ml.comp.env = (val | 0) === 1 ? 'LOG' : 'LIN'; return true; }
      if (address === '/lr/dyn/auto') { ml.comp.auto = !!val; return true; }
      if (address === '/lr/insert/on') { ml.insOn = !!val; return true; }
      if (address === '/lr/insert/sel') { const iv = val | 0; ml.insSlot = iv > 0 ? Math.floor((iv - 1) / 2) : -1; return true; }
    }

    // RTA Kaynak & Pre/Post (/-stat/rta/source | /-stat/rta/pos)
    if (address === '/-stat/rta/source') {
      G.rtaSource = val | 0;
      return true;
    }
    if (address === '/-stat/rta/pos') {
      G.rtaPost = !!(val | 0);
      return true;
    }

    // Solo / Monitor / Kulaklık (/-stat/solo, /-stat/keysolo, /config/solo/*)
    if (address === '/-stat/solo' || address === '/-stat/keysolo' || address.startsWith('/config/solo/')) {
      if (!S.solo) S.solo = { active: false, keySolo: false, levelDb: 0, source: 3, sourceTrimDb: 0, dim: false, dimAttDb: -20, mono: false };
      if (address === '/-stat/solo') { S.solo.active = !!(val | 0); return true; }
      if (address === '/-stat/keysolo') { S.solo.keySolo = !!(val | 0); return true; }
      if (address === '/config/solo/level') { S.solo.levelDb = conv.floatToFaderDb(val); return true; }
      if (address === '/config/solo/source') { S.solo.source = val | 0; return true; }
      if (address === '/config/solo/sourcetrim') { S.solo.sourceTrimDb = conv.floatToUsbTrim(val); return true; }
      if (address === '/config/solo/dim') { S.solo.dim = !!(val | 0); return true; }
      if (address === '/config/solo/dimatt') { S.solo.dimAttDb = Math.round((-40 + Math.max(0, Math.min(1, Number(val))) * 40) * 10) / 10; return true; }
      if (address === '/config/solo/mono') { S.solo.mono = !!(val | 0); return true; }
    }

    // Donanım DCA 1..4 (/dca/1..4/fader|on)
    let m = address.match(/^\/dca\/([1-4])\/(fader|on)$/);
    if (m) {
      const di = +m[1] - 1;
      if (m[2] === 'fader' && Array.isArray(G.dcaDb)) { G.dcaDb[di] = conv.floatToFaderDb(val); return true; }
      if (m[2] === 'on' && Array.isArray(G.dcaMute)) { G.dcaMute[di] = !val; return true; }
      return false;
    }

    // Mute Groups (/config/mute/1..4)
    m = address.match(/^\/config\/mute\/([1-4])$/);
    if (m) {
      if (G.mgMute) G.mgMute[+m[1] - 1] = !!val;
      return true;
    }

    // Channel Stereo Link (/config/chlink/1-2 .. 15-16)
    m = address.match(/^\/config\/chlink\/(\d+)-(\d+)$/);
    if (m) {
      const a = +m[1] - 1, b = +m[2] - 1;
      if (S.ch[a]) S.ch[a].link = !!val;
      if (S.ch[b]) S.ch[b].link = !!val;
      return true;
    }

    // Bus Stereo Link (/config/buslink/1-2 | 3-4 | 5-6)
    m = address.match(/^\/config\/buslink\/([135])-([246])$/);
    if (m) {
      const pIdx = Math.floor((+m[1] - 1) / 2);
      if (!Array.isArray(G.busLink)) G.busLink = [false, false, false];
      G.busLink[pIdx] = !!val;
      return true;
    }

    // Automix Group Enable (/config/amixenable/X|Y)
    if (address === '/config/amixenable/X' || address === '/config/amixenable/Y') {
      if (!S.automix) S.automix = { xOn: true, yOn: true, on: true, bank: 0 };
      if (address.endsWith('/X')) S.automix.xOn = !!val;
      else S.automix.yOn = !!val;
      S.automix.on = !!(S.automix.xOn || S.automix.yOn);
      return true;
    }

    // Main LR 31-Bant GEQ/TEQ (/lr/geq/...)
    if (address.startsWith('/lr/geq/') && S.mainLr) {
      const GEQ31 = ['20','25','31.5','40','50','63','80','100','125','160','200','250','315','400','500','630','800','1k','1k25','1k6','2k','2k5','3k15','4k','5k','6k3','8k','10k','12k5','16k','20k'];
      const gi = GEQ31.indexOf(address.slice(8));
      if (gi >= 0) {
        if (!S.mainLr.geq31) S.mainLr.geq31 = Array(31).fill(0);
        S.mainLr.geq31[gi] = Math.round(((Number(val) * 30) - 15) * 10) / 10;
        return true;
      }
    }

    // XR18 AP & WLAN Client Ayarları (/config/access/*, /config/wlan/*)
    if (address.startsWith('/config/access/')) {
      if (!S.xrNet) S.xrNet = { ap: { security: 'WPA2', ssid: 'XR18-AP', key: '', channel: 6 }, wlan: { security: 'WPA2', ssid: '', key: '', mode: 'DHCP', ip: '192.168.1.54', mask: '255.255.255.0', gateway: '192.168.1.1' } };
      const sub = address.slice(15);
      const AP_SEC = ['OPEN', 'WEP', 'WPA', 'WPA2'];
      if (sub === 'security') { S.xrNet.ap.security = AP_SEC[val | 0] || 'WPA2'; return true; }
      if (sub === 'ssid')     { S.xrNet.ap.ssid = String(val || ''); return true; }
      if (sub === 'key')      { S.xrNet.ap.key = String(val || ''); return true; }
      if (sub === 'channel')  { S.xrNet.ap.channel = Math.max(1, Math.min(11, val | 0)); return true; }
    }
    if (address.startsWith('/config/wlan/')) {
      if (!S.xrNet) S.xrNet = { ap: { security: 'WPA2', ssid: 'XR18-AP', key: '', channel: 6 }, wlan: { security: 'WPA2', ssid: '', key: '', mode: 'DHCP', ip: '192.168.1.54', mask: '255.255.255.0', gateway: '192.168.1.1' } };
      const sub = address.slice(13);
      const WL_SEC = ['OPEN', 'WEP', 'WPA', 'WPA2', 'WPA3'];
      if (sub === 'security')   { S.xrNet.wlan.security = WL_SEC[val | 0] || 'WPA2'; return true; }
      if (sub === 'ssid')       { S.xrNet.wlan.ssid = String(val || ''); return true; }
      if (sub === 'key')        { S.xrNet.wlan.key = String(val || ''); return true; }
      if (sub === 'mode')       { S.xrNet.wlan.mode = (val | 0) ? 'DHCP' : 'STATIC'; return true; }
      if (sub === 'ip/addr')    { S.xrNet.wlan.ip = String(val || ''); return true; }
      if (sub === 'ip/mask')    { S.xrNet.wlan.mask = String(val || ''); return true; }
      if (sub === 'ip/gateway') { S.xrNet.wlan.gateway = String(val || ''); return true; }
    }

    // Tam I/O Routing Senkronu (/routing/main|phones|aux|usb|p16/XX/src|pos)
    if (!S.xrIo) {
      S.xrIo = {
        mainSrc: [0, 1],
        phonesSrc: [0, 1],
        auxSrc: [26, 27, 28, 29, 30, 31],
        usbSrc: Array.from({ length: 18 }, (_, i) => i),
        p16Src: Array.from({ length: 16 }, (_, i) => i),
        p16Pos: Array.from({ length: 16 }, () => 3)
      };
    }
    if (!Array.isArray(S.xrIo.phonesSrc)) S.xrIo.phonesSrc = [0, 1];
    m = address.match(/^\/routing\/main\/0([12])\/src$/);
    if (m) { S.xrIo.mainSrc[+m[1] - 1] = val | 0; return true; }
    m = address.match(/^\/routing\/phones\/0([12])\/src$/);
    if (m) { S.xrIo.phonesSrc[+m[1] - 1] = val | 0; return true; }
    m = address.match(/^\/routing\/aux\/(\d{2})\/(src|pos)$/);
    if (m) {
      const aIdx = +m[1] - 1;
      if (aIdx >= 0 && aIdx < 6) {
        if (m[2] === 'src') { S.xrIo.auxSrc[aIdx] = val | 0; return true; }
        if (!Array.isArray(S.outTaps)) S.outTaps = ['POST-FD', 'POST-FD', 'POST-FD', 'POST-FD', 'POST-FD', 'POST-FD'];
        S.outTaps[aIdx] = AUX_OUT_TAP_REV[val | 0] || 'POST-FD';
        return true;
      }
      return false;
    }
    m = address.match(/^\/routing\/usb\/(\d{2})\/(src|pos)$/);
    if (m) {
      const uNum = +m[1];
      if (uNum >= 1 && uNum <= 18) {
        if (m[2] === 'src') { S.xrIo.usbSrc[uNum - 1] = val | 0; return true; }
        const chIdx = uNum >= 17 ? 16 : (uNum - 1);
        if (S.ch[chIdx]) {
          S.ch[chIdx].usbTapIdx = Math.max(0, Math.min(10, val | 0));
          return true;
        }
      }
      return false;
    }
    m = address.match(/^\/routing\/p16\/(\d{2})\/(src|pos)$/);
    if (m) {
      const pIdx = +m[1] - 1;
      if (pIdx >= 0 && pIdx < 16) {
        if (m[2] === 'src') S.xrIo.p16Src[pIdx] = val | 0;
        else S.xrIo.p16Pos[pIdx] = val | 0;
        return true;
      }
      return false;
    }

    // Aux Stereo Return (/rtn/aux/...) -> UI'da tek stereo AUX IN kanalı (index 16)
    if (address.startsWith('/rtn/aux/')) {
      const cA = S.ch[16];
      if (!cA) return false;
      if (address === '/rtn/aux/mix/fader') { cA.db = conv.floatToFaderDb(val); return true; }
      if (address === '/rtn/aux/mix/on')    { cA.mute = !val; return true; }
      if (address === '/rtn/aux/mix/pan')   { cA.pan = conv.floatToPan(val); return true; }
      if (address === '/rtn/aux/mix/lr')    { cA.lrAssign = !!val; return true; }
      if (address === '/rtn/aux/config/name' && typeof val === 'string') {
        cA.name = val.trim() || 'AUX IN'; return true;
      }
      if (address === '/rtn/aux/config/color') {
        cA.color = conv.xrColorToHex(val); return true;
      }
      if (address === '/rtn/aux/preamp/rtnsw' || address === '/rtn/aux/config/rtnsw') {
        cA.src = val ? 'USB B' : 'LOCAL XLR'; return true;
      }
      if (address === '/rtn/aux/config/rtnsrc') {
        cA.rtnSrc = val | 0; return true;
      }
      if (address === '/rtn/aux/grp/mute') {
        const mask = val | 0;
        for (let k = 0; k < 4; k++) cA.mg[k] = (mask & (1 << k)) ? 1 : 0;
        return true;
      }
      if (address === '/rtn/aux/grp/dca') {
        const mask = val | 0;
        if (!Array.isArray(cA.dca)) cA.dca = [0, 0, 0, 0];
        for (let k = 0; k < 4; k++) cA.dca[k] = (mask & (1 << k)) ? 1 : 0;
        return true;
      }
      if (address === '/rtn/aux/preamp/rtntrim') { cA.trim = conv.floatToUsbTrim(val); return true; }
      if (address === '/rtn/aux/preamp/invert')  { cA.phase = !!val; return true; }
      if (address === '/rtn/aux/eq/on')          { cA.eq.on = !!val; return true; }
      const aeq = address.match(/^\/rtn\/aux\/eq\/([1-4])\/(type|f|g|q)$/);
      if (aeq) {
        const b = cA.eq.bands[+aeq[1] - 1];
        if (!b) return false;
        if (aeq[2] === 'type') b.shape = conv.idxToEqShape(val);
        else if (aeq[2] === 'f') b.f = conv.floatToFreq(val);
        else if (aeq[2] === 'g') b.g = conv.floatToEqGain(val);
        else if (aeq[2] === 'q') b.q = conv.floatToQ(val);
        return true;
      }
      const asm = address.match(/^\/rtn\/aux\/mix\/(\d{2})\/(level|on|tap|pan)$/);
      if (asm) {
        const sNum = +asm[1], kind = asm[2];
        if (kind === 'pan' && (sNum === 1 || sNum === 3 || sNum === 5)) {
          const pIdx = Math.floor((sNum - 1) / 2);
          if (!Array.isArray(cA.sends.busPan)) cA.sends.busPan = [0, 0, 0];
          cA.sends.busPan[pIdx] = conv.floatToPan(val);
          return true;
        }
        if (sNum >= 1 && sNum <= 6) {
          const dA = cA.sends.bus[sNum - 1];
          if (kind === 'level') dA.db = conv.floatToFaderDb(val);
          else if (kind === 'on') dA.on = !!val;
          else if (kind === 'tap') dA.tap = BUS_TAP_REV[val | 0] || 'PRE-FD';
          return true;
        }
        if (sNum >= 7 && sNum <= 10) {
          const dA = cA.sends.fx[sNum - 7];
          if (kind === 'level') dA.db = conv.floatToFaderDb(val);
          else if (kind === 'on') dA.on = !!val;
          else if (kind === 'tap') dA.tap = BUS_TAP_REV[Math.min(4, val | 0)] || 'POST-FD';
          return true;
        }
      }
      return false;
    }

    // Bus 1..6 (/bus/1..6/...)
    m = address.match(/^\/bus\/([1-6])\/(.+)$/);
    if (m) {
      const bi = +m[1] - 1, sub = m[2];
      const bo = S.buses && S.buses[bi];
      if (sub === 'mix/fader') { G.busDb[bi] = conv.floatToFaderDb(val); return true; }
      if (sub === 'mix/on')    { G.busMute[bi] = !val; return true; }
      if (sub === 'config/name' && typeof val === 'string') {
        const nm = val.trim() || ('BUS ' + (bi + 1));
        NG.BUS_NAMES[bi] = nm;
        if (bo) bo.name = nm;
        return true;
      }
      if (bo) {
        if (sub === 'config/color') { bo.color = conv.xrColorToHex(val) || '#ff9f1c'; return true; }
        if (sub === 'mix/pan') { bo.pan = conv.floatToPan(val); return true; }
        if (sub === 'mix/lr')  { bo.lrAssign = !!val; return true; }
        if (sub === 'insert/on') { bo.insOn = !!val; return true; }
        if (sub === 'insert/sel') { const iv = val | 0; bo.insSlot = iv > 0 ? Math.floor((iv - 1) / 2) : -1; return true; }
        if (sub === 'eq/on') { bo.eq.on = !!val; return true; }
        if (sub === 'eq/mode') { bo.eq.mode = Math.max(0, Math.min(2, val | 0)); return true; }
        const bgeq = sub.match(/^geq\/(.+)$/);
        if (bgeq) {
          const GEQ31 = ['20','25','31.5','40','50','63','80','100','125','160','200','250','315','400','500','630','800','1k','1k25','1k6','2k','2k5','3k15','4k','5k','6k3','8k','10k','12k5','16k','20k'];
          const gi = GEQ31.indexOf(bgeq[1]);
          if (gi >= 0) {
            if (!bo.geq31) bo.geq31 = Array(31).fill(0);
            bo.geq31[gi] = Math.round(((Number(val) * 30) - 15) * 10) / 10;
            return true;
          }
        }
        const beq = sub.match(/^eq\/([1-6])\/(type|f|g|q)$/);
        if (beq && bo.eq.bands[+beq[1] - 1]) {
          const b = bo.eq.bands[+beq[1] - 1];
          if (beq[2] === 'type') b.shape = conv.idxToEqShape(val);
          else if (beq[2] === 'f') b.f = conv.floatToFreq(val);
          else if (beq[2] === 'g') b.g = conv.floatToEqGain(val);
          else if (beq[2] === 'q') b.q = conv.floatToQ(val);
          return true;
        }
        if (sub === 'dyn/on') { bo.comp.on = !!val; return true; }
        if (sub === 'dyn/thr') { bo.comp.thr = conv.floatToCompThr(val); return true; }
        if (sub === 'dyn/ratio') { bo.comp.ratio = conv.idxToCompRatio(val); return true; }
        if (sub === 'dyn/mgain') { bo.comp.makeup = conv.floatToCompMgain(val); return true; }
        if (sub === 'dyn/attack') { bo.comp.att = conv.floatToAttMs(val); return true; }
        if (sub === 'dyn/hold') { bo.comp.hold = conv.floatToHoldMs(val); return true; }
        if (sub === 'dyn/release') { bo.comp.rel = conv.floatToRelMs(val); return true; }
        if (sub === 'dyn/mix') { bo.comp.mix = Math.round(Math.max(0, Math.min(1, val)) * 100); return true; }
        if (sub === 'dyn/knee') { bo.comp.knee = Math.max(0, Math.min(5, val | 0)); return true; }
        if (sub === 'dyn/mode') { bo.comp.mode = (val | 0) === 0 ? 'COMP' : 'LIMITER'; return true; }
        if (sub === 'dyn/det')  { bo.comp.det = (val | 0) === 1 ? 'RMS' : 'PEAK'; return true; }
        if (sub === 'dyn/env')  { bo.comp.env = (val | 0) === 1 ? 'LOG' : 'LIN'; return true; }
        if (sub === 'dyn/auto') { bo.comp.auto = !!val; return true; }
        if (sub === 'dyn/filter/on')   { bo.comp.scOn = val ? 1 : 0; return true; }
        if (sub === 'dyn/filter/type') { bo.comp.scType = SC_FLT_REV[val | 0] || 'HPF'; return true; }
        if (sub === 'dyn/filter/f')    { bo.comp.scFreq = conv.floatToFreq(val); return true; }
        if (sub === 'dyn/keysrc')      { bo.comp.key = KEY_SRC_REV[val | 0] || 'SELF'; return true; }
        if (sub === 'grp/mute') {
          const mask = val | 0;
          if (!Array.isArray(bo.mg)) bo.mg = [0, 0, 0, 0];
          for (let k = 0; k < 4; k++) bo.mg[k] = (mask & (1 << k)) ? 1 : 0;
          return true;
        }
      }
      return false;
    }

    // FX Send 1..4 (/fxsend/1..4/...)
    m = address.match(/^\/fxsend\/([1-4])\/(.+)$/);
    if (m) {
      const fi = +m[1] - 1, sub = m[2];
      const fso = S.fxSends && S.fxSends[fi];
      if (sub === 'mix/fader') { if (G.fxSendDb) G.fxSendDb[fi] = conv.floatToFaderDb(val); return true; }
      if (sub === 'mix/on')    { if (G.fxSendMute) G.fxSendMute[fi] = !val; return true; }
      if (sub === 'config/name' && typeof val === 'string' && fso) {
        fso.name = val.trim() || ('FX' + (fi + 1) + ' SEND'); return true;
      }
      if (sub === 'config/color' && fso) { fso.color = conv.xrColorToHex(val) || '#c97aff'; return true; }
      if (sub === 'grp/mute' && fso) {
        const mask = val | 0;
        if (!Array.isArray(fso.mg)) fso.mg = [0, 0, 0, 0];
        for (let k = 0; k < 4; k++) fso.mg[k] = (mask & (1 << k)) ? 1 : 0;
        return true;
      }
      return false;
    }

    // FX Return 1..4 (/rtn/1..4/...)
    m = address.match(/^\/rtn\/([1-4])\/(.+)$/);
    if (m) {
      const fi = +m[1] - 1, sub = m[2];
      const fro = S.fxRets && S.fxRets[fi];
      if (sub === 'mix/fader') { G.fxDb[fi] = conv.floatToFaderDb(val); return true; }
      if (sub === 'mix/on') {
        G.fxMute[fi] = !val;
        if (S.fxRack && S.fxRack[fi]) S.fxRack[fi].mute = !val;
        return true;
      }
      if (fro) {
        if (sub === 'config/name' && typeof val === 'string') {
          fro.name = val.trim() || ('FX' + (fi + 1) + ' RET'); return true;
        }
        if (sub === 'config/color') { fro.color = conv.xrColorToHex(val) || '#a87bff'; return true; }
        if (sub === 'mix/pan') { fro.pan = conv.floatToPan(val); return true; }
        if (sub === 'mix/lr')  { fro.lrAssign = !!val; return true; }
        if (sub === 'grp/mute') {
          const mask = val | 0;
          if (!Array.isArray(fro.mg)) fro.mg = [0, 0, 0, 0];
          for (let k = 0; k < 4; k++) fro.mg[k] = (mask & (1 << k)) ? 1 : 0;
          return true;
        }
        if (sub === 'eq/on')   { fro.eq.on = !!val; return true; }
        const feq = sub.match(/^eq\/([1-4])\/(type|f|g|q)$/);
        if (feq && fro.eq.bands[+feq[1] - 1]) {
          const b = fro.eq.bands[+feq[1] - 1];
          if (feq[2] === 'type') b.shape = conv.idxToEqShape(val);
          else if (feq[2] === 'f') b.f = conv.floatToFreq(val);
          else if (feq[2] === 'g') b.g = conv.floatToEqGain(val);
          else if (feq[2] === 'q') b.q = conv.floatToQ(val);
          return true;
        }
        const fsm = sub.match(/^mix\/(\d{2})\/(level|on|tap)$/);
        if (fsm) {
          const bi = +fsm[1] - 1;
          if (bi >= 0 && bi < 6 && fro.sends && fro.sends.bus[bi]) {
            const sd = fro.sends.bus[bi];
            if (fsm[2] === 'level') sd.db = conv.floatToFaderDb(val);
            else if (fsm[2] === 'on') sd.on = !!val;
            else if (fsm[2] === 'tap') sd.tap = BUS_TAP_REV[val | 0] || 'POST-FD';
          }
          return true;
        }
      }
      return false;
    }

    // FX Rack params (/fx/1..4/type | /fx/1..4/insert | /fx/1..4/par/01..64)
    m = address.match(/^\/fx\/([1-4])\/(type|insert|par\/(\d{2}))$/);
    if (m && S.fxRack && S.fxRack[+m[1] - 1]) {
      const slotIdx = +m[1] - 1;
      const fx = S.fxRack[slotIdx];
      if (m[2] === 'type') {
        const tid = val | 0;
        fx.xrTypeId = tid;
        if (window.NG && typeof window.NG.applyFxTypeFromDriver === 'function') {
          window.NG.applyFxTypeFromDriver(slotIdx, tid);
        }
        return true;
      }
      if (m[2] === 'insert') {
        fx.mode = (val | 0) ? 'INSERT' : 'SEND';
        return true;
      }
      const pNum = +m[3];
      const rawNum = Number(val);
      if (Number.isNaN(rawNum)) return true; // Kullanılmayan FX parametreleri NaN döner; sessizce atla
      const nv = Math.max(0, Math.min(1, rawNum));
      if (!Array.isArray(fx.rawPars)) fx.rawPars = new Array(64).fill(null);
      fx.rawPars[pNum - 1] = nv;
      if (fx.kind === 'geq') {
        if (pNum >= 1 && pNum <= 31) {
          if (!Array.isArray(fx.geqA)) fx.geqA = new Array(31).fill(0);
          fx.geqA[pNum - 1] = Math.round((nv * 30 - 15) * 2) / 2;
        } else if (pNum >= 33 && pNum <= 63) {
          if (!Array.isArray(fx.geqB)) fx.geqB = new Array(31).fill(0);
          fx.geqB[pNum - 33] = Math.round((nv * 30 - 15) * 2) / 2;
        }
        return true;
      }
      if (pNum === 1) fx.p1 = Math.round(nv * (fx.kind === 'delay' ? 90 : 120));
      else if (pNum === 2) fx.main = fx.kind === 'delay' ? Math.round(40 + nv * 960) : (fx.kind === 'reverb' ? Math.round((0.4 + nv * 5.6) * 100) / 100 : Math.round(nv * 100));
      else if (pNum === 3) fx.damp = Math.round(nv * 100);
      else if (pNum === 4) fx.lc = Math.round(20 + nv * 480);
      else if (pNum === 5) fx.p2 = Math.round(1500 + nv * 14500);
      else if (pNum === 6) fx.width = Math.round(nv * 150);
      else if (pNum === 7) fx.p3 = Math.round(nv * 100);
      if (Array.isArray(fx.ext) && fx.ext[pNum - 1]) {
        const it = fx.ext[pNum - 1];
        it.val = Math.round((it.min + nv * (it.max - it.min)) * 10) / 10;
      }
      return true;
    }

    // XR18 Dahili 64 Snapshot (/-snap/index | /-snap/name | /-snap/01..64/name | /-snap/load|save | /-snapstore/*)
    if (address === '/-snap/index' || address === '/-snapstore/index') {
      if (!S.hwSnapState) S.hwSnapState = { index: 1, name: '', names: Array.from({ length: 64 }, () => '') };
      S.hwSnapState.index = Math.max(1, Math.min(64, (val | 0) || 1));
      return true;
    }
    if (address === '/-snap/name' || address === '/-snapstore/name') {
      if (!S.hwSnapState) S.hwSnapState = { index: 1, name: '', names: Array.from({ length: 64 }, () => '') };
      S.hwSnapState.name = String(val || '').trim();
      return true;
    }
    if (address === '/-snap/load' || address === '/-snap/save' || address === '/-action/savestate' || address === '/-action/mididump' || address === '/-stat/tape/state' || address === '/-stat/tape/file' || address === '/status' || address === '/xinfo' || address === '/lr/eq/mode') {
      if (address === '/lr/eq/mode' && S.mainLr && S.mainLr.eq) S.mainLr.eq.mode = val | 0;
      return true;
    }
    m = address.match(/^\/-snap\/(\d{2})\/name$/);
    if (m) {
      const si = +m[1] - 1;
      if (si >= 0 && si < 64) {
        if (!S.hwSnapState) S.hwSnapState = { index: 1, names: Array.from({ length: 64 }, () => '') };
        S.hwSnapState.names[si] = String(val || '').trim();
        return true;
      }
    }

    // Headamp 01..16 (/headamp/01..16/gain|phantom)
    m = address.match(/^\/headamp\/(\d{2})\/(gain|phantom)$/);
    if (m) {
      const ci = +m[1] - 1;
      const c = S.ch[ci];
      if (!c) return false;
      if (m[2] === 'gain')    { c.gain = conv.floatToGainDb(val); return true; }
      if (m[2] === 'phantom') { c.v48 = !!val; return true; }
      return false;
    }

    // Channel 01..16 (/ch/01..16/...)
    m = address.match(/^\/ch\/(\d{2})\/(.+)$/);
    if (m) {
      const ci = +m[1] - 1;
      const c = S.ch[ci];
      if (!c) return false;
      const sub = m[2];

      if (sub === 'mix/fader') { c.db = conv.floatToFaderDb(val); return true; }
      if (sub === 'mix/on')    { c.mute = !val; return true; }
      if (sub === 'mix/pan')   { c.pan = conv.floatToPan(val); return true; }
      if (sub === 'config/name' && typeof val === 'string') {
        c.name = val.trim() || ('CH ' + chPad(ci + 1)); return true;
      }
      if (sub === 'config/color') { c.color = conv.xrColorToHex(val); return true; }
      if (sub === 'preamp/rtnsw')  { c.src = val ? 'USB B' : 'LOCAL XLR'; return true; }
      if (sub === 'config/insrc')  { c.inSrc = val | 0; return true; }
      if (sub === 'config/rtnsrc') { c.rtnSrc = val | 0; return true; }
      if (sub === 'grp/mute') {
        const mask = val | 0;
        for (let k = 0; k < 4; k++) c.mg[k] = (mask & (1 << k)) ? 1 : 0;
        return true;
      }
      if (sub === 'grp/dca') {
        const mask = val | 0;
        if (!Array.isArray(c.dca)) c.dca = [0, 0, 0, 0];
        for (let k = 0; k < 4; k++) c.dca[k] = (mask & (1 << k)) ? 1 : 0;
        return true;
      }
      if (sub === 'preamp/hpon')    { c.lc = !!val; return true; }
      if (sub === 'preamp/hpf')     { c.lcFreq = conv.floatToHpf(val); return true; }
      if (sub === 'preamp/invert')  { c.phase = !!val; return true; }
      if (sub === 'preamp/rtntrim') { c.trim = conv.floatToUsbTrim(val); return true; }

      // EQ
      if (sub === 'eq/on') { c.eq.on = !!val; return true; }
      const eqm = sub.match(/^eq\/([1-4])\/(type|f|g|q)$/);
      if (eqm) {
        const b = c.eq.bands[+eqm[1] - 1];
        if (!b) return false;
        if (eqm[2] === 'type') b.shape = conv.idxToEqShape(val);
        else if (eqm[2] === 'f') b.f = conv.floatToFreq(val);
        else if (eqm[2] === 'g') b.g = conv.floatToEqGain(val);
        else if (eqm[2] === 'q') b.q = conv.floatToQ(val);
        return true;
      }

      // Main LR assign & Insert
      if (sub === 'mix/lr') { c.lrAssign = !!val; return true; }
      if (sub === 'insert/on') { c.insOn = !!val; return true; }
      if (sub === 'insert/sel') {
        const iv = val | 0;
        c.insSlot = iv > 0 ? Math.floor((iv - 1) / 2) : -1;
        return true;
      }

      // Gate
      if (sub === 'gate/on')          { c.gate.on = !!val; return true; }
      if (sub === 'gate/thr')         { c.gate.thr = conv.floatToGateThr(val); return true; }
      if (sub === 'gate/range')       { c.gate.range = conv.floatToGateRange(val); return true; }
      if (sub === 'gate/attack')      { c.gate.att = conv.floatToAttMs(val); return true; }
      if (sub === 'gate/hold')        { c.gate.hold = conv.floatToHoldMs(val); return true; }
      if (sub === 'gate/release')     { c.gate.rel = conv.floatToRelMs(val); return true; }
      if (sub === 'gate/mode')        { c.gate.mode = GATE_MODES[val | 0] || 'GATE'; return true; }
      if (sub === 'gate/filter/on')   { c.gate.keyOn = !!val; return true; }
      if (sub === 'gate/filter/type') { c.gate.fltType = SC_FLT_REV[val | 0] || 'HPF'; return true; }
      if (sub === 'gate/filter/f')    { c.gate.keyFreq = conv.floatToFreq(val); return true; }
      if (sub === 'gate/keysrc')      { c.gate.keySrc = KEY_SRC_REV[val | 0] || 'SELF'; return true; }

      // Dynamics / Comp
      if (sub === 'dyn/on')          { c.comp.on = !!val; return true; }
      if (sub === 'dyn/thr')         { c.comp.thr = conv.floatToCompThr(val); return true; }
      if (sub === 'dyn/ratio')       { c.comp.ratio = conv.idxToCompRatio(val); return true; }
      if (sub === 'dyn/mgain')       { c.comp.makeup = conv.floatToCompMgain(val); return true; }
      if (sub === 'dyn/attack')      { c.comp.att = conv.floatToAttMs(val); return true; }
      if (sub === 'dyn/hold')        { c.comp.hold = conv.floatToHoldMs(val); return true; }
      if (sub === 'dyn/release')     { c.comp.rel = conv.floatToRelMs(val); return true; }
      if (sub === 'dyn/mix')         { c.comp.mix = Math.round(Math.max(0, Math.min(1, val)) * 100); return true; }
      if (sub === 'dyn/knee')        { c.comp.knee = Math.max(0, Math.min(5, val | 0)); return true; }
      if (sub === 'dyn/mode')        { c.comp.mode = (val | 0) === 0 ? 'COMP' : 'LIMITER'; return true; }
      if (sub === 'dyn/det')         { c.comp.det = (val | 0) === 1 ? 'RMS' : 'PEAK'; return true; }
      if (sub === 'dyn/env')         { c.comp.env = (val | 0) === 1 ? 'LOG' : 'LIN'; return true; }
      if (sub === 'dyn/filter/on')   { c.comp.scOn = val ? 1 : 0; return true; }
      if (sub === 'dyn/filter/type') { c.comp.scType = SC_FLT_REV[val | 0] || 'HPF'; return true; }
      if (sub === 'dyn/filter/f')    { c.comp.scFreq = conv.floatToFreq(val); return true; }
      if (sub === 'dyn/keysrc')      { c.comp.key = KEY_SRC_REV[val | 0] || 'SELF'; return true; }
      if (sub === 'dyn/auto')        { c.comp.auto = !!val; return true; }

      // Bus 1-6 & FX 1-4 Sends (/ch/XX/mix/01..10/level|on|tap|pan|grpon)
      const sm = sub.match(/^mix\/(\d{2})\/(level|on|tap|pan|grpon)$/);
      if (sm) {
        const sNum = +sm[1];
        if (sm[2] === 'pan' && (sNum === 1 || sNum === 3 || sNum === 5)) {
          const pIdx = Math.floor((sNum - 1) / 2);
          if (!Array.isArray(c.sends.busPan)) c.sends.busPan = [0, 0, 0];
          c.sends.busPan[pIdx] = conv.floatToPan(val);
          return true;
        }
        if (sNum >= 1 && sNum <= 6) {
          const sd = c.sends.bus[sNum - 1];
          if (sm[2] === 'level') sd.db = conv.floatToFaderDb(val);
          else if (sm[2] === 'on') sd.on = !!val;
          else if (sm[2] === 'tap') sd.tap = BUS_TAP_REV[val | 0] || 'PRE-FD';
          return true;
        }
        if (sNum >= 7 && sNum <= 10) {
          const sd = c.sends.fx[sNum - 7];
          if (sm[2] === 'level') sd.db = conv.floatToFaderDb(val);
          else if (sm[2] === 'on') sd.on = !!val;
          else if (sm[2] === 'tap') sd.tap = BUS_TAP_REV[Math.min(4, val | 0)] || 'POST-FD';
          return true;
        }
      }

      // Automix
      if (sub === 'automix/group')  { c.amix = val === 1 ? 'X' : (val === 2 ? 'Y' : ''); return true; }
      if (sub === 'automix/weight') { c.amixW = conv.floatToAmixWeight(val); return true; }
    }

    return false;
  }
};

NG.Drivers.register('xr18', xr18Driver);
// Geriye dönük uyumluluk
NG.xr18 = conv;
})();
