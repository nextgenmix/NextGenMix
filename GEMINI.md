# GEMINI.md — NextGen Mix Proje & Geliştirme Rehberi

Bu dosya, **NextGen Mix** projesinde farklı bir bilgisayar veya yeni bir oturumda çalışırken projenin mimarisini, gerçek Behringer XR18 donanım/OSC kurallarını, kullanıcı tercihlerini ve kaldığımız aşamayı hızla devralmak için hazırlanmıştır.

---

## 1. Proje Özeti & Mimari

- **Amaç**: Behringer XR18 (ileride X32/M32, Wing, Flow8, Allen & Heath Qu-24/dLive) dijital mikserler için profesyonel, yüksek performanslı, dokunmatik Android (Capacitor 6 + WebView) tablet kontrol uygulaması.
- **Doğrudan Haberleşme**: Masaüstü aracı (Python vb.) yoktur. Android tablet aynı Wi-Fi üzerinden doğrudan UDP OSC port `10024` ile XR18'e bağlanır:
  `[ Android APK (MainActivity.java -> NativeUdp) ] <--UDP OSC:10024--> [ Behringer XR18 ]`
- **Masaüstü Geliştirme Modu**: Tarayıcıda açıldığında `NativeUdp` olmadığı için uygulama otomatik **DEMO** modda çalışır.
- **Ana Dosyalar**:
  - `www/index.html` & `www/style.css`: Ana dokunmatik düzen (`1280x800` tablet referanslı responsive arayüz, Qu-MixPad stili 2 sütunlu sağ dock `--right-dock: 164px`).
  - `www/modules/state.js`: Merkezi state (`NG.S`, `NG.G`, `NG.chCode`, `NG.isSofTarget`, `NG.getTargetCaps`, `NG.getDefaultName`, `NG.OUT_TAPS`, `NG.getFaderMeta`, `NG.saveCustomLayers`).
  - `www/modules/osc.js`: Saf binary OSC encode/decode ve sürücü kayıt defteri (`NG.Drivers`).
  - `www/modules/drivers/xr18-driver.js`: Behringer XR18 / MR18 tam çift yönlü OSC sürücüsü, 4 segmentli gerçek fader eğrisi, 23 kaynaklı Gate/Comp Key Source (`0..22`), `mixLayerIds` ve binary metre/RTA/Automix çözücüsü.
  - `www/modules/mixer-bridge.js`: Handshake (`/xinfo`), ağ tarama, Watchdog, 2 dalgalı sync, fader throttle, echo-guard ve kiosk yetki katmanı.
  - `www/modules/processing.js`: Processing ekranı (`CH VIEW`, `PREAMP/CONFIG`, `PEQ`, `GATE`, `COMP`, `SENDS`, `AUTOMIX`, inline `DCA / MG` hızlı düzenleyici `#v-grpedit`), alt fader bankası, Qu-MixPad stili 2 sütunlu sağ dock (`#masterTop` Stereo L/R Metre + `#master` Fader + `#mixRail` 15 tuşlu dikey seçici) ve Copy/Paste/Reset penceresi (`#cprModal`).
  - `www/modules/routing.js` & `www/modules/routing.css`: `I/O PATCH`, `CUSTOM LAYER` ve `DCA / MUTE GRP`.
  - `www/modules/fx.js`, `scenes.js`, `tools.js`, `settings.js`: Sıradaki incelenecek ana sekmeler.
  - `www/sw.js`: Service Worker önbellek sürümü (güncel: `ngmix-shell-v28`).
  - `android/app/src/main/java/com/nextgenmix/controller/MainActivity.java`: Android `NativeUdp` eklentisi.

---

## 2. Kesin Çalışma Kuralları & Kullanıcı Tercihleri

1. **Önce Plan Sun, Onay Al**: Yeni bir ekran, özellik veya tasarım değişikliğine başlamadan önce yapılacak değişiklikleri özetle ve **kullanıcı onayını aldıktan sonra** dosyaları düzenle.
2. **Dil**: Kullanıcıyla kısa, anlaşılır **Türkçe** iletişim kur.
3. **Telif / Marka Kuralı**: Uygulama genelinde (`www/` altında) **"Dugan"** veya **"Dan Dugan"** ibaresi kesinlikle kullanılmaz; bunun yerine **"AUTOMIX"** / **"GAIN SHARING"** kullanılır.
4. **Canlı Sahne Güvenlik & Arayüz Kuralları**:
   - **Copy / Paste / Reset (`#cprModal`)**: Yalnızca **`PEQ`**, **`GATE`** ve **`COMP`** görünümlerinde aktiftir (çift tıklama, sağ tıklama veya üst başlıktaki `⋮` butonu ile açılır). `CH VIEW`, `PREAMP`, `SENDS` ve `AUTOMIX` ekranlarında canlı sahne güvenliği nedeniyle kapalıdır.
   - **Birleşik Kanal Mute**: Bir kanalın tüm çıkışlarda (LR, BUS 1–6, FX 1–4) tek ortak `MUTE` durumu vardır (`c.mute`, `/ch/XX/mix/on`). Fader seviyeleri bağımsızdır, ancak kanal mute etiketi her zaman `MUTE` olarak kalır (`SEND`/`OFF` kullanılmaz).
   - **Olmayan Alanları Gizle**: Çıkış kanallarında (`LR`, `BUS 1–6`, `FX1–4 SEND`, `FX1–4 RET`) donanımda bulunmayan işlem blokları sol menüde ve içerikte gri/pasif yapılmaz, tamamen gizlenir (`display: none`). Çıkışlarda `CH VIEW` yoktur; `PREAMP` etiketi `CONFIG` olur.
   - **Varsayılan İsimlendirme**: Ana çıkış adı sade **`LR`** olarak kullanılır. Kanal veya çıkış adı boş bırakılırsa otomatik varsayılanına döner (`CH01..16`, `AUX IN`, `BUS 1..6`, `FX1..4 RET`, `FX1..4 SEND`, `LR`). FX faderlarında efekt adı (`easyVERB` vb.) yazılmaz.
