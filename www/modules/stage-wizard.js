/* =========================================================
   NEXTGEN MIX · modules/stage-wizard.js
   Akıllı Sahne Kurulum Sihirbazı (LIB Penceresine Gömülü):
   - Evrensel 6 Enstrüman Ailesi Akordiyonu (Vokal, Akustik Bateri,
     Perküsyon, Telliler & Yaylılar, Üflemeliler, Tuşlular & Playback)
   - Özel Akustik Bateri / Drumset Sihirbazı (4 / 7 / 11 Mik Paketleri,
     Çift Kick, Snare Bottom Ø Faz Ters, Fazla Tom & Zil Pan/Gate)
   - Dombra, Balalayka, Sitar, Kontrabas (120 Hz Wolf-Note Feedback Koruması)
   - SIFIR <select>: tamamen dokunmatik yüzer kanal seçici pencereler
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const deepClone = o => JSON.parse(JSON.stringify(o));
const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CAT_META = [
  { id: 'Vokal & Konuşma',        ico: '🎤', title: 'Vokal & Konuşma' },
  { id: 'Akustik Bateri',         ico: '🥁', title: 'Akustik Bateri (Özel Set)' },
  { id: 'Perküsyon & Vurmalılar', ico: '🪘', title: 'Perküsyon & Vurmalılar' },
  { id: 'Telliler & Yaylılar',    ico: '🎸', title: 'Telliler & Yaylılar' },
  { id: 'Üflemeliler',            ico: '🎷', title: 'Üflemeliler' },
  { id: 'Tuşlular & Playback',    ico: '🎹', title: 'Tuşlular & Playback' }
];

/* ---- 1) SİHİRBAZ ENSTRÜMAN & MİKROFON HAVUZU (channel-library.js ID'leriyle 1:1) ---- */
const WIZ_ITEMS = [
  // 1) Vokal & Konuşma
  { key: 'vok_m',   cat: 'Vokal & Konuşma', name: 'Solist Erkek',      icon: '🎤', presetId: 'F-VOK-M',       inputOpts: ['dyn', 'cond'], defInput: 'dyn',  dca: 0, amix: false },
  { key: 'vok_f',   cat: 'Vokal & Konuşma', name: 'Solist Kadın',      icon: '🎤', presetId: 'F-VOK-F',       inputOpts: ['dyn', 'cond'], defInput: 'dyn',  dca: 0, amix: false },
  { key: 'vok_bk',  cat: 'Vokal & Konuşma', name: 'Back Vokal',        icon: '🎤', presetId: 'F-VOK-GERI',    dca: 0, amix: false },
  { key: 'koro',    cat: 'Vokal & Konuşma', name: 'Koro Mik (AKG)',    icon: '🎶', presetId: 'F-VOK-KORO',    dca: 0, amix: false, stereoSpread: true },
  { key: 'kursu',   cat: 'Vokal & Konuşma', name: 'Kürsü Mik',         icon: '🎙️', presetId: 'F-VOK-KURSU',   dca: 3, amix: true },
  { key: 'telsiz',  cat: 'Vokal & Konuşma', name: 'Telsiz El Mik',     icon: '🎙️', presetId: 'F-VOK-TELSIZ',  dca: 3, amix: true },
  { key: 'headset', cat: 'Vokal & Konuşma', name: 'Headset / Yaka',    icon: '🎧', presetId: 'F-VOK-HEADSET', dca: 3, amix: true },

  // 2) Akustik Bateri (Özel Set — Fazla Tom, Fazla Zil, Çift Kick, Snare Bottom Ø)
  { key: 'kick_in',  cat: 'Akustik Bateri', name: 'Kick In (Atak / Tık)',      icon: '🥁', presetId: 'F-DRM-KICK-AC',  dca: 1, drumPart: 'kick' },
  { key: 'kick_out', cat: 'Akustik Bateri', name: 'Kick Out (Alt Gövde)',      icon: '🥁', presetId: 'F-DRM-KICK-OUT', dca: 1, drumPart: 'kick' },
  { key: 'snare',    cat: 'Akustik Bateri', name: 'Snare Top (Trampet Üst)',   icon: '🥁', presetId: 'F-DRM-SNARE',    dca: 1, drumPart: 'snare' },
  { key: 'snare_b',  cat: 'Akustik Bateri', name: 'Snare Bottom (Alt Tel · Ø)',icon: '🥁', presetId: 'F-DRM-SNAREB',   dca: 1, drumPart: 'snare', invertPhase: true },
  { key: 'hihat',    cat: 'Akustik Bateri', name: 'Hi-Hat (Condenser)',        icon: '🥁', presetId: 'F-DRM-HH',       dca: 1, drumPart: 'cymbal', defaultPan: -35 },
  { key: 'rtom',     cat: 'Akustik Bateri', name: 'Rack Tom (Üst Tomlar)',     icon: '🥁', presetId: 'F-DRM-TOM1',     dca: 1, drumPart: 'tom' },
  { key: 'ftom',     cat: 'Akustik Bateri', name: 'Floor Tom (Alt Tomlar)',    icon: '🥁', presetId: 'F-DRM-FTOM',     dca: 1, drumPart: 'tom' },
  { key: 'ride',     cat: 'Akustik Bateri', name: 'Ride / Crash Zil',          icon: '🥁', presetId: 'F-DRM-RIDE',     dca: 1, drumPart: 'cymbal', defaultPan: 38 },
  { key: 'oh',       cat: 'Akustik Bateri', name: 'Overhead (Ziller L/R)',     icon: '🥁', presetId: 'F-DRM-OH',       dca: 1, drumPart: 'cymbal', stereoSpread: true },

  // 3) Perküsyon & Vurmalılar
  { key: 'darbuka', cat: 'Perküsyon & Vurmalılar', name: 'Darbuka / Bendir', icon: '🪘', presetId: 'F-TR-DARBUKA', dca: 1 },
  { key: 'cajon',   cat: 'Perküsyon & Vurmalılar', name: 'Cajon',            icon: '🪘', presetId: 'F-DRM-CAJON',  inputOpts: ['dyn', 'cond'], defInput: 'dyn', dca: 1 },
  { key: 'def',     cat: 'Perküsyon & Vurmalılar', name: 'Def / Tef / Riq',  icon: '🪘', presetId: 'F-PRC-DEF',    inputOpts: ['cond', 'dyn'], defInput: 'cond', dca: 1 },
  { key: 'edrum',   cat: 'Perküsyon & Vurmalılar', name: 'Elektronik Davul', icon: '🥁', presetId: 'F-DRM-EDRUM',  dca: 1, stereoPair: true },

  // 4) Telliler & Yaylılar
  { key: 'baglama',   cat: 'Telliler & Yaylılar', name: 'Bağlama / Saz',     icon: '🪕', presetId: 'F-TR-BAG-LINE',  altMicId: 'F-TR-BAG-MIC',  inputOpts: ['line', 'cond'], defInput: 'line', dca: 2 },
  { key: 'ud',        cat: 'Telliler & Yaylılar', name: 'Ud',                icon: '🎸', presetId: 'F-TR-UD-LINE',   altMicId: 'F-TR-UD-MIC',   inputOpts: ['line', 'cond'], defInput: 'line', dca: 2 },
  { key: 'kanun',     cat: 'Telliler & Yaylılar', name: 'Kanun',             icon: '🎼', presetId: 'F-TR-KAN-MIC',   altLineId: 'F-TR-KAN-LINE',inputOpts: ['cond', 'line'], defInput: 'cond', dca: 2 },
  { key: 'dombra',    cat: 'Telliler & Yaylılar', name: 'Dombra',            icon: '🪕', presetId: 'F-STR-DOMBRA',   inputOpts: ['cond', 'line'], defInput: 'cond', dca: 2 },
  { key: 'balalayka', cat: 'Telliler & Yaylılar', name: 'Balalayka',         icon: '🪕', presetId: 'F-STR-BALALAYKA',inputOpts: ['cond', 'line'], defInput: 'cond', dca: 2 },
  { key: 'sitar',     cat: 'Telliler & Yaylılar', name: 'Sitar (Hint Telli)',icon: '🪕', presetId: 'F-STR-SITAR',    inputOpts: ['cond', 'line'], defInput: 'cond', dca: 2 },
  { key: 'kontrabas', cat: 'Telliler & Yaylılar', name: 'Kontrabas (Ak./Piezo)', icon: '🎻', presetId: 'F-STR-KONTRABAS', inputOpts: ['line', 'cond'], defInput: 'line', dca: 1 },
  { key: 'keman',     cat: 'Telliler & Yaylılar', name: 'Keman / Kemençe',   icon: '🎻', presetId: 'F-TR-KEMAN',     inputOpts: ['cond', 'line'], defInput: 'cond', dca: 2 },
  { key: 'cello',     cat: 'Telliler & Yaylılar', name: 'Çello (Yaylı)',     icon: '🎻', presetId: 'F-INS-CELLO',    inputOpts: ['cond', 'line'], defInput: 'cond', dca: 2 },
  { key: 'bass',      cat: 'Telliler & Yaylılar', name: 'Bas Gitar (DI)',    icon: '🎸', presetId: 'F-INS-BASS',     dca: 1 },
  { key: 'agtr',      cat: 'Telliler & Yaylılar', name: 'Akustik Gitar',     icon: '🎸', presetId: 'F-INS-AGTR-LN',  altMicId: 'F-INS-AGTR-MC', inputOpts: ['line', 'cond'], defInput: 'line', dca: 2 },
  { key: 'egtr',      cat: 'Telliler & Yaylılar', name: 'Elektro Gitar',     icon: '🎸', presetId: 'F-INS-EGTR-AMP', altLineId: 'F-INS-EGTR-DI',inputOpts: ['dyn', 'line'],  defInput: 'dyn',  dca: 2 },

  // 5) Üflemeliler
  { key: 'ney',     cat: 'Üflemeliler', name: 'Ney / Kaval / Duduk', icon: '🎋', presetId: 'F-TR-NEY',     dca: 2 },
  { key: 'klarnet', cat: 'Üflemeliler', name: 'Klarnet / YanFlüt',   icon: '🎷', presetId: 'F-TR-KLARNET', dca: 2 },
  { key: 'brass',   cat: 'Üflemeliler', name: 'Saksafon / Brass',    icon: '🎷', presetId: 'F-INS-BRASS',  dca: 2 },

  // 6) Tuşlular & Playback
  { key: 'piano', cat: 'Tuşlular & Playback', name: 'Piyano / Klavye', icon: '🎹', presetId: 'F-INS-PIANO', dca: 2, stereoPair: true },
  { key: 'pc',    cat: 'Tuşlular & Playback', name: 'PC / Playback',   icon: '💻', presetId: 'F-INS-PC',    dca: 3, stereoPair: true }
];

