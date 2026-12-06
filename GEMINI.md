# GEMINI.md — NextGen Mix Proje & Geliştirme Rehberi

Bu dosya, **NextGen Mix** projesinde farklı bir bilgisayar veya yeni bir oturumda çalışırken projenin mimarisini, gerçek Behringer XR18 donanım/OSC kurallarını, kullanıcı tercihlerini, lisans sistemini ve kaldığımız aşamayı hızla devralmak için hazırlanmıştır.

---

## 1. Proje Özeti & Mimari

- **Amaç**: Behringer XR18 (ileride X32/M32, Wing, Flow8, Allen & Heath Qu-24/dLive) dijital mikserler için profesyonel, yüksek performanslı, dokunmatik Android (Capacitor 6 + WebView) tablet kontrol uygulaması.
- **Doğrudan Haberleşme**: Masaüstü aracı (Python vb.) yoktur. Android tablet aynı Wi-Fi üzerinden doğrudan UDP OSC port `10024` ile XR18'e bağlanır:
  `[ Android APK (MainActivity.java -> NativeUdp + NativeLicense) ] <--UDP OSC:10024--> [ Behringer XR18 ]`
- **Masaüstü Geliştirme Modu**: Tarayıcıda açıldığında `NativeUdp` olmadığı için uygulama otomatik **DEMO** modda çalışır.
- **Ana Dosyalar**:
  - `www/index.html` & `www/style.css`: Ana dokunmatik düzen (`1280x800` tablet referanslı responsive arayüz, Qu-MixPad stili 2 sütunlu sağ dock `--right-dock: 164px`).
  - `www/modules/state.js`: Merkezi state (`NG.S`, `NG.G`, `NG.chCode`, `NG.isSofTarget`, `NG.getTargetCaps`, `NG.getDefaultName`, `NG.OUT_TAPS`, `NG.getFaderMeta`, `NG.saveCustomLayers`).
  - `www/modules/i18n.js`: 5 dilli (`EN` varsayılan, `TR`, `DE`, `ES`, `FR`) canlı çeviri motoru (`NG.I18n`, `NG.t`, `ngmix_lang`), pro-audio teknik kısaltmalarını uluslararası standartta koruyup tüm arayüzü kayıpsız çevirir.
  - `www/modules/osc.js`: Saf binary OSC encode/decode ve sürücü kayıt defteri (`NG.Drivers`).
  - `www/modules/drivers/xr18-driver.js`: Behringer XR18 / MR18 tam çift yönlü OSC (`10024`) sürücüsü, 4 segmentli gerçek fader eğrisi, 23 kaynaklı Gate/Comp Key Source (`0..22`), 6 bantlı Output PEQ (`cmdLrEq` + `cmdEqBand`), FX Rack (`/fx/1..4/type|insert|par`), 64-Snapshot (`/-snap/...`), Sample Rate (`/config/audio/sr`), `mixLayerIds` ve binary metre/RTA/Automix çözücüsü.
  - `www/modules/drivers/x32-driver.js`: Behringer X32 / M32 tam çift yönlü OSC (`10023`) sürücüsü (`32 CH + 8 Aux In`, `16 MixBus`, `/main/st`, `8 HW DCA` `/dca/1..8`, `6 Mute Group`, `8 FX` + `/fx/1..4/source/l|r`, `AES50 A/B` Stagebox, `Card/Dante`, `Ultranet P16`, Clock Sync `/config/sync/source`, `/meters/0` & `/meters/14`).
  - `www/modules/drivers/qu24-driver.js`: Allen & Heath Qu-24 tam çift yönlü MIDI-over-TCP (`51325`) sürücüsü (NRPN/Note/SysEx/MMC, `24 Mono + 3 ST`, `MIX 1–10`, `GRP 1–4`, `MTX 1–2 / 3–4`, `4 FX` iLive RackExtra kütüphanesi, 8 sahne/enstrüman preseti, `dSNAKE & ME-1`, `Qu-Drive 18-CH` kayıt/oynatma & 100 Sahne).
  - `www/modules/license.js`: Çevrimdışı cihaz-kilitli **ECDSA P-256** lisans doğrulama katmanı (`NG.License`), Android `NativeLicense` / Web Crypto (`crypto.subtle`) uyumlu, saat geriye alma korumalı, opsiyonel uzaktan iptal listesi destekli.
  - `www/modules/mixer-bridge.js`: Handshake (`/xinfo`), lisans kontrolü (gerçek UDP bağlantısında aktif, DEMO her zaman açık), ağ tarama, Watchdog, 2 dalgalı sync, fader throttle, echo-guard, Kiosk/Yetki OSC kilidi (`_canSendAddress`, `maxFaderDb` tavanı, `runSafeStageEndMute`) ve canlı TX/RX trafik günlüğü.
  - `www/modules/processing.js`: Processing ekranı (`CH VIEW`, `PREAMP/CONFIG`, 64-bant ince barlı sabit dB RTA'lı `PEQ`, dokunmatik Sidechain modallı `GATE` & `COMP`, `SENDS`, `AUTOMIX`, inline `DCA / MG` hızlı düzenleyici `#v-grpedit`, Kafe/Kiosk üst paneli `#v-kiosk`), sabit tam ölçekli dB renkli (`--lv` + `clip-path`) kanal/LR fader metreleri, `C` etiketli uzatılmış Kompresör GR barları (`70 px` CH / `96 px` BUS & LR / `108 px` Master), Qu-MixPad stili sağ dock ve Copy/Paste/Reset penceresi (`#cprModal`).
  - `www/modules/routing.js` & `routing.css`: `I/O PATCH`, `CUSTOM LAYER` (Processing ile eşit `~350 px` alt fader yüksekliği) ve `DCA / MUTE GRP`.
  - `www/modules/fx.js` & `fx.css`: A&H CQ/SQ stili 40 gerçek XR18 efektli FX Rack, 23 canlı Canvas animasyon, büyütülmüş LED-halkalı encoder'lar, tek `⚙ FRONT PANEL` geçişi, `FX ACTIVE / FX MUTE / RESET`, 31 bant çizilebilir GEQ+RTA (dokunmatik yüzer `SIDE A / SIDE B` Insert hedef modalı), Dual A/B Insert yönlendirme, Processing ile eşit `~350 px` alt fader yüksekliği, koşullu Tap Tempo ve üst çubukta `📚 FX LIB` kısayolu.
  - `www/modules/fx-library.js` & `fx-library.css`: X32 / XR18 / Qu-24 FX Rack Kütüphanesi (`📚 FX LIB`): 18 hazır saha FX preseti, kullanıcı FX kaydı (tüm parametreler + 31-bant GEQ dahil), aç-kapa yapmadan `◀ FX1..FX8 ▶` slot değiştirici, JSON Export/Import & Undo.
  - `www/modules/channel-library.js` & `channel-library.css`: Qu-24 stili sol ray yuvarlak `📚 LIB` tuşu ile açılan tek merkezli Pro Channel Library: 6 evrensel enstrüman ailesinde 45 fabrika kanalı (`Kontrabas 120Hz notch`, `Dombra`, `Balalayka`, `Sitar`, `Snare Bottom Ø` dahil) + 24 Gate/Comp/PEQ tek-blok şablonu, kullanıcı kayıtları, aç-kapa yapmadan `◀ [CH01 ▾] ▶` + yüzer kanal grid'i, `⇄ Kanal Taşı / Yer Değiştir`, dolu kanal koruması & Undo.
  - `www/modules/stage-wizard.js` & `stage-wizard.css`: `LIB` penceresi içi akordiyonlu Akıllı Sahne & Özel Akustik Bateri Sihirbazı (6 evrensel aile akordiyonu, `4 / 7 / 11 Mik` bateri paketleri, fazla tom/zil Pan+Gate, `Snare Bottom Ø` otomatik polarite, `Gitar+Kemençe+Cajon` / `Kick+Bas` / `Kontrabas` / `Koro` / `Automix X` çevrimdışı akustik kural motoru, bozuk/yedek XLR atlama, yüzer kanal seçici & tüm sahne Undo).
  - `www/modules/scenes.js` & `scenes.css`: Evrensel yazılımsal Cue List (Crossfade, Auto-Follow, Undo, Show Süresi), Scenes, Recall Safe matrisi, sadeleştirilmiş `💾 Benim Presetlerim` (yalnızca kullanıcı kayıtları, blok tikleri, JSON Yükle/Kaydet & `📚 PRO LIBRARY & SİHİRBAZI AÇ` geçişi), Show JSON (`userLibrary` + `userFxLibrary` dahil) ve XR18 64-Snapshot bankası.
  - `www/modules/tools.js` & `tools.css`: 64 bant sabit dB ölçekli RTA + 6 bant gerçek XR18 AFS (LR / BUS 1–6), Sig Gen (XR18 OSC / Tablet / İkisi + Sweep), Tören / Kafe Safe Player (yerel dosya + ağ URL + çoklu kanal oto-susturma + çift dokunma korumalı 18-CH Virtual Soundcheck `USB ↔ Analog`), 1 kHz Loopback Hat Testi & Kablo Pin Rehberi.
  - `www/modules/settings.js` & `settings.css`: `SYSTEM SETUP` (**5 dilli `LANGUAGE: EN | TR | DE | ES | FR`**, onaylı mikser seçici, `48 / 44.1 kHz`, tablet ergonomisi, `EKRAN DÜZENİ: OTO | TABLET | TELEFON`, çift onaylı Factory Init), `NETWORK & OSC` (canlı UDP tarama + canlı TX/RX OSC monitörü), `SHOW & BACKUP` (gerçek yerel yedek + tam JSON), `USER ACCESS` (Admin/Senior/Junior + Kafe Kiosk politikası) ve `LİSANS` (Cihaz Kodu + çevrimdışı ECDSA aktivasyon).
  - `www/modules/mobile.js` & `mobile.css`: Cep telefonu yatay düzeni (`#app.is-phone`, `667×375` iPhone SE dahil `≤540px` yükseklik / `≤940px` genişlik otomatik veya manuel), Tam Boy Fader ↔ Tam Boy DSP geçişi (`#phonePaneBtn`), telefona özel akıllı 2 sayfalı DSP ok geçişi (`#phonePageBtn`) + hızlı `PEQ/GATE/COMP IN` tuşu (`#phoneDspInBtn`), tam boy Master Fader (kanal içi stereo `L | R` metre + alt `PAFL/SOF`), katlanabilir 2 sütunlu sağ `MIX ▾` çekmecesi (`#phoneMixBtn`), kompakt mikser modalı & `Scenes` butonları, FX altta 4 yatay slot + solda `FX DÜZENLE / EFEKTİ KANALA UYGULA (1–8 / 9–16)` rayı + kaydırılabilir Front Panel.
  - `www/sw.js`: Service Worker önbellek sürümü (güncel: `ngmix-shell-v90`).
  - `android/app/src/main/java/com/nextgenmix/controller/MainActivity.java`: Android `NativeUdp` (`rebindSocket` + `WifiLock` `LOW_LATENCY`/`HIGH_PERF` + `onResume`) + `NativeTcp` (Qu-24 port `51325` MIDI/SysEx akışı) + `NativeLicense` (`ANDROID_ID` → `NGM-XXXX-XXXX`, Java `SHA256withECDSA` + `raw64ToDer`, `SharedPreferences`) eklentileri.
  - `android/app/src/main/AndroidManifest.xml`: `sensorLandscape` yatay ekran kilidi + `usesCleartextTraffic="true"` yerel HTTP izni.
  - `android/gradle.properties`: Windows Türkçe yol karakterleri (`Masaüstü`) için `android.overridePathCheck=true` ayarı.
  - `tools/license-gen/`: Yerel lisans üretici (`keygen.js`, `issue.js`, `lisans-uret.bat`). **`private.pem` ve `issued-licenses.json` `.gitignore` içindedir ve ASLA GitHub'a gönderilmez!**

---

## 2. Kesin Çalışma Kuralları & Kullanıcı Tercihleri

1. **Önce Plan Sun, Onay Al**: Yeni bir ekran, özellik veya tasarım değişikliğine başlamadan önce yapılacak değişiklikleri özetle ve **kullanıcı onayını aldıktan sonra** dosyaları düzenle.
2. **Dil**: Kullanıcıyla kısa, anlaşılır **Türkçe** iletişim kur.
3. **Telif / Marka Kuralı**: Uygulama genelinde (`www/` altında) **"Dugan"** veya **"Dan Dugan"** ibaresi kesinlikle kullanılmaz; bunun yerine **"AUTOMIX"** / **"GAIN SHARING"** kullanılır.
4. **Canlı Sahne Güvenlik & Arayüz Kuralları**:
   - **Copy / Paste / Reset (`#cprModal`)**: Yalnızca **`PEQ`**, **`GATE`** ve **`COMP`** görünümlerinde aktiftir.
   - **Birleşik Kanal Mute**: Bir kanalın tüm çıkışlarda tek ortak `MUTE` durumu vardır (`c.mute`, `/ch/XX/mix/on`).
   - **Olmayan veya Yetkisiz Alanları Gizle**: Çıkışlarda olmayan bloklar ve Kiosk/Junior kullanıcıya kapalı ekran/DSP/kanallar gri yapılmaz, tamamen gizlenir (`display: none`).
   - **Varsayılan İsimlendirme**: Ana çıkış **`LR`**, boş bırakılan adlar otomatik varsayılanına döner (`CH01..16`, `AUX IN`, `BUS 1..6`, `FX1..4 RET`, `FX1..4 SEND`, `LR`).
   - **Encoder / Buton Tasarımı**: Tavuk-kafa (chicken-head) knob kullanılmaz; fırçalanmış metal LED halkalı encoder tercih edilir.
   - **Dokunmatik Ergonomi (Sıfır Native `<select>`)**: Dokunmatik tablet/telefon arayüzlerinde mouse tipi native `<select>` açılır kutusu kullanılmaz; bunun yerine dokunmatik açılır-kapanır alanlar (akordiyon) veya yüzer seçici pencereler (floating picker popup) kullanılır.
   - **Kırılmaz Admin Kilidi**: Ana Admin (`u-foh`, Master PIN `1985`) asla silinemez/düşürülemez; `USER ACCESS` düzenleme listesinde kullanıcıya tıklamak Admin oturumunu düşürmez.
5. **Doğrulama & Eşitleme Disiplini**:
   - JS sözdizimi kontrolü: `node --check www/modules/<dosya>.js`
   - Android varlık eşitleme: `node node_modules/@capacitor/cli/bin/capacitor sync android` + `www/sw.js` `CACHE` sürümü artırılır.
   - Görsel değişiklikler `http://localhost:4173` (`1280x800`) üzerinde canlı tarayıcı ve ekran görüntüsü ile doğrulanır.

---

## 3. Gerçek Behringer XR18 Donanım & OSC Kuralları

- **Giriş Kanalları (17 Kanal)**: `0..15` mono Mic/Line (`/ch/01..16`), `16` tek stereo **`AUX IN`** (`/rtn/aux`, `LINE 17/18 ↔ USB 17/18 ST` `/rtn/aux/config/rtnsw`).
- **4 Segmentli XR18 Fader Eğrisi**: `+10 dB = 1.0`, `0 dB = 0.75`, `-10 dB = 0.50`, `-20 dB = 0.375`, `-30 dB = 0.25`, `-60 dB = 0.0625`, `-∞ = 0.0`.
- **Çıkış İşleme & FX**:
  - `LR` & `BUS 1–6`: Tek sayfa sola hizalı `CONFIG`, 6 bantlı PEQ, Dynamics/Comp, 2×2 FX Insert (`A/B` destekli).
  - `FX1–4 SEND`: Ayrı DSP ekranı yoktur; tıklayınca SOF + Master Fader güncellenir, çift tıkla FX Rack açılır.
  - `FX1–4 RET`: 4 bantlı PEQ, Pan, LR ataması ve `BUS 1–6` gönderimleri; varsayılan `-∞ dB` & `MUTE`.
- **Sample Rate**: Yalnızca **`48 kHz` / `44.1 kHz`** (`/config/audio/sr`).
- **Gate & Comp Sidechain/Key**: Tam 23 XR18 kaynağı (`0=SELF`, `1..16=CH01..16`, `17..22=BUS 1..6`).
- **Automix**: 16 mono kanal, bağımsız `X`/`Y` (`/config/amixenable/X|Y`), canlı `/meters/7`.

---

## 4. Tamamlanan Ekranlar & Mevcut Durum

- [x] **Processing (`CH VIEW`, `PREAMP/CONFIG`, `PEQ`, `GATE`, `COMP`, `SENDS`, `AUTOMIX`) + Output `CONFIG` + Qu-MixPad Sağ Dock + Alt Fader Bankası (`INPUTS`/`MIX`/`FX`/`MG`/`DCAs`+`SPILL`/`CUSTOM 1–3`)**
- [x] **Routing (`I/O PATCH`, `CUSTOM LAYER` + `BLANK`, `DCA / MUTE GRP`)**
- [x] **FX Rack**: 40 gerçek XR18 efekti, 23 canlı 60fps Canvas animasyon, 31 bant çizilebilir GEQ+RTA, `SEND | INSERT` + Dual A/B Insert yönlendirme, belirgin gömülü `EFEKT SEÇ`, koşullu `TAP · BPM`.
- [x] **Scenes & Universal Software Cue List**: Crossfade motoru, Auto-Follow geri sayım, Undo, Show süresi, Recall Safe toplu matris, 17 kanallı Channel Presets, JSON Export/Import, XR18 64-Snapshot bankası.
- [x] **Tools**: 64 bant RTA + 6 bant XR18 AFS (LR / BUS 1–6), Sig Gen (XR18 OSC / Tablet / İkisi + Sweep), Tören/Kafe Safe Player (yerel + ağ URL, çift dokunma kilitli, çoklu kanal oto-susturma) + çift dokunma korumalı 18-CH Virtual Soundcheck (`USB ↔ Analog`), 1 kHz Loopback Hat Testi, `■ TEST / SES DURDUR`.
- [x] **Setup / Access & Kafe Kiosk Sistemi**: Gerçek XR18 `48 / 44.1 kHz`, tablet ergonomisi (Keep Awake, Hassas Fader, Çift-Tık 0 dB, Tam Ekran), çift onaylı Factory Init, canlı UDP tarama + canlı TX/RX OSC Monitörü, gerçek yerel yedek + tam JSON Export/Import, çoklu kullanıcı Kiosk sistemi (ekran/DSP/kanal gizleme, `maxFaderDb` ses tavanı, çift onaylı `Konser Bitişi · AUX hariç sustur` makrosu).
- [x] **Çevrimdışı Cihaz-Kilitli Lisans Sistemi & Android Beta Hazırlığı**: `MainActivity.java` `NativeLicense` (`ANDROID_ID` + ECDSA P-256), `modules/license.js`, `Setup → LİSANS`, `tools/license-gen/` yerel üretici, `sensorLandscape` + `usesCleartextTraffic`.
- [x] **Cep Telefonu Yatay Modu (`mobile.js` / `mobile.css`) & Çoklu Dokunma (Multi-Touch) Fader**: `pointerId` izoleli eşzamanlı çoklu fader kontrolü, otomatik + `OTO | TABLET | TELEFON` seçici, Tam Boy Fader ↔ 2 Sayfalı Akıllı DSP geçişi, tam boy Master LR Fader (kanal içi stereo `L | R`), katlanabilir `MIX ▾` çekmecesi, kompakt mikser modalı & `Scenes` butonları, FX alt 4 slot + sol `EFEKTİ KANALA UYGULA (1–8 / 9–16)` + kaydırılabilir Front Panel (`667×375` iPhone SE, `844×390` ve `1280×800` doğrulandı).
- [x] **Çoklu Dil (`i18n.js`) & Pro-Audio Görsel Cilalar (`v58–v60`)**: 5 dilli canlı çeviri (`EN` varsayılan, `TR`, `DE`, `ES`, `FR`), 64-bant ince barlı & dikey attack/decay PEQ/Tools RTA, PEQ iki parmak **Pinch-Q** + fare tekerleği Q, sabit tam ölçekli dB metre renk geçişleri (`--lv` + `clip-path`), `C` etiketli uzatılmış Kompresör GR barları (`CH` / `BUS 1–6` / `LR`), dokunmatik Sidechain & GEQ Insert yüzer pencereleri, simetrik ortalanmış üst menü, Processing/Routing/FX eşit fader yüksekliği, çift dokunma onaylı **`Push Show to Mixer`** (`+48V` korumalı, paket aralıklı, canlı `%0→%100` ilerleme) ve **Mikser Uyumluluk Koruması** (yanlış mikser Show/Scene JSON yükleme & gönderme engeli).
- [x] **Paket 2 + 2B — `Behringer X32 / M32 Pro` Sürücüsü & Arayüzü (`v61–v66`)**: `x32-driver.js` (UDP `10023`), dinamik `NG.applyMixerLayout` (`40 CH / 16 Bus / 8 FX / 8 HW DCA / 6 MG`), kalıcı X32 oturum geri yüklemesi (`ngmix_bridge_v2`), **8 FX Slotu (`FX 1–4` bağımsız `L/R` kaynak seçici + `FX 5–8` `INSERT ONLY L/R`)**, 4 banka SEND (`CH 1–8 .. 25–32`) & 2 banka INSERT (`1–16 | 17–32`), X32 **`Routing → I/O PATCH`** (`INPUTS 1–32`, `STAGEBOX AES50 A/B`, `CARD / DANTE`, `ULTRANET P16 1–16`), `Routing → DCA 1–8 / MG 1–6` ve `Setup → SYSTEM SETUP` içinde **`X32 CLOCK SYNC` + `EXPANSION CARD` (`X-USB | X-DANTE | X-LIVE | X-MADI`)**.
- [x] **Paket 3 — `Allen & Heath Qu-24` Sürücüsü & Arayüzü (`v67–v70`)**: Android `NativeTcp` (port `51325`), `qu24-driver.js` (resmi Qu MIDI NRPN / Note / SysEx / MMC + akış çözücü), dinamik `NG.applyMixerLayout('qu24')` (`24 Mono + 3 ST`, renk ayrımlı `MIX 1–10` / `GRP 1–4` / `MTX 1–2 & 3–4`, `4 FX`, `4 DCA`, `4 MG`), **36 fabrika ROM presetli** Qu-24 iLive RackExtra FX kütüphanesi (`SMR Live EMT/Hall/Classic/Room`, `Gated Verb`, `Tap Delay`, `ADT`, `Chorus/Symphonic`, `Flanger`, `Phaser` + Qu-24 `INSERT` hedefleri), **çıkış içi gömülü 28-Bant Çizilebilir GEQ (`31.5 Hz – 16 kHz`, NRPN `0x70`/`0x71`) + dikey inip çıkmalı RTA** (hem Qu-24 28-bant hem XR18/X32 FX 31-bant GEQ), 8 Qu-24 sahne/enstrüman kanal preseti (`Vokal`, `Bağlama/Saz`, `Kanun`, `Yan Flüt`, `Piyano`, `Line Gitar`, `Headset`, `Kick`), Qu-24 `Routing → I/O PATCH` (`INPUTS 1–24·ST`, `dSNAKE & ME-1`, çift dokunma korumalı **`Qu-DRIVE 18-CH`** kayıt/oynatma & VSC), `Setup → SYSTEM SETUP` (`QU-24 MIDI CHANNEL 1–16` + `GLOBAL SOURCE` + `Qu-Drive`) ve **mikser bazlı sıkı gerçek donanım DSP ayrımı** (`XR18` / `X32` 6-bant vs `Qu-24` 4-bant çıkış PEQ, `FX SEND` odak düzeltmesi, olmayan `LR ASSIGN` / `STEREO LINK` gizleme).
- [x] **Pro Channel Library (`LIB`), Akıllı Sahne & Özel Akustik Bateri Sihirbazı ve FX Rack Kütüphanesi (`v71–v74`)**: Sol rayda Qu-24 tarzı yuvarlak `📚 LIB` tuşu, 6 evrensel enstrüman ailesinde (`Vokal & Konuşma`, `Akustik Bateri`, `Perküsyon & Vurmalılar`, `Telliler & Yaylılar`, `Üflemeliler`, `Tuşlular & Playback`) **45 fabrika kanalı** (`Kontrabas 120 Hz notch`, `Dombra`, `Balalayka`, `Sitar`, `Kick Out`, `Snare Bottom Ø`, `Ride Zil`, `Def/Tef` dahil) + 24 Gate/Comp/PEQ tek-blok şablonu, aç-kapa yapmadan **`◀ [CH01 ▾] ▶`** + yüzer kanal grid'i, `⇄ Kanal Taşı / Yer Değiştir` (dolu kanal koruması + `+48V` güvenliği), `LIB` içine gömülü **6-aile akordiyonlu Sahne & Özel Akustik Bateri Sihirbazı** (`4 / 7 / 11 Mik` bateri paketleri, fazla tom/zil Pan+Gate, `Snare Bottom Ø` otomatik faz çevirme, `Gitar+Kemençe+Cajon` / `Kontrabas` / `Kick+Bas` / `Koro` / `Automix X` çevrimdışı akustik kural motoru, bozuk/yedek XLR atlama & tüm sahne Undo), sadeleştirilmiş `Scenes → 💾 Benim Presetlerim` (`📚 PRO LIBRARY & SİHİRBAZI AÇ` geçişli), ve **FX Rack `📚 FX LIB`** (18 hazır saha FX preseti, kullanıcı FX kaydı, slot değiştirici, JSON & Show yedeği) — tamamı **sıfır `<select>`** dokunmatik arayüz.

- [x] **Birleşik Konsol Şeritli `MIXER` Görünümü & Sıfır-Kaymalı Fader Hizası (`v77–v80`)**: `CH VIEW` tamamen kaldırıldı; uygulama doğrudan birleşik konsol şeritli **`MIXER`** görünümüyle açılır. Alt fader yüksekliği ve `0 dB` çizgisi sabit (`≤0.5 px` kayma); her kanal şeridinin üst yarısında fader'la tek parça birleşik 5 dikey sinyal-akışı bloğu (`CH1..CH16 + Gain/48V/Ø/HPF`, `GATE`, büyük canlı SVG `PEQ`, canlı GR'li `COMP`, `PAN & Bus/FX SENDS` barları) bulunur. Sol üst menüde `PREAMP` yerine aktif kanal/çıkış kodu (`CH1`, `CH5`, `LR`, `MIX 1`) görünür; kanal adına/numarasına tıklayınca doğrudan Preamp/Config açılır, aktif DSP'ye ikinci kez veya `MIXER`'a basınca geri dönülür.
- [x] **Qu-24 Gerçek Donanım DSP/Preamp, Tam PEQ Hz Etiketleri & Ortak Matris I/O Felsefesi (`v81–v88`)**:
  - **Qu-24 Ayrı `DUCKER` & Gerçek `GATE` / `4-Tip COMP` / `PEQ`**: Sol rayda standart renkli `DUCKER` sekmesi (`CH1–24`, `ST1–3`, `GRP 1–4`; `SINGLE | GANG` çoklu kanal seçicili, Trigger seçici, canlı GR eğrisi); saf Noise Gate (`SELF KEY · 0–60 dB` + 4 sahne preseti); 4-tip Compressor (`PEAK MANUAL`, `RMS MANUAL`, `SLOW OPTO`, `PUNCH BAG` + `AUTO` A/R kilidi); gerçek Qu-24 PEQ (`LF/HF` auto-shelf, `1.5 Oct..1/9 Oct`, `20 Hz – 2 kHz` `18 dB/oct` HPF) ve tüm mikserlerde ön-katman 14 net PEQ Hz etiketi (`20..20k`).
  - **Qu-24 Gerçek `CH PREAMP`**: Tek akıllı `GAIN / TRIM` sürgüsü (`LOCAL` `-5..+60 dB` padless, `dSNAKE` `+5..+60` / `-20 dB PAD` açılınca `-15..+40 dB`, `USB` / `ST1–3` `±24 dB` dijital trim; ayrı `USB TRIM` gizli), kaynağa göre akıllı `+48V` & `dSNAKE PAD -20 dB`, `ST1–3` `BALANCE`, kanal içi `DIRECT OUT` (`LEVEL` + `PRE | EQ | DLY` tap) ve `MIXER` şerit rozetleri (`LOC/dSN/USB` + `PAD` + `DK`).
  - **Ortak Matris I/O Felsefesi (`Qu-24` · `XR18` · `X32`)**: Tüm mikserlerde varsayılan **`● MATRİS`** + **`☰ LİSTE / BLOK SEÇ`** ve **`🔓 PATCH AÇIK / 🔒 KİLİTLİ`** koruması; Qu-24'te 4 sekme (**`INPUT SOURCE`** 2-blok `CH1–16` + `CH17–24/ST1–3` + `Global USB`, **`dSNAKE IN (1–24)`** tek ekrana sığan 24×24 amber X-Matris + çift patch + `1:1 Sıfırla`, **`dSNAKE OUT (1–12)`** tek ekrana sığan 12×20 cyan X-Matris + alt **`LOCAL · ALT OUT (TRS)` & `AES OUT (XLR)`** kaynak seçicisi, **`Qu-DRIVE 18-CH`**); ayrıca `#mixchip` mikser geçişinde kanal/bus düzeni senkronizasyonu (`NG._activeLayoutFam`) düzeltildi.
