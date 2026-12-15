/* =========================================================
   NEXTGEN MIX · modules/state.js
   Ortak Durum (State), Kanal/Bus/FX Verileri ve Yardımcılar
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};

NG.$ = (s, r = document) => r.querySelector(s);
NG.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
NG.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
NG.NS = 'http://www.w3.org/2000/svg';

NG.COLORS = ['#2ee673', '#ff3b47', '#ff9f1c', '#ffe14d', '#1ec8ff', '#c97aff', '#eef4fa', '#5b6e82'];
NG.BC = ['#ff9f1c', '#2ee673', '#1ec8ff', '#c97aff'];
NG.INSERT_FX = ['SMR Reverb', 'Stereo Tap Delay', 'Symphonic Chorus', 'ADT Doubler'];
NG.BUS_NAMES = ['MON SOLİST', 'MON GİTAR', 'MON PİYANO', 'MON DAVUL', 'CANLI YAYIN', 'SUB / FOAYE'];
NG.FX_NAMES = [['easyVERB', 'VOCAL HALL'], ['echoVERB', 'WARM PLATE'], ['beatDELAY', 'STEREO 1/8D'], ['Double', 'INSERTED MODE']];
NG.TAPS = ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD', 'SUBGRP'];
NG.FX_TAPS = ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD'];
NG.OUT_TAPS = ['IN/LC', 'PRE-EQ', 'POST-EQ', 'PRE-FD', 'POST-FD', 'POST-FD+M'];

NG.QU24_BUS_CODES = [
  'MIX 1', 'MIX 2', 'MIX 3', 'MIX 4',
  'MIX 5-6', 'MIX 7-8', 'MIX 9-10',
  'GRP 1-2', 'GRP 3-4',
  'MTX 1-2', 'MTX 3-4'
];

NG.getMixerCaps = function() {
  const id = (NG.S && (NG.S.mixer === 'x32' || NG.S.mixer === 'qu24')) ? NG.S.mixer : 'xr18';
  if (id === 'x32') {
    return { id: 'x32', monoCh: 32, auxCh: 8, totalCh: 40, buses: 16, fxSlots: 8, dcas: 8, mgs: 6, hasHwDca: true };
  }
  if (id === 'qu24') {
    return { id: 'qu24', monoCh: 24, auxCh: 3, totalCh: 27, buses: 11, fxSlots: 4, dcas: 4, mgs: 4, hasHwDca: true };
  }
  return { id: 'xr18', monoCh: 16, auxCh: 1, totalCh: 17, buses: 6, fxSlots: 4, dcas: 4, mgs: 4, hasHwDca: false };
};

NG.QU24_GEQ_FREQS = [
  '31.5', '40', '50', '63', '80', '100', '125', '160', '200', '250', '315', '400', '500', '630',
  '800', '1k', '1.25k', '1.6k', '2k', '2.5k', '3.15k', '4k', '5k', '6.3k', '8k', '10k', '12.5k', '16k'
];
NG.XR_GEQ31_FREQS = [
  '20', '25', '31.5', '40', '50', '63', '80', '100', '125', '160', '200', '250', '315', '400', '500',
  '630', '800', '1k', '1.25k', '1.6k', '2k', '2.5k', '3.15k', '4k', '5k', '6.3k', '8k', '10k', '12.5k', '16k', '20k'
];
NG.ensureGeq31 = function(obj) {
  if (!obj) return null;
  if (!Array.isArray(obj.geq31) || obj.geq31.length !== 31) obj.geq31 = Array(31).fill(0);
  if (obj.eq && typeof obj.eq.mode !== 'number') obj.eq.mode = 0; // 0=PEQ, 1=GEQ, 2=TEQ
  return obj.geq31;
};
NG.ensureGeq28 = function(obj) {
  if (!obj) return null;
  if (!obj.geq28 || !Array.isArray(obj.geq28.bands) || obj.geq28.bands.length !== 28) {
    obj.geq28 = { on: true, rta: true, bands: Array(28).fill(0) };
  }
  return obj.geq28;
};

NG.getBusCode = function(idx) {
  if (NG.S && NG.S.mixer === 'qu24') {
    return NG.QU24_BUS_CODES[idx] || ('MIX ' + (idx + 1));
  }
  return 'BUS ' + (idx + 1);
};

NG.getDefaultName = function(kind, idx) {
  if (kind === 'ch') return NG.chCode(idx);
  if (kind === 'bus') return NG.getBusCode(idx);
  if (kind === 'fxsend') return 'FX' + (idx + 1) + ' SEND';
  if (kind === 'fx' || kind === 'fxrtn') return 'FX' + (idx + 1) + ' RET';
  if (kind === 'main') return 'LR';
  if (kind === 'dca') return 'DCA ' + (idx + 1);
  if (kind === 'mg') return 'MUTE GRP ' + (idx + 1);
  return '';
};

NG.mkEq4 = function() {
  return {
    on: true,
    bands: [
      { n: '1·LF', on: true, f: 80,    g: 0, q: 1.2, shape: 'lshelf' },
      { n: '2·LM', on: true, f: 320,   g: 0, q: 1.6, shape: 'bell' },
      { n: '3·HM', on: true, f: 2200,  g: 0, q: 1.6, shape: 'bell' },
      { n: '4·HF', on: true, f: 10000, g: 0, q: 1.1, shape: 'hshelf' }
    ]
  };
};

NG.mkEq6 = function() {
  return {
    on: true,
    bands: [
      { n: '1·LF', on: true, f: 65, g: 0, q: 1.4, shape: 'lshelf' },
      { n: '2·LM', on: true, f: 200, g: 0, q: 1.8, shape: 'bell' },
      { n: '3·ML', on: true, f: 630, g: 0, q: 1.8, shape: 'bell' },
      { n: '4·MH', on: true, f: 1800, g: 0, q: 1.8, shape: 'bell' },
      { n: '5·HM', on: true, f: 5000, g: 0, q: 1.8, shape: 'bell' },
      { n: '6·HF', on: true, f: 12000, g: 0, q: 1.2, shape: 'hshelf' }
    ]
  };
};

NG.mkDucker = function() {
  return { on: false, gang: false, trigger: 'CH01', thr: -30, depth: 18, att: 'FAST', hold: 'MED', rel: 'MED' };
};

NG.mkBus = function(i) {
  const b = {
    kind: 'bus', idx: i,
    name: NG.BUS_NAMES[i] || ('BUS ' + (i + 1)), icon: '', color: '#ff9f1c',
    pan: 0, link: false, lrAssign: true, insOn: false, insSlot: -1,
    lc: false, lcFreq: 80, gain: 0, trim: 0, v48: false, phase: false, dlyOn: false, dlyMs: 0, src: 'BUS',
    quPrePost: 'PRE', quSendTap: 'POST-EQ', quGrpMode: 'SUBGROUP',
    quMtxSrc: { lr: true, grp12: false, grp34: false, mix1: false, mix2: false, mix3: false, mix4: false, mix56: false, mix78: false, mix910: false },
    mg: [0, 0, 0, 0], dca: [0, 0, 0, 0], amix: '', amixW: 0,
    eq: NG.mkEq6(),
    gate: { on: false, mode: 'GATE', thr: -42, range: 24, att: 10, hold: 140, rel: 420, keyOn: false, keyFreq: 180, fltType: 'HPF', keySrc: 'SELF' },
    comp: { on: false, thr: -16, ratio: 3, makeup: 0, att: 20, rel: 180, hold: 50, mix: 100, knee: 'HARD', mode: 'COMP', quType: 'PEAK',
            scOn: 0, scType: 'HPF', scFreq: 180, det: 'RMS', env: 'LIN', type: 'DLV-DYN', key: 'SELF' },
    ducker: NG.mkDucker(),
    sends: { bus: [], fx: [], busPan: [0, 0, 0] },
    _in: -34, _open: 1, _gr: 0, _duckGr: 0, _lv: 0
  };
  for (let k = 0; k < 4; k++) b.sends.fx.push({ on: false, db: -100, tap: 'POST-FD' });
  return b;
};

NG.mkFxRet = function(i) {
  const r = {
    kind: 'fx', idx: i,
    name: 'FX' + (i + 1) + ' RET', icon: '', color: '#c97aff',
    pan: 0, link: false, lrAssign: true, insOn: false, insSlot: -1,
    lc: false, lcFreq: 80, gain: 0, trim: 0, v48: false, phase: false, dlyOn: false, dlyMs: 0, src: 'FX',
    mg: [0, 0, 0, 0], dca: [0, 0, 0, 0], amix: '', amixW: 0,
    eq: {
      on: true,
      bands: [
        { n: '1·LF', on: true, f: 120, g: -2.0, q: 1.2, shape: 'lshelf' },
        { n: '2·LM', on: true, f: 500, g: 0, q: 1.8, shape: 'bell' },
        { n: '3·HM', on: true, f: 2800, g: 0, q: 1.8, shape: 'bell' },
        { n: '4·HF', on: true, f: 9000, g: 0, q: 1.0, shape: 'hshelf' }
      ]
    },
    gate: { on: false, mode: 'GATE', thr: -42, range: 24, att: 10, hold: 140, rel: 420, keyOn: false, keyFreq: 180, fltType: 'HPF', keySrc: 'SELF' },
    comp: { on: false, thr: -18, ratio: 3, makeup: 0, att: 30, rel: 160, hold: 50, mix: 100, knee: 'HARD', mode: 'COMP',
            scOn: 0, scType: 'HPF', scFreq: 200, det: 'RMS', env: 'LIN', type: 'DLV-DYN', key: 'SELF' },
    sends: { bus: [], fx: [], busPan: [0, 0, 0] },
    _in: -40, _open: 1, _gr: 0, _lv: 0
  };
  for (let k = 0; k < 6; k++) r.sends.bus.push({ on: false, db: -100, tap: 'POST-FD' });
  return r;
};

NG.mkFxSend = function(i) {
  return {
    kind: 'fxsend', idx: i,
    name: 'FX' + (i + 1) + ' SEND', icon: '', color: '#c97aff',
    pan: 0, link: false, lrAssign: false, insOn: false, insSlot: -1,
    lc: false, lcFreq: 80, gain: 0, trim: 0, v48: false, phase: false, dlyOn: false, dlyMs: 0, src: 'FX',
    mg: [0, 0, 0, 0], dca: [0, 0, 0, 0], amix: '', amixW: 0,
    eq: { on: false, bands: [] },
    gate: { on: false, mode: 'GATE', thr: -42, range: 24, att: 10, hold: 140, rel: 420, keyOn: false, keyFreq: 180, fltType: 'HPF', keySrc: 'SELF' },
    comp: { on: false, thr: -18, ratio: 3, makeup: 0, att: 30, rel: 160, hold: 50, mix: 100, knee: 'HARD', mode: 'COMP',
            scOn: 0, scType: 'HPF', scFreq: 200, det: 'RMS', env: 'LIN', type: 'DLV-DYN', key: 'SELF' },
    sends: { bus: [], fx: [], busPan: [0, 0, 0] },
    _in: -38, _open: 1, _gr: 0, _lv: 0
  };
};

NG.mkMainLr = function() {
  return {
    kind: 'main', idx: 0,
    name: 'LR', icon: '', color: '#1ec8ff',
    pan: 0, link: true, lrAssign: true, insOn: false, insSlot: -1,
    lc: false, lcFreq: 40, gain: 0, trim: 0, v48: false, phase: false, dlyOn: false, dlyMs: 0, src: 'MAIN',
    mg: [0, 0, 0, 0], dca: [0, 0, 0, 0], amix: '', amixW: 0,
    eq: NG.mkEq6(),
    gate: { on: false, mode: 'GATE', thr: -42, range: 24, att: 10, hold: 140, rel: 420, keyOn: false, keyFreq: 180, fltType: 'HPF', keySrc: 'SELF' },
    comp: { on: true, thr: -12, ratio: 2.5, makeup: 0, att: 25, rel: 220, hold: 20, mix: 100, knee: 'SOFT', mode: 'COMP', quType: 'RMS',
            scOn: 0, scType: 'HPF', scFreq: 120, det: 'RMS', env: 'LIN', type: 'DLV-DYN', key: 'SELF' },
    ducker: NG.mkDucker(),
    sends: { bus: [], fx: [], busPan: [0, 0, 0] },
    _in: -20, _open: 1, _gr: 0, _duckGr: 0, _lv: 0
  };
};

NG.mkCh = function(i, o = {}) {
  const caps = NG.getMixerCaps();
  const monoN = caps.monoCh;
  const busN = caps.buses;
  const dcaN = caps.dcas;
  const mgN = caps.mgs;
  const isAux = i >= monoN;
  const auxName = monoN === 16 ? 'AUX IN' : ('AUX ' + (i - monoN + 1));
  const ch = {
    kind: 'ch', idx: i,
    name: isAux ? auxName : ('CH' + (i + 1)), icon: '', color: null, db: 0, mute: false, pafl: false, lrAssign: true,
    mg: Array(mgN).fill(0), dca: Array(dcaN).fill(0), pan: 0, gain: 22 + (i % 5) * 2, trim: 0,
    v48: false, pad: false, phase: false, lc: !isAux, lcFreq: 100, src: 'LOCAL XLR', x32Src: i < 32 ? (i + 1) : (33 + (i - 32)), link: false,
    dirOut: 0, dirOutSrc: 'POST-EQ',
    auxIn: isAux, usbStereo: isAux && monoN === 16,
    dlyOn: false, dlyMs: 14.5, insOn: false, insSlot: -1, amix: '', amixW: 0,
    gate: { on: false, mode: 'GATE', thr: -42, range: 24, att: 10, hold: 140, rel: 420, keyOn: true, keyFreq: 180, fltType: 'HPF', keySrc: 'SELF' },
    comp: { on: false, thr: -18, ratio: 3, makeup: 3.6, att: 30, rel: 160, hold: 181, mix: 100, knee: 'HARD', mode: 'COMP', quType: 'PEAK',
            scOn: 1, scType: 'HPF', scFreq: 447, det: 'RMS', env: 'LIN', type: 'DLV-DYN', key: 'SELF' },
    ducker: NG.mkDucker(),
    eq: { on: true, bands: [
      { n: '1·LF', on: true, f: 110, g: -3.5, q: 1.2 }, { n: '2·LM', on: true, f: 420, g: -5.2, q: 3.4 },
      { n: '3·HM', on: true, f: 3200, g: 4.2, q: 2.1 }, { n: '4·HF', on: true, f: 9500, g: 3.0, q: 0.9 }] },
    sends: { bus: [], fx: [], busPan: Array(Math.ceil(busN / 2)).fill(0) },
    _in: -40, _open: 1, _gr: 0, _duckGr: 0, _lv: 0,
  };
  for (let k = 0; k < busN; k++) {
    const defOn = k < 6 ? [0, 1, 2, 4, 5].includes(k) : false;
    const defDb = k < 6 ? [-2.5, -8, -5.5, -100, 0, -3.5][k] : -100;
    const defTap = k < 6 ? ['PRE-EQ', 'PRE-EQ', 'PRE-FD', 'PRE-EQ', 'POST-FD', 'SUBGRP'][k] : 'PRE-FD';
    ch.sends.bus.push({ on: defOn, db: defDb, tap: defTap });
  }
  for (let k = 0; k < 4; k++) ch.sends.fx.push({ on: k < 3, db: [-6, -12, -15.5, -100][k], tap: 'POST-FD' });
  return Object.assign(ch, o);
};

NG.S = {
  scale: 1, sel: 0, selTarget: { kind: 'ch', idx: 0 }, bank: 0, view: 'mixer', page: { preamp: 0, comp: 0 }, screen: 'processing',
  layer: 'inputs', // 'inputs' | 'mix' | 'fx' | 'mg' | 'dca' | 'c1' | 'c2' | 'c3'
  buses: Array.from({ length: 6 }, (_, i) => NG.mkBus(i)),
  fxRets: Array.from({ length: 4 }, (_, i) => NG.mkFxRet(i)),
  fxSends: Array.from({ length: 4 }, (_, i) => NG.mkFxSend(i)),
  mainLr: NG.mkMainLr(),
  custom: {
    c1: ['ch:0', 'ch:1', 'ch:2', 'blank', 'ch:3', 'ch:4', 'ch:5', 'blank', 'bus:0', 'fx:0', 'main'],
    c2: ['ch:8', 'ch:9', 'ch:10', 'ch:11', 'blank', 'ch:16', 'main'],
    c3: ['ch:0', 'ch:3', 'ch:5', 'blank', 'ch:6', 'ch:7', 'ch:16', 'bus:4', 'main']
  },
  outTaps: ['POST-FD', 'POST-FD', 'POST-FD', 'POST-FD', 'POST-FD', 'POST-FD'],
  rt: { tab: 'io', layer: 'c1', filter: 'all' },
  x32Io: {
    sub: 'inputs', // 'inputs' | 'aes50' | 'card' | 'p16'
    cardType: 'X-USB', // 'X-USB' | 'X-DANTE' | 'X-LIVE' | 'X-MADI'
    clockSource: 0, // 0=INT, 1=AES50 A, 2=AES50 B, 3=CARD / DANTE
    inBlocks: [0, 1, 2, 3], // 0..3 Local 1-32, 4..9 AES50 A 1-48, 10..15 AES50 B 1-48, 16..19 Card/Dante 1-32
    aes50A: [0, 1, 2, 3, 4, 5],
    aes50B: [0, 1, 2, 3, 4, 5],
    cardOut: [0, 1, 2, 3],
    p16: Array.from({ length: 16 }, (_, i) => ({
      src: i < 12 ? (27 + i) : (1 + (i - 12)), // X32 P16: Direct Out CH01..12, Bus 1..4
      tap: 3 // PRE-FD
    }))
  },
  fxSel: 0,
  fxRack: [
    { id: 0, code: 'FX 1', xrTypeId: 0,  name: 'HALL REVERB',  sub: 'VOCAL HALL',   color: '#c97aff', kind: 'reverb', dual: false, active: true,  mute: false, main: 2.4, p1: 28, p2: 6800, p3: 85, damp: 45, lc: 140, width: 100, mode: 'SEND',   preset: 'VOCAL HALL',  insertA: '',      insertB: '' },
    { id: 1, code: 'FX 2', xrTypeId: 2,  name: 'RICH PLATE',   sub: 'WARM PLATE',   color: '#1ec8ff', kind: 'reverb', dual: false, active: true,  mute: false, main: 1.6, p1: 14, p2: 8200, p3: 75, damp: 30, lc: 180, width: 92,  mode: 'SEND',   preset: 'WARM PLATE',  insertA: '',      insertB: '' },
    { id: 2, code: 'FX 3', xrTypeId: 10, name: 'STEREO DELAY', sub: '1/8 DOTTED',   color: '#2ee673', kind: 'delay',  dual: false, active: true,  mute: false, main: 375, p1: 36, p2: 4500, p3: 70, damp: 50, lc: 220, width: 100, mode: 'SEND',   preset: '1/8 DOTTED',  insertA: '',      insertB: '' },
    { id: 3, code: 'FX 4', xrTypeId: 32, name: 'DUAL GEQ 31',  sub: '31-BAND A/B',  color: '#ff9f1c', kind: 'geq',    dual: true,  active: true,  mute: false, main: 0,   p1: 0,  p2: 12000,p3: 100,damp: 0,  lc: 20,  width: 100, mode: 'INSERT', preset: 'MONITOR CUT', insertA: 'bus:0', insertB: 'bus:1', geqSide: 'A', geqLink: false, geqRta: true }
  ],
  clip: null, mixer: 'xr18', safeMute: false,
  automix: {
    xOn: true, yOn: true, on: true, bank: 0,
    pro: {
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
    }
  },
  ch: [
    NG.mkCh(0, { name: 'KÜRSÜ 1', icon: '🎤', color: '#1ec8ff', db: 0, mg: [1, 0, 0, 0], v48: true, gain: 24, amix: 'X', amixW: 2, gate: { on: true, mode: 'GATE', thr: -42, range: 24, att: 10, hold: 140, rel: 420, keyOn: true, keyFreq: 180, fltType: 'HPF', keySrc: 'SELF' }, comp: { on: true, thr: -18, ratio: 3, makeup: 3.6, att: 30, rel: 160, hold: 181, mix: 100, knee: 'HARD', mode: 'COMP', scOn: 1, scType: 'HPF', scFreq: 447, det: 'RMS', env: 'LIN', type: 'DLV-DYN', key: 'SELF' }, dca: [1, 0, 0, 0] }),
    NG.mkCh(1, { name: 'TELSİZ 1', icon: '🎤', color: '#2ee673', db: -2.5, gain: 26, amix: 'X', amixW: 0 }),
    NG.mkCh(2, { name: 'TELSİZ 2', icon: '🎤', color: '#2ee673', db: -8, mute: true, mg: [1, 0, 0, 0], gain: 26, amix: 'X', amixW: 0 }),
    NG.mkCh(3, { name: 'BAĞLAMA', icon: '🎸', color: '#ff9f1c', db: -1.2, gain: 30, gate: { on: true, mode: 'GATE', thr: -45, range: 20, att: 10, hold: 140, rel: 420, keyOn: true, keyFreq: 180, fltType: 'HPF', keySrc: 'SELF' }, comp: { on: true, thr: -20, ratio: 3, makeup: 3.6, att: 30, rel: 160, hold: 181, mix: 100, knee: 'HARD', mode: 'COMP', scOn: 1, scType: 'HPF', scFreq: 447, det: 'RMS', env: 'LIN', type: 'DLV-DYN', key: 'SELF' } }),
    NG.mkCh(4, { name: 'GİTAR', icon: '🎸', color: '#ff9f1c', db: -4.5, gain: 30 }),
    NG.mkCh(5, { name: 'PİYANO', icon: '🎹', color: '#c97aff', db: -3, gain: 18 }),
    NG.mkCh(6, { name: 'PC L', icon: '💻', color: '#1ec8ff', db: -6, gain: 6 }),
    NG.mkCh(7, { name: 'PC R', icon: '💻', color: '#1ec8ff', db: -6, gain: 6 }),
    NG.mkCh(8, { name: 'VOKAL 2', icon: '🎤', color: '#2ee673', db: -2.0, gain: 25 }),
    NG.mkCh(9, { name: 'KEMAN', icon: '🎻', color: '#ff9f1c', db: -3.5, gain: 22 }),
    NG.mkCh(10, { name: 'BAS', icon: '🎸', color: '#1ec8ff', db: -1.5, gain: 20 }),
    NG.mkCh(11, { name: 'CAJON', icon: '🥁', color: '#ffe14d', db: -4.0, gain: 24 }),
    ...Array.from({ length: 4 }, (_, k) => NG.mkCh(12 + k)),
    NG.mkCh(16, { name: 'AUX IN', icon: '🔌', color: '#c97aff', auxIn: true, usbStereo: true }),
  ],
  qu24: {
    midiCh: 0,
    ioSub: 'inputs',
    ioView: 'matrix',     // 'matrix' (noktalı I/O varsayılan) | 'list'
    globalSrc: 'local',
    usbGlobal: 'qudrive', // 'qudrive' (ön panel USB disk) | 'usbb' (arka port PC/DAW)
    chSrc: Array(27).fill('local'),
    dsnakeIn: Array.from({ length: 24 }, (_, i) => i + 1), // CH1..24 -> Stagebox dSNAKE IN 1..24 (serbest X-matris)
    dsnakeOut: [
      'MIX 1', 'MIX 2', 'MIX 3', 'MIX 4',
      'MIX 5-6 L', 'MIX 5-6 R', 'MIX 7-8 L', 'MIX 7-8 R',
      'MTX 1-2 L', 'MTX 1-2 R', 'MAIN L', 'MAIN R'
    ],
    altOutSrc: 'LR POST',
    aesOutSrc: 'LR POST',
    quDrive: {
      mode: 'multitrack',
      state: 'stopped',
      trackName: 'QU-MTK-001 (18-CH · 48kHz)',
      elapsedSec: 0
    }
  }
};

// Kayıtlı Custom Layer'ları yükle / sakla (eski ch:17 referanslarını otomatik temizle)
(function loadSavedCustomLayers() {
  try {
    const raw = localStorage.getItem('ngmix_custom_layers_v1');
    if (!raw) return;
    const saved = JSON.parse(raw);
    ['c1', 'c2', 'c3'].forEach(k => {
      if (Array.isArray(saved[k])) {
        NG.S.custom[k] = saved[k].filter(id => id !== 'ch:17');
      }
    });
  } catch (_) {}
})();

NG.saveCustomLayers = function() {
  try {
    localStorage.setItem('ngmix_custom_layers_v1', JSON.stringify(NG.S.custom));
  } catch (_) {}
};

// Kayıtlı PRO AMM tercihlerini ve 3 hızlı profili yükle / sakla (chairmanOn açılışta her zaman güvenli false başlar)
(function loadSavedAutomixPro() {
  try {
    const raw = localStorage.getItem('ngmix_amix_pro_v1');
    if (!raw) return;
    const saved = JSON.parse(raw);
    const pro = NG.S.automix && NG.S.automix.pro;
    if (!pro || !saved || typeof saved !== 'object') return;
    if (typeof saved.followFader === 'boolean') pro.followFader = saved.followFader;
    if (typeof saved.followThr === 'number' && [-20, -30, -40].includes(saved.followThr)) pro.followThr = saved.followThr;
    if (typeof saved.muteAutoOut === 'boolean') pro.muteAutoOut = saved.muteAutoOut;
    if (Array.isArray(saved.chairmanChs)) {
      pro.chairmanChs = saved.chairmanChs.filter(n => Number.isInteger(n) && n >= 0 && n < 16).slice(0, 2);
      if (!pro.chairmanChs.length) pro.chairmanChs = [0];
    }
    if (saved.chairmanDropDb === -6 || saved.chairmanDropDb === -12) pro.chairmanDropDb = saved.chairmanDropDb;
    if (Array.isArray(saved.profiles) && saved.profiles.length === 3) {
      const defNames = ['KÜRSÜ', 'PANEL', 'SORU-CEVAP'];
      pro.profiles = saved.profiles.map((p, i) => ({
        name: (p && typeof p.name === 'string' && p.name.trim()) ? p.name.trim() : defNames[i],
        data: (p && p.data && Array.isArray(p.data.channels)) ? p.data : null
      }));
    }
    pro.chairmanOn = false;
    pro.savedWeights = null;
  } catch (_) {}
})();

NG.saveAutomixPro = function() {
  try {
    const pro = NG.S.automix && NG.S.automix.pro;
    if (!pro) return;
    const payload = {
      followFader: !!pro.followFader,
      followThr: pro.followThr,
      muteAutoOut: !!pro.muteAutoOut,
      chairmanChs: Array.isArray(pro.chairmanChs) ? pro.chairmanChs.slice(0, 2) : [0],
      chairmanDropDb: pro.chairmanDropDb === -12 ? -12 : -6,
      profiles: Array.isArray(pro.profiles) ? pro.profiles : []
    };
    localStorage.setItem('ngmix_amix_pro_v1', JSON.stringify(payload));
  } catch (_) {}
};

NG.G = {
  rta: true, safe: false, scListen: false, sendsFdr: false,
  mTarget: 'main',
  lastSendTarget: 'bus0',
  mdb: 0, mmute: false, mpafl: false,
  fxDb: [-100, -100, -100, -100], fxMute: [true, true, true, true], fxPafl: [false, false, false, false],
  fxSendDb: [0, 0, 0, 0], fxSendMute: [false, false, false, false], fxSendPafl: [false, false, false, false],
  busDb: [0, -2, -3, -4, 0, -2], busMute: [false, false, false, false, false, false], busPafl: [false, false, false, false, false, false],
  busLink: [false, false, false],
  dcaDb: [0, 0, 0, 0], dcaMute: [false, false, false, false], dcaNames: ['VOKAL DCA', 'MÜZİK DCA', 'EFEKT DCA', 'KONUŞMA DCA'],
  dcaSpill: -1,
  mgMute: [false, false, false, false], mgNames: ['MUTE GRP 1', 'MUTE GRP 2', 'MUTE GRP 3', 'MUTE GRP 4']
};

NG.cur = () => {
  const t = NG.S.selTarget || { kind: 'ch', idx: NG.S.sel };
  if (t.kind === 'bus') return NG.S.buses[t.idx] || NG.S.buses[0];
  if (t.kind === 'fx') return NG.S.fxRets[t.idx] || NG.S.fxRets[0];
  if (t.kind === 'fxsend') return NG.S.fxSends[t.idx] || NG.S.fxSends[0];
  if (t.kind === 'main') return NG.S.mainLr;
  return NG.S.ch[NG.S.sel] || NG.S.ch[0];
};
NG.chCode = i => {
  const caps = NG.getMixerCaps();
  if (i >= caps.monoCh) {
    if (caps.id === 'qu24') return 'ST' + (i - caps.monoCh + 1);
    return caps.monoCh === 16 ? 'AUX IN' : ('AUX ' + (i - caps.monoCh + 1));
  }
  return 'CH' + (i + 1);
};
NG.getTargetCode = function(t) {
  const tgt = t || NG.S.selTarget || { kind: 'ch', idx: NG.S.sel };
  if (tgt.kind === 'bus') return NG.getBusCode(tgt.idx);
  if (tgt.kind === 'fx') return 'FX' + (tgt.idx + 1) + ' RET';
  if (tgt.kind === 'fxsend') return 'FX' + (tgt.idx + 1) + ' SEND';
  if (tgt.kind === 'main') return 'LR';
  return NG.chCode(tgt.idx);
};
NG.getTargetCaps = function(t) {
  const tgt = t || NG.S.selTarget || { kind: 'ch', idx: NG.S.sel };
  const mCaps = NG.getMixerCaps();
  const isQu24 = mCaps.id === 'qu24';
  const isX32 = mCaps.id === 'x32';
  if (tgt.kind === 'bus') {
    const idx = tgt.idx || 0;
    // LR Assign: XR18 BUS 1-6 yok; X32 BUS (Subgroup) var; Qu-24 sadece GRP 1-2/3-4 (idx 7..8) var
    const hasLrAssign = isX32 || (isQu24 && (idx === 7 || idx === 8));
    // Bus Stereo Link: XR18/X32 tum ciftler; Qu-24 sadece mono MIX 1-4 (idx 0..3)
    const hasBusLink = !isQu24 || idx < 4;
    // Qu-24 Ducker: girişler + GRP 1-2 / GRP 3-4'te ayrı dinamik blok
    const hasDucker = isQu24 && (idx === 7 || idx === 8);
    return {
      overview: false, preamp: true, peq: true, eqBands: isQu24 ? 4 : 6,
      gate: false, comp: true, ducker: hasDucker, sends: false, sendsBus: false, sendsFx: false,
      automix: false, insert: true, isOutput: true, hasLrAssign, hasBusLink
    };
  }
  if (tgt.kind === 'main') {
    return {
      overview: false, preamp: true, peq: true, eqBands: isQu24 ? 4 : 6,
      gate: false, comp: true, ducker: false, sends: false, sendsBus: false, sendsFx: false,
      automix: false, insert: true, isOutput: true, hasLrAssign: false, hasBusLink: false
    };
  }
  if (tgt.kind === 'fx') {
    return {
      overview: false, preamp: true, peq: true, eqBands: 4,
      gate: false, comp: false, ducker: false, sends: true, sendsBus: true, sendsFx: false,
      automix: false, insert: false, isOutput: true, hasLrAssign: true, hasBusLink: false
    };
  }
  if (tgt.idx >= mCaps.monoCh) {
    // XR18 AUX IN & X32 AUX 1-8: Gate/Comp yok; Qu-24 ST1-ST3: gercek donanimda Gate, Comp & Ducker var
    return {
      overview: true, preamp: true, peq: true, eqBands: 4,
      gate: isQu24, comp: isQu24, ducker: isQu24, sends: true, sendsBus: true, sendsFx: true,
      automix: false, insert: false, isOutput: false, hasLrAssign: true, hasBusLink: false
    };
  }
  return {
    overview: true, preamp: true, peq: true, eqBands: 4,
    gate: true, comp: true, ducker: isQu24, sends: true, sendsBus: true, sendsFx: true,
    automix: true, insert: true, isOutput: false, hasLrAssign: true, hasBusLink: false
  };
};

NG.getFxSendNum = function(fxIdx0) {
  const m = NG.S && NG.S.mixer;
  if (m === 'x32') return 101 + fxIdx0;
  if (m === 'qu24') return 12 + fxIdx0;
  return 7 + fxIdx0;
};

NG.isSofTarget = function(mt) {
  return /^(bus|fx)\d+$/.test(mt || '');
};

NG.getLinkedChannelPartner = function(chIdx) {
  const caps = NG.getMixerCaps();
  if (typeof chIdx !== 'number' || chIdx < 0 || chIdx >= caps.monoCh) return -1;
  const c = NG.S && NG.S.ch && NG.S.ch[chIdx];
  if (!c || !c.link) return -1;
  const partnerIdx = (chIdx % 2 === 0) ? (chIdx + 1) : (chIdx - 1);
  return (partnerIdx >= 0 && partnerIdx < caps.monoCh && NG.S.ch[partnerIdx]) ? partnerIdx : -1;
};

NG.getLinkedBusPartner = function(busIdx) {
  const caps = NG.getMixerCaps();
  if (typeof busIdx !== 'number' || busIdx < 0 || busIdx >= caps.buses) return -1;
  if (NG.S && NG.S.mixer === 'qu24' && busIdx >= 4) return -1;
  const pairIdx = Math.floor(busIdx / 2);
  if (!NG.G || !Array.isArray(NG.G.busLink) || !NG.G.busLink[pairIdx]) return -1;
  const partnerIdx = (busIdx % 2 === 0) ? (busIdx + 1) : (busIdx - 1);
  return (partnerIdx >= 0 && partnerIdx < caps.buses) ? partnerIdx : -1;
};

NG.getFaderMeta = function(id) {
  const bridge = NG.MixerBridge;
  if (id === 'blank') {
    return {
      id: 'blank', kind: 'blank', code: 'BLANK', name: 'BOŞLUK', icon: '', color: '#3b526b',
      getDb: () => -100, setDb: () => {}, getMute: () => false, toggleMute: () => {},
      getPafl: () => false, togglePafl: () => {}
    };
  }
  if (id === 'main') {
    const mlr = NG.S.mainLr;
    return {
      id: 'main', kind: 'main', code: 'LR', name: (mlr && mlr.name) ? mlr.name : 'LR', icon: (mlr && mlr.icon) || '👑', color: (mlr && mlr.color) || '#1ec8ff',
      getDb: () => NG.G.mdb,
      setDb: v => {
        NG.G.mdb = v;
        if (bridge) bridge.setStripFader('main', 0, v);
      },
      getMute: () => NG.G.mmute,
      toggleMute: () => {
        NG.G.mmute = !NG.G.mmute;
        if (bridge) bridge.setStripMute('main', 0, NG.G.mmute);
      },
      getPafl: () => NG.G.mpafl,
      togglePafl: () => {
        NG.G.mpafl = !NG.G.mpafl;
        if (bridge && bridge.setSolo) bridge.setSolo('main', 0, NG.G.mpafl);
      }
    };
  }
  const [type, idxStr] = id.split(':');
  const idx = +idxStr;
  if (type === 'ch') {
    const c = NG.S.ch[idx];
    const isSendsMode = () => NG.isSofTarget(NG.G.mTarget);
    const getSendRef = () => {
      if (NG.G.mTarget.startsWith('bus')) {
        const bi = +NG.G.mTarget.slice(3);
        return { ref: c.sends.bus[bi], num: bi + 1, label: 'B' + (bi + 1) };
      }
      const fi = +NG.G.mTarget.slice(2);
      return { ref: c.sends.fx[fi], num: NG.getFxSendNum(fi), label: 'F' + (fi + 1) };
    };
    return {
      id, kind: 'ch', chIdx: idx, code: NG.chCode(idx), name: (c.name && c.name.trim()) ? c.name.trim() : NG.getDefaultName('ch', idx), icon: c.icon,
      color: c.color || (idx >= 16 ? '#c97aff' : '#2ee673'),
      getDb: () => {
        if (!isSendsMode()) return c.db;
        const s = getSendRef();
        return (s.num <= 6 && s.ref.tap === 'SUBGRP') ? 0 : s.ref.db;
      },
      setDb: v => {
        NG.S.sel = idx;
        NG.S.selTarget = { kind: 'ch', idx };
        if (isSendsMode()) {
          const s = getSendRef();
          if (s.num <= 6 && s.ref.tap === 'SUBGRP') return;
          s.ref.db = v;
          const pairBus = NG.G.mTarget.startsWith('bus') ? NG.getLinkedBusPartner(s.num - 1) : -1;
          if (pairBus >= 0 && c.sends.bus[pairBus]) {
            c.sends.bus[pairBus].db = v;
            if (bridge) bridge.setSendLevel(idx, pairBus + 1, v);
          }
          if (bridge) bridge.setSendLevel(idx, s.num, v);
          return;
        }
        const prevDb = c.db;
        c.db = v;
        if (bridge) bridge.setStripFader('ch', idx, v);
        if (typeof NG.onAutomixChannelEvent === 'function') NG.onAutomixChannelEvent('fader', idx);
        const partnerIdx = NG.getLinkedChannelPartner(idx);
        if (partnerIdx >= 0 && NG.S.ch[partnerIdx]) {
          const partner = NG.S.ch[partnerIdx];
          const delta = v - prevDb;
          partner.db = NG.clamp(Math.round((partner.db + delta) * 10) / 10, -100, 10);
          if (bridge) bridge.setStripFader('ch', partnerIdx, partner.db);
          if (typeof NG.onAutomixChannelEvent === 'function') NG.onAutomixChannelEvent('fader', partnerIdx);
        }
      },
      getMute: () => c.mute,
      toggleMute: () => {
        c.mute = !c.mute;
        if (bridge) bridge.setStripMute('ch', idx, c.mute);
        if (typeof NG.onAutomixChannelEvent === 'function') NG.onAutomixChannelEvent('mute', idx);
        const partnerIdx = NG.getLinkedChannelPartner(idx);
        if (partnerIdx >= 0 && NG.S.ch[partnerIdx]) {
          NG.S.ch[partnerIdx].mute = c.mute;
          if (bridge) bridge.setStripMute('ch', partnerIdx, c.mute);
          if (typeof NG.onAutomixChannelEvent === 'function') NG.onAutomixChannelEvent('mute', partnerIdx);
        }
      },
      getPafl: () => c.pafl,
      togglePafl: () => {
        c.pafl = !c.pafl;
        if (bridge && bridge.setSolo) bridge.setSolo('ch', idx, c.pafl);
        const partnerIdx = NG.getLinkedChannelPartner(idx);
        if (partnerIdx >= 0 && NG.S.ch[partnerIdx]) {
          NG.S.ch[partnerIdx].pafl = c.pafl;
          if (bridge && bridge.setSolo) bridge.setSolo('ch', partnerIdx, c.pafl);
        }
      }
    };
  }
  if (type === 'bus') {
    const bo = NG.S.buses && NG.S.buses[idx];
    const bName = (bo && bo.name && bo.name.trim()) ? bo.name.trim() : NG.getDefaultName('bus', idx);
    return {
      id, kind: 'bus', busIdx: idx, code: NG.getBusCode(idx), name: bName, icon: (bo && bo.icon) || '', color: (bo && bo.color) || '#ff9f1c',
      getDb: () => NG.G.busDb[idx],
      setDb: v => {
        const prevDb = NG.G.busDb[idx];
        NG.G.busDb[idx] = v;
        if (bridge) bridge.setStripFader('bus', idx, v);
        const partnerBus = NG.getLinkedBusPartner(idx);
        if (partnerBus >= 0) {
          const delta = v - prevDb;
          NG.G.busDb[partnerBus] = NG.clamp(Math.round((NG.G.busDb[partnerBus] + delta) * 10) / 10, -100, 10);
          if (bridge) bridge.setStripFader('bus', partnerBus, NG.G.busDb[partnerBus]);
        }
      },
      getMute: () => NG.G.busMute[idx],
      toggleMute: () => {
        NG.G.busMute[idx] = !NG.G.busMute[idx];
        if (bridge) bridge.setStripMute('bus', idx, NG.G.busMute[idx]);
        const partnerBus = NG.getLinkedBusPartner(idx);
        if (partnerBus >= 0) {
          NG.G.busMute[partnerBus] = NG.G.busMute[idx];
          if (bridge) bridge.setStripMute('bus', partnerBus, NG.G.busMute[partnerBus]);
        }
      },
      getPafl: () => NG.G.busPafl[idx],
      togglePafl: () => {
        NG.G.busPafl[idx] = !NG.G.busPafl[idx];
        if (bridge && bridge.setSolo) bridge.setSolo('bus', idx, NG.G.busPafl[idx]);
        const partnerBus = NG.getLinkedBusPartner(idx);
        if (partnerBus >= 0) {
          NG.G.busPafl[partnerBus] = NG.G.busPafl[idx];
          if (bridge && bridge.setSolo) bridge.setSolo('bus', partnerBus, NG.G.busPafl[partnerBus]);
        }
      }
    };
  }
  if (type === 'fxsend') {
    const fso = NG.S.fxSends && NG.S.fxSends[idx];
    const fsName = (fso && fso.name && fso.name.trim()) ? fso.name.trim() : NG.getDefaultName('fxsend', idx);
    return {
      id, kind: 'fxsend', fxIdx: idx, code: 'FX' + (idx + 1) + 'S', name: fsName, icon: (fso && fso.icon) || '', color: (fso && fso.color) || '#c97aff',
      getDb: () => NG.G.fxSendDb[idx],
      setDb: v => {
        NG.G.fxSendDb[idx] = v;
        if (bridge) bridge.setStripFader('fxsend', idx, v);
      },
      getMute: () => NG.G.fxSendMute[idx],
      toggleMute: () => {
        NG.G.fxSendMute[idx] = !NG.G.fxSendMute[idx];
        if (bridge) bridge.setStripMute('fxsend', idx, NG.G.fxSendMute[idx]);
      },
      getPafl: () => NG.G.fxSendPafl[idx],
      togglePafl: () => {
        NG.G.fxSendPafl[idx] = !NG.G.fxSendPafl[idx];
        if (bridge && bridge.setSolo) bridge.setSolo('fxsend', idx, NG.G.fxSendPafl[idx]);
      }
    };
  }
  if (type === 'fx') {
    const fro = NG.S.fxRets && NG.S.fxRets[idx];
    const frName = (fro && fro.name && fro.name.trim()) ? fro.name.trim() : NG.getDefaultName('fx', idx);
    const isBusSof = () => !!(NG.G.mTarget && NG.G.mTarget.startsWith('bus'));
    return {
      id, kind: 'fx', fxIdx: idx, code: 'FX' + (idx + 1) + 'R', name: frName, icon: (fro && fro.icon) || '', color: (fro && fro.color) || '#c97aff',
      getDb: () => {
        if (isBusSof() && fro && fro.sends && fro.sends.bus) {
          const bi = +NG.G.mTarget.slice(3);
          return fro.sends.bus[bi] ? fro.sends.bus[bi].db : -100;
        }
        return NG.G.fxDb[idx];
      },
      setDb: v => {
        if (isBusSof() && fro && fro.sends && fro.sends.bus) {
          const bi = +NG.G.mTarget.slice(3);
          if (fro.sends.bus[bi]) {
            fro.sends.bus[bi].db = v;
            fro.sends.bus[bi].on = v > -99;
            if (bridge) {
              bridge.setSendLevel(idx, bi + 1, v, 'fx');
              bridge.setSendOn(idx, bi + 1, v > -99, 'fx');
            }
          }
          return;
        }
        NG.G.fxDb[idx] = v;
        if (bridge) bridge.setStripFader('fx', idx, v);
      },
      getMute: () => {
        if (isBusSof() && fro && fro.sends && fro.sends.bus) {
          const bi = +NG.G.mTarget.slice(3);
          return fro.sends.bus[bi] ? !fro.sends.bus[bi].on : true;
        }
        return NG.G.fxMute[idx];
      },
      toggleMute: () => {
        if (isBusSof() && fro && fro.sends && fro.sends.bus) {
          const bi = +NG.G.mTarget.slice(3);
          if (fro.sends.bus[bi]) {
            fro.sends.bus[bi].on = !fro.sends.bus[bi].on;
            if (bridge) bridge.setSendOn(idx, bi + 1, fro.sends.bus[bi].on, 'fx');
          }
          return;
        }
        NG.G.fxMute[idx] = !NG.G.fxMute[idx];
        if (bridge) bridge.setStripMute('fx', idx, NG.G.fxMute[idx]);
      },
      getPafl: () => NG.G.fxPafl[idx],
      togglePafl: () => {
        NG.G.fxPafl[idx] = !NG.G.fxPafl[idx];
        if (bridge && bridge.setSolo) bridge.setSolo('fx', idx, NG.G.fxPafl[idx]);
      }
    };
  }
  if (type === 'dca') {
    return {
      id, kind: 'dca', dcaIdx: idx, code: 'DCA' + (idx + 1), name: NG.G.dcaNames[idx] || ('DCA ' + (idx + 1)), icon: '🎚', color: '#ff9f1c',
      getDb: () => NG.G.dcaDb[idx],
      setDb: v => {
        const prev = NG.G.dcaDb[idx];
        NG.G.dcaDb[idx] = v;
        if (bridge) bridge.setDcaFader(idx, prev, v);
      },
      getMute: () => NG.G.dcaMute[idx],
      toggleMute: () => {
        NG.G.dcaMute[idx] = !NG.G.dcaMute[idx];
        if (bridge) bridge.setDcaMute(idx, NG.G.dcaMute[idx]);
      },
      getPafl: () => false,
      togglePafl: () => {}
    };
  }
  if (type === 'mg') {
    return {
      id, kind: 'mg', mgIdx: idx, code: 'MG' + (idx + 1), name: NG.G.mgNames[idx] || ('MUTE GRP ' + (idx + 1)), icon: '🔇', color: '#c97aff',
      getDb: () => NG.G.mgMute[idx] ? -100 : 0,
      setDb: () => {},
      getMute: () => NG.G.mgMute[idx],
      toggleMute: () => {
        NG.G.mgMute[idx] = !NG.G.mgMute[idx];
        if (bridge) bridge.setMuteGroup(idx, NG.G.mgMute[idx]);
        if (typeof NG.onAutomixChannelEvent === 'function') NG.onAutomixChannelEvent('mg', idx);
      },
      getPafl: () => false,
      togglePafl: () => {}
    };
  }
  return null;
};

NG.getAllFaderIds = function() {
  const list = [];
  for (let i = 0; i < NG.S.ch.length; i++) list.push('ch:' + i);
  const busLen = (NG.S.buses && NG.S.buses.length) || 6;
  for (let i = 0; i < busLen; i++) list.push('bus:' + i);
  for (let i = 0; i < 4; i++) list.push('fxsend:' + i);
  for (let i = 0; i < 4; i++) list.push('fx:' + i);
  list.push('main');
  return list;
};

/* Aktif mikser sürücüsüne (XR18 17ch/6bus <-> X32 40ch/16bus <-> Qu-24 27ch/11bus) göre dinamik ölçekleme */
NG._layoutCache = Object.create(null);
NG._activeLayoutFam = 'xr18';
NG.applyMixerLayout = function(driverId, opts) {
  const fam = (driverId === 'x32' || driverId === 'qu24') ? driverId : 'xr18';
  const prevFam = NG._activeLayoutFam || 'xr18';
  const expectedCh = fam === 'x32' ? 40 : (fam === 'qu24' ? 27 : 17);
  if (fam === prevFam && NG.S.ch && NG.S.ch.length === expectedCh) {
    NG.S.mixer = (driverId === 'demo') ? 'demo' : fam;
    return;
  }

  // Önceki mikserin kanal/bus verisini hafızada sakla
  NG._layoutCache[prevFam] = {
    ch: NG.S.ch,
    buses: NG.S.buses,
    mainLr: NG.S.mainLr,
    fxRack: NG.S.fxRack,
    busDb: NG.G.busDb.slice(),
    busMute: NG.G.busMute.slice(),
    busPafl: NG.G.busPafl.slice(),
    busLink: NG.G.busLink.slice(),
    dcaDb: NG.G.dcaDb.slice(),
    dcaMute: NG.G.dcaMute.slice(),
    dcaNames: NG.G.dcaNames.slice(),
    mgMute: NG.G.mgMute.slice(),
    mgNames: NG.G.mgNames.slice()
  };

  NG._activeLayoutFam = fam;
  NG.S.mixer = (driverId === 'demo') ? 'demo' : fam;
  NG.S.showDriverId = fam;
  const caps = NG.getMixerCaps();
  const cached = NG._layoutCache[fam];

  if (cached) {
    NG.S.ch = cached.ch;
    NG.S.buses = cached.buses;
    if (cached.mainLr) NG.S.mainLr = cached.mainLr;
    if (Array.isArray(cached.fxRack)) NG.S.fxRack = cached.fxRack;
    NG.G.busDb = cached.busDb;
    NG.G.busMute = cached.busMute;
    NG.G.busPafl = cached.busPafl;
    NG.G.busLink = cached.busLink;
    NG.G.dcaDb = cached.dcaDb;
    NG.G.dcaMute = cached.dcaMute;
    NG.G.dcaNames = cached.dcaNames;
    NG.G.mgMute = cached.mgMute;
    NG.G.mgNames = cached.mgNames;
  } else {
    // X32: 8 FX Slotu · Qu-24: 4 iLive RackExtra FX · XR18: 4 FX
    if (fam === 'x32') {
      const base4 = NG.S.fxRack.slice(0, 4).map((sl, k) => Object.assign({}, sl, {
        id: k, code: 'FX ' + (k + 1), insertOnly: false,
        srcL: sl.mode === 'INSERT' ? 0 : (13 + k),
        srcR: sl.mode === 'INSERT' ? 0 : (13 + k)
      }));
      const extra4 = [
        { id: 4, code: 'FX 5', xrTypeId: 32, name: 'DUAL GEQ 31',  sub: '31-BAND A/B', color: '#ff9f1c', kind: 'geq', dual: true,  active: true, mute: false, main: 0,  p1: 0,  p2: 12000, p3: 100, damp: 0,  lc: 20, width: 100, mode: 'INSERT', insertOnly: true, preset: 'MONITOR CUT', insertA: 'bus:0', insertB: 'bus:1', geqSide: 'A', geqLink: false, geqRta: true },
        { id: 5, code: 'FX 6', xrTypeId: 33, name: 'TRU EQ 31',    sub: 'STEREO GEQ',  color: '#ff9f1c', kind: 'geq', dual: false, active: true, mute: false, main: 0,  p1: 0,  p2: 12000, p3: 100, damp: 0,  lc: 20, width: 100, mode: 'INSERT', insertOnly: true, preset: 'FOH ROOM',    insertA: 'main',  insertB: '',      geqSide: 'A', geqLink: false, geqRta: true },
        { id: 6, code: 'FX 7', xrTypeId: 40, name: 'FAIR COMP',    sub: 'TUBE COMP',   color: '#2ee673', kind: 'dyn', dual: true,  active: true, mute: false, main: -14,p1: 4,  p2: 8000,  p3: 100, damp: 35, lc: 60, width: 100, mode: 'INSERT', insertOnly: true, preset: 'VOCAL WARM',  insertA: 'ch:0',  insertB: 'ch:1' },
        { id: 7, code: 'FX 8', xrTypeId: 42, name: 'ULTIMO 1176',  sub: 'FET LIMITER', color: '#ff3b47', kind: 'dyn', dual: false, active: true, mute: false, main: -16,p1: 6,  p2: 10000, p3: 100, damp: 20, lc: 80, width: 100, mode: 'INSERT', insertOnly: true, preset: 'DRUM PUNCH',  insertA: 'bus:4', insertB: '' }
      ];
      NG.S.fxRack = base4.concat(extra4);
    } else if (fam === 'qu24') {
      NG.S.fxRack = [
        { id: 0, code: 'FX 1', quTypeId: 0,  name: 'SMR LIVE · EMT 250',      sub: 'EMT MODEL · VINTAGE',  color: '#a865ff', kind: 'reverb', dual: false, active: true, mute: false, main: 2.2, p1: 24,  p2: 6400, p3: 85, damp: 48, lc: 150, width: 100, mode: 'SEND', preset: 'EMT 250',     insertA: '', insertB: '' },
        { id: 1, code: 'FX 2', quTypeId: 3,  name: 'SMR LIVE · HALL 480',     sub: 'HALL MODEL · FLAGSHIP',color: '#c97aff', kind: 'reverb', dual: false, active: true, mute: false, main: 2.8, p1: 32,  p2: 7200, p3: 90, damp: 42, lc: 130, width: 100, mode: 'SEND', preset: 'Hall 480',    insertA: '', insertB: '' },
        { id: 2, code: 'FX 3', quTypeId: 18, name: 'TAP DELAY · DELAY VOCAL', sub: 'VOCAL ECHO · TAP',     color: '#2ee673', kind: 'delay',  dual: false, active: true, mute: false, main: 380, p1: 34,  p2: 5200, p3: 75, damp: 40, lc: 220, width: 100, mode: 'SEND', preset: 'Delay Vocal', insertA: '', insertB: '' },
        { id: 3, code: 'FX 4', quTypeId: 26, name: 'ADT · CLASSIC',           sub: 'AUTO DOUBLE TRACKER',  color: '#1ec8ff', kind: 'mod',    dual: false, active: true, mute: false, main: 46,  p1: 28,  p2: 7600, p3: 82, damp: 20, lc: 100, width: 100, mode: 'SEND', preset: 'ADT Classic', insertA: '', insertB: '' }
      ];
    } else {
      NG.S.fxRack = NG.S.fxRack.slice(0, 4);
    }
    if (NG.S.fxSel >= NG.S.fxRack.length) NG.S.fxSel = 0;
    // Yeni mikser düzenini oluştur (mevcut ilk 16 kanal ayarlarını koruyarak genişlet!)
    const prevCh = NG.S.ch || [];
    const nextCh = [];
    for (let i = 0; i < caps.totalCh; i++) {
      if (i < Math.min(16, prevCh.length) && i < caps.monoCh) {
        const clone = Object.assign(NG.mkCh(i), prevCh[i], { idx: i, auxIn: false, usbStereo: false });
        clone.mg = Array.from({ length: caps.mgs }, (_, k) => (prevCh[i].mg && prevCh[i].mg[k]) ? 1 : 0);
        clone.dca = Array.from({ length: caps.dcas }, (_, k) => (prevCh[i].dca && prevCh[i].dca[k]) ? 1 : 0);
        clone.sends = {
          bus: Array.from({ length: caps.buses }, (_, k) => (prevCh[i].sends && prevCh[i].sends.bus[k])
            ? Object.assign({}, prevCh[i].sends.bus[k])
            : { on: false, db: -100, tap: 'PRE-FD' }),
          fx: (prevCh[i].sends && prevCh[i].sends.fx) ? prevCh[i].sends.fx.map(s => Object.assign({}, s)) : [],
          busPan: Array(Math.ceil(caps.buses / 2)).fill(0)
        };
        nextCh.push(clone);
      } else {
        const isAux = i >= caps.monoCh;
        const c = NG.mkCh(i, isAux ? { icon: '🔌', color: '#c97aff', auxIn: true } : {});
        nextCh.push(c);
      }
    }
    NG.S.ch = nextCh;
    const quBusLabels = ['MON 1', 'MON 2', 'MON 3', 'MON 4', 'IEM 5-6', 'IEM 7-8', 'STREAM 9-10', 'DRUMS GRP', 'VOCAL GRP', 'MTX 1-2 SUB', 'MTX 3-4 REC'];
    NG.S.buses = Array.from({ length: caps.buses }, (_, bi) => {
      const b = NG.mkBus(bi);
      if (fam === 'qu24') {
        b.name = quBusLabels[bi] || NG.getBusCode(bi);
        b.eq = NG.mkEq4();
        NG.ensureGeq28(b);
        if (bi >= 7 && bi <= 8) b.color = '#2ee673';
        if (bi >= 9) b.color = '#1ec8ff';
      }
      return b;
    });
    if (fam === 'qu24') {
      const lrClone = Object.assign({}, NG.S.mainLr, { eq: NG.mkEq4() });
      NG.ensureGeq28(lrClone);
      NG.S.mainLr = lrClone;
    } else if (NG.S.mainLr && NG.S.mainLr.eq && NG.S.mainLr.eq.bands && NG.S.mainLr.eq.bands.length !== 6) {
      NG.S.mainLr = Object.assign({}, NG.S.mainLr, { eq: NG.mkEq6() });
    }
    NG.G.busDb = Array.from({ length: caps.buses }, (_, bi) => (bi < 6 ? [0, -2, -3, -4, 0, -2][bi] : 0));
    NG.G.busMute = Array(caps.buses).fill(false);
    NG.G.busPafl = Array(caps.buses).fill(false);
    NG.G.busLink = Array(Math.ceil(caps.buses / 2)).fill(false);
    NG.G.dcaDb = Array(caps.dcas).fill(0);
    NG.G.dcaMute = Array(caps.dcas).fill(false);
    NG.G.dcaNames = Array.from({ length: caps.dcas }, (_, k) => (NG.G.dcaNames[k] || ('DCA ' + (k + 1))));
    NG.G.mgMute = Array(caps.mgs).fill(false);
    NG.G.mgNames = Array.from({ length: caps.mgs }, (_, k) => ('MUTE GRP ' + (k + 1)));
    // FX Return bus send dizilerini de yeni bus sayısına göre uzat
    if (Array.isArray(NG.S.fxRets)) {
      NG.S.fxRets.forEach(fr => {
        if (!fr.sends) fr.sends = { bus: [], fx: [], busPan: [] };
        while (fr.sends.bus.length < caps.buses) fr.sends.bus.push({ on: false, db: -100, tap: 'POST-FD' });
      });
    }
  }

  NG.S.sel = 0;
  NG.S.selTarget = { kind: 'ch', idx: 0 };
  NG.G.mTarget = 'main';
  NG.G.sendsFdr = false;
  NG.G.dcaSpill = -1;

  if (!opts || !opts.silent) {
    if (NG.S.view === 'ducker' && fam !== 'qu24' && typeof NG.setView === 'function') NG.setView('mixer');
    if (typeof NG.rebuildMixRail === 'function') NG.rebuildMixRail();
    if (typeof NG.rebuildSendsPanel === 'function') NG.rebuildSendsPanel();
    if (typeof NG.buildStrips === 'function') NG.buildStrips();
    if (typeof NG.renderAll === 'function') NG.renderAll();
    if (NG.S.screen === 'fx' && typeof NG.renderFx === 'function') NG.renderFx();
    if (NG.S.screen === 'routing' && typeof NG.renderRouting === 'function') NG.renderRouting();
  }
};

