/* =========================================================
   NEXTGEN MIX · modules/dev-scraper/qu24-proxy-wizard.js
   [GEÇİCİ GELİŞTİRİCİ EKLENTİSİ — QU-24 TCP PROXY KAZIMA SİHİRBAZI]
   - iPad (Qu-Pad) <-> Android (TCP 51325) <-> Qu-24 (TCP 51325)
   - Arka plan Ping (0xFE/0xF8) & VU Metre otomatik filtreleme
   - SysEx (F0 ... F7) ve NRPN (CC 99/98/6/38) ayrıştırıcı
   - 3 Adımlı İnteraktif Yönlendirme Sihirbazı + Otomatik Etiketleme
   - Doğrudan NextGen Mix sürücüsünde kullanılabilir .JSON dışa aktarım
   ========================================================= */
(() => {
  'use strict';
  const NG = (window.NG = window.NG || {});

  const FX_BURST_MS = 650;       // Aynı FX seçiminin alt paketlerini gruplama penceresi
  const POT_SETTLE_MS = 1200;    // Potans hareketi durunca otomatik sonraki potansa geçiş süresi

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bytesToHex(arr, limit = 64) {
    if (!arr || !arr.length) return '';
    const n = Math.min(limit, arr.length);
    let out = '';
    for (let i = 0; i < n; i++) {
      if (i) out += ' ';
      out += (arr[i] & 0xFF).toString(16).padStart(2, '0').toUpperCase();
    }
    if (arr.length > limit) out += ` ... (+${arr.length - limit}B)`;
    return out;
  }

  function bytesToFullHex(arr) {
    if (!arr || !arr.length) return '';
    const out = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      out[i] = (arr[i] & 0xFF).toString(16).padStart(2, '0').toUpperCase();
    }
    return out.join(' ');
  }

  function base64ToUint8(b64) {
    const bin = atob(b64 || '');
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i) & 0xFF;
    return u8;
  }

  function detectDefaultQu24Ip() {
    try {
      const br = NG.MixerBridge;
      if (br && br.host && br.driverId === 'qu24') return br.host;
      const saved = JSON.parse(localStorage.getItem('ngmix_bridge_v2') || 'null');
      if (saved && saved.host) return saved.host;
    } catch (_) {}
    return '192.168.1.70';
  }

  function getCapQuProxy() {
    try {
      const cap = window.Capacitor;
      if (cap && cap.Plugins && cap.Plugins.QuProxy && typeof cap.Plugins.QuProxy.startProxy === 'function') {
        return cap.Plugins.QuProxy;
      }
    } catch (_) {}
    return null;
  }

  function isAndroidNativeEnv() {
    try {
      const cap = window.Capacitor;
      if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) return true;
    } catch (_) {}
    return !!(window.NativeUdp || window.NativeTcp);
  }

  function getLocalDeviceIp() {
    try {
      if (window.NativeTcpProxy && typeof window.NativeTcpProxy.getLocalIp === 'function') {
        const ip = String(window.NativeTcpProxy.getLocalIp() || '').trim();
        if (ip && ip !== '0.0.0.0') return ip;
      }
    } catch (_) {}
    return '192.168.1.100';
  }

  function hasNativeProxy() {
    return !!(getCapQuProxy() || (window.NativeTcpProxy && typeof window.NativeTcpProxy.startProxy === 'function'));
  }

  /* ---------------- MIDI / SysEx / NRPN Stream Parser ---------------- */
  function createMidiStreamParser(onMessage, onFiltered) {
    let inSysEx = false;
    let sysExBuf = [];
    let runningStatus = 0;
    let msgBuf = [];
    let expectedLen = 0;

    // NRPN birleştirici (kanal başına)
    const nrpnState = {}; // ch -> { msb, lsb, dataMsb, dataLsb, raw: [] }

    function isQuMeterOrPingSysEx(buf) {
      // Qu-24 SysEx Header: F0 00 00 1A 50 11 01 00 <cmd> ... F7
      if (buf.length < 10) return false;
      if (buf[1] === 0x00 && buf[2] === 0x00 && buf[3] === 0x1A && buf[4] === 0x50 && buf[5] === 0x11) {
        const cmd = buf[8];
        // 0x04 / 0x12: periyodik VU metre / LED akışı; 0x00 (kısa 10B): boş keep-alive ping
        if (cmd === 0x04 || cmd === 0x12) return 'meter';
        if (cmd === 0x00 && buf.length <= 10) return 'ping';
      }
      return false;
    }

    function flushCompleteChannelMsg(bytes) {
      const status = bytes[0];
      const hi = status & 0xF0;
      const ch = status & 0x0F;

      // Control Change -> NRPN (99=0x63, 98=0x62, 6=0x06, 38=0x26) birleştir
      if (hi === 0xB0 && bytes.length === 3) {
        const cc = bytes[1];
        const val = bytes[2];
        if (cc === 99) {
          nrpnState[ch] = { msb: val, lsb: null, dataMsb: null, dataLsb: null, raw: bytes.slice() };
          return;
        }
        if (cc === 98 && nrpnState[ch]) {
          nrpnState[ch].lsb = val;
          nrpnState[ch].raw.push(...bytes);
          return;
        }
        if (cc === 6 && nrpnState[ch] && nrpnState[ch].lsb != null) {
          nrpnState[ch].dataMsb = val;
          nrpnState[ch].raw.push(...bytes);
          // Bazı Qu-24 NRPN komutları 3-CC (99,98,6) veya 4-CC (99,98,6,38) olur;
          // 4. CC gelmezse de hemen anlamlı NRPN olarak yayınla, 38 gelirse güncelle.
          const st = nrpnState[ch];
          onMessage({
            type: 'NRPN',
            ch,
            msb: st.msb,
            lsb: st.lsb,
            valMsb: st.dataMsb,
            valLsb: 0,
            val14: (st.dataMsb << 7),
            bytes: st.raw.slice(),
            summary: `NRPN CH${ch + 1} [${st.msb.toString(16).padStart(2, '0').toUpperCase()}:${st.lsb.toString(16).padStart(2, '0').toUpperCase()}] = ${st.dataMsb}`
          });
          return;
        }
        if (cc === 38 && nrpnState[ch] && nrpnState[ch].dataMsb != null) {
          const st = nrpnState[ch];
          st.dataLsb = val;
          st.raw.push(...bytes);
          const v14 = (st.dataMsb << 7) | (val & 0x7F);
          onMessage({
            type: 'NRPN',
            ch,
            msb: st.msb,
            lsb: st.lsb,
            valMsb: st.dataMsb,
            valLsb: val,
            val14: v14,
            isLsbUpdate: true,
            bytes: st.raw.slice(),
            summary: `NRPN CH${ch + 1} [${st.msb.toString(16).padStart(2, '0').toUpperCase()}:${st.lsb.toString(16).padStart(2, '0').toUpperCase()}] = ${st.dataMsb}:${val} (${v14})`
          });
          nrpnState[ch] = null;
          return;
        }
        // Sıradan CC (NRPN dışı)
        onMessage({
          type: 'CC',
          ch,
          cc,
          val,
          bytes: bytes.slice(),
          summary: `CC CH${ch + 1} #${cc} = ${val}`
        });
        return;
      }

      if (hi === 0xC0 && bytes.length === 2) {
        onMessage({
          type: 'PC',
          ch,
          program: bytes[1],
          bytes: bytes.slice(),
          summary: `Program Change CH${ch + 1} -> #${bytes[1]}`
        });
        return;
      }

      if ((hi === 0x90 || hi === 0x80) && bytes.length === 3) {
        onMessage({
          type: hi === 0x90 ? 'NOTE_ON' : 'NOTE_OFF',
          ch,
          note: bytes[1],
          vel: bytes[2],
          bytes: bytes.slice(),
          summary: `${hi === 0x90 ? 'NoteOn' : 'NoteOff'} CH${ch + 1} N=${bytes[1]} V=${bytes[2]}`
        });
      }
    }

    return {
      reset() {
        inSysEx = false;
        sysExBuf = [];
        runningStatus = 0;
        msgBuf = [];
        expectedLen = 0;
        Object.keys(nrpnState).forEach(k => delete nrpnState[k]);
      },
      feed(u8) {
        for (let i = 0; i < u8.length; i++) {
          const b = u8[i] & 0xFF;

          // System Real-Time (0xF8..0xFF): Active Sensing (0xFE) & Clock (0xF8) anında filtrele
          if (b >= 0xF8) {
            if (b === 0xFE || b === 0xF8) onFiltered('ping');
            continue;
          }

          // SysEx başlangıcı (0xF0)
          if (b === 0xF0) {
            inSysEx = true;
            sysExBuf = [0xF0];
            runningStatus = 0;
            msgBuf = [];
            expectedLen = 0;
            continue;
          }

          // SysEx bitişi (0xF7)
          if (b === 0xF7) {
            if (inSysEx) {
              sysExBuf.push(0xF7);
              const filterKind = isQuMeterOrPingSysEx(sysExBuf);
              if (filterKind) {
                onFiltered(filterKind);
              } else {
                const cmdByte = sysExBuf.length > 8 ? sysExBuf[8] : null;
                onMessage({
                  type: 'SYSEX',
                  bytes: sysExBuf.slice(),
                  len: sysExBuf.length,
                  cmdByte,
                  summary: `SysEx (${sysExBuf.length}B${cmdByte != null ? ` · cmd 0x${cmdByte.toString(16).padStart(2, '0').toUpperCase()}` : ''})`
                });
              }
            }
            inSysEx = false;
            sysExBuf = [];
            continue;
          }

          if (inSysEx) {
            if (b & 0x80) {
              // Beklenmedik status baytı SysEx'i sonlandırır
              inSysEx = false;
              sysExBuf = [];
            } else {
              if (sysExBuf.length < 65536) sysExBuf.push(b);
              continue;
            }
          }

          // Kanal status baytları (0x80..0xEF)
          if (b >= 0x80 && b <= 0xEF) {
            runningStatus = b;
            msgBuf = [b];
            const hi = b & 0xF0;
            expectedLen = (hi === 0xC0 || hi === 0xD0) ? 2 : 3;
            continue;
          }

          // Diğer system common (0xF1..0xF6)
          if (b >= 0xF1 && b <= 0xF6) {
            runningStatus = 0;
            msgBuf = [];
            expectedLen = 0;
            continue;
          }

          // Data baytı (0x00..0x7F)
          if (runningStatus) {
            if (!msgBuf.length) msgBuf.push(runningStatus);
            msgBuf.push(b);
            if (msgBuf.length >= expectedLen) {
              flushCompleteChannelMsg(msgBuf);
              msgBuf = [];
            }
          }
        }
      }
    };
  }

  /* ---------------- Sihirbaz State ---------------- */
  const wiz = {
    qu24Ip: detectDefaultQu24Ip(),
    localIp: getLocalDeviceIp(),
    listenPort: 51325,
    targetPort: 51325,
    filterMeters: true,
    proxyStarting: false,
    proxyRunning: false,
    proxyBackend: 'none', // 'capacitor' | 'legacy' | 'demo' | 'none'
    clientConnected: false,
    upstreamConnected: false,
    clientIp: '',
    statusMsg: 'Proxy hazır. Hedef Qu-24 IP adresini doğrulayıp başlatın.',
    errorMsg: '',

    // Adımlar: 'wait_connect' | 'fx_select' | 'param_calib' | 'done'
    step: 'wait_connect',
    flashOkMsg: '',
    flashTimer: null,

    // Sayaçlar
    filteredPings: 0,
    filteredMeters: 0,
    totalCaptured: 0,
    seq: 0,

    // Adım 1: State Dump
    stateDump: {
      captured: false,
      ts: null,
      packets: []
    },

    // Adım 2: FX Seçimleri
    fxSelections: [],         // [{ tag: 'FX_SECIM_1', index: 1, ts, lastTs, packets: [...] }]
    activeFxBurstTs: 0,

    // Adım 3: Potans Kalibrasyonu
    potIndex: 1,
    currentPot: null,         // { tag, potIndex, ts, paramKey, type, minVal, maxVal, firstHex, lastHex, packets: [] }
    potSettleTimer: null,
    paramCalibrations: [],    // Tamamlanan potanslar

    // Kronolojik kayıt
    timeline: [],             // [{ seq, ts, stepTag, dir, type, summary, hex, parsed }]

    // Demo simülasyon sayacı
    demoFxIdx: 0,
    renderCb: null
  };

  let parserC2S = null;
  let parserS2C = null;

  function triggerRender() {
    if (typeof wiz.renderCb === 'function') wiz.renderCb();
  }

  function showGreenFlash(msg, durationMs = 2400) {
    wiz.flashOkMsg = msg;
    if (wiz.flashTimer) clearTimeout(wiz.flashTimer);
    wiz.flashTimer = setTimeout(() => {
      wiz.flashOkMsg = '';
      wiz.flashTimer = null;
      triggerRender();
    }, durationMs);
    triggerRender();
  }

  function extractNumericVal(msg) {
    if (!msg) return null;
    if (msg.type === 'NRPN') return msg.val14 != null ? msg.val14 : msg.valMsb;
    if (msg.type === 'CC') return msg.val;
    if (msg.type === 'PC') return msg.program;
    if (msg.type === 'SYSEX' && Array.isArray(msg.bytes) && msg.bytes.length >= 3) {
      // Son veri baytını (F7 öncesi) değer göstergesi olarak al
      return msg.bytes[msg.bytes.length - 2];
    }
    return null;
  }

  function extractParamKey(msg) {
    if (!msg) return 'UNKNOWN';
    if (msg.type === 'NRPN') {
      return `NRPN_CH${msg.ch + 1}_${msg.msb.toString(16).padStart(2, '0').toUpperCase()}_${msg.lsb.toString(16).padStart(2, '0').toUpperCase()}`;
    }
    if (msg.type === 'CC') return `CC_CH${msg.ch + 1}_${msg.cc}`;
    if (msg.type === 'SYSEX' && Array.isArray(msg.bytes)) {
      const head = msg.bytes.slice(0, Math.min(11, msg.bytes.length - 1));
      return `SYSEX_${bytesToFullHex(head).replace(/\s+/g, '_')}`;
    }
    return msg.type;
  }

  function pushTimeline(stepTag, dir, msg) {
    wiz.seq += 1;
    wiz.totalCaptured += 1;
    const entry = {
      seq: wiz.seq,
      ts: new Date().toISOString().slice(11, 23),
      stepTag,
      dir,
      type: msg.type,
      summary: msg.summary,
      hex: bytesToFullHex(msg.bytes),
      hexShort: bytesToHex(msg.bytes, 24),
      parsed: msg.type === 'NRPN'
        ? { ch: msg.ch, msb: msg.msb, lsb: msg.lsb, valMsb: msg.valMsb, valLsb: msg.valLsb, val14: msg.val14 }
        : (msg.type === 'PC' ? { ch: msg.ch, program: msg.program } : null)
    };
    wiz.timeline.push(entry);
    if (wiz.timeline.length > 1500) wiz.timeline.shift();
    return entry;
  }

  function commitCurrentPot(autoTriggered) {
    if (wiz.potSettleTimer) {
      clearTimeout(wiz.potSettleTimer);
      wiz.potSettleTimer = null;
    }
    if (!wiz.currentPot || !wiz.currentPot.packets.length) return false;
    const donePot = wiz.currentPot;
    wiz.paramCalibrations.push(donePot);
    wiz.currentPot = null;
    const completedNum = wiz.potIndex;
    wiz.potIndex += 1;
    showGreenFlash(
      autoTriggered
        ? `✓ POTANS ${completedNum} ALGILANDI (${donePot.minVal ?? '-'} → ${donePot.maxVal ?? '-'})! Potans ${wiz.potIndex} için hazırsınız.`
        : `✓ POTANS ${completedNum} kaydedildi. Potans ${wiz.potIndex} bekleniyor.`
    );
    return true;
  }

  function handleParsedPacket(dir, msg) {
    const now = Date.now();

    // ADIM 1: Bağlantı Bekleniyor -> İlk State Dump yakalandığı an Adım 2'ye otomatik geç
    if (wiz.step === 'wait_connect') {
      const entry = pushTimeline('STATE_DUMP', dir, msg);
      wiz.stateDump.packets.push(entry);
      if (!wiz.stateDump.captured) {
        const isDumpLike = (dir === 's2c' && (msg.type === 'SYSEX' || wiz.stateDump.packets.length >= 2))
          || (msg.type === 'SYSEX' && msg.bytes.length >= 12);
        if (isDumpLike) {
          wiz.stateDump.captured = true;
          wiz.stateDump.ts = new Date().toISOString();
          wiz.step = 'fx_select';
          wiz.activeFxBurstTs = 0;
          showGreenFlash('✓ iPad bağlantısı ve ilk State Dump yakalandı! Adım 2: Efekt Seçimine geçildi.', 3200);
          return;
        }
      }
      triggerRender();
      return;
    }

    // ADIM 2: FX Seçimi -> iPad'den (c2s) veya karşılıklı gelen her yeni efekt değişimini FX_SECIM_N olarak etiketle
    if (wiz.step === 'fx_select') {
      // Başlangıç State Dump'ın kuyruk paketleri (s2c) ilk 1.2 sn içinde gelebilir; onları STATE_DUMP'a ekle
      if (dir === 's2c' && wiz.fxSelections.length === 0 && wiz.stateDump.ts && (now - Date.parse(wiz.stateDump.ts)) < 1200) {
        const dumpEntry = pushTimeline('STATE_DUMP', dir, msg);
        wiz.stateDump.packets.push(dumpEntry);
        triggerRender();
        return;
      }

      const lastFx = wiz.fxSelections.length ? wiz.fxSelections[wiz.fxSelections.length - 1] : null;
      const withinBurst = lastFx && (now - lastFx.lastTs) <= FX_BURST_MS;

      if (withinBurst) {
        const entry = pushTimeline(lastFx.tag, dir, msg);
        lastFx.packets.push(entry);
        lastFx.lastTs = now;
      } else if (dir === 'c2s' || !lastFx) {
        const nextIdx = wiz.fxSelections.length + 1;
        const tag = `FX_SECIM_${nextIdx}`;
        const entry = pushTimeline(tag, dir, msg);
        wiz.fxSelections.push({
          tag,
          index: nextIdx,
          ts: entry.ts,
          lastTs: now,
          primaryType: msg.type,
          primaryHex: entry.hex,
          summary: msg.summary,
          packets: [entry]
        });
        showGreenFlash(`✓ ${tag} yakalandı! 2 saniye bekleyip sıradaki efekti seçin.`, 1700);
        return;
      } else {
        // s2c yanıtını son FX seçimine iliştir
        const entry = pushTimeline(lastFx.tag, dir, msg);
        lastFx.packets.push(entry);
        lastFx.lastTs = now;
      }
      triggerRender();
      return;
    }

    // ADIM 3: Parametre Kalibrasyonu (Potans 1, 2, 3...)
    if (wiz.step === 'param_calib') {
      // Yalnızca iPad -> Qu-24 komutlarını (veya c2s sonrası ilk yankıyı) potans olarak kaydet
      if (dir === 's2c' && !wiz.currentPot) {
        return;
      }
      const tag = `POTANS_${wiz.potIndex}_MIN_MAX`;
      const entry = pushTimeline(tag, dir, msg);
      const numVal = extractNumericVal(msg);
      const pKey = extractParamKey(msg);

      if (!wiz.currentPot) {
        wiz.currentPot = {
          tag,
          potIndex: wiz.potIndex,
          ts: entry.ts,
          type: msg.type,
          paramKey: pKey,
          minVal: numVal,
          maxVal: numVal,
          firstHex: entry.hex,
          lastHex: entry.hex,
          packets: [entry]
        };
      } else {
        // Aynı NRPN 4. bayt güncellemesi ise bir önceki kaydı zenginleştir
        wiz.currentPot.packets.push(entry);
        wiz.currentPot.lastHex = entry.hex;
        if (numVal != null) {
          if (wiz.currentPot.minVal == null || numVal < wiz.currentPot.minVal) wiz.currentPot.minVal = numVal;
          if (wiz.currentPot.maxVal == null || numVal > wiz.currentPot.maxVal) wiz.currentPot.maxVal = numVal;
        }
      }

      // En az 2 paket veya farklı Min/Max değeri görüldüğünde 1.2 sn hareketsizlik sonrası otomatik sonraki potansa geç
      if (wiz.potSettleTimer) clearTimeout(wiz.potSettleTimer);
      const hasRange = wiz.currentPot.minVal != null && wiz.currentPot.maxVal != null && wiz.currentPot.minVal !== wiz.currentPot.maxVal;
      if (hasRange || wiz.currentPot.packets.length >= 2) {
        wiz.potSettleTimer = setTimeout(() => {
          commitCurrentPot(true);
        }, POT_SETTLE_MS);
      }
      triggerRender();
      return;
    }

    // Sihirbaz tamamlandıktan sonra gelen ek paketler
    pushTimeline('POST_CAPTURE', dir, msg);
    triggerRender();
  }

  function ensureParsers() {
    if (!parserC2S) {
      parserC2S = createMidiStreamParser(
        msg => handleParsedPacket('c2s', msg),
        kind => {
          if (kind === 'meter') wiz.filteredMeters += 1;
          else wiz.filteredPings += 1;
        }
      );
    }
    if (!parserS2C) {
      parserS2C = createMidiStreamParser(
        msg => handleParsedPacket('s2c', msg),
        kind => {
          if (kind === 'meter') wiz.filteredMeters += 1;
          else wiz.filteredPings += 1;
        }
      );
    }
  }

  /* ---------------- Android Native Callbacks (Capacitor QuProxy + Legacy) ---------------- */
  let capListenersAttached = false;
  let statusSyncedOnce = false;

  function applyProxyState(st, info, extra) {
    wiz.errorMsg = '';
    if (extra && extra.localIp && extra.localIp !== '0.0.0.0') {
      wiz.localIp = extra.localIp;
    }
    if (st === 'listening') {
      wiz.proxyStarting = false;
      wiz.proxyRunning = true;
      wiz.clientConnected = false;
      wiz.upstreamConnected = false;
      if (!extra || !extra.localIp) wiz.localIp = getLocalDeviceIp();
      wiz.statusMsg = `Native TCP 0.0.0.0:${wiz.listenPort} dinleniyor: ${info}`;
    } else if (st === 'client_connected') {
      wiz.clientConnected = true;
      wiz.clientIp = (extra && extra.clientIp) || info || 'iPad';
      wiz.statusMsg = `iPad bağlandı (${wiz.clientIp}), Qu-24 köprüsü kuruluyor...`;
    } else if (st === 'upstream_connected') {
      wiz.clientConnected = true;
      wiz.upstreamConnected = true;
      if (extra && extra.clientIp) wiz.clientIp = extra.clientIp;
      wiz.statusMsg = `Köprü aktif: ${info} · İlk State Dump bekleniyor...`;
    } else if (st === 'client_disconnected') {
      const rem = extra && typeof extra.activeClients === 'number' ? extra.activeClients : 0;
      if (rem <= 0) {
        wiz.clientConnected = false;
        wiz.upstreamConnected = false;
        wiz.statusMsg = 'iPad/Qu-24 bağlantısı temizçe kapandı. Yeni bağlantı bekleniyor...';
      }
    } else if (st === 'stopped') {
      wiz.proxyStarting = false;
      wiz.proxyRunning = false;
      wiz.clientConnected = false;
      wiz.upstreamConnected = false;
      wiz.statusMsg = 'Proxy durduruldu ve 51325 portu serbest bırakıldı.';
    } else if (st === 'error') {
      wiz.proxyStarting = false;
      wiz.errorMsg = info || 'Bilinmeyen proxy hatası';
      wiz.statusMsg = `Hata: ${wiz.errorMsg}`;
    }
    triggerRender();
  }

  function handleIncomingNativeChunk(dir, b64, fPings, fMeters, port) {
    let statsChanged = false;
    if (typeof fPings === 'number' && fPings > 0) {
      wiz.filteredPings += fPings;
      statsChanged = true;
    }
    if (typeof fMeters === 'number' && fMeters > 0) {
      wiz.filteredMeters += fMeters;
      statsChanged = true;
    }
    if (b64) {
      try {
        const u8 = base64ToUint8(b64);
        if (u8.length > 0) {
          if (port === 51326) {
            // 51326 Qu Native Binary akışı — 51325 MIDI ayrıştırıcısını bozmadan doğrudan kaydet
            handleParsedPacket(dir, {
              type: 'QU_51326',
              bytes: Array.from(u8),
              len: u8.length,
              summary: `Qu Native 51326 (${u8.length}B)`
            });
          } else {
            ensureParsers();
            if (dir === 'c2s') parserC2S.feed(u8);
            else parserS2C.feed(u8);
          }
        }
      } catch (e) {
        console.warn('[Qu24ProxyWizard] decode error:', e);
      }
    } else if (statsChanged) {
      triggerRender();
    }
  }

  function ensureCapListeners() {
    if (capListenersAttached) return;
    const plugin = getCapQuProxy();
    if (!plugin || typeof plugin.addListener !== 'function') return;
    capListenersAttached = true;
    try {
      plugin.addListener('proxyState', ev => {
        if (!ev) return;
        applyProxyState(ev.state, ev.info, ev);
      });
      plugin.addListener('proxyData', ev => {
        if (!ev) return;
        handleIncomingNativeChunk(ev.dir, ev.base64, ev.filteredPings || 0, ev.filteredMeters || 0, ev.port || 51325);
      });
    } catch (e) {
      capListenersAttached = false;
      console.warn('[Qu24ProxyWizard] Capacitor listener error:', e);
    }
  }

  function syncNativeStatusOnce() {
    if (statusSyncedOnce) return;
    statusSyncedOnce = true;
    const plugin = getCapQuProxy();
    if (!plugin || typeof plugin.getStatus !== 'function') return;
    ensureCapListeners();
    plugin.getStatus().then(st => {
      if (!st) return;
      if (st.localIp && st.localIp !== '0.0.0.0') wiz.localIp = st.localIp;
      if (typeof st.filterMeters === 'boolean') wiz.filterMeters = st.filterMeters;
      if (st.running) {
        wiz.proxyBackend = 'capacitor';
        wiz.proxyRunning = true;
        wiz.clientConnected = (st.activeClients || 0) > 0;
        wiz.upstreamConnected = (st.activeClients || 0) > 0;
        if (st.clientIp) wiz.clientIp = st.clientIp;
        if (st.targetHost) wiz.qu24Ip = st.targetHost;
        wiz.statusMsg = `Native TCP 0.0.0.0:${st.listenPort || 51325} aktif → ${wiz.qu24Ip}:${st.targetPort || 51325}`;
      }
      triggerRender();
    }).catch(() => {});
  }

  window.onNativeTcpProxyState = function (st, info) {
    applyProxyState(st, info, null);
  };

  window.onNativeTcpProxyData = function (dir, b64, fPings, fMeters, port) {
    handleIncomingNativeChunk(dir, b64, fPings || 0, fMeters || 0, port || 51325);
  };

  /**
   * Otomatik Bağlantı Devri:
   * NG Mix ana mikser istemcisi o sırada doğrudan Qu-24'e bağlıysa bağlantıyı otomatik keser.
   */
  function disconnectDirectQu24IfNeeded() {
    let disconnectedDirect = false;
    try {
      const br = NG.MixerBridge;
      const isDirectQu = br && (br.driverId === 'qu24' || (NG.S && NG.S.mixer === 'qu24'))
        && (br.connected || br.mode === 'qu24' || br.mode === 'live' || (br._tcp && (br._tcp.isConnected() || br._tcp.isAuxConnected())));
      if (isDirectQu && typeof br.disconnect === 'function') {
        br.disconnect('Qu-24 TCP Proxy devri (tek oturum)');
        disconnectedDirect = true;
      }
    } catch (_) {}
    try {
      if (window.NativeTcp) {
        if (typeof window.NativeTcp.isConnected === 'function' && window.NativeTcp.isConnected()) {
          window.NativeTcp.disconnect();
          disconnectedDirect = true;
        }
        if (typeof window.NativeTcp.isAuxConnected === 'function' && window.NativeTcp.isAuxConnected()) {
          window.NativeTcp.disconnectAux();
          disconnectedDirect = true;
        }
      }
    } catch (_) {}
    if (disconnectedDirect) {
      NG.showToast && NG.showToast('🔌 Doğrudan Qu-24 oturumu kapatıldı, bağlantı Proxy’ye devrediliyor...');
    }
    return disconnectedDirect;
  }

  /* ---------------- Sihirbaz Kontrol İşlemleri ---------------- */
  async function startProxy() {
    if (wiz.proxyStarting) return;
    wiz.errorMsg = '';
    wiz.qu24Ip = (wiz.qu24Ip || '').trim();
    if (!wiz.qu24Ip) {
      wiz.errorMsg = 'Gerçek Qu-24 IP adresi boş olamaz.';
      triggerRender();
      return;
    }

    ensureParsers();
    parserC2S.reset();
    parserS2C.reset();

    // 1) Doğrudan Qu-24 bağlantısı varsa otomatik kes (temiz tek oturum)
    disconnectDirectQu24IfNeeded();

    const capPlugin = getCapQuProxy();
    if (capPlugin) {
      ensureCapListeners();
      wiz.proxyStarting = true;
      wiz.proxyBackend = 'capacitor';
      wiz.statusMsg = `Native TCP 0.0.0.0:${wiz.listenPort} açılıyor...`;
      triggerRender();
      try {
        const res = await capPlugin.startProxy({
          targetHost: wiz.qu24Ip,
          listenPort: wiz.listenPort,
          targetPort: wiz.targetPort,
          filterMeters: wiz.filterMeters
        });
        wiz.proxyStarting = false;
        if (res && res.ok) {
          if (res.localIp && res.localIp !== '0.0.0.0') wiz.localIp = res.localIp;
          wiz.proxyRunning = true;
          wiz.statusMsg = `Native TCP 0.0.0.0:${res.listenPort || wiz.listenPort} (${wiz.localIp}) → ${wiz.qu24Ip}:${res.targetPort || wiz.targetPort}`;
        } else {
          wiz.proxyRunning = false;
          wiz.errorMsg = (res && res.error) || 'Port 51325 açılamadı';
          wiz.statusMsg = `Hata: ${wiz.errorMsg}`;
        }
      } catch (err) {
        wiz.proxyStarting = false;
        wiz.proxyRunning = false;
        wiz.errorMsg = (err && (err.message || err.errorMessage)) || String(err || 'Proxy başlatılamadı');
        wiz.statusMsg = `Hata: ${wiz.errorMsg}`;
      }
      triggerRender();
      return;
    }

    if (window.NativeTcpProxy && typeof window.NativeTcpProxy.startProxy === 'function') {
      wiz.proxyBackend = 'legacy';
      wiz.localIp = getLocalDeviceIp();
      if (typeof window.NativeTcpProxy.setFilterMeters === 'function') {
        try { window.NativeTcpProxy.setFilterMeters(wiz.filterMeters); } catch (_) {}
      }
      const res = String(window.NativeTcpProxy.startProxy(wiz.qu24Ip, wiz.listenPort, wiz.targetPort) || '');
      if (res.startsWith('ERR:')) {
        wiz.proxyRunning = false;
        wiz.errorMsg = res.slice(4);
        wiz.statusMsg = `Hata: ${wiz.errorMsg}`;
      } else {
        wiz.proxyRunning = true;
        wiz.statusMsg = `Native TCP 0.0.0.0:${wiz.listenPort} (${wiz.localIp}) → ${wiz.qu24Ip}:${wiz.targetPort}`;
      }
      triggerRender();
      return;
    }

    if (isAndroidNativeEnv()) {
      wiz.proxyRunning = false;
      wiz.proxyBackend = 'none';
      wiz.errorMsg = 'Android native QuProxy eklentisi bulunamadı. Lütfen güncel APK derleyip yükleyin.';
      wiz.statusMsg = `Hata: ${wiz.errorMsg}`;
      triggerRender();
      return;
    }

    // Masaüstü tarayıcı DEMO modu
    wiz.proxyBackend = 'demo';
    wiz.proxyRunning = true;
    wiz.statusMsg = `DEMO Modu Aktif (${wiz.localIp}:${wiz.listenPort} → ${wiz.qu24Ip}:${wiz.targetPort}). Aşağıdaki simülasyon butonlarıyla test edebilirsiniz.`;
    triggerRender();
  }

  async function stopProxy() {
    if (wiz.potSettleTimer) {
      clearTimeout(wiz.potSettleTimer);
      wiz.potSettleTimer = null;
    }
    const capPlugin = getCapQuProxy();
    if (capPlugin && typeof capPlugin.stopProxy === 'function') {
      try { await capPlugin.stopProxy(); } catch (_) {}
    } else if (window.NativeTcpProxy && typeof window.NativeTcpProxy.stopProxy === 'function') {
      try { window.NativeTcpProxy.stopProxy(); } catch (_) {}
    }
    wiz.proxyStarting = false;
    wiz.proxyRunning = false;
    wiz.clientConnected = false;
    wiz.upstreamConnected = false;
    wiz.statusMsg = 'Proxy durduruldu ve 51325 portu serbest bırakıldı.';
    triggerRender();
  }

  function toggleFilterMeters() {
    wiz.filterMeters = !wiz.filterMeters;
    const capPlugin = getCapQuProxy();
    if (capPlugin && typeof capPlugin.setFilterMeters === 'function') {
      capPlugin.setFilterMeters({ enabled: wiz.filterMeters }).catch(() => {});
    } else if (window.NativeTcpProxy && typeof window.NativeTcpProxy.setFilterMeters === 'function') {
      try { window.NativeTcpProxy.setFilterMeters(wiz.filterMeters); } catch (_) {}
    }
    NG.showToast && NG.showToast(wiz.filterMeters
      ? '🛡 Native VU Metre & Ping filtresi AÇIK (50ms batch)'
      : '⚠ Ham akış açık (VU Metre & Ping dahil · 50ms batch)');
    triggerRender();
  }

  function resetWizardSession() {
    if (wiz.potSettleTimer) {
      clearTimeout(wiz.potSettleTimer);
      wiz.potSettleTimer = null;
    }
    if (parserC2S) parserC2S.reset();
    if (parserS2C) parserS2C.reset();
    wiz.step = 'wait_connect';
    wiz.flashOkMsg = '';
    wiz.filteredPings = 0;
    wiz.filteredMeters = 0;
    wiz.totalCaptured = 0;
    wiz.seq = 0;
    wiz.stateDump = { captured: false, ts: null, packets: [] };
    wiz.fxSelections = [];
    wiz.potIndex = 1;
    wiz.currentPot = null;
    wiz.paramCalibrations = [];
    wiz.timeline = [];
    wiz.demoFxIdx = 0;
    triggerRender();
  }

  function undoLastRecord() {
    if (wiz.potSettleTimer) {
      clearTimeout(wiz.potSettleTimer);
      wiz.potSettleTimer = null;
    }

    if (wiz.step === 'fx_select') {
      if (!wiz.fxSelections.length) {
        NG.showToast && NG.showToast('Silinecek FX seçimi yok');
        return;
      }
      const removed = wiz.fxSelections.pop();
      wiz.timeline = wiz.timeline.filter(x => x.stepTag !== removed.tag);
      showGreenFlash(`↩ ${removed.tag} silindi. Aynı efekti tekrar seçebilirsiniz.`, 2000);
      return;
    }

    if (wiz.step === 'param_calib' || wiz.step === 'done') {
      if (wiz.step === 'done') wiz.step = 'param_calib';
      if (wiz.currentPot) {
        const tag = wiz.currentPot.tag;
        wiz.timeline = wiz.timeline.filter(x => x.stepTag !== tag);
        wiz.currentPot = null;
        showGreenFlash(`↩ ${tag} temizlendi. ${wiz.potIndex}. potansı tekrar çevirin.`, 2000);
        return;
      }
      if (wiz.paramCalibrations.length) {
        const removed = wiz.paramCalibrations.pop();
        wiz.timeline = wiz.timeline.filter(x => x.stepTag !== removed.tag);
        wiz.potIndex = removed.potIndex;
        showGreenFlash(`↩ ${removed.tag} silindi. ${wiz.potIndex}. potansı (Min → Max) tekrar çevirin.`, 2200);
        return;
      }
      NG.showToast && NG.showToast('Silinecek potans kaydı yok');
    }
  }

  function goToParamTest() {
    wiz.step = 'param_calib';
    wiz.currentPot = null;
    showGreenFlash(`⚙ Parametre Kalibrasyonu başladı! ${wiz.potIndex}. potansı (Min → Max) çevirin.`, 2400);
  }

  function finishWizard() {
    if (wiz.currentPot && wiz.currentPot.packets.length) {
      commitCurrentPot(false);
    }
    wiz.step = 'done';
    showGreenFlash('✓ Sihirbaz tamamlandı! Tüm komut haritasını .JSON olarak dışa aktarabilirsiniz.', 3000);
  }

  /* ---------------- JSON Rapor Oluşturma & Dışa Aktarma ---------------- */
  function buildCleanJson() {
    return {
      schema: 'nextgen_qu24_proxy_map_v1',
      mixer: 'qu24',
      protocol: 'MIDI-over-TCP',
      port: wiz.listenPort,
      capturedAt: new Date().toISOString(),
      network: {
        proxyLocalIp: wiz.localIp,
        qu24TargetIp: wiz.qu24Ip,
        ipadClientIp: wiz.clientIp || null
      },
      filterStats: {
        filteredPings: wiz.filteredPings,
        filteredMeters: wiz.filteredMeters,
        capturedCommands: wiz.timeline.length
      },
      stateDump: {
        captured: wiz.stateDump.captured,
        ts: wiz.stateDump.ts,
        packetCount: wiz.stateDump.packets.length,
        packets: wiz.stateDump.packets.map(p => ({
          seq: p.seq, ts: p.ts, dir: p.dir, type: p.type, summary: p.summary, hex: p.hex
        }))
      },
      fxSelections: wiz.fxSelections.map(fx => ({
        tag: fx.tag,
        index: fx.index,
        ts: fx.ts,
        primaryType: fx.primaryType,
        primaryHex: fx.primaryHex,
        summary: fx.summary,
        packetCount: fx.packets.length,
        packets: fx.packets.map(p => ({
          seq: p.seq, ts: p.ts, dir: p.dir, type: p.type, summary: p.summary, hex: p.hex, parsed: p.parsed
        }))
      })),
      paramCalibrations: wiz.paramCalibrations.map(pt => ({
        tag: pt.tag,
        potIndex: pt.potIndex,
        ts: pt.ts,
        type: pt.type,
        paramKey: pt.paramKey,
        minVal: pt.minVal,
        maxVal: pt.maxVal,
        firstHex: pt.firstHex,
        lastHex: pt.lastHex,
        packetCount: pt.packets.length,
        packets: pt.packets.map(p => ({
          seq: p.seq, ts: p.ts, dir: p.dir, type: p.type, summary: p.summary, hex: p.hex, parsed: p.parsed
        }))
      })),
      timeline: wiz.timeline.map(p => ({
        seq: p.seq,
        ts: p.ts,
        stepTag: p.stepTag,
        dir: p.dir,
        type: p.type,
        summary: p.summary,
        hex: p.hex,
        parsed: p.parsed
      }))
    };
  }

  function exportJson() {
    const data = buildCleanJson();
    const jsonStr = JSON.stringify(data, null, 2);
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `qu24_proxy_map_${ts}.json`;

    const nf = window.NativeFiles || window.NativeFile;
    if (nf && typeof nf.saveTextFile === 'function') {
      try {
        const res = String(nf.saveTextFile(filename, jsonStr, 'application/json') || '');
        if (res.startsWith('OK:')) {
          NG.showToast && NG.showToast(`✓ JSON Kaydedildi: ${res.slice(3)}`);
          return;
        }
        if (typeof nf.shareFile === 'function') {
          nf.shareFile(filename, 'application/json', jsonStr);
          NG.showToast && NG.showToast(`📤 Paylaşım açıldı: ${filename}`);
          return;
        }
      } catch (err) {
        console.error('[Qu24ProxyWizard] NativeFile save error:', err);
      }
    }

    // Tarayıcı indirme fallback
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
    NG.showToast && NG.showToast(`💾 İndirildi: ${filename}`);
  }

  function copyJson() {
    const jsonStr = JSON.stringify(buildCleanJson(), null, 2);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(jsonStr).then(
        () => NG.showToast && NG.showToast('📋 Qu-24 Proxy JSON panoya kopyalandı'),
        () => NG.showToast && NG.showToast('Kopyalama başarısız')
      );
    }
  }

  /* ---------------- Masaüstü DEMO Simülasyon Yardımcıları ---------------- */
  function feedDemoBytes(dir, byteArr) {
    ensureParsers();
    const u8 = new Uint8Array(byteArr);
    if (dir === 'c2s') parserC2S.feed(u8);
    else parserS2C.feed(u8);
  }

  function demoSimulateConnectAndDump() {
    if (!wiz.proxyRunning) startProxy();
    wiz.clientConnected = true;
    wiz.upstreamConnected = true;
    wiz.clientIp = '192.168.1.88 (DEMO iPad)';
    // Ping + VU metre gürültüsü + gerçek State Dump SysEx
    feedDemoBytes('s2c', [0xFE, 0xFE, 0xF8, 0xF0, 0x00, 0x00, 0x1A, 0x50, 0x11, 0x01, 0x00, 0x04, 0x11, 0x22, 0xF7]);
    feedDemoBytes('s2c', [0xF0, 0x00, 0x00, 0x1A, 0x50, 0x11, 0x01, 0x00, 0x10, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0xF7]);
  }

  function demoSimulateFxSelect() {
    const presetIdx = wiz.demoFxIdx++;
    // iPad'den FX1 efekt seçimi SysEx + Ping gürültüsü
    feedDemoBytes('c2s', [0xFE, 0xF0, 0x00, 0x00, 0x1A, 0x50, 0x11, 0x01, 0x00, 0x09, 0x00, presetIdx & 0x7F, 0xF7]);
  }

  function demoSimulatePotSweep() {
    const lsb = (0x10 + wiz.potIndex) & 0x7F;
    // NRPN Min -> Orta -> Max (CC 99, 98, 6, 38)
    feedDemoBytes('c2s', [0xB0, 0x63, 0x60, 0xB0, 0x62, lsb, 0xB0, 0x06, 0x00, 0xB0, 0x26, 0x00]);
    setTimeout(() => {
      feedDemoBytes('c2s', [0xB0, 0x63, 0x60, 0xB0, 0x62, lsb, 0xB0, 0x06, 0x40, 0xB0, 0x26, 0x00]);
    }, 150);
    setTimeout(() => {
      feedDemoBytes('c2s', [0xB0, 0x63, 0x60, 0xB0, 0x62, lsb, 0xB0, 0x06, 0x7F, 0xB0, 0x26, 0x7F]);
    }, 320);
  }

  /* ---------------- Görev Kartı (Instruction Banner) İçeriği ---------------- */
  function getInstructionBannerMeta() {
    if (wiz.flashOkMsg) {
      return {
        tone: 'ok',
        stepBadge: wiz.step === 'wait_connect' ? 'ADIM 1 / 3' : (wiz.step === 'fx_select' ? 'ADIM 2 / 3' : (wiz.step === 'param_calib' ? 'ADIM 3 / 3' : 'TAMAMLANDI')),
        title: wiz.flashOkMsg,
        sub: wiz.step === 'param_calib'
          ? `Şu anki hedef: Seçili efektin ${wiz.potIndex}. potansını (Min → Max) çevirin.`
          : 'Kayıt aktif — komutlar otomatik etiketleniyor.'
      };
    }

    if (wiz.step === 'wait_connect') {
      return {
        tone: wiz.proxyRunning ? 'wait' : 'idle',
        stepBadge: 'ADIM 1 / 3 · BAĞLANTI BEKLENİYOR',
        title: `iPad'den Qu-Pad uygulamasını açıp Other / Manual IP kısmına bu IP adresini yazın: ${wiz.localIp}`,
        sub: wiz.proxyRunning
          ? `Port ${wiz.listenPort} dinleniyor → Hedef Qu-24: ${wiz.qu24Ip}:${wiz.targetPort}. iPad bağlanıp ilk State Dump geldiğinde otomatik Adım 2'ye geçilecek.`
          : `Önce aşağıdan gerçek Qu-24 IP adresini girip "▶ PROXY BAŞLAT" butonuna basın.`
      };
    }

    if (wiz.step === 'fx_select') {
      return {
        tone: 'rec',
        stepBadge: `ADIM 2 / 3 · EFEKT SEÇİMİ (${wiz.fxSelections.length} KAYIT)`,
        title: `Bağlantı sağlandı! Şimdi iPad'den FX1 slotuna girin ve sırayla tüm efektleri (Arena 1, Hall, Plate, Delay vb.) 2 saniye arayla seçin.`,
        sub: `Her yeni efekt seçimi otomatik olarak "FX_SECIM_${wiz.fxSelections.length + 1}" etiketiyle kaydedilir. Bitince "Parametre Testine Geç" butonuna basın.`
      };
    }

    if (wiz.step === 'param_calib') {
      const activePkts = wiz.currentPot ? wiz.currentPot.packets.length : 0;
      return {
        tone: activePkts ? 'rec' : 'calib',
        stepBadge: `ADIM 3 / 3 · PARAMETRE KALİBRASYONU (POTANS ${wiz.potIndex})`,
        title: `Seçili efektin ${wiz.potIndex}. potansını (Min → Max) çevirin`,
        sub: activePkts
          ? `Hareket algılandı (${activePkts} paket · Min: ${wiz.currentPot.minVal ?? '-'} / Max: ${wiz.currentPot.maxVal ?? '-'}). Çevirmeyi bitirip bırakın, otomatik onaylanıp ${wiz.potIndex + 1}. potansa geçecek.`
          : `Etiket: POTANS_${wiz.potIndex}_MIN_MAX · Potansı en soldan (Min) en sağa (Max) çevirin; hareket bitince yeşil onay ile sonraki potansa otomatik geçilir.`
      };
    }

    return {
      tone: 'ok',
      stepBadge: 'SİHİRBAZ TAMAMLANDI',
      title: `Kayıt tamamlandı! ${wiz.fxSelections.length} Efekt Seçimi ve ${wiz.paramCalibrations.length} Potans Kalibrasyonu hazır.`,
      sub: 'Aşağıdaki "💾 .JSON DIŞA AKTAR" butonu ile temiz komut haritasını kaydedebilirsiniz.'
    };
  }

  /* ---------------- UI Çizimi ---------------- */
  function render(hostEl, onRequestRender) {
    if (!hostEl) return;
    wiz.renderCb = onRequestRender || (() => render(hostEl, onRequestRender));
    syncNativeStatusOnce();
    const banner = getInstructionBannerMeta();
    const isNative = hasNativeProxy();
    const statusBadgeText = wiz.upstreamConnected
      ? `● BAĞLI (${escHtml(wiz.clientIp)})`
      : (wiz.proxyRunning
        ? (wiz.proxyBackend === 'demo' ? '● DEMO MODU (51325)' : `● NATIVE DİNLENİYOR (51325 & 51326)`)
        : (wiz.proxyStarting ? '… PORT AÇILIYOR' : '○ KAPALI'));

    const recentRows = wiz.timeline.slice(-18).reverse().map(item => `
      <tr>
        <td>#${item.seq}</td>
        <td><span class="dt-wiz-tag">${escHtml(item.stepTag)}</span></td>
        <td>${item.dir === 'c2s' ? 'iPad → Qu' : 'Qu → iPad'}</td>
        <td>${escHtml(item.type)}</td>
        <td>${escHtml(item.summary)}</td>
        <td class="dt-mono-cell">${escHtml(item.hexShort)}</td>
      </tr>
    `).join('');

    hostEl.innerHTML = `
      <!-- BÜYÜK GÖREV KARTI (INSTRUCTION BANNER) -->
      <div class="dt-wiz-banner tone-${banner.tone}">
        <div class="dt-wiz-banner-top">
          <span class="dt-wiz-step-pill">${escHtml(banner.stepBadge)}</span>
          ${wiz.step === 'wait_connect' ? `<span class="dt-wiz-ip-big" id="dtWizCopyIp" title="IP kopyalamak için dokunun">📡 ${escHtml(wiz.localIp)} : ${wiz.listenPort}</span>` : ''}
        </div>
        <div class="dt-wiz-banner-title">${escHtml(banner.title)}</div>
        <div class="dt-wiz-banner-sub">${escHtml(banner.sub)}</div>
      </div>

      <!-- PROXY KONTROL ÇUBUĞU -->
      <div class="dt-card">
        <div class="dt-card-h">
          <b>🔌 PORT 51325 ÇİFT YÖNLÜ TCP PROXY KÖPRÜSÜ</b>
          <span class="dt-badge ${wiz.upstreamConnected ? 'ok' : (wiz.proxyRunning ? 'warn' : '')}">
            ${statusBadgeText}
          </span>
        </div>
        <div class="dt-wiz-ctrl-row">
          <label class="dt-wiz-field">
            <span>GERÇEK QU-24 IP ADRESİ</span>
            <input type="text" id="dtWizQuIp" class="dt-wiz-in" value="${escHtml(wiz.qu24Ip)}" placeholder="192.168.1.70" ${wiz.proxyRunning || wiz.proxyStarting ? 'disabled' : ''}>
          </label>
          <label class="dt-wiz-field sm">
            <span>YEREL PROXY IP</span>
            <div class="dt-wiz-ro">${escHtml(wiz.localIp)}:${wiz.listenPort}</div>
          </label>
          <div class="dt-wiz-btn-group">
            ${wiz.proxyRunning
              ? `<button type="button" class="dt-btn dt-cta rd" id="dtWizStopBtn">⏹ PROXY DURDUR</button>`
              : `<button type="button" class="dt-btn dt-cta gr" id="dtWizStartBtn" ${wiz.proxyStarting ? 'disabled' : ''}>${wiz.proxyStarting ? '… AÇILIYOR' : '▶ PROXY BAŞLAT (51325)'}</button>`}
            <button type="button" class="dt-btn dt-cta ${wiz.filterMeters ? 'cy' : 'am'}" id="dtWizFilterBtn" title="Qu-24 VU Metre & Ping paketlerini native tarafta filtrele (50ms batch)">${wiz.filterMeters ? '🛡 VU FİLTRE: AÇIK' : '⚠ VU FİLTRE: KAPALI'}</button>
            <button type="button" class="dt-btn dt-cta" id="dtWizResetBtn">↺ SIFIRLA</button>
          </div>
        </div>
        ${wiz.errorMsg ? `<div class="dt-badge err" style="margin-top:6px;">⚠ ${escHtml(wiz.errorMsg)}</div>` : ''}
        <div class="dt-wiz-statusline">${escHtml(wiz.statusMsg)}</div>
      </div>

      <!-- SİHİRBAZ ADIM AKSİYONLARI -->
      <div class="dt-wiz-actions">
        ${wiz.step === 'wait_connect' ? `
          <button type="button" class="dt-btn dt-cta am" id="dtWizForceStep2">Adım 2'ye Manuel Geç ▸</button>
        ` : ''}
        ${wiz.step === 'fx_select' ? `
          <button type="button" class="dt-btn dt-cta gr" id="dtWizToParamBtn">⚙ Parametre Testine Geç ▸</button>
        ` : ''}
        ${wiz.step === 'param_calib' ? `
          <button type="button" class="dt-btn dt-cta gr" id="dtWizNextPotBtn">✓ Potans ${wiz.potIndex} Onayla &amp; Sonraki ▸</button>
          <button type="button" class="dt-btn dt-cta am" id="dtWizFinishBtn">🏁 Sihirbazı Tamamla</button>
        ` : ''}
        ${wiz.step !== 'wait_connect' ? `
          <button type="button" class="dt-btn dt-cta rd" id="dtWizUndoBtn">↩ Son Kaydı Sil / Tekrarla</button>
        ` : ''}
        <button type="button" class="dt-btn dt-cta cy" id="dtWizExportBtn">💾 .JSON DIŞA AKTAR</button>
        <button type="button" class="dt-btn dt-cta" id="dtWizCopyJsonBtn">📋 JSON KOPYALA</button>
      </div>

      ${!isNative ? `
        <div class="dt-wiz-demo-bar">
          <span>🧪 MASAÜSTÜ DEMO SİMÜLASYONU (NativeTcpProxy Android APK'da aktif):</span>
          <button type="button" class="dt-btn" id="dtWizDemoConn">1) iPad Bağlan + State Dump</button>
          <button type="button" class="dt-btn" id="dtWizDemoFx">2) FX Seçimi Gönder</button>
          <button type="button" class="dt-btn" id="dtWizDemoPot">3) Potans Min→Max Çevir</button>
        </div>
      ` : ''}

      <!-- CANLI KPI ÖZETİ -->
      <div class="dt-grid">
        <div class="dt-kpi ${wiz.stateDump.captured ? 'ok' : ''}">
          <small>STATE DUMP</small>
          <b>${wiz.stateDump.captured ? `✓ YAKALANDI (${wiz.stateDump.packets.length})` : 'BEKLENİYOR'}</b>
        </div>
        <div class="dt-kpi ${wiz.fxSelections.length ? 'ok' : ''}">
          <small>FX SEÇİM KAYDI</small>
          <b>${wiz.fxSelections.length} ADET</b>
        </div>
        <div class="dt-kpi ${wiz.paramCalibrations.length ? 'ok' : ''}">
          <small>KALİBRE POTANS</small>
          <b>${wiz.paramCalibrations.length} ADET</b>
        </div>
        <div class="dt-kpi">
          <small>FİLTRELENEN GÜRÜLTÜ</small>
          <b>${wiz.filteredPings} PING · ${wiz.filteredMeters} METRE</b>
        </div>
      </div>

      <!-- YAKALANAN & ETİKETLENEN KOMUTLAR -->
      <div class="dt-card">
        <div class="dt-card-h">
          <b>📋 ETİKETLENMİŞ KOMUT AKIŞI (SON ${Math.min(18, wiz.timeline.length)} / TOPLAM ${wiz.timeline.length})</b>
          <span class="dt-badge">SYSEX (F0..F7) &amp; NRPN</span>
        </div>
        ${recentRows ? `
          <div class="dt-table-wrap">
            <table class="dt-table">
              <thead>
                <tr><th>#</th><th>Etiket</th><th>Yön</th><th>Tür</th><th>Özet</th><th>Ham Hex</th></tr>
              </thead>
              <tbody>${recentRows}</tbody>
            </table>
          </div>
        ` : `<div class="dt-empty-note">Henüz gerçek komut (SysEx / NRPN) yakalanmadı. Ping ve VU metre paketleri arka planda otomatik filtrelenir.</div>`}
      </div>
    `;

    // Olay dinleyicileri
    const ipIn = document.getElementById('dtWizQuIp');
    if (ipIn) ipIn.oninput = () => { wiz.qu24Ip = ipIn.value.trim(); };

    const copyIp = document.getElementById('dtWizCopyIp');
    if (copyIp) copyIp.onclick = () => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(wiz.localIp).catch(() => {});
      }
      NG.showToast && NG.showToast(`📋 Proxy IP kopyalandı: ${wiz.localIp}`);
    };

    const startBtn = document.getElementById('dtWizStartBtn');
    if (startBtn) startBtn.onclick = startProxy;
    const stopBtn = document.getElementById('dtWizStopBtn');
    if (stopBtn) stopBtn.onclick = stopProxy;
    const filterBtn = document.getElementById('dtWizFilterBtn');
    if (filterBtn) filterBtn.onclick = toggleFilterMeters;
    const resetBtn = document.getElementById('dtWizResetBtn');
    if (resetBtn) resetBtn.onclick = resetWizardSession;

    const force2 = document.getElementById('dtWizForceStep2');
    if (force2) force2.onclick = () => {
      wiz.step = 'fx_select';
      showGreenFlash('✓ Manuel olarak Adım 2 (Efekt Seçimi) başlatıldı.', 2000);
    };
    const toParam = document.getElementById('dtWizToParamBtn');
    if (toParam) toParam.onclick = goToParamTest;
    const nextPot = document.getElementById('dtWizNextPotBtn');
    if (nextPot) nextPot.onclick = () => {
      if (!commitCurrentPot(false)) {
        wiz.potIndex += 1;
        triggerRender();
      }
    };
    const finishBtn = document.getElementById('dtWizFinishBtn');
    if (finishBtn) finishBtn.onclick = finishWizard;
    const undoBtn = document.getElementById('dtWizUndoBtn');
    if (undoBtn) undoBtn.onclick = undoLastRecord;
    const exportBtn = document.getElementById('dtWizExportBtn');
    if (exportBtn) exportBtn.onclick = exportJson;
    const copyJsonBtn = document.getElementById('dtWizCopyJsonBtn');
    if (copyJsonBtn) copyJsonBtn.onclick = copyJson;

    // Demo butonları
    const dConn = document.getElementById('dtWizDemoConn');
    if (dConn) dConn.onclick = demoSimulateConnectAndDump;
    const dFx = document.getElementById('dtWizDemoFx');
    if (dFx) dFx.onclick = demoSimulateFxSelect;
    const dPot = document.getElementById('dtWizDemoPot');
    if (dPot) dPot.onclick = demoSimulatePotSweep;
  }

  NG.Qu24ProxyWizard = {
    render,
    startProxy,
    stopProxy,
    resetWizardSession,
    buildCleanJson,
    exportJson,
    isRunning: () => wiz.proxyRunning
  };
})();