- [x] **Android Gerçek Tam Ekran (`Immersive Sticky` + `Cutout`) & Qu-24 Çıkış İşleme (`v89–v90`)**:
  - **Android Tam Ekran (`MainActivity.java` + `styles.xml` + `values-v28/styles.xml`)**: `WindowCompat.setDecorFitsSystemWindows(false)`, `LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS/SHORT_EDGES`, `BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE` (`onCreate/onResume/onWindowFocusChanged`) ve `#app` `safe-area-inset-left/right` korumasıyla ön kamera + navigasyon alanı dahil camdan cama tam ekran.
  - **Qu-24 Çıkış / Ana Fader İşleme (`LR`, `MIX 1–10`, `GRP 1–4`, `MTX 1–4`)**: 5 sütunlu `OUTPUT CONFIG`, **`OUTPUT DELAY (0–170 ms)`** + mesafe, Mono `MIX 1–4` (`PAN` gizli, `BUS STEREO LINK` + `GLOBAL SEND PRE/POST` + `SEND TAP`), Stereo `BALANCE (L/R)`, `GRP 1–2/3–4` (`SUBGROUP | MIX` modu + `DUCKER`), `MTX 1–2/3–4` (10 kaynaklı `MATRIX SOURCES` ızgarası), sol rayda **`PEQ / GEQ`** etiketi ve `ST1–3` gerçek `20 Hz – 2 kHz` HPF.

