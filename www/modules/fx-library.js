/* =========================================================
   NEXTGEN MIX · modules/fx-library.js
   X32 / XR18 / Qu-24 FX Rack Kütüphanesi:
   - 18 Hazır Saha FX Preseti (Reverb, Delay, Mod, Dynamics Insert)
   - Kullanıcı FX Preseti Kaydetme (tüm parametreler + 31-bant GEQ dahil)
   - Aç-kapa yapmadan FX slot değiştirici (FX1..FX4 / X32 FX1..FX8)
   - JSON Dışa / İçe Aktarma + Geri Al (Undo) + SIFIR <select>
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};
const USER_FX_KEY = 'ngmix_fx_library_user_v1';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const deepClone = o => JSON.parse(JSON.stringify(o));
const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const FX_CATS = [
  { id: 'ALL',      lbl: 'TÜMÜ' },
  { id: 'Reverb',   lbl: '🌊 Reverb' },
  { id: 'Delay',    lbl: '⏱ Delay' },
  { id: 'Mod',      lbl: '🌀 Modülasyon' },
  { id: 'Dynamics', lbl: '⚡ Dynamics / Insert' },
  { id: 'Özel',     lbl: '⭐ Benim FX’lerim' }
];

const FX_SAVE_CATS = [
  { id: 'Özel',     lbl: '⭐ Benim FX’lerim' },
  { id: 'Reverb',   lbl: '🌊 Reverb' },
  { id: 'Delay',    lbl: '⏱ Delay' },
  { id: 'Mod',      lbl: '🌀 Modülasyon' },
  { id: 'Dynamics', lbl: '⚡ Dynamics / Insert' }
];

/* ---- 1) 18 HAZIR SAHA FX PRESETİ (XR18 / X32 / Qu-24 UYUMLU) ---- */
const FACTORY_FX = [
  // REVERB (6)
  {
    id: 'FXF-VOK-HALL', source: 'factory', cat: 'Reverb', icon: '🎤', color: '#c97aff',
    name: 'Solist Sıcak Hall (Canlı Standart)',
    xrTypeId: 0, quTypeId: 1, kind: 'reverb', mode: 'SEND',
    vals: { main: 2.35, p1: 28, p2: 6800, p3: 82, damp: 44, lc: 160, width: 105 },
    tip: 'Canlı solist vokaller için en dengeli Hall: 28 ms Pre-Delay şarkıcının kelimelerini önde ve net bırakır, 160 Hz Low Cut alt çamuru temizler.'
  },
  {
    id: 'FXF-TURKU-PLATE', source: 'factory', cat: 'Reverb', icon: '🪕', color: '#1ec8ff',
    name: 'Türkü / Bağlama Uzun Plate',
    xrTypeId: 2, quTypeId: 5, kind: 'reverb', mode: 'SEND',
    vals: { main: 2.25, p1: 18, p2: 7800, p3: 78, damp: 32, lc: 190, width: 100 },
    tip: 'Bağlama, ud, kanun ve türkü vokallerinde parlak ama kulak yormayan klasik Rich Plate tınısı. Sesi boğmadan sıcak bir alan açar.'
  },
  {
    id: 'FXF-KORO-ROOM', source: 'factory', cat: 'Reverb', icon: '🎶', color: '#38bdf8',
    name: 'Koro Doğal Konser Odası',
    xrTypeId: 3, quTypeId: 10, kind: 'reverb', mode: 'SEND',
    vals: { main: 1.65, p1: 16, p2: 7200, p3: 70, damp: 40, lc: 180, width: 110 },
    tip: 'Çoklu koro mikrofonlarında uzun Hall yerine 1.65 s doğal Room kullanmak ötmeyi engeller ve sesleri tek bir odada birleştirir.'
  },
  {
    id: 'FXF-AC-AMB', source: 'factory', cat: 'Reverb', icon: '🎸', color: '#a882ff',
    name: 'Akustik Kısa Ambience (Kafe / Trio)',
    xrTypeId: 1, quTypeId: 12, kind: 'reverb', mode: 'SEND',
    vals: { main: 0.95, p1: 10, p2: 9200, p3: 64, damp: 30, lc: 210, width: 92 },
    tip: 'Akustik gitar, kemençe ve küçük kafe sahnelerinde kuruluğu alan, hiç çamurlanmayan kısa doğal parlaklık.'
  },
  {
    id: 'FXF-SNARE-GATE', source: 'factory', cat: 'Reverb', icon: '🥁', color: '#ff6ba8',
    name: 'Snare / Tom 80s Gated Verb',
    xrTypeId: 8, quTypeId: 16, kind: 'reverb', mode: 'SEND',
    vals: { main: 0.68, p1: 8, p2: 8500, p3: 76, damp: 26, lc: 220, width: 115 },
    tip: 'Trampet ve tomlara dev bir patlama verir ama 0.68 saniyede bıçak gibi kesilir; sonraki vuruşla çakışmaz!'
  },
  {
    id: 'FXF-NEY-CATH', source: 'factory', cat: 'Reverb', icon: '🎋', color: '#d48cff',
    name: 'Ney / Yaylı Derin Katedral',
    xrTypeId: 4, quTypeId: 2, kind: 'reverb', mode: 'SEND',
    vals: { main: 4.10, p1: 44, p2: 5400, p3: 88, damp: 56, lc: 130, width: 125 },
    tip: 'Ney, kaval, sitar ve solo yaylılarda mistik derinlik verir. 5.4 kHz Hi-Cut sayesinde tiz ıslık yapmaz.'
  },

  // DELAY (4)
  {
    id: 'FXF-DLY-DOT8', source: 'factory', cat: 'Delay', icon: '⏱', color: '#2ee673',
    name: 'Solo 1/8 Dotted Delay (Tap Tempo)',
    xrTypeId: 10, quTypeId: 18, kind: 'delay', mode: 'SEND',
    vals: { main: 375, p1: 36, p2: 4600, p3: 72, damp: 48, lc: 240, width: 115 },
    tip: 'Vokal ve gitar/klarnet sololarında ritmik derinlik. Şarkı hızına göre üstteki TAP BPM tuşuyla canlı eşitle.'
  },
  {
    id: 'FXF-DLY-SLAP', source: 'factory', cat: 'Delay', icon: '🎤', color: '#26d98c',
    name: 'Vokal Slapback (Kısa Eko · 115 ms)',
    xrTypeId: 10, quTypeId: 19, kind: 'delay', mode: 'SEND',
    vals: { main: 115, p1: 15, p2: 5800, p3: 64, damp: 40, lc: 260, width: 75 },
    tip: 'Yankılı salonlarda Reverb yerine Slapback Delay kullanmak vokali kalınlaştırır ve sesin bulanıklaşmasını önler.'
  },
  {
    id: 'FXF-DLY-PING', source: 'factory', cat: 'Delay', icon: '🎧', color: '#47e866',
    name: 'Geniş Stereo Ping-Pong Delay',
    xrTypeId: 11, quTypeId: 20, kind: 'delay', mode: 'SEND',
    vals: { main: 440, p1: 44, p2: 5000, p3: 76, damp: 44, lc: 220, width: 145 },
    tip: 'Tekrarları sol ve sağ hoparlör arasında gezdirir; nakarat sonları ve solo geçişlerinde çok şık atmosfer yaratır.'
  },
  {
    id: 'FXF-DLY-QTR', source: 'factory', cat: 'Delay', icon: '🪕', color: '#10b981',
    name: 'Bağlama / Solo 1/4 Echo (500 ms)',
    xrTypeId: 10, quTypeId: 18, kind: 'delay', mode: 'SEND',
    vals: { main: 500, p1: 38, p2: 4200, p3: 68, damp: 54, lc: 260, width: 100 },
    tip: 'Uzun hava, açış ve ağır tempolu parçalarda 4.2 kHz sıcak filtreli tekrarlar solistin/sazın arkasından zarifçe uzar.'
  },

  // MODULATION (4)
  {
    id: 'FXF-MOD-VOK', source: 'factory', cat: 'Mod', icon: '🌀', color: '#1ec8ff',
    name: 'Vokal Kalınlaştırıcı Chorus / ADT',
    xrTypeId: 13, quTypeId: 26, kind: 'mod', mode: 'SEND',
    vals: { main: 34, p1: 22, p2: 8800, p3: 60, damp: 26, lc: 150, width: 115 },
    tip: 'İnce kalan vokallere hafifçe (-16 dB civarı) gönderildiğinde çift kayıt yapılmış gibi dolgunluk katar.'
  },
  {
    id: 'FXF-MOD-WIDE', source: 'factory', cat: 'Mod', icon: '🎸', color: '#5ce1e6',
    name: 'Akustik Gitar / Saz Geniş Chorus',
    xrTypeId: 16, quTypeId: 28, kind: 'mod', mode: 'SEND',
    vals: { main: 48, p1: 32, p2: 10200, p3: 72, damp: 20, lc: 130, width: 140 },
    tip: 'Mono bağlı akustik gitar, bağlama veya elektrik piyanoya geniş stereo parıltı verir.'
  },
  {
    id: 'FXF-MOD-FLG', source: 'factory', cat: 'Mod', icon: '🌀', color: '#3bb2ff',
    name: 'Yumuşak Jet Flanger',
    xrTypeId: 14, quTypeId: 30, kind: 'mod', mode: 'SEND',
    vals: { main: 55, p1: 18, p2: 7400, p3: 66, damp: 34, lc: 160, width: 120 },
    tip: 'Elektro gitar ve klavye sololarında klasik analog tarama efekti.'
  },
  {
    id: 'FXF-MOD-DETUNE', source: 'factory', cat: 'Mod', icon: '🎙️', color: '#c97aff',
    name: 'Stereo Detune (Geniş Back Vokal)',
    xrTypeId: 22, quTypeId: 27, kind: 'mod', mode: 'SEND',
    vals: { main: 26, p1: 12, p2: 11500, p3: 58, damp: 16, lc: 160, width: 135 },
    tip: 'Back vokalleri sağa-sola mikro ton farkıyla açar; ortadaki ana solist tamamen boş ve net kalır.'
  },

  // DYNAMICS / INSERT (9) — XR18V2 FW 1.19 gerçek 0..59 ID haritası
  {
    id: 'FXF-DYN-LA2A', source: 'factory', cat: 'Dynamics', icon: '⚡', color: '#ff9f1c',
    name: 'Vokal LA-2A Sıcak Optik Comp (Insert)',
    xrTypeId: 44, quTypeId: 1, kind: 'dyn', mode: 'INSERT',
    vals: { main: 46, p1: 52, p2: 3200, p3: 85, damp: 32, lc: 90, width: 100 },
    tip: 'XR18/X32 Insert: Solist vokal veya bas gitar kanalına Insert olarak bağla — klasik lambalı optik yumuşaklık verir (3–5 dB GR hedefle).'
  },
  {
    id: 'FXF-DYN-GLUE', source: 'factory', cat: 'Dynamics', icon: '⚡', color: '#e6b800',
    name: 'Master Bus Glue (Fair Comp · Insert)',
    xrTypeId: 41, quTypeId: 1, kind: 'dyn', mode: 'INSERT',
    vals: { main: 34, p1: 48, p2: 4800, p3: 100, damp: 22, lc: 45, width: 100 },
    tip: 'XR18/X32 Insert: Main LR veya Davul Bus’a Insert olarak bağla — tüm miksi stüdyo kaydı gibi birbirine yapıştırır (max 2–3 dB GR).'
  },
  {
    id: 'FXF-DYN-LIM', source: 'factory', cat: 'Dynamics', icon: '🛡️', color: '#ff5460',
    name: 'Güvenli Brickwall Limiter (Hoparlör Koruma)',
    xrTypeId: 38, quTypeId: 1, kind: 'dyn', mode: 'INSERT',
    vals: { main: 72, p1: 45, p2: 6500, p3: 100, damp: 18, lc: 30, width: 100 },
    tip: 'XR18/X32 Insert: Main LR çıkışına Insert olarak tak — beklenmeyen ani mikrofon düşmesi/patlamasında hoparlörleri korur.'
  },
  {
    id: 'FXF-DYN-DEESS', source: 'factory', cat: 'Dynamics', icon: '🎤', color: '#2ee673',
    name: 'Vokal S-Harfi DeEsser (Insert)',
    xrTypeId: 31, quTypeId: 1, kind: 'dyn', mode: 'INSERT',
    vals: { main: 52, p1: 44, p2: 6800, p3: 90, damp: 28, lc: 100, width: 100 },
    tip: 'XR18/X32 Insert: Keskin S/Ş/Ç ıslığı yapan vokallerde 6–8 kHz bandını sadece sert harflerde otomatik yumuşatır.'
  },
  {
    id: 'FXF-DYN-1176', source: 'factory', cat: 'Dynamics', icon: '🥁', color: '#ff6b74',
    name: 'Davul / Vokal 1176 FET Punch (Insert)',
    xrTypeId: 46, quTypeId: 1, kind: 'dyn', mode: 'INSERT',
    vals: { main: 58, p1: 62, p2: 4200, p3: 88, damp: 24, lc: 70, width: 100 },
    tip: 'XR18/X32 Insert: Trampet, bas veya rock vokalde agresif 1176 FET atak ve canlılık verir.'
  },
  {
    id: 'FXF-DYN-WAVE', source: 'factory', cat: 'Dynamics', icon: '💥', color: '#ff7b3b',
    name: 'Kick / Snare Transient Patlatıcı (Wave Designer)',
    xrTypeId: 37, quTypeId: 1, kind: 'dyn', mode: 'INSERT',
    vals: { main: 64, p1: 36, p2: 3600, p3: 95, damp: 20, lc: 45, width: 100 },
    tip: 'XR18/X32 Insert: Davul vuruşunun ilk atağını öne çıkarır, uzayan oda çınlamasını kısar.'
  },
  {
    id: 'FXF-DYN-PULTEC', source: 'factory', cat: 'Dynamics', icon: '🎛️', color: '#ffb830',
    name: 'Sıcak Analog Mastering EQ (Xtec EQ1 Pultec)',
    xrTypeId: 33, quTypeId: 1, kind: 'dyn', mode: 'INSERT',
    vals: { main: 42, p1: 50, p2: 8200, p3: 100, damp: 26, lc: 40, width: 100 },
    tip: 'XR18/X32 Insert: Main LR veya vokal grubuna klasik Pultec alt sıcaklık ve ipeksi üst parlaklık katar.'
  },
  {
    id: 'FXF-DYN-MAXER', source: 'factory', cat: 'Dynamics', icon: '✨', color: '#2ee673',
    name: 'Master Bus Netlik & Parlaklık (Sound Maxer)',
    xrTypeId: 53, quTypeId: 1, kind: 'dyn', mode: 'INSERT',
    vals: { main: 38, p1: 44, p2: 7500, p3: 100, damp: 20, lc: 50, width: 100 },
    tip: 'XR18/X32 Insert: Boğuk salonlarda PA hoparlörlerine faz kaydırmadan belirgin netlik ve sıkı bas kazandırır.'
  },
  {
    id: 'FXF-DYN-COMB', source: 'factory', cat: 'Dynamics', icon: '📊', color: '#1ec8ff',
    name: 'Master 5-Bant Multiband (Combinator)',
    xrTypeId: 39, quTypeId: 1, kind: 'dyn', mode: 'INSERT',
    vals: { main: 40, p1: 48, p2: 5200, p3: 100, damp: 30, lc: 35, width: 100 },
    tip: 'XR18/X32 Insert: Main LR üzerinde 5 frekans bandını bağımsız dengeler; yüksek seste miksin dağılmasını önler.'
  },
  {
    id: 'FXF-COMBO-VOK', source: 'factory', cat: 'Delay', icon: '🎙️', color: '#38d4ff',
    name: 'Tek Slot Vokal Delay + Chamber (Combo)',
    xrTypeId: 24, quTypeId: 18, kind: 'delay', mode: 'SEND',
    vals: { main: 340, p1: 32, p2: 6000, p3: 78, damp: 44, lc: 200, width: 112 },
    tip: 'XR18/X32 Tek FX slotunda hem Delay hem Chamber Reverb! 4 slotun yetmediği kalabalık sahnelerde kurtarıcıdır.'
  }
];