5. **Doğrulama & Eşitleme Disiplini**:
   - JS sözdizimi kontrolü (Node yüklü makinelerde): `node --check www/modules/<dosya>.js`
   - Android varlık eşitleme:
     - Node/Capacitor olan makinelerde: `node node_modules/@capacitor/cli/bin/capacitor sync android`
     - Node olmayan Windows makinelerinde: `Copy-Item -Path "www\*" -Destination "android\app\src\main\assets\public\" -Recurse -Force` + `www/sw.js` `CACHE` sürümünü artır.
   - Her görsel değişiklikten sonra yerel sunucuda (`1280x800`) tarayıcı ile test edilip ekran görüntüsü kontrol edilir.

---

## 3. Gerçek Behringer XR18 Donanım & OSC Kuralları

- **Giriş Kanalları (17 Kanal)**:
  - `0..15`: 16 mono Mic/Line kanal (`/ch/01` .. `/ch/16`, kaynak `/ch/XX/config/insrc`).
  - `16`: Tek stereo **`AUX IN`** (`/rtn/aux`, fiziksel `LINE 17/18` ↔ `USB 17/18 ST` anahtarı `/rtn/aux/config/rtnsw`, mute grubu `/rtn/aux/grp/mute`, stereo metre `/meters/1` indeks 16 & 17 peak birleşimi). Ayrı CH17 ve CH18 yoktur.
- **Resmi 4 Segmentli XR18 Fader Eğrisi**:
  - `+10 dB = 1.0`, `0 dB = 0.75`, `-10 dB = 0.50`, `-20 dB = 0.375`, `-30 dB = 0.25`, `-60 dB = 0.0625`, `-∞ = 0.0`.
- **Çıkış İşleme (Output DSP) & FX Mimarisi (Behringer / Midas Standardı)**:
  - **`LR` & `BUS 1–6`**: 6 bantlı PEQ (`B1..B6`, HPF yok), Dynamics/Comp, FX Insert, Pan/Config (Gate ve Automix yok).
  - **`FX1–4 SEND` (`/fxsend/1..4`)**: Efekt motoruna giriş gönderimi — EQ/Gate/Comp yoktur; `CONFIG` ekranında bağlı efekt bilgisi + `FX RACK` ve `FX RET` geçiş tuşları yer alır. Tüm katmanlarda ortak ana gönderim faderı olarak davranır (varsayılan `0.0 dB`).
  - **`FX1–4 RET` (`/rtn/1..4`)**: Stereo efekt dönüşü — 4 bantlı PEQ, Pan, LR ataması ve `BUS 1–6` gönderimleri (`/rtn/X/mix/01..06/level|on|tap`) vardır; Gate/Comp/Automix ve Return→FX Send çapraz matrisi yoktur. Varsayılan olarak `-∞ dB` ve `MUTE` başlar; `BUS 1–6` seçiliyken Bus başına bağımsız FX Return seviyesi/mute ayarı yapılabilir.
- **Gate & Comp Sidechain/Key Kaynakları**:
  - Tam 23 XR18 kaynağı (`0=SELF`, `1..16=CH01..CH16`, `17..22=BUS 1..6`, `KEY_SRC_MAP` / `KEY_SRC_REV`).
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
- [x] **Processing → `CH VIEW`, `PREAMP/CONFIG`, `PEQ`, `GATE`, `COMP`**:
  - **PEQ**: Bağımsız bant sürükleme (`bandGainAt`), ayrık kesikli buz-mavisi HPF eğrisi, giriş/FX Ret için 4 bant ve `BUS 1–6`/`LR` için gerçek **6 bantlı PEQ** matrisi.
  - **GATE**: 3 sütunlu tek ekran tasarım (5 XR18 modu `EXP2/3/4`, `GATE`, amber `DUCKER`, 23 kaynaklı `SIDECHAIN/KEY`, interaktif transfer eğrisi + GR metre, Preamp stili kompakt sürgüler + Reset).
  - **COMP**: 3 sütunlu tek ekran tasarım (2. sayfa tek ekranda birleştirildi; `COMP/LIMIT`, `HARD/SOFT`, `PEAK/RMS`, `LIN/LOG`, 23 kaynaklı `SIDECHAIN/KEY`, gerçek Soft-Knee/Limiter transfer eğrisi + GR geçmiş grafiği + dikey GR metre + 7 kompakt sürgü + Reset).
  - **Copy / Paste / Reset (`#cprModal`)**: `PEQ`, `GATE`, `COMP` üzerinde aktif.
