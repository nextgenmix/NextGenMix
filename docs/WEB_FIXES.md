# NextGen Mix — Tasarım Paketi Düzeltmeleri

## Yapılan düzeltmeler

1. **Eksik `modules/automix.js` referansı kaldırıldı**
   - `index.html` içinde `<script src="modules/automix.js">` vardı ama dosya yoktu.
   - Automix (Dugan-style) mantığı zaten `modules/processing.js` içinde (`NG.renderAutomixInto`, `NG.updateAutomixMeters`).
   - Bu 404 hatası Android WebView / APK’da da konsol hatası üretecekti.

2. **Cache-buster tutarsızlığı temizlendi**
   - `settings.css?v=8` ve `settings.js?v=8` → sade path.

3. **`manifest.json` Android / PWA için güçlendirildi**
   - `id`, `scope`, `lang`, `description`, `categories`
   - `display_override`, `icons` (192 / 512, maskable)
   - Capacitor / TWA / “Add to Home Screen” için hazır

4. **İkonlar eklendi** (`icons/`)
   - `icon.svg`, `icon-192.png`, `icon-512.png`
   - Manifest ve apple-touch-icon bağlantıları

5. **Minimal Service Worker** (`sw.js`)
   - Shell cache (offline açılış / install prompt)
   - İleride Capacitor’a geçerken istersen kaldırılabilir veya native cache ile değiştirilir

6. **Mobil meta etiketleri**
   - `viewport-fit=cover`, `color-scheme=dark`, `application-name`, `apple-mobile-web-app-title`

## Dokunulmayan (sorun yok)

- Tüm `modules/*.js` ve `*.css` dosyaları (syntax OK)
- `style.css`, `state.js`, routing / fx / scenes / tools / settings / processing
- Relative path yapısı (`./modules/...`) — APK WebView için doğru

## Android APK yol haritası (sonraki adım)

Önerilen yol: **Capacitor**

```bash
npm create @capacitor/app
# webDir = bu klasör (index.html’in olduğu yer)
npx cap add android
npx cap sync android
```

- OSC / UDP için Capacitor plugin veya local Python bridge (WebSocket) kullanılır.
- XR18 varsayılan; `settings` + mikser seçici zaten çoklu konsol (X32, A&H) için hazırlanmış.

Python masaüstü kodlarını gönderdiğinde backend hook’ları (`tools.js` içindeki BACKEND-HOOK yorumları) ile birleştiririz.
