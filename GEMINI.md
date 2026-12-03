# GEMINI.md — NextGen Mix Proje & Geliştirme Rehberi

Bu dosya, **NextGen Mix** projesinde farklı bir bilgisayar veya yeni bir oturumda çalışırken projenin mimarisini, gerçek Behringer XR18 donanım/OSC kurallarını, kullanıcı tercihlerini ve kaldığımız aşamayı hızla devralmak için hazırlanmıştır.

---

## 1. Proje Özeti & Mimari

- **Amaç**: Behringer XR18 (ileride X32/M32, Wing, Flow8, Allen & Heath Qu-24/dLive) dijital mikserler için profesyonel, yüksek performanslı, dokunmatik Android (Capacitor 6 + WebView) tablet kontrol uygulaması.
- **Doğrudan Haberleşme**: Masaüstü aracı (Python vb.) yoktur. Android tablet aynı Wi-Fi üzerinden doğrudan UDP OSC port `10024` ile XR18'e bağlanır:
  `[ Android APK (MainActivity.java -> NativeUdp) ] <--UDP OSC:10024--> [ Behringer XR18 ]`
- **Masaüstü Geliştirme Modu**: Tarayıcıda açıldığında `NativeUdp` olmadığı için uygulama otomatik **DEMO** modda çalışır.
- **Ana Dosyalar**:
  - `www/index.html` & `www/style.css`: Ana dokunmatik düzen (`1280x800` tablet referanslı responsive arayüz).
  - `www/modules/state.js`: Merkezi state (`NG.S`, `NG.G`, `NG.chCode`, `NG.OUT_TAPS`, `NG.getFaderMeta`, `NG.saveCustomLayers`).
  - `www/modules/osc.js`: Saf binary OSC encode/decode ve sürücü kayıt defteri (`NG.Drivers`).
  - `www/modules/drivers/xr18-driver.js`: Behringer XR18 / MR18 tam çift yönlü OSC sürücüsü, 4 segmentli gerçek fader eğrisi ve binary metre/RTA/Automix çözücüsü.
  - `www/modules/mixer-bridge.js`: Handshake (`/xinfo`), ağ tarama, Watchdog, 2 dalgalı sync, fader throttle, echo-guard ve kiosk yetki katmanı.
  - `www/modules/processing.js`: Processing ekranı (`CH VIEW`, `PREAMP`, `PEQ`, `GATE`, `COMP`, `SENDS`, `AUTOMIX`), alt fader bankası, sağ master bölümü ve Copy/Paste/Reset penceresi (`#cprModal`).
  - `www/modules/routing.js` & `www/modules/routing.css`: `I/O PATCH`, `CUSTOM LAYER` ve `DCA / MUTE GRP`.
  - `www/modules/fx.js`, `scenes.js`, `tools.js`, `settings.js`: Sıradaki incelenecek ana sekmeler.
  - `android/app/src/main/java/com/nextgenmix/controller/MainActivity.java`: Android `NativeUdp` eklentisi.

---

## 2. Kesin Çalışma Kuralları & Kullanıcı Tercihleri

1. **Önce Plan Sun, Onay Al**: Yeni bir ekran, özellik veya tasarım değişikliğine başlamadan önce yapılacak değişiklikleri özetle ve **kullanıcı onayını aldıktan sonra** dosyaları düzenle.
2. **Dil**: Kullanıcıyla kısa, anlaşılır **Türkçe** iletişim kur.
3. **Telif / Marka Kuralı**: Uygulama genelinde (`www/` altında) **"Dugan"** veya **"Dan Dugan"** ibaresi kesinlikle kullanılmaz; bunun yerine **"AUTOMIX"** / **"GAIN SHARING"** kullanılır.
4. **Canlı Sahne Güvenlik Kuralları**:
   - **Copy / Paste / Reset (`#cprModal`)**: Yalnızca **`PEQ`**, **`GATE`** ve **`COMP`** görünümlerinde aktiftir (çift tıklama, sağ tıklama veya üst başlıktaki `⋮` butonu ile açılır). `CH VIEW`, `PREAMP`, `SENDS` ve `AUTOMIX` ekranlarında canlı sahne güvenliği nedeniyle kapalıdır.
   - **Birleşik Kanal Mute**: Bir kanalın tüm çıkışlarda (Main LR, BUS 1–6, FX 1–4) tek ortak `MUTE` durumu vardır (`c.mute`, `/ch/XX/mix/on`). Fader seviyeleri bağımsızdır, ancak kanal mute etiketi her zaman `MUTE` olarak kalır (`SEND`/`OFF` kullanılmaz).
