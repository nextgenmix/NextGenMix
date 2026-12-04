# NextGen Mix — XR18 Dokunmatik Tablet Kontrol Uygulaması

**Behringer XR18 / MR18** (ve ileride X32/M32, Wing, Flow8, Allen & Heath Qu-24/dLive) dijital mikserler için geliştirilen **Android Capacitor 6** tabanlı dokunmatik kontrol uygulaması.

---

## Mimari

| Katman | Görev |
|--------|-------|
| **`www/`** | Dokunmatik HTML/CSS/JS arayüzü (`Processing`, `Routing`, `FX`, `Scenes`, `Tools`, `Setup`, `Access`) |
| **`www/modules/state.js`** | Merkezi mikser durumu (16 mono kanal + 1 stereo `AUX IN`, çıkış DSP yapıları, Custom Layer `localStorage` kalıcılığı) |
| **`www/modules/osc.js`** | Saf binary OSC encode/decode ve sürücü kayıt defteri (`NG.Drivers`) |
| **`www/modules/drivers/xr18-driver.js`** | Behringer XR18 / MR18 tam çift yönlü OSC sürücüsü, 4 segmentli gerçek fader eğrisi, 23 kaynaklı Gate/Comp Key Source, canlı metre/RTA/Automix çözücüsü |
| **`www/modules/mixer-bridge.js`** | `/xinfo` el sıkışma, UDP broadcast ağ tarama, Watchdog, 2 dalgalı sync, throttle, echo-guard ve kiosk yetki katmanı |
| **`android/.../MainActivity.java`** | `NativeUdp` köprüsü (`DatagramSocket` RX/TX, broadcast tarama, `MulticastLock`, `KEEP_SCREEN_ON`) |

Tablet aynı Wi-Fi üzerindeki XR18'e **doğrudan UDP OSC (10024)** ile bağlanır; masaüstü aracı gerekmez:

```text
[ Android Tablet APK (NativeUdp) ]  <--UDP OSC:10024-->  [ Behringer XR18 ]
```

Masaüstü tarayıcıda açıldığında `NativeUdp` bulunmadığı için uygulama otomatik **DEMO modda** çalışır.

---

## Mevcut Özellikler

### Processing & Qu-MixPad Stili Sağ Dock
- **2 Sütunlu Sağ Dock (Tüm Sekmelerde Sabit)**:
  - **Stereo `L / R` Çıkış Metresi**: Segmentli LED barlar, ortada `+6 / 0 / -6 / -12 / -24 / -48` dB cetveli, peak-hold çizgileri, kırmızı `PK` klip ikazı, `PAFL` aktifken otomatik dinleme kaynağı geçişi, altında `PAFL` ve `SOF` butonları.
  - **Bağımsız Master Fader**: Seçili çıkışa göre renklenen (`LR` mavi, `BUS` amber, `FX SND` mor, `FX RET` eflatun) tam boy dB cetvelli master fader ve Comp GR göstergesi.
  - **15 Tuşlu Dikey Mix/FX Şeridi**: Yukarıdan aşağıya `LR`, `BUS 1–6`, `FX1–4 SND` (tek tık SOF, çift tık FX Rack) ve `FX1–4 RET` (tek tık Return Master & DSP, çift tık FX Rack).
- **Alt Fader Bankası & Sol Alt Katmanlar**:
  - **`INPUTS`**: 16 mono giriş (`CH01–CH16`) + tek stereo `AUX IN (17/18)`; dikey kanal kodu, ortalanmış 12 dB Comp `GR`, kutu üstü beyaz/kırmızı `G` Gate göstergesi ve yalnızca atanınca görünen `DCA` / `MG` rozetleri.
  - **`MIX`**: Sürücü tabanlı ana çıkışlar (`BUS 1–6` + `LR`).
  - **`FX`**: Önce 4 Return (`FX1–4 RET`, varsayılan `-∞ dB` & `MUTE`, Bus SOF destekli), sonra 4 ortak Send (`FX1–4 SEND`).
  - **`MG`**: Fadersiz akıllı Mute Group kartları ve üst DSP alanında açılan hızlı kanal atama düzenleyicisi.
  - **`DCAs`**: 4 DCA faderı, canlı **`SPILL`** görünümü (DCA + bağlı kanallar yan yana) ve hızlı kanal atama düzenleyicisi.
  - **`CUSTOM 1–3`**: Kişiselleştirilebilir fader katmanları.
