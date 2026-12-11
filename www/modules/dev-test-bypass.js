/* =========================================================
   NEXTGEN MIX · modules/dev-test-bypass.js
   [GEÇİCİ GELİŞTİRİCİ TEST & FULL MAP EKLENTİSİ]
   - Test Admin Şifresi: 2027 (LİSANS veya ACCESS PIN alanından da geçerli)
   - Tüm Mikserlerde (XR18 / X32 / Qu-24) Canlı Oto-Denetim + Adım Adım Harita Kazıma
   - Kararlı sürüme geçerken bu dosya ve index.html satırı APK'dan tamamen çıkarılır.
   ========================================================= */
(() => {
  'use strict';
  const NG = (window.NG = window.NG || {});

  const TEST_PIN = '2027';
  const STORAGE_KEY = 'ngmix_dev_admin_2027_v1';

  const state = {
    unlocked: false,
    modalOpen: false,
    tab: 'audit', // 'audit' | 'scrape' | 'raw'
    probing: false,
    probeProgress: '',
    probeReport: null,
    scraping: false,
    scrapeStepIdx: 0,
    scrapeMap: {}, // mixerId -> { entries: Map, unhandled: Map, stepLogs: [], faderSamples: [] }
    rawLog: [],
    pinError: ''
  };

  try {
    state.unlocked = localStorage.getItem(STORAGE_KEY) === '1';
  } catch (_) {}

  function setUnlocked(on) {
    state.unlocked = !!on;
    try {
      if (state.unlocked) localStorage.setItem(STORAGE_KEY, '1');
      else localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
    syncLauncherBtn();
    if (typeof NG.renderSettings === 'function' && NG.S && (NG.S.screen === 'setup' || NG.S.screen === 'settings')) {
      NG.renderSettings();
    }
  }

  function activeMixerId() {
    const br = NG.MixerBridge;
    return (br && br.driverId) || (NG.S && NG.S.mixer) || 'xr18';
  }

  function hexStr(u8, limit = 36) {
    if (!u8) return '';
    const n = Math.min(limit, u8.length);
    let out = [];
    for (let i = 0; i < n; i++) out.push(u8[i].toString(16).padStart(2, '0'));
    return out.join(' ') + (u8.length > limit ? ` ... (+${u8.length - limit}B)` : '');
  }

  function fmtOscArgs(args) {
    if (!Array.isArray(args) || !args.length) return '';
    return args.map(a => {
      if (a instanceof Uint8Array) return `<blob:${a.length}B>`;
      if (typeof a === 'number') return Number.isInteger(a) ? String(a) : a.toFixed(4);
      return JSON.stringify(a);
    }).join(', ');
  }

  function getScrapeBucket(mixerId) {
    if (!state.scrapeMap[mixerId]) {
      state.scrapeMap[mixerId] = {
        mixerId,
        capturedAt: new Date().toISOString(),
        entries: new Map(), // key -> { count, lastVal, lastRawArgs, handled, transport }
        unhandled: new Map(), // key -> sampleVal
        stepLogs: [], // { stepTitle, ts, deltaCount, lines }
        faderSamples: [] // { ts, floatVal, dbEst }
      };
    }
    return state.scrapeMap[mixerId];
  }

  /* ---------------- Mikserlere Özel Tarama & Kazıma Adımları ---------------- */
  function getProbeAddresses(mixerId) {
    if (mixerId === 'x32') {
      return [
        '/xinfo', '/-prefs/rta/source', '/-prefs/rta/pos', '/-stat/rta/source',
        '/config/sync/source', '/config/card/mode', '/config/mute/1', '/config/chlink/1-2',
        '/ch/01/mix/fader', '/ch/01/mix/on', '/ch/01/config/source', '/ch/01/preamp/trim',
        '/headamp/000/gain', '/headamp/000/phantom', '/ch/01/eq/on', '/ch/01/gate/on', '/ch/01/dyn/on',
        '/bus/01/mix/fader', '/main/st/mix/fader', '/dca/1/fader',
        '/fx/1/type', '/fx/1/source/l', '/fx/1/source/r', '/fx/5/type',
        '/config/routing/IN/1-8', '/config/routing/AES50A/1-8', '/config/routing/CARD/1-8',
        '/-show/showfile/show/name'
      ];
    }
    // XR18 / MR18 varsayılan
    return [
      '/xinfo', '/-stat/rta/source', '/-prefs/rta/source', '/-prefs/rta/pos',
      '/config/audio/sr', '/config/amixenable/X', '/config/amixenable/Y',
      '/config/chlink/1-2', '/config/buslink/1-2', '/config/mute/1',
      '/ch/01/mix/fader', '/ch/01/mix/on', '/ch/01/preamp/rtnsw', '/ch/01/config/insrc',
      '/ch/01/preamp/rtntrim', '/ch/01/preamp/hpon', '/ch/01/preamp/hpf', '/ch/01/preamp/invert',
      '/headamp/01/gain', '/headamp/01/phantom',
      '/ch/01/eq/on', '/ch/01/eq/1/f', '/ch/01/gate/on', '/ch/01/dyn/on',
      '/ch/01/mix/01/level', '/ch/01/mix/07/level', '/ch/01/automix/group',
      '/rtn/aux/preamp/rtnsw', '/rtn/aux/config/rtnsw', '/rtn/aux/config/rtnsrc',
      '/rtn/aux/preamp/rtntrim', '/rtn/aux/mix/fader', '/rtn/aux/mix/on', '/rtn/aux/mix/pan',
      '/bus/1/mix/fader', '/bus/1/eq/on', '/bus/1/eq/6/f',
      '/lr/mix/fader', '/lr/mix/on', '/lr/eq/on', '/lr/eq/6/f',
      '/fx/1/type', '/fx/1/insert', '/fxsend/1/mix/fader', '/rtn/1/mix/fader',
      '/-snap/index', '/-snap/01/name', '/routing/aux/01/pos', '/routing/usb/01/pos'
    ];
  }

  function getGuidedSteps(mixerId) {
    if (mixerId === 'qu24') {
      return [
        {
          title: '1) Boşta Dinleme & 7f 06 Tam Çekim',
          hint: 'Hiçbir tuşa basmadan 3 sn bekle; Qu-24 51325/51326/UDP paketleri otomatik yakalanır.'
        },
        {
          title: '2) Fader Hassasiyeti (CH1 → +10, +5, 0, -5, -10, -20, -30, -∞)',
          hint: 'Qu-Pad veya Qu-24 fiziksel CH1 faderını yukarıdaki dB noktalarına tek tek getir.'
        },
        {
          title: '3) ST1 / USB Kaynağı (Local ↔ dSNAKE ↔ USB)',
          hint: 'Qu-24 ekranından veya Qu-Pad üzerinden CH1 ve ST1 kaynağını Local / dSNAKE / USB değiştir.'
        },
        {
          title: '4) Preamp / PEQ / Gate / Comp / Ducker',
          hint: 'CH1 Gain, +48V, HPF, 1 PEQ bandı, Gate, Comp ve Ducker ayarlarını biraz oynat.'
        },
        {
          title: '5) Mix 1–10 / FX / 28-GEQ / AMM / Scene',
          hint: 'Mix1 send, FX1, Out 28-GEQ 1kHz bandı ve AMM Priority + Scene değişimini tetikle.'
        }
      ];
    }
    const appName = mixerId === 'x32' ? 'X32-Edit / Mikser' : 'X-Air Edit / Mikser';
    return [
      {
        title: '1) Boşta Dinleme & Canlı Metreler',
        hint: `Mikser bağlıyken bekle. Canlı /meters akışları (${mixerId === 'x32' ? '/meters/0, /meters/14' : '/meters/1, /meters/4, /meters/6, /meters/7'}) izlenir.`
      },
      {
        title: '2) Fader Eğrisi Testi (CH01: +10, +5, 0, -5, -10, -20, -30, -60, -∞)',
        hint: `${appName} üzerinden CH01 faderını yukarıdaki dB noktalarına tek tek getir ve bırak.`
      },
      {
        title: `3) ${mixerId === 'x32' ? 'Aux / Card Giriş Kaynağı' : 'AUX IN (17/18) USB ↔ Analog + CH01 USB'}`,
        hint: `${appName} içinde AUX IN ve CH01 girişini USB Playback ile Analog Line/Mic arasında 2 kez değiştir.`
      },
      {
        title: '4) RTA Kaynağı & PEQ / Gate / Comp',
        hint: `${appName} içinde PEQ ekranını aç, RTA kaynağını CH01 → LR değiştir ve Gain / +48V / Gate / Comp oynat.`
      },
      {
        title: '5) Bus Sends / FX / Snapshot & Eksik Özellik Taraması',
        hint: `${appName} üzerinden eksik olduğundan şüphelendiğin (RTA, Automix, FX, Routing vb.) ayarlara tıkla.`
      }
    ];
  }

  /* ---------------- Canlı Paket Dinleyici (_rxTap) ---------------- */
  let probeCollector = null;

  function serializeArgsForJson(args) {
    if (!Array.isArray(args)) return [];
    return args.map(a => {
      if (a instanceof Uint8Array) return { type: 'blob', bytes: a.length, hexPreview: hexStr(a, 24) };
      if (typeof a === 'number') return Number.isInteger(a) ? a : Number(a.toFixed(6));
      return a;
    });
  }

  function onBridgeRxPacket(pkt) {
    if (!pkt) return;
    const mId = activeMixerId();
    const bucket = getScrapeBucket(mId);
    const nowIso = new Date().toISOString().slice(11, 23);

    let key = '';
    let valDesc = '';
    let rawArgs = null;

    if (pkt.transport === 'osc') {
      key = pkt.address;
      valDesc = fmtOscArgs(pkt.args);
      rawArgs = serializeArgsForJson(pkt.args);
      if (probeCollector) {
        probeCollector.set(pkt.address, { val: valDesc, rawArgs, handled: pkt.handled, ts: performance.now() });
      }
      if (/^\/ch\/01\/mix\/fader$/.test(pkt.address) && Array.isArray(pkt.args) && typeof pkt.args[0] === 'number') {
        const drv = NG.MixerBridge && NG.MixerBridge.getDriver ? NG.MixerBridge.getDriver() : null;
        const conv = drv && (drv.conv || drv);
        const dbEst = conv && typeof conv.floatToFaderDb === 'function' ? conv.floatToFaderDb(pkt.args[0]) : null;
        bucket.faderSamples.push({ ts: nowIso, floatVal: Number(pkt.args[0].toFixed(5)), dbEst });
        if (bucket.faderSamples.length > 120) bucket.faderSamples.shift();
      }
    } else if (pkt.transport === 'qu-udp') {
      key = `QU_UDP:0x${Number(pkt.cmd || 0).toString(16).padStart(2, '0')}`;
      valDesc = hexStr(pkt.raw, 20);
      rawArgs = valDesc;
    } else if (pkt.transport === 'qu-native') {
      key = `QU_51326:${(pkt.events && pkt.events[0]) || 'frame'}`;
      valDesc = (pkt.events && pkt.events.join(' | ')) || hexStr(pkt.raw, 28);
      rawArgs = pkt.events || valDesc;
    } else if (pkt.transport === 'qu-midi') {
      key = `QU_MIDI:${(pkt.events && pkt.events[0]) || 'raw'}`;
      valDesc = (pkt.events && pkt.events.join(' | ')) || hexStr(pkt.raw, 20);
      rawArgs = pkt.events || valDesc;
    }

    if (key) {
      const prev = bucket.entries.get(key) || { count: 0, lastVal: '', lastRawArgs: null, handled: pkt.handled, transport: pkt.transport };
      prev.count += 1;
      prev.lastVal = valDesc;
      prev.lastRawArgs = rawArgs;
      prev.transport = pkt.transport;
      if (pkt.handled !== null) prev.handled = pkt.handled;
      bucket.entries.set(key, prev);

      if (pkt.handled === false && !bucket.unhandled.has(key)) {
        bucket.unhandled.set(key, valDesc);
      }

      if (state.scraping && bucket._curStepRec) {
        const rec = bucket._curStepRec;
        rec.deltaCount += 1;
        if (rec.lines.length < 60) {
          rec.lines.push(`[${nowIso}] ${key} -> ${valDesc}${pkt.handled === false ? ' [UNHANDLED]' : ''}`);
        }
      }
    }

    if (state.modalOpen) {
      state.rawLog.unshift({ ts: nowIso, tr: pkt.transport, key, val: valDesc, handled: pkt.handled });
      if (state.rawLog.length > 60) state.rawLog.pop();
      scheduleModalRefresh();
    }
  }

  let refreshTimer = null;
  function scheduleModalRefresh() {
    if (refreshTimer || !state.modalOpen) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      if (state.modalOpen) renderModalBodyOnly();
    }, 280);
  }

  function syncRxTapState() {
    const br = NG.MixerBridge;
    if (!br) return;
    const needTap = !!(state.modalOpen || state.scraping || state.probing);
    br._rxTap = needTap ? onBridgeRxPacket : null;
  }

  /* ---------------- Otomatik Canlı Denetim (Auto-Audit) ---------------- */
  async function runAutoAudit() {
    const br = NG.MixerBridge;
    const mId = activeMixerId();
    state.probing = true;
    state.probeProgress = `${mId.toUpperCase()} canlı parametreleri sorgulanıyor...`;
    syncRxTapState();
    renderModal();

    const drv = br && br.getDriver ? br.getDriver() : null;
    const mode = br ? br.mode : 'demo';
    const connected = !!(br && br.connected && mode !== 'demo');
    const meters = (br && br.meters) || {};
    const probeRes = [];
    probeCollector = new Map();

    if (connected && drv && drv.transport !== 'tcp') {
      if (typeof drv.meterSubscribeCmds === 'function') {
        const subs = drv.meterSubscribeCmds();
        subs.forEach(s => br._sendRaw(s.address, s.args || []));
      }
      const addrs = getProbeAddresses(mId);
      for (let i = 0; i < addrs.length; i++) {
        const addr = addrs[i];
        state.probeProgress = `Sorgulanıyor (${i + 1}/${addrs.length}): ${addr}`;
        br._sendRaw(addr, []);
        await new Promise(r => setTimeout(r, 24));
      }
      await new Promise(r => setTimeout(r, 450));
      addrs.forEach(addr => {
        const hit = probeCollector.get(addr);
        probeRes.push({
          addr,
          ok: !!hit,
          val: hit ? hit.val : 'CEVAP YOK',
          rawArgs: hit ? hit.rawArgs : null,
          handled: hit ? hit.handled : null
        });
      });
    } else if (connected && mId === 'qu24' && br) {
      br.requestFullSync && br.requestFullSync();
      await new Promise(r => setTimeout(r, 900));
    }

    probeCollector = null;
    state.probing = false;
    state.probeProgress = '';

    const rtaArr = meters.rta || [];
    let rtaActiveBins = 0;
    let rtaMax = -90;
    for (let i = 0; i < rtaArr.length; i++) {
      if (rtaArr[i] > -89) rtaActiveBins++;
      if (rtaArr[i] > rtaMax) rtaMax = rtaArr[i];
    }

    const bucket = getScrapeBucket(mId);
    const auxObj = (NG.S && NG.S.ch && NG.S.ch[16]) || null;
    state.probeReport = {
      ts: new Date().toLocaleTimeString('tr-TR'),
      mixerId: mId,
      mode,
      connected,
      health: br ? `${br.health} (${br.healthMsg || '-'})` : 'NO BRIDGE',
      modelFw: (br && br.mixerInfo) ? `${br.mixerInfo.model || ''} ${br.mixerInfo.firmware || ''} @ ${br.mixerInfo.ip || br.host}` : '-',
      metersLive: !!meters.live,
      rtaBinsTotal: rtaArr.length,
      rtaActiveBins,
      rtaMaxDb: Number(rtaMax.toFixed(1)),
      amixLive: !!meters.amixLive,
      auxUiSrc: auxObj ? auxObj.src : '-',
      probeRes,
      okCount: probeRes.filter(x => x.ok).length,
      missCount: probeRes.filter(x => !x.ok).length,
      unhandledList: Array.from(bucket.unhandled.entries())
    };
    syncRxTapState();
    renderModal();
  }

  /* ---------------- Rapor & Full-Map Metni + JSON Oluşturma ---------------- */
  function buildFullMapText() {
    const mId = activeMixerId();
    const bucket = getScrapeBucket(mId);
    const rep = state.probeReport;
    const lines = [];
    lines.push('======================================================');
    lines.push(`NEXTGEN MIX FULL MAP & DIAGNOSTIC REPORT (${mId.toUpperCase()})`);
    lines.push(`Tarih: ${new Date().toISOString()}`);
    if (rep) {
      lines.push(`Durum: ${rep.health} | Model/FW: ${rep.modelFw}`);
      lines.push(`Metre Canli: ${rep.metersLive} | RTA Aktif Bin: ${rep.rtaActiveBins}/${rep.rtaBinsTotal} (Max ${rep.rtaMaxDb} dB) | AMIX: ${rep.amixLive}`);
      lines.push(`UI AUX IN Kaynak: ${rep.auxUiSrc}`);
      if (rep.probeRes.length) {
        lines.push('');
        lines.push(`--- PROBE SONUCLARI (OK:${rep.okCount} / YANITSIZ:${rep.missCount}) ---`);
        rep.probeRes.forEach(r => {
          lines.push(`${r.ok ? '[OK]  ' : '[MISS]'} ${r.addr} => ${r.val}${r.handled === false ? ' [DRIVER_UNHANDLED]' : ''}`);
        });
      }
    }
    if (bucket.unhandled.size) {
      lines.push('');
      lines.push(`--- DRIVER TARAFINDAN ISLENMEYEN ADRESLER (${bucket.unhandled.size}) ---`);
      bucket.unhandled.forEach((v, k) => lines.push(`UNHANDLED: ${k} => ${v}`));
    }
    if (bucket.faderSamples.length) {
      lines.push('');
      lines.push(`--- FADER EGIRISI / HASSASIYET YAKALAMALARI (${bucket.faderSamples.length}) ---`);
      bucket.faderSamples.forEach(s => lines.push(`[${s.ts}] float=${s.floatVal} (est=${s.dbEst} dB)`));
    }
    if (bucket.stepLogs.length) {
      lines.push('');
      lines.push('--- ADIM ADIM KAZIMA KAYITLARI ---');
      bucket.stepLogs.forEach(st => {
        lines.push(`## ${st.stepTitle} (paket=${st.deltaCount})`);
        st.lines.forEach(l => lines.push('  ' + l));
      });
    }
    lines.push('');
    lines.push(`--- TUM YAKALANAN BENZERSIZ ADRESLER (${bucket.entries.size}) ---`);
    bucket.entries.forEach((info, k) => {
      lines.push(`${k} (x${info.count}${info.handled === false ? ', UNHANDLED' : ''}) = ${info.lastVal}`);
    });
    return lines.join('\n');
  }

  function buildFullMapJson() {
    const mId = activeMixerId();
    const br = NG.MixerBridge;
    const bucket = getScrapeBucket(mId);
    const rep = state.probeReport;

    const entriesObj = {};
    bucket.entries.forEach((info, k) => {
      entriesObj[k] = {
        transport: info.transport || 'osc',
        count: info.count,
        handledByDriver: info.handled,
        lastValueFormatted: info.lastVal,
        lastRawArgs: info.lastRawArgs
      };
    });

    const unhandledObj = {};
    bucket.unhandled.forEach((v, k) => {
      unhandledObj[k] = v;
    });

    return {
      schema: 'nextgen_mix_full_map_v1',
      exportedAt: new Date().toISOString(),
      mixer: {
        id: mId,
        mode: br ? br.mode : 'demo',
        connected: !!(br && br.connected),
        health: br ? br.health : 'unknown',
        healthMsg: br ? br.healthMsg : '',
        info: (br && br.mixerInfo) || null
      },
      summary: {
        uniqueAddressCount: bucket.entries.size,
        unhandledAddressCount: bucket.unhandled.size,
        faderSampleCount: bucket.faderSamples.length,
        recordedStepCount: bucket.stepLogs.length
      },
      auditReport: rep ? {
        timestamp: rep.ts,
        metersLive: rep.metersLive,
        rta: {
          totalBins: rep.rtaBinsTotal,
          activeBins: rep.rtaActiveBins,
          maxDb: rep.rtaMaxDb
        },
        amixLive: rep.amixLive,
        auxUiSrc: rep.auxUiSrc,
        probeStats: {
          ok: rep.okCount,
          missed: rep.missCount
        },
        probes: rep.probeRes
      } : null,
      unhandledAddresses: unhandledObj,
      faderCalibrationSamples: bucket.faderSamples,
      guidedStepLogs: bucket.stepLogs,
      capturedMap: entriesObj
    };
  }

  /* ---------------- UI / Modal Oluşturma & Render ---------------- */
  function ensureDom() {
    let btn = document.getElementById('devTestLaunchBtn');
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'devTestLaunchBtn';
      btn.type = 'button';
      btn.className = 'hidden';
      btn.onclick = () => NG.DevTest.open();
      document.body.appendChild(btn);
    }
    let modal = document.getElementById('devTestModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'devTestModal';
      modal.className = 'hidden';
      modal.onclick = e => { if (e.target === modal) NG.DevTest.close(); };
      document.body.appendChild(modal);
    }
    return { btn, modal };
  }

  function syncLauncherBtn() {
    const { btn } = ensureDom();
    if (!state.unlocked) {
      btn.classList.add('hidden');
      return;
    }
    btn.classList.remove('hidden');
    btn.classList.toggle('rec', !!state.scraping);
    btn.textContent = state.scraping
      ? `● KAZIMA (${activeMixerId().toUpperCase()})`
      : `🧪 TEST · 2027`;
  }

  function renderModalBodyOnly() {
    const body = document.getElementById('dtBodyHost');
    if (!body) return;
    const mId = activeMixerId();
    const br = NG.MixerBridge;
    const bucket = getScrapeBucket(mId);
    const steps = getGuidedSteps(mId);

    if (state.tab === 'audit') {
      const r = state.probeReport;
      const connectedLive = !!(br && br.connected && br.mode !== 'demo');
      body.innerHTML = `
        <div class="dt-card">
          <div class="dt-card-h">
            <b>🔍 ${mId.toUpperCase()} CANLI MİKSER DENETİMİ & EKSİK TARAYICI</b>
            <div class="dt-row">
              <button type="button" class="dt-btn gr" id="dtRunAuditBtn" ${state.probing ? 'disabled' : ''}>
                ${state.probing ? '⏳ TARANIYOR...' : '▶ CANLI TESTİ BAŞLAT'}
              </button>
              <button type="button" class="dt-btn cy" id="dtCopyJsonBtn">📋 JSON KOPYALA</button>
              <button type="button" class="dt-btn am" id="dtDlRepBtn">⬇ .TXT + .JSON İNDİR</button>
            </div>
          </div>
          ${state.probeProgress ? `<div class="dt-badge warn">${state.probeProgress}</div>` : ''}
          ${!connectedLive ? `<div class="dt-badge warn">⚠ Şu an DEMO modundasın. Gerçek tablet/telefon üzerinden miksere bağlanıp bu testi çalıştırın.</div>` : ''}
          <div class="dt-grid">
            <div class="dt-kpi ${connectedLive ? 'ok' : 'warn'}">
              <small>BAĞLANTI &amp; PROTOKOL</small>
              <b>${br ? `${br.driverId.toUpperCase()} · ${br.mode.toUpperCase()}` : '-'}</b>
            </div>
            <div class="dt-kpi ${r && r.metersLive ? 'ok' : 'warn'}">
              <small>CANLI METRE / RTA</small>
              <b>${r ? `${r.metersLive ? 'AKTİF' : 'YOK'} · RTA ${r.rtaActiveBins}/${r.rtaBinsTotal} (${r.rtaMaxDb} dB)` : (br && br.meters && br.meters.live ? 'AKTİF' : 'TEST BEKLİYOR')}</b>
            </div>
            <div class="dt-kpi ${r && r.unhandledList.length ? 'warn' : 'ok'}">
              <small>DRIVER'DA OLMAYAN GELEN</small>
              <b>${bucket.unhandled.size} ADET</b>
            </div>
            <div class="dt-kpi">
              <small>YAKALANAN BENZERSİZ ADRES</small>
              <b>${bucket.entries.size} ADET</b>
            </div>
          </div>
        </div>
        <div class="dt-card">
          <div class="dt-card-h"><b>📄 DENETİM ÇIKTISI (ANTIGRAVITY / GELİŞTİRİCİ RAPORU)</b></div>
          <pre class="dt-pre" id="dtPreOut"></pre>
        </div>
      `;
      const pre = document.getElementById('dtPreOut');
      if (pre) pre.textContent = buildFullMapText();
      const runBtn = document.getElementById('dtRunAuditBtn');
      if (runBtn) runBtn.onclick = () => runAutoAudit();
      const cpBtn = document.getElementById('dtCopyJsonBtn');
      if (cpBtn) cpBtn.onclick = () => copyReportJson();
      const dlBtn = document.getElementById('dtDlRepBtn');
      if (dlBtn) dlBtn.onclick = () => downloadReport();
      return;
    }

    if (state.tab === 'scrape') {
      const curStep = steps[state.scrapeStepIdx] || steps[0];
      const activeRec = bucket._curStepRec;
      body.innerHTML = `
        <div class="dt-step-box">
          <h4>${curStep.title} (${state.scrapeStepIdx + 1}/${steps.length})</h4>
          <p>${curStep.hint}</p>
          <div class="dt-row" style="margin-top:4px;">
            <button type="button" class="dt-btn ${state.scraping ? 'rd' : 'gr'}" id="dtStepToggleBtn">
              ${state.scraping ? '⏹ BU ADIMI BİTİR & KAYDET' : '● BU ADIMDA KAYDA BAŞLA'}
            </button>
            <button type="button" class="dt-btn" id="dtPrevStepBtn" ${state.scrapeStepIdx <= 0 ? 'disabled' : ''}>◀ ÖNCEKİ</button>
            <button type="button" class="dt-btn am" id="dtNextStepBtn" ${state.scrapeStepIdx >= steps.length - 1 ? 'disabled' : ''}>SONRAKİ ADIM ▸</button>
            <button type="button" class="dt-btn cy" id="dtCopyJsonBtn2">📋 JSON KOPYALA</button>
            <button type="button" class="dt-btn" id="dtDlRepBtn2">⬇ .TXT + .JSON İNDİR</button>
          </div>
        </div>
        <div class="dt-grid">
          <div class="dt-kpi ${state.scraping ? 'ok' : ''}">
            <small>ADIM KAYIT DURUMU</small>
            <b>${state.scraping && activeRec ? `CANLI · ${activeRec.deltaCount} PAKET` : 'HAZIR'}</b>
          </div>
          <div class="dt-kpi">
            <small>FADER KALİBRASYON ÖRNEĞİ</small>
            <b>${bucket.faderSamples.length} ÖLÇÜM</b>
          </div>
          <div class="dt-kpi">
            <small>KAYITLI ADIM SAYISI</small>
            <b>${bucket.stepLogs.length} / ${steps.length}</b>
          </div>
          <div class="dt-kpi ${bucket.unhandled.size ? 'warn' : 'ok'}">
            <small>EKSİK / UNHANDLED</small>
            <b>${bucket.unhandled.size} ADET</b>
          </div>
        </div>
        <div class="dt-card">
          <div class="dt-card-h"><b>🗺 CANLI FULL MAP & ADIM GÜNLÜĞÜ</b></div>
          <pre class="dt-pre" id="dtScrapePre"></pre>
        </div>
      `;
      const sp = document.getElementById('dtScrapePre');
      if (sp) {
        const preview = (activeRec && activeRec.lines.length)
          ? activeRec.lines.slice(-18).join('\n') + '\n\n' + buildFullMapText()
          : buildFullMapText();
        sp.textContent = preview;
      }
      const stBtn = document.getElementById('dtStepToggleBtn');
      if (stBtn) stBtn.onclick = () => toggleStepRecord();
      const prevB = document.getElementById('dtPrevStepBtn');
      if (prevB) prevB.onclick = () => { stopStepIfActive(); state.scrapeStepIdx = Math.max(0, state.scrapeStepIdx - 1); renderModalBodyOnly(); };
      const nextB = document.getElementById('dtNextStepBtn');
      if (nextB) nextB.onclick = () => { stopStepIfActive(); state.scrapeStepIdx = Math.min(steps.length - 1, state.scrapeStepIdx + 1); renderModalBodyOnly(); };
      const cp2 = document.getElementById('dtCopyJsonBtn2');
      if (cp2) cp2.onclick = () => copyReportJson();
      const dl2 = document.getElementById('dtDlRepBtn2');
      if (dl2) dl2.onclick = () => downloadReport();
      return;
    }

    // Raw live RX log + Kilit Yönetimi
    body.innerHTML = `
      <div class="dt-card">
        <div class="dt-card-h">
          <b>📡 CANLI HAM RX PAKET AKIŞI (SON 60 PAKET)</b>
          <div class="dt-row">
            <button type="button" class="dt-btn" id="dtClearRawBtn">TEMİZLE</button>
            <button type="button" class="dt-btn rd" id="dtLockOutBtn">🔒 TEST ADMIN ÇIKIŞ (2027 KAPAT)</button>
          </div>
        </div>
        <pre class="dt-pre" style="max-height:390px;" id="dtRawPre"></pre>
      </div>
    `;
    const rp = document.getElementById('dtRawPre');
    if (rp) {
      rp.textContent = state.rawLog.length
        ? state.rawLog.map(x => `[${x.ts}] (${x.tr}) ${x.key} => ${x.val}${x.handled === false ? ' [UNHANDLED]' : ''}`).join('\n')
        : 'Henüz yakalanan paket yok. Miksere bağlanıp bu pencere açıkken bir kontrolü hareket ettirin.';
    }
    const clBtn = document.getElementById('dtClearRawBtn');
    if (clBtn) clBtn.onclick = () => { state.rawLog = []; renderModalBodyOnly(); };
    const loBtn = document.getElementById('dtLockOutBtn');
    if (loBtn) loBtn.onclick = () => { setUnlocked(false); NG.DevTest.close(); NG.showToast && NG.showToast('Test Admin (2027) kapatıldı'); };
  }

  function stopStepIfActive() {
    const mId = activeMixerId();
    const bucket = getScrapeBucket(mId);
    if (state.scraping && bucket._curStepRec) {
      bucket.stepLogs.push(bucket._curStepRec);
      bucket._curStepRec = null;
      state.scraping = false;
      syncRxTapState();
      syncLauncherBtn();
    }
  }

  function toggleStepRecord() {
    const mId = activeMixerId();
    const bucket = getScrapeBucket(mId);
    const steps = getGuidedSteps(mId);
    if (state.scraping) {
      stopStepIfActive();
    } else {
      const curStep = steps[state.scrapeStepIdx] || steps[0];
      bucket._curStepRec = { stepTitle: curStep.title, ts: Date.now(), deltaCount: 0, lines: [] };
      state.scraping = true;
      syncRxTapState();
      syncLauncherBtn();
    }
    renderModalBodyOnly();
  }

  function copyTextSafe(text, toastMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => NG.showToast && NG.showToast(toastMsg),
        () => fallbackCopy(text, toastMsg)
      );
    } else {
      fallbackCopy(text, toastMsg);
    }
  }

  function fallbackCopy(text, toastMsg) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      NG.showToast && NG.showToast(toastMsg);
    } catch (_) {
      NG.showToast && NG.showToast('Kopyalama başarısız oldu');
    }
  }

  function copyReportJson() {
    const jsonStr = JSON.stringify(buildFullMapJson(), null, 2);
    copyTextSafe(jsonStr, '📋 Full Map JSON panoya kopyalandı');
  }

  function triggerBlobDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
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
  }

  function downloadReport() {
    stopStepIfActive(); // Kayıt açıksa önce son adımı tamamla
    const txt = buildFullMapText();
    const jsonStr = JSON.stringify(buildFullMapJson(), null, 2);
    const mId = activeMixerId();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const txtFilename = `nextgen_full_map_${mId}_${timestamp}.txt`;
    const jsonFilename = `nextgen_full_map_${mId}_${timestamp}.json`;

    // 1. Android MainActivity.FileBridge (NativeFile.saveBoth -> JSON array [txtPath, jsonPath] döner)
    if (window.NativeFile && typeof window.NativeFile.saveBoth === 'function') {
      try {
        const rawRes = window.NativeFile.saveBoth(txtFilename, txt, jsonFilename, jsonStr);
        const parsed = JSON.parse(rawRes);
        if (Array.isArray(parsed) && parsed.length === 2) {
          const txtOk = parsed[0] && !String(parsed[0]).startsWith('ERROR') && !String(parsed[0]).includes('failed');
          const jsonOk = parsed[1] && !String(parsed[1]).startsWith('ERROR') && !String(parsed[1]).includes('failed');
          if (txtOk && jsonOk) {
            NG.showToast && NG.showToast('✓ İndirilenler/NextGenMix/ klasörüne TXT + JSON kaydedildi');
            return;
          }
          console.warn('[DevTest] NativeFile.saveBoth kısmi/hatalı yanıt:', parsed);
        }
      } catch (err) {
        console.error('[DevTest] NativeFile.saveBoth hatası:', err);
      }
    }

    // 2. Masaüstü / Web Tarayıcı Yedeği (Hem TXT hem JSON indirir)
    triggerBlobDownload(txtFilename, txt, 'text/plain;charset=utf-8');
    setTimeout(() => {
      triggerBlobDownload(jsonFilename, jsonStr, 'application/json;charset=utf-8');
    }, 350);
    NG.showToast && NG.showToast('⬇ Full Map (.txt ve .json) indirildi');
  }

  function renderModal() {
    const { modal } = ensureDom();
    if (!state.modalOpen) {
      modal.classList.add('hidden');
      syncRxTapState();
      return;
    }
    modal.classList.remove('hidden');
    syncRxTapState();

    if (!state.unlocked) {
      modal.innerHTML = `
        <div class="dt-win" style="width:min(420px,95vw);height:auto;">
          <div class="dt-head">
            <div class="dt-title"><b>🧪 TEST ADMIN GİRİŞİ (GEÇİCİ EKLENTİ)</b></div>
            <button type="button" class="dt-btn" id="dtCloseBtn">✕ KAPAT</button>
          </div>
          <div class="dt-body">
            <div class="dt-card">
              <p style="margin:0;font-size:11.5px;line-height:1.45;color:#cfe0ee;">
                Lisans yüklemeden tüm mikserlere (XR18, X32, Qu-24) bağlanmak ve canlı harita/test modunu açmak için Test Admin şifresini (<b>2027</b>) girin.
              </p>
              <div class="dt-pin-row">
                <input id="dtPinInput" class="dt-pin-in" type="password" inputmode="numeric" maxlength="6" placeholder="••••">
                <button type="button" class="dt-btn am" id="dtPinGoBtn">AÇ (TEST ADMIN)</button>
              </div>
              ${state.pinError ? `<div class="dt-badge err">${state.pinError}</div>` : ''}
            </div>
          </div>
        </div>
      `;
      const cl = document.getElementById('dtCloseBtn');
      if (cl) cl.onclick = () => NG.DevTest.close();
      const inp = document.getElementById('dtPinInput');
      const go = document.getElementById('dtPinGoBtn');
      const submit = () => {
        const v = inp ? inp.value.trim() : '';
        if (v === TEST_PIN) {
          state.pinError = '';
          setUnlocked(true);
          NG.showToast && NG.showToast('🧪 Test Admin (2027) aktif!');
          renderModal();
        } else {
          state.pinError = 'Hatalı şifre! Test Admin şifresi 2027.';
          renderModal();
        }
      };
      if (go) go.onclick = submit;
      if (inp) {
        inp.focus();
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
      }
      return;
    }

    const mId = activeMixerId().toUpperCase();
    modal.innerHTML = `
      <div class="dt-win">
        <div class="dt-head">
          <div class="dt-title">
            <b>🧪 TEST ADMIN (2027) · ${mId} DENETİM &amp; FULL MAP KAZIYICI</b>
            <span class="dt-badge ok">LİSANS BYPASS AÇIK</span>
          </div>
          <button type="button" class="dt-btn" id="dtCloseBtn">✕ KAPAT</button>
        </div>
        <div class="dt-tabs">
          <button type="button" class="dt-tab ${state.tab === 'audit' ? 'on' : ''}" data-dttab="audit">🔍 OTOMATİK TEST &amp; EKSİK KONTROLÜ</button>
          <button type="button" class="dt-tab ${state.tab === 'scrape' ? 'on' : ''}" data-dttab="scrape">🗺 ADIM ADIM FULL MAP KAZIMA</button>
          <button type="button" class="dt-tab ${state.tab === 'raw' ? 'on' : ''}" data-dttab="raw">📡 CANLI RX AKIŞI</button>
        </div>
        <div class="dt-body" id="dtBodyHost"></div>
      </div>
    `;
    const cl = document.getElementById('dtCloseBtn');
    if (cl) cl.onclick = () => NG.DevTest.close();
    modal.querySelectorAll('[data-dttab]').forEach(t => {
      t.onclick = () => {
        state.tab = t.dataset.dttab;
        renderModal();
      };
    });
    renderModalBodyOnly();
  }

  /* ---------------- Dışa Açık Tek Modül API'si ---------------- */
  NG.DevTest = {
    isBypassActive() {
      return !!state.unlocked;
    },
    tryPinUnlock(pin) {
      if (String(pin || '').trim() === TEST_PIN) {
        setUnlocked(true);
        return true;
      }
      return false;
    },
    tryLicenseInput(raw) {
      if (String(raw || '').trim() === TEST_PIN) {
        setUnlocked(true);
        return true;
      }
      return false;
    },
    renderLicenseButtonHtml() {
      return state.unlocked
        ? `<button type="button" class="st-big-act am" data-stact="devtest-open">🧪 TEST &amp; FULL MAP (2027 AÇIK)</button>`
        : `<button type="button" class="st-big-act am" data-stact="devtest-open">🧪 TEST MODU (2027)</button>`;
    },
    open(defaultTab) {
      if (defaultTab) state.tab = defaultTab;
      state.pinError = '';
      state.modalOpen = true;
      renderModal();
    },
    close() {
      state.modalOpen = false;
      renderModal();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => syncLauncherBtn());
  } else {
    syncLauncherBtn();
  }
})();