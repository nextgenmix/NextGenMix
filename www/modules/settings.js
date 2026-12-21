/* =========================================================
   NEXTGEN MIX · modules/settings.js (v6 · Gerçek XR18 + Kiosk/Kafe Yetki Sistemi)
   - Ana Admin (u-foh) PIN 1985 her zaman geçerlidir, asla silinemez/düşürülemez
   - USER ACCESS düzenleyicisinde kullanıcı seçmek Admin oturumunu ASLA düşürmez
   - Kapalı ekranlar, DSP blokları ve kanallar kullanıcıdan tamamen gizlenir
   - Maksimum fader tavanı hem UI'da hem MixerBridge OSC çıkışında uygulanır
   - Kafe / Kiosk paneli: Çift dokunma onaylı Konser Bitişi (AUX hariç sustur)
   ========================================================= */
(function () {
  "use strict";

  const NG = (window.NG = window.NG || {});
  const S = (NG.S = NG.S || {});
  const STORAGE_KEY = "ngmix_multiuser_v5";
  const LEGACY_KEY = "ngmix_multiuser_v4";
  const SYS_STORAGE_KEY = "ngmix_sysprefs_v1";
  const BACKUPS_STORAGE_KEY = "ngmix_local_backups_v1";
  const RECENT_IPS_KEY = "ngmix_recent_ips_v1";
  const MASTER_ADMIN_PIN = "1985";

  const $ = (id) => document.getElementById(id);
  const esc = (str) => String(str == null ? "" : str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  const ALL_17_CH = Array.from({ length: 17 }, (_, i) => i + 1);
  const MAX_DB_CHOICES = [
    { val: 10,  lbl: "+10 (LİMİTSİZ)" },
    { val: 0,   lbl: "0 dB" },
    { val: -5,  lbl: "-5 dB" },
    { val: -10, lbl: "-10 dB" },
    { val: -15, lbl: "-15 dB" }
  ];

  function getActiveDriverProfile() {
    const id = S.mixer || (NG.MixerBridge && NG.MixerBridge.driverId) || "xr18";
    if (NG.Drivers && typeof NG.Drivers.getProfile === "function") {
      return NG.Drivers.getProfile(id);
    }
    return {
      id: "xr18",
      name: "BEHRINGER XR18",
      sub: "18-Ch Digital Rack Mixer",
      port: 10024,
      proto: "OSC/UDP",
      short: "XR18",
      ready: true
    };
  }

  function mkDefaultUsers() {
    return [
      {
        id: "u-foh",
        name: "FOH Admin",
        level: "ADMIN",
        pinRequired: true,
        pin: MASTER_ADMIN_PIN,
        maxFaderDb: 10,
        allowedChannels: [...ALL_17_CH],
        screens: { routing: true, fx: true, scenes: true, tools: true, setup: true },
        perms: {
          dspEdit: true, gainPhantom: true, eqDyn: true, masterFader: true,
          mixRail: true, layers: true, stageEndMacro: true, musicMuteMacro: true
        }
      },
      {
        id: "u-stage",
        name: "Sahne Teknisyeni",
        level: "SENIOR",
        pinRequired: true,
        pin: "2222",
        maxFaderDb: 10,
        allowedChannels: [...ALL_17_CH],
        screens: { routing: false, fx: true, scenes: true, tools: true, setup: false },
        perms: {
          dspEdit: true, gainPhantom: true, eqDyn: true, masterFader: true,
          mixRail: true, layers: true, stageEndMacro: true, musicMuteMacro: true
        }
      },
      {
        id: "u-cafe",
        name: "Kafe Görevlisi",
        level: "JUNIOR",
        pinRequired: true,
        pin: "1111",
        maxFaderDb: 0,
        allowedChannels: [17], // Yalnızca AUX IN
        screens: { routing: false, fx: false, scenes: false, tools: false, setup: false },
        perms: {
          dspEdit: false, gainPhantom: false, eqDyn: false, masterFader: true,
          mixRail: false, layers: false, stageEndMacro: true, musicMuteMacro: true
        }
      }
    ];
  }

  function normalizeUser(raw) {
    const isPrimary = raw && raw.id === "u-foh";
    const level = isPrimary ? "ADMIN" : (["ADMIN", "SENIOR", "JUNIOR"].includes(raw && raw.level) ? raw.level : "JUNIOR");
    const isAdm = level === "ADMIN";
    const isSen = level === "SENIOR";

    const rawScreens = (raw && raw.screens) || {};
    const rawPerms = (raw && raw.perms) || {};

    // Eski v4 formatından otomatik göç (lockedChannels -> allowedChannels)
    let allowedCh;
    if (isAdm) {
      allowedCh = [...ALL_17_CH];
    } else if (Array.isArray(raw && raw.allowedChannels)) {
      allowedCh = raw.allowedChannels.map(Number).filter((n) => n >= 1 && n <= 17);
    } else if (Array.isArray(raw && raw.lockedChannels)) {
      allowedCh = ALL_17_CH.filter((n) => !raw.lockedChannels.includes(n));
    } else {
      allowedCh = isSen ? [...ALL_17_CH] : [17];
    }

    const maxDb = isAdm ? 10 : (typeof (raw && raw.maxFaderDb) === "number" ? raw.maxFaderDb : (isSen ? 10 : 0));

    return {
      id: (raw && raw.id) || ("u-" + Date.now() + "-" + Math.floor(Math.random() * 999)),
      name: String((raw && raw.name) || (isAdm ? "FOH Admin" : (isSen ? "Sahne Teknisyeni" : "Kafe Görevlisi"))).slice(0, 28),
      level,
      pinRequired: isAdm ? true : (raw && typeof raw.pinRequired === "boolean" ? raw.pinRequired : true),
      pin: (raw && String(raw.pin || "").replace(/\D/g, "").slice(0, 6)) || (isAdm ? MASTER_ADMIN_PIN : (isSen ? "2222" : "1111")),
      maxFaderDb: maxDb,
      allowedChannels: Array.from(new Set(allowedCh)).sort((a, b) => a - b),
      screens: {
        routing: isAdm ? true : Boolean(rawScreens.routing ?? rawPerms.routingPatch ?? false),
        fx:      isAdm ? true : Boolean(rawScreens.fx ?? rawPerms.fxRack ?? isSen),
        scenes:  isAdm ? true : Boolean(rawScreens.scenes ?? rawPerms.showSave ?? isSen),
        tools:   isAdm ? true : Boolean(rawScreens.tools ?? isSen),
        setup:   isAdm ? true : Boolean(rawScreens.setup ?? rawPerms.systemNet ?? false)
      },
      perms: {
        dspEdit:        isAdm ? true : Boolean(rawPerms.dspEdit ?? rawPerms.eqDyn ?? isSen),
        gainPhantom:    isAdm ? true : Boolean(rawPerms.gainPhantom ?? isSen),
        eqDyn:          isAdm ? true : Boolean(rawPerms.eqDyn ?? isSen),
        masterFader:    isAdm ? true : Boolean(rawPerms.masterFader ?? true),
        mixRail:        isAdm ? true : Boolean(rawPerms.mixRail ?? isSen),
        layers:         isAdm ? true : Boolean(rawPerms.layers ?? isSen),
        stageEndMacro:  isAdm ? true : Boolean(rawPerms.stageEndMacro ?? true),
        musicMuteMacro: isAdm ? true : Boolean(rawPerms.musicMuteMacro ?? true)
      }
    };
  }

  function normalizeUsers(rawUsers) {
    const src = (Array.isArray(rawUsers) && rawUsers.length) ? rawUsers : mkDefaultUsers();
    const list = src.map(normalizeUser);
    let admin = list.find((u) => u.id === "u-foh");
    if (!admin) {
      admin = normalizeUser(mkDefaultUsers()[0]);
      list.unshift(admin);
    }
    admin.level = "ADMIN";
    admin.pinRequired = true;
    if (!admin.pin || admin.pin.length < 4) admin.pin = MASTER_ADMIN_PIN;
    return list;
  }

  function loadJson(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  function saveAccess(acc) {
    saveJson(STORAGE_KEY, {
      activeUserId: acc.rememberSession ? acc.activeUserId : "u-foh",
      rememberSession: acc.rememberSession,
      users: acc.users
    });
  }
  function saveSysPrefs(sys) {
    saveJson(SYS_STORAGE_KEY, {
      sampleRate: sys.sampleRate,
      keepAwake: sys.keepAwake,
      fineFader: sys.fineFader,
      faderTouch: sys.faderTouch === "absolute" ? "absolute" : "relative",
      faderSens: Number(sys.faderSens) || 1.0,
      dblTapZero: sys.dblTapZero,
      layoutMode: sys.layoutMode || "auto",
      visibleFaders: [8, 10, 12].includes(Number(sys.visibleFaders)) ? Number(sys.visibleFaders) : 10,
      volumeKeyMode: ["block", "fader", "system"].includes(sys.volumeKeyMode) ? sys.volumeKeyMode : "block",
      procStartView: sys.procStartView || "mixer",
      hideChView: Boolean(sys.hideChView)
    });
  }

  function checkUserPin(user, input) {
    if (!user) return false;
    const clean = String(input || "").trim();
    if (!clean) return false;
    if (NG.DevTest && typeof NG.DevTest.tryPinUnlock === "function" && NG.DevTest.tryPinUnlock(clean)) {
      return true;
    }
    if (user.id === "u-foh" || user.level === "ADMIN") {
      return clean === MASTER_ADMIN_PIN || clean === String(user.pin || MASTER_ADMIN_PIN);
    }
    return clean === String(user.pin || "");
  }

  const savedAcc = loadJson(STORAGE_KEY) || loadJson(LEGACY_KEY);
  const savedSys = loadJson(SYS_STORAGE_KEY) || {};
  const savedBackups = loadJson(BACKUPS_STORAGE_KEY);
  const savedRecentIps = loadJson(RECENT_IPS_KEY);

  const normalizedUsers = normalizeUsers(savedAcc && savedAcc.users);
  const initialActiveId = (savedAcc && savedAcc.rememberSession !== false && normalizedUsers.some((u) => u.id === savedAcc.activeUserId))
    ? savedAcc.activeUserId
    : "u-foh";

  const ST = (S.settings = S.settings || {
    activeTab: "system",
    pendingTabAfterAuth: null,
    resetArmedUntil: 0,
    pushArmedUntil: 0,
    kioskEndArmedUntil: 0,
    loadBackupArmIdx: -1,
    loadBackupArmUntil: 0,
    oscLogPaused: false,
    system: {
      consoleModel: getActiveDriverProfile().name,
      sampleRate: savedSys.sampleRate === "44.1 kHz" ? "44.1 kHz" : "48 kHz",
      keepAwake: savedSys.keepAwake !== false,
      fineFader: Boolean(savedSys.fineFader),
      faderTouch: savedSys.faderTouch === "absolute" ? "absolute" : "relative",
      faderSens: [0.45, 0.7, 0.85, 1].includes(Number(savedSys.faderSens)) ? Number(savedSys.faderSens) : 1.0,
      dblTapZero: savedSys.dblTapZero !== false,
      layoutMode: ["auto", "tablet", "phone"].includes(savedSys.layoutMode) ? savedSys.layoutMode : "auto",
      visibleFaders: [8, 10, 12].includes(Number(savedSys.visibleFaders)) ? Number(savedSys.visibleFaders) : 10,
      volumeKeyMode: ["block", "fader", "system"].includes(savedSys.volumeKeyMode) ? savedSys.volumeKeyMode : "block",
      brightness: -1,
      procStartView: (savedSys.procStartView === "overview") ? "overview" : ((savedSys.procStartView === "mixer" || savedSys.procStartView === "fader" || savedSys.procStartView === "fader-mini") ? "mixer" : "mixer"),
      hideChView: Boolean(savedSys.hideChView),
      firmware: "NG OS 1.0"
    },
    access: {
      modalOpen: false,
      activeUserId: initialActiveId,
      pendingUserId: null,
      selectedEditUserId: initialActiveId,
      rememberSession: savedAcc ? (savedAcc.rememberSession !== false) : true,
      pinInput: "",
      pinError: false,
      newPinBuffer: "",
      users: normalizedUsers
    },
    network: {
      subTab: "conn",
      syncDir: "mixer2app",
      autoConnect: true,
      autoSync: true,
      initArmed: false,
      connected: true,
      scanning: false,
      scanNote: "",
      activeField: "OCT4",
      ipOctets: ["192", "168", "1", "54"],
      port: "10024",
      devices: [],
      recentIps: Array.isArray(savedRecentIps) && savedRecentIps.length
        ? savedRecentIps
        : ["192.168.1.54", "192.168.0.1"],
      ap: { security: "WPA2", ssid: "XR18-AP", key: "", channel: 6 },
      wlan: { security: "WPA2", ssid: "", key: "", mode: "DHCP", ip: "192.168.1.54", mask: "255.255.255.0", gateway: "192.168.1.1" }
    },
    show: {
      currentName: "NextGen_Show",
      lastSaved: "Henüz yedek alınmadı",
      backups: Array.isArray(savedBackups) ? savedBackups : []
    }
  });

  // Web WakeLock desteği (Android dışındaki tablet/tarayıcılarda da ekran açık kalır)
  let wakeLockRef = null;
  async function syncWakeLock(on) {
    if (NG.MixerBridge && typeof NG.MixerBridge.setKeepScreenOn === "function") {
      NG.MixerBridge.setKeepScreenOn(on);
    }
    try {
      if (on && navigator.wakeLock && !wakeLockRef) {
        wakeLockRef = await navigator.wakeLock.request("screen");
        wakeLockRef.addEventListener("release", () => { wakeLockRef = null; });
      } else if (!on && wakeLockRef) {
        await wakeLockRef.release();
        wakeLockRef = null;
      }
    } catch (_) {}
  }

  function syncVolumeKeyMode(mode) {
    const clean = ["block", "fader", "system"].includes(mode) ? mode : "block";
    if (window.NativeApp && typeof window.NativeApp.setVolumeKeyMode === "function") {
      try { window.NativeApp.setVolumeKeyMode(clean); } catch (_) {}
    }
  }

  function syncScreenBrightness(level) {
    const val = (typeof level === "number" && level >= 0) ? Math.max(0.05, Math.min(1, level)) : -1;
    if (window.NativeApp && typeof window.NativeApp.setScreenBrightness === "function") {
      try { window.NativeApp.setScreenBrightness(val); } catch (_) {}
    }
  }

  function toast(msg) {
    if (typeof NG.showToast === "function") NG.showToast(msg);
  }

  /* =========================================================
     0. MERKEZİ YETKİ & KİOSK API (NG.Access)
     ========================================================= */
  function getActiveUser() {
    return ST.access.users.find((u) => u.id === ST.access.activeUserId) || ST.access.users[0];
  }
  function isAdmin() {
    if (NG.DevTest && typeof NG.DevTest.isBypassActive === "function" && NG.DevTest.isBypassActive()) return true;
    const u = getActiveUser();
    return Boolean(!u || u.id === "u-foh" || u.level === "ADMIN");
  }
  function canScreen(scr) {
    if (isAdmin()) return true;
    if (scr === "processing" || scr === "access" || scr === "meters") return true;
    const u = getActiveUser();
    const key = scr === "settings" ? "setup" : scr;
    return Boolean(u && u.screens && u.screens[key] === true);
  }
  function canDsp() {
    if (isAdmin()) return true;
    const u = getActiveUser();
    return Boolean(u && u.perms && u.perms.dspEdit !== false);
  }
  function canChannel(chIdx0) {
    if (isAdmin()) return true;
    const u = getActiveUser();
    if (!u || !Array.isArray(u.allowedChannels)) return true;
    return u.allowedChannels.includes((chIdx0 | 0) + 1);
  }
  function canMasterFader() {
    if (isAdmin()) return true;
    const u = getActiveUser();
    return Boolean(u && u.perms && u.perms.masterFader !== false);
  }
  function canMixRail() {
    if (isAdmin()) return true;
    const u = getActiveUser();
    return Boolean(u && u.perms && u.perms.mixRail === true);
  }
  function canLayers() {
    if (isAdmin()) return true;
    const u = getActiveUser();
    return Boolean(u && u.perms && u.perms.layers === true);
  }
  function getMaxFaderDb() {
    if (isAdmin()) return 10;
    const u = getActiveUser();
    return (u && typeof u.maxFaderDb === "number") ? u.maxFaderDb : 10;
  }
  function clampFaderDb(db) {
    const cap = getMaxFaderDb();
    if (cap >= 10) return db;
    return Math.min(db, cap);
  }

  function updateTopAccessBadge() {
    const tabsHost = $("tabs");
    if (!tabsHost) return;
    let tabBtn = tabsHost.querySelector('.tab[data-screen="access"]');
    if (!tabBtn) {
      tabBtn = document.createElement("button");
      tabBtn.className = "tab amber";
      tabBtn.dataset.screen = "access";
      tabBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3z"/></svg><span>Access</span>`;
      tabsHost.appendChild(tabBtn);
    }
    tabBtn.style.setProperty("display", "flex", "important");
    tabBtn.style.setProperty("visibility", "visible", "important");
    tabBtn.style.setProperty("opacity", "1", "important");

    const span = tabBtn.querySelector("span") || tabBtn;
    const u = getActiveUser();
    span.textContent = u ? (u.level === "ADMIN" ? "Access · ADMIN" : `${u.name.split(" ")[0]} · ${u.level}`) : "Access";
  }

  function applyDomPolicy() {
    const app = $("app");
    if (!app) return;

    const adm = isAdmin();
    const allowDsp = canDsp();
    const allowMaster = canMasterFader();
    const allowMixRail = canMixRail();
    const allowLayers = canLayers();

    app.classList.toggle("kiosk-nodsp", !allowDsp);
    app.classList.toggle("kiosk-nomaster", !allowMaster);
    app.classList.toggle("kiosk-nomixrail", !allowMixRail);
    app.classList.toggle("kiosk-nolayers", !allowLayers);
    app.classList.toggle("kiosk-restricted", !adm);

    // Üst sekmeler: yetkisiz sekmeleri tamamen gizle (Processing & Access her zaman görünür)
    const tabsHost = $("tabs");
    if (tabsHost) {
      tabsHost.querySelectorAll(".tab[data-screen]").forEach((btn) => {
        const scr = btn.dataset.screen;
        if (scr === "access" || scr === "processing") {
          btn.style.removeProperty("display");
          return;
        }
        const ok = canScreen(scr);
        if (ok) btn.style.removeProperty("display");
        else btn.style.setProperty("display", "none", "important");
      });
    }

    // Aktif ekran artık yetkisizse Processing'e dön
    if (S.screen && S.screen !== "processing" && S.screen !== "access" && !canScreen(S.screen)) {
      if (typeof NG.setScreen === "function") NG.setScreen("processing");
    }

    // Katman kilidi varsa INPUTS'a sabitle
    if (!allowLayers && S.layer !== "inputs") {
      S.layer = "inputs";
      if (NG.G) NG.G.dcaSpill = -1;
      document.querySelectorAll("#railBot [data-layer]").forEach((b) => b.classList.toggle("on", b.dataset.layer === "inputs"));
    }

    // MixRail kapalıysa LR'ye sabitle
    if (!allowMixRail && NG.G && NG.G.mTarget !== "main") {
      NG.G.mTarget = "main";
      NG.G.sendsFdr = false;
    }

    // DSP yetkisi kapalıysa Kiosk panelini aç; açıldıysa MIXER görünümüne dön
    if (!allowDsp && S.view !== "kiosk") {
      if (typeof NG.setView === "function") NG.setView("kiosk");
    } else if (allowDsp && S.view === "kiosk") {
      if (typeof NG.setView === "function") NG.setView("mixer");
    }

    // Görünür kanalları tazele
    if (typeof NG.buildStrips === "function") NG.buildStrips();
    if (typeof NG.renderAll === "function") NG.renderAll();
    updateTopAccessBadge();
    if (!allowDsp) renderKioskPanel();
    if (NG.Mobile && typeof NG.Mobile.sync === "function") NG.Mobile.sync();
  }

  /* =========================================================
     1. KİOSK / KAFE SADE KONTROL PANELİ (#v-kiosk)
     ========================================================= */
  let kioskArmTimer = null;

  function renderKioskPanel() {
    const host = $("v-kiosk");
    if (!host) return;
    const u = getActiveUser();
    const br = NG.MixerBridge;
    const isLive = Boolean(br && br.connected && br.mode === "udp");
    const isDemo = Boolean(!br || br.mode === "demo");
    const maxDb = getMaxFaderDb();
    const aux = S.ch && S.ch[16];
    const auxMuted = Boolean(aux && aux.mute);
    const auxDbTxt = aux ? (typeof NG.dbTxt === "function" ? NG.dbTxt(aux.db) : `${aux.db.toFixed(1)} dB`) : "0.0 dB";
    const openStageCnt = Array.isArray(S.ch) ? S.ch.slice(0, 16).filter((c) => !c.mute).length : 0;
    const endArmed = Date.now() < ST.kioskEndArmedUntil;

    const showEndMacro = Boolean(u && u.perms && u.perms.stageEndMacro !== false);
    const showMusicMacro = Boolean(u && u.perms && u.perms.musicMuteMacro !== false);
    const showPlayerBtn = Boolean(u && u.screens && u.screens.tools === true);

    host.innerHTML = `
      <div class="kk-wrap">
        <div class="kk-head">
          <div class="kk-id">
            <span class="kk-badge">${esc(u.level)} · GÜVENLİ MOD</span>
            <b>${esc(u.name)}</b>
          </div>
          <div class="kk-pills">
            <span class="kk-pill ${maxDb < 10 ? "am" : "cy"}">🔊 SES LİMİTİ: ${maxDb >= 10 ? "LİMİTSİZ" : (maxDb + " dB")}</span>
            <span class="kk-pill ${isLive ? "ok" : "cy"}">${isLive ? "● XR18 CANLI" : (isDemo ? "◆ DEMO MODU" : "○ BAĞLI DEĞİL")}</span>
            <button type="button" class="kk-sw-btn" data-kkact="switch-user">🔒 KULLANICI</button>
          </div>
        </div>

        <div class="kk-grid">
          ${showEndMacro ? `
            <button type="button" class="kk-card ${endArmed ? "armed" : (openStageCnt === 0 ? "safe" : "amber")}" data-kkact="stage-end">
              <div class="kk-ic">🎸</div>
              <div class="kk-txt">
                <b>${endArmed ? "⚠ TEKRAR DOKUN · ONAYLA" : "KONSER BİTİŞİ · SAHNEYİ SUSTUR"}</b>
                <span>${endArmed
                  ? "CH01–CH16 ve FX Return MUTE yapılacak, AUX IN (Müzik) açık kalacak!"
                  : (openStageCnt === 0
                    ? "✓ Tüm sahne kanalları susturuldu · Jaklar güvenle çıkarılabilir"
                    : `${openStageCnt} sahne kanalı açık · AUX IN hariç hepsini tek dokunuşla sustur`)}</span>
              </div>
              <span class="kk-tag">${endArmed ? "ONAY BEKLİYOR" : (openStageCnt === 0 ? "GÜVENLİ" : "ÇİFT DOKUN")}</span>
            </button>
          ` : ""}

          ${showMusicMacro ? `
            <button type="button" class="kk-card ${auxMuted ? "red" : "green"}" data-kkact="music-mute">
              <div class="kk-ic">${auxMuted ? "🔇" : "🎵"}</div>
              <div class="kk-txt">
                <b>${auxMuted ? "KAFE MÜZİĞİ SUSTURULDU (AÇ)" : "KAFE MÜZİĞİ AÇIK · AUX IN"}</b>
                <span>Seviye: <b>${auxDbTxt}</b> · Dokunarak müziği sustur veya aç</span>
              </div>
              <span class="kk-tag">${auxMuted ? "MUTE" : "ÇALIYOR"}</span>
            </button>
          ` : ""}

          ${showPlayerBtn ? `
            <button type="button" class="kk-card cyan" data-kkact="open-player">
              <div class="kk-ic">▶</div>
              <div class="kk-txt">
                <b>TABLET MÜZİK &amp; TÖREN ÇALAR</b>
                <span>Tabletten doğrudan şarkı / marş listesi aç ve yönet</span>
              </div>
              <span class="kk-tag">AÇ ▸</span>
            </button>
          ` : ""}
        </div>

        <div class="kk-foot">
          <span>🛡 Bu profilde EQ, Gain, Gate, Comp ve mikser kurulum ayarları kilitlidir. Aşağıdaki izinli fader ile güvenle ses ayarı yapabilirsiniz.</span>
        </div>
      </div>
    `;

    host.querySelectorAll("[data-kkact]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.kkact;
        if (act === "switch-user") {
          NG.openAccessModal(false);
        } else if (act === "stage-end") {
          const now = Date.now();
          if (now < ST.kioskEndArmedUntil) {
            ST.kioskEndArmedUntil = 0;
            clearTimeout(kioskArmTimer);
            if (NG.MixerBridge && typeof NG.MixerBridge.runSafeStageEndMute === "function") {
              NG.MixerBridge.runSafeStageEndMute();
            }
            toast("✓ Konser Bitişi: CH01–16 & FX susturuldu, AUX IN açık!");
            renderKioskPanel();
          } else {
            ST.kioskEndArmedUntil = now + 3500;
            clearTimeout(kioskArmTimer);
            kioskArmTimer = setTimeout(() => {
              ST.kioskEndArmedUntil = 0;
              renderKioskPanel();
            }, 3600);
            renderKioskPanel();
          }
        } else if (act === "music-mute") {
          if (S.ch && S.ch[16]) {
            S.ch[16].mute = !S.ch[16].mute;
            if (NG.MixerBridge) NG.MixerBridge.setStripMute("ch", 16, S.ch[16].mute);
            if (typeof NG.renderAll === "function") NG.renderAll();
            renderKioskPanel();
          }
        } else if (act === "open-player") {
          if (S.tools) S.tools.activeTab = "recorder";
          if (typeof NG.setScreen === "function") NG.setScreen("tools");
        }
      });
    });
  }

  NG.Access = {
    getUser: getActiveUser,
    isAdmin,
    canScreen,
    canDsp,
    canChannel,
    canMasterFader,
    canMixRail,
    canLayers,
    getMaxFaderDb,
    clampFaderDb,
    applyDomPolicy,
    renderKioskPanel
  };

  /* =========================================================
     2. SETUP SOL MENÜ & SEKMELER
     ========================================================= */
  function syncLeftRails() {
    const topRail = $("stRailTop");
    const botRail = $("stRailBot");
    if (!topRail || !botRail) return;

    const adm = isAdmin();
    if (ST.activeTab === "users" && !adm) ST.activeTab = "system";

    const br = NG.MixerBridge;
    const isUdpOnline = Boolean(br && br.connected && br.mode === "udp");
    const isDemo = Boolean(!br || br.mode === "demo");

    topRail.innerHTML = `
      <button class="rb ${ST.activeTab === "system" ? "st-tab-active" : ""}" data-sttab="system">SYSTEM<br>SETUP</button>
      <button class="rb ${ST.activeTab === "network" ? "st-tab-active" : ""}" data-sttab="network">NETWORK<br>&amp; OSC</button>
      <button class="rb ${ST.activeTab === "show" ? "st-tab-active" : ""}" data-sttab="show">SHOW &amp;<br>BACKUP</button>
      <button class="rb ${ST.activeTab === "users" ? "st-tab-active" : ""}" data-sttab="users">${adm ? "USER<br>ACCESS" : "🔒 USER<br>ACCESS"}</button>
      <button class="rb ${ST.activeTab === "license" ? "st-tab-active" : ""}" data-sttab="license">🔑<br>LİSANS</button>
    `;

    botRail.innerHTML = `
      <button class="rb ${isUdpOnline ? "green on" : "cyan"}" data-stact="net-toggle">${isUdpOnline ? "XR18<br>CANLI" : (isDemo ? "DEMO<br>MODU" : "BAĞLAN<br>OSC")}</button>
      <button class="rb ${ST.system.keepAwake ? "amber on" : ""}" data-stact="sys-awake">EKRAN<br>${ST.system.keepAwake ? "AÇIK" : "OTO"}</button>
      <button class="rb cyan" data-stact="show-export">EXPORT<br>JSON</button>
      <button class="rb red" data-stact="sys-sync-all">FORCE<br>SYNC</button>
    `;
  }

  /* ----- TAB 1: SYSTEM SETUP (Gerçek Mikser & Tablet Ayarları) ----- */
  function renderSystemTab() {
    const sys = ST.system;
    const u = getActiveUser();
    const br = NG.MixerBridge;
    const activeProf = getActiveDriverProfile();
    sys.consoleModel = activeProf.name;

    const info = br && br.mixerInfo;
    const hwModel = (info && info.model) ? info.model : (activeProf.short || activeProf.id.toUpperCase());
    const hwFw = (info && info.firmware) ? `v${info.firmware}` : (br && br.mode === "demo" ? "DEMO" : "—");
    const usbCount = Array.isArray(S.ch) ? S.ch.filter((c) => c.src === "USB B").length : 0;
    const resetArmed = Date.now() < ST.resetArmedUntil;
    const pushArmed = Date.now() < (ST.pushArmedUntil || 0);
    const pushSt = (br && br.pushState) || { active: false, done: 0, total: 0 };
    const pushPct = pushSt.total > 0 ? Math.min(100, Math.round((pushSt.done / pushSt.total) * 100)) : 0;
    const isFs = Boolean(document.fullscreenElement);

    const isLive = Boolean(br && br.connected && br.mode === "udp");
    const isDemo = Boolean(typeof NG.isDemoActive === "function" && NG.isDemoActive());
    const connCls = isLive ? "ok" : (isDemo ? "cy" : "am");
    const connTxt = isLive ? "● CANLI BAĞLI" : (isDemo ? "◆ DEMO MODU" : "○ BAĞLI DEĞİL");
    const protoPort = `${activeProf.proto || "OSC/UDP"} · ${activeProf.port || 10024}`;

    return `
      <div class="st-sys-wrap">
        <div class="st-sys-top">
          <div class="st-card b-cy">
            <div class="st-ch">
              <div class="st-ctitle">MİKSER DONANIMI &amp; SES SAATİ</div>
              <span class="st-pill ${connCls}">${connTxt}</span>
            </div>

            <div class="st-hw-grid">
              <div class="st-active-mixer-box">
                <div class="st-am-info">
                  <div class="st-am-lbl">AKTİF MİKSER</div>
                  <div class="st-am-name">${esc(activeProf.name)}</div>
                  <div class="st-am-meta">
                    <span>${esc(protoPort)}</span>
                    <span class="st-am-status ${connCls}">${connTxt}</span>
                  </div>
                </div>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                  <button type="button" class="demo-tgl ${isDemo ? "on" : ""}" data-stact="sys-demo-toggle" title="Demo sinyal simülasyonunu aç / kapat">
                    <i class="dt-dot"></i><span>DEMO MODU</span><em>${isDemo ? "AÇIK" : "KAPALI"}</em>
                  </button>
                  <button type="button" class="st-dev-btn cy st-am-btn" data-stact="open-mixer-modal">🎛 MİKSER DEĞİŞTİR</button>
                </div>
              </div>

              <div class="st-sr-col">
                <div class="st-sublbl">SAMPLE RATE (/config/audio/sr)</div>
                <div class="st-sr-group two">
                  ${["48 kHz", "44.1 kHz"].map((sr) => `
                    <button class="st-sr-btn ${sys.sampleRate === sr ? "on" : ""}" data-stact="sys-sr-pick" data-val="${sr}">${sr}</button>
                  `).join("")}
                </div>
                <div class="st-sublbl" style="margin-top:4px;">DONANIM DURUMU</div>
                <div class="st-hw-mini">
                  <span>MODEL: <b>${esc(hwModel)}</b></span>
                  <span>FW: <b>${esc(hwFw)}</b></span>
                </div>
                <div class="st-hw-mini">
                  <span>PORT: <b>${esc(activeProf.proto || "OSC/UDP")} ${activeProf.port || 10024}</b></span>
                  <span>GİRİŞ: <b>${usbCount >= 16 ? "18-CH USB" : (usbCount > 0 ? `${usbCount} USB` : "ANALOG")}</b></span>
                </div>
              </div>
            </div>

            ${activeProf.id === "x32" && S.x32Io ? `
              <div class="st-x32-hwrow">
                <div class="st-sublbl">X32 CLOCK SYNC (/config/sync/source)</div>
                <div class="st-x32-pills">
                  ${[["0", "INT"], ["1", "AES50 A"], ["2", "AES50 B"], ["3", "CARD / DANTE"]].map(([v, lbl]) => `
                    <button class="${String(S.x32Io.clockSource || 0) === v ? "on" : ""}" data-stact="sys-x32-clock" data-val="${v}">${lbl}</button>
                  `).join("")}
                </div>
                <div class="st-sublbl" style="margin-top:3px;">EXPANSION CARD (USB / DANTE / SD)</div>
                <div class="st-x32-pills">
                  ${["X-USB", "X-DANTE", "X-LIVE", "X-MADI"].map((c) => `
                    <button class="${(S.x32Io.cardType || "X-USB") === c ? "on" : ""}" data-stact="sys-x32-card" data-val="${c}">${c}</button>
                  `).join("")}
                </div>
              </div>
            ` : ""}

            ${activeProf.id === "qu24" && S.qu24 ? `
              <div class="st-x32-hwrow st-qu24-hwrow">
                <div class="st-sublbl">QU-24 MIDI CHANNEL (TCP PORT 51325) · AKTİF: CH ${(S.qu24.midiCh || 0) + 1}</div>
                <div class="st-x32-pills">
                  <button data-stact="sys-qu24-midich" data-val="dec">− CH</button>
                  ${[0, 1, 2, 3, 15].map((ch0) => `
                    <button class="${(S.qu24.midiCh || 0) === ch0 ? "on" : ""}" data-stact="sys-qu24-midich" data-val="${ch0}">CH ${ch0 + 1}</button>
                  `).join("")}
                  <button data-stact="sys-qu24-midich" data-val="inc">+ CH</button>
                </div>
                <div class="st-sublbl" style="margin-top:3px;">GLOBAL SOURCE &amp; QU-DRIVE 18-CH KISAYOLU</div>
                <div class="st-x32-pills">
                  ${[["local", "LOCAL XLR"], ["dsnake", "dSNAKE"], ["usb", "USB / VSC"]].map(([k, lbl]) => `
                    <button class="${(S.qu24.globalSrc || "local") === k ? "on" : ""}" data-stact="sys-qu24-src" data-val="${k}">${lbl}</button>
                  `).join("")}
                  <button class="${S.qu24.quDrive && S.qu24.quDrive.state === "playing" ? "on" : ""}" data-stact="sys-qu24-drive" data-val="play">▶ PLAY</button>
                  <button data-stact="sys-qu24-drive" data-val="stop">⏹ STOP</button>
                </div>
              </div>
            ` : ""}

            <div class="ng-meta-pair" style="margin-top:auto;">
              <div class="ng-meta-cell ok st-easter-target" data-stact="ngmix-easter" title="NG MIX · NextGen OS 1.0"><span>NG MIX · MOTOR</span><b>NextGen OS 1.0</b></div>
              <div class="ng-meta-cell"><span>AKTİF ROL</span><b>${esc(u.name)} (${u.level})</b></div>
            </div>
          </div>

          <div class="st-card">
            <div class="st-ch">
              <div class="st-ctitle">TABLET ERGONOMİSİ &amp; SAHNE GÜVENLİĞİ</div>
              <button class="st-dev-btn am" data-stact="open-access">🔒 ROL DEĞİŞTİR</button>
            </div>

            <div class="st-sys-rows">
              <div class="st-sys-row">
                <span>DİL (LANGUAGE)</span>
                <div style="display:flex;gap:3px;flex-shrink:0;">
                  ${(NG.I18n ? NG.I18n.LANGS : [{ code: "en", short: "EN", name: "English" }, { code: "tr", short: "TR", name: "Türkçe" }]).map((lg) => `
                    <button class="${(NG.I18n ? NG.I18n.get() : "en") === lg.code ? "on" : ""}" style="min-width:34px;padding:0 5px;" data-stact="sys-lang" data-val="${lg.code}" title="${lg.name}">${lg.short}</button>
                  `).join("")}
                </div>
              </div>
              <div class="st-sys-row">
                <span>EKRAN DÜZENİ (TABLET / CEP TELEFONU MODU)</span>
                <div style="display:flex;gap:3px;flex-shrink:0;">
                  ${[["auto", "OTO"], ["tablet", "TABLET"], ["phone", "TELEFON"]].map(([k, lbl]) => `
                    <button class="${(sys.layoutMode || "auto") === k ? "on" : ""}" style="min-width:52px;padding:0 6px;" data-stact="sys-layout" data-val="${k}">${lbl}</button>
                  `).join("")}
                </div>
              </div>
              <div class="st-sys-row">
                <span>EKRANDA FADER SAYISI</span>
                <div style="display:flex;gap:3px;flex-shrink:0;">
                  ${[8, 10, 12].map((n) => `
                    <button class="${([8, 10, 12].includes(Number(sys.visibleFaders)) ? Number(sys.visibleFaders) : 10) === n ? "on" : ""}" style="min-width:44px;padding:0 6px;" data-stact="sys-visfaders" data-val="${n}">${n}</button>
                  `).join("")}
                </div>
              </div>
              <div class="st-sys-row">
                <span>EKRANI AÇIK TUT (UYKU MODUNU ENGELLE)</span>
                <button class="${sys.keepAwake ? "on" : ""}" data-stact="sys-awake">${sys.keepAwake ? "✓ AÇIK" : "KAPALI"}</button>
              </div>
              <div class="st-sys-row">
                <span>FADER DOKUNMA TEPKİSİ (X-AIR / GÖRECELİ)</span>
                <div style="display:flex;gap:3px;flex-shrink:0;">
                  ${[["relative", "GÖRECELİ"], ["absolute", "MUTLAK"]].map(([k, lbl]) => `
                    <button class="${(sys.faderTouch || "relative") === k ? "on" : ""}" style="min-width:68px;padding:0 6px;" data-stact="sys-fadertouch" data-val="${k}">${lbl}</button>
                  `).join("")}
                </div>
              </div>
              <div class="st-sys-row">
                <span>FADER HASSASİYETİ (DOKUNUŞ ÇARPANI)</span>
                <div style="display:flex;gap:3px;flex-shrink:0;">
                  ${[[0.45, "0.45x"], [0.7, "0.70x"], [0.85, "0.85x"], [1, "1.0x"]].map(([k, lbl]) => `
                    <button class="${(sys.fineFader ? 0.45 : (Number(sys.faderSens) || 0.85)) === k ? "on" : ""}" style="min-width:44px;padding:0 5px;" data-stact="sys-fadersens" data-val="${k}">${lbl}</button>
                  `).join("")}
                </div>
              </div>
              <div class="st-sys-row">
                <span>ÇİFT TIKLA FADER → 0 dB SIFIRLAMA</span>
                <button class="${sys.dblTapZero ? "on" : ""}" data-stact="sys-dblzero">${sys.dblTapZero ? "✓ AÇIK" : "KAPALI"}</button>
              </div>
              <div class="st-sys-row">
                <span>TAM EKRAN MODU (TABLET KİOSK GÖRÜNÜMÜ)</span>
                <button class="${isFs ? "on" : ""}" data-stact="sys-fullscreen">${isFs ? "✓ TAM EKRAN" : "AÇ"}</button>
              </div>
              <div class="st-sys-row">
                <span>FİZİKSEL SES TUŞLARI</span>
                <div style="display:flex;gap:3px;flex-shrink:0;">
                  ${[["block", "ENGELLE (KORUMA)"], ["fader", "SEÇİLİ FADER (±0.5 dB)"], ["system", "SİSTEM SESİ"]].map(([k, lbl]) => `
                    <button class="${(sys.volumeKeyMode || "block") === k ? "on" : ""}" style="min-width:0;padding:0 6px;" data-stact="sys-volkey" data-val="${k}">${lbl}</button>
                  `).join("")}
                </div>
              </div>
              <div class="st-sys-row">
                <span>SAHNE PARLAKLIĞI</span>
                <div class="st-bright-ctrl">
                  <button class="${!(sys.brightness >= 0) ? "on" : ""}" id="stBrightAutoBtn" style="min-width:44px;padding:0 6px;" data-stact="sys-bright-auto">OTO</button>
                  <input type="range" class="st-bright-range" id="stBrightRange" min="15" max="100" step="5" value="${sys.brightness >= 0 ? Math.round(sys.brightness * 100) : 70}">
                  <span class="st-bright-val" id="stBrightVal">${sys.brightness >= 0 ? `${Math.round(sys.brightness * 100)}%` : "OTO"}</span>
                </div>
              </div>
              <div class="st-sys-row">
                <span>OTURUMU HATIRLA (YENİDEN AÇILINCA ROLÜ KORU)</span>
                <button class="${ST.access.rememberSession ? "on" : ""}" data-stact="sys-remember">${ST.access.rememberSession ? "✓ KAYITLI" : "GEÇİCİ"}</button>
              </div>
            </div>
          </div>
        </div>

        <div class="st-sys-bot">
          <div class="st-act-card cy">
            <div>
              <b>📡 ÇİFT YÖNLÜ SENKRON (PULL ↔ PUSH)</b>
              <small>${pushSt.active
                ? `Miksere gönderiliyor: ${pushSt.done} / ${pushSt.total} (${pushPct}%)`
                : (pushArmed
                  ? "DİKKAT: Tekrar dokunursanız tabletteki tüm Show (+48V hariç) miksere yazılır!"
                  : `Miksere bağlıyken verileri çekin veya evde hazırladığınız Show'u ${esc(activeProf.short || hwModel || "MİKSER")} mikserine gönderin.`)}</small>
              ${pushSt.active ? `<div class="st-push-prog"><i style="width:${pushPct}%"></i></div>` : ""}
            </div>
            <div class="st-sync-pair">
              <button data-stact="sys-sync-all">⬇ MİKSERDEN ÇEK</button>
              <button class="${pushSt.active ? "armed" : (pushArmed ? "armed" : "push-btn")}" data-stact="sys-push-all">
                ${pushSt.active ? `✕ İPTAL (${pushPct}%)` : (pushArmed ? "⚠ TEKRAR DOKUN" : "⬆ MİKSERE GÖNDER")}
              </button>
            </div>
          </div>

          <div class="st-act-card am">
            <div>
              <b>🎸 HIZLI KONSER BİTİŞİ (SAHNEYİ SUSTUR)</b>
              <small>CH01–16 ve FX Return kanallarını MUTE yapar, AUX IN (kafe müziği) açık kalır.</small>
            </div>
            <button data-stact="sys-stage-end">AUX HARİÇ TÜM SAHNEYİ SUSTUR</button>
          </div>

          <div class="st-act-card rd">
            <div>
              <b>⚠ MİKSER SIFIRLAMA (FACTORY INIT)</b>
              <small>${resetArmed ? "DİKKAT: 3 sn içinde tekrar dokunursanız tüm 16 kanal 0 dB / düz sıfırlanır!" : "Tüm kanalları 0 dB, Pan Merkez, HPF 100 Hz temel sahne ayarına çeker (çift onaylı)."}</small>
            </div>
            <button class="${resetArmed ? "armed" : ""}" data-stact="sys-reset">${resetArmed ? "⚠ TEKRAR DOKUN · ONAYLA" : "MİKSERİ SIFIRLA"}</button>
          </div>
        </div>
      </div>
    `;
  }

  /* ----- Marka/Model Inline SVG Rozetleri (0 KB Ağ Yükü · Global Paylaşımlı) ----- */
  function getMixerBadgeSvg(fam) {
    const f = String(fam || "xr18").toLowerCase();
    if (f === "qu24") {
      return `<svg class="ng-mlogo is-qu24" viewBox="0 0 44 28" aria-hidden="true">
        <rect x="1" y="1" width="42" height="26" rx="5" fill="#1a0d12" stroke="#e53935" stroke-width="1.4"/>
        <rect x="4" y="4" width="36" height="4" rx="1.5" fill="#e53935" opacity="0.9"/>
        <text x="22" y="21" text-anchor="middle" fill="#ffffff" font-family="monospace" font-size="10.5" font-weight="800">Qu-24</text>
      </svg>`;
    }
    if (f === "x32") {
      return `<svg class="ng-mlogo is-x32" viewBox="0 0 44 28" aria-hidden="true">
        <rect x="1" y="1" width="42" height="26" rx="5" fill="#091a26" stroke="#1ec8ff" stroke-width="1.4"/>
        <rect x="4" y="4" width="36" height="4" rx="1.5" fill="#1ec8ff" opacity="0.85"/>
        <text x="22" y="21" text-anchor="middle" fill="#7ee8ff" font-family="monospace" font-size="11.5" font-weight="800">X32</text>
      </svg>`;
    }
    if (f === "demo") {
      return `<svg class="ng-mlogo is-demo" viewBox="0 0 44 28" aria-hidden="true">
        <rect x="1" y="1" width="42" height="26" rx="5" fill="#0c1824" stroke="#4f83a8" stroke-width="1.3"/>
        <path d="M8 16 Q14 7 22 14 T36 12" fill="none" stroke="#62d4ff" stroke-width="2" stroke-linecap="round"/>
        <text x="22" y="24" text-anchor="middle" fill="#9bc0dc" font-family="monospace" font-size="7" font-weight="700">DEMO</text>
      </svg>`;
    }
    return `<svg class="ng-mlogo is-xr18" viewBox="0 0 44 28" aria-hidden="true">
      <rect x="1" y="1" width="42" height="26" rx="5" fill="#1e1408" stroke="#ff9f1c" stroke-width="1.4"/>
      <circle cx="5.5" cy="7" r="1.4" fill="#ff9f1c"/><circle cx="38.5" cy="7" r="1.4" fill="#ff9f1c"/>
      <circle cx="5.5" cy="21" r="1.4" fill="#ff9f1c"/><circle cx="38.5" cy="21" r="1.4" fill="#ff9f1c"/>
      <text x="22" y="18.5" text-anchor="middle" fill="#ffd07a" font-family="monospace" font-size="11" font-weight="800">XR18</text>
    </svg>`;
  }
  NG.getMixerBadgeSvg = getMixerBadgeSvg;

  /* ----- TAB 2: NETWORK, CİHAZ BİLGİSİ & BAĞLANTI (Sync + Çoklu Mikser + AP/WLAN) ----- */
  function renderNetworkTab() {
    const net = ST.network;
    if (S.xrNet && S.xrNet.ap) Object.assign(net.ap, S.xrNet.ap);
    if (S.xrNet && S.xrNet.wlan) Object.assign(net.wlan, S.xrNet.wlan);
    const isXr18Wifi = (S.mixer === "xr18" || S.mixer === "demo");
    const allowedSubs = isXr18Wifi ? ["conn", "info", "ap", "wlan"] : ["conn", "info"];
    const sub = allowedSubs.includes(net.subTab) ? net.subTab : "conn";
    const br = NG.MixerBridge;
    const isUdp = Boolean(br && br.mode === "udp");
    const isOnline = Boolean(br && br.connected && br.mode === "udp");
    const health = (br && br.health) || "DEMO";
    const healthMsg = (br && br.healthMsg) || "DEMO MODU";
    const syncSt = (br && br.syncState) || { active: false, done: 0, total: 0 };
    const syncPct = syncSt.total > 0 ? Math.min(100, Math.round((syncSt.done / syncSt.total) * 100)) : 0;

    // Aktif mikserin varsayılan portu (değiştirilmemişse otomatik uyarla)
    const defPort = S.mixer === "qu24" ? "51325" : (S.mixer === "x32" ? "10023" : "10024");
    if (!net.port || ["10024", "10023", "51325"].includes(String(net.port))) {
      net.port = defPort;
    }

    const subBar = `
      <div class="st-net-subbar">
        <button type="button" class="${sub === "conn" ? "on" : ""}" data-stact="net-sub" data-val="conn">⚡ BAĞLANTI &amp; SYNC</button>
        <button type="button" class="${sub === "info" ? "on" : ""}" data-stact="net-sub" data-val="info">ℹ CİHAZ BİLGİSİ</button>
        ${isXr18Wifi ? `
          <button type="button" class="${sub === "ap" ? "on" : ""}" data-stact="net-sub" data-val="ap">📡 ACCESS POINT (AP)</button>
          <button type="button" class="${sub === "wlan" ? "on" : ""}" data-stact="net-sub" data-val="wlan">🌐 WLAN CLIENT</button>
        ` : ""}
      </div>
    `;

    if (sub === "info") {
      const fam = S.mixer === "qu24" ? "qu24" : (S.mixer === "x32" ? "x32" : (S.mixer === "demo" ? "demo" : "xr18"));
      const appVer = "NextGen Mix v2.5 (SW v153)";
      const lang = (NG.I18n && NG.I18n.getLang ? NG.I18n.getLang() : "TR").toUpperCase();
      const uiMode = ($("app") && $("app").classList.contains("is-phone")) ? "TELEFON (YATAY)" : "TABLET";
      const licSt = (NG.License && typeof NG.License.getStatus === "function") ? NG.License.getStatus() : null;
      const devCode = (licSt && licSt.deviceCode) || (NG.License && NG.License.deviceCode) || "WEB-DEMO";
      const licLabel = licSt ? (licSt.valid ? `✓ AKTİF (${licSt.tier || "PRO"})` : "DEMO / LİSANSSIZ") : "DEMO";

      const mInfo = (br && br.mixerInfo) || {};
      const mModel = mInfo.model || (fam === "qu24" ? "Allen & Heath Qu-24" : (fam === "x32" ? "Behringer X32 / M32" : "Behringer XR18 / MR18"));
      const mName = mInfo.name || (fam === "qu24" ? "Qu-24" : (fam === "x32" ? "X32" : "XR18"));
      const mFw = mInfo.firmware || (br && br.firmware) || "—";
      const mIp = (br && br.host) || net.ipOctets.join(".");
      const mPort = (br && br.port) || defPort;
      const mProto = fam === "qu24" ? "TCP 51325 (MIDI) + TCP 51326 (Native) + UDP 49152" : (fam === "x32" ? "UDP OSC (Port 10023)" : "UDP OSC (Port 10024)");
      const mMac = mInfo.mac || (net.devices.find(d => d.ip === mIp) && net.devices.find(d => d.ip === mIp).mac) || "—";
      const sr = (ST.system && ST.system.sampleRate) || "48 kHz";

      let extraCard = "";
      if (fam === "xr18" || fam === "demo") {
        const wl = net.wlan || {};
        const ap = net.ap || {};
        const usbInCnt = Array.isArray(S.ch) ? S.ch.filter(c => c && c.src === "USB B").length : 0;
        extraCard = `
          <div class="st-card b-am">
            <div class="st-ch">
              <div class="st-ctitle">📡 XR18 AĞ &amp; DONANIM ARAYÜZLERİ</div>
              <span class="st-pill cy">USB 18×18 · P16</span>
            </div>
            <div class="st-info-grid">
              <div class="st-info-item"><small>USB SES ARAYÜZÜ</small><b>18×18 USB (${usbInCnt} CH USB)</b></div>
              <div class="st-info-item"><small>ULTRANET P16</small><b>16-CH DİJİTAL ÇIKIŞ</b></div>
              <div class="st-info-item"><small>WLAN MODU</small><b>${esc(wl.mode || "DHCP")}</b></div>
              <div class="st-info-item"><small>ROUTER SSID</small><b>${esc(wl.ssid || "—")}</b></div>
              <div class="st-info-item"><small>SUBNET MASK</small><b>${esc(wl.mask || "255.255.255.0")}</b></div>
              <div class="st-info-item"><small>GATEWAY</small><b>${esc(wl.gateway || "192.168.1.1")}</b></div>
              <div class="st-info-item"><small>DAHİLİ AP SSID</small><b>${esc(ap.ssid || "XR18-AP")}</b></div>
              <div class="st-info-item"><small>AP KANAL / GÜV.</small><b>CH ${esc(ap.channel || 6)} · ${esc(ap.security || "WPA2")}</b></div>
            </div>
          </div>`;
      } else if (fam === "qu24") {
        const qu = S.qu24 || {};
        const auxOk = !!(br && br._tcp && br._tcp.isAuxConnected && br._tcp.isAuxConnected());
        const rtaOk = !!(br && br.meters && br.meters.live);
        const dsnCnt = Array.isArray(qu.chSrc) ? qu.chSrc.filter(x => x === "dsnake").length : 0;
        extraCard = `
          <div class="st-card b-am">
            <div class="st-ch">
              <div class="st-ctitle">🎛 QU-24 NATIVE &amp; DONANIM ARAYÜZLERİ</div>
              <span class="st-pill ${dsnCnt > 0 ? "ok" : "cy"}">dSNAKE · Qu-Drive</span>
            </div>
            <div class="st-info-grid">
              <div class="st-info-item"><small>dSNAKE STAGEBOX</small><b>${dsnCnt > 0 ? `● AKTİF (${dsnCnt} CH)` : "HAZIR (AB168 / AR2412)"}</b></div>
              <div class="st-info-item"><small>GLOBAL USB KAYNAK</small><b>${qu.usbGlobal === "usbb" ? "USB-B (32×30 PC)" : "Qu-Drive (18-CH)"}</b></div>
              <div class="st-info-item"><small>NATIVE TCP 51326</small><b>${auxOk ? "● BAĞLI" : "○ KAPALI"}</b></div>
              <div class="st-info-item"><small>CANLI RTA &amp; METRE</small><b>${rtaOk ? "● AKTİF (UDP)" : "○ BEKLİYOR"}</b></div>
              <div class="st-info-item"><small>AKTİF SAHNE</small><b>${esc(qu.activeSceneName || (qu.activeScene ? ("Scene " + qu.activeScene) : "—"))}</b></div>
              <div class="st-info-item"><small>MIDI CH / 16-CH AMM</small><b>CH ${(Number(qu.midiCh) || 0) + 1} · ${(S.automix && S.automix.xOn) ? "AMM ON" : "AMM OFF"}</b></div>
            </div>
          </div>`;
      } else if (fam === "x32") {
        const x32 = S.x32 || {};
        const card = String(x32.cardType || "X-USB").toUpperCase();
        const isDante = card.includes("DANTE");
        extraCard = `
          <div class="st-card ${isDante ? "b-gr" : "b-am"}">
            <div class="st-ch">
              <div class="st-ctitle">🎛 X32 / M32 GENİŞLEME KARTI &amp; SİSTEM ÖZETİ</div>
              <span class="st-pill ${isDante ? "ok" : "cy"}">${isDante ? "● DANTE AKTİF" : `${esc(card)} AKTİF`}</span>
            </div>
            <div class="st-info-grid">
              <div class="st-info-item"><small>GENİŞLEME KARTI</small><b>${isDante ? "● X-DANTE (Audinate 32×32)" : `● ${esc(card)} AKTİF`}</b></div>
              <div class="st-info-item"><small>CLOCK SYNC</small><b>${esc(x32.clockSync || "INTERNAL")}</b></div>
              <div class="st-info-item"><small>STAGEBOX (AES50)</small><b>AES50 A &amp; B (48+48 CH)</b></div>
              <div class="st-info-item"><small>ULTRANET / P16</small><b>16-CH DİJİTAL ÇIKIŞ</b></div>
              <div class="st-info-item"><small>MİMARİ</small><b>32 CH + 8 AUX · 16 BUS · 8 FX</b></div>
              <div class="st-info-item"><small>DONANIM DCA / MG</small><b>8 DCA · 6 MUTE GRP</b></div>
            </div>
          </div>`;
      }

      return `
        <div class="st-net-wrap">
          ${subBar}
          <div class="st-info-cols">
            <div class="st-card b-cy">
              <div class="st-ch">
                <div class="st-ctitle">📱 NEXTGEN MIX UYGULAMA BİLGİSİ</div>
                <span class="st-pill ok">${esc(licLabel)}</span>
              </div>
              <div class="st-info-grid">
                <div class="st-info-item"><small>UYGULAMA SÜRÜMÜ</small><b>${esc(appVer)}</b></div>
                <div class="st-info-item"><small>CİHAZ KODU</small><b>${esc(devCode)}</b></div>
                <div class="st-info-item"><small>ARAYÜZ DİLİ</small><b>${esc(lang)}</b></div>
                <div class="st-info-item"><small>EKRAN DÜZENİ</small><b>${esc(uiMode)}</b></div>
              </div>
            </div>

            <div class="st-card ${isOnline ? "b-gr" : "b-cy"}">
              <div class="st-ch">
                <div class="st-ctitle" style="display:flex;align-items:center;gap:8px">${getMixerBadgeSvg(fam)} BAĞLI MİKSER BİLGİSİ</div>
                <span class="st-pill ${isOnline ? "ok" : "cy"}">${isOnline ? "CANLI" : "DEMO"}</span>
              </div>
              <div class="st-info-grid">
                <div class="st-info-item"><small>MODEL / AD</small><b>${esc(mModel)} · ${esc(mName)}</b></div>
                <div class="st-info-item"><small>FIRMWARE SÜRÜMÜ</small><b>${esc(mFw)}</b></div>
                <div class="st-info-item"><small>IP ADRESİ : PORT</small><b>${esc(mIp)} : ${esc(mPort)}</b></div>
                <div class="st-info-item"><small>MAC ADRESİ</small><b>${esc(mMac)}</b></div>
                <div class="st-info-item full"><small>PROTOKOL</small><b>${esc(mProto)}</b></div>
                <div class="st-info-item"><small>SAMPLE RATE</small><b>${esc(sr)}</b></div>
                <div class="st-info-item"><small>BAĞLANTI SAĞLIĞI</small><b>${esc(healthMsg)}</b></div>
              </div>
            </div>
          </div>
          ${extraCard}
        </div>
      `;
    }

    if (sub === "ap") {
      const ap = net.ap;
      return `
        <div class="st-net-wrap">
          ${subBar}
          <div class="st-card b-cy">
            <div class="st-ch">
              <div class="st-ctitle">📡 XR18 DAHİLİ ACCESS POINT (AP) AYARLARI · /config/access/*</div>
              <button type="button" class="st-dev-btn ok" data-stact="net-ap-apply">✓ AP AYARLARINI MİKSERE YAZ</button>
            </div>
            <div class="st-wifi-grid">
              <div class="st-wifi-field full">
                <label>GÜVENLİK (SECURITY)</label>
                <div class="st-seg-row">
                  ${["OPEN", "WEP", "WPA", "WPA2"].map(sec => `
                    <button type="button" class="${ap.security === sec ? "on" : ""}" data-stact="net-ap-sec" data-val="${sec}">${sec}</button>
                  `).join("")}
                </div>
              </div>
              <div class="st-wifi-field">
                <label>AP SSID (AĞ ADI)</label>
                <input type="text" id="xrApSsid" maxlength="32" value="${esc(ap.ssid)}" placeholder="XR18-XX-XX-XX">
              </div>
              <div class="st-wifi-field">
                <label>AP ŞİFRE (KEY)</label>
                <input type="password" id="xrApKey" maxlength="63" value="${esc(ap.key)}" placeholder="En az 8 karakter (WPA/WPA2)">
              </div>
              <div class="st-wifi-field full">
                <label>WLAN KANAL (CHANNEL 1 – 11) · Seçili: CH ${ap.channel}</label>
                <div class="st-ch-grid">
                  ${Array.from({ length: 11 }, (_, i) => i + 1).map(ch => `
                    <button type="button" class="${Number(ap.channel) === ch ? "on" : ""}" data-stact="net-ap-ch" data-val="${ch}">${ch}</button>
                  `).join("")}
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (sub === "wlan") {
      const wl = net.wlan;
      const isDhcp = wl.mode === "DHCP";
      return `
        <div class="st-net-wrap">
          ${subBar}
          <div class="st-card b-cy">
            <div class="st-ch">
              <div class="st-ctitle">🌐 HARİCİ ROUTER (WLAN CLIENT) AYARLARI · /config/wlan/*</div>
              <button type="button" class="st-dev-btn ok" data-stact="net-wlan-apply">✓ WLAN AYARLARINI MİKSERE YAZ</button>
            </div>
            <div class="st-wifi-grid">
              <div class="st-wifi-field full">
                <label>GÜVENLİK (SECURITY)</label>
                <div class="st-seg-row">
                  ${["OPEN", "WEP", "WPA", "WPA2", "WPA3"].map(sec => `
                    <button type="button" class="${wl.security === sec ? "on" : ""}" data-stact="net-wlan-sec" data-val="${sec}">${sec}</button>
                  `).join("")}
                </div>
              </div>
              <div class="st-wifi-field">
                <label>ROUTER SSID (AĞ ADI)</label>
                <input type="text" id="xrWlanSsid" maxlength="32" value="${esc(wl.ssid)}" placeholder="SahneRouter_5G">
              </div>
              <div class="st-wifi-field">
                <label>ROUTER ŞİFRE (KEY)</label>
                <input type="password" id="xrWlanKey" maxlength="63" value="${esc(wl.key)}" placeholder="Wi-Fi şifresi">
              </div>
              <div class="st-wifi-field full">
                <label>IP ADRES MODU</label>
                <div class="st-seg-row">
                  <button type="button" class="${!isDhcp ? "on" : ""}" data-stact="net-wlan-mode" data-val="STATIC">STATIC IP</button>
                  <button type="button" class="${isDhcp ? "on" : ""}" data-stact="net-wlan-mode" data-val="DHCP">DHCP (OTOMATİK)</button>
                </div>
              </div>
              <div class="st-wifi-field">
                <label>IP ADDRESS</label>
                <input type="text" id="xrWlanIp" value="${esc(wl.ip)}" ${isDhcp ? "disabled" : ""} placeholder="192.168.1.54">
              </div>
              <div class="st-wifi-field">
                <label>SUBNET MASK</label>
                <input type="text" id="xrWlanMask" value="${esc(wl.mask)}" ${isDhcp ? "disabled" : ""} placeholder="255.255.255.0">
              </div>
              <div class="st-wifi-field full">
                <label>GATEWAY</label>
                <input type="text" id="xrWlanGw" value="${esc(wl.gateway)}" ${isDhcp ? "disabled" : ""} placeholder="192.168.1.1">
              </div>
            </div>
          </div>
        </div>
      `;
    }

    const ipStr = net.ipOctets.join(".");
    const activeVal = net.activeField === "PORT"
      ? (net.port || "0")
      : (net.ipOctets[Number(net.activeField.replace("OCT", "")) - 1] || "0");

    const logs = (br && typeof br.getTrafficLog === "function") ? br.getTrafficLog().slice(-14).reverse() : [];

    return `
      <div class="st-net-wrap">
        ${subBar}
        <div class="st-card b-am st-sync-safety" style="flex:0 0 auto;">
          <div class="st-ch">
            <div class="st-ctitle">🛡 SENKRONİZASYON YÖNÜ GÜVENLİĞİ &amp; OTO BAĞLANTI</div>
            <div class="st-sync-actrow">
              <button type="button" class="st-dev-btn ${net.autoConnect ? "ok" : ""}" data-stact="net-autoconn">${net.autoConnect ? "● AUTO CONNECT" : "○ AUTO CONNECT"}</button>
              <button type="button" class="st-dev-btn ${net.autoSync ? "ok" : ""}" data-stact="net-autosync">${net.autoSync ? "● AUTO SYNC" : "○ AUTO SYNC"}</button>
              <button type="button" class="st-dev-btn ${net.initArmed ? "rd" : ""}" data-stact="net-init-mixer">${net.initArmed ? "⚠ EMİN MİSİN? INITIALIZE" : "↺ INITIALIZE"}</button>
            </div>
          </div>
          <div class="st-sync-dirrow">
            <button type="button" class="st-sync-dirbtn ${net.syncDir === "mixer2app" ? "on-cy" : ""}" data-stact="net-sync-dir" data-val="mixer2app">
              <b>⬇ MIXER → APP (GÜVENLİ ÇEK)</b>
              <small>Canlı sahne mikserini korur, ayarları tablete okur</small>
            </button>
            <button type="button" class="st-sync-dirbtn ${net.syncDir === "app2mixer" ? "on-am" : ""}" data-stact="net-sync-dir" data-val="app2mixer">
              <b>⬆ APP → MIXER (SAHNEYİ YAZ)</b>
              <small>Offline hazırlanan sahneyi miksere gönderir (+48V korumalı)</small>
            </button>
            <button type="button" class="st-sync-gobtn" data-stact="net-sync-now">⚡ ŞİMDİ SYNC</button>
          </div>
        </div>

        <div class="st-card ${isOnline ? "b-gr" : "b-cy"}" style="flex:0 0 auto;">
          <div class="st-ch">
            <div class="st-ctitle">${S.mixer === "qu24" ? "QU-24 TCP / NATIVE BAĞLANTISI" : (S.mixer === "x32" ? "X32 / M32 UDP OSC BAĞLANTISI" : "XR18 / MR18 UDP OSC BAĞLANTISI")} · ${esc(healthMsg)}</div>
            <div>
              <span class="st-pill ${health === "OK" ? "ok" : (health === "WEAK" || health === "RECONNECTING" ? "am" : "cy")}">${esc(health)}</span>
              <button class="st-dev-btn cy" data-stact="net-scan">${net.scanning ? "TARANIYOR..." : "⟳ AĞI TARA (RESCAN)"}</button>
              <button class="st-dev-btn ${isOnline ? "rd" : "ok"}" data-stact="net-toggle">${isOnline ? "BAĞLANTIYI KES" : (isUdp ? "BAĞLAN" : "DEMO")}</button>
            </div>
          </div>

          ${syncSt.active ? `
            <div class="st-syncbar">
              <div class="st-syncfill" style="width:${syncPct}%"></div>
              <span>SENKRONİZASYON: ${syncSt.done} / ${syncSt.total} (${syncPct}%)</span>
            </div>
          ` : ""}

          <div class="st-dev-list">
            ${net.devices.length ? net.devices.map((d) => {
              const isCur = br && br.connected && br.host === d.ip && String(br.port) === String(d.port);
              const dFam = d.driverId || (String(d.port) === "51325" ? "qu24" : (String(d.port) === "10023" ? "x32" : "xr18"));
              const protoTag = dFam === "qu24" ? "TCP 51325" : (dFam === "x32" ? "UDP 10023" : "UDP 10024");
              return `
                <div class="st-dev-row ${isCur ? "conn" : ""}">
                  ${getMixerBadgeSvg(dFam)}
                  <div class="st-dev-info">
                    <b>${esc(d.name || d.model || "Mikser")}${d.firmware ? ` <em class="st-fw-tag">v${esc(String(d.firmware).replace(/^v/i, ""))}</em>` : ""}</b>
                    <small>${esc(d.ip)}:${esc(d.port)} · ${protoTag}${d.mac ? ` · MAC ${esc(d.mac)}` : ""}${d.simulated ? " · DEMO" : ""}</small>
                  </div>
                  <div class="st-dev-ping">${esc(d.ping || "CANLI")}</div>
                  <button class="st-dev-btn ${isCur ? "ok" : "cy"}" data-stact="net-pick-dev" data-id="${esc(d.id)}">
                    ${isCur ? "✓ BAĞLI" : "BAĞLAN"}
                  </button>
                </div>
              `;
            }).join("") : `
              <div class="st-dev-empty">
                <span>${net.scanNote || `Ağdaki tüm mikserleri (${S.mixer === "qu24" ? "Qu-24" : (S.mixer === "x32" ? "X32 / M32" : "XR18 / MR18")} dahil) bulmak için 'AĞI TARA'ya basın veya aşağıdan IP yazıp bağlanın.`}</span>
              </div>
            `}
          </div>
        </div>

        <div class="st-net-bot">
          <div class="st-card">
            <div class="st-ch">
              <div class="st-ctitle">DOĞRUDAN IP &amp; PORT İLE BAĞLAN</div>
              <span style="font-family:var(--mono);font-size:9.5px;color:var(--cy);font-weight:600;">${S.mixer === "qu24" ? "TCP 51325" : (S.mixer === "x32" ? "UDP 10023" : "UDP 10024")}</span>
            </div>

            <div class="st-direct-iprow">
              <div class="st-wifi-field" style="flex:2 1 150px">
                <label>MİKSER IP ADRESİ</label>
                <input type="text" id="stManualIp" inputmode="decimal" value="${esc(ipStr)}" placeholder="192.168.1.60">
              </div>
              <div class="st-wifi-field" style="flex:0 0 88px">
                <label>PORT</label>
                <input type="number" id="stManualPort" value="${esc(net.port)}" placeholder="${defPort}">
              </div>
              <button type="button" class="st-dev-btn ok st-direct-go" data-stact="net-manual-connect">⚡ BAĞLAN</button>
            </div>

            ${net.recentIps.length ? `
              <div class="st-recent-wrap">
                <small>SON KULLANILAN IP'LER (DOKUN → DOLDUR)</small>
                <div class="st-recent-chips">
                  ${net.recentIps.map((rip) => `
                    <button type="button" class="st-chip" data-stact="net-quick-ip" data-val="${esc(rip)}">${esc(rip)}</button>
                  `).join("")}
                </div>
              </div>
            ` : ""}
          </div>

          <div class="st-card">
            <div class="st-ch">
              <div class="st-ctitle">CANLI OSC TRAFİK MONİTÖRÜ (TX / RX)</div>
              <div>
                <button class="st-dev-btn cy" data-stact="osc-ping">PING</button>
                <button class="st-dev-btn ${ST.oscLogPaused ? "am" : ""}" data-stact="osc-pause">${ST.oscLogPaused ? "DEVAM" : "DURAKLAT"}</button>
                <button class="st-dev-btn rd" data-stact="osc-clear">TEMİZLE</button>
              </div>
            </div>

            <div class="st-osc-live">
              ${logs.length ? logs.map((m) => {
                const t = new Date(m.ts);
                const ts = `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}:${String(t.getSeconds()).padStart(2, "0")}`;
                const argTxt = (m.args || []).map((a) => {
                  if (a && typeof a === "object" && "value" in a) {
                    return typeof a.value === "number" ? (Number.isInteger(a.value) ? a.value : a.value.toFixed(2)) : String(a.value);
                  }
                  return typeof a === "number" ? (Number.isInteger(a) ? a : a.toFixed(2)) : String(a);
                }).join(" ");
                return `<div class="osc-line">
                  <span class="osc-ts">${ts}</span>
                  <span class="osc-dir ${m.dir === "TX" ? "tx" : "rx"}">${m.dir}</span>
                  <span class="osc-addr">${esc(m.address)}</span>
                  <span class="osc-arg">${esc(argTxt)}</span>
                </div>`;
              }).join("") : `<div class="osc-empty">Henüz OSC paketi yok. Bir fader oynatın veya PING butonuna basın.</div>`}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /* ----- TAB 3: SHOW & BACKUP (Gerçek Yerel Yedek + Tam JSON Export/Import) ----- */
  function getActiveMixerFamily() {
    const raw = String(S.mixer || (NG.MixerBridge && NG.MixerBridge.driverId) || "xr18").toLowerCase();
    return raw === "demo" ? "xr18" : raw;
  }

  function getActiveMixerLabel() {
    const p = getActiveDriverProfile();
    return p ? p.name : "BEHRINGER XR18";
  }

  function buildFullShowPayload() {
    const fam = getActiveMixerFamily();
    return {
      format: "nextgenmix-show-v2",
      driverId: fam,
      mixerModel: getActiveMixerLabel(),
      channelCount: Array.isArray(S.ch) ? S.ch.length : 17,
      exportedAt: new Date().toISOString(),
      showName: ST.show.currentName,
      mixer: {
        ch: S.ch,
        custom: S.custom,
        G: NG.G,
        fx: S.fx,
        fxRack: S.fxRack,
        buses: S.buses,
        mainLr: S.mainLr,
        fxRets: S.fxRets,
        rt: S.rt,
        scState: S.scState ? {
          list: S.scState.list || [],
          cues: S.scState.cues || [],
          rf: S.scState.rf || {},
          presets: S.scState.presets || []
        } : null,
        accessUsers: ST.access.users
      }
    };
  }

  function checkShowCompatibility(payload) {
    if (!payload || typeof payload !== "object") {
      return { ok: false, reason: "⛔ Geçersiz Show dosyası (NextGen Mix formatında değil)" };
    }
    const m = payload.mixer || payload;
    if (!Array.isArray(m.ch) || m.ch.length === 0) {
      return { ok: false, reason: "⛔ Geçersiz Show dosyası: kanal verisi bulunamadı (Qu-24 ham dosyası veya farklı format olabilir)" };
    }
    const activeFam = getActiveMixerFamily();
    const activeLbl = getActiveMixerLabel();
    const rawFileDrv = payload.driverId ? String(payload.driverId).toLowerCase() : "";
    const fileFam = rawFileDrv === "demo" ? "xr18" : rawFileDrv;
    if (fileFam && fileFam !== activeFam) {
      const fileLbl = payload.mixerModel || fileFam.toUpperCase();
      return {
        ok: false,
        reason: `⛔ Mikser Uyumsuzluğu! Bu Show "${fileLbl}" için; aktif mikser "${activeLbl}". Önce doğru mikseri seçin.`
      };
    }
    // Eski v2 dosyalarda driverId yoksa kanal sayısından koruma uygula
    const expectedCh = Array.isArray(S.ch) ? S.ch.length : 17;
    if (!fileFam && Math.abs(m.ch.length - expectedCh) > 2) {
      return {
        ok: false,
        reason: `⛔ Kanal Sayısı Uyumsuzluğu! Dosya ${m.ch.length} kanal, aktif mikser ${expectedCh} kanal.`
      };
    }
    return { ok: true };
  }

  function applyFullShowPayload(payload) {
    const chk = checkShowCompatibility(payload);
    if (!chk.ok) {
      toast(chk.reason);
      return false;
    }
    const m = payload.mixer || payload;
    if (Array.isArray(m.ch)) S.ch = m.ch;
    if (m.custom && typeof m.custom === "object") S.custom = m.custom;
    if (m.G && typeof m.G === "object" && NG.G) Object.assign(NG.G, m.G);
    if (m.fx && typeof m.fx === "object") S.fx = m.fx;
    if (Array.isArray(m.fxRack)) S.fxRack = m.fxRack;
    if (Array.isArray(m.buses)) S.buses = m.buses;
    if (m.mainLr && typeof m.mainLr === "object") S.mainLr = m.mainLr;
    if (Array.isArray(m.fxRets)) S.fxRets = m.fxRets;
    if (m.rt && typeof m.rt === "object") S.rt = m.rt;
    const importedSc = (m.scState && typeof m.scState === "object") ? m.scState : (m.scenes && typeof m.scenes === "object" ? m.scenes : null);
    if (importedSc) {
      if (!S.scState) S.scState = { list: [], cues: [], rf: {}, presets: [] };
      if (Array.isArray(importedSc.list)) S.scState.list = importedSc.list;
      else if (Array.isArray(importedSc.scenes)) S.scState.list = importedSc.scenes;
      if (Array.isArray(importedSc.cues)) S.scState.cues = importedSc.cues;
      if (importedSc.rf && typeof importedSc.rf === "object") S.scState.rf = importedSc.rf;
      if (Array.isArray(importedSc.presets)) S.scState.presets = importedSc.presets;
      if (typeof NG.saveScenesLocal === "function") NG.saveScenesLocal();
    }
    if (Array.isArray(m.accessUsers) && isAdmin()) {
      ST.access.users = normalizeUsers(m.accessUsers);
      saveAccess(ST.access);
    }
    S.showDriverId = getActiveMixerFamily();
    if (payload.showName) ST.show.currentName = String(payload.showName).slice(0, 40);
    if (typeof NG.saveCustomLayers === "function") NG.saveCustomLayers();
    if (typeof NG.buildStrips === "function") NG.buildStrips();
    if (typeof NG.renderAll === "function") NG.renderAll();
    applyDomPolicy();
    return true;
  }

  function renderShowTab() {
    const sh = ST.show;
    const scCnt = (S.scState && Array.isArray(S.scState.list)) ? S.scState.list.length : 0;
    const cueCnt = (S.scState && Array.isArray(S.scState.cues)) ? S.scState.cues.length : 0;
    const now = Date.now();
    const br = NG.MixerBridge;
    const pushSt = (br && br.pushState) || { active: false, done: 0, total: 0 };
    const pushPct = pushSt.total > 0 ? Math.min(100, Math.round((pushSt.done / pushSt.total) * 100)) : 0;
    const pushArmed = now < (ST.pushArmedUntil || 0);

    return `
      <div class="st-net-wrap">
        <div class="st-card b-cy" style="flex:0 0 auto;">
          <div class="st-ch">
            <div class="st-ctitle">TAM SHOW YEDEKLEME</div>
            <span class="st-pill ok">${ST.access.users.length} KULLANICI · ${scCnt} SAHNE · ${cueCnt} CUE</span>
          </div>

          <div class="st-show-name-row">
            <label for="stShowNameIn">SHOW ADI</label>
            <input id="stShowNameIn" class="st-text-in" type="text" maxlength="40" value="${esc(sh.currentName)}" placeholder="Örn: Universite_Kafe_XR18">
            <span class="st-show-last">${esc(sh.lastSaved)}</span>
          </div>

          <div class="st-show-acts">
            <button class="st-big-act ok" data-stact="show-snap">💾 YEREL YEDEK KAYDET</button>
            <button class="st-big-act cy" data-stact="show-export">⬇ DIŞA AKTAR (.JSON)</button>
            <button class="st-big-act am" data-stact="show-import">⬆ SHOW YÜKLE (.JSON)</button>
          </div>
          <div class="st-push-bar">
            <div class="st-push-info">
              <b>📤 TABLETTEN MİKSERE GÖNDER (PUSH TO MIXER)</b>
              <small>${pushSt.active
                ? `Miksere gönderiliyor: ${pushSt.done} / ${pushSt.total} (${pushPct}%)`
                : (pushArmed
                  ? "⚠ Tekrar dokunun: tüm kanallar, EQ, Gate, Comp, Sends, Bus/LR ve FX miksere yazılır (+48V korunur)"
                  : "Çevrimdışı hazırlanan veya içe aktarılan Show'u güvenli hızda XR18'e yazar (+48V göndermez)")}</small>
              ${pushSt.active ? `<div class="st-push-prog"><i style="width:${pushPct}%"></i></div>` : ""}
            </div>
            <button class="st-big-act ${pushSt.active || pushArmed ? "am" : "cy"}" style="height:34px;padding:0 14px;flex:none;" data-stact="sys-push-all">
              ${pushSt.active ? `✕ İPTAL (${pushPct}%)` : (pushArmed ? "⚠ TEKRAR DOKUN · ONAYLA" : "📤 MİKSERE GÖNDER")}
            </button>
          </div>
          <input type="file" id="stImportFile" accept=".json,application/json" style="display:none;">
        </div>

        <div class="st-card" style="flex:1;min-height:0;">
          <div class="st-ch">
            <div class="st-ctitle">TABLETTE KAYITLI YEREL YEDEKLER (${sh.backups.length})</div>
            <span style="font-size:8px;color:var(--mu);">Yüklemek için çift dokunma onaylıdır</span>
          </div>

          <div class="st-dev-list" style="flex:1;min-height:0;">
            ${sh.backups.length ? sh.backups.map((b, i) => {
              const armed = (ST.loadBackupArmIdx === i && now < ST.loadBackupArmUntil);
              return `
                <div class="st-dev-row">
                  <div class="st-dot" style="background:var(--cy);"></div>
                  <div class="st-dev-info">
                    <b>${esc(b.name)}</b>
                    <small>${esc(b.date)} · ${esc(b.info || "Tam Show Yedeği")}</small>
                  </div>
                  <button class="st-dev-btn ${armed ? "am" : "cy"}" data-stact="show-load-item" data-idx="${i}">
                    ${armed ? "⚠ TEKRAR DOKUN" : "YÜKLE"}
                  </button>
                  <button class="st-dev-btn rd" data-stact="show-del-item" data-idx="${i}">✕</button>
                </div>
              `;
            }).join("") : `
              <div class="st-dev-empty">
                <span>Henüz yerel yedek kaydedilmedi. Yukarıdaki <b>"BU TABLETE YEDEK KAYDET"</b> veya <b>"DIŞA AKTAR (.JSON)"</b> butonlarıyla tüm mikser kurulumunuzu güvenle yedekleyebilirsiniz.</span>
              </div>
            `}
          </div>
        </div>
      </div>
    `;
  }

  /* ----- TAB 4: USER ACCESS (ADMIN KİOSK & ÇOKLU KULLANICI YÖNETİMİ) ----- */
  function renderUsersTab() {
    const acc = ST.access;
    const editUser = acc.users.find((u) => u.id === acc.selectedEditUserId) || acc.users[0];
    const isEditPrimaryAdmin = editUser.id === "u-foh";
    const isEditAdmin = editUser.level === "ADMIN";
    const activeU = getActiveUser();

    const screenDefs = [
      ["routing", "Routing"],
      ["fx",      "FX Rack"],
      ["scenes",  "Scenes"],
      ["tools",   "Tools"],
      ["setup",   "Setup"]
    ];

    const permDefs = [
      ["dspEdit",        "DSP / EQ"],
      ["gainPhantom",    "Gain / +48V"],
      ["masterFader",    "Master LR"],
      ["mixRail",        "BUS / FX Şerit"],
      ["layers",         "Katmanlar"],
      ["stageEndMacro",  "🎸 Konser Bit."],
      ["musicMuteMacro", "🔇 Müzik Mute"]
    ];

    return `
      <div class="usr-layout">
        <!-- SOL SÜTUN: KULLANICI LİSTESİ (Tıklamak sadece düzenler, Admin düşmez!) -->
        <div class="st-card b-cy usr-col-left">
          <div class="st-ch">
            <div class="st-ctitle">PROFİLLER (${acc.users.length})</div>
            <span class="st-pill ok">ADMIN</span>
          </div>

          <div class="st-dev-list" style="flex:1;min-height:0;">
            ${acc.users.map((u) => {
              const sel = u.id === editUser.id;
              const isAct = u.id === activeU.id;
              const chSummary = u.level === "ADMIN"
                ? "Tüm Ekran & 17 Kanal"
                : `${u.allowedChannels.length === 1 && u.allowedChannels[0] === 17 ? "Sadece AUX IN" : (u.allowedChannels.length + " Kanal")} · Max ${u.maxFaderDb >= 10 ? "+10" : u.maxFaderDb}dB`;
              return `
                <div class="st-dev-row ${sel ? "conn" : ""}" data-stact="usr-select" data-id="${esc(u.id)}" style="cursor:pointer;">
                  <div class="st-dot" style="${u.level === "ADMIN" ? "background:var(--am);box-shadow:0 0 6px var(--am);" : ""}"></div>
                  <div class="st-dev-info">
                    <b>${esc(u.name)} ${isAct ? "★" : ""}</b>
                    <small>${u.level} · ${u.pinRequired ? "PIN" : "PİN'SİZ"} · ${chSummary}</small>
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          <div class="usr-add-row">
            <button class="st-dev-btn ok" data-stact="usr-add" data-val="JUNIOR">+ JUNIOR</button>
            <button class="st-dev-btn cy" data-stact="usr-add" data-val="SENIOR">+ SENIOR</button>
          </div>
          ${editUser.id !== activeU.id ? `
            <button class="st-big-act am" style="height:30px;font-size:8.5px;" data-stact="usr-impersonate" data-id="${esc(editUser.id)}">
              🔒 BU MODA GEÇ (TESLİM ET)
            </button>
          ` : `
            <div class="usr-safe-note">🛡 Admin listeye tıklasa bile yetkisi düşmez. Rol değiştirmek için üstten <b>Access</b> kullanın.</div>
          `}
        </div>

        <!-- SAĞ SÜTUN: SEÇİLİ PROFİL AYARLARI -->
        <div class="st-card usr-col-right">
          <div class="st-ch">
            <div class="st-ctitle">${esc(editUser.name)}</div>
            <div>
              ${isEditPrimaryAdmin ? `<span class="st-pill am">ANA ADMIN</span>` : `
                ${["JUNIOR", "SENIOR", "ADMIN"].map((lv) => `
                  <button class="st-dev-btn ${editUser.level === lv ? "am" : ""}" data-stact="usr-level" data-val="${lv}">${lv}</button>
                `).join("")}
                <button class="st-dev-btn rd" data-stact="usr-delete" title="Kullanıcıyı Sil">SİL</button>
              `}
            </div>
          </div>

          <!-- İSİM & PIN SATIRI -->
          <div class="usr-id-row">
            <input id="usrNameIn" class="st-text-in" type="text" maxlength="24" value="${esc(editUser.name)}" placeholder="Kullanıcı adı">
            <input id="usrPinIn" class="st-pin-in" type="text" inputmode="numeric" maxlength="6" value="${esc(editUser.pin)}" placeholder="PIN">
            <button class="st-dev-btn ok" data-stact="usr-save-meta">KAYDET</button>
            <button class="st-dev-btn ${editUser.pinRequired ? "am" : "cy"}" data-stact="usr-toggle-pinreq" ${isEditAdmin ? "disabled" : ""}>
              ${editUser.pinRequired ? "🔒 PIN" : "🔓 AÇIK"}
            </button>
          </div>

          ${isEditAdmin ? `
            <div class="usr-admin-banner">
              <b>👑 TAM YETKİLİ ADMIN PROFİLİ</b>
              <span>Bu profil tüm ekranlara, DSP bloklarına, 17 kanala ve +10 dB tam fader aralığına erişir. Master PIN <b>1985</b> acil geri dönüş için her zaman geçerlidir.</span>
            </div>
          ` : `
            <!-- MAKSİMUM SES TAVANI -->
            <div class="usr-sec">
              <div class="usr-sec-h"><span>MAKSİMUM SES TAVANI (FADER LİMİTİ)</span><b style="color:var(--am);">${editUser.maxFaderDb >= 10 ? "+10 dB (LİMİTSİZ)" : editUser.maxFaderDb + " dB"}</b></div>
              <div class="usr-cap-row">
                ${MAX_DB_CHOICES.map((c) => `
                  <button class="usr-cap-btn ${editUser.maxFaderDb === c.val ? "on" : ""}" data-stact="usr-maxdb" data-val="${c.val}">${c.lbl}</button>
                `).join("")}
              </div>
            </div>

            <!-- GÖRÜNÜR ÜST SEKMELER -->
            <div class="usr-sec">
              <div class="usr-sec-h"><span>GÖRÜNÜR ÜST SEKMELER (KAPALI OLAN EKRANDAN GİZLENİR)</span></div>
              <div class="usr-scr-row">
                ${screenDefs.map(([k, lbl]) => {
                  const on = Boolean(editUser.screens && editUser.screens[k]);
                  return `<button class="usr-pbtn ${on ? "open" : "locked"}" data-stact="usr-screen" data-key="${k}">${on ? "✓" : "✕"} ${lbl}</button>`;
                }).join("")}
              </div>
            </div>

            <!-- İŞLEME & KONTROL İZİNLERİ -->
            <div class="usr-sec">
              <div class="usr-sec-h"><span>DSP, ÇIKIŞ &amp; KAFE MAKRO İZİNLERİ</span></div>
              <div class="usr-perms">
                ${permDefs.map(([k, lbl]) => {
                  const on = Boolean(editUser.perms && editUser.perms[k]);
                  return `<button class="usr-pbtn ${on ? "open" : "locked"}" data-stact="usr-perm" data-key="${k}">${on ? "✓" : "✕"} ${lbl}</button>`;
                }).join("")}
              </div>
            </div>

            <!-- GÖRÜNÜR KANALLAR (1..16 + AUX IN) -->
            <div class="usr-sec">
              <div class="usr-sec-h">
                <span>GÖRÜNÜR KANALLAR (YALNIZCA YEŞİL OLANLAR ALTTA GÖRÜNÜR)</span>
                <div class="usr-ch-quick">
                  <button data-stact="usr-ch-preset" data-val="aux">SADECE AUX IN</button>
                  <button data-stact="usr-ch-preset" data-val="all">TÜMÜ (17)</button>
                  <button data-stact="usr-ch-preset" data-val="none">TEMİZLE</button>
                </div>
              </div>
              <div class="usr-chgrid">
                ${Array.from({ length: 16 }, (_, i) => i + 1).map((n) => {
                  const ok = editUser.allowedChannels.includes(n);
                  return `<button class="usr-ch ${ok ? "on" : ""}" data-stact="usr-ch" data-ch="${n}">${String(n).padStart(2, "0")}</button>`;
                }).join("")}
                <button class="usr-ch aux ${editUser.allowedChannels.includes(17) ? "on" : ""}" data-stact="usr-ch" data-ch="17">AUX IN</button>
              </div>
            </div>
          `}
        </div>
      </div>
    `;
  }

  /* ----- TAB 5: LİSANS (Çevrimdışı Cihaz-Kilitli ECDSA P-256) ----- */
  function renderLicenseTab() {
    const lic = NG.License ? NG.License.getSummary() : {
      deviceCode: "NGM-0000-0000", isAndroidNative: false, status: "UNLICENSED", reason: "Lisans modülü yüklenmedi", info: null
    };
    const isOk = lic.status === "VALID" && lic.info;
    const isWarn = lic.status === "UNLICENSED";
    const pillCls = isOk ? "ok" : (isWarn ? "am" : "cy");
    const pillTxt = isOk
      ? `✓ LİSANSLI · ${lic.info.tier}`
      : (lic.status === "EXPIRED" ? "✕ SÜRESİ DOLDU"
        : (lic.status === "REVOKED" ? "✕ İPTAL EDİLDİ"
          : (lic.status === "WRONG_DEVICE" ? "✕ FARKLI CİHAZ" : "DEMO MODU")));
    const expTxt = isOk
      ? (lic.info.expiry === "LIFETIME" ? "SÜRESİZ (ÖMÜR BOYU)" : `${lic.info.expiry} (${lic.info.daysLeft} gün kaldı)`)
      : "—";

    return `
      <div class="st-net-wrap">
        <div class="st-card ${isOk ? "b-gr" : "b-am"}" style="flex:0 0 auto;">
          <div class="st-ch">
            <div class="st-ctitle">CİHAZ KİMLİĞİ &amp; LİSANS DURUMU (${lic.isAndroidNative ? "ANDROID DONANIM" : "TARAYICI ÖNİZLEME"})</div>
            <span class="st-pill ${pillCls}">${esc(pillTxt)}</span>
          </div>

          <div class="lic-dev-box">
            <div class="lic-dev-left">
              <small>BU TABLETİN BENZERSİZ CİHAZ KODU (GELİŞTİRİCİYE GÖNDERİN)</small>
              <b id="stLicDevCode">${esc(lic.deviceCode)}</b>
            </div>
            <button class="st-big-act cy" style="height:38px;padding:0 16px;" data-stact="lic-copy-dev">📋 CİHAZ KODUNU KOPYALA</button>
          </div>

          <div class="ng-meta-pair">
            <div class="ng-meta-cell ${isOk ? "ok" : ""}"><span>DURUM</span><b>${esc(lic.reason)}</b></div>
            <div class="ng-meta-cell"><span>KULLANICI / MEKAN</span><b>${isOk ? esc(lic.info.name) : "—"}</b></div>
            <div class="ng-meta-cell"><span>PAKET / ID</span><b>${isOk ? esc(lic.info.tier + " · " + lic.info.id) : "DEMO"}</b></div>
            <div class="ng-meta-cell"><span>GEÇERLİLİK</span><b>${esc(expTxt)}</b></div>
          </div>
        </div>

        <div class="st-card b-cy" style="flex:1;min-height:0;">
          <div class="st-ch">
            <div class="st-ctitle">LİSANS KODU AKTİVASYONU (ÇEVRİMDIŞI ECDSA P-256 DOĞRULAMA)</div>
            ${isOk && isAdmin() ? `<button class="st-dev-btn rd" data-stact="lic-clear">LİSANSI KALDIR</button>` : ""}
          </div>

          <textarea id="stLicInput" class="lic-ta" rows="3" placeholder="Size verilen NGM1-... lisans kodunu buraya yapıştırın...">${esc(ST.licDraft || "")}</textarea>

          <div class="lic-act-row">
            <button class="st-big-act ok" data-stact="lic-activate">✓ LİSANSI DOĞRULA &amp; AKTİVE ET</button>
            <button class="st-big-act cy" data-stact="lic-paste">📋 PANODAN YAPIŞTIR</button>
            ${NG.DevTest && typeof NG.DevTest.renderLicenseButtonHtml === "function" ? NG.DevTest.renderLicenseButtonHtml() : ""}
          </div>

          ${ST.licFeedback ? `<div class="lic-fb ${ST.licFeedbackOk ? "ok" : "err"}">${esc(ST.licFeedback)}</div>` : ""}

          <div class="lic-guide">
            <b>Nasıl Çalışır?</b>
            <span>1) Yukarıdaki <b>Cihaz Kodunu</b> kopyalayıp geliştiriciye iletin. 2) Bu tablete özel üretilen <b>NGM1-...</b> kodunu yapıştırıp aktive edin. 3) Doğrulama tamamen çevrimdışıdır; sahnede internet olmadan XR18'e bağlanabilirsiniz.</span>
          </div>
        </div>
      </div>
    `;
  }

  function ensureSettingsScaffold(host) {
    if (!host) return;
    if (!host.querySelector("#stCenter")) {
      host.innerHTML = `
        <aside id="stRailTop" class="rail st-rail-top"></aside>
        <aside id="stRailBot" class="rail st-rail-bot"></aside>
        <section id="stCenter" class="st-center"></section>
      `;
    }
  }

  function renderSettingsScreen() {
    const host = $("settingsScreen");
    if (!host) return;

    ensureSettingsScaffold(host);
    syncLeftRails();
    const center = $("stCenter");
    if (!center) return;

    if (ST.activeTab === "system") center.innerHTML = renderSystemTab();
    else if (ST.activeTab === "network") center.innerHTML = renderNetworkTab();
    else if (ST.activeTab === "show") center.innerHTML = renderShowTab();
    else if (ST.activeTab === "users") center.innerHTML = renderUsersTab();
    else if (ST.activeTab === "license") center.innerHTML = renderLicenseTab();

    bindSettingsEvents();
    updateTopAccessBadge();
    if (NG.I18n && typeof NG.I18n.apply === "function") NG.I18n.apply(host);
  }

  /* =========================================================
     3. ACCESS MODAL (ÜST MENÜDEN HER ZAMAN ULAŞILABİLİR)
     ========================================================= */
  function ensureAccessModal() {
    let modal = $("accessModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "accessModal";
      modal.className = "hidden";
      document.body.appendChild(modal);
    }
    return modal;
  }

  function completeRoleSwitch(targetUser, closeModal = true) {
    const acc = ST.access;
    acc.activeUserId = targetUser.id;
    acc.selectedEditUserId = targetUser.id;
    acc.pendingUserId = null;
    acc.pinInput = "";
    acc.pinError = false;
    saveAccess(acc);

    if (ST.pendingTabAfterAuth === "users" && targetUser.level === "ADMIN") {
      ST.activeTab = "users";
      ST.pendingTabAfterAuth = null;
      if (closeModal) acc.modalOpen = false;
      if (typeof NG.setScreen === "function") NG.setScreen("setup");
    } else {
      ST.pendingTabAfterAuth = null;
      if (closeModal) acc.modalOpen = false;
    }

    applyDomPolicy();
    toast(`🔒 Aktif Kullanıcı: ${targetUser.name} (${targetUser.level})`);
    if (S.screen === "setup" || S.screen === "settings") {
      renderSettingsScreen();
    }
  }

  function renderAccessModal() {
    const modal = ensureAccessModal();
    const acc = ST.access;
    if (!acc.modalOpen) {
      modal.classList.add("hidden");
      return;
    }
    modal.classList.remove("hidden");

    const activeUser = getActiveUser();
    const pendingUser = acc.users.find((u) => u.id === acc.pendingUserId) || null;
    const dots = acc.pinInput ? "•".repeat(acc.pinInput.length) : "••••";

    modal.innerHTML = `
      <div class="pin-win">
        <div class="pin-head">
          <b>🛡 KULLANICI &amp; YETKİ GİRİŞİ</b>
          <span style="font-family:var(--mono);font-size:9px;color:var(--gr);font-weight:500;">AKTİF: ${esc(activeUser.level)}</span>
        </div>

        <div class="pin-role-list">
          ${acc.users.map((u) => {
            const isAct = u.id === acc.activeUserId;
            const isPend = pendingUser && pendingUser.id === u.id;
            const reqPin = u.level === "ADMIN" ? true : Boolean(u.pinRequired);
            const chInfo = u.level === "ADMIN" ? "Tam Yetki"
              : (u.allowedChannels.length === 1 && u.allowedChannels[0] === 17 ? "Sadece AUX IN" : `${u.allowedChannels.length} Kanal`);
            return `
              <button class="pin-role-btn ${isAct ? "active" : ""} ${isPend ? "pending" : ""} ${reqPin ? "req-pin" : ""}"
                data-accact="pick-role" data-id="${esc(u.id)}">
                <span class="pin-r-left">
                  <b>${esc(u.name)}</b>
                  <small>${u.level} · ${chInfo}</small>
                </span>
                <span class="badge">${isAct ? "✓ AKTİF" : (reqPin ? "🔒 PIN" : "TEK TIK")}</span>
              </button>
            `;
          }).join("")}
        </div>

        ${pendingUser ? `
          <div class="st-numpad-disp" style="border-color:${acc.pinError ? "var(--rd)" : "var(--am)"};">
            <small style="color:${acc.pinError ? "var(--rd)" : "var(--am)"};">
              ${acc.pinError ? "HATALI PIN! TEKRAR DENEYİN" : `${esc(pendingUser.name)} PIN`}
            </small>
            <b style="color:${acc.pinError ? "var(--rd)" : "var(--am)"};">${dots}</b>
          </div>

          <div class="st-numpad">
            ${["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => `
              <button data-accact="pin-digit" data-val="${n}">${n}</button>
            `).join("")}
            <button class="clr" data-accact="pin-clr">SİL</button>
            <button data-accact="pin-digit" data-val="0">0</button>
            <button class="ok" data-accact="pin-check">GİRİŞ</button>
          </div>
        ` : ""}

        <div class="pin-remember" data-accact="toggle-remember">
          <span>Oturumu Hatırla</span>
          <span class="st">${acc.rememberSession ? "✓ AÇIK" : "KAPALI"}</span>
        </div>

        <button class="pin-ok-btn" data-accact="done">KAPAT</button>
      </div>
    `;

    modal.onclick = (e) => {
      if (e.target === modal) {
        acc.modalOpen = false;
        acc.pendingUserId = null;
        acc.pinInput = "";
        acc.pinError = false;
        ST.pendingTabAfterAuth = null;
        renderAccessModal();
      }
    };

    modal.querySelectorAll("[data-accact]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.accact;
        const val = btn.dataset.val;

        if (act === "pick-role") {
          const target = acc.users.find((u) => u.id === btn.dataset.id);
          if (!target) return;
          if (target.id === acc.activeUserId && !ST.pendingTabAfterAuth) {
            acc.modalOpen = false;
            renderAccessModal();
            return;
          }
          const reqPin = target.level === "ADMIN" ? true : Boolean(target.pinRequired);
          acc.pinInput = "";
          acc.pinError = false;
          if (!reqPin) {
            completeRoleSwitch(target, true);
          } else {
            acc.pendingUserId = target.id;
          }
        } else if (act === "pin-digit" && pendingUser) {
          acc.pinError = false;
          if (acc.pinInput.length < 6) acc.pinInput += val;
          if (checkUserPin(pendingUser, acc.pinInput)) {
            completeRoleSwitch(pendingUser, true);
          }
        } else if (act === "pin-clr") {
          acc.pinInput = "";
          acc.pinError = false;
        } else if (act === "pin-check" && pendingUser) {
          if (checkUserPin(pendingUser, acc.pinInput)) {
            completeRoleSwitch(pendingUser, true);
          } else {
            acc.pinError = true;
            acc.pinInput = "";
          }
        } else if (act === "toggle-remember") {
          acc.rememberSession = !acc.rememberSession;
          saveAccess(acc);
        } else if (act === "done") {
          acc.modalOpen = false;
          acc.pendingUserId = null;
          acc.pinInput = "";
          acc.pinError = false;
          ST.pendingTabAfterAuth = null;
        }

        renderAccessModal();
      });
    });
  }

  NG.openAccessModal = function (preselectAdmin = false) {
    ST.access.modalOpen = true;
    const adminUser = ST.access.users.find((u) => u.id === "u-foh") || ST.access.users.find((u) => u.level === "ADMIN");
    ST.access.pendingUserId = (preselectAdmin && adminUser) ? adminUser.id : null;
    ST.access.pinInput = "";
    ST.access.pinError = false;
    renderAccessModal();
  };

  /* =========================================================
     4. OLAY BAĞLANTILARI
     ========================================================= */
  function rememberIp(ip) {
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return;
    ST.network.recentIps = [ip, ...ST.network.recentIps.filter((x) => x !== ip)].slice(0, 5);
    saveJson(RECENT_IPS_KEY, ST.network.recentIps);
  }

  let resetArmTimer = null;

  function handleSetupAction(el) {
    const act = el.dataset.stact;
    const val = el.dataset.val;
    if (!act) return;

    const net = ST.network;
    const sys = ST.system;
    const acc = ST.access;
    const editUser = acc.users.find((u) => u.id === acc.selectedEditUserId) || acc.users[0];

    switch (act) {
      case "open-access":
        NG.openAccessModal(false);
        return;

      case "open-mixer-modal":
        if (typeof NG.openMixerModal === "function") NG.openMixerModal();
        return;

      case "net-toggle": {
        const ip = net.ipOctets.join(".");
        const port = parseInt(net.port, 10) || 10024;
        rememberIp(ip);
        if (NG.MixerBridge) {
          if (NG.MixerBridge.connected && NG.MixerBridge.mode === "udp") {
            NG.MixerBridge.disconnect("Kullanıcı bağlantıyı kesti");
          } else {
            const curId = getActiveDriverProfile().id;
            const drvId = curId === "demo" ? "xr18" : curId;
            NG.MixerBridge.connect(ip, port, drvId).then(() => renderSettingsScreen());
          }
        }
        break;
      }

      case "net-scan":
        net.scanning = true;
        net.scanNote = "Ağda /xinfo taraması yapılıyor...";
        renderSettingsScreen();
        if (NG.MixerBridge && typeof NG.MixerBridge.discover === "function") {
          NG.MixerBridge.discover(1500).then((found) => {
            net.scanning = false;
            if (Array.isArray(found) && found.length > 0) {
              net.devices = found.map((f, idx) => ({
                id: "dev-" + idx + "-" + f.ip,
                name: `${f.name || f.model}${f.firmware ? " (FW " + f.firmware + ")" : ""}`,
                ip: f.ip,
                port: String(f.port || 10024),
                ping: f.simulated ? "DEMO" : "CANLI",
                simulated: Boolean(f.simulated)
              }));
              net.scanNote = `${found.length} cihaz bulundu.`;
            } else {
              net.devices = [];
              net.scanNote = "Ağda yanıt veren mikser bulunamadı (aynı Wi-Fi ve UDP 10024 kontrol edin).";
            }
            renderSettingsScreen();
          });
        } else {
          net.scanning = false;
        }
        return;

      case "net-pick-dev": {
        const dev = net.devices.find((d) => d.id === el.dataset.id);
        if (dev) {
          net.ipOctets = dev.ip.split(".");
          net.port = String(dev.port);
          rememberIp(dev.ip);
          if (NG.MixerBridge) {
            NG.MixerBridge.connect(dev.ip, parseInt(dev.port, 10) || 10024, "xr18").then(() => renderSettingsScreen());
          }
        }
        break;
      }

      case "net-sub":
        net.subTab = val || "conn";
        net.initArmed = false;
        break;

      case "net-sync-dir":
        net.syncDir = val === "app2mixer" ? "app2mixer" : "mixer2app";
        try { localStorage.setItem("ngmix_sync_dir", net.syncDir); } catch (_) {}
        toast(net.syncDir === "mixer2app" ? "Sync Yönü: MIXER → APP (Güvenli)" : "Sync Yönü: APP → MIXER (Yazma)");
        break;

      case "net-autoconn":
        net.autoConnect = !net.autoConnect;
        try { localStorage.setItem("ngmix_auto_conn", net.autoConnect ? "1" : "0"); } catch (_) {}
        break;

      case "net-autosync":
        net.autoSync = !net.autoSync;
        try { localStorage.setItem("ngmix_auto_sync", net.autoSync ? "1" : "0"); } catch (_) {}
        break;

      case "net-sync-now": {
        const br = NG.MixerBridge;
        if (!br) break;
        if (net.syncDir === "app2mixer") {
          if (typeof br.pushShowToMixer === "function") {
            toast("⬆ APP → MIXER gönderiliyor (+48V korumalı)...");
            br.pushShowToMixer({ includePhantom: false }).then(() => {
              toast("✓ APP → MIXER senkronizasyonu tamamlandı.");
              renderSettingsScreen();
            });
          }
        } else if (typeof br.startFullSync === "function") {
          toast("⬇ MIXER → APP tam senkron başlatıldı...");
          br.startFullSync();
        } else if (typeof br.syncNow === "function") {
          br.syncNow();
        }
        break;
      }

      case "net-init-mixer":
        if (!net.initArmed) {
          net.initArmed = true;
          toast("⚠ Tekrar dokunun: Tüm kanallar Factory Init ile sıfırlanacak!");
          setTimeout(() => { net.initArmed = false; if (S.screen === "setup") renderSettingsScreen(); }, 4500);
        } else {
          net.initArmed = false;
          if (typeof NG.factoryInitMixer === "function") NG.factoryInitMixer();
          else if (NG.MixerBridge && NG.MixerBridge.send) NG.MixerBridge.send("/-action/initall", [{ type: "i", value: 1 }]);
          toast("↺ Mikser Factory Initialize komutu gönderildi.");
        }
        break;

      case "net-ap-sec":
        net.ap.security = val;
        break;

      case "net-ap-ch":
        net.ap.channel = Math.max(1, Math.min(11, Number(val) || 6));
        break;

      case "net-ap-apply": {
        const ssidEl = $("xrApSsid"), keyEl = $("xrApKey");
        if (ssidEl) net.ap.ssid = ssidEl.value.trim();
        if (keyEl) net.ap.key = keyEl.value;
        if (!S.xrNet) S.xrNet = { ap: {}, wlan: {} };
        S.xrNet.ap = Object.assign({}, net.ap);
        if (NG.MixerBridge && NG.MixerBridge.applyAccessPoint) NG.MixerBridge.applyAccessPoint(net.ap);
        toast(`✓ XR18 AP ayarları gönderildi (${net.ap.ssid} · CH ${net.ap.channel} · ${net.ap.security})`);
        break;
      }

      case "net-wlan-sec":
        net.wlan.security = val;
        break;

      case "net-wlan-mode":
        net.wlan.mode = val === "STATIC" ? "STATIC" : "DHCP";
        break;

      case "net-wlan-apply": {
        const sEl = $("xrWlanSsid"), kEl = $("xrWlanKey"), ipEl = $("xrWlanIp"), mkEl = $("xrWlanMask"), gwEl = $("xrWlanGw");
        if (sEl) net.wlan.ssid = sEl.value.trim();
        if (kEl) net.wlan.key = kEl.value;
        if (ipEl) net.wlan.ip = ipEl.value.trim();
        if (mkEl) net.wlan.mask = mkEl.value.trim();
        if (gwEl) net.wlan.gateway = gwEl.value.trim();
        if (!S.xrNet) S.xrNet = { ap: {}, wlan: {} };
        S.xrNet.wlan = Object.assign({}, net.wlan);
        if (NG.MixerBridge && NG.MixerBridge.applyWlanClient) NG.MixerBridge.applyWlanClient(net.wlan);
        toast(`✓ XR18 WLAN Client gönderildi (${net.wlan.ssid || "Router"} · ${net.wlan.mode})`);
        break;
      }

      case "net-quick-ip":
        if (val && /^\d+\.\d+\.\d+\.\d+$/.test(val)) {
          net.ipOctets = val.split(".");
          const ipEl = $("stManualIp");
          if (ipEl) ipEl.value = val;
          toast(`IP seçildi: ${val} — BAĞLAN'a basın`);
        }
        break;

      case "net-manual-connect": {
        const ipEl = $("stManualIp");
        const portEl = $("stManualPort");
        const ip = (ipEl ? ipEl.value : net.ipOctets.join(".")).trim();
        if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
          toast("⚠ Geçerli bir IP adresi girin (örn. 192.168.1.60)");
          break;
        }
        net.ipOctets = ip.split(".");
        const defP = S.mixer === "qu24" ? 51325 : (S.mixer === "x32" ? 10023 : 10024);
        const port = parseInt(portEl ? portEl.value : net.port, 10) || defP;
        net.port = String(port);
        rememberIp(ip);
        if (NG.MixerBridge) {
          const curId = getActiveDriverProfile().id;
          const drvId = curId === "demo" ? (port === 51325 ? "qu24" : (port === 10023 ? "x32" : "xr18")) : curId;
          toast(`⚡ Bağlanılıyor: ${ip}:${port} (${drvId.toUpperCase()})...`);
          NG.MixerBridge.connect(ip, port, drvId).then(() => renderSettingsScreen());
        }
        break;
      }

      case "osc-ping":
        if (NG.MixerBridge && typeof NG.MixerBridge.pingNow === "function") NG.MixerBridge.pingNow();
        break;

      case "osc-pause":
        ST.oscLogPaused = !ST.oscLogPaused;
        break;

      case "osc-clear":
        if (NG.MixerBridge && typeof NG.MixerBridge.clearTrafficLog === "function") NG.MixerBridge.clearTrafficLog();
        break;

      case "sys-sr-pick":
        sys.sampleRate = val;
        saveSysPrefs(sys);
        if (NG.MixerBridge && typeof NG.MixerBridge.setSampleRate === "function") {
          NG.MixerBridge.setSampleRate(val);
        }
        toast(`Sample Rate: ${val}`);
        break;

      case "sys-x32-clock":
        if (S.x32Io) {
          S.x32Io.clockSource = Number(val) || 0;
          if (NG.MixerBridge && typeof NG.MixerBridge.setX32ClockSource === "function") {
            NG.MixerBridge.setX32ClockSource(S.x32Io.clockSource);
          }
          toast(`Clock Sync: ${["INT", "AES50 A", "AES50 B", "CARD / DANTE"][S.x32Io.clockSource] || "INT"}`);
        }
        break;

      case "sys-x32-card":
        if (S.x32Io && val) {
          S.x32Io.cardType = val;
          toast(`Expansion Card: ${val}`);
        }
        break;

      case "sys-qu24-midich":
        if (S.qu24) {
          let nextCh = S.qu24.midiCh || 0;
          if (val === "dec") nextCh = (nextCh + 15) % 16;
          else if (val === "inc") nextCh = (nextCh + 1) % 16;
          else nextCh = Math.max(0, Math.min(15, Number(val) || 0));
          S.qu24.midiCh = nextCh;
          if (NG.MixerBridge && typeof NG.MixerBridge.setQuMidiChannel === "function") {
            NG.MixerBridge.setQuMidiChannel(nextCh);
          }
          toast(`Qu-24 MIDI Kanalı: CH ${nextCh + 1}`);
        }
        break;

      case "sys-qu24-src":
        if (S.qu24 && val) {
          S.qu24.globalSrc = val;
          const cnt = val === "usb" ? 18 : 27;
          for (let i = 0; i < cnt; i++) {
            S.qu24.chSrc[i] = val;
            if (S.ch[i]) S.ch[i].src = val === "usb" ? "USB B" : (val === "dsnake" ? "dSNAKE" : "LOCAL XLR");
            if (NG.MixerBridge && typeof NG.MixerBridge.setQuChInputSource === "function") {
              NG.MixerBridge.setQuChInputSource(i, val);
            }
          }
          toast(`Qu-24 Global Source: ${val.toUpperCase()}`);
        }
        break;

      case "sys-qu24-drive":
        if (S.qu24 && S.qu24.quDrive && val) {
          S.qu24.quDrive.state = val === "play" ? "playing" : "stopped";
          if (NG.MixerBridge && typeof NG.MixerBridge.setQuDriveTransport === "function") {
            NG.MixerBridge.setQuDriveTransport(val, S.qu24.quDrive.mode || "multitrack");
          }
          toast(`Qu-Drive 18-CH: ${val.toUpperCase()}`);
        }
        break;

      case "sys-demo-toggle":
        if (typeof NG.setDemoMode === "function") {
          NG.setDemoMode(!NG.isDemoActive());
        }
        break;

      case "sys-awake":
        sys.keepAwake = !sys.keepAwake;
        saveSysPrefs(sys);
        syncWakeLock(sys.keepAwake);
        break;

      case "sys-fine":
        sys.fineFader = !sys.fineFader;
        sys.faderSens = sys.fineFader ? 0.45 : 0.85;
        saveSysPrefs(sys);
        toast(sys.fineFader ? "Hassas Fader Modu AÇIK (0.45x)" : "Dengeli Fader Modu (0.85x)");
        break;

      case "sys-fadertouch":
        sys.faderTouch = val === "absolute" ? "absolute" : "relative";
        saveSysPrefs(sys);
        toast(sys.faderTouch === "relative" ? "Göreceli Fader (Sıçramasız X-Air Hissi)" : "Mutlak Fader (Dokunulan Yere Atlar)");
        break;

      case "sys-fadersens": {
        const sVal = Number(val) || 0.85;
        sys.faderSens = sVal;
        sys.fineFader = sVal <= 0.46;
        saveSysPrefs(sys);
        toast(`Fader Hassasiyeti: ${sVal.toFixed(2)}x`);
        break;
      }

      case "sys-dblzero":
        sys.dblTapZero = !sys.dblTapZero;
        saveSysPrefs(sys);
        break;

      case "sys-lang":
        if (NG.I18n && val) {
          NG.I18n.set(val);
          const lg = NG.I18n.LANGS.find((l) => l.code === val);
          toast(`🌐 ${lg ? lg.name : val.toUpperCase()}`);
        }
        break;

      case "sys-layout":
        sys.layoutMode = val || "auto";
        saveSysPrefs(sys);
        if (NG.Mobile && typeof NG.Mobile.sync === "function") NG.Mobile.sync();
        toast(`Ekran Düzeni: ${sys.layoutMode === "phone" ? "TELEFON" : (sys.layoutMode === "tablet" ? "TABLET" : "OTOMATİK")}`);
        break;

      case "sys-visfaders": {
        const cnt = [8, 10, 12].includes(Number(val)) ? Number(val) : 10;
        sys.visibleFaders = cnt;
        saveSysPrefs(sys);
        if (typeof NG.applyVisibleFaders === "function") NG.applyVisibleFaders(cnt);
        toast(`Ekranda Fader Sayısı: ${cnt}`);
        break;
      }

      case "sys-fullscreen":
        try {
          if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            document.documentElement.requestFullscreen().then(() => renderSettingsScreen()).catch(() => {});
          } else if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().then(() => renderSettingsScreen()).catch(() => {});
          }
        } catch (_) {}
        return;

      case "sys-volkey": {
        const mode = ["block", "fader", "system"].includes(val) ? val : "block";
        sys.volumeKeyMode = mode;
        saveSysPrefs(sys);
        syncVolumeKeyMode(mode);
        const lbl = mode === "fader" ? "Seçili Fader (±0.5 dB)" : (mode === "system" ? "Sistem Sesi" : "Engelle (Koruma)");
        toast(`Fiziksel Ses Tuşları: ${lbl}`);
        break;
      }

      case "sys-bright-auto":
        sys.brightness = -1;
        syncScreenBrightness(-1);
        toast("Sahne Parlaklığı: OTO (Sistem)");
        break;

      case "sys-remember":
        acc.rememberSession = !acc.rememberSession;
        saveAccess(acc);
        break;

      case "sys-sync-all":
        if (NG.MixerBridge && typeof NG.MixerBridge.requestFullSync === "function") {
          NG.MixerBridge.requestFullSync();
          toast("📡 Tam senkronizasyon başlatıldı");
        }
        break;

      case "sys-push-all": {
        const br = NG.MixerBridge;
        if (!br || typeof br.pushShowToMixer !== "function") break;
        if (br.pushState && br.pushState.active) {
          br.cancelPush();
          toast("⏹ Miksere gönderim iptal edildi");
          break;
        }
        const now = Date.now();
        if (now >= (ST.pushArmedUntil || 0)) {
          ST.pushArmedUntil = now + 3800;
          clearTimeout(ST._pushArmTmr);
          ST._pushArmTmr = setTimeout(() => {
            ST.pushArmedUntil = 0;
            if ((S.screen === "setup" || S.screen === "settings") && (ST.activeTab === "system" || ST.activeTab === "show")) {
              renderSettingsScreen();
            }
          }, 3900);
          break;
        }
        ST.pushArmedUntil = 0;
        clearTimeout(ST._pushArmTmr);
        toast("📤 Show miksere gönderiliyor…");
        br.pushShowToMixer({ includePhantom: false }).then((res) => {
          if (res && res.ok) {
            toast(`✓ Show miksere gönderildi (${res.done} OSC · ${res.demo ? "DEMO" : "XR18"})`);
          }
          if (S.screen === "setup" || S.screen === "settings") renderSettingsScreen();
        });
        break;
      }

      case "sys-stage-end":
        if (NG.MixerBridge && typeof NG.MixerBridge.runSafeStageEndMute === "function") {
          NG.MixerBridge.runSafeStageEndMute();
          toast("✓ Konser Bitişi: CH01–16 & FX susturuldu, AUX IN açık!");
        }
        break;

      case "sys-reset": {
        const now = Date.now();
        if (now >= ST.resetArmedUntil) {
          ST.resetArmedUntil = now + 3500;
          clearTimeout(resetArmTimer);
          resetArmTimer = setTimeout(() => {
            ST.resetArmedUntil = 0;
            if (S.screen === "setup" && ST.activeTab === "system") renderSettingsScreen();
          }, 3600);
          break;
        }
        ST.resetArmedUntil = 0;
        clearTimeout(resetArmTimer);
        if (Array.isArray(S.ch)) {
          S.ch.forEach((ch, idx) => {
            ch.db = 0; ch.mute = false; ch.pan = 0; ch.gain = 18; ch.lc = idx < 16; ch.lcFreq = 100;
            if (NG.MixerBridge) {
              NG.MixerBridge.setStripFader("ch", idx, 0);
              NG.MixerBridge.setStripMute("ch", idx, false);
              NG.MixerBridge.setPan(idx, 0);
              if (idx < 16) {
                NG.MixerBridge.setHpfOn(idx, true);
                NG.MixerBridge.setHpfFreq(idx, 100);
              }
            }
          });
        }
        if (NG.G) { NG.G.mdb = 0; NG.G.mmute = false; }
        if (typeof NG.buildStrips === "function") NG.buildStrips();
        if (typeof NG.renderAll === "function") NG.renderAll();
        toast("✓ Mikser temel sahne ayarına sıfırlandı");
        break;
      }

      /* --- SHOW & BACKUP --- */
      case "show-export": {
        const payload = buildFullShowPayload();
        const safeName = (ST.show.currentName || "NextGen_Show").replace(/[^a-zA-Z0-9_-]/g, "_");
        NG.downloadTextFile(`${safeName}.json`, JSON.stringify(payload, null, 2), "application/json");
        ST.show.lastSaved = "Az önce JSON kaydedildi";
        break;
      }

      case "show-import": {
        const inp = $("stImportFile");
        if (inp) inp.click();
        return;
      }

      case "show-snap": {
        const nowD = new Date();
        const dt = `${nowD.toLocaleDateString("tr-TR")} ${nowD.toTimeString().slice(0, 5)}`;
        const scCnt = (S.scState && Array.isArray(S.scState.list)) ? S.scState.list.length : 0;
        const payload = buildFullShowPayload();
        ST.show.backups.unshift({
          name: ST.show.currentName || "NextGen_Show",
          date: dt,
          driverId: payload.driverId,
          mixerModel: payload.mixerModel,
          info: `${payload.driverId.toUpperCase()} · ${payload.channelCount} CH · ${scCnt} Sahne · ${ST.access.users.length} Kullanıcı`,
          data: payload
        });
        ST.show.backups = ST.show.backups.slice(0, 12);
        ST.show.lastSaved = `Kaydedildi · ${dt}`;
        saveJson(BACKUPS_STORAGE_KEY, ST.show.backups);
        toast("💾 Yerel yedek tablete kaydedildi");
        break;
      }

      case "show-load-item": {
        const idx = Number(el.dataset.idx || 0);
        const item = ST.show.backups[idx];
        if (!item || !item.data) break;
        const now = Date.now();
        if (ST.loadBackupArmIdx !== idx || now >= ST.loadBackupArmUntil) {
          ST.loadBackupArmIdx = idx;
          ST.loadBackupArmUntil = now + 3500;
          break;
        }
        ST.loadBackupArmIdx = -1;
        ST.loadBackupArmUntil = 0;
        if (applyFullShowPayload(item.data)) {
          ST.show.lastSaved = `Yüklendi: ${item.name}`;
          toast(`✓ Yedek yüklendi: ${item.name}`);
        }
        break;
      }

      case "show-del-item": {
        const idx = Number(el.dataset.idx || 0);
        ST.show.backups.splice(idx, 1);
        saveJson(BACKUPS_STORAGE_KEY, ST.show.backups);
        break;
      }

      /* --- ADMIN USER ACCESS İŞLEMLERİ --- */
      case "usr-select":
        // ÖNEMLİ: Yalnızca düzenleme için seçer — Admin'in kendi oturumunu ASLA değiştirmez!
        acc.selectedEditUserId = el.dataset.id;
        break;

      case "usr-impersonate": {
        const target = acc.users.find((u) => u.id === el.dataset.id);
        if (target) {
          completeRoleSwitch(target, true);
        }
        return;
      }

      case "usr-add": {
        const isSen = val === "SENIOR";
        const num = acc.users.length + 1;
        const newId = "u-" + Date.now();
        const newUser = normalizeUser({
          id: newId,
          name: isSen ? `Sahne Teknisyeni ${num}` : `Kafe Görevlisi ${num}`,
          level: isSen ? "SENIOR" : "JUNIOR",
          pinRequired: true,
          pin: String(isSen ? (2200 + num) : (1100 + num)).slice(0, 4),
          maxFaderDb: isSen ? 10 : 0,
          allowedChannels: isSen ? [...ALL_17_CH] : [17],
          screens: isSen
            ? { routing: false, fx: true, scenes: true, tools: true, setup: false }
            : { routing: false, fx: false, scenes: false, tools: false, setup: false },
          perms: isSen
            ? { dspEdit: true, gainPhantom: true, eqDyn: true, masterFader: true, mixRail: true, layers: true, stageEndMacro: true, musicMuteMacro: true }
            : { dspEdit: false, gainPhantom: false, eqDyn: false, masterFader: true, mixRail: false, layers: false, stageEndMacro: true, musicMuteMacro: true }
        });
        acc.users.push(newUser);
        acc.selectedEditUserId = newId;
        saveAccess(acc);
        toast(`+ Yeni profil eklendi: ${newUser.name}`);
        break;
      }

      case "usr-delete":
        if (editUser.id !== "u-foh") {
          const delName = editUser.name;
          acc.users = acc.users.filter((u) => u.id !== editUser.id);
          if (acc.activeUserId === editUser.id) acc.activeUserId = "u-foh";
          acc.selectedEditUserId = "u-foh";
          saveAccess(acc);
          toast(`✕ Profil silindi: ${delName}`);
        }
        break;

      case "usr-save-meta": {
        const nmIn = $("usrNameIn");
        const pnIn = $("usrPinIn");
        if (nmIn && nmIn.value.trim()) editUser.name = nmIn.value.trim().slice(0, 24);
        if (pnIn) {
          const cleanPin = pnIn.value.replace(/\D/g, "").slice(0, 6);
          if (cleanPin.length >= 4) editUser.pin = cleanPin;
        }
        saveAccess(acc);
        updateTopAccessBadge();
        toast(`✓ Profil kaydedildi: ${editUser.name}`);
        break;
      }

      case "usr-toggle-pinreq":
        if (editUser.level !== "ADMIN") {
          editUser.pinRequired = !editUser.pinRequired;
          saveAccess(acc);
        }
        break;

      case "usr-level":
        if (editUser.id !== "u-foh") {
          editUser.level = val;
          if (val === "ADMIN") {
            editUser.pinRequired = true;
            editUser.allowedChannels = [...ALL_17_CH];
            editUser.maxFaderDb = 10;
          }
          saveAccess(acc);
        }
        break;

      case "usr-maxdb":
        if (editUser.level !== "ADMIN") {
          editUser.maxFaderDb = Number(val);
          saveAccess(acc);
        }
        break;

      case "usr-screen": {
        const k = el.dataset.key;
        if (editUser.level !== "ADMIN" && editUser.screens) {
          editUser.screens[k] = !editUser.screens[k];
          saveAccess(acc);
        }
        break;
      }

      case "usr-perm": {
        const k = el.dataset.key;
        if (editUser.level !== "ADMIN" && editUser.perms) {
          editUser.perms[k] = !editUser.perms[k];
          if (k === "dspEdit") editUser.perms.eqDyn = editUser.perms.dspEdit;
          saveAccess(acc);
        }
        break;
      }

      case "usr-ch": {
        if (editUser.level === "ADMIN") break;
        const ch = Number(el.dataset.ch);
        if (editUser.allowedChannels.includes(ch)) {
          editUser.allowedChannels = editUser.allowedChannels.filter((c) => c !== ch);
        } else {
          editUser.allowedChannels.push(ch);
          editUser.allowedChannels.sort((a, b) => a - b);
        }
        saveAccess(acc);
        break;
      }

      case "usr-ch-preset":
        if (editUser.level === "ADMIN") break;
        if (val === "aux") editUser.allowedChannels = [17];
        else if (val === "all") editUser.allowedChannels = [...ALL_17_CH];
        else if (val === "none") editUser.allowedChannels = [];
        saveAccess(acc);
        break;

      /* --- LİSANS İŞLEMLERİ --- */
      case "lic-copy-dev": {
        const code = NG.License ? NG.License.deviceCode : "";
        if (code && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).catch(() => {});
        }
        toast(`📋 Cihaz Kodu kopyalandı: ${code}`);
        return;
      }

      case "lic-paste": {
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then((txt) => {
            ST.licDraft = String(txt || "").trim();
            renderSettingsScreen();
          }).catch(() => toast("Panodan okuma izni verilmedi; elle yapıştırın"));
        }
        return;
      }

      case "lic-activate": {
        const ta = $("stLicInput");
        const raw = ta ? ta.value.trim() : (ST.licDraft || "");
        ST.licDraft = raw;
        if (NG.DevTest && typeof NG.DevTest.tryLicenseInput === "function" && NG.DevTest.tryLicenseInput(raw)) {
          ST.licDraft = "";
          ST.licFeedbackOk = true;
          ST.licFeedback = "🧪 TEST ADMIN (2027) AKTİF · Lisans kontrolü test modunda devredışı!";
          toast("🧪 Test Admin (2027) açıldı!");
          renderSettingsScreen();
          return;
        }
        if (NG.License) {
          NG.License.activate(raw).then((res) => {
            ST.licFeedbackOk = Boolean(res.ok);
            ST.licFeedback = res.ok
              ? `✓ Lisans aktif! (${res.info.name} · ${res.info.tier} · ${res.info.expiry})`
              : `✕ ${res.reason}`;
            if (res.ok) {
              ST.licDraft = "";
              toast("✓ Lisans doğrulandı ve aktive edildi!");
            }
            renderSettingsScreen();
          });
        }
        return;
      }

      case "devtest-open":
        if (NG.DevTest && typeof NG.DevTest.open === "function") NG.DevTest.open();
        return;

      case "ngmix-easter": {
        const now = Date.now();
        if (!ST._mkTapTs || (now - ST._mkTapTs) > 1800) {
          ST._mkTapCount = 1;
        } else {
          ST._mkTapCount = (ST._mkTapCount || 0) + 1;
        }
        ST._mkTapTs = now;
        if (ST._mkTapCount >= 5 && ST._mkTapCount < 7) {
          toast(`🕹 ${7 - ST._mkTapCount}...`);
        }
        if (ST._mkTapCount >= 7) {
          ST._mkTapCount = 0;
          ST._mkTapTs = 0;
          const liveConnected = Boolean(
            NG.MixerBridge && NG.MixerBridge.connected && NG.MixerBridge.mode !== "demo"
          );
          if (liveConnected) {
            const ok = window.confirm(
              "Canlı mikser bağlantısı aktif! MIX KING arcade modunu yine de açmak istiyor musunuz?\n(Mikser bağlantısı arka planda korunur.)"
            );
            if (!ok) return;
          }
          if (NG.MixKing && typeof NG.MixKing.open === "function") {
            NG.MixKing.open();
          }
        }
        return;
      }

      case "lic-clear":
        if (isAdmin() && NG.License) {
          NG.License.clear();
          ST.licFeedbackOk = false;
          ST.licFeedback = "Lisans kaldırıldı. Uygulama DEMO moduna döndü.";
          toast("Lisans kaldırıldı");
        }
        break;
    }

    renderSettingsScreen();
  }

  function bindSettingsEvents() {
    const host = $("settingsScreen");
    if (!host) return;

    host.querySelectorAll("[data-sttab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetTab = btn.dataset.sttab;
        if (targetTab === "users" && !isAdmin()) {
          ST.pendingTabAfterAuth = "users";
          NG.openAccessModal(true);
          return;
        }
        ST.activeTab = targetTab;
        renderSettingsScreen();
      });
    });

    host.querySelectorAll("[data-stact]").forEach((el) => {
      el.addEventListener("click", () => handleSetupAction(el));
    });

    const showNameIn = $("stShowNameIn");
    if (showNameIn) {
      showNameIn.addEventListener("input", () => {
        ST.show.currentName = showNameIn.value.slice(0, 40);
      });
    }

    const licIn = $("stLicInput");
    if (licIn) {
      licIn.addEventListener("input", () => {
        ST.licDraft = licIn.value;
      });
    }

    const brightIn = $("stBrightRange");
    if (brightIn) {
      brightIn.addEventListener("input", () => {
        const pct = Math.max(15, Math.min(100, Number(brightIn.value) || 70));
        ST.system.brightness = pct / 100;
        syncScreenBrightness(ST.system.brightness);
        const valEl = $("stBrightVal");
        if (valEl) valEl.textContent = `${pct}%`;
        const autoBtn = $("stBrightAutoBtn");
        if (autoBtn) autoBtn.classList.remove("on");
      });
    }

    const imp = $("stImportFile");
    if (imp) {
      imp.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || "{}"));
            if (applyFullShowPayload(parsed)) {
              ST.show.lastSaved = `İçe aktarıldı: ${file.name}`;
              toast(`✓ Show yüklendi: ${file.name}`);
              renderSettingsScreen();
            }
          } catch (_) {
            toast("⚠ Geçersiz Show JSON dosyası");
          }
        };
        reader.readAsText(file);
      });
    }
  }

  NG.renderSettings = renderSettingsScreen;

  function initSetupAndAccess() {
    // MixerBridge olaylarını dinle (canlı bağlantı, bloke uyarısı, canlı OSC monitörü)
    if (NG.MixerBridge && typeof NG.MixerBridge.on === "function") {
      let lastLogRender = 0;
      let lastStatusRender = 0;
      NG.MixerBridge.on((ev) => {
        if (ev === "blocked") {
          toast("🔒 Yetki Kilidi: Bu işlem aktif profilde kapalı");
          return;
        }
        if (ev === "status") {
          const now = Date.now();
          const pushing = Boolean(NG.MixerBridge.pushState && NG.MixerBridge.pushState.active);
          if (pushing && (now - lastStatusRender) < 90) return;
          lastStatusRender = now;
          if (S.screen === "setup" || S.screen === "settings") renderSettingsScreen();
          if (S.view === "kiosk") renderKioskPanel();
          return;
        }
        if ((ev === "sent" || ev === "message") && !ST.oscLogPaused) {
          const now = Date.now();
          if ((S.screen === "setup" || S.screen === "settings") && ST.activeTab === "network" && (now - lastLogRender) > 250) {
            lastLogRender = now;
            renderSettingsScreen();
          }
        }
      });
    }

    syncWakeLock(ST.system.keepAwake);
    syncVolumeKeyMode(ST.system.volumeKeyMode);
    syncScreenBrightness(-1);
    if (typeof NG.applyVisibleFaders === "function") {
      NG.applyVisibleFaders(ST.system.visibleFaders);
    }

    if (NG.License && typeof NG.License.on === "function") {
      NG.License.on(() => {
        if ((S.screen === "setup" || S.screen === "settings") && ST.activeTab === "license") {
          renderSettingsScreen();
        }
      });
    }

    document.addEventListener("click", (e) => {
      const accessTab = e.target.closest('#tabs .tab[data-screen="access"]');
      if (accessTab) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        NG.openAccessModal(false);
      }
    }, true);

    const app = $("app");
    if (!app) return;

    if (app.dataset.screen === "access") app.dataset.screen = "setup";

    const obs = new MutationObserver(() => {
      const scr = app.dataset.screen;
      if (scr === "access") {
        app.dataset.screen = "processing";
        NG.openAccessModal(false);
        return;
      }
      if (scr === "setup" || scr === "settings") {
        if (!canScreen("setup")) {
          if (typeof NG.setScreen === "function") NG.setScreen("processing");
          return;
        }
        renderSettingsScreen();
      }
      updateTopAccessBadge();
    });
    obs.observe(app, { attributes: true, attributeFilter: ["data-screen"] });

    // Başlangıçta yetki politikasını ve Processing başlangıç görünümünü uygula
    setTimeout(() => {
      applyDomPolicy();
      if (typeof NG.applyProcViewPrefs === "function") {
        NG.applyProcViewPrefs({ applyStartView: true });
      }
      if (app.dataset.screen === "setup" || app.dataset.screen === "settings") {
        renderSettingsScreen();
      }
    }, 30);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSetupAndAccess);
  } else {
    initSetupAndAccess();
  }
})();