const INPUT_LBL = { dyn: 'MİK', cond: 'COND', line: 'LİNE' };

/* ---- 2) ÖZEL AKUSTİK BATERİ 1-TIK PAKETLERİ ---- */
const DRUM_KEYS = ['kick_in', 'kick_out', 'snare', 'snare_b', 'hihat', 'rtom', 'ftom', 'ride', 'oh'];
const DRUM_PACKS = [
  { id: 'min4',  lbl: '4-MİK KAFE',     sub: 'Kick + Snare + 2×OH', counts: { kick_in: 1, snare: 1, oh: 2 } },
  { id: 'std7',  lbl: '7-MİK STANDART', sub: 'Kick + Snare + HH + 2×Tom + 2×OH', counts: { kick_in: 1, snare: 1, hihat: 1, rtom: 2, oh: 2 } },
  { id: 'pro11', lbl: '11-MİK PRO',     sub: '2×Kick + 2×Snare(Ø) + HH + 3×Tom + Ride + 2×OH', counts: { kick_in: 1, kick_out: 1, snare: 1, snare_b: 1, hihat: 1, rtom: 2, ftom: 1, ride: 1, oh: 2 } }
];

/* ---- 3) HAZIR KONSEPT ŞABLONLARI (1-TIK BAŞLANGIÇ) ---- */
const STAGE_TEMPLATES = [
  {
    id: 'drumset-pro',
    name: '🥁 Bateri Sihirbazı',
    sub: '2×Kick + Snare Top/Bot(Ø) + HH + 3×Tom + Ride + 2×OH',
    openCat: 'Akustik Bateri',
    dcaNames: ['VOKAL', 'BATERİ SETİ', 'ENSTRÜMAN', 'KONUŞMA'],
    counts: { kick_in: 1, kick_out: 1, snare: 1, snare_b: 1, hihat: 1, rtom: 2, ftom: 1, ride: 1, oh: 2 },
    modes:  {}
  },
  {
    id: 'cafe-trio',
    name: '🪕 Akustik / Kemençe',
    sub: 'Solist + Ak.Gitar + Kemençe + Cajon + Bağlama',
    openCat: 'Telliler & Yaylılar',
    dcaNames: ['VOKAL', 'PERKÜSYON', 'TELLİLER', 'MÜZİK'],
    counts: { vok_m: 1, agtr: 1, keman: 1, cajon: 1, baglama: 1 },
    modes:  { baglama: 'line', agtr: 'line', keman: 'cond', cajon: 'dyn' }
  },
  {
    id: 'tsm-koro',
    name: '🎻 TSM Korosu',
    sub: '6× Koro + Solist + Ud + Kanun + Keman + Darbuka',
    openCat: 'Vokal & Konuşma',
    dcaNames: ['KORO & VOKAL', 'PERKÜSYON', 'SAZ / YAYLI', 'KONUŞMA'],
    counts: { koro: 6, vok_f: 1, ud: 1, kanun: 1, keman: 1, darbuka: 1 },
    modes:  { ud: 'line', kanun: 'cond', keman: 'cond' }
  },
  {
    id: 'rock-band',
    name: '🎸 Canlı Grup',
    sub: 'Solist + 7-Mik Bateri + Bas DI + Ak. & El. Gitar + Klavye',
    openCat: 'Akustik Bateri',
    dcaNames: ['VOKALLER', 'BATERİ & BAS', 'GİTAR & KLAVYE', 'DİĞER'],
    counts: { vok_m: 1, kick_in: 1, snare: 1, hihat: 1, rtom: 2, oh: 2, bass: 1, agtr: 1, egtr: 1, piano: 2 },
    modes:  { agtr: 'line', egtr: 'dyn' }
  },
  {
    id: 'conference',
    name: '🏛️ Konferans / Tören',
    sub: 'Kürsü + 4× Telsiz + Headset + PC (Automix X)',
    openCat: 'Vokal & Konuşma',
    dcaNames: ['VOKAL', 'RİTİM', 'ENSTRÜMAN', 'KONUŞMACILAR'],
    counts: { kursu: 1, telsiz: 4, headset: 1, pc: 2 },
    modes:  {}
  },
  {
    id: 'empty',
    name: '➕ Boş / Kendin Seç',
    sub: 'Sıfırla, sahnedeki ekibe göre tek tek seç',
    openCat: 'Telliler & Yaylılar',
    dcaNames: ['VOKAL DCA', 'MÜZİK DCA', 'EFEKT DCA', 'KONUŞMA DCA'],
    counts: {},
    modes:  {}
  }
];

