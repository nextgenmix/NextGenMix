# NextGen Mix — Android (Tablet) Kurulum

XR18 (ve ileride diğer mikserler) için **dokunmatik tablet kontrol**.

## Mimari (neden böyle?)

| Katman | Ne işe yarar |
|--------|----------------|
| **www/** | Senin bitmiş HTML/CSS/JS arayüzün |
| **Capacitor** | Bu arayüzü gerçek Android APK yapar |
| **modules/osc.js** | OSC paketlerini oluşturur (XR18 dili) |
| **modules/mixer-bridge.js** | Bağlan / fader / mute komutlarını yönetir |

**Masaüstü Python uygulaması bu Android yolunda kullanılmaz.**  
Tablet, aynı Wi‑Fi’deki XR18’e **doğrudan** konuşur.

```
[ Android Tablet APK ]  --UDP OSC:10024-->  [ Behringer XR18 ]
```

İlk kurulumda UDP eklentisi yoksa uygulama **DEMO modda** açılır (arayüz test edilir).  
Gerçek mikser için aşağıda “UDP eklentisi” adımı var — tek seferlik.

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
2. Uygulamada üstten mikser chip’ine bas → IP gir (ör. `192.168.1.54`) → **BAĞLAN**.  
3. DEMO yazıyorsa UDP henüz native tarafta yok demektir.

### UDP eklentisi (gerçek OSC)

Capacitor web tarafı tek başına ham UDP gönderemez; ince bir native eklenti gerekir.  
`mixer-bridge.js` şu arayüzü bekler:

```js
Capacitor.Plugins.UdpSocket.send({
  address: "192.168.1.54",
  port: 10024,
  data: [/* byte dizisi */]
})
```

İleride bu eklentiyi birlikte ekleriz (hazır community plugin veya 1 küçük Java dosyası).  
**Şimdilik APK + arayüz + bağlantı UI’si ayağa kalkar; mikser komut altyapısı JS’te hazır.**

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

