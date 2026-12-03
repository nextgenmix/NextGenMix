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

NG.mkCh = function(i, o = {}) {
  const isAux18 = i >= 16;
  const ch = {
    name: 'CH ' + String(i + 1).padStart(2, '0'), icon: '', color: null, db: 0, mute: false, pafl: false, lrAssign: true,
    mg: [0, 0, 0, 0], dca: [0, 0, 0, 0], pan: 0, gain: 22 + (i % 5) * 2, trim: 0,
    v48: false, phase: false, lc: true, lcFreq: 100, src: 'LOCAL XLR', link: false,
    auxIn: isAux18, usbStereo: isAux18,
    dlyOn: false, dlyMs: 14.5, insOn: false, insSlot: -1, amix: '', amixW: 0,
    gate: { on: false, mode: 'GATE', thr: -42, range: 24, att: 10, hold: 140, rel: 420, keyOn: true, keyFreq: 180, fltType: 'HPF', keySrc: 'SELF' },
    comp: { on: false, thr: -18, ratio: 3, makeup: 3.6, att: 30, rel: 160, hold: 181, mix: 100, knee: 'HARD', mode: 'COMP',
            scOn: 1, scType: 'HPF', scFreq: 447, det: 'RMS', env: 'LIN', type: 'DLV-DYN', key: 'SELF' },
    eq: { on: true, bands: [
      { n: '1·LF', on: true, f: 110, g: -3.5, q: 1.2 }, { n: '2·LM', on: true, f: 420, g: -5.2, q: 3.4 },
      { n: '3·HM', on: true, f: 3200, g: 4.2, q: 2.1 }, { n: '4·HF', on: true, f: 9500, g: 3.0, q: 0.9 }] },
    sends: { bus: [], fx: [], busPan: [0, 0, 0] },
    _in: -40, _open: 1, _gr: 0, _lv: 0,
  };
  for (let k = 0; k < 6; k++) ch.sends.bus.push({ on: [0, 1, 2, 4, 5].includes(k), db: [-2.5, -8, -5.5, -100, 0, -3.5][k], tap: ['PRE-EQ', 'PRE-EQ', 'PRE-FD', 'PRE-EQ', 'POST-FD', 'SUBGRP'][k] });
  for (let k = 0; k < 4; k++) ch.sends.fx.push({ on: k < 3, db: [-6, -12, -15.5, -100][k], tap: 'POST-FD' });
  return Object.assign(ch, o);
};

