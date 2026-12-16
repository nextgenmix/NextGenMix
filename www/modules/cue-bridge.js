/* =========================================================
   NEXTGEN MIX · modules/cue-bridge.js
   NG Cue & Dış Uygulama Tetikleme Köprüsü:
   - Mod 1: Local NG Cue (BroadcastChannel + localStorage + localhost WS)
   - Mod 2: Yerel Ağ (Wi-Fi / LAN) — UDP OSC / WebSocket + Hazır Profiller
            (NG Cue, FreeShow, QLab, ProPresenter, Özel OSC)
   - Mod 3: USB-MIDI Köprüsü (Web MIDI API + Mikser USB-MIDI Out: PC / Note)
   - Mod 4: Otomatik Yedek (Auto: Wi-Fi -> USB-MIDI Failover)
   - Çift Yönlü Mikser Sahne Senkronizasyonu (XR18 / X32 / Qu-24)
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};

const STORAGE_KEY = 'ngmix_cue_bridge_v1';
const LOCAL_CHANNEL = 'ngcue_bridge_v1';
const LOCAL_LS_KEY = 'ngcue_bridge_msg_v1';
const ECHO_GUARD_MS = 1400;

const MODES = [
  { id: 'local', lbl: 'Mod 1 · Local NG Cue',  short: 'LOCAL',    desc: 'Aynı cihazdaki NG Cue uygulamasını yerel kanal ile tetikler' },
  { id: 'lan',   lbl: 'Mod 2 · Wi-Fi / LAN',   short: 'WI-FI/LAN', desc: 'Aynı ağdaki PC/Mac uygulamasına UDP OSC veya WebSocket gönderir' },
  { id: 'midi',  lbl: 'Mod 3 · USB-MIDI',      short: 'USB-MIDI', desc: 'İzole Wi-Fi durumunda USB-MIDI / mikser MIDI üzerinden PC tetikler' },
  { id: 'auto',  lbl: 'Mod 4 · Oto Yedek',     short: 'AUTO',     desc: 'Önce Wi-Fi/LAN dener, başarısız olursa USB-MIDI yedek yoluna geçer' }
];

const PROFILES = {
  ngcue: {
    id: 'ngcue', name: 'NG Cue', defaultPort: 10030, defaultTransport: 'osc',
    hint: 'UDP OSC :10030 veya WebSocket (/ngcue/go, /ngcue/cue/N)'
  },
  freeshow: {
    id: 'freeshow', name: 'FreeShow', defaultPort: 5505, defaultTransport: 'ws',
    hint: 'WebSocket / OSC :5505 (/show/next, /show/cue/N, /out/clear)'
  },
  qlab: {
    id: 'qlab', name: 'QLab', defaultPort: 53000, defaultTransport: 'osc',
    hint: 'UDP OSC :53000 (/go, /cue/N/start, /panic)'
  },
  propresenter: {
    id: 'propresenter', name: 'ProPresenter', defaultPort: 50000, defaultTransport: 'osc',
    hint: 'OSC / Ağ :50000 (/presentation/slide/N/trigger, /clear/all)'
  },
  custom: {
    id: 'custom', name: 'Özel OSC', defaultPort: 9000, defaultTransport: 'osc',
    hint: 'Özel OSC adresi ({n} yerine Cue No yazılır, örn: /cue/{n})'
  }
};

const ACTIONS = [
  { id: 'cue',       lbl: 'Cue #N',    short: 'CUE',   midiNote: null },
  { id: 'go',        lbl: 'GO',        short: 'GO',    midiNote: 60 },
  { id: 'next',      lbl: 'Sonraki',   short: 'NEXT',  midiNote: 62 },
  { id: 'prev',      lbl: 'Önceki',    short: 'PREV',  midiNote: 59 },
  { id: 'pause',     lbl: 'Duraklat',  short: 'PAUSE', midiNote: 61 },
  { id: 'blackout',  lbl: 'Blackout',  short: 'BLK',   midiNote: 63 },
  { id: 'fadeaudio', lbl: 'Ses Fade',  short: 'FADE',  midiNote: 65 },
  { id: 'stop',      lbl: 'Stop/Panic',short: 'STOP',  midiNote: 64 },
  { id: 'pdf-next',  lbl: 'PDF +1',    short: 'PDF+',  midiNote: 66 },
  { id: 'pdf-prev',  lbl: 'PDF -1',    short: 'PDF-',  midiNote: 67 },
  { id: 'custom',    lbl: 'Özel OSC',  short: 'OSC',   midiNote: null }
];

const DEFAULT_CFG = {
  mode: 'local',          // 'local' | 'lan' | 'midi' | 'auto'
  profile: 'ngcue',       // 'ngcue' | 'freeshow' | 'qlab' | 'propresenter' | 'custom'
  lanTransport: 'osc',    // 'osc' | 'ws' | 'both'
  host: '192.168.1.100',
  port: 10030,
  wsPort: 10031,
  customTemplate: '/custom/cue/{n}',
  midiChannel: 1,         // 1..16
  midiMsgType: 'pc',      // 'pc' | 'note' | 'both'
  midiOutputId: '',       // '' = ilk mevcut cihaz / tümü
  midiUseMixer: true,     // Mikser USB-MIDI köprüsünü de (Qu-24 TCP / HW Snap) kullan
  bidirSync: true         // Çift yönlü mikser sahne senkronizasyonu
};

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function loadCfg() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return Object.assign({}, DEFAULT_CFG, JSON.parse(raw));
  } catch (_) {}
  return Object.assign({}, DEFAULT_CFG);
}

function saveCfg(cfg) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg)); } catch (_) {}
}

const CueBridge = {
  MODES,
  PROFILES,
  ACTIONS,
  cfg: loadCfg(),

  _bc: null,
  _ws: null,
  _wsConnected: false,
  _wsUrl: '',
  _wsReconnTimer: null,
  _midiAccess: null,
  _midiOutputs: [],
  _log: [],
  _lastRoute: 'HAZIR',
  _lastSyncInfo: null,
  _lastLocalHwSnapTs: 0,
  _lastLocalHwSnapSlot: 0,
  _bridgeBound: false,

  init() {
    this._ensureBroadcast();
    this._bindMixerEvents();
    if (this.cfg.mode === 'lan' || this.cfg.mode === 'auto') {
      if (this.cfg.lanTransport === 'ws' || this.cfg.lanTransport === 'both') {
        this.connectWs();
      }
    }
    if (this.cfg.mode === 'midi' || this.cfg.mode === 'auto') {
      this.scanMidiOutputs(true);
    }
  },

  setConfig(patch) {
    const prevMode = this.cfg.mode;
    const prevHost = this.cfg.host;
    const prevPort = this.cfg.port;
    const prevWsPort = this.cfg.wsPort;
    const prevTr = this.cfg.lanTransport;
    Object.assign(this.cfg, patch || {});
    this.cfg.port = clamp(parseInt(this.cfg.port, 10) || 10030, 1, 65535);
    this.cfg.wsPort = clamp(parseInt(this.cfg.wsPort, 10) || 10031, 1, 65535);
    this.cfg.midiChannel = clamp(parseInt(this.cfg.midiChannel, 10) || 1, 1, 16);
    saveCfg(this.cfg);

    const needWs = (this.cfg.mode === 'lan' || this.cfg.mode === 'auto') &&
                   (this.cfg.lanTransport === 'ws' || this.cfg.lanTransport === 'both');
    if (needWs) {
      if (!this._ws || prevHost !== this.cfg.host || prevPort !== this.cfg.port || prevWsPort !== this.cfg.wsPort || prevMode !== this.cfg.mode || prevTr !== this.cfg.lanTransport) {
        this.connectWs();
      }
    } else {
      this.disconnectWs();
    }
    if ((this.cfg.mode === 'midi' || this.cfg.mode === 'auto') && !this._midiAccess) {
      this.scanMidiOutputs(true);
    }
  },

  applyProfile(profileId) {
    const p = PROFILES[profileId] || PROFILES.ngcue;
    this.setConfig({
      profile: p.id,
      port: p.defaultPort,
      lanTransport: p.defaultTransport
    });
  },

  /* ---------------- 1) LOCAL BROADCASTCHANNEL ---------------- */
  _ensureBroadcast() {
    if (this._bc || typeof BroadcastChannel === 'undefined') return;
    try {
      this._bc = new BroadcastChannel(LOCAL_CHANNEL);
    } catch (_) {
      this._bc = null;
    }
  },

  _sendLocal(pkt) {
    this._ensureBroadcast();
    const msg = {
      type: 'ngcue-trigger',
      source: 'ngmix',
      ts: Date.now(),
      address: pkt.address,
      args: pkt.args || [],
      cmd: pkt.cmd,
      cue: pkt.cueNum
    };
    let sent = false;
    if (this._bc) {
      try {
        this._bc.postMessage(msg);
        sent = true;
      } catch (_) {}
    }
    try {
      localStorage.setItem(LOCAL_LS_KEY, JSON.stringify(msg));
      sent = true;
    } catch (_) {}
    return { ok: sent, route: 'LOCAL', detail: `${pkt.address}` };
  },

  /* ---------------- 2) LAN (UDP OSC & WEBSOCKET) ---------------- */
  _getWsUrl() {
    const host = (this.cfg.host || '127.0.0.1').trim();
    const port = this.cfg.lanTransport === 'both' ? this.cfg.wsPort : this.cfg.port;
    return `ws://${host}:${port}`;
  },

  connectWs() {
    this.disconnectWs();
    if (typeof WebSocket === 'undefined') return;
    const url = this._getWsUrl();
    this._wsUrl = url;
    try {
      const ws = new WebSocket(url);
      this._ws = ws;
      ws.onopen = () => {
        if (this._ws !== ws) return;
        this._wsConnected = true;
        this._pushLog('WS', 'BAĞLANDI', url, true);
        if (NG.S && NG.S.screen === 'scenes' && NG.renderScenes) NG.renderScenes();
      };
      ws.onclose = () => {
        if (this._ws !== ws) return;
        this._wsConnected = false;
        this._scheduleWsReconnect();
      };
      ws.onerror = () => {
        if (this._ws !== ws) return;
        this._wsConnected = false;
      };
    } catch (_) {
      this._wsConnected = false;
    }
  },

  disconnectWs() {
    if (this._wsReconnTimer) { clearTimeout(this._wsReconnTimer); this._wsReconnTimer = null; }
    if (this._ws) {
      const old = this._ws;
      this._ws = null;
      try { old.close(); } catch (_) {}
    }
    this._wsConnected = false;
  },

  _scheduleWsReconnect() {
    if (this._wsReconnTimer) return;
    const needWs = (this.cfg.mode === 'lan' || this.cfg.mode === 'auto') &&
                   (this.cfg.lanTransport === 'ws' || this.cfg.lanTransport === 'both');
    if (!needWs) return;
    this._wsReconnTimer = setTimeout(() => {
      this._wsReconnTimer = null;
      this.connectWs();
    }, 4000);
  },

  _sendLan(pkt) {
    const host = (this.cfg.host || '').trim();
    const port = this.cfg.port | 0;
    if (!host || !port) {
      return { ok: false, route: 'LAN', detail: 'Geçersiz IP/Port' };
    }
    const tr = this.cfg.lanTransport || 'osc';
    let oscOk = false;
    let wsOk = false;
    const parts = [];

    if (tr === 'osc' || tr === 'both') {
      if (NG.MixerBridge && typeof NG.MixerBridge.sendExternalOsc === 'function') {
        const res = NG.MixerBridge.sendExternalOsc(host, port, pkt.address, pkt.args || []);
        oscOk = !!(res && res.ok);
        parts.push(oscOk ? `UDP ${host}:${port} ${pkt.address}` : `UDP yok (${res && res.reason ? res.reason : 'DEMO'})`);
      } else {
        parts.push('UDP desteklenmiyor');
      }
    }

    if (tr === 'ws' || tr === 'both') {
      if (this._ws && this._wsConnected && this._ws.readyState === 1) {
        try {
          this._ws.send(JSON.stringify({
            address: pkt.address,
            args: pkt.args || [],
            cmd: pkt.cmd,
            cue: pkt.cueNum,
            source: 'ngmix'
          }));
          wsOk = true;
          parts.push(`WS ${this._wsUrl}`);
        } catch (e) {
          parts.push(`WS hata: ${e.message}`);
        }
      } else {
        parts.push('WS bağlı değil');
      }
    }

    const ok = tr === 'both' ? (oscOk || wsOk) : (tr === 'ws' ? wsOk : oscOk);
    return { ok, route: 'WI-FI/LAN', detail: parts.join(' + ') };
  },

  /* ---------------- 3) USB-MIDI KÖPRÜSÜ ---------------- */
  async scanMidiOutputs(silent = false) {
    if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
      this._midiOutputs = [];
      if (!silent && NG.showToast) NG.showToast('⚠ Web MIDI bu tarayıcıda desteklenmiyor (Mikser MIDI köprüsü kullanılabilir)');
      return [];
    }
    try {
      this._midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      const list = [];
      this._midiAccess.outputs.forEach(out => {
        list.push({ id: out.id, name: out.name || out.manufacturer || 'USB MIDI Out', ref: out });
      });
      this._midiOutputs = list;
      if (!silent && NG.showToast) {
        NG.showToast(list.length ? `🎹 ${list.length} USB-MIDI çıkışı bulundu` : '⚠ Bağlı USB-MIDI cihazı bulunamadı');
      }
      return list;
    } catch (e) {
      this._midiOutputs = [];
      if (!silent && NG.showToast) NG.showToast(`⚠ MIDI erişimi alınamadı: ${e.message}`);
      return [];
    }
  },

  _buildMidiMessages(pkt, cue) {
    const ch0 = clamp((this.cfg.midiChannel | 0) - 1, 0, 15);
    const msgType = this.cfg.midiMsgType || 'pc';
    const media = (cue && cue.media) || {};
    const messages = [];

    const pcVal = (media.midiPc !== null && media.midiPc !== undefined && media.midiPc !== '')
      ? clamp(parseInt(media.midiPc, 10) || 0, 0, 127)
      : clamp((Number(pkt.cueNum || 1) - 1), 0, 127);

    const actMeta = ACTIONS.find(a => a.id === pkt.cmd);
    const defaultNote = actMeta && actMeta.midiNote !== null ? actMeta.midiNote : 60;
    const noteVal = (media.midiNote !== null && media.midiNote !== undefined && media.midiNote !== '')
      ? clamp(parseInt(media.midiNote, 10) || 60, 0, 127)
      : defaultNote;

    if (pkt.cmd === 'cue') {
      if (msgType === 'pc' || msgType === 'both') {
        messages.push({ bytes: [0xC0 | ch0, pcVal], label: `PC#${pcVal + 1} (CH${ch0 + 1})` });
      }
      if (msgType === 'note' || msgType === 'both') {
        messages.push({ bytes: [0x90 | ch0, noteVal, 127], label: `Note ${noteVal} (CH${ch0 + 1})` });
      }
    } else {
      // GO / PAUSE / NEXT / BLACKOUT / STOP / FADEAUDIO -> NG Cue Note haritası
      messages.push({ bytes: [0x90 | ch0, noteVal, 127], label: `Note ${noteVal} (${pkt.cmd.toUpperCase()})` });
      if (msgType === 'both') {
        messages.push({ bytes: [0xC0 | ch0, pcVal], label: `PC#${pcVal + 1}` });
      }
    }
    return messages;
  },

  _sendMidi(pkt, cue) {
    const msgs = this._buildMidiMessages(pkt, cue);
    if (!msgs.length) return { ok: false, route: 'USB-MIDI', detail: 'MIDI mesajı yok' };

    let sentWeb = 0;
    let sentMixer = false;
    const labels = msgs.map(m => m.label);

    // A) Web MIDI API (Android USB-OTG / Masaüstü USB-MIDI kablosu)
    if (this._midiOutputs.length) {
      const targetId = this.cfg.midiOutputId;
      const targets = targetId
        ? this._midiOutputs.filter(o => o.id === targetId)
        : this._midiOutputs;
      targets.forEach(out => {
        try {
          msgs.forEach(m => {
            out.ref.send(m.bytes);
            if ((m.bytes[0] & 0xF0) === 0x90) {
              setTimeout(() => { try { out.ref.send([0x80 | (m.bytes[0] & 0x0F), m.bytes[1], 0]); } catch (_) {} }, 60);
            }
          });
          sentWeb++;
        } catch (_) {}
      });
    }

    // B) Mikser USB-MIDI Köprüsü (Qu-24 TCP 51325 ham MIDI / XR18-X32 bağlıysa köprü)
    if (this.cfg.midiUseMixer && NG.MixerBridge && typeof NG.MixerBridge.sendMixerMidiRaw === 'function') {
      msgs.forEach(m => {
        const res = NG.MixerBridge.sendMixerMidiRaw(m.bytes);
        if (res && res.ok) sentMixer = true;
      });
    }

    const ok = sentWeb > 0 || sentMixer;
    const via = [];
    if (sentWeb > 0) via.push(`WebMIDI(${sentWeb})`);
    if (sentMixer) via.push('Mikser-MIDI');
    if (!via.length) via.push('MIDI çıkışı yok');

    return {
      ok,
      route: 'USB-MIDI',
      detail: `${labels.join(', ')} · ${via.join(' + ')}`
    };
  },

  /* ---------------- PAKET OLUŞTURUCU (PROFİL UYUMLU) ---------------- */
  buildTargetPacket(action, cueNum = 1, customOsc = '') {
    const prof = this.cfg.profile || 'ngcue';
    const act = action || 'go';
    const n = Math.max(1, parseInt(cueNum, 10) || 1);

    if (act === 'custom') {
      const tpl = String(customOsc || this.cfg.customTemplate || '/custom/cue/{n}').trim();
      const addr = (tpl.startsWith('/') ? tpl : '/' + tpl).replace(/\{n\}|\{cue\}/gi, String(n));
      return { address: addr, args: [], cmd: 'custom', cueNum: n };
    }

    if (prof === 'qlab') {
      const map = {
        cue: `/cue/${n}/start`,
        go: '/go',
        next: '/select/next',
        prev: '/select/previous',
        pause: '/pause',
        blackout: '/panic',
        fadeaudio: '/panic',
        stop: '/stop',
        'pdf-next': '/go',
        'pdf-prev': '/select/previous'
      };
      return { address: map[act] || '/go', args: [], cmd: act, cueNum: n };
    }

    if (prof === 'freeshow') {
      const map = {
        cue: `/show/cue/${n}`,
        go: '/show/next',
        next: '/show/next',
        prev: '/show/prev',
        pause: '/audio/pause',
        blackout: '/out/clear',
        fadeaudio: '/audio/fade',
        stop: '/out/clear_all',
        'pdf-next': '/show/next',
        'pdf-prev': '/show/prev'
      };
      return { address: map[act] || '/show/next', args: [], cmd: act, cueNum: n };
    }

    if (prof === 'propresenter') {
      const map = {
        cue: `/presentation/slide/${n}/trigger`,
        go: '/presentation/current/next',
        next: '/presentation/current/next',
        prev: '/presentation/current/previous',
        pause: '/transport/pause',
        blackout: '/clear/all',
        fadeaudio: '/clear/audio',
        stop: '/clear/all',
        'pdf-next': '/presentation/current/next',
        'pdf-prev': '/presentation/current/previous'
      };
      return { address: map[act] || '/presentation/current/next', args: [], cmd: act, cueNum: n };
    }

    if (prof === 'custom') {
      const tpl = String(customOsc || this.cfg.customTemplate || '/cue/{n}').trim();
      const addr = (tpl.startsWith('/') ? tpl : '/' + tpl).replace(/\{n\}|\{cue\}/gi, String(n));
      return { address: addr, args: [], cmd: act, cueNum: n };
    }

    // Varsayılan: NG Cue (ng-cue/www/js/triggers.js ile birebir uyumlu)
    const ngMap = {
      cue: `/ngcue/cue/${n}`,
      go: '/ngcue/go',
      next: '/ngcue/next',
      prev: '/ngcue/prev',
      pause: '/ngcue/pause',
      blackout: '/ngcue/blackout',
      fadeaudio: '/ngcue/fadeaudio',
      stop: '/ngcue/stop',
      'pdf-next': '/ngcue/pdf/next',
      'pdf-prev': '/ngcue/pdf/prev'
    };
    return { address: ngMap[act] || '/ngcue/go', args: [], cmd: act, cueNum: n };
  },

  /* ---------------- ANA TETİKLEME METODU ---------------- */
  fireAction(action, cueNum = 1, customOsc = '', cueObj = null) {
    const pkt = this.buildTargetPacket(action, cueNum, customOsc);
    const mode = this.cfg.mode || 'local';
    let res;

    if (mode === 'local') {
      res = this._sendLocal(pkt);
    } else if (mode === 'lan') {
      res = this._sendLan(pkt);
    } else if (mode === 'midi') {
      res = this._sendMidi(pkt, cueObj);
    } else {
      // Mod 4: Auto (Wi-Fi/LAN -> USB-MIDI Failover)
      const lanRes = this._sendLan(pkt);
      if (lanRes.ok) {
        res = { ok: true, route: 'AUTO→LAN', detail: lanRes.detail };
      } else {
        const midiRes = this._sendMidi(pkt, cueObj);
        if (midiRes.ok) {
          res = { ok: true, route: 'AUTO→MIDI', detail: `LAN yok → ${midiRes.detail}` };
        } else {
          // İkisi de yoksa yerel kanalı son çare olarak dene
          const locRes = this._sendLocal(pkt);
          res = {
            ok: false,
            route: 'AUTO(YEDEK)',
            detail: `LAN & MIDI erişilemedi (${lanRes.detail})` + (locRes.ok ? ' · Local yayınlandı' : '')
          };
        }
      }
    }

    this._lastRoute = res.route;
    this._pushLog(res.route, pkt.address, res.detail, res.ok);
    return res;
  },

  fireCue(cue) {
    if (!cue) return { ok: false, skipped: true };
    const media = cue.media;
    if (!media || media.enabled === false) {
      return { ok: true, skipped: true, route: 'KAPALI' };
    }
    return this.fireAction(
      media.action || 'cue',
      media.cueNum || 1,
      media.customOsc || '',
      cue
    );
  },

  /* ---------------- ÇİFT YÖNLÜ DURUM SENKRONİZASYONU ---------------- */
  markLocalHwSnapSent(slot1) {
    this._lastLocalHwSnapTs = performance.now();
    this._lastLocalHwSnapSlot = slot1 | 0;
  },

  _bindMixerEvents() {
    if (this._bridgeBound || !NG.MixerBridge || typeof NG.MixerBridge.on !== 'function') return;
    this._bridgeBound = true;
    let wasConnected = false;

    NG.MixerBridge.on((ev, data) => {
      if (ev === 'status' && data) {
        const nowConn = !!data.connected && data.health === 'OK';
        if (nowConn && !wasConnected && this.cfg.bidirSync) {
          // Bağlantı yeni kuruldu veya kopup geri geldi -> aktif sahneyi sorgula
          setTimeout(() => this.queryActiveMixerScene(), 450);
        }
        wasConnected = nowConn;
      } else if (ev === 'sceneChange' && data && data.slot > 0) {
        this.onMixerSceneChanged(data.slot, data.source || 'mixer');
      }
    });
  },

  queryActiveMixerScene() {
    if (NG.MixerBridge && typeof NG.MixerBridge.queryActiveScene === 'function') {
      NG.MixerBridge.queryActiveScene();
    }
  },

  onMixerSceneChanged(slot1, source = 'mixer') {
    if (!this.cfg.bidirSync) return;
    const slot = slot1 | 0;
    if (slot <= 0) return;

    // Kendi tetiklediğimiz sahne yankısını yoksay (echo-guard)
    const now = performance.now();
    if (slot === this._lastLocalHwSnapSlot && (now - this._lastLocalHwSnapTs) < ECHO_GUARD_MS) {
      return;
    }

    this._lastSyncInfo = { slot, source, ts: Date.now() };
    this._pushLog('SYNC←MİKSER', `SAHNE #${slot}`, `Kaynak: ${source}`, true);

    if (typeof NG.syncCueFromMixerScene === 'function') {
      NG.syncCueFromMixerScene(slot, source);
    }
  },

  _pushLog(route, addr, detail, ok) {
    const d = new Date();
    const stamp = String(d.getHours()).padStart(2, '0') + ':' +
                  String(d.getMinutes()).padStart(2, '0') + ':' +
                  String(d.getSeconds()).padStart(2, '0');
    this._log.unshift({ stamp, route, addr, detail, ok: !!ok });
    if (this._log.length > 25) this._log.pop();
  },

  getStatusSummary() {
    const m = MODES.find(x => x.id === this.cfg.mode) || MODES[0];
    const p = PROFILES[this.cfg.profile] || PROFILES.ngcue;
    let detail = '';
    let online = true;

    if (this.cfg.mode === 'local') {
      detail = 'BroadcastChannel · Aynı Cihaz';
      online = true;
    } else if (this.cfg.mode === 'lan') {
      const tr = (this.cfg.lanTransport || 'osc').toUpperCase();
      detail = `${p.name} · ${this.cfg.host}:${this.cfg.port} (${tr})`;
      online = this.cfg.lanTransport === 'ws' ? this._wsConnected : (NG.MixerBridge && NG.MixerBridge.mode === 'udp') || this._wsConnected;
    } else if (this.cfg.mode === 'midi') {
      const nOut = this._midiOutputs.length;
      detail = `CH${this.cfg.midiChannel} · ${(this.cfg.midiMsgType || 'pc').toUpperCase()} · ${nOut ? nOut + ' USB-MIDI' : (this.cfg.midiUseMixer ? 'Mikser MIDI' : 'Cihaz Yok')}`;
      online = nOut > 0 || (this.cfg.midiUseMixer && NG.MixerBridge && NG.MixerBridge.connected);
    } else {
      detail = `${p.name} ${this.cfg.host}:${this.cfg.port} → MIDI CH${this.cfg.midiChannel}`;
      online = this._wsConnected || this._midiOutputs.length > 0 || (NG.MixerBridge && NG.MixerBridge.connected);
    }
    return { modeShort: m.short, modeLbl: m.lbl, profileName: p.name, detail, online, lastRoute: this._lastRoute };
  },

  /* ---------------- DOKUNMATİK HEDEF AYAR MODALI (SIFIR <select>) ---------------- */
  openSettingsModal() {
    const old = document.getElementById('cbTargetModal');
    if (old) old.remove();

    const ov = document.createElement('div');
    ov.id = 'cbTargetModal';
    ov.className = 'cb-modal-ov';

    const renderModal = () => {
      const c = this.cfg;
      const curMode = MODES.find(m => m.id === c.mode) || MODES[0];
      const curProf = PROFILES[c.profile] || PROFILES.ngcue;
      const showLan = c.mode === 'lan' || c.mode === 'auto';
      const showMidi = c.mode === 'midi' || c.mode === 'auto';

      ov.innerHTML = `
        <div class="cb-modal">
          <div class="cb-mhead">
            <span>🎯 NG CUE &amp; DIŞ UYGULAMA TETİKLEME KÖPRÜSÜ</span>
            <button type="button" class="cb-mclose" id="cbCloseBtn">✕</button>
          </div>

          <div class="cb-mbody">
            <!-- 4 MODLU HEDEF SEÇİCİ -->
            <div class="cb-sec">
              <div class="cb-sec-lbl">1. BAĞLANTI MODU (TARGET SELECTOR)</div>
              <div class="cb-mode-grid">
                ${MODES.map(m => `
                  <button type="button" class="cb-mode-btn ${c.mode === m.id ? 'on' : ''}" data-cbmode="${m.id}">
                    <span>${esc(m.lbl)}</span>
                    <small>${esc(m.desc)}</small>
                  </button>
                `).join('')}
              </div>
            </div>

            ${showLan ? `
            <!-- MOD 2 / AUTO: LAN & PROFİL -->
            <div class="cb-sec">
              <div class="cb-sec-lbl">2. YEREL AĞ (WI-FI / LAN) &amp; UYGULAMA PROFİLİ</div>
              <div class="cb-chip-row">
                ${Object.values(PROFILES).map(p => `
                  <button type="button" class="cb-chip ${c.profile === p.id ? 'on' : ''}" data-cbprof="${p.id}">${esc(p.name)}</button>
                `).join('')}
              </div>
              <div class="cb-hint">${esc(curProf.hint)}</div>

              <div class="cb-form-row">
                <label class="cb-field">
                  <span>HEDEF IP ADRESİ</span>
                  <input type="text" id="cbHostIn" value="${esc(c.host)}" inputmode="url" placeholder="192.168.1.100">
                </label>
                <label class="cb-field cb-sm">
                  <span>PORT</span>
                  <input type="text" id="cbPortIn" value="${esc(c.port)}" inputmode="numeric" placeholder="10030">
                </label>
                <div class="cb-field">
                  <span>TAŞIMA (TRANSPORT)</span>
                  <div class="cb-chip-row">
                    <button type="button" class="cb-chip ${c.lanTransport === 'osc' ? 'on' : ''}" data-cbtr="osc">UDP OSC</button>
                    <button type="button" class="cb-chip ${c.lanTransport === 'ws' ? 'on' : ''}" data-cbtr="ws">WebSocket ${this._wsConnected ? '●' : ''}</button>
                    <button type="button" class="cb-chip ${c.lanTransport === 'both' ? 'on' : ''}" data-cbtr="both">İkisi</button>
                  </div>
                </div>
              </div>

              ${c.profile === 'custom' ? `
                <label class="cb-field" style="margin-top:6px">
                  <span>ÖZEL OSC ADRES ŞABLONU ({n} = Cue No)</span>
                  <input type="text" id="cbCustomTplIn" value="${esc(c.customTemplate)}" placeholder="/custom/cue/{n}">
                </label>` : ''}
            </div>` : ''}

            ${showMidi ? `
            <!-- MOD 3 / AUTO: USB-MIDI KÖPRÜSÜ -->
            <div class="cb-sec">
              <div class="cb-sec-lbl">3. USB-MIDI KÖPRÜSÜ (İZOLASYON / YEDEK YOL)</div>
              <div class="cb-form-row">
                <div class="cb-field cb-sm">
                  <span>MIDI KANAL</span>
                  <div class="cb-stepper">
                    <button type="button" data-cbmch="-1">−</button>
                    <b>CH ${c.midiChannel}</b>
                    <button type="button" data-cbmch="1">+</button>
                  </div>
                </div>
                <div class="cb-field">
                  <span>MESAJ TİPİ</span>
                  <div class="cb-chip-row">
                    <button type="button" class="cb-chip ${c.midiMsgType === 'pc' ? 'on' : ''}" data-cbmtype="pc">Program Change</button>
                    <button type="button" class="cb-chip ${c.midiMsgType === 'note' ? 'on' : ''}" data-cbmtype="note">Note On</button>
                    <button type="button" class="cb-chip ${c.midiMsgType === 'both' ? 'on' : ''}" data-cbmtype="both">PC + Note</button>
                  </div>
                </div>
              </div>

              <div class="cb-midi-row">
                <button type="button" class="cb-chip ${c.midiUseMixer ? 'on' : ''}" id="cbMidiMixerBtn">
                  🎛 Mikser USB-MIDI Köprüsü: ${c.midiUseMixer ? 'AÇIK' : 'KAPALI'}
                </button>
                <button type="button" class="cb-chip" id="cbMidiScanBtn">🔍 USB-MIDI Tara (${this._midiOutputs.length})</button>
              </div>

              ${this._midiOutputs.length ? `
                <div class="cb-chip-row" style="margin-top:5px">
                  <button type="button" class="cb-chip ${!c.midiOutputId ? 'on' : ''}" data-cbmout="">Tüm Çıkışlar</button>
                  ${this._midiOutputs.map(o => `
                    <button type="button" class="cb-chip ${c.midiOutputId === o.id ? 'on' : ''}" data-cbmout="${esc(o.id)}">🎹 ${esc(o.name)}</button>
                  `).join('')}
                </div>` : ''}
            </div>` : ''}

            <!-- ÇİFT YÖNLÜ SENKRON & HIZLI TEST -->
            <div class="cb-sec cb-sec-flex">
              <div class="cb-sync-box">
                <button type="button" class="cb-chip ${c.bidirSync ? 'on' : ''}" id="cbBidirBtn">
                  🔄 Çift Yönlü Mikser Sahne Senkronu: ${c.bidirSync ? 'AKTİF' : 'KAPALI'}
                </button>
                <button type="button" class="cb-chip" id="cbQuerySceneBtn">↻ Mikserden Aktif Sahneyi Oku</button>
              </div>
              <div class="cb-test-box">
                <button type="button" class="cb-test-btn go" id="cbTestGo">▶ TEST GO</button>
                <button type="button" class="cb-test-btn" id="cbTestCue1">🎬 CUE #1</button>
                <button type="button" class="cb-test-btn warn" id="cbTestBlk">⬛ BLACKOUT</button>
              </div>
            </div>

            <!-- CANLI TETİKLEME GÜNLÜĞÜ -->
            <div class="cb-log">
              ${this._log.length ? this._log.slice(0, 6).map(l => `
                <div class="cb-log-row ${l.ok ? 'ok' : 'err'}">
                  <span class="mono">${l.stamp}</span>
                  <span class="cb-log-rt">${esc(l.route)}</span>
                  <span class="mono">${esc(l.addr)}</span>
                  <span class="cb-log-dt">${esc(l.detail)}</span>
                </div>`).join('') : '<div class="cb-log-empty">Henüz tetikleme kaydı yok · TEST GO ile bağlantıyı doğrulayın</div>'}
            </div>
          </div>
        </div>`;

      ov.querySelector('#cbCloseBtn').onclick = () => { ov.remove(); if (NG.renderScenes) NG.renderScenes(); };
      ov.querySelectorAll('[data-cbmode]').forEach(b => b.onclick = () => { this.setConfig({ mode: b.dataset.cbmode }); renderModal(); });
      ov.querySelectorAll('[data-cbprof]').forEach(b => b.onclick = () => { this.applyProfile(b.dataset.cbprof); renderModal(); });
      ov.querySelectorAll('[data-cbtr]').forEach(b => b.onclick = () => { this.setConfig({ lanTransport: b.dataset.cbtr }); renderModal(); });
      ov.querySelectorAll('[data-cbmtype]').forEach(b => b.onclick = () => { this.setConfig({ midiMsgType: b.dataset.cbmtype }); renderModal(); });
      ov.querySelectorAll('[data-cbmch]').forEach(b => b.onclick = () => { this.setConfig({ midiChannel: clamp(c.midiChannel + (+b.dataset.cbmch), 1, 16) }); renderModal(); });
      ov.querySelectorAll('[data-cbmout]').forEach(b => b.onclick = () => { this.setConfig({ midiOutputId: b.dataset.cbmout }); renderModal(); });

      const hostIn = ov.querySelector('#cbHostIn');
      if (hostIn) hostIn.onchange = () => { this.setConfig({ host: hostIn.value.trim() }); renderModal(); };
      const portIn = ov.querySelector('#cbPortIn');
      if (portIn) portIn.onchange = () => { this.setConfig({ port: parseInt(portIn.value, 10) || 10030 }); renderModal(); };
      const tplIn = ov.querySelector('#cbCustomTplIn');
      if (tplIn) tplIn.onchange = () => { this.setConfig({ customTemplate: tplIn.value.trim() || '/custom/cue/{n}' }); };

      const mmBtn = ov.querySelector('#cbMidiMixerBtn');
      if (mmBtn) mmBtn.onclick = () => { this.setConfig({ midiUseMixer: !c.midiUseMixer }); renderModal(); };
      const msBtn = ov.querySelector('#cbMidiScanBtn');
      if (msBtn) msBtn.onclick = async () => { await this.scanMidiOutputs(false); renderModal(); };

      const bidirBtn = ov.querySelector('#cbBidirBtn');
      if (bidirBtn) bidirBtn.onclick = () => { this.setConfig({ bidirSync: !c.bidirSync }); renderModal(); };
      const qBtn = ov.querySelector('#cbQuerySceneBtn');
      if (qBtn) qBtn.onclick = () => {
        this.queryActiveMixerScene();
        if (NG.showToast) NG.showToast('↻ Mikserden aktif sahne numarası sorgulandı');
        setTimeout(renderModal, 300);
      };

      ov.querySelector('#cbTestGo').onclick = () => { this.fireAction('go', 1); renderModal(); };
      ov.querySelector('#cbTestCue1').onclick = () => { this.fireAction('cue', 1); renderModal(); };
      ov.querySelector('#cbTestBlk').onclick = () => { this.fireAction('blackout', 1); renderModal(); };
    };

    ov.onclick = (e) => { if (e.target === ov) { ov.remove(); if (NG.renderScenes) NG.renderScenes(); } };
    renderModal();
    document.body.appendChild(ov);
  }
};

NG.CueBridge = CueBridge;
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => CueBridge.init());
} else {
  setTimeout(() => CueBridge.init(), 0);
}
})();