- [x] **Processing → `SENDS`**: 3 sütun kompakt düzen, 4 segmentli XR18 eğrisi, tap çarkı, Stereo Bus Link & Pan, birleşik kanal MUTE.
- [x] **Processing → `AUTOMIX`**: 16 kanal (`CH 1–8` / `CH 9–16`), bağımsız `X` / `Y` anahtarları, `/meters/7` uyumlu 60fps metre, çift yönlü ağırlık kaydırıcısı.
- [x] **Alt Fader Bankası, Sol Alt Menü (`#railBot`) & Şerit Anatomisi**:
  - Dikey okunaklı kanal kodu (`.chid`), ortalanmış `12 dB` Comp `GR` çubuğu, kutu üstünde beyaz/kırmızı `G` harfi + aç-kapa Gate kutusu, sadece atanınca görünen siyah kutu içi bold olmayan beyaz/kırmızı `DCA` ve `MG` rozetleri.
  - **`MIX`**: Yalnızca `BUS 1–6` ve `LR` (`xr18Driver.mixLayerIds` ile çoklu miksere hazır).
  - **`FX`**: Önce 4 Return (`FX1..4 RET`, varsayılan `-∞` & `MUTE`, Bus SOF destekli), sonra 4 Send (`FX1..4 SEND`), tümü mor tema.
  - **`MG`**: Fadersiz akıllı Mute Group kartları (`MUTE`, canlı üye etiketleri, `⚙ DÜZENLE` / `◀ PROCESSING'E DÖN`).
  - **`DCAs`**: Çift alt buton (**`SPILL`** + **`⚙ DÜZ` / `◀ DÖN`**) ve üst DSP alanında açılan inline grup düzenleyici (`#v-grpedit`).
- [x] **Qu-MixPad Stili 2 Sütunlu Sağ Dock (`--right-dock: 164px`)**:
  - **İç Sağ Üst (`#masterTop`)**: Uzun segmentli LED **Stereo `L / R` Çıkış Metresi** (ortada `+6.. -48` dB cetveli, peak-hold çizgileri, kırmızı `PK` klip ışığı, `PAFL` aktifken otomatik PAFL kaynağını gösterir) + `PAFL` ve `SOF` düğmeleri.
  - **İç Sağ Alt (`#master`)**: Seçili çıkışa göre renklenen sade Master Fader (`LR` mavi, `BUS` amber, `FX SND` mor, `FX RET` eflatun), tam boy dB cetveli ve Comp GR göstergesi.
  - **En Sağ Dikey Şerit (`#mixRail`)**: Tam boy 15 dokunmatik buton (`LR`, `BUS 1..6`, `FX1..4 SND`, `FX1..4 RET`). FX butonlarına çift tıklama üst **FX Rack** ekranını açar; diğer sekmelerden `LR`'ye tıklama `Processing + INPUTS`'a döner.
  - Tüm sekmeler (`Processing`, `Routing`, `FX`, `Scenes`, `Tools`, `Setup`) sağ dock ile çakışmasız hizalandı.
- [x] **Routing (`I/O PATCH`, `CUSTOM LAYER`, `DCA / MUTE GRP`)**: Tek stereo `AUX IN (17/18)`, kalıcı `AUX OUT 1–6` tap noktaları, `CUSTOM LAYER` için sınırsız `＋ BLANK` ayırıcılar ve `localStorage` kalıcılığı.

---

## 5. Kaldığımız Yer & Sıradaki Adımlar

Bir sonraki oturumda **ana sekmeleri sırayla XR18 gerçek donanımı ve sahne UX'i açısından inceleyip iyileştirmeye** devam edeceğiz:

1. **Sıradaki İlk Ekran → `FX` Rack (`www/modules/fx.js` & `fx.css`)**:
   - Kullanıcıya önce mevcut `FX` ekranının analizi ve iyileştirme önerileri sunulacak, **onay alındıktan sonra** kodlanacak.
   - XR18 4 FX slotu (`/fx/1..4/type`, `/fx/1..4/par/01..64`, `/fx/1..4/source/l|r`, `/rtn/1..4/...`, insert vs send routing) uyumu kontrol edilecek.
2. **`Scenes` (`www/modules/scenes.js`)**: XR18 snapshot (`/-snap/...`), recall safe ve sahne yönetimi uyumu.
3. **`Tools` (`www/modules/tools.js`)**: RTA, osilatör (`/config/osc/...`), feedback/ölçüm araçları.
4. **`Setup / Access` (`www/modules/settings.js`)**: Ağ/OSC ayarları, kiosk/rol yetkileri, gerçek tablet testi ve APK derleme.
