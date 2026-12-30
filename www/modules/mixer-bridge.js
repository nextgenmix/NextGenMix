/* =========================================================
   NEXTGEN MIX · modules/mixer-bridge.js
   Evrensel Mikser Köprüsü:
   - Transport Katmanı (Android NativeUdp / iOS Plugin / DEMO)
   - Aktif Sürücü (şimdi XR18; ileride X32, M32, Qu-24, Wing, Flow8, dLive)
   - Gerçek /xinfo El Sıkışma + Otomatik Ağ Tarama
   - Wi-Fi Watchdog (2.5s Keep-Alive, 3.5s Weak, 6.5s Silent Reconnect + Delta-Sync)
   - 2 Dalgalı Tam Senkronizasyon + Canlı Metre Deposu + Echo-Guard + Fader Throttle
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};

const KEEPALIVE_MS = 2500;
const METER_SUB_MS = 4500;
const HEALTH_TICK_MS = 1000;
const WEAK_SEC = 3.5;
const RECONNECT_SEC = 6.5;
const LOCAL_ECHO_GUARD_MS = 180;
const FADER_THROTTLE_MS = 25;

NG.MixerBridge = {
  mode: 'idle',          // 'idle' | 'demo' | 'udp'
  driverId: 'xr18',
  host: '192.168.1.54',
  port: 10024,
  connected: false,
  health: 'IDLE',        // 'IDLE' | 'CONNECTING' | 'OK' | 'WEAK' | 'RECONNECTING' | 'DEMO' | 'ERROR'
  healthMsg: 'BAĞLI DEĞİL · OFFLINE',
  mixerInfo: null,       // { ip, name, model, firmware }
  syncState: { active: false, done: 0, total: 0 },
  pushState: { active: false, done: 0, total: 0, cancelled: false },

  // Canlı donanım metreleri (UDP bağlıyken gerçek XR18 verisi)
  meters: {
    live: false,
    lastMeterTs: 0,
    ch: new Float32Array(40).fill(-90),
    bus: new Float32Array(16).fill(-90),
    fx: new Float32Array(4).fill(-90),
    fxSend: new Float32Array(4).fill(-90),
    lr: new Float32Array(2).fill(-90),
    solo: new Float32Array(2).fill(-90),
    rta: new Float32Array(100).fill(-90),
    rta31: new Float32Array(31).fill(-90),
    gateGr: new Float32Array(32).fill(0),
    compGr: new Float32Array(32).fill(0),
    busCompGr: new Float32Array(16).fill(0),
    lrCompGr: 0,
    amixLive: false,
    amixGain: new Float32Array(16).fill(0)
  },

  _udp: null,
  _tcp: null,
  _quUdpPort: 0,
  _quUdpKaTimer: null,
  _quNativeReconnTimer: null,
  _listeners: [],
  _lastRxTs: 0,
  _reconnectAttempts: 0,
  _manualDisconnect: false,
  _wantLive: false,
  _sleeping: false,
  _lastWakeTs: 0,
  _tcpReconnectTimer: null,
  _tcpReconnecting: false,
  _lastRebindTs: 0,
  _keepAliveTimer: null,
  _meterTimer: null,
  _healthTimer: null,
  _syncGen: 0,
  _pushGen: 0,
  _handshakeWaiter: null,
  _discoverBucket: null,
  _localTouchTs: Object.create(null),
  _throttleTimers: Object.create(null),
  _throttlePending: Object.create(null),
  _rafRenderScheduled: false,
  _trafficLog: [],

  /* ---------------- Olay Sistemi ---------------- */
  on(fn) {
    this._listeners.push(fn);
    return () => { this._listeners = this._listeners.filter(f => f !== fn); };
  },
  _emit(ev, data) {
    for (let i = 0; i < this._listeners.length; i++) {
      try { this._listeners[i](ev, data); } catch (e) { console.warn('[NG Bridge]', e); }
    }
  },
  _logTraffic(dir, address, args) {
    this._trafficLog.push({ ts: Date.now(), dir, address, args });
    if (this._trafficLog.length > 120) this._trafficLog.shift();
  },
  getTrafficLog() {
    return this._trafficLog.slice();
  },
  clearTrafficLog() {
    this._trafficLog.length = 0;
  },
  pingNow() {
    const drv = this.getDriver();
    const cmd = drv && drv.handshakeCmd ? drv.handshakeCmd() : { address: '/xinfo', args: [] };
    this._sendRaw(cmd.address, cmd.args || []);
  },

  getDriver() {
    return NG.Drivers ? NG.Drivers.get(this.driverId) : null;
  },

  /* ---------------- Başlatma & Transport Seçimi ---------------- */
  init() {
    const cap = window.Capacitor;
    if (window.NativeUdp && typeof window.NativeUdp.sendBase64 === 'function') {
      this._udp = {
        send: (host, port, packet) => {
          window.NativeUdp.sendBase64(host, port, NG.oscBase64.encode(packet));
        },
        broadcast: (port, packet) => {
          const b64 = NG.oscBase64.encode(packet);
          if (typeof window.NativeUdp.broadcastBase64 === 'function') {
            window.NativeUdp.broadcastBase64(port, b64);
          } else {
            window.NativeUdp.sendBase64('255.255.255.255', port, b64);
          }
        },
        setKeepScreenOn: (on) => {
          if (typeof window.NativeUdp.setKeepScreenOn === 'function') {
            window.NativeUdp.setKeepScreenOn(!!on);
          }
        },
        rebindSocket: () => {
          if (typeof window.NativeUdp.rebindSocket === 'function') {
            window.NativeUdp.rebindSocket();
          }
        },
        getLocalPort: () => {
          return typeof window.NativeUdp.getLocalPort === 'function'
            ? (window.NativeUdp.getLocalPort() | 0)
            : 0;
        }
      };
      this.mode = 'udp';
      console.info('[NG] Android NativeUdp köprüsü hazır');
    } else if (cap && cap.Plugins && (cap.Plugins.UdpSocket || cap.Plugins.NGUdp)) {
      const plugin = cap.Plugins.UdpSocket || cap.Plugins.NGUdp;
      this._udp = {
        send: (host, port, packet) => plugin.send({ address: host, port, data: Array.from(packet) }),
        broadcast: (port, packet) => plugin.send({ address: '255.255.255.255', port, data: Array.from(packet) }),
        setKeepScreenOn: () => {}
      };
      this.mode = 'udp';
      console.info('[NG] Capacitor UDP plugin hazır');
    } else {
      this.mode = 'idle';
      this.connected = false;
      this.health = 'IDLE';
      this.healthMsg = 'BAĞLI DEĞİL · OFFLINE';
      console.info('[NG] OFFLINE mod — DEMO kapalı (manuel açılabilir)');
    }

    if (window.NativeTcp && typeof window.NativeTcp.connect === 'function') {
      this._tcp = {
        connect: (host, port) => window.NativeTcp.connect(host, port),
        send: (u8) => window.NativeTcp.sendBase64(NG.oscBase64.encode(u8)),
        disconnect: () => window.NativeTcp.disconnect(),
        isConnected: () => !!window.NativeTcp.isConnected(),
        connectAux: (host, port) => typeof window.NativeTcp.connectAux === 'function' && window.NativeTcp.connectAux(host, port),
        sendAux: (u8) => typeof window.NativeTcp.sendAuxBase64 === 'function' && window.NativeTcp.sendAuxBase64(NG.oscBase64.encode(u8)),
        disconnectAux: () => typeof window.NativeTcp.disconnectAux === 'function' && window.NativeTcp.disconnectAux(),
        isAuxConnected: () => typeof window.NativeTcp.isAuxConnected === 'function' && !!window.NativeTcp.isAuxConnected()
      };
      console.info('[NG] Android NativeTcp (Qu-24 MIDI 51325 + Native 51326) köprüsü hazır');
    }

    this._loadSaved();

    // Android MainActivity.java'dan gelen tüm UDP paketleri buraya düşer (OSC + Qu-24 0x7F RTA/Metre/AMM)
    window.onNativeOscPacket = (b64, senderIp, senderPort) => {
      try {
        const u8 = NG.oscBase64.decode(b64);
        // Qu-24 ikili UDP metre/RTA/AMM akışı (7f 23 / 7f 24 / 7f 28)
        if (u8 && u8.length >= 4 && u8[0] === 0x7F) {
          const drv = this.getDriver();
          if (drv && drv.id === 'qu24' && typeof drv.handleQuUdpPacket === 'function') {
            if (senderIp && this.host && senderIp !== this.host) return;
            if (!this._quUdpPort && senderPort >= 1024) {
              this._quUdpPort = senderPort | 0;
              this._startQuUdpKeepAlive(drv);
            }
            this._lastRxTs = performance.now();
            drv.handleQuUdpPacket(u8, this.meters);
            if (this._rxTap) { try { this._rxTap({ transport: 'qu-udp', cmd: u8[1], raw: u8, handled: true }); } catch (_) {} }
          }
          return;
        }
        // Allen & Heath Qu Serisi UDP 51320 Keşif Yanıtı ("Qu Find" -> ASCII mikser adı)
        if (this._discoverBucket && u8 && u8.length >= 2 && u8[0] !== 0x2F && (Number(senderPort) === 51320 || (u8[0] === 0x51 && u8[1] === 0x75))) {
          let txt = '';
          for (let i = 0; i < u8.length; i++) {
            const c = u8[i];
            if (c === 0) break;
            if (c >= 32 && c < 127) txt += String.fromCharCode(c);
          }
          txt = txt.trim();
          const ip = senderIp || '';
          if (ip && !/^Qu\s*Find$/i.test(txt)) {
            const name = txt || 'A&H Qu-24';
            this._discoverBucket.set(`qu24@${ip}`, {
              id: `qu24-${ip}`,
              driverId: 'qu24',
              ip,
              port: 51325,
              name,
              model: /qu/i.test(name) ? name : 'Qu-24',
              firmware: '',
              ping: 'CANLI'
            });
          }
          return;
        }
        const msg = NG.oscParse(u8);
        if (msg) this._onIncomingMessage(msg, senderIp || this.host, senderPort || this.port);
      } catch (e) {
        console.warn('[NG] UDP paket parse hatası:', e);
      }
    };

    // Qu-24 Native TCP 51326 eşlikçi akışı (Handshake, 100 Sahne, Canlı AMM çift yönlü senkron)
    window.onNativeTcpAuxPacket = (b64) => {
      try {
        const u8 = NG.oscBase64.decode(b64);
        this._lastRxTs = performance.now();
        const drv = this.getDriver();
        if (!drv || typeof drv.parseNativeTcp !== 'function') return;
        const prevAuxSlot = (NG.S && NG.S.hwSnapState) ? (NG.S.hwSnapState.index | 0) : 0;
        const res = drv.parseNativeTcp(u8, NG.S, NG.G);
        const nextAuxSlot = (NG.S && NG.S.hwSnapState) ? (NG.S.hwSnapState.index | 0) : 0;
        if (nextAuxSlot > 0 && nextAuxSlot !== prevAuxSlot) {
          this._emit('sceneChange', { slot: nextAuxSlot, source: 'qu24-native' });
        }
        if (res.quUdpPort > 0) {
          this._quUdpPort = res.quUdpPort;
          this._startQuUdpKeepAlive(drv);
        }
        if (res.firmware && this.mixerInfo) {
          this.mixerInfo.firmware = res.firmware;
          this.healthMsg = `Qu-24 ${res.firmware} · CANLI RTA & AMM`;
          this._emitStatus();
        }
        if (res.events && res.events.length) {
          this._logTraffic('RX', '/qu24/native', [res.events.join(' · ')]);
        }
        if (res.gotDump06 && typeof drv.buildNativeLibraryRequests === 'function') {
          const qu = NG.S && NG.S.qu24;
          const needLibs = !qu || !Array.isArray(qu.hwFxLib) || !qu.hwFxLib.length;
          if (needLibs && !this._quLibTimer && !this._quLibQueried) {
            this._quLibQueried = true;
            this._quLibTimer = setTimeout(() => {
              this._quLibTimer = null;
              if (this._tcp && this._tcp.isAuxConnected && this._tcp.isAuxConnected()) {
                drv.buildNativeLibraryRequests().forEach((pkt, i) => {
                  setTimeout(() => {
                    if (this._tcp && this._tcp.isAuxConnected && this._tcp.isAuxConnected()) {
                      this._tcp.sendAux(pkt);
                    }
                  }, i * 180);
                });
              }
            }, 600);
          }
        }
        const auxHandled = !!(res.handled || res.changed || (res.events && res.events.length));
        if (this._rxTap) {
          try {
            this._rxTap({
              transport: 'qu-native',
              events: res.events || [],
              frames: res.frames || [],
              raw: u8,
              handled: auxHandled
            });
          } catch (_) {}
        }
        if (res.changed) {
          this._scheduleUiRender();
        }
      } catch (e) {
        console.warn('[NG] Qu-24 Native 51326 parse hatası:', e);
      }
    };

    window.onNativeTcpAuxState = (state, msg) => {
      const drv = this.getDriver();
      if (state === 'connected' && drv && drv.id === 'qu24' && typeof drv.buildNativeHandshake === 'function') {
        if (this._quNativeReconnTimer) {
          clearTimeout(this._quNativeReconnTimer);
          this._quNativeReconnTimer = null;
        }
        if (typeof drv.resetNativeParser === 'function') drv.resetNativeParser();
        const localPort = (this._udp && this._udp.getLocalPort) ? this._udp.getLocalPort() : 0;
        const pkts = drv.buildNativeHandshake(localPort || 49152);
        pkts.forEach((pkt, idx) => {
          setTimeout(() => {
            if (this._tcp && this._tcp.isAuxConnected && this._tcp.isAuxConnected()) {
              this._tcp.sendAux(pkt);
            }
          }, idx * 45);
        });
        this._logTraffic('TX', '/qu24/native/handshake', [`UDP:${localPort || 49152} -> 51326`]);
      } else if ((state === 'closed' || state === 'error') && msg !== 'manual') {
        this._stopQuUdpKeepAlive();
        if (drv && drv.id === 'qu24' && this.connected && !this._manualDisconnect && this._wantLive) {
          this._scheduleQuNativeReconnect();
        }
      }
    };

    // Android MainActivity.java'dan gelen tüm TCP (Qu-24 MIDI) akışı buraya düşer
    window.onNativeTcpPacket = (b64) => {
      try {
        const u8 = NG.oscBase64.decode(b64);
        this._lastRxTs = performance.now();
        this._reconnectAttempts = 0;
        const drv = this.getDriver();
        if (drv && drv.transport === 'tcp' && this.connected && this.health !== 'OK') {
          this.health = 'OK';
          this.healthMsg = 'Qu-24 BAĞLI · CANLI TCP/MIDI';
          this._emitStatus();
        }
        if (drv && typeof drv.parseStream === 'function' && NG.S && NG.G) {
          const prevMidiSlot = (NG.S && NG.S.hwSnapState) ? (NG.S.hwSnapState.index | 0) : 0;
          const res = drv.parseStream(u8, NG.S, NG.G);
          const nextMidiSlot = (NG.S && NG.S.hwSnapState) ? (NG.S.hwSnapState.index | 0) : 0;
          if (nextMidiSlot > 0 && nextMidiSlot !== prevMidiSlot) {
            this._emit('sceneChange', { slot: nextMidiSlot, source: 'qu24-midi' });
          }
          const hasAllCallEnd = Array.isArray(res.events) && res.events.includes('ALL_CALL_END');
          if (hasAllCallEnd) {
            this._syncBurstUntil = 0;
          }
          const inSyncBurst = this._syncBurstUntil && performance.now() < this._syncBurstUntil;
          if (res.events && res.events.length && (!inSyncBurst || hasAllCallEnd)) {
            this._logTraffic('RX', '/qu24/midi', [res.events.join(' · ')]);
          }
          const midiHandled = !!(res.handled || res.changed || (res.events && res.events.length));
          if (this._rxTap) {
            try {
              this._rxTap({
                transport: 'qu-midi',
                events: res.events || [],
                frames: res.frames || [],
                raw: u8,
                handled: midiHandled
              });
            } catch (_) {}
          }
          if (res.changed) this._scheduleUiRender();
        }
      } catch (e) {
        console.warn('[NG] TCP MIDI parse hatası:', e);
      }
    };

    window.onNativeTcpState = (state, msg) => {
      if (this._tcpWaiter) {
        clearTimeout(this._tcpWaiter.timer);
        const w = this._tcpWaiter;
        this._tcpWaiter = null;
        w.resolve(state === 'connected' ? { ok: true, msg } : { ok: false, msg });
      }
      if (state === 'closed' || state === 'error') {
        const drv = this.getDriver();
        if (drv && drv.transport === 'tcp' && !this._manualDisconnect && this._wantLive) {
          this.connected = false;
          this._stopTimers();
          this._scheduleTcpReconnect(msg || state);
        } else if (drv && drv.transport === 'tcp' && this.connected) {
          this.connected = false;
          this.health = state === 'error' ? 'ERROR' : 'IDLE';
          this.healthMsg = `Qu-24 TCP bağlantısı kapandı (${msg || state})`;
          this._stopTimers();
          this._emitStatus();
        }
      }
    };

    // Ekran kilidi, arka plan uykusu (Smart Sleep) ve anında uyanma (Instant Wake)
    const wake = (src) => this._handleWakeup(src);
    const sleep = (src) => this._handleSleep(src);
    window.onNativeAppPause = () => sleep('android-pause');
    window.onNativeAppResume = () => wake('android-resume');
    window.onNativeWifiChanged = (connected) => { if (connected) this._handleWakeup('wifi-bound'); };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) sleep('visibility');
        else wake('visibility');
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => wake('online'));
    }

    this._emitStatus();

    // Gerçek Android tablette açılışta son bağlı miksere sessiz otomatik bağlan (menüye atmadan!)
    if (this.mode === 'udp' && this.host && this.driverId && this.driverId !== 'demo') {
      setTimeout(() => {
        if (!this._manualDisconnect && !this.connected && this.health === 'IDLE') {
          this.connect(this.host, this.port, this.driverId, { silent: true });
        }
      }, 650);
    }
  },

  _loadSaved() {
    try {
      const raw = localStorage.getItem('ngmix_bridge_v2') || localStorage.getItem('ngmix_bridge_v1');
      if (!raw) return;
      const j = JSON.parse(raw);
      if (j.host) this.host = j.host;
      if (j.port) this.port = j.port | 0;
      if (j.driverId) this.driverId = j.driverId === 'demo' ? 'xr18' : j.driverId;
    } catch (_) {}
  },
  _save() {
    try {
      localStorage.setItem('ngmix_bridge_v2', JSON.stringify({
        host: this.host, port: this.port, driverId: this.driverId
      }));
    } catch (_) {}
  },

  _emitStatus() {
    const payload = {
      connected: this.connected,
      mode: this.mode,
      driverId: this.driverId,
      host: this.host,
      port: this.port,
      health: this.health,
      healthMsg: this.healthMsg,
      info: this.mixerInfo,
      sync: { ...this.syncState }
    };
    // Settings ekranındaki ağ durumu ile senkron tut
    if (NG.S && NG.S.settings && NG.S.settings.network) {
      const net = NG.S.settings.network;
      net.connected = this.connected;
      if (this.host && /^\d+\.\d+\.\d+\.\d+$/.test(this.host)) {
        net.ipOctets = this.host.split('.');
      }
      net.port = String(this.port);
    }
    this._emit('status', payload);
  },

  setKeepScreenOn(on) {
    if (this._udp && this._udp.setKeepScreenOn) this._udp.setKeepScreenOn(on);
  },

  /* ---------------- Otomatik Ağ Tarama (/xinfo Broadcast) ---------------- */
  async discover(timeoutMs = 1500) {
    if (this.mode === 'demo' || !this._udp) {
      await new Promise(r => setTimeout(r, 450));
      return [
        { id: 'xr18', driverId: 'xr18', ip: this.host || '192.168.1.54', port: 10024, name: 'Behringer XR18 (Demo)', model: 'XR18', firmware: '1.22', simulated: true },
        { id: 'x32',  driverId: 'x32',  ip: '192.168.1.60', port: 10023, name: 'Behringer X32 (Demo)', model: 'X32', firmware: '4.09', simulated: true },
        { id: 'qu24', driverId: 'qu24', ip: '192.168.1.72', port: 51325, name: 'A&H Qu-24 (Demo)', model: 'Qu-24', firmware: '1.96', simulated: true }
      ];
    }

    const found = new Map();
    this._discoverBucket = found;
    const pkt = NG.oscBuild('/xinfo', []);
    // Allen & Heath Qu Serisi UDP 51320 Keşif Paketi: ASCII "Qu Find"
    const quFind = new Uint8Array([0x51, 0x75, 0x20, 0x46, 0x69, 0x6E, 0x64]);
    // XR18 (10024), X32/M32 (10023) ve Allen & Heath Qu (51320) portlarına eşzamanlı broadcast gönder
    this._udp.broadcast(10024, pkt);
    this._udp.broadcast(10023, pkt);
    this._udp.broadcast(51320, quFind);
    setTimeout(() => {
      if (this._discoverBucket === found) {
        this._udp.broadcast(10024, pkt);
        this._udp.broadcast(10023, pkt);
        this._udp.broadcast(51320, quFind);
      }
    }, 350);

    await new Promise(r => setTimeout(r, timeoutMs));
    if (this._discoverBucket === found) this._discoverBucket = null;
    return Array.from(found.values());
  },

  syncDemoState(on) {
    const isDemo = !!on;
    // Canlı UDP/TCP bağlantısı varsa bozma
    if (this.connected && this.mode === 'udp' && this.health === 'OK') return;
    if (isDemo) {
      const drv = this.getDriver();
      const mdl = drv ? drv.name : (this.driverId || 'XR18').toUpperCase();
      this.health = 'DEMO';
      this.healthMsg = `DEMO MODU · ${mdl}`;
    } else {
      this.health = 'IDLE';
      this.healthMsg = 'BAĞLI DEĞİL · OFFLINE';
    }
    this._emitStatus();
  },

  /* ---------------- Bağlantı Kurma (Gerçek /xinfo & Qu-24 TCP Handshake) ---------------- */
  async connect(host, port, driverId, opts = {}) {
    if (driverId) this.driverId = driverId;
    if (host) this.host = String(host).trim();
    const drv = this.getDriver();
    if (port) this.port = parseInt(port, 10) || (drv ? drv.defaultPort : 10024);
    else if (drv && !this.port) this.port = drv.defaultPort;
    this._save();

    this._manualDisconnect = false;
    this._stopTimers();
    this._clearTcpReconnect();
    this._stopQuNativeCompanion();
    this._syncGen++;

    // Tarayıcı / Electron (Native UDP/TCP yoksa): DEMO'yu otomatik açma, sadece bilgilendir
    const isTcpDriver = !!(drv && drv.transport === 'tcp');
    if (isTcpDriver ? !this._tcp : !this._udp) {
      this._wantLive = false;
      this.connected = false;
      this.meters.live = false;
      const isDemo = typeof NG.isDemoActive === 'function' && NG.isDemoActive();
      this.health = isDemo ? 'DEMO' : 'IDLE';
      this.healthMsg = isDemo
        ? `DEMO MODU · ${(drv ? drv.name : 'XR18')}`
        : 'MASAÜSTÜ/TARAYICI · DOĞRUDAN UDP/TCP YOK (OFFLINE)';
      this._emitStatus();
      return { ok: false, error: 'Masaüstü/tarayıcıda doğrudan UDP/TCP yok — test için DEMO anahtarını açabilirsiniz.' };
    }

    // Gerçek Android bağlantısında lisans kontrolü (DEMO mod her zaman açık!)
    if (NG.License) {
      if (!NG.License.ready && typeof NG.License.refresh === 'function') {
        await NG.License.refresh();
      }
      if (!NG.License.isValidFor(this.driverId)) {
        this._wantLive = false;
        this.connected = false;
        this.health = 'ERROR';
        this.healthMsg = `LİSANS GEREKLİ (${NG.License.deviceCode}) · Setup → LİSANS`;
        this._emitStatus();
        if (!opts.silent) {
          if (typeof NG.showToast === 'function') {
            NG.showToast('🔑 Canlı mikser bağlantısı için lisans kodu girin (Setup → LİSANS)');
          }
          if (NG.S && NG.S.settings) {
            NG.S.settings.activeTab = 'license';
            if (typeof NG.setScreen === 'function') NG.setScreen('setup');
          }
        }
        return { ok: false, error: this.healthMsg, licenseRequired: true };
      }
    }

    // Henüz sürücüsü yazılmamış mikser seçildiyse kullanıcıyı net bilgilendir
    const profile = NG.Drivers.getProfile(this.driverId);
    if (profile && !profile.ready) {
      this._wantLive = false;
      this.connected = false;
      this.health = 'ERROR';
      this.healthMsg = `${profile.name} sürücüsü sıradaki aşamada eklenecek`;
      this._emitStatus();
      return { ok: false, error: this.healthMsg };
    }

    this._wantLive = true;
    this.connected = false;
    this.meters.live = false;
    this.meters.amixLive = false;
    this.health = 'CONNECTING';
    this.healthMsg = `${this.host}:${this.port} bağlanıyor…`;
    this._emitStatus();

    const myGen = this._syncGen;

    // TCP MIDI sürücüsü (Allen & Heath Qu-24 — Port 51325)
    if (isTcpDriver && this._tcp) {
      const tcpRes = await this._openTcpSocketOnce();
      if (myGen !== this._syncGen) return { ok: false, error: 'İptal edildi' };
      if (!tcpRes || !tcpRes.ok) {
        this.connected = false;
        if (!this._manualDisconnect && this._wantLive) {
          // Seni ekrandan atma — arka planda sessizce bağlanmaya devam et!
          this._scheduleTcpReconnect((tcpRes && tcpRes.msg) || 'IP & Port 51325');
        } else {
          this.health = 'ERROR';
          this.healthMsg = `Qu-24 TCP bağlantı hatası (${(tcpRes && tcpRes.msg) || 'IP & Port 51325 kontrol edin'})`;
          this._emitStatus();
        }
        return { ok: false, error: this.healthMsg };
      }
      this._onTcpConnected(drv);
      return { ok: true, mode: 'tcp', info: this.mixerInfo };
    }

    const handshakeCmd = drv.handshakeCmd();

    // 4 deneme x 750ms ile gerçek /xinfo yanıtı bekle
    let info = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (myGen !== this._syncGen) return { ok: false, error: 'İptal edildi' };
      const waiter = new Promise(resolve => {
        const t = setTimeout(() => {
          if (this._handshakeWaiter && this._handshakeWaiter.resolve === resolve) {
            this._handshakeWaiter = null;
          }
          resolve(null);
        }, 750);
        this._handshakeWaiter = { resolve, timer: t };
      });
      this._sendRaw(handshakeCmd.address, handshakeCmd.args);
      info = await waiter;
      if (info) break;
    }

    if (myGen !== this._syncGen) return { ok: false, error: 'İptal edildi' };
    if (!info) {
      this.connected = false;
      this.health = 'ERROR';
      const mdlName = (drv && drv.name) || 'Mikser';
      this.healthMsg = `${mdlName} yanıt vermedi (IP, aynı Wi-Fi ve UDP ${this.port} kontrol edin)`;
      this._emitStatus();
      return { ok: false, error: this.healthMsg };
    }

    // Gerçek bağlantı onaylandı!
    this.connected = true;
    this.mixerInfo = info;
    this._lastRxTs = performance.now();
    this._reconnectAttempts = 0;
    this.health = 'OK';
    this.healthMsg = `${info.model || (drv && drv.name) || 'XR18'} BAĞLI · CANLI`;
    this._emitStatus();

    // Watchdog + Metre Aboneliği + 2 Dalgalı Tam Senkronizasyon başlat
    this._startWatchdog();
    this.requestFullSync();

    return { ok: true, mode: 'udp', info };
  },

  _openTcpSocketOnce() {
    return new Promise(resolve => {
      if (this._tcpWaiter) {
        clearTimeout(this._tcpWaiter.timer);
        this._tcpWaiter = null;
      }
      const t = setTimeout(() => {
        if (this._tcpWaiter && this._tcpWaiter.resolve === resolve) this._tcpWaiter = null;
        resolve({ ok: false, msg: 'Zaman aşımı' });
      }, 3500);
      this._tcpWaiter = { resolve, timer: t };
      this._tcp.connect(this.host, this.port);
    });
  },

  _onTcpConnected(drv) {
    this._clearTcpReconnect();
    this.connected = true;
    this.mixerInfo = { ip: this.host, name: 'A&H Qu-24', model: 'Qu-24', firmware: 'TCP/MIDI' };
    this._lastRxTs = performance.now();
    this._syncBurstUntil = performance.now() + 25000;
    this._reconnectAttempts = 0;
    this.health = 'OK';
    this.healthMsg = 'Qu-24 BAĞLI · CANLI TCP/MIDI';
    this._emitStatus();

    this._startTcpWatchdog();
    if (drv && drv.id === 'qu24') {
      // 1) Önce 51326 Native bağlantısını aç (7F 06 tüm 60 şeridi, adları, fader/EQ/FX'i ~200ms'de getirir)
      this._startQuNativeCompanion(drv);
      // 2) 51325 All Call'u 350ms sonra gönder; 38 paketlik gereksiz GET NAME selini (buildSyncWave2) atla
      if (this._quAllCallTimer) { clearTimeout(this._quAllCallTimer); this._quAllCallTimer = null; }
      this._quAllCallTimer = setTimeout(() => {
        this._quAllCallTimer = null;
        if (!this.connected) return;
        const hi = drv.handshakeCmd();
        this._sendRaw(hi.address, hi.args, hi.rawBytes);
      }, 350);
    } else {
      const hi = drv.handshakeCmd();
      this._sendRaw(hi.address, hi.args, hi.rawBytes);
      if (typeof drv.buildSyncWave2 === 'function') {
        const w2 = drv.buildSyncWave2();
        w2.forEach((c, idx) => setTimeout(() => {
          if (this.connected) this._sendRaw(c.address, c.args, c.rawBytes);
        }, 80 + idx * 18));
      }
    }
  },

  /* ---------------- Qu-24 Native TCP 51326 + UDP 49152/49153 Eşlikçi Motoru ---------------- */
  _startQuNativeCompanion(drv) {
    this._stopQuNativeCompanion();
    if (!drv || drv.id !== 'qu24' || !this._tcp || typeof this._tcp.connectAux !== 'function') return;
    const nativePort = drv.nativePort || 51326;
    this._tcp.connectAux(this.host, nativePort);
  },

  _startQuUdpKeepAlive(drv) {
    this._stopQuUdpKeepAlive();
    if (!this._udp || !this._quUdpPort || !drv || typeof drv.buildNativeUdpKeepAlive !== 'function') return;
    const kaPkt = drv.buildNativeUdpKeepAlive();
    const sendKa = () => {
      if (!this.connected || !this._quUdpPort || !this._udp) return;
      this._udp.send(this.host, this._quUdpPort, kaPkt);
    };
    sendKa();
    this._quUdpKaTimer = setInterval(sendKa, 1000);
  },

  _stopQuUdpKeepAlive() {
    if (this._quUdpKaTimer) {
      clearInterval(this._quUdpKaTimer);
      this._quUdpKaTimer = null;
    }
  },

  _scheduleQuNativeReconnect() {
    if (this._quNativeReconnTimer || this._manualDisconnect || !this._wantLive) return;
    this._quNativeReconnTimer = setTimeout(() => {
      this._quNativeReconnTimer = null;
      const drv = this.getDriver();
      if (drv && drv.id === 'qu24' && this.connected && !this._manualDisconnect && this._wantLive) {
        this._startQuNativeCompanion(drv);
      }
    }, 2500);
  },

  _stopQuNativeCompanion() {
    this._stopQuUdpKeepAlive();
    if (this._quNativeReconnTimer) {
      clearTimeout(this._quNativeReconnTimer);
      this._quNativeReconnTimer = null;
    }
    if (this._quLibTimer) {
      clearTimeout(this._quLibTimer);
      this._quLibTimer = null;
    }
    if (this._quAllCallTimer) {
      clearTimeout(this._quAllCallTimer);
      this._quAllCallTimer = null;
    }
    this._quLibQueried = false;
    this._quUdpPort = 0;
    if (this._tcp && typeof this._tcp.disconnectAux === 'function') {
      try { this._tcp.disconnectAux(); } catch (_) {}
    }
  },

  _startTcpWatchdog() {
    this._stopTimers();
    const drv = this.getDriver();
    if (!drv || drv.transport !== 'tcp') return;

    // 1 sn'de bir 0xFE Active Sensing (Qu-24'ün 12 sn timeout'unu asla tetiklemez!)
    this._keepAliveTimer = setInterval(() => {
      if (!this.connected) return;
      const ka = drv.keepAliveCmd();
      this._sendRaw(ka.address, ka.args, ka.rawBytes);
    }, 1000);

    // Donmuş / half-open TCP soket denetleyici (kalabalık Wi-Fi koruması)
    this._healthTimer = setInterval(() => {
      if (!this.connected || this._manualDisconnect) return;
      if (this._tcp && this._tcp.isConnected && !this._tcp.isConnected()) {
        this.connected = false;
        this._stopTimers();
        this._scheduleTcpReconnect('Soket kapandı');
        return;
      }
      const silenceSec = (performance.now() - this._lastRxTs) / 1000;
      const isTestAdmin = !!(NG.DevTest && typeof NG.DevTest.isBypassActive === 'function' && NG.DevTest.isBypassActive());
      if (silenceSec >= 10.5 && !isTestAdmin) {
        // 10.5 sn tam sessizlik -> half-open ölü soketi kapat ve sessizce yenile (Test Admin açıkken kesme!)
        this.connected = false;
        this._stopTimers();
        if (this._tcp && this._tcp.disconnect) {
          try { this._tcp.disconnect(); } catch (_) {}
        }
        this._scheduleTcpReconnect('Sinyal zaman aşımı');
      } else if (silenceSec >= 4.5) {
        const ka = drv.keepAliveCmd();
        this._sendRaw(ka.address, ka.args, ka.rawBytes);
        if (!isTestAdmin && this.health !== 'WEAK') {
          this.health = 'WEAK';
          this.healthMsg = `QU-24 SİNYAL ZAYIF (${silenceSec.toFixed(0)}s) · KONTROL AÇIK`;
          this._emitStatus();
        }
      }
    }, 1500);
  },

  _clearTcpReconnect() {
    if (this._tcpReconnectTimer) {
      clearTimeout(this._tcpReconnectTimer);
      this._tcpReconnectTimer = null;
    }
    this._tcpReconnecting = false;
  },

  _scheduleTcpReconnect(reason) {
    if (this._manualDisconnect || !this._wantLive || !this._tcp) return;
    if (this._tcpReconnectTimer || this._tcpReconnecting) return;
    const drv = this.getDriver();
    if (!drv || drv.transport !== 'tcp') return;

    this._reconnectAttempts++;
    const delays = [700, 1200, 2000, 3000];
    const delayMs = delays[Math.min(this._reconnectAttempts - 1, delays.length - 1)];
    this.health = 'RECONNECTING';
    this.healthMsg = `QU-24 YENİDEN BAĞLANIYOR (#${this._reconnectAttempts}) · ${reason || 'Wi-Fi'}`;
    this._emitStatus();

    const myGen = this._syncGen;
    this._tcpReconnectTimer = setTimeout(async () => {
      this._tcpReconnectTimer = null;
      if (myGen !== this._syncGen || this._manualDisconnect || !this._wantLive) return;
      this._tcpReconnecting = true;
      const res = await this._openTcpSocketOnce();
      this._tcpReconnecting = false;
      if (myGen !== this._syncGen || this._manualDisconnect || !this._wantLive) return;
      if (res && res.ok) {
        this._onTcpConnected(this.getDriver());
        if (typeof NG.showToast === 'function') NG.showToast('✓ Qu-24 bağlantısı otomatik yenilendi');
      } else {
        this._scheduleTcpReconnect((res && res.msg) || 'Wi-Fi bekleniyor');
      }
    }, delayMs);
  },

  _handleSleep(src) {
    if (this._sleeping) return;
    this._sleeping = true;
    // Görsel metre/RTA ve normal watchdog döngülerini durdur (~%90 Wi-Fi/pil tasarrufu)
    this._stopTimers();
    this._stopQuUdpKeepAlive();

    // Demo veya çevrimdışı modda hiçbir arka plan timer'ı çalıştırma (~0 pil tüketimi)
    if (!this.connected || this.mode === 'demo' || this._manualDisconnect) return;
    const drv = this.getDriver();
    if (!drv) return;

    // Canlı mikser bağlantısını canlı tutacak en hafif kalp atışı
    if (drv.transport === 'tcp') {
      this._keepAliveTimer = setInterval(() => {
        if (!this.connected || !this._sleeping) return;
        const ka = drv.keepAliveCmd();
        this._sendRaw(ka.address, ka.args, ka.rawBytes);
      }, 4000);
    } else if (this.mode === 'udp') {
      this._keepAliveTimer = setInterval(() => {
        if (!this.connected || !this._sleeping) return;
        const ka = drv.keepAliveCmd();
        this._sendRaw(ka.address, ka.args);
      }, 8000);
    }
  },

  _handleWakeup(src) {
    const wasSleeping = this._sleeping;
    this._sleeping = false;
    if (this._manualDisconnect || !this._wantLive || this.mode === 'demo') return;
    const now = performance.now();
    if (!wasSleeping && (now - this._lastWakeTs) < 600) return;
    this._lastWakeTs = now;

    const drv = this.getDriver();
    if (!drv) return;
    const silenceSec = (now - this._lastRxTs) / 1000;

    if (drv.transport === 'tcp' && this._tcp) {
      if (!this.connected || (this._tcp.isConnected && !this._tcp.isConnected())) {
        this._clearTcpReconnect();
        this._scheduleTcpReconnect(`Geri dönüş (${src})`);
      } else {
        this._startTcpWatchdog();
        const ka = drv.keepAliveCmd();
        this._sendRaw(ka.address, ka.args, ka.rawBytes);
        const hi = drv.handshakeCmd();
        this._sendRaw(hi.address, hi.args, hi.rawBytes);
        if (drv.id === 'qu24') {
          if (this._tcp.isAuxConnected && !this._tcp.isAuxConnected()) {
            this._startQuNativeCompanion(drv);
          } else if (this._quUdpPort && this._udp && drv.buildNativeUdpKeepAlive) {
            this._startQuUdpKeepAlive(drv);
          }
        }
      }
      return;
    }

    // XR18 / X32 UDP: ekran dönüşü veya Wi-Fi geri gelince soketi tazele + watchdog & delta sync başlat
    if (this.mode === 'udp' && this._udp) {
      if (silenceSec >= 3.5 && typeof this._udp.rebindSocket === 'function') {
        this._udp.rebindSocket();
        this._lastRebindTs = now;
      }
      if (this.connected) {
        this._startWatchdog();
        const hi = drv.handshakeCmd();
        this._sendRaw(hi.address, hi.args);
        this.requestDeltaSync();
      } else {
        this.connect(this.host, this.port, this.driverId, { silent: true });
      }
    }
  },

  disconnect(reason = 'Bağlantı kesildi') {
    this._manualDisconnect = true;
    this._wantLive = false;
    this._syncGen++;
    this._stopTimers();
    this._clearTcpReconnect();
    if (this._handshakeWaiter) {
      clearTimeout(this._handshakeWaiter.timer);
      this._handshakeWaiter.resolve(null);
      this._handshakeWaiter = null;
    }
    if (this._tcpWaiter) {
      clearTimeout(this._tcpWaiter.timer);
      this._tcpWaiter.resolve({ ok: false, msg: 'Manuel kesildi' });
      this._tcpWaiter = null;
    }
    if (this._tcp && typeof this._tcp.disconnect === 'function') {
      try { this._tcp.disconnect(); } catch (_) {}
    }
    this._stopQuNativeCompanion();
    this.connected = false;
    this.meters.live = false;
    this.meters.amixLive = false;
    this.health = (typeof NG.isDemoActive === 'function' && NG.isDemoActive()) ? 'DEMO' : 'IDLE';
    this.healthMsg = reason;
    this._emitStatus();
  },

  /* ---------------- Wi-Fi Watchdog & Metre Aboneliği (XR18 / X32 UDP) ---------------- */
  _startWatchdog() {
    this._stopTimers();
    const drv = this.getDriver();
    if (!drv || this.mode !== 'udp' || drv.transport === 'tcp') return;

    const sendKeepAlive = () => {
      if (!this.connected) return;
      const ka = drv.keepAliveCmd();
      this._sendRaw(ka.address, ka.args);
    };
    const sendMeterSubs = () => {
      if (!this.connected) return;
      const subs = drv.meterSubscribeCmds();
      for (let i = 0; i < subs.length; i++) {
        this._sendRaw(subs[i].address, subs[i].args);
      }
    };

    sendKeepAlive();
    sendMeterSubs();
    // Bağlantı kurulduğunda aktif seçili hedef için donanım RTA kaynağını hemen aç (X-Air Edit olmadan canlı RTA!)
    if (typeof drv.cmdRtaSource === 'function') {
      const selT = (NG.S && NG.S.selTarget) || { kind: 'main', idx: 0 };
      this.setRtaSource(selT.kind || 'main', selT.idx || 0);
    }

    this._keepAliveTimer = setInterval(sendKeepAlive, KEEPALIVE_MS);
    this._meterTimer = setInterval(sendMeterSubs, METER_SUB_MS);
    this._healthTimer = setInterval(() => this._checkHealth(), HEALTH_TICK_MS);
  },

  _stopTimers() {
    if (this._keepAliveTimer) clearInterval(this._keepAliveTimer);
    if (this._meterTimer) clearInterval(this._meterTimer);
    if (this._healthTimer) clearInterval(this._healthTimer);
    this._keepAliveTimer = null;
    this._meterTimer = null;
    this._healthTimer = null;
  },

  _checkHealth() {
    if (!this.connected || this.mode !== 'udp') return;
    const drv = this.getDriver();
    if (!drv || drv.transport === 'tcp') return;
    const now = performance.now();
    const silenceSec = (now - this._lastRxTs) / 1000;

    if (silenceSec >= WEAK_SEC) {
      const hi = drv.handshakeCmd();
      this._sendRaw(hi.address, hi.args);
    }

    if (silenceSec >= RECONNECT_SEC) {
      this._reconnectAttempts++;
      this.health = 'RECONNECTING';
      this.healthMsg = `Wİ-Fİ GECİKMESİ (${Math.round(silenceSec)}s) · YENİLENİYOR (#${this._reconnectAttempts})`;
      // Ölü Android UDP soketini periyodik olarak sessizce tazele (en az 8 sn arayla)
      if (this._udp && typeof this._udp.rebindSocket === 'function' && (now - this._lastRebindTs) >= 8000) {
        this._lastRebindTs = now;
        this._udp.rebindSocket();
      }
      const ka = drv.keepAliveCmd();
      this._sendRaw(ka.address, ka.args);
      const subs = drv.meterSubscribeCmds();
      for (let i = 0; i < subs.length; i++) this._sendRaw(subs[i].address, subs[i].args);
      this._emitStatus();
    } else if (silenceSec >= WEAK_SEC) {
      if (this.health !== 'WEAK') {
        this.health = 'WEAK';
        this.healthMsg = `SİNYAL ZAYIF (${silenceSec.toFixed(1)}s) · KONTROL AÇIK`;
        this._emitStatus();
      }
    }
  },

  /* ---------------- 2 Dalgalı Tam Senkronizasyon & Delta Sync ---------------- */
  async requestFullSync() {
    if (!this.connected) return;
    const drv = this.getDriver();
    if (!drv) return;

    if (drv.transport === 'tcp') {
      if (typeof drv.buildFullRefreshCmds === 'function') {
        const localPort = (this._udp && this._udp.getLocalPort) ? this._udp.getLocalPort() : 0;
        const pack = drv.buildFullRefreshCmds(localPort || 49152);
        const list = [];
        if (Array.isArray(pack.native51326)) list.push(...pack.native51326);
        if (Array.isArray(pack.midi51325)) list.push(...pack.midi51325);
        for (let i = 0; i < list.length; i++) {
          if (!this.connected) return;
          const c = list[i];
          this._sendRaw(c.address, c.args, c.rawBytes, c.native51326 ? { native51326: true } : null);
          await new Promise(r => setTimeout(r, 32));
        }
      }
      return;
    }

    if (this.mode !== 'udp' || !drv.buildSyncQueries) return;

    const myGen = this._syncGen;
    const { wave1, wave2 } = drv.buildSyncQueries();
    const all = wave1.concat(wave2);
    this.syncState = { active: true, done: 0, total: all.length };
    this._emitStatus();

    for (let i = 0; i < all.length; i++) {
      if (myGen !== this._syncGen || !this.connected) return;
      this._sendRaw(all[i], []);
      this.syncState.done = i + 1;

      // XR18 UDP tamponu taşmasın diye kontrollü paketleme (Python ile uyumlu)
      if (i < wave1.length) {
        if (i % 16 === 15) await new Promise(r => setTimeout(r, 8));
      } else {
        if (i % 12 === 11) await new Promise(r => setTimeout(r, 14));
      }
    }

    if (myGen === this._syncGen) {
      this.syncState.active = false;
      this._emitStatus();
      this._scheduleUiRender();
    }
  },

  async requestDeltaSync() {
    if (!this.connected || this.mode !== 'udp') return;
    const drv = this.getDriver();
    if (!drv || !drv.buildDeltaSyncQueries) return;
    const myGen = this._syncGen;
    const list = drv.buildDeltaSyncQueries();
    for (let i = 0; i < list.length; i++) {
      if (myGen !== this._syncGen || !this.connected) return;
      this._sendRaw(list[i], []);
      if (i % 12 === 11) await new Promise(r => setTimeout(r, 8));
    }
  },

  /* ---------------- Gelen OSC Paketlerini İşleme ---------------- */
  _onIncomingMessage(msg, senderIp, senderPort) {
    const now = performance.now();
    const drv = this.getDriver();

    // 1. /xinfo yakalama (hem Discovery hem Handshake hem Watchdog için)
    if (msg.address === '/xinfo') {
      const a = msg.args || [];
      const ip = (a[0] && String(a[0])) || senderIp || this.host;
      const name = (a[1] && String(a[1])) || 'XR18 Mixer';
      const model = (a[2] && String(a[2])) || 'XR18';
      const firmware = (a[3] && String(a[3])) || '';
      const info = { ip, port: senderPort || this.port, name, model, firmware };

      if (this._discoverBucket) {
        const isX32 = /X32|M32/i.test(model);
        this._discoverBucket.set(ip, {
          id: isX32 ? 'x32' : 'xr18',
          driverId: isX32 ? 'x32' : 'xr18',
          ip,
          port: isX32 ? 10023 : 10024,
          name,
          model,
          firmware
        });
      }
      if (this._handshakeWaiter && (!senderIp || senderIp === this.host || ip === this.host)) {
        clearTimeout(this._handshakeWaiter.timer);
        const res = this._handshakeWaiter.resolve;
        this._handshakeWaiter = null;
        res(info);
      }
    }

    // Bağlı olduğumuz mikser dışından gelen paketleri (tarama hariç) yoksay
    if (this.connected && senderIp && senderIp !== this.host && msg.address !== '/xinfo') {
      return;
    }

    // Watchdog RX zaman damgasını güncelle
    const wasDegraded = this.health === 'WEAK' || this.health === 'RECONNECTING';
    this._lastRxTs = now;
    this._reconnectAttempts = 0;
    if (this.connected && this.mode === 'udp' && this.health !== 'OK') {
      this.health = 'OK';
      this.healthMsg = `${(this.mixerInfo && this.mixerInfo.model) || 'XR18'} BAĞLI · CANLI`;
      this._emitStatus();
      if (wasDegraded) this.requestDeltaSync();
    }

    // 2. Metre paketleri (/meters/1, /meters/2, /meters/6) — UI re-render gerektirmez, rAF tick okur
    if (msg.address.startsWith('/meters')) {
      let meterOk = false;
      if (drv && drv.handleMeterPacket) {
        meterOk = !!drv.handleMeterPacket(msg.address, msg.args, this.meters);
      }
      if (this._rxTap) {
        try {
          const blobLen = (msg.args && msg.args[0] && msg.args[0].length) || 0;
          this._rxTap({ transport: 'osc-meter', address: msg.address, bytes: blobLen, handled: meterOk });
        } catch (_) {}
      }
      return;
    }

    this._logTraffic('RX', msg.address, msg.args);

    // 3. Echo-guard: Kullanıcı o parametreyi son 180ms içinde elle oynattıysa eski yankıyı ezme
    const touched = this._localTouchTs[msg.address];
    if (touched && (now - touched) < LOCAL_ECHO_GUARD_MS) {
      return;
    }

    // 4. Parametreyi NG.S / NG.G içine işle ve tek rAF içinde arayüzü tazele
    let changed = false;
    if (drv && drv.applyParameter && NG.S && NG.G) {
      const prevSnapIdx = NG.S.hwSnapState ? (NG.S.hwSnapState.index | 0) : 0;
      changed = !!drv.applyParameter(msg.address, msg.args, NG.S, NG.G);
      const nextSnapIdx = NG.S.hwSnapState ? (NG.S.hwSnapState.index | 0) : 0;
      const isSceneAddr = msg.address === '/-snap/index' || msg.address === '/-snapstore/index' || msg.address === '/-show/prepos/current';
      if (nextSnapIdx > 0 && (nextSnapIdx !== prevSnapIdx || isSceneAddr)) {
        this._emit('sceneChange', { slot: nextSnapIdx, source: drv.id || 'osc' });
      }
      if (changed) this._scheduleUiRender();
    }
    if (this._rxTap) {
      try { this._rxTap({ transport: 'osc', address: msg.address, tags: msg.tags || '', args: msg.args || [], handled: changed }); } catch (_) {}
    }
    this._emit('message', msg);
  },

  _scheduleUiRender() {
    if (this._rafRenderScheduled) return;
    this._rafRenderScheduled = true;
    const now = performance.now();
    const inBurst = this._syncBurstUntil && now < this._syncBurstUntil;
    const run = () => {
      requestAnimationFrame(() => {
        this._rafRenderScheduled = false;
        if (typeof NG.renderAll === 'function') NG.renderAll();
      });
    };
    if (inBurst) {
      setTimeout(run, 250);
    } else {
      run();
    }
  },

  /* ---------------- Paket Gönderimi + Fader Throttle ---------------- */
  _sendRaw(address, args = [], rawBytes = null, opts = null) {
    const drv = this.getDriver();
    this._logTraffic('TX', address, args);
    if (drv && drv.transport === 'tcp') {
      if (rawBytes && this._tcp) {
        if (opts && opts.native51326) {
          if (this._tcp.isAuxConnected && this._tcp.isAuxConnected()) {
            this._tcp.sendAux(rawBytes);
            if (opts.alsoMidiBytes && this._tcp.isConnected && this._tcp.isConnected()) {
              this._tcp.send(opts.alsoMidiBytes);
            }
          } else if (opts.fallbackBytes && this._tcp.isConnected && this._tcp.isConnected()) {
            this._tcp.send(opts.fallbackBytes);
          }
        } else if (this._tcp.isConnected && this._tcp.isConnected()) {
          this._tcp.send(rawBytes);
        }
      }
      this._emit('sent', { address, args, demo: this.mode === 'demo' });
      return;
    }
    const packet = NG.oscBuild(address, args);
    if (this.mode === 'udp' && this._udp) {
      this._udp.send(this.host, this.port, packet);
    }
    this._emit('sent', { address, args, demo: this.mode === 'demo' });
  },

  /* ---------------- Kiosk / Yetki Denetimi (settings.js NG.Access ile tam uyumlu) ---------------- */
  _canSendAddress(address) {
    // Sistem / bağlantı paketlerine her zaman izin ver
    if (!address || address === '/xinfo' || address === '/xremote' || address.startsWith('/meters')) return true;
    const acc = NG.S && NG.S.settings && NG.S.settings.access;
    if (!acc || !Array.isArray(acc.users)) return true;
    const user = acc.users.find(u => u.id === acc.activeUserId);
    if (!user || user.id === 'u-foh' || user.level === 'ADMIN') return true;
    const perms = user.perms || {};
    const screens = user.screens || {};

    // AUX IN (/rtn/aux/...) ayrı giriş kanalıdır (17), FX Return değildir!
    const isAuxIn = address.startsWith('/rtn/aux/');
    if (isAuxIn) {
      if (Array.isArray(user.allowedChannels) && !user.allowedChannels.includes(17)) return false;
      if ((address.includes('/eq/') || address.includes('/dyn/')) && (perms.dspEdit === false || perms.eqDyn === false)) return false;
      if ((address.includes('/config/rtnsw') || address.includes('/preamp/rtnsw')) && screens.routing === false) return false;
      return true;
    }

    if (address.startsWith('/headamp/') || address.includes('/preamp/')) {
      if (perms.dspEdit === false || perms.gainPhantom === false) return false;
    }
    if (address.includes('/eq/') || address.includes('/dyn/') || address.includes('/gate/') || address.includes('/automix/')) {
      if (perms.dspEdit === false || perms.eqDyn === false) return false;
    }
    if (address.startsWith('/fx/') || address.startsWith('/rtn/') || address.startsWith('/fxsend/')) {
      if (screens.fx === false && perms.mixRail === false && perms.layers === false) return false;
    }
    if (address.startsWith('/routing/') || address.includes('/config/insrc') || address.includes('/preamp/rtnsw')) {
      if (screens.routing === false && screens.tools === false) return false;
    }
    if (address.startsWith('/-snap/')) {
      if (screens.scenes === false) return false;
    }
    if (address.startsWith('/config/audio/')) {
      if (screens.setup === false) return false;
    }
    if (address.startsWith('/lr/') || address.startsWith('/main/st/') || address.startsWith('/qu24/lr/')) {
      if (perms.masterFader === false) return false;
    }
    if (address.startsWith('/bus/')) {
      if (perms.mixRail === false && perms.layers === false) return false;
    }
    const monoN = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
    const chM = address.match(/^\/(?:qu24\/)?ch\/(\d{1,2})\//);
    if (chM) {
      const chNum = +chM[1];
      if (Array.isArray(user.allowedChannels) && !user.allowedChannels.includes(chNum)) return false;
    }
    const auxM = address.match(/^\/(?:auxin|qu24\/st)\/(\d{1,2})\//);
    if (auxM) {
      const auxChNum = monoN + (+auxM[1]);
      if (Array.isArray(user.allowedChannels) && !user.allowedChannels.includes(auxChNum)) return false;
    }
    return true;
  },

  send(address, args = [], opts = {}) {
    if (!address) return;
    if (!opts.bypassKiosk && !this._canSendAddress(address)) {
      this._emit('blocked', { address, reason: 'Yetki / Kiosk kilidi aktif' });
      return;
    }
    this._localTouchTs[address] = performance.now();
    if (opts.throttleKey) {
      this._throttlePending[opts.throttleKey] = {
        address, args, rawBytes: opts.rawBytes || null,
        native51326: !!opts.native51326,
        fallbackBytes: opts.fallbackBytes || null,
        alsoMidiBytes: opts.alsoMidiBytes || null
      };
      if (!this._throttleTimers[opts.throttleKey]) {
        const flush = () => {
          const item = this._throttlePending[opts.throttleKey];
          delete this._throttlePending[opts.throttleKey];
          if (item) {
            this._sendRaw(item.address, item.args, item.rawBytes, item.native51326 ? { native51326: true, fallbackBytes: item.fallbackBytes, alsoMidiBytes: item.alsoMidiBytes } : null);
            this._throttleTimers[opts.throttleKey] = setTimeout(flush, FADER_THROTTLE_MS);
          } else {
            delete this._throttleTimers[opts.throttleKey];
          }
        };
        flush();
      }
      return;
    }
    this._sendRaw(address, args, opts.rawBytes || null, opts.native51326 ? { native51326: true, fallbackBytes: opts.fallbackBytes || null, alsoMidiBytes: opts.alsoMidiBytes || null } : null);
  },

  _execCmd(cmd, opts) {
    if (!cmd) return;
    if (Array.isArray(cmd)) {
      for (let i = 0; i < cmd.length; i++) {
        const c = cmd[i];
        if (c) {
          const extra = Object.assign(
            {}, opts,
            c.rawBytes ? { rawBytes: c.rawBytes } : null,
            c.native51326 ? { native51326: true } : null,
            c.fallbackBytes ? { fallbackBytes: c.fallbackBytes } : null,
            c.alsoMidiBytes ? { alsoMidiBytes: c.alsoMidiBytes } : null
          );
          this.send(c.address, c.args, extra);
        }
      }
    } else {
      const extra = Object.assign(
        {}, opts,
        cmd.rawBytes ? { rawBytes: cmd.rawBytes } : null,
        cmd.native51326 ? { native51326: true } : null,
        cmd.fallbackBytes ? { fallbackBytes: cmd.fallbackBytes } : null,
        cmd.alsoMidiBytes ? { alsoMidiBytes: cmd.alsoMidiBytes } : null
      );
      this.send(cmd.address, cmd.args, extra);
    }
  },

  /* ---------------- Yüksek Seviye Evrensel Mikser API (UI Burayı Çağırır) ---------------- */
  setStripFader(kind, idx0, db) {
    const drv = this.getDriver();
    if (!drv) return;
    const capped = (NG.Access && typeof NG.Access.clampFaderDb === 'function')
      ? NG.Access.clampFaderDb(db)
      : db;
    const key = `fdr:${kind}:${idx0}`;
    this._execCmd(drv.cmdFader(kind, idx0, capped), { throttleKey: key });
  },
  setStripMute(kind, idx0, muted) {
    const drv = this.getDriver();
    if (!drv) return;
    this._execCmd(drv.cmdMute(kind, idx0, muted));
  },
  /** Güvenli Konser Bitişi Makrosu: Yalnızca sahne mono kanallarını + FX RET'i MUTE eder, AUX/ST kanallarını açık bırakır */
  runSafeStageEndMute() {
    const canRun = !NG.Access || NG.Access.isAdmin() || (NG.Access.getUser()?.perms?.stageEndMacro !== false);
    if (!canRun) return false;
    const drv = this.getDriver();
    const monoN = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
    if (NG.S && Array.isArray(NG.S.ch)) {
      const cut = Math.min(monoN, NG.S.ch.length);
      for (let i = 0; i < cut; i++) {
        NG.S.ch[i].mute = true;
        if (drv) this._execCmd(drv.cmdMute('ch', i, true), { bypassKiosk: true });
      }
      for (let i = cut; i < NG.S.ch.length; i++) {
        NG.S.ch[i].mute = false;
        if (drv) this._execCmd(drv.cmdMute('ch', i, false), { bypassKiosk: true });
      }
    }
    if (NG.G && Array.isArray(NG.G.fxMute)) {
      for (let f = 0; f < NG.G.fxMute.length; f++) {
        NG.G.fxMute[f] = true;
        if (drv) this._execCmd(drv.cmdMute('fx', f, true), { bypassKiosk: true });
      }
    }
    if (typeof NG.renderAll === 'function') NG.renderAll();
    return true;
  },
  setStripPan(kind, idx0, pan100) {
    const drv = this.getDriver();
    if (!drv) return;
    this._execCmd(drv.cmdPan(kind, idx0, pan100), { throttleKey: `pan:${kind}:${idx0}` });
  },

  // Geriye dönük kısa yardımcılar
  setFaderDb(chIdx0, db) { this.setStripFader('ch', chIdx0, db); },
  setMute(chIdx0, muted) { this.setStripMute('ch', chIdx0, muted); },
  setLrDb(db)            { this.setStripFader('main', 0, db); },
  setLrMute(muted)       { this.setStripMute('main', 0, muted); },
  setPan(chIdx0, pan100) { this.setStripPan('ch', chIdx0, pan100); },

  // Mute Groups (XR18 donanım MG 1..4)
  setMuteGroup(mgIdx0, muted) {
    const drv = this.getDriver();
    if (!drv || !drv.cmdMuteGroup) return;
    this._execCmd(drv.cmdMuteGroup(mgIdx0, muted));
  },
  setChMuteGroups(chIdx0, mgArr) {
    const drv = this.getDriver();
    if (!drv || !drv.cmdChMuteGroupMask) return;
    this._execCmd(drv.cmdChMuteGroupMask(chIdx0, mgArr));
  },
  setSolo(kind, idx0, on) {
    const drv = this.getDriver();
    if (!drv || !drv.cmdSolo) return;
    this._execCmd(drv.cmdSolo(kind, idx0, !!on));
  },
  clearSolo() {
    const drv = this.getDriver();
    if (!drv || !drv.cmdClearSolo) return;
    this._execCmd(drv.cmdClearSolo());
  },

  // DCA (X32'de gerçek donanım DCA; XR18'de yazılımsal iDCA delta)
  setDcaFader(dcaIdx0, prevDb, newDb) {
    const drv = this.getDriver();
    if (drv && drv.hasHardwareDca && drv.cmdDcaFader) {
      this._execCmd(drv.cmdDcaFader(dcaIdx0, newDb), { throttleKey: `dca:${dcaIdx0}` });
      return;
    }
    if (!NG.S || !NG.S.ch) return;
    const delta = newDb - prevDb;
    if (Math.abs(delta) < 0.01) return;
    NG.S.ch.forEach((c, idx) => {
      if (c.dca && c.dca[dcaIdx0]) {
        const next = Math.max(-100, Math.min(10, Math.round((c.db + delta) * 10) / 10));
        c.db = next;
        this.setStripFader('ch', idx, next);
      }
    });
  },
  setDcaMute(dcaIdx0, muted) {
    const drv = this.getDriver();
    if (drv && drv.hasHardwareDca && drv.cmdDcaMute) {
      this._execCmd(drv.cmdDcaMute(dcaIdx0, !!muted));
      return;
    }
    if (!NG.S || !NG.S.ch) return;
    NG.S.ch.forEach((c, idx) => {
      if (c.dca && c.dca[dcaIdx0]) {
        c.mute = !!muted;
        this.setStripMute('ch', idx, c.mute);
      }
    });
  },
  setChDcaGroups(chIdx0, dcaArr) {
    const drv = this.getDriver();
    if (drv && drv.cmdChDcaMask) this._execCmd(drv.cmdChDcaMask(chIdx0, dcaArr));
  },

  // Phase 2/3 Processing metotları (Preamp / EQ / Gate / Comp / Sends / Automix / Link / Insert)
  setPreampGain(chIdx0, db)     { const d = this.getDriver(); if (d) this._execCmd(d.cmdPreampGain(chIdx0, db), { throttleKey: `gain:${chIdx0}` }); },
  setUsbTrim(chIdx0, db)        { const d = this.getDriver(); if (d) this._execCmd(d.cmdUsbTrim(chIdx0, db), { throttleKey: `trim:${chIdx0}` }); },
  setPhantom(chIdx0, on)        { const d = this.getDriver(); if (d) this._execCmd(d.cmdPhantom(chIdx0, on)); },
  setPad(chIdx0, on)            { const d = this.getDriver(); if (d && d.cmdPad) this._execCmd(d.cmdPad(chIdx0, on)); },
  setDirectOut(chIdx0, db)      { const d = this.getDriver(); if (d && d.cmdDirectOut) this._execCmd(d.cmdDirectOut(chIdx0, db), { throttleKey: `dirout:${chIdx0}` }); },
  setDirectOutTap(chIdx0, tap)  { const d = this.getDriver(); if (d && d.cmdDirectOutTap) this._execCmd(d.cmdDirectOutTap(chIdx0, tap)); },
  setDelay(kind, idx0, on, ms)  { const d = this.getDriver(); if (d && d.cmdDelay) this._execCmd(d.cmdDelay(kind, idx0, on, ms), (on === undefined && ms !== undefined) ? { throttleKey: `dly:${kind}:${idx0}` } : {}); },
  setPhase(chIdx0, inv)         { const d = this.getDriver(); if (d) this._execCmd(d.cmdPhase(chIdx0, inv)); },
  setHpfOn(chIdx0, on)          { const d = this.getDriver(); if (d) this._execCmd(d.cmdHpfOn(chIdx0, on)); },
  setHpfFreq(chIdx0, hz)        { const d = this.getDriver(); if (d) this._execCmd(d.cmdHpfFreq(chIdx0, hz), { throttleKey: `hpf:${chIdx0}` }); },
  setInputSource(chIdx0, isUsb) { const d = this.getDriver(); if (d) this._execCmd(d.cmdInputSource(chIdx0, isUsb)); },
  setChannelName(kind, idx0, n) { const d = this.getDriver(); if (d) this._execCmd(d.cmdChannelName(kind, idx0, n)); },
  setChannelColor(kind, idx0, c){ const d = this.getDriver(); if (d) this._execCmd(d.cmdChannelColor(kind, idx0, c)); },
  setMainAssign(chIdx0, on, kind = 'ch') { const d = this.getDriver(); if (d && d.cmdMainAssign) this._execCmd(d.cmdMainAssign(kind, chIdx0, on)); },
  setChannelLink(chIdx0, on)    { const d = this.getDriver(); if (d && d.cmdChannelLink) this._execCmd(d.cmdChannelLink(chIdx0, on)); },
  setChannelInsert(chIdx0, on, slot, kind = 'ch', side = 0) { const d = this.getDriver(); if (d && d.cmdChannelInsert) this._execCmd(d.cmdChannelInsert(kind, chIdx0, on, slot, side)); },
  setEqOn(chIdx0, on, kind = 'ch') { const d = this.getDriver(); if (d) this._execCmd(d.cmdEqOn(kind, chIdx0, on)); },
  setEqBand(chIdx0, bIdx0, p, immediate, kind = 'ch') {
    const d = this.getDriver();
    if (!d) return;
    const cmds = d.cmdEqBand(kind, chIdx0, bIdx0, p);
    for (let i = 0; i < cmds.length; i++) {
      this._execCmd(cmds[i], immediate ? {} : { throttleKey: `eq:${cmds[i].address}` });
    }
  },
  setGate(chIdx0, p, immediate) {
    const d = this.getDriver();
    if (!d) return;
    const cmds = d.cmdGate(chIdx0, p);
    for (let i = 0; i < cmds.length; i++) {
      this._execCmd(cmds[i], immediate ? {} : { throttleKey: `gate:${cmds[i].address}` });
    }
  },
  setComp(chIdx0, p, immediate, kind = 'ch') {
    const d = this.getDriver();
    if (!d) return;
    const cmds = d.cmdComp(kind, chIdx0, p);
    for (let i = 0; i < cmds.length; i++) {
      this._execCmd(cmds[i], immediate ? {} : { throttleKey: `comp:${cmds[i].address}` });
    }
  },
  setSendLevel(chIdx0, num, db, kind = 'ch') { const d = this.getDriver(); if (d) this._execCmd(d.cmdSendLevel(kind, chIdx0, num, db), { throttleKey: `snd:${kind}:${chIdx0}:${num}` }); },
  setSendOn(chIdx0, num, on, kind = 'ch')    { const d = this.getDriver(); if (d) this._execCmd(d.cmdSendOn(kind, chIdx0, num, on)); },
  setSendTap(chIdx0, num, tap, kind = 'ch')  { const d = this.getDriver(); if (d && d.cmdSendTap) this._execCmd(d.cmdSendTap(kind, chIdx0, num, tap)); },
  setSendPan(chIdx0, oddBus, p) { const d = this.getDriver(); if (d && d.cmdSendPan) this._execCmd(d.cmdSendPan(chIdx0, oddBus, p), { throttleKey: `sndpan:${chIdx0}:${oddBus}` }); },
  setBusLink(pairIdx0, linked)  { const d = this.getDriver(); if (d && d.cmdBusLink) this._execCmd(d.cmdBusLink(pairIdx0, linked)); },
  setAutomixEnable(on)          { const d = this.getDriver(); if (d && d.cmdAutomixEnable) this._execCmd(d.cmdAutomixEnable(on)); },
  setAutomixGroupEnable(grp, on){ const d = this.getDriver(); if (d && d.cmdAutomixEnable) this._execCmd(d.cmdAutomixEnable(grp, on)); },
  setAutomixGroup(chIdx0, grp)  { const d = this.getDriver(); if (d && d.cmdAutomixGroup) this._execCmd(d.cmdAutomixGroup(chIdx0, grp)); },
  setAutomixWeight(chIdx0, w)   { const d = this.getDriver(); if (d && d.cmdAutomixWeight) this._execCmd(d.cmdAutomixWeight(chIdx0, w), { throttleKey: `amixw:${chIdx0}` }); },

  /** Kanal veya çıkış (ch/bus/fx/main) parametresini UI path'ine göre miksere iletir */
  syncControlPath(chIdx0, path, val, kind = 'ch') {
    switch (path) {
      case 'gain':        return kind === 'ch' ? this.setPreampGain(chIdx0, val) : undefined;
      case 'trim':        return kind === 'ch' ? this.setUsbTrim(chIdx0, val) : undefined;
      case 'v48':         return kind === 'ch' ? this.setPhantom(chIdx0, !!val) : undefined;
      case 'pad':         return kind === 'ch' ? this.setPad(chIdx0, !!val) : undefined;
      case 'dirOut':      return kind === 'ch' ? this.setDirectOut(chIdx0, val) : undefined;
      case 'dirOutSrc':   return kind === 'ch' ? this.setDirectOutTap(chIdx0, val) : undefined;
      case 'dlyOn':       return this.setDelay(kind, chIdx0, !!val, undefined);
      case 'dlyMs':       return this.setDelay(kind, chIdx0, undefined, val);
      case 'phase':       return kind === 'ch' ? this.setPhase(chIdx0, !!val) : undefined;
      case 'lc':          return kind === 'ch' ? this.setHpfOn(chIdx0, !!val) : undefined;
      case 'lcFreq':      return kind === 'ch' ? this.setHpfFreq(chIdx0, val) : undefined;
      case 'pan':         return this.setStripPan(kind, chIdx0, val);
      case 'src':         return kind === 'ch' ? this.setInputSource(chIdx0, val === 'USB B') : undefined;
      case 'link':        return kind === 'ch' ? this.setChannelLink(chIdx0, !!val) : (kind === 'bus' ? this.setBusLink(Math.floor(chIdx0 / 2), !!val) : undefined);
      case 'insOn':       return this.setChannelInsert(chIdx0, !!val, undefined, kind);
      case 'amix':        return kind === 'ch' ? this.setAutomixGroup(chIdx0, val) : undefined;
      case 'eq.on':       return this.setEqOn(chIdx0, !!val, kind);
      case 'gate.on':     return kind === 'ch' ? this.setGate(chIdx0, { on: !!val }, true) : undefined;
      case 'gate.mode':   return kind === 'ch' ? this.setGate(chIdx0, { mode: val }, true) : undefined;
      case 'gate.thr':    return kind === 'ch' ? this.setGate(chIdx0, { thr: val }) : undefined;
      case 'gate.range':  return kind === 'ch' ? this.setGate(chIdx0, { range: val }) : undefined;
      case 'gate.att':    return kind === 'ch' ? this.setGate(chIdx0, { att: val }) : undefined;
      case 'gate.hold':   return kind === 'ch' ? this.setGate(chIdx0, { hold: val }) : undefined;
      case 'gate.rel':    return kind === 'ch' ? this.setGate(chIdx0, { rel: val }) : undefined;
      case 'gate.keyOn':  return kind === 'ch' ? this.setGate(chIdx0, { keyOn: !!val }, true) : undefined;
      case 'gate.fltType':return kind === 'ch' ? this.setGate(chIdx0, { fltType: val }, true) : undefined;
      case 'gate.keyFreq':return kind === 'ch' ? this.setGate(chIdx0, { keyFreq: val }) : undefined;
      case 'gate.keySrc': return kind === 'ch' ? this.setGate(chIdx0, { keySrc: val }, true) : undefined;
      case 'comp.on':     return this.setComp(chIdx0, { on: !!val }, true, kind);
      case 'comp.thr':    return this.setComp(chIdx0, { thr: val }, false, kind);
      case 'comp.ratio':  return this.setComp(chIdx0, { ratio: val }, false, kind);
      case 'comp.makeup': return this.setComp(chIdx0, { makeup: val }, false, kind);
      case 'comp.att':    return this.setComp(chIdx0, { att: val }, false, kind);
      case 'comp.hold':   return this.setComp(chIdx0, { hold: val }, false, kind);
      case 'comp.rel':    return this.setComp(chIdx0, { rel: val }, false, kind);
      case 'comp.mix':    return this.setComp(chIdx0, { mix: val }, false, kind);
      case 'comp.knee':   return this.setComp(chIdx0, { knee: val }, true, kind);
      case 'comp.quType': return this.setComp(chIdx0, { quType: val }, true, kind);
      case 'comp.mode':   return this.setComp(chIdx0, { mode: val }, true, kind);
      case 'comp.det':    return this.setComp(chIdx0, { det: val }, true, kind);
      case 'comp.env':    return this.setComp(chIdx0, { env: val }, true, kind);
      case 'comp.scOn':   return this.setComp(chIdx0, { scOn: !!val }, true, kind);
      case 'comp.scType': return this.setComp(chIdx0, { scType: val }, true, kind);
      case 'comp.scFreq': return this.setComp(chIdx0, { scFreq: val }, false, kind);
      case 'comp.key':    return this.setComp(chIdx0, { key: val }, true, kind);
      case 'ducker.on':      return this.setDucker(chIdx0, { on: !!val }, true, kind);
      case 'ducker.gang':    return this.setDucker(chIdx0, { gang: !!val }, true, kind);
      case 'ducker.trigger': return this.setDucker(chIdx0, { trigger: val }, true, kind);
      case 'ducker.thr':     return this.setDucker(chIdx0, { thr: val }, false, kind);
      case 'ducker.depth':   return this.setDucker(chIdx0, { depth: val }, false, kind);
      case 'ducker.att':     return this.setDucker(chIdx0, { att: val }, true, kind);
      case 'ducker.hold':    return this.setDucker(chIdx0, { hold: val }, true, kind);
      case 'ducker.rel':     return this.setDucker(chIdx0, { rel: val }, true, kind);
    }
  },
  setDucker(chIdx0, params, immediate = false, kind = 'ch') {
    const drv = this.getDriver();
    if (!drv || typeof drv.cmdDucker !== 'function') return;
    const cmds = drv.cmdDucker(kind, chIdx0, params);
    if (!Array.isArray(cmds) || !cmds.length) return;
    for (let i = 0; i < cmds.length; i++) {
      this._execCmd(cmds[i], immediate ? {} : { throttleKey: `dk:${cmds[i].address}` });
    }
  },

  /** Bir kanalın tüm işleme ayarlarını (Copy/Paste, Preset veya Reset CH sonrası) XR18'e toplu gönderir */
  pushFullChannel(chIdx0, c, blocks) {
    if (!c) return;
    const all = !blocks;
    if (all || blocks.pre) {
      this.setPreampGain(chIdx0, c.gain);
      this.setHpfOn(chIdx0, c.lc);
      this.setHpfFreq(chIdx0, c.lcFreq);
      this.setPhase(chIdx0, c.phase);
    }
    if (all || blocks.pan) this.setPan(chIdx0, c.pan);
    if (all || blocks.peq) {
      this.setEqOn(chIdx0, c.eq.on);
      c.eq.bands.forEach((b, k) => this.setEqBand(chIdx0, k, { shape: b.shape || 'bell', f: b.f, g: b.g, q: b.q }, true));
    }
    if (all || blocks.gate) this.setGate(chIdx0, c.gate, true);
    if (all || blocks.comp) this.setComp(chIdx0, c.comp, true);
    if (blocks && blocks.sends && c.sends) {
      c.sends.bus.forEach((s, k) => {
        this.setSendLevel(chIdx0, k + 1, s.db);
        this.setSendOn(chIdx0, k + 1, s.on);
        if (s.tap) this.setSendTap(chIdx0, k + 1, s.tap);
      });
      const fxBase = this.driverId === 'x32' ? 101 : (this.driverId === 'qu24' ? 12 : 7);
      c.sends.fx.forEach((s, k) => {
        this.setSendLevel(chIdx0, fxBase + k, s.db);
        this.setSendOn(chIdx0, fxBase + k, s.on);
        if (s.tap) this.setSendTap(chIdx0, fxBase + k, s.tap);
      });
      if (Array.isArray(c.sends.busPan)) {
        c.sends.busPan.forEach((p, idx) => this.setSendPan(chIdx0, idx * 2 + 1, p));
      }
    }
  },

  /* ---------------- Phase 3: FX Rack, Routing, Snapshots, Oscillator, System ---------------- */
  setFxType(slotIdx0, typeId)       { const d = this.getDriver(); if (d && d.cmdFxType) this._execCmd(d.cmdFxType(slotIdx0, typeId)); },
  setFxInsertMode(slotIdx0, isIns)  { const d = this.getDriver(); if (d && d.cmdFxInsertMode) this._execCmd(d.cmdFxInsertMode(slotIdx0, !!isIns)); },
  setFxSourceLR(slotIdx0, sL, sR)   { const d = this.getDriver(); if (d && d.cmdFxSourceLR) this._execCmd(d.cmdFxSourceLR(slotIdx0, sL, sR)); },
  setX32RoutingBlock(sec, blk, val) { const d = this.getDriver(); if (d && d.cmdRoutingBlock) this._execCmd(d.cmdRoutingBlock(sec, blk, val)); },
  setX32ChSource(chIdx0, srcId)     { const d = this.getDriver(); if (d && d.cmdChSource) this._execCmd(d.cmdChSource(chIdx0, srcId)); },
  setX32P16Out(p16Num, src, tap)    { const d = this.getDriver(); if (d && d.cmdP16Out) this._execCmd(d.cmdP16Out(p16Num, src, tap)); },
  setX32ClockSource(srcIdx)         { const d = this.getDriver(); if (d && d.cmdClockSource) this._execCmd(d.cmdClockSource(srcIdx)); },
  setQuDriveTransport(action, mode) { const d = this.getDriver(); if (d && d.cmdQuDrive) this._execCmd(d.cmdQuDrive(action, mode)); },
  setQuChInputSource(chIdx0, src)   { const d = this.getDriver(); if (d && d.cmdChInputSource) this._execCmd(d.cmdChInputSource(chIdx0, src)); },
  setQuGlobalUsbSource(mode)        { const d = this.getDriver(); if (d && d.cmdQuGlobalUsbSource) this._execCmd(d.cmdQuGlobalUsbSource(mode)); },
  setQuDsnakeIn(chIdx0, socket1)    { const d = this.getDriver(); if (d && d.cmdQuDsnakeInPatch) this._execCmd(d.cmdQuDsnakeInPatch(chIdx0, socket1)); },
  setQuDsnakeOut(outIdx0, optName)  { const d = this.getDriver(); if (d && d.cmdQuDsnakeOutPatch) this._execCmd(d.cmdQuDsnakeOutPatch(outIdx0, optName)); },
  setQuMidiChannel(ch0)             { const d = this.getDriver(); if (d && d.setMidiChannel) d.setMidiChannel(ch0); },
  setQuOutGeqOn(kind, idx0, on)     { const d = this.getDriver(); if (d && d.cmdOutGeqOn) this._execCmd(d.cmdOutGeqOn(kind, idx0, !!on)); },
  setQuOutGeqBand(kind, idx0, b, db){ const d = this.getDriver(); if (d && d.cmdOutGeqBand) this._execCmd(d.cmdOutGeqBand(kind, idx0, b, db), { throttleKey: `qugeq:${kind}:${idx0}:${b}` }); },
  setFxParam(slotIdx0, parIdx, norm){ const d = this.getDriver(); if (d && d.cmdFxParam) this._execCmd(d.cmdFxParam(slotIdx0, parIdx, norm), { throttleKey: `fxp:${slotIdx0}:${parIdx}` }); },
  setAllChannelsInputSource(isUsb)  {
    const total = (NG.S && Array.isArray(NG.S.ch)) ? NG.S.ch.length : 17;
    const d = this.getDriver();
    for (let i = 0; i < total; i++) {
      if (d && d.id === 'qu24' && typeof d.cmdChInputSource === 'function') {
        this._execCmd(d.cmdChInputSource(i, isUsb ? 'usb' : 'local'));
      } else {
        this.setInputSource(i, isUsb);
      }
    }
  },
  setUsbSendTap(usbCh1To18, tapIdx) { const d = this.getDriver(); if (d && d.cmdUsbSendTap) this._execCmd(d.cmdUsbSendTap(usbCh1To18, tapIdx)); },
  setAuxOutTap(aux1To6, tapName)    { const d = this.getDriver(); if (d && d.cmdAuxOutTap) this._execCmd(d.cmdAuxOutTap(aux1To6, tapName)); },
  setOscillator(params)             { const d = this.getDriver(); if (d && d.cmdOscillator) this._execCmd(d.cmdOscillator(params)); },
  setAfsLrEq(on, filters, kind = 'main', idx0 = 0) { const d = this.getDriver(); if (d && d.cmdLrEq) this._execCmd(d.cmdLrEq(on, filters, kind, idx0)); },
  loadHardwareSnapshot(slot1To64)   { const d = this.getDriver(); if (d && d.cmdSnapshotLoad) this._execCmd(d.cmdSnapshotLoad(slot1To64)); },
  saveHardwareSnapshot(slot, name)  { const d = this.getDriver(); if (d && d.cmdSnapshotSave) this._execCmd(d.cmdSnapshotSave(slot, name)); },
  queryActiveScene() {
    if (!this.connected) return;
    const d = this.getDriver();
    if (!d) return;
    if (d.id === 'qu24' && this._tcp && this._tcp.isAuxConnected && this._tcp.isAuxConnected()) {
      this._tcp.sendAux(new Uint8Array([0x7F, 0x04, 0x02, 0x00, 0x06, 0x00]));
      return;
    }
    if (this.mode !== 'udp') return;
    if (d.id === 'x32') this._sendRaw('/-show/prepos/current', []);
    else this._sendRaw('/-snap/index', []);
  },
  sendExternalOsc(host, port, address, args = []) {
    const h = String(host || '').trim();
    const p = parseInt(port, 10) || 0;
    if (!h || p < 1 || p > 65535 || !address) return { ok: false, reason: 'Geçersiz hedef' };
    this._logTraffic('TX', `[EXT ${h}:${p}] ${address}`, args);
    if (this.mode === 'udp' && this._udp && typeof this._udp.send === 'function') {
      const pkt = NG.oscBuild(address, args);
      this._udp.send(h, p, pkt);
      return { ok: true };
    }
    return { ok: false, reason: 'DEMO/Tarayıcı UDP yok' };
  },
  sendMixerMidiRaw(bytes) {
    if (!Array.isArray(bytes) || !bytes.length) return { ok: false, reason: 'Boş MIDI' };
    const d = this.getDriver();
    if (d && d.id === 'qu24' && this._tcp && this._tcp.isConnected && this._tcp.isConnected()) {
      this._tcp.send(new Uint8Array(bytes));
      this._logTraffic('TX', '/qu24/midi-bridge', [bytes.map(b => b.toString(16).padStart(2, '0')).join(' ')]);
      return { ok: true, via: 'qu24-tcp' };
    }
    return { ok: false, reason: 'Mikser ham MIDI çıkışı aktif değil' };
  },
  async queryHardwareSnapshots() {
    if (!this.connected) return;
    const d = this.getDriver();
    if (d && d.id === 'qu24' && this._tcp && this._tcp.isAuxConnected && this._tcp.isAuxConnected()) {
      // Qu-24 100 Sahne listesini Native 51326 üzerinden anında yeniden çek (7f0402000600)
      this._tcp.sendAux(new Uint8Array([0x7F, 0x04, 0x02, 0x00, 0x06, 0x00]));
      return;
    }
    if (this.mode !== 'udp' || !d || !d.cmdSnapshotNameQueries) return;
    const list = d.cmdSnapshotNameQueries();
    for (let i = 0; i < list.length; i++) {
      this._sendRaw(list[i], []);
      if (i % 12 === 11) await new Promise(r => setTimeout(r, 10));
    }
  },
  /**
   * Tabletteki tüm Show durumunu (kanallar, EQ, Gate, Comp, Sends, Bus/LR, FX, MG)
   * XR18 UDP tamponunu boğmadan kontrollü aralıklarla miksere gönderir.
   * Güvenlik: Varsayılan olarak +48V Phantom göndermez (ribbon/DI koruması).
   */
  cancelPush() {
    this._pushGen++;
    if (this.pushState.active) {
      this.pushState = { active: false, done: this.pushState.done, total: this.pushState.total, cancelled: true };
      this._emitStatus();
    }
  },

  async pushShowToMixer(opts = {}) {
    if (NG.Access && !NG.Access.isAdmin()) {
      this._emit('blocked', { address: '/show/push', reason: 'Yalnızca Admin tam Show gönderebilir' });
      return { ok: false, error: 'Admin gerekli' };
    }
    const drv = this.getDriver();
    const S = NG.S, G = NG.G;
    if (!drv || !S || !G) return { ok: false, error: 'Sürücü veya durum hazır değil' };

    // Mikser uyumluluk koruması: farklı mikserin Show verisini yanlış donanıma basmayı engelle
    const activeFam = this.driverId === 'demo' ? 'xr18' : String(this.driverId || 'xr18').toLowerCase();
    if (S.showDriverId && S.showDriverId !== activeFam) {
      const err = `⛔ Mikser uyumsuzluğu! Yüklü Show (${S.showDriverId.toUpperCase()}) aktif mikser (${activeFam.toUpperCase()}) ile eşleşmiyor.`;
      if (typeof NG.showToast === 'function') NG.showToast(err);
      return { ok: false, error: err };
    }
    if (this.mode === 'udp' && this.mixerInfo && this.mixerInfo.model) {
      const hw = String(this.mixerInfo.model).toUpperCase();
      const isXr = /XR18|MR18|XR16|XR12|MR12/.test(hw);
      const isX32 = /X32|M32/.test(hw);
      if ((activeFam === 'xr18' && !isXr) || (activeFam === 'x32' && !isX32)) {
        const err = `⛔ Bağlı donanım (${hw}) aktif sürücü (${activeFam.toUpperCase()}) ile uyuşmuyor!`;
        if (typeof NG.showToast === 'function') NG.showToast(err);
        return { ok: false, error: err };
      }
    }

    const queue = [];
    const addCmd = (cmd) => {
      if (!cmd) return;
      if (Array.isArray(cmd)) {
        for (let i = 0; i < cmd.length; i++) if (cmd[i] && cmd[i].address) queue.push(cmd[i]);
      } else if (cmd.address) {
        queue.push(cmd);
      }
    };

    // 1) Giriş Kanalları (Mono CH + AUX/ST)
    const monoN = NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16;
    const chArr = Array.isArray(S.ch) ? S.ch : [];
    for (let i = 0; i < chArr.length; i++) {
      const c = chArr[i];
      if (!c) continue;
      const isAux = i >= monoN;
      addCmd(drv.cmdChannelName && drv.cmdChannelName('ch', i, c.name || ''));
      if (c.color) addCmd(drv.cmdChannelColor && drv.cmdChannelColor('ch', i, c.color));
      addCmd(drv.cmdFader && drv.cmdFader('ch', i, c.db));
      addCmd(drv.cmdMute && drv.cmdMute('ch', i, !!c.mute));
      addCmd(drv.cmdPan && drv.cmdPan('ch', i, c.pan || 0));
      if (drv.cmdMainAssign) addCmd(drv.cmdMainAssign('ch', i, c.lrAssign !== false));
      if (drv.cmdInputSource) addCmd(drv.cmdInputSource(i, c.src === 'USB B'));

      if (!isAux) {
        addCmd(drv.cmdPreampGain && drv.cmdPreampGain(i, c.gain || 0));
        if (opts.includePhantom && drv.cmdPhantom) addCmd(drv.cmdPhantom(i, !!c.v48));
        addCmd(drv.cmdPhase && drv.cmdPhase(i, !!c.phase));
        addCmd(drv.cmdHpfOn && drv.cmdHpfOn(i, !!c.lc));
        addCmd(drv.cmdHpfFreq && drv.cmdHpfFreq(i, c.lcFreq || 100));
        if (drv.cmdAutomixGroup) addCmd(drv.cmdAutomixGroup(i, c.amix || ''));
        if (drv.cmdAutomixWeight && typeof c.amixW === 'number') addCmd(drv.cmdAutomixWeight(i, c.amixW));
        if (drv.cmdChMuteGroupMask && Array.isArray(c.mg)) addCmd(drv.cmdChMuteGroupMask(i, c.mg));
        if (c.gate) addCmd(drv.cmdGate && drv.cmdGate(i, c.gate));
        if (c.comp) addCmd(drv.cmdComp && drv.cmdComp('ch', i, c.comp));
      } else if (drv.cmdUsbTrim && typeof c.trim === 'number') {
        addCmd(drv.cmdUsbTrim(i, c.trim));
      }

      if (c.eq) {
        addCmd(drv.cmdEqOn && drv.cmdEqOn('ch', i, !!c.eq.on));
        if (Array.isArray(c.eq.bands)) {
          c.eq.bands.forEach((b, k) => addCmd(drv.cmdEqBand && drv.cmdEqBand('ch', i, k, { shape: b.shape || 'bell', f: b.f, g: b.g, q: b.q })));
        }
      }

      if (c.sends) {
        if (Array.isArray(c.sends.bus)) {
          c.sends.bus.forEach((s, k) => {
            addCmd(drv.cmdSendLevel && drv.cmdSendLevel('ch', i, k + 1, s.db));
            addCmd(drv.cmdSendOn && drv.cmdSendOn('ch', i, k + 1, s.on !== false));
            if (s.tap) addCmd(drv.cmdSendTap && drv.cmdSendTap('ch', i, k + 1, s.tap));
          });
        }
        if (Array.isArray(c.sends.fx)) {
          const fxBase = this.driverId === 'x32' ? 101 : (this.driverId === 'qu24' ? 12 : 7);
          c.sends.fx.forEach((s, k) => {
            addCmd(drv.cmdSendLevel && drv.cmdSendLevel('ch', i, fxBase + k, s.db));
            addCmd(drv.cmdSendOn && drv.cmdSendOn('ch', i, fxBase + k, s.on !== false));
            if (s.tap) addCmd(drv.cmdSendTap && drv.cmdSendTap('ch', i, fxBase + k, s.tap));
          });
        }
      }
    }

    // 2) Bus 1–6 (Fader, Mute, Pan, 6-Band PEQ, Comp, Stereo Link)
    if (Array.isArray(S.buses)) {
      S.buses.forEach((b, bi) => {
        if (!b) return;
        addCmd(drv.cmdFader && drv.cmdFader('bus', bi, G.busDb ? G.busDb[bi] : 0));
        addCmd(drv.cmdMute && drv.cmdMute('bus', bi, !!(G.busMute && G.busMute[bi])));
        addCmd(drv.cmdPan && drv.cmdPan('bus', bi, b.pan || 0));
        if (b.eq) {
          addCmd(drv.cmdEqOn && drv.cmdEqOn('bus', bi, !!b.eq.on));
          if (Array.isArray(b.eq.bands)) {
            b.eq.bands.forEach((bd, k) => addCmd(drv.cmdEqBand && drv.cmdEqBand('bus', bi, k, { shape: bd.shape || 'bell', f: bd.f, g: bd.g, q: bd.q })));
          }
        }
        if (b.comp) addCmd(drv.cmdComp && drv.cmdComp('bus', bi, b.comp));
      });
    }
    if (Array.isArray(G.busLink) && drv.cmdBusLink) {
      G.busLink.forEach((lnk, pi) => addCmd(drv.cmdBusLink(pi, !!lnk)));
    }

    // 3) Main LR (Fader, Mute, Pan, 6-Band PEQ, Comp)
    addCmd(drv.cmdFader && drv.cmdFader('main', 0, G.mdb || 0));
    addCmd(drv.cmdMute && drv.cmdMute('main', 0, !!G.mmute));
    if (S.mainLr) {
      addCmd(drv.cmdPan && drv.cmdPan('main', 0, S.mainLr.pan || 0));
      if (S.mainLr.eq) {
        addCmd(drv.cmdEqOn && drv.cmdEqOn('main', 0, !!S.mainLr.eq.on));
        if (Array.isArray(S.mainLr.eq.bands)) {
          S.mainLr.eq.bands.forEach((bd, k) => addCmd(drv.cmdEqBand && drv.cmdEqBand('main', 0, k, { shape: bd.shape || 'bell', f: bd.f, g: bd.g, q: bd.q })));
        }
      }
      if (S.mainLr.comp) addCmd(drv.cmdComp && drv.cmdComp('main', 0, S.mainLr.comp));
    }

    // 4) FX Rack (Tipler, Insert modu) + FX Return / FX Send seviyeleri + Mute Groups
    if (Array.isArray(S.fxRack)) {
      S.fxRack.forEach((slot, fi) => {
        if (!slot) return;
        if (typeof slot.xrTypeId === 'number' && drv.cmdFxType) addCmd(drv.cmdFxType(fi, slot.xrTypeId));
        if (drv.cmdFxInsertMode) addCmd(drv.cmdFxInsertMode(fi, slot.mode === 'INSERT'));
      });
    }
    for (let fi = 0; fi < 4; fi++) {
      if (G.fxDb) addCmd(drv.cmdFader && drv.cmdFader('fx', fi, G.fxDb[fi]));
      if (G.fxMute) addCmd(drv.cmdMute && drv.cmdMute('fx', fi, !!G.fxMute[fi]));
      if (G.fxSendDb) addCmd(drv.cmdFader && drv.cmdFader('fxsend', fi, G.fxSendDb[fi]));
      if (G.fxSendMute) addCmd(drv.cmdMute && drv.cmdMute('fxsend', fi, !!G.fxSendMute[fi]));
      const fr = S.fxRets && S.fxRets[fi];
      if (fr && fr.eq) {
        addCmd(drv.cmdEqOn && drv.cmdEqOn('fx', fi, !!fr.eq.on));
        if (Array.isArray(fr.eq.bands)) {
          fr.eq.bands.forEach((bd, k) => addCmd(drv.cmdEqBand && drv.cmdEqBand('fx', fi, k, { shape: bd.shape || 'bell', f: bd.f, g: bd.g, q: bd.q })));
        }
      }
    }
    if (Array.isArray(G.mgMute) && drv.cmdMuteGroup) {
      G.mgMute.forEach((m, mi) => addCmd(drv.cmdMuteGroup(mi, !!m)));
    }
    if (S.automix && drv.cmdAutomixEnable) {
      if (activeFam === 'qu24') {
        addCmd(drv.cmdAutomixEnable(!!S.automix.xOn));
      } else {
        addCmd(drv.cmdAutomixEnable('X', !!S.automix.xOn));
        addCmd(drv.cmdAutomixEnable('Y', !!S.automix.yOn));
      }
    }

    // Kontrollü aralıklarla (paket boğmadan) gönderim
    const myGen = ++this._pushGen;
    const total = queue.length;
    this.pushState = { active: true, done: 0, total, cancelled: false };
    this._emitStatus();

    const BURST = 8;
    const DELAY_MS = this.mode === 'udp' ? 14 : 6;
    for (let i = 0; i < total; i++) {
      if (myGen !== this._pushGen) {
        return { ok: false, cancelled: true, done: i, total };
      }
      const item = queue[i];
      this._localTouchTs[item.address] = performance.now();
      this._sendRaw(item.address, item.args || [], item.rawBytes || null, item.native51326 ? { native51326: true } : null);
      this.pushState.done = i + 1;
      if ((i + 1) % BURST === 0 || i === total - 1) {
        this._emitStatus();
        if (i < total - 1) await new Promise(r => setTimeout(r, DELAY_MS));
      }
    }

    if (myGen === this._pushGen) {
      this.pushState = { active: false, done: total, total, cancelled: false };
      this._emitStatus();
    }
    return { ok: true, done: total, total, demo: this.mode === 'demo' };
  },

  setRtaSource(kind, idx0)          { const d = this.getDriver(); if (d && d.cmdRtaSource) this._execCmd(d.cmdRtaSource(kind, idx0)); },
  setRtaSourceIdx(srcIdx)           { const d = this.getDriver(); if (d && d.cmdRtaSourceIdx) this._execCmd(d.cmdRtaSourceIdx(srcIdx)); },
  setRtaPos(isPost)                 { const d = this.getDriver(); if (d && d.cmdRtaPos) this._execCmd(d.cmdRtaPos(!!isPost)); },
  setEqMode(kind, idx0, mode)       { const d = this.getDriver(); if (d && d.cmdEqMode) this._execCmd(d.cmdEqMode(kind, idx0, mode)); },
  setBusGeqBand(kind, idx0, bIdx, db) { const d = this.getDriver(); if (d && d.cmdBusGeqBand) this._execCmd(d.cmdBusGeqBand(kind, idx0, bIdx, db)); },
  setSolo(params)                   { const d = this.getDriver(); if (d && d.cmdSolo) this._execCmd(d.cmdSolo(params)); },
  setChUsbRtnSrc(chIdx0, usbIdx0)   { const d = this.getDriver(); if (d && d.cmdChUsbRtnSrc) this._execCmd(d.cmdChUsbRtnSrc(chIdx0, usbIdx0)); },
  setPhonesSrc(sideIdx0, srcIdx)    { const d = this.getDriver(); if (d && d.cmdPhonesSrc) this._execCmd(d.cmdPhonesSrc(sideIdx0, srcIdx)); },
  setUsbSendSrc(usb1To18, srcIdx)   { const d = this.getDriver(); if (d && d.cmdUsbSendSrc) this._execCmd(d.cmdUsbSendSrc(usb1To18, srcIdx)); },
  setAuxOutSrc(aux1To6, srcIdx)     { const d = this.getDriver(); if (d && d.cmdAuxOutSrc) this._execCmd(d.cmdAuxOutSrc(aux1To6, srcIdx)); },
  setMainOutSrc(out1To2, srcIdx)    { const d = this.getDriver(); if (d && d.cmdMainOutSrc) this._execCmd(d.cmdMainOutSrc(out1To2, srcIdx)); },
  setP16Out(p16_1To16, src, pos)    { const d = this.getDriver(); if (d && d.cmdP16Out) this._execCmd(d.cmdP16Out(p16_1To16, src, pos)); },
  setSampleRate(srStr)              { const d = this.getDriver(); if (d && d.cmdSampleRate) this._execCmd(d.cmdSampleRate(srStr)); },
  applyAccessPoint(cfg)             { const d = this.getDriver(); if (d && d.cmdAccessPoint) this._execCmd(d.cmdAccessPoint(cfg)); },
  applyWlanClient(cfg)              { const d = this.getDriver(); if (d && d.cmdWlanClient) this._execCmd(d.cmdWlanClient(cfg)); }
};

// Tek ve çakışmasız NG.sendOsc kısayolu
NG.sendOsc = function(address, ...args) {
  return NG.MixerBridge.send(address, args);
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => NG.MixerBridge.init());
} else {
  NG.MixerBridge.init();
}
})();
