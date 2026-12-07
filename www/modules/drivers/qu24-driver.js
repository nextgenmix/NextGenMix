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

// Allen & Heath Qu-24 Tam iLive RackExtra FX Fabrika (ROM) Kütüphanesi (36 Preset · 7 Ana Motor)
const QU24_FX_CATALOG = [
  // ---- 1) SMR LIVE · EMT PLATE (3) ----
  { id: 0,  cat: 'REVERB', name: 'SMR LIVE · EMT 250',      sub: 'EMT MODEL · VINTAGE',    color: '#a865ff', kind: 'reverb', defMode: 'SEND',   preset: 'EMT 250',         main: 2.2, p1: 24,  p2: 6400, p3: 85, damp: 48, lc: 150, width: 100 },
  { id: 1,  cat: 'REVERB', name: 'SMR LIVE · EMT VOCAL',    sub: 'EMT MODEL · VOCAL PLATE',color: '#b478ff', kind: 'reverb', defMode: 'SEND',   preset: 'EMT Vocal Plate', main: 1.9, p1: 20,  p2: 8200, p3: 88, damp: 34, lc: 160, width: 100 },
  { id: 2,  cat: 'REVERB', name: 'SMR LIVE · EMT BRIGHT',   sub: 'EMT MODEL · BRIGHT',     color: '#c08dff', kind: 'reverb', defMode: 'SEND',   preset: 'EMT Bright',      main: 2.0, p1: 18,  p2: 10500,p3: 86, damp: 22, lc: 180, width: 100 },

  // ---- 2) SMR LIVE · HALL (5) ----
  { id: 3,  cat: 'REVERB', name: 'SMR LIVE · HALL 480',     sub: 'HALL MODEL · FLAGSHIP',  color: '#c97aff', kind: 'reverb', defMode: 'SEND',   preset: 'Hall 480',        main: 2.8, p1: 32,  p2: 7200, p3: 90, damp: 42, lc: 130, width: 100 },
  { id: 4,  cat: 'REVERB', name: 'SMR LIVE · HALL 481 LIVE',sub: 'HALL MODEL · LIVE STAGE',color: '#bc6bff', kind: 'reverb', defMode: 'SEND',   preset: 'Hall 481 Live',   main: 2.5, p1: 28,  p2: 7600, p3: 88, damp: 38, lc: 140, width: 100 },
  { id: 5,  cat: 'REVERB', name: 'SMR LIVE · CONCERT HALL', sub: 'HALL MODEL · SYMPHONIC', color: '#9b59b6', kind: 'reverb', defMode: 'SEND',   preset: 'Concert Hall',    main: 3.1, p1: 36,  p2: 6800, p3: 90, damp: 44, lc: 120, width: 100 },
  { id: 6,  cat: 'REVERB', name: 'SMR LIVE · WARM HALL',    sub: 'HALL MODEL · DARK WARM', color: '#8e44ad', kind: 'reverb', defMode: 'SEND',   preset: 'Warm Hall',       main: 2.4, p1: 26,  p2: 5200, p3: 86, damp: 58, lc: 110, width: 95 },
  { id: 7,  cat: 'REVERB', name: 'SMR LIVE · ARENA / CATH', sub: 'HALL MODEL · HUGE SPACE',color: '#7d3c98', kind: 'reverb', defMode: 'SEND',   preset: 'Arena Cathedral', main: 4.2, p1: 48,  p2: 5800, p3: 94, damp: 52, lc: 130, width: 100 },

  // ---- 3) SMR LIVE · CLASSIC PLATE / CHAMBER (3) ----
  { id: 8,  cat: 'REVERB', name: 'SMR LIVE · LARGE PLATE',  sub: 'CLASSIC · VOCAL & SAZ',  color: '#3498db', kind: 'reverb', defMode: 'SEND',   preset: 'Large Plate',     main: 2.1, p1: 22,  p2: 8600, p3: 88, damp: 32, lc: 150, width: 100 },
  { id: 9,  cat: 'REVERB', name: 'SMR LIVE · CHAMBER',      sub: 'CLASSIC · LIVE CHAMBER', color: '#2980b9', kind: 'reverb', defMode: 'SEND',   preset: 'Live Chamber',    main: 1.7, p1: 16,  p2: 7400, p3: 84, damp: 40, lc: 130, width: 95 },
  { id: 10, cat: 'REVERB', name: 'SMR LIVE · RICH VERB',    sub: 'CLASSIC · STRINGS/PIANO',color: '#5dade2', kind: 'reverb', defMode: 'SEND',   preset: 'Rich Verb',       main: 2.6, p1: 30,  p2: 8000, p3: 90, damp: 36, lc: 120, width: 100 },

  // ---- 4) SMR LIVE · ROOM (3) ----
  { id: 11, cat: 'REVERB', name: 'SMR LIVE · WOOD ROOM',    sub: 'ROOM MODEL · NATURAL',   color: '#7c8cff', kind: 'reverb', defMode: 'SEND',   preset: 'Wood Room',       main: 1.1, p1: 12,  p2: 7800, p3: 80, damp: 35, lc: 110, width: 95 },
  { id: 12, cat: 'REVERB', name: 'SMR LIVE · DRUM ROOM',    sub: 'ROOM MODEL · PUNCHY',    color: '#6375ff', kind: 'reverb', defMode: 'SEND',   preset: 'Drum Room',       main: 0.9, p1: 10,  p2: 6800, p3: 82, damp: 42, lc: 100, width: 100 },
  { id: 13, cat: 'REVERB', name: 'SMR LIVE · AMBIENCE',     sub: 'ROOM MODEL · SHORT AIR', color: '#8f9eff', kind: 'reverb', defMode: 'SEND',   preset: 'Small Ambience',  main: 0.6, p1: 8,   p2: 9200, p3: 75, damp: 28, lc: 150, width: 90 },

  // ---- 5) GATED VERB (4 — INSERT & SEND DESTEKLİ) ----
  { id: 14, cat: 'REVERB', name: 'GATED VERB · 80s SNARE',  sub: 'GATED · SNARE INSERT',   color: '#e066ff', kind: 'reverb', defMode: 'INSERT', preset: '80s Snare',       main: 0.7, p1: 10,  p2: 7000, p3: 95, damp: 25, lc: 140, width: 100 },
  { id: 15, cat: 'REVERB', name: 'GATED VERB · POWERBOX',   sub: 'GATED · HEAVY DRUMS',    color: '#d94dff', kind: 'reverb', defMode: 'INSERT', preset: 'Powerbox',        main: 0.85,p1: 14,  p2: 6200, p3: 92, damp: 30, lc: 120, width: 100 },
  { id: 16, cat: 'REVERB', name: 'GATED VERB · PANNED',     sub: 'GATED · STEREO PAN',     color: '#cc33ff', kind: 'reverb', defMode: 'SEND',   preset: 'Panned Gate',     main: 0.95,p1: 16,  p2: 7500, p3: 88, damp: 28, lc: 150, width: 120 },
  { id: 17, cat: 'REVERB', name: 'GATED VERB · TIGHT DRUM', sub: 'GATED · SHORT TOM/SNARE',color: '#b829e6', kind: 'reverb', defMode: 'INSERT', preset: 'Tight Drum',      main: 0.45,p1: 6,   p2: 8000, p3: 90, damp: 20, lc: 160, width: 95 },

  // ---- 6) STEREO TAP DELAY (8 — GLOBAL TAP TEMPO DESTEKLİ) ----
  { id: 18, cat: 'DELAY',  name: 'TAP DELAY · DELAY VOCAL', sub: 'VOCAL ECHO · TAP TEMPO', color: '#2ee673', kind: 'delay',  defMode: 'SEND',   preset: 'Delay Vocal',     main: 380, p1: 34,  p2: 5200, p3: 75, damp: 40, lc: 220, width: 100 },
  { id: 19, cat: 'DELAY',  name: 'TAP DELAY · 1/4 NOTE',    sub: 'QUARTER SYNC · TAP',     color: '#28d166', kind: 'delay',  defMode: 'SEND',   preset: '1/4 Tap',         main: 500, p1: 32,  p2: 5600, p3: 78, damp: 38, lc: 200, width: 100 },
  { id: 20, cat: 'DELAY',  name: 'TAP DELAY · DOTTED 1/8',  sub: 'RHYTHMIC · BALLAD/POP',  color: '#22c25d', kind: 'delay',  defMode: 'SEND',   preset: 'Dotted 1/8',      main: 375, p1: 40,  p2: 5400, p3: 80, damp: 36, lc: 210, width: 100 },
  { id: 21, cat: 'DELAY',  name: 'TAP DELAY · PING PONG',   sub: 'STEREO L↔R BOUNCE',      color: '#26d6a1', kind: 'delay',  defMode: 'SEND',   preset: 'Ping Pong',       main: 420, p1: 42,  p2: 5800, p3: 80, damp: 36, lc: 200, width: 110 },
  { id: 22, cat: 'DELAY',  name: 'TAP DELAY · SLAPBACK',    sub: 'SHORT VINTAGE SLAP',     color: '#1abc9c', kind: 'delay',  defMode: 'SEND',   preset: 'Slapback',        main: 125, p1: 14,  p2: 4600, p3: 72, damp: 45, lc: 260, width: 85 },
  { id: 23, cat: 'DELAY',  name: 'TAP DELAY · STEREO HAAS', sub: 'WIDE MICRO DELAY',       color: '#16a085', kind: 'delay',  defMode: 'INSERT', preset: 'Stereo Haas',     main: 24,  p1: 4,   p2: 9500, p3: 65, damp: 15, lc: 120, width: 130 },
  { id: 24, cat: 'DELAY',  name: 'TAP DELAY · LONG DUB',    sub: 'HIGH FEEDBACK ECHO',     color: '#10b981', kind: 'delay',  defMode: 'SEND',   preset: 'Long Dub',        main: 620, p1: 64,  p2: 3800, p3: 82, damp: 58, lc: 280, width: 100 },
  { id: 25, cat: 'DELAY',  name: 'TAP DELAY · WARM TAPE',   sub: 'ANALOG TAPE FILTER',     color: '#34d399', kind: 'delay',  defMode: 'SEND',   preset: 'Warm Tape',       main: 440, p1: 38,  p2: 3600, p3: 78, damp: 62, lc: 250, width: 95 },

  // ---- 7) ADT, CHORUS, SYMPHONIC, FLANGER & PHASER (10) ----
  { id: 26, cat: 'MOD',    name: 'ADT · CLASSIC',           sub: 'AUTO DOUBLE TRACKER',    color: '#1ec8ff', kind: 'mod',    defMode: 'SEND',   preset: 'ADT Classic',     main: 46,  p1: 28,  p2: 7600, p3: 82, damp: 20, lc: 100, width: 100 },
  { id: 27, cat: 'MOD',    name: 'ADT · VOCAL THICKENER',   sub: 'DOUBLE LEAD VOCAL',      color: '#38bdf8', kind: 'mod',    defMode: 'SEND',   preset: 'Vocal Thickener', main: 38,  p1: 22,  p2: 8200, p3: 76, damp: 18, lc: 120, width: 110 },
  { id: 28, cat: 'MOD',    name: 'ADT · WIDE GUITAR / SAZ', sub: 'STEREO INST DOUBLER',    color: '#0ea5e9', kind: 'mod',    defMode: 'INSERT', preset: 'Wide Doubler',    main: 52,  p1: 30,  p2: 7200, p3: 70, damp: 22, lc: 110, width: 125 },
  { id: 29, cat: 'MOD',    name: 'SYMPHONIC VOX',           sub: 'iLIVE SYMPHONIC CHORUS', color: '#34d1ff', kind: 'mod',    defMode: 'SEND',   preset: 'SymphonicVox',    main: 58,  p1: 35,  p2: 8400, p3: 85, damp: 18, lc: 90,  width: 115 },
  { id: 30, cat: 'MOD',    name: 'SYMPHONY STRINGS',        sub: 'LUSH ORCHESTRAL CHORUS', color: '#60a5fa', kind: 'mod',    defMode: 'SEND',   preset: 'SymphonyStrings', main: 64,  p1: 26,  p2: 9000, p3: 88, damp: 15, lc: 80,  width: 120 },
  { id: 31, cat: 'MOD',    name: 'CHORUS · CLASSIC',        sub: '80s WARM ENSEMBLE',      color: '#00b4d8', kind: 'mod',    defMode: 'SEND',   preset: 'Classic Chorus',  main: 52,  p1: 40,  p2: 7200, p3: 80, damp: 22, lc: 100, width: 100 },
  { id: 32, cat: 'MOD',    name: 'FLANGER · VINTAGE JET',   sub: 'CLASSIC STUDIO FLANGE',  color: '#ff9f1c', kind: 'mod',    defMode: 'SEND',   preset: 'Vintage Jet',     main: 62,  p1: 48,  p2: 6800, p3: 78, damp: 25, lc: 120, width: 100 },
  { id: 33, cat: 'MOD',    name: 'FLANGER · AMBIENT SWEEP', sub: 'SUBTLE STEREO FLANGE',   color: '#ffb74d', kind: 'mod',    defMode: 'SEND',   preset: 'Ambient Flange',  main: 42,  p1: 24,  p2: 7800, p3: 72, damp: 20, lc: 110, width: 115 },
  { id: 34, cat: 'MOD',    name: 'PHASER · 12-STAGE WARM',  sub: 'CLASSIC 12-STAGE PHASE', color: '#f39c12', kind: 'mod',    defMode: 'SEND',   preset: '12-Stage Phase',  main: 56,  p1: 42,  p2: 6400, p3: 80, damp: 20, lc: 110, width: 100 },
  { id: 35, cat: 'MOD',    name: 'PHASER · ZERO-DEPTH',     sub: 'MANUAL OFFSET SWEEP',    color: '#e67e22', kind: 'mod',    defMode: 'INSERT', preset: 'Zero-Depth',      main: 48,  p1: 30,  p2: 6000, p3: 75, damp: 22, lc: 100, width: 100 }
];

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
      const id = kind === 'ch' ? chIdxToMidiId(idx0) : (kind === 'main' ? QU_CH.lr : busIdxToMidiId(idx0));
      const maxMs = kind === 'ch' ? 85 : 170;
      const out = [];
      if (typeof on === 'boolean') out.push(wrap(`${kind}/${idx0 + 1}/dly/on`, buildNrpn(id, 0x24, on ? 1 : 0, 0x07), on ? 'DLY IN' : 'DLY OFF'));
      if (typeof ms === 'number') {
        const v = clamp(Math.round((clamp(ms, 0, maxMs) / maxMs) * 127), 0, 127);
        out.push(wrap(`${kind}/${idx0 + 1}/dly/ms`, buildNrpn(id, 0x25, v, 0x07), `${ms.toFixed(1)} ms`));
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
      if (typeof p.f === 'number') out.push(this.cmdChEqBand(idx0, bIdx0, 'f', p.f));
      if (typeof p.q === 'number') out.push(this.cmdChEqBand(idx0, bIdx0, 'q', p.q));
      if (typeof p.g === 'number') out.push(this.cmdChEqBand(idx0, bIdx0, 'g', p.g));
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
      if ('on' in p) out.push(this.cmdChComp(idx0, 'on', !!p.on, id));
      if ('thr' in p) out.push(this.cmdChComp(idx0, 'thr', p.thr, id));
      if ('ratio' in p) out.push(this.cmdChComp(idx0, 'rat', p.ratio, id));
      if ('att' in p) out.push(this.cmdChComp(idx0, 'atk', p.att, id));
      if ('rel' in p) out.push(this.cmdChComp(idx0, 'rel', p.rel, id));
      if ('makeup' in p) out.push(this.cmdChComp(idx0, 'makeup', p.makeup, id));
      if ('knee' in p) out.push(this.cmdChComp(idx0, 'knee', p.knee === 'SOFT' ? 1 : 0, id));
      if ('quType' in p) out.push(this.cmdChComp(idx0, 'type', p.quType, id));
      return out;
    },
    cmdDucker(kind, idx0, p) {
      const out = [];
      if (!p) return out;
      const id = kind === 'ch' ? chIdxToMidiId(idx0) : busIdxToMidiId(idx0);
      const spdMap = { FAST: 0, MED: 1, SLOW: 2 };
      const pfx = `${kind}/${idx0 + 1}/ducker`;
      if ('on' in p) out.push(wrap(`${pfx}/on`, buildNrpn(id, 0x4A, p.on ? 1 : 0, 0x07), p.on ? 'DUCK IN' : 'DUCK OFF'));
      if ('gang' in p) out.push(wrap(`${pfx}/gang`, buildNrpn(id, 0x4B, p.gang ? 1 : 0, 0x07), p.gang ? 'GANG' : 'SINGLE'));
      if ('thr' in p) {
        const v = clamp(Math.round(((p.thr + 72) / 90) * 127), 0, 127);
        out.push(wrap(`${pfx}/thr`, buildNrpn(id, 0x4C, v, 0x07), `THR ${Math.round(p.thr)} dB`));
      }
      if ('depth' in p) {
        const v = clamp(Math.round((clamp(p.depth, 0, 60) / 60) * 127), 0, 127);
        out.push(wrap(`${pfx}/depth`, buildNrpn(id, 0x4D, v, 0x07), `DEPTH -${Math.round(p.depth)} dB`));
      }
      if ('att' in p) out.push(wrap(`${pfx}/att`, buildNrpn(id, 0x4E, spdMap[p.att] ?? 0, 0x07), `ATT ${p.att}`));
      if ('hold' in p) out.push(wrap(`${pfx}/hold`, buildNrpn(id, 0x4F, spdMap[p.hold] ?? 1, 0x07), `HOLD ${p.hold}`));
      if ('rel' in p) out.push(wrap(`${pfx}/rel`, buildNrpn(id, 0x51, spdMap[p.rel] ?? 1, 0x07), `REL ${p.rel}`));
      if ('trigger' in p) {
        let tid = QU_CH.monoBase;
        const mCh = String(p.trigger || '').match(/^CH(\d+)$/i);
        const mSt = String(p.trigger || '').match(/^ST(\d+)$/i);
        const mBus = String(p.trigger || '').match(/^BUS(\d+)$/i);
        if (mCh) tid = QU_CH.monoBase + clamp(+mCh[1] - 1, 0, 23);
        else if (mSt) tid = QU_CH.stBase + clamp(+mSt[1] - 1, 0, 2);
        else if (mBus) tid = busIdxToMidiId(+mBus[1] - 1);
        out.push(wrap(`${pfx}/trig`, buildNrpn(id, 0x52, tid & 0x7F, 0x07), `TRIG ${p.trigger}`));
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
      const dest = num >= 1 && num <= 11 ? busIdxToMidiId(num - 1) : QU_CH.fxSndBase;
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
      const id = chIdxToMidiId(chIdx0);
      return wrap(`ch/${chIdx0 + 1}/fader`, buildNrpn(id, 0x17, dbToQu7(db), 0x07), `${db <= -95 ? '-inf' : db.toFixed(1)} dB`);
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
    cmdChEqBand(chIdx0, bandIdx0, prop, val) {
      const id = chIdxToMidiId(chIdx0);
      const b = clamp(bandIdx0 | 0, 0, 3);
      // Qu PEQ NRPN: band 0..3 -> Freq (0x01 + b*3), Width (0x02 + b*3), Gain (0x03 + b*3)
      let paramId = 0x01 + b * 3;
      let v = 64;
      if (prop === 'f') {
        paramId = 0x01 + b * 3;
        v = clamp(Math.round((Math.log(clamp(val, 20, 20000) / 20) / Math.log(1000)) * 127), 0, 127);
      } else if (prop === 'q') {
        paramId = 0x02 + b * 3;
        v = clamp(Math.round((Math.log(clamp(val, 0.3, 10) / 0.3) / Math.log(10 / 0.3)) * 127), 0, 127);
      } else {
        paramId = 0x03 + b * 3;
        v = clamp(Math.round(((clamp(val, -15, 15) + 15) / 30) * 127), 0, 127);
      }
      return wrap(`ch/${chIdx0 + 1}/peq/${b + 1}/${prop}`, buildNrpn(id, paramId, v, 0x07), `${prop}=${val}`);
    },
    cmdChGate(chIdx0, prop, val) {
      const id = chIdxToMidiId(chIdx0);
      const map = { on: 0x46, thr: 0x41, range: 0x42, atk: 0x43, hold: 0x44, rel: 0x45 };
      const pid = map[prop] || 0x41;
      let v = 0;
      if (prop === 'on') v = val ? 1 : 0;
      else if (prop === 'thr') v = clamp(Math.round(((val + 72) / 90) * 127), 0, 127);
      else if (prop === 'range') v = clamp(Math.round((val / 60) * 127), 0, 127);
      else v = clamp(Math.round((val / 1000) * 127), 0, 127);
      return wrap(`ch/${chIdx0 + 1}/gate/${prop}`, buildNrpn(id, pid, v, 0x07), `${prop}=${val}`);
    },
    cmdChComp(chIdx0, prop, val, overrideId) {
      const id = (typeof overrideId === 'number') ? overrideId : chIdxToMidiId(chIdx0);
      const map = { on: 0x66, thr: 0x61, rat: 0x62, atk: 0x63, rel: 0x64, makeup: 0x65, knee: 0x67, type: 0x68 };
      const pid = map[prop] || 0x61;
      const typeMap = { PEAK: 0, RMS: 1, OPTO: 2, PUNCH: 3 };
      let v = 0;
      if (prop === 'on') v = val ? 1 : 0;
      else if (prop === 'knee') v = val ? 1 : 0;
      else if (prop === 'type') v = typeMap[String(val || 'PEAK').toUpperCase()] ?? 0;
      else if (prop === 'thr') v = clamp(Math.round(((val + 46) / 64) * 127), 0, 127);
      else if (prop === 'rat') v = clamp(Math.round(((val - 1) / 19) * 127), 0, 127);
      else if (prop === 'makeup') v = clamp(Math.round((val / 24) * 127), 0, 127);
      else v = clamp(Math.round((val / 500) * 127), 0, 127);
      return wrap(`ch/${chIdx0 + 1}/comp/${prop}`, buildNrpn(id, pid, v, 0x07), `${prop}=${val}`);
    },
    cmdChBusSend(chIdx0, busIdx0, db) {
      const id = chIdxToMidiId(chIdx0);
      const dest = busIdxToMidiId(busIdx0);
      return wrap(`ch/${chIdx0 + 1}/mix/${busIdx0 + 1}`, buildNrpn(id, 0x20, dbToQu7(db), dest), `${QU_BUS_NAMES[busIdx0] || 'MIX'} ${db <= -95 ? '-inf' : db.toFixed(1)} dB`);
    },
    cmdChBusSendOn(chIdx0, busIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      const dest = busIdxToMidiId(busIdx0);
      return wrap(`ch/${chIdx0 + 1}/mix/${busIdx0 + 1}/on`, buildNrpn(id, 0x55, on ? 1 : 0, dest), on ? 'ON' : 'OFF');
    },
    cmdChFxSend(chIdx0, fxIdx0, db) {
      const id = chIdxToMidiId(chIdx0);
      const dest = QU_CH.fxSndBase + clamp(fxIdx0 | 0, 0, 3);
      return wrap(`ch/${chIdx0 + 1}/fx/${fxIdx0 + 1}`, buildNrpn(id, 0x20, dbToQu7(db), dest), `FX${fxIdx0 + 1} ${db <= -95 ? '-inf' : db.toFixed(1)} dB`);
    },
    cmdChName(chIdx0, name) {
      const id = chIdxToMidiId(chIdx0);
      const clean = String(name || '').slice(0, 6);
      const ascii = Array.from(clean).map(ch => ch.charCodeAt(0) & 0x7F);
      return wrap(`ch/${chIdx0 + 1}/name`, buildSysex([0x02, id, ...ascii, 0x00]), clean);
    },
    cmdChInputSource(chIdx0, srcMode) {
      // 0 = Local XLR, 1 = dSNAKE, 2 = USB (Qu-Drive / USB-B)
      const id = chIdxToMidiId(chIdx0);
      const code = srcMode === 'usb' || srcMode === 2 ? 2 : (srcMode === 'dsnake' || srcMode === 1 ? 1 : 0);
      return wrap(`ch/${chIdx0 + 1}/source`, buildNrpn(id, 0x32, code, 0x07), code === 2 ? 'USB' : (code === 1 ? 'dSNAKE' : 'LOCAL'));
    },
    cmdQuGlobalUsbSource(mode) {
      // 0 = Qu-Drive (ön panel USB disk), 1 = USB-B Streaming (PC / DAW)
      const isUsbB = mode === 'usbb' || mode === 1;
      return wrap('qu/global-usb', buildNrpn(0x67, 0x33, isUsbB ? 1 : 0, 0x07), isUsbB ? 'USB-B PC' : 'Qu-Drive');
    },

    /* ---- Çıkışlar: Main LR, Mix 1-10, Grp 1-4, Matrix 1-4, FX ---- */
    cmdLrFader(db) {
      return wrap('lr/fader', buildNrpn(QU_CH.lr, 0x17, dbToQu7(db), 0x07), `${db <= -95 ? '-inf' : db.toFixed(1)} dB`);
    },
    cmdLrMute(muted) {
      return wrap('lr/mute', buildMute(QU_CH.lr, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },
    cmdBusFader(busIdx0, db) {
      const id = busIdxToMidiId(busIdx0);
      return wrap(`mix/${busIdx0 + 1}/fader`, buildNrpn(id, 0x17, dbToQu7(db), 0x07), `${QU_BUS_NAMES[busIdx0]} ${db <= -95 ? '-inf' : db.toFixed(1)} dB`);
    },
    cmdBusMute(busIdx0, muted) {
      const id = busIdxToMidiId(busIdx0);
      return wrap(`mix/${busIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },
    cmdFxSendFader(fxIdx0, db) {
      const id = QU_CH.fxSndBase + clamp(fxIdx0 | 0, 0, 3);
      return wrap(`fxsend/${fxIdx0 + 1}/fader`, buildNrpn(id, 0x17, dbToQu7(db), 0x07), `${db <= -95 ? '-inf' : db.toFixed(1)} dB`);
    },
    cmdFxSendMute(fxIdx0, muted) {
      const id = QU_CH.fxSndBase + clamp(fxIdx0 | 0, 0, 3);
      return wrap(`fxsend/${fxIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },
    cmdFxRetFader(fxIdx0, db) {
      const id = QU_CH.fxRetBase + clamp(fxIdx0 | 0, 0, 3);
      return wrap(`fxret/${fxIdx0 + 1}/fader`, buildNrpn(id, 0x17, dbToQu7(db), 0x07), `${db <= -95 ? '-inf' : db.toFixed(1)} dB`);
    },
    cmdFxRetMute(fxIdx0, muted) {
      const id = QU_CH.fxRetBase + clamp(fxIdx0 | 0, 0, 3);
      return wrap(`fxret/${fxIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },

    /* ---- 4 DCA & 4 Mute Group ---- */
    cmdDcaFader(dcaIdx0, db) {
      const id = QU_CH.dcaBase + clamp(dcaIdx0 | 0, 0, 3);
      return wrap(`dca/${dcaIdx0 + 1}/fader`, buildNrpn(id, 0x17, dbToQu7(db), 0x07), `DCA${dcaIdx0 + 1} ${db <= -95 ? '-inf' : db.toFixed(1)} dB`);
    },
    cmdDcaMute(dcaIdx0, muted) {
      const id = QU_CH.dcaBase + clamp(dcaIdx0 | 0, 0, 3);
      return wrap(`dca/${dcaIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MUTE ON' : 'MUTE OFF');
    },
    cmdChDcaAssign(chIdx0, dcaIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      return wrap(`ch/${chIdx0 + 1}/dca/${dcaIdx0 + 1}`, buildNrpn(id, 0x40, on ? 1 : 0, QU_CH.dcaBase + clamp(dcaIdx0 | 0, 0, 3)), on ? 'ASSIGN' : 'OFF');
    },
    cmdMgMute(mgIdx0, muted) {
      const id = QU_CH.mgBase + clamp(mgIdx0 | 0, 0, 3);
      return wrap(`mg/${mgIdx0 + 1}/mute`, buildMute(id, !!muted), muted ? 'MG ON' : 'MG OFF');
    },
    cmdChMgAssign(chIdx0, mgIdx0, on) {
      const id = chIdxToMidiId(chIdx0);
      return wrap(`ch/${chIdx0 + 1}/mg/${mgIdx0 + 1}`, buildNrpn(id, 0x5C, on ? 1 : 0, QU_CH.mgBase + clamp(mgIdx0 | 0, 0, 3)), on ? 'ASSIGN' : 'OFF');
    },

    /* ---- Qu-24 100 Sahne Recall (Program Change 0..99) ---- */
    cmdSnapshotLoad(idx1) {
      const ch = getMidiCh();
      const s = clamp((idx1 | 0) - 1, 0, 99);
      const bytes = new Uint8Array([0xB0 | ch, 0x00, 0x00, 0xC0 | ch, s]);
      return wrap(`scene/recall/${s + 1}`, bytes, `SCENE ${s + 1}`);
    },

    /* ---- Qu-24 Çıkış 28-Bant GEQ (LR / MIX 1-10 / GRP 1-4 / MTX 1-4 · NRPN 0x70 / 0x71) ---- */
    cmdOutGeqOn(kind, idx0, on) {
      const id = kind === 'main' ? QU_CH.lr : busIdxToMidiId(idx0);
      const lbl = kind === 'main' ? 'lr' : `mix/${idx0 + 1}`;
      return wrap(`${lbl}/geq28/on`, buildNrpn(id, 0x71, on ? 1 : 0, 0x07), on ? 'GEQ28 IN' : 'GEQ28 OUT');
    },
    cmdOutGeqBand(kind, idx0, bandIdx0, db) {
      const id = kind === 'main' ? QU_CH.lr : busIdxToMidiId(idx0);
      const b = clamp(bandIdx0 | 0, 0, 27);
      const v = clamp(Math.round(((clamp(db, -12, 12) + 12) / 24) * 127), 0, 127);
      const lbl = kind === 'main' ? 'lr' : `mix/${idx0 + 1}`;
      return wrap(`${lbl}/geq28/b${b + 1}`, buildNrpn(id, 0x70, v, b), `B${b + 1} ${db > 0 ? '+' : ''}${db.toFixed(1)} dB`);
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
        // 5. 100 Sahne adı sorgusu (7f 16 ...)
        hexToU8('7f0402000600')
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

    parseNativeTcp(u8, S, G) {
      const out = { changed: false, quUdpPort: 0, firmware: '', events: [] };
      if (!u8 || !u8.length) return out;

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
          if (pos + 4 > buf.length) break; // başlık eksik, sonraki paketi bekle
          const cmd = buf[pos + 1];
          const plen = buf[pos + 2] | (buf[pos + 3] << 8);
          if (plen > 40000) { pos++; continue; } // senkron dışıysa bir byte kay
          if (pos + 4 + plen > buf.length) break; // payload henüz tamamlanmadı

          const pStart = pos + 4;
          if (cmd === 0x00 && plen >= 2) {
            out.quUdpPort = buf[pStart] | (buf[pStart + 1] << 8);
            out.events.push(`UDP_PORT=${out.quUdpPort}`);
          } else if (cmd === 0x01 && plen >= 4) {
            const minor = buf[pStart + 2];
            const major = buf[pStart + 3];
            if (major > 0 && major < 10) {
              out.firmware = `v${major}.${String(minor).padStart(2, '0')}`;
              out.events.push(`FW=${out.firmware}`);
            }
          } else if (cmd === 0x16 && plen >= 42 && S && Array.isArray(S.hwSnapshots)) {
            // 100 Qu-24 Sahne Adı: 2 byte başlık + 40 byte'lık kayıtlar
            let off = pStart + 2;
            const end = pStart + plen;
            let loaded = 0;
            while (off + 40 <= end) {
              const idx = buf[off] | (buf[off + 1] << 8);
              const active = buf[off + 2] | (buf[off + 3] << 8);
              if (idx >= 0 && idx < S.hwSnapshots.length && active) {
                let nm = '';
                for (let k = 8; k < 40; k++) {
                  const chCode = buf[off + k];
                  if (chCode === 0) break;
                  if (chCode >= 32 && chCode < 127) nm += String.fromCharCode(chCode);
                }
                if (nm.trim()) {
                  S.hwSnapshots[idx].name = nm.trim();
                  loaded++;
                }
              }
              off += 40;
            }
            if (loaded > 0) {
              out.changed = true;
              out.events.push(`SCENES=${loaded}`);
            }
          }
          pos += 4 + plen;
          continue;
        }

        // B) Canlı Kontrol Çerçevesi (9 byte): F7 <b1> <b2> <subcmd> 00 <ch> FF <v_lo> <v_hi>
        if (b0 === 0xF7) {
          if (pos + 9 > buf.length) break;
          if (buf[pos + 1] === 0x4B && buf[pos + 2] === 0x4A) {
            const sub = buf[pos + 3];
            const ch = buf[pos + 5];
            const vLo = buf[pos + 7];
            const vHi = buf[pos + 8];
            if (sub === 0x06 && S) {
              // Global AMM ON/OFF
              const on = !!vLo;
              if (!S.automix) S.automix = { xOn: on, yOn: true, on, bank: 0 };
              S.automix.xOn = on;
              S.automix.on = on;
              out.changed = true;
              out.events.push(`AMM=${on ? 'ON' : 'OFF'}`);
            } else if (sub === 0x08 && ch < 16 && S && S.ch && S.ch[ch]) {
              // Kanal AMM IN/OUT
              S.ch[ch].amix = vLo ? 'X' : '';
              out.changed = true;
              out.events.push(`AMM CH${ch + 1}=${vLo ? 'IN' : 'OUT'}`);
            } else if (sub === 0x0C && ch < 16 && S && S.ch && S.ch[ch]) {
              // Kanal AMM Priority (-15..+15 dB)
              const raw = vLo | (vHi << 8);
              const db = clamp(Math.round(((raw - 0x8000) / 164.2) * 2) / 2, -15, 15);
              S.ch[ch].amixW = db;
              out.changed = true;
              out.events.push(`AMM CH${ch + 1} PRIO=${db > 0 ? '+' : ''}${db.toFixed(1)}dB`);
            }
          }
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

    /* ---- Gelen TCP MIDI Byte Akışı Çözücüsü ---- */
    parseStream(u8, S, G) {
      if (!u8 || !u8.length) return { changed: false, events: [] };
      let changed = false;
      const events = [];

      const applyMidiMsg = (st, d1, d2) => {
        const type = st & 0xF0;
        // Note On Mute
        if (type === 0x90 && d2 > 0) {
          const muted = d2 >= 0x40;
          const chI = midiIdToChIdx(d1);
          if (chI >= 0 && S.ch[chI]) { S.ch[chI].mute = muted; changed = true; events.push(`CH${chI + 1} MUTE=${muted ? 1 : 0}`); return; }
          if (d1 === QU_CH.lr) { G.mmute = muted; changed = true; events.push(`LR MUTE=${muted ? 1 : 0}`); return; }
          const bI = midiIdToBusIdx(d1);
          if (bI >= 0) { G.busMute[bI] = muted; changed = true; events.push(`${QU_BUS_NAMES[bI]} MUTE=${muted ? 1 : 0}`); return; }
          if (d1 >= QU_CH.dcaBase && d1 < QU_CH.dcaBase + 4) { G.dcaMute[d1 - QU_CH.dcaBase] = muted; changed = true; return; }
          if (d1 >= QU_CH.mgBase && d1 < QU_CH.mgBase + 4) { G.mgMute[d1 - QU_CH.mgBase] = muted; changed = true; return; }
        }
        // Control Change (NRPN)
        if (type === 0xB0) {
          if (d1 === 0x63) rx.nrpnMsb = d2;
          else if (d1 === 0x62) rx.nrpnLsb = d2;
          else if (d1 === 0x06) rx.dataMsb = d2;
          else if (d1 === 0x26) {
            const chId = rx.nrpnMsb, param = rx.nrpnLsb, val = rx.dataMsb, aux = d2;
            const chI = midiIdToChIdx(chId);
            if (param === 0x17) {
              const db = qu7ToDb(val);
              if (chI >= 0 && S.ch[chI]) { S.ch[chI].db = db; changed = true; events.push(`CH${chI + 1} FADER=${db}dB`); }
              else if (chId === QU_CH.lr) { G.mdb = db; changed = true; events.push(`LR FADER=${db}dB`); }
              else {
                const bI = midiIdToBusIdx(chId);
                if (bI >= 0) { G.busDb[bI] = db; changed = true; events.push(`${QU_BUS_NAMES[bI]} FADER=${db}dB`); }
                else if (chId >= QU_CH.dcaBase && chId < QU_CH.dcaBase + 4) { G.dcaDb[chId - QU_CH.dcaBase] = db; changed = true; }
                else if (chId >= QU_CH.fxSndBase && chId < QU_CH.fxSndBase + 4) { G.fxSendDb[chId - QU_CH.fxSndBase] = db; changed = true; }
                else if (chId >= QU_CH.fxRetBase && chId < QU_CH.fxRetBase + 4) { G.fxDb[chId - QU_CH.fxRetBase] = db; changed = true; }
              }
            } else if (param === 0x20 && chI >= 0 && S.ch[chI]) {
              const db = qu7ToDb(val);
              const bI = midiIdToBusIdx(aux);
              if (bI >= 0 && S.ch[chI].sends.bus[bI]) { S.ch[chI].sends.bus[bI].db = db; changed = true; }
              else if (aux >= QU_CH.fxSndBase && aux < QU_CH.fxSndBase + 4 && S.ch[chI].sends.fx[aux]) { S.ch[chI].sends.fx[aux].db = db; changed = true; }
            } else if (param === 0x16 && chI >= 0 && S.ch[chI]) {
              S.ch[chI].pan = Math.round((val / 0x4A) * 200 - 100); changed = true;
            } else if (param === 0x19 && chI >= 0 && S.ch[chI]) {
              S.ch[chI].gain = +((val / 127) * 65 - 5).toFixed(1); changed = true;
            } else if (param === 0x69 && chI >= 0 && S.ch[chI]) {
              S.ch[chI].phantom = !!val; changed = true;
            } else if (param === 0x12 && chI >= 0 && S.ch[chI]) {
              S.ch[chI].phase = !!val; changed = true;
            } else if (param === 0x14 && chI >= 0 && S.ch[chI]) {
              S.ch[chI].hpfOn = !!val; changed = true;
            } else if (param === 0x11 && chI >= 0 && S.ch[chI]) {
              S.ch[chI].eqOn = !!val; changed = true;
            }
          }
        }
      };

      const applySysex = (buf) => {
        // Qu-24 Channel Name response: F0 00 00 1A 50 11 01 00 N 02 <chId> <ascii...> F7
        if (buf.length > 12 && buf[1] === 0x00 && buf[2] === 0x00 && buf[3] === 0x1A && buf[4] === 0x50 && buf[5] === 0x11 && buf[9] === 0x02) {
          const chId = buf[10];
          const chI = midiIdToChIdx(chId);
          if (chI >= 0 && S.ch[chI]) {
            let nm = '';
            for (let i = 11; i < buf.length - 1; i++) {
              if (buf[i] === 0) break;
              nm += String.fromCharCode(buf[i]);
            }
            if (nm.trim()) { S.ch[chI].name = nm.trim(); changed = true; events.push(`CH${chI + 1} NAME="${nm.trim()}"`); }
          }
        }
      };

      for (let i = 0; i < u8.length; i++) {
        const b = u8[i];
        if (b >= 0xF8) continue; // Active Sensing (0xFE) / Clock ignore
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

      return { changed, events };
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
      return cmds;
    }
  };

  NG.qu24 = drv;
  if (NG.Drivers) NG.Drivers.register('qu24', drv);
}

createQu24Driver();
})();
