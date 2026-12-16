/* =========================================================
   NEXTGEN MIX · modules/scenes.js
   Evrensel Cue List (Crossfade + Auto-Follow), Scenes,
   Recall Filter, Channel Presets & XR18 64-Snapshot Modülü
   ========================================================= */
(() => {
'use strict';
const NG = window.NG;
const { $, $$, clamp, S, G, chCode } = NG;

const STORAGE_KEY = 'ngmix_scenes_v1';
const RF_COLS = ['Processing', 'Mute', 'Level', 'Main On', 'Pan', 'Routing', 'Name & Colour'];
const RF_ROWS = ['Inputs 1–8', 'Inputs 9–16', 'Aux 17/18', 'Mixes / Aux', 'FX Units', 'DCAs', 'Mute Groups'];

const CUE_TYPES = [
  { id: 'song',   lbl: '🎵 ŞARKI',    col: '#1ec8ff' },
  { id: 'act',    lbl: '🎭 PERDE',    col: '#c97aff' },
  { id: 'speech', lbl: '🎤 KONUŞMA',  col: '#2ee673' },
  { id: 'media',  lbl: '🎬 VİDEO/FON',col: '#ffb830' },
  { id: 'final',  lbl: '⭐ FİNAL',    col: '#ff6b74' }
];

const DEFAULT_PRESETS = [
  {
    id: 'P01', name: 'Kürsü & Konuşmacı (Net Vokal)', cat: 'Vokal & Konuşma', locked: true, time: 'Fabrika',
    note: '110 Hz HPF, 260 Hz kutu uğultusu -4.5 dB temizlik, 3.2 kHz artikülasyon +3.5 dB ve dengeli 3:1 kompresyon.',
    data: {
      lc: true, lcFreq: 110,
      gate: { on: true, mode: 'GATE', thr: -44, range: 20, att: 8, hold: 180, rel: 360 },
      eq: { on: true, bands: [
        { n: '1·LF', on: true, f: 120, g: -2.5, q: 1.2 },
        { n: '2·LM', on: true, f: 260, g: -4.5, q: 2.8 },
        { n: '3·HM', on: true, f: 3200, g: 3.5, q: 1.8 },
        { n: '4·HF', on: true, f: 8500, g: 1.5, q: 0.9 }
      ]},
      comp: { on: true, thr: -18, ratio: 3.0, makeup: 3.0, att: 18, rel: 140, knee: 'SOFT', mode: 'COMP' }
    }
  },
  {
    id: 'P02', name: 'Solist Vokal (Canlı Sahne)', cat: 'Vokal & Konuşma', locked: true, time: 'Fabrika',
    note: '100 Hz HPF, 320 Hz çamur temizliği, 4.5 kHz varlık ve 10 kHz hava parlaklığı + sıcak 3.5:1 vokal kompresörü.',
    data: {
      lc: true, lcFreq: 100,
      gate: { on: false, mode: 'EXP2', thr: -48, range: 14, att: 6, hold: 120, rel: 280 },
      eq: { on: true, bands: [
        { n: '1·LF', on: true, f: 140, g: -1.5, q: 1.1 },
        { n: '2·LM', on: true, f: 320, g: -3.5, q: 2.4 },
        { n: '3·HM', on: true, f: 4500, g: 3.0, q: 1.6 },
        { n: '4·HF', on: true, f: 10500, g: 2.5, q: 0.8 }
      ]},
      comp: { on: true, thr: -16, ratio: 3.5, makeup: 3.5, att: 12, rel: 120, knee: 'SOFT', mode: 'COMP' }
    }
  },
  {
    id: 'P03', name: 'Kick Drum / Cajon Punch', cat: 'Davul & Perküsyon', locked: true, time: 'Fabrika',
    note: '40 Hz alt koruma, 65 Hz derin vurgu +4.5 dB, 340 Hz karton temizliği -6 dB, 3.8 kHz tokmak atağı ve hızlı Gate.',
    data: {
      lc: true, lcFreq: 40,
      gate: { on: true, mode: 'GATE', thr: -36, range: 30, att: 2, hold: 65, rel: 180 },
      eq: { on: true, bands: [
        { n: '1·LF', on: true, f: 65, g: 4.5, q: 1.4 },
        { n: '2·LM', on: true, f: 340, g: -6.0, q: 2.6 },
        { n: '3·HM', on: true, f: 3800, g: 3.5, q: 1.9 },
        { n: '4·HF', on: true, f: 9000, g: -1.5, q: 0.9 }
      ]},
      comp: { on: true, thr: -14, ratio: 4.2, makeup: 3.0, att: 22, rel: 110, knee: 'HARD', mode: 'COMP' }
    }
  },
  {
    id: 'P04', name: 'Bağlama & Akustik Gitar', cat: 'Gitar & Enstrüman', locked: true, time: 'Fabrika',
    note: '95 Hz HPF, 240 Hz gövde kontrolü, 2.8 kHz mızrap netliği ve 8.5 kHz tel ışıltısı.',
    data: {
      lc: true, lcFreq: 95,
      gate: { on: false, mode: 'GATE', thr: -50, range: 16, att: 10, hold: 160, rel: 350 },
      eq: { on: true, bands: [
        { n: '1·LF', on: true, f: 130, g: -1.5, q: 1.2 },
        { n: '2·LM', on: true, f: 240, g: -3.2, q: 2.2 },
        { n: '3·HM', on: true, f: 2800, g: 2.8, q: 1.7 },
        { n: '4·HF', on: true, f: 8500, g: 2.2, q: 0.9 }
      ]},
      comp: { on: true, thr: -20, ratio: 2.8, makeup: 2.0, att: 16, rel: 150, knee: 'SOFT', mode: 'COMP' }
    }
  },
  {
    id: 'P05', name: 'Piyano & Klavye (Dengeli)', cat: 'Tuşlu & Synth', locked: true, time: 'Fabrika',
    note: '65 Hz alt temizlik, 420 Hz hafif sadeleştirme ve geniş stereo sıcaklık için 6 kHz parlaklık.',
    data: {
      lc: true, lcFreq: 65,
      gate: { on: false, mode: 'GATE', thr: -55, range: 12, att: 12, hold: 200, rel: 400 },
      eq: { on: true, bands: [
        { n: '1·LF', on: true, f: 95, g: 1.2, q: 1.0 },
        { n: '2·LM', on: true, f: 420, g: -2.2, q: 1.8 },
        { n: '3·HM', on: true, f: 2600, g: 1.8, q: 1.5 },
        { n: '4·HF', on: true, f: 6800, g: 2.0, q: 0.8 }
      ]},
      comp: { on: true, thr: -19, ratio: 2.4, makeup: 1.5, att: 24, rel: 190, knee: 'SOFT', mode: 'COMP' }
    }
  },
  {
    id: 'P06', name: 'Bas Gitar (Tight Low-End)', cat: 'Bas & Alt Frekans', locked: true, time: 'Fabrika',
    note: '38 Hz sub temizliği, 85 Hz dolgun bas +3.5 dB, 250 Hz boşaltma, 1.4 kHz parmak/pena tanımı ve sıkı 4:1 kompresyon.',
    data: {
      lc: true, lcFreq: 38,
      gate: { on: false, mode: 'GATE', thr: -46, range: 20, att: 6, hold: 140, rel: 300 },
      eq: { on: true, bands: [
        { n: '1·LF', on: true, f: 85, g: 3.5, q: 1.3 },
        { n: '2·LM', on: true, f: 250, g: -3.5, q: 2.0 },
        { n: '3·HM', on: true, f: 1400, g: 2.5, q: 1.6 },
        { n: '4·HF', on: true, f: 5000, g: -2.0, q: 0.9 }
      ]},
      comp: { on: true, thr: -16, ratio: 4.0, makeup: 3.5, att: 14, rel: 130, knee: 'HARD', mode: 'COMP' }
    }
  }
];

/* Canlı motor durumları (Crossfade, Auto-Follow, Show Kronometresi) */
let fadeRafId = 0;
let followTimerId = 0;
let livePhase = null; // { kind: 'fade'|'follow', label: '', startTs, durMs, nextCueIdx }
let showTimer = { running: false, elapsedMs: 0, startTs: 0, intervalId: 0 };

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function nowTimeStr() {
  const d = new Date();
  return String(d.getDate()).padStart(2, '0') + '.' +
         String(d.getMonth() + 1).padStart(2, '0') + ' ' +
         String(d.getHours()).padStart(2, '0') + ':' +
         String(d.getMinutes()).padStart(2, '0');
}

function fmtShowClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

/* ---------------- Tam Kapsamlı Snapshot (Kanal + Bus + LR + FX Rack + Automix + G) ---------------- */
function makeSnapshot() {
  return {
    v: 2,
    ch: deepClone(S.ch),
    buses: deepClone(S.buses || []),
    mainLr: deepClone(S.mainLr || null),
    fxRets: deepClone(S.fxRets || []),
    fxRack: deepClone(S.fxRack || []),
    automix: deepClone(S.automix || { xOn: true, yOn: true, on: true, bank: 0 }),
    g: deepClone(G)
  };
}

function saveScenesLocal() {
  if (!S.scState) return;
  try {
    const st = S.scState;
    const payload = {
      v: 2,
      list: st.list,
      cues: st.cues,
      rf: st.rf,
      presets: st.presets
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (e) { /* depolama kotası aşımı */ }
}
NG.saveScenesLocal = saveScenesLocal;

function ensureScenesState() {
  if (S.scState) return;
  const baseSnap = makeSnapshot();

  // Farklı gerçekçi demo sahneleri (Fade / Cue testinde gözle görülür hareket!)
  const snapWalkIn = deepClone(baseSnap);
  snapWalkIn.ch.forEach((c, i) => { c.mute = i < 16; c.db = i >= 16 ? -6 : -100; });

  const snapSpeech = deepClone(baseSnap);
  snapSpeech.ch.forEach((c, i) => { c.mute = (i > 1 && i < 16); c.db = i <= 1 ? 0 : (i >= 16 ? -24 : -40); });

  const snapVideo = deepClone(baseSnap);
  snapVideo.ch.forEach((c, i) => { c.mute = (i !== 6 && i !== 7 && i !== 16); c.db = (i === 6 || i === 7 || i === 16) ? 0 : -100; });

  const snapLive = deepClone(baseSnap);
  snapLive.ch.forEach((c, i) => { c.mute = false; c.db = i < 6 ? -2 : (i < 12 ? -4 : -12); });

  const defList = [
    { id: '001', name: 'Walk In & Fon Müziği',        locked: true,  fade: 2.0, follow: 0.0, midi: 'PC 01', time: nowTimeStr(), note: 'Salon giriş müziği (AUX IN) açık, sahne mikrofonları sessiz.', snap: snapWalkIn },
    { id: '002', name: 'Açılış & Protokol Konuşması', locked: false, fade: 1.5, follow: 0.0, midi: 'PC 02', time: nowTimeStr(), note: 'Kürsü 1 ve Telsiz 1 aktif, fon müziği -24 dB arka planda.', snap: snapSpeech },
    { id: '003', name: 'Sunum & Video Gösterimi',     locked: false, fade: 1.0, follow: 0.0, midi: 'PC 03', time: nowTimeStr(), note: 'PC L/R ve AUX IN 0 dB açık, salon mikrofonları mute.', snap: snapVideo },
    { id: '004', name: 'Canlı Performans & Orkestra', locked: false, fade: 2.0, follow: 0.0, midi: 'PC 04', time: nowTimeStr(), note: 'Vokal, bağlama, gitar, piyano ve FX 1–3 efektleri devrede.', snap: snapLive }
  ];

  const defCues = [
    { id: 'Q01', name: 'Salon Kapı Açılış · Fon',    type: 'media',  sceneId: '001', hwSnap: 1, fade: 2.0, follow: 0.0, note: 'Konuklar yerleşirken yumuşak giriş müziği.', media: { enabled: true, action: 'cue', cueNum: 1, customOsc: '' } },
    { id: 'Q02', name: 'Sunucu Anons & Hoş Geldiniz', type: 'speech', sceneId: '002', hwSnap: 2, fade: 1.5, follow: 0.0, note: 'Işıklar kısılır, Kürsü 1 ve Telsiz 1 açılır.', media: { enabled: true, action: 'cue', cueNum: 2, customOsc: '' } },
    { id: 'Q03', name: 'Tanıtım Filmi (VTR)',         type: 'media',  sceneId: '003', hwSnap: 3, fade: 1.0, follow: 0.0, note: 'Reji işaretiyle PC L/R videosu başlar.', media: { enabled: true, action: 'cue', cueNum: 3, customOsc: '' } },
    { id: 'Q04', name: '1. Perde · Canlı Konser',     type: 'song',   sceneId: '004', hwSnap: 4, fade: 2.0, follow: 0.0, note: 'Orkestra girişi — tüm vokal ve enstrümanlar aktif.', media: { enabled: true, action: 'cue', cueNum: 4, customOsc: '' } },
    { id: 'Q05', name: 'Final & Kapanış Müziği',      type: 'final',  sceneId: '001', hwSnap: 5, fade: 3.0, follow: 0.0, note: 'Alkış sonrası 3 saniyede yumuşak çıkış fonu.', media: { enabled: true, action: 'fadeaudio', cueNum: 5, customOsc: '' } }
  ];

  const defRf = {
    'Inputs 1–8':  [false, false, false, false, false, false, false],
    'Inputs 9–16': [false, false, false, false, false, false, false],
    'Aux 17/18':   [false, false, false, false, false, false, false],
    'Mixes / Aux': [false, false, false, false, false, false, false],
    'FX Units':    [false, false, false, false, false, false, false],
    'DCAs':        [false, false, false, false, false, false, false],
    'Mute Groups': [false, false, false, false, false, false, false]
  };

  let loaded = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) loaded = JSON.parse(raw);
  } catch (e) { loaded = null; }

  S.scState = {
    tab: 'cue',           // 'cue' | 'scenes' | 'filter' | 'presets' | 'show'
    selIdx: 0,
    loadedIdx: -1,
    cueSelIdx: 0,
    cueActiveIdx: -1,
    cueNextIdx: 0,
    search: '',
    undoSnap: null,
    list: (loaded && Array.isArray(loaded.list) && loaded.list.length) ? loaded.list : defList,
    cues: (loaded && Array.isArray(loaded.cues) && loaded.cues.length) ? loaded.cues : defCues,
    rf: (loaded && loaded.rf) ? loaded.rf : defRf,
    presetSel: 0,
    targetCh: clamp(S.sel || 0, 0, S.ch.length - 1),
    presetBlocks: { pre: true, gate: true, peq: true, comp: true, sends: false },
    presets: (loaded && Array.isArray(loaded.presets) && loaded.presets.length) ? loaded.presets : deepClone(DEFAULT_PRESETS),
    hwSnapSlot: 1,
    hwSnapBank: 0,
    hwSnapName: 'Sahne_01'
  };

  if (!S.hwSnapState) {
    S.hwSnapState = {
      index: 1,
      names: Array.from({ length: 100 }, (_, i) => i < 4 ? defList[i].name.slice(0, 16) : '')
    };
  } else if (Array.isArray(S.hwSnapState.names) && S.hwSnapState.names.length < 100) {
    while (S.hwSnapState.names.length < 100) S.hwSnapState.names.push('');
  }
}

function getActiveHwMeta() {
  const m = (S && (S.mixer === 'qu24' || S.mixer === 'x32')) ? S.mixer : 'xr18';
  if (m === 'qu24') {
    return {
      id: 'qu24', lbl: 'Qu-24', total: 100, perBank: 20,
      banks: ['1–20', '21–40', '41–60', '61–80', '81–100'],
      title: '🎛 QU-24 DAHİLİ SAHNE BELLEĞİ (SCENES · 1–100)',
      sub: 'Bağlı Allen & Heath Qu-24 mikserin dahili 100 sahne yuvası',
      placeholder: 'Qu-24 Sahne Adı'
    };
  }
  if (m === 'x32') {
    return {
      id: 'x32', lbl: 'X32', total: 100, perBank: 20,
      banks: ['1–20', '21–40', '41–60', '61–80', '81–100'],
      title: '🎛 X32 / M32 DAHİLİ SAHNE BELLEĞİ (1–100)',
      sub: 'Bağlı Behringer X32/M32 mikserin dahili 100 sahne yuvası',
      placeholder: 'X32 Sahne Adı'
    };
  }
  return {
    id: 'xr18', lbl: 'XR18', total: 64, perBank: 16,
    banks: ['1–16', '17–32', '33–48', '49–64'],
    title: '🎛 XR18 DAHİLİ BELLEK SNAPSHOT (/-snap · 1–64)',
    sub: 'Bağlı XR18 mikserin dahili 64 hafıza yuvası',
    placeholder: 'XR18 Snapshot Adı'
  };
}

/* ---------------- Canlı Crossfade & Auto-Follow Motoru ---------------- */
function cancelLiveTimers() {
  if (fadeRafId) { cancelAnimationFrame(fadeRafId); fadeRafId = 0; }
  if (followTimerId) { clearInterval(followTimerId); followTimerId = 0; }
  livePhase = null;
  updateLiveProgBar();
}

function updateLiveProgBar() {
  const bar = $('#scLiveProg');
  if (!bar) return;
  if (!livePhase) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  bar.classList.toggle('is-follow', livePhase.kind === 'follow');
  const elapsed = Math.max(0, performance.now() - livePhase.startTs);
  const ratio = clamp(elapsed / Math.max(1, livePhase.durMs), 0, 1);
  const fill = $('#scLiveProgFill');
  const txt = $('#scLiveProgTxt');
  if (fill) fill.style.width = ((livePhase.kind === 'follow' ? (1 - ratio) : ratio) * 100).toFixed(1) + '%';
  if (txt) {
    const remSec = Math.max(0, (livePhase.durMs - elapsed) / 1000).toFixed(1);
    const elSec = Math.min(livePhase.durMs / 1000, elapsed / 1000).toFixed(1);
    txt.textContent = livePhase.kind === 'follow'
      ? `AUTO-FOLLOW: ${remSec}s → ${livePhase.label}`
      : `CROSSFADE: ${elSec}s / ${(livePhase.durMs / 1000).toFixed(1)}s · ${livePhase.label}`;
  }
}

function applySceneSnapshot(sc, overrideFadeSec, onDone) {
  if (!sc || !sc.snap) return;
  cancelLiveTimers();

  const st = S.scState;
  st.undoSnap = makeSnapshot();

  const rf = st.rf;
  const br = NG.MixerBridge;
  const isSafe = (rowName, colIdx) => !!(rf[rowName] && rf[rowName][colIdx]);
  const fadeSec = Math.max(0, Number(overrideFadeSec !== undefined ? overrideFadeSec : (sc.fade || 0)));
  const fadeTargets = []; // { apply(db), send(db), from, to }

  // 1) Giriş Kanalları (Dinamik monoCh + AUX/ST)
  const monoN = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
  const snapChs = sc.snap.ch || [];
  snapChs.forEach((srcCh, i) => {
    const dst = S.ch[i];
    if (!dst) return;
    const rowName = i < 8 ? 'Inputs 1–8' : (i < monoN ? 'Inputs 9–16' : 'Aux 17/18');

    if (!isSafe(rowName, 0)) { // Processing
      dst.gain = srcCh.gain; dst.trim = srcCh.trim; dst.v48 = srcCh.v48; dst.phase = srcCh.phase;
      dst.lc = srcCh.lc; dst.lcFreq = srcCh.lcFreq;
      dst.gate = deepClone(srcCh.gate);
      dst.comp = deepClone(srcCh.comp);
      dst.eq = deepClone(srcCh.eq);
      if (br) br.pushFullChannel(i, dst, { pre: true, gate: true, peq: true, comp: true });
    }
    if (!isSafe(rowName, 1)) { // Mute
      dst.mute = !!srcCh.mute;
      if (br) br.setStripMute('ch', i, dst.mute);
    }
    if (!isSafe(rowName, 2)) { // Level (Crossfade destekli!)
      const fromDb = dst.db, toDb = srcCh.db;
      if (fadeSec > 0.05 && Math.abs(fromDb - toDb) > 0.2) {
        fadeTargets.push({
          from: fromDb, to: toDb,
          apply: v => { dst.db = v; },
          send: v => { if (br) br.setStripFader('ch', i, v); }
        });
      } else {
        dst.db = toDb;
        if (br) br.setStripFader('ch', i, dst.db);
      }
    }
    if (!isSafe(rowName, 3)) { // Main On (LR Assign)
      dst.lrAssign = srcCh.lrAssign !== false;
      if (br) br.setMainAssign(i, dst.lrAssign, 'ch');
    }
    if (!isSafe(rowName, 4)) { // Pan
      dst.pan = srcCh.pan;
      if (br) br.setPan(i, dst.pan);
    }
    if (!isSafe(rowName, 5)) { // Routing (Source, Sends, DCA/MG)
      dst.src = srcCh.src;
      dst.sends = deepClone(srcCh.sends);
      dst.dca = [...(srcCh.dca || [0, 0, 0, 0])];
      dst.mg = [...(srcCh.mg || [0, 0, 0, 0])];
      if (br) {
        br.setInputSource(i, dst.src === 'USB B');
        br.setChMuteGroups(i, dst.mg);
        dst.sends.bus.forEach((s, k) => { br.setSendLevel(i, k + 1, s.db); br.setSendOn(i, k + 1, s.on); });
        dst.sends.fx.forEach((s, k) => {
          const fxNum = NG.getFxSendNum ? NG.getFxSendNum(k) : (7 + k);
          br.setSendLevel(i, fxNum, s.db);
          br.setSendOn(i, fxNum, s.on);
        });
      }
    }
    if (!isSafe(rowName, 6)) { // Name & Colour
      dst.name = srcCh.name; dst.color = srcCh.color; dst.icon = srcCh.icon;
      if (br) { br.setChannelName('ch', i, dst.name); br.setChannelColor('ch', i, dst.color); }
    }
  });

  // 2) Mixes / Aux (BUS 1–6 + MAIN LR)
  if (sc.snap.g) {
    const sg = sc.snap.g;
    if (!isSafe('Mixes / Aux', 1)) {
      if (Array.isArray(sg.busMute)) { G.busMute = [...sg.busMute]; if (br) G.busMute.forEach((m, k) => br.setStripMute('bus', k, m)); }
      G.mmute = !!sg.mmute; if (br) br.setLrMute(G.mmute);
    }
    if (!isSafe('Mixes / Aux', 2)) {
      if (Array.isArray(sg.busDb)) {
        sg.busDb.forEach((toDb, k) => {
          const fromDb = G.busDb[k];
          if (fadeSec > 0.05 && Math.abs(fromDb - toDb) > 0.2) {
            fadeTargets.push({ from: fromDb, to: toDb, apply: v => { G.busDb[k] = v; }, send: v => { if (br) br.setStripFader('bus', k, v); } });
          } else { G.busDb[k] = toDb; if (br) br.setStripFader('bus', k, toDb); }
        });
      }
      if (typeof sg.mdb === 'number') {
        const fromDb = G.mdb, toDb = sg.mdb;
        if (fadeSec > 0.05 && Math.abs(fromDb - toDb) > 0.2) {
          fadeTargets.push({ from: fromDb, to: toDb, apply: v => { G.mdb = v; }, send: v => { if (br) br.setLrDb(v); } });
        } else { G.mdb = toDb; if (br) br.setLrDb(toDb); }
      }
    }
    if (!isSafe('Mixes / Aux', 0) && Array.isArray(sc.snap.buses)) {
      sc.snap.buses.forEach((sb, bi) => {
        if (!S.buses[bi]) return;
        S.buses[bi].eq = deepClone(sb.eq);
        S.buses[bi].comp = deepClone(sb.comp);
        S.buses[bi].pan = sb.pan;
      });
      if (sc.snap.mainLr && S.mainLr) {
        S.mainLr.eq = deepClone(sc.snap.mainLr.eq);
        S.mainLr.comp = deepClone(sc.snap.mainLr.comp);
      }
    }

    // 3) FX Units (FX 1–4 Return/Send Fader + FX Rack)
    if (!isSafe('FX Units', 1)) {
      if (Array.isArray(sg.fxMute)) { G.fxMute = [...sg.fxMute]; if (br) G.fxMute.forEach((m, k) => br.setStripMute('fx', k, m)); }
      if (Array.isArray(sg.fxSendMute)) { G.fxSendMute = [...sg.fxSendMute]; if (br) G.fxSendMute.forEach((m, k) => br.setStripMute('fxsend', k, m)); }
    }
    if (!isSafe('FX Units', 2)) {
      if (Array.isArray(sg.fxDb)) {
        sg.fxDb.forEach((toDb, k) => {
          const fromDb = G.fxDb[k];
          if (fadeSec > 0.05 && Math.abs(fromDb - toDb) > 0.2) {
            fadeTargets.push({ from: fromDb, to: toDb, apply: v => { G.fxDb[k] = v; }, send: v => { if (br) br.setStripFader('fx', k, v); } });
          } else { G.fxDb[k] = toDb; if (br) br.setStripFader('fx', k, toDb); }
        });
      }
      if (Array.isArray(sg.fxSendDb)) {
        sg.fxSendDb.forEach((toDb, k) => { G.fxSendDb[k] = toDb; if (br) br.setStripFader('fxsend', k, toDb); });
      }
    }
    const expectedFxSlots = Array.isArray(S.fxRack) ? S.fxRack.length : 4;
    if (!isSafe('FX Units', 0) && Array.isArray(sc.snap.fxRack) && sc.snap.fxRack.length > 0 && sc.snap.fxRack.length === expectedFxSlots) {
      S.fxRack = deepClone(sc.snap.fxRack);
      if (br) {
        S.fxRack.forEach((fx, k) => {
          if (fx.xrTypeId !== undefined) br.setFxType(k, fx.xrTypeId);
          br.setFxInsertMode(k, fx.mode === 'INSERT');
        });
      }
    }

    // 4) DCAs & Mute Groups
    if (!isSafe('DCAs', 1) && Array.isArray(sg.dcaMute)) G.dcaMute = [...sg.dcaMute];
    if (!isSafe('DCAs', 2) && Array.isArray(sg.dcaDb)) G.dcaDb = [...sg.dcaDb];
    if (!isSafe('Mute Groups', 1) && Array.isArray(sg.mgMute)) {
      G.mgMute = [...sg.mgMute];
      if (br) G.mgMute.forEach((m, k) => br.setMuteGroup(k, m));
    }
  }

  if (NG.buildStrips) NG.buildStrips();
  if (NG.renderAll) NG.renderAll();

  // Crossfade gerekiyorsa zamanlı pürüzsüz fader akışını başlat
  if (fadeSec > 0.05 && fadeTargets.length > 0) {
    const startTs = performance.now();
    const durMs = fadeSec * 1000;
    let lastOscTs = 0;
    livePhase = { kind: 'fade', label: sc.name, startTs, durMs };
    updateLiveProgBar();

    const stepFade = (now) => {
      const elapsed = now - startTs;
      const u = clamp(elapsed / durMs, 0, 1);
      // Cubic ease-in-out
      const ease = u < 0.5 ? (4 * u * u * u) : (1 - Math.pow(-2 * u + 2, 3) / 2);
      const sendOscNow = (u >= 1) || ((now - lastOscTs) >= 48);
      if (sendOscNow) lastOscTs = now;

      for (let i = 0; i < fadeTargets.length; i++) {
        const ft = fadeTargets[i];
        const fFrom = Math.max(-70, ft.from);
        const fTo = Math.max(-70, ft.to);
        let curDb = fFrom + (fTo - fFrom) * ease;
        if (u >= 1) curDb = ft.to;
        else if (curDb <= -68 && ft.to <= -90) curDb = -100;
        else curDb = Math.round(curDb * 10) / 10;
        ft.apply(curDb);
        if (sendOscNow) ft.send(curDb);
      }

      if (NG.renderAll) NG.renderAll();
      updateLiveProgBar();

      if (u < 1) {
        fadeRafId = requestAnimationFrame(stepFade);
      } else {
        fadeRafId = 0;
        livePhase = null;
        updateLiveProgBar();
        if (onDone) onDone();
      }
    };
    fadeRafId = requestAnimationFrame(stepFade);
  } else {
    if (onDone) onDone();
  }
}

function ensureCueMedia(cue, idx = 0) {
  if (!cue) return { enabled: true, action: 'cue', cueNum: idx + 1, customOsc: '' };
  if (typeof cue.hwSnap !== 'number') cue.hwSnap = 0;
  if (!cue.media || typeof cue.media !== 'object') {
    cue.media = { enabled: true, action: 'cue', cueNum: idx + 1, customOsc: '' };
  }
  return cue.media;
}

function fmtCueMediaBadge(cue, idx = 0) {
  const m = ensureCueMedia(cue, idx);
  if (m.enabled === false) return '<span class="cb-media-badge off">Medya Kapalı</span>';
  const act = m.action || 'cue';
  if (act === 'cue') return `<span class="cb-media-badge">🎬 CUE #${m.cueNum || (idx + 1)}</span>`;
  if (act === 'custom') return `<span class="cb-media-badge">📡 ${esc((m.customOsc || '/osc').slice(0, 14))}</span>`;
  const labels = {
    go: '▶ GO', next: '⏭ NEXT', prev: '⏮ PREV', pause: '⏸ PAUSE',
    blackout: '⬛ BLK', fadeaudio: '🔇 FADE', stop: '⏹ STOP',
    'pdf-next': '📄 PDF+', 'pdf-prev': '📄 PDF-'
  };
  return `<span class="cb-media-badge">${labels[act] || act.toUpperCase()}</span>`;
}

function triggerCueByIndex(cueIdx) {
  const st = S.scState;
  const cue = st.cues[cueIdx];
  if (!cue) return;
  const sc = st.list.find(s => s.id === cue.sceneId) || st.list[0];
  if (!sc) return;

  st.cueActiveIdx = cueIdx;
  st.cueSelIdx = cueIdx;
  st.cueNextIdx = (cueIdx + 1 < st.cues.length) ? (cueIdx + 1) : cueIdx;
  st.loadedIdx = st.list.indexOf(sc);

  // 1) Donanım Mikser Snapshot / Sahne komutu (varsa)
  const hwSlot = parseInt(cue.hwSnap, 10) || 0;
  if (hwSlot > 0 && NG.MixerBridge) {
    if (NG.CueBridge && typeof NG.CueBridge.markLocalHwSnapSent === 'function') {
      NG.CueBridge.markLocalHwSnapSent(hwSlot);
    }
    if (S.hwSnapState) S.hwSnapState.index = hwSlot;
    NG.MixerBridge.loadHardwareSnapshot(hwSlot);
  }

  // 2) Eşzamanlı Hedef Medya / NG Cue / Dış Uygulama Tetikleme Paketi
  if (NG.CueBridge && typeof NG.CueBridge.fireCue === 'function') {
    const mRes = NG.CueBridge.fireCue(cue);
    if (mRes && !mRes.skipped && typeof NG.showToast === 'function') {
      NG.showToast(`${mRes.ok ? '🎯' : '⚠'} ${cue.id} · ${mRes.route}: ${mRes.detail}`);
    }
  }

  const nextIdx = (cueIdx + 1 < st.cues.length) ? (cueIdx + 1) : -1;
  const followSec = Number(cue.follow || 0);

  applySceneSnapshot(sc, cue.fade, () => {
    if (followSec > 0.05 && nextIdx >= 0) {
      const nextCue = st.cues[nextIdx];
      const startTs = performance.now();
      const durMs = followSec * 1000;
      livePhase = { kind: 'follow', label: `${nextCue.id} · ${nextCue.name}`, startTs, durMs, nextCueIdx: nextIdx };
      updateLiveProgBar();
      followTimerId = setInterval(() => {
        if (!livePhase || livePhase.kind !== 'follow') { clearInterval(followTimerId); followTimerId = 0; return; }
        updateLiveProgBar();
        if (performance.now() - startTs >= durMs) {
          clearInterval(followTimerId);
          followTimerId = 0;
          livePhase = null;
          triggerCueByIndex(nextIdx);
        }
      }, 60);
    }
  });
  NG.renderScenes();
}

/* Çift Yönlü Durum Senkronizasyonu: Mikserden aktif sahne değişince aktif Cue satırını güncelle */
NG.syncCueFromMixerScene = function(slot1, source = 'mixer') {
  ensureScenesState();
  const st = S.scState;
  if (!st || !Array.isArray(st.cues) || !st.cues.length) return false;
  const slot = parseInt(slot1, 10) || 0;
  if (slot <= 0) return false;

  // Önce doğrudan hwSnap eşleşmesine, yoksa sceneId sayısal eşleşmesine bak
  let matchIdx = st.cues.findIndex(c => (parseInt(c.hwSnap, 10) || 0) === slot);
  if (matchIdx < 0) {
    matchIdx = st.cues.findIndex(c => (parseInt(c.sceneId, 10) || 0) === slot);
  }
  if (matchIdx < 0) return false;

  st.cueActiveIdx = matchIdx;
  st.cueSelIdx = matchIdx;
  st.cueNextIdx = (matchIdx + 1 < st.cues.length) ? (matchIdx + 1) : matchIdx;

  const matchedCue = st.cues[matchIdx];
  if (typeof NG.showToast === 'function') {
    NG.showToast(`🔄 Mikser Senkron (${String(source).toUpperCase()}): Sahne #${slot} → ${matchedCue.id} · ${matchedCue.name}`);
  }
  if (S.screen === 'scenes') NG.renderScenes();
  return true;
};

function restoreUndoSnap() {
  const st = S.scState;
  if (!st || !st.undoSnap) return;
  cancelLiveTimers();
  const u = st.undoSnap;
  if (Array.isArray(u.ch)) S.ch = deepClone(u.ch);
  if (Array.isArray(u.buses)) S.buses = deepClone(u.buses);
  if (u.mainLr) S.mainLr = deepClone(u.mainLr);
  if (Array.isArray(u.fxRets)) S.fxRets = deepClone(u.fxRets);
  if (Array.isArray(u.fxRack)) S.fxRack = deepClone(u.fxRack);
  if (u.g) Object.assign(G, deepClone(u.g));
  st.undoSnap = null;
  if (NG.MixerBridge) {
    S.ch.forEach((c, i) => {
      NG.MixerBridge.setStripFader('ch', i, c.db);
      NG.MixerBridge.setStripMute('ch', i, c.mute);
    });
    G.busDb.forEach((db, k) => NG.MixerBridge.setStripFader('bus', k, db));
    NG.MixerBridge.setLrDb(G.mdb);
    NG.MixerBridge.setLrMute(G.mmute);
  }
  if (NG.buildStrips) NG.buildStrips();
  if (NG.renderAll) NG.renderAll();
  NG.renderScenes();
}

/* ---------------- Ana Render ---------------- */
NG.renderScenes = function() {
  ensureScenesState();
  const root = $('#scenesScreen');
  if (!root) return;
  const st = S.scState;

  let bodyHtml = '';
  if (st.tab === 'cue') bodyHtml = buildCueListHtml(st);
  else if (st.tab === 'scenes') bodyHtml = buildScenesMainHtml(st);
  else if (st.tab === 'filter') bodyHtml = buildRecallFilterHtml(st);
  else if (st.tab === 'presets') bodyHtml = buildPresetsHtml(st);
  else bodyHtml = buildShowStorageHtml(st);

  const hwMeta = getActiveHwMeta();
  root.innerHTML = `
    <aside class="sc-left-rail">
      <div class="sc-rail-title">SCENES &amp; CUE</div>
      <button type="button" class="sc-nav-btn ${st.tab === 'cue' ? 'on' : ''}" data-sctab="cue">🎭 Cue List</button>
      <button type="button" class="sc-nav-btn ${st.tab === 'scenes' ? 'on' : ''}" data-sctab="scenes">🎬 Scenes</button>
      <button type="button" class="sc-nav-btn ${st.tab === 'filter' ? 'on' : ''}" data-sctab="filter">🛡 Recall Safe</button>
      <button type="button" class="sc-nav-btn ${st.tab === 'presets' ? 'on' : ''}" data-sctab="presets">💾 Benim<br>Presetlerim</button>
      <button type="button" class="sc-nav-btn ${st.tab === 'show' ? 'on' : ''}" data-sctab="show">💾 Show / ${hwMeta.lbl}</button>
      <div class="grow"></div>
      <button type="button" class="rb cyan o2" id="scBackProc">◀ PROC.<br>DÖN</button>
    </aside>
    <div class="sc-main">${bodyHtml}</div>
  `;

  wireScenesEvents(root, st);
  updateLiveProgBar();
};

/* ---------------- 1) EVRENSEL CUE LIST (AVANTIS / dLIVE TİYATRO & KONSER AKIŞI) ---------------- */
function getCueTypeMeta(typeId) {
  return CUE_TYPES.find(t => t.id === typeId) || CUE_TYPES[0];
}

function buildCueListHtml(st) {
  const actCue = st.cueActiveIdx >= 0 ? st.cues[st.cueActiveIdx] : null;
  const nextCue = st.cues[st.cueNextIdx] || st.cues[0] || null;
  const selCue = st.cues[st.cueSelIdx] || st.cues[0];
  const selType = selCue ? getCueTypeMeta(selCue.type) : CUE_TYPES[0];
  const selMedia = selCue ? ensureCueMedia(selCue, st.cueSelIdx) : null;
  const elapsed = showTimer.running ? (showTimer.elapsedMs + (Date.now() - showTimer.startTs)) : showTimer.elapsedMs;
  const cb = NG.CueBridge;
  const cbStat = cb && cb.getStatusSummary ? cb.getStatusSummary() : { modeShort: 'LOCAL', detail: 'Hazır', online: true };
  const bidirOn = cb && cb.cfg ? !!cb.cfg.bidirSync : true;
  const hwMeta = getActiveHwMeta();
  const quickActs = (cb && Array.isArray(cb.ACTIONS)) ? cb.ACTIONS : [];

  return `
    <div class="cue-shell">
      <!-- ÜST CANLI GÖSTERİ KONTROL ŞERİDİ -->
      <div class="cue-live-bar">
        <div class="cue-card now">
          <div class="cue-c-top">
            <span class="cue-dot">● ŞU AN AKTİF</span>
            <b>${actCue ? actCue.id : '—'}</b>
          </div>
          <div class="cue-c-name">${actCue ? esc(actCue.name) : 'Henüz Cue başlatılmadı'}</div>
          <div class="cue-c-sub">${actCue ? ('Sahne S' + actCue.sceneId + (actCue.hwSnap > 0 ? ' · HW#' + actCue.hwSnap : '') + ' · Fade ' + Number(actCue.fade || 0).toFixed(1) + 's') : 'GO ile sahne + medya akışını başlatın'}</div>
        </div>

        <div class="cue-card next">
          <div class="cue-c-top">
            <span class="cue-dot am">▸ SIRADAKİ (NEXT)</span>
            <b>${nextCue ? nextCue.id : '—'}</b>
          </div>
          <div class="cue-c-name">${nextCue ? esc(nextCue.name) : 'Liste Sonu'}</div>
          <div class="cue-c-sub">${nextCue ? ('Fade ' + Number(nextCue.fade || 0).toFixed(1) + 's' + (nextCue.follow > 0 ? ' · Auto-Follow ' + nextCue.follow.toFixed(1) + 's' : '') + ' · ' + esc(nextCue.note || '').slice(0, 42)) : ''}</div>
        </div>

        <div class="cue-go-cluster">
          <button type="button" class="cue-btn-prev" id="cuePrevGo" title="Önceki Cue">◀ ÖNCEKİ</button>
          <button type="button" class="cue-btn-go" id="cueGoNext">▶ GO (SAHNE + MEDYA)</button>
          <button type="button" class="cue-btn-undo" id="cueUndoBtn" ${st.undoSnap ? '' : 'disabled'} title="Son yükleme işlemini geri al">↩ GERİ AL</button>
        </div>

        <div class="cue-clock-box">
          <small>SHOW SÜRESİ</small>
          <b id="scShowClock">${fmtShowClock(elapsed)}</b>
          <div class="cue-clock-btns">
            <button type="button" id="scClockToggle">${showTimer.running ? '⏸' : '▶'}</button>
            <button type="button" id="scClockReset">↺</button>
          </div>
        </div>
      </div>

      <!-- NG CUE & DIŞ UYGULAMA TETİKLEME KÖPRÜSÜ ŞERİDİ -->
      <div class="cb-bar">
        <button type="button" class="cb-bar-btn" id="cbOpenSettings" title="4 Modlu Hedef Seçici ve Köprü Ayarları">
          <span class="cb-led ${cbStat.online ? 'on' : ''}"></span>
          <span class="cb-mode-tag">${esc(cbStat.modeShort)}</span>
          <span class="cb-detail">${esc(cbStat.detail)}</span>
          <span>⚙ HEDEF</span>
        </button>
        <span class="cb-sync-pill ${bidirOn ? '' : 'off'}" title="Mikserden sahne değişince aktif Cue otomatik güncellenir">
          🔄 ÇİFT YÖNLÜ SYNC: ${bidirOn ? 'AÇIK' : 'KAPALI'}
        </span>
        <div class="cb-quick-acts">
          <button type="button" class="cb-qbtn go" data-cbquick="go" title="Hedef uygulamaya anında GO gönder">▶ MEDYA GO</button>
          <button type="button" class="cb-qbtn warn" data-cbquick="blackout" title="Hedef ekrana Blackout gönder">⬛ BLK</button>
          <button type="button" class="cb-qbtn" data-cbquick="fadeaudio" title="Hedef sesleri yumuşak kıs">🔇 FADE</button>
          <button type="button" class="cb-qbtn stop" data-cbquick="stop" title="Hedef medya acil durdur">⏹ STOP</button>
        </div>
      </div>

      <!-- CANLI CROSSFADE / AUTO-FOLLOW İLERLEME ÇUBUĞU -->
      <div class="cue-prog-bar hidden" id="scLiveProg">
        <div class="cue-prog-track"><div class="cue-prog-fill" id="scLiveProgFill"></div></div>
        <span id="scLiveProgTxt">CROSSFADE</span>
        <button type="button" class="cue-prog-stop" id="scCancelLive">⏸ İPTAL</button>
      </div>

      <!-- ALT İKİ SÜTUN: SOL CUE AKIŞ TABLOSU + SAĞ CUE EDİTÖRÜ -->
      <div class="cue-body">
        <div class="sc-col-left">
          <div class="sc-top-bar">
            <b class="sc-sec-title">🎭 BİRLEŞİK CUE LİSTESİ (${st.cues.length} ADIM)</b>
            <button type="button" class="sc-step-btn" id="cueMoveUp" title="Seçili Cue'yu yukarı taşı">▲</button>
            <button type="button" class="sc-step-btn" id="cueMoveDn" title="Seçili Cue'yu aşağı taşı">▼</button>
            <button type="button" class="sc-new-btn" id="cueAddBtn">+ YENİ CUE</button>
          </div>
          <div class="sc-table-wrap">
            <table class="sc-table">
              <thead>
                <tr><th>NO</th><th>TÜR</th><th>CUE ADI</th><th>SAHNE / HW</th><th>MEDYA / HEDEF</th><th>FADE</th><th>DURUM</th></tr>
              </thead>
              <tbody>
                ${st.cues.map((c, idx) => {
                  const tm = getCueTypeMeta(c.type);
                  const isAct = idx === st.cueActiveIdx;
                  const isNxt = idx === st.cueNextIdx;
                  const scRef = st.list.find(s => s.id === c.sceneId);
                  const hwBadge = (c.hwSnap > 0) ? `<span class="cb-hw-badge">HW#${c.hwSnap}</span>` : '';
                  return `
                    <tr class="${idx === st.cueSelIdx ? 'sel' : ''} ${isAct ? 'active-loaded' : ''} ${isNxt && !isAct ? 'is-next' : ''}" data-cuerow="${idx}">
                      <td class="mono">${c.id}</td>
                      <td><span class="cue-type-pill" style="--tc:${tm.col}">${tm.lbl}</span></td>
                      <td>${esc(c.name)}</td>
                      <td class="mono">${scRef ? ('S' + scRef.id) : '—'}${hwBadge}</td>
                      <td>${fmtCueMediaBadge(c, idx)}</td>
                      <td class="mono">${Number(c.fade || 0).toFixed(1)}s</td>
                      <td>${isAct ? '<b style="color:var(--gr)">● AKTİF</b>' : (isNxt ? '<b style="color:var(--am)">▸ NEXT</b>' : 'Hazır')}</td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="sc-col-right cue-edit-col">
          ${selCue ? `
            <div class="sc-name-row">
              <div class="sc-num-badge" style="border-color:${selType.col};color:${selType.col}">${selCue.id}</div>
              <input class="sc-name-in" id="cueNameIn" value="${esc(selCue.name)}" placeholder="Cue adı...">
            </div>

            <div class="cue-type-row">
              ${CUE_TYPES.map(tp => `
                <button type="button" class="cue-tp-btn ${selCue.type === tp.id ? 'on' : ''}" data-cuetype="${tp.id}" style="--tc:${tp.col}">${tp.lbl}</button>
              `).join('')}
            </div>

            <div class="cue-link-row">
              <label>BAĞLI SAHNE:</label>
              <button type="button" class="cue-sc-sel" id="cueScenePickBtn" style="display:flex;align-items:center;justify-content:space-between;text-align:left;cursor:pointer;">
                <span>${(() => {
                  const scObj = st.list.find(s => s.id === selCue.sceneId) || st.list[0];
                  return scObj ? `S${scObj.id} · ${esc(scObj.name)}` : 'Sahne seç...';
                })()}</span>
                <span>▾</span>
              </button>
            </div>

            <div class="sc-timing-row">
              <div class="sc-tbox">
                <span>${hwMeta.lbl} HW Sahne: <b>${selCue.hwSnap > 0 ? '#' + selCue.hwSnap : 'YOK'}</b></span>
                <div class="sc-tstep"><button type="button" data-cuehw="-1">−</button><button type="button" data-cuehw="1">+</button></div>
              </div>
              <div class="sc-tbox">
                <span>Crossfade: <b>${Number(selCue.fade || 0).toFixed(1)}s</b></span>
                <div class="sc-tstep"><button type="button" data-cuefade="-0.5">−</button><button type="button" data-cuefade="0.5">+</button></div>
              </div>
            </div>

            <!-- HEDEF MEDYA / CUE NO / AKSİYON EŞLEŞTİRMESİ -->
            <div class="cb-cue-box">
              <div class="cb-cue-head">
                <span>🎯 HEDEF MEDYA / DIŞ UYGULAMA</span>
                <button type="button" class="cb-tog-btn ${selMedia.enabled !== false ? 'on' : ''}" id="cueMediaTog">
                  ${selMedia.enabled !== false ? '● TETİKLEME AÇIK' : '○ KAPALI'}
                </button>
              </div>
              ${selMedia.enabled !== false ? `
                <div class="cb-act-grid">
                  ${quickActs.map(a => `
                    <button type="button" class="cb-act-chip ${(selMedia.action || 'cue') === a.id ? 'on' : ''}" data-cuemact="${a.id}">${esc(a.lbl)}</button>
                  `).join('')}
                </div>
                <div class="cb-media-subrow">
                  <div class="sc-tbox" style="flex:0 0 auto;gap:8px">
                    <span>Hedef Cue No: <b>#${selMedia.cueNum || 1}</b></span>
                    <div class="sc-tstep"><button type="button" data-cuemnum="-1">−</button><button type="button" data-cuemnum="1">+</button></div>
                  </div>
                  <div class="sc-tbox" style="flex:0 0 auto;gap:8px">
                    <span>Follow: <b>${selCue.follow > 0 ? Number(selCue.follow).toFixed(1) + 's' : 'OFF'}</b></span>
                    <div class="sc-tstep"><button type="button" data-cuefol="-0.5">−</button><button type="button" data-cuefol="0.5">+</button></div>
                  </div>
                </div>
                ${selMedia.action === 'custom' ? `
                  <input class="cb-mini-in" id="cueCustomOscIn" value="${esc(selMedia.customOsc || '')}" placeholder="Özel OSC adresi (örn: /ngcue/cue/1 veya /cue/{n})">` : ''}
              ` : `
                <div class="sc-tbox">
                  <span>Auto-Follow: <b>${selCue.follow > 0 ? Number(selCue.follow).toFixed(1) + 's' : 'OFF'}</b></span>
                  <div class="sc-tstep"><button type="button" data-cuefol="-0.5">−</button><button type="button" data-cuefol="0.5">+</button></div>
                </div>`}
            </div>

            <div class="sc-go-row sc-go-row3">
              <button type="button" class="sc-go-btn" id="cueFireSel">▶ ŞİMDİ YÜKLE</button>
              <button type="button" class="sc-cbtn cyan" id="cueSetNext">▸ SIRADAKİ</button>
              <button type="button" class="sc-cbtn red" id="cueDelBtn">🗑 SİL</button>
            </div>

            <textarea class="sc-note-area" id="cueNoteIn" placeholder="Sahne yönetmeni notu / ışık-video işareti...">${esc(selCue.note || '')}</textarea>
          ` : ''}
        </div>
      </div>
    </div>`;
}

/* ---------------- 2) SCENES (TAM KAPSAMLI SAHNE KÜTÜPHANESİ) ---------------- */
function buildScenesMainHtml(st) {
  const curSc = st.list[st.selIdx] || st.list[0];
  return `
    <div class="sc-col-left">
      <div class="sc-top-bar">
        <b class="sc-sec-title">🎬 SAHNE KÜTÜPHANESİ (${st.list.length})</b>
        <button type="button" class="sc-new-btn" id="scNewBtn">+ YENİ SAHNE</button>
      </div>
      <div class="sc-search-row">
        <input class="sc-search-in" id="scSearchIn" placeholder="Sahne adı, numarası veya not ara..." value="${esc(st.search)}">
      </div>
      <div class="sc-table-wrap">
        <table class="sc-table" id="scListTable">
          <thead>
            <tr><th>NO</th><th>SAHNE ADI</th><th>DURUM</th><th>FADE</th><th>SAAT</th></tr>
          </thead>
          <tbody>
            ${st.list.map((item, idx) => `
              <tr class="${idx === st.selIdx ? 'sel' : ''} ${idx === st.loadedIdx ? 'active-loaded' : ''}" data-scrow="${idx}" data-scsearch="${esc((item.id + ' ' + item.name + ' ' + item.note).toLowerCase())}">
                <td class="mono">${item.id}</td>
                <td>${esc(item.name)}</td>
                <td>${item.locked ? '🔒 Kilitli' : (idx === st.loadedIdx ? '<b style="color:var(--gr)">● AKTİF</b>' : 'Hazır')}</td>
                <td class="mono">${Number(item.fade || 0).toFixed(1)} s</td>
                <td class="mono">${item.time}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="sc-foot-bar">
        <button type="button" class="sc-step-btn" id="scPrevBtn">▲</button>
        <button type="button" class="sc-step-btn" id="scNextBtn">▼</button>
        <span>Son Yüklenen: <b style="color:var(--cy)">${st.loadedIdx >= 0 && st.list[st.loadedIdx] ? st.list[st.loadedIdx].id + ' · ' + esc(st.list[st.loadedIdx].name) : 'Henüz yüklenmedi'}</b></span>
      </div>
    </div>

    <div class="sc-col-right">
      <div class="sc-name-row">
        <div class="sc-num-badge">S${curSc.id}</div>
        <input class="sc-name-in" id="scNameIn" value="${esc(curSc.name)}" ${curSc.locked ? 'readonly' : ''}>
      </div>

      <div class="sc-timing-row">
        <div class="sc-tbox">
          <span>Fade: <b>${Number(curSc.fade || 0).toFixed(1)}s</b></span>
          <div class="sc-tstep"><button type="button" data-scfade="-0.5">-</button><button type="button" data-scfade="0.5">+</button></div>
        </div>
        <div class="sc-tbox">
          <span>MIDI PC: <b>${curSc.midi}</b></span>
          <div class="sc-tstep"><button type="button" id="scMidiBtn">↻</button></div>
        </div>
      </div>

      <div class="sc-go-row">
        <button type="button" class="sc-go-btn" id="scGoBtn">▶ SAHNEYİ YÜKLE</button>
        <button type="button" class="sc-undo-btn" id="scUndoBtn" ${st.undoSnap ? '' : 'disabled'}>↩ GERİ AL</button>
      </div>

      <div class="sc-crud-row">
        <button type="button" class="sc-cbtn" id="scStoreBtn">💾 KAYDET</button>
        <button type="button" class="sc-cbtn" id="scCopyBtn">📋 KOPYALA</button>
        <button type="button" class="sc-cbtn cyan" id="scAddToCue">🎭 + CUE</button>
        <button type="button" class="sc-cbtn" id="scLockBtn">${curSc.locked ? '🔓 AÇ' : '🔒 KİLİT'}</button>
        <button type="button" class="sc-cbtn red" id="scDelBtn">🗑 SİL</button>
      </div>

      <div class="cue-prog-bar hidden" id="scLiveProg">
        <div class="cue-prog-track"><div class="cue-prog-fill" id="scLiveProgFill"></div></div>
        <span id="scLiveProgTxt">CROSSFADE</span>
        <button type="button" class="cue-prog-stop" id="scCancelLive">⏸ İPTAL</button>
      </div>

      <textarea class="sc-note-area" id="scNoteIn" placeholder="Sahne notları...">${esc(curSc.note || '')}</textarea>
    </div>`;
}

/* ---------------- 3) RECALL FILTER (SAFE MATRİSİ + SATIR/SÜTUN TOGGLE) ---------------- */
function buildRecallFilterHtml(st) {
  return `
    <div class="rf-shell">
      <div class="rf-head">
        <div>
          <b>🛡 RECALL SAFE MATRİSİ (KIRMIZI = SAHNE / CUE GEÇİŞİNDE KORUNUR)</b>
          <small>Satır veya sütun başlığına dokunarak komple SAFE aç/kapat</small>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          <button type="button" class="sc-cbtn cyan" id="rfLivePreset" style="padding:0 10px">⚡ Canlı Güvenli (Fader+Mute)</button>
          <button type="button" class="sc-cbtn red" id="rfBlockAll" style="padding:0 10px">Block All</button>
          <button type="button" class="sc-cbtn" id="rfAllowAll" style="padding:0 10px">Allow All</button>
        </div>
      </div>
      <div class="sc-table-wrap">
        <table class="rf-table">
          <thead>
            <tr>
              <th>KANAL / GRUP</th>
              ${RF_COLS.map((c, ci) => `<th><button type="button" class="rf-hdr-btn" data-rfcolall="${ci}" title="Tüm sütunu SAFE aç/kapa">${c}</button></th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${RF_ROWS.map(row => `
              <tr>
                <td><button type="button" class="rf-row-lbl" data-rfrowall="${row}" title="Tüm satırı SAFE aç/kapa">${row}</button></td>
                ${RF_COLS.map((_, cIdx) => {
                  const safe = !!(st.rf[row] && st.rf[row][cIdx]);
                  return `<td><button type="button" class="rf-dot ${safe ? 'safe' : ''}" data-rfrow="${row}" data-rfcol="${cIdx}" title="${safe ? 'SAFE (Korunur)' : 'Değişir'}"></button></td>`;
                }).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

/* ---------------- 4) CHANNEL PRESETS (HIZLI HEDEF KANAL SEÇİCİ + MİNİ EQ ÖNİZLEME) ---------------- */
function buildPresetEqSvg(p) {
  const bands = (p.fullCh && p.fullCh.eq && p.fullCh.eq.bands) || (p.data && p.data.eq && p.data.eq.bands) || [];
  const lcOn = (p.fullCh ? p.fullCh.lc : (p.data && p.data.lc));
  const lcF = (p.fullCh ? p.fullCh.lcFreq : (p.data && p.data.lcFreq)) || 80;
  const W = 280, H = 68;
  const pts = [];
  for (let i = 0; i <= 56; i++) {
    const f = 20 * Math.pow(1000, i / 56);
    let db = 0;
    if (lcOn && f < lcF) db -= Math.min(18, 12 * Math.log2(lcF / f));
    bands.forEach(b => {
      if (!b.on) return;
      const oct = Math.log2(f / Math.max(20, b.f));
      const bw = 1 / Math.max(0.4, b.q || 1.4);
      db += b.g * Math.exp(-0.5 * Math.pow(oct / bw, 2));
    });
    const x = (i / 56) * W;
    const y = clamp(H / 2 - (db / 15) * (H / 2 - 6), 4, H - 4);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return `
    <svg class="cp-eq-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#1c2f42" stroke-dasharray="3,3"/>
      <polyline points="${pts.join(' ')}" fill="none" stroke="#1ec8ff" stroke-width="2"/>
    </svg>`;
}

function getVisiblePresets(st) {
  const lib = NG.ChannelLibrary;
  if (!lib) return [];
  const q = String(st.libSearch || '').trim().toLowerCase();
  return lib.getUserPresets().filter(p => {
    if (q && !`${p.name} ${p.cat || ''} ${p.tip || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

function buildPresetsHtml(st) {
  const lib = NG.ChannelLibrary;
  const fxLib = NG.FxLibrary;
  if (!lib) return '<div class="cl-empty">Kütüphane yükleniyor…</div>';

  const myMode = st.myLibMode === 'fx' ? 'fx' : 'ch';
  const allUserCh = lib.getUserPresets();
  const allUserFx = fxLib && fxLib.getUserPresetsForActiveMixer ? fxLib.getUserPresetsForActiveMixer() : [];
  const fxFamLbl = fxLib && fxLib.getFamilyLabel ? fxLib.getFamilyLabel(fxLib.getActiveFxFamily()) : 'XR18 / X32';

  const tgtIdx = clamp(st.targetCh || 0, 0, S.ch.length - 1);
  const tgtCh = S.ch[tgtIdx] || S.ch[0];
  const maxFx = (S && Array.isArray(S.fxRack)) ? S.fxRack.length : 4;
  const fxTgtIdx = clamp(st.targetFxSlot || 0, 0, maxFx - 1);
  const fxSlot = (S && S.fxRack && S.fxRack[fxTgtIdx]) ? S.fxRack[fxTgtIdx] : { code: 'FX1', name: 'FX1', mode: 'SEND' };

  const modeBarHtml = `
    <div class="sc-userlib-banner">
      <div class="sc-ulb-tabs">
        <button type="button" class="${myMode === 'ch' ? 'on' : ''}" data-mylibmode="ch">🎛 KANAL PRESETLERİM (${allUserCh.length})</button>
        <button type="button" class="${myMode === 'fx' ? 'on' : ''}" data-mylibmode="fx">🌊 FX PRESETLERİM (${allUserFx.length}) · ${fxFamLbl}</button>
      </div>
      ${myMode === 'fx' ? `
        <button type="button" class="sc-go-btn sc-open-prolib" id="cpOpenFxLib">
          🎛 FX EKRANI &amp; FX LIB AÇ (${fxSlot.code || ('FX' + (fxTgtIdx + 1))})
        </button>` : `
        <button type="button" class="sc-go-btn sc-open-prolib" id="cpOpenProLib">
          📚 PRO LIBRARY &amp; SİHİRBAZI AÇ (${chCode(tgtIdx)})
        </button>`}
    </div>`;

  /* ---- B) BENİM FX PRESETLERİM SEKMESİ ---- */
  if (myMode === 'fx' && fxLib) {
    if (!Array.isArray(st.fxChecked)) st.fxChecked = [];
    const qFx = String(st.fxSearch || '').trim().toLowerCase();
    const visFx = allUserFx.filter(p => !qFx || `${p.name} ${p.cat || ''} ${p.tip || ''}`.toLowerCase().includes(qFx));
    const selFxIdx = clamp(st.fxPresetSel || 0, 0, Math.max(0, visFx.length - 1));
    const fp = visFx[selFxIdx] || null;
    const fxChkCnt = st.fxChecked.length;
    const fxSaveChk = fxLib.checkFxSaveAllowed ? fxLib.checkFxSaveAllowed(fxTgtIdx) : { ok: true, reason: '' };

    return `
      <div class="sc-userlib-wrap">
        ${modeBarHtml}
        <div class="sc-lib-cols">
          <div class="sc-col-left">
            <div class="sc-top-bar">
              <b class="sc-sec-title">🌊 KAYITLI FX PRESETLERİM · ${fxFamLbl} (${allUserFx.length})</b>
              <div class="sc-lib-topacts">
                <button type="button" class="sc-cbtn cyan" id="fxImpBtn">📥 JSON YÜKLE</button>
                <button type="button" class="sc-cbtn amber" id="fxExpSel" ${!allUserFx.length ? 'disabled' : ''}>📤 ${fxChkCnt ? `SEÇİLİ (${fxChkCnt})` : 'TÜMÜ'} JSON KAYDET</button>
                <input type="file" id="fxImpFile" accept=".json,application/json" style="display:none">
              </div>
            </div>

            <div class="sc-lib-filters">
              <input type="text" class="sc-lib-search" id="fxLibSearch" value="${esc(st.fxSearch || '')}" placeholder="🔍 Kendi FX kayıtlarım içinde ara...">
            </div>

            <div class="sc-table-wrap">
              ${visFx.length ? `
                <table class="sc-table">
                  <thead>
                    <tr><th style="width:28px">✓</th><th>FX PRESET ADI</th><th>KATEGORİ</th><th>MOD</th><th>SAAT</th></tr>
                  </thead>
                  <tbody>
                    ${visFx.map((item, idx) => {
                      const checked = st.fxChecked.includes(item.id);
                      return `
                      <tr class="${idx === selFxIdx ? 'sel' : ''}" data-fxprow="${idx}">
                        <td><input type="checkbox" class="sc-lib-chk" data-fxchk="${esc(item.id)}" ${checked ? 'checked' : ''}></td>
                        <td>${item.icon || '🌊'} ${esc(item.name)}</td>
                        <td>${esc(item.cat || 'Özel')}</td>
                        <td class="mono">${esc(item.mode || 'SEND')}</td>
                        <td class="mono">${esc(item.time || '—')}</td>
                      </tr>`;
                    }).join('')}
                  </tbody>
                </table>` : `
                <div class="sc-ulib-empty">
                  <b>${fxFamLbl} için kayıtlı FX presetiniz yok</b>
                  <p>FX ekranında bir efekti kendinize göre ayarladıktan sonra sağdaki <b>+ ${fxSlot.code} KAYDET</b> veya FX ekranındaki <b>📚 FX LIB</b> ile kaydedebilirsiniz.</p>
                  <p>Daha önce indirdiğiniz uyumlu bir <b>${fxFamLbl}</b> FX JSON dosyasını <b>📥 JSON YÜKLE</b> ile içeri aktarabilirsiniz.</p>
                </div>`}
            </div>
          </div>

          <div class="sc-col-right">
            <div class="cp-target-box">
              <div class="cp-target-head">
                <span>HEDEF FX SLOTU SEÇ (${fxFamLbl}):</span>
                <b>${fxSlot.code || ('FX' + (fxTgtIdx + 1))} · ${esc(fxSlot.name || 'FX')}</b>
              </div>
              <div class="cp-ch-strip">
                ${Array.from({ length: maxFx }, (_, si) => {
                  const sl = S.fxRack[si];
                  return `
                    <button type="button" class="cp-ch-btn ${si === fxTgtIdx ? 'on' : ''}" data-fxtgt="${si}" title="${sl ? (sl.code + ' · ' + sl.name) : ('FX' + (si + 1))}">
                      FX${si + 1}
                    </button>`;
                }).join('')}
              </div>
            </div>

            ${st.fxQuickSaveOpen ? `
              <div class="sc-qsave-box">
                <div class="sc-qsave-h">💾 ${fxSlot.code} (${esc(fxSlot.name)}) SLOTUNU ${fxFamLbl} FX PRESETİ OLARAK KAYDET</div>
                ${!fxSaveChk.ok ? `<div class="cl-warn-bar"><span>⚠ ${esc(fxSaveChk.reason)}</span></div>` : ''}
                <label>FX PRESET ADI:<input type="text" id="fxQSaveName" maxlength="34" value="${esc(fxSlot.name)} Ayarım" ${!fxSaveChk.ok ? 'disabled' : ''}></label>
                <label>💡 SAHA KULLANIM NOTU (İSTEĞE BAĞLI):
                  <textarea id="fxQSaveTip" rows="3" placeholder="Örn: Büyük salon vokal hall · 2.4s · sıcak tiz" ${!fxSaveChk.ok ? 'disabled' : ''}></textarea>
                </label>
                <div class="sc-go-row">
                  <button type="button" class="sc-go-btn" id="fxQSaveConfirm" ${!fxSaveChk.ok ? 'disabled' : ''}>✓ KAYDET</button>
                  <button type="button" class="sc-cbtn" id="fxQSaveCancel" style="height:40px">✕ İPTAL</button>
                </div>
              </div>
            ` : (fp ? `
              <div class="sc-name-row">
                <div class="sc-num-badge">${fp.icon || '🌊'}</div>
                <input class="sc-name-in" id="fxNameIn" value="${esc(fp.name)}">
                ${fxLib.hasUndo && fxLib.hasUndo() ? '<button type="button" class="sc-cbtn amber" id="fxUndoBtn">↩ GERİ AL</button>' : ''}
              </div>

              <div class="fxl-params-grid">
                <div class="cl-stat"><span>ANA PARAMETRE</span><b>${esc(fxLib.fmtMainParam ? fxLib.fmtMainParam(fp) : '—')}</b></div>
                <div class="cl-stat"><span>MOD / MİKSER</span><b>${esc(fp.mode || 'SEND')} · ${fxFamLbl}</b></div>
              </div>

              <div class="sc-lib-tip">
                <b>💡 FX KAYIT NOTU</b>
                <p>${esc(fp.tip || 'Bu FX preseti için not eklenmemiş.')}</p>
              </div>

              <div class="sc-go-row">
                <button type="button" class="sc-go-btn" id="fxApplyBtn">▶ ${fxSlot.code} SLOTUNA UYGULA</button>
                <button type="button" class="sc-new-btn" id="fxSaveNew">+ ${fxSlot.code} KAYDET</button>
                <button type="button" class="sc-cbtn red" id="fxDelBtn" style="height:40px;min-width:64px" title="Seçili FX presetini sil">🗑 SİL</button>
              </div>
            ` : `
              <div class="sc-ulib-right-empty">
                <p class="sc-ulib-hint">Mevcut mikser ailesi: <b>${fxFamLbl}</b>. Yalnızca bu mikserle uyumlu kendi FX kayıtlarınız burada listelenir (Qu-24 ve XR18/X32 FX motorları ayrı saklanır).</p>
                <div class="sc-go-row" style="margin-top:auto">
                  <button type="button" class="sc-go-btn" id="fxSaveNew">+ ${fxSlot.code} (${esc(fxSlot.name)}) SLOTUNU KAYDET</button>
                  ${fxLib.hasUndo && fxLib.hasUndo() ? '<button type="button" class="sc-cbtn amber" id="fxUndoBtn" style="height:40px">↩ GERİ AL</button>' : ''}
                </div>
              </div>
            `)}
          </div>
        </div>
      </div>`;
  }

  /* ---- A) BENİM KANAL PRESETLERİM SEKMESİ ---- */
  const visPresets = getVisiblePresets(st);
  const selIdx = clamp(st.presetSel || 0, 0, Math.max(0, visPresets.length - 1));
  const p = visPresets[selIdx] || null;
  if (!Array.isArray(st.libChecked)) st.libChecked = [];
  if (!st.libBlks) st.libBlks = { pre: true, peq: true, gate: true, comp: true, fx: false, meta: false };

  const blkDefs = [
    ['pre',  'HPF / Pre'],
    ['peq',  '4-Bant PEQ'],
    ['gate', 'Gate'],
    ['comp', 'Comp'],
    ['fx',   'FX Önerisi'],
    ['meta', 'Ad & İkon']
  ];
  const chkCnt = st.libChecked.length;
  const chSaveChk = lib.checkChannelSaveAllowed ? lib.checkChannelSaveAllowed(tgtIdx) : { ok: true, reason: '' };

  return `
    <div class="sc-userlib-wrap">
      ${modeBarHtml}

      <div class="sc-lib-cols">
        <!-- SOL: SADECE KULLANICININ KAYDETTİĞİ / YÜKLEDİĞİ KANAL PRESETLERİ -->
        <div class="sc-col-left">
          <div class="sc-top-bar">
            <b class="sc-sec-title">🎛 KAYITLI KANAL PRESETLERİM (${allUserCh.length})</b>
            <div class="sc-lib-topacts">
              <button type="button" class="sc-cbtn cyan" id="cpImportBtn">📥 JSON YÜKLE</button>
              <button type="button" class="sc-cbtn amber" id="cpExportSel" ${!allUserCh.length ? 'disabled' : ''}>📤 ${chkCnt ? `SEÇİLİ (${chkCnt})` : 'TÜMÜ'} JSON KAYDET</button>
              <input type="file" id="cpImportFile" accept=".json,application/json" style="display:none">
            </div>
          </div>

          <div class="sc-lib-filters">
            <input type="text" class="sc-lib-search" id="cpLibSearch" value="${esc(st.libSearch || '')}" placeholder="🔍 Kendi kanal kayıtlarım içinde ara...">
          </div>

          <div class="sc-table-wrap">
            ${visPresets.length ? `
              <table class="sc-table">
                <thead>
                  <tr><th style="width:28px">✓</th><th>PRESET ADI</th><th>KATEGORİ</th><th>SAAT</th></tr>
                </thead>
                <tbody>
                  ${visPresets.map((item, idx) => {
                    const checked = st.libChecked.includes(item.id);
                    return `
                    <tr class="${idx === selIdx ? 'sel' : ''}" data-cprow="${idx}">
                      <td><input type="checkbox" class="sc-lib-chk" data-lchk="${esc(item.id)}" ${checked ? 'checked' : ''}></td>
                      <td>${item.icon || '⭐'} ${esc(item.name)}${item.phantomWarn ? ' <span class="sc-48tag">+48V</span>' : ''}</td>
                      <td>${esc(item.cat || 'Benim Kayıtlarım')}</td>
                      <td class="mono">${esc(item.time || '—')}</td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>` : `
              <div class="sc-ulib-empty">
                <b>Henüz kayıtlı kullanıcı kanal presetiniz yok</b>
                <p>Sağdaki <b>+ ${chCode(tgtIdx)} KANALINI KAYDET</b> ile değiştirilmiş kanal ayarlarınızı (HPF, EQ, Gate, Comp, FX) buraya kaydedebilir veya <b>📥 JSON YÜKLE</b> ile önceki yedeklerinizi aktarabilirsiniz.</p>
                <p>Kanal presetleri <b>XR18, X32 ve Qu-24</b> arasında evrensel olarak çalışır.</p>
              </div>`}
          </div>
        </div>

        <!-- SAĞ: HEDEF KANAL + BLOK TİKLERİ (EQ / GATE / COMP / FX) + KAYDET / UYGULA -->
        <div class="sc-col-right">
          <div class="cp-target-box">
            <div class="cp-target-head">
              <span>HEDEF KANAL SEÇ:</span>
              <b>${chCode(tgtIdx)} · ${esc(tgtCh.name)}</b>
            </div>
            <div class="cp-ch-strip">
              ${S.ch.map((ch, ci) => `
                <button type="button" class="cp-ch-btn ${ci === tgtIdx ? 'on' : ''}" data-cptgt="${ci}" title="${chCode(ci)} · ${esc(ch.name)}">
                  ${chCode(ci).replace(/^CH/, '')}
                </button>
              `).join('')}
            </div>
          </div>

          ${st.quickSaveOpen ? `
            <div class="sc-qsave-box">
              <div class="sc-qsave-h">💾 ${chCode(tgtIdx)} (${esc(tgtCh.name)}) KANALINI PRESET OLARAK KAYDET</div>
              ${!chSaveChk.ok ? `<div class="cl-warn-bar"><span>⚠ ${esc(chSaveChk.reason)}</span></div>` : ''}
              <label>PRESET ADI:<input type="text" id="cpQSaveName" maxlength="32" value="${esc(tgtCh.name)} Ayarım" ${!chSaveChk.ok ? 'disabled' : ''}></label>
              <label>💡 SAHA / MİKROFON NOTU (İSTEĞE BAĞLI):
                <textarea id="cpQSaveTip" rows="3" placeholder="Örn: Bağlama Line · 1.2 kHz ötme temizlendi · FX1 Hall -12 dB" ${!chSaveChk.ok ? 'disabled' : ''}></textarea>
              </label>
              <div class="sc-go-row">
                <button type="button" class="sc-go-btn" id="cpQSaveConfirm" ${!chSaveChk.ok ? 'disabled' : ''}>✓ KAYDET</button>
                <button type="button" class="sc-cbtn" id="cpQSaveCancel" style="height:40px">✕ İPTAL</button>
              </div>
            </div>
          ` : (p ? `
            <div class="sc-name-row">
              <div class="sc-num-badge">${p.icon || '⭐'}</div>
              <input class="sc-name-in" id="cpNameIn" value="${esc(p.name)}">
              ${lib.hasUndo() ? '<button type="button" class="sc-cbtn amber" id="cpUndoBtn">↩ GERİ AL</button>' : ''}
            </div>

            <div class="cp-eq-preview">
              <span>EQ ÖNİZLEME &amp; SPEKTRUM</span>
              ${lib.buildEqPreviewSvg(p)}
            </div>

            <div class="sc-lib-tip">
              <b>💡 KAYIT NOTU</b>
              <p>${esc(p.tip || 'Bu preset için not eklenmemiş.')}</p>
            </div>

            <div class="cp-blocks-row">
              ${blkDefs.map(([k, lbl]) => `
                <button type="button" class="cp-blk-btn ${st.libBlks[k] ? 'on' : ''}" data-cpblk="${k}">
                  ${st.libBlks[k] ? '✓ ' : ''}${lbl}
                </button>
              `).join('')}
            </div>

            ${st.libConfirmOverwrite ? `
              <div class="cl-warn-bar">
                <span>⚠ <b>${chCode(tgtIdx)} (${esc(tgtCh.name)})</b> kanalında mevcut ayarlar var! Silinip üzerine yazılsın mı?</span>
                <div class="cl-warn-acts">
                  <button type="button" class="cl-btn red" id="cpConfYes">✓ EVET, ÜZERİNE YAZ</button>
                  <button type="button" class="cl-btn" id="cpConfNo">✕ İPTAL</button>
                </div>
              </div>` : ''}

            <div class="sc-go-row">
              <button type="button" class="sc-go-btn" id="cpApplyBtn">▶ ${chCode(tgtIdx)} KANALINA UYGULA</button>
              <button type="button" class="sc-new-btn" id="cpSaveNew">+ ${chCode(tgtIdx)} KAYDET</button>
              <button type="button" class="sc-cbtn red" id="cpDelBtn" style="height:40px;min-width:64px" title="Seçili preseti sil">🗑 SİL</button>
            </div>
          ` : `
            <div class="sc-ulib-right-empty">
              <div class="cp-blocks-row">
                ${blkDefs.map(([k, lbl]) => `
                  <button type="button" class="cp-blk-btn ${st.libBlks[k] ? 'on' : ''}" data-cpblk="${k}">
                    ${st.libBlks[k] ? '✓ ' : ''}${lbl}
                  </button>
                `).join('')}
              </div>
              <p class="sc-ulib-hint">Yukarıdaki blok tikleriyle (HPF/Pre, PEQ, Gate, Comp, FX, Ad/İkon) yüklerken hangi ayarların kanala aktarılacağını belirleyebilirsiniz.</p>
              <div class="sc-go-row" style="margin-top:auto">
                <button type="button" class="sc-go-btn" id="cpSaveNew">+ ${chCode(tgtIdx)} (${esc(tgtCh.name)}) KANALINI KAYDET</button>
                ${lib.hasUndo() ? '<button type="button" class="sc-cbtn amber" id="cpUndoBtn" style="height:40px">↩ GERİ AL</button>' : ''}
              </div>
            </div>
          `)}
        </div>
      </div>
    </div>`;
}

/* ---------------- 5) SHOW YEDEKLEME (JSON IMPORT/EXPORT) & MİKSER DAHİLİ SAHNE BANKASI ---------------- */
function buildShowStorageHtml(st) {
  const meta = getActiveHwMeta();
  const hwSlot = clamp(st.hwSnapSlot || 1, 1, meta.total);
  const hwBank = clamp(st.hwSnapBank || 0, 0, meta.banks.length - 1);
  if (S.hwSnapState && Array.isArray(S.hwSnapState.names)) {
    while (S.hwSnapState.names.length < meta.total) S.hwSnapState.names.push('');
  }
  const hwNames = (S.hwSnapState && S.hwSnapState.names) || Array.from({ length: meta.total }, () => '');
  const hwActive = (S.hwSnapState && S.hwSnapState.index) || 1;
  const curSlotName = st.hwSnapName || hwNames[hwSlot - 1] || ('Sahne_' + String(hwSlot).padStart(2, '0'));
  const start = hwBank * meta.perBank;
  const gridCols = meta.perBank === 20 ? 'repeat(5, minmax(0, 1fr))' : '';

  return `
    <div class="rf-shell show-shell">
      <div class="show-top-cards">
        <div class="show-card">
          <div class="show-card-h">
            <b>💾 SHOW DOSYASI &amp; OTOMATİK YEDEKLEME (${meta.lbl})</b>
            <span>${st.list.length} Sahne · ${st.cues.length} Cue · ${st.presets.length} Preset (Otomatik Kayıt Aktif)</span>
          </div>
          <div class="show-acts">
            <button type="button" class="sc-go-btn" id="shSaveLocal" style="height:34px;padding:0 14px">💾 ŞİMDİ KAYDET</button>
            <button type="button" class="sc-cbtn cyan" id="shExportJson" style="height:34px;padding:0 14px">⬇ JSON DIŞA AKTAR</button>
            <button type="button" class="sc-cbtn amber" id="shShareJson" style="height:34px;padding:0 14px">📤 PAYLAŞ</button>
            <button type="button" class="sc-cbtn" id="shImportBtn" style="height:34px;padding:0 14px">⬆ JSON İÇE AKTAR</button>
            <input type="file" id="shImportFile" accept=".json,application/json" style="display:none">
          </div>
        </div>
      </div>

      <div class="hw-snap-panel">
        <div class="hw-snap-head">
          <div>
            <b>${meta.title}</b>
            <span>${meta.sub} (Aktif Mikser Slotu: #${String(hwActive).padStart(2, '0')})</span>
          </div>
          <div class="hw-bank-tabs">
            ${meta.banks.map((lbl, bi) => `
              <button type="button" class="hw-btab ${hwBank === bi ? 'on' : ''}" data-hwbank="${bi}">${lbl}</button>
            `).join('')}
            <button type="button" class="sc-cbtn cyan" id="hwSnapSync" style="height:26px;padding:0 9px">🔄 TARA</button>
          </div>
        </div>

        <div class="hw-snap-grid"${gridCols ? ` style="grid-template-columns:${gridCols}"` : ''}>
          ${Array.from({ length: meta.perBank }, (_, k) => {
            const slotNum = start + k + 1;
            const nm = hwNames[slotNum - 1] || '';
            return `
              <button type="button" class="hw-slot ${slotNum === hwSlot ? 'sel' : ''} ${slotNum === hwActive ? 'act' : ''}" data-hwslot="${slotNum}">
                <b>${String(slotNum).padStart(2, '0')}</b>
                <span>${esc(nm || 'Boş Yuva')}</span>
              </button>`;
          }).join('')}
        </div>

        <div class="hw-snap-foot">
          <div class="sc-num-badge">SLOT ${String(hwSlot).padStart(2, '0')}</div>
          <input class="sc-name-in" id="hwSnapName" value="${esc(curSlotName)}" maxlength="16" placeholder="${meta.placeholder}">
          <button type="button" class="sc-go-btn" id="hwSnapLoad" style="height:34px;padding:0 14px">▶ MİKSERDEN YÜKLE</button>
          <button type="button" class="sc-cbtn cyan" id="hwSnapSave" style="height:34px;padding:0 14px">💾 MİKSERE KAYDET</button>
        </div>
      </div>
    </div>`;
}

/* ---------------- Olay Bağlamaları ---------------- */
function wireScenesEvents(root, st) {
  $$('[data-sctab]', root).forEach(b => b.onclick = () => {
    st.tab = b.dataset.sctab;
    NG.renderScenes();
  });

  $('#scBackProc', root).onclick = () => NG.setScreen('processing');

  const cancelBtn = $('#scCancelLive', root);
  if (cancelBtn) cancelBtn.onclick = () => cancelLiveTimers();

  /* --- 1) CUE LIST OLAYLARI --- */
  if (st.tab === 'cue') {
    const goNextBtn = $('#cueGoNext', root);
    if (goNextBtn) goNextBtn.onclick = () => {
      if (!st.cues.length) return;
      triggerCueByIndex(clamp(st.cueNextIdx, 0, st.cues.length - 1));
    };
    const prevBtn = $('#cuePrevGo', root);
    if (prevBtn) prevBtn.onclick = () => {
      if (!st.cues.length) return;
      const target = st.cueActiveIdx > 0 ? (st.cueActiveIdx - 1) : 0;
      triggerCueByIndex(target);
    };
    const undoBtn = $('#cueUndoBtn', root);
    if (undoBtn) undoBtn.onclick = () => restoreUndoSnap();

    // Show Kronometresi
    const clkTog = $('#scClockToggle', root);
    if (clkTog) clkTog.onclick = () => {
      if (showTimer.running) {
        showTimer.elapsedMs += Date.now() - showTimer.startTs;
        showTimer.running = false;
        clearInterval(showTimer.intervalId);
        showTimer.intervalId = 0;
      } else {
        showTimer.running = true;
        showTimer.startTs = Date.now();
        showTimer.intervalId = setInterval(() => {
          const el = $('#scShowClock');
          if (el) el.textContent = fmtShowClock(showTimer.elapsedMs + (Date.now() - showTimer.startTs));
        }, 500);
      }
      NG.renderScenes();
    };
    const clkRst = $('#scClockReset', root);
    if (clkRst) clkRst.onclick = () => {
      showTimer.elapsedMs = 0;
      showTimer.startTs = Date.now();
      const el = $('#scShowClock');
      if (el) el.textContent = '00:00:00';
    };

    $$('[data-cuerow]', root).forEach(tr => tr.onclick = () => {
      st.cueSelIdx = +tr.dataset.cuerow;
      NG.renderScenes();
    });

    const addCueBtn = $('#cueAddBtn', root);
    if (addCueBtn) addCueBtn.onclick = () => {
      const nextNum = st.cues.length + 1;
      const num = 'Q' + String(nextNum).padStart(2, '0');
      const scId = (st.list[st.selIdx] && st.list[st.selIdx].id) || (st.list[0] && st.list[0].id) || '001';
      st.cues.push({
        id: num, name: 'Yeni Cue ' + num, type: 'song', sceneId: scId, hwSnap: 0,
        fade: 1.5, follow: 0.0, note: '',
        media: { enabled: true, action: 'cue', cueNum: nextNum, customOsc: '' }
      });
      st.cueSelIdx = st.cues.length - 1;
      saveScenesLocal();
      NG.renderScenes();
    };

    const cbOpen = $('#cbOpenSettings', root);
    if (cbOpen) cbOpen.onclick = () => {
      if (NG.CueBridge && typeof NG.CueBridge.openSettingsModal === 'function') {
        NG.CueBridge.openSettingsModal();
      }
    };
    $$('[data-cbquick]', root).forEach(b => b.onclick = () => {
      if (NG.CueBridge && typeof NG.CueBridge.fireAction === 'function') {
        const res = NG.CueBridge.fireAction(b.dataset.cbquick, 1);
        if (typeof NG.showToast === 'function') {
          NG.showToast(`${res.ok ? '🎯' : '⚠'} ${res.route}: ${res.detail}`);
        }
      }
    });

    const moveCue = (dir) => {
      const i = st.cueSelIdx, j = i + dir;
      if (j < 0 || j >= st.cues.length) return;
      const tmp = st.cues[i]; st.cues[i] = st.cues[j]; st.cues[j] = tmp;
      st.cues.forEach((c, k) => { c.id = 'Q' + String(k + 1).padStart(2, '0'); });
      st.cueSelIdx = j;
      saveScenesLocal();
      NG.renderScenes();
    };
    if ($('#cueMoveUp', root)) $('#cueMoveUp', root).onclick = () => moveCue(-1);
    if ($('#cueMoveDn', root)) $('#cueMoveDn', root).onclick = () => moveCue(1);

    const selCue = st.cues[st.cueSelIdx];
    if (selCue) {
      if ($('#cueNameIn', root)) $('#cueNameIn', root).onchange = e => { selCue.name = e.target.value.trim() || selCue.name; saveScenesLocal(); NG.renderScenes(); };
      if ($('#cueNoteIn', root)) $('#cueNoteIn', root).onchange = e => { selCue.note = e.target.value; saveScenesLocal(); };
      if ($('#cueScenePickBtn', root)) $('#cueScenePickBtn', root).onclick = () => {
        const old = document.querySelector('.cue-sc-picker-ov');
        if (old) old.remove();
        const ov = document.createElement('div');
        ov.className = 'cue-sc-picker-ov';
        ov.style.cssText = 'position:fixed;inset:0;z-index:9950;background:rgba(3,6,10,0.82);display:flex;align-items:center;justify-content:center;padding:12px;touch-action:pan-y;';
        ov.innerHTML = `
          <div style="width:min(460px,94vw);max-height:80vh;background:#0c141d;border:1.5px solid #2b455e;border-radius:11px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 16px 44px rgba(0,0,0,0.72);">
            <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;background:#111d29;border-bottom:1px solid #22364a;">
              <b style="font:800 11.5px/1 var(--sans,system-ui);color:#ffd080;letter-spacing:0.4px;">🎬 CUE İÇİN BAĞLI SAHNE SEÇ</b>
              <button type="button" class="sc-cbtn" data-csclose="1">✕ KAPAT</button>
            </div>
            <div style="padding:10px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;touch-action:pan-y;">
              ${st.list.map(s => {
                const on = s.id === selCue.sceneId;
                return `<button type="button" data-csid="${esc(s.id)}" style="min-height:40px;padding:7px 10px;border-radius:7px;border:1px solid ${on ? '#2ee673' : '#25394d'};background:${on ? '#0f2e1e' : '#111b26'};color:${on ? '#89ffb5' : '#dce9f5'};display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;touch-action:manipulation;text-align:left;">
                  <b style="font:900 10.5px/1 var(--mono,monospace);color:${on ? '#2ee673' : '#5ee0ff'};flex:none;">S${esc(s.id)}</b>
                  <span style="font:700 11px/1.2 var(--sans,system-ui);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s.name)}</span>
                  ${on ? '<span style="font:800 9.5px/1 var(--mono,monospace);color:#2ee673;">● AKTİF</span>' : ''}
                </button>`;
              }).join('')}
            </div>
          </div>`;
        const close = () => ov.remove();
        ov.onclick = e => { if (e.target === ov) close(); };
        const cl = ov.querySelector('[data-csclose]');
        if (cl) cl.onclick = close;
        ov.querySelectorAll('[data-csid]').forEach(btn => {
          btn.onclick = () => {
            selCue.sceneId = btn.dataset.csid;
            saveScenesLocal();
            close();
            NG.renderScenes();
          };
        });
        document.body.appendChild(ov);
      };
      $$('[data-cuetype]', root).forEach(b => b.onclick = () => { selCue.type = b.dataset.cuetype; saveScenesLocal(); NG.renderScenes(); });
      $$('[data-cuehw]', root).forEach(b => b.onclick = () => {
        const hwMax = getActiveHwMeta().total;
        selCue.hwSnap = clamp((parseInt(selCue.hwSnap, 10) || 0) + (+b.dataset.cuehw), 0, hwMax);
        saveScenesLocal();
        NG.renderScenes();
      });
      $$('[data-cuefade]', root).forEach(b => b.onclick = () => { selCue.fade = clamp(Math.round((Number(selCue.fade || 0) + +b.dataset.cuefade) * 10) / 10, 0, 10); saveScenesLocal(); NG.renderScenes(); });
      $$('[data-cuefol]', root).forEach(b => b.onclick = () => { selCue.follow = clamp(Math.round((Number(selCue.follow || 0) + +b.dataset.cuefol) * 10) / 10, 0, 30); saveScenesLocal(); NG.renderScenes(); });

      const selM = ensureCueMedia(selCue, st.cueSelIdx);
      const mTog = $('#cueMediaTog', root);
      if (mTog) mTog.onclick = () => { selM.enabled = selM.enabled === false; saveScenesLocal(); NG.renderScenes(); };
      $$('[data-cuemact]', root).forEach(b => b.onclick = () => { selM.action = b.dataset.cuemact; saveScenesLocal(); NG.renderScenes(); });
      $$('[data-cuemnum]', root).forEach(b => b.onclick = () => { selM.cueNum = clamp((parseInt(selM.cueNum, 10) || 1) + (+b.dataset.cuemnum), 1, 128); saveScenesLocal(); NG.renderScenes(); });
      const cOscIn = $('#cueCustomOscIn', root);
      if (cOscIn) cOscIn.onchange = e => { selM.customOsc = e.target.value.trim(); saveScenesLocal(); NG.renderScenes(); };
      if ($('#cueFireSel', root)) $('#cueFireSel', root).onclick = () => triggerCueByIndex(st.cueSelIdx);
      if ($('#cueSetNext', root)) $('#cueSetNext', root).onclick = () => { st.cueNextIdx = st.cueSelIdx; NG.renderScenes(); };
      if ($('#cueDelBtn', root)) $('#cueDelBtn', root).onclick = () => {
        if (st.cues.length <= 1) return;
        st.cues.splice(st.cueSelIdx, 1);
        st.cues.forEach((c, k) => { c.id = 'Q' + String(k + 1).padStart(2, '0'); });
        st.cueSelIdx = clamp(st.cueSelIdx, 0, st.cues.length - 1);
        st.cueNextIdx = clamp(st.cueNextIdx, 0, st.cues.length - 1);
        saveScenesLocal();
        NG.renderScenes();
      };
    }
    return;
  }

  /* --- 2) SCENES OLAYLARI --- */
  if (st.tab === 'scenes') {
    const searchEl = $('#scSearchIn', root);
    if (searchEl) {
      const applyFilter = () => {
        const q = st.search.trim().toLowerCase();
        $$('#scListTable tbody tr', root).forEach(tr => {
          const hay = tr.dataset.scsearch || '';
          tr.style.display = (!q || hay.includes(q)) ? '' : 'none';
        });
      };
      applyFilter();
      searchEl.oninput = e => { st.search = e.target.value; applyFilter(); };
    }
    $$('[data-scrow]', root).forEach(tr => tr.onclick = () => { st.selIdx = +tr.dataset.scrow; NG.renderScenes(); });
    $('#scPrevBtn', root).onclick = () => { st.selIdx = (st.selIdx - 1 + st.list.length) % st.list.length; NG.renderScenes(); };
    $('#scNextBtn', root).onclick = () => { st.selIdx = (st.selIdx + 1) % st.list.length; NG.renderScenes(); };
    $('#scNewBtn', root).onclick = () => {
      const num = String(st.list.length + 1).padStart(3, '0');
      st.list.push({
        id: num, name: 'Yeni Sahne ' + num, locked: false, fade: 1.5, follow: 0.0, midi: 'Off',
        time: nowTimeStr(), note: 'Mevcut mikser durumundan kaydedildi.', snap: makeSnapshot()
      });
      st.selIdx = st.list.length - 1;
      saveScenesLocal();
      NG.renderScenes();
    };

    const curSc = st.list[st.selIdx];
    if (curSc) {
      $('#scNameIn', root).onchange = e => { if (!curSc.locked) curSc.name = e.target.value.trim() || curSc.name; saveScenesLocal(); NG.renderScenes(); };
      $('#scNoteIn', root).onchange = e => { curSc.note = e.target.value; saveScenesLocal(); };
      $$('[data-scfade]', root).forEach(b => b.onclick = () => { curSc.fade = clamp(Math.round((Number(curSc.fade || 0) + +b.dataset.scfade) * 10) / 10, 0, 10); saveScenesLocal(); NG.renderScenes(); });
      $('#scMidiBtn', root).onclick = () => {
        const opts = ['Off', 'PC 01', 'PC 02', 'PC 03', 'PC 04', 'PC 05', 'PC 06'];
        curSc.midi = opts[(opts.indexOf(curSc.midi) + 1) % opts.length];
        saveScenesLocal();
        NG.renderScenes();
      };
      $('#scGoBtn', root).onclick = () => {
        applySceneSnapshot(curSc, curSc.fade);
        st.loadedIdx = st.selIdx;
        NG.renderScenes();
      };
      $('#scUndoBtn', root).onclick = () => restoreUndoSnap();
      $('#scStoreBtn', root).onclick = () => {
        if (curSc.locked) return;
        curSc.snap = makeSnapshot();
        curSc.time = nowTimeStr();
        saveScenesLocal();
        NG.renderScenes();
      };
      $('#scCopyBtn', root).onclick = () => {
        const num = String(st.list.length + 1).padStart(3, '0');
        const clone = deepClone(curSc);
        clone.id = num; clone.name = curSc.name + ' (Kopya)'; clone.locked = false; clone.time = nowTimeStr();
        st.list.push(clone);
        st.selIdx = st.list.length - 1;
        saveScenesLocal();
        NG.renderScenes();
      };
      $('#scAddToCue', root).onclick = () => {
        const num = 'Q' + String(st.cues.length + 1).padStart(2, '0');
        st.cues.push({ id: num, name: curSc.name, type: 'song', sceneId: curSc.id, fade: curSc.fade || 1.5, follow: 0.0, note: curSc.note || '' });
        st.cueSelIdx = st.cues.length - 1;
        st.tab = 'cue';
        saveScenesLocal();
        NG.renderScenes();
      };
      $('#scLockBtn', root).onclick = () => { curSc.locked = !curSc.locked; saveScenesLocal(); NG.renderScenes(); };
      $('#scDelBtn', root).onclick = () => {
        if (curSc.locked || st.list.length <= 1) return;
        st.list.splice(st.selIdx, 1);
        st.selIdx = clamp(st.selIdx, 0, st.list.length - 1);
        saveScenesLocal();
        NG.renderScenes();
      };
    }
    return;
  }

  /* --- 3) RECALL FILTER OLAYLARI --- */
  if (st.tab === 'filter') {
    $$('[data-rfrow]', root).forEach(b => b.onclick = () => {
      const r = b.dataset.rfrow, c = +b.dataset.rfcol;
      st.rf[r][c] = !st.rf[r][c];
      saveScenesLocal();
      NG.renderScenes();
    });
    $$('[data-rfrowall]', root).forEach(b => b.onclick = () => {
      const r = b.dataset.rfrowall;
      const allSafe = st.rf[r].every(Boolean);
      st.rf[r] = RF_COLS.map(() => !allSafe);
      saveScenesLocal();
      NG.renderScenes();
    });
    $$('[data-rfcolall]', root).forEach(b => b.onclick = () => {
      const ci = +b.dataset.rfcolall;
      const allSafe = RF_ROWS.every(r => st.rf[r][ci]);
      RF_ROWS.forEach(r => { st.rf[r][ci] = !allSafe; });
      saveScenesLocal();
      NG.renderScenes();
    });
    $('#rfLivePreset', root).onclick = () => {
      RF_ROWS.forEach(r => { st.rf[r] = [false, true, true, false, false, false, false]; });
      saveScenesLocal();
      NG.renderScenes();
    };
    $('#rfBlockAll', root).onclick = () => { RF_ROWS.forEach(r => st.rf[r] = RF_COLS.map(() => true)); saveScenesLocal(); NG.renderScenes(); };
    $('#rfAllowAll', root).onclick = () => { RF_ROWS.forEach(r => st.rf[r] = RF_COLS.map(() => false)); saveScenesLocal(); NG.renderScenes(); };
    return;
  }

  /* --- 4) BENİM PRESETLERİM (KANAL + FX) & JSON YÖNETİMİ OLAYLARI --- */
  if (st.tab === 'presets') {
    const lib = NG.ChannelLibrary;
    const fxLib = NG.FxLibrary;
    if (!lib) return;

    $$('[data-mylibmode]', root).forEach(b => b.onclick = () => {
      st.myLibMode = b.dataset.mylibmode === 'fx' ? 'fx' : 'ch';
      st.quickSaveOpen = false;
      st.fxQuickSaveOpen = false;
      st.libConfirmOverwrite = false;
      NG.renderScenes();
    });

    /* --- 4B) FX PRESETLERİM SEKMESİ OLAYLARI --- */
    if (st.myLibMode === 'fx' && fxLib) {
      const maxFx = (S && Array.isArray(S.fxRack)) ? S.fxRack.length : 4;
      const getVisFx = () => {
        const allFx = fxLib.getUserPresetsForActiveMixer ? fxLib.getUserPresetsForActiveMixer() : [];
        const q = String(st.fxSearch || '').trim().toLowerCase();
        return allFx.filter(p => !q || `${p.name} ${p.cat || ''} ${p.tip || ''}`.toLowerCase().includes(q));
      };
      if (!Array.isArray(st.fxChecked)) st.fxChecked = [];

      const openFxLib = $('#cpOpenFxLib', root);
      if (openFxLib) openFxLib.onclick = () => {
        const slotIdx = clamp(st.targetFxSlot || 0, 0, maxFx - 1);
        S.fxSel = slotIdx;
        if (typeof NG.setScreen === 'function') NG.setScreen('fx');
        fxLib.open({ slotIdx });
      };

      $$('[data-fxtgt]', root).forEach(b => b.onclick = () => { st.targetFxSlot = +b.dataset.fxtgt; NG.renderScenes(); });
      $$('[data-fxprow]', root).forEach(tr => tr.onclick = e => {
        if (e.target.closest('.sc-lib-chk')) return;
        st.fxPresetSel = +tr.dataset.fxprow;
        st.fxQuickSaveOpen = false;
        NG.renderScenes();
      });
      $$('[data-fxchk]', root).forEach(chk => chk.onchange = () => {
        const id = chk.dataset.fxchk;
        const i = st.fxChecked.indexOf(id);
        if (chk.checked && i < 0) st.fxChecked.push(id);
        else if (!chk.checked && i >= 0) st.fxChecked.splice(i, 1);
        NG.renderScenes();
      });

      const srchFx = $('#fxLibSearch', root);
      if (srchFx) {
        srchFx.oninput = () => {
          st.fxSearch = srchFx.value;
          st.fxPresetSel = 0;
          const pos = srchFx.selectionStart;
          NG.renderScenes();
          const next = document.getElementById('fxLibSearch');
          if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch (_) {} }
        };
      }

      const fxNameIn = $('#fxNameIn', root);
      if (fxNameIn) {
        fxNameIn.onchange = () => {
          const list = getVisFx();
          const fp = list[clamp(st.fxPresetSel || 0, 0, Math.max(0, list.length - 1))];
          if (fp) {
            fp.name = fxNameIn.value.trim() || fp.name;
            if (fxLib.replaceUserPresets) fxLib.replaceUserPresets(fxLib.getUserPresets());
            NG.renderScenes();
          }
        };
      }

      const fxExpBtn = $('#fxExpSel', root);
      if (fxExpBtn) fxExpBtn.onclick = () => {
        const n = fxLib.exportFxJson(st.fxChecked.length ? st.fxChecked : null);
        if (typeof NG.showToast === 'function') NG.showToast(n ? `📤 ${n} FX preseti JSON olarak dışa aktarıldı` : '⚠ Önce en az bir FX preseti kaydedin');
      };

      const fxImpB = $('#fxImpBtn', root), fxImpF = $('#fxImpFile', root);
      if (fxImpB && fxImpF) {
        fxImpB.onclick = () => fxImpF.click();
        fxImpF.onchange = e => {
          const f = e.target.files && e.target.files[0];
          if (!f) return;
          const rd = new FileReader();
          rd.onload = () => {
            try {
              const res = fxLib.importFxJson(JSON.parse(String(rd.result || '{}')));
              if (typeof NG.showToast === 'function') NG.showToast(res.ok ? `✓ ${res.count} FX preseti eklendi` : `✕ ${res.error}`);
              st.fxPresetSel = 0;
              NG.renderScenes();
            } catch (_) {
              if (typeof NG.showToast === 'function') NG.showToast('✕ Geçersiz JSON dosyası');
            }
          };
          rd.readAsText(f);
        };
      }

      const fxSaveNew = $('#fxSaveNew', root);
      if (fxSaveNew) fxSaveNew.onclick = () => { st.fxQuickSaveOpen = true; NG.renderScenes(); };
      const fxQsCancel = $('#fxQSaveCancel', root);
      if (fxQsCancel) fxQsCancel.onclick = () => { st.fxQuickSaveOpen = false; NG.renderScenes(); };
      const fxQsConfirm = $('#fxQSaveConfirm', root);
      if (fxQsConfirm) fxQsConfirm.onclick = () => {
        const slotIdx = clamp(st.targetFxSlot || 0, 0, maxFx - 1);
        const slot = S.fxRack[slotIdx];
        const nm = ($('#fxQSaveName', root)?.value || '').trim() || ((slot ? slot.name : 'FX') + ' Ayarım');
        const tip = ($('#fxQSaveTip', root)?.value || '').trim();
        const rec = fxLib.saveSlotAsFxPreset(slotIdx, nm, 'Özel', tip);
        if (rec) { st.fxQuickSaveOpen = false; st.fxPresetSel = 0; }
        NG.renderScenes();
      };

      const fxUndoBtn = $('#fxUndoBtn', root);
      if (fxUndoBtn) fxUndoBtn.onclick = () => { if (fxLib.undoLastFx) fxLib.undoLastFx(); NG.renderScenes(); };

      const fxApplyBtn = $('#fxApplyBtn', root);
      if (fxApplyBtn) fxApplyBtn.onclick = () => {
        const list = getVisFx();
        const fp = list[clamp(st.fxPresetSel || 0, 0, Math.max(0, list.length - 1))];
        const slotIdx = clamp(st.targetFxSlot || 0, 0, maxFx - 1);
        if (fp) fxLib.applyFxPresetToSlot(fp, slotIdx);
        NG.renderScenes();
      };

      const fxDelBtn = $('#fxDelBtn', root);
      if (fxDelBtn) fxDelBtn.onclick = () => {
        const list = getVisFx();
        const fp = list[clamp(st.fxPresetSel || 0, 0, Math.max(0, list.length - 1))];
        if (fp) {
          fxLib.deleteUserFxPreset(fp.id);
          st.fxPresetSel = Math.max(0, (st.fxPresetSel || 0) - 1);
          NG.renderScenes();
        }
      };
      return;
    }

    if (!Array.isArray(st.libChecked)) st.libChecked = [];
    if (!st.libBlks) st.libBlks = { pre: true, peq: true, gate: true, comp: true, fx: false, meta: false };

    const openProLib = $('#cpOpenProLib', root);
    if (openProLib) openProLib.onclick = () => {
      const tgtIdx = clamp(st.targetCh || 0, 0, S.ch.length - 1);
      if (typeof NG.setScreen === 'function') NG.setScreen('processing');
      if (typeof NG.selectChannel === 'function') NG.selectChannel(tgtIdx);
      lib.open({ mode: 'channel', chIdx: tgtIdx });
    };

    $$('[data-cptgt]', root).forEach(b => b.onclick = () => { st.targetCh = +b.dataset.cptgt; st.libConfirmOverwrite = false; NG.renderScenes(); });
    $$('[data-cpblk]', root).forEach(b => b.onclick = () => { st.libBlks[b.dataset.cpblk] = !st.libBlks[b.dataset.cpblk]; NG.renderScenes(); });
    $$('[data-cprow]', root).forEach(tr => tr.onclick = e => {
      if (e.target.closest('.sc-lib-chk')) return;
      st.presetSel = +tr.dataset.cprow;
      st.libConfirmOverwrite = false;
      st.quickSaveOpen = false;
      NG.renderScenes();
    });
    $$('[data-lchk]', root).forEach(chk => chk.onchange = () => {
      const id = chk.dataset.lchk;
      const i = st.libChecked.indexOf(id);
      if (chk.checked && i < 0) st.libChecked.push(id);
      else if (!chk.checked && i >= 0) st.libChecked.splice(i, 1);
      NG.renderScenes();
    });

    const srch = $('#cpLibSearch', root);
    if (srch) {
      srch.oninput = () => {
        st.libSearch = srch.value;
        st.presetSel = 0;
        const pos = srch.selectionStart;
        NG.renderScenes();
        const next = document.getElementById('cpLibSearch');
        if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch (_) {} }
      };
    }

    const nameIn = $('#cpNameIn', root);
    if (nameIn) {
      nameIn.onchange = () => {
        const pList = getVisiblePresets(st);
        const p = pList[clamp(st.presetSel || 0, 0, Math.max(0, pList.length - 1))];
        if (p && p.source === 'user') {
          p.name = nameIn.value.trim() || p.name;
          if (lib.replaceUserPresets) lib.replaceUserPresets(lib.getUserPresets());
          NG.renderScenes();
        }
      };
    }

    const expBtn = $('#cpExportSel', root);
    if (expBtn) expBtn.onclick = () => {
      const n = lib.exportLibraryJson(st.libChecked.length ? st.libChecked : null);
      if (typeof NG.showToast === 'function') NG.showToast(n ? `📤 ${n} preset JSON olarak dışa aktarıldı` : '⚠ Önce en az bir preset kaydedin');
    };

    const impB = $('#cpImportBtn', root), impF = $('#cpImportFile', root);
    if (impB && impF) {
      impB.onclick = () => impF.click();
      impF.onchange = e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const rd = new FileReader();
        rd.onload = () => {
          try {
            const res = lib.importLibraryJson(JSON.parse(String(rd.result || '{}')));
            if (typeof NG.showToast === 'function') NG.showToast(res.ok ? `✓ ${res.count} preset eklendi` : `✕ ${res.error}`);
            st.presetSel = 0;
            NG.renderScenes();
          } catch (_) {
            if (typeof NG.showToast === 'function') NG.showToast('✕ Geçersiz JSON dosyası');
          }
        };
        rd.readAsText(f);
      };
    }

    const saveNewBtn = $('#cpSaveNew', root);
    if (saveNewBtn) saveNewBtn.onclick = () => {
      st.quickSaveOpen = true;
      st.libConfirmOverwrite = false;
      NG.renderScenes();
    };
    const qsCancel = $('#cpQSaveCancel', root);
    if (qsCancel) qsCancel.onclick = () => { st.quickSaveOpen = false; NG.renderScenes(); };
    const qsConfirm = $('#cpQSaveConfirm', root);
    if (qsConfirm) qsConfirm.onclick = () => {
      const tgtIdx = clamp(st.targetCh || 0, 0, S.ch.length - 1);
      const tgtCh = S.ch[tgtIdx] || S.ch[0];
      const nm = ($('#cpQSaveName', root)?.value || '').trim() || (tgtCh.name + ' Ayarım');
      const tip = ($('#cpQSaveTip', root)?.value || '').trim();
      const rec = lib.saveChannelAsPreset(tgtIdx, nm, 'Benim Kayıtlarım', tip);
      if (rec) {
        st.quickSaveOpen = false;
        st.presetSel = 0;
      }
      NG.renderScenes();
    };

    const undoBtn = $('#cpUndoBtn', root);
    if (undoBtn) undoBtn.onclick = () => { lib.undoLast(); st.libConfirmOverwrite = false; NG.renderScenes(); };

    const applyBtn = $('#cpApplyBtn', root);
    if (applyBtn) applyBtn.onclick = () => {
      const pList = getVisiblePresets(st);
      const p = pList[clamp(st.presetSel || 0, 0, Math.max(0, pList.length - 1))];
      const tgtIdx = clamp(st.targetCh || 0, 0, S.ch.length - 1);
      if (!p) return;
      if (p.kind === 'channel' && lib.isChannelPopulated(tgtIdx)) {
        st.libConfirmOverwrite = true;
        NG.renderScenes();
        return;
      }
      lib.applyPresetToChannel(p, tgtIdx, st.libBlks);
      NG.renderScenes();
    };

    const confYes = $('#cpConfYes', root);
    if (confYes) confYes.onclick = () => {
      const pList = getVisiblePresets(st);
      const p = pList[clamp(st.presetSel || 0, 0, Math.max(0, pList.length - 1))];
      const tgtIdx = clamp(st.targetCh || 0, 0, S.ch.length - 1);
      if (p) lib.applyPresetToChannel(p, tgtIdx, st.libBlks);
      st.libConfirmOverwrite = false;
      NG.renderScenes();
    };
    const confNo = $('#cpConfNo', root);
    if (confNo) confNo.onclick = () => { st.libConfirmOverwrite = false; NG.renderScenes(); };

    const delBtn = $('#cpDelBtn', root);
    if (delBtn) delBtn.onclick = () => {
      const pList = getVisiblePresets(st);
      const p = pList[clamp(st.presetSel || 0, 0, Math.max(0, pList.length - 1))];
      if (p && p.source === 'user') {
        lib.deleteUserPreset(p.id);
        st.presetSel = Math.max(0, st.presetSel - 1);
        NG.renderScenes();
      }
    };
    return;
  }

  /* --- 5) SHOW YEDEKLEME & XR18 64-SNAPSHOT OLAYLARI --- */
  $('#shSaveLocal', root).onclick = () => {
    saveScenesLocal();
    $('#shSaveLocal', root).textContent = '✓ KAYDEDİLDİ';
  };
  const buildShowExportData = () => {
    const meta = getActiveHwMeta();
    const fam = meta.id;
    const userLibrary = (NG.ChannelLibrary && NG.ChannelLibrary.getUserPresets) ? NG.ChannelLibrary.getUserPresets() : [];
    const userFxLibrary = (NG.FxLibrary && NG.FxLibrary.getUserPresets) ? NG.FxLibrary.getUserPresets() : [];
    const filename = `nextgen_mix_${fam}_scenes.json`;
    const json = JSON.stringify({
      v: 2,
      driverId: fam,
      channelCount: Array.isArray(S.ch) ? S.ch.length : 17,
      list: st.list,
      cues: st.cues,
      rf: st.rf,
      presets: st.presets,
      userLibrary,
      userFxLibrary,
      hwSnapNames: (S.hwSnapState && S.hwSnapState.names) || []
    }, null, 2);
    return { filename, json };
  };
  const triggerBrowserJsonDownload = (filename, json) => {
    if (typeof NG.downloadTextFile === 'function') {
      NG.downloadTextFile(filename, json, 'application/json');
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('#shExportJson', root).onclick = () => {
    const { filename, json } = buildShowExportData();
    triggerBrowserJsonDownload(filename, json);
  };
  const shareBtn = $('#shShareJson', root);
  if (shareBtn) {
    shareBtn.onclick = () => {
      const { filename, json } = buildShowExportData();
      if (window.NativeFile && typeof window.NativeFile.shareFile === 'function') {
        const res = String(window.NativeFile.shareFile(filename, 'application/json', json) || '');
        if (typeof NG.showToast === 'function') {
          NG.showToast(res.startsWith('ERROR') ? `⚠ Paylaşım hatası: ${res}` : `📤 Paylaşılıyor: ${filename}`);
        }
      } else {
        triggerBrowserJsonDownload(filename, json);
        if (typeof NG.showToast === 'function') NG.showToast(`⬇ JSON indirildi: ${filename}`);
      }
    };
  }
  const impBtn = $('#shImportBtn', root), impFile = $('#shImportFile', root);
  if (impBtn && impFile) {
    impBtn.onclick = () => impFile.click();
    impFile.onchange = e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const data = JSON.parse(String(rd.result || '{}'));
          const activeFam = getActiveHwMeta().id;
          const rawFile = data.driverId ? String(data.driverId).toLowerCase() : '';
          const fileFam = rawFile === 'demo' ? 'xr18' : rawFile;
          if (fileFam && fileFam !== 'universal' && fileFam !== activeFam) {
            impBtn.textContent = `⛔ UYUMSUZ (${fileFam.toUpperCase()} ≠ ${activeFam.toUpperCase()})`;
            if (typeof NG.showToast === 'function') NG.showToast(`⛔ Mikser uyumsuzluğu! Bu sahne dosyası ${fileFam.toUpperCase()} için.`);
            return;
          }
          if (!Array.isArray(data.list) && !Array.isArray(data.scenes) && !Array.isArray(data.cues) && !Array.isArray(data.presets) && !Array.isArray(data.userLibrary)) {
            impBtn.textContent = '✕ GEÇERSİZ FORMAT';
            return;
          }
          if (Array.isArray(data.list) && data.list.length) st.list = data.list;
          else if (Array.isArray(data.scenes) && data.scenes.length) st.list = data.scenes;
          if (Array.isArray(data.cues) && data.cues.length) st.cues = data.cues;
          if (data.rf) st.rf = data.rf;
          if (Array.isArray(data.presets) && data.presets.length) st.presets = data.presets;
          if (Array.isArray(data.hwSnapNames) && S.hwSnapState) {
            S.hwSnapState.names = Array.from({ length: 100 }, (_, i) => data.hwSnapNames[i] || '');
          }
          if (Array.isArray(data.userLibrary) && NG.ChannelLibrary && NG.ChannelLibrary.replaceUserPresets) {
            NG.ChannelLibrary.replaceUserPresets(data.userLibrary);
          }
          if (Array.isArray(data.userFxLibrary) && NG.FxLibrary && NG.FxLibrary.replaceUserPresets) {
            NG.FxLibrary.replaceUserPresets(data.userFxLibrary);
          }
          saveScenesLocal();
          NG.renderScenes();
        } catch (err) {
          impBtn.textContent = '✕ GEÇERSİZ JSON';
        }
      };
      rd.readAsText(f);
    };
  }

  const hwMax = getActiveHwMeta().total;
  $$('[data-hwbank]', root).forEach(b => b.onclick = () => { st.hwSnapBank = +b.dataset.hwbank; NG.renderScenes(); });
  $$('[data-hwslot]', root).forEach(b => b.onclick = () => {
    st.hwSnapSlot = +b.dataset.hwslot;
    const hwNames = (S.hwSnapState && S.hwSnapState.names) || [];
    st.hwSnapName = hwNames[st.hwSnapSlot - 1] || ('Sahne_' + String(st.hwSnapSlot).padStart(2, '0'));
    NG.renderScenes();
  });
  if ($('#hwSnapName', root)) $('#hwSnapName', root).onchange = e => { st.hwSnapName = e.target.value.trim(); };
  if ($('#hwSnapSync', root)) $('#hwSnapSync', root).onclick = () => {
    if (NG.MixerBridge) NG.MixerBridge.queryHardwareSnapshots();
    $('#hwSnapSync', root).textContent = '✓ TARANDI';
  };
  if ($('#hwSnapLoad', root)) $('#hwSnapLoad', root).onclick = () => {
    const slot = clamp(st.hwSnapSlot || 1, 1, hwMax);
    if (S.hwSnapState) S.hwSnapState.index = slot;
    if (NG.MixerBridge) {
      NG.MixerBridge.loadHardwareSnapshot(slot);
      setTimeout(() => {
        if (NG.MixerBridge) {
          NG.MixerBridge.requestFullSync();
          NG.MixerBridge.queryHardwareSnapshots();
        }
      }, 550);
    }
    if (typeof NG.showToast === 'function') NG.showToast(`▶ Snapshot SLOT ${String(slot).padStart(2, '0')} mikserden yükleniyor...`);
    NG.renderScenes();
  };
  if ($('#hwSnapSave', root)) $('#hwSnapSave', root).onclick = () => {
    const slot = clamp(st.hwSnapSlot || 1, 1, hwMax);
    const name = ($('#hwSnapName', root).value || '').trim() || ('Sahne_' + String(slot).padStart(2, '0'));
    st.hwSnapName = name;
    if (S.hwSnapState) { S.hwSnapState.names[slot - 1] = name; S.hwSnapState.index = slot; }
    if (NG.MixerBridge) {
      NG.MixerBridge.saveHardwareSnapshot(slot, name);
      setTimeout(() => { if (NG.MixerBridge) NG.MixerBridge.queryHardwareSnapshots(); }, 450);
    }
    if (typeof NG.showToast === 'function') NG.showToast(`💾 Snapshot SLOT ${String(slot).padStart(2, '0')} (${name}) miksere kaydedildi`);
    NG.renderScenes();
  };
}
})();