/* ---- 4) SİHİRBAZ DURUMU & GERİ ALMA (UNDO) ---- */
const W = {
  templateId: 'drumset-pro',
  openCat: 'Akustik Bateri',
  counts: { kick_in: 1, kick_out: 1, snare: 1, snare_b: 1, hihat: 1, rtom: 2, ftom: 1, ride: 1, oh: 2 },
  modes:  {},
  startCh: 0,
  skipCh: new Set(),
  skipPickerOpen: false,
  chPicker: null,                   // null | { kind: 'start' } | { kind: 'row', rowKey, label, curCh }
  customChMap: Object.create(null), // rowKey -> elle seçilen chIdx
  optFx: true,
  optDca: true,
  optPan: true,
  optAntiClash: true,
  confirmBusy: null,
  undoStack: []
};

function getMonoCount() {
  return (NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16) || 16;
}

function getItemInputMode(item) {
  if (!item.inputOpts || !item.inputOpts.length) return '';
  return W.modes[item.key] || item.defInput || item.inputOpts[0];
}

function getPresetForItem(item) {
  const lib = NG.ChannelLibrary;
  if (!lib) return null;
  let pid = item.presetId;
  const m = getItemInputMode(item);
  if ((m === 'cond' || m === 'dyn') && item.altMicId) pid = item.altMicId;
  if (m === 'line' && item.altLineId) pid = item.altLineId;
  return lib.getAllPresets().find(p => p.id === pid) || null;
}

