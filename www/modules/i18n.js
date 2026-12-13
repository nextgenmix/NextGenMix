/* =========================================================
   NEXTGEN MIX · modules/i18n.js
   Çoklu Dil Motoru (EN varsayılan · TR · DE · ES · FR)
   - Pro-audio teknik terimleri (PEQ, GATE, COMP, PAFL, SOF,
     PREAMP, AUTOMIX, DCA, MUTE, RTA, AFS, FRONT PANEL, SEND,
     INSERT, BUS, LR) uluslararası standartta sabit tutulur.
   - Tüm arayüz metinleri, başlıklar, butonlar, diyaloglar ve
     dinamik etiketler kayıpsız (WeakMap) olarak canlı çevrilir.
   ========================================================= */
(() => {
  const NG = window.NG || (window.NG = {});
  const STORAGE_KEY = 'ngmix_lang';

  const LANGS = [
    { code: 'en', short: 'EN', name: 'English' },
    { code: 'tr', short: 'TR', name: 'Türkçe' },
    { code: 'de', short: 'DE', name: 'Deutsch' },
    { code: 'es', short: 'ES', name: 'Español' },
    { code: 'fr', short: 'FR', name: 'Français' }
  ];

  // Her girdi: [EN, DE, ES, FR]  (TR kaynak metnin kendisidir)
  const RAW_DICT = {
    /* ===== GENEL / ORTAK ===== */
    'DİL (LANGUAGE)': ['LANGUAGE', 'SPRACHE', 'IDIOMA', 'LANGUE'],
    'AÇIK': ['ON', 'EIN', 'ACT.', 'ACT.'],
    'KAPALI': ['OFF', 'AUS', 'APAG.', 'INACT.'],
    '✓ AÇIK': ['✓ ON', '✓ EIN', '✓ ACT.', '✓ ACT.'],
    '✓ KAPALI': ['✓ OFF', '✓ AUS', '✓ APAG.', '✓ INACT.'],
    'AÇ': ['OPEN', 'ÖFFNEN', 'ABRIR', 'OUVRIR'],
    'KAPAT': ['CLOSE', 'SCHLIEßEN', 'CERRAR', 'FERMER'],
    '✕ KAPAT': ['✕ CLOSE', '✕ SCHLIEßEN', '✕ CERRAR', '✕ FERMER'],
    'KAYDET': ['SAVE', 'SPEICHERN', 'GUARDAR', 'ENREG.'],
    '✓ KAYDET': ['✓ SAVE', '✓ SPEICHERN', '✓ GUARDAR', '✓ ENREG.'],
    'SİL': ['DELETE', 'LÖSCHEN', 'BORRAR', 'SUPPR.'],
    '🗑 SİL': ['🗑 DELETE', '🗑 LÖSCHEN', '🗑 BORRAR', '🗑 SUPPR.'],
    'TEMİZLE': ['CLEAR', 'LEEREN', 'LIMPIAR', 'EFFACER'],
    'SIFIRLA': ['RESET', 'ZURÜCKSETZEN', 'RESTABLECER', 'RÉINIT.'],
    'Sıfırla': ['Reset', 'Zurücksetzen', 'Restablecer', 'Réinitialiser'],
    '↺ VARSAYILAN': ['↺ DEFAULT', '↺ STANDARD', '↺ PREDET.', '↺ DÉFAUT'],
    'İPTAL': ['CANCEL', 'ABBRECHEN', 'CANCELAR', 'ANNULER'],
    '⏸ İPTAL': ['⏸ CANCEL', '⏸ ABBRECHEN', '⏸ CANCELAR', '⏸ ANNULER'],
    'EKLE': ['ADD', 'HINZUF.', 'AÑADIR', 'AJOUTER'],
    'YÜKLE': ['LOAD', 'LADEN', 'CARGAR', 'CHARGER'],
    'DÜZENLE': ['EDIT', 'BEARB.', 'EDITAR', 'ÉDITER'],
    '⚙ DÜZENLE': ['⚙ EDIT', '⚙ BEARB.', '⚙ EDITAR', '⚙ ÉDITER'],
    '⚙ DÜZ': ['⚙ EDIT', '⚙ BEARB.', '⚙ EDIT.', '⚙ ÉDIT.'],
    'TÜMÜ': ['ALL', 'ALLE', 'TODOS', 'TOUS'],
    'TÜMÜNÜ': ['ALL', 'ALLE', 'TODOS', 'TOUS'],
    'BAĞLAN': ['CONNECT', 'VERBINDEN', 'CONECTAR', 'CONNECTER'],
    '⚡ BAĞLAN': ['⚡ CONNECT', '⚡ VERBINDEN', '⚡ CONECTAR', '⚡ CONNECTER'],
    'DÖN': ['BACK', 'ZURÜCK', 'VOLVER', 'RETOUR'],
    '↩ GERİ DÖN': ['↩ GO BACK', '↩ ZURÜCK', '↩ VOLVER', '↩ RETOUR'],
    "◀ PROCESSING'E DÖN": ['◀ BACK TO PROCESSING', '◀ ZURÜCK ZU PROCESSING', '◀ VOLVER A PROCESSING', '◀ RETOUR PROCESSING'],
    'AÇ ▸': ['OPEN ▸', 'ÖFFNEN ▸', 'ABRIR ▸', 'OUVRIR ▸'],
    'ONAYLI': ['CONFIRMED', 'BESTÄTIGT', 'CONFIRMADO', 'CONFIRMÉ'],
    '🎛 MİKSER DEĞİŞTİR': ['🎛 CHANGE MIXER', '🎛 PULT WECHSELN', '🎛 CAMBIAR MEZCLADOR', '🎛 CHANGER CONSOLE'],
    '✓ ONAYLA & UYGULA': ['✓ CONFIRM & APPLY', '✓ BESTÄTIGEN', '✓ CONFIRMAR', '✓ CONFIRMER'],
    'YAKINDA': ['COMING SOON', 'DEMNÄCHST', 'PRONTO', 'BIENTÔT'],
    'SÜRÜCÜ HAZIR': ['DRIVER READY', 'TREIBER BEREIT', 'DRIVER LISTO', 'PILOTE PRÊT'],
    '⚠ TEKRAR DOKUN': ['⚠ TAP AGAIN', '⚠ ERNEUT TIPPEN', '⚠ TOCAR DE NUEVO', '⚠ RE-TOUCHER'],
    '⚠ TEKRAR DOKUN · ONAYLA': ['⚠ TAP AGAIN · CONFIRM', '⚠ ERNEUT TIPPEN · OK', '⚠ RE-TOCAR · CONFIRMAR', '⚠ RE-TOUCHER · OK'],
    'ÇİFT DOKUN': ['DOUBLE TAP', 'DOPPELTIPP', 'DOBLE TOQUE', 'DOUBLE TAP'],
    'ONAY BEKLİYOR': ['CONFIRM?', 'BESTÄTIGEN?', '¿CONFIRMAR?', 'CONFIRMER ?'],
    'GÜVENLİ': ['SAFE', 'SICHER', 'SEGURO', 'SÛR'],
    'DEMO MODU': ['DEMO MODE', 'DEMO-MODUS', 'MODO DEMO', 'MODE DÉMO'],
    '◆ DEMO MODU': ['◆ DEMO MODE', '◆ DEMO-MODUS', '◆ MODO DEMO', '◆ MODE DÉMO'],
    '● XR18 CANLI': ['● XR18 LIVE', '● XR18 LIVE', '● XR18 EN VIVO', '● XR18 LIVE'],
    '○ BAĞLI DEĞİL': ['○ OFFLINE', '○ GETRENNT', '○ SIN CONEXIÓN', '○ HORS LIGNE'],
    'XR18\nCANLI': ['XR18\nLIVE', 'XR18\nLIVE', 'XR18\nVIVO', 'XR18\nLIVE'],
    'DEMO\nMODU': ['DEMO\nMODE', 'DEMO\nMODUS', 'MODO\nDEMO', 'MODE\nDÉMO'],
    'BAĞLAN\nOSC': ['CONNECT\nOSC', 'VERBIND.\nOSC', 'CONECT.\nOSC', 'CONNEX.\nOSC'],
    'CANLI': ['LIVE', 'LIVE', 'VIVO', 'LIVE'],
    'MODU': ['MODE', 'MODUS', 'MODO', 'MODE'],
    'LİSANS': ['LICENSE', 'LIZENZ', 'LICENCIA', 'LICENCE'],
    'HASSAS': ['FINE', 'FEIN', 'FINO', 'FIN'],
    '✓ HASSAS': ['✓ FINE', '✓ FEIN', '✓ FINO', '✓ FIN'],
    '✓ TAM EKRAN': ['✓ FULLSCREEN', '✓ VOLLBILD', '✓ PANT. COMP.', '✓ PLEIN ÉCRAN'],
    '✓ KAYITLI': ['✓ SAVED', '✓ GESPEICH.', '✓ GUARDADO', '✓ ENREG.'],
    'GEÇİCİ': ['TEMP', 'TEMP.', 'TEMP.', 'TEMP.'],
    'OTO': ['AUTO', 'AUTO', 'AUTO', 'AUTO'],
    'TABLET': ['TABLET', 'TABLET', 'TABLET', 'TABLETTE'],
    'TELEFON': ['PHONE', 'HANDY', 'MÓVIL', 'TÉL.'],
    'EKRAN': ['SCREEN', 'DISPLAY', 'PANTALLA', 'ÉCRAN'],
    'DURDUR': ['STOP', 'STOPP', 'PARAR', 'STOP'],

    /* ===== PROCESSING & MODAL ===== */
    'İKON': ['ICON', 'SYMBOL', 'ICONO', 'ICÔNE'],
    'AD KAYDET': ['SAVE NAME', 'NAME SPEICH.', 'GUARDAR', 'ENREG. NOM'],
    'BAĞLI KANAL:': ['ASSIGNED CH:', 'KANÄLE:', 'CANALES:', 'CANAUX :'],
    '✕ TÜMÜNÜ KALDIR': ['✕ CLEAR ALL', '✕ ALLE ENTFERNEN', '✕ QUITAR TODOS', '✕ TOUT RETIRER'],
    '0 KANAL': ['0 CH', '0 KAN.', '0 CAN.', '0 CAN.'],
    '0.0 dB · AÇIK': ['0.0 dB · ON', '0.0 dB · EIN', '0.0 dB · ACT.', '0.0 dB · ACT.'],
    'TETİK SEÇ': ['SELECT KEY', 'KEY WÄHLEN', 'ELEGIR KEY', 'CHOISIR KEY'],
    'GATE OPEN · SİNYAL GEÇİYOR': ['GATE OPEN · SIGNAL PASSING', 'GATE OFFEN · SIGNAL LÄUFT', 'GATE ABIERTO · SEÑAL PASA', 'GATE OUVERT · SIGNAL PASSE'],
    'GATE CLOSED · SİNYAL KESİLDİ': ['GATE CLOSED · ATTENUATED', 'GATE ZU · GEDÄMPFT', 'GATE CERRADO · ATENUADO', 'GATE FERMÉ · ATTÉNUÉ'],
    'EXT AKTİF': ['EXT ACTIVE', 'EXT AKTIV', 'EXT ACTIVO', 'EXT ACTIF'],
    'TAP · ÇİFT TIK: 0 dB': ['TAP · DBL-TAP: 0 dB', 'TAP · DOPPELTIPP: 0 dB', 'TAP · DOBLE TOQUE: 0 dB', 'TAP · DOUBLE-TAP: 0 dB'],
    'POST-FD · ÇİFT TIK: 0 dB': ['POST-FD · DBL-TAP: 0 dB', 'POST-FD · DOPPELTIPP: 0 dB', 'POST-FD · DOBLE TOQUE: 0 dB', 'POST-FD · DOUBLE-TAP: 0 dB'],
    'Tek Bus / FX Üzerinden Miksle': ['Mix via Single Bus / FX', 'Über einzelnen Bus / FX mischen', 'Mezclar por Bus / FX', 'Mixer via Bus / FX unique'],
    "Çıkıp LR'ye dön": ['Exit to Main LR', 'Zurück zu Main LR', 'Volver a Main LR', 'Retour au Main LR'],
    'STEREO ÇİFT': ['STEREO PAIR', 'STEREO-PAAR', 'PAR ESTÉREO', 'PAIRE STÉRÉO'],
    '6 Bus Sıfırla': ['Reset 6 Buses', '6 Busse zurücksetzen', 'Restablecer 6 Buses', 'Réinit. 6 Bus'],
    '4 FX Sıfırla': ['Reset 4 FX', '4 FX zurücksetzen', 'Restablecer 4 FX', 'Réinit. 4 FX'],
    'TÜMÜ X': ['ALL X', 'ALLE X', 'TODOS X', 'TOUS X'],
    'TÜMÜ OFF': ['ALL OFF', 'ALLE AUS', 'TODOS OFF', 'TOUS OFF'],
    'GİRİŞ KANALLARI (CH01 – CH16)': ['INPUT CHANNELS (CH01 – CH16)', 'EINGANGSKANÄLE (CH01 – CH16)', 'CANALES DE ENTRADA (CH01 – CH16)', 'CANAUX D’ENTRÉE (CH01 – CH16)'],
    'MONİTÖR / AUX BUS (BUS 1 – 6)': ['MONITOR / AUX BUS (BUS 1 – 6)', 'MONITOR / AUX BUS (BUS 1 – 6)', 'BUS MONITOR / AUX (BUS 1 – 6)', 'BUS MONITEUR / AUX (BUS 1 – 6)'],
    'Kanal atanmamış': ['No channels assigned', 'Keine Kanäle zugewiesen', 'Sin canales asignados', 'Aucun canal assigné'],
    'PEQ BLOĞU · HAFIZA BOŞ': ['PEQ BLOCK · CLIPBOARD EMPTY', 'PEQ-BLOCK · ZWISCHENABLAGE LEER', 'BLOQUE PEQ · PORTAPAPELES VACÍO', 'BLOC PEQ · PRESSE-PAPIERS VIDE'],
    'Hafızaya Al': ['Copy to Memory', 'Kopieren', 'Copiar', 'Copier'],
    'Hafıza Boş': ['Clipboard Empty', 'Leer', 'Vacío', 'Vide'],
    'NEXTGEN MIX · MİKSER SEÇİMİ & AĞ BAĞLANTISI': ['NEXTGEN MIX · MIXER SELECT & NETWORK', 'NEXTGEN MIX · MISCHPULT & NETZWERK', 'NEXTGEN MIX · MEZCLADOR Y RED', 'NEXTGEN MIX · CONSOLE & RÉSEAU'],
    'TÜM MİKSERLER': ['ALL MIXERS', 'ALLE MISCHPULT', 'TODOS LOS MEZCLADORES', 'TOUTES CONSOLES'],
    'KAYITLI CİHAZLAR': ['SAVED DEVICES', 'GESPEICHERTE GERÄTE', 'DISPOSITIVOS GUARDADOS', 'APPAREILS ENREG.'],
    'MANUEL IP BAĞLANTISI & OTOMATİK AĞ TARAMA': ['MANUAL IP CONNECTION & AUTO NETWORK SCAN', 'MANUELLE IP & AUTOMATISCHER NETZSCAN', 'CONEXIÓN IP MANUAL Y ESCANEO DE RED', 'CONNEXION IP MANUELLE & SCAN RÉSEAU'],
    'MİKSER IP ADRESİ:': ['MIXER IP ADDRESS:', 'MISCHPULT IP-ADRESSE:', 'DIRECCIÓN IP:', 'ADRESSE IP CONSOLE :'],
    '🔍 AĞI TARA': ['🔍 SCAN NETWORK', '🔍 NETZ SCANNEN', '🔍 ESCANEAR RED', '🔍 SCANNER RÉSEAU'],
    'Yerel ağ taranıyor… (UDP /xinfo broadcast)': ['Scanning local network… (UDP /xinfo broadcast)', 'Lokales Netzwerk wird gescannt… (UDP /xinfo)', 'Escaneando red local… (UDP /xinfo)', 'Scan du réseau local… (UDP /xinfo)'],
    'Otomatik taramada mikser yanıt vermedi · Manuel IP girip BAĞLAN deneyin': ['No mixer responded to auto-scan · Enter IP manually and tap CONNECT', 'Kein Mischpult gefunden · IP manuell eingeben und VERBINDEN', 'Sin respuesta en escaneo · Ingresa IP manual y pulsa CONECTAR', 'Aucune console détectée · Entrez l’IP et cliquez CONNECTER'],
    'Geçersiz IP adresi': ['Invalid IP address', 'Ungültige IP-Adresse', 'Dirección IP inválida', 'Adresse IP invalide'],
    'Bu ekranın tasarımı hazır; kodlaması bir sonraki adımda eklenecek.': ['Screen design ready; implementation coming next.', 'Bildschirm bereit; Funktion folgt.', 'Diseño listo; implementación próximamente.', 'Écran prêt ; implémentation à venir.'],

    /* ===== ROUTING ===== */
    'ALT MENÜ': ['SUB MENU', 'UNTERMENÜ', 'SUBMENÚ', 'SOUS-MENU'],
    'HEDEF': ['TARGET', 'ZIEL', 'DESTINO', 'CIBLE'],
    'KATMAN': ['LAYER', 'EBENE', 'CAPA', 'COUCHE'],
    'SAHNE': ['STAGE', 'BÜHNE', 'ESCENA', 'SCÈNE'],
    'ÖNERİSİ': ['PRESET', 'VORLAGE', 'SUGERIDO', 'PRÉRÉGL.'],
    'KATMANI': ['CLEAR', 'EBENE', 'LIMPIAR', 'EFFACER'],
    'GRUP': ['GROUP', 'GRUPPE', 'GRUPO', 'GROUPE'],
    'TÜRÜ': ['TYPE', 'TYP', 'TIPO', 'TYPE'],
    '☰ LİSTE': ['☰ LIST', '☰ LISTE', '☰ LISTA', '☰ LISTE'],
    '⊞ X-MATRİS': ['⊞ X-MATRIX', '⊞ X-MATRIX', '⊞ MATRIZ-X', '⊞ MATRICE-X'],
    'Canlı Sahne Preamp Girişleri': ['Live Stage Preamp Inputs', 'Live-Bühnen-Preamp-Eingänge', 'Entradas Preamp en Vivo', 'Entrées Préamp Scène Live'],
    'DAW Kayıt / Virtual Soundcheck': ['DAW Recording / Virtual Soundcheck', 'DAW-Aufnahme / Virtual Soundcheck', 'Grabación DAW / Virtual Soundcheck', 'Enregistrement DAW / Virtual Soundcheck'],
    'Aktif Kaynak Özeti:': ['Active Source Summary:', 'Aktive Quellen:', 'Resumen de Fuentes:', 'Résumé des Sources :'],
    'Tek tıkla ekleyin veya sürükleyip araya bırakın · Sınırsız BLANK (Boşluk) ekleyebilirsiniz': ['Tap to add or drag between strips · Add unlimited BLANK spacers', 'Tippen oder ziehen · Unbegrenzte BLANK-Lücken möglich', 'Toca o arrastra para añadir · Espacios BLANK ilimitados', 'Touchez ou glissez · Espaces BLANK illimités'],
    'Sıralamak için sürükleyin · Çıkarmak için ✕ basın veya dışarı bırakın': ['Drag to reorder · Tap ✕ or drop outside to remove', 'Zum Sortieren ziehen · ✕ tippen zum Entfernen', 'Arrastra para ordenar · Pulsa ✕ para quitar', 'Glissez pour trier · Touchez ✕ pour retirer'],
    '＋ BOŞLUK': ['＋ BLANK', '＋ LÜCKE', '＋ ESPACIO', '＋ ESPACE'],
    'BOŞLUK (AYIRAÇ)': ['BLANK (SPACER)', 'LÜCKE (TRENNER)', 'ESPACIO (SEPARADOR)', 'ESPACE (SÉPARATEUR)'],
    'BOŞLUK': ['BLANK', 'LÜCKE', 'ESPACIO', 'ESPACE'],
    'Bu katman boş — Yukarıdan fader veya BLANK ekleyin': ['This layer is empty — Add channels or BLANK spacers from above', 'Diese Ebene ist leer — Kanäle oder Lücken oben hinzufügen', 'Esta capa está vacía — Añade canales o BLANK arriba', 'Cette couche est vide — Ajoutez des canaux ou BLANK ci-dessus'],
    'HIZLI ATAMA SEÇ:': ['QUICK ASSIGN:', 'SCHNELLZUWEISUNG:', 'ASIGNACIÓN RÁPIDA:', 'ASSIGNATION RAPIDE :'],
    '● SÜRÜKLE': ['● DRAG', '● ZIEHEN', '● ARRASTRAR', '● GLISSER'],

    /* ===== FX RACK ===== */
    'EFEKT SEÇ': ['SELECT FX', 'FX WÄHLEN', 'ELEGIR FX', 'CHOISIR FX'],
    'ANA ÇIKIŞ & MONİTÖR BUS (1–6)': ['MAIN OUTPUT & MONITOR BUS (1–6)', 'HAUPTAUSGANG & MONITOR-BUS (1–6)', 'SALIDA PRINCIPAL Y BUS (1–6)', 'SORTIE PRINCIPALE & BUS (1–6)'],
    'GİRİŞ KANALLARI (CH01–CH16 · TEK DOKUNUŞ)': ['INPUT CHANNELS (CH01–CH16 · ONE TAP)', 'EINGANGSKANÄLE (CH01–CH16 · EIN TIPP)', 'CANALES ENTRADA (CH01–CH16 · UN TOQUE)', 'CANAUX ENTRÉE (CH01–CH16 · UN TAP)'],
    'Gerçek Behringer XR18 efekt motoru kataloğu · Send veya Insert otomatik önerilir': ['Real Behringer XR18 FX engine catalog · Send or Insert auto-suggested', 'Echter Behringer XR18 FX-Katalog · Send/Insert automatisch empfohlen', 'Catálogo real de efectos Behringer XR18 · Send o Insert sugerido', 'Catalogue réel d’effets Behringer XR18 · Send ou Insert suggéré'],
    'STEREO INSERT HEDEFİ (LR / BUS / CH)': ['STEREO INSERT TARGET (LR / BUS / CH)', 'STEREO-INSERT-ZIEL (LR / BUS / CH)', 'DESTINO INSERT ESTÉREO (LR / BUS / CH)', 'CIBLE INSERT STÉRÉO (LR / BUS / CH)'],
    'STEREO INSERT HEDEFİ:': ['STEREO INSERT TARGET:', 'STEREO-INSERT-ZIEL:', 'DESTINO INSERT ESTÉREO:', 'CIBLE INSERT STÉRÉO :'],
    'INSERT HEDEFİ SEÇ (LR / BUS / CH)': ['SELECT INSERT TARGET (LR / BUS / CH)', 'INSERT-ZIEL WÄHLEN (LR / BUS / CH)', 'ELEGIR DESTINO INSERT (LR / BUS / CH)', 'CHOISIR CIBLE INSERT (LR / BUS / CH)'],
    'Tek dokunuşla atanır · OFF ile kaldırılır': ['One-tap assign · Tap OFF to disconnect', 'Ein Tipp zum Zuweisen · OFF zum Trennen', 'Un toque para asignar · OFF para quitar', 'Un tap pour assigner · OFF pour déconnecter'],
    'ATAMA YOK': ['UNASSIGNED', 'NICHT BELEGT', 'SIN ASIGNAR', 'NON ASSIGNÉ'],
    'SIDE A (SOL) INSERT': ['SIDE A (LEFT) INSERT', 'SEITE A (LINKS) INSERT', 'LADO A (IZQ) INSERT', 'CÔTÉ A (GAUCHE) INSERT'],
    'SIDE B (SAĞ) INSERT': ['SIDE B (RIGHT) INSERT', 'SEITE B (RECHTS) INSERT', 'LADO B (DER) INSERT', 'CÔTÉ B (DROITE) INSERT'],
    'PARMAKLA ÇİZ · ±15 dB': ['DRAW WITH FINGER · ±15 dB', 'MIT FINGER ZEICHNEN · ±15 dB', 'DIBUJA CON EL DEDO · ±15 dB', 'DESSINEZ AU DOIGT · ±15 dB'],
    'EFEKTİ KANALA UYGULA': ['APPLY FX TO CHANNELS', 'FX AUF KANÄLE', 'APLICAR FX A CANALES', 'APPLIQUER FX AUX CANAUX'],
    'FX DÜZENLE': ['EDIT FX', 'FX BEARB.', 'EDITAR FX', 'ÉDITER FX'],
    'INSERT HEDEFİ': ['INSERT TARGET', 'INSERT-ZIEL', 'DESTINO INSERT', 'CIBLE INSERT'],

    /* ===== SCENES & CUE LIST ===== */
    '● ŞU AN AKTİF': ['● CURRENTLY ACTIVE', '● AKTUELL AKTIV', '● ACTUALMENTE ACTIVO', '● ACTUELLEMENT ACTIF'],
    '▸ SIRADAKİ (NEXT)': ['▸ UP NEXT', '▸ NÄCHSTER (NEXT)', '▸ SIGUIENTE (NEXT)', '▸ SUIVANT (NEXT)'],
    'SHOW SÜRESİ': ['SHOW TIME', 'SHOW-ZEIT', 'TIEMPO SHOW', 'DURÉE SHOW'],
    '+ YENİ CUE': ['+ NEW CUE', '+ NEUER CUE', '+ NUEVO CUE', '+ NOUVEAU CUE'],
    'TÜR': ['TYPE', 'TYP', 'TIPO', 'TYPE'],
    'CUE ADI': ['CUE NAME', 'CUE-NAME', 'NOMBRE CUE', 'NOM DU CUE'],
    'DURUM': ['STATUS', 'STATUS', 'ESTADO', 'STATUT'],
    '● AKTİF': ['● ACTIVE', '● AKTIV', '● ACTIVO', '● ACTIF'],
    'BAĞLI SAHNE:': ['LINKED SCENE:', 'VERKNÜPFTE SZENE:', 'ESCENA VINCULADA:', 'SCÈNE LIÉE :'],
    "▶ BU CUE'YU ŞİMDİ YÜKLE": ['▶ FIRE THIS CUE NOW', '▶ DIESEN CUE LADEN', '▶ LANZAR ESTE CUE', '▶ LANCER CE CUE'],
    '+ YENİ SAHNE': ['+ NEW SCENE', '+ NEUE SZENE', '+ NUEVA ESCENA', '+ NOUVELLE SCÈNE'],
    'SAHNE ADI': ['SCENE NAME', 'SZENENNAME', 'NOMBRE ESCENA', 'NOM DE SCÈNE'],
    'SAAT': ['TIME', 'ZEIT', 'HORA', 'HEURE'],
    'Son Yüklenen:': ['Last Recalled:', 'Zuletzt geladen:', 'Última cargada:', 'Dernier rappel :'],
    '▶ GO (SAHNEYİ YÜKLE)': ['▶ GO (RECALL SCENE)', '▶ GO (SZENE LADEN)', '▶ GO (CARGAR ESCENA)', '▶ GO (RAPPELER SCÈNE)'],
    '🛡 RECALL SAFE MATRİSİ (KIRMIZI = SAHNE / CUE GEÇİŞİNDE KORUNUR)': ['🛡 RECALL SAFE MATRIX (RED = PROTECTED ON SCENE / CUE RECALL)', '🛡 RECALL-SAFE-MATRIX (ROT = BEI SZENENWECHSEL GESCHÜTZT)', '🛡 MATRIZ RECALL SAFE (ROJO = PROTEGIDO AL CAMBIAR ESCENA)', '🛡 MATRICE RECALL SAFE (ROUGE = PROTÉGÉ AU RAPPEL SCÈNE)'],
    'Satır veya sütun başlığına dokunarak komple SAFE aç/kapat': ['Tap row or column header to toggle entire SAFE group', 'Zeilen- oder Spaltenkopf antippen für komplettes SAFE', 'Toca fila o columna para activar/desactivar SAFE completo', 'Touchez ligne ou colonne pour basculer tout le SAFE'],
    '⚡ Canlı Güvenli (Fader+Mute)': ['⚡ Live Safe (Fader+Mute)', '⚡ Live-Sicher (Fader+Mute)', '⚡ Seguro Vivo (Fader+Mute)', '⚡ Sécurité Live (Fader+Mute)'],
    'PRESET ADI': ['PRESET NAME', 'PRESET-NAME', 'NOMBRE PRESET', 'NOM DU PRÉRÉGLAGE'],
    'KATEGORİ': ['CATEGORY', 'KATEGORIE', 'CATEGORÍA', 'CATÉGORIE'],
    'KAYNAK': ['SOURCE', 'QUELLE', 'FUENTE', 'SOURCE'],
    'HEDEF KANAL SEÇ:': ['SELECT TARGET CHANNEL:', 'ZIELKANAL WÄHLEN:', 'ELEGIR CANAL DESTINO:', 'CHOISIR CANAL CIBLE :'],
    'EQ ÖNİZLEME': ['EQ PREVIEW', 'EQ-VORSCHAU', 'VISTA PREVIA EQ', 'APERÇU EQ'],
    '💾 SHOW DOSYASI & OTOMATİK YEDEKLEME': ['💾 SHOW FILE & AUTO BACKUP', '💾 SHOW-DATEI & AUTO-BACKUP', '💾 ARCHIVO SHOW Y RESPALDO', '💾 FICHIER SHOW & SAUVEGARDE'],
    '💾 ŞİMDİ KAYDET': ['💾 SAVE NOW', '💾 JETZT SPEICHERN', '💾 GUARDAR AHORA', '💾 ENREG. MAINTENANT'],
    '⬇ JSON DIŞA AKTAR': ['⬇ EXPORT JSON', '⬇ JSON EXPORT', '⬇ EXPORTAR JSON', '⬇ EXPORTER JSON'],
    '⬆ JSON İÇE AKTAR': ['⬆ IMPORT JSON', '⬆ JSON IMPORT', '⬆ IMPORTAR JSON', '⬆ IMPORTER JSON'],
    '🎛 XR18 DAHİLİ BELLEK SNAPSHOT (/-snap · 1–64)': ['🎛 XR18 INTERNAL SNAPSHOTS (/-snap · 1–64)', '🎛 XR18 INTERNE SNAPSHOTS (/-snap · 1–64)', '🎛 SNAPSHOTS INTERNOS XR18 (/-snap · 1–64)', '🎛 SNAPSHOTS INTERNES XR18 (/-snap · 1–64)'],
    '▶ MİKSERDEN YÜKLE': ['▶ RECALL FROM MIXER', '▶ VOM PULT LADEN', '▶ CARGAR DE MEZCLADOR', '▶ RAPPELER DE CONSOLE'],
    '💾 MİKSERE KAYDET': ['💾 SAVE TO MIXER', '💾 AUF PULT SPEICHERN', '💾 GUARDAR EN MEZCLADOR', '💾 ENREG. SUR CONSOLE'],

    /* ===== TOOLS ===== */
    'TÖREN / PLAY': ['EVENT / PLAY', 'MEDIA / PLAY', 'AUDIO / PLAY', 'MÉDIA / PLAY'],
    'TÖREN KİLİDİ': ['EVENT LOCK', 'SHOW-SPERRE', 'BLOQUEO ACTO', 'VERROU SCÈNE'],
    '⚡ ÖTENİ': ['⚡ NOTCH', '⚡ FILTER', '⚡ CORTAR', '⚡ COUPER'],
    'DONDUR': ['HOLD', 'HALTEN', 'CONGELAR', 'FIGER'],
    'TÖREN': ['MEDIA', 'MEDIEN', 'MEDIOS', 'MÉDIA'],
    'YEREL': ['LOCAL', 'LOKAL', 'LOCAL', 'LOCAL'],
    'AĞ / PC': ['NET / PC', 'NETZ / PC', 'RED / PC', 'RÉSEAU / PC'],
    '⚡ ÖTEN FREKANSI KES': ['⚡ NOTCH FEEDBACK FREQ', '⚡ FEEDBACK ABSENKEN', '⚡ CORTAR ACOPLAMIENTO', '⚡ COUPER LARSEN'],
    '✕ SİL': ['✕ DEL', '✕ LÖSCH.', '✕ BORR.', '✕ SUPPR.'],
    'SG-48 · XR18 OSİLATÖR (/config/osc) & SİNYAL JENERATÖRÜ': ['SG-48 · XR18 OSCILLATOR (/config/osc) & SIGNAL GENERATOR', 'SG-48 · XR18 OSZILLATOR (/config/osc) & SIGNALGENERATOR', 'SG-48 · OSCILADOR XR18 (/config/osc) Y GENERADOR DE SEÑAL', 'SG-48 · OSCILLATEUR XR18 (/config/osc) & GÉNÉRATEUR'],
    'XR18 HEDEFİ': ['XR18 TARGET', 'XR18 ZIEL', 'DESTINO XR18', 'CIBLE XR18'],
    'İKİSİ': ['BOTH', 'BEIDE', 'AMBOS', 'LES DEUX'],
    'SAHA KALİBRASYON MAKROLARI': ['STAGE CALIBRATION MACROS', 'BÜHNEN-KALIBRIERUNGSMAKROS', 'MACROS DE CALIBRACIÓN', 'MACROS DE CALIBRATION'],
    '🎵 TÖREN & SAHNE MEDYA OYNATICI': ['🎵 STAGE & EVENT MEDIA PLAYER', '🎵 BÜHNEN- & EVENT-MEDIAPLAYER', '🎵 REPRODUCTOR MULTIMEDIA DE ESCENA', '🎵 LECTEUR MÉDIA DE SCÈNE'],
    '+ TABLETTEN EKLE': ['+ ADD FROM DEVICE', '+ VOM GERÄT LADEN', '+ AÑADIR LOCAL', '+ AJOUTER FICHIER'],
    '+ AĞ / PC URL': ['+ NET / PC URL', '+ NETZ / PC URL', '+ URL RED / PC', '+ URL RÉSEAU'],
    'Tören Kilidi açıkken': ['While Event Lock is ON,', 'Bei aktiver Show-Sperre', 'Con Bloqueo activo, al pulsar', 'Avec Verrou actif,'],
    'basılınca işaretli tüm kanallar otomatik susturulur:': ['pressing PLAY auto-mutes all selected channels:', 'werden beim PLAY alle markierten Kanäle stumm:', 'PLAY silencia automáticamente los canales marcados:', 'PLAY coupe automatiquement tous les canaux cochés :'],
    'MİK 1–4': ['MIC 1–4', 'MIK 1–4', 'MIC 1–4', 'MIC 1–4'],
    'TÜMÜ (16)': ['ALL (16)', 'ALLE (16)', 'TODOS (16)', 'TOUS (16)'],
    '🔌 GERÇEK LOOPBACK HAT TESTİ (XR18 OSİLATÖR → GİRİŞ)': ['🔌 REAL LOOPBACK LINE TEST (XR18 OSCILLATOR → INPUT)', '🔌 ECHTER LOOPBACK-LEITUNGSTEST (XR18 OSZ. → EINGANG)', '🔌 TEST DE LÍNEA LOOPBACK REAL (OSCILADOR XR18 → ENTRADA)', '🔌 TEST DE LIGNE LOOPBACK RÉEL (OSCILLATEUR XR18 → ENTRÉE)'],
    '1 kHz TEST BAŞLAT': ['START 1 kHz TEST', '1 kHz TEST STARTEN', 'INICIAR TEST 1 kHz', 'LANCER TEST 1 kHz'],
    '1) TEST TONU ÇIKIŞI (1 kHz · −20 dBFS)': ['1) TEST TONE OUTPUT (1 kHz · −20 dBFS)', '1) TESTTON-AUSGANG (1 kHz · −20 dBFS)', '1) SALIDA TONO DE PRUEBA (1 kHz · −20 dBFS)', '1) SORTIE TONALITÉ TEST (1 kHz · −20 dBFS)'],
    '2) DÖNÜŞ GİRİŞ KANALI (CH01–CH16)': ['2) RETURN INPUT CHANNEL (CH01–CH16)', '2) RÜCKLAUF-EINGANGSKANAL (CH01–CH16)', '2) CANAL DE ENTRADA RETORNO (CH01–CH16)', '2) CANAL D’ENTRÉE RETOUR (CH01–CH16)'],
    'DÖNÜŞ SİNYALİ:': ['RETURN SIGNAL:', 'RÜCKLAUFSIGNAL:', 'SEÑAL DE RETORNO:', 'SIGNAL RETOUR :'],
    '📘 XLR / TRS / TS PİN BAĞLANTI & ARIZA REHBERİ': ['📘 XLR / TRS / TS PINOUT & TROUBLESHOOTING GUIDE', '📘 XLR / TRS / TS PINBELEGUNG & FEHLERSUCHE', '📘 GUÍA DE PINES XLR / TRS / TS Y FALLAS', '📘 GUIDE CÂBLAGE XLR / TRS / TS & DÉPANNAGE'],
    'HIZLI SAHNE ARIZA İPUÇLARI': ['QUICK STAGE TROUBLESHOOTING TIPS', 'SCHNELLE BÜHNEN-FEHLERTIPPS', 'CONSEJOS RÁPIDOS DE ESCENA', 'ASTUCES DÉPANNAGE SCÈNE'],
    '50/60 Hz Vızıltı (Hum):': ['50/60 Hz Hum:', '50/60 Hz Brummen:', 'Zumbido 50/60 Hz:', 'Ronflette 50/60 Hz :'],
    'Pin 1 kopuk veya toprak döngüsü → DI-Box': ['Broken Pin 1 or ground loop → enable DI-Box', 'Pin 1 defekt oder Erdschleife → DI-Box', 'Pin 1 roto o bucle de tierra → activa DI-Box', 'Broche 1 coupée ou boucle de masse → DI-Box'],
    'açın.': ['on.', 'aktivieren.', 'activar.', 'activer.'],
    'İnce / Boş Ses:': ['Thin / Hollow Sound:', 'Dünner / Hohler Klang:', 'Sonido Fino / Hueco:', 'Son Fin / Creux :'],
    "Pin 2 ve Pin 3 ters bağlanmış → Kanal PREAMP'tan": ['Pin 2 & Pin 3 swapped → invert polarity in PREAMP', 'Pin 2 & 3 vertauscht → Polarität im PREAMP drehen', 'Pin 2 y 3 invertidos → invertir polaridad en PREAMP', 'Broches 2 & 3 inversées → inverser phase dans PREAMP'],
    '+48V Çalışmıyor:': ['+48V Not Working:', '+48V Funktioniert nicht:', '+48V No Funciona:', '+48V Inactif :'],
    'Balanslı 3 uçtan biri kopuk — TS kablo Phantom taşımaz.': ['One balanced wire is open — TS cables cannot carry Phantom power.', 'Eine symmetrische Ader fehlt — TS-Kabel leitet kein Phantom.', 'Falta un conductor balanceado — cable TS no lleva Phantom.', 'Un fil symétrique est coupé — un câble TS ne porte pas le +48V.'],

    /* ===== SETUP, KIOSK, USER ACCESS & LICENSE ===== */
    'MİKSER DONANIMI & XR18 SES SAATİ': ['MIXER HARDWARE & XR18 AUDIO CLOCK', 'MISCHPULT-HARDWARE & XR18 AUDIO-CLOCK', 'HARDWARE MEZCLADOR Y RELOJ XR18', 'MATÉRIEL CONSOLE & HORLOGE XR18'],
    'DONANIM DURUMU': ['HARDWARE STATUS', 'HARDWARE-STATUS', 'ESTADO HARDWARE', 'ÉTAT MATÉRIEL'],
    'GİRİŞ:': ['INPUT:', 'EINGANG:', 'ENTRADA:', 'ENTRÉE :'],
    'MOTOR': ['ENGINE', 'ENGINE', 'MOTOR', 'MOTEUR'],
    'AKTİF ROL': ['ACTIVE ROLE', 'AKTIVE ROLLE', 'ROL ACTIVO', 'RÔLE ACTIF'],
    'TABLET ERGONOMİSİ & SAHNE GÜVENLİĞİ': ['ERGONOMICS & STAGE SAFETY', 'ERGONOMIE & BÜHNENSICHERHEIT', 'ERGONOMÍA Y SEGURIDAD', 'ERGONOMIE & SÉCURITÉ SCÈNE'],
    '🔒 ROL DEĞİŞTİR': ['🔒 SWITCH ROLE', '🔒 ROLLE WECHSELN', '🔒 CAMBIAR ROL', '🔒 CHANGER RÔLE'],
    '🔒 KULLANICI': ['🔒 USER', '🔒 BENUTZER', '🔒 USUARIO', '🔒 UTILISATEUR'],
    'EKRAN DÜZENİ (TABLET / CEP TELEFONU MODU)': ['SCREEN LAYOUT (TABLET / PHONE MODE)', 'DISPLAY-LAYOUT (TABLET / HANDY-MODUS)', 'DISEÑO DE PANTALLA (TABLET / MÓVIL)', 'AFFICHAGE (MODE TABLETTE / TÉLÉPHONE)'],
    'EKRANDA FADER SAYISI': ['FADERS ON SCREEN', 'FADER PRO SEITE', 'FADERS EN PANTALLA', "FADERS À L'ÉCRAN"],
    'BAŞLANGIÇ GÖRÜNÜMÜ (PROCESSING)': ['STARTUP VIEW (PROCESSING)', 'STARTANSICHT (PROCESSING)', 'VISTA INICIAL (PROCESSING)', 'VUE DE DÉMARRAGE (PROCESSING)'],
    'MIXER (ŞERİTLİ)': ['MIXER (STRIPS)', 'MIXER (KANALZUG)', 'MIXER (CANALES)', 'MIXER (TRANCHES)'],
    'CH VIEW EKRANINI KAPAT (SOL MENÜDEN GİZLE)': ['HIDE CH VIEW (REMOVE FROM LEFT RAIL)', 'CH VIEW AUSBLENDEN (LINKS ENTFERNEN)', 'OCULTAR CH VIEW (QUITAR DEL MENÚ)', 'MASQUER CH VIEW (BARRE GAUCHE)'],
    '✓ GİZLİ': ['✓ HIDDEN', '✓ AUSGEBLENDET', '✓ OCULTO', '✓ MASQUÉ'],
    'EKRANI AÇIK TUT (UYKU MODUNU ENGELLE)': ['KEEP SCREEN AWAKE (PREVENT SLEEP)', 'DISPLAY WACH HALTEN (KEIN STANDBY)', 'MANTENER PANTALLA ENCENDIDA', 'GARDER L’ÉCRAN ALLUMÉ'],
    'HASSAS FADER MODU (İNCE DOKUNUŞ HASSASİYETİ)': ['FINE FADER MODE (HIGH PRECISION TOUCH)', 'FEIN-FADER-MODUS (HOHE PRÄZISION)', 'MODO FADER FINO (ALTA PRECISIÓN)', 'MODE FADER FIN (HAUTE PRÉCISION)'],
    'ÇİFT TIKLA FADER → 0 dB SIFIRLAMA': ['DOUBLE-TAP FADER → RESET TO 0 dB', 'DOPPELTIPP FADER → 0 dB RESET', 'DOBLE TOQUE FADER → 0 dB', 'DOUBLE-TAP FADER → RÉINIT. 0 dB'],
    'TAM EKRAN MODU (TABLET KİOSK GÖRÜNÜMÜ)': ['FULLSCREEN MODE (TABLET KIOSK VIEW)', 'VOLLBILDMODUS (TABLET-KIOSK)', 'PANTALLA COMPLETA (MODO KIOSCO)', 'MODE PLEIN ÉCRAN (KIOSQUE TABLETTE)'],
    'OTURUMU HATIRLA (YENİDEN AÇILINCA ROLÜ KORU)': ['REMEMBER SESSION (KEEP ROLE ON RESTART)', 'SITZUNG MERKEN (ROLLE BEHALTEN)', 'RECORDAR SESIÓN (MANTENER ROL)', 'MÉMORISER SESSION (GARDER LE RÔLE)'],
    '📡 TAM SENKRONİZASYON (FORCE SYNC)': ['📡 FULL SYNC (FORCE SYNC)', '📡 VOLLSYNCHRONISATION (FORCE SYNC)', '📡 SINCRONIZACIÓN TOTAL (FORCE SYNC)', '📡 SYNCHRONISATION TOTALE (FORCE SYNC)'],
    '📡 ÇİFT YÖNLÜ SENKRON (PULL ↔ PUSH)': ['📡 TWO-WAY SYNC (PULL ↔ PUSH)', '📡 ZWEIWEGE-SYNC (PULL ↔ PUSH)', '📡 SINCRONIZACIÓN BIDIRECCIONAL', '📡 SYNCHRO BIDIRECTIONNELLE'],
    "Miksere bağlıyken verileri çekin veya evde hazırladığınız Show'u XR18'e gönderin.": ['Pull live mixer data or push your offline-prepared Show to XR18.', 'Daten vom Pult laden oder vorbereitete Show an XR18 senden.', 'Trae datos del mezclador o envía tu Show preparado al XR18.', 'Récupérez la console ou envoyez votre Show préparé vers XR18.'],
    'DİKKAT: Tekrar dokunursanız tabletteki tüm Show (+48V hariç) miksere yazılır!': ['WARNING: Tap again to write full tablet Show to mixer (+48V protected)!', 'ACHTUNG: Erneut tippen um ganze Show ans Pult zu senden (+48V geschützt)!', 'ATENCIÓN: ¡Toca de nuevo para enviar todo el Show (+48V protegido)!', 'ATTENTION : Re-touchez pour envoyer tout le Show (+48V protégé) !'],
    '⬇ MİKSERDEN ÇEK': ['⬇ PULL MIXER', '⬇ VOM PULT', '⬇ TRAER', '⬇ RÉCUPÉRER'],
    '⬆ MİKSERE GÖNDER': ['⬆ PUSH SHOW', '⬆ ANS PULT', '⬆ ENVIAR', '⬆ ENVOYER'],
    '📤 MİKSERE GÖNDER': ['📤 PUSH TO MIXER', '📤 ANS PULT SENDEN', '📤 ENVIAR A MEZCLADOR', '📤 ENVOYER CONSOLE'],
    '📤 TABLETTEN MİKSERE GÖNDER (PUSH TO MIXER)': ['📤 PUSH SHOW FROM TABLET TO MIXER', '📤 SHOW VOM TABLET ANS PULT SENDEN', '📤 ENVIAR SHOW DE TABLET AL MEZCLADOR', '📤 ENVOYER LE SHOW VERS LA CONSOLE'],
    "Çevrimdışı hazırlanan veya içe aktarılan Show'u güvenli hızda XR18'e yazar (+48V göndermez)": ['Writes offline-prepared or imported Show to XR18 at safe packet pacing (+48V skipped)', 'Sendet vorbereitete/importierte Show sicher getaktet an XR18 (+48V geschützt)', 'Envía el Show preparado o importado al XR18 a ritmo seguro (sin +48V)', 'Envoie le Show préparé ou importé vers XR18 à cadence sûre (+48V protégé)'],
    '⚠ Tekrar dokunun: tüm kanallar, EQ, Gate, Comp, Sends, Bus/LR ve FX miksere yazılır (+48V korunur)': ['⚠ Tap again: writes all channels, EQ, Gate, Comp, Sends, Bus/LR & FX to mixer (+48V safe)', '⚠ Erneut tippen: schreibt alle Kanäle, EQ, Gate, Comp, Sends, Bus/LR & FX (+48V sicher)', '⚠ Toca de nuevo: escribe canales, EQ, Gate, Comp, Sends, Bus/LR y FX (+48V protegido)', '⚠ Re-touchez : envoie canaux, EQ, Gate, Comp, Sends, Bus/LR & FX (+48V protégé)'],
    "XR18'deki tüm fader, EQ, Dynamics, FX ve Routing durumlarını iki dalgada tekrar çeker.": ['Re-fetches all XR18 faders, EQ, Dynamics, FX and Routing in two waves.', 'Lädt alle XR18 Fader, EQ, Dynamics, FX & Routing neu.', 'Recarga todos los faders, EQ, Dynamics, FX y Routing del XR18.', 'Recharge tous les faders, EQ, Dynamics, FX et Routing du XR18.'],
    'MİKSERDEN TÜM VERİYİ ÇEK': ['PULL ALL DATA FROM MIXER', 'ALLE DATEN VOM PULT LADEN', 'TRAER TODOS LOS DATOS', 'SYNCHRONISER DE LA CONSOLE'],
    '🎸 HIZLI KONSER BİTİŞİ (SAHNEYİ SUSTUR)': ['🎸 QUICK STAGE END (MUTE STAGE)', '🎸 KONZERTENDE (BÜHNE STUMM)', '🎸 FIN DE SHOW (SILENCIAR ESCENA)', '🎸 FIN DE CONCERT (COUPER SCÈNE)'],
    'CH01–16 ve FX Return kanallarını MUTE yapar, AUX IN (kafe müziği) açık kalır.': ['Mutes CH01–16 and FX Returns while keeping AUX IN (venue music) unmuted.', 'Schaltet CH01–16 & FX stumm, AUX IN (Musik) bleibt aktiv.', 'Silencia CH01–16 y FX Returns manteniendo AUX IN abierto.', 'Coupe CH01–16 et retours FX tout en laissant AUX IN ouvert.'],
    'AUX HARİÇ TÜM SAHNEYİ SUSTUR': ['MUTE STAGE EXCEPT AUX IN', 'BÜHNE STUMM (OHNE AUX IN)', 'SILENCIAR TODO SALVO AUX IN', 'COUPER SCÈNE SAUF AUX IN'],
    '⚠ MİKSER SIFIRLAMA (FACTORY INIT)': ['⚠ MIXER RESET (FACTORY INIT)', '⚠ MISCHPULT-RESET (WERKSZUSTAND)', '⚠ REINICIO DE MEZCLADOR (INIT)', '⚠ RÉINIT. CONSOLE (USINE)'],
    'Tüm kanalları 0 dB, Pan Merkez, HPF 100 Hz temel sahne ayarına çeker (çift onaylı).': ['Resets all channels to 0 dB, Center Pan, HPF 100 Hz baseline (double-tap).', 'Setzt alle Kanäle auf 0 dB, Pan Mitte, HPF 100 Hz (Doppeltipp).', 'Restablece canales a 0 dB, Pan Centro, HPF 100 Hz (doble toque).', 'Réinitialise tous les canaux à 0 dB, Pan Centre, HPF 100 Hz.'],
    'DİKKAT: 3 sn içinde tekrar dokunursanız tüm 16 kanal 0 dB / düz sıfırlanır!': ['WARNING: Tap again within 3s to reset all 16 channels to 0 dB flat!', 'ACHTUNG: In 3 Sek. erneut tippen zum Zurücksetzen aller 16 Kanäle!', 'ATENCIÓN: ¡Toca de nuevo en 3s para restablecer los 16 canales!', 'ATTENTION : Re-touchez sous 3s pour réinitialiser les 16 canaux !'],
    'MİKSERİ SIFIRLA': ['RESET MIXER', 'PULT ZURÜCKSETZEN', 'REINICIAR MEZCLADOR', 'RÉINIT. CONSOLE'],
    'MİKSER IP & UDP PORT': ['MIXER IP & UDP PORT', 'MISCHPULT IP & UDP-PORT', 'IP MEZCLADOR Y PUERTO UDP', 'IP CONSOLE & PORT UDP'],
    'CANLI OSC TRAFİK MONİTÖRÜ (TX / RX)': ['LIVE OSC TRAFFIC MONITOR (TX / RX)', 'LIVE-OSC-TRAFFIC-MONITOR (TX / RX)', 'MONITOR TRÁFICO OSC EN VIVO (TX / RX)', 'MONITEUR TRAFIC OSC LIVE (TX / RX)'],
    'Henüz OSC paketi yok. Bir fader oynatın veya PING butonuna basın.': ['No OSC packets yet. Move a fader or press PING.', 'Noch keine OSC-Pakete. Fader bewegen oder PING drücken.', 'Sin paquetes OSC aún. Mueve un fader o pulsa PING.', 'Aucun paquet OSC. Bougez un fader ou cliquez PING.'],
    'TAM SHOW YEDEKLEME': ['FULL SHOW BACKUP', 'VOLLES SHOW-BACKUP', 'RESPALDO COMPLETO DE SHOW', 'SAUVEGARDE SHOW COMPLÈTE'],
    'SHOW ADI': ['SHOW NAME', 'SHOW-NAME', 'NOMBRE SHOW', 'NOM DU SHOW'],
    '💾 YEREL YEDEK KAYDET': ['💾 SAVE LOCAL BACKUP', '💾 LOKALES BACKUP', '💾 GUARDAR RESPALDO LOCAL', '💾 SAUVEGARDE LOCALE'],
    '⬇ DIŞA AKTAR (.JSON)': ['⬇ EXPORT (.JSON)', '⬇ EXPORT (.JSON)', '⬇ EXPORTAR (.JSON)', '⬇ EXPORTER (.JSON)'],
    '⬆ SHOW YÜKLE (.JSON)': ['⬆ IMPORT SHOW (.JSON)', '⬆ SHOW LADEN (.JSON)', '⬆ IMPORTAR SHOW (.JSON)', '⬆ IMPORTER SHOW (.JSON)'],
    'Yüklemek için çift dokunma onaylıdır': ['Double-tap required to load', 'Zum Laden doppelt tippen', 'Doble toque para cargar', 'Double-tap requis pour charger'],
    'Tam Show Yedeği': ['Full Show Backup', 'Volles Show-Backup', 'Respaldo Completo', 'Sauvegarde Complète'],
    'KONSER BİTİŞİ · SAHNEYİ SUSTUR': ['STAGE END · MUTE STAGE', 'KONZERTENDE · BÜHNE STUMM', 'FIN DE SHOW · SILENCIAR', 'FIN DE SCÈNE · COUPER TOUT'],
    'CH01–CH16 ve FX Return MUTE yapılacak, AUX IN (Müzik) açık kalacak!': ['CH01–CH16 and FX Returns will be MUTED; AUX IN (Music) stays open!', 'CH01–CH16 & FX werden stumm, AUX IN (Musik) bleibt aktiv!', 'CH01–CH16 y FX se silenciarán; AUX IN (Música) seguirá abierto!', 'CH01–CH16 et retours FX seront coupés ; AUX IN reste ouvert !'],
    '✓ Tüm sahne kanalları susturuldu · Jaklar güvenle çıkarılabilir': ['✓ All stage channels muted · Safe to unplug cables', '✓ Alle Bühnenkanäle stumm · Kabel sicher abziehbar', '✓ Canales de escena silenciados · Seguro desconectar cables', '✓ Tous canaux de scène coupés · Débranchement sûr'],
    'KAFE MÜZİĞİ AÇIK · AUX IN': ['VENUE MUSIC ON · AUX IN', 'MUSIK AKTIV · AUX IN', 'MÚSICA LOCAL ACTIVA · AUX IN', 'MUSIQUE AMBIANCE ON · AUX IN'],
    'KAFE MÜZİĞİ SUSTURULDU (AÇ)': ['VENUE MUSIC MUTED (UNMUTE)', 'MUSIK STUMM (EINSCHALTEN)', 'MÚSICA SILENCIADA (ACTIVAR)', 'MUSIQUE COUPÉE (ACTIVER)'],
    'TABLET MÜZİK & TÖREN ÇALAR': ['DEVICE MUSIC & MEDIA PLAYER', 'GERÄTE-MUSIK- & MEDIAPLAYER', 'REPRODUCTOR DE MÚSICA LOCAL', 'LECTEUR MUSIQUE & MÉDIA'],
    'Tabletten doğrudan şarkı / marş listesi aç ve yönet': ['Open and control local playlist directly from device', 'Lokale Playlist direkt auf dem Gerät steuern', 'Abre y controla listas de reproducción locales', 'Ouvrir et contrôler la playlist sur l’appareil'],
    '🛡 Bu profilde EQ, Gain, Gate, Comp ve mikser kurulum ayarları kilitlidir. Aşağıdaki izinli fader ile güvenle ses ayarı yapabilirsiniz.': ['🛡 EQ, Gain, Gate, Comp and system settings are locked on this profile. Safely control volume with the allowed faders below.', '🛡 EQ, Gain, Gate, Comp und Setup sind in diesem Profil gesperrt. Steuern Sie die Lautstärke sicher über die Fader.', '🛡 EQ, Gain, Gate, Comp y ajustes bloqueados en este perfil. Controla el volumen con seguridad abajo.', '🛡 EQ, Gain, Gate, Comp et réglages verrouillés. Contrôlez le volume en toute sécurité ci-dessous.'],
    '🔒 BU MODA GEÇ (TESLİM ET)': ['🔒 SWITCH TO THIS PROFILE', '🔒 ZU DIESEM PROFIL WECHSELN', '🔒 CAMBIAR A ESTE PERFIL', '🔒 PASSER SUR CE PROFIL'],
    'ANA ADMIN': ['MASTER ADMIN', 'HAUPT-ADMIN', 'ADMIN PRINCIPAL', 'ADMIN PRINCIPAL'],
    '👑 TAM YETKİLİ ADMIN PROFİLİ': ['👑 FULL-ACCESS ADMIN PROFILE', '👑 VOLLZUGRIFF-ADMIN-PROFIL', '👑 PERFIL ADMIN COMPLETO', '👑 PROFIL ADMIN COMPLET'],
    'MAKSİMUM SES TAVANI (FADER LİMİTİ)': ['MAXIMUM VOLUME CEILING (FADER LIMIT)', 'MAXIMALE LAUTSTÄRKE (FADER-LIMIT)', 'TECHO DE VOLUMEN MÁXIMO (LÍMITE FADER)', 'PLAFOND VOLUME MAX (LIMITE FADER)'],
    '+10 dB (LİMİTSİZ)': ['+10 dB (UNLIMITED)', '+10 dB (UNBEGRENZT)', '+10 dB (SIN LÍMITE)', '+10 dB (ILLIMITÉ)'],
    'GÖRÜNÜR ÜST SEKMELER (KAPALI OLAN EKRANDAN GİZLENİR)': ['VISIBLE TOP TABS (DISABLED TABS ARE HIDDEN)', 'SICHTBARE TABS (DEAKTIVIERTE AUSGEBLENDET)', 'PESTAÑAS VISIBLES (LAS APAGADAS SE OCULTAN)', 'ONGLETS VISIBLES (MASQUÉS SI DÉSACTIVÉS)'],
    'DSP, ÇIKIŞ & KAFE MAKRO İZİNLERİ': ['DSP, OUTPUT & VENUE MACRO PERMISSIONS', 'DSP-, AUSGANGS- & MAKRO-RECHTE', 'PERMISOS DSP, SALIDAS Y MACROS', 'PERMISSIONS DSP, SORTIES & MACROS'],
    'GÖRÜNÜR KANALLAR (YALNIZCA YEŞİL OLANLAR ALTTA GÖRÜNÜR)': ['VISIBLE CHANNELS (ONLY GREEN CHANNELS APPEAR)', 'SICHTBARE KANÄLE (NUR GRÜNE SICHTBAR)', 'CANALES VISIBLES (SOLO LOS VERDES SE MUESTRAN)', 'CANAUX VISIBLES (SEULS LES VERTS APPARAISSENT)'],
    'SADECE AUX IN': ['AUX IN ONLY', 'NUR AUX IN', 'SOLO AUX IN', 'AUX IN SEUL'],
    'TÜMÜ (17)': ['ALL (17)', 'ALLE (17)', 'TODOS (17)', 'TOUS (17)'],
    'Katmanlar': ['Layers', 'Ebenen', 'Capas', 'Couches'],
    'BUS / FX Şerit': ['BUS / FX Rail', 'BUS / FX Leiste', 'Barra BUS / FX', 'Rail BUS / FX'],
    '🎸 Konser Bit.': ['🎸 Stage End', '🎸 Bühnenende', '🎸 Fin Show', '🎸 Fin Scène'],
    '🔇 Müzik Mute': ['🔇 Music Mute', '🔇 Musik Mute', '🔇 Silenciar Música', '🔇 Mute Musique'],
    '🔓 AÇIK': ['🔓 OPEN', '🔓 OFFEN', '🔓 ABIERTO', '🔓 OUVERT'],
    '🛡 KULLANICI & YETKİ GİRİŞİ': ['🛡 USER & ACCESS LOGIN', '🛡 BENUTZER- & ZUGRIFFSLOGIN', '🛡 ACCESO Y PERFIL DE USUARIO', '🛡 CONNEXION UTILISATEUR'],
    'CİHAZ KİMLİĞİ & LİSANS DURUMU (ANDROID DONANIM)': ['DEVICE ID & LICENSE STATUS (ANDROID HARDWARE)', 'GERÄTE-ID & LIZENZSTATUS (ANDROID HARDWARE)', 'ID DISPOSITIVO Y LICENCIA (HARDWARE ANDROID)', 'ID APPAREIL & LICENCE (MATÉRIEL ANDROID)'],
    'CİHAZ KİMLİĞİ & LİSANS DURUMU (TARAYICI ÖNİZLEME)': ['DEVICE ID & LICENSE STATUS (BROWSER PREVIEW)', 'GERÄTE-ID & LIZENZSTATUS (BROWSER-VORSCHAU)', 'ID DISPOSITIVO Y LICENCIA (VISTA WEB)', 'ID APPAREIL & LICENCE (APERÇU WEB)'],
    'BU TABLETİN BENZERSİZ CİHAZ KODU (GELİŞTİRİCİYE GÖNDERİN)': ['UNIQUE DEVICE CODE FOR THIS TABLET (SEND TO DEVELOPER)', 'EINDEUTIGER GERÄTECODE (AN ENTWICKLER SENDEN)', 'CÓDIGO ÚNICO DE ESTE DISPOSITIVO (ENVIAR AL DESARROLLADOR)', 'CODE UNIQUE DE CET APPAREIL (À ENVOYER AU DÉVELOPPEUR)'],
    '📋 CİHAZ KODUNU KOPYALA': ['📋 COPY DEVICE CODE', '📋 GERÄTECODE KOPIEREN', '📋 COPIAR CÓDIGO', '📋 COPIER LE CODE'],
    'KULLANICI / MEKAN': ['USER / VENUE', 'BENUTZER / ORT', 'USUARIO / LOCAL', 'UTILISATEUR / LIEU'],
    'PAKET / ID': ['TIER / ID', 'PAKET / ID', 'PLAN / ID', 'FORFAIT / ID'],
    'GEÇERLİLİK': ['EXPIRY', 'GÜLTIGKEIT', 'VALIDEZ', 'EXPIRATION'],
    'SÜRESİZ (ÖMÜR BOYU)': ['LIFETIME (PERPETUAL)', 'LEBENSLANG', 'DE POR VIDA', 'À VIE'],
    'LİSANS KODU AKTİVASYONU (ÇEVRİMDIŞI ECDSA P-256 DOĞRULAMA)': ['LICENSE ACTIVATION (OFFLINE ECDSA P-256 VERIFICATION)', 'LIZENZAKTIVIERUNG (OFFLINE ECDSA P-256)', 'ACTIVACIÓN DE LICENCIA (VERIFICACIÓN OFFLINE ECDSA P-256)', 'ACTIVATION LICENCE (VÉRIFICATION HORS-LIGNE ECDSA P-256)'],
    'LİSANSI KALDIR': ['REMOVE LICENSE', 'LIZENZ ENTFERNEN', 'QUITAR LICENCIA', 'RETIRER LICENCE'],
    '✓ LİSANSI DOĞRULA & AKTİVE ET': ['✓ VERIFY & ACTIVATE LICENSE', '✓ LIZENZ PRÜFEN & AKTIVIEREN', '✓ VERIFICAR Y ACTIVAR LICENCIA', '✓ VÉRIFIER & ACTIVER LICENCE'],
    '📋 PANODAN YAPIŞTIR': ['📋 PASTE FROM CLIPBOARD', '📋 AUS ZWISCHENABLAGE', '📋 PEGAR DEL PORTAPAPELES', '📋 COLLER DU PRESSE-PAPIERS'],
    'Nasıl Çalışır?': ['How It Works?', 'Wie funktioniert es?', '¿Cómo funciona?', 'Comment ça marche ?'],
    '✕ SÜRESİ DOLDU': ['✕ EXPIRED', '✕ ABGELAUFEN', '✕ EXPIRADA', '✕ EXPIRÉE'],
    '✕ İPTAL EDİLDİ': ['✕ REVOKED', '✕ WIDERRUFEN', '✕ REVOCADA', '✕ RÉVOQUÉE'],
    '✕ FARKLI CİHAZ': ['✕ WRONG DEVICE', '✕ FALSCHES GERÄT', '✕ OTRO DISPOSITIVO', '✕ MAUVAIS APPAREIL'],
    'Size verilen NGM1-... lisans kodunu buraya yapıştırın...': ['Paste your NGM1-... license key here...', 'Fügen Sie Ihren NGM1-... Lizenzschlüssel hier ein...', 'Pega aquí tu código de licencia NGM1-...', 'Collez votre clé de licence NGM1-... ici...'],
    'Kullanıcı adı': ['Username', 'Benutzername', 'Nombre de usuario', 'Nom d’utilisateur'],
    'Örn: Universite_Kafe_XR18': ['e.g. Main_Stage_XR18', 'z.B. Hauptbuehne_XR18', 'Ej: Escenario_XR18', 'Ex : Scene_Principale_XR18']
  };

  // Dinamik kalıp çevirileri: [regex, { en, de, es, fr }]
  const PATTERNS = [
    [/^Miksere gönderiliyor:\s*(\d+)\s*\/\s*(\d+)\s*\((\d+)%\)$/, {
      en: 'Pushing to mixer: $1 / $2 ($3%)',
      de: 'Sende ans Pult: $1 / $2 ($3%)',
      es: 'Enviando al mezclador: $1 / $2 ($3%)',
      fr: 'Envoi vers console : $1 / $2 ($3%)'
    }],
    [/^✕ İPTAL \((\d+)%\)$/, {
      en: '✕ CANCEL ($1%)',
      de: '✕ ABBRUCH ($1%)',
      es: '✕ CANCELAR ($1%)',
      fr: '✕ ANNULER ($1%)'
    }],
    [/^TABLETTE KAYITLI YEREL YEDEKLER \((\d+)\)$/, {
      en: 'LOCAL BACKUPS ON DEVICE ($1)',
      de: 'LOKALE BACKUPS AUF GERÄT ($1)',
      es: 'RESPALDOS LOCALES EN DISPOSITIVO ($1)',
      fr: 'SAUVEGARDES LOCALES SUR APPAREIL ($1)'
    }],
    [/^PROFİLLER \((\d+)\)$/, {
      en: 'PROFILES ($1)',
      de: 'PROFILE ($1)',
      es: 'PERFILES ($1)',
      fr: 'PROFILS ($1)'
    }],
    [/^(\d+) KULLANICI · (\d+) SAHNE · (\d+) CUE$/, {
      en: '$1 USERS · $2 SCENES · $3 CUES',
      de: '$1 BENUTZER · $2 SZENEN · $3 CUES',
      es: '$1 USUARIOS · $2 ESCENAS · $3 CUES',
      fr: '$1 UTILISATEURS · $2 SCÈNES · $3 CUES'
    }],
    [/^✓ AKTİF MİKSER SÜRÜCÜSÜ:\s*(.*)$/, {
      en: '✓ ACTIVE MIXER DRIVER: $1',
      de: '✓ AKTIVER MISCHPULT-TREIBER: $1',
      es: '✓ DRIVER DE MEZCLADOR ACTIVO: $1',
      fr: '✓ PILOTE CONSOLE ACTIF : $1'
    }],
    [/^Seçilen mikseri aktif etmek için onaylayın:\s*(.*)$/, {
      en: 'Confirm to activate selected mixer: $1',
      de: 'Zum Aktivieren des Mischpults bestätigen: $1',
      es: 'Confirma para activar el mezclador: $1',
      fr: 'Confirmez pour activer la console : $1'
    }],
    [/^Miksere bağlıyken verileri çekin veya evde hazırladığınız Show'u (.+?) mikserine gönderin\.$/, {
      en: 'Pull live mixer data or push your offline-prepared Show to $1.',
      de: 'Daten vom Pult laden oder vorbereitete Show an $1 senden.',
      es: 'Trae datos del mezclador o envía tu Show preparado a $1.',
      fr: 'Récupérez la console ou envoyez votre Show préparé vers $1.'
    }],
    [/^sürücüsü yakında eklenecek! Aktif mikser hâlâ\s*(.*)$/, {
      en: 'driver coming soon! Active mixer is still $1',
      de: 'Treiber folgt bald! Aktives Pult ist weiterhin $1',
      es: 'driver disponible pronto. El mezclador activo sigue siendo $1',
      fr: 'pilote bientôt disponible ! La console active reste $1'
    }],
    [/^Gerçek XR18 ince parametreleri \((.+?)\) · Çift tıkla varsayılana dön$/, {
      en: 'Real XR18 fine parameters ($1) · Double-tap to reset default',
      de: 'Echte XR18 Feinparameter ($1) · Doppeltipp für Standard',
      es: 'Parámetros finos reales XR18 ($1) · Doble toque para restablecer',
      fr: 'Paramètres fins réels XR18 ($1) · Double-tap pour défaut'
    }],
    [/^(.+) · XR18 EFEKT TİPİ SEÇ \((.+)\)$/, {
      en: '$1 · SELECT XR18 FX TYPE ($2)',
      de: '$1 · XR18 FX-TYP WÄHLEN ($2)',
      es: '$1 · ELEGIR TIPO FX XR18 ($2)',
      fr: '$1 · CHOISIR TYPE FX XR18 ($2)'
    }],
    [/^(\d+) sahne kanalı açık · AUX IN hariç hepsini tek dokunuşla sustur$/, {
      en: '$1 stage channels open · Mute all except AUX IN with one tap',
      de: '$1 Bühnenkanäle offen · Alle außer AUX IN stummschalten',
      es: '$1 canales de escena abiertos · Silenciar todos salvo AUX IN',
      fr: '$1 canaux de scène ouverts · Tout couper sauf AUX IN'
    }],
    [/^🔊 SES LİMİTİ: LİMİTSİZ$/, {
      en: '🔊 VOLUME LIMIT: UNLIMITED',
      de: '🔊 LAUTSTÄRKE-LIMIT: UNBEGRENZT',
      es: '🔊 LÍMITE VOLUMEN: SIN LÍMITE',
      fr: '🔊 LIMITE VOLUME : ILLIMITÉ'
    }],
    [/^🔊 SES LİMİTİ: (.+)$/, {
      en: '🔊 VOLUME LIMIT: $1',
      de: '🔊 LAUTSTÄRKE-LIMIT: $1',
      es: '🔊 LÍMITE VOLUMEN: $1',
      fr: '🔊 LIMITE VOLUME : $1'
    }],
    [/^(.+) · GÜVENLİ MOD$/, {
      en: '$1 · SAFE MODE',
      de: '$1 · SICHERER MODUS',
      es: '$1 · MODO SEGURO',
      fr: '$1 · MODE SÉCURISÉ'
    }],
    [/^AKTİF: (.+)$/, {
      en: 'ACTIVE: $1',
      de: 'AKTIV: $1',
      es: 'ACTIVO: $1',
      fr: 'ACTIF : $1'
    }],
    [/^✓ LİSANSLI · (.+)$/, {
      en: '✓ LICENSED · $1',
      de: '✓ LIZENZIERT · $1',
      es: '✓ CON LICENCIA · $1',
      fr: '✓ LICENCIÉ · $1'
    }],
    [/^(.+) \((\d+) gün kaldı\)$/, {
      en: '$1 ($2 days left)',
      de: '$1 (noch $2 Tage)',
      es: '$1 ($2 días restantes)',
      fr: '$1 ($2 jours restants)'
    }],
    [/^· Dokunarak müziği sustur veya aç$/, {
      en: '· Tap to mute or unmute music',
      de: '· Tippen für Musik Stumm/Ein',
      es: '· Toca para silenciar o activar música',
      fr: '· Touchez pour couper/activer la musique'
    }],
    [/^Seviye:\s*$/, {
      en: 'Level: ',
      de: 'Pegel: ',
      es: 'Nivel: ',
      fr: 'Niveau : '
    }],
    [/^(\d+) KANAL$/, {
      en: '$1 CH',
      de: '$1 KAN.',
      es: '$1 CAN.',
      fr: '$1 CAN.'
    }],
    [/^Tüm Ekran & 17 Kanal$/, {
      en: 'All Screens & 17 Channels',
      de: 'Alle Ansichten & 17 Kanäle',
      es: 'Todas las Pantallas y 17 Canales',
      fr: 'Tous Écrans & 17 Canaux'
    }],
    [/^(.+) · PİN'SİZ · (.+)$/, {
      en: '$1 · NO PIN · $2',
      de: '$1 · OHNE PIN · $2',
      es: '$1 · SIN PIN · $2',
      fr: '$1 · SANS PIN · $2'
    }]
  ];

  // Hızlı arama tablosu oluştur (index: 0=en, 1=de, 2=es, 3=fr)
  const LANG_IDX = { en: 0, de: 1, es: 2, fr: 3 };

  let currentLang = (() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && LANGS.some(l => l.code === saved)) return saved;
    } catch (_) {}
    return 'en'; // Varsayılan: İngilizce
  })();

  const origTextMap = new WeakMap();
  const origTitleMap = new WeakMap();
  const origPhMap = new WeakMap();

  function translateString(raw, lang) {
    if (!raw || typeof raw !== 'string') return raw;
    if (lang === 'tr') return raw;
    const li = LANG_IDX[lang];
    if (li === undefined) return raw;

    const lead = raw.match(/^\s*/)[0];
    const trail = raw.match(/\s*$/)[0];
    const trimmed = raw.trim();
    if (!trimmed) return raw;

    // 1) Birebir eşleşme
    const exact = RAW_DICT[trimmed];
    if (exact && exact[li]) return lead + exact[li] + trail;

    // Çok satırlı veya tek boşluk normalize eşleşme
    const norm = trimmed.replace(/\s+/g, ' ');
    if (norm !== trimmed) {
      const ex2 = RAW_DICT[norm];
      if (ex2 && ex2[li]) return lead + ex2[li] + trail;
    }

    // 2) Dinamik regex kalıpları
    for (let i = 0; i < PATTERNS.length; i++) {
      const [re, map] = PATTERNS[i];
      if (re.test(trimmed)) {
        return lead + trimmed.replace(re, map[lang]) + trail;
      }
    }

    // 3) Kısmi Türkçe anahtar ifadeler (uzun bilgilendirme cümleleri)
    if (trimmed.indexOf('Tüm Ekran & 17 Kanal') !== -1) {
      const rep = RAW_DICT['SADECE AUX IN'] ? (lang === 'en' ? 'All Screens & 17 Ch' : lang === 'de' ? 'Alle & 17 Kan.' : lang === 'es' ? 'Todo y 17 Can.' : 'Tout & 17 Can.') : trimmed;
      return lead + trimmed.replace(/Tüm Ekran & 17 Kanal/g, rep).replace(/PİN'SİZ/g, lang === 'en' ? 'NO PIN' : lang === 'de' ? 'OHNE PIN' : lang === 'es' ? 'SIN PIN' : 'SANS PIN').replace(/Sadece AUX IN/g, RAW_DICT['SADECE AUX IN'][li]).replace(/Kanal/g, lang === 'en' ? 'Ch' : lang === 'de' ? 'Kan.' : lang === 'es' ? 'Can.' : 'Can.') + trail;
    }
    if (trimmed.indexOf("PİN'SİZ") !== -1 || trimmed.indexOf('Sadece AUX IN') !== -1 || /\d+ Kanal/.test(trimmed)) {
      let s = trimmed
        .replace(/PİN'SİZ/g, lang === 'en' ? 'NO PIN' : lang === 'de' ? 'OHNE PIN' : lang === 'es' ? 'SIN PIN' : 'SANS PIN')
        .replace(/Sadece AUX IN/g, RAW_DICT['SADECE AUX IN'][li])
        .replace(/(\d+) Kanal/g, lang === 'en' ? '$1 Ch' : lang === 'de' ? '$1 Kan.' : lang === 'es' ? '$1 Can.' : '$1 Can.');
      return lead + s + trail;
    }
    if (trimmed.indexOf('Lisans modülü') !== -1 || trimmed.indexOf('Geçerli lisans') !== -1 || trimmed.indexOf('Cihaz Kodunu') !== -1) {
      if (trimmed.indexOf('1) Yukarıdaki') !== -1) {
        const guide = {
          en: '1) Copy the Device Code above and send it to the developer. 2) Paste your device-locked NGM1-... license key and activate. 3) Verification is 100% offline — connect to XR18 on stage without internet.',
          de: '1) Gerätecode oben kopieren und an den Entwickler senden. 2) Ihren gerätegebundenen NGM1-... Schlüssel einfügen & aktivieren. 3) 100 % Offline-Prüfung — ohne Internet live mit XR18 verbinden.',
          es: '1) Copia el Código de Dispositivo y envíalo al desarrollador. 2) Pega tu clave NGM1-... y actívala. 3) Verificación 100% offline — conecta al XR18 en vivo sin internet.',
          fr: '1) Copiez le Code Appareil ci-dessus et envoyez-le au développeur. 2) Collez votre clé NGM1-... et activez. 3) Vérification 100 % hors-ligne — connectez la XR18 sur scène sans internet.'
        };
        return lead + guide[lang] + trail;
      }
    }
    if (trimmed.indexOf('Henüz yerel yedek kaydedilmedi') !== -1) {
      const emptyBk = {
        en: 'No local backups saved yet. Use "SAVE LOCAL BACKUP" or "EXPORT (.JSON)" above to back up your entire mixer setup.',
        de: 'Noch keine lokalen Backups vorhanden. Nutzen Sie "LOKALES BACKUP" oder "EXPORT (.JSON)" oben.',
        es: 'Aún no hay respaldos locales. Usa "GUARDAR RESPALDO LOCAL" o "EXPORTAR (.JSON)" arriba.',
        fr: 'Aucune sauvegarde locale. Utilisez "SAUVEGARDE LOCALE" ou "EXPORTER (.JSON)" ci-dessus.'
      };
      return lead + emptyBk[lang] + trail;
    }
    if (trimmed.indexOf('Admin listeye tıklasa bile') !== -1) {
      const note = {
        en: '🛡 Clicking a profile only edits it — Admin stays signed in. Use Access in the top bar to switch roles.',
        de: '🛡 Anklicken bearbeitet nur das Profil — Admin bleibt aktiv. Zum Rollenwechsel oben Access nutzen.',
        es: '🛡 Al tocar un perfil solo se edita — Admin sigue activo. Usa Access arriba para cambiar de rol.',
        fr: '🛡 Cliquer édite seulement le profil — Admin reste actif. Utilisez Access en haut pour changer de rôle.'
      };
      return lead + note[lang] + trail;
    }
    if (trimmed.indexOf('Bu profil tüm ekranlara') !== -1) {
      const note = {
        en: 'This profile has full access to all screens, DSP blocks, 17 channels, and +10 dB fader range. Master PIN 1985 always restores access.',
        de: 'Dieses Profil hat Vollzugriff auf alle Ansichten, DSP, 17 Kanäle und +10 dB. Master-PIN 1985 stellt Zugriff immer wieder her.',
        es: 'Este perfil tiene acceso total a pantallas, DSP, 17 canales y +10 dB. El PIN maestro 1985 siempre recupera acceso.',
        fr: 'Ce profil accède à tous les écrans, DSP, 17 canaux et +10 dB. Le PIN maître 1985 restaure toujours l’accès.'
      };
      return lead + note[lang] + trail;
    }

    return raw;
  }

  let _applying = false;
  let _everTranslated = (currentLang !== 'tr');

  function translateNode(node, lang) {
    if (!node) return;
    if (node.nodeType === 3) {
      const p = node.parentElement;
      if (!p) return;
      const tag = p.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'CODE') return;
      if (p.classList && (p.classList.contains('dbv') || p.classList.contains('mread') || p.classList.contains('osc-addr') || p.classList.contains('osc-arg'))) return;

      let orig = origTextMap.get(node);
      if (orig === undefined) {
        orig = node.nodeValue || '';
        origTextMap.set(node, orig);
      }
      const next = translateString(orig, lang);
      if (node.nodeValue !== next) node.nodeValue = next;
      return;
    }

    if (node.nodeType !== 1) return;
    const tag = node.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CANVAS' || tag === 'SVG') return;

    if (node.hasAttribute && node.hasAttribute('placeholder')) {
      let origPh = origPhMap.get(node);
      if (origPh === undefined) {
        origPh = node.getAttribute('placeholder') || '';
        origPhMap.set(node, origPh);
      }
      const nextPh = translateString(origPh, lang);
      if (node.getAttribute('placeholder') !== nextPh) node.setAttribute('placeholder', nextPh);
    }
    if (node.hasAttribute && node.hasAttribute('title')) {
      let origTi = origTitleMap.get(node);
      if (origTi === undefined) {
        origTi = node.getAttribute('title') || '';
        origTitleMap.set(node, origTi);
      }
      const nextTi = translateString(origTi, lang);
      if (node.getAttribute('title') !== nextTi) node.setAttribute('title', nextTi);
    }

    for (let ch = node.firstChild; ch; ch = ch.nextSibling) {
      translateNode(ch, lang);
    }
  }

  function apply(root) {
    if (_applying) return;
    _applying = true;
    try {
      document.documentElement.lang = currentLang;
      translateNode(root || document.body, currentLang);
    } finally {
      _applying = false;
    }
  }

  // Dinamik yeniden render edilen ekranları otomatik çevir (sadece childList — 60fps metrelere 0 yük!)
  let pendingRoots = new Set();
  let flushTimer = null;

  function scheduleTranslate(el) {
    if (!el || _applying) return;
    pendingRoots.add(el);
    if (!flushTimer) {
      flushTimer = setTimeout(() => {
        flushTimer = null;
        const list = Array.from(pendingRoots);
        pendingRoots.clear();
        _applying = true;
        try {
          list.forEach(n => {
            if (n.isConnected) translateNode(n, currentLang);
          });
        } finally {
          _applying = false;
        }
      }, 0);
    }
  }

  function startObserver() {
    if (!document.body) return;
    if (currentLang !== 'tr') {
      _everTranslated = true;
      apply(document.body);
    } else {
      document.documentElement.lang = 'tr';
    }
    const mo = new MutationObserver((muts) => {
      if (_applying || (currentLang === 'tr' && !_everTranslated)) return;
      for (let i = 0; i < muts.length; i++) {
        const m = muts[i];
        if (m.type === 'childList' && m.addedNodes.length) {
          scheduleTranslate(m.target);
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  function setLang(code) {
    if (!LANGS.some(l => l.code === code)) return;
    currentLang = code;
    if (code !== 'tr') _everTranslated = true;
    try { localStorage.setItem(STORAGE_KEY, code); } catch (_) {}
    apply(document.body);
    // Aktif ekranın kendi renderını da tazele (ör. Setup buton vurgulama)
    if (typeof NG.renderSettings === 'function' && (NG.S && (NG.S.screen === 'setup' || NG.S.screen === 'settings'))) {
      NG.renderSettings();
      apply(document.body);
    }
    if (NG.Mobile && typeof NG.Mobile.sync === 'function') NG.Mobile.sync();
  }

  NG.t = function (str) {
    return translateString(str, currentLang);
  };

  NG.I18n = {
    LANGS,
    get: () => currentLang,
    set: setLang,
    t: NG.t,
    apply
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver);
  } else {
    startObserver();
  }
})();