/* ---- 2) KULLANICI FX KÜTÜPHANESİ (LOCALSTORAGE + UNDO) ---- */
let userFxPresets = [];
function loadUserFx() {
  try {
    const raw = localStorage.getItem(USER_FX_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) { userFxPresets = arr; return; }
    }
  } catch (_) {}
  userFxPresets = [];
}
function saveUserFx() {
  try { localStorage.setItem(USER_FX_KEY, JSON.stringify(userFxPresets)); } catch (_) {}
}
loadUserFx();

const undoStack = [];
function pushUndo(slotIdx, label) {
  const S = NG.S;
  if (!S || !Array.isArray(S.fxRack) || !S.fxRack[slotIdx]) return;
  undoStack.push({ slotIdx, label, snap: deepClone(S.fxRack[slotIdx]) });
  if (undoStack.length > 10) undoStack.shift();
}

function undoLastFx() {
  const item = undoStack.pop();
  const S = NG.S;
  if (!item || !S || !S.fxRack || !S.fxRack[item.slotIdx]) return false;
  S.fxRack[item.slotIdx] = deepClone(item.snap);
  const fx = S.fxRack[item.slotIdx];
  if (NG.MixerBridge) {
    const typeId = S.mixer === 'qu24' ? (fx.quTypeId ?? 0) : (fx.xrTypeId ?? 0);
    NG.MixerBridge.setFxType(item.slotIdx, typeId);
    NG.MixerBridge.setFxInsertMode(item.slotIdx, fx.mode === 'INSERT');
  }
  if (typeof NG.renderFx === 'function') NG.renderFx();
  if (typeof NG.showToast === 'function') NG.showToast(`↩ FX Geri alındı: ${item.label}`);
  return true;
}