/* ---- 5) CANLI KANAL YERLEŞİM PLANI & ÇEVRİMDIŞI AKUSTİK + BATERİ KURAL MOTORU ---- */
function buildPatchPlan() {
  const monoN = getMonoCount();
  const lib = NG.ChannelLibrary;
  const rows = [];
  const usedCh = new Set();

  const wantedKeys = [];
  WIZ_ITEMS.forEach(item => {
    const cnt = clamp(W.counts[item.key] || 0, 0, 12);
    for (let k = 0; k < cnt; k++) {
      wantedKeys.push({ item, k, cnt, rowKey: `${item.key}:${k}` });
    }
  });

  // Önce elle sabitlenen kanalları rezerve et
  wantedKeys.forEach(w => {
    const manual = W.customChMap[w.rowKey];
    if (typeof manual === 'number' && manual >= 0 && manual < monoN && !W.skipCh.has(manual) && !usedCh.has(manual)) {
      w.assignedCh = manual;
      usedCh.add(manual);
    }
  });

  // Geri kalanları startCh'den başlayarak bozuk/yedek atlayıp sırayla yerleştir
  let cursor = clamp(W.startCh || 0, 0, monoN - 1);
  const nextFreeCh = () => {
    for (let step = 0; step < monoN; step++) {
      const idx = (cursor + step) % monoN;
      if (!W.skipCh.has(idx) && !usedCh.has(idx)) {
        cursor = (idx + 1) % monoN;
        usedCh.add(idx);
        return idx;
      }
    }
    return -1;
  };

  // Sahne kompozisyon bayrakları
  const hasKickIn = (W.counts.kick_in || 0) > 0;
  const hasKickOut = (W.counts.kick_out || 0) > 0;
  const hasAnyKick = hasKickIn || hasKickOut;
  const hasDualKick = hasKickIn && hasKickOut;
  const hasSnareTop = (W.counts.snare || 0) > 0;
  const hasSnareBot = (W.counts.snare_b || 0) > 0;
  const hasDualSnare = hasSnareTop && hasSnareBot;
  const tomCount = (W.counts.rtom || 0) + (W.counts.ftom || 0);
  const cymbalCount = (W.counts.hihat || 0) + (W.counts.ride || 0) + (W.counts.oh || 0);
  const hasBass = (W.counts.bass || 0) > 0;
  const hasKontrabas = (W.counts.kontrabas || 0) > 0;
  const hasCajonOrDarb = (W.counts.cajon || 0) > 0 || (W.counts.darbuka || 0) > 0;
  const hasAgtr = (W.counts.agtr || 0) > 0;
  const hasEgtr = (W.counts.egtr || 0) > 0;
  const hasKeman = (W.counts.keman || 0) > 0;
  const hasBaglama = (W.counts.baglama || 0) > 0;
  const hasDualGtr = hasAgtr && hasEgtr;
  const hasAcousticTrio = hasAgtr && (hasKeman || hasBaglama) && hasCajonOrDarb;
  const hasAgtrKeman = hasAgtr && hasKeman;
  const speechCount = (W.counts.kursu || 0) + (W.counts.telsiz || 0) + (W.counts.headset || 0);

  // Tomları L→R izleyici bakışıyla kademeli panlamak için sıra sayacı
  let tomCursor = 0;

  wantedKeys.forEach(w => {
    const chIdx = typeof w.assignedCh === 'number' ? w.assignedCh : nextFreeCh();
    const preset = getPresetForItem(w.item);
    const inMode = getItemInputMode(w.item);
    const suffix = w.cnt > 1
      ? (w.item.stereoPair && w.cnt === 2 ? (w.k === 0 ? ' L' : ' R') : (' ' + (w.k + 1)))
      : '';
    const baseShort = (preset && preset.short) ? preset.short : w.item.name.slice(0, 8).toUpperCase();
    const label = (baseShort.slice(0, 8) + suffix).trim().slice(0, 10);

    // Akıllı Pan hesaplaması
    let pan = 0;
    if (W.optPan) {
      if (w.item.drumPart === 'tom') {
        if (tomCount === 1) {
          pan = w.item.key === 'ftom' ? 35 : -15;
        } else {
          // Rack Tom 1 soldan -> Floor Tom sağa kademeli yayılım
          const t = tomCursor / Math.max(1, tomCount - 1);
          pan = Math.round(-42 + t * 96); // -42 .. +54
        }
        tomCursor++;
      } else if (typeof w.item.defaultPan === 'number' && w.cnt === 1) {
        pan = w.item.defaultPan;
      } else if (w.item.stereoPair && w.cnt === 2) {
        pan = w.k === 0 ? -85 : 85;
      } else if (w.item.stereoSpread && w.cnt >= 2) {
        const span = w.item.key === 'oh' ? 65 : 42;
        pan = Math.round(-span + (w.k / (w.cnt - 1)) * (span * 2));
      } else if (hasDualGtr && w.item.key === 'agtr' && w.cnt === 1) {
        pan = -25;
      } else if (hasDualGtr && w.item.key === 'egtr' && w.cnt === 1) {
        pan = 25;
      } else if (hasAgtrKeman && w.item.key === 'agtr' && w.cnt === 1) {
        pan = -22;
      } else if (hasAgtrKeman && w.item.key === 'keman' && w.cnt === 1) {
        pan = 22;
      } else if (hasAgtr && hasBaglama && !hasKeman && w.item.key === 'agtr' && w.cnt === 1) {
        pan = -20;
      } else if (hasAgtr && hasBaglama && !hasKeman && w.item.key === 'baglama' && w.cnt === 1) {
        pan = 20;
      }
    }

    // Çevrimdışı Akustik & Bateri Çakışma Önleme
    let antiClashNote = '';
    let eqPatch = null;
    const invertPhase = !!w.item.invertPhase || !!(preset && preset.data && preset.data.phase);

    if (W.optAntiClash) {
      if (hasDualKick && w.item.key === 'kick_in') {
        antiClashNote = 'Çift Kick: 3.4 kHz tokmak atağı + 60 Hz hafifletildi';
      } else if (hasDualKick && w.item.key === 'kick_out') {
        antiClashNote = 'Çift Kick: 55 Hz derin alt gövde (In ile faz kontrolü!)';
      } else if (hasDualSnare && w.item.key === 'snare_b') {
        antiClashNote = 'Ø Faz Ters otomatik açık · 185 Hz HPF alt tel hışırtısı';
      } else if (w.item.drumPart === 'tom' && cymbalCount >= 2) {
        antiClashNote = 'Sıkı zil-kesici Gate + L→R Pan aktif';
      } else if (hasAnyKick && hasBass && w.item.key === 'bass') {
        antiClashNote = 'Kick altını açmak için 48 Hz HPF + 95 Hz odak';
        eqPatch = { lcFreq: 48 };
      } else if (w.item.key === 'kontrabas') {
        antiClashNote = '120 Hz wolf-note dar-Q (-5.5 dB) feedback koruması';
      } else if (hasCajonOrDarb && w.item.key === 'agtr') {
        antiClashNote = 'Cajon/Perküsyon alt gövdesiyle çakışmasın diye 115 Hz HPF';
        eqPatch = { lcFreq: 115, bandCut: { f: 240, g: -2.5, q: 2.2 } };
      } else if (w.item.key === 'keman') {
        if (inMode === 'line') {
          antiClashNote = 'Piezo/Line sertliği: 180 Hz HPF + 2.8 kHz -3.5 dB';
          eqPatch = { lcFreq: 180, bandCut: { f: 2800, g: -3.5, q: 2.8 } };
        } else if (hasAgtr || hasCajonOrDarb) {
          antiClashNote = 'Akustik sahnede 180 Hz HPF + 2.6 kHz tiz kontrolü';
          eqPatch = { lcFreq: 180, bandCut: { f: 2600, g: -2.5, q: 2.4 } };
        }
      } else if (w.item.key === 'baglama' && hasCajonOrDarb) {
        antiClashNote = 'Perküsyona yer açmak için 130 Hz HPF';
        eqPatch = { lcFreq: 130 };
      } else if (w.item.key === 'cajon' && inMode === 'cond') {
        antiClashNote = 'Condenser Cajon: 55 Hz alt koruma + tiz şıkırtı dengesi';
        eqPatch = { lcFreq: 55 };
      }
    }

    const phantomWarn = !!(inMode === 'cond' || (preset && preset.phantomWarn && inMode !== 'line' && inMode !== 'dyn'));
    const busy = chIdx >= 0 && lib ? lib.isChannelPopulated(chIdx) : false;
    const curName = (chIdx >= 0 && NG.S && NG.S.ch[chIdx]) ? NG.S.ch[chIdx].name : '';

    rows.push({
      rowKey: w.rowKey,
      item: w.item,
      inMode,
      label,
      chIdx,
      preset,
      pan,
      dca: w.item.dca,
      amix: (speechCount >= 3 && w.item.amix) ? 'X' : '',
      invertPhase,
      phantomWarn,
      busy,
      curName,
      antiClashNote,
      eqPatch
    });
  });

  // Akıllı Saha & Bateri Raporu maddeleri
  const advice = [];
  const phantomChs = rows.filter(r => r.phantomWarn && r.chIdx >= 0).map(r => `${NG.chCode(r.chIdx)} (${r.label})`);
  if (phantomChs.length) {
    advice.push({
      type: 'warn',
      title: '⚠ +48V PHANTOM GEREKTİREN KANALLAR (OTOMATİK AÇILMAZ)',
      text: `${phantomChs.join(', ')} — Kabloları taktıktan sonra Preamp ekranından +48V’yi el ile açın.`
    });
  }
  if (hasDualSnare) {
    advice.push({
      type: 'ok',
      title: '🥁 SNARE TOP + BOTTOM FAZ KORUMASI (Ø OTOMATİK AKTİF)',
      text: 'Snare Bottom kanalına otomatik Ø Polarite (Faz Ters) ve 185 Hz HPF eklendi — üst mikrofonla faz iptali yapmadan çıtır tel sesi verir.'
    });
  }
  if (hasDualKick) {
    advice.push({
      type: 'ok',
      title: '🥁 ÇİFT KİCK (IN + OUT) DENGE PLANI',
      text: 'Kick In 3.4 kHz tokmak atağını, Kick Out 55 Hz derin alt gövdeyi taşır. İkisi açıkken alt bas zayıflarsa Kick Out’ta Ø Faz Ters deneyin.'
    });
  }
  if (tomCount >= 2 || cymbalCount >= 3) {
    advice.push({
      type: 'ok',
      title: `🥁 BATERİ ZİL & TOM SIZINTI KORUMASI (${tomCount} TOM · ${cymbalCount} ZİL)`,
      text: 'Tüm tomlara sıkı zil-kesici Gate + soldan sağa L→R Pan uygulandı; Hi-Hat/Ride/Overhead kanalları 320–420 Hz HPF ile alt çamurdan arındırıldı ve tek DCA 2 altında toplandı.'
    });
  }
  if (hasKontrabas) {
    advice.push({
      type: 'warn',
      title: '🎻 KONTRABAS FEEDBACK KORUMASI (120 Hz NOTCH AKTİF)',
      text: 'Kontrabas gövdesi 100–145 Hz’de çabuk uğuldar. 120 Hz dar-Q (-5.5 dB) notch ile başlar; monitör öterse Preamp’tan Ø Faz Ters dene ve monitör gönderimini kısık tut.'
    });
  }
  if (hasAcousticTrio) {
    advice.push({
      type: 'ok',
      title: '🪕 AKUSTİK SAHNE ÇAKIŞMA ÖNLEME (GİTAR · KEMENÇE · CAJON)',
      text: 'Cajon alt gövdeyi (80–110 Hz) taşır; Akustik Gitar 115 Hz HPF + L22 Pan, Keman/Kemençe 180 Hz HPF + 2.6 kHz sertlik kontrolü + R22 Pan ile ayrıldı.'
    });
  } else if (hasAgtrKeman) {
    advice.push({
      type: 'ok',
      title: '🎻 GİTAR + KEMENÇE / KEMAN STEREO & FREKANS AYRIMI',
      text: 'Akustik Gitar L22, Keman/Kemençe R22 panlandı; Keman/Kemençe 180 Hz HPF ve 2.6 kHz üst-mid yumuşatması ile birbirini bastırmaz.'
    });
  }
  if ((W.counts.koro || 0) >= 3) {
    advice.push({
      type: 'ok',
      title: '🎶 ÇOKLU KORO KURULUMU (3:1 KURALI + STEREO DİZİLİM)',
      text: `${W.counts.koro} koro mikrofonu L↔R kademeli panlandı, 135 Hz HPF + 380 Hz çamur temizliği ve tek DCA 1 altına alındı.`
    });
  }
  if (hasAnyKick && hasBass) {
    advice.push({
      type: 'ok',
      title: '🥁 KİCK + BAS ÇAKIŞMA ÖNLEME AKTİF',
      text: 'Kick 55–60 Hz alt gövde + hızlı Gate ile kuruldu; Bas Gitar 48 Hz HPF + 95 Hz vurguya ayarlandı.'
    });
  }
  if (hasDualGtr) {
    advice.push({
      type: 'ok',
      title: '🎸 ÇİFT GİTAR STEREO AYRIMI',
      text: 'Akustik Gitar L25, Elektro Gitar R25 panlandı; ortadaki vokal temiz kalır.'
    });
  }
  if (speechCount >= 3) {
    advice.push({
      type: 'ok',
      title: '🎙️ ÇOKLU KONUŞMACI AUTOMIX X AKTİF',
      text: `${speechCount} konuşma mikrofonu otomatik AUTOMIX X (Gain Sharing) grubuna atanır.`
    });
  }
  const overflowCount = rows.filter(r => r.chIdx < 0).length;
  if (overflowCount > 0) {
    advice.push({
      type: 'err',
      title: `⛔ KANAL KAPASİTESİ AŞILDI (${overflowCount} ENSTRÜMAN SIĞMADI)`,
      text: `Aktif mikserde ${monoN} mono kanal var (${W.skipCh.size} bozuk/yedek işaretli). Adetleri azaltın veya X32/Qu-24 seçin.`
    });
  }
  if (!advice.length && rows.length) {
    advice.push({
      type: 'ok',
      title: '✓ TEMİZ SAHNE PLANI HAZIR',
      text: `${rows.length} kanal için HPF, 4-Bant PEQ, Gate, Comp, Pan ve DCA yerleşimi hazır.`
    });
  }

  return { rows, advice, busyRows: rows.filter(r => r.busy && r.chIdx >= 0), overflowCount };
}