NG.resolve = function(path) {
  const parts = path.split('.');
  let o = (parts.length === 1 && parts[0] in NG.G) ? NG.G : NG.cur();
  if (parts[0] === 'ducker' && o && !o.ducker && NG.mkDucker) o.ducker = NG.mkDucker();
  if (parts[0] === 'pad' && o && typeof o.pad !== 'boolean') o.pad = false;
  if (parts[0] === 'dirOut' && o && typeof o.dirOut !== 'number') o.dirOut = 0;
  if (parts[0] === 'dirOutSrc' && o && !o.dirOutSrc) o.dirOutSrc = 'POST-EQ';
  if (parts[0] === 'quPrePost' && o && !o.quPrePost) o.quPrePost = 'PRE';
  if (parts[0] === 'quSendTap' && o && !o.quSendTap) o.quSendTap = 'POST-EQ';
  if (parts[0] === 'quGrpMode' && o && !o.quGrpMode) o.quGrpMode = 'SUBGROUP';
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
  return [o, parts[parts.length - 1]];
};
NG.getP = p => { const [o, k] = NG.resolve(p); return o[k]; };
NG.setP = (p, v) => { const [o, k] = NG.resolve(p); o[k] = v; };
NG.sgn = (v, d = 1) => (v > 0 ? '+' : '') + v.toFixed(d);
NG.hz = v => v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2).replace(/\.?0+$/, m => m === '.00' ? '' : m) + ' kHz' : Math.round(v) + ' Hz';
NG.FMT = {
  gain: v => NG.sgn(v, 1) + ' dB', db1: v => v <= -99 ? '-∞ dB' : v.toFixed(1) + ' dB',
  dirout: v => v <= -59.5 ? '-∞ (OFF)' : ((v > 0 ? '+' : '') + v.toFixed(1) + ' dB'),
  db1p: (v, p) => (p.endsWith('makeup') && v > 0 ? '+' : '') + v.toFixed(1) + ' dB',
  thr: v => 'THR ' + Math.round(v) + 'dB', hz: NG.hz, ms: v => (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ms', ms1: v => v.toFixed(1) + ' ms',
  ratio: v => v.toFixed(1) + ' : 1', pct: v => Math.round(v) + ' %', q: v => v.toFixed(2) + ' Q',
  panv: v => v === 0 ? '0' : (v < 0 ? 'L ' + Math.abs(Math.round(v)) : 'R ' + Math.round(v)),
  pan0: v => Math.round(v) === 0 ? '0' : (v < 0 ? 'L ' + Math.abs(Math.round(v)) : 'R ' + Math.round(v)),
  pans: v => String(Math.round(v)),
};
NG.toT = (v, a, b, log) => log ? Math.log(v / a) / Math.log(b / a) : (v - a) / (b - a);
NG.fromT = (t, a, b, log) => log ? a * Math.pow(b / a, t) : a + t * (b - a);

// Resmi Behringer XR18 / X32 4-segment fader eğrisi: +10=0, 0=0.25, -10=0.50, -30=0.75, -60=0.9375, -∞=1.0
const FM = [[10, 0], [0, .25], [-10, .50], [-30, .75], [-60, .9375], [-100, 1]];
NG.dbToT = function(db) { for (let i = 0; i < FM.length - 1; i++) { const [d0, t0] = FM[i], [d1, t1] = FM[i + 1]; if (db <= d0 && db >= d1) return t0 + (t1 - t0) * (d0 - db) / (d0 - d1); } return db > 10 ? 0 : 1; };
NG.tToDb = function(t) { for (let i = 0; i < FM.length - 1; i++) { const [d0, t0] = FM[i], [d1, t1] = FM[i + 1]; if (t >= t0 && t <= t1) return d0 + (d1 - d0) * (t - t0) / (t1 - t0); } return -100; };
NG.topCss = t => `calc(14px + (100% - 28px) * ${t})`;
NG.dbTxt = db => db <= -99 ? '-∞ dB' : NG.sgn(db, 1).replace('+0.0', '0.0') + ' dB';

// Android WebView (NativeFiles -> Downloads/NextGenMix) + Tarayıcı ortak TXT/JSON indirme yardımcısı
NG.downloadTextFile = function(filename, content, mimeType) {
  const safeName = String(filename || 'nextgen_export.txt').replace(/[^a-zA-Z0-9._-]/g, '_');
  const mime = mimeType || (safeName.endsWith('.json') ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8');
  const text = String(content == null ? '' : content);
  const nf = window.NativeFiles || window.NativeFile;
  if (nf && typeof nf.saveTextFile === 'function') {
    try {
      const res = String(nf.saveTextFile(safeName, text, mime.split(';')[0]) || '');
      if (res.startsWith('OK:')) {
        const savedPath = res.slice(3);
        if (typeof NG.showToast === 'function') NG.showToast(`⬇ Kaydedildi: ${savedPath}`);
        return { ok: true, native: true, path: savedPath };
      }
      // MediaStore başarısızsa Android Paylaşım (Share) penceresiyle yedeğe düş
      if (typeof nf.shareFile === 'function') {
        const sRes = String(nf.shareFile(safeName, mime.split(';')[0], text) || '');
        if (sRes.startsWith('OK:')) {
          if (typeof NG.showToast === 'function') NG.showToast(`📤 Paylaşım açıldı: ${safeName}`);
          return { ok: true, native: true, shared: true, path: safeName };
        }
      }
      if (typeof NG.showToast === 'function') NG.showToast(`⚠ Kayıt hatası: ${res}`);
      return { ok: false, native: true, error: res };
    } catch (e) {
      if (typeof NG.showToast === 'function') NG.showToast(`⚠ Kayıt hatası: ${e.message || e}`);
      return { ok: false, native: true, error: String(e) };
    }
  }
  try {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try { document.body.removeChild(a); } catch (_) {}
      URL.revokeObjectURL(url);
    }, 1200);
    if (typeof NG.showToast === 'function') NG.showToast(`⬇ İndirildi: ${safeName}`);
    return { ok: true, native: false, path: safeName };
  } catch (e) {
    if (typeof NG.showToast === 'function') NG.showToast(`⚠ İndirme hatası: ${e.message || e}`);
    return { ok: false, native: false, error: String(e) };
  }
};
})();