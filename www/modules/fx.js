/* =========================================================
   NEXTGEN MIX · modules/fx.js
   A&H CQ/SQ Esintili, Canlı Animasyonlu XR18 FX Rack,
   31-Bant Dokunmatik GEQ, Dual A/B Insert & Front Panel
   ========================================================= */
(() => {
'use strict';
const NG = window.NG;
const { $, $$, clamp, S, G } = NG;

/* ---------------- Gerçek Behringer XR18 FX Kataloğu (/fx/1..4/type) ---------------- */
const FX_CATALOG = [
  // REVERB
  { id: 0,  cat: 'reverb', kind: 'reverb', vis: 'hall',    tap: false, name: 'HALL REVERB',   sub: 'CONCERT HALL',   dual: false, color: '#c97aff', defMode: 'SEND' },
  { id: 1,  cat: 'reverb', kind: 'reverb', vis: 'room',    tap: false, name: 'AMBIENCE',      sub: 'EARLY REFL.',    dual: false, color: '#b47aff', defMode: 'SEND' },
  { id: 2,  cat: 'reverb', kind: 'reverb', vis: 'plate',   tap: false, name: 'RICH PLATE',    sub: 'WARM PLATE',     dual: false, color: '#1ec8ff', defMode: 'SEND' },
  { id: 3,  cat: 'reverb', kind: 'reverb', vis: 'room',    tap: false, name: 'ROOM REVERB',   sub: 'NATURAL ROOM',   dual: false, color: '#38d4ff', defMode: 'SEND' },
  { id: 4,  cat: 'reverb', kind: 'reverb', vis: 'hall',    tap: false, name: 'CHAMBER',       sub: 'STUDIO CHAMBER', dual: false, color: '#a882ff', defMode: 'SEND' },
  { id: 5,  cat: 'reverb', kind: 'reverb', vis: 'plate',   tap: false, name: 'PLATE REVERB',  sub: 'CLASSIC PLATE',  dual: false, color: '#45b7ff', defMode: 'SEND' },
  { id: 6,  cat: 'reverb', kind: 'reverb', vis: 'hall',    tap: false, name: 'VINTAGE VERB',  sub: 'EMT-250 STYLE',  dual: false, color: '#d48cff', defMode: 'SEND' },
  { id: 7,  cat: 'reverb', kind: 'reverb', vis: 'room',    tap: false, name: 'VINTAGE ROOM',  sub: 'QUANT. ROOM',    dual: false, color: '#6ec6ff', defMode: 'SEND' },
  { id: 8,  cat: 'reverb', kind: 'reverb', vis: 'gated',   tap: false, name: 'GATED REVERB',  sub: '80s DRUM GATE',  dual: false, color: '#ff6ba8', defMode: 'SEND' },
  { id: 9,  cat: 'reverb', kind: 'reverb', vis: 'reverse', tap: false, name: 'REVERSE VERB',  sub: 'SWELL REVERSE',  dual: false, color: '#e066ff', defMode: 'SEND' },

  // DELAY & MODULATION
  { id: 10, cat: 'dlymod', kind: 'delay',  vis: 'delay',   tap: true,  name: 'STEREO DELAY',  sub: '1/8 DOTTED',     dual: false, color: '#2ee673', defMode: 'SEND' },
  { id: 11, cat: 'dlymod', kind: 'delay',  vis: 'tap3',    tap: true,  name: '3-TAP DELAY',   sub: 'MULTI-TAP L/C/R',dual: false, color: '#26d98c', defMode: 'SEND' },
  { id: 12, cat: 'dlymod', kind: 'delay',  vis: 'rhythm',  tap: true,  name: 'RHYTHM DELAY',  sub: '4-STEP RHYTHM',  dual: false, color: '#47e866', defMode: 'SEND' },
  { id: 13, cat: 'dlymod', kind: 'mod',    vis: 'chorus',  tap: false, name: 'STEREO CHORUS', sub: 'WARM CHORUS',    dual: false, color: '#1ec8ff', defMode: 'SEND' },
  { id: 14, cat: 'dlymod', kind: 'mod',    vis: 'flanger', tap: false, name: 'FLANGER',       sub: 'JET FLANGER',    dual: false, color: '#3bb2ff', defMode: 'SEND' },
  { id: 15, cat: 'dlymod', kind: 'mod',    vis: 'phaser',  tap: false, name: 'PHASER',        sub: '12-STAGE PHASE', dual: false, color: '#789eff', defMode: 'SEND' },
  { id: 16, cat: 'dlymod', kind: 'mod',    vis: 'chorus',  tap: false, name: 'DIMENSION-C',   sub: '4-MODE CHORUS',  dual: false, color: '#5ce1e6', defMode: 'SEND' },
  { id: 17, cat: 'dlymod', kind: 'mod',    vis: 'filter',  tap: false, name: 'MOOD FILTER',   sub: 'RESONANT LFO',   dual: false, color: '#9c7aff', defMode: 'INSERT' },
  { id: 18, cat: 'dlymod', kind: 'mod',    vis: 'rotary',  tap: false, name: 'ROTARY SPKR',   sub: 'LESLIE CABINET', dual: false, color: '#ff9f1c', defMode: 'INSERT' },
  { id: 19, cat: 'dlymod', kind: 'mod',    vis: 'tremolo', tap: true,  name: 'TREMOLO / PAN', sub: 'AUTO PANNER',    dual: false, color: '#ffb830', defMode: 'INSERT' },
  { id: 20, cat: 'dlymod', kind: 'mod',    vis: 'suboct',  tap: false, name: 'SUB OCTAVER',   sub: 'BASS SUB GEN',   dual: false, color: '#ff6b74', defMode: 'INSERT' },
  { id: 21, cat: 'dlymod', kind: 'delay',  vis: 'delay',   tap: true,  name: 'MOD DELAY',     sub: 'CHORUS DELAY',   dual: false, color: '#2ee673', defMode: 'SEND' },
  { id: 22, cat: 'dlymod', kind: 'mod',    vis: 'pitch',   tap: false, name: 'PITCH SHIFT',   sub: 'STEREO DETUNE',  dual: false, color: '#c97aff', defMode: 'SEND' },
  { id: 23, cat: 'dlymod', kind: 'mod',    vis: 'pitch',   tap: false, name: 'DUAL PITCH',    sub: 'A/B DETUNE',     dual: true,  color: '#b47aff', defMode: 'SEND' },
  { id: 24, cat: 'dlymod', kind: 'delay',  vis: 'delay',   tap: true,  name: 'DELAY+CHAMBER', sub: 'COMBO DLY/VERB', dual: false, color: '#38d4ff', defMode: 'SEND' },
  { id: 25, cat: 'dlymod', kind: 'mod',    vis: 'chorus',  tap: false, name: 'CHORUS+CHAMB',  sub: 'COMBO CHO/VERB', dual: false, color: '#5ce1e6', defMode: 'SEND' },
  { id: 26, cat: 'dlymod', kind: 'mod',    vis: 'flanger', tap: false, name: 'FLANG+CHAMBER', sub: 'COMBO FLG/VERB', dual: false, color: '#45b7ff', defMode: 'SEND' },
  { id: 54, cat: 'dlymod', kind: 'delay',  vis: 'delay',   tap: true,  name: 'DELAY+CHORUS',  sub: 'COMBO DLY/CHO',  dual: false, color: '#26d98c', defMode: 'SEND' },
  { id: 59, cat: 'dlymod', kind: 'delay',  vis: 'filter',  tap: true,  name: 'MODFLT+DELAY',  sub: 'FILTERED DELAY', dual: false, color: '#9c7aff', defMode: 'SEND' },

  // GEQ & VINTAGE EQ (INSERT — XR18V2 FW 1.19 0..59 gerçek donanım haritası!)
  { id: 27, cat: 'geq',    kind: 'geq',    vis: 'geq',     tap: false, name: 'DUAL GEQ 31',   sub: '31-BAND A/B',    dual: true,  color: '#ff9f1c', defMode: 'INSERT' },
  { id: 28, cat: 'geq',    kind: 'geq',    vis: 'geq',     tap: false, name: 'STEREO GEQ 31', sub: '31-BAND STEREO', dual: false, color: '#ffb830', defMode: 'INSERT' },
  { id: 29, cat: 'geq',    kind: 'geq',    vis: 'geq',     tap: false, name: 'DUAL TruEQ',    sub: '31-B PHASE LIN', dual: true,  color: '#ffa93a', defMode: 'INSERT' },
  { id: 30, cat: 'geq',    kind: 'geq',    vis: 'geq',     tap: false, name: 'STEREO TruEQ',  sub: '31-B PHASE LIN', dual: false, color: '#ffc252', defMode: 'INSERT' },
  { id: 33, cat: 'geq',    kind: 'dyn',    vis: 'vu',      tap: false, name: 'XTEC EQ1',      sub: 'PULTEC EQP-1A',  dual: false, color: '#ff9f1c', defMode: 'INSERT', dynStyle: 'la2a' },
  { id: 34, cat: 'geq',    kind: 'dyn',    vis: 'vu',      tap: false, name: 'DUAL XTEC EQ1', sub: 'A/B PULTEC EQ1', dual: true,  color: '#ffa93a', defMode: 'INSERT', dynStyle: 'la2a' },
  { id: 35, cat: 'geq',    kind: 'dyn',    vis: 'vu',      tap: false, name: 'XTEC EQ5',      sub: 'PULTEC MEQ-5',   dual: false, color: '#ffb830', defMode: 'INSERT', dynStyle: 'la2a' },
  { id: 36, cat: 'geq',    kind: 'dyn',    vis: 'vu',      tap: false, name: 'DUAL XTEC EQ5', sub: 'A/B PULTEC EQ5', dual: true,  color: '#ffc252', defMode: 'INSERT', dynStyle: 'la2a' },

  // DYNAMICS & ENHANCER (INSERT — XR18V2 FW 1.19 0..59 gerçek donanım haritası!)
  { id: 31, cat: 'dyn',    kind: 'dyn',    vis: 'deess',   tap: false, name: 'STEREO DeEsser',sub: 'VOCAL S-CUT',    dual: false, color: '#2ee673', defMode: 'INSERT', dynStyle: 'deess' },
  { id: 32, cat: 'dyn',    kind: 'dyn',    vis: 'deess',   tap: false, name: 'DUAL DeEsser',  sub: 'A/B S-CONTROL',  dual: true,  color: '#2ee673', defMode: 'INSERT', dynStyle: 'deess' },
  { id: 37, cat: 'dyn',    kind: 'dyn',    vis: 'fet',     tap: false, name: 'WAVE DESIGNER', sub: 'TRANSIENT SHP',  dual: false, color: '#ff7b3b', defMode: 'INSERT', dynStyle: '1176' },
  { id: 38, cat: 'dyn',    kind: 'dyn',    vis: 'lim',     tap: false, name: 'PRECISION LIM', sub: 'BRICKWALL LIM',  dual: false, color: '#ff5460', defMode: 'INSERT', dynStyle: 'lim' },
  { id: 39, cat: 'dyn',    kind: 'dyn',    vis: 'comb',    tap: false, name: 'COMBINATOR',    sub: '5-BAND MASTER',  dual: false, color: '#1ec8ff', defMode: 'INSERT', dynStyle: 'comb' },
  { id: 40, cat: 'dyn',    kind: 'dyn',    vis: 'comb',    tap: false, name: 'DUAL COMBINAT', sub: 'A/B 5-BAND DYN', dual: true,  color: '#38bdf8', defMode: 'INSERT', dynStyle: 'comb' },
  { id: 41, cat: 'dyn',    kind: 'dyn',    vis: 'vu',      tap: false, name: 'FAIR COMP',     sub: 'TUBE VARI-MU',   dual: false, color: '#e6b800', defMode: 'INSERT', dynStyle: 'la2a' },
  { id: 42, cat: 'dyn',    kind: 'dyn',    vis: 'vu',      tap: false, name: 'M/S FAIR COMP', sub: 'MID/SIDE TUBE',  dual: true,  color: '#e6b800', defMode: 'INSERT', dynStyle: 'la2a' },
  { id: 43, cat: 'dyn',    kind: 'dyn',    vis: 'vu',      tap: false, name: 'DUAL FAIR COMP',sub: 'A/B VARI-MU',    dual: true,  color: '#e6b800', defMode: 'INSERT', dynStyle: 'la2a' },
  { id: 44, cat: 'dyn',    kind: 'dyn',    vis: 'vu',      tap: false, name: 'LEISURE LA-2A', sub: 'OPTICAL COMP',   dual: false, color: '#ff9f1c', defMode: 'INSERT', dynStyle: 'la2a' },
  { id: 45, cat: 'dyn',    kind: 'dyn',    vis: 'vu',      tap: false, name: 'DUAL LA-2A',    sub: 'A/B OPTICAL',    dual: true,  color: '#ff9f1c', defMode: 'INSERT', dynStyle: 'la2a' },
  { id: 46, cat: 'dyn',    kind: 'dyn',    vis: 'fet',     tap: false, name: 'ULTIMO 1176',   sub: 'FET LIMITER',    dual: false, color: '#ff6b74', defMode: 'INSERT', dynStyle: '1176' },
  { id: 47, cat: 'dyn',    kind: 'dyn',    vis: 'fet',     tap: false, name: 'DUAL 1176',     sub: 'A/B FET COMP',   dual: true,  color: '#ff6b74', defMode: 'INSERT', dynStyle: '1176' },
  { id: 48, cat: 'dyn',    kind: 'dyn',    vis: 'gonio',   tap: false, name: 'ENHANCER',      sub: 'BASS/HI SHINE',  dual: false, color: '#38d4ff', defMode: 'INSERT', dynStyle: 'enh' },
  { id: 49, cat: 'dyn',    kind: 'dyn',    vis: 'gonio',   tap: false, name: 'EXCITER',       sub: 'HARMONIC AIR',   dual: false, color: '#5ce1e6', defMode: 'INSERT', dynStyle: 'enh' },
  { id: 50, cat: 'dyn',    kind: 'dyn',    vis: 'gonio',   tap: false, name: 'DUAL ENHANCER', sub: 'A/B ENHANCER',   dual: true,  color: '#38d4ff', defMode: 'INSERT', dynStyle: 'enh' },
  { id: 51, cat: 'dyn',    kind: 'dyn',    vis: 'gonio',   tap: false, name: 'STEREO IMAGER', sub: 'M/S WIDTH',      dual: false, color: '#c97aff', defMode: 'INSERT', dynStyle: 'enh' },
  { id: 52, cat: 'dyn',    kind: 'dyn',    vis: 'gonio',   tap: false, name: 'EDISON EX1',    sub: 'SPATIAL WIDEN',  dual: false, color: '#a882ff', defMode: 'INSERT', dynStyle: 'enh' },
  { id: 53, cat: 'dyn',    kind: 'dyn',    vis: 'gonio',   tap: false, name: 'SOUND MAXER',   sub: 'SONIC CLARITY',  dual: false, color: '#2ee673', defMode: 'INSERT', dynStyle: 'enh' },
  { id: 55, cat: 'dyn',    kind: 'dyn',    vis: 'amp',     tap: false, name: 'DUAL GTR AMP',  sub: 'TUBE CAB SIM',   dual: true,  color: '#ff7b3b', defMode: 'INSERT', dynStyle: 'amp' },
  { id: 56, cat: 'dyn',    kind: 'dyn',    vis: 'amp',     tap: false, name: 'STEREO GTR AMP',sub: 'CLASSIC AMP',    dual: false, color: '#ff7b3b', defMode: 'INSERT', dynStyle: 'amp' },
  { id: 57, cat: 'dyn',    kind: 'dyn',    vis: 'amp',     tap: false, name: 'DUAL TUBE STG', sub: 'A/B WARM DRIVE', dual: true,  color: '#ff9f1c', defMode: 'INSERT', dynStyle: 'amp' },
  { id: 58, cat: 'dyn',    kind: 'dyn',    vis: 'amp',     tap: false, name: 'STEREO TUBE',   sub: 'ANALOG WARMTH',  dual: false, color: '#ff9f1c', defMode: 'INSERT', dynStyle: 'amp' }
];

const GEQ_FREQS = [
  '20', '25', '31.5', '40', '50', '63', '80', '100', '125', '160',
  '200', '250', '315', '400', '500', '630', '800', '1k', '1.25k', '1.6k',
  '2k', '2.5k', '3.15k', '4k', '5k', '6.3k', '8k', '10k', '12.5k', '16k', '20k'
];

const PRESETS_BY_KIND = {
  reverb: [
    { name: 'VOCAL HALL',   vals: { main: 2.35, p1: 28, p2: 6800, p3: 82, damp: 44, lc: 150, width: 100 } },
    { name: 'WARM PLATE',   vals: { main: 1.65, p1: 14, p2: 8400, p3: 74, damp: 28, lc: 180, width: 92 } },
    { name: 'CATHEDRAL',    vals: { main: 4.40, p1: 48, p2: 5200, p3: 90, damp: 58, lc: 110, width: 125 } },
    { name: 'TIGHT ROOM',   vals: { main: 0.95, p1: 10, p2: 9600, p3: 62, damp: 35, lc: 200, width: 85 } }
  ],
  delay: [
    { name: '1/8 DOTTED',   vals: { main: 375, p1: 38, p2: 4600, p3: 72, damp: 48, lc: 220, width: 110 } },
    { name: 'SLAPBACK',     vals: { main: 115, p1: 16, p2: 5800, p3: 64, damp: 40, lc: 240, width: 70 } },
    { name: 'PING PONG',    vals: { main: 440, p1: 48, p2: 5200, p3: 78, damp: 42, lc: 200, width: 145 } },
    { name: 'QUARTER ECHO', vals: { main: 500, p1: 42, p2: 4000, p3: 68, damp: 55, lc: 260, width: 100 } }
  ],
  mod: [
    { name: 'THICK VOCAL',  vals: { main: 36, p1: 24, p2: 8800, p3: 62, damp: 25, lc: 140, width: 115 } },
    { name: 'WIDE CHORUS',  vals: { main: 54, p1: 42, p2: 10500, p3: 75, damp: 20, lc: 120, width: 140 } },
    { name: 'SLOW SWEEP',   vals: { main: 68, p1: 16, p2: 7200, p3: 70, damp: 35, lc: 160, width: 120 } },
    { name: 'DETUNE PAIR',  vals: { main: 28, p1: 12, p2: 12000, p3: 58, damp: 15, lc: 150, width: 135 } }
  ],
  dyn: [
    { name: 'VOCAL SMOOTH', vals: { main: 46, p1: 52, p2: 3200, p3: 85, damp: 32, lc: 90,  width: 100 } },
    { name: 'MASTER GLUE',  vals: { main: 34, p1: 48, p2: 4800, p3: 100, damp: 22, lc: 45, width: 100 } },
    { name: 'SAFE LIMIT',   vals: { main: 72, p1: 45, p2: 6500, p3: 100, damp: 18, lc: 30, width: 100 } },
    { name: 'PUNCHY BUS',   vals: { main: 58, p1: 60, p2: 4000, p3: 80, damp: 40, lc: 60,  width: 100 } }
  ]
};

let fxBankIdx = 0;       // 0: CH01-08, 1: CH09-16 + AUX IN
let pickerOpen = false;
let pickerCat = 'reverb';
let lastTapTs = 0;
let tapBpm = 120;
let activeGeqReadout = '';
let fxAnimRaf = 0;
let grHistory = Array.from({ length: 4 }, () => new Array(48).fill(0));
let initialInsertSynced = false;

function getActiveFxCatalog() {
  if (S.mixer === 'qu24' && NG.qu24 && Array.isArray(NG.qu24.fxCatalog)) {
    return NG.qu24.fxCatalog.map(it => ({
      id: it.id,
      name: it.name,
      sub: it.sub,
      cat: it.cat === 'REVERB' ? 'reverb' : (it.cat === 'DELAY' ? 'delay' : 'mod'),
      kind: it.kind,
      vis: it.kind,
      tap: it.kind === 'delay',
      dual: false,
      defMode: it.defMode || 'SEND',
      color: it.color,
      preset: it.preset,
      vals: { main: it.main, p1: it.p1, p2: it.p2, p3: it.p3, damp: it.damp, lc: it.lc, width: it.width }
    }));
  }
  return FX_CATALOG;
}

function findCatalogById(id) {
  const list = getActiveFxCatalog();
  return list.find(item => item.id === id) || list[0];
}

/* Her efekt türü için gerçekçi 12 Front Panel parametresi + 4 anahtar */
function buildExtSchema(fx) {
  if (NG.S && NG.S.mixer === 'qu24' && NG.qu24 && typeof NG.qu24.getFxExpertSchema === 'function') {
    return NG.qu24.getFxExpertSchema(fx);
  }
  if (fx.kind === 'delay') {
    return {
      ext: [
        { key: 'time',    lbl: 'DELAY TIME',   val: Math.round(fx.main || 375), min: 20, max: 1500, unit: ' ms', def: 375 },
        { key: 'facL',    lbl: 'FACTOR L',     val: 50, min: 10, max: 100, unit: '%',  def: 50 },
        { key: 'facR',    lbl: 'FACTOR R',     val: 75, min: 10, max: 100, unit: '%',  def: 75 },
        { key: 'offset',  lbl: 'STEREO OFFSET',val: 8,  min: -50, max: 50, unit: ' ms',def: 8 },
        { key: 'fbL',     lbl: 'FEEDBACK L',   val: Math.round(fx.p1 || 36), min: 0, max: 95, unit: '%', def: 36 },
        { key: 'fbR',     lbl: 'FEEDBACK R',   val: Math.round(fx.p1 || 36), min: 0, max: 95, unit: '%', def: 36 },
        { key: 'xfeed',   lbl: 'CROSS FEED',   val: 35, min: 0, max: 100, unit: '%',   def: 35 },
        { key: 'lc',      lbl: 'LOW CUT',      val: Math.round(fx.lc || 220), min: 20, max: 500, unit: ' Hz', def: 220 },
        { key: 'hc',      lbl: 'HIGH CUT',     val: Math.round((fx.p2 || 4500) / 100) / 10, min: 1.5, max: 18, unit: ' kHz', def: 4.5, dec: 1 },
        { key: 'feedhc',  lbl: 'FEED HI DAMP', val: Math.round(fx.damp || 50), min: 0, max: 100, unit: '%', def: 50 },
        { key: 'spread',  lbl: 'STEREO WIDTH', val: Math.round(fx.width || 100), min: 0, max: 150, unit: '%', def: 100 },
        { key: 'mix',     lbl: 'WET MIX',      val: Math.round(fx.p3 || 70), min: 0, max: 100, unit: '%', def: 70 }
      ],
      switches: [
        { key: 'sync',     lbl: 'TEMPO SYNC',  on: true },
        { key: 'pingpong', lbl: 'PING-PONG',   on: true },
        { key: 'duck',     lbl: 'AUTO DUCK',   on: false },
        { key: 'mono',     lbl: 'MONO INPUT',  on: false }
      ]
    };
  }
  if (fx.kind === 'mod') {
    return {
      ext: [
        { key: 'rate',    lbl: 'LFO SPEED',    val: Math.round(fx.p1 || 28), min: 1, max: 100, unit: '%', def: 28 },
        { key: 'depth',   lbl: 'MOD DEPTH',    val: Math.round(fx.main || 45), min: 0, max: 100, unit: '%', def: 45 },
        { key: 'delay',   lbl: 'BASE DELAY',   val: 12, min: 1, max: 50, unit: ' ms', def: 12 },
        { key: 'phase',   lbl: 'L/R PHASE',    val: 90, min: 0, max: 180, unit: '°', def: 90 },
        { key: 'wave',    lbl: 'LFO SHAPE',    val: 50, min: 0, max: 100, unit: '%', def: 50 },
        { key: 'fb',      lbl: 'FEEDBACK',     val: 24, min: 0, max: 90, unit: '%', def: 24 },
        { key: 'lc',      lbl: 'LOW CUT',      val: Math.round(fx.lc || 140), min: 20, max: 500, unit: ' Hz', def: 140 },
        { key: 'hc',      lbl: 'HIGH CUT',     val: Math.round((fx.p2 || 9500) / 100) / 10, min: 1.5, max: 18, unit: ' kHz', def: 9.5, dec: 1 },
        { key: 'tone',    lbl: 'TONE COLOR',   val: 55, min: 0, max: 100, unit: '%', def: 55 },
        { key: 'spread',  lbl: 'STEREO WIDTH', val: Math.round(fx.width || 115), min: 0, max: 150, unit: '%', def: 115 },
        { key: 'drive',   lbl: 'ANALOG WARM',  val: 22, min: 0, max: 100, unit: '%', def: 22 },
        { key: 'mix',     lbl: 'WET MIX',      val: Math.round(fx.p3 || 65), min: 0, max: 100, unit: '%', def: 65 }
      ],
      switches: [
        { key: 'sync',    lbl: 'TEMPO SYNC',   on: false },
        { key: 'inv',     lbl: 'PHASE INV R',  on: false },
        { key: 'bright',  lbl: 'HI SHINE',     on: true },
        { key: 'stereo',  lbl: 'TRUE STEREO',  on: true }
      ]
    };
  }
  if (fx.kind === 'dyn') {
    return {
      ext: [
        { key: 'thr',     lbl: 'PEAK REDUC / THR', val: Math.round(fx.main || 48), min: 0, max: 100, unit: '%', def: 48 },
        { key: 'gain',    lbl: 'OUTPUT GAIN',      val: Math.round(fx.p1 || 50), min: 0, max: 100, unit: '%', def: 50 },
        { key: 'ratio',   lbl: 'RATIO / LIMIT',    val: 40, min: 10, max: 100, unit: '%', def: 40 },
        { key: 'att',     lbl: 'ATTACK',           val: 25, min: 1, max: 100, unit: ' ms', def: 25 },
        { key: 'rel',     lbl: 'RELEASE',          val: 48, min: 10, max: 100, unit: '%', def: 48 },
        { key: 'knee',    lbl: 'KNEE / PUNCH',     val: 55, min: 0, max: 100, unit: '%', def: 55 },
        { key: 'freq',    lbl: 'FOCUS FREQ',       val: Math.round(fx.p2 || 3600), min: 500, max: 12000, unit: ' Hz', def: 3600 },
        { key: 'sbc',     lbl: 'SPECTRAL BAL.',    val: 45, min: 0, max: 100, unit: '%', def: 45 },
        { key: 'lc',      lbl: 'SC LOW CUT',       val: Math.round(fx.lc || 80), min: 20, max: 400, unit: ' Hz', def: 80 },
        { key: 'warm',    lbl: 'TUBE / DRIVE',     val: Math.round(fx.damp || 30), min: 0, max: 100, unit: '%', def: 30 },
        { key: 'ceil',    lbl: 'CEILING',          val: 94, min: 50, max: 100, unit: '%', def: 94 },
        { key: 'mix',     lbl: 'PARALLEL MIX',     val: Math.round(fx.p3 || 100), min: 0, max: 100, unit: '%', def: 100 }
      ],
      switches: [
        { key: 'lim',     lbl: 'LIMIT MODE',   on: false },
        { key: 'auto',    lbl: 'AUTO RELEASE', on: true },
        { key: 'sc',      lbl: 'SC HPF 120Hz', on: true },
        { key: 'link',    lbl: 'STEREO LINK',  on: !fx.dual }
      ]
    };
  }
  if (fx.kind === 'geq') {
    return {
      ext: [
        { key: 'trimA',   lbl: 'SIDE A TRIM',  val: 0, min: -12, max: 12, unit: ' dB', def: 0, dec: 1 },
        { key: 'trimB',   lbl: 'SIDE B TRIM',  val: 0, min: -12, max: 12, unit: ' dB', def: 0, dec: 1 },
        { key: 'hpfA',    lbl: 'SIDE A HPF',   val: 32, min: 20, max: 250, unit: ' Hz', def: 32 },
        { key: 'hpfB',    lbl: 'SIDE B HPF',   val: 32, min: 20, max: 250, unit: ' Hz', def: 32 },
        { key: 'lpfA',    lbl: 'SIDE A LPF',   val: 18, min: 6, max: 20, unit: ' kHz', def: 18, dec: 1 },
        { key: 'lpfB',    lbl: 'SIDE B LPF',   val: 18, min: 6, max: 20, unit: ' kHz', def: 18, dec: 1 },
        { key: 'qFactor', lbl: 'FILTER Q',     val: 45, min: 10, max: 100, unit: '%', def: 45 },
        { key: 'rtaGain', lbl: 'RTA OFFSET',   val: 50, min: 0, max: 100, unit: '%', def: 50 },
        { key: 'rtaDecay',lbl: 'RTA DECAY',    val: 62, min: 10, max: 100, unit: '%', def: 62 },
        { key: 'range',   lbl: 'FADER RANGE',  val: 15, min: 6, max: 15, unit: ' dB', def: 15 },
        { key: 'tiltA',   lbl: 'SIDE A TILT',  val: 0, min: -6, max: 6, unit: ' dB', def: 0, dec: 1 },
        { key: 'tiltB',   lbl: 'SIDE B TILT',  val: 0, min: -6, max: 6, unit: ' dB', def: 0, dec: 1 }
      ],
      switches: [
        { key: 'rta',     lbl: 'RTA OVERLAY',  on: fx.geqRta !== false },
        { key: 'link',    lbl: 'LINK A = B',   on: !!fx.geqLink },
        { key: 'tru',     lbl: 'TRUE RESPONSE',on: (fx.xrTypeId === 29 || fx.xrTypeId === 30) },
        { key: 'bypass',  lbl: 'GEQ ACTIVE',   on: fx.active !== false }
      ]
    };
  }
  // REVERB (varsayılan)
  return {
    ext: [
      { key: 'predelay', lbl: 'PRE-DELAY',    val: Math.round(fx.p1 || 28), min: 0, max: 200, unit: ' ms', def: 28 },
      { key: 'decay',    lbl: 'DECAY TIME',   val: Number((fx.main || 2.4).toFixed(2)), min: 0.3, max: 8.0, unit: ' s', def: 2.4, dec: 2 },
      { key: 'size',     lbl: 'ROOM SIZE',    val: 74, min: 10, max: 100, unit: '%', def: 74 },
      { key: 'hidamp',   lbl: 'HIGH DAMP',    val: Math.round(fx.damp || 45), min: 0, max: 100, unit: '%', def: 45 },
      { key: 'diff',     lbl: 'DIFFUSION',    val: 82, min: 0, max: 100, unit: '%', def: 82 },
      { key: 'level',    lbl: 'OUT LEVEL',    val: 78, min: 0, max: 100, unit: '%', def: 78 },
      { key: 'lc',       lbl: 'LOW CUT',      val: Math.round(fx.lc || 140), min: 20, max: 500, unit: ' Hz', def: 140 },
      { key: 'hc',       lbl: 'HIGH CUT',     val: Math.round((fx.p2 || 6800) / 100) / 10, min: 1.5, max: 20, unit: ' kHz', def: 6.8, dec: 1 },
      { key: 'bass',     lbl: 'BASS MULT',    val: 1.0, min: 0.5, max: 2.0, unit: 'x', def: 1.0, dec: 1 },
      { key: 'spread',   lbl: 'STEREO SPREAD',val: Math.round(fx.width || 100), min: 0, max: 150, unit: '%', def: 100 },
      { key: 'shape',    lbl: 'DECAY SHAPE',  val: 46, min: 0, max: 100, unit: '%', def: 46 },
      { key: 'mod',      lbl: 'MOD SPEED',    val: 32, min: 0, max: 100, unit: '%', def: 32 }
    ],
    switches: [
      { key: 'sync',     lbl: 'PRE-DLY SYNC', on: false },
      { key: 'bright',   lbl: 'AIR BOOST',    on: true },
      { key: 'duck',     lbl: 'VOCAL DUCK',   on: false },
      { key: 'mono',     lbl: 'MONO SUM',     on: false }
    ]
  };
}

function ensureFxState(fx) {
  const cat = findCatalogById(fx.xrTypeId !== undefined ? fx.xrTypeId : 0);
  if (fx.xrTypeId === undefined) fx.xrTypeId = cat.id;
  if (fx.dual === undefined) fx.dual = !!cat.dual;
  if (fx.vis === undefined) fx.vis = cat.vis || fx.kind;
  if (fx.tap === undefined) fx.tap = !!cat.tap;
  if (fx.dynStyle === undefined && cat.dynStyle) fx.dynStyle = cat.dynStyle;
  if (fx.insertA === undefined) fx.insertA = '';
  if (fx.insertB === undefined) fx.insertB = '';
  if (!Array.isArray(fx.geqA) || fx.geqA.length !== 31) {
    fx.geqA = new Array(31).fill(0);
    // Varsayılan sahne monitörü dokunuşu (250Hz / 2.5kHz hafif feedback kontrolü)
    if (fx.id === 3) { fx.geqA[11] = -3; fx.geqA[21] = -4.5; fx.geqA[24] = -2.5; }
  }
  if (!Array.isArray(fx.geqB) || fx.geqB.length !== 31) {
    fx.geqB = new Array(31).fill(0);
    if (fx.id === 3) { fx.geqB[10] = -2.5; fx.geqB[22] = -3.5; }
  }
  if (!fx.geqSide) fx.geqSide = 'A';
  if (fx.geqRta === undefined) fx.geqRta = true;
  if (!fx.ext || fx._extKind !== fx.kind) {
    const sc = buildExtSchema(fx);
    fx.ext = sc.ext;
    fx.switches = sc.switches;
    fx._extKind = fx.kind;
  }
}

/* ---------------- Insert Hedef Yardımcıları (FX Rack <-> Processing CONFIG Çift Yönlü) ---------------- */
function getInsertTargetObj(key) {
  if (!key) return null;
  if (key === 'main') return { kind: 'main', idx: 0, obj: S.mainLr, label: 'MAIN LR' };
  const [k, raw] = key.split(':');
  const idx = +raw;
  if (k === 'bus' && S.buses[idx]) {
    const nm = S.buses[idx].name || ('BUS ' + (idx + 1));
    return { kind: 'bus', idx, obj: S.buses[idx], label: `BUS ${idx + 1}` + (nm !== ('BUS ' + (idx + 1)) ? ` · ${nm}` : '') };
  }
  const monoN = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
  if (k === 'ch' && S.ch[idx] && idx < monoN) {
    const code = 'CH' + String(idx + 1).padStart(2, '0');
    return { kind: 'ch', idx, obj: S.ch[idx], label: `${code} · ${S.ch[idx].name}` };
  }
  return null;
}

function formatInsertShort(key) {
  if (!key) return 'BOŞ';
  if (key === 'main') return 'LR';
  const [k, raw] = key.split(':');
  const idx = +raw;
  if (k === 'bus') return NG.getBusCode ? NG.getBusCode(idx) : ('BUS ' + (idx + 1));
  if (k === 'ch') return 'CH' + String(idx + 1).padStart(2, '0');
  return 'BOŞ';
}

function getAllInsertTargetKeys() {
  const caps = NG.getMixerCaps ? NG.getMixerCaps() : { monoCh: 16, buses: 6 };
  const list = [{ key: '', label: 'BOŞ (OFF)', group: 'off' }, { key: 'main', label: 'MAIN LR', group: 'out' }];
  for (let i = 0; i < caps.buses; i++) {
    const code = NG.getBusCode ? NG.getBusCode(i) : ('BUS ' + (i + 1));
    const nm = S.buses[i] ? S.buses[i].name : code;
    list.push({ key: 'bus:' + i, label: nm === code ? code : `${code} · ${nm}`, group: 'out' });
  }
  for (let i = 0; i < caps.monoCh; i++) {
    const code = 'CH' + String(i + 1).padStart(2, '0');
    const nm = S.ch[i] ? S.ch[i].name : code;
    list.push({ key: 'ch:' + i, label: nm === code ? code : `${code} · ${nm}`, group: 'ch' });
  }
  return list;
}

function applyInsertAssignment(slotIdx, side, nextKey) {
  const fx = S.fxRack[slotIdx];
  if (!fx) return;
  const field = side === 'B' ? 'insertB' : 'insertA';
  const prevKey = fx[field] || '';

  // Önceki hedefteki insert bağlantısını kaldır
  if (prevKey && prevKey !== nextKey) {
    const prevT = getInsertTargetObj(prevKey);
    if (prevT && prevT.obj && prevT.obj.insSlot === slotIdx) {
      prevT.obj.insSlot = -1;
      prevT.obj.insOn = false;
      if (NG.MixerBridge) NG.MixerBridge.setChannelInsert(prevT.idx, false, -1, prevT.kind, side === 'B' ? 1 : 0);
    }
  }

  // Aynı hedef başka bir slot/tarafta bağlıysa temizle
  if (nextKey) {
    S.fxRack.forEach((other, oi) => {
      if (oi === slotIdx && side === 'A') {
        if (other.insertB === nextKey) other.insertB = '';
      } else if (oi === slotIdx && side === 'B') {
        if (other.insertA === nextKey) other.insertA = '';
      } else {
        if (other.insertA === nextKey) other.insertA = '';
        if (other.insertB === nextKey) other.insertB = '';
      }
    });
  }

  fx[field] = nextKey || '';
  if (nextKey) {
    fx.mode = 'INSERT';
    const nextT = getInsertTargetObj(nextKey);
    if (nextT && nextT.obj) {
      nextT.obj.insSlot = slotIdx;
      nextT.obj.insOn = !!fx.active;
      if (NG.MixerBridge) {
        NG.MixerBridge.setFxInsertMode(slotIdx, true);
        NG.MixerBridge.setChannelInsert(nextT.idx, !!fx.active, slotIdx, nextT.kind, side === 'B' ? 1 : 0);
      }
    }
  }
  if (NG.renderAll) NG.renderAll();
}

function syncInitialInsertsOnce() {
  if (initialInsertSynced) return;
  initialInsertSynced = true;
  S.fxRack.forEach((fx, slotIdx) => {
    ensureFxState(fx);
    if (fx.mode === 'INSERT') {
      if (fx.insertA) {
        const tA = getInsertTargetObj(fx.insertA);
        if (tA && tA.obj && tA.obj.insSlot < 0) { tA.obj.insSlot = slotIdx; tA.obj.insOn = !!fx.active; }
      }
      if (fx.dual && fx.insertB) {
        const tB = getInsertTargetObj(fx.insertB);
        if (tB && tB.obj && tB.obj.insSlot < 0) { tB.obj.insSlot = slotIdx; tB.obj.insOn = !!fx.active; }
      }
    }
  });
}

/* XR18'den gelen /fx/X/type paketini UI ile senkronize et */
NG.applyFxTypeFromDriver = function(slotIdx, typeId) {
  const fx = S.fxRack && S.fxRack[slotIdx];
  if (!fx) return;
  const cat = findCatalogById(typeId);
  fx.xrTypeId = cat.id;
  fx.name = cat.name;
  fx.sub = cat.sub;
  fx.kind = cat.kind;
  fx.vis = cat.vis || cat.kind;
  fx.tap = !!cat.tap;
  fx.dual = !!cat.dual;
  fx.color = cat.color;
  fx.dynStyle = cat.dynStyle || '';
  delete fx.ext;
  ensureFxState(fx);
};

function selectFxType(slotIdx, typeId, opts = {}) {
  const fx = S.fxRack[slotIdx];
  if (!fx) return;
  const cat = findCatalogById(typeId);
  if (S.mixer === 'qu24') {
    fx.quTypeId = cat.id;
    if (typeof cat.quEngine === 'number') fx.quEngine = cat.quEngine;
    if (typeof cat.quSub === 'number') fx.quSub = cat.quSub;
    fx.quHwName = cat.preset || cat.name;
    delete fx.quParams;
  } else {
    fx.xrTypeId = cat.id;
  }
  fx.name = cat.name;
  fx.sub = cat.sub;
  fx.kind = cat.kind;
  fx.vis = cat.vis || cat.kind;
  fx.tap = !!cat.tap;
  fx.dual = !!cat.dual;
  fx.color = cat.color;
  fx.dynStyle = cat.dynStyle || '';
  fx.mode = fx.insertOnly ? 'INSERT' : (cat.defMode || 'SEND');
  if (cat.vals) {
    fx.preset = cat.preset || cat.name;
    Object.assign(fx, cat.vals);
  } else {
    const prList = PRESETS_BY_KIND[fx.kind];
    if (prList && prList[0]) {
      fx.preset = prList[0].name;
      Object.assign(fx, prList[0].vals);
    }
  }
  delete fx.ext;
  delete fx.switches;
  ensureFxState(fx);
  if (NG.MixerBridge && !opts.silentRender) {
    NG.MixerBridge.setFxType(slotIdx, cat.id);
    NG.MixerBridge.setFxInsertMode(slotIdx, fx.mode === 'INSERT');
    if (S.mixer === 'qu24' && Array.isArray(fx.ext) && fx.ext.length) {
      const snapItems = fx.ext
        .filter(it => typeof it.quParamId === 'number' && it.max > it.min)
        .map(it => ({
          parArg: 100 + it.quParamId,
          norm: clamp((it.val - it.min) / (it.max - it.min), 0, 1)
        }));
      setTimeout(() => {
        if (!NG.MixerBridge || S.mixer !== 'qu24') return;
        snapItems.forEach((p, idxP) => {
          setTimeout(() => {
            if (NG.MixerBridge && S.mixer === 'qu24') {
              NG.MixerBridge.setFxParam(slotIdx, p.parArg, p.norm);
            }
          }, idxP * 16);
        });
      }, 180);
    }
  }
  pickerOpen = false;
  if (!opts.silentRender) {
    if (NG.renderAll) NG.renderAll();
    NG.renderFx();
  }
}
NG.selectFxTypeForSlot = selectFxType;
NG.getFxDefaultSnapshot = function(slotIdx) {
  const fx = S.fxRack && S.fxRack[slotIdx];
  if (!fx) return null;
  const isQu = S.mixer === 'qu24';
  const typeId = isQu ? (fx.quTypeId ?? 1) : (fx.xrTypeId ?? 0);
  const cat = findCatalogById(typeId);
  const defMode = fx.insertOnly ? 'INSERT' : (cat.defMode || 'SEND');
  let vals = null;
  if (cat.vals) vals = Object.assign({}, cat.vals);
  else if (PRESETS_BY_KIND[cat.kind] && PRESETS_BY_KIND[cat.kind][0]) vals = Object.assign({}, PRESETS_BY_KIND[cat.kind][0].vals);
  return { typeId, kind: cat.kind, mode: defMode, vals };
};

/* ---------------- Modern A&H SQ/CQ LED-Halkalı Döner Kontrol (Tavuk kafası YOK!) ---------------- */
function getMain4Meta(fx) {
  if (S.mixer === 'qu24') {
    const sub = fx.quSub;
    const nm = String(fx.quHwName || fx.name || '');
    const isDelay = fx.quEngine === 1 || sub === 10 || fx.kind === 'delay';
    const isGated = sub === 14 || /gate/i.test(nm);
    const isAdt = sub === 9 || /adt/i.test(nm);
    const isMod = !isAdt && (sub === 7 || sub === 8 || sub === 11 || sub === 12 || sub === 16 || fx.kind === 'mod');
    if (isDelay) {
      return [
        { key: 'main', lbl: 'DELAY TIME L', min: 10,   max: 1350,  val: clamp(fx.main, 10, 1350),   def: 380,  txt: Math.round(clamp(fx.main, 10, 1350)) + ' ms', col: fx.color, par: 2 },
        { key: 'p1',   lbl: 'FEEDBACK',     min: 0,    max: 95,    val: clamp(fx.p1, 0, 95),        def: 34,   txt: Math.round(clamp(fx.p1, 0, 95)) + ' %',      col: '#1ec8ff', par: 1 },
        { key: 'p2',   lbl: 'HF CUT',       min: 1000, max: 20000, val: clamp(fx.p2, 1000, 20000),  def: 5600, txt: (clamp(fx.p2, 1000, 20000) / 1000).toFixed(1) + ' kHz', col: '#2ee673', par: 5 },
        { key: 'p3',   lbl: 'STEREO WIDTH', min: 0,    max: 100,   val: clamp(fx.p3, 0, 100),       def: 100,  txt: Math.round(clamp(fx.p3, 0, 100)) + ' %',     col: '#ff9f1c', par: 7 }
      ];
    }
    if (isGated) {
      return [
        { key: 'main', lbl: 'GATE TIME',    min: 0.1,  max: 2.5,   val: clamp(fx.main, 0.1, 2.5),   def: 0.7,  txt: clamp(fx.main, 0.1, 2.5).toFixed(2) + ' s',  col: fx.color, par: 2 },
        { key: 'p1',   lbl: 'PRE-DELAY',    min: 0,    max: 200,   val: clamp(fx.p1, 0, 200),       def: 12,   txt: Math.round(clamp(fx.p1, 0, 200)) + ' ms',    col: '#1ec8ff', par: 1 },
        { key: 'p2',   lbl: 'HF CUT',       min: 1000, max: 20000, val: clamp(fx.p2, 1000, 20000),  def: 7000, txt: (clamp(fx.p2, 1000, 20000) / 1000).toFixed(1) + ' kHz', col: '#2ee673', par: 5 },
        { key: 'p3',   lbl: 'DECAY SHAPE',  min: 0,    max: 100,   val: clamp(fx.p3, 0, 100),       def: 50,   txt: Math.round(clamp(fx.p3, 0, 100)) + ' %',     col: '#ff9f1c', par: 7 }
      ];
    }
    if (isAdt) {
      return [
        { key: 'main', lbl: 'ADT WIDTH',    min: 0, max: 100, val: clamp(fx.main, 0, 100), def: 46, txt: Math.round(clamp(fx.main, 0, 100)) + ' %', col: fx.color, par: 2 },
        { key: 'p1',   lbl: 'MOD SPEED',    min: 0, max: 100, val: clamp(fx.p1, 0, 100),   def: 28, txt: Math.round(clamp(fx.p1, 0, 100)) + ' %',   col: '#1ec8ff', par: 1 },
        { key: 'p2',   lbl: 'DOUBLE DELAY', min: 0, max: 100, val: clamp(fx.p2, 0, 100),   def: 40, txt: Math.round(clamp(fx.p2, 0, 100)) + ' %',   col: '#2ee673', par: 5 },
        { key: 'p3',   lbl: 'ADT DEPTH',    min: 0, max: 100, val: clamp(fx.p3, 0, 100),   def: 80, txt: Math.round(clamp(fx.p3, 0, 100)) + ' %',   col: '#ff9f1c', par: 7 }
      ];
    }
    if (isMod) {
      return [
        { key: 'main', lbl: 'MOD DEPTH',    min: 0, max: 100, val: clamp(fx.main, 0, 100), def: 54, txt: Math.round(clamp(fx.main, 0, 100)) + ' %', col: fx.color, par: 2 },
        { key: 'p1',   lbl: 'LFO SPEED',    min: 0, max: 100, val: clamp(fx.p1, 0, 100),   def: 35, txt: Math.round(clamp(fx.p1, 0, 100)) + ' %',   col: '#1ec8ff', par: 1 },
        { key: 'p2',   lbl: 'SWEEP / FREQ', min: 0, max: 100, val: clamp(fx.p2, 0, 100),   def: 50, txt: Math.round(clamp(fx.p2, 0, 100)) + ' %',   col: '#2ee673', par: 5 },
        { key: 'p3',   lbl: 'REGEN / MIX',  min: 0, max: 100, val: clamp(fx.p3, 0, 100),   def: 80, txt: Math.round(clamp(fx.p3, 0, 100)) + ' %',   col: '#ff9f1c', par: 7 }
      ];
    }
    // SMR Reverb (Hall / Plate / EMT / Room / Chamber)
    return [
      { key: 'main', lbl: 'DECAY TIME', min: 0.3,  max: 10.0,  val: clamp(fx.main, 0.3, 10.0),  def: 2.2,  txt: clamp(fx.main, 0.3, 10.0).toFixed(2) + ' s', col: fx.color, par: 2 },
      { key: 'p1',   lbl: 'PRE-DELAY',  min: 0,    max: 200,   val: clamp(fx.p1, 0, 200),       def: 22,   txt: Math.round(clamp(fx.p1, 0, 200)) + ' ms',   col: '#1ec8ff', par: 1 },
      { key: 'p2',   lbl: 'HF CUT',     min: 1500, max: 18000, val: clamp(fx.p2, 1500, 18000),  def: 9500, txt: (clamp(fx.p2, 1500, 18000) / 1000).toFixed(1) + ' kHz', col: '#2ee673', par: 5 },
      { key: 'p3',   lbl: 'EARLY REFL', min: 0,    max: 100,   val: clamp(fx.p3, 0, 100),       def: 58,   txt: Math.round(clamp(fx.p3, 0, 100)) + ' %',    col: '#ff9f1c', par: 7 }
    ];
  }
  if (fx.kind === 'delay') {
    return [
      { key: 'main', lbl: 'DELAY TIME', min: 40, max: 1000, val: fx.main, def: 375, txt: Math.round(fx.main) + ' ms', col: fx.color, par: 2 },
      { key: 'p1',   lbl: 'FEEDBACK',   min: 0,  max: 90,   val: fx.p1,   def: 36,  txt: Math.round(fx.p1) + ' %',   col: '#1ec8ff', par: 1 },
      { key: 'p2',   lbl: 'HI CUT',     min: 1500,max: 16000,val: fx.p2,  def: 4500,txt: (fx.p2 / 1000).toFixed(1) + ' kHz', col: '#2ee673', par: 5 },
      { key: 'p3',   lbl: 'WET MIX',    min: 0,  max: 100,  val: fx.p3,   def: 70,  txt: Math.round(fx.p3) + ' %',   col: '#ff9f1c', par: 7 }
    ];
  }
  if (fx.kind === 'mod') {
    return [
      { key: 'main', lbl: 'MOD DEPTH',  min: 0,  max: 100,  val: fx.main, def: 45,  txt: Math.round(fx.main) + ' %', col: fx.color, par: 2 },
      { key: 'p1',   lbl: 'LFO SPEED',  min: 1,  max: 100,  val: fx.p1,   def: 28,  txt: (0.1 + fx.p1 * 0.08).toFixed(1) + ' Hz', col: '#1ec8ff', par: 1 },
      { key: 'p2',   lbl: 'TONE / CUT', min: 1500,max: 16000,val: fx.p2,  def: 9000,txt: (fx.p2 / 1000).toFixed(1) + ' kHz', col: '#2ee673', par: 5 },
      { key: 'p3',   lbl: 'WET MIX',    min: 0,  max: 100,  val: fx.p3,   def: 65,  txt: Math.round(fx.p3) + ' %',   col: '#ff9f1c', par: 7 }
    ];
  }
  if (fx.kind === 'dyn') {
    const isDeess = fx.dynStyle === 'deess';
    const isLim = fx.dynStyle === 'lim';
    const isComb = fx.dynStyle === 'comb';
    const isAmp = fx.dynStyle === 'amp';
    return [
      { key: 'main', lbl: isDeess ? 'S-REDUCTION' : (isLim ? 'INPUT DRIVE' : (isAmp ? 'PREAMP GAIN' : 'PEAK REDUC')),
        min: 0, max: 100, val: fx.main, def: 48, txt: Math.round(fx.main) + ' %', col: fx.color, par: 2 },
      { key: 'p1',   lbl: isDeess ? 'LOW BAND' : (isComb ? 'RATIO' : (isAmp ? 'TONE STACK' : 'OUT GAIN')),
        min: 0, max: 100, val: fx.p1, def: 50, txt: (isComb ? (1 + fx.p1 * 0.09).toFixed(1) + ':1' : Math.round(fx.p1) + ' %'), col: '#1ec8ff', par: 1 },
      { key: 'p2',   lbl: isDeess ? 'S-FREQ' : (isLim ? 'RELEASE' : 'FOCUS / Q'),
        min: 800, max: 12000, val: fx.p2, def: 4200, txt: (fx.p2 / 1000).toFixed(1) + ' kHz', col: '#2ee673', par: 5 },
      { key: 'p3',   lbl: isLim ? 'CEILING' : 'DRY / WET',
        min: 0, max: 100, val: fx.p3, def: 100, txt: Math.round(fx.p3) + ' %', col: '#ff9f1c', par: 7 }
    ];
  }
  // REVERB
  return [
    { key: 'main', lbl: 'DECAY TIME', min: 0.4, max: 6.0, val: fx.main, def: 2.4, txt: fx.main.toFixed(2) + ' s', col: fx.color, par: 2 },
    { key: 'p1',   lbl: 'PRE-DELAY',  min: 0,   max: 120, val: fx.p1,   def: 28,  txt: Math.round(fx.p1) + ' ms', col: '#1ec8ff', par: 1 },
    { key: 'p2',   lbl: 'HI CUT',     min: 1500,max: 16000,val: fx.p2,  def: 6800,txt: (fx.p2 / 1000).toFixed(1) + ' kHz', col: '#2ee673', par: 5 },
    { key: 'p3',   lbl: 'WET MIX',    min: 0,   max: 100, val: fx.p3,   def: 85,  txt: Math.round(fx.p3) + ' %',  col: '#ff9f1c', par: 7 }
  ];
}

function buildModernDialHtml(meta, size) {
  const t = clamp((meta.val - meta.min) / (meta.max - meta.min), 0, 1);
  const r = size / 2 - 5;
  const cx = size / 2, cy = size / 2;
  const circ = 2 * Math.PI * r;
  const arcLen = circ * 0.75;
  const dash = arcLen * t;
  const rad = (-225 + t * 270) * Math.PI / 180;
  const dotR = r - 10;
  const dx = cx + Math.cos(rad) * dotR;
  const dy = cy + Math.sin(rad) * dotR;

  // 11 modern LED segment çentiği (dış halka)
  let ticks = '';
  for (let i = 0; i <= 10; i++) {
    const a = (-225 + i * 27) * Math.PI / 180;
    const x1 = cx + Math.cos(a) * (r + 3.2), y1 = cy + Math.sin(a) * (r + 3.2);
    const x2 = cx + Math.cos(a) * (r + 0.8), y2 = cy + Math.sin(a) * (r + 0.8);
    const lit = (i / 10) <= t + 0.02;
    ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${lit ? meta.col : '#25384d'}" stroke-width="1.4" stroke-linecap="round"/>`;
  }

  return `
    <div class="fx-dial" data-fxdial="${meta.key}" data-min="${meta.min}" data-max="${meta.max}" data-def="${meta.def}" data-par="${meta.par}" style="--kc:${meta.col}" title="Sürükle · Çift tık: Varsayılan">
      <svg class="fx-dial-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        ${ticks}
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#182636" stroke-width="4.2"
          stroke-dasharray="${arcLen} ${circ}" transform="rotate(135 ${cx} ${cy})" stroke-linecap="round"/>
        <circle class="fx-dial-arc" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${meta.col}" stroke-width="4.2"
          stroke-dasharray="${dash} ${circ}" transform="rotate(135 ${cx} ${cy})" stroke-linecap="round"/>
        <circle cx="${cx}" cy="${cy}" r="${r - 5}" fill="url(#fxDialGrad)" stroke="#2c4159" stroke-width="1.2"/>
        <circle class="fx-dial-dot" cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="2.7" fill="${meta.col}"/>
      </svg>
      <div class="fx-dial-val">${meta.txt}</div>
      <span class="fx-dial-lbl">${meta.lbl}</span>
    </div>`;
}

function buildSlimBar(key, label, val, min, max, txt, col) {
  const pct = clamp((val - min) / (max - min), 0, 1) * 100;
  return `
    <div class="fx-slim" data-fxslim="${key}" data-min="${min}" data-max="${max}" style="--sc:${col || '#1ec8ff'}">
      <div class="fx-slim-top"><span>${label}</span><b>${txt}</b></div>
      <div class="fx-slim-track">
        <div class="fx-slim-fill" style="width:${pct}%"></div>
        <div class="fx-slim-thumb" style="left:${pct}%"></div>
      </div>
    </div>`;
}

/* ---------------- Ana Render ---------------- */
let fxPhoneMode = 'edit'; // 'edit' | 'sends' (yalnızca cep telefonu modunda aktif)
let insPickSide = null;   // null | 'A' | 'B' (GEQ dokunmatik insert hedef modalı)
let srcPickSide = null;   // null | 'L' | 'R' (X32 FX 1-4 bağımsız Source L/R modalı)
let fxInsChBank = 0;      // 0: CH 1–16 | 1: CH 17–32 (X32 32-kanal insert bankası)
let fxSlotPage = 0;       // 0: FX 1–4 | 1: FX 5–8 (X32 8-slot FX ray sayfası)

function getFxSendBanks() {
  const monoCount = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16; // Yalnızca mono enstrüman/mikrofon kanalları
  const banks = [];
  for (let start = 0; start < monoCount; start += 8) {
    const end = Math.min(start + 8, monoCount);
    const ids = [];
    for (let i = start; i < end; i++) ids.push(i);
    banks.push({
      idx: banks.length,
      lbl: `${start + 1}–${end}`,
      sub: 'CH',
      ids
    });
  }
  return banks;
}

NG.renderFx = function() {
  const root = $('#fxScreen');
  if (!root) return;
  syncInitialInsertsOnce();

  const maxFx = Math.max(3, (S.fxRack ? S.fxRack.length - 1 : 3));
  const idx = clamp(S.fxSel || 0, 0, maxFx);
  const fx = S.fxRack[idx];
  ensureFxState(fx);

  const isFront = !!S.fxFrontPanel;
  const isInsert = fx.mode === 'INSERT';
  const isGeq = fx.kind === 'geq';
  const sendBanks = getFxSendBanks();
  if (fxBankIdx >= sendBanks.length) fxBankIdx = 0;
  if (isGeq && fxPhoneMode === 'sends') fxPhoneMode = 'edit';
  root.dataset.fxpm = fxPhoneMode;

  // Sol raydaki her slotun insert bağlantı rozeti
  const slotRouteBadge = (slot) => {
    if (slot.mode !== 'INSERT') return slot.sub;
    if (slot.dual) return `A:${formatInsertShort(slot.insertA)} · B:${formatInsertShort(slot.insertB)}`;
    return 'INS → ' + formatInsertShort(slot.insertA);
  };

  let bodyHtml = '';

  if (isFront) {
    /* ===== 1) FRONT PANEL (12 GERÇEK İNCE PARAMETRE + 4 ANAHTAR) ===== */
    bodyHtml = `
      <section class="fx-fp-shell">
        <div class="fx-fp-head">
          <div>
            <b>${fx.code} · ${fx.name} — FRONT PANEL</b>
            <span>Gerçek XR18 ince parametreleri (/fx/${idx + 1}/par/01..16) · Çift tıkla varsayılana dön</span>
          </div>
          <div class="fx-fp-head-acts">
            <button type="button" class="fx-btn-sm" id="fxFpReset">↺ VARSAYILAN</button>
          </div>
        </div>

        <div class="fx-fp-grid">
          ${fx.ext.map((item, k) => {
            const pct = clamp((item.val - item.min) / (item.max - item.min), 0, 1) * 100;
            const valStr = (item.dec ? Number(item.val).toFixed(item.dec) : Math.round(item.val)) + item.unit;
            return `
              <div class="fx-fp-cell" data-fpidx="${k}" title="Sürükle · Çift tık: Varsayılan">
                <div class="fx-fp-ctop"><span>${item.lbl}</span><b>${valStr}</b></div>
                <div class="fx-fp-ctrack">
                  <div class="fx-fp-cfill" style="width:${pct}%"></div>
                  <div class="fx-fp-cthumb" style="left:${pct}%"></div>
                </div>
              </div>`;
          }).join('')}
        </div>

        ${fx.switches.length ? `<div class="fx-fp-switches">
          ${fx.switches.map((sw, k) => `
            <button type="button" class="fx-fp-sw ${sw.on ? 'on' : ''}" data-fpsw="${k}">
              <i></i>
              <div><small>${sw.on ? 'ACTIVE' : 'OFF'}</small><span>${sw.lbl}</span></div>
            </button>
          `).join('')}
        </div>` : ''}
      </section>`;
  } else if (isGeq) {
    /* ===== 2) 31-BANT DOKUNMATİK GEQ / DUAL GEQ / TruEQ ===== */
    const activeSide = fx.dual ? (fx.geqSide || 'A') : 'A';
    const bands = activeSide === 'B' ? fx.geqB : fx.geqA;
    const targets = getAllInsertTargetKeys();
    const selTargetA = fx.insertA || '';
    const selTargetB = fx.insertB || '';

    bodyHtml = `
      <section class="fx-geq-shell">
        <div class="fx-geq-toolbar">
          ${fx.dual ? `
            <div class="fx-seg">
              <button type="button" class="${activeSide === 'A' ? 'on' : ''}" data-geqside="A">SIDE A (L) · ${formatInsertShort(selTargetA)}</button>
              <button type="button" class="${activeSide === 'B' ? 'on' : ''}" data-geqside="B">SIDE B (R) · ${formatInsertShort(selTargetB)}</button>
            </div>
            <button type="button" class="fx-btn-sm ${fx.geqLink ? 'on-am' : ''}" id="fxGeqLink">LINK A=B</button>
          ` : `<span class="fx-geq-tag">31-BAND STEREO GEQ · ${formatInsertShort(selTargetA)}</span>`}
          <button type="button" class="fx-btn-sm ${fx.geqRta !== false ? 'on-cy' : ''}" id="fxGeqRta">RTA</button>
          <button type="button" class="fx-btn-sm" id="fxGeqFlat">↺ FLAT 0 dB</button>
          <div class="fx-geq-readout" id="fxGeqReadout">${activeGeqReadout || 'PARMAKLA ÇİZ · ±15 dB'}</div>
        </div>

        <div class="fx-geq-stage" id="fxGeqStage">
          <canvas class="fx-geq-rta" id="fxGeqRtaCanvas"></canvas>
          <div class="fx-geq-zero"><span>0 dB</span></div>
          <div class="fx-geq-bands" id="fxGeqBands">
            ${GEQ_FREQS.map((fq, bi) => {
              const db = bands[bi] || 0;
              const pct = clamp((db + 15) / 30, 0, 1) * 100;
              const isCut = db < -0.2, isBoost = db > 0.2;
              const fillBot = db >= 0 ? 50 : pct;
              const fillH = Math.abs(pct - 50);
              return `
                <div class="fx-gb ${isCut ? 'cut' : (isBoost ? 'boost' : '')}" data-gbi="${bi}">
                  <div class="fx-gb-val">${Math.abs(db) < 0.2 ? '' : (db > 0 ? '+' : '') + db.toFixed(0)}</div>
                  <div class="fx-gb-track">
                    <div class="fx-gb-fill" style="bottom:${fillBot}%;height:${fillH}%"></div>
                    <div class="fx-gb-thumb" style="bottom:${pct}%"></div>
                  </div>
                  <div class="fx-gb-hz">${fq}</div>
                </div>`;
            }).join('')}
          </div>
        </div>

        <div class="fx-geq-route">
          <div class="fx-ins-mini">
            <label>${fx.dual ? 'SIDE A (L) INSERT:' : 'STEREO INSERT HEDEFİ:'}</label>
            <button type="button" class="fx-ins-pickbtn ${selTargetA ? 'linked' : ''}" data-insopen="A">
              <span>${(targets.find(t => t.key === selTargetA) || { label: '— OFF —' }).label}</span>
              <em>▾</em>
            </button>
          </div>
          ${fx.dual ? `
            <div class="fx-ins-mini">
              <label>SIDE B (R) INSERT:</label>
              <button type="button" class="fx-ins-pickbtn ${selTargetB ? 'linked' : ''}" data-insopen="B">
                <span>${(targets.find(t => t.key === selTargetB) || { label: '— OFF —' }).label}</span>
                <em>▾</em>
              </button>
            </div>` : ''}
          <button type="button" class="fx-btn-sm ${fx.active ? 'on-gr' : 'on-rd'}" id="fxGeqActiveBtn">${fx.active ? '● GEQ IN' : '○ BYPASS'}</button>
        </div>
      </section>`;
  } else {
    /* ===== 3) QUICK VIEW (REVERB / DELAY / MOD / DYNAMICS — A&H CQ/SQ STİLİ) ===== */
    const dials = getMain4Meta(fx);
    const presets = PRESETS_BY_KIND[fx.kind] || PRESETS_BY_KIND.reverb;
    const curBank = sendBanks[fxBankIdx] || sendBanks[0];
    const chList = curBank ? curBank.ids : [0, 1, 2, 3, 4, 5, 6, 7];
    const retDb = (typeof G.fxDb[idx] === 'number') ? G.fxDb[idx] : -99;
    const retTxt = retDb <= -95 ? '-∞ dB' : ((retDb > 0 ? '+' : '') + retDb.toFixed(1) + ' dB');

    // Alt alan: SEND modunda 17 kanal faderları, INSERT modunda Stereo / Dual A/B tek-dokunuş hedef ızgarası
    let bottomHtml = '';
    if (isInsert) {
      const caps = NG.getMixerCaps ? NG.getMixerCaps() : { monoCh: 16, buses: 6 };
      if (fxInsChBank * 16 >= caps.monoCh) fxInsChBank = 0;
      const quickOutKeys = ['', 'main', ...Array.from({ length: caps.buses }, (_, bi) => 'bus:' + bi)];
      const chStart = fxInsChBank * 16;
      const chEnd = Math.min(caps.monoCh, chStart + 16);
      const chListBank = Array.from({ length: chEnd - chStart }, (_, offset) => {
        const ci = chStart + offset;
        const c = S.ch[ci];
        const code = 'CH' + String(ci + 1).padStart(2, '0');
        return { key: 'ch:' + ci, code, name: (c && c.name) ? c.name : code, col: (c && c.color) || '#2ee673' };
      });
      const bankTabsHtml = caps.monoCh > 16 ? `
        <div class="fx-ins-btabs">
          <button type="button" class="fx-ins-btab ${fxInsChBank === 0 ? 'on' : ''}" data-insbank="0">CH 1–16</button>
          <button type="button" class="fx-ins-btab ${fxInsChBank === 1 ? 'on' : ''}" data-insbank="1">CH 17–${caps.monoCh}</button>
        </div>` : '';
      const mkSideBox = (side, title, curKey) => `
        <div class="fx-ins-card">
          <div class="fx-ins-chead">
            <b>${title}</b>
            <span class="fx-ins-cur ${curKey ? 'linked' : ''}">${curKey ? ('BAĞLI: ' + formatInsertShort(curKey)) : 'ATAMA YOK'}</span>
          </div>
          <div class="fx-ins-sublbl">ANA ÇIKIŞ &amp; MONİTÖR BUS (1–${caps.buses})</div>
          <div class="fx-ins-chips out-row">
            ${quickOutKeys.map(k => `
              <button type="button" class="fx-ins-chip ${curKey === k ? 'on' : ''} ${k === '' ? 'is-off' : ''}" data-inschip="${side}|${k}">
                ${k === '' ? '✕ OFF' : formatInsertShort(k)}
              </button>`).join('')}
          </div>
          <div class="fx-ins-subrow">
            <span class="fx-ins-sublbl">GİRİŞ KANALLARI (CH${String(chStart + 1).padStart(2, '0')}–CH${String(chEnd).padStart(2, '0')})</span>
            ${bankTabsHtml}
          </div>
          <div class="fx-ins-chgrid">
            ${chListBank.map(ch => `
              <button type="button" class="fx-ins-chbtn ${curKey === ch.key ? 'on' : ''}" data-inschip="${side}|${ch.key}" style="--cc:${ch.col}">
                <b>${ch.code}</b>
                <span>${ch.name}</span>
              </button>`).join('')}
          </div>
        </div>`;

      bottomHtml = `
        <section class="fx-ins-panel ${fx.dual ? 'is-dual' : ''}">
          ${fx.dual
            ? mkSideBox('A', 'SIDE A (SOL) INSERT', fx.insertA || '') + mkSideBox('B', 'SIDE B (SAĞ) INSERT', fx.insertB || '')
            : mkSideBox('A', 'STEREO INSERT HEDEFİ (LR / BUS / CH)', fx.insertA || '')}
        </section>`;
    } else {
      bottomHtml = `
        <section class="fx-sends-card">
          <div class="fx-send-side">
            ${sendBanks.map(b => `<button type="button" class="fx-ss-btn ${fxBankIdx === b.idx ? 'on' : ''}" data-fxbank="${b.idx}">CH ${b.lbl}</button>`).join('')}
            <button type="button" class="fx-ss-btn danger" id="fxSendClear">SEND -∞</button>
          </div>
          <div class="fx-faders-grid">
            ${chList.map(chIdx => {
              const c = S.ch[chIdx];
              const sd = c.sends.fx[idx];
              const t = sd.db <= -99 ? 0 : (NG.xr18 ? NG.xr18.faderDbToFloat(sd.db) : clamp((sd.db + 60) / 70, 0, 1));
              const col = c.color || '#2ee673';
              const code = NG.chCode ? NG.chCode(chIdx) : ('CH' + String(chIdx + 1).padStart(2, '0'));
              return `
                <div class="fx-fstrip" style="--sc:${col}">
                  <div class="fx-fs-hdr" title="${c.name}">${c.name}</div>
                  <div class="fx-fs-track" data-fxsendch="${chIdx}">
                    <div class="fx-fs-groove"><div class="fx-fs-fill" style="height:${t * 100}%"></div></div>
                    <div class="fx-fs-cap" style="top:${(1 - t) * 86 + 7}%"></div>
                  </div>
                  <div class="fx-fs-val">${sd.db <= -99 ? '-∞' : sd.db.toFixed(1)}</div>
                  <div class="fx-fs-code">${code}</div>
                </div>`;
            }).join('')}
          </div>
        </section>`;
    }

    bodyHtml = `
      <section class="fx-hero-card">
        <svg width="0" height="0" style="position:absolute">
          <defs>
            <radialGradient id="fxDialGrad" cx="35%" cy="28%" r="72%">
              <stop offset="0%" stop-color="#3c4b5c"/>
              <stop offset="48%" stop-color="#1b2634"/>
              <stop offset="100%" stop-color="#090f17"/>
            </radialGradient>
          </defs>
        </svg>

        <div class="fx-dials-zone">
          <div class="fx-dials-row">
            ${buildModernDialHtml(dials[0], 86)}
            ${buildModernDialHtml(dials[1], 70)}
            ${buildModernDialHtml(dials[2], 70)}
            ${buildModernDialHtml(dials[3], 70)}
          </div>
          <div class="fx-hero-acts">
            ${fx.tap ? `<button type="button" class="fx-btn-sm on-cy" id="fxTapBtn">⏱ TAP · ${tapBpm} BPM</button>` : ''}
            <button type="button" class="fx-btn-sm ${fx.active ? 'on-gr' : 'on-rd'}" id="fxQuickBypass">${fx.active ? '● FX ACTIVE' : '○ BYPASS'}</button>
            <button type="button" class="fx-btn-sm ${fx.mute ? 'on-rd' : ''}" id="fxQuickMute">${fx.mute ? '🔇 MUTED' : '🔇 FX MUTE'}</button>
            <button type="button" class="fx-btn-sm" id="fxQuickReset" title="Efekti varsayılan ayarlara sıfırla">↺ RESET</button>
          </div>
        </div>

        <div class="fx-vis-zone">
          <div class="fx-preset-row">
            ${presets.map(pr => `<button type="button" class="fx-pbtn ${fx.preset === pr.name ? 'on' : ''}" data-fxpr="${pr.name}">${pr.name}</button>`).join('')}
          </div>
          <div class="fx-canvas-box">
            <span class="fx-canvas-badge">${fx.name} · ${fx.preset || fx.sub}</span>
            <canvas id="fxAnimCanvas"></canvas>
          </div>
        </div>
      </section>

      <div class="fx-sliders-bar">
        ${buildSlimBar('damp', fx.kind === 'dyn' ? 'TUBE / WARM' : 'HI DAMP', fx.damp, 0, 100, Math.round(fx.damp) + '%', '#c97aff')}
        ${buildSlimBar('lc', 'LOW CUT', fx.lc, 20, 500, Math.round(fx.lc) + ' Hz', '#2ee673')}
        ${buildSlimBar('width', 'STEREO WIDTH', fx.width, 0, 150, Math.round(fx.width) + '%', '#1ec8ff')}
        ${isInsert
          ? buildSlimBar('p3', 'PARALLEL MIX', fx.p3, 0, 100, Math.round(fx.p3) + '%', '#ff9f1c')
          : buildSlimBar('ret', 'FX RETURN', clamp(retDb, -60, 10), -60, 10, retTxt, '#ff9f1c')}
      </div>
      ${bottomHtml}`;
  }

  /* ===== Efekt Kataloğu Seçici Modalı ===== */
  const isQu24Fx = S.mixer === 'qu24';
  const activeCat = getActiveFxCatalog();
  const catCount = id => activeCat.filter(item => item.cat === id).length;
  const catTabs = isQu24Fx
    ? [
        { id: 'reverb', lbl: `iLIVE REVERB & GATED (${catCount('reverb')})` },
        { id: 'delay',  lbl: `TAP DELAY (${catCount('delay')})` },
        { id: 'mod',    lbl: `ADT & MODULATION (${catCount('mod')})` }
      ]
    : [
        { id: 'reverb', lbl: `REVERB (${catCount('reverb')})` },
        { id: 'dlymod', lbl: `DELAY & MOD (${catCount('dlymod')})` },
        { id: 'geq',    lbl: `GEQ / TruEQ (${catCount('geq')})` },
        { id: 'dyn',    lbl: `DYNAMICS & AMP (${catCount('dyn')})` }
      ];
  if (!catTabs.some(t => t.id === pickerCat)) pickerCat = catTabs[0].id;
  const filteredCatalog = activeCat.filter(item => item.cat === pickerCat);
  const activeTypeId = isQu24Fx ? fx.quTypeId : fx.xrTypeId;
  const pickerHtml = pickerOpen ? `
    <div class="fx-picker-backdrop" id="fxPickerBackdrop">
      <div class="fx-picker-modal">
        <div class="fx-pk-head">
          <div>
            <b>${fx.code} · ${isQu24Fx ? 'A&H QU-24 iLIVE RACKEXTRA FX SEÇ' : (S.mixer === 'x32' ? 'X32 EFEKT TİPİ SEÇ' : 'XR18 EFEKT TİPİ SEÇ') + ` (/fx/${idx + 1}/type)`}</b>
            <span>${isQu24Fx ? 'Allen & Heath Qu-24 gerçek ROM FX kütüphanesi (SMR Live, EMT 250, Hall 480, Tap Delay, ADT Classic)' : 'Gerçek Behringer efekt motoru kataloğu · Send veya Insert otomatik önerilir'}</span>
          </div>
          <button type="button" class="fx-btn-sm" id="fxPickerClose">✕ KAPAT</button>
        </div>
        <div class="fx-pk-tabs">
          ${catTabs.map(ct => `<button type="button" class="fx-pk-tab ${pickerCat === ct.id ? 'on' : ''}" data-pkcat="${ct.id}">${ct.lbl}</button>`).join('')}
        </div>
        <div class="fx-pk-grid">
          ${filteredCatalog.map(item => `
            <button type="button" class="fx-pk-item ${activeTypeId === item.id ? 'on' : ''}" data-pkid="${item.id}" style="--ic:${item.color}">
              <div class="fx-pk-itop">
                <b>${item.name}</b>
                <div class="fx-pk-badges">
                  ${item.tap ? '<span class="fx-pk-tag tap">⏱ TAP</span>' : ''}
                  <span class="fx-pk-tag ${item.defMode === 'INSERT' ? 'ins' : 'snd'}">${item.dual ? 'DUAL ' : ''}${item.defMode}</span>
                </div>
              </div>
              <small>${item.sub}</small>
            </button>`).join('')}
        </div>
      </div>
    </div>` : '';

  const phoneRailHtml = `
    <aside class="fx-phone-rail" style="--fc:${fx.color}">
      <button type="button" class="fx-pr-edit ${fxPhoneMode === 'edit' ? 'on' : ''}" data-fxpm="edit">
        <i>🎛</i><span>FX<br>DÜZENLE</span>
      </button>
      ${!isGeq ? `
        <div class="fx-pr-title">${isInsert ? 'INSERT<br>HEDEFİ' : 'EFEKTİ<br>KANALA<br>UYGULA'}</div>
        ${isInsert ? `
          <button type="button" class="fx-pr-bank ${fxPhoneMode === 'sends' ? 'on' : ''}" data-fxpm="sends">
            <b>🔌 HEDEF</b><small>LR/BUS/CH</small>
          </button>
        ` : sendBanks.map(b => `
          <button type="button" class="fx-pr-bank ${fxPhoneMode === 'sends' && fxBankIdx === b.idx ? 'on' : ''}" data-fxpbank="${b.idx}">
            <b>${b.lbl}</b><small>${b.sub}</small>
          </button>
        `).join('')}
      ` : ''}
    </aside>`;

  /* ===== GEQ Dokunmatik Insert Hedef Seçici Modalı ===== */
  let insModalHtml = '';
  if (insPickSide === 'A' || insPickSide === 'B') {
    const caps = NG.getMixerCaps ? NG.getMixerCaps() : { monoCh: 16, buses: 6 };
    if (fxInsChBank * 16 >= caps.monoCh) fxInsChBank = 0;
    const curInsKey = insPickSide === 'B' ? (fx.insertB || '') : (fx.insertA || '');
    const modalTitle = fx.dual
      ? (insPickSide === 'B' ? `${fx.code} · SIDE B (R) INSERT` : `${fx.code} · SIDE A (L) INSERT`)
      : `${fx.code} · INSERT HEDEFİ SEÇ (LR / BUS / CH)`;
    const quickOutKeys = ['', 'main', ...Array.from({ length: caps.buses }, (_, bi) => 'bus:' + bi)];
    const chStart = fxInsChBank * 16;
    const chEnd = Math.min(caps.monoCh, chStart + 16);
    const chListBank = Array.from({ length: chEnd - chStart }, (_, offset) => {
      const ci = chStart + offset;
      const c = S.ch[ci];
      const code = 'CH' + String(ci + 1).padStart(2, '0');
      return { key: 'ch:' + ci, code, name: (c && c.name) ? c.name : code, col: (c && c.color) || '#2ee673' };
    });
    const bankTabsHtml = caps.monoCh > 16 ? `
      <div class="fx-ins-btabs">
        <button type="button" class="fx-ins-btab ${fxInsChBank === 0 ? 'on' : ''}" data-insbank="0">CH 1–16</button>
        <button type="button" class="fx-ins-btab ${fxInsChBank === 1 ? 'on' : ''}" data-insbank="1">CH 17–${caps.monoCh}</button>
      </div>` : '';
    insModalHtml = `
      <div class="fx-picker-backdrop" id="fxInsBackdrop">
        <div class="fx-picker-modal fx-ins-modal">
          <div class="fx-pk-head">
            <div>
              <b>${modalTitle}</b>
              <span>Tek dokunuşla atanır · OFF ile kaldırılır</span>
            </div>
            <button type="button" class="fx-btn-sm" id="fxInsClose">✕ KAPAT</button>
          </div>
          <div class="fx-ins-sublbl">ANA ÇIKIŞ &amp; MONİTÖR BUS (1–${caps.buses})</div>
          <div class="fx-ins-chips out-row">
            ${quickOutKeys.map(k => `
              <button type="button" class="fx-ins-chip ${curInsKey === k ? 'on' : ''} ${k === '' ? 'is-off' : ''}" data-insmodal="${insPickSide}|${k}">
                ${k === '' ? '✕ OFF' : formatInsertShort(k)}
              </button>`).join('')}
          </div>
          <div class="fx-ins-subrow">
            <span class="fx-ins-sublbl">GİRİŞ KANALLARI (CH${String(chStart + 1).padStart(2, '0')}–CH${String(chEnd).padStart(2, '0')})</span>
            ${bankTabsHtml}
          </div>
          <div class="fx-ins-chgrid fx-ins-modal-chgrid">
            ${chListBank.map(ch => `
              <button type="button" class="fx-ins-chbtn ${curInsKey === ch.key ? 'on' : ''}" data-insmodal="${insPickSide}|${ch.key}" style="--cc:${ch.col}">
                <b>${ch.code}</b>
                <span>${ch.name}</span>
              </button>`).join('')}
          </div>
        </div>
      </div>`;
  }

  // X32 FX 1-4 L/R kaynak seçim modalı
  let srcModalHtml = '';
  if (srcPickSide === 'L' || srcPickSide === 'R') {
    const curBus = srcPickSide === 'R' ? (fx.srcR ?? (13 + (idx % 4))) : (fx.srcL ?? (13 + (idx % 4)));
    srcModalHtml = `
      <div class="fx-picker-backdrop" id="fxSrcBackdrop">
        <div class="fx-picker-modal fx-ins-modal" style="width:540px">
          <div class="fx-pk-head">
            <div>
              <b>${fx.code} · X32 SOURCE ${srcPickSide === 'L' ? 'L (LEFT)' : 'R (RIGHT)'}</b>
              <span>/fx/${idx + 1}/source/${srcPickSide.toLowerCase()} · MixBus 1–16</span>
            </div>
            <button type="button" class="fx-btn-sm" id="fxSrcClose">✕ KAPAT</button>
          </div>
          <div class="fx-ins-chips out-row" style="grid-template-columns:repeat(4,minmax(0,1fr))">
            ${Array.from({ length: 16 }, (_, bi) => {
              const bNum = bi + 1;
              return `<button type="button" class="fx-ins-chip ${curBus === bNum ? 'on' : ''}" data-fxsrcpick="${srcPickSide}|${bNum}">BUS ${bNum}</button>`;
            }).join('')}
          </div>
        </div>
      </div>`;
  }

  const has8Fx = S.fxRack.length > 4;
  if (!has8Fx) fxSlotPage = 0;
  else fxSlotPage = idx >= 4 ? 1 : 0;
  const visibleSlots = has8Fx
    ? S.fxRack.map((slot, k) => ({ slot, k })).slice(fxSlotPage * 4, fxSlotPage * 4 + 4)
    : S.fxRack.map((slot, k) => ({ slot, k }));
  const isX32 = S.mixer === 'x32';
  const isInsOnly = !!fx.insertOnly || idx >= 4;
  if (isInsOnly && fx.mode !== 'INSERT') fx.mode = 'INSERT';
  const curSrcL = fx.srcL ?? (13 + (idx % 4));
  const curSrcR = fx.srcR ?? (13 + (idx % 4));

  root.innerHTML = `
    ${phoneRailHtml}
    <aside class="fx-slots-rail ${has8Fx ? 'has-8' : ''}">
      ${has8Fx ? `
        <div class="fx-rail-pages">
          <button type="button" class="${fxSlotPage === 0 ? 'on' : ''}" data-fxpage="0">FX 1–4<small>SND/INS</small></button>
          <button type="button" class="${fxSlotPage === 1 ? 'on' : ''}" data-fxpage="1">FX 5–8<small>INS L/R</small></button>
        </div>` : ''}
      ${visibleSlots.map(({ slot, k }) => {
        ensureFxState(slot);
        const isIns = slot.mode === 'INSERT' || slot.insertOnly || k >= 4;
        const lrSub = (isX32 && !isIns)
          ? `L:B${slot.srcL ?? (13 + (k % 4))} · R:B${slot.srcR ?? (13 + (k % 4))}`
          : slotRouteBadge(slot);
        return `
          <div class="fx-slot-card ${k === idx ? 'sel' : ''} ${slot.mute ? 'is-muted' : ''} ${!slot.active ? 'is-byp' : ''}" data-fxsel="${k}" style="--fc:${slot.color}">
            <div class="fx-sc-head">
              <span>${slot.code}</span>
              <em class="fx-sc-mode ${isIns ? 'ins' : 'snd'}">${isIns ? (slot.dual ? 'INS A/B' : 'INSERT') : 'SEND'}</em>
              <i class="fx-sc-led"></i>
            </div>
            <div class="fx-sc-banner">
              <b>${slot.name}</b>
              <span>${lrSub}</span>
            </div>
            <div class="fx-sc-meters">
              <div class="fx-sc-mbar"><u data-fxm="L${k}" style="width:20%"></u></div>
              <div class="fx-sc-mbar"><u data-fxm="R${k}" style="width:18%"></u></div>
            </div>
            <div class="fx-sc-btns">
              <button type="button" class="fx-sc-btn ${slot.active ? 'on' : ''}" data-fxact="${k}">${slot.active ? 'ON' : 'BYP'}</button>
              <button type="button" class="fx-sc-btn ${slot.mute ? 'mute-on' : ''}" data-fxmute="${k}">MUTE</button>
            </div>
          </div>`;
      }).join('')}
    </aside>

    <div class="fx-main-area" style="--fc:${fx.color}">
      <div class="fx-topbar">
        <div class="fx-tb-title">
          <span class="fx-tb-code">${fx.code}</span>
          <b>${fx.name}</b>
          <small>${isInsert ? (fx.dual ? 'DUAL INSERT (L/R)' : 'STEREO INSERT') : 'SEND / RETURN'}</small>
        </div>
        <div class="fx-pick-well">
          <button type="button" class="fx-pick-cta" id="fxOpenPicker" title="Efekt motoru seç">
            <i>🎛</i>
            <span>EFEKT SEÇ</span>
            <em>▾</em>
          </button>
        </div>
        <button type="button" class="fx-lib-cta" id="fxOpenLib" title="Hazır FX Presetleri &amp; Kendi FX Ayarını Kaydet">📚 FX LIB</button>
        ${isX32 && !isInsert && !isInsOnly ? `
          <div class="fx-lr-src">
            <button type="button" data-fxsrcopen="L" title="X32 FX Source L">L:<b>B${curSrcL}</b></button>
            <button type="button" data-fxsrcopen="R" title="X32 FX Source R">R:<b>B${curSrcR}</b></button>
          </div>` : ''}
        ${isInsOnly ? `
          <span class="fx-insonly-tag">INSERT ONLY (L/R)</span>
        ` : `
          <div class="fx-mode-seg" title="/fx/${idx + 1}/insert modu">
            <button type="button" class="${!isInsert ? 'on-snd' : ''}" data-fxmode="SEND">SEND</button>
            <button type="button" class="${isInsert ? 'on-ins' : ''}" data-fxmode="INSERT">INSERT</button>
          </div>
        `}
        <button type="button" class="fx-btn-sm ${isFront ? 'on-am' : ''}" id="fxToggleFront">⚙ FRONT PANEL</button>
        <button type="button" class="fx-btn-sm" id="fxBackProc">◀ PROCESSING</button>
      </div>
      ${bodyHtml}
    </div>
    ${pickerHtml}
    ${insModalHtml}
    ${srcModalHtml}
  `;

  wireFxEvents(root, idx);
  refreshFxAnimDom();
  startFxAnimLoop();
};

/* ---------------- Etkileşim & Olay Bağlamaları ---------------- */
function wireFxEvents(root, idx) {
  const fx = S.fxRack[idx];

  // Telefon Sol Ray: FX DÜZENLE <-> EFEKTİ KANALA UYGULA (1-8 / 9-16 / 17-24 / INSERT)
  $$('[data-fxpm]', root).forEach(b => b.onclick = () => {
    const nextPm = b.dataset.fxpm === 'sends' ? 'sends' : 'edit';
    fxPhoneMode = nextPm;
    if (nextPm === 'sends') S.fxFrontPanel = false;
    NG.renderFx();
  });
  $$('[data-fxpbank]', root).forEach(b => b.onclick = () => {
    fxBankIdx = +b.dataset.fxpbank || 0;
    S.fxFrontPanel = false;
    fxPhoneMode = 'sends';
    NG.renderFx();
  });

  // X32 8-slot sayfa değiştirici (FX 1–4 | FX 5–8) & Source L/R seçici
  $$('[data-fxpage]', root).forEach(b => b.onclick = () => {
    const pg = +b.dataset.fxpage || 0;
    fxSlotPage = pg;
    S.fxSel = pg === 1 ? Math.min(S.fxRack.length - 1, 4) : 0;
    pickerOpen = false;
    insPickSide = null;
    srcPickSide = null;
    NG.renderFx();
  });
  $$('[data-fxsrcopen]', root).forEach(b => b.onclick = () => {
    srcPickSide = b.dataset.fxsrcopen === 'R' ? 'R' : 'L';
    NG.renderFx();
  });
  const srcClose = $('#fxSrcClose', root);
  if (srcClose) srcClose.onclick = () => { srcPickSide = null; NG.renderFx(); };
  const srcBd = $('#fxSrcBackdrop', root);
  if (srcBd) srcBd.onclick = e => { if (e.target === srcBd) { srcPickSide = null; NG.renderFx(); } };
  $$('[data-fxsrcpick]', root).forEach(b => b.onclick = () => {
    const [side, busStr] = b.dataset.fxsrcpick.split('|');
    const bNum = +busStr || 13;
    if (side === 'R') fx.srcR = bNum;
    else fx.srcL = bNum;
    if (NG.MixerBridge && NG.MixerBridge.setFxSourceLR) {
      NG.MixerBridge.setFxSourceLR(idx, side === 'L' ? bNum : undefined, side === 'R' ? bNum : undefined);
    }
    srcPickSide = null;
    NG.renderFx();
  });

  // Sol ray slot seçimi
  $$('[data-fxsel]', root).forEach(el => el.onclick = e => {
    if (e.target.closest('[data-fxact],[data-fxmute]')) return;
    S.fxSel = +el.dataset.fxsel;
    pickerOpen = false;
    insPickSide = null;
    NG.renderFx();
  });

  // Sol ray ON/BYP & MUTE
  $$('[data-fxact]', root).forEach(b => b.onclick = e => {
    e.stopPropagation();
    const k = +b.dataset.fxact;
    const sl = S.fxRack[k];
    sl.active = !sl.active;
    if (sl.mode === 'INSERT') {
      [sl.insertA, sl.insertB].forEach((tk, si) => {
        const tObj = getInsertTargetObj(tk);
        if (tObj && tObj.obj && tObj.obj.insSlot === k) {
          tObj.obj.insOn = sl.active;
          if (NG.MixerBridge) NG.MixerBridge.setChannelInsert(tObj.idx, sl.active, k, tObj.kind, si);
        }
      });
    } else if (NG.MixerBridge) {
      NG.MixerBridge.setStripMute('fx', k, !sl.active || sl.mute);
    }
    if (NG.renderAll) NG.renderAll();
    NG.renderFx();
  });

  $$('[data-fxmute]', root).forEach(b => b.onclick = e => {
    e.stopPropagation();
    const k = +b.dataset.fxmute;
    S.fxRack[k].mute = !S.fxRack[k].mute;
    if (k < 4) {
      G.fxMute[k] = S.fxRack[k].mute;
      if (NG.MixerBridge) NG.MixerBridge.setStripMute('fx', k, G.fxMute[k]);
    }
    if (NG.renderAll) NG.renderAll();
    NG.renderFx();
  });

  // Üst bar: Efekt Seçici Modalı & FX Kütüphanesi (FX LIB)
  const openLib = $('#fxOpenLib', root);
  if (openLib) openLib.onclick = () => {
    if (NG.FxLibrary && typeof NG.FxLibrary.open === 'function') {
      NG.FxLibrary.open({ slotIdx: idx });
    }
  };
  const openPk = $('#fxOpenPicker', root);
  if (openPk) openPk.onclick = () => {
    const curCat = findCatalogById(S.mixer === 'qu24' ? fx.quTypeId : fx.xrTypeId);
    pickerCat = curCat ? curCat.cat : 'reverb';
    pickerOpen = true;
    NG.renderFx();
  };
  const closePk = $('#fxPickerClose', root);
  if (closePk) closePk.onclick = () => { pickerOpen = false; NG.renderFx(); };
  const bdPk = $('#fxPickerBackdrop', root);
  if (bdPk) bdPk.onclick = e => { if (e.target === bdPk) { pickerOpen = false; NG.renderFx(); } };
  $$('[data-pkcat]', root).forEach(b => b.onclick = () => { pickerCat = b.dataset.pkcat; NG.renderFx(); });
  $$('[data-pkid]', root).forEach(b => b.onclick = () => selectFxType(idx, +b.dataset.pkid));

  // Üst bar: SEND / INSERT modu
  $$('[data-fxmode]', root).forEach(b => b.onclick = () => {
    const nextMode = b.dataset.fxmode;
    if (fx.mode === nextMode) return;
    fx.mode = nextMode;
    if (NG.MixerBridge) NG.MixerBridge.setFxInsertMode(idx, nextMode === 'INSERT');
    NG.renderFx();
  });

  // Front Panel / Quick View
  const togFp = $('#fxToggleFront', root);
  if (togFp) togFp.onclick = () => { S.fxFrontPanel = !S.fxFrontPanel; if (S.fxFrontPanel) fxPhoneMode = 'edit'; NG.renderFx(); };
  const backBtn = $('#fxBackProc', root);
  if (backBtn) backBtn.onclick = () => NG.setScreen('processing');

  // Quick Bypass, FX Mute & Reset
  const qByp = $('#fxQuickBypass', root);
  if (qByp) qByp.onclick = () => {
    fx.active = !fx.active;
    if (fx.mode === 'INSERT') {
      [fx.insertA, fx.insertB].forEach((tk, si) => {
        const tObj = getInsertTargetObj(tk);
        if (tObj && tObj.obj && tObj.obj.insSlot === idx) {
          tObj.obj.insOn = fx.active;
          if (NG.MixerBridge) NG.MixerBridge.setChannelInsert(tObj.idx, fx.active, idx, tObj.kind, si);
        }
      });
    } else if (NG.MixerBridge) {
      NG.MixerBridge.setStripMute('fx', idx, !fx.active || fx.mute);
    }
    if (NG.renderAll) NG.renderAll();
    NG.renderFx();
  };
  const qMute = $('#fxQuickMute', root);
  if (qMute) qMute.onclick = () => {
    fx.mute = !fx.mute;
    if (idx < 4) {
      G.fxMute[idx] = fx.mute;
      if (NG.MixerBridge) NG.MixerBridge.setStripMute('fx', idx, G.fxMute[idx]);
    }
    if (NG.renderAll) NG.renderAll();
    NG.renderFx();
  };
  const qReset = $('#fxQuickReset', root);
  if (qReset) qReset.onclick = () => {
    selectFxType(idx, fx.xrTypeId);
  };

  // Front Panel 12 kaydırıcı + 4 anahtar (DOM yıkmadan akıcı sürükleme)
  $$('[data-fpidx]', root).forEach(cell => {
    const k = +cell.dataset.fpidx;
    const item = fx.ext[k];
    let dragging = false;
    const applyT = t => {
      const raw = item.min + t * (item.max - item.min);
      item.val = item.dec ? Number(raw.toFixed(item.dec)) : Math.round(raw);
      const fill = $('.fx-fp-cfill', cell);
      const th = $('.fx-fp-cthumb', cell);
      const valB = $('.fx-fp-ctop b', cell);
      if (fill) fill.style.width = (t * 100) + '%';
      if (th) th.style.left = (t * 100) + '%';
      if (valB) valB.textContent = (item.dec ? item.val.toFixed(item.dec) : Math.round(item.val)) + item.unit;
      // Temel alanlarla senkron
      if (item.key === 'decay' || item.key === 'time' || item.key === 'depth' || item.key === 'thr') fx.main = item.val;
      if (item.key === 'predelay' || item.key === 'fbL' || item.key === 'rate' || item.key === 'gain') fx.p1 = item.val;
      if (item.key === 'hidamp' || item.key === 'feedhc' || item.key === 'warm') fx.damp = item.val;
      if (item.key === 'lc') fx.lc = item.val;
      if (item.key === 'hc') fx.p2 = Math.round(item.val * 1000);
      if (item.key === 'spread') fx.width = item.val;
      if (item.key === 'mix') fx.p3 = item.val;
      if (NG.MixerBridge) {
        const parArg = typeof item.quParamId === 'number' ? (100 + item.quParamId) : (k + 1);
        NG.MixerBridge.setFxParam(idx, parArg, t);
      }
    };
    const upd = e => {
      const r = cell.getBoundingClientRect();
      applyT(clamp((e.clientX - r.left) / r.width, 0, 1));
    };
    cell.addEventListener('pointerdown', e => { dragging = true; cell.setPointerCapture(e.pointerId); upd(e); });
    cell.addEventListener('pointermove', e => { if (dragging) upd(e); });
    const end = () => { dragging = false; };
    cell.addEventListener('pointerup', end);
    cell.addEventListener('pointercancel', end);
    cell.addEventListener('dblclick', () => {
      const defT = clamp((item.def - item.min) / (item.max - item.min), 0, 1);
      applyT(defT);
    });
  });

  $$('[data-fpsw]', root).forEach(btn => btn.onclick = () => {
    const k = +btn.dataset.fpsw;
    const sw = fx.switches[k];
    if (!sw) return;
    sw.on = !sw.on;
    if (fx.kind === 'geq') {
      if (sw.key === 'rta') fx.geqRta = sw.on;
      if (sw.key === 'link') fx.geqLink = sw.on;
      if (sw.key === 'bypass') fx.active = sw.on;
    }
    const parArg = typeof sw.quParamId === 'number' ? (100 + sw.quParamId) : (13 + k);
    if (NG.MixerBridge) NG.MixerBridge.setFxParam(idx, parArg, sw.on ? 1 : 0);
    NG.renderFx();
  });

  if ($('#fxFpReset', root)) {
    $('#fxFpReset', root).onclick = () => {
      delete fx.ext;
      delete fx.switches;
      ensureFxState(fx);
      NG.renderFx();
    };
  }

  // Modern LED-Halkalı 4 Döner Encoder (dikey sürükleme + çift tık varsayılan)
  $$('[data-fxdial]', root).forEach(dl => {
    const key = dl.dataset.fxdial;
    const min = +dl.dataset.min, max = +dl.dataset.max, def = +dl.dataset.def, par = +dl.dataset.par;
    let startY = 0, startVal = fx[key], dragging = false;

    const updateVisual = val => {
      fx[key] = (key === 'main' && fx.kind === 'reverb') ? Math.round(val * 100) / 100 : Math.round(val);
      const t = clamp((fx[key] - min) / (max - min), 0, 1);
      const meta = getMain4Meta(fx).find(m => m.key === key);
      const valEl = $('.fx-dial-val', dl);
      if (valEl && meta) valEl.textContent = meta.txt;
      const svg = $('.fx-dial-svg', dl);
      if (svg) {
        const size = +svg.getAttribute('width') || 62;
        const r = size / 2 - 5, cx = size / 2, cy = size / 2, circ = 2 * Math.PI * r, arcLen = circ * 0.75;
        const arc = $('.fx-dial-arc', svg);
        if (arc) arc.setAttribute('stroke-dasharray', `${arcLen * t} ${circ}`);
        const rad = (-225 + t * 270) * Math.PI / 180;
        const dot = $('.fx-dial-dot', svg);
        if (dot) {
          dot.setAttribute('cx', (cx + Math.cos(rad) * (r - 10)).toFixed(1));
          dot.setAttribute('cy', (cy + Math.sin(rad) * (r - 10)).toFixed(1));
        }
        const col = getComputedStyle(dl).getPropertyValue('--kc').trim() || fx.color;
        $$('line', svg).forEach((ln, li) => ln.setAttribute('stroke', (li / 10) <= t + 0.02 ? col : '#25384d'));
      }
      if (NG.MixerBridge && par) NG.MixerBridge.setFxParam(idx, par, t);
    };

    dl.addEventListener('pointerdown', e => {
      dragging = true;
      startY = e.clientY;
      startVal = fx[key];
      dl.setPointerCapture(e.pointerId);
    });
    dl.addEventListener('pointermove', e => {
      if (!dragging) return;
      const delta = (startY - e.clientY) / 135;
      updateVisual(clamp(startVal + delta * (max - min), min, max));
    });
    const end = () => { dragging = false; };
    dl.addEventListener('pointerup', end);
    dl.addEventListener('pointercancel', end);
    dl.addEventListener('dblclick', () => updateVisual(def));
  });

  // Tap Tempo
  const tapBtn = $('#fxTapBtn', root);
  if (tapBtn) {
    tapBtn.onclick = e => {
      const now = performance.now();
      if (lastTapTs && (now - lastTapTs) < 2000 && (now - lastTapTs) > 150) {
        const ms = clamp(now - lastTapTs, 150, 1000);
        tapBpm = Math.round(60000 / ms);
        if (fx.kind === 'delay') {
          fx.main = Math.round(ms);
          if (NG.MixerBridge) NG.MixerBridge.setFxParam(idx, 2, clamp(fx.main / 1000, 0, 1));
        } else if (fx.kind === 'reverb') {
          fx.p1 = Math.round(clamp(ms / 8, 5, 120));
          if (NG.MixerBridge) NG.MixerBridge.setFxParam(idx, 1, clamp(fx.p1 / 120, 0, 1));
        }
      }
      lastTapTs = now;
      e.currentTarget.classList.add('tap-flash');
      setTimeout(() => NG.renderFx(), 110);
    };
  }

  // Preset butonları (gerçek değerleri yükler!)
  $$('[data-fxpr]', root).forEach(b => b.onclick = () => {
    const name = b.dataset.fxpr;
    const list = PRESETS_BY_KIND[fx.kind] || [];
    const found = list.find(p => p.name === name);
    fx.preset = name;
    if (found && found.vals) Object.assign(fx, found.vals);
    delete fx.ext;
    ensureFxState(fx);
    NG.renderFx();
  });

  // İnce Yatay Bar Sürgüler
  $$('[data-fxslim]', root).forEach(sl => {
    const key = sl.dataset.fxslim;
    const min = +sl.dataset.min, max = +sl.dataset.max;
    let dragging = false;
    const upd = e => {
      const r = sl.getBoundingClientRect();
      const t = clamp((e.clientX - r.left) / r.width, 0, 1);
      const val = min + t * (max - min);
      const fill = $('.fx-slim-fill', sl);
      const th = $('.fx-slim-thumb', sl);
      const txtEl = $('.fx-slim-top b', sl);
      if (fill) fill.style.width = (t * 100) + '%';
      if (th) th.style.left = (t * 100) + '%';
      if (key === 'ret') {
        const db = Math.round(val * 10) / 10;
        G.fxDb[idx] = db <= -59.5 ? -100 : db;
        if (txtEl) txtEl.textContent = G.fxDb[idx] <= -95 ? '-∞ dB' : ((G.fxDb[idx] > 0 ? '+' : '') + G.fxDb[idx].toFixed(1) + ' dB');
        if (NG.MixerBridge) NG.MixerBridge.setStripFader('fx', idx, G.fxDb[idx]);
        if (NG.renderAll) NG.renderAll();
      } else {
        fx[key] = Math.round(val);
        if (txtEl) txtEl.textContent = key === 'lc' ? (fx[key] + ' Hz') : (fx[key] + '%');
        const parMap = { damp: 3, lc: 4, width: 6, p3: 7 };
        if (NG.MixerBridge && parMap[key]) NG.MixerBridge.setFxParam(idx, parMap[key], t);
      }
    };
    sl.addEventListener('pointerdown', e => { dragging = true; sl.setPointerCapture(e.pointerId); upd(e); });
    sl.addEventListener('pointermove', e => { if (dragging) upd(e); });
    const end = () => { dragging = false; };
    sl.addEventListener('pointerup', end);
    sl.addEventListener('pointercancel', end);
  });

  // SEND Modu: Alt Kanal Faderları & Banka Seçici
  $$('[data-fxbank]', root).forEach(b => b.onclick = () => { fxBankIdx = +b.dataset.fxbank; NG.renderFx(); });
  const clrBtn = $('#fxSendClear', root);
  if (clrBtn) clrBtn.onclick = () => {
    const fxSendNum = NG.getFxSendNum ? NG.getFxSendNum(idx) : (7 + idx);
    S.ch.forEach((c, ci) => {
      c.sends.fx[idx].db = -100;
      c.sends.fx[idx].on = false;
      if (NG.MixerBridge) {
        NG.MixerBridge.setSendLevel(ci, fxSendNum, -100);
        NG.MixerBridge.setSendOn(ci, fxSendNum, false);
      }
    });
    if (NG.renderAll) NG.renderAll();
    NG.renderFx();
  };

  $$('[data-fxsendch]', root).forEach(tr => {
    const chIdx = +tr.dataset.fxsendch;
    const strip = tr.closest('.fx-fstrip');
    let dragging = false;
    const upd = e => {
      const r = tr.getBoundingClientRect();
      const t = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
      const rawDb = NG.xr18 ? NG.xr18.floatToFaderDb(t) : (t <= 0.004 ? -100 : (-60 + t * 70));
      const db = t <= 0.005 ? -100 : (Math.abs(rawDb) <= 0.4 ? 0 : Math.round(rawDb * 2) / 2);
      const sd = S.ch[chIdx].sends.fx[idx];
      sd.db = db;
      sd.on = db > -99;
      const fill = $('.fx-fs-fill', tr);
      const cap = $('.fx-fs-cap', tr);
      const valEl = $('.fx-fs-val', strip);
      if (fill) fill.style.height = (t * 100) + '%';
      if (cap) cap.style.top = ((1 - t) * 86 + 7) + '%';
      if (valEl) valEl.textContent = db <= -99 ? '-∞' : db.toFixed(1);
      if (NG.MixerBridge) {
        const fxSendNum = NG.getFxSendNum ? NG.getFxSendNum(idx) : (7 + idx);
        NG.MixerBridge.setSendLevel(chIdx, fxSendNum, db);
        NG.MixerBridge.setSendOn(chIdx, fxSendNum, sd.on);
      }
    };
    tr.addEventListener('pointerdown', e => { dragging = true; tr.setPointerCapture(e.pointerId); upd(e); });
    tr.addEventListener('pointermove', e => { if (dragging) upd(e); });
    const end = () => { if (dragging) { dragging = false; if (NG.renderAll) NG.renderAll(); } };
    tr.addEventListener('pointerup', end);
    tr.addEventListener('pointercancel', end);
  });

  // INSERT Modu: Hedef Hızlı Çipler & GEQ Dokunmatik Insert Hedef Modalı
  $$('[data-inschip]', root).forEach(b => b.onclick = () => {
    const [side, key] = b.dataset.inschip.split('|');
    applyInsertAssignment(idx, side, key);
    NG.renderFx();
  });
  $$('[data-insopen]', root).forEach(b => b.onclick = () => {
    insPickSide = b.dataset.insopen === 'B' ? 'B' : 'A';
    NG.renderFx();
  });
  const insClose = $('#fxInsClose', root);
  if (insClose) insClose.onclick = () => { insPickSide = null; NG.renderFx(); };
  const insBd = $('#fxInsBackdrop', root);
  if (insBd) insBd.onclick = e => { if (e.target === insBd) { insPickSide = null; NG.renderFx(); } };
  $$('[data-insmodal]', root).forEach(b => b.onclick = () => {
    const [side, key] = b.dataset.insmodal.split('|');
    applyInsertAssignment(idx, side, key);
    insPickSide = null;
    NG.renderFx();
  });
  $$('[data-insbank]', root).forEach(b => b.onclick = () => {
    fxInsChBank = +b.dataset.insbank || 0;
    NG.renderFx();
  });

  // 31-Bant GEQ Kontrolleri (Swipe-draw + Çift tık 0 dB + Side A/B + Link + Flat + RTA)
  $$('[data-geqside]', root).forEach(b => b.onclick = () => { fx.geqSide = b.dataset.geqside; NG.renderFx(); });
  const geqLinkBtn = $('#fxGeqLink', root);
  if (geqLinkBtn) geqLinkBtn.onclick = () => {
    fx.geqLink = !fx.geqLink;
    if (fx.geqLink) fx.geqB = [...fx.geqA];
    NG.renderFx();
  };
  const geqRtaBtn = $('#fxGeqRta', root);
  if (geqRtaBtn) geqRtaBtn.onclick = () => { fx.geqRta = !(fx.geqRta !== false); NG.renderFx(); };
  const geqActBtn = $('#fxGeqActiveBtn', root);
  if (geqActBtn) geqActBtn.onclick = () => { fx.active = !fx.active; NG.renderFx(); };
  const geqFlatBtn = $('#fxGeqFlat', root);
  if (geqFlatBtn) geqFlatBtn.onclick = () => {
    const side = fx.dual ? (fx.geqSide || 'A') : 'A';
    if (side === 'B' && !fx.geqLink) fx.geqB.fill(0);
    else {
      fx.geqA.fill(0);
      if (fx.geqLink || !fx.dual) fx.geqB.fill(0);
    }
    activeGeqReadout = 'TÜM BANTLAR: 0.0 dB (FLAT)';
    if (NG.MixerBridge) {
      const basePar = (side === 'B' && !fx.geqLink) ? 33 : 1;
      for (let b = 0; b < 31; b++) NG.MixerBridge.setFxParam(idx, basePar + b, 0.5);
    }
    NG.renderFx();
  };

  // 31-Bant GEQ Dokunmatik & Swipe-Draw Sürükleme
  const geqBandsEl = $('#fxGeqBands', root);
  if (geqBandsEl) {
    let drawing = false;
    const setBandFromPoint = (clientX, clientY, forceZero) => {
      const bandEls = $$('.fx-gb', geqBandsEl);
      const rectAll = geqBandsEl.getBoundingClientRect();
      const bi = clamp(Math.floor(((clientX - rectAll.left) / rectAll.width) * 31), 0, 30);
      const bEl = bandEls[bi];
      if (!bEl) return;
      const tr = $('.fx-gb-track', bEl);
      const trRect = tr.getBoundingClientRect();
      let db = 0;
      if (!forceZero) {
        const t = clamp(1 - (clientY - trRect.top) / trRect.height, 0, 1);
        db = Math.round((t * 30 - 15) * 2) / 2;
        if (Math.abs(db) <= 0.5) db = 0;
      }
      const side = fx.dual ? (fx.geqSide || 'A') : 'A';
      if (side === 'B' && !fx.geqLink) fx.geqB[bi] = db;
      else {
        fx.geqA[bi] = db;
        if (fx.geqLink) fx.geqB[bi] = db;
      }
      const pct = clamp((db + 15) / 30, 0, 1) * 100;
      const fillBot = db >= 0 ? 50 : pct;
      const fillH = Math.abs(pct - 50);
      bEl.classList.toggle('cut', db < -0.2);
      bEl.classList.toggle('boost', db > 0.2);
      const fl = $('.fx-gb-fill', bEl);
      const th = $('.fx-gb-thumb', bEl);
      const vl = $('.fx-gb-val', bEl);
      if (fl) { fl.style.bottom = fillBot + '%'; fl.style.height = fillH + '%'; }
      if (th) th.style.bottom = pct + '%';
      if (vl) vl.textContent = Math.abs(db) < 0.2 ? '' : ((db > 0 ? '+' : '') + db.toFixed(0));
      activeGeqReadout = `${GEQ_FREQS[bi]} Hz : ${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
      const rd = $('#fxGeqReadout', root);
      if (rd) rd.textContent = activeGeqReadout;
      if (NG.MixerBridge) {
        const norm = (db + 15) / 30;
        if (side === 'B' && !fx.geqLink) NG.MixerBridge.setFxParam(idx, 33 + bi, norm);
        else {
          NG.MixerBridge.setFxParam(idx, 1 + bi, norm);
          if (fx.geqLink) NG.MixerBridge.setFxParam(idx, 33 + bi, norm);
        }
      }
    };

    geqBandsEl.addEventListener('pointerdown', e => {
      drawing = true;
      geqBandsEl.setPointerCapture(e.pointerId);
      setBandFromPoint(e.clientX, e.clientY, false);
    });
    geqBandsEl.addEventListener('pointermove', e => {
      if (drawing) setBandFromPoint(e.clientX, e.clientY, false);
    });
    const endDraw = () => { drawing = false; };
    geqBandsEl.addEventListener('pointerup', endDraw);
    geqBandsEl.addEventListener('pointercancel', endDraw);
    geqBandsEl.addEventListener('dblclick', e => setBandFromPoint(e.clientX, e.clientY, true));
  }
}

/* ---------------- 30fps Canlı Animasyon Motoru (Yalnızca FX Sekmesi Açıkken Çalışır, Çıkınca Durur) ---------------- */
let fxAnimDom = { root: null, meters: [], animCv: null, geqRtaCv: null };
let fxLastTs = 0;

function refreshFxAnimDom() {
  const root = $('#fxScreen');
  if (!root) {
    fxAnimDom = { root: null, meters: [], animCv: null, geqRtaCv: null };
    return;
  }
  const cnt = (S.fxRack && S.fxRack.length) ? S.fxRack.length : 4;
  const meters = [];
  for (let k = 0; k < cnt; k++) {
    meters.push([$(`[data-fxm="L${k}"]`, root), $(`[data-fxm="R${k}"]`, root)]);
  }
  fxAnimDom = {
    root,
    meters,
    animCv: $('#fxAnimCanvas', root),
    geqRtaCv: $('#fxGeqRtaCanvas', root)
  };
}

function stopFxAnimLoop() {
  if (fxAnimRaf) {
    cancelAnimationFrame(fxAnimRaf);
    fxAnimRaf = 0;
  }
}
NG.stopFxAnim = stopFxAnimLoop;

function startFxAnimLoop() {
  if (fxAnimRaf || S.screen !== 'fx') return;
  const step = (now) => {
    if (S.screen !== 'fx') {
      fxAnimRaf = 0;
      return;
    }
    fxAnimRaf = requestAnimationFrame(step);
    if (now - fxLastTs < 33) return;
    fxLastTs = now;
    const t = now * 0.001;
    const maxFx = Math.max(3, (S.fxRack ? S.fxRack.length - 1 : 3));
    const idx = clamp(S.fxSel || 0, 0, maxFx);
    const fx = S.fxRack[idx];
    if (!fx) return;

    if (!fxAnimDom.root || !fxAnimDom.root.isConnected || (fxAnimDom.animCv && !fxAnimDom.animCv.isConnected)) {
      refreshFxAnimDom();
    }

    // 1) Sol raydaki slotların canlı stereo metreleri (önbellekli DOM — 0 querySelector!)
    const brFx = NG.MixerBridge;
    const hasLiveFx = !!(brFx && brFx.mode === 'udp' && brFx.connected && brFx.meters && brFx.meters.live);
    const isDemoFx = !hasLiveFx && typeof NG.isDemoActive === 'function' && NG.isDemoActive();
    const meters = fxAnimDom.meters;
    for (let k = 0; k < S.fxRack.length; k++) {
      const sl = S.fxRack[k];
      const pair = meters[k];
      if (!pair) continue;
      const live = (hasLiveFx || isDemoFx) && sl.active && !sl.mute && !S.safeMute;
      const lvL = live ? clamp(36 + 34 * Math.sin(t * (2.3 + k * 0.5) + k) + 16 * Math.sin(t * 5.7 + k * 2), 8, 94) : 0;
      const lvR = live ? clamp(34 + 32 * Math.sin(t * (2.4 + k * 0.5) + k + 0.6) + 15 * Math.cos(t * 5.3 + k), 8, 92) : 0;
      if (pair[0]) pair[0].style.width = lvL.toFixed(0) + '%';
      if (pair[1]) pair[1].style.width = lvR.toFixed(0) + '%';
    }

    // 2) Quick View canlı Canvas animasyonu
    if (fxAnimDom.animCv) drawFxVisual(fxAnimDom.animCv, fx, idx, t);

    // 3) 31-Bant GEQ arka plan RTA animasyonu
    if (fxAnimDom.geqRtaCv) drawGeqRta(fxAnimDom.geqRtaCv, fx, t);
  };
  fxAnimRaf = requestAnimationFrame(step);
}

function prepCanvas(cv) {
  const cw = cv.clientWidth, ch = cv.clientHeight;
  if (cw < 10 || ch < 10) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(cw * dpr), h = Math.round(ch * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, W: cw, H: ch };
}

function drawFxVisual(cv, fx, idx, t) {
  const g = prepCanvas(cv);
  if (!g) return;
  const { ctx, W, H } = g;
  const col = fx.color || '#c97aff';
  const active = fx.active && !fx.mute;
  const vis = fx.vis || fx.kind || 'hall';

  ctx.clearRect(0, 0, W, H);
  // İnce referans ızgarası
  ctx.strokeStyle = 'rgba(34, 54, 76, 0.45)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const y = (H / 4) * i;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  for (let i = 1; i < 6; i++) {
    const x = (W / 6) * i;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }

  /* 1) HALL / CHAMBER / VINTAGE REVERB — 3 katmanlı kubbeli akustik kuyruk */
  if (vis === 'hall') {
    const preX = 14 + clamp((fx.p1 || 20) / 120, 0, 1) * (W * 0.22);
    const decayLen = clamp((fx.main || 2.2) / 6.0, 0.14, 0.92) * (W - preX - 10);
    const dampK = 1 + (fx.damp || 40) / 55;
    const ampScale = active ? (0.78 + 0.14 * Math.sin(t * 2.6)) : 0.18;

    ctx.strokeStyle = '#1ec8ff';
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(preX, 14); ctx.lineTo(preX, H - 8); ctx.stroke();
    ctx.setLineDash([]);

    for (let layer = 0; layer < 3; layer++) {
      ctx.beginPath();
      ctx.moveTo(preX, H - 8);
      for (let i = 0; i <= 52; i++) {
        const u = i / 52;
        const x = preX + u * decayLen;
        const env = Math.pow(1 - u, dampK + layer * 0.35);
        const ripple = active ? (0.85 + 0.15 * Math.sin(t * (3.5 + layer * 1.4) - u * 10 + layer)) : 1;
        const y = (H - 8) - env * (H - 26) * ampScale * ripple * (1 - layer * 0.2);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(preX + decayLen, H - 8);
      ctx.closePath();
      ctx.fillStyle = layer === 0 ? col + '33' : (layer === 1 ? '#1ec8ff22' : col + '16');
      ctx.fill();
      if (layer === 0) { ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke(); }
    }
    if (active) {
      for (let e = 0; e < 7; e++) {
        const ex = preX + 6 + e * 9;
        const eh = (H * 0.42) * Math.pow(0.84, e) * (0.7 + 0.3 * Math.sin(t * 5.2 + e * 1.3));
        ctx.fillStyle = '#ffffff44';
        ctx.fillRect(ex, H - 8 - eh, 2, eh);
      }
    }
    return;
  }

  /* 2) RICH PLATE / PLATE REVERB — Titreşen metalik plaka şeritleri */
  if (vis === 'plate') {
    const decay = clamp((fx.main || 1.6) / 6.0, 0.2, 1);
    const lines = 7;
    for (let li = 0; li < lines; li++) {
      const baseY = 24 + (li / (lines - 1)) * (H - 36);
      ctx.beginPath();
      for (let x = 10; x <= W - 10; x += 4) {
        const u = (x - 10) / (W - 20);
        const env = Math.sin(u * Math.PI) * (active ? (1 - u * (0.65 - decay * 0.35)) : 0.12);
        const vib = Math.sin(u * (14 + li * 2) - t * (5 + li * 0.8)) * 7 * env;
        const y = baseY + vib;
        if (x === 10) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = li === 3 ? '#ffffffcc' : (li % 2 === 0 ? col + 'cc' : '#1ec8ff88');
      ctx.lineWidth = li === 3 ? 2 : 1.3;
      ctx.stroke();
    }
    return;
  }

  /* 3) ROOM / AMBIENCE — Perspektif akustik oda & sekip sönen ses halkaları */
  if (vis === 'room') {
    const cx = W * 0.5, cy = H * 0.54;
    ctx.strokeStyle = col + '55';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(22, 18, W - 44, H - 30);
    ctx.strokeRect(54, 30, W - 108, H - 54);
    [[22, 18, 54, 30], [W - 22, 18, W - 54, 30], [22, H - 12, 54, H - 24], [W - 22, H - 12, W - 54, H - 24]].forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    });
    const rings = 5;
    const spd = 0.65 + clamp((fx.main || 1.2) / 5, 0.1, 0.8);
    for (let r = 0; r < rings; r++) {
      const p = active ? ((t * spd + r / rings) % 1) : (r / rings) * 0.4;
      const rx = 10 + p * (W * 0.42);
      const ry = 6 + p * (H * 0.36);
      ctx.strokeStyle = col + Math.round((1 - p) * 210).toString(16).padStart(2, '0');
      ctx.lineWidth = 2 - p * 1.2;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, Math.PI * 2); ctx.fill();
    return;
  }

  /* 4) GATED REVERB — Keskin dikey kapı eşiğinde bıçak gibi kesilen zarf */
  if (vis === 'gated') {
    const gateX = 40 + clamp((fx.main || 1.2) / 4, 0.15, 0.72) * (W - 70);
    const topY = active ? 22 + 8 * Math.sin(t * 4) : H * 0.65;
    ctx.beginPath();
    ctx.moveTo(14, H - 10);
    ctx.lineTo(24, topY);
    for (let x = 24; x <= gateX; x += 6) {
      const jit = active ? Math.sin(t * 14 + x * 0.25) * 3 : 0;
      ctx.lineTo(x, topY + (x - 24) * 0.08 + jit);
    }
    ctx.lineTo(gateX + 4, H - 10);
    ctx.closePath();
    ctx.fillStyle = col + '3a';
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.strokeStyle = '#ff3b47';
    ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(gateX + 2, 12); ctx.lineTo(gateX + 2, H - 8); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ff6b74';
    ctx.font = '500 8.5px Roboto, sans-serif';
    ctx.fillText('GATE CUT', gateX + 7, 26);
    return;
  }

  /* 5) REVERSE REVERB — Tersine kabaran swell dalgası */
  if (vis === 'reverse') {
    const peakX = 48 + clamp((fx.main || 2.0) / 5.5, 0.2, 0.85) * (W - 76);
    const pulse = active ? (0.85 + 0.15 * Math.sin(t * 3.2)) : 0.25;
    ctx.beginPath();
    ctx.moveTo(12, H - 10);
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const x = 12 + u * (peakX - 12);
      const y = (H - 10) - Math.pow(u, 2.4) * (H - 30) * pulse;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(peakX + 3, H - 10);
    ctx.closePath();
    ctx.fillStyle = col + '3d';
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    if (active) {
      const scanX = 12 + ((t * 0.7) % 1) * (peakX - 12);
      ctx.fillStyle = '#ffffffaa';
      ctx.fillRect(scanX, 16, 2, H - 26);
    }
    return;
  }

  /* 6) STEREO DELAY — L/R Ping-Pong yankı darbe çubukları */
  if (vis === 'delay') {
    const ms = clamp(fx.main || 375, 40, 1000);
    const fb = clamp((fx.p1 || 36) / 100, 0.12, 0.88);
    const stepPx = clamp((ms / 1000) * 58, 18, 62);
    const phase = active ? ((t % (ms / 1000)) / (ms / 1000)) : 0;
    let amp = H - 28;
    for (let x = 18, k = 0; x < W - 12 && k < 12; x += stepPx, k++) {
      const pulse = active ? Math.max(0, 1 - Math.abs(((phase * 5) - k * 0.45) % 1) * 2.4) : 0;
      const barH = Math.max(4, amp * (0.85 + 0.22 * pulse));
      ctx.fillStyle = (k % 2 ? '#1ec8ff' : col) + (pulse > 0.3 ? 'ee' : '88');
      ctx.fillRect(x, H - 10 - barH, 8, barH);
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, H - 10 - barH, 8, 2);
      amp *= fb;
    }
    if (active) {
      ctx.fillStyle = '#ffffffaa';
      ctx.beginPath(); ctx.arc(18 + phase * (W - 36), 14, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }

  /* 7) 3-TAP DELAY — L / CENTER / R üç ayrı vuruş sütunu + nabız halkası */
  if (vis === 'tap3') {
    const ms = clamp(fx.main || 375, 40, 1000);
    const phase = active ? ((t % (ms / 1000)) / (ms / 1000)) : 0;
    const taps = [
      { lbl: 'TAP L', x: W * 0.22, p: 0.0,  c: col },
      { lbl: 'TAP C', x: W * 0.50, p: 0.33, c: '#1ec8ff' },
      { lbl: 'TAP R', x: W * 0.78, p: 0.66, c: '#ffb830' }
    ];
    taps.forEach(tp => {
      const d = active ? Math.max(0, 1 - (((phase - tp.p + 1) % 1) * 2.2)) : 0.15;
      const r = 10 + (1 - d) * 26;
      ctx.strokeStyle = tp.c + Math.round(d * 220).toString(16).padStart(2, '0');
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(tp.x, H * 0.52, r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = tp.c;
      ctx.beginPath(); ctx.arc(tp.x, H * 0.52, 5 + d * 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#cfe0f2';
      ctx.font = '500 9px Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tp.lbl, tp.x, H - 8);
    });
    return;
  }

  /* 8) RHYTHM DELAY — 4 Adımlı Işıklı Ritim Dizici (Step Sequencer) */
  if (vis === 'rhythm') {
    const ms = clamp(fx.main || 375, 40, 1000);
    const step = active ? Math.floor((t / (ms / 1000)) * 2) % 8 : -1;
    const bw = (W - 36) / 8;
    const pattern = [0.92, 0.38, 0.72, 0.25, 0.85, 0.45, 0.65, 0.30];
    for (let i = 0; i < 8; i++) {
      const x = 14 + i * (bw + 1.5);
      const isCur = i === step;
      const h = (H - 36) * pattern[i] * (isCur ? 1.05 : 0.78);
      ctx.fillStyle = isCur ? '#ffffff' : (col + '88');
      ctx.fillRect(x, H - 16 - h, bw - 3, h);
      ctx.fillStyle = isCur ? col : '#4a627a';
      ctx.fillRect(x, H - 11, bw - 3, 4);
    }
    return;
  }

  /* 9) CHORUS / DIMENSION-C — 3 katmanlı genişleyen stereo ses şeritleri */
  if (vis === 'chorus') {
    const spd = 0.7 + (fx.p1 || 28) * 0.05;
    const dep = clamp((fx.main || 45) / 100, 0.15, 1);
    const cols = [col, '#1ec8ff', '#c97aff'];
    cols.forEach((cc, ci) => {
      ctx.beginPath();
      for (let x = 8; x <= W - 8; x += 3) {
        const u = (x - 8) / (W - 16);
        const y = H * 0.54 + Math.sin(u * Math.PI * 3.5 - t * spd * (1 + ci * 0.12) + ci * 1.1) * (H * 0.28 * dep) * (active ? 1 : 0.2);
        if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = cc + (ci === 0 ? 'ee' : '99');
      ctx.lineWidth = ci === 0 ? 2.2 : 1.5;
      ctx.stroke();
    });
    return;
  }

  /* 10) FLANGER — Süpürülen Tarak Filtresi (Comb Filter) Çentikleri */
  if (vis === 'flanger') {
    const spd = 0.5 + (fx.p1 || 25) * 0.04;
    const sweep = active ? (0.5 + 0.5 * Math.sin(t * spd)) : 0.5;
    const freqK = 3 + sweep * 5;
    ctx.beginPath();
    ctx.moveTo(8, H - 10);
    for (let x = 8; x <= W - 8; x += 2) {
      const u = (x - 8) / (W - 16);
      const comb = Math.abs(Math.sin(u * Math.PI * freqK + sweep * 2));
      const y = (H - 12) - comb * (H - 34) * (active ? 0.92 : 0.25);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W - 8, H - 10);
    ctx.closePath();
    ctx.fillStyle = col + '2a';
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.stroke();
    return;
  }

  /* 11) PHASER — Gezinen 6 Faz Çukuru (All-Pass Notches) */
  if (vis === 'phaser') {
    const spd = 0.6 + (fx.p1 || 28) * 0.05;
    const shift = active ? Math.sin(t * spd) * 0.25 : 0;
    ctx.beginPath();
    for (let x = 8; x <= W - 8; x += 2) {
      const u = (x - 8) / (W - 16);
      let y = H * 0.34;
      for (let n = 0; n < 4; n++) {
        const nc = 0.18 + n * 0.22 + shift;
        y += Math.exp(-Math.pow((u - nc) / 0.035, 2)) * (H * 0.42) * (active ? 1 : 0.25);
      }
      if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    return;
  }

  /* 12) MOOD FILTER — Rezonanslı LFO Filtre Tepesi */
  if (vis === 'filter') {
    const spd = 0.8 + (fx.p1 || 30) * 0.05;
    const cut = 0.22 + (active ? (0.5 + 0.5 * Math.sin(t * spd)) : 0.5) * 0.56;
    const res = 0.25 + clamp((fx.main || 50) / 100, 0.1, 0.9) * 0.55;
    ctx.beginPath();
    ctx.moveTo(8, H - 10);
    for (let x = 8; x <= W - 8; x += 2) {
      const u = (x - 8) / (W - 16);
      const lp = u < cut ? 0.55 : Math.max(0.02, 0.55 * Math.exp(-(u - cut) * 14));
      const pk = Math.exp(-Math.pow((u - cut) / 0.045, 2)) * res;
      const y = (H - 10) - clamp(lp + pk, 0, 0.96) * (H - 26);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W - 8, H - 10);
    ctx.closePath();
    ctx.fillStyle = col + '33';
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    return;
  }

  /* 13) ROTARY SPEAKER — Dönen Leslie Üst Korna & Alt Davul */
  if (vis === 'rotary') {
    const spd = active ? (1.2 + (fx.p1 || 35) * 0.09) : 0;
    const drawRotor = (cx, cy, r, ang, lbl, c) => {
      ctx.strokeStyle = c + '66';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      for (let b = 0; b < 2; b++) {
        const a = ang + b * Math.PI;
        ctx.strokeStyle = c;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5)); ctx.stroke();
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9bb4ce';
      ctx.font = '500 8.5px Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, cx, cy + r + 11);
    };
    drawRotor(W * 0.33, H * 0.48, Math.min(H * 0.30, 38), t * spd * 1.4, 'HORN (HF)', col);
    drawRotor(W * 0.67, H * 0.48, Math.min(H * 0.30, 38), -t * spd * 0.75, 'DRUM (LF)', '#1ec8ff');
    return;
  }

  /* 14) TREMOLO / AUTO PANNER — L ↔ R Salınan Sahne Küresi */
  if (vis === 'tremolo') {
    const spd = 1.5 + (fx.p1 || 35) * 0.08;
    const dep = clamp((fx.main || 60) / 100, 0.15, 1);
    const pan = active ? Math.sin(t * spd) * dep : 0;
    const px = W * 0.5 + pan * (W * 0.36);
    ctx.strokeStyle = '#25394f';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(28, H * 0.54); ctx.lineTo(W - 28, H * 0.54); ctx.stroke();
    ctx.fillStyle = col + '44';
    ctx.beginPath(); ctx.arc(px, H * 0.54, 18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(px, H * 0.54, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8aa4bf'; ctx.font = '500 9.5px Roboto, sans-serif';
    ctx.textAlign = 'left'; ctx.fillText('L', 14, H * 0.57);
    ctx.textAlign = 'right'; ctx.fillText('R', W - 14, H * 0.57);
    return;
  }

  /* 15) SUB OCTAVER — Normal Dalga + Alt Yarı-Frekans Dev Sub Dalgası */
  if (vis === 'suboct') {
    const subAmt = clamp((fx.main || 55) / 100, 0.1, 1);
    ctx.beginPath();
    for (let x = 8; x <= W - 8; x += 3) {
      const u = (x - 8) / (W - 16);
      const y = H * 0.34 + Math.sin(u * Math.PI * 8 - t * 4) * 14 * (active ? 1 : 0.2);
      if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#1ec8ff99'; ctx.lineWidth = 1.5; ctx.stroke();

    ctx.beginPath();
    for (let x = 8; x <= W - 8; x += 3) {
      const u = (x - 8) / (W - 16);
      const y = H * 0.68 + Math.sin(u * Math.PI * 4 - t * 2) * (24 * subAmt) * (active ? 1 : 0.2);
      if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = col; ctx.lineWidth = 2.6; ctx.stroke();
    return;
  }

  /* 16) PITCH SHIFT / DUAL PITCH — Paralel Armoni / Double Tracker Şeritleri */
  if (vis === 'pitch') {
    const spread = clamp((fx.main || 40) / 100, 0.1, 1) * 22;
    [-spread, 0, spread].forEach((off, oi) => {
      ctx.beginPath();
      for (let x = 8; x <= W - 8; x += 3) {
        const u = (x - 8) / (W - 16);
        const y = H * 0.52 + off + Math.sin(u * Math.PI * 5 - t * (3.2 + oi * 0.2)) * 12 * (active ? 1 : 0.2);
        if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = oi === 1 ? '#ffffffcc' : (oi === 0 ? col : '#1ec8ff');
      ctx.lineWidth = oi === 1 ? 2.2 : 1.6;
      ctx.stroke();
    });
    return;
  }

  /* 17) LA-2A / FAIR COMP — Sıcak Amber Analog VU İbre Göstergesi */
  if (vis === 'vu') {
    const drive = clamp((fx.main || 48) / 100, 0.05, 1);
    const gr = active ? clamp(drive * (0.42 + 0.34 * Math.sin(t * 2.8 + idx) + 0.14 * Math.sin(t * 6.5)), 0, 0.92) : 0;
    const cx = W * 0.5, cy = H * 0.92, rad = Math.min(W * 0.38, H * 0.72);
    // Sıcak amber VU panel halesi
    const grd = ctx.createRadialGradient(cx, cy - rad * 0.5, 6, cx, cy - rad * 0.4, rad * 1.15);
    grd.addColorStop(0, 'rgba(255, 190, 72, 0.22)');
    grd.addColorStop(1, 'rgba(20, 14, 6, 0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);
    // Yay ölçeği
    ctx.strokeStyle = '#ffbe48';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, rad, -Math.PI * 0.82, -Math.PI * 0.18); ctx.stroke();
    ctx.strokeStyle = '#ff4757';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, rad, -Math.PI * 0.34, -Math.PI * 0.18); ctx.stroke();
    // Çentikler
    for (let i = 0; i <= 8; i++) {
      const a = -Math.PI * 0.82 + (i / 8) * (Math.PI * 0.64);
      ctx.strokeStyle = i >= 6 ? '#ff6b74' : '#ffd27d';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (rad - 7), cy + Math.sin(a) * (rad - 7));
      ctx.lineTo(cx + Math.cos(a) * (rad + 2), cy + Math.sin(a) * (rad + 2));
      ctx.stroke();
    }
    // Canlı yaylı ibre (0 dB sağdan sola GR azaltması)
    const needleAng = -Math.PI * 0.22 - gr * (Math.PI * 0.56);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needleAng) * (rad - 4), cy + Math.sin(needleAng) * (rad - 4));
    ctx.stroke();
    ctx.fillStyle = '#ffd27d';
    ctx.font = '500 9.5px Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`OPTICAL GR  -${(gr * 12).toFixed(1)} dB`, cx, 24);
    return;
  }

  /* 18) COMBINATOR — 5-Bant Bağımsız Canlı Mastering GR Barları */
  if (vis === 'comb') {
    const drive = clamp((fx.main || 48) / 100, 0.05, 1);
    const labels = ['SUB', 'LOW', 'MID', 'HI-M', 'AIR'];
    const bw = (W - 36) / 5;
    for (let b = 0; b < 5; b++) {
      const bGr = active ? clamp(drive * (0.35 + 0.45 * Math.abs(Math.sin(t * (2.2 + b * 0.7) + b))), 0.04, 0.92) : 0;
      const bx = 12 + b * (bw + 3);
      ctx.fillStyle = '#09121d';
      ctx.fillRect(bx, 18, bw, H - 36);
      ctx.fillStyle = bGr > 0.65 ? '#ff5460' : '#ff9f1c';
      ctx.fillRect(bx + 2, 18, bw - 4, bGr * (H - 36));
      ctx.fillStyle = '#8aa4bf';
      ctx.font = '500 8.5px Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(labels[b], bx + bw / 2, H - 6);
    }
    return;
  }

  /* 19) PRECISION LIMITER — Kırmızı Brickwall Tavan + Kırpılan Tepeler */
  if (vis === 'lim') {
    const ceilY = 18 + (1 - clamp((fx.p3 || 90) / 100, 0.3, 1)) * (H * 0.42);
    const drive = 0.6 + clamp((fx.main || 60) / 100, 0, 1) * 0.8;
    ctx.strokeStyle = '#ff3b47';
    ctx.setLineDash([5, 3]);
    ctx.beginPath(); ctx.moveTo(6, ceilY); ctx.lineTo(W - 6, ceilY); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(6, H - 10);
    for (let x = 6; x <= W - 6; x += 3) {
      const u = (x - 6) / (W - 12);
      const raw = Math.abs(Math.sin(u * 14 - t * 4.5) * Math.cos(u * 5 + t * 2)) * (H - 22) * drive * (active ? 1 : 0.2);
      const y = Math.max(ceilY, (H - 10) - raw);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W - 6, H - 10);
    ctx.closePath();
    ctx.fillStyle = col + '33';
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.stroke();
    return;
  }

  /* 20) DUAL / STEREO DeEsser — Spektrum Üzerinde Dinamik S-Band Çentiği */
  if (vis === 'deess') {
    const sPos = clamp(((fx.p2 || 5500) - 800) / 11200, 0.25, 0.85);
    const sx = 12 + sPos * (W - 24);
    const sCut = active ? clamp((fx.main || 50) / 100 * (0.45 + 0.55 * Math.max(0, Math.sin(t * 5.4))), 0, 0.9) : 0;
    ctx.fillStyle = 'rgba(46, 230, 115, 0.14)';
    ctx.fillRect(sx - 24, 14, 48, H - 24);
    ctx.beginPath();
    for (let x = 8; x <= W - 8; x += 3) {
      const dist = Math.abs(x - sx);
      const dip = Math.exp(-Math.pow(dist / 16, 2)) * sCut * (H * 0.48);
      const y = H * 0.36 + dip;
      if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#8dffb4';
    ctx.font = '500 8.5px Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('S-BAND', sx, 24);
    return;
  }

  /* 21) ENHANCER / EXCITER / STEREO IMAGER — Canlı Stereo Goniometer Vektörskop */
  if (vis === 'gonio') {
    const cx = W * 0.5, cy = H * 0.54;
    const rad = Math.min(W * 0.34, H * 0.38);
    const wid = clamp((fx.width || 100) / 150, 0.2, 1);
    ctx.strokeStyle = '#22384f';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const a = (i / 80) * Math.PI * 2;
      const rx = Math.sin(a * 3 + t * 2.8) * rad * wid * (active ? 1 : 0.2);
      const ry = Math.cos(a * 2 - t * 2.1) * rad * 0.85 * (active ? 1 : 0.2);
      if (i === 0) ctx.moveTo(cx + rx, cy + ry); else ctx.lineTo(cx + rx, cy + ry);
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    return;
  }

  /* 22) DUAL GUITAR AMP — Sıcak Tüp Overdrive Kırpılmış Dalga */
  if (vis === 'amp') {
    const gain = 1 + clamp((fx.main || 60) / 100, 0.1, 1) * 4.5;
    ctx.beginPath();
    for (let x = 8; x <= W - 8; x += 2) {
      const u = (x - 8) / (W - 16);
      const s = Math.sin(u * Math.PI * 6 - t * 5) * gain;
      const sat = Math.tanh(s) * (H * 0.34) * (active ? 1 : 0.2);
      const y = H * 0.54 - sat;
      if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    return;
  }

  /* 23) 1176 FET & DİĞER DİNAMİKLER — Hızlı Akan GR Dalgası + Dikey GR Metre */
  const drive = clamp((fx.main || 48) / 100, 0.05, 1);
  const grNow = active ? clamp(drive * (0.45 + 0.35 * Math.sin(t * 3.8 + idx) + 0.2 * Math.sin(t * 8.4)), 0, 0.95) : 0;
  const hist = grHistory[idx];
  hist.push(grNow);
  if (hist.length > 48) hist.shift();

  const graphW = W - 32;
  ctx.beginPath();
  ctx.moveTo(6, 16);
  hist.forEach((v, hi) => {
    const x = 6 + (hi / (hist.length - 1)) * (graphW - 10);
    const y = 16 + v * (H - 28);
    ctx.lineTo(x, y);
  });
  ctx.lineTo(graphW - 4, 16);
  ctx.closePath();
  ctx.fillStyle = col + '2e';
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#081018';
  ctx.fillRect(W - 20, 16, 12, H - 28);
  ctx.fillStyle = grNow > 0.7 ? '#ff3b47' : '#ff9f1c';
  ctx.fillRect(W - 18, 16, 8, grNow * (H - 28));
}

const fxGeqRtaCur = new Float32Array(31);
const fxGeqRtaPk = new Float32Array(31);
const fxGeqRtaSeed = Array.from({ length: 31 }, (_, i) => ((i * 2654435761) >>> 0) % 1000 / 1000);

function drawGeqRta(cv, fx, t) {
  const g = prepCanvas(cv);
  if (!g) return;
  const { ctx, W, H } = g;
  ctx.clearRect(0, 0, W, H);
  if (fx.geqRta === false || !fx.active || fx.mute) return;

  const br = NG.MixerBridge;
  const lm = (br && br.mode === 'udp' && br.connected && br.meters && br.meters.live) ? br.meters : null;
  const isDemo = !lm && typeof NG.isDemoActive === 'function' && NG.isDemoActive();
  const bw = W / 31;
  const bottomY = H - 18;
  const maxH = Math.max(20, H - 26);

  // Sabit tam ölçekli dB renk geçişi (altta sakin camgöbeği/yeşil, üstte amber/kırmızı)
  const grad = ctx.createLinearGradient(0, bottomY, 0, bottomY - maxH);
  grad.addColorStop(0.00, 'rgba(30, 200, 255, 0.28)');
  grad.addColorStop(0.55, 'rgba(46, 230, 115, 0.30)');
  grad.addColorStop(0.76, 'rgba(255, 208, 38, 0.34)');
  grad.addColorStop(0.90, 'rgba(255, 159, 28, 0.38)');
  grad.addColorStop(1.00, 'rgba(255, 59, 71, 0.44)');

  // Dalga akışı YOK: her bant kendi frekans bölgesinde dikey inip çıkar
  const kickPulse = isDemo ? Math.pow(Math.max(0, Math.sin(t * 6.4)), 6) * 0.36 : 0;
  const vocalPulse = isDemo ? (0.5 + 0.5 * Math.sin(t * 3.1) * Math.cos(t * 1.9)) * 0.25 : 0;
  const hatPulse = isDemo ? Math.pow(Math.max(0, Math.sin(t * 12.8 + 0.7)), 8) * 0.22 : 0;

  for (let i = 0; i < 31; i++) {
    let tgt = 0;
    if (lm) {
      const rIdx = Math.min(99, Math.floor((i / 31) * 100));
      tgt = clamp((lm.rta[rIdx] + 75) / 70, 0.02, 0.94);
    } else if (isDemo) {
      const u = i / 30;
      const sd = fxGeqRtaSeed[i];
      const lowB = Math.exp(-Math.pow((u - 0.14) / 0.13, 2)) * (0.30 + kickPulse);
      const midB = Math.exp(-Math.pow((u - 0.44) / 0.22, 2)) * (0.28 + vocalPulse);
      const hiB  = Math.exp(-Math.pow((u - 0.78) / 0.16, 2)) * (0.14 + hatPulse);
      const jit  = (Math.sin(t * (7.5 + sd * 6.0) + sd * 19.3) * 0.5 + 0.5) * 0.13;
      tgt = clamp(0.05 + lowB + midB + hiB + jit, 0.04, 0.92);
    }

    const prev = fxGeqRtaCur[i] || 0;
    const v = tgt > prev ? (prev + (tgt - prev) * 0.46) : (prev + (tgt - prev) * 0.14);
    fxGeqRtaCur[i] = v;

    if (v >= fxGeqRtaPk[i]) fxGeqRtaPk[i] = v;
    else fxGeqRtaPk[i] = Math.max(v, fxGeqRtaPk[i] - 0.008);

    const bh = v * maxH;
    const x = i * bw + 2;
    const w = Math.max(2, bw - 4);
    ctx.fillStyle = grad;
    ctx.fillRect(x, bottomY - bh, w, bh);

    // İnce tepe (peak-hold) çizgisi
    const py = bottomY - fxGeqRtaPk[i] * maxH;
    ctx.fillStyle = fxGeqRtaPk[i] >= 0.78 ? 'rgba(255, 84, 96, 0.72)' : 'rgba(130, 232, 255, 0.55)';
    ctx.fillRect(x, py - 1.5, w, 1.5);
  }
}

})();