/* ---- 6) PLANI MİKSERE UYGULAMA + GERİ ALMA ---- */
function applyPlan(plan, skipBusy = false) {
  const S = NG.S, G = NG.G, lib = NG.ChannelLibrary;
  if (!S || !Array.isArray(S.ch) || !lib) return 0;

  const targetRows = plan.rows.filter(r => r.chIdx >= 0 && (!skipBusy || !r.busy));
  if (!targetRows.length) {
    if (typeof NG.showToast === 'function') NG.showToast('⚠ Uygulanacak uygun boş kanal bulunamadı');
    return 0;
  }

  W.undoStack.push({
    label: `${targetRows.length} kanallı Sahne Kurulumu`,
    channels: targetRows.map(r => ({ idx: r.chIdx, snap: deepClone(S.ch[r.chIdx]) })),
    dcaNames: G && Array.isArray(G.dcaNames) ? G.dcaNames.slice() : []
  });
  if (W.undoStack.length > 8) W.undoStack.shift();

  const tpl = STAGE_TEMPLATES.find(t => t.id === W.templateId);
  if (W.optDca && tpl && Array.isArray(tpl.dcaNames) && G && Array.isArray(G.dcaNames)) {
    tpl.dcaNames.forEach((nm, k) => { if (k < G.dcaNames.length) G.dcaNames[k] = nm; });
  }

  targetRows.forEach((r, seq) => {
    const c = S.ch[r.chIdx];
    if (!c || !r.preset) return;
    const d = r.preset.data;
    c.name = r.label;
    c.icon = r.item.icon || r.preset.icon || '🎛';
    c.color = r.preset.color || '#1ec8ff';
    c.lc = !!d.lc;
    c.lcFreq = (r.eqPatch && r.eqPatch.lcFreq) || d.lcFreq || 100;
    c.phase = !!r.invertPhase;
    c.eq = deepClone(d.eq);
    if (r.eqPatch && r.eqPatch.bandCut && c.eq && Array.isArray(c.eq.bands) && c.eq.bands.length >= 3) {
      const bc = r.eqPatch.bandCut;
      const bIdx = bc.f < 600 ? 1 : 2;
      c.eq.bands[bIdx] = Object.assign({}, c.eq.bands[bIdx], { on: true, f: bc.f, g: bc.g, q: bc.q });
    }
    Object.assign(c.gate, deepClone(d.gate));
    Object.assign(c.comp, deepClone(d.comp));
    c.pan = W.optPan ? r.pan : 0;
    if (W.optFx && Array.isArray(r.preset.fxRec) && c.sends && Array.isArray(c.sends.fx)) {
      r.preset.fxRec.forEach((db, fk) => {
        if (!c.sends.fx[fk]) return;
        c.sends.fx[fk].db = db;
        c.sends.fx[fk].on = db > -95;
      });
    }
    if (W.optDca && Array.isArray(c.dca)) {
      c.dca = c.dca.map((_, k) => (k === r.dca ? 1 : 0));
    }
    if (r.amix) c.amix = r.amix;

    if (NG.MixerBridge) {
      setTimeout(() => {
        NG.MixerBridge.pushFullChannel(r.chIdx, c, { pre: true, peq: true, gate: true, comp: true, sends: W.optFx, pan: W.optPan });
        NG.MixerBridge.setChannelName('ch', r.chIdx, c.name);
        if (W.optDca && NG.MixerBridge.setChDcaGroups) NG.MixerBridge.setChDcaGroups(r.chIdx, c.dca);
        if (r.amix && NG.MixerBridge.setAutomixGroup) NG.MixerBridge.setAutomixGroup(r.chIdx, r.amix);
      }, seq * 22);
    }
  });

  if (typeof NG.buildStrips === 'function') NG.buildStrips();
  if (typeof NG.renderAll === 'function') NG.renderAll();
  if (typeof NG.showToast === 'function') NG.showToast(`✓ Sahne Sihirbazı: ${targetRows.length} kanal kuruldu!`);
  return targetRows.length;
}

