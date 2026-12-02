/* =========================================================
   NEXTGEN MIX · modules/osc.js
   OSC (Open Sound Control) binary encode/decode + XR18 map
   Tablet → XR18 doğrudan UDP (Capacitor native köprü ile)
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};

/** OSC string: null-terminated, padded to 4-byte boundary */
function oscStr(s) {
  const enc = new TextEncoder().encode(String(s));
  const pad = 4 - ((enc.length + 1) % 4);
  const out = new Uint8Array(enc.length + 1 + (pad === 4 ? 0 : pad));
  out.set(enc, 0);
  return out;
}

function oscInt32(n) {
  const b = new ArrayBuffer(4);
  new DataView(b).setInt32(0, n | 0, false);
  return new Uint8Array(b);
}

function oscFloat32(n) {
  const b = new ArrayBuffer(4);
  new DataView(b).setFloat32(0, Number(n), false);
  return new Uint8Array(b);
}

function concat(chunks) {
  let len = 0;
  for (const c of chunks) len += c.length;
  const out = new Uint8Array(len);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/**
 * Build a binary OSC message.
 * @param {string} address e.g. "/ch/01/mix/fader"
 * @param {Array<{type:'f'|'i'|'s', value:any}>} args
 */
NG.oscBuild = function(address, args = []) {
  const parts = [oscStr(address)];
  let tags = ',';
  const argBytes = [];
  for (const a of args) {
    if (a.type === 'f') { tags += 'f'; argBytes.push(oscFloat32(a.value)); }
    else if (a.type === 'i') { tags += 'i'; argBytes.push(oscInt32(a.value)); }
    else if (a.type === 's') { tags += 's'; argBytes.push(oscStr(a.value)); }
  }
  parts.push(oscStr(tags));
  for (const b of argBytes) parts.push(b);
  return concat(parts);
};

/** Parse one OSC message from a UDP packet (minimal, XR18-oriented). */
NG.oscParse = function(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let o = 0;
  function readStr() {
    let end = o;
    while (end < u8.length && u8[end] !== 0) end++;
    const s = new TextDecoder().decode(u8.subarray(o, end));
    o = end + 1;
    o = (o + 3) & ~3;
    return s;
  }
  if (u8.length < 4) return null;
  const address = readStr();
  if (!address.startsWith('/')) return null;
  const tags = readStr();
  const args = [];
  if (tags.startsWith(',')) {
    for (let i = 1; i < tags.length; i++) {
      const t = tags[i];
      if (t === 'f') { args.push(dv.getFloat32(o, false)); o += 4; }
      else if (t === 'i') { args.push(dv.getInt32(o, false)); o += 4; }
      else if (t === 's') { args.push(readStr()); }
      else break;
    }
  }
  return { address, args };
};

/* ---------- XR18 normalize helpers (Python osc_engine ile uyumlu) ---------- */
NG.xr18 = {
  faderDbToFloat(db) {
    if (db <= -89.5) return 0;
    if (db >= 10) return 1;
    if (db > 0) return 0.75 + db / 40;
    if (db > -20) return 0.5 + (db + 20) / 80;
    if (db > -60) return 0.25 + (db + 60) / 160;
    return (db + 90) / 240;
  },
  floatToFaderDb(n) {
    n = Math.max(0, Math.min(1, n));
    if (n < 0.01) return -90;
    if (n >= 0.75) return (n - 0.75) * 40;
    if (n >= 0.5) return (n - 0.5) * 80 - 20;
    if (n >= 0.25) return (n - 0.25) * 160 - 60;
    return n * 240 - 90;
  },
  ch(n) { return String(n).padStart(2, '0'); },

  /** UI kanal index 0..17 → OSC path parçası */
  paths: {
    fader: (i) => `/ch/${NG.xr18.ch(i + 1)}/mix/fader`,
    mute: (i) => `/ch/${NG.xr18.ch(i + 1)}/mix/on`,
    pan: (i) => `/ch/${NG.xr18.ch(i + 1)}/mix/pan`,
    gain: (i) => `/ch/${NG.xr18.ch(i + 1)}/preamp/trim`,
    phantom: (i) => `/ch/${NG.xr18.ch(i + 1)}/preamp/phantom`,
    lr: () => `/lr/mix/fader`,
    lrMute: () => `/lr/mix/on`,
    busFader: (b) => `/bus/${b}/mix/fader`,
    xremote: () => `/xremote`,
    info: () => `/info`,
    xinfo: () => `/xinfo`,
  }
};
/* === ANDROID NATIVE UDP BRIDGE (XR18 / X32 DIRECT) === */
(function () {
  if (!window.NativeUdp) return;

  function toBase64(uint8) {
    let bin = "";
    for (let i = 0; i < uint8.length; i++) bin += String.fromCharCode(uint8[i]);
    return btoa(bin);
  }

  function packOsc(address, args = []) {
    const pad4 = (n) => (4 - (n % 4)) % 4;
    const enc = new TextEncoder();
    const parts = [];

    const addrBytes = enc.encode(address + "\0");
    parts.push(addrBytes, new Uint8Array(pad4(addrBytes.length)));

    let tags = ",";
    const argParts = [];
    for (const a of args) {
      if (typeof a === "number") {
        if (Number.isInteger(a)) {
          tags += "i";
          const b = new ArrayBuffer(4);
          new DataView(b).setInt32(0, a, false);
          argParts.push(new Uint8Array(b));
        } else {
          tags += "f";
          const b = new ArrayBuffer(4);
          new DataView(b).setFloat32(0, a, false);
          argParts.push(new Uint8Array(b));
        }
      } else if (typeof a === "string") {
        tags += "s";
        const sb = enc.encode(a + "\0");
        argParts.push(sb, new Uint8Array(pad4(sb.length)));
      }
    }

    const tagBytes = enc.encode(tags + "\0");
    parts.push(tagBytes, new Uint8Array(pad4(tagBytes.length)), ...argParts);

    const total = parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const p of parts) {
      out.set(p, offset);
      offset += p.length;
    }
    return out;
  }

  const origSend = window.NG && window.NG.sendOsc;
  window.NG = window.NG || {};
  window.NG.sendOsc = function (address, ...args) {
    const net = window.NG.S && window.NG.S.settings && window.NG.S.settings.network;
    const host = net ? net.ipOctets.join(".") : "192.168.1.54";
    const port = net ? Number(net.port) || 10024 : 10024;
    const pkt = packOsc(address, args);
    window.NativeUdp.sendBase64(host, port, toBase64(pkt));
    if (typeof origSend === "function") origSend(address, ...args);
  };

  setInterval(() => {
    const net = window.NG.S && window.NG.S.settings && window.NG.S.settings.network;
    if (net && net.connected) {
      window.NG.sendOsc("/xremote");
    }
  }, 8000);

})();