---

## 5. Sıradaki Adımlar & Yol Haritası (Sonra Yapılacaklar Dahil)

1. **Kod Sağlamlaştırma, Birim Testleri & Güvenli Modül Bölümleme**:
   - `osc.js`, `xr18-driver.js`, `x32-driver.js`, `qu24-driver.js` ve `license.js` için `node --test` otomatik birim testleri yaz; ardından büyük dosyaları (`processing.js` vb.) çalışan çekirdeği bozmadan adım adım küçük güvenli parçalara ayır.
2. **Gerçek Android Tablet & XR18 / X32 / Qu-24 Canlı Saha Kalibrasyonu**:
   - Kafedeki gerçek XR18'e (ve varsa X32 / Qu-24'e) APK ile bağlanıp `/meters/1..7` ölçekleri, FX parametre haritalamaları ve yoğun Wi-Fi reconnect kararlılığını canlı doğrula.
3. **Müzisyen Kişisel Monitör Modu (`Personal Monitor / Bus Lock`)**:
   - Mevcut Kiosk / User Access altyapısı üzerine kullanıcı bazlı tek Bus SOF kilidi ekle (müzisyen telefonundan yalnızca kendi monitör miksini ayarlayabilsin).
4. **Release APK & Mağaza Hazırlığı (Son Aşama)**:
   - Play Store / geniş dağıtım aşamasında release `.keystore` imzalama, `minifyEnabled true` + ProGuard ve isteğe bağlı iOS (Capacitor iOS) hedefi.
