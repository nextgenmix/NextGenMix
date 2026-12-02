/* =========================================================
   NEXTGEN MIX · modules/mixer-bridge.js
   Tablet ↔ XR18 bağlantı katmanı (Native Java UDP Köprülü)
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};
const $ = NG.$ || ((s, r = document) => r.querySelector(s));

const DEFAULT_PORT = 10024;
const XREMOTE_MS = 8000;

function uint8ToBase64(u8) {
  let bin = '';
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return btoa(bin);
}

NG.MixerBridge = {
  mode: 'demo',          // 'demo' | 'udp'
  host: '192.168.1.54',
  port: DEFAULT_PORT,
  connected: false,
  _xremoteTimer: null,
  _listeners: [],
  _udp: null,

  on(fn) { this._listeners.push(fn); return () => {
    this._listeners = this._listeners.filter(f => f !== fn);
  }; },
  _emit(ev, data) {
    for (const fn of this._listeners) {
      try { fn(ev, data); } catch (e) { console.warn(e); }
    }
  },

  async init() {
    const cap = window.Capacitor;
    if (window.NativeUdp) {
      // MainActivity.java içindeki doğrudan Android DatagramSocket köprüsü
      this._udp = {
        send: async ({ address, port, packet }) => {
          window.NativeUdp.sendBase64(address, port, uint8ToBase64(packet));
        }
      };
      this.mode = 'udp';
      console.info('[NG] Native Android UDP köprüsü hazır');
    } else if (cap && cap.Plugins && (cap.Plugins.UdpSocket || cap.Plugins.NGUdp)) {
      const plugin = cap.Plugins.UdpSocket || cap.Plugins.NGUdp;
      this._udp = {
        create: plugin.create ? (opts) => plugin.create(opts) : null,
        send: ({ address, port, packet }) => plugin.send({ address, port, data: Array.from(packet) })
      };
      this.mode = 'udp';
      console.info('[NG] Capacitor UDP plugin hazır');
    } else {
      this.mode = 'demo';
      console.info('[NG] DEMO mod — tarayıcı ortamı');
    }
    this._loadSaved();

    // XR18'den gelen geri bildirim paketlerini dinle
    window.onNativeOscPacket = (b64) => {
      try {
        const bin = atob(b64);
        const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        const msg = NG.oscParse ? NG.oscParse(u8) : null;
        if (msg) this._emit('message', msg);
      } catch (_) {}
    };
  },

  _loadSaved() {
    try {
      const raw = localStorage.getItem('ngmix_bridge_v1');
      if (!raw) return;
      const j = JSON.parse(raw);
      if (j.host) this.host = j.host;
      if (j.port) this.port = j.port | 0;
    } catch (_) {}
  },
  _save() {
    try {
      localStorage.setItem('ngmix_bridge_v1', JSON.stringify({
        host: this.host, port: this.port
      }));
    } catch (_) {}
  },

  async connect(host, port) {
    if (host) this.host = String(host).trim();
    if (port) this.port = parseInt(port, 10) || DEFAULT_PORT;
    this._save();

    if (this.mode === 'demo') {
      this.connected = true;
      this._emit('status', { connected: true, mode: 'demo', host: this.host });
      this._startXremote();
      return { ok: true, mode: 'demo' };
    }

    try {
      if (this._udp && this._udp.create) {
        await this._udp.create({ port: 0 });
      }
      await this.send('/xinfo', []);
      this.connected = true;
      this._emit('status', { connected: true, mode: 'udp', host: this.host, port: this.port });
      this._startXremote();
      return { ok: true, mode: 'udp' };
    } catch (e) {
      this.connected = false;
      this._emit('status', { connected: false, error: String(e) });
      return { ok: false, error: String(e) };
    }
  },

  disconnect() {
    this.connected = false;
    this._stopXremote();
    this._emit('status', { connected: false });
  },

  _startXremote() {
    this._stopXremote();
    const tick = () => {
      if (!this.connected) return;
      this.send(NG.xr18.paths.xremote(), []);
    };
    tick();
    this._xremoteTimer = setInterval(tick, XREMOTE_MS);
  },
  _stopXremote() {
    if (this._xremoteTimer) clearInterval(this._xremoteTimer);
    this._xremoteTimer = null;
  },

  async send(address, args = []) {
    const packet = NG.oscBuild(address, args);
    if (this.mode === 'demo') {
      this._emit('sent', { address, args, demo: true });
      return;
    }
    if (!this._udp) throw new Error('UDP plugin yok');
    await this._udp.send({
      address: this.host,
      port: this.port,
      packet
    });
    this._emit('sent', { address, args });
  },

  /* ---- Yüksek seviye XR18 komutları (UI buradan çağırır) ---- */
  setFaderDb(chIndex, db) {
    const n = NG.xr18.faderDbToFloat(db);
    return this.send(NG.xr18.paths.fader(chIndex), [{ type: 'f', value: n }]);
  },
  setMute(chIndex, muted) {
    return this.send(NG.xr18.paths.mute(chIndex), [{ type: 'i', value: muted ? 0 : 1 }]);
  },
  setLrDb(db) {
    const n = NG.xr18.faderDbToFloat(db);
    return this.send(NG.xr18.paths.lr(), [{ type: 'f', value: n }]);
  },
  setPan(chIndex, pan01) {
    const v = typeof pan01 === 'number' && Math.abs(pan01) > 1
      ? (pan01 + 100) / 200
      : pan01;
    return this.send(NG.xr18.paths.pan(chIndex), [{ type: 'f', value: v }]);
  }
};

// Geriye dönük uyumluluk için NG.sendOsc kısayolu
NG.sendOsc = function(address, ...args) {
  const formatted = args.map(v => {
    if (typeof v === 'string') return { type: 's', value: v };
    if (Number.isInteger(v)) return { type: 'i', value: v };
    return { type: 'f', value: Number(v) };
  });
  return NG.MixerBridge.send(address, formatted);
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => NG.MixerBridge.init());
} else {
  NG.MixerBridge.init();
}
})();