function undoWizard() {
  const item = W.undoStack.pop();
  if (!item || !NG.S || !Array.isArray(NG.S.ch)) return false;
  item.channels.forEach(({ idx, snap }) => {
    if (!NG.S.ch[idx]) return;
    NG.S.ch[idx] = deepClone(snap);
    if (NG.MixerBridge) {
      NG.MixerBridge.pushFullChannel(idx, NG.S.ch[idx], { pre: true, peq: true, gate: true, comp: true, sends: true, pan: true });
      NG.MixerBridge.setChannelName('ch', idx, NG.S.ch[idx].name);
    }
  });
  if (NG.G && Array.isArray(item.dcaNames) && item.dcaNames.length) {
    item.dcaNames.forEach((nm, k) => { if (k < NG.G.dcaNames.length) NG.G.dcaNames[k] = nm; });
  }
  if (typeof NG.buildStrips === 'function') NG.buildStrips();
  if (typeof NG.renderAll === 'function') NG.renderAll();
  if (typeof NG.showToast === 'function') NG.showToast(`↩ Geri alındı: ${item.label}`);
  return true;
}

/* ---- 7) RENDER HTML (6 EVRENSEL AİLE AKORDİYONU + ÖZEL BATERİ + YÜZER KANAL SEÇİCİ) ---- */
function buildChannelPickerHtml(monoN) {
  if (!W.chPicker) return '';
  const S = NG.S;
  const lib = NG.ChannelLibrary;
  const isStart = W.chPicker.kind === 'start';
  const curVal = isStart ? W.startCh : W.chPicker.curCh;
  const title = isStart
    ? '▶ BAŞLANGIÇ KANALINI SEÇ (Sihirbaz bu kanaldan başlayıp sırayla yerleştirir)'
    : `🎛 "${esc(W.chPicker.label)}" İÇİN HEDEF KANAL SEÇ`;

  return `
    <div class="wz-chpop-bd" id="wzChPopBd">
      <div class="wz-chpop">
        <div class="wz-chpop-h">
          <b>${title}</b>
          <button type="button" class="cl-btn" id="wzChPopClose">✕</button>
        </div>
        <div class="wz-chpop-grid">
          ${Array.from({ length: monoN }, (_, i) => {
            const skipped = W.skipCh.has(i);
            const busy = lib ? lib.isChannelPopulated(i) : false;
            const ch = S && S.ch && S.ch[i];
            const nm = ch ? ch.name : NG.chCode(i);
            const col = (ch && ch.color) || '#1ec8ff';
            const disabled = !isStart && skipped;
            return `
              <button type="button"
                class="wz-chpop-cell ${curVal === i ? 'on' : ''} ${skipped ? 'is-skip' : ''}"
                data-wzpickval="${i}" ${disabled ? 'disabled' : ''} style="--sc:${col}">
                <div class="wz-chpop-top">
                  <b>${NG.chCode(i)}</b>
                  <em class="${skipped ? 'skip' : (busy ? 'busy' : 'free')}">${skipped ? '🚫 ATLA' : (busy ? 'DOLU' : 'BOŞ')}</em>
                </div>
                <span>${esc(nm)}</span>
              </button>`;
          }).join('')}
        </div>
      </div>
    </div>`;
}