5. **Doğrulama Disiplini**:
   - JS sözdizimi kontrolü: `node --check www/modules/<dosya>.js`
   - Android varlık eşitleme (Windows PowerShell'de `npx.ps1` engellenebileceği için doğrudan):
     `node node_modules/@capacitor/cli/bin/capacitor sync android`
   - Her görsel değişiklikten sonra yerel sunucuda (`1280x800`) tarayıcı ile test edilip ekran görüntüsü kontrol edilir.

---

## 3. Gerçek Behringer XR18 Donanım & OSC Kuralları

- **Giriş Kanalları (17 Kanal)**:
  - `0..15`: 16 mono Mic/Line kanal (`/ch/01` .. `/ch/16`, kaynak `/ch/XX/config/insrc`).
  - `16`: Tek stereo **`AUX IN`** (`/rtn/aux`, fiziksel `LINE 17/18` ↔ `USB 17/18 ST` anahtarı `/rtn/aux/config/rtnsw`, mute grubu `/rtn/aux/grp/mute`, stereo metre `/meters/1` indeks 16 & 17 peak birleşimi). Ayrı CH17 ve CH18 yoktur.
- **Resmi 4 Segmentli XR18 Fader Eğrisi**:
  - `+10 dB = 1.0`, `0 dB = 0.75`, `-10 dB = 0.50`, `-20 dB = 0.375`, `-30 dB = 0.25`, `-60 dB = 0.0625`, `-∞ = 0.0`.
- **Sends (BUS 1–6 & FX 1–4)**:
  - Bus tap noktaları: `IN/LC (0)`, `PRE-EQ (1)`, `POST-EQ (2)`, `PRE-FD (3)`, `POST-FD (4)`, `SUBGRP (5)`.
  - FX tap noktaları: `IN/LC (0)`, `PRE-EQ (1)`, `POST-EQ (2)`, `PRE-FD (3)`, `POST-FD (4)`.
  - Stereo Bus Link: `/config/buslink/1-2`, `3-4`, `5-6`; eşli bus pan: `/ch/XX/mix/01|03|05/pan` (`0.5` = Merkez).
- **Automix (16-CH Gain Sharing)**:
  - Tüm 16 mono kanal (`CH 1–16`) desteklenir (`8 + 8` banka görünümü).
  - Grup X ve Y bağımsız aç/kapa: `/config/amixenable/X` ve `/config/amixenable/Y`.
  - Kanal grubu: `/ch/XX/automix/group` (`0=OFF, 1=X, 2=Y`), ağırlık: `/ch/XX/automix/weight` (`-12 .. +12 dB`).
  - Canlı 16 kanal kazanç paylaşım metresi: **`/meters/7`**. Mute edilen kanallar havuz hesaplamasından düşülür.
- **I/O Routing Tap Noktaları**:
  - `AUX OUT 1–6`: `/routing/aux/01..06/pos` (`IN/LC`, `PRE-EQ`, `POST-EQ`, `PRE-FD`, `POST-FD`, `POST-FD+M`). `MAIN OUT L/R` sabittir.
  - `USB 1–18 Sends`: `/routing/usb/01..18/pos` (`USB 17/18` tek stereo `AUX IN` çifti olarak iki kanala birden yazar).

---

## 4. Tamamlanan Ekranlar & Mevcut Durum

- [x] **Repo temizliği**: `.gitignore` eklendi, `node_modules/` git takibinden çıkarıldı.
- [x] **Processing → `CH VIEW`, `PREAMP`, `PEQ`, `GATE`, `COMP`**: Dokunmatik arayüz, gerçekçi 3D fader, gerçek XR18 OSC bağlantısı ve **Qu-Pad tarzı Copy / Paste / Reset** modalı (`PEQ`, `GATE`, `COMP` üzerinde çift tık / sağ tık / `⋮` + hafıza chip'i).
- [x] **Processing → `SENDS`**: 3 sütun kompakt düzen (`BUS 1–6` | `FX 1–4 + SOF` | `BUS LINK & PAN + -∞`), 4 segmentli gerçek XR18 fader eğrisi, dB cetveli, dokunmatik tap çarkı, birleşik kanal MUTE kuralı.
- [x] **Processing → `AUTOMIX`**: 16 kanal (`CH 1–8` / `CH 9–16`), bağımsız `X` (cam göbeği) ve `Y` (amber) grup anahtarları, `/meters/7` uyumlu 60fps yay-yerçekimli baloncuk metre fiziği, çift yönlü ağırlık kaydırıcısı.
- [x] **Routing (`I/O PATCH`, `CUSTOM LAYER`, `DCA / MUTE GRP`)**:
  - Tek stereo `AUX IN (17/18)` entegrasyonu (`INPUTS`, `X-MATRİS`, `USB 17/18`, `PREAMP`, alt fader bankası).
  - `AUX OUT 1–6` kalıcı tap noktaları ve sabit `MAIN OUT L/R`.
  - `CUSTOM LAYER` için sınırsız **`＋ BLANK` (Boşluk)** fader ayırıcı şeritleri, tek tıkla ekleme, sürükle-bırak sıralama, `✕` ile silme ve `localStorage` (`ngmix_custom_layers_v1`) kalıcılığı.
  - `DCA / MUTE GRP` canlı üye sayaçları ve taşmasız 2 sütun görünüm.

---

## 5. Kaldığımız Yer & Sıradaki Adımlar

Bir sonraki oturumda **ana sekmeleri sırayla XR18 gerçek donanımı ve sahne UX'i açısından inceleyip iyileştirmeye** devam edeceğiz:

1. **Sıradaki İlk Ekran → `FX` (`www/modules/fx.js`)**:
   - Kullanıcıya önce mevcut `FX` ekranının analizi ve iyileştirme önerileri sunulacak, **onay alındıktan sonra** kodlanacak.
   - XR18 4 FX slotu (`/fx/1..4/type`, `/fx/1..4/par/01..64`, `/fx/1..4/source/l|r`, `/rtn/1..4/...`, insert vs send routing) uyumu kontrol edilecek.
2. **`Scenes` (`www/modules/scenes.js`)**: XR18 snapshot (`/ -snap/...`), recall safe ve sahne yönetimi uyumu.
3. **`Tools` (`www/modules/tools.js`)**: RTA, osilatör (`/config/osc/...`), feedback/ölçüm araçları.
4. **`Setup / Access` (`www/modules/settings.js`)**: Ağ/OSC ayarları, kiosk/rol yetkileri, gerçek tablet testi ve APK derleme.
