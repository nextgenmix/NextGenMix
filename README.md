# NextGen Mix — Çoklu Dijital Mikser Dokunmatik Tablet Kontrol Uygulaması

**Behringer XR18 / MR18**, **Behringer X32 / M32** ve **Allen & Heath Qu-24** dijital mikserler için geliştirilen **Android Capacitor 6** tabanlı profesyonel dokunmatik kontrol uygulaması.

---

## Mimari

| Katman | Görev |
|--------|-------|
| **`www/`** | Dokunmatik HTML/CSS/JS arayüzü (`Processing`, `Routing`, `FX`, `Meters`, `Scenes`, `Tools`, `Setup`, `Access`) |
| **`www/modules/state.js`** | Merkezi mikser durumu & dinamik mikser ölçekleme motoru (`NG.getMixerCaps`, `NG.applyMixerLayout`: XR18 `17 CH / 6 Bus` ↔ X32 `40 CH / 16 Bus / 8 FX / 8 DCA / 6 MG` ↔ Qu-24 `27 CH / 11 Mix+Grp+Matrix / 4 FX / 4 DCA / 4 MG`), Custom Layer `localStorage` kalıcılığı |
| **`www/modules/i18n.js`** | 5 dilli canlı çeviri motoru (**`EN` varsayılan**, `TR`, `DE`, `ES`, `FR`, `ngmix_lang`), pro-audio teknik kısaltmalarını uluslararası standartta korur |
| **`www/modules/osc.js`** | Saf binary OSC encode/decode ve sürücü kayıt defteri (`NG.Drivers`) |
| **`www/modules/drivers/xr18-driver.js`** | Behringer XR18 / MR18 tam çift yönlü UDP OSC (`10024`) sürücüsü (4 segmentli fader eğrisi, ters-logaritmik PEQ Q, 6 bantlı Output PEQ, 23 kaynaklı Gate/Comp Key, 4 HW DCA, Solo/Monitör, Ultranet P16, 58 FX + 64-par senkron, 64-Snapshot, Sample Rate, canlı metre/RTA/Automix çözücüsü) |
| **`www/modules/drivers/x32-driver.js`** | Behringer X32 / M32 tam çift yönlü UDP OSC (`10023`) sürücüsü (`32 CH + 8 Aux In`, `16 MixBus`, `/main/st`, `8 HW DCA`, `6 Mute Group`, `8 FX` + bağımsız `L/R` kaynak, `AES50 A/B` Stagebox, `Card/Dante`, `Ultranet P16`, Clock Sync `/config/sync/source`, `handleMeterPacket` `/meters/0`, `/meters/1`, `/meters/2` & `/meters/15` 100-bant RTA, `/config/chlink` & `/config/buslink`, `applyParameter` canlı RX senkronu) |
| **`www/modules/drivers/qu24-driver.js`** | Allen & Heath Qu-24 çift kanallı sürücü: **MIDI-over-TCP (`51325`)** + **Native `TCP 51326` & `UDP 49152/49153`** (`24 Mono + 3 ST`, `MIX 1–10`, `GRP 1–4`, `MTX 1–4`, **16-bit Native `51326` Qu-Pad fader/send hassasiyeti** + MIDI yedekli, FW v1.95 tam protokol eşleşmesi, tek pakette 25.8 KB `0x06` tam miks + `4×74B` FX bloğu otomatik eşleşme, **88 ROM FX preseti + 5 motor canlı Expert parametreleri**, canlı **31-bant Stereo RTA**, giriş/çıkış metreleri + Comp GR, **16-CH AMM** kontrol & metre, gerçek **4-bant PEQ** & **28-bant GEQ**, **Ducker**, **Input Source Local/dSNAKE/USB + Qu-Drive/USB-B**, canlı **dSNAKE IN 1–24 & OUT 1–12 Patch**, **Dahili Signal Generator**, Delay, 4-Tip Comp, **100 Sahne**, Fabrika/User kütüphaneler) |
| **`www/modules/rta-spectro.js`** | Miksere uyarlı 31/100-bant RTA (net dB & Hz eksenli) + ikili **`Left | Right` Stereo Spectrogram** (`Colour Scale`, `Sensitivity: Low/Med/High`, tablette varsayılan `İKİSİ` bölünmüş görünüm), `⚙ RTA` penceresi ve XR18/MR18 Bus/LR **`PEQ / GEQ / TEQ`** |
| **`www/modules/xr-dsp-plus.js`** | XR18/X32 Sends **`ALL CH` kilidi + Tap Matrisi**, Comp Knee `0–5` / `AUTO TIME` / `Lin-Log` / `Peak-RMS`, Gate `Ducker` ve Gate/Comp canlı SVG **Sidechain Filter** + 5 enstrüman preseti |
| **`www/modules/meters-utility.js`** | Üst menüde global Qu-Pad tarzı **`Meters`** ekranı (`PEAK TUT` + `↺ PEAK SIFIRLA`, mikser bazlı eksiksiz şeritler) ve **`🧰 UTIL`** yüzer hızlı erişim çekmecesi |
| **`www/modules/license.js`** | Çevrimdışı cihaz-kilitli **ECDSA P-256** lisans doğrulama (`NG.License`, Android `NativeLicense` & Web Crypto uyumlu) |
| **`www/modules/mixer-bridge.js`** | `/xinfo` UDP & TCP `All Call` + Qu-24 Native `51326`/UDP eşlikçi akışı, lisans kilidi, çoklu-mikser UDP broadcast ağ tarama (`10024` XR18, `10023` X32, `51320` A&H `"Qu Find"`), Watchdog, 2 dalgalı sync, throttle, echo-guard, Kiosk/Yetki OSC/MIDI kilidi, paket aralıklı `Push Show to Mixer` ve canlı TX/RX trafik monitörü |
| **`android/.../MainActivity.java`** | `NativeUdp` (`DatagramSocket` RX/TX, `getLocalPort`, 30Hz Qu-24 UDP metre sınırlayıcı, broadcast tarama, `MulticastLock`, `WifiLock`, `KEEP_SCREEN_ON`) + `NativeTcp` (eşzamanlı `51325` MIDI + `51326` Native TCP) + `NativeLicense` (`ANDROID_ID`, Java `SHA256withECDSA`, `SharedPreferences`) |