/* ---- 2B) MİKSER AİLESİ AYRIMI (QU-24 vs BEHRINGER XR18/X32) & KAYIT KORUMALARI ---- */
function getActiveFxFamily() {
  return (NG.S && NG.S.mixer === 'qu24') ? 'qu24' : 'behringer';
}
function getFamilyLabel(fam) {
  return fam === 'qu24' ? 'QU-24 iLIVE' : 'XR18 / X32';
}
function getPresetFamily(p) {
  if (!p) return 'behringer';
  return p.mixerFamily || 'behringer';
}
function getUserPresetsForActiveMixer() {
  const fam = getActiveFxFamily();
  return userFxPresets.filter(p => getPresetFamily(p) === fam);
}

function buildFxSignature(obj, famOverride) {
  if (!obj) return '';
  const fam = famOverride || obj.mixerFamily || getActiveFxFamily();
  const typeId = fam === 'qu24' ? (obj.quTypeId ?? 1) : (obj.xrTypeId ?? 0);
  const v = obj.vals || obj;
  const gA = (obj.kind === 'geq' && Array.isArray(obj.geqA)) ? obj.geqA.map(x => Math.round((x || 0) * 2)).join(',') : '';
  const gB = (obj.kind === 'geq' && Array.isArray(obj.geqB)) ? obj.geqB.map(x => Math.round((x || 0) * 2)).join(',') : '';
  return [
    fam,
    typeId,
    obj.mode || 'SEND',
    Math.round((Number(v.main) || 0) * 100),
    Math.round((Number(v.p1) || 0) * 10),
    Math.round(Number(v.p2) || 0),
    Math.round(Number(v.p3) || 0),
    Math.round(Number(v.damp) || 0),
    Math.round(Number(v.lc) || 0),
    Math.round(Number(v.width) || 100),
    gA,
    gB
  ].join('|');
}

