/* =========================================================
   NEXTGEN MIX · modules/channel-library.js
   Pro Channel Library (Fabrika 38+ Kanal + 24 Gate/Comp/PEQ Blok Şablonu),
   Benim Kayıtlarım, Saha Tavsiyeleri, Seçmeli JSON Export/Import,
   Kanal Taşı / Yer Değiştir (Swap/Move) & Dolu Kanal Koruması + Undo
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};
const USER_LIB_KEY = 'ngmix_ch_library_user_v1';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const deepClone = o => JSON.parse(JSON.stringify(o));
const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function mkBands(arr) {
  const names = ['1·LF', '2·LM', '3·HM', '4·HF'];
  return arr.map((b, i) => ({
    n: names[i] || ('B' + (i + 1)),
    on: true,
    f: b[0],
    g: b[1],
    q: b[2],
    shape: b[3] || (i === 0 ? 'lshelf' : (i === 3 ? 'hshelf' : 'bell'))
  }));
}

function mkChPreset(o) {
  return {
    id: o.id,
    kind: 'channel',
    source: 'factory',
    cat: o.cat,
    name: o.name,
    short: o.short || o.name.slice(0, 10).toUpperCase(),
    icon: o.icon || '🎛',
    color: o.color || '#1ec8ff',
    phantomWarn: !!o.phantomWarn,
    tip: o.tip || '',
    fxRec: o.fxRec || null, // [fx1Db, fx2Db, fx3Db, fx4Db] (-100 = kapali)
    data: {
      lc: o.lc !== false,
      lcFreq: o.lcFreq || 100,
      phase: !!o.phase,
      eq: { on: true, bands: mkBands(o.eq) },
      gate: Object.assign({ on: false, mode: 'GATE', thr: -46, range: 24, att: 4, hold: 110, rel: 280 }, o.gate || {}),
      comp: Object.assign({ on: false, thr: -18, ratio: 3.0, makeup: 1.5, att: 12, rel: 140, knee: 'SOFT', mode: 'COMP' }, o.comp || {})
    }
  };
}

/* ==================== 1) FABRİKA TAM KANAL PRESETLERİ (38 GERÇEK SAHNE PRESETİ) ==================== */
const FACTORY_CHANNELS = [
  // ---- VOKAL & KONUŞMA (8) ----
  mkChPreset({
    id: 'F-VOK-M', cat: 'Vokal & Konuşma', name: 'Solist Erkek (SM58)', short: 'SOLİST E', icon: '🎤', color: '#1ec8ff',
    lc: true, lcFreq: 100,
    eq: [[120, -1.5, 1.2, 'lshelf'], [290, -2.8, 1.8, 'bell'], [3400, 2.8, 1.3, 'bell'], [10000, 2.2, 0.9, 'hshelf']],
    gate: { on: false, thr: -48, range: 14, att: 5, hold: 120, rel: 320 },
    comp: { on: true, thr: -18, ratio: 3.2, makeup: 2.0, att: 10, rel: 120 },
    fxRec: [-11, -100, -18, -100],
    tip: 'SM58/Beta58 için: Yakın söylemede 250–320 Hz çamuru temizler, 3.4 kHz anlaşılırlık verir. Monitör öterse 2.5–3.2 kHz arasını -2 dB kırp.'
  }),
  mkChPreset({
    id: 'F-VOK-F', cat: 'Vokal & Konuşma', name: 'Solist Kadın (Beta58A)', short: 'SOLİST K', icon: '🎤', color: '#38bdf8',
    lc: true, lcFreq: 125,
    eq: [[160, -1.5, 1.2, 'lshelf'], [360, -2.2, 1.8, 'bell'], [4200, 2.4, 1.4, 'bell'], [11000, 2.8, 0.9, 'hshelf']],
    gate: { on: false, thr: -48, range: 14, att: 5, hold: 120, rel: 300 },
    comp: { on: true, thr: -19, ratio: 3.5, makeup: 2.0, att: 8, rel: 110 },
    fxRec: [-10, -100, -17, -100],
    tip: 'Tiz parlaklığı için 11 kHz raf + orta-tiz nefes netliği. S/Ş ıslığı fazlaysa 6.5–7.5 kHz civarını hafifçe düş.'
  }),
  mkChPreset({
    id: 'F-VOK-KORO', cat: 'Vokal & Konuşma', name: 'Koro Mikrofonu (AKG Condenser)', short: 'KORO MİK', icon: '🎶', color: '#a865ff',
    phantomWarn: true, lc: true, lcFreq: 135,
    eq: [[150, -2.0, 1.2, 'lshelf'], [380, -3.0, 1.9, 'bell'], [2600, -1.6, 2.0, 'bell'], [9500, 2.2, 0.9, 'hshelf']],
    gate: { on: false, thr: -52, range: 12, att: 8, hold: 180, rel: 400 },
    comp: { on: true, thr: -16, ratio: 2.4, makeup: 1.0, att: 18, rel: 180 },
    fxRec: [-14, -100, -100, -100],
    tip: '⚠ +48V Phantom gerekir! 3:1 Kuralı: Mikrofonlar arası mesafe, koronun mikrofona uzaklığının en az 3 katı olmalı. Çoklu koroda 350–400 Hz çamurunu temizle, tek DCA altında topla.'
  }),
  mkChPreset({
    id: 'F-VOK-KURSU', cat: 'Vokal & Konuşma', name: 'Kürsü / Konuşmacı (Ötme Korumalı)', short: 'KÜRSÜ', icon: '🎙️', color: '#2ee673',
    phantomWarn: true, lc: true, lcFreq: 130,
    eq: [[140, -2.5, 1.2, 'lshelf'], [260, -4.0, 2.1, 'bell'], [2800, 2.4, 1.5, 'bell'], [6800, -2.0, 1.3, 'hshelf']],
    gate: { on: true, thr: -44, range: 18, att: 4, hold: 200, rel: 350 },
    comp: { on: true, thr: -20, ratio: 4.5, makeup: 2.5, att: 6, rel: 100 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Gooseneck kürsü mikrofonunda +48V gerekebilir. Konuşmacı eğilip uzaklaşsa bile 4.5:1 Comp sesi sabitler, Gate boşta uğultuyu keser. FX kapalı tut!'
  }),
  mkChPreset({
    id: 'F-VOK-TELSIZ', cat: 'Vokal & Konuşma', name: 'Telsiz El Mikrofonu', short: 'TELSİZ', icon: '🎙️', color: '#26a3ff',
    lc: true, lcFreq: 115,
    eq: [[130, -2.0, 1.2, 'lshelf'], [240, -3.2, 2.0, 'bell'], [3500, 2.4, 1.4, 'bell'], [9000, 1.6, 0.9, 'hshelf']],
    gate: { on: true, thr: -46, range: 16, att: 5, hold: 160, rel: 320 },
    comp: { on: true, thr: -19, ratio: 3.8, makeup: 2.0, att: 8, rel: 120 },
    fxRec: [-16, -100, -100, -100],
    tip: 'Salonda dolaşan telsiz hoparlör önüne geçebilir: 240 Hz kesimi göğüs rezonansını alır, 6–8 kHz aşırısına çıkmadan netlik verir.'
  }),
  mkChPreset({
    id: 'F-VOK-HEADSET', cat: 'Vokal & Konuşma', name: 'Headset / Yaka Mikrofonu', short: 'HEADSET', icon: '🎧', color: '#0ea5e9',
    lc: true, lcFreq: 150,
    eq: [[210, -3.5, 1.8, 'bell'], [700, -2.4, 2.2, 'bell'], [3400, 2.2, 1.5, 'bell'], [8000, -2.2, 1.2, 'hshelf']],
    gate: { on: true, thr: -42, range: 16, att: 4, hold: 180, rel: 300 },
    comp: { on: true, thr: -20, ratio: 4.2, makeup: 2.5, att: 6, rel: 110 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Yaka/headset mikrofonlar çok kolay öter! 150 Hz HPF + 700 Hz kutu kesimi + 8 kHz yumuşatma kritik. Ötme olursa dar Q (5+) ile sadece o frekansı kes.'
  }),
  mkChPreset({
    id: 'F-VOK-ANONS', cat: 'Vokal & Konuşma', name: 'Anons / MC / DJ Mikrofon', short: 'ANONS', icon: '📢', color: '#ff9f1c',
    lc: true, lcFreq: 110,
    eq: [[140, 1.5, 1.3, 'lshelf'], [420, -3.0, 2.0, 'bell'], [3200, 3.0, 1.3, 'bell'], [9500, 2.0, 0.9, 'hshelf']],
    gate: { on: true, thr: -42, range: 22, att: 3, hold: 140, rel: 260 },
    comp: { on: true, thr: -20, ratio: 5.0, makeup: 3.0, att: 5, rel: 90 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Gürültülü kalabalık üzerinde güçlü anons: 5:1 sıkı kompresör + 3.2 kHz varlık vurgusu. Gate müzik/ortam gürültüsünün mikrofona sızmasını engeller.'
  }),
  mkChPreset({
    id: 'F-VOK-GERI', cat: 'Vokal & Konuşma', name: 'Geri Vokal / Back Vocal', short: 'BACK VOK', icon: '🎤', color: '#818cf8',
    lc: true, lcFreq: 140,
    eq: [[180, -2.5, 1.3, 'lshelf'], [420, -2.5, 1.8, 'bell'], [2800, 1.5, 1.5, 'bell'], [10000, 1.8, 0.9, 'hshelf']],
    gate: { on: true, thr: -45, range: 18, att: 6, hold: 130, rel: 320 },
    comp: { on: true, thr: -19, ratio: 3.8, makeup: 1.5, att: 8, rel: 120 },
    fxRec: [-9, -100, -100, -100],
    tip: 'Solistin önüne geçmemesi için 140 Hz yüksek HPF ve biraz daha fazla Reverb ile mikste bir adım geride oturur.'
  }),

  // ---- AKUSTİK BATERİ (10) ----
  mkChPreset({
    id: 'F-DRM-KICK-AC', cat: 'Akustik Bateri', name: 'Kick In (Atak + Gate + Punch)', short: 'KICK IN', icon: '🥁', color: '#ff3b47',
    lc: true, lcFreq: 34,
    eq: [[60, 4.5, 1.4, 'bell'], [310, -6.0, 2.2, 'bell'], [3400, 3.8, 1.5, 'bell'], [6500, 1.5, 1.1, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -32, range: 36, att: 1, hold: 135, rel: 240 },
    comp: { on: true, thr: -14, ratio: 4.0, makeup: 2.5, att: 12, rel: 85 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Beta91A / Beta52A / D112: Mikrofonu ön deri deliğine veya tokmak karşısına tut. 310 Hz kutu sesini kes, 60 Hz vurgu + 3.4 kHz tokmak tıkı + 1 ms hızlı Gate ile anında temiz kick! FX kapalı.'
  }),
  mkChPreset({
    id: 'F-DRM-KICK-OUT', cat: 'Akustik Bateri', name: 'Kick Out (Derin Alt Gövde · Sub)', short: 'KICK OUT', icon: '🥁', color: '#dc2626',
    lc: true, lcFreq: 32,
    eq: [[55, 4.8, 1.3, 'bell'], [260, -5.0, 2.2, 'bell'], [2800, -1.8, 1.6, 'bell'], [5500, -3.0, 1.1, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -31, range: 38, att: 1, hold: 145, rel: 240 },
    comp: { on: true, thr: -14, ratio: 4.2, makeup: 2.5, att: 12, rel: 80 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Çift kick kurulumunda ön derinin 10–15 cm dışına konur (Beta52/Subkick). Alt 55 Hz gövdeyi taşır; Kick In ile birlikte açarken baslar zayıflarsa birinde Ø Faz Ters dene!'
  }),
  mkChPreset({
    id: 'F-DRM-KICK-POP', cat: 'Akustik Bateri', name: 'Kick Pop / Rock (Tek Mik Derin Sub)', short: 'KICK SUB', icon: '🥁', color: '#ef4444',
    lc: true, lcFreq: 30,
    eq: [[54, 5.5, 1.3, 'bell'], [280, -6.5, 2.3, 'bell'], [4200, 4.0, 1.5, 'bell'], [8000, 1.5, 1.1, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -30, range: 40, att: 1, hold: 115, rel: 200 },
    comp: { on: true, thr: -13, ratio: 4.5, makeup: 3.0, att: 10, rel: 75 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Subwoofer güçlü salonlarda tek mikrofonla göğüste hissedilen 54 Hz derin vuruş + 4.2 kHz tokmak tıkı.'
  }),
  mkChPreset({
    id: 'F-DRM-SNARE', cat: 'Akustik Bateri', name: 'Snare Top / Trampet Üst (Gate+Snap)', short: 'SNARE', icon: '🥁', color: '#ff7043',
    lc: true, lcFreq: 110,
    eq: [[200, 2.8, 1.6, 'bell'], [680, -3.8, 2.4, 'bell'], [4800, 3.2, 1.4, 'bell'], [9500, 2.0, 1.0, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -34, range: 26, att: 1, hold: 95, rel: 190 },
    comp: { on: true, thr: -15, ratio: 4.0, makeup: 2.5, att: 10, rel: 80 },
    fxRec: [-100, -15, -100, -100],
    tip: 'SM57’yi kasnağın 3 cm üstünden merkeze doğru 45° açı ile tut (Hi-Hat’e sırtını dönsün!). 680 Hz teneke çınlamasını kes; Plate Reverb çok yakışır.'
  }),
  mkChPreset({
    id: 'F-DRM-SNAREB', cat: 'Akustik Bateri', name: 'Snare Bottom / Alt Tel (Ø Faz Ters)', short: 'SNARE B', icon: '🥁', color: '#fb923c',
    lc: true, lcFreq: 185, phase: true,
    eq: [[420, -4.0, 2.0, 'bell'], [1800, -1.5, 1.8, 'bell'], [6500, 3.6, 1.4, 'bell'], [11000, 2.6, 0.9, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -36, range: 24, att: 1, hold: 80, rel: 180 },
    comp: { on: false, thr: -16, ratio: 3.0, makeup: 1.0, att: 8, rel: 90 },
    fxRec: [-100, -100, -100, -100],
    tip: '✓ Ø Polarite (Faz Ters) otomatik açılır! Alt tel hışırtısını (6.5–11 kHz) ekler, 185 Hz HPF kick sızıntısını keser. Snare Top’un 6–10 dB altında tut.'
  }),
  mkChPreset({
    id: 'F-DRM-HH', cat: 'Akustik Bateri', name: 'Hi-Hat (Condenser)', short: 'HI-HAT', icon: '🥁', color: '#fbbf24',
    phantomWarn: true, lc: true, lcFreq: 320,
    eq: [[550, -3.4, 1.6, 'bell'], [2400, -1.8, 1.8, 'bell'], [7200, 1.5, 1.4, 'bell'], [11500, 2.4, 0.9, 'hshelf']],
    gate: { on: false, thr: -50, range: 12, att: 5, hold: 100, rel: 240 },
    comp: { on: false, thr: -16, ratio: 2.5, makeup: 0, att: 10, rel: 100 },
    fxRec: [-100, -100, -100, -100],
    tip: '⚠ +48V Phantom gerekir! 320 Hz HPF trampet/kick sızıntısını keser. Mikrofonu dış kenara (zilin kapanma havasına değil) tut. Küçük salonda faderi çok açma.'
  }),
  mkChPreset({
    id: 'F-DRM-TOM1', cat: 'Akustik Bateri', name: 'Rack Tom (Zil Kesici Gate + Gövde)', short: 'RACK TOM', icon: '🥁', color: '#f97316',
    lc: true, lcFreq: 80,
    eq: [[125, 3.5, 1.5, 'bell'], [480, -5.0, 2.3, 'bell'], [4200, 2.8, 1.5, 'bell'], [8500, 0.8, 1.0, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -35, range: 34, att: 1, hold: 155, rel: 310 },
    comp: { on: true, thr: -16, ratio: 3.2, makeup: 1.5, att: 12, rel: 110 },
    fxRec: [-100, -18, -100, -100],
    tip: 'Fazla zilli bateride Gate hayat kurtarır! 480 Hz karton sesini temizle; Release’i ~310 ms bırak ki tom uzaması yapay kesilmesin.'
  }),
  mkChPreset({
    id: 'F-DRM-FTOM', cat: 'Akustik Bateri', name: 'Floor Tom (Gate + Derin Alt)', short: 'FLR TOM', icon: '🥁', color: '#ea580c',
    lc: true, lcFreq: 55,
    eq: [[82, 4.0, 1.4, 'bell'], [360, -5.5, 2.3, 'bell'], [3600, 2.5, 1.5, 'bell'], [7500, 0.8, 1.0, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -34, range: 36, att: 1, hold: 185, rel: 370 },
    comp: { on: true, thr: -15, ratio: 3.5, makeup: 1.5, att: 12, rel: 120 },
    fxRec: [-100, -18, -100, -100],
    tip: 'Floor Tom kick gibi uğuldayabilir; 360 Hz temizliği ve 370 ms yumuşak Gate kapanışı çok temiz alt gövde verir.'
  }),
  mkChPreset({
    id: 'F-DRM-RIDE', cat: 'Akustik Bateri', name: 'Ride / Crash Zil (Condenser)', short: 'RIDE ZİL', icon: '🥁', color: '#facc15',
    phantomWarn: true, lc: true, lcFreq: 420,
    eq: [[700, -2.6, 1.7, 'bell'], [2800, -1.5, 1.9, 'bell'], [6400, 1.8, 1.4, 'bell'], [12000, 2.2, 0.9, 'hshelf']],
    gate: { on: false, thr: -55, range: 10, att: 8, hold: 140, rel: 280 },
    comp: { on: false, thr: -16, ratio: 2.0, makeup: 0, att: 14, rel: 120 },
    fxRec: [-100, -100, -100, -100],
    tip: '⚠ +48V gerekir! Ride zilinde 420 Hz HPF Floor Tom uğultusunu tamamen keser; zil göbeğine (bell) yakın 15 cm açı ile yerleştir.'
  }),
  mkChPreset({
    id: 'F-DRM-OH', cat: 'Akustik Bateri', name: 'Overhead (Davul Ziller · L/R)', short: 'OVERHEAD', icon: '🥁', color: '#eab308',
    phantomWarn: true, lc: true, lcFreq: 350,
    eq: [[500, -2.5, 1.5, 'bell'], [2900, -1.8, 1.9, 'bell'], [6800, 1.2, 1.4, 'bell'], [11500, 2.4, 0.9, 'hshelf']],
    gate: { on: false, thr: -55, range: 10, att: 10, hold: 150, rel: 300 },
    comp: { on: true, thr: -14, ratio: 2.2, makeup: 0.5, att: 18, rel: 150 },
    fxRec: [-100, -100, -100, -100],
    tip: '⚠ +48V Phantom gerekir! İki Overhead’in trampete mesafesi eşit olmalı (kablo ile ölç). 350 Hz HPF alt çamuru temizler; L65 / R65 panla.'
  }),

  // ---- PERKÜSYON & VURMALILAR (4) ----
  mkChPreset({
    id: 'F-TR-DARBUKA', cat: 'Perküsyon & Vurmalılar', name: 'Darbuka / Bendir / Erbane', short: 'DARBUKA', icon: '🪘', color: '#ff6b74',
    lc: true, lcFreq: 75,
    eq: [[110, 3.5, 1.5, 'bell'], [420, -4.0, 2.2, 'bell'], [3800, 3.2, 1.5, 'bell'], [8500, 2.0, 1.0, 'hshelf']],
    gate: { on: true, thr: -38, range: 22, att: 1.5, hold: 80, rel: 200 },
    comp: { on: true, thr: -16, ratio: 3.5, makeup: 2.0, att: 6, rel: 90 },
    fxRec: [-18, -100, -100, -100],
    tip: 'Düm (110 Hz) ve Tek (3.8 kHz) ayrımı için 420 Hz çamurunu temizle. Hızlı Gate sahnedeki diğer enstrümanların sızmasını keser.'
  }),
  mkChPreset({
    id: 'F-DRM-CAJON', cat: 'Perküsyon & Vurmalılar', name: 'Cajon (Akustik Perküsyon)', short: 'CAJON', icon: '🪘', color: '#f43f5e',
    lc: true, lcFreq: 52,
    eq: [[92, 4.0, 1.5, 'bell'], [380, -4.5, 2.2, 'bell'], [3400, 3.0, 1.4, 'bell'], [8500, 1.8, 1.0, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -40, range: 22, att: 2, hold: 110, rel: 220 },
    comp: { on: true, thr: -16, ratio: 3.5, makeup: 2.0, att: 10, rel: 95 },
    fxRec: [-100, -20, -100, -100],
    tip: 'Arka deliğe 10 cm dışarıdan mikrofon koy; 92 Hz bas vuruşu verir, 380 Hz kutu uğultusunu temizler, 3.4 kHz el şaplağını çıkarır.'
  }),
  mkChPreset({
    id: 'F-PRC-DEF', cat: 'Perküsyon & Vurmalılar', name: 'Def / Tef / Riq (Zilli Perküsyon)', short: 'DEF / TEF', icon: '🪘', color: '#fb7185',
    phantomWarn: true, lc: true, lcFreq: 140,
    eq: [[280, -2.5, 1.6, 'bell'], [1200, -1.6, 1.8, 'bell'], [4500, 2.4, 1.4, 'bell'], [10000, 2.4, 0.9, 'hshelf']],
    gate: { on: false, thr: -48, range: 14, att: 4, hold: 120, rel: 260 },
    comp: { on: true, thr: -17, ratio: 3.0, makeup: 1.5, att: 8, rel: 100 },
    fxRec: [-16, -100, -100, -100],
    tip: 'Zil şıkırtıları (4.5–10 kHz) çok çabuk parlar; 3:1 hızlı Comp kulak tırmalamasını önler. Condenser mikrofon kullanıyorsan +48V aç.'
  }),
  mkChPreset({
    id: 'F-DRM-EDRUM', cat: 'Perküsyon & Vurmalılar', name: 'Elektronik Davul (Line / DI)', short: 'E-DAVUL', icon: '🥁', color: '#ec4899',
    lc: true, lcFreq: 35,
    eq: [[65, 2.0, 1.2, 'lshelf'], [340, -2.5, 1.8, 'bell'], [3800, 1.8, 1.4, 'bell'], [10000, 1.5, 0.9, 'hshelf']],
    gate: { on: false, thr: -56, range: 12, att: 5, hold: 120, rel: 250 },
    comp: { on: true, thr: -15, ratio: 2.6, makeup: 1.0, att: 14, rel: 110 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Elektronik davul kendi içinde zaten işlenmiş gelir; aşırı EQ/Gate yerine 340 Hz hafif temizlik + 2.6:1 koruyucu Comp yeterlidir. Stereo L/R bağla.'
  }),

  // ---- TELLİLER & YAYLILAR (17) ----
  mkChPreset({
    id: 'F-TR-BAG-LINE', cat: 'Telliler & Yaylılar', name: 'Bağlama / Saz (Manyetik / Jack)', short: 'BAĞLAMA', icon: '🪕', color: '#f5b82e',
    lc: true, lcFreq: 105,
    eq: [[200, -1.8, 1.4, 'bell'], [850, -3.2, 2.2, 'bell'], [3100, 2.4, 1.4, 'bell'], [8800, 2.0, 1.0, 'hshelf']],
    gate: { on: false, thr: -52, range: 16, att: 4, hold: 120, rel: 300 },
    comp: { on: true, thr: -17, ratio: 2.8, makeup: 1.5, att: 12, rel: 130 },
    fxRec: [-13, -100, -20, -100],
    tip: 'Manyetik/piezo sazın tipik "nazal/teneke" sertliği 750–1000 Hz arasındadır; burayı -3 dB kesince ses doğal akustik tona döner. Tezene parlaklığı 3.1 kHz!'
  }),
  mkChPreset({
    id: 'F-TR-BAG-MIC', cat: 'Telliler & Yaylılar', name: 'Bağlama / Saz (Mikrofon)', short: 'SAZ MİK', icon: '🪕', color: '#ff9f1c',
    phantomWarn: true, lc: true, lcFreq: 115,
    eq: [[190, -2.5, 1.6, 'bell'], [520, -2.2, 2.0, 'bell'], [3400, 2.5, 1.4, 'bell'], [10000, 2.4, 0.9, 'hshelf']],
    gate: { on: false, thr: -54, range: 14, att: 5, hold: 140, rel: 340 },
    comp: { on: true, thr: -16, ratio: 2.5, makeup: 1.2, att: 14, rel: 140 },
    fxRec: [-12, -100, -100, -100],
    tip: 'Mikrofonu tekne deliğine değil, sap-tekne birleşimine 15–20 cm açı ile tut. 190 Hz tekne uğultusunu temizler. Condenser ise +48V aç.'
  }),
  mkChPreset({
    id: 'F-TR-KAN-MIC', cat: 'Telliler & Yaylılar', name: 'Kanun (Mikrofon / Condenser)', short: 'KANUN', icon: '🎼', color: '#fbbf24',
    phantomWarn: true, lc: true, lcFreq: 125,
    eq: [[220, -2.2, 1.5, 'bell'], [680, -1.8, 1.8, 'bell'], [3800, 2.0, 1.4, 'bell'], [10500, 2.8, 0.9, 'hshelf']],
    gate: { on: false, thr: -56, range: 12, att: 6, hold: 160, rel: 360 },
    comp: { on: true, thr: -17, ratio: 2.4, makeup: 1.0, att: 10, rel: 120 },
    fxRec: [-13, -100, -100, -100],
    tip: '⚠ Condenser ise +48V aç! Mikrofonu orta-tiz tellerin 25–30 cm üzerine yerleştir; 10.5 kHz tel ışıltısı verir, hızlı pikleri 2.4:1 yumuşak Comp tutar.'
  }),
  mkChPreset({
    id: 'F-TR-KAN-LINE', cat: 'Telliler & Yaylılar', name: 'Kanun (Line / Manyetik)', short: 'KANUN LN', icon: '🎼', color: '#f59e0b',
    lc: true, lcFreq: 110,
    eq: [[200, -2.0, 1.4, 'bell'], [960, -3.5, 2.3, 'bell'], [3300, 1.8, 1.5, 'bell'], [9500, 2.2, 1.0, 'hshelf']],
    gate: { on: false, thr: -55, range: 12, att: 5, hold: 150, rel: 320 },
    comp: { on: true, thr: -18, ratio: 2.6, makeup: 1.2, att: 8, rel: 110 },
    fxRec: [-13, -100, -100, -100],
    tip: 'Line kanunda piezo sertliği 900 Hz – 1.2 kHz bandında toplanır; -3.5 dB kesim ve hafif Hall Reverb sesi çok yumuşatır.'
  }),
  mkChPreset({
    id: 'F-TR-UD-LINE', cat: 'Telliler & Yaylılar', name: 'Ud (Line / Manyetik)', short: 'UD LINE', icon: '🎸', color: '#fb923c',
    lc: true, lcFreq: 95,
    eq: [[180, -1.8, 1.4, 'bell'], [620, -2.8, 2.0, 'bell'], [2900, 2.2, 1.4, 'bell'], [8500, 2.0, 1.0, 'hshelf']],
    gate: { on: false, thr: -54, range: 14, att: 5, hold: 140, rel: 320 },
    comp: { on: true, thr: -17, ratio: 2.5, makeup: 1.2, att: 14, rel: 140 },
    fxRec: [-13, -100, -100, -100],
    tip: 'Ud sıcak alt-orta ister ama 600 Hz kutu sesini temizlemezsen koroda kaybolur. 2.9 kHz mızrap dokunuşunu belirginleştirir.'
  }),
  mkChPreset({
    id: 'F-TR-UD-MIC', cat: 'Telliler & Yaylılar', name: 'Ud (Mikrofon)', short: 'UD MİK', icon: '🎸', color: '#f97316',
    phantomWarn: true, lc: true, lcFreq: 100,
    eq: [[210, -2.6, 1.6, 'bell'], [500, -2.0, 1.9, 'bell'], [3200, 2.3, 1.4, 'bell'], [9500, 2.2, 0.9, 'hshelf']],
    gate: { on: false, thr: -55, range: 12, att: 6, hold: 150, rel: 340 },
    comp: { on: true, thr: -16, ratio: 2.3, makeup: 1.0, att: 16, rel: 150 },
    fxRec: [-12, -100, -100, -100],
    tip: 'Mikrofonu büyük kafesin tam karşısına değil, sap-gövde birleşimine 20 cm mesafeye koy; 200 Hz uğultusunu ve ötme riskini yarıya düşürür.'
  }),
  mkChPreset({
    id: 'F-STR-DOMBRA', cat: 'Telliler & Yaylılar', name: 'Dombra (Kazak / Orta Asya)', short: 'DOMBRA', icon: '🪕', color: '#f59e0b',
    lc: true, lcFreq: 120,
    eq: [[240, -2.6, 1.7, 'bell'], [920, -1.8, 1.9, 'bell'], [2800, 3.0, 1.4, 'bell'], [9200, 2.0, 0.9, 'hshelf']],
    gate: { on: false, thr: -54, range: 12, att: 5, hold: 140, rel: 300 },
    comp: { on: true, thr: -17, ratio: 2.6, makeup: 1.4, att: 10, rel: 120 },
    fxRec: [-13, -100, -100, -100],
    tip: 'Dombra parmak/tırnak ritmiyle çalınır: 240 Hz ahşap gövde patlamasını yumuşat, 2.8 kHz parlak atak ver. Mikrofonu sap-gövde birleşimine 15–20 cm açıyla tut.'
  }),
  mkChPreset({
    id: 'F-STR-BALALAYKA', cat: 'Telliler & Yaylılar', name: 'Balalayka (Üçgen Telli)', short: 'BALALAYKA', icon: '🪕', color: '#eab308',
    lc: true, lcFreq: 160,
    eq: [[360, -2.6, 1.8, 'bell'], [1400, -1.5, 1.9, 'bell'], [4500, 2.6, 1.4, 'bell'], [10000, 2.2, 0.9, 'hshelf']],
    gate: { on: false, thr: -54, range: 12, att: 6, hold: 140, rel: 320 },
    comp: { on: true, thr: -18, ratio: 2.8, makeup: 1.5, att: 10, rel: 120 },
    fxRec: [-12, -100, -100, -100],
    tip: 'Balalaykanın üçgen gövdesi 350–400 Hz civarında kutu sesi yapabilir; burayı temizleyip 4.5 kHz tremolo netliği ver. Hızlı tremolo yükselmelerini 2.8:1 Comp dengeler.'
  }),
  mkChPreset({
    id: 'F-STR-SITAR', cat: 'Telliler & Yaylılar', name: 'Sitar (Hint Telli Çalgısı)', short: 'SİTAR', icon: '🪕', color: '#d97706',
    phantomWarn: true, lc: true, lcFreq: 130,
    eq: [[280, -2.2, 1.6, 'bell'], [760, -2.6, 2.0, 'bell'], [3500, 2.2, 1.5, 'bell'], [9500, 2.0, 0.9, 'hshelf']],
    gate: { on: false, thr: -58, range: 10, att: 8, hold: 180, rel: 400 },
    comp: { on: true, thr: -17, ratio: 2.3, makeup: 1.0, att: 16, rel: 160 },
    fxRec: [-10, -100, -100, -100],
    tip: '⚠ Sitarın alt sempatik (taraf) telleri zengin harmonik üretir! Mikrofonu köprü (jawari) ile sap arası 25 cm mesafeye tut; 760 Hz burun sesini kes, sıcak Hall Reverb çok yakışır.'
  }),
  mkChPreset({
    id: 'F-STR-KONTRABAS', cat: 'Telliler & Yaylılar', name: 'Kontrabas (Akustik / Piezo · Feedback Korumalı)', short: 'KONTRABAS', icon: '🎻', color: '#7c3aed',
    lc: true, lcFreq: 40,
    eq: [[120, -5.5, 4.0, 'bell'], [280, -3.0, 2.0, 'bell'], [1100, 2.6, 1.4, 'bell'], [4500, 1.2, 1.0, 'hshelf']],
    gate: { on: false, thr: -56, range: 10, att: 10, hold: 180, rel: 380 },
    comp: { on: true, thr: -16, ratio: 3.2, makeup: 1.8, att: 14, rel: 130 },
    fxRec: [-100, -100, -100, -100],
    tip: '⚠ SAHNE FEEDBACK UYARISI: Kontrabasın dev gövdesi 100–145 Hz’de (wolf-note) anında uğuldar/öter! 120 Hz dar-Q (-5.5 dB) notch ile başlıyor; ötme olursa RTA’da yükselen alt tepeyi bulup dar Q ile kes veya Preamp’tan Ø Faz Ters dene! Monitör gönderimini kısık ve FX’i kapalı tut.'
  }),
  mkChPreset({
    id: 'F-TR-KEMAN', cat: 'Telliler & Yaylılar', name: 'Keman / Kemençe', short: 'KEMAN', icon: '🎻', color: '#c97aff',
    lc: true, lcFreq: 170,
    eq: [[320, 1.4, 1.3, 'bell'], [950, -1.8, 1.8, 'bell'], [2800, -2.4, 2.2, 'bell'], [9500, 2.4, 0.9, 'hshelf']],
    gate: { on: false, thr: -54, range: 12, att: 8, hold: 160, rel: 350 },
    comp: { on: true, thr: -18, ratio: 2.6, makeup: 1.2, att: 14, rel: 140 },
    fxRec: [-11, -100, -100, -100],
    tip: 'Keman/kemençede kulak tırmalayan cızırtı 2.5–3.2 kHz civarındadır; burayı hafif kesip 9.5 kHz ipeksi hava vermek çok şık sonuç verir.'
  }),
  mkChPreset({
    id: 'F-INS-CELLO', cat: 'Telliler & Yaylılar', name: 'Çello (Yaylı)', short: 'ÇELLO', icon: '🎻', color: '#8b5cf6',
    lc: true, lcFreq: 58,
    eq: [[110, 2.0, 1.4, 'bell'], [320, -3.2, 1.9, 'bell'], [2600, 2.0, 1.4, 'bell'], [8500, 1.4, 0.9, 'hshelf']],
    gate: { on: false, thr: -56, range: 10, att: 10, hold: 180, rel: 380 },
    comp: { on: true, thr: -17, ratio: 3.0, makeup: 1.2, att: 16, rel: 150 },
    fxRec: [-13, -100, -100, -100],
    tip: 'Çello gövde rezonansı 280–350 Hz arası çabuk öter; burayı -3.2 dB temizleyip 110 Hz sıcaklık ve 2.6 kHz yay netliği ver.'
  }),
  mkChPreset({
    id: 'F-INS-AGTR-LN', cat: 'Telliler & Yaylılar', name: 'Akustik Gitar (Piezo / Line)', short: 'AK.GİTAR', icon: '🎸', color: '#2ee673',
    lc: true, lcFreq: 95,
    eq: [[180, -2.0, 1.5, 'bell'], [900, -3.0, 2.1, 'bell'], [3500, 2.2, 1.4, 'bell'], [10000, 2.6, 0.9, 'hshelf']],
    gate: { on: false, thr: -54, range: 14, att: 6, hold: 140, rel: 320 },
    comp: { on: true, thr: -17, ratio: 3.0, makeup: 1.5, att: 12, rel: 130 },
    fxRec: [-14, -100, -100, -100],
    tip: 'Piezo akustik gitar 850–1000 Hz arası plastik/sert çalar; -3 dB kesip 10 kHz tel parlaklığı ekle. Sahne monitörü öterse 180–220 Hz gövde rezonansını düş.'
  }),
  mkChPreset({
    id: 'F-INS-AGTR-MC', cat: 'Telliler & Yaylılar', name: 'Akustik Gitar (Mikrofon)', short: 'AKG MİK', icon: '🎸', color: '#10b981',
    phantomWarn: true, lc: true, lcFreq: 100,
    eq: [[210, -2.8, 1.6, 'bell'], [620, -1.6, 1.8, 'bell'], [4000, 2.0, 1.4, 'bell'], [11000, 2.4, 0.9, 'hshelf']],
    gate: { on: false, thr: -56, range: 12, att: 8, hold: 160, rel: 360 },
    comp: { on: true, thr: -16, ratio: 2.6, makeup: 1.0, att: 16, rel: 150 },
    fxRec: [-13, -100, -100, -100],
    tip: '⚠ Condenser ise +48V aç! Mikrofonu ses deliğine değil, 12. perde hizasına 20 cm mesafeden tut; 210 Hz uğultusunu önler.'
  }),
  mkChPreset({
    id: 'F-INS-EGTR-AMP', cat: 'Telliler & Yaylılar', name: 'Elektro Gitar (Amfi SM57)', short: 'EL.GİTAR', icon: '🎸', color: '#ff6b74',
    lc: true, lcFreq: 85,
    eq: [[240, -2.2, 1.6, 'bell'], [800, 1.2, 1.4, 'bell'], [2600, 2.4, 1.4, 'bell'], [6500, -2.5, 1.2, 'hshelf']],
    gate: { on: true, thr: -46, range: 20, att: 4, hold: 160, rel: 320 },
    comp: { on: true, thr: -16, ratio: 3.0, makeup: 1.0, att: 12, rel: 120 },
    fxRec: [-18, -100, -100, -100],
    tip: 'SM57’yi hoparlör merkezinin 2–3 cm dış kenarına koy (daha sıcak ton!). 6.5 kHz üstü distortion cızırtısını yumuşatır, Gate amfi dip sesini susturur.'
  }),
  mkChPreset({
    id: 'F-INS-EGTR-DI', cat: 'Telliler & Yaylılar', name: 'Elektro Gitar (Prosesör / DI)', short: 'GTR DI', icon: '🎸', color: '#f43f5e',
    lc: true, lcFreq: 85,
    eq: [[280, -2.0, 1.6, 'bell'], [1200, 1.0, 1.5, 'bell'], [3200, 2.0, 1.4, 'bell'], [7500, -2.0, 1.2, 'hshelf']],
    gate: { on: false, thr: -50, range: 16, att: 5, hold: 150, rel: 300 },
    comp: { on: true, thr: -17, ratio: 2.8, makeup: 1.0, att: 12, rel: 120 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Prosesörden gelen gitarda kabin simülasyonu (IR) açık olmalı! Tizler dijital/keskin gelirse 6–8 kHz’i hafif yumuşat.'
  }),
  mkChPreset({
    id: 'F-INS-BASS', cat: 'Telliler & Yaylılar', name: 'Bas Gitar (DI / Aktif)', short: 'BAS DI', icon: '🎸', color: '#6366f1',
    lc: true, lcFreq: 38,
    eq: [[95, 3.2, 1.4, 'bell'], [260, -2.6, 1.8, 'bell'], [850, 2.0, 1.4, 'bell'], [3000, 1.5, 1.1, 'hshelf']],
    gate: { on: false, thr: -52, range: 16, att: 4, hold: 140, rel: 280 },
    comp: { on: true, thr: -16, ratio: 4.2, makeup: 2.5, att: 10, rel: 95 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Kick 60 Hz’de otururken Bas 95 Hz’de parlar — ikisi birbirini boğmaz! 850 Hz parmak/pena tanımını verir, 4.2:1 Comp tüm notaları dengeler. FX kapalı!'
  }),

  // ---- ÜFLEMELİLER (3) ----
  mkChPreset({
    id: 'F-TR-NEY', cat: 'Üflemeliler', name: 'Ney / Kaval / Duduk', short: 'NEY', icon: '🎋', color: '#2ee673',
    phantomWarn: true, lc: true, lcFreq: 180,
    eq: [[260, -2.0, 1.5, 'bell'], [1300, 1.6, 1.5, 'bell'], [3800, -1.4, 2.0, 'bell'], [7500, 2.2, 1.0, 'hshelf']],
    gate: { on: false, thr: -56, range: 10, att: 10, hold: 180, rel: 400 },
    comp: { on: true, thr: -19, ratio: 2.5, makeup: 1.5, att: 14, rel: 150 },
    fxRec: [-9, -100, -100, -100],
    tip: 'Neyde başpareye doğrudan üfleme rüzgarı gelmemesi için mikrofonu 45° açıyla alt deliklere yönelt. Hall Reverb neyi çok güzel taşır.'
  }),
  mkChPreset({
    id: 'F-TR-KLARNET', cat: 'Üflemeliler', name: 'Klarnet / Yan Flüt', short: 'KLARNET', icon: '🎷', color: '#34d399',
    lc: true, lcFreq: 165,
    eq: [[280, -2.2, 1.5, 'bell'], [1700, -2.0, 2.0, 'bell'], [4200, 2.0, 1.4, 'bell'], [10000, 2.2, 0.9, 'hshelf']],
    gate: { on: false, thr: -50, range: 14, att: 6, hold: 150, rel: 320 },
    comp: { on: true, thr: -18, ratio: 3.0, makeup: 1.5, att: 10, rel: 120 },
    fxRec: [-12, -100, -18, -100],
    tip: 'Klarnette yüksek volümde 1.5–2 kHz bağırabilir; -2 dB kontrol + 3:1 kompresör tiz notalarda patlamayı engeller.'
  }),
  mkChPreset({
    id: 'F-INS-BRASS', cat: 'Üflemeliler', name: 'Saksafon / Trompet (Brass)', short: 'SAKSOFON', icon: '🎷', color: '#eab308',
    lc: true, lcFreq: 120,
    eq: [[300, -2.0, 1.5, 'bell'], [2400, -2.0, 2.0, 'bell'], [5500, 2.2, 1.4, 'bell'], [10000, 1.6, 0.9, 'hshelf']],
    gate: { on: false, thr: -48, range: 16, att: 6, hold: 140, rel: 300 },
    comp: { on: true, thr: -16, ratio: 3.8, makeup: 1.5, att: 8, rel: 110 },
    fxRec: [-12, -100, -18, -100],
    tip: 'Üflemeliler çok yüksek dinamik üretir; 3.8:1 Comp sert çıkışları korur, 2.4 kHz kontrolü kulağı yormadan parlak ses verir.'
  }),

  // ---- TUŞLULAR & PLAYBACK (3) ----
  mkChPreset({
    id: 'F-INS-PIANO', cat: 'Tuşlular & Playback', name: 'Piyano / Dijital Klavye / Akordeon', short: 'PİYANO', icon: '🎹', color: '#c97aff',
    lc: true, lcFreq: 65,
    eq: [[120, 1.0, 1.2, 'lshelf'], [340, -2.6, 1.8, 'bell'], [2500, 1.8, 1.4, 'bell'], [10000, 2.2, 0.9, 'hshelf']],
    gate: { on: false, thr: -58, range: 10, att: 10, hold: 200, rel: 400 },
    comp: { on: true, thr: -15, ratio: 2.4, makeup: 1.0, att: 16, rel: 150 },
    fxRec: [-16, -100, -100, -100],
    tip: 'Grup miksinde piyanonun sol eli (250–380 Hz) bas gitar ve vokalle çakışır; 340 Hz temizliği miksi anında açar. Stereo bağlantıda L/R tam panla.'
  }),
  mkChPreset({
    id: 'F-INS-PC', cat: 'Tuşlular & Playback', name: 'PC / Playback / DJ Line', short: 'PC / AUX', icon: '💻', color: '#06b6d4',
    lc: true, lcFreq: 32,
    eq: [[70, 1.4, 1.2, 'lshelf'], [350, -1.5, 1.6, 'bell'], [3200, 0.8, 1.4, 'bell'], [10500, 1.4, 0.9, 'hshelf']],
    gate: { on: false, thr: -60, range: 10, att: 10, hold: 200, rel: 400 },
    comp: { on: true, thr: -12, ratio: 2.2, makeup: 0.5, att: 18, rel: 160 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Hazır müzik/playback zaten masteringlidir; hafif koruyucu Comp ve 32 Hz sub temizliği yeter. FX gönderimlerini kapalı tut.'
  }),
  mkChPreset({
    id: 'F-INS-FLAT', cat: 'Tuşlular & Playback', name: 'Temiz Sıfır Kanal (Flat Reset)', short: 'FLAT CH', icon: '🎚️', color: '#64748b',
    lc: true, lcFreq: 80,
    eq: [[80, 0, 1.2, 'lshelf'], [320, 0, 1.6, 'bell'], [2200, 0, 1.6, 'bell'], [10000, 0, 1.0, 'hshelf']],
    gate: { on: false, thr: -50, range: 20, att: 5, hold: 120, rel: 300 },
    comp: { on: false, thr: -16, ratio: 3.0, makeup: 0, att: 12, rel: 140 },
    fxRec: [-100, -100, -100, -100],
    tip: 'Sıfırdan temiz kurulum başlangıcı: 80 Hz HPF açık, 4 bant EQ düz (0 dB), Gate ve Comp kapalı.'
  }),

  // ---- QU-24 FABRİKA (ROM) KANAL KÜTÜPHANESİ (14) ----
  mkChPreset({
    id: 'QU-ROM-KICK', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Kick Drum (ROM)', short: 'QU KICK', icon: '🥁', color: '#ff3b47',
    lc: true, lcFreq: 35,
    eq: [[60, 4.5, 1.4, 'bell'], [310, -5.5, 2.2, 'bell'], [3200, 3.2, 1.6, 'bell'], [6500, 1.5, 1.1, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -34, range: 36, att: 1, hold: 130, rel: 220 },
    comp: { on: true, thr: -14, ratio: 4.0, makeup: 2.5, att: 12, rel: 85, knee: 'HARD', quType: 'PUNCH' },
    fxRec: [-100, -100, -100, -100],
    tip: 'Allen & Heath Qu-24 ROM Kick şablonu: Punch Bag kompresör + 60 Hz sub gövde + 310 Hz kutu temizliği.'
  }),
  mkChPreset({
    id: 'QU-ROM-SNARE', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Snare Drum (ROM)', short: 'QU SNARE', icon: '🥁', color: '#ff7043',
    lc: true, lcFreq: 110,
    eq: [[200, 2.8, 1.6, 'bell'], [680, -3.5, 2.3, 'bell'], [4800, 3.0, 1.4, 'bell'], [9500, 2.0, 1.0, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -36, range: 26, att: 1, hold: 95, rel: 190 },
    comp: { on: true, thr: -15, ratio: 4.0, makeup: 2.5, att: 10, rel: 80, knee: 'HARD', quType: 'PUNCH' },
    fxRec: [-14, -100, -100, -100],
    tip: 'Qu-24 ROM Snare şablonu: Hızlı Gate + Punch Bag Comp ile net trampet çatlaması.'
  }),
  mkChPreset({
    id: 'QU-ROM-HH', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Hi-Hat / Zil (ROM)', short: 'QU HH', icon: '🥁', color: '#f5b82e',
    phantomWarn: true, lc: true, lcFreq: 260,
    eq: [[300, -2.5, 1.2, 'lshelf'], [1200, -2.0, 1.8, 'bell'], [6000, 1.5, 1.3, 'bell'], [10500, 2.4, 0.9, 'hshelf']],
    gate: { on: false, mode: 'GATE', thr: -50, range: 16, att: 2, hold: 80, rel: 180 },
    comp: { on: true, thr: -16, ratio: 2.5, makeup: 1.0, att: 6, rel: 90, knee: 'SOFT', quType: 'PEAK' },
    fxRec: [-100, -100, -100, -100],
    tip: 'Qu-24 ROM Hi-Hat / Cymbal: 260 Hz HPF trampet/kick sızıntısını temizler, 10.5 kHz parlaklık katar.'
  }),
  mkChPreset({
    id: 'QU-ROM-TOM', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Rack / Floor Tom (ROM)', short: 'QU TOM', icon: '🥁', color: '#f97316',
    lc: true, lcFreq: 65,
    eq: [[110, 3.2, 1.5, 'bell'], [420, -4.5, 2.2, 'bell'], [3500, 2.8, 1.5, 'bell'], [8000, 1.0, 1.0, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -36, range: 32, att: 1, hold: 165, rel: 340 },
    comp: { on: true, thr: -15, ratio: 3.5, makeup: 2.0, att: 12, rel: 110, knee: 'HARD', quType: 'PEAK' },
    fxRec: [-18, -100, -100, -100],
    tip: 'Qu-24 ROM Tom şablonu: 420 Hz karton sesini alır, doğal uzama için 340 ms Gate Release kullanır.'
  }),
  mkChPreset({
    id: 'QU-ROM-OH', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Drum Overheads (ROM)', short: 'QU OH', icon: '🥁', color: '#fbbf24',
    phantomWarn: true, lc: true, lcFreq: 160,
    eq: [[180, -2.0, 1.2, 'lshelf'], [380, -2.8, 1.9, 'bell'], [3200, -1.2, 1.6, 'bell'], [9500, 2.5, 0.9, 'hshelf']],
    gate: { on: false, mode: 'GATE', thr: -55, range: 12, att: 5, hold: 120, rel: 280 },
    comp: { on: true, thr: -16, ratio: 2.4, makeup: 1.5, att: 18, rel: 160, knee: 'SOFT', quType: 'OPTO' },
    fxRec: [-100, -100, -100, -100],
    tip: 'Qu-24 ROM Overhead: +48V condenser için Slow Opto kompresör zilleri yumuşakça dengeler.'
  }),
  mkChPreset({
    id: 'QU-ROM-BASS', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Bass Guitar DI (ROM)', short: 'QU BASS', icon: '🎸', color: '#6366f1',
    lc: true, lcFreq: 38,
    eq: [[85, 3.2, 1.4, 'bell'], [250, -2.6, 1.8, 'bell'], [900, 2.2, 1.4, 'bell'], [3200, 1.2, 1.1, 'hshelf']],
    gate: { on: false, mode: 'GATE', thr: -52, range: 18, att: 4, hold: 150, rel: 320 },
    comp: { on: true, thr: -16, ratio: 4.5, makeup: 2.5, att: 10, rel: 100, knee: 'SOFT', quType: 'RMS' },
    fxRec: [-100, -100, -100, -100],
    tip: 'Qu-24 ROM Bass DI: RMS Manual kompresör tüm telleri eşit seviyede tutar, 900 Hz nota netliği verir.'
  }),
  mkChPreset({
    id: 'QU-ROM-AGTR', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Acoustic Guitar (ROM)', short: 'QU AGTR', icon: '🎸', color: '#2ee673',
    lc: true, lcFreq: 100,
    eq: [[180, -2.0, 1.4, 'bell'], [820, -2.8, 2.1, 'bell'], [3000, 2.0, 1.4, 'bell'], [8500, 2.4, 1.0, 'hshelf']],
    gate: { on: false, mode: 'GATE', thr: -54, range: 14, att: 6, hold: 140, rel: 320 },
    comp: { on: true, thr: -17, ratio: 2.8, makeup: 1.5, att: 14, rel: 140, knee: 'SOFT', quType: 'OPTO' },
    fxRec: [-16, -100, -100, -100],
    tip: 'Qu-24 ROM Acoustic Guitar: Piezo sertliğini (820 Hz) alır, Slow Opto kompresör pena piklerini yumuşatır.'
  }),
  mkChPreset({
    id: 'QU-ROM-EGTR', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Electric Guitar Amp (ROM)', short: 'QU EGTR', icon: '🎸', color: '#ef4444',
    lc: true, lcFreq: 95,
    eq: [[160, 1.5, 1.3, 'bell'], [420, -2.4, 1.9, 'bell'], [3000, 2.2, 1.4, 'bell'], [7800, -2.0, 1.2, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -46, range: 22, att: 3, hold: 150, rel: 280 },
    comp: { on: true, thr: -16, ratio: 3.0, makeup: 1.5, att: 10, rel: 120, knee: 'SOFT', quType: 'PEAK' },
    fxRec: [-18, -100, -20, -100],
    tip: 'Qu-24 ROM Electric Guitar: Amfi dip gürültüsü için Gate + 7.8 kHz sert tiz yumuşatma.'
  }),
  mkChPreset({
    id: 'QU-ROM-VOX', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Lead Vocal (ROM)', short: 'QU VOX', icon: '🎤', color: '#1ec8ff',
    lc: true, lcFreq: 105,
    eq: [[120, -1.8, 1.2, 'lshelf'], [310, -2.6, 1.8, 'bell'], [3300, 2.8, 1.3, 'bell'], [10000, 2.4, 0.9, 'hshelf']],
    gate: { on: false, mode: 'GATE', thr: -48, range: 14, att: 5, hold: 130, rel: 320 },
    comp: { on: true, thr: -18, ratio: 3.4, makeup: 2.0, att: 10, rel: 120, knee: 'SOFT', quType: 'OPTO' },
    fxRec: [-11, -100, -18, -100],
    tip: 'Qu-24 ROM Lead Vocal: Slow Opto kompresör + 3.3 kHz anlaşılırlık + 10 kHz hava.'
  }),
  mkChPreset({
    id: 'QU-ROM-BVX', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Backing Vocal (ROM)', short: 'QU BVX', icon: '🎤', color: '#818cf8',
    lc: true, lcFreq: 130,
    eq: [[150, -2.2, 1.2, 'lshelf'], [340, -2.8, 1.8, 'bell'], [2800, 1.8, 1.4, 'bell'], [9500, 1.8, 0.9, 'hshelf']],
    gate: { on: false, mode: 'GATE', thr: -48, range: 14, att: 6, hold: 140, rel: 320 },
    comp: { on: true, thr: -19, ratio: 3.6, makeup: 2.0, att: 9, rel: 115, knee: 'SOFT', quType: 'RMS' },
    fxRec: [-10, -100, -100, -100],
    tip: 'Qu-24 ROM Backing Vocal: Ana vokali kapatmadan arka armonide temiz yer açar.'
  }),
  mkChPreset({
    id: 'QU-ROM-SPCH', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Speech / Headset (ROM)', short: 'QU SPCH', icon: '🎙️', color: '#38bdf8',
    lc: true, lcFreq: 145,
    eq: [[210, -3.2, 1.8, 'bell'], [680, -2.4, 2.2, 'bell'], [3300, 2.4, 1.5, 'bell'], [7800, -1.8, 1.3, 'hshelf']],
    gate: { on: true, mode: 'GATE', thr: -43, range: 18, att: 4, hold: 180, rel: 320 },
    comp: { on: true, thr: -20, ratio: 4.5, makeup: 2.5, att: 6, rel: 100, knee: 'HARD', quType: 'PEAK' },
    fxRec: [-100, -100, -100, -100],
    tip: 'Qu-24 ROM Speech / Headset: Ötme korumalı 145 Hz HPF + Peak Manual sınırlama + boşta otomatik Gate.'
  }),
  mkChPreset({
    id: 'QU-ROM-KEYS', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Piano / Keys (ROM)', short: 'QU KEYS', icon: '🎹', color: '#c97aff',
    lc: true, lcFreq: 65,
    eq: [[110, 1.2, 1.1, 'lshelf'], [320, -2.4, 1.8, 'bell'], [2500, 1.8, 1.4, 'bell'], [9800, 2.0, 0.9, 'hshelf']],
    gate: { on: false, mode: 'GATE', thr: -58, range: 12, att: 6, hold: 160, rel: 360 },
    comp: { on: true, thr: -15, ratio: 2.4, makeup: 1.0, att: 16, rel: 160, knee: 'SOFT', quType: 'OPTO' },
    fxRec: [-16, -100, -100, -100],
    tip: 'Qu-24 ROM Piano / Keys: Slow Opto kompresör tuşe dinamiğini doğal korur, 320 Hz kutuyu temizler.'
  }),
  mkChPreset({
    id: 'QU-ROM-BRASS', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Brass / Sax (ROM)', short: 'QU BRASS', icon: '🎷', color: '#ff9f1c',
    lc: true, lcFreq: 110,
    eq: [[160, -1.5, 1.3, 'lshelf'], [460, -2.4, 1.9, 'bell'], [2600, 2.2, 1.4, 'bell'], [8200, -1.2, 1.1, 'hshelf']],
    gate: { on: false, mode: 'GATE', thr: -48, range: 14, att: 5, hold: 140, rel: 300 },
    comp: { on: true, thr: -17, ratio: 3.5, makeup: 1.5, att: 10, rel: 120, knee: 'SOFT', quType: 'RMS' },
    fxRec: [-15, -100, -100, -100],
    tip: 'Qu-24 ROM Brass / Sax: RMS kompresör güçlü üflemelerde kulağı yormadan dengeli çıkış sağlar.'
  }),
  mkChPreset({
    id: 'QU-ROM-STR', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Yaylı / Bağlama / Kanun (ROM)', short: 'QU SAZ', icon: '🪕', color: '#f5b82e',
    lc: true, lcFreq: 115,
    eq: [[170, -1.8, 1.4, 'bell'], [520, -2.6, 2.0, 'bell'], [3100, 2.2, 1.4, 'bell'], [9200, 2.4, 1.0, 'hshelf']],
    gate: { on: false, mode: 'GATE', thr: -54, range: 12, att: 6, hold: 150, rel: 340 },
    comp: { on: true, thr: -17, ratio: 2.6, makeup: 1.5, att: 14, rel: 140, knee: 'SOFT', quType: 'OPTO' },
    fxRec: [-14, -100, -100, -100],
    tip: 'Qu-24 ROM Yaylı & Türk Müziği Telli şablonu: Slow Opto + 520 Hz rezonans temizliği + 9.2 kHz ipeksi tiz.'
  })
];

/* ==================== 2) TEK BLOK KURTARICI ŞABLONLAR (GATE / COMP / PEQ) ==================== */
const FACTORY_BLOCKS = [
  // ---- GATE (8) ----
  { id: 'B-GT-KICK', kind: 'gate', source: 'factory', cat: 'Gate Şablonları', name: 'Kick Tight Gate', icon: '🥁', color: '#ff3b47',
    tip: 'Akustik kick için 1 ms süper hızlı açılış + 135 ms tutuş: Bas vuruşu tam geçer, zil/trampet sızıntısı anında kapanır.',
    data: { gate: { on: true, mode: 'GATE', thr: -32, range: 36, att: 1, hold: 135, rel: 240 } } },
  { id: 'B-GT-SNARE', kind: 'gate', source: 'factory', cat: 'Gate Şablonları', name: 'Snare Fast Gate', icon: '🥁', color: '#ff7043',
    tip: 'Trampette Hi-Hat sızıntısını kesmek için 1 ms attack + 95 ms hold. Ghost notalar kesiliyorsa Threshold’u -38 dB’ye indir.',
    data: { gate: { on: true, mode: 'GATE', thr: -34, range: 26, att: 1, hold: 95, rel: 190 } } },
  { id: 'B-GT-TOM', kind: 'gate', source: 'factory', cat: 'Gate Şablonları', name: 'Tom Clean Gate', icon: '🥁', color: '#f97316',
    tip: 'Tom çalınmadığında davul uğultusunu tamamen susturur; 340 ms yumuşak kapanış tom uzamasını doğal bırakır.',
    data: { gate: { on: true, mode: 'GATE', thr: -36, range: 32, att: 1, hold: 165, rel: 340 } } },
  { id: 'B-GT-DARB', kind: 'gate', source: 'factory', cat: 'Gate Şablonları', name: 'Darbuka / Perküsyon Gate', icon: '🪘', color: '#ff6b74',
    tip: 'Hızlı ritim vuruşlarını yakalar (1.5 ms), boşlukta sahne sızıntısını temizler.',
    data: { gate: { on: true, mode: 'GATE', thr: -38, range: 22, att: 1.5, hold: 80, rel: 200 } } },
  { id: 'B-GT-VOK', kind: 'gate', source: 'factory', cat: 'Gate Şablonları', name: 'Vokal Yumuşak Expander', icon: '🎤', color: '#1ec8ff',
    tip: 'Sert kesmek yerine 12 dB yumuşak kısar — şarkıcı nefes alırken yapay kesilme olmaz!',
    data: { gate: { on: true, mode: 'EXP2', thr: -46, range: 12, att: 6, hold: 140, rel: 360 } } },
  { id: 'B-GT-KURSU', kind: 'gate', source: 'factory', cat: 'Gate Şablonları', name: 'Kürsü / Konuşmacı Auto-Gate', icon: '🎙️', color: '#2ee673',
    tip: 'Konuşma durduğunda 200 ms bekleyip ortam uğultusunu ve ötme riskini -18 dB düşürür.',
    data: { gate: { on: true, mode: 'GATE', thr: -44, range: 18, att: 4, hold: 200, rel: 350 } } },
  { id: 'B-GT-AMP', kind: 'gate', source: 'factory', cat: 'Gate Şablonları', name: 'Gitar Amfi Dip Gürültü Gate', icon: '🎸', color: '#f5b82e',
    tip: 'Overdrive/distortion gitar amfisinin çalınmadığı anlardaki "hısss" dip sesini keser.',
    data: { gate: { on: true, mode: 'GATE', thr: -45, range: 24, att: 3, hold: 150, rel: 280 } } },
  { id: 'B-GT-OFF', kind: 'gate', source: 'factory', cat: 'Gate Şablonları', name: 'Gate Kapalı (Bypass)', icon: '⏹️', color: '#64748b',
    tip: 'Gate’i tamamen devre dışı bırakır.',
    data: { gate: { on: false, mode: 'GATE', thr: -50, range: 20, att: 5, hold: 120, rel: 300 } } },

  // ---- COMP (8) ----
  { id: 'B-CP-VOK', kind: 'comp', source: 'factory', cat: 'Comp Şablonları', name: 'Vokal Doğal & Sıcak (3.2:1)', icon: '🎤', color: '#1ec8ff',
    tip: 'Canlı solistler için en güvenli başlangıç: Yumuşak fısıltıyı korur, nakarat bağırışlarını doğal tutar (3–5 dB GR ideal).',
    data: { comp: { on: true, thr: -18, ratio: 3.2, makeup: 2.0, att: 10, rel: 120, knee: 'SOFT', mode: 'COMP' } } },
  { id: 'B-CP-POP', kind: 'comp', source: 'factory', cat: 'Comp Şablonları', name: 'Vokal Pop / Önde (4.5:1)', icon: '🎤', color: '#38bdf8',
    tip: 'Yüksek volümlü orkestra/rock grubunda vokali sabit önde tutar.',
    data: { comp: { on: true, thr: -20, ratio: 4.5, makeup: 3.0, att: 6, rel: 95, knee: 'SOFT', mode: 'COMP' } } },
  { id: 'B-CP-SPEECH', kind: 'comp', source: 'factory', cat: 'Comp Şablonları', name: 'Kürsü / Konuşma Limiter (6:1)', icon: '🎙️', color: '#2ee673',
    tip: 'Mikrofona aniden yaklaşan/bağıran konuşmacıda patlamayı önler, tüm konuşmayı eşit duyurur.',
    data: { comp: { on: true, thr: -20, ratio: 6.0, makeup: 3.0, att: 4, rel: 90, knee: 'HARD', mode: 'COMP' } } },
  { id: 'B-CP-KICK', kind: 'comp', source: 'factory', cat: 'Comp Şablonları', name: 'Kick Punch (12ms Atk · 4:1)', icon: '🥁', color: '#ff3b47',
    tip: '12 ms Attack ilk tokmak vuruşunu kaçırmadan geçirir, hemen ardından gövdeyi sıkılaştırır.',
    data: { comp: { on: true, thr: -14, ratio: 4.0, makeup: 2.5, att: 12, rel: 85, knee: 'HARD', mode: 'COMP' } } },
  { id: 'B-CP-SNARE', kind: 'comp', source: 'factory', cat: 'Comp Şablonları', name: 'Snare Crack (10ms · 4:1)', icon: '🥁', color: '#ff7043',
    tip: 'Trampete sert çatlama ve tutarlı gövde verir.',
    data: { comp: { on: true, thr: -15, ratio: 4.0, makeup: 2.5, att: 10, rel: 80, knee: 'HARD', mode: 'COMP' } } },
  { id: 'B-CP-BASS', kind: 'comp', source: 'factory', cat: 'Comp Şablonları', name: 'Bas DI Sıkı Kontrol (4.5:1)', icon: '🎸', color: '#6366f1',
    tip: 'Bas gitarda telden tele değişen ses farkını eşitler; miksin alt temelini kaya gibi sabitler.',
    data: { comp: { on: true, thr: -16, ratio: 4.5, makeup: 2.5, att: 10, rel: 95, knee: 'SOFT', mode: 'COMP' } } },
  { id: 'B-CP-ACOUSTIC', kind: 'comp', source: 'factory', cat: 'Comp Şablonları', name: 'Bağlama / Akustik Yumuşak (2.5:1)', icon: '🪕', color: '#f5b82e',
    tip: 'Tezene ve pena piklerini doğal tınıyı bozmadan yumuşatır.',
    data: { comp: { on: true, thr: -17, ratio: 2.5, makeup: 1.5, att: 14, rel: 140, knee: 'SOFT', mode: 'COMP' } } },
  { id: 'B-CP-KORO', kind: 'comp', source: 'factory', cat: 'Comp Şablonları', name: 'Piyano / Koro Şeffaf (2.2:1)', icon: '🎹', color: '#c97aff',
    tip: 'Dinamik ifadeyi öldürmeden yalnızca güçlü dorukları nazikçe tutar.',
    data: { comp: { on: true, thr: -15, ratio: 2.2, makeup: 1.0, att: 18, rel: 170, knee: 'SOFT', mode: 'COMP' } } },

  // ---- PEQ (8) ----
  { id: 'B-EQ-VOK', kind: 'peq', source: 'factory', cat: 'PEQ Şablonları', name: 'Vokal Netlik & Hava', icon: '🎤', color: '#1ec8ff',
    tip: '100 Hz HPF + 290 Hz çamur temizliği + 3.4 kHz varlık + 10 kHz hava.',
    data: { lc: true, lcFreq: 100, eq: { on: true, bands: mkBands([[120, -1.5, 1.2, 'lshelf'], [290, -2.8, 1.8, 'bell'], [3400, 2.8, 1.3, 'bell'], [10000, 2.2, 0.9, 'hshelf']]) } } },
  { id: 'B-EQ-KURSU', kind: 'peq', source: 'factory', cat: 'PEQ Şablonları', name: 'Ötme Korumalı Kürsü / Konuşma', icon: '🎙️', color: '#2ee673',
    tip: '130 Hz HPF + 260 Hz rezonans kesimi + 2.8 kHz anlaşılırlık + 6.8 kHz ötme yumuşatma.',
    data: { lc: true, lcFreq: 130, eq: { on: true, bands: mkBands([[140, -2.5, 1.2, 'lshelf'], [260, -4.0, 2.1, 'bell'], [2800, 2.4, 1.5, 'bell'], [6800, -2.0, 1.3, 'hshelf']]) } } },
  { id: 'B-EQ-KICK', kind: 'peq', source: 'factory', cat: 'PEQ Şablonları', name: 'Kick Sub + Tokmak', icon: '🥁', color: '#ff3b47',
    tip: '60 Hz sub gövde + 310 Hz kutu temizliği (-6 dB) + 3.2 kHz net tokmak.',
    data: { lc: true, lcFreq: 34, eq: { on: true, bands: mkBands([[60, 4.5, 1.4, 'bell'], [310, -6.0, 2.2, 'bell'], [3200, 3.5, 1.5, 'bell'], [6500, 1.5, 1.1, 'hshelf']]) } } },
  { id: 'B-EQ-SNARE', kind: 'peq', source: 'factory', cat: 'PEQ Şablonları', name: 'Snare Gövde + Snap', icon: '🥁', color: '#ff7043',
    tip: '200 Hz dolgun gövde + 680 Hz teneke kesimi + 4.8 kHz keskin snap.',
    data: { lc: true, lcFreq: 110, eq: { on: true, bands: mkBands([[200, 2.8, 1.6, 'bell'], [680, -3.8, 2.4, 'bell'], [4800, 3.2, 1.4, 'bell'], [9500, 2.0, 1.0, 'hshelf']]) } } },
  { id: 'B-EQ-PIEZO', kind: 'peq', source: 'factory', cat: 'PEQ Şablonları', name: 'Bağlama / Piezo Sertlik Temizliği', icon: '🪕', color: '#f5b82e',
    tip: 'Piezo manyetikli saz, kanun veya akustik gitardaki 850–950 Hz nazal sertliği anında yumuşatır.',
    data: { lc: true, lcFreq: 105, eq: { on: true, bands: mkBands([[200, -1.8, 1.4, 'bell'], [880, -3.4, 2.2, 'bell'], [3200, 2.2, 1.4, 'bell'], [9000, 2.2, 1.0, 'hshelf']]) } } },
  { id: 'B-EQ-KORO', kind: 'peq', source: 'factory', cat: 'PEQ Şablonları', name: 'Koro Çamur & Ötme Temizliği', icon: '🎶', color: '#a865ff',
    tip: 'Çoklu koro mikrofonlarında biriken 380 Hz çamuru ve 2.6 kHz tiz ötmeyi dengeler.',
    data: { lc: true, lcFreq: 135, eq: { on: true, bands: mkBands([[150, -2.0, 1.2, 'lshelf'], [380, -3.0, 1.9, 'bell'], [2600, -1.6, 2.0, 'bell'], [9500, 2.2, 0.9, 'hshelf']]) } } },
  { id: 'B-EQ-BASS', kind: 'peq', source: 'factory', cat: 'PEQ Şablonları', name: 'Bas Gitar Dolgun & Tanımlı', icon: '🎸', color: '#6366f1',
    tip: '95 Hz temel güç + 260 Hz bulanıklık temizliği + 850 Hz nota seçiciliği.',
    data: { lc: true, lcFreq: 38, eq: { on: true, bands: mkBands([[95, 3.2, 1.4, 'bell'], [260, -2.6, 1.8, 'bell'], [850, 2.0, 1.4, 'bell'], [3000, 1.5, 1.1, 'hshelf']]) } } },
  { id: 'B-EQ-FLAT', kind: 'peq', source: 'factory', cat: 'PEQ Şablonları', name: 'PEQ Düz Sıfırla (0 dB)', icon: '➖', color: '#64748b',
    tip: 'Tüm 4 EQ bandını 0.0 dB düz konuma sıfırlar.',
    data: { lc: true, lcFreq: 80, eq: { on: true, bands: mkBands([[80, 0, 1.2, 'lshelf'], [320, 0, 1.6, 'bell'], [2200, 0, 1.6, 'bell'], [10000, 0, 1.0, 'hshelf']]) } } },

  // ---- QU-24 FABRİKA (ROM) TEK-BLOK ŞABLONLARI (10) ----
  { id: 'B-QU-GT-DRUM', kind: 'gate', source: 'factory', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Drum Hard Gate (ROM)', icon: '🥁', color: '#ff3b47',
    tip: 'Qu-24 ROM davul kapısı: 1 ms hızlı açılış, 36 dB derinlik — Kick/Snare/Tom izolasyonu için.',
    data: { gate: { on: true, mode: 'GATE', thr: -34, range: 36, att: 1, hold: 120, rel: 220 } } },
  { id: 'B-QU-GT-VOX', kind: 'gate', source: 'factory', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Vocal Soft Gate (ROM)', icon: '🎤', color: '#1ec8ff',
    tip: 'Qu-24 ROM vokal kapısı: 14 dB yumuşak düşüş + 320 ms release ile nefes kesmeden sahne gürültüsünü azaltır.',
    data: { gate: { on: true, mode: 'GATE', thr: -46, range: 14, att: 5, hold: 140, rel: 320 } } },
  { id: 'B-QU-GT-SPCH', kind: 'gate', source: 'factory', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Speech / Mic Gate (ROM)', icon: '🎙️', color: '#2ee673',
    tip: 'Qu-24 ROM kürsü/headset kapısı: Konuşma aralarında ötme riskini azaltır.',
    data: { gate: { on: true, mode: 'GATE', thr: -43, range: 18, att: 4, hold: 180, rel: 320 } } },

  { id: 'B-QU-CP-PEAK', kind: 'comp', source: 'factory', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Peak Manual Comp (ROM)', icon: '⚡', color: '#38bdf8',
    tip: 'Qu-24 PEAK MANUAL modu: Ani pik ve konuşma/elektro gitar patlamalarını anında tutar.',
    data: { comp: { on: true, thr: -18, ratio: 4.0, makeup: 2.0, att: 6, rel: 100, knee: 'HARD', mode: 'COMP', quType: 'PEAK' } } },
  { id: 'B-QU-CP-RMS', kind: 'comp', source: 'factory', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · RMS Manual Comp (ROM)', icon: '⚡', color: '#6366f1',
    tip: 'Qu-24 RMS MANUAL modu: Bas gitar, brass ve geri vokallerde doğal ortalama seviye dengeler.',
    data: { comp: { on: true, thr: -17, ratio: 3.5, makeup: 2.0, att: 12, rel: 120, knee: 'SOFT', mode: 'COMP', quType: 'RMS' } } },
  { id: 'B-QU-CP-OPTO', kind: 'comp', source: 'factory', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Slow Opto Comp (ROM)', icon: '⚡', color: '#c97aff',
    tip: 'Qu-24 SLOW OPTO (klasik optik) modu: Solist vokal, piyano, akustik gitar ve bağlamada sıcak tutuş.',
    data: { comp: { on: true, thr: -18, ratio: 3.0, makeup: 2.0, att: 14, rel: 150, knee: 'SOFT', mode: 'COMP', quType: 'OPTO' } } },
  { id: 'B-QU-CP-PUNCH', kind: 'comp', source: 'factory', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Punch Bag Comp (ROM)', icon: '⚡', color: '#ff3b47',
    tip: 'Qu-24 PUNCH BAG modu: Kick, Snare ve perküsyon vuruşlarına tok gövde ve agresif punch kazandırır.',
    data: { comp: { on: true, thr: -14, ratio: 4.5, makeup: 2.5, att: 12, rel: 85, knee: 'HARD', mode: 'COMP', quType: 'PUNCH' } } },

  { id: 'B-QU-EQ-VOX', kind: 'peq', source: 'factory', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Lead Vocal 4-Band PEQ (ROM)', icon: '🎤', color: '#1ec8ff',
    tip: 'Qu-24 4-bant PEQ: 105 Hz HPF + 310 Hz çamur kesimi + 3.3 kHz netlik + 10 kHz raf.',
    data: { lc: true, lcFreq: 105, eq: { on: true, bands: mkBands([[120, -1.8, 1.2, 'lshelf'], [310, -2.6, 1.8, 'bell'], [3300, 2.8, 1.3, 'bell'], [10000, 2.4, 0.9, 'hshelf']]) } } },
  { id: 'B-QU-EQ-DRUM', kind: 'peq', source: 'factory', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Kick / Drum Punch PEQ (ROM)', icon: '🥁', color: '#ff3b47',
    tip: 'Qu-24 4-bant PEQ: 60 Hz sub + 310 Hz kutu kesimi + 3.2 kHz tokmak vurgusu.',
    data: { lc: true, lcFreq: 35, eq: { on: true, bands: mkBands([[60, 4.5, 1.4, 'bell'], [310, -5.5, 2.2, 'bell'], [3200, 3.2, 1.6, 'bell'], [6500, 1.5, 1.1, 'hshelf']]) } } },
  { id: 'B-QU-EQ-INST', kind: 'peq', source: 'factory', cat: 'Qu-24 Fabrika (ROM)', name: 'Qu · Akustik / Saz / Gitar PEQ (ROM)', icon: '🪕', color: '#f5b82e',
    tip: 'Qu-24 4-bant PEQ: 110 Hz HPF + 520 Hz rezonans temizliği + 3.1 kHz atak + 9.2 kHz parlaklık.',
    data: { lc: true, lcFreq: 110, eq: { on: true, bands: mkBands([[170, -1.8, 1.4, 'bell'], [520, -2.6, 2.0, 'bell'], [3100, 2.2, 1.4, 'bell'], [9200, 2.4, 1.0, 'hshelf']]) } } }
];

/* ==================== 3) KULLANICI KÜTÜPHANESİ (LOCALSTORAGE + UNDO) ==================== */
let userPresets = [];
function loadUserPresets() {
  try {
    const raw = localStorage.getItem(USER_LIB_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) { userPresets = arr; return; }
    }
  } catch (_) {}
  userPresets = [];
}
function saveUserPresets() {
  try { localStorage.setItem(USER_LIB_KEY, JSON.stringify(userPresets)); } catch (_) {}
}
loadUserPresets();

let undoStack = []; // { label, channels: [{ idx, snap }] }
function pushUndo(label, indices) {
  const S = NG.S;
  if (!S || !Array.isArray(S.ch)) return;
  const uniq = Array.from(new Set(indices)).filter(i => i >= 0 && i < S.ch.length);
  if (!uniq.length) return;
  undoStack.push({
    label,
    ts: Date.now(),
    channels: uniq.map(idx => ({ idx, snap: deepClone(S.ch[idx]) }))
  });
  if (undoStack.length > 15) undoStack.shift();
}

function undoLast() {
  const item = undoStack.pop();
  if (!item || !NG.S || !Array.isArray(NG.S.ch)) return false;
  item.channels.forEach(({ idx, snap }) => {
    if (!NG.S.ch[idx]) return;
    NG.S.ch[idx] = deepClone(snap);
    if (NG.MixerBridge) {
      NG.MixerBridge.pushFullChannel(idx, NG.S.ch[idx], { pre: true, gate: true, peq: true, comp: true, sends: true, pan: true });
      NG.MixerBridge.setStripFader('ch', idx, NG.S.ch[idx].db);
      NG.MixerBridge.setStripMute('ch', idx, NG.S.ch[idx].mute);
      NG.MixerBridge.setChannelName('ch', idx, NG.S.ch[idx].name);
    }
  });
  if (typeof NG.buildStrips === 'function') NG.buildStrips();
  if (typeof NG.renderAll === 'function') NG.renderAll();
  if (typeof NG.showToast === 'function') NG.showToast(`↩ Geri alındı: ${item.label}`);
  return true;
}

/* ==================== 4) DOLU KANAL ALGILAMA & KANAL UYGULAMA / SWAP ==================== */
function isChannelPopulated(chIdx) {
  const S = NG.S;
  const c = S && S.ch && S.ch[chIdx];
  if (!c) return false;
  const defCode = NG.chCode ? NG.chCode(chIdx) : ('CH' + String(chIdx + 1).padStart(2, '0'));
  const hasCustomName = !!(c.name && c.name.trim() && c.name.trim().toUpperCase() !== defCode.toUpperCase());
  const hasEqMove = !!(c.eq && Array.isArray(c.eq.bands) && c.eq.bands.some(b => Math.abs(b.g || 0) >= 0.4));
  const hasDyn = !!(c.gate && c.gate.on) || !!(c.comp && c.comp.on);
  const hasFader = typeof c.db === 'number' && c.db > -80;
  return hasCustomName || hasEqMove || hasDyn || hasFader;
}

function applyPresetToChannel(preset, chIdx, blocks) {
  const S = NG.S;
  const c = S && S.ch && S.ch[chIdx];
  if (!preset || !c) return false;
  const blk = Object.assign({ pre: true, peq: true, gate: true, comp: true, fx: false, meta: false }, blocks || {});
  const isSingle = preset.kind !== 'channel';
  pushUndo(`${preset.name} → ${NG.chCode(chIdx)}`, [chIdx]);

  if (preset.fullCh) {
    const f = preset.fullCh;
    if (blk.pre) { c.lc = !!f.lc; c.lcFreq = f.lcFreq || 80; c.gain = f.gain ?? c.gain; c.phase = !!f.phase; }
    if (blk.peq && f.eq) c.eq = deepClone(f.eq);
    if (blk.gate && f.gate) c.gate = deepClone(f.gate);
    if (blk.comp && f.comp) c.comp = deepClone(f.comp);
    if (blk.fx && f.sends && Array.isArray(f.sends.fx) && c.sends && Array.isArray(c.sends.fx)) {
      f.sends.fx.forEach((fs, k) => { if (c.sends.fx[k]) Object.assign(c.sends.fx[k], deepClone(fs)); });
    }
    if (blk.meta) {
      if (f.name) c.name = f.name;
      if (f.icon) c.icon = f.icon;
      if (f.color) c.color = f.color;
    }
  } else if (preset.data) {
    const d = preset.data;
    if ((!isSingle || preset.kind === 'peq') && blk.pre && 'lc' in d) {
      c.lc = !!d.lc;
      if (d.lcFreq) c.lcFreq = d.lcFreq;
      if ('phase' in d) c.phase = !!d.phase;
    }
    if ((!isSingle || preset.kind === 'peq') && blk.peq && d.eq) {
      c.eq = deepClone(d.eq);
    }
    if ((!isSingle || preset.kind === 'gate') && blk.gate && d.gate) {
      Object.assign(c.gate, deepClone(d.gate));
    }
    if ((!isSingle || preset.kind === 'comp') && blk.comp && d.comp) {
      Object.assign(c.comp, deepClone(d.comp));
    }
    if (!isSingle && blk.fx && Array.isArray(preset.fxRec) && c.sends && Array.isArray(c.sends.fx)) {
      preset.fxRec.forEach((db, k) => {
        if (!c.sends.fx[k]) return;
        c.sends.fx[k].db = db;
        c.sends.fx[k].on = db > -95;
      });
    }
    if (!isSingle && blk.meta) {
      if (preset.short) c.name = preset.short;
      if (preset.icon) c.icon = preset.icon;
      if (preset.color) c.color = preset.color;
    }
  }

  if (NG.MixerBridge) {
    NG.MixerBridge.pushFullChannel(chIdx, c, {
      pre: blk.pre && (!isSingle || preset.kind === 'peq'),
      peq: blk.peq && (!isSingle || preset.kind === 'peq'),
      gate: blk.gate && (!isSingle || preset.kind === 'gate'),
      comp: blk.comp && (!isSingle || preset.kind === 'comp'),
      sends: blk.fx && !isSingle
    });
    if (blk.meta && !isSingle) NG.MixerBridge.setChannelName('ch', chIdx, c.name);
  }
  if (typeof NG.buildStrips === 'function') NG.buildStrips();
  if (typeof NG.renderAll === 'function') NG.renderAll();
  if (typeof NG.showToast === 'function') NG.showToast(`✓ "${preset.name}" → ${NG.chCode(chIdx)} uygulandı`);
  return true;
}

function swapOrMoveChannel(srcIdx, dstIdx, mode = 'swap', includePhantom = false) {
  const S = NG.S;
  if (!S || !S.ch || !S.ch[srcIdx] || !S.ch[dstIdx] || srcIdx === dstIdx) return false;
  pushUndo(`${mode === 'swap' ? 'Yer Değiştir' : 'Taşı'}: ${NG.chCode(srcIdx)} ↔ ${NG.chCode(dstIdx)}`, [srcIdx, dstIdx]);

  const srcCopy = deepClone(S.ch[srcIdx]);
  const dstCopy = deepClone(S.ch[dstIdx]);
  const keepMeta = (ch, idx, orig) => {
    ch.idx = idx;
    ch.auxIn = !!orig.auxIn;
    ch.usbStereo = !!orig.usbStereo;
    if (!includePhantom) ch.v48 = !!orig.v48; // +48V varsayilan olarak korunur!
    return ch;
  };

  if (mode === 'swap') {
    S.ch[srcIdx] = keepMeta(dstCopy, srcIdx, S.ch[srcIdx]);
    S.ch[dstIdx] = keepMeta(srcCopy, dstIdx, S.ch[dstIdx]);
  } else if (mode === 'copy') {
    S.ch[dstIdx] = keepMeta(srcCopy, dstIdx, S.ch[dstIdx]);
  } else if (mode === 'move') {
    S.ch[dstIdx] = keepMeta(srcCopy, dstIdx, S.ch[dstIdx]);
    const clean = NG.mkCh ? NG.mkCh(srcIdx, { auxIn: !!S.ch[srcIdx].auxIn }) : deepClone(S.ch[srcIdx]);
    clean.v48 = false;
    S.ch[srcIdx] = clean;
  }

  if (NG.MixerBridge) {
    const syncList = mode === 'copy' ? [dstIdx] : [srcIdx, dstIdx];
    syncList.forEach(i => {
      const ch = S.ch[i];
      NG.MixerBridge.pushFullChannel(i, ch, { pre: true, gate: true, peq: true, comp: true, sends: true, pan: true });
      NG.MixerBridge.setStripFader('ch', i, ch.db);
      NG.MixerBridge.setStripMute('ch', i, ch.mute);
      NG.MixerBridge.setChannelName('ch', i, ch.name);
      if (includePhantom) NG.MixerBridge.setPhantom(i, !!ch.v48);
    });
  }
  if (typeof NG.buildStrips === 'function') NG.buildStrips();
  if (typeof NG.renderAll === 'function') NG.renderAll();
  const verb = mode === 'swap' ? 'yer değiştirildi' : (mode === 'move' ? 'taşındı (eski kanal temizlendi)' : 'kopyalandı');
  if (typeof NG.showToast === 'function') NG.showToast(`✓ ${NG.chCode(srcIdx)} ${mode === 'swap' ? '⇄' : '➔'} ${NG.chCode(dstIdx)} ${verb}`);
  return true;
}

/* ==================== 5) SVG EQ EĞRİSİ ÖNİZLEME ==================== */
function buildEqPreviewSvg(preset) {
  const eq = (preset && preset.fullCh && preset.fullCh.eq) || (preset && preset.data && preset.data.eq);
  const lc = (preset && preset.fullCh) ? preset.fullCh.lc : (preset && preset.data ? preset.data.lc : false);
  const lcFreq = (preset && preset.fullCh) ? preset.fullCh.lcFreq : (preset && preset.data ? preset.data.lcFreq : 80);
  if (!eq || !Array.isArray(eq.bands)) {
    return `<div class="cl-noeq">Bu şablon yalnızca <b>${preset ? preset.kind.toUpperCase() : ''}</b> bloğunu içerir (EQ değiştirilmez).</div>`;
  }
  const W = 320, H = 78, mid = H / 2;
  const pts = [];
  for (let i = 0; i <= 56; i++) {
    const f = 20 * Math.pow(1000, i / 56);
    let g = 0;
    if (lc && f < lcFreq * 2) {
      const r = f / Math.max(20, lcFreq);
      g += 10 * Math.log10((Math.pow(r, 4) / (1 + Math.pow(r, 4))) + 1e-6);
    }
    eq.bands.forEach(b => {
      if (b.on === false || !b.g) return;
      const lr = Math.log2(f / Math.max(20, b.f));
      if (b.shape === 'lshelf') g += b.g / (1 + Math.pow(f / b.f, 2));
      else if (b.shape === 'hshelf') g += b.g / (1 + Math.pow(b.f / f, 2));
      else g += b.g * Math.exp(-Math.pow(lr * Math.max(0.5, b.q || 1.4), 2) * 1.4);
    });
    const x = (i / 56) * W;
    const y = clamp(mid - (g / 15) * (H * 0.43), 4, H - 4);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  const d = pts.join(' ');
  const fill = `${d} L${W},${mid} L0,${mid} Z`;
  return `
    <svg class="cl-eq-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="#23374d" stroke-width="1"/>
      <line x1="${W * 0.23}" y1="0" x2="${W * 0.23}" y2="${H}" stroke="#152333" stroke-width="1"/>
      <line x1="${W * 0.56}" y1="0" x2="${W * 0.56}" y2="${H}" stroke="#152333" stroke-width="1"/>
      <line x1="${W * 0.85}" y1="0" x2="${W * 0.85}" y2="${H}" stroke="#152333" stroke-width="1"/>
      <path d="${fill}" fill="rgba(30,200,255,0.16)"/>
      <path d="${d}" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
    </svg>`;
}

/* ==================== 6) MODAL ARAYÜZÜ (PROCESSING SOL RAY 'LIB' TUŞU) ==================== */
const SAVE_CATS = [
  { id: 'Benim Kayıtlarım',       lbl: '⭐ Benim Kayıtlarım' },
  { id: 'Vokal & Konuşma',        lbl: '🎤 Vokal & Konuşma' },
  { id: 'Akustik Bateri',         lbl: '🥁 Akustik Bateri' },
  { id: 'Perküsyon & Vurmalılar', lbl: '🪘 Perküsyon & Vurmalılar' },
  { id: 'Telliler & Yaylılar',    lbl: '🎸 Telliler & Yaylılar' },
  { id: 'Üflemeliler',            lbl: '🎷 Üflemeliler' },
  { id: 'Tuşlular & Playback',    lbl: '🎹 Tuşlular & Playback' }
];

const ui = {
  open: false,
  mode: 'channel',   // 'channel' | 'gate' | 'comp' | 'peq' | 'wizard' | 'swap'
  source: 'all',     // 'all' | 'factory' | 'user'
  cat: 'ALL',
  search: '',
  selId: 'F-VOK-M',
  targetCh: 0,
  chPickerOpen: false,
  blocks: { pre: true, peq: true, gate: true, comp: true, fx: false, meta: false },
  confirmOverwrite: null, // { type: 'preset'|'swap', payload }
  saveFormOpen: false,
  saveCat: 'Benim Kayıtlarım',
  swapSrc: 0,
  swapDst: 1,
  swapPhantom: false
};

function getAllPresets(kindFilter) {
  const all = userPresets.concat(FACTORY_CHANNELS, FACTORY_BLOCKS);
  if (!kindFilter || kindFilter === 'all') return all;
  return all.filter(p => p.kind === kindFilter);
}

function getFilteredPresets() {
  const list = getAllPresets(ui.mode === 'swap' ? 'channel' : ui.mode);
  const q = ui.search.trim().toLowerCase();
  return list.filter(p => {
    if (ui.source === 'factory' && p.source !== 'factory') return false;
    if (ui.source === 'user' && p.source !== 'user') return false;
    if (ui.cat !== 'ALL' && p.cat !== ui.cat) return false;
    if (q) {
      const hay = `${p.name} ${p.cat} ${p.tip || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function ensureModalHost() {
  let host = document.getElementById('clModalBackdrop');
  if (!host) {
    host = document.createElement('div');
    host.id = 'clModalBackdrop';
    host.className = 'cl-backdrop hidden';
    document.body.appendChild(host);
  }
  return host;
}

function renderModal() {
  const host = ensureModalHost();
  if (!ui.open) {
    host.classList.add('hidden');
    host.innerHTML = '';
    return;
  }
  host.classList.remove('hidden');

  const S = NG.S;
  const maxCh = (S && S.ch) ? S.ch.length : 17;
  ui.targetCh = clamp(ui.targetCh, 0, maxCh - 1);
  const tgtCh = S.ch[ui.targetCh] || S.ch[0];
  const tgtCode = NG.chCode ? NG.chCode(ui.targetCh) : 'CH01';

  const modeTabs = [
    { id: 'channel', lbl: '🎛 TAM KANAL' },
    { id: 'gate',    lbl: '🚪 GATE' },
    { id: 'comp',    lbl: '⚡ COMP' },
    { id: 'peq',     lbl: '📈 PEQ' },
    ...(NG.StageWizard ? [{ id: 'wizard', lbl: '🪄 SİHİRBAZ' }] : []),
    { id: 'swap',    lbl: '⇄ TAŞI / DEĞİŞTİR' }
  ];

  let bodyHtml = '';

  if (ui.mode === 'wizard' && NG.StageWizard) {
    bodyHtml = NG.StageWizard.buildHtml();
  } else if (ui.mode === 'swap') {
    ui.swapSrc = clamp(ui.swapSrc, 0, maxCh - 1);
    ui.swapDst = clamp(ui.swapDst, 0, maxCh - 1);
    const sc = S.ch[ui.swapSrc];
    const dc = S.ch[ui.swapDst];
    const dstBusy = ui.swapSrc !== ui.swapDst && isChannelPopulated(ui.swapDst);

    bodyHtml = `
      <div class="cl-swap-wrap">
        <div class="cl-swap-info">
          <b>⇄ KANAL İÇERİĞİ YER DEĞİŞTİR / TAŞI / KOPYALA</b>
          <span>Müzisyen sahne yeri değiştiğinde veya bir XLR hattı bozulduğunda tüm kanal ayarlarını (Ad, Renk, HPF, EQ, Gate, Comp, Sends, DCA, MG) saniyeler içinde taşıyın.</span>
        </div>

        <div class="cl-swap-cols">
          <div class="cl-swap-col">
            <div class="cl-swap-chd">1) KAYNAK KANAL: <b>${NG.chCode(ui.swapSrc)} · ${esc(sc.name)}</b></div>
            <div class="cl-ch-grid">
              ${S.ch.map((c, i) => `
                <button type="button" class="cl-ch-cell ${i === ui.swapSrc ? 'on-src' : ''}" data-swsrc="${i}" style="--sc:${c.color || '#1ec8ff'}">
                  <b>${NG.chCode(i)}</b><span>${esc(c.name)}</span>
                </button>`).join('')}
            </div>
          </div>

          <div class="cl-swap-col">
            <div class="cl-swap-chd">2) HEDEF KANAL: <b>${NG.chCode(ui.swapDst)} · ${esc(dc.name)}</b> ${dstBusy ? '<em class="cl-busy-tag">DOLU</em>' : '<em class="cl-free-tag">BOŞ</em>'}</div>
            <div class="cl-ch-grid">
              ${S.ch.map((c, i) => `
                <button type="button" class="cl-ch-cell ${i === ui.swapDst ? 'on-dst' : ''} ${i === ui.swapSrc ? 'is-same' : ''}" data-swdst="${i}" style="--sc:${c.color || '#1ec8ff'}">
                  <b>${NG.chCode(i)}</b><span>${esc(c.name)}</span>
                </button>`).join('')}
            </div>
          </div>
        </div>

        ${ui.confirmOverwrite && ui.confirmOverwrite.type === 'swap' ? `
          <div class="cl-warn-bar">
            <span>⚠ <b>${NG.chCode(ui.swapDst)} (${esc(dc.name)})</b> kanalında mevcut ayarlar var! Üzerine yazılıp silinsin mi?</span>
            <div class="cl-warn-acts">
              <button type="button" class="cl-btn red" id="clConfirmYes">✓ EVET, ÜZERİNE YAZ</button>
              <button type="button" class="cl-btn cyan" id="clConfirmSwap">⇄ YER DEĞİŞTİR (İKİSİNİ KORU)</button>
              <button type="button" class="cl-btn" id="clConfirmNo">✕ İPTAL</button>
            </div>
          </div>` : ''}

        <div class="cl-swap-foot">
          <label class="cl-chk">
            <input type="checkbox" id="clSwap48" ${ui.swapPhantom ? 'checked' : ''}>
            <span>+48V Phantom’u da taşı (varsayılan: güvenlik için korunur)</span>
          </label>
          <div class="cl-swap-btns">
            <button type="button" class="cl-btn cyan" data-swact="swap" ${ui.swapSrc === ui.swapDst ? 'disabled' : ''}>⇄ KARŞILIKLI YER DEĞİŞTİR (SWAP)</button>
            <button type="button" class="cl-btn green" data-swact="copy" ${ui.swapSrc === ui.swapDst ? 'disabled' : ''}>📋 HEDEF KANALA KOPYALA</button>
            <button type="button" class="cl-btn amber" data-swact="move" ${ui.swapSrc === ui.swapDst ? 'disabled' : ''}>➔ TAŞI VE KAYNAĞI TEMİZLE</button>
          </div>
        </div>
      </div>`;
  } else {
    const allInMode = getAllPresets(ui.mode);
    const cats = ['ALL', ...Array.from(new Set(allInMode.map(p => p.cat)))];
    if (!cats.includes(ui.cat)) ui.cat = 'ALL';
    const filtered = getFilteredPresets();
    let sel = filtered.find(p => p.id === ui.selId) || filtered[0] || allInMode[0];
    if (sel) ui.selId = sel.id;

    const d = sel ? (sel.fullCh || sel.data || {}) : {};
    const gTxt = d.gate ? (d.gate.on ? `AÇIK · ${d.gate.thr} dB · ${d.gate.att}ms` : 'KAPALI') : '—';
    const cTxt = d.comp ? (d.comp.on ? `AÇIK · ${d.comp.thr} dB · ${d.comp.ratio}:1` : 'KAPALI') : '—';
    const hTxt = ('lc' in d) ? (d.lc ? `${d.lcFreq || 80} Hz` : 'OFF') : '—';
    const fxTxt = sel && Array.isArray(sel.fxRec)
      ? sel.fxRec.map((v, k) => v > -95 ? `FX${k + 1} ${v}dB` : '').filter(Boolean).join(' · ') || 'FX Kapalı'
      : '—';

    const userCnt = allInMode.filter(p => p.source === 'user').length;
    const facCnt = allInMode.filter(p => p.source === 'factory').length;

    bodyHtml = `
      <div class="cl-split">
        <!-- SOL: KAYNAK, ARAMA, KATEGORİ & PRESET LİSTESİ -->
        <div class="cl-left">
          <div class="cl-src-row">
            <button type="button" class="${ui.source === 'all' ? 'on' : ''}" data-clsrc="all">⭐ TÜMÜ (${allInMode.length})</button>
            <button type="button" class="${ui.source === 'factory' ? 'on' : ''}" data-clsrc="factory">🏭 FABRİKA (${facCnt})</button>
            <button type="button" class="${ui.source === 'user' ? 'on' : ''}" data-clsrc="user">💾 BENİM KAYITLARIM (${userCnt})</button>
          </div>
          <div class="cl-search-row">
            <input type="text" id="clSearchIn" value="${esc(ui.search)}" placeholder="🔍 Enstrüman, vokal, kick, bağlama, koro ara...">
            ${ui.search ? '<button type="button" id="clSearchClr">✕</button>' : ''}
          </div>
          ${cats.length > 2 ? `
            <div class="cl-cat-row">
              ${cats.map(cat => `<button type="button" class="${ui.cat === cat ? 'on' : ''}" data-clcat="${esc(cat)}">${cat === 'ALL' ? 'TÜMÜ' : esc(cat)}</button>`).join('')}
            </div>` : ''}
          <div class="cl-list">
            ${filtered.length ? filtered.map(p => `
              <button type="button" class="cl-item ${sel && sel.id === p.id ? 'on' : ''}" data-clid="${esc(p.id)}" style="--ic:${p.color || '#1ec8ff'}">
                <span class="cl-ico">${p.icon || '🎛'}</span>
                <div class="cl-itxt">
                  <b>${esc(p.name)}</b>
                  <small>${esc(p.cat)}${p.phantomWarn ? ' · ⚠ +48V' : ''}</small>
                </div>
                <em class="cl-tag ${p.source === 'user' ? 'usr' : 'fac'}">${p.source === 'user' ? 'USER' : 'PRO'}</em>
              </button>`).join('') : `<div class="cl-empty">Bu filtrede preset bulunamadı.</div>`}
          </div>
        </div>

        <!-- SAĞ: ÖNİZLEME, SAHA İPUCU, BLOK TİKLERİ, KAYDET & UYGULA -->
        <div class="cl-right">
          ${ui.saveFormOpen ? (() => {
            const chk = checkChannelSaveAllowed(ui.targetCh);
            return `
            <div class="cl-save-box">
              <div class="cl-sb-title">💾 ${tgtCode} (${esc(tgtCh.name)}) KANALINI KÜTÜPHANEYE KAYDET</div>
              <div class="cl-sb-sub">Bu kanalın HPF, 4-Bant PEQ, Gate, Comp ve FX Send ayarları tek pakette saklanır.</div>
              ${!chk.ok ? `<div class="cl-warn-bar"><span>⚠ ${esc(chk.reason)}</span></div>` : ''}
              <label>PRESET ADI:<input type="text" id="clSaveName" maxlength="32" value="${esc(tgtCh.name)} Sahne Ayarım" ${!chk.ok ? 'disabled' : ''}></label>
              <div class="cl-sb-lbl">KATEGORİ SEÇ:</div>
              <div class="cl-save-cats">
                ${SAVE_CATS.map(c => `
                  <button type="button" class="${ui.saveCat === c.id ? 'on' : ''}" data-clsavecat="${esc(c.id)}">${c.lbl}</button>
                `).join('')}
              </div>
              <label>💡 SAHA / MİKROFON NOTU (İSTEĞE BAĞLI):
                <textarea id="clSaveTip" rows="3" placeholder="Örn: Ahmet'in bağlaması · Fishman manyetik · 1.2 kHz ötme yapıyor · FX1 Hall -12 dB" ${!chk.ok ? 'disabled' : ''}></textarea>
              </label>
              <div class="cl-sb-acts">
                <button type="button" class="cl-btn green" id="clSaveConfirm" ${!chk.ok ? 'disabled' : ''}>✓ KÜTÜPHANEYE KAYDET</button>
                <button type="button" class="cl-btn" id="clSaveCancel">✕ İPTAL</button>
              </div>
            </div>`;
          })() : (sel ? `
            <div class="cl-prev-head" style="--ic:${sel.color || '#1ec8ff'}">
              <span class="cl-prev-ico">${sel.icon || '🎛'}</span>
              <div class="cl-prev-t">
                <b>${esc(sel.name)}</b>
                <span>${esc(sel.cat)} · ${sel.source === 'user' ? 'Kullanıcı Kaydı' : 'NextGen Pro Fabrika'}</span>
              </div>
              ${sel.phantomWarn ? '<span class="cl-48v-pill">⚠ +48V GEREKİR</span>' : ''}
            </div>

            ${buildEqPreviewSvg(sel)}

            <div class="cl-stats">
              <div class="cl-stat"><span>HPF</span><b>${hTxt}</b></div>
              <div class="cl-stat"><span>GATE</span><b>${gTxt}</b></div>
              <div class="cl-stat"><span>COMP</span><b>${cTxt}</b></div>
              <div class="cl-stat"><span>FX ÖNERİSİ</span><b>${fxTxt}</b></div>
            </div>

            <div class="cl-tip-card">
              <b>💡 SAHA TAVSİYESİ &amp; MİKROFON NOTU</b>
              <p>${esc(sel.tip || 'Bu preset için özel not eklenmemiş.')}</p>
            </div>

            ${sel.kind === 'channel' ? `
              <div class="cl-blks">
                <span class="cl-blks-lbl">UYGULANACAK BLOKLAR:</span>
                <div class="cl-blk-pills">
                  ${[
                    ['pre',  'HPF / Pre'],
                    ['peq',  '4-Bant PEQ'],
                    ['gate', 'Gate'],
                    ['comp', 'Comp'],
                    ['fx',   'FX Önerisi'],
                    ['meta', 'Ad & İkon']
                  ].map(([k, lbl]) => `
                    <button type="button" class="${ui.blocks[k] ? 'on' : ''}" data-clblk="${k}">${ui.blocks[k] ? '✓ ' : ''}${lbl}</button>
                  `).join('')}
                </div>
              </div>` : ''}

            ${ui.confirmOverwrite && ui.confirmOverwrite.type === 'preset' ? `
              <div class="cl-warn-bar">
                <span>⚠ <b>${tgtCode} (${esc(tgtCh.name)})</b> kanalında mevcut ayarlar var! Silinip üzerine yazılsın mı?</span>
                <div class="cl-warn-acts">
                  <button type="button" class="cl-btn red" id="clConfirmYes">✓ EVET, ÜZERİNE YAZ</button>
                  <button type="button" class="cl-btn" id="clConfirmNo">✕ İPTAL</button>
                </div>
              </div>` : ''}

            <div class="cl-act-row">
              <button type="button" class="cl-btn green cl-apply-big" id="clApplyBtn">▶ ${tgtCode} (${esc(tgtCh.name)}) KANALINA UYGULA</button>
              <button type="button" class="cl-btn cyan" id="clOpenSave">+ ${tgtCode} KAYDET</button>
              ${sel.source === 'user' ? '<button type="button" class="cl-btn red" id="clDelUser">🗑</button>' : ''}
            </div>
          ` : '<div class="cl-empty">Bir preset seçin.</div>')}
        </div>
      </div>`;
  }

  const showChSwitcher = ui.mode !== 'wizard' && ui.mode !== 'swap';
  const chPickerHtml = (ui.chPickerOpen && showChSwitcher) ? `
    <div class="cl-chpop-bd" id="clChPopBd">
      <div class="cl-chpop">
        <div class="cl-chpop-h">
          <b>🎛 HEDEF KANAL SEÇ (AÇ-KAPA YAPMADAN GEÇİŞ)</b>
          <button type="button" class="cl-btn" id="clChPopClose">✕</button>
        </div>
        <div class="cl-chpop-grid">
          ${S.ch.map((c, i) => {
            const busy = isChannelPopulated(i);
            return `
              <button type="button" class="cl-chpop-cell ${i === ui.targetCh ? 'on' : ''}" data-clpickch="${i}" style="--sc:${c.color || '#1ec8ff'}">
                <div class="cl-chpop-top"><b>${NG.chCode(i)}</b><em class="${busy ? 'busy' : 'free'}">${busy ? 'DOLU' : 'BOŞ'}</em></div>
                <span>${esc(c.name)}</span>
              </button>`;
          }).join('')}
        </div>
      </div>
    </div>` : '';

  host.innerHTML = `
    <div class="cl-modal">
      <div class="cl-head">
        <div class="cl-hleft">
          <b class="cl-brand">📚 LIB</b>
          ${showChSwitcher ? `
            <div class="cl-chsw">
              <button type="button" class="cl-chsw-arr" id="clPrevCh" title="Önceki Kanal">◀</button>
              <button type="button" class="cl-chsw-mid" id="clOpenChPop" style="--sc:${tgtCh.color || '#1ec8ff'}" title="Kanal listesinden seç">
                <em>${tgtCode}</em><span>${esc(tgtCh.name)}</span><i>▾</i>
              </button>
              <button type="button" class="cl-chsw-arr" id="clNextCh" title="Sonraki Kanal">▶</button>
            </div>` : `<span class="cl-mode-sub">${ui.mode === 'wizard' ? 'SAHNE KURULUM SİHİRBAZI' : 'KANAL TAŞI / DEĞİŞTİR'}</span>`}
        </div>
        <div class="cl-hmodes">
          ${modeTabs.map(t => `<button type="button" class="${ui.mode === t.id ? 'on' : ''}" data-clmode="${t.id}">${t.lbl}</button>`).join('')}
        </div>
        <div class="cl-hright">
          ${undoStack.length && ui.mode !== 'wizard' ? `<button type="button" class="cl-btn amber" id="clUndoBtn" title="${esc(undoStack[undoStack.length - 1].label)}">↩ GERİ AL</button>` : ''}
          <button type="button" class="cl-btn" id="clCloseBtn">✕ KAPAT</button>
        </div>
      </div>
      <div class="cl-body">${bodyHtml}</div>
      ${chPickerHtml}
    </div>`;

  // Olay bağlamaları
  host.onclick = e => { if (e.target === host) closeModal(); };
  const closeBtn = host.querySelector('#clCloseBtn');
  if (closeBtn) closeBtn.onclick = closeModal;
  const undoBtn = host.querySelector('#clUndoBtn');
  if (undoBtn) undoBtn.onclick = () => { undoLast(); ui.confirmOverwrite = null; renderModal(); };

  const setTargetChannel = nextIdx => {
    ui.targetCh = (nextIdx + maxCh) % maxCh;
    ui.swapSrc = ui.targetCh;
    ui.confirmOverwrite = null;
    ui.chPickerOpen = false;
    if (typeof NG.selectChannel === 'function') NG.selectChannel(ui.targetCh);
    renderModal();
  };
  const prevChBtn = host.querySelector('#clPrevCh');
  if (prevChBtn) prevChBtn.onclick = () => setTargetChannel(ui.targetCh - 1);
  const nextChBtn = host.querySelector('#clNextCh');
  if (nextChBtn) nextChBtn.onclick = () => setTargetChannel(ui.targetCh + 1);
  const openChPop = host.querySelector('#clOpenChPop');
  if (openChPop) openChPop.onclick = () => { ui.chPickerOpen = !ui.chPickerOpen; renderModal(); };
  const chPopBd = host.querySelector('#clChPopBd');
  if (chPopBd) chPopBd.onclick = e => { if (e.target === chPopBd) { ui.chPickerOpen = false; renderModal(); } };
  const chPopClose = host.querySelector('#clChPopClose');
  if (chPopClose) chPopClose.onclick = () => { ui.chPickerOpen = false; renderModal(); };
  host.querySelectorAll('[data-clpickch]').forEach(b => b.onclick = () => setTargetChannel(+b.dataset.clpickch));

  host.querySelectorAll('[data-clmode]').forEach(b => b.onclick = () => {
    ui.mode = b.dataset.clmode;
    ui.cat = 'ALL';
    ui.saveFormOpen = false;
    ui.confirmOverwrite = null;
    ui.chPickerOpen = false;
    renderModal();
  });

  if (ui.mode === 'wizard' && NG.StageWizard) {
    NG.StageWizard.wireEvents(host, () => renderModal());
    return;
  }

  if (ui.mode === 'swap') {
    host.querySelectorAll('[data-swsrc]').forEach(b => b.onclick = () => { ui.swapSrc = +b.dataset.swsrc; ui.confirmOverwrite = null; renderModal(); });
    host.querySelectorAll('[data-swdst]').forEach(b => b.onclick = () => { ui.swapDst = +b.dataset.swdst; ui.confirmOverwrite = null; renderModal(); });
    const chk48 = host.querySelector('#clSwap48');
    if (chk48) chk48.onchange = () => { ui.swapPhantom = chk48.checked; };
    host.querySelectorAll('[data-swact]').forEach(b => b.onclick = () => {
      const act = b.dataset.swact;
      if (ui.swapSrc === ui.swapDst) return;
      if (act !== 'swap' && isChannelPopulated(ui.swapDst)) {
        ui.confirmOverwrite = { type: 'swap', act };
        renderModal();
        return;
      }
      swapOrMoveChannel(ui.swapSrc, ui.swapDst, act, ui.swapPhantom);
      ui.confirmOverwrite = null;
      renderModal();
    });
    const yesBtn = host.querySelector('#clConfirmYes');
    if (yesBtn) yesBtn.onclick = () => {
      const act = ui.confirmOverwrite && ui.confirmOverwrite.act || 'copy';
      swapOrMoveChannel(ui.swapSrc, ui.swapDst, act, ui.swapPhantom);
      ui.confirmOverwrite = null;
      renderModal();
    };
    const swapBtn = host.querySelector('#clConfirmSwap');
    if (swapBtn) swapBtn.onclick = () => {
      swapOrMoveChannel(ui.swapSrc, ui.swapDst, 'swap', ui.swapPhantom);
      ui.confirmOverwrite = null;
      renderModal();
    };
    const noBtn = host.querySelector('#clConfirmNo');
    if (noBtn) noBtn.onclick = () => { ui.confirmOverwrite = null; renderModal(); };
    return;
  }

  host.querySelectorAll('[data-clsrc]').forEach(b => b.onclick = () => { ui.source = b.dataset.clsrc; ui.confirmOverwrite = null; renderModal(); });
  host.querySelectorAll('[data-clcat]').forEach(b => b.onclick = () => { ui.cat = b.dataset.clcat; ui.confirmOverwrite = null; renderModal(); });
  host.querySelectorAll('[data-clid]').forEach(b => b.onclick = () => { ui.selId = b.dataset.clid; ui.saveFormOpen = false; ui.confirmOverwrite = null; renderModal(); });
  host.querySelectorAll('[data-clblk]').forEach(b => b.onclick = () => { ui.blocks[b.dataset.clblk] = !ui.blocks[b.dataset.clblk]; renderModal(); });

  const searchIn = host.querySelector('#clSearchIn');
  if (searchIn) {
    searchIn.oninput = () => {
      ui.search = searchIn.value;
      const pos = searchIn.selectionStart;
      renderModal();
      const next = document.getElementById('clSearchIn');
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch (_) {} }
    };
  }
  const searchClr = host.querySelector('#clSearchClr');
  if (searchClr) searchClr.onclick = () => { ui.search = ''; renderModal(); };

  const openSave = host.querySelector('#clOpenSave');
  if (openSave) openSave.onclick = () => { ui.saveFormOpen = true; ui.confirmOverwrite = null; renderModal(); };
  const saveCancel = host.querySelector('#clSaveCancel');
  if (saveCancel) saveCancel.onclick = () => { ui.saveFormOpen = false; renderModal(); };
  host.querySelectorAll('[data-clsavecat]').forEach(b => b.onclick = () => {
    const nmVal = host.querySelector('#clSaveName')?.value;
    const tipVal = host.querySelector('#clSaveTip')?.value;
    ui.saveCat = b.dataset.clsavecat;
    renderModal();
    if (nmVal != null && host.querySelector('#clSaveName')) host.querySelector('#clSaveName').value = nmVal;
    if (tipVal != null && host.querySelector('#clSaveTip')) host.querySelector('#clSaveTip').value = tipVal;
  });
  const saveConfirm = host.querySelector('#clSaveConfirm');
  if (saveConfirm) saveConfirm.onclick = () => {
    const nm = (host.querySelector('#clSaveName')?.value || '').trim() || (tgtCh.name + ' Kaydı');
    const cat = ui.saveCat || 'Benim Kayıtlarım';
    const tip = (host.querySelector('#clSaveTip')?.value || '').trim();
    const rec = saveChannelAsPreset(ui.targetCh, nm, cat, tip);
    if (!rec) { renderModal(); return; }
    ui.saveFormOpen = false;
    ui.mode = 'channel';
    ui.source = 'all';
    ui.cat = 'ALL';
    ui.selId = rec.id;
    renderModal();
  };

  const applyBtn = host.querySelector('#clApplyBtn');
  if (applyBtn) applyBtn.onclick = () => {
    const preset = getAllPresets().find(p => p.id === ui.selId);
    if (!preset) return;
    if (preset.kind === 'channel' && isChannelPopulated(ui.targetCh)) {
      ui.confirmOverwrite = { type: 'preset', presetId: preset.id };
      renderModal();
      return;
    }
    applyPresetToChannel(preset, ui.targetCh, ui.blocks);
    renderModal();
  };

  const yesBtn = host.querySelector('#clConfirmYes');
  if (yesBtn) yesBtn.onclick = () => {
    const preset = getAllPresets().find(p => p.id === ui.selId);
    if (preset) applyPresetToChannel(preset, ui.targetCh, ui.blocks);
    ui.confirmOverwrite = null;
    renderModal();
  };
  const noBtn = host.querySelector('#clConfirmNo');
  if (noBtn) noBtn.onclick = () => { ui.confirmOverwrite = null; renderModal(); };

  const delBtn = host.querySelector('#clDelUser');
  if (delBtn) delBtn.onclick = () => {
    deleteUserPreset(ui.selId);
    ui.selId = '';
    renderModal();
  };
}

function buildChannelDspSignature(chLike) {
  if (!chLike) return '';
  const bands = (chLike.eq && Array.isArray(chLike.eq.bands))
    ? chLike.eq.bands.map(b => `${b.on ? 1 : 0}:${Math.round(b.f || 0)}:${Math.round((b.g || 0) * 10)}:${Math.round((b.q || 1.4) * 10)}:${b.shape || 'bell'}`).join(',')
    : '';
  const g = chLike.gate || {};
  const p = chLike.comp || {};
  const fxS = (chLike.sends && Array.isArray(chLike.sends.fx))
    ? chLike.sends.fx.map(s => (s && s.on && s.db > -95) ? Math.round(s.db) : -100).join(',')
    : '';
  return [
    chLike.lc ? Math.round(chLike.lcFreq || 80) : 0,
    chLike.phase ? 1 : 0,
    (chLike.eq && chLike.eq.on === false) ? 'EQ0' : bands,
    g.on ? `G1:${g.mode || 'GATE'}:${Math.round(g.thr || -46)}:${Math.round(g.range || 24)}:${Math.round(g.att || 4)}:${Math.round(g.hold || 110)}:${Math.round(g.rel || 280)}` : 'G0',
    p.on ? `C1:${p.mode || 'COMP'}:${Math.round(p.thr || -18)}:${Math.round((p.ratio || 3) * 10)}:${Math.round((p.makeup || 0) * 10)}:${Math.round(p.att || 10)}:${Math.round(p.rel || 120)}` : 'C0',
    fxS
  ].join('|');
}

function isChannelDspDefault(c) {
  if (!c) return true;
  const hasEqMove = !!(c.eq && c.eq.on !== false && Array.isArray(c.eq.bands) && c.eq.bands.some(b => b.on !== false && Math.abs(b.g || 0) >= 0.3));
  const hasGate = !!(c.gate && c.gate.on);
  const hasComp = !!(c.comp && c.comp.on);
  const hasPhase = !!c.phase;
  const hasCustomHpf = !!(c.lc && Math.abs((c.lcFreq || 100) - 100) >= 5);
  const hasFxSend = !!(c.sends && Array.isArray(c.sends.fx) && c.sends.fx.some(s => s && s.on && typeof s.db === 'number' && s.db > -90));
  return !(hasEqMove || hasGate || hasComp || hasPhase || hasCustomHpf || hasFxSend);
}

function checkChannelSaveAllowed(chIdx) {
  const S = NG.S;
  const c = S && S.ch && S.ch[chIdx];
  if (!c) return { ok: false, reason: 'Geçerli kanal bulunamadı.' };
  if (isChannelDspDefault(c)) {
    return { ok: false, reason: 'Bu kanal hâlâ varsayılan (boş/düz) ayarlarda — kaydetmek için önce EQ, Gate, Comp, HPF veya FX ayarı yapın.' };
  }
  const sig = buildChannelDspSignature(c);
  const dup = userPresets.find(p => buildChannelDspSignature(p.fullCh || p.data) === sig);
  if (dup) {
    return { ok: false, reason: `Bu kanal ayarlarının aynısı zaten "${dup.name}" adıyla kayıtlı!` };
  }
  return { ok: true, reason: '' };
}

function saveChannelAsPreset(chIdx, name, cat, tip) {
  const S = NG.S;
  const c = S && S.ch && S.ch[chIdx];
  if (!c) return null;
  const chk = checkChannelSaveAllowed(chIdx);
  if (!chk.ok) {
    if (typeof NG.showToast === 'function') NG.showToast(`⚠ ${chk.reason}`);
    return null;
  }
  const id = 'U-' + Date.now().toString(36).toUpperCase().slice(-5);
  const rec = {
    id,
    kind: 'channel',
    source: 'user',
    cat: cat || 'Benim Kayıtlarım',
    name: String(name || c.name || 'Özel Kanal').slice(0, 32),
    short: String(c.name || name || 'ÖZEL').slice(0, 10),
    icon: c.icon || '⭐',
    color: c.color || '#1ec8ff',
    phantomWarn: !!c.v48,
    tip: String(tip || `${NG.chCode(chIdx)} kanalından kaydedildi.`).slice(0, 260),
    time: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
    fullCh: deepClone(c)
  };
  userPresets.unshift(rec);
  saveUserPresets();
  if (typeof NG.showToast === 'function') NG.showToast(`✓ "${rec.name}" kütüphaneye kaydedildi`);
  return rec;
}

function deleteUserPreset(id) {
  const idx = userPresets.findIndex(p => p.id === id);
  if (idx >= 0) {
    userPresets.splice(idx, 1);
    saveUserPresets();
    if (typeof NG.showToast === 'function') NG.showToast('🗑 Kullanıcı preseti silindi');
    return true;
  }
  return false;
}

function exportLibraryJson(selectedIds) {
  const list = Array.isArray(selectedIds) && selectedIds.length
    ? getAllPresets().filter(p => selectedIds.includes(p.id))
    : userPresets.slice();
  const payload = {
    app: 'NextGenMix',
    type: 'channel-library',
    v: 1,
    exportedAt: new Date().toISOString(),
    count: list.length,
    presets: list
  };
  NG.downloadTextFile(`nextgen_channel_library_${list.length}.json`, JSON.stringify(payload, null, 2), 'application/json');
  return list.length;
}

function sanitizeChannelPayload(obj) {
  if (!obj || typeof obj !== 'object') return;
  if ('lcFreq' in obj) obj.lcFreq = clamp(Number(obj.lcFreq) || 100, 20, 2000);
  if ('gain' in obj) obj.gain = clamp(Number(obj.gain) || 0, -12, 60);
  if (obj.eq && Array.isArray(obj.eq.bands)) {
    obj.eq.bands = obj.eq.bands.slice(0, 6).map(b => ({
      n: String(b.n || 'B').slice(0, 8),
      on: b.on !== false,
      f: clamp(Number(b.f) || 1000, 20, 20000),
      g: clamp(Number(b.g) || 0, -15, 15),
      q: clamp(Number(b.q) || 1.4, 0.3, 10),
      shape: ['bell', 'veq', 'lshelf', 'hshelf', 'lcut', 'hcut'].includes(b.shape) ? b.shape : 'bell'
    }));
  }
  if (obj.gate && typeof obj.gate === 'object') {
    obj.gate.thr = clamp(Number(obj.gate.thr) || -46, -80, 0);
    obj.gate.range = clamp(Number(obj.gate.range) || 24, 3, 60);
    obj.gate.att = clamp(Number(obj.gate.att) || 4, 0, 120);
    obj.gate.hold = clamp(Number(obj.gate.hold) || 110, 1, 2000);
    obj.gate.rel = clamp(Number(obj.gate.rel) || 280, 5, 4000);
  }
  if (obj.comp && typeof obj.comp === 'object') {
    obj.comp.thr = clamp(Number(obj.comp.thr) || -18, -60, 0);
    obj.comp.ratio = clamp(Number(obj.comp.ratio) || 3, 1, 100);
    obj.comp.makeup = clamp(Number(obj.comp.makeup) || 0, 0, 24);
    obj.comp.att = clamp(Number(obj.comp.att) || 10, 0, 120);
    obj.comp.rel = clamp(Number(obj.comp.rel) || 120, 5, 4000);
  }
}

function importLibraryJson(jsonObj) {
  if (jsonObj && jsonObj.type === 'fx-library') {
    return { ok: false, error: 'Bu dosya bir FX Kütüphanesi dosyasıdır — FX Presetlerim sekmesinden yükleyin.' };
  }
  const arr = Array.isArray(jsonObj) ? jsonObj : (jsonObj && Array.isArray(jsonObj.presets) ? jsonObj.presets : null);
  if (!arr || !arr.length) return { ok: false, error: 'Geçersiz kanal kütüphanesi JSON dosyası' };
  const existingSigs = new Set(userPresets.map(p => buildChannelDspSignature(p.fullCh || p.data)));
  let added = 0, skippedDup = 0;
  arr.slice(0, 200).forEach(item => {
    if (!item || typeof item !== 'object' || !item.name || (!item.data && !item.fullCh)) return;
    const copy = deepClone(item);
    copy.source = 'user';
    copy.kind = ['channel', 'gate', 'comp', 'peq'].includes(copy.kind) ? copy.kind : 'channel';
    copy.name = String(copy.name).trim().slice(0, 32);
    copy.cat = String(copy.cat || 'Benim Kayıtlarım').trim().slice(0, 28);
    copy.tip = String(copy.tip || '').slice(0, 260);
    if (copy.fullCh) sanitizeChannelPayload(copy.fullCh);
    if (copy.data) sanitizeChannelPayload(copy.data);
    const sig = buildChannelDspSignature(copy.fullCh || copy.data);
    if (sig && existingSigs.has(sig)) { skippedDup++; return; }
    existingSigs.add(sig);
    copy.id = 'U-' + Date.now().toString(36).toUpperCase().slice(-4) + '-' + (added + 1);
    userPresets.unshift(copy);
    added++;
  });
  if (added > 0) saveUserPresets();
  if (!added && skippedDup > 0) {
    return { ok: false, count: 0, skippedDup, error: `Dosyadaki ${skippedDup} preset zaten kütüphanenizde mevcut` };
  }
  return { ok: added > 0, count: added, skippedDup, error: added ? '' : 'İçe aktarılacak geçerli kanal preseti bulunamadı' };
}

function openModal(opts = {}) {
  const S = NG.S;
  ui.open = true;
  ui.saveFormOpen = !!opts.openSave;
  ui.chPickerOpen = false;
  ui.confirmOverwrite = null;
  ui.targetCh = typeof opts.chIdx === 'number' ? opts.chIdx : (S ? (S.sel || 0) : 0);
  ui.swapSrc = ui.targetCh;
  ui.swapDst = (ui.targetCh + 1) % ((S && S.ch) ? S.ch.length : 16);

  // Bağlam duyarlı açılış: GATE açıkken Gate, COMP açıkken Comp, PEQ açıkken PEQ
  if (opts.mode) {
    ui.mode = opts.mode;
  } else if (S && S.view === 'gate') {
    ui.mode = 'gate';
  } else if (S && S.view === 'comp') {
    ui.mode = 'comp';
  } else if (S && S.view === 'peq') {
    ui.mode = 'peq';
  } else {
    ui.mode = 'channel';
  }
  ui.cat = 'ALL';
  renderModal();
}

function closeModal() {
  ui.open = false;
  ui.saveFormOpen = false;
  ui.chPickerOpen = false;
  ui.confirmOverwrite = null;
  renderModal();
}

NG.ChannelLibrary = {
  open: openModal,
  close: closeModal,
  getFactoryChannels: () => FACTORY_CHANNELS,
  getFactoryBlocks: () => FACTORY_BLOCKS,
  getUserPresets: () => userPresets,
  getAllPresets,
  saveChannelAsPreset,
  checkChannelSaveAllowed,
  deleteUserPreset,
  applyPresetToChannel,
  swapOrMoveChannel,
  isChannelPopulated,
  buildEqPreviewSvg,
  exportLibraryJson,
  importLibraryJson,
  undoLast,
  hasUndo: () => undoStack.length > 0,
  replaceUserPresets(arr) {
    if (Array.isArray(arr)) { userPresets = deepClone(arr); saveUserPresets(); }
  }
};
})();