Tablet aynı Wi-Fi üzerindeki miksere **doğrudan UDP OSC (`10024` XR18 / `10023` X32) veya TCP `51325/51326` + UDP (Qu-24)** ile bağlanır; masaüstü aracı gerekmez:

```text
[ Android Tablet APK (NativeUdp + NativeTcp + NativeLicense) ] <--UDP/TCP--> [ XR18 / X32 / Qu-24 ]
```

Masaüstü tarayıcıda açıldığında `NativeUdp` bulunmadığı için uygulama otomatik **DEMO modda** çalışır.

---

## Tamamlanan Özellikler

### 1. Processing & Qu-MixPad Stili Sağ Dock
- **2 Sütunlu Sabit Sağ Dock**: Stereo `L / R` segmentli LED çıkış metresi (`PAFL` otomatik geçişli + `SOF`), içinde canlı stereo **`L | R`** sabit dB ölçekli çubuklar ve uzatılmış **`C`** Kompresör GR göstergeli bağımsız Master Fader (`108 px`) ve 15 tuşlu dikey `LR / BUS 1–6 / FX1–4 SND & RET` seçicisi.
- **Alt Fader Bankası**: `INPUTS` (`CH01–16` + `AUX IN`), `MIX` (`BUS 1–6` + `LR`), `FX` (`FX1–4 RET` & `SEND`), fadersiz akıllı `MG` kartları, `DCAs` + canlı **`SPILL`** + inline grup düzenleyici (`#v-grpedit`), `CUSTOM 1–3`. Sabit tam ölçekli dB renk geçişli (`yeşil → amber → kırmızı`) sinyal çubukları ve `C` etiketli uzatılmış Kompresör GR (`70 px` kanal / `96 px` Bus & LR).
- **DSP Ekranları & Birleşik `MIXER` Şeridi**: Doğrudan birleşik konsol şeritli **`MIXER`** görünümü (`Preamp/Gate/PEQ/Comp/Sends` canlı önizleme), `PREAMP / CONFIG` (X32 dokunmatik `SOURCE + ⇄ SWAP`, Qu-24 tek akıllı `GAIN/TRIM` + `DIRECT OUT` + `OUTPUT DELAY 0–170 ms` + 2×2 Insert FX), **4/6 bantlı PEQ + 2D Canvas 64-bant dikey RTA + İki Parmak Pinch-Q / Tekerlek Q + Qu-24 çıkış içi gömülü 28-bant çizilebilir GEQ (`31.5 Hz – 16 kHz`) & gerçek 31-bant RTA**, 3 sütunlu **GATE**, 3 sütunlu **COMP** (Qu-24 4-tip dahil), Qu-24 ayrı **DUCKER** (`SINGLE | GANG`), miksere uyarlı **SENDS** (Qu-24 `MIX 1–10 · GRP · FX`, X32 `MIXBUS 1–16 · FX`, XR18 `BUS 1–6 · FX`), **AUTOMIX / AMM** (XR18 16-CH X/Y · X32 8-CH X/Y · Qu-24 16-CH Tek Havuz `±15 dB Priority` + canlı `7f 28` metre) ve **`PEQ / GATE / COMP` Copy / Paste / Reset**.
- **Yüksek Hızlı GPU Dokunmatik Motor (`v91–v132`)**: Saf GPU `translate3d` fader sürükleme, GPU `scaleY` sabit dB metreler (sıfır `clip-path`), 2D Canvas 64-bant `PEQ RTA` (X-Air Edit uyumlu `-66..-6 dBFS` max-pool ölçek + `RTA POST/PRE`), görünür-ekran odaklı `NG.renderAll`, kapalı ekranlarda otomatik duran `requestAnimationFrame` döngüleri, `perf-audit` ölü kod/hot-path denetçisi, **v108 Qu-24 driver senkron düzeltmeleri**, **v109–v110 XR18V2 (FW 1.19) canlı harita doğrulaması & tam protokol kapatma** (`/meters/4` canlı RTA100 + `cmdRtaSource` `Main LR=27 / Bus=21..26` + `RTA POST/PRE`, `/meters/1` gerçek Main LR `36–37` + FX Send + Solo, ters-log PEQ Q, tam Bus/LR/FX PEQ+Comp senkronu, 4 HW DCA, Solo/Kulaklık, Ultranet P16, 58 FX + 64-par senkron, 24 fabrika FX preseti, `/rtn/aux/preamp/rtnsw` & `/ch/XX/preamp/rtnsw`, gerçek 4-segment fader eğrisi ve sıçramasız `GÖRECELİ` dokunmatik hassasiyet çarpanı `0.45x–1.0x`), **v110 Python-Scraper seviyesinde tam harita kazıyıcı** (XR18/X32 A–Z tarama + Retry, Qu-24 `51326`/`51325` tüm FX & kütüphane + kayıpsız tekil çerçeve dökümü, `EKSİK / UYUMSUZ` analiz, X32 `handleMeterPacket`/`applyParameter` & Android 10+ `FileBridge` düzeltmeleri), **v111–v113 çoklu-mikser sağlamlaştırma & saha cilaları** (gerçek donanım PAFL/Solo, çoklu-mikser Show/FX/X32/Qu-24 köprü genişletmeleri, sıfır native `<select>`, tek kaynak mikser seçici, Android Türkçe klavye IP nokta düzeltmesi, `icon-512.png` tabanlı özel Android APK ikonu, büyütülmüş `dt-cta` kazıyıcı butonları), **v114 iki kademeli PEQ & hızlı kanal atlama** (normal 50/50 modda 0 px fader kaybıyla seçili tek bant ferah kontrolleri, `▾ TÜM BANTLAR` geniş modda 4/6 bant kartları + ~44 px tek satır kanal isim şeridi + X32/Qu-24 hızlı atlama), **v115 şerit tipografi, hizalama & güvenli Tap/Drag kanal seçimi** (şeritlerde bold olmayan standart sans-serif tipografi, metre çubuğunun dış kenarına alınmış dB ölçeği & `0 dB` etiketi, `MG`/`DCA` rozetlerinden ayrılıp aşağı hizalanmış Comp/Gate GR göstergeleri, hafif büyütülmüş `MUTE` butonu ve faderı zıplatmayan `< 6 px` Tap vs. `>= 6 px` Drag güvenli kanal seçimi), **v116 uygulama geneli global bold temizliği** (tüm CSS/SVG/Canvas/inline stillerde `600–900/bold` temizliği, `400/500` ağırlıklı standart `Roboto` sistem tipografisi, `tabular-nums` sayısal okuma ve `+0.5 px` minimal mikro-metin telafisi), **v117 ekranda fader sayısı seçici (`8 · 10 · 12`, varsayılan `10`)** (`Setup → SYSTEM SETUP` içinde kalıcı 3'lü dokunmatik seçici, sabit `26 px` fader başlığıyla şişmeden genişleyen şeritler ve aktif sayıya göre dinamik `#peqJumpBar` blokları), **v118 bold'suz punto/kontrast ince ayarı & dinamik senkron metni** (şerit `.sname` + Geniş PEQ alt isim şeridi `12 px` & `ellipsis`, FX send şeritleri, Preamp/Routing alt etiketleri ve Tools/Setup açıklama satırlarında `+1/+2 px` okunabilirlik iyileştirmesi + `ÇİFT YÖNLÜ SENKRON` açıklamasında aktif mikser adının 5 dilde dinamik gösterimi), **v119 X32 Automix çift yönlü RX/senkron, Show Push AMM & PEQ tarzı genişletilebilir PRO AMM paneli** (X32 `/config/amixenable/X|Y` & `CH 1–8` `automix/group|weight` tam senkron, `pushShowToMixer` AMM ağırlık/grup gönderimi, `tick()`'e 0 yük ekleyen olay tabanlı **Follow Fader**, **Mute → Auto-Out**, **Moderatör (Chairman) Önceliği** ve **3 Hızlı AMM Profili (`KÜRSÜ`, `PANEL`, `SORU-CEVAP`)** + `#center.ax-expanded` geniş panel), **v120 ortak genişletilebilir DSP çekmece standardı & fiziksel PEQ sürgü tutma tuşları** (`--exp-drawer-h` / `--exp-strip-h` ile PEQ ve PRO AMM geniş çekmecelerinde ortak yükseklik ve `44 px` alt şerit hizası, ferahlatılmış parmak dostu PEQ 4/6-bant ve PRO AMM butonları, tüm normal & geniş PEQ `FRQ/Q/dB` sürgülerinde canlı `.peq-thumb` fiziksel tutma tuşları), **v121 aktif menü/sekme parlak kenarlık + hafif iç ışık vurgusu, sıcak akkor-sarı PAFL rengi & sağ Master fader altı hedef-duyarlı PAFL + tam genişlikte üst SOF** (`#tabs .tab.on` & `.rb.on` bold'suz parlak kenarlık + iç ışık, `.strip .pafl.on` & `#mPafl.on` sıcak kehribar PAFL, `#master` en altına taşınan `main/bus/fxret/fxsend` hedef-duyarlı `#mPafl` + tam genişlik `#sendsFdr`), **v122 tam çift yönlü Channel/Bus Stereo Link senkronu, X32 Swap/Source 8-sütun kompakt ızgara & gerçek mikser LR/Bus metre/RTA düzeltmeleri** (Channel/Bus link açılış eşitleme + canlı delta fader/mute/PAFL/DSP senkronu + X32 `/config/chlink` & `/config/buslink`, X32 `wide-x32` 8-sütun kaynak/swap modalı, X32 `/meters/2` & `/meters/15` 100-bant RTA, XR18 `/meters/2` + otomatik float/int16 blob çözücü + `/meters/1` Main LR `36–37`), **v123 Android 4 kademeli akıllı geri tuşu, arka plan Smart Sleep / Instant Wake pil koruması, Tablet & Telefon Sahne Kilidi, telefon yüzen dB baloncuğu ve dokunsal titreşim** (`NativeApp` + `OnBackPressedCallback` + Java arka plan metre filtresi, Smart Sleep hafif keep-alive / anında delta sync uyanma, `#stageLockBtn` yanlış dokunuş koruması, `#phFaderHud` telefon yüzen dB göstergesi ve `NG.haptic` Unity/MUTE/PAFL titreşimi), **v124 Android internetsiz sahne Wi-Fi `bindProcessToNetwork` kilidi, `setTextZoom(100)` WebView ölçek koruması, `FileBridge.shareFile` Show paylaşımı, fiziksel ses tuşu koruması / `±0.5 dB` ince fader kontrolü ve sahne ekran parlaklık ayarı** (`ConnectivityManager` Wi-Fi zorlama + `onNativeWifiChanged`, `Scenes → 📤 PAYLAŞ`, `dispatchKeyEvent` ses tuşu kontrolü + `Setup → SYSTEM SETUP` ses tuşu & `OTO / 15%–100%` parlaklık kontrolleri), **v125–v131 `MIX KING 2.0` izole 2.5D arcade modülü** (`www/modules/mix-king/`, Strikers 1945 metalik sprite motoru, 5 karakteristik 2-fazlı boss, çok dilli espirili zorluk & rütbeye özel silahlar, göreceli dokunmatik + `🕹️` opsiyonel 4 yönlü sanal D-Pad, Punk Centurion Scutum direnci & `%25 HP` Eyes Peak Overload + High Score rütbe rozeti), **v132–v134 Qu-24 (FW v1.95) tam donanım kapatma** (4-adımlı gerçek PEQ NRPN + gerçek `VX` Send hedefleri, **16-bit Native `51326` Qu-Pad fader/send hassasiyeti** + MIDI yedekli, çift yönlü **dSNAKE IN 1–24 & OUT 1–12 X-Matris**, **Dahili Signal Generator (`f7 17 15`)**, `4×74B` FX otomatik eşleşme ve `0xFE` filtreli FX Kazıyıcı) ve Android `Immersive Sticky` + kamera çentiği (`safe-area-inset`) tam ekran desteği.
- **Simetrik Üst Menü & Eşit Fader Ufku**: Üst sekmeler ana çalışma alanının tam ortasında hizalıdır; `Processing`, `Routing → Custom Layer` ve `FX Rack` alt fader panelleri aynı yükseklikte (`~350 px`) hizalıdır.

### 2. Routing (Varsayılan `I/O PATCH` · Ortak Matris Felsefesi)
- **I/O PATCH (XR18)**: `CH01–16` + tek stereo `AUX IN (17/18 ST)`, `AUX OUT 1–6` & `MAIN L/R` kaynak + 10-adımlı tap seçici, `USB 18x18 SENDS` ve **`ULTRANET P16 (1–16)`** kaynak/tap yönlendirme.
- **I/O PATCH (X32 / M32 Pro)**: Ortak nokta-matris (`● MATRİS | ☰ BLOK SEÇ` + `🔓 PATCH AÇIK / 🔒 KİLİTLİ`) destekli 4 sekme — **`INPUTS (1–32 CH)`**, **`STAGEBOX AES50 A/B`**, **`CARD / DANTE`** (`X-USB | X-DANTE | X-LIVE | X-MADI`) ve **`ULTRANET P16 (1–16)`** (2 banka).
- **I/O PATCH (Allen & Heath Qu-24)**: 4 sekmeli tam yönlendirme — **`INPUT SOURCE`** (3×9 eşit bloklu `CH1–24 · ST1–3` `LOCAL | dSNAKE | USB` + gerçek `51326` kontrol), **`dSNAKE IN (1–24)`** (24×24 amber X-Matris), **`dSNAKE OUT (1–12)`** (12×20 cyan X-Matris + `ALT OUT` / `AES OUT`) ve **`Qu-DRIVE 18-CH`** (çift dokunma korumalı `● REC`, `PLAY / PAUSE / STOP` & VSC).
- **CUSTOM LAYER**: Sürükle-bırak fader dizilimi, sınırsız `＋ BLANK` ayırıcı ve `localStorage` kalıcılığı.
- **DCA / MUTE GRP**: XR18'de 17 kanallı (`4 DCA / 4 MG`), X32'de 40 kanallı (`8 DCA / 6 MG`), Qu-24'te 27 kanallı (`4 DCA / 4 MG`) hızlı atama matrisi.

### 3. FX Rack & FX Kütüphanesi (`www/modules/fx.js`, `fx-library.js`)
- **58 Gerçek XR18 / X32 Efekti + 88 Presets & 5 Motorlu Qu-24 iLive RackExtra FX Kütüphanesi**: XR18/X32 için tüm `0..59` efekt motorları (58 efekt) ve `par/01..64` tam senkron; Qu-24 seçiliyken 5 gerçek motor (**`SMR`**, **`GATED`**, **`TAP DELAY`**, **`ADT`**, **`MOD`**) altında **88 fabrika ROM FX preseti** ve `F7 1B 1A 06` üzerinden çift yönlü canlı **Expert** parametreleri.
- **X32 8 FX Slotu (`FX 1–4 SND/INS | FX 5–8 INS L/R`)**: `FX 1–4` için bağımsız dokunmatik **`L / R`** Bus kaynak seçici (`/fx/1..4/source/l|r`) ve 4 banka kanal fader (`CH 1–8 .. 25–32`); `FX 5–8` için gerçek donanım **`INSERT ONLY (L/R)`** desteği + `1–16 | 17–32` kanal Insert banka seçici.
- **📚 FX LIB (Hazır Saha FX & Kullanıcı FX Kaydı)**: 24 hazır sahne FX preseti (*Solist Sıcak Hall*, *Türkü/Bağlama Plate*, *Koro Doğal Oda*, *Snare Gated Verb*, *1/8 Dotted & Slapback Delay*, *Vokal Delay+Chamber Combo*, *LA-2A*, *1176 FET*, *Wave Designer*, *Pultec EQ1*, *Sound Maxer*, *Combinator*, *Master Glue*, *DeEsser* vb.), aktif FX slotunun tüm parametrelerini (31-bant GEQ dahil) isim & saha notuyla kaydetme, aç-kapa yapmadan **`◀ FX1..FX8 ▶`** slot değiştirme, JSON Export/Import & Undo.
- **23 Canlı 60fps Canvas Animasyon**, büyütülmüş fırçalanmış metal LED halkalı encoder'lar, belirgin gömülü `SELECT FX`, tek `⚙ FRONT PANEL` geçişi, `FX ACTIVE / FX MUTE / RESET` kısayolları ve **31 bant çizilebilir GEQ + canlı RTA** (`SIDE A/B` dokunmatik yüzer hedef penceresi, `LINK A=B`, `FLAT 0 dB`).
- **Gerçek `SEND | INSERT` + Dual A/B Insert** dokunmatik hedef ızgarası ve yalnızca 4 tempo efektinde açılan koşullu **`⏱ TAP · BPM`**.

### 4. Global Qu-Pad Tarzı `Meters` & `🧰 UTIL` Yüzer Çekmece (`www/modules/meters-utility.js`)
- **Üst Menü `Meters` Ekranı**: Üst, sol ve sağ menüleri kapatmadan ana alanda açılan renk kodlu standart şeritler (`112 px`, `7 px` sinyal + `2.5 px` GR + fader konum çizgisi + `Mute` / `G-C` LED / özel etiket / `PAFL-SOLO`, **`PEAK TUT`** + **`↺ PEAK SIFIRLA`**). Her mikser yalnızca kendi donanım kanallarını gösterir: **Qu-24** (`CH 1–24`, `ST 1–3`, `FX Ret 1–4`, `Grp 1-2/3-4`, `Mix 1–10`, `Main LR`, `MTX 1-2/3-4`, `PAFL L/R`), **XR18** (`CH 1–16`, `AUX IN`, `FX Ret 1–4`, `BUS 1–6`, `Main LR`, `SOLO L/R`), **X32** (`CH 1–32`, `AUX 1–8` + `BUS 1–16`, `FX Ret 1–8` + `Main LR` + `SOLO L/R`).
- **`🧰 UTIL` Yüzer Hızlı Erişim**: `Buses`, `DCAs`, `User 1/2`, `DCA Spill`, `Clr Solo`, `MG 1–4` ve Snapshot kısayolları.

### 5. Scenes & Evrensel Cue List (`www/modules/scenes.js`)
- **🎭 Cue List**: Canlı sahne barı (`AKTİF`, `SIRADAKİ`, `◀ ÖNCEKİ`, `▶ SIRADAKİNİ YÜKLE`, `▶ ŞİMDİ YÜKLE`, `↩ GERİ AL`, `💾 KAYDET`, `🗑 SİL`, Show süresi), gerçek zamanlı **Crossfade motoru** ve **Auto-Follow** geri sayım.
- **🎬 Scenes**, **🛡 Recall Safe** (satır/sütun toplu seçim), sadeleştirilmiş **💾 Benim Presetlerim** (yalnızca kullanıcının kaydettiği / JSON yüklediği evrensel presetler, blok tikleri, JSON Export/Import ve `📚 PRO LIBRARY & SİHİRBAZI AÇ` tek tık geçişi) ve miksere dinamik **💾 Show / Mikser Dahili Sahne Bankası** (**Qu-24 `1–100` Sahne** · **X32 `1–100` Sahne** · **XR18 `1–64` Snapshot**) + tam JSON yedek (`userLibrary`, `userFxLibrary` & `hwSnapNames` dahil).

### 6. Tools (`www/modules/tools.js` & `rta-spectro.js` · Miksere Dinamik)
- **RTA / SPEC (Özel Sekme)**: Aktif kanal/PAFL göstergesi, miksere göre gerçek bant sayısı (**Qu-24 `31-Bant`** · **XR18 `/meters/4` `100-Bant`** · **X32 `/meters/15` `100-Bant`**) + net dB & Hz eksenleri, pürüzsüz enterpolasyonlu **ikili `Left | Right` Stereo Spectrogram** (`0–8 secs`, orta dikey `Colour Scale -70..+18 dB`, `Sensitivity: Low | Med | High`), `⚙ RTA` ayarları, tablette varsayılan **`İKİSİ`** bölünmüş görünüm (`BAR | L/R SPEC | İKİSİ`), telefonda **`BAR | L/R SPEC`**.
- **AFS (Feedback Avcısı)**: Temiz bar RTA, Peak Hold, `FREEZE`, miksere göre dinamik çıkış hedefleri (`MAIN LR` + `BUS 1–6` / `MIX 1–10`) ve **`⚡ ÖTEN FREKANSI KES`** (XR18/X32 6-bant PEQ, **Qu-24 gerçek 28-bant GEQ**).
- **SIG GEN**: Log frekans kaydırıcısı, canlı dalga formu, `SWEEP`, `MİKSER OSC | TABLET | İKİSİ` çıkış modu ve dinamik çıkış hedefleri.
- **TÖREN / PLAY**: Tablet yerel müzik + ağ PC URL çalar, çift dokunma korumalı **`🔒 TÖREN KİLİDİ`**, çoklu kanal oto-susturma matrisi ve çift dokunma korumalı **Virtual Soundcheck (`USB ↔ ANALOG`)** (`XR18 18-CH` · `X32 32-CH` · `Qu-24 24-CH + ST`).
- **HAT / KABLO**: Gerçek `1 kHz` Loopback Hat Kontrolü + XLR/TRS/TS pin rehberi ve `■ TEST / SES DURDUR`.

### 7. Setup / Access, Çoklu-Mikser Keşfi, `ℹ CİHAZ BİLGİSİ`, Kiosk & Lisans (`www/modules/settings.js`, `i18n.js`, `license.js`)
- **SYSTEM SETUP**: **5 dilli anlık dil seçici (`EN` varsayılan, `TR`, `DE`, `ES`, `FR`)**, SVG rozetli çoklu-mikser seçici, gerçek XR18 `48 kHz / 44.1 kHz` (`/config/audio/sr`), Keep Screen Awake, Hassas Fader Modu, Çift-Tık 0 dB aç/kapa, Tam Ekran, çift onaylı `FACTORY INIT`.
- **NETWORK & `ℹ CİHAZ BİLGİSİ`**: Çoklu-mikser canlı UDP tarama (`10024` XR18, `10023` X32, `51320` A&H `"Qu Find"` — aynı ağdaki tüm mikserler ayrı kartlarda), doğrudan Android klavyeli `IP ADRESİ` + otomatik `PORT` bağlantısı, son IP kısayolları, XR18'e özel `AP / WLAN` ayarları, canlı **`TX / RX` Trafik Monitörü** ve **`ℹ CİHAZ BİLGİSİ`** (uygulama sürümü/lisans/dil + bağlı mikser bilgileri + **X32 Expansion Card / `● DANTE AKTİF`**, **Qu-24 dSNAKE / Qu-Drive**, **XR18 USB / P16 / AP-WLAN** donanım özeti).
- **SHOW & BACKUP + ÇİFT YÖNLÜ SENKRON (`PULL ↔ PUSH`)**: Gerçek tablet yerel yedek listesi, tüm mikser/Scenes/Cue/kullanıcı profilleri dahil **mikser-uyumluluk korumalı** `.json` Export / Import (yanlış mikser dosyasını yüklemeyi ve donanıma göndermeyi engeller) ve çift dokunma onaylı + canlı ilerleme çubuklu **`📤 TABLETTEN MİKSERE GÖNDER (Push Show to Mixer)`** (`+48V Phantom` korumalı).
- **USER ACCESS (Kafe / Kiosk Yetki Sistemi)**: Çoklu `ADMIN / SENIOR / JUNIOR` profilleri (Ana Admin `1985` asla düşmez/silinmez), kullanıcı bazlı gizlenen ekranlar/DSP/kanallar, **`maxFaderDb` ses tavanı** (UI + OSC), ve DSP'siz sade **Kafe Kontrol Paneli** (`🎸 KONSER BİTİŞİ · AUX HARİÇ SUSTUR` çift onaylı makrosu).
- **🔑 LİSANS**: Çevrimdışı cihaz-kilitli **ECDSA P-256** lisans aktivasyonu (`NGM-XXXX-XXXX` Cihaz Kodu → `NGM1-...` imzalı anahtar; DEMO her zaman açık, gerçek Android UDP bağlantısı lisanslı).

### 8. Cep Telefonu Yatay Modu (`www/modules/mobile.js`, `mobile.css`) & Multi-Touch Fader
- **Gerçek Çoklu Dokunma (Multi-Touch) Faderlar**: `pointerId` izolasyonu sayesinde Android tablet ve telefonda aynı anda birden fazla fader bağımsız ve pürüzsüz kontrol edilir.
- **iPhone SE (`667×375`) Dahil Otomatik & Manuel Telefon Düzeni**: Ekran boyutuna göre otomatik (`≤ 540px` yükseklik veya `≤ 940px` genişlik) ya da `Setup → SYSTEM SETUP → EKRAN DÜZENİ (OTO | TABLET | TELEFON)`; tablet görünümüne (`1280×800`) dokunmaz.
- **Tam Boy Fader ↔ Akıllı 2 Sayfalı DSP**: `🎛 DSP` / `🎚 FADER` geçişi, yalnızca telefonda aktif **`◀ 1/2 ▸`** DSP sayfa okları (`PREAMP`, `PEQ`, `GATE`, `COMP`, `SENDS`), başlık çubuğunda hızlı `PEQ/GATE/COMP IN` bypass, tam boy sağ **Master LR Fader** (kanal içi stereo `L | R` metre + alt `PAFL/SOF`), katlanabilir 2 sütunlu sağ **`MIX ▾`** çekmecesi ve kompakt dokunmatik modal/`Meters`/`Scenes`/`Setup` düzeni.
- **Telefona Özel FX & Sekme Düzeni**: Altta 4 yatay FX Rack slotu, solda **`FX DÜZENLE`** + **`EFEKTİ KANALA UYGULA (1–8 / 9–16)`** dinamik banka seçici, kaydırılabilir 2 sütunlu **Front Panel**, dengeli `Routing → Custom Layer`, tam boy `Recall Safe`, taşmasız `Show` ve `Tools` ekranları.

### 9. Pro Channel Library (`LIB`) & Akıllı Sahne / Akustik Bateri Sihirbazı (`channel-library.js`, `stage-wizard.js`)
- **Tek Merkezli Dokunmatik `📚 LIB` Penceresi (Sıfır `<select>`)**: Processing sol rayındaki Qu-24 tarzı yuvarlak `LIB` tuşundan açılır; aç-kapa yapmadan **`◀ [CH01 ▾] ▶`** + yüzer kanal grid'i ile kanal değiştirir, canlı SVG EQ önizlemesi ve saha/mikrofon notları sunar.
- **6 Evrensel Enstrüman Ailesinde 45 Fabrika Kanalı + 24 Tek-Blok (`Gate / Comp / PEQ`) Şablonu**: `Vokal & Konuşma`, `Akustik Bateri`, `Perküsyon & Vurmalılar`, `Telliler & Yaylılar` (*Kontrabas 120 Hz wolf-note notch*, *Dombra*, *Balalayka*, *Sitar*, *Bağlama*, *Ud*, *Kanun*, *Keman/Kemençe* dahil), `Üflemeliler` ve `Tuşlular & Playback`.
- **🥁 Özel Akustik Bateri & Sahne Kurulum Sihirbazı**: 6 akordiyon bölümü, `4 / 7 / 11 Mik` tek-tık bateri paketleri, çift Kick + `Snare Bottom (Ø Faz Ters)`, fazla Tom/Zil için otomatik L→R Pan + zil-kesici Gate + 320–420 Hz HPF, bozuk/yedek XLR atlama, çevrimdışı akustik çakışma önleme (*Gitar+Kemençe+Cajon*, *Kick+Bas*, *Kontrabas*, *Koro 3:1*, *Automix X*), dolu kanal uyarısı ve tüm sahne **Geri Al (Undo)**.
- **⇄ Kanal Taşı / Yer Değiştir (Swap / Move / Copy)**: Müzisyen sahne yeri veya bozuk XLR değiştiğinde tüm kanal ayarlarını (`+48V` güvenlik korumalı) saniyeler içinde taşır.

---

## Kurulum, Geliştirme & APK Derleme

```bash
git clone https://github.com/nextgenmix/NextGenMix.git
cd NextGenMix
npm install

# Yerel tarayıcı önizleme (DEMO modu - http://localhost:4173)
npm run www:serve

# Geliştirici statik performans & ölü-DOM denetimi (canlı HUD için Ctrl+Shift+D veya ?diag=1)
node tools/perf-audit.js

# Android projesine eşitleme & Android Studio'da açma
node node_modules/@capacitor/cli/bin/capacitor sync android
node node_modules/@capacitor/cli/bin/capacitor open android
```

> **Android Studio Notu**: Android Studio'da proje olarak kök klasörü değil içindeki **`android/`** klasörünü açıp **Build → Build APK(s)** ile APK alabilirsiniz (`android/app/build.gradle` `proguard-android-optimize.txt` yapılandırması günceldir). Windows'ta Türkçe klasör adları (`Masaüstü` vb.) için `android/gradle.properties` içinde `android.overridePathCheck=true` hazır eklenmiştir.
>
> **Geçici Test Admin & Modüler Tam Harita Kazıyıcı (`www/modules/dev-scraper/`, PIN `2027`)**: Geliştirme/saha testi sırasında modüler `NG.DevScrapers` klasörü yüklenir (`dev-test-bypass.js/.css`, `scraper-xr18.js`, `scraper-x32.js`, `scraper-qu24.js` ve yeni mikserler için referans `scraper-template.js`). Kapalıyken 0 RX tap / 0 bellek yükü ile bekler; LİSANS veya Access PIN'ine **`2027`** girildiğinde XR18 `0..59` FX DNA + round-trip boşluk analizi, X32 `/-libs/ch|fx|r/001..100` kütüphane + 8-slot FX DNA, Qu-24 kayıpsız `51326`/`51325`/UDP ham bloklar (`3000` çerçeve), Otomatik FX1 Fabrika Preset 74B DNA Kazıyıcısı ve 5 gerçek motor (`SMR`, `GATED`, `TAP DELAY`, `ADT`, `MOD`) Canlı Byte-Diff Knob Öğretici + motor tasarım notları açılır ve Android `NativeFile` / paylaşım yedeğiyle `.txt` + `.json` (`Downloads/NextGenMix/`) olarak dışa aktarılır. Son kullanıcı Release APK'sını paketlerken **`www/modules/dev-scraper/` klasörünü ve `index.html`/`sw.js` satırlarını silmeniz** yeterlidir.

### Yerel Lisans Üretimi (Sadece Geliştirici Bilgisayarında)
`tools/license-gen/private.pem` dosyası `.gitignore` ile korunur ve **GitHub'a gönderilmez**.

```bash
# Etkileşimli (veya Windows'ta tools\license-gen\lisans-uret.bat dosyasına çift tıklayın):
node tools/license-gen/issue.js

# Tek satır CLI örneği:
node tools/license-gen/issue.js NGM-7A4F-9C21 --days 90 --tier PRO --name "Universite Kafe"
```