function buildHtml() {
  const monoN = getMonoCount();
  const plan = buildPatchPlan();
  const activeCount = plan.rows.length;

  return `
    <div class="wz-shell">
      <!-- ÜST ŞABLON ŞERİDİ -->
      <div class="wz-tpls">
        ${STAGE_TEMPLATES.map(t => `
          <button type="button" class="wz-tpl ${W.templateId === t.id ? 'on' : ''}" data-wztpl="${t.id}" title="${esc(t.sub)}">
            <b>${t.name}</b>
            <small>${esc(t.sub)}</small>
          </button>`).join('')}
      </div>

      <div class="wz-grid">
        <!-- SOL: 6 EVRENSEL ENSTRÜMAN AİLESİ AKORDİYONU -->
        <div class="wz-col wz-left">
          <div class="wz-col-h">
            <b>1) SAHNE EKİBİ &amp; MİKROFON SEÇ (${activeCount} KANAL)</b>
            <div class="wz-quick-drums">
              <button type="button" id="wzClearAll">↺ Sıfırla</button>
            </div>
          </div>
          <div class="wz-pool">
            ${CAT_META.map(cm => {
              const items = WIZ_ITEMS.filter(it => it.cat === cm.id);
              const catSum = items.reduce((acc, it) => acc + (W.counts[it.key] || 0), 0);
              const isOpen = W.openCat === cm.id;
              const isDrumCat = cm.id === 'Akustik Bateri';
              return `
                <div class="wz-acc ${isOpen ? 'open' : ''} ${catSum > 0 ? 'has-sel' : ''} ${isDrumCat ? 'is-drum' : ''}">
                  <button type="button" class="wz-acc-h" data-wzacc="${esc(cm.id)}">
                    <span class="wz-acc-t"><i>${cm.ico}</i><b>${esc(cm.title)}</b></span>
                    <span class="wz-acc-r">
                      ${catSum > 0 ? `<em class="wz-acc-cnt">${catSum} seçili</em>` : '<em class="wz-acc-zero">0</em>'}
                      <span class="wz-acc-arr">${isOpen ? '▾' : '▸'}</span>
                    </span>
                  </button>
                  ${isOpen ? `
                    <div class="wz-acc-body">
                      ${isDrumCat ? `
                        <div class="wz-drum-packs">
                          <span class="wz-dp-lbl">⚡ HIZLI BATERİ PAKETİ SEÇ:</span>
                          <div class="wz-dp-row">
                            ${DRUM_PACKS.map(pk => `
                              <button type="button" class="wz-dp-btn" data-wzdrumpack="${pk.id}" title="${esc(pk.sub)}">
                                <b>${pk.lbl}</b><small>${esc(pk.sub)}</small>
                              </button>`).join('')}
                            <button type="button" class="wz-dp-clr" id="wzDrumClear" title="Yalnızca bateriyi temizle">✕</button>
                          </div>
                        </div>` : ''}
                      ${items.map(it => {
                        const cnt = W.counts[it.key] || 0;
                        const mode = getItemInputMode(it);
                        return `
                          <div class="wz-item ${cnt > 0 ? 'has' : ''}">
                            <div class="wz-iname"><span>${it.icon}</span><b>${esc(it.name)}</b></div>
                            ${it.inputOpts ? `
                              <div class="wz-ml">
                                ${it.inputOpts.map(opt => `
                                  <button type="button" class="${mode === opt ? 'on' : ''}" data-wzml="${it.key}:${opt}">${INPUT_LBL[opt] || opt.toUpperCase()}</button>
                                `).join('')}
                              </div>` : ''}
                            <div class="wz-cnt">
                              <button type="button" data-wzdec="${it.key}" ${cnt <= 0 ? 'disabled' : ''}>−</button>
                              <em>${cnt}</em>
                              <button type="button" data-wzinc="${it.key}">+</button>
                            </div>
                          </div>`;
                      }).join('')}
                    </div>` : ''}
                </div>`;
            }).join('')}
          </div>
        </div>

        <!-- SAĞ: ÖZEL KANAL HARİTASI + BOZUK XLR ATLAMA + AKILLI AKUSTİK RAPOR -->
        <div class="wz-col wz-right">
          <div class="wz-col-h">
            <b>2) KANAL YERLEŞİMİ &amp; AKUSTİK PLAN</b>
            <div class="wz-start-bar">
              <button type="button" class="wz-start-btn" id="wzOpenStartPop" title="Başlangıç kanalını dokunarak seç">
                BAŞLA: <b>${NG.chCode(clamp(W.startCh, 0, monoN - 1))}</b> ▾
              </button>
              <button type="button" class="wz-skip-btn ${W.skipCh.size ? 'has' : ''}" id="wzSkipTog">
                🚫 BOZUK / YEDEK (${W.skipCh.size})
              </button>
            </div>
          </div>

          ${W.skipPickerOpen ? `
            <div class="wz-skip-box">
              <div class="wz-skip-h">
                <span>Bozuk XLR / yedek kanallara dokunun (otomatik atlanır):</span>
                <button type="button" id="wzSkipClear">Temizle</button>
              </div>
              <div class="wz-skip-grid">
                ${Array.from({ length: monoN }, (_, i) => `
                  <button type="button" class="${W.skipCh.has(i) ? 'on' : ''}" data-wzskip="${i}">
                    ${W.skipCh.has(i) ? '🚫 ' : ''}${NG.chCode(i)}
                  </button>`).join('')}
              </div>
            </div>` : ''}

          <!-- AKILLI AKUSTİK & BATERİ TAVSİYE RAPORU -->
          <div class="wz-advice">
            ${plan.advice.map(a => `
              <div class="wz-adv ${a.type}">
                <b>${a.title}</b>
                <span>${esc(a.text)}</span>
              </div>`).join('')}
          </div>

          <!-- CANLI KANAL ATAMA TABLOSU (DOKUNMATİK BUTON · ZERO <select>) -->
          <div class="wz-patch-list">
            ${plan.rows.length ? plan.rows.map(r => `
              <div class="wz-prow ${r.busy ? 'is-busy' : ''} ${r.chIdx < 0 ? 'is-over' : ''}">
                <button type="button" class="wz-ch-btn ${r.chIdx < 0 ? 'err' : ''}"
                  data-wzpickrow="${esc(r.rowKey)}" data-wzpicklbl="${esc(r.label)}" data-wzpickcur="${r.chIdx}"
                  title="Hedef kanalı dokunarak değiştir">
                  <b>${r.chIdx >= 0 ? NG.chCode(r.chIdx) : 'YER YOK'}</b><i>▾</i>
                </button>
                <div class="wz-pname">
                  <b>${r.item.icon} ${esc(r.label)}</b>
                  <small>${r.inMode ? (INPUT_LBL[r.inMode] || r.inMode.toUpperCase()) + ' · ' : ''}${r.pan === 0 ? 'PAN C' : (r.pan < 0 ? 'L' + Math.abs(r.pan) : 'R' + r.pan)} · DCA ${r.dca + 1}${r.amix ? ' · AMIX X' : ''}${r.antiClashNote ? ' · ⚡ ' + esc(r.antiClashNote) : ''}</small>
                </div>
                <div class="wz-pbadges">
                  ${r.invertPhase ? '<span class="wz-bph" title="Otomatik Ø Faz Ters">Ø FAZ</span>' : ''}
                  ${r.phantomWarn ? '<span class="wz-b48">+48V</span>' : ''}
                  ${r.busy
                    ? `<span class="wz-bbusy" title="Mevcut: ${esc(r.curName)}">⚠ DOLU (${esc(r.curName)})</span>`
                    : (r.chIdx >= 0 ? '<span class="wz-bfree">BOŞ</span>' : '<span class="wz-berr">SIĞMADI</span>')}
                </div>
              </div>`).join('') : '<div class="wz-empty">Soldaki bölümlerden enstrüman veya üstten bir hazır sahne şablonu seçin.</div>'}
          </div>

          <!-- AKILLI SEÇENEKLER -->
          <div class="wz-opts">
            <button type="button" class="${W.optPan ? 'on' : ''}" data-wzopt="optPan">${W.optPan ? '✓ ' : ''}Oto Pan</button>
            <button type="button" class="${W.optDca ? 'on' : ''}" data-wzopt="optDca">${W.optDca ? '✓ ' : ''}Oto DCA</button>
            <button type="button" class="${W.optFx ? 'on' : ''}" data-wzopt="optFx">${W.optFx ? '✓ ' : ''}FX Önerisi</button>
            <button type="button" class="${W.optAntiClash ? 'on' : ''}" data-wzopt="optAntiClash">${W.optAntiClash ? '✓ ' : ''}Çakışma Önle</button>
          </div>

          ${W.confirmBusy ? `
            <div class="cl-warn-bar">
              <span>⚠ <b>${W.confirmBusy.busyRows.length} hedef kanal dolu</b> (${W.confirmBusy.busyRows.slice(0, 6).map(r => NG.chCode(r.chIdx)).join(', ')}${W.confirmBusy.busyRows.length > 6 ? '…' : ''}). Mevcut ayarlar silinip üzerine yazılsın mı?</span>
              <div class="cl-warn-acts">
                <button type="button" class="cl-btn red" id="wzConfOverwrite">✓ EVET, ÜZERİNE YAZ</button>
                <button type="button" class="cl-btn cyan" id="wzConfSkipBusy">⏭ DOLU KANALLARI ATLA</button>
                <button type="button" class="cl-btn" id="wzConfCancel">✕ İPTAL</button>
              </div>
            </div>` : ''}

          <div class="wz-foot">
            <button type="button" class="cl-btn green wz-apply" id="wzApplyBtn" ${!plan.rows.length ? 'disabled' : ''}>
              ⚡ ${plan.rows.filter(r => r.chIdx >= 0).length} KANALA SAHNE PLANINI UYGULA
            </button>
            ${W.undoStack.length ? '<button type="button" class="cl-btn amber" id="wzUndoBtn">↩ TÜM SAHNEYİ GERİ AL</button>' : ''}
          </div>
        </div>
      </div>

      ${buildChannelPickerHtml(monoN)}
    </div>`;
}