// İlk açılışta dokunulmamış slotların başlangıç imzalarını hatırla (varsayılanı tekrar kaydetmesin)
const initialSlotSigs = Object.create(null);
function captureInitialSlotSigs() {
  const S = NG.S;
  if (!S || !Array.isArray(S.fxRack)) return;
  const fam = getActiveFxFamily();
  S.fxRack.forEach((fx, i) => {
    const k = `${fam}:${i}`;
    if (!(k in initialSlotSigs)) initialSlotSigs[k] = buildFxSignature(fx, fam);
  });
}

function isFxSlotAtDefault(slotIdx) {
  const S = NG.S;
  const fx = S && S.fxRack && S.fxRack[slotIdx];
  if (!fx) return true;
  captureInitialSlotSigs();
  const fam = getActiveFxFamily();
  const curSig = buildFxSignature(fx, fam);

  // 1) İlk açılış başlangıç durumuyla birebir aynıysa
  if (initialSlotSigs[`${fam}:${slotIdx}`] === curSig) return true;

  // 2) Seçili efekt tipinin fabrika varsayılanıyla birebir aynıysa
  if (typeof NG.getFxDefaultSnapshot === 'function') {
    const def = NG.getFxDefaultSnapshot(slotIdx);
    if (def && def.vals) {
      const defLike = {
        mixerFamily: fam,
        xrTypeId: fam === 'behringer' ? def.typeId : 0,
        quTypeId: fam === 'qu24' ? def.typeId : 1,
        kind: def.kind,
        mode: def.mode,
        vals: def.vals,
        geqA: def.kind === 'geq' ? new Array(31).fill(0) : null,
        geqB: def.kind === 'geq' ? new Array(31).fill(0) : null
      };
      if (buildFxSignature(defLike, fam) === curSig) return true;
    }
  }
  return false;
}

function checkFxSaveAllowed(slotIdx) {
  const S = NG.S;
  const fx = S && S.fxRack && S.fxRack[slotIdx];
  if (!fx) return { ok: false, reason: 'Geçerli FX slotu bulunamadı.' };
  const fam = getActiveFxFamily();
  if (isFxSlotAtDefault(slotIdx)) {
    return { ok: false, reason: 'Bu FX slotu hâlâ varsayılan ayarlarda — kaydetmek için önce en az bir parametreyi değiştirin.' };
  }
  const sig = buildFxSignature(fx, fam);
  const dup = getUserPresetsForActiveMixer().find(p => buildFxSignature(p, fam) === sig);
  if (dup) {
    return { ok: false, reason: `Bu FX ayarının aynısı zaten "${dup.name}" adıyla kayıtlı!` };
  }
  return { ok: true, reason: '' };
}

/* ---- 3) PRESETİ SLOTA UYGULAMA & SLOTTAN KAYDETME ---- */
function applyFxPresetToSlot(preset, slotIdx) {
  const S = NG.S;
  if (!S || !Array.isArray(S.fxRack) || !S.fxRack[slotIdx] || !preset) return false;
  const fam = getActiveFxFamily();
  if (preset.source === 'user' && getPresetFamily(preset) !== fam) {
    if (typeof NG.showToast === 'function') {
      NG.showToast(`⛔ Bu FX preseti ${getFamilyLabel(getPresetFamily(preset))} için kaydedilmiş (Aktif: ${getFamilyLabel(fam)})`);
    }
    return false;
  }
  const fx = S.fxRack[slotIdx];
  pushUndo(slotIdx, `${preset.name} → ${fx.code || ('FX' + (slotIdx + 1))}`);

  const isQu = fam === 'qu24';
  const typeId = isQu ? (preset.quTypeId ?? 1) : (preset.xrTypeId ?? 0);

  if (typeof NG.selectFxTypeForSlot === 'function') {
    NG.selectFxTypeForSlot(slotIdx, typeId, { silentRender: true });
  } else {
    if (isQu) fx.quTypeId = typeId;
    else fx.xrTypeId = typeId;
    if (preset.kind) fx.kind = preset.kind;
  }

  // Mod: Insert-only slotlar (X32 FX 5–8) INSERT kalır
  if (!fx.insertOnly && slotIdx < 4 && preset.mode) {
    fx.mode = preset.mode;
  }
  fx.preset = preset.name;

  if (preset.vals) {
    Object.assign(fx, deepClone(preset.vals));
  }
  if (Array.isArray(preset.geqA) && preset.geqA.length === 31) fx.geqA = preset.geqA.slice();
  if (Array.isArray(preset.geqB) && preset.geqB.length === 31) fx.geqB = preset.geqB.slice();
  if (Array.isArray(preset.ext)) fx.ext = deepClone(preset.ext);
  if (Array.isArray(preset.switches)) fx.switches = deepClone(preset.switches);

  if (NG.MixerBridge) {
    NG.MixerBridge.setFxType(slotIdx, typeId);
    NG.MixerBridge.setFxInsertMode(slotIdx, fx.mode === 'INSERT');
    if (fx.kind === 'geq' && Array.isArray(fx.geqA)) {
      fx.geqA.forEach((db, b) => NG.MixerBridge.setFxParam(slotIdx, 1 + b, (db + 15) / 30));
    } else if (preset.vals) {
      // Ana parametreleri normalize edip gönder
      const v = preset.vals;
      if (typeof v.main === 'number') {
        const norm = fx.kind === 'reverb' ? clamp(v.main / 5, 0, 1)
          : (fx.kind === 'delay' ? clamp(v.main / 1200, 0, 1) : clamp(v.main / 100, 0, 1));
        NG.MixerBridge.setFxParam(slotIdx, 1, norm);
      }
      if (typeof v.p1 === 'number') NG.MixerBridge.setFxParam(slotIdx, 2, clamp(v.p1 / 100, 0, 1));
      if (typeof v.p2 === 'number') NG.MixerBridge.setFxParam(slotIdx, 3, clamp(v.p2 / 16000, 0, 1));
      if (typeof v.p3 === 'number') NG.MixerBridge.setFxParam(slotIdx, 4, clamp(v.p3 / 100, 0, 1));
    }
  }

  if (typeof NG.renderAll === 'function') NG.renderAll();
  if (typeof NG.renderFx === 'function') NG.renderFx();
  if (typeof NG.showToast === 'function') NG.showToast(`✓ "${preset.name}" → ${fx.code || ('FX' + (slotIdx + 1))} uygulandı`);
  return true;
}

