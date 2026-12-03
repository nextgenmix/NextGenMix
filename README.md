# NextGen Mix — Android (Tablet) Kurulum

XR18 (ve ileride diğer mikserler) için **dokunmatik tablet kontrol**.

## Mimari (neden böyle?)

| Katman | Ne işe yarar |
|--------|----------------|
| **www/** | Dokunmatik HTML/CSS/JS arayüzü (Processing, Routing, FX, Scenes, Tools, Setup/Access) |
| **Capacitor** | Arayüzü gerçek Android APK yapar |
| **modules/osc.js** | Saf binary OSC encode/decode ve mikser sürücü kayıt defteri (`NG.Drivers`) |
| **modules/drivers/xr18-driver.js** | Behringer XR18 / MR18 tam çift yönlü OSC sürücüsü ve canlı metre/RTA çözücüsü |
| **modules/mixer-bridge.js** | Handshake (`/xinfo`), ağ tarama, Watchdog, 2 dalgalı sync, throttle, echo-guard ve kiosk yetki katmanı |
| **android/.../MainActivity.java** | `NativeUdp` köprüsü (`DatagramSocket` RX/TX, broadcast tarama, `MulticastLock`, `KEEP_SCREEN_ON`) |

**Masaüstü Python uygulaması bu Android yolunda kullanılmaz.**  
Tablet, aynı Wi‑Fi’deki XR18’e **doğrudan** konuşur.

```
[ Android Tablet APK (NativeUdp) ]  <--UDP OSC:10024-->  [ Behringer XR18 ]
```

Masaüstü tarayıcıda (`npm run www:serve`) açıldığında `NativeUdp` olmadığı için uygulama otomatik **DEMO modda** çalışır. Android APK içinde `NativeUdp` otomatik algılanır ve gerçek XR18 bağlantısı açılır.

---

## Senin bilgisayarında tek seferlik hazırlık

### 1) Gerekli programlar
1. **Node.js LTS** → https://nodejs.org  
2. **Android Studio** → https://developer.android.com/studio  
   - Kurulumda “Android SDK”, “SDK Platform 34”, “Platform Tools” seçili olsun.
3. (İsteğe bağlı) Kendi tabletin: Geliştirici seçenekleri → **USB hata ayıklama** açık.

### 2) Projeyi aç
Bu klasörü (`NextGenMix`) bilgisayarına kopyala, terminalde:

```bash
cd NextGenMix
npm install
npx cap add android
npx cap sync android
npx cap open android
```

`npx cap open android` Android Studio’yu açar.

### 3) APK çalıştır
Android Studio içinde:
1. Üstten tableti veya emülatörü seç  
2. Yeşil **Run** ▶  

İlk build 5–15 dk sürebilir (Gradle indirmeleri). Sonrakiler hızlıdır.

---

## XR18’e gerçek bağlantı

1. Tablet ve XR18 **aynı Wi‑Fi** (veya tabletin XR18 erişim noktasına bağlı).  
2. Uygulamada üstten mikser chip’ine bas (veya **Setup → Network & OSC**) → **AĞI TARA** ile XR18’i otomatik bul ya da IP gir (ör. `192.168.1.54`) → **BAĞLAN**.  
3. `NativeUdp` köprüsü [MainActivity.java](android/app/src/main/java/com/nextgenmix/controller/MainActivity.java) içinde hazırdır; tarayıcıda açıldığında ise otomatik DEMO moduna düşer.

### Yerel tarayıcı önizleme (tasarım geliştirme)

```bash
npm run www:serve
```

### Android senkronizasyon ve çalıştırma

`www/` altında yapılan her değişiklikten sonra Android tarafına aktarmak için:

```bash
npm run cap:sync
npm run cap:open
```

---

## Klasör özeti

```
NextGenMix/
  package.json           npm / Capacitor
  capacitor.config.json
  README.md              bu dosya
  www/                   uygulama arayüzü (APK’nın içi)
    index.html
    style.css
    manifest.json
    modules/             state, processing, fx, osc, mixer-bridge...
    icons/
  docs/                  mimari notlar
```

---

## iPad (sonra)

Aynı `www/` ile:

```bash
npx cap add ios
npx cap sync ios
```

Mac + Xcode gerekir. Şimdilik acelesi yok.

---

## Sık sorunlar

| Sorun | Çözüm |
|--------|--------|
| `cap add android` hata | `npm install` tekrar; Node 20 LTS dene |
| Gradle failed | Android Studio → SDK Manager → API 34 kur |
| Tablet görünmüyor | USB kablo + hata ayıklama; `adb devices` |
| Bağlandı ama mikser tepki yok | UDP eklentisi + aynı ağ + XR18 IP doğru mu |

---

## Sıradaki adımlar (birlikte)

1. Sen: `npm install` → `cap add android` → tablette Run  
2. Arayüz tabletta akıcı mı kontrol  
3. UDP eklentisini ekleyip XR18 fader test  
4. GitHub’a push + isteğe bağlı imzalı release APK  