- **CH VIEW & PREAMP / CONFIG**: Kanal özeti, +48V, faz, HPF, kaynak seçimi (`LOCAL XLR ↔ USB B`, `AUX IN` için `LINE 17/18 ↔ USB 17/18 ST`), Stereo Link, kanal ikonu/rengi/adı, DCA/MG/Custom atamaları, FX Insert ve çıkışlara özel bağlamsal DSP görünümü (`LR`/`BUS` → 6 bant PEQ + Comp + Config; `FX RET` → 4 bant PEQ + Bus Sends + Config; `FX SEND` → FX Rack & Return geçişli Config).
- **PEQ**: Canlı RTA, bağımsız bant eğrileri, ayrık kesikli buz-mavisi HPF eğrisi, giriş/FX Ret için **4 bant** ve `BUS 1–6`/`LR` için gerçek **6 bantlı parametrik EQ** + **Copy / Paste / Reset** penceresi.
- **GATE**: 3 sütunlu tek ekran tasarım; 5 XR18 modu (`EXP 2:1`, `EXP 3:1`, `EXP 4:1`, `GATE`, `DUCKER`), tam 23 kaynaklı `SIDECHAIN / KEY` (`SELF`, `CH01–16`, `BUS 1–6`), canlı transfer eğrisi, GR metre, kompakt sürgüler ve Reset + **Copy / Paste / Reset**.
- **COMP**: 3 sütunlu tek ekran tasarım; `COMP/LIMIT`, `HARD/SOFT`, `PEAK/RMS`, `LIN/LOG`, 23 kaynaklı `SIDECHAIN / KEY`, gerçek Soft-Knee/Limiter transfer eğrisi, GR geçmiş grafiği, dikey GR metre, 7 kompakt sürgü ve Reset + **Copy / Paste / Reset**.
- **SENDS (BUS 1–6 & FX 1–4)**: Resmi 4 segmentli XR18 fader eğrisi, dB cetveli, dokunmatik tap çarkı (`IN/LC`, `PRE-EQ`, `POST-EQ`, `PRE-FD`, `POST-FD`, `SUBGRP`), Sends on Fader (`SOF`), Bus Stereo Link & Pan, hızlı `-∞` sıfırlama.
- **AUTOMIX (16-CH Gain Sharing)**: `CH 1–8` / `CH 9–16` banka görünümü, bağımsız `X` (cam göbeği) ve `Y` (amber) grup anahtarları (`/config/amixenable/X|Y`), `/meters/7` canlı kazanç paylaşım metresi, çift yönlü ağırlık (`WEIGHT`) ayarı ve sessize alınan kanalların havuzdan otomatik çıkarılması.

### Routing
- **I/O PATCH**:
  - `INPUTS (1–16 · AUX)`: `CH01–CH16` Analog/USB seçimi + tek stereo `AUX IN (17/18 ST)` (`/rtn/aux/config/rtnsw`) ve 1:1 `X-MATRİS` görünümü.
  - `AUX / MAIN OUTPUTS`: `AUX OUT 1–6` kalıcı tap seçici (`/routing/aux/01..06/pos`) ve sabit `MAIN OUT L/R`.
  - `USB 18x18 SENDS`: `USB 01–16` + stereo çift `USB 17/18` (`/routing/usb/01..18/pos`).
- **CUSTOM LAYER**: Sürükle-bırak veya tek tıkla fader dizilimi, grupları ayırmak için sınırsız **`＋ BLANK` (Boşluk)** fader şeridi ekleme, `✕` ile tek dokunuşta silme ve `localStorage` kalıcı kayıt.
- **DCA / MUTE GRP**: Canlı üye sayaçlı hızlı atama çubuğu ve 17 kanallı (`CH01–16` + `AUX IN`) matris.

### Sıradaki Ekranlar (Yol Haritası)
1. **FX** (`www/modules/fx.js`) — XR18 4 efekt rafı arayüz & OSC uyumu
2. **Scenes** (`www/modules/scenes.js`) — Snapshot & Recall Safe
3. **Tools** (`www/modules/tools.js`) — RTA, Osilatör & sahne araçları
4. **Setup / Access** (`www/modules/settings.js`) — Ağ/OSC, Kiosk yetkileri & APK release

---

## Yeni Bilgisayarda Kurulum & Geliştirme

### Gereksinimler
1. **Node.js LTS** (20+) veya yerel önizleme için Python 3
2. **Android Studio** (APK derlemek için: Android SDK, SDK Platform 34, Platform Tools)

### Projeyi Çekme ve Çalıştırma
```bash
git clone https://github.com/nextgenmix/NextGenMix.git
cd NextGenMix
npm install
```

### Yerel Tarayıcı Önizleme (DEMO Modu)
```bash
npm run www:serve
# veya Node yoksa:
python -m http.server 4173 --directory www
```

### Android Senkronizasyon ve Studio
`www/` altında yapılan her değişiklikten sonra Android projesine aktarmak için:

```bash
# Linux / macOS / Git Bash:
npm run cap:sync
npm run cap:open

# Windows PowerShell (npx.ps1 engeli varsa):
node node_modules/@capacitor/cli/bin/capacitor sync android
node node_modules/@capacitor/cli/bin/capacitor open android
```

---

## XR18'e Gerçek Bağlantı

1. Tablet ve XR18'i **aynı Wi-Fi ağına** bağlayın.
2. Üstteki mikser çipine dokunun (veya **Setup → Network & OSC**) → **AĞI TARA** ile XR18'i bulun ya da IP adresini yazıp **BAĞLAN**'a basın.
3. Uygulama `/xinfo` el sıkışması sonrası tüm kanal, send, automix ve routing durumunu XR18'den 2 dalgalı tam senkronizasyonla çeker.

---

## Klasör Yapısı

```text
NextGenMix/
  GEMINI.md              Yapay zeka oturum devir ve geliştirme rehberi
  README.md              Proje dokümantasyonu
  package.json           npm / Capacitor betikleri
  capacitor.config.json  Capacitor yapılandırması
  www/                   Uygulama arayüzü (APK web içeriği)
    index.html
    style.css
    sw.js
    manifest.json
    modules/
      state.js
      osc.js
      mixer-bridge.js
      processing.js
      routing.js / routing.css
      fx.js / fx.css
      scenes.js / scenes.css
      tools.js / tools.css
      settings.js / settings.css
      drivers/
        xr18-driver.js
  android/               Capacitor Android projesi (NativeUdp dahil)
  docs/                  Mimari notlar
```