function saveSlotAsFxPreset(slotIdx, name, cat, tip) {
  const S = NG.S;
  const fx = S && S.fxRack && S.fxRack[slotIdx];
  if (!fx) return null;
  const chk = checkFxSaveAllowed(slotIdx);
  if (!chk.ok) {
    if (typeof NG.showToast === 'function') NG.showToast(`⚠ ${chk.reason}`);
    return null;
  }
  const fam = getActiveFxFamily();
  const id = 'UFX-' + Date.now().toString(36).toUpperCase().slice(-5);
  const rec = {
    id,
    source: 'user',
    mixerFamily: fam,
    cat: cat || 'Özel',
    icon: fx.kind === 'delay' ? '⏱' : (fx.kind === 'geq' ? '📊' : (fx.kind === 'dyn' ? '⚡' : (fx.kind === 'mod' ? '🌀' : '🌊'))),
    color: fx.color || '#1ec8ff',
    name: String(name || fx.name || 'Özel FX').slice(0, 34),
    engineName: fx.name || 'FX',
    xrTypeId: fx.xrTypeId ?? 0,
    quTypeId: fx.quTypeId ?? 1,
    kind: fx.kind || 'reverb',
    mode: fx.mode || 'SEND',
    vals: {
      main: fx.main, p1: fx.p1, p2: fx.p2, p3: fx.p3,
      damp: fx.damp, lc: fx.lc, width: fx.width
    },
    geqA: Array.isArray(fx.geqA) ? fx.geqA.slice() : null,
    geqB: Array.isArray(fx.geqB) ? fx.geqB.slice() : null,
    ext: Array.isArray(fx.ext) ? deepClone(fx.ext) : null,
    switches: Array.isArray(fx.switches) ? deepClone(fx.switches) : null,
    time: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
    tip: String(tip || `${fx.code} (${fx.name}) · ${getFamilyLabel(fam)} kaydı.`).slice(0, 260)
  };
  userFxPresets.unshift(rec);
  saveUserFx();
  if (typeof NG.showToast === 'function') NG.showToast(`✓ "${rec.name}" (${getFamilyLabel(fam)}) FX kütüphanesine kaydedildi`);
  return rec;
}

function deleteUserFxPreset(id) {
  const i = userFxPresets.findIndex(x => x.id === id);
  if (i >= 0) {
    userFxPresets.splice(i, 1);
    saveUserFx();
    if (typeof NG.showToast === 'function') NG.showToast('🗑 Kullanıcı FX preseti silindi');
    return true;
  }
  return false;
}

function exportFxJson(selectedIds) {
  const fam = getActiveFxFamily();
  const activeList = getUserPresetsForActiveMixer();
  const list = Array.isArray(selectedIds) && selectedIds.length
    ? activeList.filter(p => selectedIds.includes(p.id))
    : activeList.slice();
  const payload = {
    app: 'NextGenMix',
    type: 'fx-library',
    v: 2,
    mixerFamily: fam,
    exportedAt: new Date().toISOString(),
    count: list.length,
    presets: list
  };
  NG.downloadTextFile(`nextgen_fx_${fam}_${list.length}.json`, JSON.stringify(payload, null, 2), 'application/json');
  return list.length;
}

function importFxJson(obj) {
  if (obj && obj.type === 'channel-library') {
    return { ok: false, error: 'Bu dosya Kanal Kütüphanesi dosyasıdır — Kanal Presetlerim sekmesinden yükleyin.' };
  }
  const fam = getActiveFxFamily();
  if (obj && obj.mixerFamily && obj.mixerFamily !== fam) {
    return { ok: false, error: `Mikser uyumsuzluğu: Bu FX dosyası ${getFamilyLabel(obj.mixerFamily)} için (Aktif: ${getFamilyLabel(fam)})` };
  }
  const arr = Array.isArray(obj) ? obj : (obj && Array.isArray(obj.presets) ? obj.presets : null);
  if (!arr || !arr.length) return { ok: false, error: 'Geçersiz FX kütüphane JSON dosyası' };
  const existingSigs = new Set(getUserPresetsForActiveMixer().map(p => buildFxSignature(p, fam)));
  let added = 0, skippedDup = 0, skippedMismatch = 0;
  arr.slice(0, 150).forEach(item => {
    if (!item || typeof item !== 'object' || !item.name || !item.vals || typeof item.vals !== 'object') return;
    const itemFam = item.mixerFamily || (obj && obj.mixerFamily) || fam;
    if (itemFam !== fam) { skippedMismatch++; return; }
    const copy = deepClone(item);
    copy.source = 'user';
    copy.mixerFamily = fam;
    copy.name = String(copy.name).trim().slice(0, 34);
    copy.cat = String(copy.cat || 'Özel').trim().slice(0, 24);
    copy.tip = String(copy.tip || '').slice(0, 260);
    copy.kind = ['reverb', 'delay', 'mod', 'dyn', 'geq'].includes(copy.kind) ? copy.kind : 'reverb';
    copy.mode = copy.mode === 'INSERT' ? 'INSERT' : 'SEND';
    copy.vals = {
      main: clamp(Number(copy.vals.main) || 0, 0, 5000),
      p1: clamp(Number(copy.vals.p1) || 0, 0, 200),
      p2: clamp(Number(copy.vals.p2) || 4000, 200, 20000),
      p3: clamp(Number(copy.vals.p3) || 75, 0, 100),
      damp: clamp(Number(copy.vals.damp) || 35, 0, 100),
      lc: clamp(Number(copy.vals.lc) || 120, 20, 800),
      width: clamp(Number(copy.vals.width) || 100, 0, 200)
    };
    if (Array.isArray(copy.geqA)) copy.geqA = copy.geqA.slice(0, 31).map(v => clamp(Number(v) || 0, -15, 15));
    if (Array.isArray(copy.geqB)) copy.geqB = copy.geqB.slice(0, 31).map(v => clamp(Number(v) || 0, -15, 15));
    const sig = buildFxSignature(copy, fam);
    if (existingSigs.has(sig)) { skippedDup++; return; }
    existingSigs.add(sig);
    copy.id = 'UFX-' + Date.now().toString(36).toUpperCase().slice(-4) + '-' + (added + 1);
    userFxPresets.unshift(copy);
    added++;
  });
  if (added > 0) saveUserFx();
  if (!added && skippedMismatch > 0) {
    return { ok: false, count: 0, error: `Dosyadaki FX kayıtları aktif mikser (${getFamilyLabel(fam)}) ile uyumsuz` };
  }
  if (!added && skippedDup > 0) {
    return { ok: false, count: 0, skippedDup, error: `Dosyadaki ${skippedDup} FX preseti zaten kayıtlı` };
  }
  return { ok: added > 0, count: added, skippedDup, error: added ? '' : 'Geçerli FX preseti bulunamadı' };
}

