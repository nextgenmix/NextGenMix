/* =========================================================
   NEXTGEN MIX · modules/drivers/x32-driver.js
   Behringer X32 / Midas M32 Tam Çift Yönlü OSC Sürücüsü
   - UDP Port: 10023
   - 32 Mono Kanal (/ch/01..32) + 8 Aux In (/auxin/01..08)
   - 16 MixBus (/bus/01..16) + Main LR (/main/st)
   - 8 Donanım DCA (/dca/1..8) + 6 Mute Group (/config/mute/1..6)
   - 4/8 FX Slot (/fx/1..8) + FX Returns (/fxrtn/01..08)
   - Canlı Metre (/meters/0, /meters/1, /meters/14 100-bant RTA)
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};

const X32_COLOR_TO_HEX = [
  '#5b6e82', '#ff3b47', '#2ee673', '#ffe14d', '#1ec8ff', '#c97aff', '#1ec8ff', '#eef4fa',
  '#5b6e82', '#ff3b47', '#2ee673', '#ff9f1c', '#1ec8ff', '#c97aff', '#1ec8ff', '#eef4fa'
];
const HEX_TO_X32_COLOR = {
  '#2ee673': 2, '#ff3b47': 1, '#ff9f1c': 11, '#ffe14d': 3,
  '#1ec8ff': 6, '#c97aff': 5, '#eef4fa': 7, '#5b6e82': 0
};

const COMP_RATIOS = [1.1, 1.3, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 7.0, 10.0, 20.0, 100.0];
const EQ_SHAPES = ['lcut', 'lshelf', 'bell', 'veq', 'hshelf', 'hcut'];
const GATE_MODES = ['EXP2', 'EXP3', 'EXP4', 'GATE', 'DUCK'];
const SC_FLT_MAP = { HPF: 1, LPF: 3, BPF: 5, PEAK: 7 };
const SC_FLT_REV = { 0: 'HPF', 1: 'HPF', 2: 'LPF', 3: 'LPF', 4: 'BPF', 5: 'BPF', 6: 'BPF', 7: 'PEAK', 8: 'PEAK' };
const BUS_TAP_MAP = { 'IN/LC': 0, 'PRE-EQ': 1, 'POST-EQ': 2, 'PRE-FD': 3, 'POST-FD': 4, 'SUBGRP': 5, PRE: 3, POST: 4 };
const BUS_TAP_REV = { 0: 'IN/LC', 1: 'PRE-EQ', 2: 'POST-EQ', 3: 'PRE-FD', 4: 'POST-FD', 5: 'SUBGRP' };

// X32 Key Source: 0=SELF, 1..32=CH01..32, 33..40=AUX1..8, 41..48=FX1..8, 49..64=BUS1..16
const KEY_SRC_MAP = { SELF: 0 };
const KEY_SRC_REV = { 0: 'SELF' };
for (let i = 1; i <= 32; i++) {
  const k = 'CH' + String(i).padStart(2, '0');
  KEY_SRC_MAP[k] = i; KEY_SRC_REV[i] = k;
}
for (let b = 1; b <= 16; b++) {
  const bk = 'BUS' + b;
  KEY_SRC_MAP[bk] = 48 + b;
  KEY_SRC_MAP['MIX' + b] = 48 + b;
  KEY_SRC_REV[48 + b] = bk;
}

// X32 & XR18 aynı Behringer X-serisi DSP eğrilerini kullanır (NG.xr18 varsa ortak paylaş)
const conv = NG.xr18 || {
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
  freqToFloat: hz => Math.max(0, Math.min(1, Math.log10(Math.max(20, Math.min(20000, Number(hz))) / 20) / 3)),
  floatToFreq: n => Math.round(20 * Math.pow(1000, Math.max(0, Math.min(1, Number(n))))),
  eqGainToFloat: db => (Math.max(-15, Math.min(15, Number(db))) + 15) / 30,
  floatToEqGain: n => Math.round(((Math.max(0, Math.min(1, Number(n))) - 0.5) * 30) * 10) / 10,
  qToFloat: q => (Math.max(0.3, Math.min(10, Number(q))) - 0.3) / 9.7,
  floatToQ: n => Math.round((0.3 + Math.max(0, Math.min(1, Number(n))) * 9.7) * 10) / 10,
  gainDbToFloat: db => (Math.max(-12, Math.min(60, Number(db))) + 12) / 72,
  floatToGainDb: n => Math.round((-12 + Math.max(0, Math.min(1, Number(n))) * 72) * 10) / 10,
  usbTrimToFloat: db => (Math.max(-18, Math.min(18, Number(db))) + 18) / 36,
  floatToUsbTrim: n => Math.round((-18 + Math.max(0, Math.min(1, Number(n))) * 36) * 10) / 10,
  hpfToFloat: hz => Math.max(0, Math.min(1, Math.log(Math.max(20, Math.min(400, Number(hz))) / 20) / Math.log(20))),
  floatToHpf: n => Math.round(20 * Math.pow(20, Math.max(0, Math.min(1, Number(n))))),
  panToFloat: p => Math.max(0, Math.min(1, (Number(p) + 100) / 200)),
  floatToPan: n => Math.round((Math.max(0, Math.min(1, Number(n))) * 200) - 100),
  gateThrToFloat: db => Math.max(0, Math.min(1, (db + 80) / 80)),
  floatToGateThr: n => Math.round((-80 + Math.max(0, Math.min(1, n)) * 80) * 10) / 10,
  gateRangeToFloat: db => Math.max(0, Math.min(1, db / 60)),
  floatToGateRange: n => Math.round((Math.max(0, Math.min(1, n)) * 60) * 10) / 10,
  attMsToFloat: ms => Math.max(0, Math.min(1, Number(ms) / 120)),
  floatToAttMs: n => Math.round(Math.max(0, Math.min(1, n)) * 120 * 2) / 2,
  holdMsToFloat: ms => Math.max(0, Math.min(1, Math.log(Math.max(0.02, Math.min(2000, Number(ms) || 0.02)) / 0.02) / Math.log(2000 / 0.02))),
  floatToHoldMs: n => Math.round(0.02 * Math.pow(2000 / 0.02, Math.max(0, Math.min(1, Number(n))))),
  relMsToFloat: ms => Math.max(0, Math.min(1, Math.log(Math.max(5, Math.min(4000, Number(ms) || 5)) / 5) / Math.log(4000 / 5))),
  floatToRelMs: n => Math.round(5 * Math.pow(4000 / 5, Math.max(0, Math.min(1, Number(n))))),
  compThrToFloat: db => Math.max(0, Math.min(1, (db + 60) / 60)),
  floatToCompThr: n => Math.round((-60 + Math.max(0, Math.min(1, n)) * 60) * 10) / 10,
  compMgainToFloat: db => Math.max(0, Math.min(1, db / 24)),
  floatToCompMgain: n => Math.round((Math.max(0, Math.min(1, n)) * 24) * 10) / 10,
  compRatioToIdx(ratio) {
    let best = 0, bestDiff = Infinity;
    for (let i = 0; i < COMP_RATIOS.length; i++) {
      const d = Math.abs(COMP_RATIOS[i] - ratio);
      if (d < bestDiff) { bestDiff = d; best = i; }
    }
    return best;
  },
  idxToCompRatio: i => COMP_RATIOS[Math.max(0, Math.min(COMP_RATIOS.length - 1, Math.round(i)))] || 3.0,
  amixWeightToFloat: db => Math.max(0, Math.min(1, (Number(db) + 12) / 24)),
  floatToAmixWeight: n => Math.round((-12 + Math.max(0, Math.min(1, n)) * 24) * 2) / 2
};

function chPath(idx0) {
  if (idx0 >= 32) {
    const auxNum = Math.min(8, Math.max(1, idx0 - 31));
    return '/auxin/' + String(auxNum).padStart(2, '0');
  }
  return '/ch/' + String(idx0 + 1).padStart(2, '0');
}

function busPath(idx0) {
  return '/bus/' + String(Math.max(1, Math.min(16, idx0 + 1))).padStart(2, '0');
}

function fxRetPath(idx0) {
  // X32 4 stereo FX returns = /fxrtn/01..08 (çiftler halinde 01, 03, 05, 07)
  const n = Math.max(1, Math.min(8, idx0 * 2 + 1));
  return '/fxrtn/' + String(n).padStart(2, '0');
}

function fxSendBusNum(fxIdx0) {
  // X32'de FX 1..4 standart olarak MixBus 13..16 üzerinden beslenir
  return 13 + Math.max(0, Math.min(3, fxIdx0));
}

function stripBase(kind, idx0) {
  if (kind === 'main') return '/main/st';
  if (kind === 'bus') return busPath(idx0);
  if (kind === 'fx' || kind === 'fxrtn') return fxRetPath(idx0);
  if (kind === 'fxsend') return '/bus/' + String(fxSendBusNum(idx0)).padStart(2, '0');
  if (kind === 'dca') return '/dca/' + String(Math.max(1, Math.min(8, idx0 + 1)));
  return chPath(idx0);
}

function linToDb(v) {
  if (!v || v <= 1e-6) return -90;
  return Math.max(-90, Math.min(6, 20 * Math.log10(v)));
}

const x32Driver = {
  id: 'x32',
  name: 'Behringer X32 / M32',
  shortName: 'X32',
  defaultPort: 10023,
  channels: 32,
  auxIns: 8,
  buses: 16,
  fxSlots: 8,
  dcas: 8,
  muteGroups: 6,
  hasHardwareDca: true,
  mixLayerIds: Array.from({ length: 16 }, (_, i) => 'bus:' + i).concat(['main']),
  conv,

  handshakeCmd: () => ({ address: '/xinfo', args: [] }),
  keepAliveCmd: () => ({ address: '/xremote', args: [] }),

  meterSubscribeCmds() {
    // X32: /meters/0 (giriş+bus+LR), /meters/1 (gate/comp GR), /meters/2 (bus+LR), /meters/15 (100-bant RTA)
    return [
      { address: '/meters', args: ['/meters/0', 0] },
      { address: '/meters', args: ['/meters/1', 0] },
      { address: '/meters', args: ['/meters/2', 0] },
      { address: '/meters', args: ['/meters/15', 0] }
    ];
  },

  /* ---------- Fader / Mute / Pan / DCA / MG ---------- */
  cmdFader(kind, idx0, db) {
    if (kind === 'dca') {
      return { address: `/dca/${idx0 + 1}/fader`, args: [{ type: 'f', value: conv.faderDbToFloat(db) }] };
    }
    return { address: `${stripBase(kind, idx0)}/mix/fader`, args: [{ type: 'f', value: conv.faderDbToFloat(db) }] };
  },
  cmdMute(kind, idx0, muted) {
    if (kind === 'dca') {
      return { address: `/dca/${idx0 + 1}/on`, args: [{ type: 'i', value: muted ? 0 : 1 }] };
    }
    return { address: `${stripBase(kind, idx0)}/mix/on`, args: [{ type: 'i', value: muted ? 0 : 1 }] };
  },
  cmdPan(kind, idx0, pan100) {
    if (kind === 'dca') return null;
    return { address: `${stripBase(kind, idx0)}/mix/pan`, args: [{ type: 'f', value: conv.panToFloat(pan100) }] };
  },
  cmdDcaFader(dcaIdx0, db) {
    return { address: `/dca/${dcaIdx0 + 1}/fader`, args: [{ type: 'f', value: conv.faderDbToFloat(db) }] };
  },
  cmdDcaMute(dcaIdx0, muted) {
    return { address: `/dca/${dcaIdx0 + 1}/on`, args: [{ type: 'i', value: muted ? 0 : 1 }] };
  },
  cmdChDcaMask(chIdx0, dcaArr) {
    let mask = 0;
    if (Array.isArray(dcaArr)) dcaArr.forEach((on, k) => { if (on) mask |= (1 << k); });
    return { address: `${chPath(chIdx0)}/grp/dca`, args: [{ type: 'i', value: mask }] };
  },
  cmdMuteGroup(mgIdx0, muted) {
    return { address: `/config/mute/${mgIdx0 + 1}`, args: [{ type: 'i', value: muted ? 1 : 0 }] };
  },
  cmdChMuteGroupMask(chIdx0, mgArr) {
    let mask = 0;
    if (Array.isArray(mgArr)) mgArr.forEach((on, k) => { if (on) mask |= (1 << k); });
    return { address: `${chPath(chIdx0)}/grp/mute`, args: [{ type: 'i', value: mask }] };
  },
  cmdSolo(kind, idx0, on) {
    let sw = 71; // Main LR
    if (kind === 'ch') sw = idx0 < 32 ? (idx0 + 1) : (33 + Math.min(7, idx0 - 32));
    else if (kind === 'bus') sw = 49 + Math.max(0, Math.min(15, idx0 | 0));
    else if (kind === 'fx' || kind === 'fxrtn') sw = 41 + Math.max(0, Math.min(3, idx0 | 0)) * 2;
    else if (kind === 'fxsend') sw = 49 + 12 + Math.max(0, Math.min(3, idx0 | 0));
    else if (kind === 'dca') sw = 73 + Math.max(0, Math.min(7, idx0 | 0));
    return { address: `/-stat/solosw/${String(sw).padStart(2, '0')}`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdClearSolo() {
    return { address: '/-action/clearsolo', args: [{ type: 'i', value: 1 }] };
  },

  /* ---------- Preamp / Config / Name / Color ---------- */
  cmdPreampGain(chIdx0, db) {
    if (chIdx0 >= 32) return this.cmdUsbTrim(chIdx0, db);
    const ha = String(chIdx0).padStart(3, '0');
    return { address: `/headamp/${ha}/gain`, args: [{ type: 'f', value: conv.gainDbToFloat(db) }] };
  },
  cmdUsbTrim(chIdx0, db) {
    return { address: `${chPath(chIdx0)}/preamp/trim`, args: [{ type: 'f', value: conv.usbTrimToFloat(db) }] };
  },
  cmdPhantom(chIdx0, on) {
    if (chIdx0 >= 32) return null;
    const ha = String(chIdx0).padStart(3, '0');
    return { address: `/headamp/${ha}/phantom`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdPhase(chIdx0, inv) {
    return { address: `${chPath(chIdx0)}/preamp/invert`, args: [{ type: 'i', value: inv ? 1 : 0 }] };
  },
  cmdHpfOn(chIdx0, on) {
    if (chIdx0 >= 32) return null;
    return { address: `${chPath(chIdx0)}/preamp/hpon`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdHpfFreq(chIdx0, hz) {
    if (chIdx0 >= 32) return null;
    return { address: `${chPath(chIdx0)}/preamp/hpf`, args: [{ type: 'f', value: conv.hpfToFloat(hz) }] };
  },
  cmdInputSource(chIdx0, isUsb) {
    // X32 routing bloğu 8'li bloklar halinde çalışır (/config/routing/IN/1-8..25-32)
    if (chIdx0 >= 32) return null;
    const grp = Math.floor(chIdx0 / 8);
    const blkName = ['1-8', '9-16', '17-24', '25-32'][grp] || '1-8';
    // Local 1-32 = 0..3, Card (USB) 1-32 = 16..19
    return { address: `/config/routing/IN/${blkName}`, args: [{ type: 'i', value: (isUsb ? 16 : 0) + grp }] };
  },
  cmdChSource(chIdx0, srcId) {
    // X32 kanal bazlı giriş kaynağı (/ch/01..32/config/source · 0=OFF, 1..32=In01..32, 33..38=Aux1..6, 39..40=USB L/R, 41..48=FX1L..4R)
    const id = Math.max(0, Math.min(64, Number(srcId) | 0));
    return { address: `${chPath(chIdx0)}/config/source`, args: [{ type: 'i', value: id }] };
  },
  cmdChannelName(kind, idx0, name) {
    return { address: `${stripBase(kind, idx0)}/config/name`, args: [String(name || '').slice(0, 12)] };
  },
  cmdChannelColor(kind, idx0, hex) {
    const col = HEX_TO_X32_COLOR[String(hex || '').toLowerCase()] ?? 6;
    return { address: `${stripBase(kind, idx0)}/config/color`, args: [{ type: 'i', value: col }] };
  },
  cmdMainAssign(kind, idx0, on) {
    return { address: `${stripBase(kind, idx0)}/mix/st`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdChannelLink(chIdx0, on) {
    if (chIdx0 >= 32) return null;
    const odd = (chIdx0 - (chIdx0 % 2)) + 1;
    return { address: `/config/chlink/${odd}-${odd + 1}`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdBusLink(pairIdx0, linked) {
    const odd = pairIdx0 * 2 + 1;
    return { address: `/config/buslink/${odd}-${odd + 1}`, args: [{ type: 'i', value: linked ? 1 : 0 }] };
  },
  cmdChannelInsert(kind, idx0, on, slotIdx0, sideIdx0 = 0) {
    const base = stripBase(kind, idx0);
    const cmds = [{ address: `${base}/insert/on`, args: [{ type: 'i', value: on ? 1 : 0 }] }];
    if (typeof slotIdx0 === 'number' && slotIdx0 >= 0) {
      const selVal = slotIdx0 * 2 + (sideIdx0 ? 2 : 1);
      cmds.push({ address: `${base}/insert/sel`, args: [{ type: 'i', value: selVal }] });
    }
    return cmds;
  },

  /* ---------- PEQ (4-bant CH/AUX/FXRET, 6-bant BUS/LR) ---------- */
  cmdEqOn(kind, idx0, on) {
    return { address: `${stripBase(kind, idx0)}/eq/on`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdEqBand(kind, idx0, bIdx0, p) {
    const base = `${stripBase(kind, idx0)}/eq/${bIdx0 + 1}`;
    const cmds = [];
    if (p.shape !== undefined) {
      const ti = EQ_SHAPES.indexOf(p.shape);
      if (ti >= 0) cmds.push({ address: `${base}/type`, args: [{ type: 'i', value: ti }] });
    }
    if (p.f !== undefined) cmds.push({ address: `${base}/f`, args: [{ type: 'f', value: conv.freqToFloat(p.f) }] });
    if (p.g !== undefined) cmds.push({ address: `${base}/g`, args: [{ type: 'f', value: conv.eqGainToFloat(p.g) }] });
    if (p.q !== undefined) cmds.push({ address: `${base}/q`, args: [{ type: 'f', value: conv.qToFloat(p.q) }] });
    return cmds;
  },
  cmdLrEq(on, filters, kind = 'main', idx0 = 0) {
    const base = stripBase(kind, idx0);
    const cmds = [{ address: `${base}/eq/on`, args: [{ type: 'i', value: on ? 1 : 0 }] }];
    if (Array.isArray(filters)) {
      filters.slice(0, 6).forEach((flt, i) => {
        const b = `${base}/eq/${i + 1}`;
        cmds.push({ address: `${b}/type`, args: [{ type: 'i', value: 2 }] });
        cmds.push({ address: `${b}/f`, args: [{ type: 'f', value: conv.freqToFloat(flt.hz || 1000) }] });
        cmds.push({ address: `${b}/g`, args: [{ type: 'f', value: conv.eqGainToFloat(flt.active ? (flt.gain || -6) : 0) }] });
        cmds.push({ address: `${b}/q`, args: [{ type: 'f', value: conv.qToFloat(Math.min(10, flt.q || 10)) }] });
      });
    }
    return cmds;
  },

  /* ---------- Gate & Dynamics / Comp ---------- */
  cmdGate(chIdx0, p) {
    if (chIdx0 >= 32) return [];
    const base = `${chPath(chIdx0)}/gate`;
    const cmds = [];
    if (p.on !== undefined) cmds.push({ address: `${base}/on`, args: [{ type: 'i', value: p.on ? 1 : 0 }] });
    if (p.mode !== undefined) {
      const mi = GATE_MODES.indexOf(String(p.mode).toUpperCase());
      if (mi >= 0) cmds.push({ address: `${base}/mode`, args: [{ type: 'i', value: mi }] });
    }
    if (p.thr !== undefined) cmds.push({ address: `${base}/thr`, args: [{ type: 'f', value: conv.gateThrToFloat(p.thr) }] });
    if (p.range !== undefined) cmds.push({ address: `${base}/range`, args: [{ type: 'f', value: conv.gateRangeToFloat(p.range) }] });
    if (p.att !== undefined) cmds.push({ address: `${base}/attack`, args: [{ type: 'f', value: conv.attMsToFloat(p.att) }] });
    if (p.hold !== undefined) cmds.push({ address: `${base}/hold`, args: [{ type: 'f', value: conv.holdMsToFloat(p.hold) }] });
    if (p.rel !== undefined) cmds.push({ address: `${base}/release`, args: [{ type: 'f', value: conv.relMsToFloat(p.rel) }] });
    if (p.keyOn !== undefined) cmds.push({ address: `${base}/filter/on`, args: [{ type: 'i', value: p.keyOn ? 1 : 0 }] });
    if (p.fltType !== undefined) cmds.push({ address: `${base}/filter/type`, args: [{ type: 'i', value: SC_FLT_MAP[p.fltType] ?? 1 }] });
    if (p.keyFreq !== undefined) cmds.push({ address: `${base}/filter/f`, args: [{ type: 'f', value: conv.freqToFloat(p.keyFreq) }] });
    if (p.keySrc !== undefined) cmds.push({ address: `${base}/keysrc`, args: [{ type: 'i', value: KEY_SRC_MAP[String(p.keySrc).toUpperCase()] ?? 0 }] });
    return cmds;
  },
  cmdComp(kind, idx0, p) {
    if (kind === 'ch' && idx0 >= 32) return [];
    const base = `${stripBase(kind, idx0)}/dyn`;
    const cmds = [];
    if (p.on !== undefined) cmds.push({ address: `${base}/on`, args: [{ type: 'i', value: p.on ? 1 : 0 }] });
    if (p.mode !== undefined) cmds.push({ address: `${base}/mode`, args: [{ type: 'i', value: String(p.mode).toUpperCase() === 'LIMITER' ? 1 : 0 }] });
    if (p.thr !== undefined) cmds.push({ address: `${base}/thr`, args: [{ type: 'f', value: conv.compThrToFloat(p.thr) }] });
    if (p.ratio !== undefined) cmds.push({ address: `${base}/ratio`, args: [{ type: 'i', value: conv.compRatioToIdx(p.ratio) }] });
    if (p.makeup !== undefined) cmds.push({ address: `${base}/mgain`, args: [{ type: 'f', value: conv.compMgainToFloat(p.makeup) }] });
    if (p.att !== undefined) cmds.push({ address: `${base}/attack`, args: [{ type: 'f', value: conv.attMsToFloat(p.att) }] });
    if (p.hold !== undefined) cmds.push({ address: `${base}/hold`, args: [{ type: 'f', value: conv.holdMsToFloat(p.hold) }] });
    if (p.rel !== undefined) cmds.push({ address: `${base}/release`, args: [{ type: 'f', value: conv.relMsToFloat(p.rel) }] });
    if (p.mix !== undefined) cmds.push({ address: `${base}/mix`, args: [{ type: 'f', value: Math.max(0, Math.min(1, Number(p.mix) / 100)) }] });
    if (p.knee !== undefined) cmds.push({ address: `${base}/knee`, args: [{ type: 'i', value: String(p.knee).toUpperCase() === 'SOFT' ? 3 : 0 }] });
    if (p.det !== undefined) cmds.push({ address: `${base}/det`, args: [{ type: 'i', value: String(p.det).toUpperCase() === 'RMS' ? 1 : 0 }] });
    if (p.env !== undefined) cmds.push({ address: `${base}/env`, args: [{ type: 'i', value: String(p.env).toUpperCase() === 'LOG' ? 1 : 0 }] });
    if (p.scOn !== undefined) cmds.push({ address: `${base}/filter/on`, args: [{ type: 'i', value: p.scOn ? 1 : 0 }] });
    if (p.scType !== undefined) cmds.push({ address: `${base}/filter/type`, args: [{ type: 'i', value: SC_FLT_MAP[p.scType] ?? 1 }] });
    if (p.scFreq !== undefined) cmds.push({ address: `${base}/filter/f`, args: [{ type: 'f', value: conv.freqToFloat(p.scFreq) }] });
    if (p.key !== undefined) cmds.push({ address: `${base}/keysrc`, args: [{ type: 'i', value: KEY_SRC_MAP[String(p.key).toUpperCase()] ?? 0 }] });
    return cmds;
  },

  /* ---------- Channel Sends (MixBus 01..16) ---------- */
  // Not: UI'dan gelen num: Bus için 1..16; FX 1..4 için özel aralık 101..104 veya 7..10 (XR18 uyumluluk)
  _resolveSendBus(num) {
    if (num >= 101 && num <= 104) return 13 + (num - 101);
    return Math.max(1, Math.min(16, num));
  },
  cmdSendLevel(kind, idx0, num, db) {
    const sn = String(this._resolveSendBus(num)).padStart(2, '0');
    return { address: `${stripBase(kind, idx0)}/mix/${sn}/level`, args: [{ type: 'f', value: conv.faderDbToFloat(db) }] };
  },
  cmdSendOn(kind, idx0, num, on) {
    const sn = String(this._resolveSendBus(num)).padStart(2, '0');
    return { address: `${stripBase(kind, idx0)}/mix/${sn}/on`, args: [{ type: 'i', value: on ? 1 : 0 }] };
  },
  cmdSendTap(kind, idx0, num, tap) {
    const sn = String(this._resolveSendBus(num)).padStart(2, '0');
    return { address: `${stripBase(kind, idx0)}/mix/${sn}/type`, args: [{ type: 'i', value: BUS_TAP_MAP[tap] ?? 3 }] };
  },
  cmdSendPan(chIdx0, oddBus, pan100) {
    const sn = String(Math.max(1, Math.min(15, oddBus))).padStart(2, '0');
    return { address: `${chPath(chIdx0)}/mix/${sn}/pan`, args: [{ type: 'f', value: conv.panToFloat(pan100) }] };
  },

  /* ---------- Automix (X32 Firmware v2.12+ CH01..08 X/Y) ---------- */
  cmdAutomixEnable(grpOrOn, on) {
    if (typeof grpOrOn === 'string') {
      const g = grpOrOn.toUpperCase() === 'Y' ? 'Y' : 'X';
      return { address: `/config/amixenable/${g}`, args: [{ type: 'i', value: on ? 1 : 0 }] };
    }
    return [
      { address: '/config/amixenable/X', args: [{ type: 'i', value: grpOrOn ? 1 : 0 }] },
      { address: '/config/amixenable/Y', args: [{ type: 'i', value: grpOrOn ? 1 : 0 }] }
    ];
  },
  cmdAutomixGroup(chIdx0, grp) {
    if (chIdx0 >= 8) return null;
    const v = grp === 'X' ? 1 : (grp === 'Y' ? 2 : 0);
    return { address: `${chPath(chIdx0)}/automix/group`, args: [{ type: 'i', value: v }] };
  },
  cmdAutomixWeight(chIdx0, wDb) {
    if (chIdx0 >= 8) return null;
    return { address: `${chPath(chIdx0)}/automix/weight`, args: [{ type: 'f', value: conv.amixWeightToFloat(wDb) }] };
  },

  /* ---------- FX Rack, Oscillator, Snapshots, Sample Rate ---------- */
  cmdFxType(slotIdx0, typeId) {
    return { address: `/fx/${slotIdx0 + 1}/type`, args: [{ type: 'i', value: Math.max(0, typeId | 0) }] };
  },
  cmdFxInsertMode(slotIdx0, isIns) {
    // X32'de FX 5..8 donanımsal olarak her zaman Insert'tir
    const forceIns = slotIdx0 >= 4 ? true : !!isIns;
    const srcVal = forceIns ? 0 : (13 + (slotIdx0 % 4));
    return [
      { address: `/fx/${slotIdx0 + 1}/source/l`, args: [{ type: 'i', value: srcVal }] },
      { address: `/fx/${slotIdx0 + 1}/source/r`, args: [{ type: 'i', value: srcVal }] }
    ];
  },
  cmdFxSourceLR(slotIdx0, srcL, srcR) {
    // X32 /fx/1..4/source/l|r: 0=Insert, 1..16=MixBus 1..16
    const cmds = [];
    if (srcL !== undefined) cmds.push({ address: `/fx/${slotIdx0 + 1}/source/l`, args: [{ type: 'i', value: Math.max(0, Math.min(16, srcL | 0)) }] });
    if (srcR !== undefined) cmds.push({ address: `/fx/${slotIdx0 + 1}/source/r`, args: [{ type: 'i', value: Math.max(0, Math.min(16, srcR | 0)) }] });
    return cmds;
  },
  /* ---------- X32 Stagebox (AES50 A/B), Card/Dante, Ultranet P16 & Clock ---------- */
  cmdRoutingBlock(section, blockLabel, valIdx) {
    // section: 'IN' | 'AES50A' | 'AES50B' | 'CARD'  | blockLabel: '1-8' .. '41-48'
    return { address: `/config/routing/${section}/${blockLabel}`, args: [{ type: 'i', value: Math.max(0, valIdx | 0) }] };
  },
  cmdP16Out(p16Num1To16, srcIdx, tapIdx) {
    const nn = String(Math.max(1, Math.min(16, p16Num1To16 | 0))).padStart(2, '0');
    const cmds = [];
    if (srcIdx !== undefined) cmds.push({ address: `/outputs/p16/${nn}/src`, args: [{ type: 'i', value: Math.max(0, srcIdx | 0) }] });
    if (tapIdx !== undefined) cmds.push({ address: `/outputs/p16/${nn}/pos`, args: [{ type: 'i', value: Math.max(0, Math.min(8, tapIdx | 0)) }] });
    return cmds;
  },
  cmdClockSource(srcIdx) {
    // 0=INT, 1=AES50A, 2=AES50B, 3=EXP CARD (Dante/USB/MADI)
    return { address: '/config/sync/source', args: [{ type: 'i', value: Math.max(0, Math.min(3, srcIdx | 0)) }] };
  },
  cmdFxParam(slotIdx0, parIdx1, norm) {
    const pp = String(Math.max(1, Math.min(64, parIdx1 | 0))).padStart(2, '0');
    return { address: `/fx/${slotIdx0 + 1}/par/${pp}`, args: [{ type: 'f', value: Math.max(0, Math.min(1, Number(norm))) }] };
  },
  cmdOscillator(p) {
    const cmds = [];
    if (p.levelDbfs !== undefined) {
      const norm = Math.max(0, Math.min(1, (Number(p.levelDbfs) + 60) / 60));
      cmds.push({ address: '/config/osc/level', args: [{ type: 'f', value: norm }] });
    } else if (p.levelDb !== undefined) {
      cmds.push({ address: '/config/osc/level', args: [{ type: 'f', value: conv.faderDbToFloat(p.levelDb) }] });
    }
    if (p.freqHz !== undefined) cmds.push({ address: '/config/osc/f1', args: [{ type: 'f', value: conv.freqToFloat(p.freqHz) }] });
    if (p.wave !== undefined) {
      const tIdx = p.wave === 'PINK' ? 1 : (p.wave === 'WHITE' ? 2 : 0);
      cmds.push({ address: '/config/osc/type', args: [{ type: 'i', value: tIdx }] });
    } else if (p.typeIdx !== undefined) {
      cmds.push({ address: '/config/osc/type', args: [{ type: 'i', value: p.typeIdx | 0 }] });
    }
    if (p.target !== undefined) {
      let dest = 0; // Main LR
      const bm = String(p.target).match(/(?:MIX|BUS|AUX)\s*(\d+)/i);
      const mm = String(p.target).match(/MTX\s*(\d+)/i);
      if (bm) dest = Math.max(1, Math.min(16, +bm[1]));
      else if (mm) dest = 16 + Math.max(1, Math.min(6, +mm[1]));
      cmds.push({ address: '/config/osc/dest', args: [{ type: 'i', value: dest }] });
    } else if (p.destIdx !== undefined) {
      cmds.push({ address: '/config/osc/dest', args: [{ type: 'i', value: p.destIdx | 0 }] });
    }
    if (p.on !== undefined) cmds.push({ address: '/config/osc/on', args: [{ type: 'i', value: p.on ? 1 : 0 }] });
    return cmds;
  },
  cmdRtaSource(kind, idx0) {
    let src = 70; // Main LR
    if (kind === 'ch') {
      const i = idx0 | 0;
      src = i < 32 ? Math.max(0, i) : (32 + Math.min(7, i - 32));
    } else if (kind === 'bus') {
      src = 48 + Math.max(0, Math.min(15, idx0 | 0));
    } else if (kind === 'fx' || kind === 'fxrtn') {
      src = 40 + Math.max(0, Math.min(3, idx0 | 0)) * 2;
    }
    return { address: '/-prefs/rta/source', args: [{ type: 'i', value: src }] };
  },
  cmdSnapshotLoad(slot1) {
    return { address: '/-action/goscene', args: [{ type: 'i', value: Math.max(0, (slot1 | 0) - 1) }] };
  },
  cmdSnapshotSave(slot1, name) {
    const s = String(Math.max(0, (slot1 | 0) - 1)).padStart(3, '0');
    const cmds = [];
    if (name) cmds.push({ address: `/-show/showfile/scene/${s}/name`, args: [String(name).slice(0, 32)] });
    cmds.push({ address: '/-action/savescene', args: [{ type: 'i', value: Math.max(0, (slot1 | 0) - 1) }] });
    return cmds;
  },
  cmdSnapshotNameQueries() {
    const out = ['/-show/prepos/current'];
    for (let i = 0; i < 100; i++) out.push(`/-show/showfile/scene/${String(i).padStart(3, '0')}/name`);
    return out;
  },
  cmdSampleRate(srStr) {
    const is441 = String(srStr || '').includes('44.1');
    return { address: '/config/sync/rate', args: [{ type: 'i', value: is441 ? 1 : 0 }] };
  },

  /* ---------- 2 Dalgalı Tam Senkronizasyon & Hızlı Delta Sorguları ---------- */
  buildDeltaSyncQueries() {
    const list = ['/main/st/mix/fader', '/main/st/mix/on'];
    for (let i = 0; i < 32; i++) {
      const p = chPath(i);
      list.push(`${p}/mix/fader`, `${p}/mix/on`);
    }
    for (let i = 0; i < 16; i++) {
      const b = busPath(i);
      list.push(`${b}/mix/fader`, `${b}/mix/on`);
    }
    for (let i = 1; i <= 8; i++) list.push(`/dca/${i}/fader`, `/dca/${i}/on`);
    for (let i = 1; i <= 6; i++) list.push(`/config/mute/${i}`);
    return list;
  },
  buildSyncQueries() {
    const wave1 = ['/main/st/mix/fader', '/main/st/mix/on', '/main/st/mix/pan'];
    for (let i = 0; i < 32; i++) {
      const p = chPath(i);
      wave1.push(`${p}/config/name`, `${p}/config/color`, `${p}/mix/fader`, `${p}/mix/on`, `${p}/mix/pan`, `${p}/mix/st`, `${p}/grp/dca`, `${p}/grp/mute`);
    }
    for (let i = 0; i < 16; i++) {
      const b = busPath(i);
      wave1.push(`${b}/config/name`, `${b}/mix/fader`, `${b}/mix/on`);
    }
    for (let i = 0; i < 8; i++) {
      wave1.push(`/dca/${i + 1}/config/name`, `/dca/${i + 1}/fader`, `/dca/${i + 1}/on`);
    }
    for (let i = 1; i <= 6; i++) wave1.push(`/config/mute/${i}`);

    const wave2 = ['/main/st/eq/on', '/main/st/dyn/on', '/config/amixenable/X', '/config/amixenable/Y'];
    for (let i = 0; i < 32; i++) {
      const p = chPath(i);
      const ha = String(i).padStart(3, '0');
      wave2.push(`/headamp/${ha}/gain`, `/headamp/${ha}/phantom`, `${p}/preamp/invert`, `${p}/preamp/hpon`, `${p}/preamp/hpf`, `${p}/eq/on`, `${p}/gate/on`, `${p}/dyn/on`);
      if (i < 8) wave2.push(`${p}/automix/group`, `${p}/automix/weight`);
      for (let b = 1; b <= 4; b++) wave2.push(`${p}/eq/${b}/type`, `${p}/eq/${b}/f`, `${p}/eq/${b}/g`, `${p}/eq/${b}/q`);
    }
    for (let i = 0; i < 4; i++) {
      wave2.push(`/fx/${i + 1}/type`, `${fxRetPath(i)}/mix/fader`, `${fxRetPath(i)}/mix/on`);
    }
    for (let ch = 1; ch <= 31; ch += 2) {
      wave2.push(`/config/chlink/${ch}-${ch + 1}`);
    }
    for (let b = 1; b <= 15; b += 2) {
      wave2.push(`/config/buslink/${b}-${b + 1}`);
    }
    return { wave1, wave2 };
  },

  /* ---------- Binary Metre / RTA Çözücü (/meters/0, /meters/1, /meters/14) ---------- */
  handleMeterPacket(address, args, meters) {
    if (!args || !(args[0] instanceof Uint8Array)) return false;
    return this.decodeMeters(address, args[0], meters);
  },

  decodeMeters(address, blob, meters) {
    if (!(blob instanceof Uint8Array) || blob.length < 8) return false;
    const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
    const count = dv.getInt32(0, true);
    if (count <= 0 || 4 + count * 4 > blob.length) return false;

    if (address === '/meters/0') {
      // X32 /meters/0: 0..31=CH1-32, 32..39=AUX1-8, 40..47=FX1-8, 48..63=BUS1-16, 64..69=MTX1-6, 70..71=LR
      for (let i = 0; i < Math.min(32, count); i++) {
        if (i < meters.ch.length) meters.ch[i] = linToDb(dv.getFloat32(4 + i * 4, true));
      }
      for (let i = 0; i < 8 && 32 + i < count; i++) {
        if (32 + i < meters.ch.length) meters.ch[32 + i] = linToDb(dv.getFloat32(4 + (32 + i) * 4, true));
      }
      for (let i = 0; i < 4 && 40 + i * 2 < count; i++) {
        meters.fx[i] = linToDb(dv.getFloat32(4 + (40 + i * 2) * 4, true));
      }
      for (let i = 0; i < 16 && 48 + i < count; i++) {
        if (i < meters.bus.length) meters.bus[i] = linToDb(dv.getFloat32(4 + (48 + i) * 4, true));
      }
      if (count >= 72) {
        meters.lr[0] = linToDb(dv.getFloat32(4 + 70 * 4, true));
        meters.lr[1] = linToDb(dv.getFloat32(4 + 71 * 4, true));
      }
      meters.live = true;
      meters.lastMeterTs = performance.now();
      return true;
    }

    if (address === '/meters/1') {
      // X32 /meters/1: 0..31=CH Gate GR, 32..63=CH Dyn/Comp GR, 64..79=Bus Dyn GR, 86..87=Main LR Dyn GR
      const toGrDb = v => (v > 1e-4 && v < 0.999) ? Math.min(24, -20 * Math.log10(v)) : 0;
      for (let i = 0; i < Math.min(32, count); i++) {
        if (meters.gateGr && i < meters.gateGr.length) meters.gateGr[i] = toGrDb(dv.getFloat32(4 + i * 4, true));
      }
      for (let i = 0; i < 32 && 32 + i < count; i++) {
        if (meters.compGr && i < meters.compGr.length) meters.compGr[i] = toGrDb(dv.getFloat32(4 + (32 + i) * 4, true));
      }
      for (let i = 0; i < 16 && 64 + i < count; i++) {
        if (meters.busCompGr && i < meters.busCompGr.length) meters.busCompGr[i] = toGrDb(dv.getFloat32(4 + (64 + i) * 4, true));
      }
      if (count >= 87) {
        meters.lrCompGr = toGrDb(dv.getFloat32(4 + 86 * 4, true));
      }
      meters.live = true;
      meters.lastMeterTs = performance.now();
      return true;
    }

    if (address === '/meters/2') {
      // X32 /meters/2: 0..15=MixBus 1-16, 16..21=Matrix 1-6, 22..23=Main LR
      for (let i = 0; i < 16 && i < count; i++) {
        if (i < meters.bus.length) meters.bus[i] = linToDb(dv.getFloat32(4 + i * 4, true));
      }
      if (count >= 24) {
        meters.lr[0] = linToDb(dv.getFloat32(4 + 22 * 4, true));
        meters.lr[1] = linToDb(dv.getFloat32(4 + 23 * 4, true));
      }
      meters.live = true;
      meters.lastMeterTs = performance.now();
      return true;
    }

    if (address === '/meters/15' || (address.startsWith('/meters/') && count >= 100)) {
      // X32 100-bant RTA (/meters/15)
      const n = Math.min(100, count);
      for (let i = 0; i < n; i++) {
        meters.rta[i] = linToDb(dv.getFloat32(4 + i * 4, true));
      }
      meters.live = true;
      meters.lastMeterTs = performance.now();
      return true;
    }
    return false;
  },

  /* ---------- Gelen OSC Mesajlarını NG.S / NG.G'ye Uygula ---------- */
  applyParameter(address, args, S, G) {
    return this.parseMessage({ address, args: args || [] }, S, G);
  },

  parseMessage(msg, S, G) {
    const addr = msg.address;
    const val = msg.args[0];

    // Main Stereo LR
    if (addr === '/main/st/mix/fader') { G.mdb = conv.floatToFaderDb(val); return true; }
    if (addr === '/main/st/mix/on')    { G.mmute = !val; return true; }
    if (addr === '/main/st/mix/pan' && S.mainLr) { S.mainLr.pan = conv.floatToPan(val); return true; }
    if (addr === '/main/st/eq/on' && S.mainLr)   { S.mainLr.eq.on = !!val; return true; }
    if (addr === '/main/st/dyn/on' && S.mainLr)  { S.mainLr.comp.on = !!val; return true; }
    const lrEqM = addr.match(/^\/main\/st\/eq\/([1-6])\/(type|f|g|q)$/);
    if (lrEqM && S.mainLr && S.mainLr.eq && S.mainLr.eq.bands[+lrEqM[1] - 1]) {
      const b = S.mainLr.eq.bands[+lrEqM[1] - 1];
      if (lrEqM[2] === 'type') b.shape = EQ_SHAPES[val | 0] || 'bell';
      else if (lrEqM[2] === 'f') b.f = conv.floatToFreq(val);
      else if (lrEqM[2] === 'g') b.g = conv.floatToEqGain(val);
      else if (lrEqM[2] === 'q') b.q = conv.floatToQ(val);
      return true;
    }

    // FX Slots (/fx/1..8/type & /fx/1..4/source/l|r)
    const fxM = addr.match(/^\/fx\/([1-8])\/(type|source\/(l|r))$/);
    if (fxM && S.fxRack && S.fxRack[+fxM[1] - 1]) {
      const fi = +fxM[1] - 1;
      const fx = S.fxRack[fi];
      if (fxM[2] === 'type') {
        fx.xrTypeId = val | 0;
        if (window.NG && typeof window.NG.applyFxTypeFromDriver === 'function') {
          window.NG.applyFxTypeFromDriver(fi, fx.xrTypeId);
        }
        return true;
      }
      if (fxM[3] === 'l') { fx.srcL = val | 0; fx.mode = (fx.srcL === 0 && fx.srcR === 0) ? 'INSERT' : 'SEND'; return true; }
      if (fxM[3] === 'r') { fx.srcR = val | 0; fx.mode = (fx.srcL === 0 && fx.srcR === 0) ? 'INSERT' : 'SEND'; return true; }
    }

    // Aktif Sahne İndeksi (/-show/prepos/current -> 0..99, UI 1..100)
    if (addr === '/-show/prepos/current') {
      if (!S.hwSnapState) S.hwSnapState = { index: 1, names: Array.from({ length: 100 }, () => '') };
      S.hwSnapState.index = Math.max(1, Math.min(100, (val | 0) + 1));
      return true;
    }

    // Scene Adları (/-show/showfile/scene/000..099/name)
    const scM = addr.match(/^\/-show\/showfile\/scene\/(\d{3})\/name$/);
    if (scM) {
      const si = +scM[1];
      if (si >= 0 && si < 100) {
        if (!S.hwSnapState) S.hwSnapState = { index: 1, names: Array.from({ length: 100 }, () => '') };
        if (!Array.isArray(S.hwSnapState.names)) S.hwSnapState.names = Array.from({ length: 100 }, () => '');
        while (S.hwSnapState.names.length < 100) S.hwSnapState.names.push('');
        S.hwSnapState.names[si] = String(val || '').trim();
        return true;
      }
    }

    // Hardware DCAs (/dca/1..8)
    const dcaM = addr.match(/^\/dca\/([1-8])\/(fader|on|config\/name)$/);
    if (dcaM) {
      const di = +dcaM[1] - 1;
      if (dcaM[2] === 'fader') G.dcaDb[di] = conv.floatToFaderDb(val);
      else if (dcaM[2] === 'on') G.dcaMute[di] = !val;
      else if (dcaM[2] === 'config/name' && typeof val === 'string') G.dcaNames[di] = val.trim() || ('DCA ' + (di + 1));
      return true;
    }

    // Mute Groups (/config/mute/1..6)
    const mgM = addr.match(/^\/config\/mute\/([1-6])$/);
    if (mgM) {
      G.mgMute[+mgM[1] - 1] = !!val;
      return true;
    }

    // Channel Stereo Link (/config/chlink/1-2 .. 31-32)
    const clM = addr.match(/^\/config\/chlink\/(\d+)-(\d+)$/);
    if (clM) {
      const a = +clM[1] - 1, b = +clM[2] - 1;
      if (S.ch[a]) S.ch[a].link = !!val;
      if (S.ch[b]) S.ch[b].link = !!val;
      return true;
    }

    // Bus Stereo Link (/config/buslink/1-2 .. 15-16)
    const blM = addr.match(/^\/config\/buslink\/(\d+)-(\d+)$/);
    if (blM) {
      const pIdx = Math.floor((+blM[1] - 1) / 2);
      if (!Array.isArray(G.busLink)) G.busLink = Array(8).fill(false);
      while (G.busLink.length <= pIdx) G.busLink.push(false);
      G.busLink[pIdx] = !!val;
      return true;
    }

    // Automix X / Y Global Enable (/config/amixenable/X|Y)
    if (addr === '/config/amixenable/X' || addr === '/config/amixenable/Y') {
      if (!S.automix) S.automix = { xOn: true, yOn: true, on: true, bank: 0 };
      if (addr.endsWith('/X')) S.automix.xOn = !!val;
      else S.automix.yOn = !!val;
      S.automix.on = !!(S.automix.xOn || S.automix.yOn);
      return true;
    }

    // Headamps (/headamp/000..031)
    const haM = addr.match(/^\/headamp\/(\d{3})\/(gain|phantom)$/);
    if (haM) {
      const ci = +haM[1];
      const c = S.ch[ci];
      if (!c) return false;
      if (haM[2] === 'gain') c.gain = conv.floatToGainDb(val);
      else if (haM[2] === 'phantom') c.v48 = !!val;
      return true;
    }

    // MixBus 01..16
    const busM = addr.match(/^\/bus\/(\d{2})\/(.+)$/);
    if (busM) {
      const bi = +busM[1] - 1;
      const sub = busM[2];
      if (bi < 0 || bi >= 16) return false;
      if (sub === 'mix/fader') { G.busDb[bi] = conv.floatToFaderDb(val); return true; }
      if (sub === 'mix/on')    { G.busMute[bi] = !val; return true; }
      const bo = S.buses && S.buses[bi];
      if (bo) {
        if (sub === 'config/name' && typeof val === 'string') { bo.name = val.trim() || ('BUS ' + (bi + 1)); return true; }
        if (sub === 'mix/pan') { bo.pan = conv.floatToPan(val); return true; }
        if (sub === 'eq/on') { bo.eq.on = !!val; return true; }
        const beq = sub.match(/^eq\/([1-6])\/(type|f|g|q)$/);
        if (beq && bo.eq && bo.eq.bands[+beq[1] - 1]) {
          const b = bo.eq.bands[+beq[1] - 1];
          if (beq[2] === 'type') b.shape = EQ_SHAPES[val | 0] || 'bell';
          else if (beq[2] === 'f') b.f = conv.floatToFreq(val);
          else if (beq[2] === 'g') b.g = conv.floatToEqGain(val);
          else if (beq[2] === 'q') b.q = conv.floatToQ(val);
          return true;
        }
        if (sub === 'dyn/on') { bo.comp.on = !!val; return true; }
      }
      return false;
    }

    // Channels (/ch/01..32) & Aux In (/auxin/01..08)
    const chM = addr.match(/^\/(ch|auxin)\/(\d{2})\/(.+)$/);
    if (chM) {
      const isAux = chM[1] === 'auxin';
      const idx = isAux ? (32 + (+chM[2] - 1)) : (+chM[2] - 1);
      const c = S.ch[idx];
      if (!c) return false;
      const sub = chM[3];
      if (sub === 'mix/fader') { c.db = conv.floatToFaderDb(val); return true; }
      if (sub === 'mix/on')    { c.mute = !val; return true; }
      if (sub === 'mix/pan')   { c.pan = conv.floatToPan(val); return true; }
      if (sub === 'mix/st')    { c.lrAssign = !!val; return true; }
      if (sub === 'config/name' && typeof val === 'string') { c.name = val.trim() || NG.getDefaultName('ch', idx); return true; }
      if (sub === 'config/color') { c.color = X32_COLOR_TO_HEX[val | 0] || '#2ee673'; return true; }
      if (sub === 'config/source') { c.x32Src = Math.max(0, Math.min(64, Number(val) | 0)); return true; }
      if (sub === 'preamp/invert') { c.phase = !!val; return true; }
      if (sub === 'preamp/hpon')   { c.lc = !!val; return true; }
      if (sub === 'preamp/hpf')    { c.lcFreq = conv.floatToHpf(val); return true; }
      if (sub === 'preamp/trim')   { c.trim = conv.floatToUsbTrim(val); return true; }
      if (sub === 'grp/dca') {
        const mask = val | 0;
        for (let k = 0; k < c.dca.length; k++) c.dca[k] = (mask & (1 << k)) ? 1 : 0;
        return true;
      }
      if (sub === 'grp/mute') {
        const mask = val | 0;
        for (let k = 0; k < c.mg.length; k++) c.mg[k] = (mask & (1 << k)) ? 1 : 0;
        return true;
      }
      if (!isAux && idx < 8) {
        if (sub === 'automix/group') {
          const gv = val | 0;
          c.amix = gv === 1 ? 'X' : (gv === 2 ? 'Y' : '');
          return true;
        }
        if (sub === 'automix/weight') {
          c.amixW = conv.floatToAmixWeight(val);
          return true;
        }
      }
      if (sub === 'eq/on') { c.eq.on = !!val; return true; }
      const eqm = sub.match(/^eq\/([1-4])\/(type|f|g|q)$/);
      if (eqm) {
        const b = c.eq.bands[+eqm[1] - 1];
        if (!b) return false;
        if (eqm[2] === 'type') b.shape = EQ_SHAPES[val | 0] || 'bell';
        else if (eqm[2] === 'f') b.f = conv.floatToFreq(val);
        else if (eqm[2] === 'g') b.g = conv.floatToEqGain(val);
        else if (eqm[2] === 'q') b.q = conv.floatToQ(val);
        return true;
      }
      if (sub === 'gate/on')      { c.gate.on = !!val; return true; }
      if (sub === 'gate/thr')     { c.gate.thr = conv.floatToGateThr(val); return true; }
      if (sub === 'gate/range')   { c.gate.range = conv.floatToGateRange(val); return true; }
      if (sub === 'gate/mode')    { c.gate.mode = GATE_MODES[val | 0] || 'GATE'; return true; }
      if (sub === 'gate/attack')  { c.gate.att = conv.floatToAttMs(val); return true; }
      if (sub === 'gate/hold')    { c.gate.hold = conv.floatToHoldMs(val); return true; }
      if (sub === 'gate/release') { c.gate.rel = conv.floatToRelMs(val); return true; }
      if (sub === 'dyn/on')       { c.comp.on = !!val; return true; }
      if (sub === 'dyn/thr')      { c.comp.thr = conv.floatToCompThr(val); return true; }
      if (sub === 'dyn/ratio')    { c.comp.ratio = conv.idxToCompRatio(val); return true; }
      if (sub === 'dyn/mgain')    { c.comp.makeup = conv.floatToCompMgain(val); return true; }
      if (sub === 'dyn/attack')   { c.comp.att = conv.floatToAttMs(val); return true; }
      if (sub === 'dyn/hold')     { c.comp.hold = conv.floatToHoldMs(val); return true; }
      if (sub === 'dyn/release')  { c.comp.rel = conv.floatToRelMs(val); return true; }
      if (sub === 'dyn/mix')      { c.comp.mix = Math.round(Math.max(0, Math.min(1, val)) * 100); return true; }
      if (sub === 'dyn/knee')     { c.comp.knee = (val | 0) >= 2 ? 'SOFT' : 'HARD'; return true; }
      if (sub === 'dyn/mode')     { c.comp.mode = (val | 0) === 0 ? 'COMP' : 'LIMITER'; return true; }
      const sm = sub.match(/^mix\/(\d{2})\/(level|on|type)$/);
      if (sm) {
        const sn = +sm[1];
        if (sn >= 1 && sn <= c.sends.bus.length) {
          const sd = c.sends.bus[sn - 1];
          if (sm[2] === 'level') sd.db = conv.floatToFaderDb(val);
          else if (sm[2] === 'on') sd.on = !!val;
          else if (sm[2] === 'type') sd.tap = BUS_TAP_REV[val | 0] || 'PRE-FD';
          return true;
        }
      }
    }

    return false;
  }
};

NG.Drivers.register('x32', x32Driver);
})();