NG.S = {
  scale: 1, sel: 0, bank: 0, view: 'overview', page: { preamp: 0, comp: 0 }, screen: 'processing',
  layer: 'inputs', // 'inputs' | 'c1' | 'c2' | 'c3'
  custom: {
    c1: ['ch:0', 'ch:1', 'ch:2', 'blank', 'ch:3', 'ch:4', 'ch:5', 'blank', 'bus:0', 'fx:0', 'main'],
    c2: ['ch:8', 'ch:9', 'ch:10', 'ch:11', 'blank', 'ch:16', 'main'],
    c3: ['ch:0', 'ch:3', 'ch:5', 'blank', 'ch:6', 'ch:7', 'ch:16', 'bus:4', 'main']
  },
  outTaps: ['POST-FD', 'POST-FD', 'POST-FD', 'POST-FD', 'POST-FD', 'POST-FD'],
  rt: { tab: 'custom', layer: 'c1', filter: 'all' },
  fxSel: 0,
  fxRack: [
    { id: 0, code: 'FX 1', name: 'easyVERB', sub: 'VOCAL HALL', color: '#c97aff', kind: 'reverb', active: true, mute: false, main: 2.4, p1: 28, p2: 6800, p3: 85, damp: 45, lc: 140, width: 100, mode: 'SEND', preset: 'WARM HALL' },
    { id: 1, code: 'FX 2', name: 'echoVERB', sub: 'WARM PLATE', color: '#1ec8ff', kind: 'reverb', active: true, mute: false, main: 1.6, p1: 14, p2: 8200, p3: 75, damp: 30, lc: 180, width: 90, mode: 'SEND', preset: 'VOCAL PLATE' },
    { id: 2, code: 'FX 3', name: 'beatDELAY', sub: 'STEREO 1/8D', color: '#2ee673', kind: 'delay', active: true, mute: false, main: 375, p1: 36, p2: 4500, p3: 70, damp: 50, lc: 220, width: 100, mode: 'SEND', preset: '1/8 DOTTED' },
    { id: 3, code: 'FX 4', name: 'Double', sub: 'ADT DOUBLER', color: '#ff9f1c', kind: 'mod', active: false, mute: false, main: 42, p1: 18, p2: 9500, p3: 65, damp: 20, lc: 120, width: 115, mode: 'INSERT', preset: 'THICK VOCAL' }
  ],
  clip: null, mixer: 'xr18', safeMute: false,
  automix: { xOn: true, yOn: true, on: true, bank: 0 },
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

NG.G = {
  rta: true, safe: false, scListen: false, sendsFdr: false,
  mTarget: 'main',
  lastSendTarget: 'bus0',
  mdb: 0, mmute: false, mpafl: false,
  fxDb: [-4, -6, -8, -10], fxMute: [false, false, false, false], fxPafl: [false, false, false, false],
  busDb: [0, -2, -3, -4, 0, -2], busMute: [false, false, false, false, false, false], busPafl: [false, false, false, false, false, false],
  busLink: [false, false, false],
  dcaDb: [0, 0, 0, 0], dcaMute: [false, false, false, false], dcaNames: ['VOKAL DCA', 'MÜZİK DCA', 'EFEKT DCA', 'KONUŞMA DCA'],
  mgMute: [false, false, false, false], mgNames: ['MUTE GRP 1', 'MUTE GRP 2', 'MUTE GRP 3', 'MUTE GRP 4']
};

NG.cur = () => NG.S.ch[NG.S.sel] || NG.S.ch[0];
NG.chCode = i => i >= 16 ? 'AUX IN' : 'CH' + String(i + 1).padStart(2, '0');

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
    return {
      id: 'main', kind: 'main', code: 'MAIN', name: 'MAIN LR', icon: '👑', color: '#1ec8ff',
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
      togglePafl: () => { NG.G.mpafl = !NG.G.mpafl; }
    };
  }
  const [type, idxStr] = id.split(':');
  const idx = +idxStr;
  if (type === 'ch') {
    const c = NG.S.ch[idx];
    const isSendsMode = () => !!(NG.G.mTarget && NG.G.mTarget !== 'main');
    const getSendRef = () => {
      if (NG.G.mTarget.startsWith('bus')) {
        const bi = +NG.G.mTarget.slice(3);
        return { ref: c.sends.bus[bi], num: bi + 1, label: 'B' + (bi + 1) };
      }
      const fi = +NG.G.mTarget.slice(2);
      return { ref: c.sends.fx[fi], num: 7 + fi, label: 'F' + (fi + 1) };
    };
    return {
      id, kind: 'ch', chIdx: idx, code: NG.chCode(idx), name: c.name, icon: c.icon,
      color: c.color || (idx >= 16 ? '#c97aff' : '#2ee673'),
      getDb: () => {
        if (!isSendsMode()) return c.db;
        const s = getSendRef();
        return (s.num <= 6 && s.ref.tap === 'SUBGRP') ? 0 : s.ref.db;
      },
      setDb: v => {
        NG.S.sel = idx;
        if (isSendsMode()) {
          const s = getSendRef();
          if (s.num <= 6 && s.ref.tap === 'SUBGRP') return;
          s.ref.db = v;
          if (s.num <= 6 && Array.isArray(NG.G.busLink) && NG.G.busLink[Math.floor((s.num - 1) / 2)]) {
            const pairIdx = ((s.num - 1) % 2 === 0) ? s.num : (s.num - 2);
            c.sends.bus[pairIdx].db = v;
            if (bridge) bridge.setSendLevel(idx, pairIdx + 1, v);
          }
          if (bridge) bridge.setSendLevel(idx, s.num, v);
          return;
        }
        c.db = v;
        if (bridge) bridge.setStripFader('ch', idx, v);
      },
      getMute: () => c.mute,
      toggleMute: () => {
        c.mute = !c.mute;
        if (bridge) bridge.setStripMute('ch', idx, c.mute);
      },
      getPafl: () => c.pafl,
      togglePafl: () => { c.pafl = !c.pafl; }
    };
  }
  if (type === 'bus') {
    return {
      id, kind: 'bus', busIdx: idx, code: 'BUS' + (idx + 1), name: NG.BUS_NAMES[idx], icon: '🔊', color: '#ff9f1c',
      getDb: () => NG.G.busDb[idx],
      setDb: v => {
        NG.G.busDb[idx] = v;
        if (bridge) bridge.setStripFader('bus', idx, v);
      },
      getMute: () => NG.G.busMute[idx],
      toggleMute: () => {
        NG.G.busMute[idx] = !NG.G.busMute[idx];
        if (bridge) bridge.setStripMute('bus', idx, NG.G.busMute[idx]);
      },
      getPafl: () => NG.G.busPafl[idx],
      togglePafl: () => { NG.G.busPafl[idx] = !NG.G.busPafl[idx]; }
    };
  }
  if (type === 'fx') {
    return {
      id, kind: 'fx', fxIdx: idx, code: 'FX' + (idx + 1), name: NG.FX_NAMES[idx][0], icon: '✨', color: '#c97aff',
      getDb: () => NG.G.fxDb[idx],
      setDb: v => {
        NG.G.fxDb[idx] = v;
        if (bridge) bridge.setStripFader('fx', idx, v);
      },
      getMute: () => NG.G.fxMute[idx],
      toggleMute: () => {
        NG.G.fxMute[idx] = !NG.G.fxMute[idx];
        if (bridge) bridge.setStripMute('fx', idx, NG.G.fxMute[idx]);
      },
      getPafl: () => NG.G.fxPafl[idx],
      togglePafl: () => { NG.G.fxPafl[idx] = !NG.G.fxPafl[idx]; }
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
  for (let i = 0; i < 6; i++) list.push('bus:' + i);
  for (let i = 0; i < 4; i++) list.push('fx:' + i);
  list.push('main');
  return list;
};

NG.resolve = function(path) {
  const parts = path.split('.');
  let o = (parts.length === 1 && parts[0] in NG.G) ? NG.G : NG.cur();
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
  return [o, parts[parts.length - 1]];
};
NG.getP = p => { const [o, k] = NG.resolve(p); return o[k]; };
NG.setP = (p, v) => { const [o, k] = NG.resolve(p); o[k] = v; };
NG.sgn = (v, d = 1) => (v > 0 ? '+' : '') + v.toFixed(d);
NG.hz = v => v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2).replace(/\.?0+$/, m => m === '.00' ? '' : m) + ' kHz' : Math.round(v) + ' Hz';
NG.FMT = {
  gain: v => NG.sgn(v, 1) + ' dB', db1: v => v <= -99 ? '-∞ dB' : v.toFixed(1) + ' dB',
  db1p: (v, p) => (p.endsWith('makeup') && v > 0 ? '+' : '') + v.toFixed(1) + ' dB',
  thr: v => 'THR ' + Math.round(v) + 'dB', hz: NG.hz, ms: v => (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ms', ms1: v => v.toFixed(1) + ' ms',
  ratio: v => v.toFixed(1) + ' : 1', pct: v => Math.round(v) + ' %', q: v => v.toFixed(2) + ' Q',
  panv: v => v === 0 ? '0' : (v < 0 ? 'L ' + Math.abs(Math.round(v)) : 'R ' + Math.round(v)),
  pan0: v => Math.round(v) === 0 ? '0' : (v < 0 ? 'L ' + Math.abs(Math.round(v)) : 'R ' + Math.round(v)),
  pans: v => String(Math.round(v)),
};
NG.toT = (v, a, b, log) => log ? Math.log(v / a) / Math.log(b / a) : (v - a) / (b - a);
NG.fromT = (t, a, b, log) => log ? a * Math.pow(b / a, t) : a + t * (b - a);

const FM = [[10, 0], [5, .13], [0, .26], [-5, .36], [-10, .46], [-20, .62], [-40, .82], [-100, 1]];
NG.dbToT = function(db) { for (let i = 0; i < FM.length - 1; i++) { const [d0, t0] = FM[i], [d1, t1] = FM[i + 1]; if (db <= d0 && db >= d1) return t0 + (t1 - t0) * (d0 - db) / (d0 - d1); } return db > 10 ? 0 : 1; };
NG.tToDb = function(t) { for (let i = 0; i < FM.length - 1; i++) { const [d0, t0] = FM[i], [d1, t1] = FM[i + 1]; if (t >= t0 && t <= t1) return d0 + (d1 - d0) * (t - t0) / (t1 - t0); } return -100; };
NG.topCss = t => `calc(14px + (100% - 28px) * ${t})`;
NG.dbTxt = db => db <= -99 ? '-∞ dB' : NG.sgn(db, 1).replace('+0.0', '0.0') + ' dB';
})();