/* ---- 4) YÜZER FX KÜTÜPHANESİ MODALI (DOKUNMATİK · SIFIR <select>) ---- */
const ui = {
  open: false,
  slotIdx: 0,
  source: 'all',     // 'all' | 'factory' | 'user'
  cat: 'ALL',
  search: '',
  selId: 'FXF-VOK-HALL',
  saveFormOpen: false,
  saveCat: 'Özel'
};

function getAllFxPresets() {
  const isQu = getActiveFxFamily() === 'qu24';
  const fac = isQu ? FACTORY_FX.filter(p => p.cat !== 'Dynamics') : FACTORY_FX;
  return getUserPresetsForActiveMixer().concat(fac);
}

function getFilteredFxPresets() {
  const q = ui.search.trim().toLowerCase();
  return getAllFxPresets().filter(p => {
    if (ui.source === 'factory' && p.source !== 'factory') return false;
    if (ui.source === 'user' && p.source !== 'user') return false;
    if (ui.cat !== 'ALL' && p.cat !== ui.cat) return false;
    if (q && !`${p.name} ${p.cat} ${p.tip || ''} ${p.engineName || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

function ensureHost() {
  let host = document.getElementById('fxlModalBackdrop');
  if (!host) {
    host = document.createElement('div');
    host.id = 'fxlModalBackdrop';
    host.className = 'fxl-backdrop hidden';
    document.body.appendChild(host);
  }
  return host;
}

function fmtMainParam(p) {
  if (!p || !p.vals) return '—';
  const v = p.vals;
  if (p.kind === 'reverb') return `Decay ${Number(v.main || 0).toFixed(2)}s · Pre ${Math.round(v.p1 || 0)}ms`;
  if (p.kind === 'delay') return `Time ${Math.round(v.main || 0)}ms · FB ${Math.round(v.p1 || 0)}%`;
  if (p.kind === 'mod') return `Depth ${Math.round(v.main || 0)}% · Rate ${Math.round(v.p1 || 0)}%`;
  if (p.kind === 'geq') return '31-Bant Grafik EQ';
  return `Drive ${Math.round(v.main || 0)}% · Mix ${Math.round(v.p3 || 100)}%`;
}

function renderModal() {
  const host = ensureHost();
  if (!ui.open) {
    host.classList.add('hidden');
    host.innerHTML = '';
    return;
  }
  host.classList.remove('hidden');

  const S = NG.S;
  const maxFx = (S && Array.isArray(S.fxRack)) ? S.fxRack.length : 4;
  ui.slotIdx = clamp(ui.slotIdx, 0, maxFx - 1);
  const slot = S.fxRack[ui.slotIdx] || S.fxRack[0];

  const allList = getAllFxPresets();
  const filtered = getFilteredFxPresets();
  let sel = filtered.find(p => p.id === ui.selId) || filtered[0] || allList[0];
  if (sel) ui.selId = sel.id;

  const userCnt = allList.filter(p => p.source === 'user').length;
  const facCnt = allList.filter(p => p.source === 'factory').length;
  const famLbl = getFamilyLabel(getActiveFxFamily());
  const isQu = getActiveFxFamily() === 'qu24';
  const visibleCats = isQu ? FX_CATS.filter(c => c.id !== 'Dynamics') : FX_CATS;
  const visibleSaveCats = isQu ? FX_SAVE_CATS.filter(c => c.id !== 'Dynamics') : FX_SAVE_CATS;

  host.innerHTML = `
    <div class="fxl-modal">
      <div class="fxl-head">
        <div class="fxl-hleft">
          <b class="fxl-brand">🎛 FX LIBRARY</b>
          <span class="fxl-fam-pill">${famLbl}</span>
          <div class="fxl-slotsw">
            <button type="button" class="fxl-sw-arr" id="fxlPrevSlot" title="Önceki FX Slotu">◀</button>
            <span class="fxl-sw-cur" style="--fc:${slot.color || '#1ec8ff'}">
              <em>${slot.code || ('FX' + (ui.slotIdx + 1))}</em>
              <b>${esc(slot.name || 'FX')}</b>
              <small>${slot.mode || 'SEND'}</small>
            </span>
            <button type="button" class="fxl-sw-arr" id="fxlNextSlot" title="Sonraki FX Slotu">▶</button>
          </div>
        </div>
        <div class="fxl-hright">
          <button type="button" class="cl-btn cyan" id="fxlImpBtn">📥 JSON YÜKLE</button>
          <button type="button" class="cl-btn amber" id="fxlExpBtn" ${!userCnt ? 'disabled' : ''}>📤 USER JSON (${userCnt})</button>
          <input type="file" id="fxlImpFile" accept=".json,application/json" style="display:none">
          ${undoStack.length ? '<button type="button" class="cl-btn amber" id="fxlUndoBtn">↩ GERİ AL</button>' : ''}
          <button type="button" class="cl-btn" id="fxlCloseBtn">✕ KAPAT</button>
        </div>
      </div>

      <div class="fxl-body">
        <!-- SOL: KAYNAK, ARAMA, KATEGORİ & PRESET LİSTESİ -->
        <div class="fxl-left">
          <div class="cl-src-row">
            <button type="button" class="${ui.source === 'all' ? 'on' : ''}" data-fxlsrc="all">⭐ TÜMÜ (${allList.length})</button>
            <button type="button" class="${ui.source === 'factory' ? 'on' : ''}" data-fxlsrc="factory">🏭 FABRİKA (${facCnt})</button>
            <button type="button" class="${ui.source === 'user' ? 'on' : ''}" data-fxlsrc="user">💾 BENİM FX (${userCnt})</button>
          </div>
          <div class="cl-search-row">
            <input type="text" id="fxlSearchIn" value="${esc(ui.search)}" placeholder="🔍 Hall, Plate, Delay, Snare, Bağlama ara...">
            ${ui.search ? '<button type="button" id="fxlSearchClr">✕</button>' : ''}
          </div>
          <div class="cl-cat-row">
            ${visibleCats.map(c => `<button type="button" class="${ui.cat === c.id ? 'on' : ''}" data-fxlcat="${esc(c.id)}">${c.lbl}</button>`).join('')}
          </div>
          <div class="cl-list">
            ${filtered.length ? filtered.map(p => `
              <button type="button" class="cl-item ${sel && sel.id === p.id ? 'on' : ''}" data-fxlid="${esc(p.id)}" style="--ic:${p.color || '#1ec8ff'}">
                <span class="cl-ico">${p.icon || '🎛'}</span>
                <div class="cl-itxt">
                  <b>${esc(p.name)}</b>
                  <small>${esc(p.cat)} · ${p.mode || 'SEND'}${p.time ? ' · ' + esc(p.time) : ''}</small>
                </div>
                <em class="cl-tag ${p.source === 'user' ? 'usr' : 'fac'}">${p.source === 'user' ? 'USER' : 'PRO'}</em>
              </button>`).join('') : '<div class="cl-empty">Bu filtrede FX preseti bulunamadı.</div>'}
          </div>
        </div>

        <!-- SAĞ: DETAY / KAYDET FORMU & UYGULA -->
        <div class="fxl-right">
          ${ui.saveFormOpen ? (() => {
            const chk = checkFxSaveAllowed(ui.slotIdx);
            return `
            <div class="cl-save-box">
              <div class="cl-sb-title">💾 ${slot.code} (${esc(slot.name)}) SLOTUNU ${famLbl} KÜTÜPHANESİNE KAYDET</div>
              <div class="cl-sb-sub">Efekt tipi, SEND/INSERT modu ve tüm ince parametreler (GEQ dahil) saklanır.</div>
              ${!chk.ok ? `<div class="cl-warn-bar"><span>⚠ ${esc(chk.reason)}</span></div>` : ''}
              <label>FX PRESET ADI:<input type="text" id="fxlSaveName" maxlength="34" value="${esc(slot.name)} Ayarım" ${!chk.ok ? 'disabled' : ''}></label>
              <div class="cl-sb-lbl">KATEGORİ SEÇ:</div>
              <div class="cl-save-cats">
                ${visibleSaveCats.map(c => `
                  <button type="button" class="${ui.saveCat === c.id ? 'on' : ''}" data-fxlsavecat="${esc(c.id)}">${c.lbl}</button>
                `).join('')}
              </div>
              <label>💡 SAHA KULLANIM NOTU (İSTEĞE BAĞLI):
                <textarea id="fxlSaveTip" rows="3" placeholder="Örn: Büyük düğün salonu solist hall · 2.4s · tizler yumuşak" ${!chk.ok ? 'disabled' : ''}></textarea>
              </label>
              <div class="cl-sb-acts">
                <button type="button" class="cl-btn green" id="fxlSaveConfirm" ${!chk.ok ? 'disabled' : ''}>✓ FX KÜTÜPHANESİNE KAYDET</button>
                <button type="button" class="cl-btn" id="fxlSaveCancel">✕ İPTAL</button>
              </div>
            </div>`;
          })() : (sel ? `
            <div class="cl-prev-head" style="--ic:${sel.color || '#1ec8ff'}">
              <span class="cl-prev-ico">${sel.icon || '🎛'}</span>
              <div class="cl-prev-t">
                <b>${esc(sel.name)}</b>
                <span>${esc(sel.cat)} · ${sel.mode || 'SEND'} · ${sel.source === 'user' ? 'Kullanıcı FX Kaydı' : 'NextGen Pro Saha FX'}</span>
              </div>
              <span class="fxl-mode-pill ${sel.mode === 'INSERT' ? 'ins' : 'snd'}">${sel.mode || 'SEND'}</span>
            </div>

            <div class="fxl-params-grid">
              <div class="cl-stat"><span>ANA PARAMETRE</span><b>${esc(fmtMainParam(sel))}</b></div>
              <div class="cl-stat"><span>LOW CUT / Hİ CUT</span><b>${sel.vals ? `${Math.round(sel.vals.lc || 0)} Hz / ${sel.vals.p2 ? (sel.vals.p2 >= 1000 ? (sel.vals.p2 / 1000).toFixed(1) + 'k' : sel.vals.p2) : '—'}` : '—'}</b></div>
              <div class="cl-stat"><span>DAMP / GENİŞLİK</span><b>${sel.vals ? `${Math.round(sel.vals.damp || 0)}% · W ${Math.round(sel.vals.width || 100)}%` : '—'}</b></div>
              <div class="cl-stat"><span>HEDEF SLOT</span><b>${slot.code} (${slot.insertOnly ? 'INS ONLY' : (slot.mode || 'SEND')})</b></div>
            </div>

            <div class="cl-tip-card">
              <b>💡 SAHA KULLANIM TAVSİYESİ</b>
              <p>${esc(sel.tip || 'Bu FX preseti için not eklenmemiş.')}</p>
            </div>

            <div class="cl-act-row">
              <button type="button" class="cl-btn green cl-apply-big" id="fxlApplyBtn">▶ ${slot.code} SLOTUNA UYGULA</button>
              <button type="button" class="cl-btn cyan" id="fxlOpenSave">+ ${slot.code} KAYDET</button>
              ${sel.source === 'user' ? '<button type="button" class="cl-btn red" id="fxlDelBtn" title="Bu kullanıcı FX presetini sil">🗑</button>' : ''}
            </div>
          ` : '<div class="cl-empty">Bir FX preseti seçin.</div>')}
        </div>
      </div>
    </div>`;

  // Olay bağlamaları
  host.onclick = e => { if (e.target === host) closeModal(); };
  host.querySelector('#fxlCloseBtn').onclick = closeModal;

  const stepSlot = dir => {
    ui.slotIdx = (ui.slotIdx + maxFx + dir) % maxFx;
    if (S) S.fxSel = ui.slotIdx;
    if (typeof NG.renderFx === 'function') NG.renderFx();
    renderModal();
  };
  host.querySelector('#fxlPrevSlot').onclick = () => stepSlot(-1);
  host.querySelector('#fxlNextSlot').onclick = () => stepSlot(1);

  const undoBtn = host.querySelector('#fxlUndoBtn');
  if (undoBtn) undoBtn.onclick = () => { undoLastFx(); renderModal(); };

  const expBtn = host.querySelector('#fxlExpBtn');
  if (expBtn) expBtn.onclick = () => {
    const n = exportFxJson();
    if (typeof NG.showToast === 'function') NG.showToast(n ? `📤 ${n} FX preseti JSON olarak indirildi` : '⚠ Önce bir FX preseti kaydedin');
  };
  const impBtn = host.querySelector('#fxlImpBtn'), impFile = host.querySelector('#fxlImpFile');
  if (impBtn && impFile) {
    impBtn.onclick = () => impFile.click();
    impFile.onchange = e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const res = importFxJson(JSON.parse(String(rd.result || '{}')));
          if (typeof NG.showToast === 'function') NG.showToast(res.ok ? `✓ ${res.count} FX preseti içe aktarıldı` : `✕ ${res.error}`);
          renderModal();
        } catch (_) {
          if (typeof NG.showToast === 'function') NG.showToast('✕ Geçersiz JSON dosyası');
        }
      };
      rd.readAsText(f);
    };
  }

  host.querySelectorAll('[data-fxlsrc]').forEach(b => b.onclick = () => { ui.source = b.dataset.fxlsrc; renderModal(); });
  host.querySelectorAll('[data-fxlcat]').forEach(b => b.onclick = () => { ui.cat = b.dataset.fxlcat; renderModal(); });
  host.querySelectorAll('[data-fxlid]').forEach(b => b.onclick = () => { ui.selId = b.dataset.fxlid; ui.saveFormOpen = false; renderModal(); });

  const searchIn = host.querySelector('#fxlSearchIn');
  if (searchIn) {
    searchIn.oninput = () => {
      ui.search = searchIn.value;
      const pos = searchIn.selectionStart;
      renderModal();
      const next = document.getElementById('fxlSearchIn');
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch (_) {} }
    };
  }
  const searchClr = host.querySelector('#fxlSearchClr');
  if (searchClr) searchClr.onclick = () => { ui.search = ''; renderModal(); };

  const openSave = host.querySelector('#fxlOpenSave');
  if (openSave) openSave.onclick = () => { ui.saveFormOpen = true; renderModal(); };
  const saveCancel = host.querySelector('#fxlSaveCancel');
  if (saveCancel) saveCancel.onclick = () => { ui.saveFormOpen = false; renderModal(); };
  host.querySelectorAll('[data-fxlsavecat]').forEach(b => b.onclick = () => {
    const nmVal = host.querySelector('#fxlSaveName')?.value;
    const tipVal = host.querySelector('#fxlSaveTip')?.value;
    ui.saveCat = b.dataset.fxlsavecat;
    renderModal();
    if (nmVal != null && host.querySelector('#fxlSaveName')) host.querySelector('#fxlSaveName').value = nmVal;
    if (tipVal != null && host.querySelector('#fxlSaveTip')) host.querySelector('#fxlSaveTip').value = tipVal;
  });
  const saveConfirm = host.querySelector('#fxlSaveConfirm');
  if (saveConfirm) saveConfirm.onclick = () => {
    const nm = (host.querySelector('#fxlSaveName')?.value || '').trim() || (slot.name + ' Ayarım');
    const tip = (host.querySelector('#fxlSaveTip')?.value || '').trim();
    const rec = saveSlotAsFxPreset(ui.slotIdx, nm, ui.saveCat, tip);
    if (!rec) { renderModal(); return; }
    ui.saveFormOpen = false;
    ui.source = 'all';
    ui.cat = 'ALL';
    ui.selId = rec.id;
    renderModal();
  };

  const applyBtn = host.querySelector('#fxlApplyBtn');
  if (applyBtn) applyBtn.onclick = () => {
    const preset = getAllFxPresets().find(p => p.id === ui.selId);
    if (preset) applyFxPresetToSlot(preset, ui.slotIdx);
    renderModal();
  };

  const delBtn = host.querySelector('#fxlDelBtn');
  if (delBtn) delBtn.onclick = () => {
    deleteUserFxPreset(ui.selId);
    ui.selId = '';
    renderModal();
  };
}

function openModal(opts = {}) {
  const S = NG.S;
  captureInitialSlotSigs();
  ui.open = true;
  ui.saveFormOpen = !!opts.openSave;
  ui.slotIdx = typeof opts.slotIdx === 'number' ? opts.slotIdx : (S ? (S.fxSel || 0) : 0);
  renderModal();
}

function closeModal() {
  ui.open = false;
  ui.saveFormOpen = false;
  renderModal();
}

  if (NG.S && Array.isArray(NG.S.fxRack)) captureInitialSlotSigs();
  setTimeout(captureInitialSlotSigs, 150);

NG.FxLibrary = {
  open: openModal,
  close: closeModal,
  getFactoryPresets: () => FACTORY_FX,
  getUserPresets: () => userFxPresets,
  getUserPresetsForActiveMixer,
  getActiveFxFamily,
  getFamilyLabel,
  fmtMainParam,
  checkFxSaveAllowed,
  saveSlotAsFxPreset,
  deleteUserFxPreset,
  applyFxPresetToSlot,
  exportFxJson,
  importFxJson,
  undoLastFx,
  hasUndo: () => undoStack.length > 0,
  replaceUserPresets(arr) {
    if (Array.isArray(arr)) { userFxPresets = deepClone(arr); saveUserFx(); }
  }
};
})();
