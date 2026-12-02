# NEXTGEN MIX · MİMARİ VE MODÜL ENTEGRASYON HARİTASI (BLUEPRINT)

## 1. Genel Arayüz Mimarisi (`#app[data-screen]`)
- **Üst Bar (`#masterTop`):** Ekran geçiş butonları (`MIXER`, `METERS`, `ROUTING`, `FX`, `DCA / MUTE`, `TOOLS`, `SETTINGS`) ve Master LR seviye göstergesi.
- **Sağ Master Şeridi (`#master`):** Her ekranda sabit kalan Main LR fader, Mute ve PFL kontrolü.
- **Sol Çift Katmanlı Rail (`.rail-top` & `.rail-bot`):** Aktif ekranın alt menüleri (üst rail) ve o menüye özel hızlı sahne aksiyonları (alt rail).

---

## 2. `TOOLS` Ekranı (`modules/tools.js` & `modules/tools.css`)
Sol üst rail üzerinden **3 ayrı bağımsız menü** olarak çalışır (RTA kaldırıldı):

### A. Menü 1: `REC / PLAY` (`activeTab: "recorder"`)
1. **Multi / Stereo Recorder:**
   - **Butonlar:** `● ARM`, `⏺ RECORD`, `❚❚ PAUSE`, `■ SAVE`, `+ MARK`.
   - **Seçenekler:** Source (`MAIN LR POST`, `MAIN LR PRE`, `2-TRK USB`), Format (`WAV 24-bit / 48kHz`, `WAV 16-bit`, `MP3 320 kbps`).
   - **[BACKEND-HOOK]:** Masaüstü Python servisinde `sounddevice` / USB Audio Interface üzerinden gerçek çok kanallı veya stereo WAV kaydına bağlanacak.
2. **Media / Cue Player & `🔒 TÖREN` (Ceremony Safe Mode):**
   - **Kaynak Seçici:** `LOCAL` (tablet/cihaz içi HTML5 Audio/Video: MP3, WAV, FLAC, MP4) vs `PC` (`MIXER PC (OSC)` — miksere USB ile bağlı uzak PC'deki Python oynatıcıyı yönetir).
   - **`🔒 TÖREN` (Ceremony Safe):** İstiklal Marşı ve protokol törenleri için güvenlik kilidi. Aktifken:
     - `LOOP` ve `AUTO NEXT` zorunlu olarak kapatılır (parça bitince kesin durur).
     - Kazanç (Gain) `-3.0 dB` değerine kilitlenir, diğer parçalara yanlışlıkla dokunma engellenir.
     - `CH1 AUTO-MUTE` aktifse Play basıldığı an kürsü mikrofonunu (`S.channels[0].mute = true` + OSC `/ch/01/mix/on 0`) otomatik susturur, parça bitince geri açar.
3. **Recorded Takes:** Kayıt arşivi, filtreleme (`ALL`, `CANLI`, `PROVA`, `TEST`) ve `LOAD TO PLAYER` ile doğrudan oynatıcıya aktarma.

### B. Menü 2: `SIG GEN` (`activeTab: "siggen"`)
- **SG-48 Fırçalanmış Metal Rack Tasarımı:** Köşe vidalı, LCD ekranlı ve fiziksel basma hisli butonlar.
- **Gerçek Web Audio API Motoru:** Tarayıcı üzerinden anında `SINE`, `PINK` (Pembe Gürültü), `WHITE` (Beyaz Gürültü) ve `SWEEP` üretir.
- **Sağ Panel (`FIELD CALIBRATION MACROS`):** Tek dokunuşla sahne test önayarları (`LINE CHECK 1 kHz`, `SYSTEM ALIGN PINK`, `SUBWOOFER 63 Hz`, `HF DRIVER 10 kHz`).
- **[BACKEND-HOOK]:** OSC üzerinden mikserin dahili osilatörüne (`/config/osc/...`) paralel gönderim yapılacak.

### C. Menü 3: `AFS / CABLE` (`activeTab: "afscab"`)
1. **Feedback Suppressor (AFS · 8-Band Notch):**
   - `SPEECH` / `MUSIC` / `LIVE` modları, `AUTO LEARN`, `CLEAR ALL` ve 8 adet kilitlenebilir (`🔒 LOCK`) dar bant notch filtresi.
   - **[BACKEND-HOOK]:** Yakalanan frekans ve Q değerleri doğrudan mikserin Main LR veya Aux Bus PEQ bantlarına (`/lr/eq/...`) yazılacak.
2. **Touch Cable Probe:**
   - `XLR-3 BAL`, `TRS BAL`, `TS INST` seçimi ve 4 büyük dokunmatik pin testi (`1·GND`, `2·HOT`, `3·COLD`, `S·SHELL`).
   - **[BACKEND-HOOK]:** Aux Out -> Input Ch 1-2 loopback kablosu üzerinden Python FFT/faz analizi ile gerçek süreklilik ve ters faz ölçümü yapılacak.

---

## 3. `SETTINGS` Ekranı (`modules/settings.js` & `modules/settings.css`)
SVG wireframe şablonlarına göre sol rail'den seçilen 4 sekmeli yapı (aktif sekmeye göre ana çerçeve rengi değişir):
1. **`NETWORK & OSC` (Yeşil Çerçeve):**
   - Ağdaki konsolları tarama (`SCAN NETWORK`), cihaz seçimi (XR18 / X32), dokunmatik **0–9 IP/Port Numpad**, OSC senkronizasyon yönü (`2-WAY SYNC`, `READ MIXER`, `WRITE MIXER`) ve Uzak PC köprü adresi.
2. **`ACCESS LOCKS` (Turuncu/Amber Çerçeve):**
   - 3 Kullanıcı Profili (`FOH ENGINEER`, `STAGE / MON TECH`, `PROTOCOL / GUEST`), modül bazlı yetki kilitleri, `CH 1–16` fader/mute kilit matrisi ve sağda dokunmatik **Surface PIN Lock Numpad**.
3. **`SYSTEM SETUP` (Kırmızı Çerçeve):**
   - Konsol modeli seçimi, Sample Rate (`48 kHz`), Tören Modu Kürsü Mikrofonu kanalı (`CH 1–16`), Tablet ekran uyku engelleyici (`KEEP AWAKE`) ve altta 3 büyük aksiyon kartı (`EXPORT .JSON`, `LOAD .JSON`, `ZERO BOARD`).
4. **`SHOW & BACKUP` (Camgöbeği/Cyan Çerçeve):**
   - Tüm sahne ayarlarının (`window.NGState`) tek dosyada `.json` olarak dışa/içe aktarılması ve anlık snapshot kaydı.