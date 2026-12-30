/* =========================================================
   NEXTGEN MIX · modules/drivers/qu24-driver.js
   Allen & Heath Qu-24 (Chrome Edition) Tam Çift Yönlü
   MIDI-over-TCP (Port 51325 · NRPN / Note / SysEx / MMC) Sürücüsü
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const SYSEX_HDR = [0xF0, 0x00, 0x00, 0x1A, 0x50, 0x11, 0x01, 0x00];

// Gerçek Allen & Heath Qu-24 MIDI Kanal / Çıkış Kimlikleri (Qu MIDI Protocol V1.9)
const QU_CH = {
  monoBase: 0x20,   // CH01..CH24 -> 0x20..0x37
  stBase:   0x40,   // ST1..ST3   -> 0x40..0x42
  fxSndBase:0x00,   // FX1..4 SND -> 0x00..0x03
  fxRetBase:0x08,   // FX1..4 RET -> 0x08..0x0B
  dcaBase:  0x10,   // DCA 1..4   -> 0x10..0x13
  mgBase:   0x50,   // MG 1..4    -> 0x50..0x53
  lr:       0x67,   // Main LR
  // 11 Çıkış Bus / Grup / Matrix sırası (state.js buses[0..10] ile 1:1)
  buses: [
    0x60, // 0: MIX 1 (Mono)
    0x61, // 1: MIX 2 (Mono)
    0x62, // 2: MIX 3 (Mono)
    0x63, // 3: MIX 4 (Mono)
    0x64, // 4: MIX 5-6 (Stereo)
    0x65, // 5: MIX 7-8 (Stereo)
    0x66, // 6: MIX 9-10 (Stereo)
    0x68, // 7: GRP 1-2 (Stereo)
    0x69, // 8: GRP 3-4 (Stereo)
    0x6C, // 9: MTX 1-2 (Stereo)
    0x6D  // 10: MTX 3-4 (Stereo)
  ]
};

const QU_BUS_NAMES = [
  'MIX 1', 'MIX 2', 'MIX 3', 'MIX 4',
  'MIX 5-6', 'MIX 7-8', 'MIX 9-10',
  'GRP 1-2', 'GRP 3-4',
  'MTX 1-2', 'MTX 3-4'
];

// Qu-24 Gerçek MIDI NRPN Send Hedefleri (VX / aux byte — canlı Qu-24 v1.95 doğrulaması)
// MIX 1..4 = 0x00..0x03, MIX 5-6..9-10 = 0x04..0x06, LR = 0x07, GRP 1-2/3-4 = 0x08..0x09,
// MTX 1-2/3-4 = 0x0C..0x0D, FX 1..4 SEND = 0x10..0x13
const QU_SEND_BUS_VX = [0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x08, 0x09, 0x0C, 0x0D];
const QU_SEND_FX_VX_BASE = 0x10;
function busIdxToSendVx(busIdx0) {
  return QU_SEND_BUS_VX[clamp(busIdx0 | 0, 0, QU_SEND_BUS_VX.length - 1)];
}
function sendVxToBusIdx(vx) {
  return QU_SEND_BUS_VX.indexOf(vx);
}

// Qu-24 128 adımlı Fader Eğrisi (0x00 = -∞, 0x6B (107) = 0 dB, 0x7F (127) = +10 dB)
function dbToQu7(db) {
  if (db <= -90) return 0x00;
  if (db >= 10) return 0x7F;
  if (db >= 0) return Math.round(107 + (db / 10) * 20);        // 0..+10 dB -> 107..127
  if (db >= -10) return Math.round(83 + ((db + 10) / 10) * 24); // -10..0 dB -> 83..107
  if (db >= -30) return Math.round(39 + ((db + 30) / 20) * 44); // -30..-10 dB -> 39..83
  return clamp(Math.round(1 + ((db + 60) / 30) * 38), 1, 39);   // -60..-30 dB -> 1..39
}

function qu7ToDb(v) {
  const n = clamp(v | 0, 0, 127);
  if (n <= 0) return -100;
  if (n >= 107) return +((n - 107) / 20 * 10).toFixed(1);
  if (n >= 83) return +(-10 + ((n - 83) / 24) * 10).toFixed(1);
  if (n >= 39) return +(-30 + ((n - 39) / 44) * 20).toFixed(1);
  return +(-60 + ((n - 1) / 38) * 30).toFixed(1);
}

function toHex(u8) {
  return Array.from(u8).map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

function hexToU8(hex) {
  const clean = String(hex || '').replace(/\s+/g, '');
  const out = new Uint8Array(clean.length >> 1);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.substr(i * 2, 2), 16) & 0xFF;
  }
  return out;
}

// Qu-24 Native UDP 16-bit LE dB çeviricileri (gerçek donanım doğrulaması: 0x8000 = 0 dBu = -18 dBFS)
function quMeterU16ToDbfs(u8, off) {
  const raw = u8[off] | (u8[off + 1] << 8);
  if (raw <= 0x1201) return -90;
  return clamp(((raw - 0x8000) / 256) - 18, -90, 0);
}
function quRtaU16ToDb(u8, off) {
  const raw = u8[off] | (u8[off + 1] << 8);
  if (raw <= 0x1201) return -90;
  return clamp((raw - 0x8000) / 256, -90, 6);
}
function quGrU16ToDb(u8, off) {
  const raw = u8[off] | (u8[off + 1] << 8);
  if (raw >= 0x8000 || raw <= 0x1201) return 0;
  return clamp((0x8000 - raw) / 256, 0, 24);
}

// Qu-24 Native TCP 51326 şerit ID tablosu (0x06 60-şerit haritasından birebir doğrulanmıştır)
const QU_NATIVE_BUS_IDS = [
  0x27, // 0: MIX 1
  0x28, // 1: MIX 2
  0x29, // 2: MIX 3
  0x2A, // 3: MIX 4
  0x2B, // 4: MIX 5-6
  0x2C, // 5: MIX 7-8
  0x2D, // 6: MIX 9-10
  0x2F, // 7: GRP 1-2
  0x30, // 8: GRP 3-4
  0x33, // 9: MTX 1-2
  0x34  // 10: MTX 3-4
];
const QU_NATIVE_LR_ID = 0x2E;

function chIdxToNativeId(chIdx0) {
  if (chIdx0 >= 0 && chIdx0 < 24) return chIdx0;
  if (chIdx0 >= 24 && chIdx0 < 27) return 0x20 + (chIdx0 - 24); // ST1..ST3 -> 0x20..0x22
  return 0;
}
function nativeIdToChIdx(id) {
  if (id >= 0 && id < 24) return id;
  if (id >= 0x20 && id <= 0x22) return 24 + (id - 0x20);
  return -1;
}
function outToNativeId(kind, idx0) {
  if (kind === 'main') return QU_NATIVE_LR_ID;
  if (kind === 'bus') return QU_NATIVE_BUS_IDS[clamp(idx0 | 0, 0, QU_NATIVE_BUS_IDS.length - 1)];
  if (kind === 'fx') return 0x23 + clamp(idx0 | 0, 0, 3);
  if (kind === 'fxsend') return 0x37 + clamp(idx0 | 0, 0, 3);
  return chIdxToNativeId(idx0);
}
function nativeIdToBusIdx(id) {
  return QU_NATIVE_BUS_IDS.indexOf(id);
}
function nativeIdToStripObj(id, S) {
  if (!S) return null;
  const chI = nativeIdToChIdx(id);
  if (chI >= 0 && S.ch && S.ch[chI]) return { kind: 'ch', idx: chI, label: chI < 24 ? `CH${chI + 1}` : `ST${chI - 23}`, obj: S.ch[chI] };
  if (id === QU_NATIVE_LR_ID && S.mainLr) return { kind: 'main', idx: 0, label: 'LR', obj: S.mainLr };
  const bi = nativeIdToBusIdx(id);
  if (bi >= 0 && S.buses && S.buses[bi]) return { kind: 'bus', idx: bi, label: QU_BUS_NAMES[bi], obj: S.buses[bi] };
  if (id >= 0x23 && id <= 0x26 && S.fxReturns && S.fxReturns[id - 0x23]) {
    const fi = id - 0x23;
    return { kind: 'fxret', idx: fi, label: `FX${fi + 1}RET`, obj: S.fxReturns[fi] };
  }
  return null;
}
function buildQuF7(b1, b2, b3, b4, ch, sub, u16) {
  const v = u16 & 0xFFFF;
  return new Uint8Array([0xF7, b1 & 0xFF, b2 & 0xFF, b3 & 0xFF, b4 & 0xFF, ch & 0xFF, sub & 0xFF, v & 0xFF, (v >> 8) & 0xFF]);
}
// Gerçek Qu-24 v1.95 200-örnekli fader kalibrasyonu: 0 dB = 0x8000 (32768), 256 adım/dB (-69 dB = 15104, +10 dB = 35328, -∞ = 0)
function dbToQu16(db) {
  if (db <= -90) return 0x0000;
  return clamp(Math.round(0x8000 + clamp(db, -70, 10) * 256), 0x1D00, 0x8A00);
}
function qu16ToDb(raw) {
  if (raw <= 0x1201) return -100;
  return clamp(+((raw - 0x8000) / 256).toFixed(1), -70, 10);
}
function geqDbToQu16(db) {
  return clamp(Math.round(0x8000 + clamp(db, -12, 12) * 256), 0x7400, 0x8C00);
}
function qu16ToGeqDb(raw) {
  return clamp(+((raw - 0x8000) / 256).toFixed(1), -12, 12);
}
// Qu-24 v1.95 16-bit logaritmik frekans (20 Hz = 0x29CB, 20 kHz = 0xDCDE) ve dB/süre çözücüleri
function qu16ToFreqHz(raw, minHz = 20, maxHz = 20000) {
  const norm = clamp((raw - 0x29CB) / (0xDCDE - 0x29CB), 0, 1);
  return Math.round(clamp(20 * Math.pow(1000, norm), minHz, maxHz));
}
function qu16ToPeqDb(raw) {
  return clamp(+((raw - 0x8000) / 256).toFixed(1), -15, 15);
}
function qu16ToSignedDb(raw, minDb, maxDb) {
  return clamp(+((raw - 0x8000) / 256).toFixed(1), minDb, maxDb);
}
function qu16ToDepthDb(raw) {
  return clamp(Math.round((0x8000 - raw) / 256), 0, 60);
}
function qu16ToTimeMs(raw, minMs, maxMs, loU16 = 0x2000, hiU16 = 0x8800) {
  const norm = clamp((raw - loU16) / (hiU16 - loU16), 0, 1);
  return Math.round(clamp(minMs * Math.pow(maxMs / Math.max(0.01, minMs), norm), minMs, maxMs));
}
function qu16WidthToQ(raw) {
  // Qu-24 v1.95 PEQ Width (1..25 adım: 1.5 Oct .. 1/9 Oct) -> Q (0.4 .. 10.0)
  const step = clamp(raw & 0xFF, 1, 25);
  return +(0.4 * Math.pow(10 / 0.4, (step - 1) / 24)).toFixed(2);
}

// Canlı Qu-24 v1.95 5-Motor Byte-Diff kalibrasyon tablosu (F7 1B 1A 06 <slot> <paramId> <u16>)
const QU_FX_PARAM_RANGES = {
  smr: {
    0: [10666, 30615], 1: [41314, 56622], 2: [32768, 35488], 3: [29790, 41705],
    4: [41314, 56622], 5: [32784, 32928], 6: [32768, 33088], 7: [32784, 32928],
    8: [32799, 33088], 9: [32768, 33088], 10: [33088, 35488], 11: [22528, 32768],
    12: [33088, 35488], 13: [22528, 32768], 14: [32768, 33088], 15: [32768, 33088],
    16: [32784, 33088], 17: [32784, 33088], 18: [32608, 32848], 19: [10699, 36707],
    20: [32608, 32848], 21: [32098, 54709], 22: [22528, 32768], 23: [22528, 32768]
  },
  gated: {
    0: [32768, 35488], 1: [32768, 32800], 2: [32768, 39760], 3: [32768, 40400],
    4: [32768, 40768], 5: [32768, 32800], 6: [32768, 32928], 7: [10666, 48617], 8: [30615, 56622]
  },
  delay: {
    0: [10699, 50530], 1: [30615, 56622], 2: [36707, 56622], 3: [32784, 32928],
    4: [32768, 32784], 5: [22038, 36543], 6: [32768, 32784], 7: [22038, 36543],
    8: [32784, 33088], 9: [32784, 33088]
  },
  adt: {
    3: [32784, 33088], 4: [32768, 32784], 5: [32784, 33088], 6: [32768, 32784],
    7: [32784, 33088], 8: [32768, 37888]
  },
  mod: {
    0: [32768, 32832], 1: [32768, 32784], 2: [32784, 33088], 3: [32784, 33088],
    4: [32768, 32784], 5: [32784, 33088], 7: [32784, 33088], 11: [32784, 32816],
    12: [32784, 32864], 13: [32784, 32864], 14: [32768, 40960], 15: [32816, 38528]
  }
};
// UI fx.js 1-tabanlı knob indeksini Qu-24 gerçek paramId'sine haritala (par: 1=p1, 2=main, 5=p2, 7=p3)
const QU_FX_UI_TO_PARAM = {
  smr:   { 1: 2, 2: 0, 3: 3, 4: 1, 5: 21, 6: 19, 7: 11, 8: 6 },
  gated: { 1: 0, 2: 2, 3: 3, 4: 4, 5: 8,  6: 7,  7: 6,  8: 1 },
  delay: { 1: 3, 2: 5, 3: 7, 4: 2, 5: 1,  6: 0,  7: 8,  8: 9 },
  adt:   { 1: 3, 2: 8, 3: 5, 4: 7, 5: 5,  6: 4,  7: 7,  8: 6 },
  mod:   { 1: 2, 2: 3, 3: 5, 4: 0, 5: 14, 6: 15, 7: 7,  8: 11 }
};
function getQuFxEngineKey(fxSlot) {
  if (!fxSlot) return 'smr';
  const eng = fxSlot.quEngine;
  const sub = fxSlot.quSub;
  // Gerçek Qu-24 v1.95: eng=1, sub=2/3 (Hall Strings / Hall Wide) SMR Reverb'dir; Tap Delay yalnızca sub=10'dur.
  if (sub === 10) return 'delay';
  if (sub === 14 || /gate/i.test(fxSlot.quHwName || fxSlot.name || '')) return 'gated';
  if (sub === 9 || /adt/i.test(fxSlot.quHwName || fxSlot.name || '')) return 'adt';
  if (sub === 7 || sub === 8 || sub === 11 || sub === 12 || sub === 16 || /phaser|flang|chorus|symph/i.test(fxSlot.quHwName || fxSlot.name || '')) return 'mod';
  if (sub === 1 || sub === 2 || sub === 3 || sub === 4) return 'smr';
  if (fxSlot.kind === 'delay') return 'delay';
  if (fxSlot.kind === 'mod') return 'mod';
  return 'smr';
}
function syncQuFxSlotMeta(fxSlot, fxName, eng, sub, modeByte) {
  if (!fxSlot) return;
  if (fxName) {
    fxSlot.quHwName = fxName;
    fxSlot.name = fxName;
    fxSlot.preset = fxName;
  }
  fxSlot.quEngine = eng;
  fxSlot.quSub = sub;
  if (modeByte === 1 || modeByte === 2) {
    fxSlot.mode = (modeByte === 2) ? 'INSERT' : 'SEND';
  }
  const low = String(fxName || '').trim().toLowerCase();
  const match = (low && (
    QU24_FX_CATALOG.find(it => (it.preset && it.preset.toLowerCase() === low) || it.name.toLowerCase() === low)
    || QU24_FX_CATALOG.find(it => (it.preset && low.includes(it.preset.toLowerCase())) || it.name.toLowerCase().includes(low))
  )) || QU24_FX_CATALOG.find(it => it.quEngine === eng && it.quSub === sub) || null;
  if (match) {
    fxSlot.type = match.id;
    fxSlot.quTypeId = match.id;
    fxSlot.kind = match.kind;
    fxSlot.vis = match.vis || match.kind;
    fxSlot.tap = !!match.tap;
    fxSlot.dual = !!match.dual;
    fxSlot.cat = match.cat;
    fxSlot.color = match.color;
    fxSlot.sub = match.sub;
  } else {
    const k = (sub === 10) ? 'delay'
      : ((sub === 7 || sub === 8 || sub === 9 || sub === 11 || sub === 12 || sub === 16 || /phaser|flang|chorus|symph/i.test(low)) ? 'mod' : 'reverb');
    fxSlot.kind = k;
    fxSlot.vis = k;
    fxSlot.tap = (k === 'delay');
    fxSlot.cat = k === 'delay' ? 'DELAY' : (k === 'mod' ? 'MOD' : 'REVERB');
  }
}
function getQuFxMidiTypeCode(catItem) {
  if (!catItem) return 0x10;
  const sub = catItem.quSub;
  const nm = String(catItem.name || catItem.preset || '');
  // Gerçek Qu-24 v1.95 MIDI NRPN p=0x47 canlı yakalama kodları:
  // 0x0B=Plate, 0x10=Hall/Arena/Chamber/Room, 0x15=EMT (sub=4), 0x2A=Chorus (sub=8/11/12), 0x30=ADT/Flanger (sub=7/9), 0x35=Tap Delay (sub=10), 0x4A=Gated Verb (sub=14), 0x55=Phaser (sub=16)
  if (sub === 10 || catItem.kind === 'delay') return 0x35;
  if (sub === 14 || /gated/i.test(nm)) return 0x4A;
  if (sub === 16 || /phaser/i.test(nm)) return 0x55;
  if (sub === 8 || sub === 11 || sub === 12 || /chorus|symph/i.test(nm)) return 0x2A;
  if (sub === 9 || sub === 7 || catItem.kind === 'mod') return 0x30;
  if (sub === 4 || /emt/i.test(nm)) return 0x15;
  if (sub === 2 || /plate/i.test(nm)) return 0x0B;
  return 0x10;
}
function applyQuFxParamToUi(fxSlot, paramId, u16) {
  if (!fxSlot) return;
  if (!Array.isArray(fxSlot.quParams)) fxSlot.quParams = new Array(24).fill(0);
  if (paramId >= 0 && paramId < 24) fxSlot.quParams[paramId] = u16;
  const engKey = getQuFxEngineKey(fxSlot);
  const ranges = QU_FX_PARAM_RANGES[engKey] || QU_FX_PARAM_RANGES.smr;
  const rng = ranges[paramId];
  if (!rng || rng[1] <= rng[0]) return;
  const norm = clamp((u16 - rng[0]) / (rng[1] - rng[0]), 0, 1);
  if (engKey === 'smr') {
    if (paramId === 0) fxSlot.main = +(0.3 + norm * 9.7).toFixed(2);
    else if (paramId === 2) fxSlot.p1 = Math.round(norm * 200);
    else if (paramId === 21) fxSlot.p2 = Math.round(1500 + norm * 16500);
    else if (paramId === 11) fxSlot.p3 = Math.round(norm * 100);
    else if (paramId === 19) fxSlot.lc = Math.round(20 + norm * 480);
  } else if (engKey === 'gated') {
    if (paramId === 2) fxSlot.main = +(0.1 + norm * 2.4).toFixed(2);
    else if (paramId === 0) fxSlot.p1 = Math.round(norm * 200);
    else if (paramId === 8) fxSlot.p2 = Math.round(1000 + norm * 19000);
    else if (paramId === 6) fxSlot.p3 = Math.round(norm * 100);
    else if (paramId === 7) fxSlot.lc = Math.round(20 + norm * 3980);
  } else if (engKey === 'delay') {
    if (paramId === 5) fxSlot.main = Math.round(10 + norm * 1340);
    else if (paramId === 3) fxSlot.p1 = Math.round(norm * 95);
    else if (paramId === 1) fxSlot.p2 = Math.round(1000 + norm * 19000);
    else if (paramId === 8) fxSlot.p3 = Math.round(norm * 100);
    else if (paramId === 0) fxSlot.lc = Math.round(20 + norm * 4980);
  } else if (engKey === 'adt') {
    if (paramId === 8) fxSlot.main = Math.round(norm * 100);
    else if (paramId === 3) fxSlot.p1 = Math.round(norm * 100);
    else if (paramId === 5) fxSlot.p2 = Math.round(norm * 100);
    else if (paramId === 7) fxSlot.p3 = Math.round(norm * 100);
  } else if (engKey === 'mod') {
    if (paramId === 3) fxSlot.main = Math.round(norm * 100);
    else if (paramId === 2) fxSlot.p1 = Math.round(norm * 100);
    else if (paramId === 14) fxSlot.p2 = Math.round(norm * 100);
    else if (paramId === 7) fxSlot.p3 = Math.round(norm * 100);
  }
  // Front Panel (fx.ext & fx.switches) canlı değerlerini de aynı anda eşitle
  if (Array.isArray(fxSlot.ext)) {
    for (let i = 0; i < fxSlot.ext.length; i++) {
      const it = fxSlot.ext[i];
      if (it && it.quParamId === paramId) {
        const rawVal = it.min + norm * (it.max - it.min);
        it.val = it.dec ? Number(rawVal.toFixed(it.dec)) : Math.round(rawVal);
      }
    }
  }
  if (Array.isArray(fxSlot.switches)) {
    for (let i = 0; i < fxSlot.switches.length; i++) {
      const sw = fxSlot.switches[i];
      if (sw && sw.quParamId === paramId) {
        sw.on = norm >= 0.5;
      }
    }
  }
}
function readAscii(u8, start, maxLen) {
  let s = '';
  const end = Math.min(u8.length, start + maxLen);
  for (let i = start; i < end; i++) {
    const c = u8[i];
    if (c === 0) break;
    if (c >= 32 && c < 127) s += String.fromCharCode(c);
  }
  return s.trim();
}

function chIdxToMidiId(chIdx0) {
  if (chIdx0 >= 0 && chIdx0 < 24) return QU_CH.monoBase + chIdx0;
  if (chIdx0 >= 24 && chIdx0 < 27) return QU_CH.stBase + (chIdx0 - 24);
  return QU_CH.monoBase;
}

function midiIdToChIdx(id) {
  if (id >= QU_CH.monoBase && id < QU_CH.monoBase + 24) return id - QU_CH.monoBase;
  if (id >= QU_CH.stBase && id < QU_CH.stBase + 3) return 24 + (id - QU_CH.stBase);
  return -1;
}

function busIdxToMidiId(busIdx0) {
  return QU_CH.buses[clamp(busIdx0 | 0, 0, QU_CH.buses.length - 1)];
}

function midiIdToBusIdx(id) {
  return QU_CH.buses.indexOf(id);
}

// Allen & Heath Qu-24 Tam iLive RackExtra FX Fabrika (ROM) Kütüphanesi (88 Preset · 5 Gerçek Qu-24 Motoru)
const QU24_FX_CATALOG = [
  // ---- 1) SMR REVERB · EMT & PLATE MODELS (16) ----
  { id: 0, cat: 'REVERB', quEngine: 2, quSub: 4, name: 'SMR · EMT 250',            sub: 'EMT PLATE · VINTAGE',     color: '#a865ff', kind: 'reverb', defMode: 'SEND',   preset: 'EMT 250',          main: 2.2, p1: 24, p2: 6400, p3: 85, damp: 48, lc: 150, width: 100 },
  { id: 1, cat: 'REVERB', quEngine: 2, quSub: 4, name: 'SMR · EMT Vocal Plate',    sub: 'EMT PLATE · VOCAL',       color: '#b478ff', kind: 'reverb', defMode: 'SEND',   preset: 'EMT Vocal Plate',  main: 1.9, p1: 20, p2: 8200, p3: 88, damp: 34, lc: 160, width: 100 },
  { id: 2, cat: 'REVERB', quEngine: 2, quSub: 4, name: 'SMR · EMT Bright',         sub: 'EMT PLATE · BRIGHT',      color: '#c08dff', kind: 'reverb', defMode: 'SEND',   preset: 'EMT Bright',       main: 2.0, p1: 18, p2: 10500,p3: 86, damp: 22, lc: 180, width: 100 },
  { id: 3, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Plate Gold Dly\'d',  sub: 'CLASSIC PLATE · DELAYED', color: '#9c5cff', kind: 'reverb', defMode: 'SEND',   preset: 'Plate Gold Dly\'d',main: 2.3, p1: 35, p2: 7800, p3: 88, damp: 36, lc: 150, width: 100 },
  { id: 4, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Plate Bright',       sub: 'CLASSIC PLATE · AIR',     color: '#a86bff', kind: 'reverb', defMode: 'SEND',   preset: 'Plate Bright',     main: 2.1, p1: 18, p2: 10800,p3: 88, damp: 24, lc: 170, width: 100 },
  { id: 5, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Plate Warm',         sub: 'CLASSIC PLATE · WARM',    color: '#8f4fe8', kind: 'reverb', defMode: 'SEND',   preset: 'Plate Warm',       main: 2.0, p1: 22, p2: 5600, p3: 86, damp: 54, lc: 120, width: 100 },
  { id: 6, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Plate Dark',         sub: 'CLASSIC PLATE · SMOOTH',  color: '#8242db', kind: 'reverb', defMode: 'SEND',   preset: 'Plate Dark',       main: 2.2, p1: 24, p2: 4600, p3: 84, damp: 62, lc: 110, width: 95 },
  { id: 7, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Plate Vox',          sub: 'CLASSIC PLATE · LEAD VOX',color: '#b070ff', kind: 'reverb', defMode: 'SEND',   preset: 'Plate Vox',        main: 1.8, p1: 26, p2: 8600, p3: 90, damp: 32, lc: 180, width: 100 },
  { id: 8, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Plate Snare',        sub: 'CLASSIC PLATE · DRUMS',   color: '#9e58f5', kind: 'reverb', defMode: 'SEND',   preset: 'Plate Snare',      main: 1.4, p1: 12, p2: 9200, p3: 85, damp: 28, lc: 160, width: 100 },
  { id: 9, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Plate Percussion',   sub: 'CLASSIC PLATE · PERC',    color: '#8e4ae6', kind: 'reverb', defMode: 'SEND',   preset: 'Plate Perc',       main: 1.5, p1: 14, p2: 9600, p3: 84, damp: 26, lc: 170, width: 100 },
  { id: 10, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Plate Long',         sub: 'CLASSIC PLATE · BALLAD',  color: '#7c3dd4', kind: 'reverb', defMode: 'SEND',   preset: 'Plate Long',       main: 3.4, p1: 32, p2: 7200, p3: 90, damp: 40, lc: 140, width: 100 },
  { id: 11, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Plate Short',        sub: 'CLASSIC PLATE · TIGHT',   color: '#a364f0', kind: 'reverb', defMode: 'SEND',   preset: 'Plate Short',      main: 1.0, p1: 10, p2: 8800, p3: 82, damp: 30, lc: 150, width: 95 },
  { id: 12, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Large Plate',        sub: 'CLASSIC · VOCAL & SAZ',   color: '#3498db', kind: 'reverb', defMode: 'SEND',   preset: 'Large Plate',      main: 2.1, p1: 22, p2: 8600, p3: 88, damp: 32, lc: 150, width: 100 },
  { id: 13, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Gold Foil Plate',    sub: 'CLASSIC · VINTAGE GOLD',  color: '#5dade2', kind: 'reverb', defMode: 'SEND',   preset: 'Gold Foil',        main: 2.4, p1: 28, p2: 7600, p3: 88, damp: 38, lc: 140, width: 100 },
  { id: 14, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Steel Plate',        sub: 'CLASSIC · CRISP METAL',   color: '#2e86c1', kind: 'reverb', defMode: 'SEND',   preset: 'Steel Plate',      main: 1.7, p1: 15, p2: 11200,p3: 86, damp: 20, lc: 180, width: 100 },
  { id: 15, cat: 'REVERB', quEngine: 2, quSub: 2, name: 'SMR · Rich Plate',         sub: 'CLASSIC · STRINGS/PIANO', color: '#48a9e6', kind: 'reverb', defMode: 'SEND',   preset: 'Rich Plate',       main: 2.6, p1: 30, p2: 8000, p3: 90, damp: 36, lc: 120, width: 100 },

  // ---- 2) SMR REVERB · HALL, ARENA & CATHEDRAL (16) ----
  { id: 16, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Hall 480',           sub: 'HALL MODEL · FLAGSHIP',   color: '#c97aff', kind: 'reverb', defMode: 'SEND',   preset: 'Hall 480',         main: 2.8, p1: 32, p2: 7200, p3: 90, damp: 42, lc: 130, width: 100 },
  { id: 17, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Hall 481 Live',      sub: 'HALL MODEL · LIVE STAGE', color: '#bc6bff', kind: 'reverb', defMode: 'SEND',   preset: 'Hall 481 Live',    main: 2.5, p1: 28, p2: 7600, p3: 88, damp: 38, lc: 140, width: 100 },
  { id: 18, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Concert Hall',       sub: 'HALL MODEL · SYMPHONIC',  color: '#9b59b6', kind: 'reverb', defMode: 'SEND',   preset: 'Concert Hall',     main: 3.1, p1: 36, p2: 6800, p3: 90, damp: 44, lc: 120, width: 100 },
  { id: 19, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Warm Hall',          sub: 'HALL MODEL · DARK WARM',  color: '#8e44ad', kind: 'reverb', defMode: 'SEND',   preset: 'Warm Hall',        main: 2.4, p1: 26, p2: 5200, p3: 86, damp: 58, lc: 110, width: 95 },
  { id: 20, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Bright Hall',        sub: 'HALL MODEL · OPEN AIR',   color: '#b874f5', kind: 'reverb', defMode: 'SEND',   preset: 'Bright Hall',      main: 2.7, p1: 30, p2: 9800, p3: 88, damp: 26, lc: 150, width: 100 },
  { id: 21, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Large Hall',         sub: 'HALL MODEL · GRAND',      color: '#a45de6', kind: 'reverb', defMode: 'SEND',   preset: 'Large Hall',       main: 3.5, p1: 40, p2: 6400, p3: 92, damp: 46, lc: 120, width: 100 },
  { id: 22, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Medium Hall',        sub: 'HALL MODEL · BALANCED',   color: '#9850db', kind: 'reverb', defMode: 'SEND',   preset: 'Medium Hall',      main: 2.1, p1: 22, p2: 7400, p3: 86, damp: 40, lc: 130, width: 100 },
  { id: 23, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Small Hall',         sub: 'HALL MODEL · CLUB',       color: '#8c44cf', kind: 'reverb', defMode: 'SEND',   preset: 'Small Hall',       main: 1.5, p1: 16, p2: 7800, p3: 84, damp: 36, lc: 130, width: 95 },
  { id: 24, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Vocal Hall',         sub: 'HALL MODEL · LEAD VOX',   color: '#c280ff', kind: 'reverb', defMode: 'SEND',   preset: 'Vocal Hall',       main: 2.3, p1: 34, p2: 8400, p3: 88, damp: 34, lc: 170, width: 100 },
  { id: 25, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Opera Hall',         sub: 'HALL MODEL · CLASSICAL',  color: '#ab68eb', kind: 'reverb', defMode: 'SEND',   preset: 'Opera Hall',       main: 2.9, p1: 38, p2: 6600, p3: 90, damp: 45, lc: 110, width: 100 },
  { id: 26, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Arena 1',            sub: 'HALL MODEL · STADIUM',    color: '#7d3c98', kind: 'reverb', defMode: 'SEND',   preset: 'Arena 1',          main: 3.8, p1: 44, p2: 6000, p3: 92, damp: 50, lc: 130, width: 100 },
  { id: 27, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Arena 2',            sub: 'HALL MODEL · HUGE SPACE', color: '#70328a', kind: 'reverb', defMode: 'SEND',   preset: 'Arena 2',          main: 4.2, p1: 48, p2: 5800, p3: 94, damp: 52, lc: 130, width: 100 },
  { id: 28, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Cathedral',          sub: 'HALL MODEL · LONG TAIL',  color: '#642a7d', kind: 'reverb', defMode: 'SEND',   preset: 'Cathedral',        main: 5.2, p1: 54, p2: 5200, p3: 95, damp: 56, lc: 140, width: 100 },
  { id: 29, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Church',             sub: 'HALL MODEL · STONE',      color: '#6d3087', kind: 'reverb', defMode: 'SEND',   preset: 'Church',           main: 4.5, p1: 46, p2: 5600, p3: 92, damp: 54, lc: 130, width: 100 },
  { id: 30, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Taj Mahal',          sub: 'HALL MODEL · EPIC',       color: '#5b2473', kind: 'reverb', defMode: 'SEND',   preset: 'Taj Mahal',        main: 6.4, p1: 60, p2: 4800, p3: 96, damp: 60, lc: 140, width: 100 },
  { id: 31, cat: 'REVERB', quEngine: 2, quSub: 3, name: 'SMR · Rich Hall',          sub: 'HALL MODEL · LUSH',       color: '#9f5ee0', kind: 'reverb', defMode: 'SEND',   preset: 'Rich Hall',        main: 2.9, p1: 30, p2: 7400, p3: 90, damp: 40, lc: 120, width: 100 },

  // ---- 3) SMR REVERB · ROOM, CHAMBER, STAGE & STUDIO (16) ----
  { id: 32, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Wood Room',          sub: 'ROOM MODEL · NATURAL',    color: '#7c8cff', kind: 'reverb', defMode: 'SEND',   preset: 'Wood Room',        main: 1.1, p1: 12, p2: 7800, p3: 80, damp: 35, lc: 110, width: 95 },
  { id: 33, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Drum Room',          sub: 'ROOM MODEL · PUNCHY',     color: '#6375ff', kind: 'reverb', defMode: 'SEND',   preset: 'Drum Room',        main: 0.9, p1: 10, p2: 6800, p3: 82, damp: 42, lc: 100, width: 100 },
  { id: 34, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Small Ambience',     sub: 'ROOM MODEL · SHORT AIR',  color: '#8f9eff', kind: 'reverb', defMode: 'SEND',   preset: 'Small Ambience',   main: 0.6, p1: 8,  p2: 9200, p3: 75, damp: 28, lc: 150, width: 90 },
  { id: 35, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Large Ambience',     sub: 'ROOM MODEL · WIDE AIR',   color: '#7484f7', kind: 'reverb', defMode: 'SEND',   preset: 'Large Ambience',   main: 0.85,p1: 14, p2: 8800, p3: 78, damp: 30, lc: 140, width: 100 },
  { id: 36, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Live Chamber',       sub: 'CHAMBER · STUDIO',        color: '#2980b9', kind: 'reverb', defMode: 'SEND',   preset: 'Live Chamber',     main: 1.7, p1: 16, p2: 7400, p3: 84, damp: 40, lc: 130, width: 95 },
  { id: 37, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Vocal Chamber',      sub: 'CHAMBER · WARM VOX',      color: '#3490cc', kind: 'reverb', defMode: 'SEND',   preset: 'Vocal Chamber',    main: 1.8, p1: 22, p2: 8000, p3: 86, damp: 36, lc: 160, width: 100 },
  { id: 38, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Bright Chamber',     sub: 'CHAMBER · CRISP',         color: '#4aa3df', kind: 'reverb', defMode: 'SEND',   preset: 'Bright Chamber',   main: 1.6, p1: 18, p2: 9600, p3: 84, damp: 26, lc: 150, width: 100 },
  { id: 39, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Jazz Club',          sub: 'ROOM MODEL · INTIMATE',   color: '#5b6ef0', kind: 'reverb', defMode: 'SEND',   preset: 'Jazz Club',        main: 1.2, p1: 14, p2: 6400, p3: 80, damp: 46, lc: 110, width: 95 },
  { id: 40, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Studio Room',        sub: 'ROOM MODEL · TIGHT',      color: '#4e61e0', kind: 'reverb', defMode: 'SEND',   preset: 'Studio Room',      main: 0.95,p1: 10, p2: 7200, p3: 78, damp: 38, lc: 120, width: 95 },
  { id: 41, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Live Stage',         sub: 'ROOM MODEL · STAGE',      color: '#6b7cf5', kind: 'reverb', defMode: 'SEND',   preset: 'Live Stage',       main: 1.4, p1: 18, p2: 7600, p3: 82, damp: 36, lc: 130, width: 100 },
  { id: 42, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Tiled Room',         sub: 'ROOM MODEL · BRIGHT',     color: '#7d8eff', kind: 'reverb', defMode: 'SEND',   preset: 'Tiled Room',       main: 1.3, p1: 12, p2: 10400,p3: 84, damp: 22, lc: 140, width: 100 },
  { id: 43, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Snare Room',         sub: 'ROOM MODEL · SNARE',      color: '#5768db', kind: 'reverb', defMode: 'SEND',   preset: 'Snare Room',       main: 0.8, p1: 8,  p2: 8200, p3: 82, damp: 32, lc: 140, width: 100 },
  { id: 44, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Acoustic Room',      sub: 'ROOM MODEL · STRINGS',    color: '#6879eb', kind: 'reverb', defMode: 'SEND',   preset: 'Acoustic Room',    main: 1.3, p1: 15, p2: 8000, p3: 82, damp: 34, lc: 110, width: 95 },
  { id: 45, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Brass Room',         sub: 'ROOM MODEL · HORNS',      color: '#5060d6', kind: 'reverb', defMode: 'SEND',   preset: 'Brass Room',       main: 1.2, p1: 14, p2: 7400, p3: 80, damp: 40, lc: 120, width: 100 },
  { id: 46, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Spring Vintage',     sub: 'CLASSIC · GUITAR SPRING', color: '#4657c9', kind: 'reverb', defMode: 'SEND',   preset: 'Spring Vintage',   main: 1.6, p1: 6,  p2: 5800, p3: 84, damp: 48, lc: 180, width: 80 },
  { id: 47, cat: 'REVERB', quEngine: 2, quSub: 1, name: 'SMR · Non-Linear Verb',    sub: 'CLASSIC · PUNCH TAIL',    color: '#7382f0', kind: 'reverb', defMode: 'SEND',   preset: 'Non-Linear',       main: 0.75,p1: 10, p2: 7600, p3: 86, damp: 30, lc: 130, width: 100 },

  // ---- 4) GATED VERB (8 — INSERT & SEND DESTEKLİ) ----
  { id: 48, cat: 'REVERB', quEngine: 2, quSub: 14, name: 'GATED · 80s Snare',       sub: 'GATED · SNARE INSERT',    color: '#e066ff', kind: 'reverb', defMode: 'INSERT', preset: '80s Snare',        main: 0.7, p1: 10, p2: 7000, p3: 95, damp: 25, lc: 140, width: 100 },
  { id: 49, cat: 'REVERB', quEngine: 2, quSub: 14, name: 'GATED · Powerbox',        sub: 'GATED · HEAVY DRUMS',     color: '#d94dff', kind: 'reverb', defMode: 'INSERT', preset: 'Powerbox',         main: 0.85,p1: 14, p2: 6200, p3: 92, damp: 30, lc: 120, width: 100 },
  { id: 50, cat: 'REVERB', quEngine: 2, quSub: 14, name: 'GATED · Gate RevPan',     sub: 'GATED · STEREO PAN',      color: '#cc33ff', kind: 'reverb', defMode: 'SEND',   preset: 'Gate RevPan',      main: 0.95,p1: 16, p2: 7500, p3: 88, damp: 28, lc: 150, width: 120 },
  { id: 51, cat: 'REVERB', quEngine: 2, quSub: 14, name: 'GATED · Tight Drum',      sub: 'GATED · SHORT TOM/SNARE', color: '#b829e6', kind: 'reverb', defMode: 'INSERT', preset: 'Tight Drum',       main: 0.45,p1: 6,  p2: 8000, p3: 90, damp: 20, lc: 160, width: 95 },
  { id: 52, cat: 'REVERB', quEngine: 2, quSub: 14, name: 'GATED · Slap Gate',       sub: 'GATED · FAST CUT',        color: '#c442f0', kind: 'reverb', defMode: 'SEND',   preset: 'Slap Gate',        main: 0.55,p1: 24, p2: 6800, p3: 88, damp: 28, lc: 150, width: 100 },
  { id: 53, cat: 'REVERB', quEngine: 2, quSub: 14, name: 'GATED · Reverse Gate',    sub: 'GATED · REVERSE SWELL',   color: '#ad24db', kind: 'reverb', defMode: 'SEND',   preset: 'Reverse Gate',     main: 1.1, p1: 18, p2: 7200, p3: 90, damp: 24, lc: 140, width: 110 },
  { id: 54, cat: 'REVERB', quEngine: 2, quSub: 14, name: 'GATED · Big Tom Gate',    sub: 'GATED · FLOOR TOM',       color: '#9f1ecc', kind: 'reverb', defMode: 'INSERT', preset: 'Big Tom Gate',     main: 0.65,p1: 12, p2: 5400, p3: 92, damp: 34, lc: 90,  width: 100 },
  { id: 55, cat: 'REVERB', quEngine: 2, quSub: 14, name: 'GATED · Ambient Gate',    sub: 'GATED · WIDE ROOM',       color: '#d45cff', kind: 'reverb', defMode: 'SEND',   preset: 'Ambient Gate',     main: 0.9, p1: 20, p2: 8400, p3: 86, damp: 22, lc: 130, width: 115 },

  // ---- 5) STEREO TAP DELAY (13 — GLOBAL TAP TEMPO DESTEKLİ) ----
  { id: 56, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Delay Vocal', sub: 'VOCAL ECHO · TAP TEMPO',  color: '#2ee673', kind: 'delay',  defMode: 'SEND',   preset: 'Delay Vocal',      main: 380, p1: 34, p2: 5200, p3: 75, damp: 40, lc: 220, width: 100 },
  { id: 57, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Delay 2tap',  sub: 'DUAL TAP · STEREO',       color: '#28d166', kind: 'delay',  defMode: 'SEND',   preset: 'Delay 2tap',       main: 420, p1: 36, p2: 5800, p3: 78, damp: 36, lc: 200, width: 100 },
  { id: 58, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · 1/4 Note',    sub: 'QUARTER SYNC · TAP',      color: '#22c25d', kind: 'delay',  defMode: 'SEND',   preset: '1/4 Tap',          main: 500, p1: 32, p2: 5600, p3: 78, damp: 38, lc: 200, width: 100 },
  { id: 59, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Dotted 1/8',  sub: 'RHYTHMIC · BALLAD/POP',   color: '#1eb555', kind: 'delay',  defMode: 'SEND',   preset: 'Dotted 1/8',       main: 375, p1: 40, p2: 5400, p3: 80, damp: 36, lc: 210, width: 100 },
  { id: 60, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · 1/8 Note',    sub: 'FAST RHYTHMIC · TAP',     color: '#26d6a1', kind: 'delay',  defMode: 'SEND',   preset: '1/8 Tap',          main: 250, p1: 30, p2: 6000, p3: 76, damp: 34, lc: 220, width: 100 },
  { id: 61, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Triplet 1/8', sub: 'SWING · JAZZ/BLUES',      color: '#20c492', kind: 'delay',  defMode: 'SEND',   preset: 'Triplet 1/8',      main: 333, p1: 34, p2: 5200, p3: 76, damp: 40, lc: 210, width: 100 },
  { id: 62, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Ping Pong',   sub: 'STEREO L↔R BOUNCE',       color: '#1abc9c', kind: 'delay',  defMode: 'SEND',   preset: 'Ping Pong',        main: 420, p1: 42, p2: 5800, p3: 80, damp: 36, lc: 200, width: 110 },
  { id: 63, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Slapback',    sub: 'SHORT VINTAGE SLAP',      color: '#16a085', kind: 'delay',  defMode: 'SEND',   preset: 'Slapback',         main: 125, p1: 14, p2: 4600, p3: 72, damp: 45, lc: 260, width: 85 },
  { id: 64, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Stereo Haas', sub: 'WIDE MICRO DELAY',        color: '#10b981', kind: 'delay',  defMode: 'INSERT', preset: 'Stereo Haas',      main: 24,  p1: 4,  p2: 9500, p3: 65, damp: 15, lc: 120, width: 130 },
  { id: 65, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Long Dub',    sub: 'HIGH FEEDBACK ECHO',      color: '#0d9e6e', kind: 'delay',  defMode: 'SEND',   preset: 'Long Dub',         main: 620, p1: 64, p2: 3800, p3: 82, damp: 58, lc: 280, width: 100 },
  { id: 66, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Warm Tape',   sub: 'ANALOG TAPE FILTER',      color: '#34d399', kind: 'delay',  defMode: 'SEND',   preset: 'Warm Tape',        main: 440, p1: 38, p2: 3600, p3: 78, damp: 62, lc: 250, width: 95 },
  { id: 67, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Multi-Tap',   sub: '3-TAP STEREO PATTERN',    color: '#2dd4bf', kind: 'delay',  defMode: 'SEND',   preset: 'Multi-Tap',        main: 460, p1: 44, p2: 5000, p3: 80, damp: 42, lc: 220, width: 115 },
  { id: 68, cat: 'DELAY', quEngine: 1, quSub: 10, name: 'TAP DELAY · Acoustic',    sub: 'SUBTLE GUITAR/SAZ ECHO',  color: '#14b8a6', kind: 'delay',  defMode: 'SEND',   preset: 'Acoustic Echo',    main: 310, p1: 24, p2: 6400, p3: 70, damp: 32, lc: 200, width: 100 },

  // ---- 6) ADT · AUTO DOUBLE TRACKER (8) ----
  { id: 69, cat: 'MOD', quEngine: 2, quSub: 9,  name: 'ADT · Classic',           sub: 'AUTO DOUBLE TRACKER',     color: '#1ec8ff', kind: 'mod',    defMode: 'SEND',   preset: 'ADT Classic',      main: 46, p1: 28, p2: 7600, p3: 82, damp: 20, lc: 100, width: 100 },
  { id: 70, cat: 'MOD', quEngine: 2, quSub: 9,  name: 'ADT · EkoChorus',         sub: 'ADT · CHORUS DOUBLER',    color: '#38bdf8', kind: 'mod',    defMode: 'SEND',   preset: 'ADT EkoChorus',    main: 54, p1: 34, p2: 8000, p3: 84, damp: 18, lc: 110, width: 115 },
  { id: 71, cat: 'MOD', quEngine: 2, quSub: 9,  name: 'ADT · Vocal Thickener',   sub: 'DOUBLE LEAD VOCAL',       color: '#0ea5e9', kind: 'mod',    defMode: 'SEND',   preset: 'Vocal Thickener',  main: 38, p1: 22, p2: 8200, p3: 76, damp: 18, lc: 120, width: 110 },
  { id: 72, cat: 'MOD', quEngine: 2, quSub: 9,  name: 'ADT · Wide Guitar / Saz', sub: 'STEREO INST DOUBLER',     color: '#0284c7', kind: 'mod',    defMode: 'INSERT', preset: 'Wide Doubler',     main: 52, p1: 30, p2: 7200, p3: 70, damp: 22, lc: 110, width: 125 },
  { id: 73, cat: 'MOD', quEngine: 2, quSub: 9,  name: 'ADT · Subtle Spread',     sub: 'NATURAL STEREO WIDTH',    color: '#22d3ee', kind: 'mod',    defMode: 'SEND',   preset: 'Subtle Spread',    main: 30, p1: 18, p2: 8800, p3: 74, damp: 16, lc: 100, width: 115 },
  { id: 74, cat: 'MOD', quEngine: 2, quSub: 9,  name: 'ADT · Slap Double',       sub: 'ROCKABILLY / VINTAGE',    color: '#06b6d4', kind: 'mod',    defMode: 'SEND',   preset: 'Slap Double',      main: 62, p1: 20, p2: 6400, p3: 78, damp: 28, lc: 140, width: 100 },
  { id: 75, cat: 'MOD', quEngine: 2, quSub: 9,  name: 'ADT · Choir Detune',      sub: 'PITCH DETUNE ENSEMBLE',   color: '#0891b2', kind: 'mod',    defMode: 'SEND',   preset: 'Choir Detune',     main: 48, p1: 42, p2: 7800, p3: 82, damp: 20, lc: 120, width: 120 },
  { id: 76, cat: 'MOD', quEngine: 2, quSub: 9,  name: 'ADT · Synth Fat',         sub: 'KEYS / PAD WIDENER',      color: '#34d1ff', kind: 'mod',    defMode: 'INSERT', preset: 'Synth Fat',        main: 56, p1: 36, p2: 8600, p3: 80, damp: 18, lc: 90,  width: 130 },

  // ---- 7) MODULATION · CHORUS, SYMPHONIC, FLANGER & PHASER (11) ----
  { id: 77, cat: 'MOD', quEngine: 2, quSub: 12, name: 'CHORUS · SymphonicVox',   sub: 'iLIVE SYMPHONIC CHORUS',  color: '#60a5fa', kind: 'mod',    defMode: 'SEND',   preset: 'SymphonicVox',     main: 58, p1: 35, p2: 8400, p3: 85, damp: 18, lc: 90,  width: 115 },
  { id: 78, cat: 'MOD', quEngine: 2, quSub: 12, name: 'CHORUS · SymphonyStrings',sub: 'LUSH ORCHESTRAL CHORUS',  color: '#3b82f6', kind: 'mod',    defMode: 'SEND',   preset: 'SymphonyStrings',  main: 64, p1: 26, p2: 9000, p3: 88, damp: 15, lc: 80,  width: 120 },
  { id: 79, cat: 'MOD', quEngine: 2, quSub: 11, name: 'CHORUS · Classic',        sub: '80s WARM ENSEMBLE',       color: '#00b4d8', kind: 'mod',    defMode: 'SEND',   preset: 'Classic Chorus',   main: 52, p1: 40, p2: 7200, p3: 80, damp: 22, lc: 100, width: 100 },
  { id: 80, cat: 'MOD', quEngine: 2, quSub: 11, name: 'CHORUS · Rich Ensemble',  sub: 'MULTI-VOICE CHORUS',      color: '#0096c7', kind: 'mod',    defMode: 'SEND',   preset: 'Rich Ensemble',    main: 60, p1: 32, p2: 7800, p3: 84, damp: 20, lc: 100, width: 115 },
  { id: 81, cat: 'MOD', quEngine: 2, quSub: 11, name: 'CHORUS · Acoustic Shimmer',sub: 'GUITAR / BAGLAMA AIR',   color: '#48cae4', kind: 'mod',    defMode: 'SEND',   preset: 'Acoustic Shimmer', main: 44, p1: 28, p2: 9200, p3: 76, damp: 16, lc: 120, width: 110 },
  { id: 82, cat: 'MOD', quEngine: 2, quSub: 7,  name: 'FLANGER · Flange Jangle', sub: 'BRIGHT GUITAR FLANGE',    color: '#ff9f1c', kind: 'mod',    defMode: 'SEND',   preset: 'Flange Jangle',    main: 54, p1: 38, p2: 7600, p3: 78, damp: 22, lc: 120, width: 105 },
  { id: 83, cat: 'MOD', quEngine: 2, quSub: 7,  name: 'FLANGER · Vintage Jet',   sub: 'CLASSIC STUDIO FLANGE',   color: '#f59e0b', kind: 'mod',    defMode: 'SEND',   preset: 'Vintage Jet',      main: 62, p1: 48, p2: 6800, p3: 78, damp: 25, lc: 120, width: 100 },
  { id: 84, cat: 'MOD', quEngine: 2, quSub: 7,  name: 'FLANGER · Ambient Sweep', sub: 'SUBTLE STEREO FLANGE',    color: '#ffb74d', kind: 'mod',    defMode: 'SEND',   preset: 'Ambient Flange',   main: 42, p1: 24, p2: 7800, p3: 72, damp: 20, lc: 110, width: 115 },
  { id: 85, cat: 'MOD', quEngine: 2, quSub: 8,  name: 'PHASER · 12-Stage Warm',  sub: 'CLASSIC 12-STAGE PHASE',  color: '#f39c12', kind: 'mod',    defMode: 'SEND',   preset: '12-Stage Phase',   main: 56, p1: 42, p2: 6400, p3: 80, damp: 20, lc: 110, width: 100 },
  { id: 86, cat: 'MOD', quEngine: 2, quSub: 8,  name: 'PHASER · Zero-Depth',     sub: 'MANUAL OFFSET SWEEP',     color: '#e67e22', kind: 'mod',    defMode: 'INSERT', preset: 'Zero-Depth',       main: 48, p1: 30, p2: 6000, p3: 75, damp: 22, lc: 100, width: 100 },
  { id: 87, cat: 'MOD', quEngine: 2, quSub: 8,  name: 'PHASER · Funk AutoPhase', sub: 'EP / FUNK GUITAR',        color: '#d97706', kind: 'mod',    defMode: 'INSERT', preset: 'Funk AutoPhase',   main: 64, p1: 52, p2: 7200, p3: 82, damp: 18, lc: 110, width: 105 }
];

// Qu-24 5 Gerçek Motor İçin Expert (Front Panel) Parametre Şemaları (quParamId -> MIDI 0x48/0x49 + F7 5B 1A 06)
function hydrateQuFxSchemaFromHw(schema, fx, engKey) {
  if (!schema || !fx || !Array.isArray(fx.quParams)) return schema;
  const ranges = QU_FX_PARAM_RANGES[engKey] || QU_FX_PARAM_RANGES.smr;
  if (Array.isArray(schema.ext)) {
    schema.ext.forEach(it => {
      if (typeof it.quParamId !== 'number') return;
      const u16 = fx.quParams[it.quParamId];
      const rng = ranges[it.quParamId];
      if (!u16 || !rng || rng[1] <= rng[0]) return;
      const norm = clamp((u16 - rng[0]) / (rng[1] - rng[0]), 0, 1);
      const rawVal = it.min + norm * (it.max - it.min);
      it.val = it.dec ? Number(rawVal.toFixed(it.dec)) : Math.round(rawVal);
    });
  }
  if (Array.isArray(schema.switches)) {
    schema.switches.forEach(sw => {
      if (typeof sw.quParamId !== 'number') return;
      const u16 = fx.quParams[sw.quParamId];
      const rng = ranges[sw.quParamId];
      if (!u16 || !rng || rng[1] <= rng[0]) return;
      const norm = clamp((u16 - rng[0]) / (rng[1] - rng[0]), 0, 1);
      sw.on = norm >= 0.5;
    });
  }
  return schema;
}
function buildQu24FxExpertSchema(fx) {
  const engKey = getQuFxEngineKey(fx);
  let schema;
  if (engKey === 'delay') {
    schema = {
      ext: [
        { key: 'time',   quParamId: 5, lbl: 'DELAY TIME L',  val: Math.round(fx.main || 380), min: 10, max: 1350, unit: ' ms', def: 380 },
        { key: 'timeR',  quParamId: 7, lbl: 'DELAY TIME R',  val: Math.round(fx.main || 380), min: 10, max: 1350, unit: ' ms', def: 380 },
        { key: 'fbL',    quParamId: 3, lbl: 'FEEDBACK',      val: Math.round(fx.p1 || 34),    min: 0,  max: 95,   unit: '%',   def: 34 },
        { key: 'lc',     quParamId: 0, lbl: 'LOW CUT (HPF)', val: Math.round(fx.lc || 200),   min: 20, max: 1000, unit: ' Hz', def: 200 },
        { key: 'hc',     quParamId: 1, lbl: 'HIGH CUT (LPF)',val: Math.round((fx.p2 || 5600) / 100) / 10, min: 1.0, max: 18, unit: ' kHz', def: 5.6, dec: 1 },
        { key: 'feedhc', quParamId: 2, lbl: 'HF DAMPING',    val: Math.round(fx.damp || 38),  min: 0,  max: 100,  unit: '%',   def: 38 },
        { key: 'spread', quParamId: 8, lbl: 'STEREO WIDTH',  val: Math.round(fx.width || 100),min: 0,  max: 100,  unit: '%',   def: 100 },
        { key: 'pan',    quParamId: 9, lbl: 'TAP BALANCE',   val: 50,                         min: 0,  max: 100,  unit: '%',   def: 50 }
      ],
      switches: [
        { key: 'syncL', quParamId: 4, lbl: 'TAP SYNC L',  on: true },
        { key: 'syncR', quParamId: 6, lbl: 'TAP SYNC R',  on: true }
      ]
    };
  } else if (engKey === 'gated') {
    schema = {
      ext: [
        { key: 'predelay', quParamId: 0, lbl: 'PRE-DELAY',    val: Math.round(fx.p1 || 12),   min: 0, max: 200, unit: ' ms', def: 12 },
        { key: 'decay',    quParamId: 2, lbl: 'GATE TIME',    val: +(fx.main || 0.7).toFixed(2), min: 0.1, max: 2.5, unit: ' s', def: 0.7, dec: 2 },
        { key: 'hold',     quParamId: 3, lbl: 'HOLD TIME',    val: 40,                        min: 0, max: 100, unit: '%', def: 40 },
        { key: 'rel',      quParamId: 4, lbl: 'RELEASE TIME', val: 45,                        min: 0, max: 100, unit: '%', def: 45 },
        { key: 'shape',    quParamId: 6, lbl: 'DECAY SHAPE',  val: 50,                        min: 0, max: 100, unit: '%', def: 50 },
        { key: 'lc',       quParamId: 7, lbl: 'LO CUT (HPF)', val: Math.round(fx.lc || 140),  min: 20, max: 4000, unit: ' Hz', def: 140 },
        { key: 'hc',       quParamId: 8, lbl: 'HI CUT (LPF)', val: Math.round((fx.p2 || 7000) / 100) / 10, min: 1.0, max: 20, unit: ' kHz', def: 7.0, dec: 1 },
        { key: 'diff',     quParamId: 1, lbl: 'DIFFUSION',    val: 70,                        min: 0, max: 100, unit: '%', def: 70 }
      ],
      switches: [
        { key: 'gateMode', quParamId: 5, lbl: 'GATE MODE', on: false }
      ]
    };
  } else if (engKey === 'adt') {
    schema = {
      ext: [
        { key: 'depth',  quParamId: 8, lbl: 'ADT WIDTH',     val: Math.round(fx.main || 46), min: 0, max: 100, unit: '%', def: 46 },
        { key: 'rate',   quParamId: 3, lbl: 'MOD SPEED',     val: Math.round(fx.p1 || 28),   min: 0, max: 100, unit: '%', def: 28 },
        { key: 'double', quParamId: 5, lbl: 'DOUBLE DELAY',  val: 40,                        min: 0, max: 100, unit: '%', def: 40 },
        { key: 'mix',    quParamId: 7, lbl: 'ADT DEPTH',     val: Math.round(fx.p3 || 80),   min: 0, max: 100, unit: '%', def: 80 }
      ],
      switches: [
        { key: 'auto', quParamId: 4, lbl: 'AUTO PAN',   on: false },
        { key: 'dbl',  quParamId: 6, lbl: 'DOUBLE INV', on: false }
      ]
    };
  } else if (engKey === 'mod') {
    schema = {
      ext: [
        { key: 'rate',   quParamId: 2,  lbl: 'LFO SPEED',     val: Math.round(fx.p1 || 35),   min: 0, max: 100, unit: '%', def: 35 },
        { key: 'depth',  quParamId: 3,  lbl: 'MOD DEPTH',     val: Math.round(fx.main || 54), min: 0, max: 100, unit: '%', def: 54 },
        { key: 'sweep',  quParamId: 14, lbl: 'SWEEP / FREQ',  val: Math.round(fx.p2 || 50),   min: 0, max: 100, unit: '%', def: 50 },
        { key: 'res',    quParamId: 15, lbl: 'RESONANCE',     val: 45,                        min: 0, max: 100, unit: '%', def: 45 },
        { key: 'mix',    quParamId: 7,  lbl: 'REGEN / MIX',   val: Math.round(fx.p3 || 80),   min: 0, max: 100, unit: '%', def: 80 },
        { key: 'voices', quParamId: 0,  lbl: 'VOICE / STAGE', val: 50,                        min: 0, max: 100, unit: '%', def: 50 },
        { key: 'manual', quParamId: 11, lbl: 'MANUAL OFFSET', val: 45,                        min: 0, max: 100, unit: '%', def: 45 }
      ],
      switches: [
        { key: 'stereo', quParamId: 1, lbl: 'STEREO MODE', on: true },
        { key: 'inv',    quParamId: 4, lbl: 'PHASE INV',   on: false }
      ]
    };
  } else {
    // SMR Reverb (12 Gerçek Qu-24 Expert Parametresi)
    schema = {
    ext: [
      { key: 'decay',    quParamId: 0,  lbl: 'DECAY TIME',   val: +(fx.main || 2.2).toFixed(2), min: 0.3, max: 10,  unit: ' s',   def: 2.2, dec: 2 },
      { key: 'predelay', quParamId: 2,  lbl: 'PRE-DELAY',    val: Math.round(fx.p1 || 22),      min: 0,   max: 200, unit: ' ms',  def: 22 },
      { key: 'hfdecay',  quParamId: 1,  lbl: 'HF DECAY',     val: Math.round((fx.p2 || 7600) / 100) / 10, min: 1.2, max: 18, unit: ' kHz', def: 7.6, dec: 1 },
      { key: 'size',     quParamId: 3,  lbl: 'ROOM SIZE',    val: 65,                           min: 0,   max: 100, unit: '%',    def: 65 },
      { key: 'hc',       quParamId: 4,  lbl: 'HF ROLLOFF',   val: Math.round((fx.p2 || 8000) / 100) / 10, min: 1.5, max: 18, unit: ' kHz', def: 8.0, dec: 1 },
      { key: 'diff',     quParamId: 6,  lbl: 'DIFFUSION',    val: 72,                           min: 0,   max: 100, unit: '%',    def: 72 },
      { key: 'er',       quParamId: 11, lbl: 'EARLY REFL',   val: 58,                           min: 0,   max: 100, unit: '%',    def: 58 },
      { key: 'echo',     quParamId: 13, lbl: 'ECHO LEVEL',   val: 42,                           min: 0,   max: 100, unit: '%',    def: 42 },
      { key: 'lc',       quParamId: 19, lbl: 'LF CUT (HPF)', val: Math.round(fx.lc || 140),     min: 20,  max: 500, unit: ' Hz',  def: 140 },
      { key: 'hcut',     quParamId: 21, lbl: 'HF CUT (LPF)', val: 9.5,                          min: 1.5, max: 18,  unit: ' kHz', def: 9.5, dec: 1 },
      { key: 'mod',      quParamId: 16, lbl: 'MODULATION',   val: 35,                           min: 0,   max: 100, unit: '%',    def: 35 },
      { key: 'spread',   quParamId: 22, lbl: 'STEREO WIDTH', val: Math.round(fx.width || 100),  min: 0,   max: 100, unit: '%',    def: 100 }
    ],
    switches: []
    };
  }
  return hydrateQuFxSchemaFromHw(schema, fx, engKey);
}

// Qu-24 Sahne & Türk Müziği Kanal Kütüphanesi (Kullanıcı LIBRARY/LIB000..021 paketinden)
const QU24_CH_PRESETS = [
  { id: 'qu-vkl1',    name: 'Qu · Vokal Ana (Vkl1)',    cat: 'Vokal',     icon: '🎤', color: '#1ec8ff', hpfOn: true,  hpf: 105, gateOn: true,  gateThr: -46, compOn: true,  compThr: -18, compRat: 3.2, compMk: 2.0, eq: [{ f: 115, g: -2.0, q: 1.4 }, { f: 360, g: -2.5, q: 1.8 }, { f: 3200, g: 2.8, q: 1.3 }, { f: 9500, g: 2.5, q: 0.9 }] },
  { id: 'qu-baglama', name: 'Qu · Bağlama / Saz',       cat: 'Enstrüman', icon: '🪕', color: '#f5b82e', hpfOn: true,  hpf: 110, gateOn: false, gateThr: -52, compOn: true,  compThr: -16, compRat: 2.8, compMk: 1.5, eq: [{ f: 160, g: -1.8, q: 1.4 }, { f: 480, g: -2.6, q: 2.0 }, { f: 2800, g: 2.4, q: 1.5 }, { f: 8200, g: 2.2, q: 1.1 }] },
  { id: 'qu-kanun',   name: 'Qu · Kanun (Kanunrh)',     cat: 'Enstrüman', icon: '🎼', color: '#ff9f1c', hpfOn: true,  hpf: 120, gateOn: false, gateThr: -55, compOn: true,  compThr: -17, compRat: 2.5, compMk: 1.0, eq: [{ f: 180, g: -2.0, q: 1.3 }, { f: 650, g: -1.8, q: 1.8 }, { f: 3600, g: 2.0, q: 1.4 }, { f: 10500, g: 3.0, q: 0.9 }] },
  { id: 'qu-yanflut', name: 'Qu · Yan Flüt (Yanflt1)',  cat: 'Enstrüman', icon: '🎶', color: '#2ee673', hpfOn: true,  hpf: 180, gateOn: true,  gateThr: -48, compOn: true,  compThr: -20, compRat: 2.6, compMk: 1.5, eq: [{ f: 240, g: -2.2, q: 1.5 }, { f: 920, g: -1.5, q: 1.8 }, { f: 4200, g: 2.2, q: 1.4 }, { f: 11000, g: 2.6, q: 1.0 }] },
  { id: 'qu-piyano',  name: 'Qu · Piyano (Emrpiano)',   cat: 'Enstrüman', icon: '🎹', color: '#c97aff', hpfOn: true,  hpf: 65,  gateOn: false, gateThr: -58, compOn: true,  compThr: -15, compRat: 2.4, compMk: 1.0, eq: [{ f: 110, g: 1.2, q: 1.1 },  { f: 320, g: -2.4, q: 1.8 }, { f: 2400, g: 1.8, q: 1.4 }, { f: 9800, g: 2.0, q: 0.9 }] },
  { id: 'qu-gitar',   name: 'Qu · Line Gitar (Linegtr)',cat: 'Enstrüman', icon: '🎸', color: '#ff6b74', hpfOn: true,  hpf: 95,  gateOn: false, gateThr: -54, compOn: true,  compThr: -17, compRat: 3.0, compMk: 1.5, eq: [{ f: 140, g: -1.5, q: 1.4 }, { f: 420, g: -2.2, q: 1.9 }, { f: 2900, g: 2.2, q: 1.4 }, { f: 8800, g: 1.8, q: 1.0 }] },
  { id: 'qu-headset', name: 'Qu · Headset (HeSet1)',    cat: 'Konuşma',   icon: '🎧', color: '#38bdf8', hpfOn: true,  hpf: 145, gateOn: true,  gateThr: -42, compOn: true,  compThr: -20, compRat: 3.8, compMk: 2.5, eq: [{ f: 210, g: -3.0, q: 1.8 }, { f: 680, g: -2.2, q: 2.2 }, { f: 3400, g: 2.4, q: 1.6 }, { f: 7800, g: -1.5, q: 1.4 }] },
  { id: 'qu-kick',    name: 'Qu · Kick Drum (Kdrkc1)',  cat: 'Davul',     icon: '🥁', color: '#ff4d57', hpfOn: true,  hpf: 35,  gateOn: true,  gateThr: -34, compOn: true,  compThr: -14, compRat: 4.0, compMk: 2.5, eq: [{ f: 62,  g: 4.5, q: 1.4 },  { f: 340, g: -5.5, q: 2.2 }, { f: 2800, g: 3.0, q: 1.6 }, { f: 6200, g: 1.8, q: 1.2 }] }
];

function createQu24Driver() {
  let midiCh = 0; // 0..15 (Qu-24 MIDI Channel 1..16, varsayılan CH 1)

  // Stateful gelen MIDI akışı çözücüsü
  const rx = {
    inSysex: false,
    sysex: [],
    status: 0,
    data: [],
    nrpnMsb: 0,
    nrpnLsb: 0,
    dataMsb: 0
  };

  function getMidiCh() {
    if (NG.S && NG.S.qu24 && typeof NG.S.qu24.midiCh === 'number') {
      midiCh = clamp(NG.S.qu24.midiCh | 0, 0, 15);
    }
    return midiCh;
  }

  function buildNrpn(chId, paramId, val, aux = 0x07) {
    const ch = getMidiCh();
    const cc = 0xB0 | ch;
    return new Uint8Array([
      cc, 0x63, chId & 0x7F,
      cc, 0x62, paramId & 0x7F,
      cc, 0x06, val & 0x7F,
      cc, 0x26, aux & 0x7F
    ]);
  }

  function buildMute(chId, muted) {
    const ch = getMidiCh();
    return new Uint8Array([
      0x90 | ch, chId & 0x7F, muted ? 0x7F : 0x3F,
      0x80 | ch, chId & 0x7F, 0x00
    ]);
  }

  function buildSysex(payload) {
    const ch = getMidiCh();
    return new Uint8Array([...SYSEX_HDR, ch & 0x0F, ...payload, 0xF7]);
  }

  function wrap(label, bytes, detail = '', extra = null) {
    const obj = {
      address: `/qu24/${label}`,
      args: [detail || toHex(bytes)],
      rawBytes: bytes
    };
    if (extra) Object.assign(obj, extra);
    return obj;
  }

  // Qu-24 Native TCP 51326 gelen byte tamponu (parçalı/birleşik çerçeveler için)
  let nativeRxBuf = new Uint8Array(0);
  const nativeRta31 = new Float32Array(31).fill(-90);

  const drv = {
    id: 'qu24',
    name: 'Allen & Heath Qu-24',
    transport: 'tcp',
    defaultPort: 51325,
    channels: 27,
    monoChannels: 24,
    stereoInputs: 3,
    buses: 11,
    fxSlots: 4,
    dcas: 4,
    mgs: 4,
    hasHardwareDca: true,
    busNames: QU_BUS_NAMES,
    fxCatalog: QU24_FX_CATALOG,
    chPresets: QU24_CH_PRESETS,
    getFxExpertSchema: buildQu24FxExpertSchema,

    faderDbToFloat: db => dbToQu7(db) / 127,
    floatToFaderDb: f => qu7ToDb(Math.round(clamp(f, 0, 1) * 127)),
    dbToQu7,
    qu7ToDb,

    setMidiChannel(ch0) {
      midiCh = clamp(ch0 | 0, 0, 15);
    },

    /* ---- Evrensel MixerBridge Adaptörü (cmdFader / cmdMute / cmdEqBand / cmdGate / cmdComp / cmdSend*) ---- */
    cmdFader(kind, idx0, db) {
      if (kind === 'main') return this.cmdLrFader(db);
      if (kind === 'bus') return this.cmdBusFader(idx0, db);
      if (kind === 'fxsend') return this.cmdFxSendFader(idx0, db);
      if (kind === 'fx') return this.cmdFxRetFader(idx0, db);
      return this.cmdChFader(idx0, db);
    },
    cmdMute(kind, idx0, muted) {
      if (kind === 'main') return this.cmdLrMute(muted);
      if (kind === 'bus') return this.cmdBusMute(idx0, muted);
      if (kind === 'fxsend') return this.cmdFxSendMute(idx0, muted);
      if (kind === 'fx') return this.cmdFxRetMute(idx0, muted);
      return this.cmdChMute(idx0, muted);
    },
    cmdPan(kind, idx0, pan100) {
      if (kind === 'ch') return this.cmdChPan(idx0, pan100);
      const id = kind === 'main' ? QU_CH.lr : (kind === 'bus' ? busIdxToMidiId(idx0) : QU_CH.fxRetBase + clamp(idx0, 0, 3));
      const v = clamp(Math.round(((pan100 + 100) / 200) * 0x4A), 0, 0x4A);
      return wrap(`${kind}/${idx0 + 1}/pan`, buildNrpn(id, 0x16, v, 0x07), `PAN ${Math.round(pan100)}`);
    },
    cmdPreampGain(chIdx0, db) { return this.cmdChGain(chIdx0, db); },
    cmdUsbTrim(chIdx0, db) { return this.cmdChTrim(chIdx0, db); },
    cmdPhantom(chIdx0, on) { return this.cmdChPhantom(chIdx0, on); },
    cmdPad(chIdx0, on) { return this.cmdChPad(chIdx0, on); },
    cmdDirectOut(chIdx0, db) { return this.cmdChDirectOut(chIdx0, db); },
    cmdDirectOutTap(chIdx0, tap) { return this.cmdChDirectOutTap(chIdx0, tap); },
    cmdDelay(kind, idx0, on, ms) {
      // Gerçek Qu-24 Native TCP 51326 Delay: f7 0c 06 14 (IN/OUT) & f7 0c 06 15 (ms)
      const stId = outToNativeId(kind, idx0);
      const maxMs = kind === 'ch' ? 85 : 170;
      const out = [];
      if (typeof on === 'boolean') {
        out.push(wrap(`${kind}/${idx0 + 1}/dly/on`, buildQuF7(0x0C, 0x06, 0x14, 0x04, stId, 0x07, on ? 1 : 0), on ? 'DLY IN' : 'DLY OFF', { native51326: true }));
      }
      if (typeof ms === 'number') {
        // 48 kHz örnek/adımlama ölçeği (gerçek donanım: 0 ms = 0x0000, ~48 sample/ms -> 7'li adımlar)
        const v = clamp(Math.round(clamp(ms, 0, maxMs) * 48), 0, 8160);
        out.push(wrap(`${kind}/${idx0 + 1}/dly/ms`, buildQuF7(0x0C, 0x06, 0x15, 0x04, stId, 0x07, v), `${ms.toFixed(1)} ms`, { native51326: true }));
      }
      return out;
    },
    cmdPhase(chIdx0, inv) { return this.cmdChPhase(chIdx0, inv); },
    cmdHpfOn(chIdx0, on) { return this.cmdChHpfOn(chIdx0, on); },
    cmdHpfFreq(chIdx0, hz) { return this.cmdChHpfFreq(chIdx0, hz); },
    cmdInputSource(chIdx0, isUsb) { return this.cmdChInputSource(chIdx0, isUsb ? 'usb' : 'local'); },
    cmdChannelName(kind, idx0, n) { return kind === 'ch' ? this.cmdChName(idx0, n) : null; },
    cmdChannelColor() { return null; },
    cmdMainAssign(kind, idx0, on) { return kind === 'ch' ? this.cmdChLrAssign(idx0, on) : null; },
    cmdMuteGroup(mgIdx0, muted) { return this.cmdMgMute(mgIdx0, muted); },
    cmdChMuteGroupMask(chIdx0, mgArr) {
      const out = [];
      (mgArr || []).forEach((on, k) => { if (k < 4) out.push(this.cmdChMgAssign(chIdx0, k, !!on)); });
      return out;
    },
    cmdChDcaMask(chIdx0, dcaArr) {
      const out = [];
      (dcaArr || []).forEach((on, k) => { if (k < 4) out.push(this.cmdChDcaAssign(chIdx0, k, !!on)); });
      return out;
    },
    cmdEqOn(kind, idx0, on) {
      const id = kind === 'ch' ? chIdxToMidiId(idx0) : (kind === 'main' ? QU_CH.lr : (kind === 'bus' ? busIdxToMidiId(idx0) : QU_CH.fxRetBase + clamp(idx0, 0, 3)));
      return wrap(`${kind}/${idx0 + 1}/peq/on`, buildNrpn(id, 0x11, on ? 1 : 0, 0x07), on ? 'PEQ IN' : 'PEQ OUT');
    },
    cmdEqBand(kind, idx0, bIdx0, p) {
      const out = [];
      if (!p) return out;
      const id = kind === 'ch' ? chIdxToMidiId(idx0) : (kind === 'main' ? QU_CH.lr : (kind === 'bus' ? busIdxToMidiId(idx0) : QU_CH.fxRetBase + clamp(idx0, 0, 3)));
      const pfx = kind === 'main' ? 'lr' : `${kind}/${idx0 + 1}`;
      if (typeof p.f === 'number') out.push(this.cmdChEqBand(idx0, bIdx0, 'f', p.f, id, pfx));
      if (typeof p.q === 'number') out.push(this.cmdChEqBand(idx0, bIdx0, 'q', p.q, id, pfx));
      if (typeof p.g === 'number') out.push(this.cmdChEqBand(idx0, bIdx0, 'g', p.g, id, pfx));
      if (typeof p.type === 'string' && (bIdx0 === 0 || bIdx0 === 3)) {
        out.push(this.cmdChEqBand(idx0, bIdx0, 'type', p.type, id, pfx));
      }
      return out;
    },
    cmdGate(chIdx0, p) {
      const out = [];
      if (!p) return out;
      if ('on' in p) out.push(this.cmdChGate(chIdx0, 'on', !!p.on));
      if ('thr' in p) out.push(this.cmdChGate(chIdx0, 'thr', p.thr));
      if ('range' in p) out.push(this.cmdChGate(chIdx0, 'range', p.range));
      if ('att' in p) out.push(this.cmdChGate(chIdx0, 'atk', p.att));
      if ('hold' in p) out.push(this.cmdChGate(chIdx0, 'hold', p.hold));
      if ('rel' in p) out.push(this.cmdChGate(chIdx0, 'rel', p.rel));
      return out;
    },
    cmdComp(kind, idx0, p) {
      const out = [];
      if (!p) return out;
      const id = kind === 'ch' ? chIdxToMidiId(idx0) : (kind === 'main' ? QU_CH.lr : busIdxToMidiId(idx0));
      const stId = outToNativeId(kind, idx0);
      if ('on' in p) out.push(this.cmdChComp(idx0, 'on', !!p.on, id));
      if ('thr' in p) out.push(this.cmdChComp(idx0, 'thr', p.thr, id));
      if ('ratio' in p) out.push(this.cmdChComp(idx0, 'rat', p.ratio, id));
      if ('att' in p) out.push(this.cmdChComp(idx0, 'atk', p.att, id));
      if ('rel' in p) out.push(this.cmdChComp(idx0, 'rel', p.rel, id));
      if ('makeup' in p) out.push(this.cmdChComp(idx0, 'makeup', p.makeup, id));
      if ('knee' in p) out.push(this.cmdChComp(idx0, 'knee', p.knee === 'SOFT' ? 1 : 0, id));
      if ('quType' in p) {
        // Gerçek Qu-24 Native 51326 4-Tip Compressor: f7 0b 08 07 04 <strip> 07 <0..3>
        const typeMap = { PEAK: 0, RMS: 1, OPTO: 2, PUNCH: 3 };
        const tv = typeMap[String(p.quType || 'PEAK').toUpperCase()] ?? 0;
        out.push(wrap(`${kind}/${idx0 + 1}/comp/type`, buildQuF7(0x0B, 0x08, 0x07, 0x04, stId, 0x07, tv), `TYPE ${p.quType}`, { native51326: true }));
      }
      return out;
    },
    cmdDucker(kind, idx0, p) {
      // Gerçek Qu-24 Native TCP 51326 Ducker komutları (f7 0c 47 06 + f7 45 44 08/0a/0b/0c/0d/0e)
      const out = [];
      if (!p) return out;
      const stId = outToNativeId(kind, idx0);
      const pfx = `${kind}/${idx0 + 1}/ducker`;
      if ('on' in p) {
        out.push(wrap(`${pfx}/on`, buildQuF7(0x0C, 0x47, 0x06, 0x04, stId, 0x00, p.on ? 1 : 0), p.on ? 'DUCK IN' : 'DUCK OFF', { native51326: true }));
      }
      if ('gang' in p) {
        out.push(wrap(`${pfx}/gang`, buildQuF7(0x45, 0x44, 0x08, 0x04, stId, 0x00, p.gang ? 1 : 0), p.gang ? 'GANG' : 'SINGLE', { native51326: true }));
      }
      if ('depth' in p) {
        // 0..60 dB -> gerçek 0x92bc..0x9b47 aralığı
        const d = clamp(Number(p.depth) || 0, 0, 60);
        const v = clamp(Math.round(0x8000 + d * 120), 0x8000, 0x9B47);
        out.push(wrap(`${pfx}/depth`, buildQuF7(0x45, 0x44, 0x0A, 0x04, stId, 0x00, v), `DEPTH -${Math.round(d)} dB`, { native51326: true }));
      }
      if ('att' in p) {
        const aMap = { FAST: 0x780B, MED: 0x7F0D, SLOW: 0x84FE };
        const v = aMap[p.att] ?? 0x7F0D;
        out.push(wrap(`${pfx}/att`, buildQuF7(0x45, 0x44, 0x0B, 0x04, stId, 0x00, v), `ATT ${p.att}`, { native51326: true }));
      }
      if ('rel' in p) {
        const rMap = { FAST: 0x76CE, MED: 0x7C50, SLOW: 0x813C };
        const v = rMap[p.rel] ?? 0x7C50;
        out.push(wrap(`${pfx}/rel`, buildQuF7(0x45, 0x44, 0x0C, 0x04, stId, 0x00, v), `REL ${p.rel}`, { native51326: true }));
      }
      if ('hold' in p) {
        const hMap = { FAST: 0x81C2, MED: 0x86D8, SLOW: 0x8C42 };
        const v = hMap[p.hold] ?? 0x86D8;
        out.push(wrap(`${pfx}/hold`, buildQuF7(0x45, 0x44, 0x0D, 0x04, stId, 0x00, v), `HOLD ${p.hold}`, { native51326: true }));
      }
      if ('trigger' in p) {
        let tid = 0;
        const mCh = String(p.trigger || '').match(/^CH(\d+)$/i);
        const mSt = String(p.trigger || '').match(/^ST(\d+)$/i);
        const mBus = String(p.trigger || '').match(/^BUS(\d+)$/i);
        if (mCh) tid = clamp(+mCh[1] - 1, 0, 23);
        else if (mSt) tid = 0x20 + clamp(+mSt[1] - 1, 0, 2);
        else if (mBus) tid = QU_NATIVE_BUS_IDS[clamp(+mBus[1] - 1, 0, QU_NATIVE_BUS_IDS.length - 1)];
        out.push(wrap(`${pfx}/trig`, buildQuF7(0x45, 0x44, 0x0E, 0x04, stId, 0x00, tid), `TRIG ${p.trigger}`, { native51326: true }));
      }
      return out;
    },
    cmdSendLevel(kind, chIdx0, num, db) {
      if (num >= 1 && num <= 11) return this.cmdChBusSend(chIdx0, num - 1, db);
      if (num >= 12 && num <= 15) return this.cmdChFxSend(chIdx0, num - 12, db);
      return this.cmdChBusSend(chIdx0, 0, db);
    },
    cmdSendOn(kind, chIdx0, num, on) {
      if (num >= 1 && num <= 11) return this.cmdChBusSendOn(chIdx0, num - 1, on);
      return null;
    },
    cmdSendTap(kind, chIdx0, num, tap) {
      const id = chIdxToMidiId(chIdx0);
      const dest = (num >= 1 && num <= 11)
        ? busIdxToSendVx(num - 1)
        : (num >= 12 && num <= 15 ? QU_SEND_FX_VX_BASE + (num - 12) : QU_SEND_FX_VX_BASE);
      const isPre = String(tap || '').toUpperCase().includes('PRE');
      return wrap(`ch/${chIdx0 + 1}/mix/${num}/pre`, buildNrpn(id, 0x50, isPre ? 1 : 0, dest), isPre ? 'PRE' : 'POST');
    },
    meterSubscribeCmds() { return []; },
    buildSyncQueries() { return { wave1: this.buildSyncWave1(), wave2: this.buildSyncWave2() }; },

    /* ---- Handshake / Keep-Alive / All Call ---- */
    handshakeCmd() {
      // Qu-24 System State Request (All Call) SysEx
      return wrap('sysex/all-call', buildSysex([0x10, 0x00]), 'ALL CALL');
    },
    keepAliveCmd() {
      return wrap('keepalive', new Uint8Array([0xFE]), '0xFE ACTIVE SENSING');
    },

    /* ---- Kanal Komutları ---- */
    cmdChFader(chIdx0, db) {
      const stId = chIdxToNativeId(chIdx0);
      const id = chIdxToMidiId(chIdx0);
      return wrap(
        `ch/${chIdx0 + 1}/fader`,
        buildQuF7(0x03, 0x04, 0x07, 0x04, stId, 0x07, dbToQu16(db)),
        `${db <= -95 ? '-inf' : db.toFixed(1)} dB`,
        { native51326: true, fallbackBytes: buildNrpn(id, 0x17, dbToQu7(db), 0x07) }
      );
    },
    cmdChMute(chIdx0, muted) {
      const id = chIdxToMidiId(chIdx0);
      return wrap(`ch/${chIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },
    cmdChPan(chIdx0, pan100) {
      const id = chIdxToMidiId(chIdx0);
      const v = clamp(Math.round(((pan100 + 100) / 200) * 0x4A), 0, 0x4A);
      return wrap(`ch/${chIdx0 + 1}/pan`, buildNrpn(id, 0x16, v, 0x07), `PAN ${Math.round(pan100)}`);
    },
    cmdChGain(chIdx0, gainDb) {
      const id = chIdxToMidiId(chIdx0);
      const v = clamp(Math.round(((gainDb + 5) / 65) * 127), 0, 127);
      return wrap(`ch/${chIdx0 + 1}/gain`, buildNrpn(id, 0x19, v, 0x07), `${gainDb.toFixed(1)} dB`);
    },
    cmdChTrim(chIdx0, trimDb) {
      const id = chIdxToMidiId(chIdx0);
      // Qu-24 dijital USB / ST Trim (-24 .. +24 dB)
      const v = clamp(Math.round(((clamp(trimDb, -24, 24) + 24) / 48) * 127), 0, 127);
      return wrap(`ch/${chIdx0 + 1}/trim`, buildNrpn(id, 0x1A, v, 0x07), `TRIM ${trimDb > 0 ? '+' : ''}${trimDb.toFixed(1)} dB`);
    },
    cmdChPad(chIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      // dSNAKE AR2412 / AB168 / AR84 -20 dB PAD
      return wrap(`ch/${chIdx0 + 1}/pad`, buildNrpn(id, 0x6A, on ? 1 : 0, 0x07), on ? 'PAD -20dB ON' : 'PAD OFF');
    },
    cmdChDirectOut(chIdx0, db) {
      const id = chIdxToMidiId(chIdx0);
      const v = db <= -59.5 ? 0 : dbToQu7(db);
      return wrap(`ch/${chIdx0 + 1}/dirout`, buildNrpn(id, 0x26, v, 0x07), db <= -59.5 ? 'DIR OUT OFF' : `DIR OUT ${db.toFixed(1)} dB`);
    },
    cmdChDirectOutTap(chIdx0, tap) {
      const id = chIdxToMidiId(chIdx0);
      const map = { 'POST-PRE': 0, 'PRE-EQ': 1, 'POST-EQ': 2, 'POST-DLY': 3 };
      const v = map[tap] ?? 2;
      return wrap(`ch/${chIdx0 + 1}/dirout/tap`, buildNrpn(id, 0x27, v, 0x07), `DIR TAP ${tap}`);
    },
    cmdChPhantom(chIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      return wrap(`ch/${chIdx0 + 1}/48v`, buildNrpn(id, 0x69, on ? 1 : 0, 0x07), on ? '+48V ON' : '+48V OFF');
    },
    cmdChPhase(chIdx0, invert) {
      const id = chIdxToMidiId(chIdx0);
      return wrap(`ch/${chIdx0 + 1}/pol`, buildNrpn(id, 0x12, invert ? 1 : 0, 0x07), invert ? 'POL INV' : 'POL NORM');
    },
    cmdChHpfOn(chIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      return wrap(`ch/${chIdx0 + 1}/hpf/on`, buildNrpn(id, 0x14, on ? 1 : 0, 0x07), on ? 'HPF IN' : 'HPF OUT');
    },
    cmdChHpfFreq(chIdx0, hz) {
      const id = chIdxToMidiId(chIdx0);
      // Qu-24 gerçek HPF aralığı: 20 Hz – 2 kHz (18 dB/oct)
      const t = Math.log(clamp(hz, 20, 2000) / 20) / Math.log(2000 / 20);
      return wrap(`ch/${chIdx0 + 1}/hpf/f`, buildNrpn(id, 0x13, Math.round(t * 127), 0x07), `${Math.round(hz)} Hz`);
    },
    cmdChLrAssign(chIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      return wrap(`ch/${chIdx0 + 1}/lr`, buildNrpn(id, 0x18, on ? 1 : 0, 0x07), on ? 'LR ON' : 'LR OFF');
    },
    cmdChEqOn(chIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      return wrap(`ch/${chIdx0 + 1}/peq/on`, buildNrpn(id, 0x11, on ? 1 : 0, 0x07), on ? 'PEQ IN' : 'PEQ OUT');
    },
    cmdChEqBand(chIdx0, bandIdx0, prop, val, overrideId, labelPrefix) {
      const id = (typeof overrideId === 'number') ? overrideId : chIdxToMidiId(chIdx0);
      const b = clamp(bandIdx0 | 0, 0, 3);
      // Qu-24 Gerçek PEQ NRPN (v1.95 donanım raporu doğrulaması — 4'lü adım!):
      // LF(b=0): 0x01 Gain(0x40=0dB), 0x02 Freq, 0x03 Width, 0x04 Type(0x00=PEQ, 0x06=LS)
      // LM(b=1): 0x05 Gain, 0x06 Freq, 0x07 Width
      // HM(b=2): 0x09 Gain, 0x0A Freq, 0x0B Width
      // HF(b=3): 0x0D Gain, 0x0E Freq, 0x0F Width, 0x10 Type(0x00=PEQ, 0x07=HS)
      const base = 0x01 + b * 4;
      let paramId = base;
      let v = 64;
      if (prop === 'g') {
        paramId = base;
        v = clamp(Math.round(64 + (clamp(val, -15, 15) / 15) * 63), 0, 127);
      } else if (prop === 'f') {
        paramId = base + 1;
        v = clamp(Math.round((Math.log(clamp(val, 20, 20000) / 20) / Math.log(1000)) * 127), 0, 127);
      } else if (prop === 'q') {
        paramId = base + 2;
        v = clamp(Math.round((Math.log(clamp(val, 0.3, 10) / 0.3) / Math.log(10 / 0.3)) * 127), 0, 127);
      } else if (prop === 'type') {
        paramId = base + 3;
        const t = String(val || '').toUpperCase();
        const isShelf = t === 'LS' || t === 'HS' || t === 'LSHELF' || t === 'HSHELF' || t === 'SHELF';
        v = isShelf ? (b === 0 ? 0x06 : 0x07) : 0x00;
      } else {
        paramId = base;
        v = clamp(Math.round(64 + (clamp(val, -15, 15) / 15) * 63), 0, 127);
      }
      const pfx = labelPrefix || `ch/${chIdx0 + 1}`;
      return wrap(`${pfx}/peq/${b + 1}/${prop}`, buildNrpn(id, paramId, v, 0x07), `${prop}=${val}`);
    },
    cmdChGate(chIdx0, prop, val) {
      const id = chIdxToMidiId(chIdx0);
      // Qu-24 v1.95 Gerçek Gate NRPN sırası: 0x41=Att, 0x42=Rel, 0x43=Hold, 0x44=Thr, 0x45=Depth, 0x46=IN/OUT
      const map = { atk: 0x41, rel: 0x42, hold: 0x43, thr: 0x44, range: 0x45, on: 0x46 };
      const pid = map[prop] || 0x44;
      let v = 0;
      if (prop === 'on') v = val ? 1 : 0;
      else if (prop === 'thr') v = clamp(Math.round(((val + 72) / 90) * 127), 0, 127);
      else if (prop === 'range') v = clamp(Math.round((val / 60) * 127), 0, 127);
      else v = clamp(Math.round((val / 1000) * 127), 0, 127);
      return wrap(`ch/${chIdx0 + 1}/gate/${prop}`, buildNrpn(id, pid, v, 0x07), `${prop}=${val}`);
    },
    cmdChComp(chIdx0, prop, val, overrideId) {
      const id = (typeof overrideId === 'number') ? overrideId : chIdxToMidiId(chIdx0);
      // Qu-24 v1.95 Gerçek Comp NRPN sırası: 0x61=Type, 0x62=Att, 0x63=Rel, 0x64=Knee, 0x65=Ratio, 0x66=Thr, 0x67=Makeup, 0x68=IN/OUT
      const map = { type: 0x61, atk: 0x62, rel: 0x63, knee: 0x64, rat: 0x65, thr: 0x66, makeup: 0x67, on: 0x68 };
      const pid = map[prop] || 0x66;
      const typeMap = { PEAK: 0, RMS: 1, OPTO: 2, PUNCH: 3 };
      let v = 0;
      if (prop === 'on') v = val ? 1 : 0;
      else if (prop === 'knee') v = val ? 1 : 0;
      else if (prop === 'type') v = typeMap[String(val || 'PEAK').toUpperCase()] ?? 0;
      else if (prop === 'thr') v = clamp(Math.round(((val + 46) / 64) * 127), 0, 127);
      else if (prop === 'rat') v = clamp(Math.round(((val - 1) / 19) * 127), 0, 127);
      else if (prop === 'makeup') v = clamp(Math.round((val / 18) * 127), 0, 127);
      else v = clamp(Math.round((val / 500) * 127), 0, 127);
      return wrap(`ch/${chIdx0 + 1}/comp/${prop}`, buildNrpn(id, pid, v, 0x07), `${prop}=${val}`);
    },
    cmdChBusSend(chIdx0, busIdx0, db) {
      const id = chIdxToMidiId(chIdx0);
      const destVx = busIdxToSendVx(busIdx0);
      const stId = chIdxToNativeId(chIdx0);
      const fallback = buildNrpn(id, 0x20, dbToQu7(db), destVx);
      // MIX 1-10 (0..6): 16-bit Native 51326 hassasiyeti + MIDI yedeği
      if (busIdx0 >= 0 && busIdx0 < 7) {
        return wrap(
          `ch/${chIdx0 + 1}/mix/${busIdx0 + 1}`,
          buildQuF7(0x03, 0x04, 0x0A, 0x0C, stId, busIdx0, dbToQu16(db)),
          `${QU_BUS_NAMES[busIdx0] || 'MIX'} ${db <= -95 ? '-inf' : db.toFixed(1)} dB`,
          { native51326: true, fallbackBytes: fallback }
        );
      }
      return wrap(`ch/${chIdx0 + 1}/mix/${busIdx0 + 1}`, fallback, `${QU_BUS_NAMES[busIdx0] || 'MIX'} ${db <= -95 ? '-inf' : db.toFixed(1)} dB`);
    },
    cmdChBusSendOn(chIdx0, busIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      const destVx = busIdxToSendVx(busIdx0);
      return wrap(`ch/${chIdx0 + 1}/mix/${busIdx0 + 1}/on`, buildNrpn(id, 0x55, on ? 1 : 0, destVx), on ? 'ON' : 'OFF');
    },
    cmdChFxSend(chIdx0, fxIdx0, db) {
      const id = chIdxToMidiId(chIdx0);
      const fxI = clamp(fxIdx0 | 0, 0, 3);
      const destVx = QU_SEND_FX_VX_BASE + fxI;
      const stId = chIdxToNativeId(chIdx0);
      const fallback = buildNrpn(id, 0x20, dbToQu7(db), destVx);
      return wrap(
        `ch/${chIdx0 + 1}/fx/${fxI + 1}`,
        buildQuF7(0x03, 0x04, 0x0A, 0x0C, stId, 16 + fxI, dbToQu16(db)),
        `FX${fxI + 1} ${db <= -95 ? '-inf' : db.toFixed(1)} dB`,
        { native51326: true, fallbackBytes: fallback }
      );
    },
    cmdChName(chIdx0, name) {
      const id = chIdxToMidiId(chIdx0);
      const clean = String(name || '').slice(0, 6);
      const ascii = Array.from(clean).map(ch => ch.charCodeAt(0) & 0x7F);
      return wrap(`ch/${chIdx0 + 1}/name`, buildSysex([0x02, id, ...ascii, 0x00]), clean);
    },
    cmdChInputSource(chIdx0, srcMode) {
      // Gerçek Qu-24 Native 51326 Input Source: f7 35 06 06 (USB) + f7 35 06 07 (Local=0 / dSNAKE=1)
      const stId = chIdxToNativeId(chIdx0);
      const isUsb = srcMode === 'usb' || srcMode === 2;
      const isDsnake = srcMode === 'dsnake' || srcMode === 1;
      const lbl = isUsb ? 'USB' : (isDsnake ? 'dSNAKE' : 'LOCAL');
      return [
        wrap(`ch/${chIdx0 + 1}/src/usb`, buildQuF7(0x35, 0x06, 0x06, 0x04, stId, 0x00, isUsb ? 1 : 0), `SRC ${lbl}`, { native51326: true }),
        wrap(`ch/${chIdx0 + 1}/src/dsnake`, buildQuF7(0x35, 0x06, 0x07, 0x04, stId, 0x00, isDsnake ? 1 : 0), isDsnake ? 'dSNAKE' : 'LOCAL', { native51326: true })
      ];
    },
    cmdQuGlobalUsbSource(mode) {
      // Gerçek Qu-24 Native 51326 Global USB Source: f7 35 06 17 00 <0=Qu-Drive | 1=USB-B> 00 00 00
      const isUsbB = mode === 'usbb' || mode === 1;
      return wrap('qu/global-usb', buildQuF7(0x35, 0x06, 0x17, 0x00, isUsbB ? 1 : 0, 0x00, 0), isUsbB ? 'USB-B PC' : 'Qu-Drive', { native51326: true });
    },
    cmdQuDsnakeInPatch(chIdx0, socket1to24) {
      // Gerçek Qu-24 Native 51326 dSNAKE IN Patch: f7 48 06 18 04 <chNativeId> 07 <socket0..23> 00
      const stId = chIdxToNativeId(chIdx0);
      const sock0 = clamp((socket1to24 | 0) - 1, 0, 23);
      return wrap(
        `qu/dsnake/in/${chIdx0 + 1}`,
        buildQuF7(0x48, 0x06, 0x18, 0x04, stId, 0x07, sock0),
        `CH${chIdx0 + 1} <- dSNAKE IN ${sock0 + 1}`,
        { native51326: true }
      );
    },
    cmdQuDsnakeOutPatch(outIdx0, optName) {
      // Gerçek Qu-24 Native 51326 dSNAKE OUT Patch (1–12): f7 41 15 24 00 <out0..11> <srcId> 00 00
      const outI = clamp(outIdx0 | 0, 0, 11);
      const map = {
        'MIX 1': 0x00, 'MIX 2': 0x01, 'MIX 3': 0x02, 'MIX 4': 0x03,
        'MIX 5-6 L': 0x04, 'MIX 5-6 R': 0x05, 'MIX 7-8 L': 0x06, 'MIX 7-8 R': 0x07,
        'MIX 9-10 L': 0x08, 'MIX 9-10 R': 0x09,
        'GRP 1-2 L': 0x0A, 'GRP 1-2 R': 0x0B, 'GRP 3-4 L': 0x0C, 'GRP 3-4 R': 0x0D,
        'MTX 1-2 L': 0x10, 'MTX 1-2 R': 0x11, 'MTX 3-4 L': 0x12, 'MTX 3-4 R': 0x13,
        'MAIN L': 0x16, 'MAIN R': 0x17
      };
      const srcId = map[String(optName || '').toUpperCase()] ?? 0x16;
      return wrap(
        `qu/dsnake/out/${outI + 1}`,
        new Uint8Array([0xF7, 0x41, 0x15, 0x24, 0x00, outI, srcId, 0x00, 0x00]),
        `dSNAKE OUT ${outI + 1} <- ${optName}`,
        { native51326: true }
      );
    },

    /* ---- Çıkışlar: Main LR, Mix 1-10, Grp 1-4, Matrix 1-4, FX (16-bit Native 51326 + MIDI Yedeği) ---- */
    cmdLrFader(db) {
      return wrap(
        'lr/fader',
        buildQuF7(0x03, 0x04, 0x07, 0x04, QU_NATIVE_LR_ID, 0x07, dbToQu16(db)),
        `${db <= -95 ? '-inf' : db.toFixed(1)} dB`,
        { native51326: true, fallbackBytes: buildNrpn(QU_CH.lr, 0x17, dbToQu7(db), 0x07) }
      );
    },
    cmdLrMute(muted) {
      return wrap('lr/mute', buildMute(QU_CH.lr, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },
    cmdBusFader(busIdx0, db) {
      const id = busIdxToMidiId(busIdx0);
      const stId = outToNativeId('bus', busIdx0);
      return wrap(
        `mix/${busIdx0 + 1}/fader`,
        buildQuF7(0x03, 0x04, 0x07, 0x04, stId, 0x07, dbToQu16(db)),
        `${QU_BUS_NAMES[busIdx0]} ${db <= -95 ? '-inf' : db.toFixed(1)} dB`,
        { native51326: true, fallbackBytes: buildNrpn(id, 0x17, dbToQu7(db), 0x07) }
      );
    },
    cmdBusMute(busIdx0, muted) {
      const id = busIdxToMidiId(busIdx0);
      return wrap(`mix/${busIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },
    cmdFxSendFader(fxIdx0, db) {
      const fxI = clamp(fxIdx0 | 0, 0, 3);
      const id = QU_CH.fxSndBase + fxI;
      return wrap(
        `fxsend/${fxI + 1}/fader`,
        buildQuF7(0x03, 0x04, 0x07, 0x04, 0x37 + fxI, 0x07, dbToQu16(db)),
        `${db <= -95 ? '-inf' : db.toFixed(1)} dB`,
        { native51326: true, fallbackBytes: buildNrpn(id, 0x17, dbToQu7(db), 0x07) }
      );
    },
    cmdFxSendMute(fxIdx0, muted) {
      const id = QU_CH.fxSndBase + clamp(fxIdx0 | 0, 0, 3);
      return wrap(`fxsend/${fxIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },
    cmdFxRetFader(fxIdx0, db) {
      const fxI = clamp(fxIdx0 | 0, 0, 3);
      const id = QU_CH.fxRetBase + fxI;
      return wrap(
        `fxret/${fxI + 1}/fader`,
        buildQuF7(0x03, 0x04, 0x07, 0x04, 0x23 + fxI, 0x07, dbToQu16(db)),
        `${db <= -95 ? '-inf' : db.toFixed(1)} dB`,
        { native51326: true, fallbackBytes: buildNrpn(id, 0x17, dbToQu7(db), 0x07) }
      );
    },
    cmdFxRetMute(fxIdx0, muted) {
      const id = QU_CH.fxRetBase + clamp(fxIdx0 | 0, 0, 3);
      return wrap(`fxret/${fxIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },

    /* ---- 4 DCA & 4 Mute Group ---- */
    cmdDcaFader(dcaIdx0, db) {
      const d = clamp(dcaIdx0 | 0, 0, 3);
      const id = QU_CH.dcaBase + d;
      return wrap(
        `dca/${d + 1}/fader`,
        buildQuF7(0x03, 0x04, 0x18, 0x04, 0xCD + d, 0x00, dbToQu16(db)),
        `DCA${d + 1} ${db <= -95 ? '-inf' : db.toFixed(1)} dB`,
        { native51326: true, fallbackBytes: buildNrpn(id, 0x17, dbToQu7(db), 0x07) }
      );
    },
    cmdDcaMute(dcaIdx0, muted) {
      const id = QU_CH.dcaBase + clamp(dcaIdx0 | 0, 0, 3);
      return wrap(`dca/${dcaIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },
    cmdChDcaAssign(chIdx0, dcaIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      const d = clamp(dcaIdx0 | 0, 0, 3);
      // Gerçek Qu-24 v1.95 NRPN formatı: p=0x40, val=dcaIdx(0..3), aux=on(0|1)
      return wrap(`ch/${chIdx0 + 1}/dca/${d + 1}`, buildNrpn(id, 0x40, d, on ? 1 : 0), on ? 'ASSIGN' : 'OFF');
    },
    cmdMgMute(mgIdx0, muted) {
      const id = QU_CH.mgBase + clamp(mgIdx0 | 0, 0, 3);
      return wrap(`mg/${mgIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MG ON' : 'MG OFF');
    },
    cmdChMgAssign(chIdx0, mgIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      const m = clamp(mgIdx0 | 0, 0, 3);
      // Gerçek Qu-24 v1.95 NRPN formatı: p=0x5C, val=mgIdx(0..3), aux=on(0|1)
      return wrap(`ch/${chIdx0 + 1}/mg/${m + 1}`, buildNrpn(id, 0x5C, m, on ? 1 : 0), on ? 'ASSIGN' : 'OFF');
    },

    /* ---- Qu-24 100 Sahne Recall & Store (Gerçek Native 51326: f7 0f 0f 0d / 0e) ---- */
    cmdSnapshotLoad(idx1) {
      const s = clamp((idx1 | 0) - 1, 0, 99);
      return wrap(`scene/recall/${s + 1}`, buildQuF7(0x0F, 0x0F, 0x0D, 0x00, 0x00, 0x00, s), `SCENE ${s + 1}`, { native51326: true });
    },
    cmdSnapshotSave(slot1, name) {
      const s = clamp((slot1 | 0) - 1, 0, 99);
      return wrap(`scene/save/${s + 1}`, buildQuF7(0x0F, 0x0F, 0x0E, 0x00, 0x00, 0x00, s), `SAVE SCENE ${s + 1}${name ? ' ' + String(name).slice(0, 16) : ''}`, { native51326: true });
    },
    cmdSolo(kind, idx0, on) {
      const stId = outToNativeId(kind, idx0);
      return wrap(`pafl/${kind}/${(idx0 | 0) + 1}`, buildQuF7(0x03, 0x04, 0x08, 0x04, stId, 0x00, on ? 1 : 0), on ? 'PAFL ON' : 'PAFL OFF', { native51326: true });
    },
    cmdClearSolo() {
      return wrap('pafl/clear', buildQuF7(0x03, 0x04, 0x08, 0x00, 0xFF, 0x00, 0), 'PAFL CLEAR', { native51326: true });
    },

    /* ---- Qu-24 Gerçek Çıkış 28-Bant GEQ (Native 51326: f7 0d 0e 07 IN/OUT · f7 0d 0e 06 Bant 0..27) ---- */
    cmdOutGeqOn(kind, idx0, on) {
      const stId = outToNativeId(kind, idx0);
      const lbl = kind === 'main' ? 'lr' : `mix/${idx0 + 1}`;
      return wrap(`${lbl}/geq28/on`, buildQuF7(0x0D, 0x0E, 0x07, 0x04, stId, 0x00, on ? 1 : 0), on ? 'GEQ28 IN' : 'GEQ28 OUT', { native51326: true });
    },
    cmdOutGeqBand(kind, idx0, bandIdx0, db) {
      const stId = outToNativeId(kind, idx0);
      const b = clamp(bandIdx0 | 0, 0, 27);
      const lbl = kind === 'main' ? 'lr' : `mix/${idx0 + 1}`;
      return wrap(`${lbl}/geq28/b${b + 1}`, buildQuF7(0x0D, 0x0E, 0x06, 0x04, stId, b, geqDbToQu16(db)), `B${b + 1} ${db > 0 ? '+' : ''}${db.toFixed(1)} dB`, { native51326: true });
    },

    /* ---- Qu-24 AFS Feedback Avcısı -> Gerçek 28-Bant Çıkış GEQ'ya Notch Yazımı ---- */
    cmdLrEq(on, filters, kind = 'main', idx0 = 0) {
      const cmds = [this.cmdOutGeqOn(kind, idx0, !!on)];
      if (Array.isArray(filters)) {
        const usedBands = Object.create(null);
        filters.forEach(flt => {
          if (!flt || !flt.hz) return;
          const b = clamp(Math.round(Math.log2(clamp(flt.hz, 31.5, 16000) / 31.5) * 3), 0, 27);
          const db = flt.active ? clamp(flt.gain || -6, -12, 0) : 0;
          if (usedBands[b] === undefined || db < usedBands[b]) usedBands[b] = db;
        });
        Object.keys(usedBands).forEach(bk => {
          cmds.push(this.cmdOutGeqBand(kind, idx0, +bk, usedBands[bk]));
        });
      }
      return cmds;
    },

    /* ---- Qu-24 Gerçek FX 1-4 Tip, Parametre & Mix/Insert Yönlendirme ---- */
    cmdFxType(slotIdx0, typeId) {
      const slot = clamp(slotIdx0 | 0, 0, 3);
      const tid = clamp(typeId | 0, 0, QU24_FX_CATALOG.length - 1);
      const catItem = QU24_FX_CATALOG.find(it => it.id === tid) || QU24_FX_CATALOG[tid] || null;
      const midiCode = getQuFxMidiTypeCode(catItem);
      const fxMidiId = QU_CH.fxSndBase + slot; // 0x00..0x03
      // Gerçek Qu-24 v1.95 MIDI NRPN p=0x47 (port 51325) ile FX motor/tip değiştirme
      return wrap(
        `fx/${slot + 1}/type`,
        buildNrpn(fxMidiId, 0x47, midiCode, 0x00),
        `FX${slot + 1} ${catItem ? (catItem.preset || catItem.name) : ('TYPE ' + tid)} (0x${midiCode.toString(16)})`
      );
    },
    cmdFxParam(slotIdx0, parIdx, norm) {
      const slot = clamp(slotIdx0 | 0, 0, 3);
      const fxSlot = NG.S && Array.isArray(NG.S.fxRack) ? NG.S.fxRack[slot] : null;
      const engKey = getQuFxEngineKey(fxSlot);
      const uiMap = QU_FX_UI_TO_PARAM[engKey] || QU_FX_UI_TO_PARAM.smr;
      // parIdx >= 100 ise Expert panelden gelen doğrudan Qu-24 paramId (0..23)
      const pId = parIdx >= 100
        ? clamp((parIdx | 0) - 100, 0, 23)
        : (uiMap[parIdx] !== undefined ? uiMap[parIdx] : clamp((parIdx | 0) > 0 ? (parIdx | 0) - 1 : 0, 0, 23));
      const ranges = QU_FX_PARAM_RANGES[engKey] || QU_FX_PARAM_RANGES.smr;
      const rng = ranges[pId] || [0x8000, 0x8140];
      const t = clamp(Number(norm) || 0, 0, 1);
      const raw = clamp(Math.round(rng[0] + t * (rng[1] - rng[0])), 0, 0xFFFF);
      if (fxSlot) applyQuFxParamToUi(fxSlot, pId, raw);
      const raw14 = clamp(Math.round(t * 16383), 0, 16383);
      // Gerçek Qu-24 v1.95 canlı doğrulama: p=0x48 MSB (kaba), p=0x49 LSB (ince)
      const msbPkt = buildNrpn(QU_CH.fxSndBase + slot, 0x48, (raw14 >> 7) & 0x7F, pId);
      const lsbPkt = buildNrpn(QU_CH.fxSndBase + slot, 0x49, raw14 & 0x7F, pId);
      const midiFallback = new Uint8Array(msbPkt.length + lsbPkt.length);
      midiFallback.set(msbPkt, 0);
      midiFallback.set(lsbPkt, msbPkt.length);
      return wrap(
        `fx/${slot + 1}/par/${pId}`,
        buildQuF7(0x5B, 0x1A, 0x06, 0x00, slot, pId, raw),
        `FX${slot + 1} ${engKey.toUpperCase()} P${pId}=0x${raw.toString(16)}`,
        { native51326: true, alsoMidiBytes: midiFallback, fallbackBytes: midiFallback }
      );
    },
    cmdFxInsertMode(slotIdx0, isIns, targetId) {
      const slot = clamp(slotIdx0 | 0, 0, 3);
      // mode: 1 = Mix->Return (SEND), 2 = Insert
      const mode = isIns ? 0x02 : 0x01;
      const dest = typeof targetId === 'number' ? (targetId & 0xFF) : (isIns ? QU_NATIVE_LR_ID : slot);
      return wrap(`fx/${slot + 1}/route`, buildQuF7(0x20, 0x1A, 0x08, 0x00, slot, mode, dest), isIns ? 'INSERT' : 'MIX->RET', { native51326: true });
    },
    cmdChannelInsert(kind, idx0, on, slotIdx0, sideIdx0) {
      if (slotIdx0 === undefined || slotIdx0 === null || slotIdx0 < 0) return null;
      return this.cmdFxInsertMode(slotIdx0, !!on, outToNativeId(kind, idx0));
    },

    /* ---- Qu-24 Dahili Signal Generator (Native 51326: f7 17 15 14/15/16/17/18) ---- */
    cmdOscillator(params) {
      if (!params) return [];
      const out = [];
      if (typeof params.wave === 'string') {
        const w = params.wave.toUpperCase();
        const typeCode = w.includes('PINK') ? 2 : (w.includes('WHITE') ? 1 : 0); // 0=Sine, 1=White, 2=Pink
        out.push(wrap('siggen/type', new Uint8Array([0xF7, 0x17, 0x15, 0x14, 0x00, typeCode, 0x00, 0x00, 0x00]), `SIGGEN ${w}`, { native51326: true }));
      }
      if (typeof params.freqHz === 'number') {
        const hz = clamp(params.freqHz, 20, 20000);
        // Gerçek Qu-24 v1.95 doğrulaması: 20 Hz = 0x29CB (10699), 20 kHz = 0xDCDE (56542) logaritmik
        const norm = Math.log(hz / 20) / Math.log(1000);
        const raw = clamp(Math.round(0x29CB + norm * (0xDCDE - 0x29CB)), 0x29CB, 0xDCDE);
        out.push(wrap('siggen/freq', buildQuF7(0x17, 0x15, 0x15, 0x00, 0x00, 0x00, raw), `${Math.round(hz)} Hz`, { native51326: true }));
      }
      if (typeof params.levelDbfs === 'number') {
        const lvl = clamp(params.levelDbfs, -60, 0);
        const raw = lvl <= -59.5 ? 0x0000 : dbToQu16(lvl);
        out.push(wrap('siggen/level', buildQuF7(0x17, 0x15, 0x16, 0x00, 0x00, 0x00, raw), `${lvl.toFixed(1)} dB`, { native51326: true }));
      }
      if (typeof params.target === 'string') {
        const tgt = params.target.toUpperCase();
        let destVx = 0x07; // MAIN LR
        const mBus = tgt.match(/(?:BUS|MIX)\s*(\d+)/);
        if (mBus) destVx = busIdxToSendVx(clamp(+mBus[1] - 1, 0, QU_SEND_BUS_VX.length - 1));
        out.push(wrap('siggen/route', new Uint8Array([0xF7, 0x17, 0x15, 0x17, 0x00, 0x00, destVx, 0x01, 0x00]), `SIGGEN -> ${tgt}`, { native51326: true }));
      }
      if (typeof params.on === 'boolean') {
        out.push(wrap('siggen/on', new Uint8Array([0xF7, 0x17, 0x15, 0x18, 0x00, params.on ? 0x01 : 0x00, 0x00, 0x00, 0x00]), params.on ? 'SIGGEN ON' : 'SIGGEN OFF', { native51326: true }));
      }
      return out;
    },

    /* ---- Qu-Drive 18-Kanallı Multitrack / Stereo Kayıt & Oynatma (MMC) ---- */
    cmdQuDrive(action, mode = 'multitrack') {
      const mmcMap = { stop: 0x01, play: 0x02, ff: 0x04, rew: 0x05, rec: 0x06, pause: 0x09 };
      const code = mmcMap[action] || 0x01;
      const bytes = new Uint8Array([0xF0, 0x7F, 0x7F, 0x06, code, 0xF7]);
      return wrap(`qudrive/${mode}/${action}`, bytes, `QU-DRIVE ${mode.toUpperCase()} ${action.toUpperCase()}`);
    },

    /* ---- Qu-24 Native TCP 51326 + UDP 49152/49153 (Canlı 31-Bant RTA, Metreler & 16-CH AMM) ---- */
    nativePort: 51326,

    resetNativeParser() {
      nativeRxBuf = new Uint8Array(0);
    },

    buildNativeHandshake(localUdpPort) {
      const p = clamp(localUdpPort | 0, 1024, 65535);
      return [
        // 1. Yerel UDP port bildirimi -> Qu-24 yanıtı: 7f 00 02 00 <quUdpPort_LE16>
        new Uint8Array([0x7F, 0x00, 0x02, 0x00, p & 0xFF, (p >> 8) & 0xFF]),
        // 2. Model / Firmware sorgusu (7f 01 0c 00 ...)
        hexToU8('7f0402000001'),
        // 3. Giriş & Mix metre abonelik maskesi (7f 23)
        hexToU8('7f04240013000000ffffffffffff9f0f0000000000000000000000000000000000e003c0ffffff7f'),
        // 4. 31-Bant RTA + Çıkış + 16-CH AMM metre abonelik maskesi (7f 24 + 7f 28)
        hexToU8('7f04240015000000fac1230604000028d1041c000000000000000000000000000000000000000000'),
        // 5. Canlı durum & 25.8KB tam miks bloğu (0x06) + canlı f7 bildirim aboneliği (0200!)
        hexToU8('7f0402000d00'),
        hexToU8('7f0402000200'),
        hexToU8('7f0402000f00'),
        hexToU8('7f0402000700'),
        // 6. 100 Sahne adı (0x16) + Fabrika Kanal (0x1b) + Fabrika FX (0x1a) + User Kanal Kütüphanesi (0x18)
        hexToU8('7f0402000600'),
        hexToU8('7f0404001b640000'),
        hexToU8('7f0404001a640000'),
        hexToU8('7f04040019640000')
      ];
    },

    buildNativeLibraryRequests() {
      return [
        hexToU8('7f0404001a640000'), // 0x1A: Fabrika FX Kütüphanesi
        hexToU8('7f0404001b640000'), // 0x1B: Fabrika Kanal Kütüphanesi
        hexToU8('7f04040019640000')  // 0x18: Kullanıcı Kanal Kütüphanesi
      ];
    },

    buildNativeUdpKeepAlive() {
      return new Uint8Array([0x7F, 0x25, 0x00, 0x00]);
    },

    // Gerçek Qu-24 16-CH AMM Komutları (TCP 51326 · 9-byte ikili çerçeveler)
    cmdAutomixEnable(grpOrOn, maybeOn) {
      const on = typeof maybeOn === 'boolean' ? maybeOn : !!grpOrOn;
      const bytes = new Uint8Array([0xF7, 0x4B, 0x4A, 0x06, 0x00, 0xFF, 0xFF, on ? 0x01 : 0x00, 0x00]);
      return wrap('amm/enable', bytes, on ? 'AMM ON' : 'AMM OFF', { native51326: true });
    },
    cmdAutomixGroup(chIdx0, grp) {
      const ch = clamp(chIdx0 | 0, 0, 15);
      const on = !!grp && grp !== 'OFF';
      const bytes = new Uint8Array([0xF7, 0x4B, 0x4A, 0x08, 0x00, ch, 0xFF, on ? 0x01 : 0x00, 0x00]);
      return wrap(`amm/ch/${ch + 1}/in`, bytes, on ? 'AMM IN' : 'AMM OUT', { native51326: true });
    },
    cmdAutomixWeight(chIdx0, priorityDb) {
      const ch = clamp(chIdx0 | 0, 0, 15);
      const db = clamp(Number(priorityDb) || 0, -15, 15);
      // Gerçek Qu-24 doğrulaması: 0.0 dB = 0x8000, +15.0 dB = 0x899F, -15.0 dB = 0x7661
      const raw = clamp(Math.round(0x8000 + db * 164.2), 0x7661, 0x899F);
      const bytes = new Uint8Array([0xF7, 0x4B, 0x4A, 0x0C, 0x00, ch, 0xFF, raw & 0xFF, (raw >> 8) & 0xFF]);
      return wrap(`amm/ch/${ch + 1}/prio`, bytes, `PRIO ${db > 0 ? '+' : ''}${db.toFixed(1)} dB`, { native51326: true });
    },

    parseNativeStateDump(blk, S, G) {
      // Gerçek Qu-24 25,888-byte canlı miks durumu (7f 06 20 65) çözücüsü
      if (!blk || blk.length < 11900 || !S || !G) return false;
      let changed = false;

      if (!S.qu24) S.qu24 = {};
      const scnName = readAscii(blk, 12, 32);
      if (scnName) { S.qu24.activeSceneName = scnName; changed = true; }

      // Section 1: 60 şerit × 192 byte (offset 48)
      const s1 = 48;
      const applyStrip = (stripIdx, targetObj, kind, uiIdx) => {
        const off = s1 + stripIdx * 192;
        if (off + 192 > blk.length) return;
        const nm = readAscii(blk, off + 156, 12);
        const fdrRaw = blk[off + 126] | (blk[off + 127] << 8);
        const fdrDb = qu16ToDb(fdrRaw);
        const gainRaw = blk[off + 128] | (blk[off + 129] << 8);
        const peqOn = !!blk[off + 26];
        const hpfRaw = blk[off + 118] | (blk[off + 119] << 8);
        const hpfOn = !!blk[off + 120];

        if (kind === 'ch' && targetObj) {
          if (nm) targetObj.name = nm;
          targetObj.db = fdrDb;
          if (gainRaw >= 0x7000 && gainRaw <= 0xC000) {
            targetObj.gain = clamp(+((gainRaw - 0x8000) / 256).toFixed(1), -15, 60);
          }
          targetObj.lc = hpfOn;
          if (hpfRaw >= 20 && hpfRaw <= 2000) targetObj.lcFreq = Math.round(hpfRaw);
          if (targetObj.eq) targetObj.eq.on = peqOn;
          changed = true;
        } else if (kind === 'bus') {
          if (targetObj && nm) targetObj.name = nm;
          if (Array.isArray(G.busDb)) G.busDb[uiIdx] = fdrDb;
          if (targetObj && targetObj.eq) targetObj.eq.on = peqOn;
          if (targetObj && NG.ensureGeq28) {
            const g28 = NG.ensureGeq28(targetObj);
            for (let b = 0; b < 28; b++) {
              g28.bands[b] = qu16ToGeqDb(blk[off + 54 + b * 2] | (blk[off + 55 + b * 2] << 8));
            }
          }
          changed = true;
        } else if (kind === 'main') {
          G.mdb = fdrDb;
          if (targetObj && targetObj.eq) targetObj.eq.on = peqOn;
          if (targetObj && NG.ensureGeq28) {
            const g28 = NG.ensureGeq28(targetObj);
            for (let b = 0; b < 28; b++) {
              g28.bands[b] = qu16ToGeqDb(blk[off + 54 + b * 2] | (blk[off + 55 + b * 2] << 8));
            }
          }
          changed = true;
        } else if (kind === 'fxret') {
          if (Array.isArray(G.fxDb)) G.fxDb[uiIdx] = fdrDb;
          changed = true;
        } else if (kind === 'fxsend') {
          if (Array.isArray(G.fxSendDb)) G.fxSendDb[uiIdx] = fdrDb;
          changed = true;
        }
      };

      // Mono CH 1..24 + ST 1..3
      if (Array.isArray(S.ch)) {
        for (let i = 0; i < Math.min(24, S.ch.length); i++) applyStrip(i, S.ch[i], 'ch', i);
        for (let s = 0; s < 3; s++) if (S.ch[24 + s]) applyStrip(0x20 + s, S.ch[24 + s], 'ch', 24 + s);
      }
      // MIX 1..10, GRP 1..4, MTX 1..4
      if (Array.isArray(S.buses)) {
        for (let b = 0; b < Math.min(QU_NATIVE_BUS_IDS.length, S.buses.length); b++) {
          applyStrip(QU_NATIVE_BUS_IDS[b], S.buses[b], 'bus', b);
        }
      }
      // Main LR (idx 46 = 0x2e)
      applyStrip(QU_NATIVE_LR_ID, S.mainLr, 'main', 0);
      // FX 1..4 Return (35..38) & Send (55..58)
      for (let f = 0; f < 4; f++) {
        applyStrip(0x23 + f, null, 'fxret', f);
        applyStrip(0x37 + f, null, 'fxsend', f);
      }

      // Section 2 (offset 11572, 4 × 74 byte): Yüklü FX 1..4 adları, motorları, 52B parametre bloğu & Send/Insert yönü
      const s2 = 11572;
      if (s2 + 4 * 74 <= blk.length) {
        if (!S.qu24) S.qu24 = {};
        S.qu24.hwFxSlots = [];
        if (!S.qu24.hwFxBlocks) S.qu24.hwFxBlocks = [];
        for (let f = 0; f < 4; f++) {
          const fOff = s2 + f * 74;
          const eng = blk[fOff];
          const sub = blk[fOff + 1];
          const fxName = readAscii(blk, fOff + 2, 20);
          const paramsU16 = [];
          for (let pOff = 22; pOff + 1 < 74; pOff += 2) {
            paramsU16.push(blk[fOff + pOff] | (blk[fOff + pOff + 1] << 8));
          }
          const rawHex = toHex(blk.subarray(fOff, fOff + 74));
          const modeByte = blk[fOff + 70];
          const destByte = blk[fOff + 71];
          S.qu24.hwFxSlots.push({
            slot: f + 1,
            engine: eng,
            subtype: sub,
            name: fxName,
            paramsU16,
            rawHex
          });
          S.qu24.hwFxBlocks[f] = {
            slot: f + 1,
            name: fxName,
            engine: eng,
            sub,
            mode: modeByte,
            dest: destByte,
            rawHex,
            bytes74: Array.from(blk.subarray(fOff, fOff + 74))
          };
          if (Array.isArray(S.fxRack) && fxName && S.fxRack[f]) {
            syncQuFxSlotMeta(S.fxRack[f], fxName, eng, sub, modeByte);
            for (let pi = 0; pi < Math.min(24, paramsU16.length); pi++) {
              applyQuFxParamToUi(S.fxRack[f], pi, paramsU16[pi]);
            }
            changed = true;
          }
        }
      }

      // Section 3 (offset 11872, 60 × 160 byte): CH -> MIX 1-10 & FX 1-4 Sends matrisi
      const s3 = 11872;
      if (s3 + 35 * 160 <= blk.length && Array.isArray(S.ch)) {
        for (let i = 0; i < Math.min(27, S.ch.length); i++) {
          const ch = S.ch[i];
          if (!ch || !ch.sends) continue;
          const stIdx = chIdxToNativeId(i);
          const rOff = s3 + stIdx * 160;
          if (Array.isArray(ch.sends.bus)) {
            for (let b = 0; b < Math.min(7, ch.sends.bus.length); b++) {
              const lvl = blk[rOff + b * 8] | (blk[rOff + b * 8 + 1] << 8);
              const pre = !!blk[rOff + b * 8 + 4];
              const on = !!blk[rOff + b * 8 + 5];
              ch.sends.bus[b].db = qu16ToDb(lvl);
              ch.sends.bus[b].pre = pre;
              ch.sends.bus[b].on = on;
            }
          }
          if (Array.isArray(ch.sends.fx)) {
            for (let f = 0; f < Math.min(4, ch.sends.fx.length); f++) {
              const slot = 16 + f;
              const lvl = blk[rOff + slot * 8] | (blk[rOff + slot * 8 + 1] << 8);
              const pre = !!blk[rOff + slot * 8 + 4];
              const on = !!blk[rOff + slot * 8 + 5];
              ch.sends.fx[f].db = qu16ToDb(lvl);
              ch.sends.fx[f].pre = pre;
              ch.sends.fx[f].on = on;
            }
          }
        }
      }

      return changed;
    },

    parseNativeTcp(u8, S, G) {
      const out = { changed: false, handled: false, quUdpPort: 0, firmware: '', events: [], frames: [], gotDump06: false };
      if (!u8 || !u8.length) return out;
      const hex2 = n => (n & 0xFF).toString(16).padStart(2, '0');
      const rawStore = (NG._qu24RawDumps = NG._qu24RawDumps || {});

      // Gelen parçayı mevcut tamponla birleştir (64KB güvenlik tavanı)
      const merged = new Uint8Array(nativeRxBuf.length + u8.length);
      merged.set(nativeRxBuf, 0);
      merged.set(u8, nativeRxBuf.length);
      let buf = merged.length > 65536 ? merged.subarray(merged.length - 65536) : merged;

      let pos = 0;
      while (pos < buf.length) {
        const b0 = buf[pos];

        // A) Sistem / Yanıt Çerçevesi: 7F <cmd> <len_lo> <len_hi> <payload[len]>
        if (b0 === 0x7F) {
          if (pos + 4 > buf.length) { out.handled = true; break; }
          const cmd = buf[pos + 1];
          const plen = buf[pos + 2] | (buf[pos + 3] << 8);
          if (plen > 40000) { pos++; continue; }
          if (pos + 4 + plen > buf.length) { out.handled = true; break; }

          const pStart = pos + 4;
          let frameHandled = false;
          let frameSummary = '';
          if (cmd === 0x00 && plen >= 2) {
            out.quUdpPort = buf[pStart] | (buf[pStart + 1] << 8);
            out.handled = true;
            out.events.push(`UDP_PORT=${out.quUdpPort}`);
            frameHandled = true;
            frameSummary = `UDP_PORT=${out.quUdpPort}`;
          } else if (cmd === 0x01 && plen >= 4) {
            const minor = buf[pStart + 2];
            const major = buf[pStart + 3];
            out.handled = true;
            if (major > 0 && major < 10) {
              out.firmware = `v${major}.${String(minor).padStart(2, '0')}`;
              out.events.push(`FW=${out.firmware}`);
              frameHandled = true;
              frameSummary = `FW=${out.firmware}`;
            }
          } else if (cmd === 0x06 && plen >= 12000 && S && G) {
            // 25.8 KB Tam Miks Durumu (açılış & Scene Recall sonrası anında tam senkron!)
            const blk = buf.subarray(pStart, pStart + plen);
            rawStore.dump06 = {
              ts: new Date().toISOString(),
              len: plen,
              b64: NG.oscBase64 ? NG.oscBase64.encode(blk) : ''
            };
            out.handled = true;
            out.gotDump06 = true;
            if (this.parseNativeStateDump(blk, S, G)) {
              out.changed = true;
              frameHandled = true;
              frameSummary = `SYNC_06="${(S.qu24 && S.qu24.activeSceneName) || 'OK'}" (${plen}B)`;
              out.events.push(`SYNC_06="${(S.qu24 && S.qu24.activeSceneName) || 'OK'}"`);
            }
          } else if (cmd === 0x07 && plen >= 24 && S) {
            // Canlı Library / FX Recall sonrası güncelleme (0x06=FX 76B, 0x05=CH 194B)
            out.handled = true;
            const subKind = buf[pStart];
            const payload = buf.subarray(pStart, pStart + plen);
            rawStore[`dump07_${hex2(subKind)}`] = {
              ts: new Date().toISOString(),
              len: plen,
              hex: toHex(payload),
              b64: NG.oscBase64 ? NG.oscBase64.encode(payload) : ''
            };
            if (subKind === 0x06 && plen >= 74 && Array.isArray(S.fxRack)) {
              const slotIdx = buf[pStart + 1] < 4 ? buf[pStart + 1] : 0;
              const blkStart = plen >= 76 ? pStart + 2 : pStart;
              const blk74 = buf.subarray(blkStart, blkStart + 74);
              const eng = blk74[0];
              const sub = blk74[1];
              const fxName = readAscii(blk74, 2, 20);
              const paramsU16 = [];
              for (let pOff = 22; pOff + 1 < 74; pOff += 2) {
                paramsU16.push(blk74[pOff] | (blk74[pOff + 1] << 8));
              }
              const rawHex74 = toHex(blk74);
              if (!S.qu24) S.qu24 = {};
              if (!Array.isArray(S.qu24.hwFxSlots)) S.qu24.hwFxSlots = [];
              if (!Array.isArray(S.qu24.hwFxBlocks)) S.qu24.hwFxBlocks = [];
              S.qu24.hwFxSlots[slotIdx] = {
                slot: slotIdx + 1,
                engine: eng,
                subtype: sub,
                name: fxName,
                paramsU16,
                rawHex: rawHex74
              };
              S.qu24.hwFxBlocks[slotIdx] = {
                slot: slotIdx + 1,
                name: fxName,
                engine: eng,
                sub,
                mode: blk74[70],
                dest: blk74[71],
                rawHex: rawHex74,
                bytes74: Array.from(blk74)
              };
              if (fxName && S.fxRack[slotIdx]) {
                syncQuFxSlotMeta(S.fxRack[slotIdx], fxName, eng, sub, blk74[70]);
                for (let pi = 0; pi < Math.min(24, paramsU16.length); pi++) {
                  applyQuFxParamToUi(S.fxRack[slotIdx], pi, paramsU16[pi]);
                }
                out.changed = true;
                frameHandled = true;
                frameSummary = `FX${slotIdx + 1}_LOAD="${fxName}" (eng=${eng}, sub=${sub})`;
                out.events.push(frameSummary);
              }
            }
          } else if (cmd === 0x16 && plen >= 42 && S) {
            // 100 Qu-24 Sahne Adı: 2 byte başlık + 40 byte'lık kayıtlar -> S.hwSnapState.names[0..99]
            out.handled = true;
            if (!S.hwSnapState) S.hwSnapState = { index: 1, names: Array.from({ length: 100 }, () => '') };
            if (!Array.isArray(S.hwSnapState.names)) S.hwSnapState.names = Array.from({ length: 100 }, () => '');
            while (S.hwSnapState.names.length < 100) S.hwSnapState.names.push('');
            let off = pStart + 2;
            const end = pStart + plen;
            let loaded = 0;
            while (off + 40 <= end) {
              const idx = buf[off] | (buf[off + 1] << 8);
              const active = buf[off + 2] | (buf[off + 3] << 8);
              if (idx >= 0 && idx < 100) {
                const nm = active ? readAscii(buf, off + 8, 32) : '';
                if (nm) { S.hwSnapState.names[idx] = nm; loaded++; }
              }
              off += 40;
            }
            const payload16 = buf.subarray(pStart, pStart + plen);
            rawStore.scenes16 = {
              ts: new Date().toISOString(),
              len: plen,
              loaded,
              b64: NG.oscBase64 ? NG.oscBase64.encode(payload16) : '',
              hexHead: toHex(payload16.subarray(0, Math.min(plen, 128)))
            };
            if (loaded > 0) {
              out.changed = true;
              frameHandled = true;
              frameSummary = `SCENES=${loaded}`;
              out.events.push(frameSummary);
            }
          } else if (cmd === 0x1A && plen >= 24 && S) {
            // Qu-24 Fabrika FX Kütüphanesi (2 byte başlık + 22 byte'lık kayıtlar)
            out.handled = true;
            const list = [];
            for (let off = pStart + 2; off + 22 <= pStart + plen; off += 22) {
              const idx = buf[off] | (buf[off + 1] << 8);
              const eng = buf[off + 2];
              const name = readAscii(buf, off + 3, 19);
              if (name) list.push({ idx, eng, name });
            }
            const payload1A = buf.subarray(pStart, pStart + plen);
            rawStore.fxLib1A = {
              ts: new Date().toISOString(),
              len: plen,
              count: list.length,
              b64: NG.oscBase64 ? NG.oscBase64.encode(payload1A) : '',
              hex: toHex(payload1A)
            };
            if (list.length) {
              if (!S.qu24) S.qu24 = {};
              S.qu24.hwFxLib = list;
              out.changed = true;
              frameHandled = true;
              frameSummary = `FX_LIB=${list.length}`;
              out.events.push(frameSummary);
            }
          } else if ((cmd === 0x18 || cmd === 0x1B) && plen >= 22 && S) {
            // Qu-24 User (0x18) veya Factory (0x1B) Kanal Kütüphanesi (2 byte başlık + 20 byte kayıtlar)
            out.handled = true;
            const list = [];
            for (let off = pStart + 2; off + 20 <= pStart + plen; off += 20) {
              const idx = buf[off] | (buf[off + 1] << 8);
              const cat = buf[off + 2];
              const name = readAscii(buf, off + 3, 17);
              if (name) list.push({ idx, cat, name });
            }
            const payloadLib = buf.subarray(pStart, pStart + plen);
            rawStore[cmd === 0x18 ? 'userLib18' : 'factLib1B'] = {
              ts: new Date().toISOString(),
              len: plen,
              count: list.length,
              b64: NG.oscBase64 ? NG.oscBase64.encode(payloadLib) : '',
              hex: toHex(payloadLib)
            };
            if (list.length) {
              if (!S.qu24) S.qu24 = {};
              if (cmd === 0x18) S.qu24.hwUserPresets = list;
              else S.qu24.hwFactoryLib = list;
              out.changed = true;
              frameHandled = true;
              frameSummary = `${cmd === 0x18 ? 'USER_LIB' : 'FACT_LIB'}=${list.length}`;
              out.events.push(frameSummary);
            }
          } else if (cmd === 0x0B && plen >= 4 && S) {
            // Qu-24 Aktif & Sıradaki Sahne Durumu (7F 0B 04 00 <curLo> <curHi> <nextLo> <nextHi>)
            out.handled = true;
            frameHandled = true;
            const curScn = (buf[pStart] | (buf[pStart + 1] << 8)) + 1;
            const nextScn = (buf[pStart + 2] | (buf[pStart + 3] << 8)) + 1;
            if (!S.qu24) S.qu24 = {};
            if (curScn >= 1 && curScn <= 100) {
              if (S.qu24.activeScene !== curScn) out.changed = true;
              S.qu24.activeScene = curScn;
              if (!S.hwSnapState) S.hwSnapState = { index: curScn, names: Array.from({ length: 100 }, () => '') };
              S.hwSnapState.index = curScn;
            }
            if (nextScn >= 1 && nextScn <= 100) S.qu24.nextScene = nextScn;
            frameSummary = `SCENE_CUR=${curScn} NEXT=${nextScn}`;
          } else if (cmd === 0x0A || cmd === 0x13 || cmd === 0x20 || cmd === 0x21 || cmd === 0x22) {
            // Qu-24 Sistem / Surface / SoftKey / Metre onay durum paketleri
            out.handled = true;
            frameHandled = true;
            frameSummary = cmd === 0x13 ? `SURFACE_STATUS (${plen}B)` : (cmd === 0x0A ? 'SYS_STATUS_0A' : `HB_${hex2(cmd).toUpperCase()}`);
          }
          out.frames.push({
            kind: '7f',
            key: `QU_7F:${hex2(cmd)}`,
            cmd,
            bytesLen: 4 + plen,
            handled: frameHandled,
            summary: frameSummary || `plen=${plen}`,
            hex: toHex(buf.subarray(pos, pos + Math.min(4 + plen, 40)))
          });
          pos += 4 + plen;
          continue;
        }

        // B) Canlı Kontrol Çerçevesi (9 byte): F7 <b1> <b2> <b3> <b4> <ch> <sub> <vLo> <vHi>
        if (b0 === 0xF7) {
          if (pos + 9 > buf.length) { out.handled = true; break; }
          out.handled = true;
          const b1 = buf[pos + 1], b2 = buf[pos + 2], b3 = buf[pos + 3], b4 = buf[pos + 4];
          const ch = buf[pos + 5], sub = buf[pos + 6];
          const vLo = buf[pos + 7], vHi = buf[pos + 8];
          const u16 = vLo | (vHi << 8);
          let fHandled = false;
          let fSummary = '';

          if (b1 === 0x4B && b2 === 0x4A) {
            // 16-CH AMM (Global ON/OFF, CH IN/OUT, Priority ±15 dB)
            if (b3 === 0x06 && S) {
              const on = !!vLo;
              if (!S.automix) S.automix = { xOn: on, yOn: true, on, bank: 0 };
              S.automix.xOn = on; S.automix.on = on;
              out.changed = true; fHandled = true; fSummary = `AMM=${on ? 'ON' : 'OFF'}`; out.events.push(fSummary);
            } else if (b3 === 0x08 && ch < 16 && S && S.ch && S.ch[ch]) {
              S.ch[ch].amix = vLo ? 'X' : '';
              out.changed = true; fHandled = true; fSummary = `AMM CH${ch + 1}=${vLo ? 'IN' : 'OUT'}`; out.events.push(fSummary);
            } else if (b3 === 0x0C && ch < 16 && S && S.ch && S.ch[ch]) {
              const db = clamp(Math.round(((u16 - 0x8000) / 164.2) * 2) / 2, -15, 15);
              S.ch[ch].amixW = db;
              out.changed = true; fHandled = true; fSummary = `AMM CH${ch + 1} PRIO=${db > 0 ? '+' : ''}${db.toFixed(1)}dB`; out.events.push(fSummary);
            }
          } else if ((b1 === 0x03 || b1 === 0x23 || b1 === 0x5B) && b2 === 0x04 && S && G) {
            // Fader (07), Mute (06), Send (0a — 0x23=Stereo-Linked, 0x5B=Harici istemci/yankı), DCA Fader (18)
            const chI = nativeIdToChIdx(ch);
            if (b3 === 0x07) {
              const db = qu16ToDb(u16);
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].db = db; out.changed = true; fHandled = true; fSummary = `CH${chI + 1} FADER=${db}dB`; }
              else if (ch === QU_NATIVE_LR_ID) { G.mdb = db; out.changed = true; fHandled = true; fSummary = `LR FADER=${db}dB`; }
              else if (ch >= 0x23 && ch <= 0x26 && G.fxDb) { G.fxDb[ch - 0x23] = db; out.changed = true; fHandled = true; fSummary = `FX${ch - 0x22} RET=${db}dB`; }
              else if (ch >= 0x37 && ch <= 0x3A && G.fxSendDb) { G.fxSendDb[ch - 0x37] = db; out.changed = true; fHandled = true; fSummary = `FX${ch - 0x36} SND=${db}dB`; }
              else {
                const bi = nativeIdToBusIdx(ch);
                if (bi >= 0 && G.busDb) { G.busDb[bi] = db; out.changed = true; fHandled = true; fSummary = `${QU_BUS_NAMES[bi]} FADER=${db}dB`; }
              }
            } else if (b3 === 0x06) {
              const muted = !!vLo;
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].mute = muted; out.changed = true; fHandled = true; fSummary = `CH${chI + 1} MUTE=${muted ? 1 : 0}`; }
              else if (ch === QU_NATIVE_LR_ID) { G.mmute = muted; out.changed = true; fHandled = true; fSummary = `LR MUTE=${muted ? 1 : 0}`; }
              else if (ch >= 0x23 && ch <= 0x26 && G.fxMute) { G.fxMute[ch - 0x23] = muted; out.changed = true; fHandled = true; fSummary = `FX${ch - 0x22} MUTE=${muted ? 1 : 0}`; }
              else if (ch >= 0x37 && ch <= 0x3A && G.fxSendMute) { G.fxSendMute[ch - 0x37] = muted; out.changed = true; fHandled = true; fSummary = `FXSND${ch - 0x36} MUTE=${muted ? 1 : 0}`; }
              else {
                const bi = nativeIdToBusIdx(ch);
                if (bi >= 0 && G.busMute) { G.busMute[bi] = muted; out.changed = true; fHandled = true; fSummary = `${QU_BUS_NAMES[bi]} MUTE=${muted ? 1 : 0}`; }
              }
            } else if (b3 === 0x0A && chI >= 0 && S.ch[chI] && S.ch[chI].sends) {
              const db = qu16ToDb(u16);
              if (sub < 7 && S.ch[chI].sends.bus && S.ch[chI].sends.bus[sub]) {
                S.ch[chI].sends.bus[sub].db = db; out.changed = true; fHandled = true; fSummary = `CH${chI + 1}->MIX${sub + 1}=${db}dB`;
              } else if (sub >= 16 && sub < 20 && S.ch[chI].sends.fx && S.ch[chI].sends.fx[sub - 16]) {
                S.ch[chI].sends.fx[sub - 16].db = db; out.changed = true; fHandled = true; fSummary = `CH${chI + 1}->FX${sub - 15}=${db}dB`;
              }
            } else if (b3 === 0x18 && ch >= 0xCD && ch <= 0xD0 && G.dcaDb) {
              G.dcaDb[ch - 0xCD] = qu16ToDb(u16); out.changed = true; fHandled = true; fSummary = `DCA${ch - 0xCC} FADER=${G.dcaDb[ch - 0xCD]}dB`;
            }
          } else if (b1 === 0x01 && b2 === 0x04 && b3 === 0x06) {
            // Qu-24 51326 şerit durum / PAFL / atama bildirimi (F7 01 04 06 01 <ch> <sub> <val> 00)
            fHandled = true;
            fSummary = `STRIP_STAT ch=0x${hex2(ch)} s=0x${hex2(sub)} v=${vLo}`;
          } else if (b1 === 0x0D && b2 === 0x0E && S) {
            // Gerçek 28-Bant Çıkış GEQ (07=IN/OUT, 06=Band 0..27)
            const bi = nativeIdToBusIdx(ch);
            const tgt = ch === QU_NATIVE_LR_ID ? S.mainLr : (bi >= 0 && S.buses ? S.buses[bi] : null);
            if (tgt && NG.ensureGeq28) {
              const g28 = NG.ensureGeq28(tgt);
              if (b3 === 0x07) { g28.on = !!vLo; out.changed = true; fHandled = true; fSummary = `GEQ28=${vLo ? 'IN' : 'OUT'}`; out.events.push(fSummary); }
              else if (b3 === 0x06 && sub < 28) { g28.bands[sub] = qu16ToGeqDb(u16); out.changed = true; fHandled = true; fSummary = `GEQ28 B${sub + 1}=${g28.bands[sub]}dB`; }
            }
          } else if (b1 === 0x0C && b2 === 0x06 && S) {
            // Preamp Gain (08), +48V (0e), Phase (11), Delay IN (14) / ms (15) (CH + Çıkışlar)
            const chI = nativeIdToChIdx(ch);
            if (chI >= 0 && S.ch && S.ch[chI]) {
              if (b3 === 0x08) { S.ch[chI].gain = clamp(+((u16 - 0x8000) / 256).toFixed(1), -15, 60); out.changed = true; fHandled = true; fSummary = `CH${chI + 1} GAIN=${S.ch[chI].gain}dB`; }
              else if (b3 === 0x0E) { S.ch[chI].v48 = !!vLo; out.changed = true; fHandled = true; fSummary = `CH${chI + 1} 48V=${vLo}`; }
              else if (b3 === 0x11) { S.ch[chI].phase = !!vLo; out.changed = true; fHandled = true; fSummary = `CH${chI + 1} POL=${vLo}`; }
              else if (b3 === 0x14) { S.ch[chI].dlyOn = !!vLo; out.changed = true; fHandled = true; fSummary = `CH${chI + 1} DLY_ON=${vLo}`; }
              else if (b3 === 0x15) { S.ch[chI].dlyMs = clamp(+(u16 / 48).toFixed(1), 0, 85); out.changed = true; fHandled = true; fSummary = `CH${chI + 1} DLY=${S.ch[chI].dlyMs}ms`; }
            } else if (b3 === 0x14 || b3 === 0x15) {
              const bi = nativeIdToBusIdx(ch);
              const outObj = ch === QU_NATIVE_LR_ID ? S.mainLr : (bi >= 0 && S.buses ? S.buses[bi] : null);
              if (outObj) {
                if (b3 === 0x14) { outObj.dlyOn = !!vLo; out.changed = true; fHandled = true; fSummary = `OUT DLY_ON=${vLo}`; }
                else { outObj.dlyMs = clamp(+(u16 / 48).toFixed(1), 0, 170); out.changed = true; fHandled = true; fSummary = `OUT DLY=${outObj.dlyMs}ms`; }
              }
            }
          } else if (b1 === 0x35 && b2 === 0x06 && S) {
            // Input Source: 06=USB, 07=dSNAKE, 17=Global USB (0=Qu-Drive, 1=USB-B)
            const chI = nativeIdToChIdx(ch);
            if (!S.qu24) S.qu24 = {};
            if (!Array.isArray(S.qu24.chSrc) && Array.isArray(S.ch)) S.qu24.chSrc = Array(S.ch.length).fill('local');
            if (b3 === 0x06 && chI >= 0 && S.ch && S.ch[chI]) {
              const prev = (S.qu24.chSrc && S.qu24.chSrc[chI]) || 'local';
              const nextSrc = vLo ? 'usb' : (prev === 'dsnake' ? 'dsnake' : 'local');
              if (S.qu24.chSrc) S.qu24.chSrc[chI] = nextSrc;
              S.ch[chI].src = nextSrc === 'usb' ? 'USB B' : (nextSrc === 'dsnake' ? 'dSNAKE' : 'LOCAL XLR');
              out.changed = true; fHandled = true; fSummary = `CH${chI + 1} USB=${vLo}`;
            } else if (b3 === 0x07 && chI >= 0 && S.ch && S.ch[chI]) {
              const curSrc = (S.qu24.chSrc && S.qu24.chSrc[chI]) || 'local';
              if (curSrc !== 'usb') {
                const nextSrc = vLo ? 'dsnake' : 'local';
                if (S.qu24.chSrc) S.qu24.chSrc[chI] = nextSrc;
                S.ch[chI].src = nextSrc === 'dsnake' ? 'dSNAKE' : 'LOCAL XLR';
                out.changed = true;
              }
              fHandled = true; fSummary = `CH${chI + 1} dSNAKE=${vLo}`;
            } else if (b3 === 0x17) {
              S.qu24.usbGlobal = ch ? 'usbb' : 'qudrive';
              out.changed = true; fHandled = true; fSummary = `GLOBAL_USB=${S.qu24.usbGlobal}`;
            }
          } else if (b1 === 0x48 && b2 === 0x06 && b3 === 0x18 && S) {
            // Gerçek Qu-24 dSNAKE IN Patch (f7 48 06 18 04 <ch> 07 <sock0..23> 00)
            const chI = nativeIdToChIdx(ch);
            if (chI >= 0 && chI < 24) {
              if (!S.qu24) S.qu24 = {};
              if (!Array.isArray(S.qu24.dsnakeIn) || S.qu24.dsnakeIn.length < 24) {
                S.qu24.dsnakeIn = Array.from({ length: 24 }, (_, k) => k + 1);
              }
              S.qu24.dsnakeIn[chI] = clamp(vLo + 1, 1, 24);
              out.changed = true; fHandled = true;
              fSummary = `dSNAKE_IN CH${chI + 1}<-IN${vLo + 1}`;
              out.events.push(fSummary);
            }
          } else if (b1 === 0x41 && b2 === 0x15 && b3 === 0x24 && S) {
            // Gerçek Qu-24 dSNAKE OUT Patch (f7 41 15 24 00 <out0..11> <srcId> 00 00)
            const revMap = {
              0x00: 'MIX 1', 0x01: 'MIX 2', 0x02: 'MIX 3', 0x03: 'MIX 4',
              0x04: 'MIX 5-6 L', 0x05: 'MIX 5-6 R', 0x06: 'MIX 7-8 L', 0x07: 'MIX 7-8 R',
              0x08: 'MIX 9-10 L', 0x09: 'MIX 9-10 R',
              0x0A: 'GRP 1-2 L', 0x0B: 'GRP 1-2 R', 0x0C: 'GRP 3-4 L', 0x0D: 'GRP 3-4 R',
              0x10: 'MTX 1-2 L', 0x11: 'MTX 1-2 R', 0x12: 'MTX 3-4 L', 0x13: 'MTX 3-4 R',
              0x16: 'MAIN L', 0x17: 'MAIN R'
            };
            fHandled = true;
            if (ch < 12 && revMap[sub]) {
              if (!S.qu24) S.qu24 = {};
              if (!Array.isArray(S.qu24.dsnakeOut)) S.qu24.dsnakeOut = Array(12).fill('MAIN L');
              S.qu24.dsnakeOut[ch] = revMap[sub];
              out.changed = true;
              fSummary = `dSNAKE_OUT ${ch + 1}<-${revMap[sub]}`;
              out.events.push(fSummary);
            }
          } else if (b1 === 0x17 && b2 === 0x15) {
            // Gerçek Qu-24 Dahili Signal Generator (14=Tip, 15=Hz, 16=Seviye, 17=Hedef, 18=ON/OFF)
            fHandled = true;
            if (b3 === 0x18) { fSummary = `SIGGEN=${ch ? 'ON' : 'OFF'}`; out.events.push(fSummary); }
            else if (b3 === 0x14) { const t = ['SINE', 'WHITE', 'PINK', 'BPN'][ch] || `T${ch}`; fSummary = `SIGGEN_TYPE=${t}`; out.events.push(fSummary); }
            else if (b3 === 0x17) { fSummary = `SIGGEN_DEST 0x${sub.toString(16)}=${vLo}`; }
            else if (b3 === 0x16) { fSummary = `SIGGEN_LVL=0x${u16.toString(16)}`; }
            else if (b3 === 0x15) { fSummary = `SIGGEN_FREQ=0x${u16.toString(16)}`; }
          } else if (b1 === 0x1F && b2 === 0x15 && b3 === 0x25) {
            fHandled = true; fSummary = `USB_OUT ${ch + 1}<-0x${sub.toString(16)}`;
          } else if (b1 === 0x3F && b2 === 0x15 && b3 === 0x23) {
            fHandled = true; fSummary = `ME1_OUT ${ch + 1}<-0x${sub.toString(16)}`;
          } else if (b1 === 0x02 && S) {
            // HPF ON (06/0d), PEQ ON (05/14), Gate ON (07/06), Comp ON (08/06)
            const chI = nativeIdToChIdx(ch);
            if (chI >= 0 && S.ch && S.ch[chI]) {
              if (b2 === 0x06 && b3 === 0x0D) { S.ch[chI].lc = !!vLo; out.changed = true; fHandled = true; fSummary = `CH${chI + 1} HPF=${vLo}`; }
              else if (b2 === 0x05 && b3 === 0x14 && S.ch[chI].eq) { S.ch[chI].eq.on = !!vLo; out.changed = true; fHandled = true; fSummary = `CH${chI + 1} PEQ=${vLo}`; }
              else if (b2 === 0x07 && b3 === 0x06 && S.ch[chI].gate) { S.ch[chI].gate.on = !!vLo; out.changed = true; fHandled = true; fSummary = `CH${chI + 1} GATE=${vLo}`; }
              else if (b2 === 0x08 && b3 === 0x06 && S.ch[chI].comp) { S.ch[chI].comp.on = !!vLo; out.changed = true; fHandled = true; fSummary = `CH${chI + 1} COMP=${vLo}`; }
            }
          } else if ((b1 === 0x1B || b1 === 0x5B) && b2 === 0x1A && b3 === 0x06 && S) {
            // Canlı Qu-24 FX Parametre Değişimi: F7 (1B|5B) 1A 06 00 <slot=0..3> <paramId=0..23> <lo> <hi>
            const slot = ch;
            const paramId = sub;
            if (slot < 4 && paramId < 24) {
              if (!S.qu24) S.qu24 = {};
              if (!Array.isArray(S.qu24.hwFxSlots)) S.qu24.hwFxSlots = [];
              if (!S.qu24.hwFxSlots[slot]) S.qu24.hwFxSlots[slot] = { slot: slot + 1, paramsU16: new Array(24).fill(0) };
              if (!Array.isArray(S.qu24.hwFxSlots[slot].paramsU16)) S.qu24.hwFxSlots[slot].paramsU16 = new Array(24).fill(0);
              S.qu24.hwFxSlots[slot].paramsU16[paramId] = u16;
              if (Array.isArray(S.fxRack) && S.fxRack[slot]) {
                applyQuFxParamToUi(S.fxRack[slot], paramId, u16);
              }
              out.changed = true;
              fHandled = true;
              fSummary = `FX${slot + 1} P${paramId}=0x${u16.toString(16).padStart(4, '0')}`;
            }
          } else if (b1 === 0x09 && b2 === 0x06 && S) {
            // Gerçek Qu-24 HPF: 0C = Frekans (20 Hz–2 kHz), 0D = IN/OUT
            const strip = nativeIdToStripObj(ch, S);
            if (strip && strip.obj) {
              if (b3 === 0x0D) {
                strip.obj.lc = !!vLo;
                out.changed = true; fHandled = true; fSummary = `${strip.label} HPF=${vLo ? 'IN' : 'OUT'}`;
              } else if (b3 === 0x0C) {
                strip.obj.lcFreq = qu16ToFreqHz(u16, 20, 2000);
                out.changed = true; fHandled = true; fSummary = `${strip.label} HPF=${strip.obj.lcFreq}Hz`;
              }
            }
          } else if (b1 === 0x09 && b2 === 0x05 && S) {
            // Gerçek Qu-24 4-Bant PEQ: 14=ON, 06..09=LF, 0A..0C=LM, 0D..0F=HM, 10..13=HF
            const strip = nativeIdToStripObj(ch, S);
            const eq = strip && strip.obj && strip.obj.eq;
            if (eq) {
              if (b3 === 0x14) {
                eq.on = !!vLo;
                out.changed = true; fHandled = true; fSummary = `${strip.label} PEQ=${vLo ? 'IN' : 'OUT'}`;
              } else if (Array.isArray(eq.bands)) {
                const peqMap = {
                  0x06: [0, 'g'], 0x07: [0, 'f'], 0x08: [0, 'q'], 0x09: [0, 'type'],
                  0x0A: [1, 'g'], 0x0B: [1, 'f'], 0x0C: [1, 'q'],
                  0x0D: [2, 'g'], 0x0E: [2, 'f'], 0x0F: [2, 'q'],
                  0x10: [3, 'g'], 0x11: [3, 'f'], 0x12: [3, 'q'], 0x13: [3, 'type']
                };
                const entry = peqMap[b3];
                if (entry && eq.bands[entry[0]]) {
                  const [bi, field] = entry;
                  const band = eq.bands[bi];
                  if (field === 'g') band.g = qu16ToPeqDb(u16);
                  else if (field === 'f') band.f = qu16ToFreqHz(u16, 20, 20000);
                  else if (field === 'q') band.q = qu16WidthToQ(u16);
                  else if (field === 'type') band.type = vLo ? (bi === 0 ? 'LS' : 'HS') : 'PEQ';
                  out.changed = true; fHandled = true;
                  fSummary = `${strip.label} PEQ B${bi + 1} ${field}=${band[field]}`;
                }
              }
            }
          } else if (b1 === 0x0A && b2 === 0x07 && S) {
            // Gerçek Qu-24 Gate: 06=ON, 07=Thr, 08=Depth, 09=Att, 0A=Hold, 0B=Rel
            const strip = nativeIdToStripObj(ch, S);
            const g = strip && strip.obj && strip.obj.gate;
            if (g) {
              if (b3 === 0x06) { g.on = !!vLo; fHandled = true; fSummary = `${strip.label} GATE=${vLo ? 'IN' : 'OUT'}`; }
              else if (b3 === 0x07) { g.thr = qu16ToSignedDb(u16, -72, 18); fHandled = true; fSummary = `${strip.label} GATE THR=${g.thr}dB`; }
              else if (b3 === 0x08) { g.range = qu16ToDepthDb(u16); fHandled = true; fSummary = `${strip.label} GATE DEPTH=${g.range}dB`; }
              else if (b3 === 0x09) { g.att = qu16ToTimeMs(u16, 1, 300); fHandled = true; fSummary = `${strip.label} GATE ATT=${g.att}ms`; }
              else if (b3 === 0x0A) { g.hold = qu16ToTimeMs(u16, 10, 5000); fHandled = true; fSummary = `${strip.label} GATE HOLD=${g.hold}ms`; }
              else if (b3 === 0x0B) { g.rel = qu16ToTimeMs(u16, 10, 5000); fHandled = true; fSummary = `${strip.label} GATE REL=${g.rel}ms`; }
              if (fHandled) out.changed = true;
            }
          } else if (b1 === 0x0B && b2 === 0x08 && S) {
            // Gerçek Qu-24 4-Tip Compressor: 06=ON, 07=Tip, 08=Thr, 09=Knee, 0A=Gain, 0B=Att, 0C=Rel, 0D=Ratio
            const types = ['PEAK', 'RMS', 'OPTO', 'PUNCH'];
            const strip = nativeIdToStripObj(ch, S);
            const c = strip && strip.obj && strip.obj.comp;
            if (c) {
              if (b3 === 0x06) { c.on = !!vLo; fHandled = true; fSummary = `${strip.label} COMP=${vLo ? 'IN' : 'OUT'}`; }
              else if (b3 === 0x07) { c.quType = types[vLo] || 'PEAK'; fHandled = true; fSummary = `${strip.label} COMP_TYPE=${c.quType}`; }
              else if (b3 === 0x08) { c.thr = qu16ToSignedDb(u16, -46, 18); fHandled = true; fSummary = `${strip.label} COMP THR=${c.thr}dB`; }
              else if (b3 === 0x09) { c.knee = vLo ? 'SOFT' : 'HARD'; fHandled = true; fSummary = `${strip.label} COMP KNEE=${c.knee}`; }
              else if (b3 === 0x0A) { c.makeup = qu16ToSignedDb(u16, 0, 18); fHandled = true; fSummary = `${strip.label} COMP GAIN=${c.makeup}dB`; }
              else if (b3 === 0x0B) { c.att = qu16ToTimeMs(u16, 1, 300); fHandled = true; fSummary = `${strip.label} COMP ATT=${c.att}ms`; }
              else if (b3 === 0x0C) { c.rel = qu16ToTimeMs(u16, 50, 2000); fHandled = true; fSummary = `${strip.label} COMP REL=${c.rel}ms`; }
              else if (b3 === 0x0D) {
                const ratioSteps = [1.0, 1.2, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0, 15.0, 20.0];
                c.ratio = u16 < ratioSteps.length ? ratioSteps[u16] : clamp(+(1 + (u16 / 65535) * 19).toFixed(1), 1, 20);
                fHandled = true; fSummary = `${strip.label} COMP RATIO=${c.ratio}:1`;
              }
              if (fHandled) out.changed = true;
            }
          } else if (b1 === 0x06 && b2 === 0x06 && b3 === 0x12 && S) {
            // Preamp Polarity (Alternatif Native Opcode)
            const strip = nativeIdToStripObj(ch, S);
            if (strip && strip.obj) {
              strip.obj.phase = !!vLo;
              out.changed = true; fHandled = true; fSummary = `${strip.label} POL=${vLo ? '180' : '0'}`;
            }
          } else if (b1 === 0x0C && b2 === 0x47 && b3 === 0x06 && S) {
            // Ducker IN/OUT
            const chI = nativeIdToChIdx(ch);
            if (chI >= 0 && S.ch && S.ch[chI] && S.ch[chI].ducker) {
              S.ch[chI].ducker.on = !!vLo;
              out.changed = true; fHandled = true;
              fSummary = `DUCKER CH${chI + 1}=${vLo ? 'IN' : 'OUT'}`;
              out.events.push(fSummary);
            }
          } else if (b1 === 0x45 && b2 === 0x44 && S) {
            // Ducker Tek Kanal (08..0E) & Gang Ortak Parametreleri (0F..14)
            const decodeDuckerTrig = (idByte) => {
              const tCh = nativeIdToChIdx(idByte);
              const tBus = nativeIdToBusIdx(idByte);
              if (tCh >= 0 && tCh < 24) return 'CH' + String(tCh + 1).padStart(2, '0');
              if (tCh >= 24) return `ST${tCh - 23}`;
              if (tBus >= 0) return `BUS${tBus + 1}`;
              return `SRC_${idByte}`;
            };
            if (b3 >= 0x0F && b3 <= 0x14) {
              if (!S.qu24) S.qu24 = {};
              if (!S.qu24.duckerGang) S.qu24.duckerGang = { thr: -30, depth: 12, att: 20, hold: 150, rel: 400, trigger: 'CH01' };
              const dg = S.qu24.duckerGang;
              if (b3 === 0x0F) { dg.thr = qu16ToSignedDb(u16, -72, 18); fSummary = `DUCKER GANG THR=${dg.thr}dB`; }
              else if (b3 === 0x10) { dg.depth = qu16ToDepthDb(u16); fSummary = `DUCKER GANG DEPTH=${dg.depth}dB`; }
              else if (b3 === 0x11) { dg.att = qu16ToTimeMs(u16, 1, 300); fSummary = `DUCKER GANG ATT=${dg.att}ms`; }
              else if (b3 === 0x12) { dg.hold = qu16ToTimeMs(u16, 10, 5000); fSummary = `DUCKER GANG HOLD=${dg.hold}ms`; }
              else if (b3 === 0x13) { dg.rel = qu16ToTimeMs(u16, 10, 5000); fSummary = `DUCKER GANG REL=${dg.rel}ms`; }
              else if (b3 === 0x14) { dg.trigger = decodeDuckerTrig(vLo); fSummary = `DUCKER GANG TRIG=${dg.trigger}`; }
              out.changed = true; fHandled = true;
            } else {
              const chI = nativeIdToChIdx(ch);
              const dk = chI >= 0 && S.ch && S.ch[chI] && S.ch[chI].ducker;
              if (dk) {
                if (b3 === 0x08) { dk.gang = !!vLo; fHandled = true; fSummary = `DUCKER CH${chI + 1} GANG=${vLo}`; }
                else if (b3 === 0x09) { dk.thr = qu16ToSignedDb(u16, -72, 18); fHandled = true; fSummary = `DUCKER CH${chI + 1} THR=${dk.thr}dB`; }
                else if (b3 === 0x0A) { dk.depth = qu16ToDepthDb(u16); fHandled = true; fSummary = `DUCKER CH${chI + 1} DEPTH=${dk.depth}dB`; }
                else if (b3 === 0x0B) { dk.att = qu16ToTimeMs(u16, 1, 300); fHandled = true; fSummary = `DUCKER CH${chI + 1} ATT=${dk.att}ms`; }
                else if (b3 === 0x0C) { dk.hold = qu16ToTimeMs(u16, 10, 5000); fHandled = true; fSummary = `DUCKER CH${chI + 1} HOLD=${dk.hold}ms`; }
                else if (b3 === 0x0D) { dk.rel = qu16ToTimeMs(u16, 10, 5000); fHandled = true; fSummary = `DUCKER CH${chI + 1} REL=${dk.rel}ms`; }
                else if (b3 === 0x0E) { dk.trigger = decodeDuckerTrig(vLo); fHandled = true; fSummary = `DUCKER CH${chI + 1} TRIG=${dk.trigger}`; }
                if (fHandled) out.changed = true;
              }
            }
          } else if (b1 === 0x4A && b2 === 0x04 && b3 === 0x07 && ch < 16 && S && S.ch && S.ch[ch]) {
            // 16-CH AMM Kanal Gain Offset (0x8000 = 0 dB)
            S.ch[ch].amixOffset = qu16ToSignedDb(u16, -24, 15);
            out.changed = true; fHandled = true; fSummary = `AMM CH${ch + 1} OFFSET=${S.ch[ch].amixOffset}dB`;
          } else if (((b1 === 0x33 && b2 === 0x0F && b3 === 0x0C) || (b1 === 0x0F && b2 === 0x0F && b3 === 0x0D) || (b1 === 0x0F && b2 === 0x15 && b3 === 0x10)) && S) {
            // Canlı Sahne Seçimi / Recall / Recall Onayı
            fHandled = true;
            if (b1 === 0x0F && b2 === 0x15 && b3 === 0x10) {
              fSummary = `SCENE_ACK=${u16}`;
            } else {
              const scn1 = clamp(u16 + 1, 1, 100);
              if (!S.qu24) S.qu24 = {};
              if (b1 === 0x0F && b2 === 0x0F && b3 === 0x0D) {
                S.qu24.activeScene = scn1;
                if (!S.hwSnapState) S.hwSnapState = { index: scn1, names: Array.from({ length: 100 }, () => '') };
                S.hwSnapState.index = scn1;
                out.changed = true;
                fSummary = `SCENE_RECALL=${scn1}`;
                out.events.push(fSummary);
              } else {
                S.qu24.nextScene = scn1;
                fSummary = `SCENE_SEL=${scn1}`;
              }
            }
          }
          out.frames.push({
            kind: 'f7',
            key: `QU_F7:${hex2(b1)}_${hex2(b2)}_${hex2(b3)}:ch${hex2(ch)}:s${hex2(sub)}`,
            opKey: `F7_${hex2(b1)}_${hex2(b2)}_${hex2(b3)}`,
            b1, b2, b3, b4, ch, sub, u16,
            handled: fHandled,
            summary: fSummary || `u16=0x${u16.toString(16).padStart(4, '0')} (${u16})`,
            hex: toHex(buf.subarray(pos, pos + 9))
          });
          pos += 9;
          continue;
        }

        pos++;
      }

      nativeRxBuf = pos < buf.length ? buf.slice(pos) : new Uint8Array(0);
      return out;
    },

    handleQuUdpPacket(u8, meters) {
      if (!u8 || u8.length < 4 || u8[0] !== 0x7F || !meters) return false;
      const pType = u8[1];

      // 1) 7F 23 (964 B): Giriş Kanalları (CH1..24, ST1..3 L/R, FX1..4 Ret L/R) + Comp GR
      if (pType === 0x23 && u8.length >= 964) {
        // CH1..24 mono: blok 0..23 (her blok 10 uint16 = 20 byte)
        for (let i = 0; i < 24; i++) {
          const base = 4 + i * 20;
          const pre = quMeterU16ToDbfs(u8, base);
          const post = quMeterU16ToDbfs(u8, base + 2);
          meters.ch[i] = Math.max(pre, post);
          if (i < meters.compGr.length) meters.compGr[i] = quGrU16ToDb(u8, base + 16);
          if (i < meters.gateGr.length) meters.gateGr[i] = quGrU16ToDb(u8, base + 18);
        }
        // ST1..ST3 stereo çiftleri: blok 24/25, 26/27, 28/29 -> meters.ch[24..26]
        for (let s = 0; s < 3; s++) {
          const bL = 4 + (24 + s * 2) * 20;
          const bR = bL + 20;
          meters.ch[24 + s] = Math.max(quMeterU16ToDbfs(u8, bL), quMeterU16ToDbfs(u8, bR));
          if (24 + s < meters.compGr.length) {
            meters.compGr[24 + s] = Math.max(quGrU16ToDb(u8, bL + 16), quGrU16ToDb(u8, bR + 16));
          }
        }
        // FX1..4 Return stereo çiftleri: blok 30/31 .. 36/37 -> meters.fx[0..3]
        for (let f = 0; f < 4; f++) {
          const bL = 4 + (30 + f * 2) * 20;
          const bR = bL + 20;
          meters.fx[f] = Math.max(quMeterU16ToDbfs(u8, bL), quMeterU16ToDbfs(u8, bR));
        }
        meters.live = true;
        meters.lastMeterTs = performance.now();
        return true;
      }

      // 2) 7F 24 (704 B): Çıkış Metreleri (MIX 1-10, MAIN LR, GRP, MTX) + 31-Bant Stereo RTA!
      if (pType === 0x24 && u8.length >= 704) {
        // MIX 1..4 (Mono): OUT_BLK[0..3]
        for (let m = 0; m < 4; m++) {
          const base = 4 + m * 20;
          meters.bus[m] = Math.max(quMeterU16ToDbfs(u8, base + 2), quMeterU16ToDbfs(u8, base + 4));
          meters.busCompGr[m] = quGrU16ToDb(u8, base + 16);
        }
        // MIX 5-6, 7-8, 9-10 (Stereo): OUT_BLK[4/5], [6/7], [8/9] -> meters.bus[4..6]
        for (let s = 0; s < 3; s++) {
          const bL = 4 + (4 + s * 2) * 20;
          const bR = bL + 20;
          meters.bus[4 + s] = Math.max(quMeterU16ToDbfs(u8, bL + 2), quMeterU16ToDbfs(u8, bR + 2));
          meters.busCompGr[4 + s] = Math.max(quGrU16ToDb(u8, bL + 16), quGrU16ToDb(u8, bR + 16));
        }
        // MAIN LR L/R: OUT_BLK[10] & OUT_BLK[11]
        const lrL = 4 + 10 * 20;
        const lrR = 4 + 11 * 20;
        meters.lr[0] = Math.max(quMeterU16ToDbfs(u8, lrL + 2), quMeterU16ToDbfs(u8, lrL + 4));
        meters.lr[1] = Math.max(quMeterU16ToDbfs(u8, lrR + 2), quMeterU16ToDbfs(u8, lrR + 4));
        meters.lrCompGr = Math.max(quGrU16ToDb(u8, lrL + 16), quGrU16ToDb(u8, lrR + 16));

        // GRP 1-2, GRP 3-4, MTX 1-2, MTX 3-4: OUT_BLK[12..19] -> meters.bus[7..10]
        for (let g = 0; g < 4; g++) {
          const bL = 4 + (12 + g * 2) * 20;
          const bR = bL + 20;
          meters.bus[7 + g] = Math.max(quMeterU16ToDbfs(u8, bL + 2), quMeterU16ToDbfs(u8, bR + 2));
          meters.busCompGr[7 + g] = Math.max(quGrU16ToDb(u8, bL + 16), quGrU16ToDb(u8, bR + 16));
        }

        // Gerçek 31-Bant Stereo RTA: vals[216..246] (L) & vals[247..277] (R)
        const rtaLOff = 4 + 216 * 2;
        const rtaROff = 4 + 247 * 2;
        for (let b = 0; b < 31; b++) {
          const dbL = quRtaU16ToDb(u8, rtaLOff + b * 2);
          const dbR = quRtaU16ToDb(u8, rtaROff + b * 2);
          const v = Math.max(dbL, dbR);
          nativeRta31[b] = v;
          if (meters.rta31) meters.rta31[b] = v;
        }
        // 31-bant -> 100-bin düzgün doğrusal aradeğerleme (PEQ 64-bant & Tools 64-bant RTA ile 1:1 frekans uyumu)
        for (let i = 0; i < 100; i++) {
          const pos = (i / 99) * 30;
          const idx = Math.floor(pos);
          const frac = pos - idx;
          const v0 = nativeRta31[idx];
          const v1 = nativeRta31[Math.min(30, idx + 1)];
          meters.rta[i] = v0 + (v1 - v0) * frac;
        }
        meters.live = true;
        meters.lastMeterTs = performance.now();
        return true;
      }

      // 3) 7F 28 (36 B): 16-CH AMM Gain Sharing Metreleri (16 × uint16 · 0x8000 = 0 dB)
      if (pType === 0x28 && u8.length >= 36 && meters.amixGain) {
        for (let i = 0; i < 16; i++) {
          const raw = u8[4 + i * 2] | (u8[5 + i * 2] << 8);
          meters.amixGain[i] = raw <= 0x1201 ? -24 : clamp((raw - 0x8000) / 256, -24, 3);
        }
        meters.amixLive = true;
        meters.live = true;
        meters.lastMeterTs = performance.now();
        return true;
      }

      return false;
    },

    /* ---- Gelen TCP MIDI Byte Akışı Çözücüsü (Tam Çift Yönlü Qu-24 v1.95) ---- */
    parseStream(u8, S, G) {
      if (!u8 || !u8.length) return { changed: false, handled: false, events: [], frames: [] };
      let changed = false;
      let handledCount = 0;
      const events = [];
      const frames = [];
      const hex2 = n => (n & 0xFF).toString(16).padStart(2, '0');

      const getStripObj = (chId) => {
        const chI = midiIdToChIdx(chId);
        if (chI >= 0 && S.ch && S.ch[chI]) return { kind: 'ch', idx: chI, obj: S.ch[chI] };
        if (chId === QU_CH.lr && S.mainLr) return { kind: 'main', idx: 0, obj: S.mainLr };
        const bI = midiIdToBusIdx(chId);
        if (bI >= 0 && S.buses && S.buses[bI]) return { kind: 'bus', idx: bI, obj: S.buses[bI] };
        if (chId >= QU_CH.fxRetBase && chId < QU_CH.fxRetBase + 4) {
          const fi = chId - QU_CH.fxRetBase;
          return { kind: 'fxret', idx: fi, obj: (S.fxReturns && S.fxReturns[fi]) || null };
        }
        if (chId >= QU_CH.fxSndBase && chId < QU_CH.fxSndBase + 4) {
          return { kind: 'fxsend', idx: chId - QU_CH.fxSndBase, obj: null };
        }
        return null;
      };

      const applyMidiMsg = (st, d1, d2) => {
        const type = st & 0xF0;
        // Note Off (0x80) veya velocity=0 Note On — Mute çiftinin kapanış mesajı (sessizce işlendi say)
        if (type === 0x80 || (type === 0x90 && d2 === 0)) {
          handledCount++;
          return;
        }
        // Note On Mute (CH1..24, ST1..3, LR, MIX/GRP/MTX, DCA1..4, MG1..4, FX1..4 SEND & RET)
        if (type === 0x90 && d2 > 0) {
          const muted = d2 >= 0x40;
          const chI = midiIdToChIdx(d1);
          let matched = false;
          if (chI >= 0 && S.ch[chI]) { S.ch[chI].mute = muted; changed = true; matched = true; handledCount++; events.push(`CH${chI + 1} MUTE=${muted ? 1 : 0}`); }
          else if (d1 === QU_CH.lr) { G.mmute = muted; changed = true; matched = true; handledCount++; events.push(`LR MUTE=${muted ? 1 : 0}`); }
          else {
            const bI = midiIdToBusIdx(d1);
            if (bI >= 0) { G.busMute[bI] = muted; changed = true; matched = true; handledCount++; events.push(`${QU_BUS_NAMES[bI]} MUTE=${muted ? 1 : 0}`); }
            else if (d1 >= QU_CH.dcaBase && d1 < QU_CH.dcaBase + 4) { G.dcaMute[d1 - QU_CH.dcaBase] = muted; changed = true; matched = true; handledCount++; }
            else if (d1 >= QU_CH.mgBase && d1 < QU_CH.mgBase + 4) { G.mgMute[d1 - QU_CH.mgBase] = muted; changed = true; matched = true; handledCount++; }
            else if (d1 >= QU_CH.fxSndBase && d1 < QU_CH.fxSndBase + 4) {
              if (G.fxSendMute) G.fxSendMute[d1 - QU_CH.fxSndBase] = muted;
              changed = true; matched = true; handledCount++; events.push(`FX${d1 - QU_CH.fxSndBase + 1}SND MUTE=${muted ? 1 : 0}`);
            } else if (d1 >= QU_CH.fxRetBase && d1 < QU_CH.fxRetBase + 4) {
              if (G.fxMute) G.fxMute[d1 - QU_CH.fxRetBase] = muted;
              changed = true; matched = true; handledCount++; events.push(`FX${d1 - QU_CH.fxRetBase + 1}RET MUTE=${muted ? 1 : 0}`);
            }
          }
          frames.push({ kind: 'midi-note', key: `MIDI_NOTE:${hex2(d1)}`, handled: matched, summary: `mute=${muted ? 1 : 0}`, hex: `${hex2(st)} ${hex2(d1)} ${hex2(d2)}` });
          return;
        }
        // Control Change (NRPN)
        if (type === 0xB0) {
          if (d1 === 0x63) { rx.nrpnMsb = d2; handledCount++; }
          else if (d1 === 0x62) { rx.nrpnLsb = d2; handledCount++; }
          else if (d1 === 0x06) { rx.dataMsb = d2; handledCount++; }
          else if (d1 === 0x26) {
            const chId = rx.nrpnMsb, param = rx.nrpnLsb, val = rx.dataMsb, aux = d2;
            const chI = midiIdToChIdx(chId);
            let matched = false;
            const strip = getStripObj(chId);

            // 1) 4-Bant PEQ (p01..p10: Gain, Freq, Width, Type) + PEQ ON (p11) — CH, ST, LR, MIX/GRP/MTX, FX RET
            if (param >= 0x01 && param <= 0x10) {
              handledCount++; matched = true;
              const eq = strip && strip.obj && strip.obj.eq;
              if (eq && Array.isArray(eq.bands)) {
                const bIdx = Math.floor((param - 0x01) / 4);
                const sub = (param - 0x01) % 4;
                const band = eq.bands[bIdx];
                if (band) {
                  if (sub === 0) {
                    band.g = +(((clamp(val, 0, 127) - 64) / 63) * 15).toFixed(1);
                    changed = true;
                  } else if (sub === 1) {
                    band.f = Math.round(20 * Math.pow(1000, clamp(val, 0, 127) / 127));
                    changed = true;
                  } else if (sub === 2) {
                    band.q = +(0.3 * Math.pow(10 / 0.3, clamp(val, 0, 127) / 127)).toFixed(2);
                    changed = true;
                  } else if (sub === 3 && (bIdx === 0 || bIdx === 3)) {
                    band.type = val > 0 ? (bIdx === 0 ? 'LS' : 'HS') : 'PEQ';
                    changed = true;
                  }
                }
              }
            } else if (param === 0x11) {
              handledCount++; matched = true;
              if (strip && strip.obj && strip.obj.eq) { strip.obj.eq.on = !!val; changed = true; }
            } else if (param === 0x17) {
              // 2) Fader (p17)
              handledCount++;
              const db = qu7ToDb(val);
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].db = db; changed = true; matched = true; events.push(`CH${chI + 1} FADER=${db}dB`); }
              else if (chId === QU_CH.lr) { G.mdb = db; changed = true; matched = true; events.push(`LR FADER=${db}dB`); }
              else {
                const bI = midiIdToBusIdx(chId);
                if (bI >= 0) { G.busDb[bI] = db; changed = true; matched = true; events.push(`${QU_BUS_NAMES[bI]} FADER=${db}dB`); }
                else if (chId >= QU_CH.dcaBase && chId < QU_CH.dcaBase + 4) { G.dcaDb[chId - QU_CH.dcaBase] = db; changed = true; matched = true; }
                else if (chId >= QU_CH.fxSndBase && chId < QU_CH.fxSndBase + 4) { G.fxSendDb[chId - QU_CH.fxSndBase] = db; changed = true; matched = true; }
                else if (chId >= QU_CH.fxRetBase && chId < QU_CH.fxRetBase + 4) { G.fxDb[chId - QU_CH.fxRetBase] = db; changed = true; matched = true; }
              }
            } else if (param === 0x20 || param === 0x50 || param === 0x55 || param === 0x56) {
              // 3) Sends: Level (p20), Pre/Post (p50), Assign (p55), Send Pan (p56)
              handledCount++; matched = true;
              if (chI >= 0 && S.ch[chI] && S.ch[chI].sends) {
                const bI = sendVxToBusIdx(aux);
                if (bI >= 0 && S.ch[chI].sends.bus && S.ch[chI].sends.bus[bI]) {
                  const sObj = S.ch[chI].sends.bus[bI];
                  if (param === 0x20) sObj.db = qu7ToDb(val);
                  else if (param === 0x50) sObj.pre = !!val;
                  else if (param === 0x55) sObj.on = !!val;
                  else if (param === 0x56) sObj.pan = clamp(Math.round((val / 0x4A) * 200 - 100), -100, 100);
                  changed = true;
                } else if (aux >= QU_SEND_FX_VX_BASE && aux < QU_SEND_FX_VX_BASE + 4 && S.ch[chI].sends.fx) {
                  const fObj = S.ch[chI].sends.fx[aux - QU_SEND_FX_VX_BASE];
                  if (fObj) {
                    if (param === 0x20) fObj.db = qu7ToDb(val);
                    else if (param === 0x50) fObj.pre = !!val;
                    else if (param === 0x55) fObj.on = !!val;
                    changed = true;
                  }
                }
              }
            } else if (param === 0x16) {
              // 4) Pan / Balance (p16), LR Assign (p18), Preamp/HPF/Phase/48V/Pad/Trim/DirOut
              handledCount++; matched = true;
              const pan = clamp(Math.round((val / 0x4A) * 200 - 100), -100, 100);
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].pan = pan; changed = true; }
              else if (strip && strip.obj) { strip.obj.pan = pan; changed = true; }
            } else if (param === 0x18) {
              handledCount++; matched = true;
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].lr = !!val; changed = true; }
            } else if (param === 0x19 && chI >= 0 && S.ch[chI]) {
              handledCount++; matched = true; S.ch[chI].gain = +((val / 127) * 65 - 5).toFixed(1); changed = true;
            } else if (param === 0x1A && chI >= 0 && S.ch[chI]) {
              handledCount++; matched = true; S.ch[chI].trim = +((val / 127) * 48 - 24).toFixed(1); changed = true;
            } else if (param === 0x69) {
              handledCount++; matched = true;
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].v48 = !!val; changed = true; }
            } else if (param === 0x6A) {
              handledCount++; matched = true;
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].pad = !!val; changed = true; }
            } else if (param === 0x12) {
              handledCount++; matched = true;
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].phase = !!val; changed = true; }
              else if (strip && strip.obj) { strip.obj.phase = !!val; changed = true; }
            } else if (param === 0x13) {
              handledCount++; matched = true;
              const hz = Math.round(20 * Math.pow(100, clamp(val, 0, 127) / 127));
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].lcFreq = hz; changed = true; }
              else if (strip && strip.obj) { strip.obj.lcFreq = hz; changed = true; }
            } else if (param === 0x14) {
              handledCount++; matched = true;
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].lc = !!val; changed = true; }
              else if (strip && strip.obj) { strip.obj.lc = !!val; changed = true; }
            } else if (param === 0x5E) {
              // GRP 1-2 (0x68) / GRP 3-4 (0x69) Modu: 0 = Subgroup, 1 = Mix
              handledCount++; matched = true;
              const bI = midiIdToBusIdx(chId);
              if (bI >= 0 && S.buses && S.buses[bI]) {
                S.buses[bI].grpMode = val ? 'MIX' : 'SUBGROUP';
                changed = true;
              }
            } else if (param === 0x26 && chI >= 0 && S.ch[chI]) {
              handledCount++; matched = true; S.ch[chI].dirOutDb = val <= 0 ? -60 : qu7ToDb(val); changed = true;
            } else if (param === 0x27 && chI >= 0 && S.ch[chI]) {
              handledCount++; matched = true;
              const taps = ['POST-PRE', 'PRE-EQ', 'POST-EQ', 'POST-DLY'];
              S.ch[chI].dirOutTap = taps[val] || 'POST-EQ';
              changed = true;
            } else if (param === 0x40) {
              // 5) DCA Assign (p40)
              handledCount++; matched = true;
              if (chI >= 0 && S.ch[chI] && val < 4) {
                if (!Array.isArray(S.ch[chI].dca)) S.ch[chI].dca = [false, false, false, false];
                S.ch[chI].dca[val] = !!aux;
                changed = true;
              }
            } else if (param === 0x5C) {
              // Mute Group Assign (p5c)
              handledCount++; matched = true;
              if (chI >= 0 && S.ch[chI] && val < 4) {
                if (!Array.isArray(S.ch[chI].mg)) S.ch[chI].mg = [false, false, false, false];
                S.ch[chI].mg[val] = !!aux;
                changed = true;
              }
            } else if (param >= 0x41 && param <= 0x46) {
              // 6) Gate (p41..p46: Att, Rel, Hold, Thr, Depth, IN/OUT)
              handledCount++; matched = true;
              const g = chI >= 0 && S.ch[chI] && S.ch[chI].gate;
              if (g) {
                if (param === 0x46) g.on = !!val;
                else if (param === 0x41) g.att = Math.round((val / 127) * 1000);
                else if (param === 0x42) g.rel = Math.round((val / 127) * 1000);
                else if (param === 0x43) g.hold = Math.round((val / 127) * 1000);
                else if (param === 0x44) g.thr = +((val / 127) * 90 - 72).toFixed(1);
                else if (param === 0x45) g.range = Math.round((val / 127) * 60);
                changed = true;
              }
            } else if (param >= 0x61 && param <= 0x68) {
              // 7) Compressor (p61..p68: Type, Att, Rel, Knee, Ratio, Thr, Makeup, IN/OUT) — CH, LR, MIX/GRP/MTX
              handledCount++; matched = true;
              const c = strip && strip.obj && strip.obj.comp;
              if (c) {
                const types = ['PEAK', 'RMS', 'OPTO', 'PUNCH'];
                if (param === 0x68) c.on = !!val;
                else if (param === 0x61) c.quType = types[val] || 'PEAK';
                else if (param === 0x62) c.att = Math.round((val / 127) * 500);
                else if (param === 0x63) c.rel = Math.round((val / 127) * 500);
                else if (param === 0x64) c.knee = val ? 'SOFT' : 'HARD';
                else if (param === 0x65) c.ratio = +(1 + (val / 127) * 19).toFixed(1);
                else if (param === 0x66) c.thr = +((val / 127) * 64 - 46).toFixed(1);
                else if (param === 0x67) c.makeup = +((val / 127) * 18).toFixed(1);
                changed = true;
              }
            } else if (param === 0x70 || param === 0x71) {
              // 8) 28-Bant Çıkış GEQ (p70: bant kazancı aux=0..27, p71: GEQ IN/OUT)
              handledCount++; matched = true;
              if (strip && strip.obj && NG.ensureGeq28) {
                const g28 = NG.ensureGeq28(strip.obj);
                if (param === 0x71) { g28.on = !!val; changed = true; }
                else if (aux >= 0 && aux < 28) {
                  g28.bands[aux] = +(((clamp(val, 0, 127) - 64) / 63) * 12).toFixed(1);
                  changed = true;
                }
              }
            } else if ((param === 0x48 || param === 0x49) && chId >= QU_CH.fxSndBase && chId < QU_CH.fxSndBase + 4) {
              // 9a) Canlı FX Parametre MIDI NRPN (p=0x48 MSB, p=0x49 LSB, aux=paramId 0..23)
              handledCount++; matched = true;
              const slot = chId - QU_CH.fxSndBase;
              const pId = aux;
              if (pId >= 0 && pId < 24 && Array.isArray(S.fxRack) && S.fxRack[slot]) {
                if (!rx.fx14) rx.fx14 = Object.create(null);
                const k = `${slot}:${pId}`;
                const prev = rx.fx14[k] || { msb: 0, lsb: 0 };
                if (param === 0x48) prev.msb = val & 0x7F;
                else prev.lsb = val & 0x7F;
                rx.fx14[k] = prev;
                const fxSlot = S.fxRack[slot];
                const engKey = getQuFxEngineKey(fxSlot);
                const rng = (QU_FX_PARAM_RANGES[engKey] || QU_FX_PARAM_RANGES.smr)[pId];
                if (rng && rng[1] > rng[0]) {
                  const norm = ((prev.msb << 7) | prev.lsb) / 16383;
                  const u16 = clamp(Math.round(rng[0] + norm * (rng[1] - rng[0])), 0, 0xFFFF);
                  applyQuFxParamToUi(fxSlot, pId, u16);
                  changed = true;
                }
              }
            } else if (param === 0x47 || param === 0x52 || param === 0x54 ||
                (param >= 0x57 && param <= 0x5A) || (param >= 0x6B && param <= 0x6D)) {
              // 9b) Diğer bilinen Qu-24 All Call sistem / kaynak / link / FX tip yardımcı NRPN bayrakları
              handledCount++; matched = true;
            }
            frames.push({
              kind: 'midi-nrpn',
              key: `MIDI_NRPN:ch${hex2(chId)}:p${hex2(param)}`,
              handled: matched,
              summary: `val=0x${hex2(val)} aux=0x${hex2(aux)}`,
              hex: `NRPN ch=${hex2(chId)} p=${hex2(param)} val=${hex2(val)} aux=${hex2(aux)}`
            });
          } else if (d1 === 0x00 || d1 === 0x20) {
            // MIDI Bank Select MSB (0x00) / LSB (0x20) — Sahne Recall öncesi
            if (d1 === 0x00) rx.bankMsb = d2;
            else rx.bankLsb = d2;
            handledCount++;
            frames.push({ kind: 'midi-cc', key: `MIDI_CC:${hex2(d1)}`, handled: true, summary: `bank=${d2}`, hex: `${hex2(st)} ${hex2(d1)} ${hex2(d2)}` });
          } else {
            frames.push({ kind: 'midi-cc', key: `MIDI_CC:${hex2(d1)}`, handled: false, summary: `val=0x${hex2(d2)}`, hex: `${hex2(st)} ${hex2(d1)} ${hex2(d2)}` });
          }
          return;
        }
        if (type === 0xC0) {
          // MIDI Program Change -> Qu-24 Sahne Recall (1..100)
          const scn1 = clamp((d1 | 0) + 1, 1, 100);
          if (S) {
            if (!S.qu24) S.qu24 = {};
            S.qu24.activeScene = scn1;
            if (!S.hwSnapState) S.hwSnapState = { index: scn1, names: Array.from({ length: 100 }, () => '') };
            S.hwSnapState.index = scn1;
            changed = true;
          }
          handledCount++;
          events.push(`SCENE=${scn1}`);
          frames.push({ kind: 'midi-pc', key: `MIDI_PC:${hex2(st)}`, handled: true, summary: `scene=${scn1}`, hex: `${hex2(st)} ${hex2(d1)}` });
        }
      };

      const applySysex = (buf) => {
        let matched = false;
        let sum = '';
        if (buf.length >= 11 && buf[1] === 0x00 && buf[2] === 0x00 && buf[3] === 0x1A && buf[4] === 0x50 && buf[5] === 0x11) {
          const cmd = buf[9];
          // 0x02: Tüm şerit isimleri (CH1..24, ST1..3, LR, MIX/GRP/MTX, DCA 1..4, MG 1..4, FX1..4)
          if (cmd === 0x02 && buf.length > 11) {
            handledCount++;
            const chId = buf[10];
            let nm = '';
            for (let i = 11; i < buf.length - 1; i++) {
              if (buf[i] === 0) break;
              if (buf[i] >= 32 && buf[i] < 127) nm += String.fromCharCode(buf[i]);
            }
            nm = nm.trim();
            sum = `chId=0x${hex2(chId)} "${nm}"`;
            const chI = midiIdToChIdx(chId);
            if (chI >= 0 && S.ch && S.ch[chI]) {
              if (nm) { S.ch[chI].name = nm; changed = true; events.push(`CH${chI + 1} NAME="${nm}"`); }
              matched = true;
            } else {
              const bI = midiIdToBusIdx(chId);
              if (bI >= 0 && S.buses && S.buses[bI]) {
                if (nm) { S.buses[bI].name = nm; changed = true; events.push(`${QU_BUS_NAMES[bI]} NAME="${nm}"`); }
                matched = true;
              } else if (chId >= QU_CH.dcaBase && chId < QU_CH.dcaBase + 4) {
                const dI = chId - QU_CH.dcaBase;
                if (!Array.isArray(G.dcaNames)) G.dcaNames = ['DCA 1', 'DCA 2', 'DCA 3', 'DCA 4'];
                if (nm) { G.dcaNames[dI] = nm; changed = true; events.push(`DCA${dI + 1} NAME="${nm}"`); }
                matched = true;
              } else if (chId >= QU_CH.mgBase && chId < QU_CH.mgBase + 4) {
                const mI = chId - QU_CH.mgBase;
                if (!Array.isArray(G.mgNames)) G.mgNames = ['MG 1', 'MG 2', 'MG 3', 'MG 4'];
                if (nm) { G.mgNames[mI] = nm; changed = true; }
                matched = true;
              } else if (chId === QU_CH.lr) {
                if (S.mainLr && nm) { S.mainLr.name = nm; changed = true; }
                matched = true;
              } else if (chId >= QU_CH.fxSndBase && chId < QU_CH.fxSndBase + 4) {
                const fi = chId - QU_CH.fxSndBase;
                if (nm && Array.isArray(S.fxRack) && S.fxRack[fi]) { S.fxRack[fi].sendName = nm; changed = true; }
                matched = true;
              } else if (chId >= QU_CH.fxRetBase && chId < QU_CH.fxRetBase + 4) {
                const fi = chId - QU_CH.fxRetBase;
                if (nm && Array.isArray(S.fxReturns) && S.fxReturns[fi]) { S.fxReturns[fi].name = nm; changed = true; }
                matched = true;
              }
            }
          } else if (cmd === 0x11 || cmd === 0x14) {
            // 0x11: Sistem / Sahne Durumu, 0x14: All Call Sonu
            handledCount++;
            matched = true;
            if (cmd === 0x14) { sum = 'ALL_CALL_END'; events.push('ALL_CALL_END'); }
          }
        }
        frames.push({
          kind: 'midi-sysex',
          key: `MIDI_SYSEX:${buf.length > 10 ? hex2(buf[9]) + ':' + hex2(buf[10]) : 'len' + buf.length}`,
          handled: matched,
          summary: sum || `len=${buf.length}`,
          hex: toHex(buf.slice(0, 32))
        });
      };

      for (let i = 0; i < u8.length; i++) {
        const b = u8[i];
        if (b >= 0xF8) { handledCount++; continue; } // Active Sensing (0xFE) / Clock
        if (b === 0xF0) { rx.inSysex = true; rx.sysex = [0xF0]; continue; }
        if (b === 0xF7) {
          if (rx.inSysex) { rx.sysex.push(0xF7); applySysex(rx.sysex); rx.inSysex = false; rx.sysex = []; }
          continue;
        }
        if (rx.inSysex) { rx.sysex.push(b); continue; }
        if (b & 0x80) {
          rx.status = b;
          rx.data = [];
          continue;
        }
        if (!rx.status) continue;
        rx.data.push(b);
        const type = rx.status & 0xF0;
        const need = (type === 0xC0 || type === 0xD0) ? 1 : 2;
        if (rx.data.length >= need) {
          applyMidiMsg(rx.status, rx.data[0], rx.data[1] || 0);
          rx.data = [];
        }
      }

      return { changed, handled: handledCount > 0, events, frames };
    },

    /* ---- İlk Senkronizasyon (All Call + İsim Sorguları) ---- */
    buildSyncWave1() {
      return [this.handshakeCmd()];
    },
    buildSyncWave2() {
      const cmds = [];
      for (let i = 0; i < 24; i++) {
        cmds.push(wrap(`ch/${i + 1}/get-name`, buildSysex([0x01, QU_CH.monoBase + i]), `GET NAME CH${i + 1}`));
      }
      for (let i = 0; i < 3; i++) {
        cmds.push(wrap(`st/${i + 1}/get-name`, buildSysex([0x01, QU_CH.stBase + i]), `GET NAME ST${i + 1}`));
      }
      for (let b = 0; b < QU_CH.buses.length; b++) {
        cmds.push(wrap(`bus/${b + 1}/get-name`, buildSysex([0x01, QU_CH.buses[b]]), `GET NAME ${QU_BUS_NAMES[b]}`));
      }
      return cmds;
    },
    buildFullRefreshCmds(localUdpPort) {
      const native51326 = [
        hexToU8('7f0402000001'),
        hexToU8('7f0402000d00'),
        hexToU8('7f0402000200'),
        hexToU8('7f0402000f00'),
        hexToU8('7f0402000700'),
        hexToU8('7f0402000600'),
        hexToU8('7f0404001b640000'),
        hexToU8('7f0404001a640000'),
        hexToU8('7f04040019640000')
      ];
      if (localUdpPort >= 1024) {
        const p = localUdpPort & 0xFFFF;
        native51326.unshift(new Uint8Array([0x7F, 0x00, 0x02, 0x00, p & 0xFF, (p >> 8) & 0xFF]));
      }
      return {
        native51326: native51326.map((bytes, i) => wrap(`native/refresh/${i}`, bytes, '51326 REFRESH', { native51326: true })),
        midi51325: [this.handshakeCmd(), ...this.buildSyncWave2()]
      };
    }
  };

  NG.qu24 = drv;
  if (NG.Drivers) NG.Drivers.register('qu24', drv);
}

createQu24Driver();
})();
