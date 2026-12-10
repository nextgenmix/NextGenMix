/* =========================================================
   NEXTGEN MIX · modules/license.js
   Çevrimdışı Cihaz-Kilitli Kriptografik Lisans Doğrulama (ECDSA P-256)
   - Android'de window.NativeLicense (ANDROID_ID + Java SHA256withECDSA + SharedPreferences)
   - Masaüstü tarayıcıda Web Crypto (crypto.subtle) + localStorage (test edilebilir)
   - Süreli (YYYY-MM-DD) veya Süresiz (LIFETIME) + Paket (XR18 / PRO) + Saat geriye alma koruması
   - İsteğe bağlı çevrimiçi iptal listesi (internetsiz sahnede asla engellemez)
   ========================================================= */
(() => {
'use strict';
const NG = (window.NG = window.NG || {});

// MainActivity.java ile birebir aynı ECDSA P-256 Public Key (SPKI DER Base64)
const PUBLIC_KEY_SPKI_B64 =
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEb9eVqQhy7MTHAZ1IUQr6U7DNNGAHbfP4Z4dybcj9BlfnrdSfvDFzRbWtpJp2mvwo1IhOjFFHVaZXwC2LIb9dHA==';

// İleride uzaktan iptal listesi (ör: GitHub Gist / web sitenizde ["L1A2B3C4"] JSON) bağlamak isterseniz URL yazabilirsiniz:
const REVOCATION_URL = '';

const LS_TOKEN = 'ngmix_lic_token_v1';
const LS_LAST_SEEN = 'ngmix_lic_lastseen_v1';
const LS_DEMO_DEV = 'ngmix_demo_devcode_v1';
const LS_REVOKED = 'ngmix_lic_revoked_v1';

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64UrlToBytes(str) {
  let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return b64ToBytes(s);
}

function b64UrlToUtf8(str) {
  const bytes = b64UrlToBytes(str);
  return new TextDecoder('utf-8').decode(bytes);
}

let cachedWebPubKey = null;
async function verifyWebCrypto(payloadB64, sigB64Url) {
  if (!window.crypto || !window.crypto.subtle) return false;
  try {
    if (!cachedWebPubKey) {
      cachedWebPubKey = await window.crypto.subtle.importKey(
        'spki',
        b64ToBytes(PUBLIC_KEY_SPKI_B64),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
    }
    const sigBytes = b64UrlToBytes(sigB64Url);
    if (sigBytes.length !== 64) return false;
    const data = new TextEncoder().encode(payloadB64);
    return await window.crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      cachedWebPubKey,
      sigBytes,
      data
    );
  } catch (e) {
    console.warn('[NG License] WebCrypto verify err:', e);
    return false;
  }
}

function getDemoDeviceCode() {
  try {
    let code = localStorage.getItem(LS_DEMO_DEV);
    if (code && /^NGM-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) return code;
    const rnd = new Uint8Array(4);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(rnd);
    else for (let i = 0; i < 4; i++) rnd[i] = Math.floor(Math.random() * 256);
    const hex = Array.from(rnd).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('');
    code = `NGM-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
    localStorage.setItem(LS_DEMO_DEV, code);
    return code;
  } catch (_) {
    return 'NGM-DEMO-0001';
  }
}

function getEffectiveNowMs() {
  const now = Date.now();
  if (window.NativeLicense && typeof window.NativeLicense.touchLastSeenEpoch === 'function') {
    try {
      const nativeMax = Number(window.NativeLicense.touchLastSeenEpoch()) || now;
      return Math.max(now, nativeMax);
    } catch (_) {}
  }
  try {
    const prev = Number(localStorage.getItem(LS_LAST_SEEN) || 0);
    const maxTs = Math.max(now, prev);
    if (maxTs !== prev) localStorage.setItem(LS_LAST_SEEN, String(maxTs));
    return maxTs;
  } catch (_) {
    return now;
  }
}

function loadStoredToken() {
  if (window.NativeLicense && typeof window.NativeLicense.loadLicense === 'function') {
    try {
      const t = window.NativeLicense.loadLicense();
      if (t) return String(t).trim();
    } catch (_) {}
  }
  try {
    return String(localStorage.getItem(LS_TOKEN) || '').trim();
  } catch (_) {
    return '';
  }
}

function saveStoredToken(token) {
  const clean = String(token || '').trim();
  if (window.NativeLicense && typeof window.NativeLicense.saveLicense === 'function') {
    try { window.NativeLicense.saveLicense(clean); } catch (_) {}
  }
  try {
    if (clean) localStorage.setItem(LS_TOKEN, clean);
    else localStorage.removeItem(LS_TOKEN);
  } catch (_) {}
}

function clearStoredToken() {
  if (window.NativeLicense && typeof window.NativeLicense.clearLicense === 'function') {
    try { window.NativeLicense.clearLicense(); } catch (_) {}
  }
  try { localStorage.removeItem(LS_TOKEN); } catch (_) {}
}

function getRevokedSet() {
  try {
    const raw = localStorage.getItem(LS_REVOKED);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch (_) {
    return new Set();
  }
}

async function refreshRevocationList() {
  if (!REVOCATION_URL) return;
  try {
    const res = await fetch(REVOCATION_URL, { cache: 'no-store' });
    if (!res.ok) return;
    const arr = await res.json();
    if (Array.isArray(arr)) {
      localStorage.setItem(LS_REVOKED, JSON.stringify(arr));
      await NG.License.refresh();
    }
  } catch (_) {
    // İnternet yoksa sessizce geç — sahnede asla sorun çıkarmaz
  }
}

NG.License = {
  ready: false,
  deviceCode: 'NGM-0000-0000',
  isAndroidNative: false,
  status: 'UNLICENSED', // 'VALID' | 'UNLICENSED' | 'EXPIRED' | 'INVALID' | 'REVOKED' | 'WRONG_DEVICE'
  reason: 'Lisans girilmedi (Demo modu açık)',
  token: '',
  info: null, // { id, deviceCode, tier, expiry, name, daysLeft }
  _listeners: [],

  on(fn) {
    this._listeners.push(fn);
    return () => { this._listeners = this._listeners.filter((f) => f !== fn); };
  },
  _emit() {
    for (let i = 0; i < this._listeners.length; i++) {
      try { this._listeners[i](this.getSummary()); } catch (_) {}
    }
  },

  getDeviceCode() {
    if (window.NativeLicense && typeof window.NativeLicense.getDeviceCode === 'function') {
      try {
        this.isAndroidNative = true;
        return String(window.NativeLicense.getDeviceCode()).trim().toUpperCase();
      } catch (_) {}
    }
    this.isAndroidNative = false;
    return getDemoDeviceCode();
  },

  async verifyToken(rawToken) {
    const clean = String(rawToken || '').trim().replace(/\s+/g, '');
    if (!clean) {
      return { ok: false, status: 'UNLICENSED', reason: 'Lisans girilmedi (Demo modu açık)', info: null };
    }
    if (!clean.startsWith('NGM1-')) {
      return { ok: false, status: 'INVALID', reason: 'Lisans kodu NGM1- ile başlamalıdır', info: null };
    }
    const body = clean.slice(5);
    const dotIdx = body.indexOf('.');
    if (dotIdx <= 0) {
      return { ok: false, status: 'INVALID', reason: 'Lisans kodu eksik veya bozuk', info: null };
    }
    const payloadB64 = body.slice(0, dotIdx);
    const sigB64Url = body.slice(dotIdx + 1);

    // 1. Kriptografik ECDSA P-256 imza doğrulama
    let sigOk = false;
    if (window.NativeLicense && typeof window.NativeLicense.verifySignature === 'function') {
      try {
        sigOk = Boolean(window.NativeLicense.verifySignature(payloadB64, sigB64Url));
      } catch (_) {
        sigOk = false;
      }
    } else {
      sigOk = await verifyWebCrypto(payloadB64, sigB64Url);
    }
    if (!sigOk) {
      return { ok: false, status: 'INVALID', reason: 'Geçersiz dijital imza! Kod sahte veya bozuk.', info: null };
    }

    // 2. Payload çözme
    let payload;
    try {
      payload = JSON.parse(b64UrlToUtf8(payloadB64));
    } catch (_) {
      return { ok: false, status: 'INVALID', reason: 'Lisans içeriği okunamadı', info: null };
    }

    const myDev = this.deviceCode || this.getDeviceCode();
    const licDev = String(payload.d || '').toUpperCase();
    if (licDev !== '*' && licDev !== myDev) {
      return {
        ok: false,
        status: 'WRONG_DEVICE',
        reason: `Bu lisans başka bir cihaza (${licDev}) kayıtlıdır`,
        info: null
      };
    }

    // 3. İptal listesi kontrolü (varsa)
    const revoked = getRevokedSet();
    if (payload.id && revoked.has(String(payload.id))) {
      return { ok: false, status: 'REVOKED', reason: 'Bu lisans geliştirici tarafından iptal edilmiştir', info: null };
    }

    // 4. Süre & Saat geriye alma koruması
    const exp = String(payload.e || 'LIFETIME').toUpperCase();
    let daysLeft = null;
    if (exp !== 'LIFETIME') {
      const expMs = Date.parse(exp + 'T23:59:59Z');
      if (Number.isNaN(expMs)) {
        return { ok: false, status: 'INVALID', reason: 'Lisans tarih formatı geçersiz', info: null };
      }
      const effNow = getEffectiveNowMs();
      if (effNow > expMs) {
        return {
          ok: false,
          status: 'EXPIRED',
          reason: `Lisans süresi ${exp} tarihinde doldu`,
          info: { id: payload.id || '', deviceCode: licDev, tier: payload.t || 'PRO', expiry: exp, name: payload.n || '', daysLeft: 0 }
        };
      }
      daysLeft = Math.max(1, Math.ceil((expMs - effNow) / 86400000));
    }

    const info = {
      id: payload.id || '',
      deviceCode: licDev,
      tier: String(payload.t || 'PRO').toUpperCase(),
      expiry: exp,
      name: String(payload.n || 'Lisanslı Kullanıcı'),
      daysLeft
    };
    return { ok: true, status: 'VALID', reason: 'Lisans doğrulandı · Aktif', info };
  },

  async activate(rawToken) {
    this.deviceCode = this.getDeviceCode();
    const res = await this.verifyToken(rawToken);
    if (res.ok) {
      const clean = String(rawToken || '').trim().replace(/\s+/g, '');
      saveStoredToken(clean);
      this.token = clean;
      this.status = res.status;
      this.reason = res.reason;
      this.info = res.info;
      this._emit();
    }
    return res;
  },

  clear() {
    clearStoredToken();
    this.token = '';
    this.status = 'UNLICENSED';
    this.reason = 'Lisans kaldırıldı (Demo modu açık)';
    this.info = null;
    this._emit();
  },

  isValidFor(driverId) {
    if (!driverId || driverId === 'demo') return true;
    if (NG.DevTest && typeof NG.DevTest.isBypassActive === 'function' && NG.DevTest.isBypassActive()) return true;
    if (this.status !== 'VALID' || !this.info) return false;
    const tier = this.info.tier;
    if (tier === 'PRO' || tier === 'ALL') return true;
    if (tier === 'XR18' && (driverId === 'xr18' || driverId === 'mr18')) return true;
    return tier.toLowerCase() === String(driverId).toLowerCase();
  },

  getSummary() {
    return {
      ready: this.ready,
      deviceCode: this.deviceCode,
      isAndroidNative: this.isAndroidNative,
      status: this.status,
      reason: this.reason,
      info: this.info
    };
  },

  async refresh() {
    this.deviceCode = this.getDeviceCode();
    const stored = loadStoredToken();
    this.token = stored;
    const res = await this.verifyToken(stored);
    this.status = res.status;
    this.reason = res.reason;
    this.info = res.info;
    this.ready = true;
    this._emit();
    return res;
  },

  async init() {
    await this.refresh();
    refreshRevocationList();
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => NG.License.init());
} else {
  NG.License.init();
}
})();
