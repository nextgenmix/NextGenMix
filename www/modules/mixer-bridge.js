/* =========================================================
   NEXTGEN MIX · modules/mixer-bridge.js
   Tablet ↔ XR18 bağlantı katmanı
   - DEMO: UI test (OSC yok)
   - UDP: Capacitor native plugin ile gerçek mikser
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};
const $ = NG.$ || ((s, r = document) => r.querySelector(s));

const DEFAULT_PORT = 10024;
const XREMOTE_MS = 8000;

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
    // Capacitor UDP plugin varsa kullan (eklenti adını tek yerden yönet)
    const cap = window.Capacitor;
    if (cap && cap.Plugins && (cap.Plugins.UdpSocket || cap.Plugins.NGUdp)) {
      this._udp = cap.Plugins.UdpSocket || cap.Plugins.NGUdp;
      this.mode = 'udp';
      console.info('[NG] UDP transport hazır');
    } else {
      this.mode = 'demo';
      console.info('[NG] DEMO mod — gerçek OSC için Capacitor UDP eklentisi gerekir');
    }
    this._loadSaved();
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
        await this._udp.create({ port: 0 }); // ephemeral local port
      }
      // xinfo / info ile canlılık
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
    // XR18: /xremote aboneliği ~10 sn; periyodik yenile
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

  /**
   * @param {string} address
   * @param {Array<{type:string,value:any}>} args
   */
  async send(address, args = []) {
    const packet = NG.oscBuild(address, args);
    if (this.mode === 'demo') {
      this._emit('sent', { address, args, demo: true });
      return;
    }
    if (!this._udp) throw new Error('UDP plugin yok');
    // Plugin API beklenen şekil (adapter): send({ address, port, data: number[] })
    const data = Array.from(packet);
    await this._udp.send({
      address: this.host,
      port: this.port,
      data
    });
    this._emit('sent', { address, args });
  },

  /* ---- Yüksek seviye XR18 komutları (UI buradan çağırır) ---- */
  setFaderDb(chIndex, db) {
    const n = NG.xr18.faderDbToFloat(db);
    return this.send(NG.xr18.paths.fader(chIndex), [{ type: 'f', value: n }]);
  },
  setMute(chIndex, muted) {
    // XR18: on=1 ses açık, on=0 mute
    return this.send(NG.xr18.paths.mute(chIndex), [{ type: 'i', value: muted ? 0 : 1 }]);
  },
  setLrDb(db) {
    const n = NG.xr18.faderDbToFloat(db);
    return this.send(NG.xr18.paths.lr(), [{ type: 'f', value: n }]);
  },
  setPan(chIndex, pan01) {
    // 0..1 sol..sağ (UI pan -100..100 ise dönüştür)
    const v = typeof pan01 === 'number' && Math.abs(pan01) > 1
      ? (pan01 + 100) / 200
      : pan01;
    return this.send(NG.xr18.paths.pan(chIndex), [{ type: 'f', value: v }]);
  }
};

// Otomatik init (DOM hazır olunca)
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => NG.MixerBridge.init());
} else {
  NG.MixerBridge.init();
}
})();