function wireEvents(root, rerender) {
  const safeRender = () => { if (typeof rerender === 'function') rerender(); };

  root.querySelectorAll('[data-wztpl]').forEach(b => b.onclick = () => {
    const tpl = STAGE_TEMPLATES.find(t => t.id === b.dataset.wztpl);
    if (!tpl) return;
    W.templateId = tpl.id;
    W.counts = Object.assign({}, tpl.counts);
    W.modes = Object.assign({}, tpl.modes);
    if (tpl.openCat) W.openCat = tpl.openCat;
    W.customChMap = Object.create(null);
    W.confirmBusy = null;
    W.chPicker = null;
    safeRender();
  });

  // Akordiyon aç/kapa (tek bölüm açık — kalabalık görüntü yok!)
  root.querySelectorAll('[data-wzacc]').forEach(b => b.onclick = () => {
    const cat = b.dataset.wzacc;
    W.openCat = (W.openCat === cat) ? '' : cat;
    safeRender();
  });

  // Özel Akustik Bateri 1-tık paketleri (diğer enstrümanları korur, sadece bateriyi günceller!)
  root.querySelectorAll('[data-wzdrumpack]').forEach(b => b.onclick = () => {
    const pk = DRUM_PACKS.find(p => p.id === b.dataset.wzdrumpack);
    if (!pk) return;
    DRUM_KEYS.forEach(k => delete W.counts[k]);
    Object.assign(W.counts, pk.counts);
    W.templateId = 'custom';
    W.confirmBusy = null;
    safeRender();
  });
  const drumClr = root.querySelector('#wzDrumClear');
  if (drumClr) drumClr.onclick = () => {
    DRUM_KEYS.forEach(k => delete W.counts[k]);
    W.templateId = 'custom';
    W.confirmBusy = null;
    safeRender();
  };

  const clrAll = root.querySelector('#wzClearAll');
  if (clrAll) clrAll.onclick = () => {
    W.templateId = 'empty';
    W.counts = {};
    W.customChMap = Object.create(null);
    W.confirmBusy = null;
    safeRender();
  };

  root.querySelectorAll('[data-wzinc]').forEach(b => b.onclick = () => {
    const k = b.dataset.wzinc;
    W.templateId = 'custom';
    W.counts[k] = clamp((W.counts[k] || 0) + 1, 0, 12);
    W.confirmBusy = null;
    safeRender();
  });
  root.querySelectorAll('[data-wzdec]').forEach(b => b.onclick = () => {
    const k = b.dataset.wzdec;
    W.templateId = 'custom';
    W.counts[k] = clamp((W.counts[k] || 0) - 1, 0, 12);
    if (W.counts[k] === 0) delete W.counts[k];
    W.confirmBusy = null;
    safeRender();
  });
  root.querySelectorAll('[data-wzml]').forEach(b => b.onclick = () => {
    const [k, m] = b.dataset.wzml.split(':');
    W.modes[k] = m;
    W.confirmBusy = null;
    safeRender();
  });

  // Dokunmatik Başlangıç Kanalı Yüzer Penceresi
  const openStartPop = root.querySelector('#wzOpenStartPop');
  if (openStartPop) openStartPop.onclick = () => {
    W.chPicker = { kind: 'start' };
    safeRender();
  };

  // Satır içi Dokunmatik Kanal Değiştirici Yüzer Penceresi
  root.querySelectorAll('[data-wzpickrow]').forEach(b => b.onclick = () => {
    W.chPicker = {
      kind: 'row',
      rowKey: b.dataset.wzpickrow,
      label: b.dataset.wzpicklbl || '',
      curCh: +b.dataset.wzpickcur
    };
    safeRender();
  });

  const chPopBd = root.querySelector('#wzChPopBd');
  if (chPopBd) chPopBd.onclick = e => { if (e.target === chPopBd) { W.chPicker = null; safeRender(); } };
  const chPopClose = root.querySelector('#wzChPopClose');
  if (chPopClose) chPopClose.onclick = () => { W.chPicker = null; safeRender(); };

  root.querySelectorAll('[data-wzpickval]').forEach(b => b.onclick = () => {
    const idx = +b.dataset.wzpickval;
    if (!W.chPicker || isNaN(idx) || idx < 0) return;
    if (W.chPicker.kind === 'start') {
      W.startCh = idx;
      W.customChMap = Object.create(null);
    } else if (W.chPicker.kind === 'row') {
      const rk = W.chPicker.rowKey;
      Object.keys(W.customChMap).forEach(k => { if (W.customChMap[k] === idx) delete W.customChMap[k]; });
      W.customChMap[rk] = idx;
    }
    W.chPicker = null;
    W.confirmBusy = null;
    safeRender();
  });

  const skipTog = root.querySelector('#wzSkipTog');
  if (skipTog) skipTog.onclick = () => { W.skipPickerOpen = !W.skipPickerOpen; safeRender(); };
  const skipClr = root.querySelector('#wzSkipClear');
  if (skipClr) skipClr.onclick = () => { W.skipCh.clear(); W.customChMap = Object.create(null); safeRender(); };
  root.querySelectorAll('[data-wzskip]').forEach(b => b.onclick = () => {
    const idx = +b.dataset.wzskip;
    if (W.skipCh.has(idx)) W.skipCh.delete(idx);
    else W.skipCh.add(idx);
    W.confirmBusy = null;
    safeRender();
  });

  root.querySelectorAll('[data-wzopt]').forEach(b => b.onclick = () => {
    const k = b.dataset.wzopt;
    W[k] = !W[k];
    safeRender();
  });

  const applyBtn = root.querySelector('#wzApplyBtn');
  if (applyBtn) applyBtn.onclick = () => {
    const plan = buildPatchPlan();
    if (plan.busyRows.length > 0) {
      W.confirmBusy = plan;
      safeRender();
      return;
    }
    applyPlan(plan, false);
    W.confirmBusy = null;
    safeRender();
  };

  const confOv = root.querySelector('#wzConfOverwrite');
  if (confOv) confOv.onclick = () => {
    const plan = W.confirmBusy || buildPatchPlan();
    applyPlan(plan, false);
    W.confirmBusy = null;
    safeRender();
  };
  const confSk = root.querySelector('#wzConfSkipBusy');
  if (confSk) confSk.onclick = () => {
    const plan = W.confirmBusy || buildPatchPlan();
    applyPlan(plan, true);
    W.confirmBusy = null;
    safeRender();
  };
  const confCn = root.querySelector('#wzConfCancel');
  if (confCn) confCn.onclick = () => { W.confirmBusy = null; safeRender(); };

  const undoBtn = root.querySelector('#wzUndoBtn');
  if (undoBtn) undoBtn.onclick = () => { undoWizard(); W.confirmBusy = null; safeRender(); };
}

NG.StageWizard = {
  buildHtml,
  wireEvents,
  buildPatchPlan,
  applyPlan,
  undoWizard,
  openInLib() {
    if (NG.ChannelLibrary && typeof NG.ChannelLibrary.open === 'function') {
      NG.ChannelLibrary.open({ mode: 'wizard' });
    }
  }
};
})();
