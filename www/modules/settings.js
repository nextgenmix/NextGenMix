/* =========================================================
   NEXTGEN MIX · modules/settings.js
   - Admin (u-foh) PIN 1985 her zaman geçerli (Master PIN)
   - Senior/Junior seçilse bile Access sekmesi ve USER ACCESS menüsü ASLA kaybolmaz
   - Admin değilken USER ACCESS'e basınca otomatik PIN penceresi açılır
   ========================================================= */
(function () {
  "use strict";

  const NG = (window.NG = window.NG || {});
  const S = (NG.S = NG.S || {});
  const STORAGE_KEY = "ngmix_multiuser_v4";
  const MASTER_ADMIN_PIN = "1985";

  const $ = (id) => document.getElementById(id);

  const CONSOLE_MODELS = [
    "BEHRINGER XR18",
    "BEHRINGER X32",
    "ALLEN & HEATH QU-24",
    "MIDAS MR18",
    "OFFLINE DEMO"
  ];

  const DEFAULT_USERS = [
    {
      id: "u-foh",
      name: "Fuat (FOH Admin)",
      level: "ADMIN",
      pinRequired: true,
      pin: MASTER_ADMIN_PIN,
      perms: {
        gainPhantom: true, routingPatch: true, eqDyn: true, fxRack: true,
        systemNet: true, showSave: true, ceremonyLock: true, masterFader: true
      },
      lockedChannels: []
    },
    {
      id: "u-stage",
      name: "Senior / Sahne Teknisyeni",
      level: "SENIOR",
      pinRequired: false,
      pin: "2222",
      perms: {
        gainPhantom: true, routingPatch: false, eqDyn: true, fxRack: false,
        systemNet: false, showSave: false, ceremonyLock: true, masterFader: false
      },
      lockedChannels: [1]
    },
    {
      id: "u-cafe",
      name: "Junior / Kafe Görevlisi",
      level: "JUNIOR",
      pinRequired: false,
      pin: "1111",
      perms: {
        gainPhantom: false, routingPatch: false, eqDyn: false, fxRack: false,
        systemNet: false, showSave: false, ceremonyLock: true, masterFader: true
      },
      lockedChannels: [1, 2, 3, 4]
    }
  ];

  function normalizeUsers(rawUsers) {
    const list = Array.isArray(rawUsers) && rawUsers.length
      ? rawUsers
      : DEFAULT_USERS.map((u) => ({ ...u, perms: { ...u.perms }, lockedChannels: [...u.lockedChannels] }));

    let adminUser = list.find((u) => u.id === "u-foh") || list.find((u) => u.level === "ADMIN");
    if (!adminUser) {
      adminUser = { ...DEFAULT_USERS[0], perms: { ...DEFAULT_USERS[0].perms }, lockedChannels: [] };
      list.unshift(adminUser);
    }
    adminUser.level = "ADMIN";
    adminUser.pinRequired = true;
    if (!adminUser.pin || String(adminUser.pin).length < 4) {
      adminUser.pin = MASTER_ADMIN_PIN;
    }
    return list;
  }

  function loadSaved() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return null;
  }

  function saveState(acc) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        activeUserId: acc.activeUserId,
        rememberSession: acc.rememberSession,
        users: acc.users
      }));
    } catch (_) {}
  }

  function checkUserPin(user, input) {
    if (!user) return false;
    const clean = String(input || "").trim();
    if (user.id === "u-foh" || user.level === "ADMIN") {
      return clean === MASTER_ADMIN_PIN || clean === String(user.pin || MASTER_ADMIN_PIN);
    }
    return clean === String(user.pin || "");
  }

  const saved = loadSaved();
  const normalizedUsers = normalizeUsers(saved && saved.users);
  const initialActiveId = (saved && normalizedUsers.some((u) => u.id === saved.activeUserId))
    ? saved.activeUserId
    : "u-foh";

  const ST = (S.settings = S.settings || {
    activeTab: "system",
    pendingTabAfterAuth: null,
    system: {
      consoleIndex: 0,
      consoleModel: "BEHRINGER XR18",
      sampleRate: "48 kHz",
      clockSource: "INTERNAL",
      keepAwake: true,
      fineFader: false,
      ceremonyPodiumCh: 1,
      panicMode: "MAIN + AUX",
      firmware: "v1.22 · NG OS 1.0"
    },
    access: {
      modalOpen: false,
      activeUserId: initialActiveId,
      pendingUserId: null,
      selectedEditUserId: initialActiveId,
      rememberSession: saved ? Boolean(saved.rememberSession) : true,
      pinInput: "",
      pinError: false,
      newPinBuffer: "",
      users: normalizedUsers
    },
    network: {
      connected: true,
      scanning: false,
      activeField: "OCT4",
      ipOctets: ["192", "168", "1", "54"],
      port: "10024",
      pcIp: "192.168.1.50:8765",
      oscMode: "BI-DIR",
      pingMs: 2,
      devices: [
        { id: "dev-1", name: "Behringer XR18 (Sahne Rack)", ip: "192.168.1.54", port: "10024", ping: "2 ms", connected: true },
        { id: "dev-2", name: "Behringer X32 Compact (FOH)", ip: "192.168.1.60", port: "10023", ping: "3 ms", connected: false },
        { id: "dev-3", name: "Allen & Heath Qu-24 (Konferans)", ip: "192.168.1.70", port: "51325", ping: "2 ms", connected: false }
      ]
    },
    show: {
      currentName: "Bartin_Uni_Salonu",
      lastSaved: "Bugun · 14:20",
      autoBackup: true,
      history: [
        { name: "Bartin_Uni_Konferans_Default.json", date: "Bugun · 14:20", info: "16 Ch · 6 Aux · 4 FX · Tören Cue" },
        { name: "Barukafe_Canli_Muzik_XR18.json", date: "Dun · 21:15", info: "Vokal + Gitar + Klavye + Monitör" },
        { name: "Toren_Protokol_Safe_Setup.json", date: "28 Kas · 10:00", info: "Kürsü AutoMix + AFS 8-Bant Aktif" }
      ]
    }
  });

  function getActiveUser() {
    return ST.access.users.find((u) => u.id === ST.access.activeUserId) || ST.access.users[0];
  }

  function isAdmin() {
    const u = getActiveUser();
    return Boolean(u && u.level === "ADMIN");
  }

  function updateTopAccessBadge() {
    const tabsHost = $("tabs");
    if (!tabsHost) return;

    let tabBtn = tabsHost.querySelector('.tab[data-screen="access"]');
    if (!tabBtn) {
      tabBtn = document.createElement("button");
      tabBtn.className = "tab";
      tabBtn.dataset.screen = "access";
      tabBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3z"/></svg><span>Access</span>`;
      tabsHost.appendChild(tabBtn);
    }

    tabBtn.style.setProperty("display", "flex", "important");
    tabBtn.style.setProperty("visibility", "visible", "important");
    tabBtn.style.setProperty("opacity", "1", "important");

    const span = tabBtn.querySelector("span") || tabBtn;
    const u = getActiveUser();
    span.textContent = u ? `Access · ${u.level}` : "Access";
  }

  /* =========================================================
     1. SETUP EKRANI
     ========================================================= */
  function syncLeftRails() {
    const topRail = $("stRailTop");
    const botRail = $("stRailBot");
    if (!topRail || !botRail) return;

    const admin = isAdmin();
    if (ST.activeTab === "users" && !admin) {
      ST.activeTab = "system";
    }

    // USER ACCESS butonu her zaman görünür; Admin değilse PIN doğrulaması ister
    topRail.innerHTML = `
      <button class="rb ${ST.activeTab === "system" ? "st-tab-active" : ""}" data-sttab="system">SYSTEM<br>SETUP</button>
      <button class="rb ${ST.activeTab === "network" ? "st-tab-active" : ""}" data-sttab="network">NETWORK<br>&amp; OSC</button>
      <button class="rb ${ST.activeTab === "show" ? "st-tab-active" : ""}" data-sttab="show">SHOW &amp;<br>BACKUP</button>
      <button class="rb ${ST.activeTab === "users" ? "st-tab-active" : ""}" data-sttab="users">${admin ? "USER<br>ACCESS" : "🔒 USER<br>ACCESS"}</button>
    `;

    botRail.innerHTML = `
      <button class="rb ${ST.network.connected ? "green on" : "cyan"}" data-stact="net-toggle">${ST.network.connected ? "OSC<br>ONLINE" : "CONNECT<br>OSC"}</button>
      <button class="rb ${ST.system.keepAwake ? "amber on" : ""}" data-stact="sys-awake">SCREEN<br>${ST.system.keepAwake ? "AWAKE" : "AUTO"}</button>
      <button class="rb cyan" data-stact="show-export">EXPORT<br>JSON</button>
      <button class="rb red" data-stact="sys-sync-all">FORCE<br>SYNC</button>
    `;
  }

  function renderSystemTab() {
    const sys = ST.system;
    const u = getActiveUser();
    const total = CONSOLE_MODELS.length;
    const cur = sys.consoleIndex;
    const prevIdx = (cur - 1 + total) % total;
    const nextIdx = (cur + 1) % total;

    return `
      <div class="st-sys-wrap">
        <div class="st-sys-top">
          <div class="st-card b-cy">
            <div class="st-ch">
              <div class="st-ctitle">CONSOLE HARDWARE &amp; CLOCKING</div>
              <span style="font-family:var(--mono);font-size:8px;color:var(--cy);flex-shrink:0;">↕ KAYDIR</span>
            </div>

            <div class="st-hw-grid">
              <div class="qu-wheel-box" id="quConsoleWheel" title="Parmakla yukarı/aşağı kaydır">
                <div class="qu-wheel-band"></div>
                <div class="qu-wheel-item" data-wheel-step="-1">${CONSOLE_MODELS[prevIdx]}</div>
                <div class="qu-wheel-item active">${CONSOLE_MODELS[cur]}</div>
                <div class="qu-wheel-item" data-wheel-step="1">${CONSOLE_MODELS[nextIdx]}</div>
              </div>

              <div class="st-sr-col">
                <div style="font-size:8px;font-weight:800;color:var(--mu);">SAMPLE RATE</div>
                <div class="st-sr-group">
                  ${["44.1 kHz", "48 kHz", "96 kHz"].map((sr) => `
                    <button class="st-sr-btn ${sys.sampleRate === sr ? "on" : ""}" data-stact="sys-sr-pick" data-val="${sr}">${sr}</button>
                  `).join("")}
                </div>
                <div style="font-size:8px;font-weight:800;color:var(--mu);margin-top:2px;">WORD CLOCK SOURCE</div>
                <button class="st-clk-btn ${sys.clockSource === "EXTERNAL" ? "ext" : ""}" data-stact="sys-clock">
                  CLOCK: ${sys.clockSource}
                </button>
              </div>
            </div>

            <div class="st-sys-rows">
              <div class="st-sys-row">
                <span>TÖREN MODU OTOMATİK SUSTURMA KANALI (PODIUM MIC)</span>
                <button class="on" data-stact="sys-podium">CH ${sys.ceremonyPodiumCh}</button>
              </div>
              <div class="st-sys-row">
                <span>EKRAN UYKUSUNU ENGELLE (KEEP TABLET AWAKE)</span>
                <button class="${sys.keepAwake ? "on" : ""}" data-stact="sys-awake">${sys.keepAwake ? "ACTIVE" : "OFF"}</button>
              </div>
              <div class="st-sys-row">
                <span>HASSAS FADER MODU (FINE TOUCH RESOLUTION)</span>
                <button class="${sys.fineFader ? "on" : ""}" data-stact="sys-fine">${sys.fineFader ? "FINE" : "NORMAL"}</button>
              </div>
            </div>
          </div>

          <div class="st-card">
            <div class="st-ch">
              <div class="st-ctitle">SURFACE &amp; FAILSAFE BEHAVIOR</div>
            </div>

            <div class="st-osc-modes">
              ${["MAIN + AUX", "MAIN ONLY", "ALL + FX"].map((pm) => `
                <button class="${sys.panicMode === pm ? "on" : ""}" data-stact="sys-panic" data-val="${pm}">${pm}</button>
              `).join("")}
            </div>

            <div class="ng-meta-pair">
              <div class="ng-meta-cell gr"><span>ENGINE</span><b>${sys.firmware}</b></div>
              <div class="ng-meta-cell"><span>UI FPS</span><b>60 Hz TOUCH</b></div>
              <div class="ng-meta-cell"><span>OPERATOR</span><b>${u.name}</b></div>
              <div class="ng-meta-cell"><span>SESSION</span><b>${ST.access.rememberSession ? "SAVED" : "TEMP"}</b></div>
            </div>

            <div class="st-osc-log">
              <div>Aktif Mikser: <b>${sys.consoleModel}</b> · ${sys.sampleRate} (${sys.clockSource})</div>
              <div>Ceremony Safe aktif edildiğinde Ch ${sys.ceremonyPodiumCh} otomatik susturulur ve bağlantı kopmalarında oturum korunur.</div>
            </div>
          </div>
        </div>

        <div class="st-sys-bot">
          <div class="st-act-card am">
            <div>
              <b>BACKUP CURRENT SHOW</b>
              <small>Tüm mikser, EQ, DCA ve Cue listesini yedekle</small>
            </div>
            <button data-stact="show-export">EXPORT .JSON BACKUP</button>
          </div>

          <div class="st-act-card cy">
            <div>
              <b>RESTORE FROM FILE</b>
              <small>Kayıtlı .json sahne dosyasını geri yükle</small>
            </div>
            <button data-stact="show-import">LOAD .JSON SHOW</button>
          </div>

          <div class="st-act-card rd">
            <div>
              <b>INITIALIZE CONSOLE</b>
              <small>Tüm kanalları ve yönlendirmeleri sıfırla</small>
            </div>
            <button data-stact="sys-reset">ZERO BOARD / RESET</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderNetworkTab() {
    const net = ST.network;
    const fullIp = net.ipOctets.join(".");
    const activeVal = net.activeField === "PORT"
      ? net.port
      : net.ipOctets[Number(net.activeField.replace("OCT", "")) - 1];

    return `
      <div class="st-net-wrap">
        <div class="st-card b-gr">
          <div class="st-ch" style="gap:8px;">
            <div class="st-ctitle" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">DISCOVERED CONSOLES &amp; REMOTE BRIDGES</div>
            <div style="display:flex;gap:5px;flex-shrink:0;margin-left:auto;">
              <button class="st-dev-btn cy" style="padding:0 8px;" data-stact="net-scan">${net.scanning ? "SCAN..." : "SCAN"}</button>
              <button class="st-dev-btn ${net.connected ? "gr" : "am"}" style="padding:0 8px;" data-stact="net-toggle">${net.connected ? "ONLINE" : "CONNECT"}</button>
            </div>
          </div>

          <div class="st-dev-list">
            ${net.devices.map((d) => `
              <div class="st-dev-row ${d.connected ? "conn" : ""}">
                <span class="st-dot"></span>
                <div class="st-dev-info">
                  <b>${d.name}</b>
                  <small>IP: ${d.ip} · PORT: ${d.port}</small>
                </div>
                <span class="st-dev-ping">${d.connected ? d.ping : "IDLE"}</span>
                <button class="st-dev-btn ${d.connected ? "gr" : "cy"}" data-stact="net-pick-dev" data-id="${d.id}">${d.connected ? "AKTİF" : "SEÇ"}</button>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="st-net-bot">
          <div class="st-card b-cy">
            <div class="st-ch">
              <div class="st-ctitle">IP / PORT KEYPAD</div>
              <span style="font-family:var(--mono);font-size:8.5px;color:var(--cy);flex-shrink:0;">${fullIp}:${net.port}</span>
            </div>

            <div class="st-ip-tabs">
              ${["OCT1", "OCT2", "OCT3", "OCT4", "PORT"].map((f) => `
                <button class="${net.activeField === f ? "on" : ""}" data-stact="net-field" data-val="${f}">${f === "PORT" ? "PORT" : "IP " + f.replace("OCT", "")}</button>
              `).join("")}
            </div>

            <div class="st-numpad-disp">
              <small>EDITING: ${net.activeField}</small>
              <b>${activeVal || "0"}</b>
            </div>

            <div class="st-numpad">
              ${["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => `
                <button data-stact="num-digit" data-val="${n}">${n}</button>
              `).join("")}
              <button class="clr" data-stact="num-clr">CLEAR</button>
              <button data-stact="num-digit" data-val="0">0</button>
              <button class="ok" data-stact="num-apply">APPLY</button>
            </div>
          </div>

          <div class="st-card">
            <div class="st-ch">
              <div class="st-ctitle">OSC SYNC &amp; REMOTE PC BRIDGE</div>
            </div>

            <div class="st-osc-modes">
              ${[
                { id: "BI-DIR", lbl: "2-WAY SYNC" },
                { id: "PULL", lbl: "READ MIXER" },
                { id: "PUSH", lbl: "WRITE MIXER" }
              ].map((m) => `
                <button class="${net.oscMode === m.id ? "on" : ""}" data-stact="net-oscmode" data-val="${m.id}">${m.lbl}</button>
              `).join("")}
            </div>

            <div class="ng-meta-pair">
              <div class="ng-meta-cell gr"><span>OSC LINK</span><b>${net.connected ? "ONLINE" : "OFFLINE"}</b></div>
              <div class="ng-meta-cell"><span>LATENCY</span><b>${net.pingMs} ms</b></div>
              <div class="ng-meta-cell"><span>PC BRIDGE</span><b>${net.pcIp}</b></div>
              <div class="ng-meta-cell"><span>PROTOCOL</span><b>UDP / OSC</b></div>
            </div>

            <div class="st-osc-log">
              <div>
                <div>[TX] /xremote -> ${fullIp}:${net.port} (OK)</div>
                <div>[RX] /ch/01/mix/fader 0.750 · /lr/mix/on 1</div>
              </div>
              <div class="st-log-btns">
                <button class="btn cyan" data-stact="sys-sync-all">PULL ALL PARAMS</button>
                <button class="btn" data-stact="net-oct4">NEXT IP (.+1)</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderShowTab() {
    const sh = ST.show;
    return `
      <div class="st-sys-wrap">
        <div class="st-card b-cy" style="flex:1;">
          <div class="st-ch">
            <div class="st-ctitle">SHOW FILE MANAGER &amp; SNAPSHOT ARCHIVE</div>
            <span style="font-family:var(--mono);font-size:8.5px;color:var(--cy);flex-shrink:0;">SAVED: ${sh.lastSaved}</span>
          </div>

          <div class="ng-meta-pair">
            <div class="ng-meta-cell gr"><span>ACTIVE SHOW</span><b>${sh.currentName}</b></div>
            <div class="ng-meta-cell"><span>AUTO SNAPSHOT</span><b>${sh.autoBackup ? "ENABLED (5m)" : "MANUAL"}</b></div>
          </div>

          <div class="st-dev-list" style="margin-top:4px;">
            ${sh.history.map((item, i) => `
              <div class="st-dev-row">
                <span class="st-dot" style="background:var(--cy);"></span>
                <div class="st-dev-info">
                  <b>${item.name}</b>
                  <small>${item.info}</small>
                </div>
                <span class="st-dev-ping">${item.date}</span>
                <button class="st-dev-btn cy" data-stact="show-load-item" data-idx="${i}">RECALL</button>
              </div>
            `).join("")}
          </div>

          <div class="st-sys-bot" style="margin-top:auto;">
            <div class="st-act-card cy">
              <div>
                <b>DOWNLOAD SHOW (.JSON)</b>
                <small>Cihaza tam sahne yedeği indir</small>
              </div>
              <button data-stact="show-export">EXPORT SHOW FILE</button>
            </div>
            <div class="st-act-card am">
              <div>
                <b>IMPORT SHOW (.JSON)</b>
                <small>Bilgisayar veya tabletten sahne yükle</small>
              </div>
              <button data-stact="show-import">IMPORT SHOW FILE</button>
            </div>
            <div class="st-act-card rd">
              <div>
                <b>QUICK SNAPSHOT</b>
                <small>Anlık durumu tarayıcı hafızasına mühürle</small>
              </div>
              <button data-stact="show-snap">SAVE SNAPSHOT NOW</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /* =========================================================
     ADMIN USER ACCESS SEKMESİ
     ========================================================= */
  function renderUsersTab() {
    const acc = ST.access;
    const editUser = acc.users.find((u) => u.id === acc.selectedEditUserId) || acc.users[0];
    const isTargetAdmin = editUser.level === "ADMIN";

    const permItems = [
      { key: "gainPhantom", lbl: "PREAMP / +48V" },
      { key: "routingPatch", lbl: "IO PATCHING" },
      { key: "eqDyn", lbl: "EQ & COMP" },
      { key: "fxRack", lbl: "FX RACK" },
      { key: "systemNet", lbl: "NETWORK / IP" },
      { key: "showSave", lbl: "SHOW SAVE" },
      { key: "ceremonyLock", lbl: "TÖREN KİLİDİ" },
      { key: "masterFader", lbl: "MAIN LR FADER" }
    ];

    return `
      <div class="st-net-wrap">
        <div class="st-card b-am">
          <div class="st-ch">
            <div class="st-ctitle">OPERATOR PROFILES &amp; PIN POLICY (ADMIN ONLY)</div>
            <button class="st-dev-btn cy" data-stact="usr-add">+ YENİ HESAP</button>
          </div>

          <div class="st-dev-list">
            ${acc.users.map((u) => {
              const isSelected = u.id === editUser.id;
              const req = u.level === "ADMIN" ? true : Boolean(u.pinRequired);
              return `
                <div class="st-dev-row ${isSelected ? "conn" : ""}">
                  <span class="st-dot"></span>
                  <div class="st-dev-info">
                    <b>${u.name} (${u.level})</b>
                    <small>${req ? `Şifre Zorunlu (PIN: ${u.pin}${u.id === "u-foh" ? " · Master: 1985" : ""})` : "Şifresiz Direkt Giriş (Admin Alanı Hariç)"}</small>
                  </div>
                  <span class="st-dev-ping">${req ? "🔒 PIN: " + u.pin : "ŞİFRESİZ"}</span>
                  <button class="st-dev-btn ${isSelected ? "gr" : "cy"}" data-stact="usr-select" data-id="${u.id}">
                    ${isSelected ? "SEÇİLİ" : "AYARLA"}
                  </button>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="st-net-bot">
          <div class="st-card b-cy">
            <div class="st-ch">
              <div class="st-ctitle">PIN AYARI: ${editUser.name.toUpperCase()}</div>
              ${!isTargetAdmin ? `
                <button class="st-dev-btn ${editUser.pinRequired ? "am" : "cy"}" data-stact="usr-toggle-pinreq">
                  ${editUser.pinRequired ? "🔒 PIN ZORUNLU" : "🔓 ŞİFRESİZ"}
                </button>
              ` : `<span class="st-dev-ping">MASTER: 1985</span>`}
            </div>

            <div class="st-osc-modes">
              ${["ADMIN", "SENIOR", "JUNIOR"].map((lvl) => `
                <button class="${editUser.level === lvl ? "on" : ""}" data-stact="usr-level" data-val="${lvl}">${lvl}</button>
              `).join("")}
            </div>

            <div class="st-numpad-disp">
              <small>${isTargetAdmin || editUser.pinRequired ? "4 HANELİ YENİ PIN" : "PIN PASİF (İSTERSEN BELİRLE)"}</small>
              <b>${acc.newPinBuffer || editUser.pin}</b>
            </div>

            <div class="st-numpad">
              ${["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => `
                <button data-stact="usr-pin-digit" data-val="${n}">${n}</button>
              `).join("")}
              <button class="clr" data-stact="usr-pin-clr">SİL</button>
              <button data-stact="usr-pin-digit" data-val="0">0</button>
              <button class="ok" data-stact="usr-pin-save">KAYDET</button>
            </div>
          </div>

          <div class="st-card">
            <div class="st-ch">
              <div class="st-ctitle">YETKİLER &amp; KİLİTLİ KANALLAR (${editUser.name})</div>
            </div>

            <div class="usr-perms">
              ${permItems.map((p) => `
                <button class="usr-pbtn ${editUser.perms[p.key] ? "open" : "locked"}" data-stact="usr-perm" data-key="${p.key}">
                  ${editUser.perms[p.key] ? "✓ " : "🔒 "}${p.lbl}
                </button>
              `).join("")}
            </div>

            <div style="font-size:8px;font-weight:800;color:var(--mu);margin-top:2px;">
              KİLİTLİ KANALLAR (YEŞİL = BU PROFİL DOKUNAMAZ)
            </div>
            <div class="usr-chgrid">
              ${Array.from({ length: 16 }, (_, i) => i + 1).map((ch) => {
                const isLk = editUser.lockedChannels.includes(ch);
                return `<button class="usr-ch ${isLk ? "on" : ""}" data-stact="usr-ch" data-ch="${ch}">CH ${ch}</button>`;
              }).join("")}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderSettingsScreen() {
    const host = $("settingsScreen");
    if (!host) return;

    const tab = ST.activeTab;
    let bodyHtml = "";
    if (tab === "network") bodyHtml = renderNetworkTab();
    else if (tab === "show") bodyHtml = renderShowTab();
    else if (tab === "users" && isAdmin()) bodyHtml = renderUsersTab();
    else bodyHtml = renderSystemTab();

    host.innerHTML = `
      <aside class="st-rail-top rail" id="stRailTop"></aside>
      <aside class="st-rail-bot rail" id="stRailBot"></aside>
      <div class="st-center" id="stCenter">
        ${bodyHtml}
      </div>
      <input type="file" id="stImportFile" accept=".json,application/json" hidden>
    `;

    syncLeftRails();
    bindSettingsEvents();
  }

  /* =========================================================
     2. ÜST MENÜ ACCESS MODALI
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

  function completeRoleSwitch(user, closeModalAfter) {
    const acc = ST.access;
    acc.activeUserId = user.id;
    acc.selectedEditUserId = user.id;
    acc.pendingUserId = null;
    acc.pinInput = "";
    acc.pinError = false;
    saveState(acc);
    updateTopAccessBadge();

    if (user.level === "ADMIN" && ST.pendingTabAfterAuth === "users") {
      ST.activeTab = "users";
      ST.pendingTabAfterAuth = null;
    }

    if (closeModalAfter) {
      acc.modalOpen = false;
    }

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

    const pendingUser = acc.users.find((u) => u.id === acc.pendingUserId);

    modal.innerHTML = `
      <div class="pin-win">
        <div class="pin-head">
          <b>OPERATOR ACCESS &amp; ROLE</b>
          <span style="font-family:var(--mono);font-size:8.5px;color:var(--cy);">AKTİF: ${getActiveUser().level}</span>
        </div>

        <div class="pin-role-list">
          ${acc.users.map((u) => {
            const isAct = u.id === acc.activeUserId;
            const isPend = u.id === acc.pendingUserId;
            const reqPin = u.level === "ADMIN" ? true : Boolean(u.pinRequired);
            return `
              <button class="pin-role-btn ${isAct ? "active" : ""} ${isPend ? "pending" : ""} ${reqPin ? "req-pin" : ""}" data-accact="pick-role" data-id="${u.id}">
                <span>${u.name}</span>
                <span class="badge">${isAct ? "✓ AKTİF" : (reqPin ? "🔒 PIN GEREKLİ" : "ŞİFRESİZ GEÇ")}</span>
              </button>
            `;
          }).join("")}
        </div>

        ${pendingUser ? `
          <div class="st-numpad-disp" style="${acc.pinError ? "border-color:var(--rd);" : "border-color:var(--am);"}">
            <small>${pendingUser.name.toUpperCase()} PIN</small>
            <b>${acc.pinInput.length ? "•".repeat(acc.pinInput.length) : (acc.pinError ? "HATALI PIN!" : "4 HANELİ PIN")}</b>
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

        <button class="pin-ok-btn" data-accact="done">TAMAM</button>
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
          const reqPin = target.level === "ADMIN" ? true : Boolean(target.pinRequired);
          acc.pinInput = "";
          acc.pinError = false;

          if (!reqPin) {
            completeRoleSwitch(target, false);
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
          saveState(acc);
        } else if (act === "done") {
          acc.modalOpen = false;
          acc.pendingUserId = null;
          acc.pinInput = "";
          acc.pinError = false;
          ST.pendingTabAfterAuth = null;
          if (S.screen === "setup" || S.screen === "settings") {
            renderSettingsScreen();
          }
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
     3. OLAY BAĞLANTILARI
     ========================================================= */
  function stepConsoleWheel(dir) {
    const total = CONSOLE_MODELS.length;
    ST.system.consoleIndex = (ST.system.consoleIndex + dir + total) % total;
    ST.system.consoleModel = CONSOLE_MODELS[ST.system.consoleIndex];
    renderSettingsScreen();
  }

  function handleSetupAction(el) {
    const act = el.dataset.stact;
    const val = el.dataset.val;
    if (!act) return;

    const net = ST.network;
    const sys = ST.system;
    const acc = ST.access;
    const editUser = acc.users.find((u) => u.id === acc.selectedEditUserId) || acc.users[0];

    switch (act) {
      case "net-toggle": {
        const ip = net.ipOctets.join(".");
        const port = parseInt(net.port, 10) || 10024;
        if (NG.MixerBridge) {
          if (NG.MixerBridge.connected && NG.MixerBridge.mode === "udp") {
            NG.MixerBridge.disconnect("Kullanıcı bağlantıyı kesti");
            net.connected = false;
          } else {
            NG.MixerBridge.connect(ip, port, S.mixer === "demo" ? "xr18" : (S.mixer || "xr18")).then(() => {
              renderSettingsScreen();
            });
          }
        } else {
          net.connected = !net.connected;
        }
        break;
      }
      case "net-scan":
        net.scanning = true;
        renderSettingsScreen();
        if (NG.MixerBridge && typeof NG.MixerBridge.discover === "function") {
          NG.MixerBridge.discover(1500).then((found) => {
            if (Array.isArray(found) && found.length > 0) {
              found.forEach((f, idx) => {
                const existing = net.devices.find((d) => d.ip === f.ip);
                if (existing) {
                  existing.name = `${f.name || f.model}${f.firmware ? " (FW " + f.firmware + ")" : ""}`;
                  existing.port = String(f.port || 10024);
                } else {
                  net.devices.unshift({
                    id: "dev-found-" + idx + "-" + f.ip,
                    name: `${f.name || f.model}${f.firmware ? " (FW " + f.firmware + ")" : ""}`,
                    ip: f.ip,
                    port: String(f.port || 10024),
                    ping: "CANLI",
                    connected: false
                  });
                }
              });
            }
            net.scanning = false;
            renderSettingsScreen();
          });
        } else {
          setTimeout(() => {
            net.scanning = false;
            renderSettingsScreen();
          }, 450);
        }
        return;
      case "net-pick-dev": {
        const id = el.dataset.id;
        net.devices.forEach((d) => {
          d.connected = d.id === id;
          if (d.connected) {
            net.ipOctets = d.ip.split(".");
            net.port = d.port;
            if (NG.MixerBridge) {
              NG.MixerBridge.connect(d.ip, parseInt(d.port, 10) || 10024, "xr18").then(() => renderSettingsScreen());
            } else {
              net.connected = true;
            }
          }
        });
        break;
      }
      case "net-field":
        net.activeField = val;
        break;
      case "net-oct4": {
        const cur = Number(net.ipOctets[3] || 54);
        net.ipOctets[3] = String(cur >= 254 ? 1 : cur + 1);
        break;
      }
      case "num-digit": {
        if (net.activeField === "PORT") {
          net.port = (net.port + val).slice(-5);
        } else {
          const idx = Number(net.activeField.replace("OCT", "")) - 1;
          const next = Number((net.ipOctets[idx] + val).slice(-3));
          net.ipOctets[idx] = String(Math.min(255, next));
        }
        break;
      }
      case "num-clr":
        if (net.activeField === "PORT") net.port = "";
        else net.ipOctets[Number(net.activeField.replace("OCT", "")) - 1] = "0";
        break;
      case "num-apply": {
        const ip = net.ipOctets.join(".");
        const port = parseInt(net.port, 10) || 10024;
        if (NG.MixerBridge) {
          NG.MixerBridge.connect(ip, port, "xr18").then(() => renderSettingsScreen());
        } else {
          net.connected = true;
        }
        break;
      }
      case "net-oscmode":
        net.oscMode = val;
        break;
      case "sys-sr-pick":
        sys.sampleRate = val;
        if (NG.MixerBridge && typeof NG.MixerBridge.setSampleRate === "function") {
          NG.MixerBridge.setSampleRate(val);
        }
        break;
      case "sys-clock":
        sys.clockSource = sys.clockSource === "INTERNAL" ? "EXTERNAL" : "INTERNAL";
        break;
      case "sys-podium":
        sys.ceremonyPodiumCh = sys.ceremonyPodiumCh >= 16 ? 1 : sys.ceremonyPodiumCh + 1;
        if (S.tools && S.tools.player) S.tools.player.podiumCh = sys.ceremonyPodiumCh;
        break;
      case "sys-awake":
        sys.keepAwake = !sys.keepAwake;
        if (NG.MixerBridge && typeof NG.MixerBridge.setKeepScreenOn === "function") {
          NG.MixerBridge.setKeepScreenOn(sys.keepAwake);
        }
        break;
      case "sys-fine":
        sys.fineFader = !sys.fineFader;
        break;
      case "sys-panic":
        sys.panicMode = val;
        break;
      case "sys-sync-all":
        if (NG.MixerBridge && typeof NG.MixerBridge.requestFullSync === "function") {
          NG.MixerBridge.requestFullSync();
        } else if (typeof NG.sendOsc === "function") {
          NG.sendOsc("/xremote");
        }
        break;
      case "sys-reset":
        if (Array.isArray(S.ch)) {
          S.ch.forEach((ch, idx) => {
            ch.db = 0;
            ch.mute = false;
            ch.pan = 0;
            ch.gain = 20;
            ch.lc = true;
            ch.lcFreq = 100;
            if (NG.MixerBridge) {
              NG.MixerBridge.setStripFader("ch", idx, 0);
              NG.MixerBridge.setStripMute("ch", idx, false);
              NG.MixerBridge.setPan(idx, 0);
              NG.MixerBridge.setHpfOn(idx, true);
              NG.MixerBridge.setHpfFreq(idx, 100);
            }
          });
        }
        if (NG.G) {
          NG.G.mdb = 0;
          NG.G.mmute = false;
        }
        if (typeof NG.buildStrips === "function") NG.buildStrips();
        if (typeof NG.renderAll === "function") NG.renderAll();
        break;
      case "show-export": {
        const blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${ST.show.currentName}_${Date.now()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        break;
      }
      case "show-import": {
        const inp = $("stImportFile");
        if (inp) inp.click();
        return;
      }
      case "show-snap":
        ST.show.lastSaved = "Şimdi (Snapshot)";
        try { localStorage.setItem("ngmix_show_snap", JSON.stringify(S)); } catch (_) {}
        break;
      case "show-load-item": {
        const idx = Number(el.dataset.idx || 0);
        const item = ST.show.history[idx];
        if (item) {
          ST.show.currentName = item.name.replace(".json", "");
          ST.show.lastSaved = "Az önce yüklendi";
        }
        break;
      }
      /* --- ADMIN USER ACCESS İŞLEMLERİ --- */
      case "usr-select":
        acc.selectedEditUserId = el.dataset.id;
        acc.newPinBuffer = "";
        break;
      case "usr-add": {
        const num = acc.users.length + 1;
        const newId = "u-" + Date.now();
        acc.users.push({
          id: newId,
          name: `Teknisyen ${num}`,
          level: "JUNIOR",
          pinRequired: false,
          pin: String(3000 + num),
          perms: {
            gainPhantom: false, routingPatch: false, eqDyn: false, fxRack: false,
            systemNet: false, showSave: false, ceremonyLock: true, masterFader: true
          },
          lockedChannels: [1, 2]
        });
        acc.selectedEditUserId = newId;
        acc.newPinBuffer = "";
        saveState(acc);
        break;
      }
      case "usr-toggle-pinreq":
        if (editUser.level !== "ADMIN") {
          editUser.pinRequired = !editUser.pinRequired;
          saveState(acc);
        }
        break;
      case "usr-level":
        editUser.level = val;
        if (val === "ADMIN") editUser.pinRequired = true;
        saveState(acc);
        break;
      case "usr-pin-digit":
        if (acc.newPinBuffer.length < 4) acc.newPinBuffer += val;
        break;
      case "usr-pin-clr":
        acc.newPinBuffer = "";
        break;
      case "usr-pin-save":
        if (acc.newPinBuffer.length === 4) {
          editUser.pin = acc.newPinBuffer;
          editUser.pinRequired = true;
          acc.newPinBuffer = "";
          saveState(acc);
        }
        break;
      case "usr-perm": {
        const k = el.dataset.key;
        editUser.perms[k] = !editUser.perms[k];
        saveState(acc);
        break;
      }
      case "usr-ch": {
        const ch = Number(el.dataset.ch);
        if (editUser.lockedChannels.includes(ch)) {
          editUser.lockedChannels = editUser.lockedChannels.filter((c) => c !== ch);
        } else {
          editUser.lockedChannels.push(ch);
        }
        saveState(acc);
        break;
      }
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

    const wheel = $("quConsoleWheel");
    if (wheel) {
      let startY = null;
      wheel.addEventListener("pointerdown", (e) => {
        startY = e.clientY;
        wheel.setPointerCapture(e.pointerId);
      });
      wheel.addEventListener("pointermove", (e) => {
        if (startY === null) return;
        const dy = e.clientY - startY;
        if (Math.abs(dy) >= 22) {
          stepConsoleWheel(dy < 0 ? 1 : -1);
          startY = e.clientY;
        }
      });
      wheel.addEventListener("pointerup", () => { startY = null; });
      wheel.addEventListener("wheel", (e) => {
        e.preventDefault();
        stepConsoleWheel(e.deltaY > 0 ? 1 : -1);
      }, { passive: false });

      wheel.querySelectorAll("[data-wheel-step]").forEach((item) => {
        item.addEventListener("click", () => {
          stepConsoleWheel(Number(item.dataset.wheelStep));
        });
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
            Object.assign(S, parsed);
            if (typeof NG.buildStrips === "function") NG.buildStrips();
            if (typeof NG.renderAll === "function") NG.renderAll();
            renderSettingsScreen();
          } catch (_) {}
        };
        reader.readAsText(file);
      });
    }
  }

  NG.renderSettings = renderSettingsScreen;

  function initSetupAndAccess() {
    updateTopAccessBadge();

    document.addEventListener("click", (e) => {
      const accessTab = e.target.closest('#tabs .tab[data-screen="access"]');
      if (accessTab) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        NG.openAccessModal(false);
      }
    }, true);

    const tabsHost = $("tabs");
    if (tabsHost) {
      const tabObs = new MutationObserver(() => {
        const btn = tabsHost.querySelector('.tab[data-screen="access"]');
        if (!btn || btn.style.display === "none") {
          updateTopAccessBadge();
        }
      });
      tabObs.observe(tabsHost, { childList: true, subtree: true, attributes: true });
    }

    const app = $("app");
    if (!app) return;

    if (app.dataset.screen === "access") {
      app.dataset.screen = "setup";
    }

    const obs = new MutationObserver(() => {
      const scr = app.dataset.screen;
      if (scr === "access") {
        app.dataset.screen = "setup";
        NG.openAccessModal(false);
        return;
      }
      if (scr === "setup" || scr === "settings") {
        renderSettingsScreen();
      }
      updateTopAccessBadge();
    });
    obs.observe(app, { attributes: true, attributeFilter: ["data-screen"] });

    if (app.dataset.screen === "setup" || app.dataset.screen === "settings") {
      renderSettingsScreen();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSetupAndAccess);
  } else {
    initSetupAndAccess();
  }
})();