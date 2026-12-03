/* =========================================================
   NEXTGEN MIX · modules/osc.js
   Saf OSC (Open Sound Control) binary encode/decode (f, i, s, b)
   + Base64 yardımcıları. Donanım / protokol sürücülerinden bağımsızdır.
   ========================================================= */
(() => {
'use strict';
const NG = window.NG = window.NG || {};

const textEnc = new TextEncoder();
const textDec = new TextDecoder();

/** OSC string: null-terminated, 4-byte hizalı */
function oscStr(s) {
  const enc = textEnc.encode(String(s));
  const rem = (enc.length + 1) % 4;
  const pad = rem === 0 ? 0 : 4 - rem;
  const out = new Uint8Array(enc.length + 1 + pad);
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

function oscBlob(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const rem = bytes.length % 4;
  const pad = rem === 0 ? 0 : 4 - rem;
  const out = new Uint8Array(4 + bytes.length + pad);
  new DataView(out.buffer).setInt32(0, bytes.length, false);
  out.set(bytes, 4);
  return out;
}

function concatChunks(chunks) {
  let len = 0;
  for (let i = 0; i < chunks.length; i++) len += chunks[i].length;
  const out = new Uint8Array(len);
  let o = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], o);
    o += chunks[i].length;
  }
  return out;
}

/**
 * Binary OSC mesajı oluşturur.
 * @param {string} address Örn. "/ch/01/mix/fader"
 * @param {Array<{type:'f'|'i'|'s'|'b', value:any}|number|string|Uint8Array>} args
 * @returns {Uint8Array}
 */
NG.oscBuild = function(address, args = []) {
  const parts = [oscStr(address)];
  if (!args || args.length === 0) {
    // Argümansız sorgular (ör. /xinfo, /xremote, /ch/01/mix/fader)
    // Behringer XR18/X32 hem "," tag'lı hem tag'sız kabul eder; "," ile standart OSC gönderiyoruz
    parts.push(oscStr(','));
    return concatChunks(parts);
  }
  let tags = ',';
  const argBytes = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a && typeof a === 'object' && !(a instanceof Uint8Array) && 'type' in a) {
      if (a.type === 'f') { tags += 'f'; argBytes.push(oscFloat32(a.value)); }
      else if (a.type === 'i') { tags += 'i'; argBytes.push(oscInt32(a.value)); }
      else if (a.type === 's') { tags += 's'; argBytes.push(oscStr(a.value)); }
      else if (a.type === 'b') { tags += 'b'; argBytes.push(oscBlob(a.value)); }
    } else if (a instanceof Uint8Array) {
      tags += 'b';
      argBytes.push(oscBlob(a));
    } else if (typeof a === 'string') {
      tags += 's';
      argBytes.push(oscStr(a));
    } else if (typeof a === 'number') {
      if (Number.isInteger(a)) { tags += 'i'; argBytes.push(oscInt32(a)); }
      else { tags += 'f'; argBytes.push(oscFloat32(a)); }
    }
  }
  parts.push(oscStr(tags));
  for (let i = 0; i < argBytes.length; i++) parts.push(argBytes[i]);
  return concatChunks(parts);
};

/**
 * UDP paketinden tek OSC mesajı çözer (f, i, s, b tiplerini destekler).
 * @param {Uint8Array|ArrayBuffer} buf
 * @returns {{address:string, tags:string, args:Array}|null}
 */
NG.oscParse = function(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8.length < 4) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let o = 0;

  function readStr() {
    if (o >= u8.length) return '';
    let end = o;
    while (end < u8.length && u8[end] !== 0) end++;
    const s = textDec.decode(u8.subarray(o, end));
    o = end + 1;
    o = (o + 3) & ~3;
    return s;
  }

  const address = readStr();
  if (!address || !address.startsWith('/')) return null;

  const args = [];
  let tags = '';
  if (o < u8.length) {
    tags = readStr();
    if (tags.startsWith(',')) {
      for (let i = 1; i < tags.length; i++) {
        const t = tags[i];
        if (t === 'f') {
          if (o + 4 > u8.length) break;
          args.push(dv.getFloat32(o, false));
          o += 4;
        } else if (t === 'i') {
          if (o + 4 > u8.length) break;
          args.push(dv.getInt32(o, false));
          o += 4;
        } else if (t === 's') {
          args.push(readStr());
        } else if (t === 'b') {
          if (o + 4 > u8.length) break;
          const blen = dv.getInt32(o, false);
          o += 4;
          if (blen < 0 || o + blen > u8.length) break;
          args.push(u8.slice(o, o + blen));
          o += (blen + 3) & ~3;
        } else if (t === 'T') {
          args.push(true);
        } else if (t === 'F') {
          args.push(false);
        } else if (t === 'N') {
          args.push(null);
        } else {
          break;
        }
      }
    }
  }
  return { address, tags, args };
};

/** Güvenli Base64 ↔ Uint8Array dönüştürücü */
NG.oscBase64 = {
  encode(u8) {
    const bytes = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  },
  decode(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
};

/** Çoklu mikser sürücü kayıt defteri (XR18 şimdi; X32/M32/Qu-24/Wing/Flow8/dLive sonra) */
NG.Drivers = {
  _map: Object.create(null),
  profiles: [
    { id: 'xr18',  name: 'BEHRINGER XR18', sub: '18-Ch Digital Rack Mixer', defaultIp: '192.168.1.54', port: 10024, proto: 'OSC/UDP',  grp: 'bm',    short: 'XR18',  pic: 'XR18 / MR18', ready: true,  saved: true },
    { id: 'x32',   name: 'X32 / M32',      sub: '40-Ch / 25-Bus Console',   defaultIp: '192.168.1.60', port: 10023, proto: 'OSC/UDP',  grp: 'bm',    short: 'X32',   pic: 'X32 / M32',   ready: false, saved: false },
    { id: 'wing',  name: 'BEHRINGER WING', sub: '48-Ch Stereo Console',     defaultIp: '192.168.1.62', port: 2223,  proto: 'OSC/UDP',  grp: 'bm',    short: 'WING',  pic: 'WING',        ready: false, saved: false },
    { id: 'flow8', name: 'BEHRINGER FLOW8',sub: '8-Ch Compact Mixer',       defaultIp: '192.168.1.64', port: 0,     proto: 'BLE/MIDI', grp: 'bm',    short: 'FLOW8', pic: 'FLOW 8',      ready: false, saved: false },
    { id: 'qu24',  name: 'A&H Qu-24',      sub: 'Chrome Edition · TCP/MIDI',defaultIp: '192.168.1.72', port: 51325, proto: 'TCP/MIDI', grp: 'ah',    short: 'Qu-24', pic: 'Qu-24',       ready: false, saved: true },
    { id: 'dlive', name: 'A&H dLive',      sub: '128-Ch MixRack · TCP/MIDI',defaultIp: '192.168.1.75', port: 51325, proto: 'TCP/MIDI', grp: 'ah',    short: 'dLive', pic: 'dLive',       ready: false, saved: false },
    { id: 'demo',  name: 'DEMO / OFFLINE', sub: 'Sahne Öncesi Hazırlık',    defaultIp: '127.0.0.1',    port: 10024, proto: 'LOCAL',    grp: 'saved', short: 'DEMO',  pic: 'OFFLINE DSP', ready: true,  saved: true },
  ],
  register(id, driver) {
    this._map[id] = driver;
  },
  get(id) {
    return this._map[id] || this._map.xr18 || null;
  },
  getProfile(id) {
    return this.profiles.find(p => p.id === id) || this.profiles[0];
  }
};
})();
