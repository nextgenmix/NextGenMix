/* =========================================================
   NEXTGEN MIX · modules/dev-scraper/dev-test-bypass.js
   [GEÇİCİ GELİŞTİRİCİ TEST & MODÜLER TAM HARİTA KAZIYICI ÇEKİRDEĞİ]
   - Test Admin Şifresi: 2027 (LİSANS veya ACCESS PIN alanından da geçerli)
   - Modüler Eklenti Kayıt Defteri: NG.DevScrapers[mixerId]
     Standart sözleşme: id, name, transportType, getCapabilities(),
     getGuidedSteps(), runFullSweep(ctx), runFxSweep(ctx),
     onPacket(pkt, bucket, fxb, ctx), renderFxPanel(hostEl, ctx),
     buildExtraReport(bucket, fxb, rep)
   - Test Admin (2027) kapalıyken 0 RX tap, 0 bellek yükü.
   - Final APK'da yalnızca modules/dev-scraper/ klasörü ve index.html
     satırları kaldırılarak temizce çıkarılır.
   ========================================================= */
(() => {
  'use strict';
  const NG = (window.NG = window.NG || {});
  NG.DevScrapers = NG.DevScrapers || {};

  const TEST_PIN = '2027';
  const STORAGE_KEY = 'ngmix_dev_admin_2027_v1';
  const pad2 = n => String(n).padStart(2, '0');
  const pad3 = n => String(n).padStart(3, '0');
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const state = {
    unlocked: false,
    modalOpen: false,
    tab: 'audit', // 'audit' | 'scrape' | 'gap' | 'fx' | 'raw'
    probing: false,
    probeMode: 'full', // 'quick' | 'full'
    cancelRequested: false,
    probeDone: 0,
    probeTotal: 0,
    probePhase: '',
    probeReport: null,
    scraping: false,
    scrapeStepIdx: 0,
    freezeUi: false,
    scrapeMap: {}, // mixerId -> bucket
    fxSlot: 4,
    fxScanning: false,
    fxStopReq: false,
    fxListening: false,
    fxProgress: '',
    fxDone: 0,
    fxTotal: 0,
    fxMap: {}, // mixerId -> fxBucket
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
    syncRxTapState();
    syncLauncherBtn();
    if (typeof NG.renderSettings === 'function' && NG.S && (NG.S.screen === 'setup' || NG.S.screen === 'settings')) {
      NG.renderSettings();
    }
  }

  function activeMixerId() {
    const br = NG.MixerBridge;
    const id = (br && br.driverId) || (NG.S && NG.S.mixer) || 'xr18';
    return id === 'demo' ? 'xr18' : id;
  }

  function getScraper(mixerId) {
    const id = mixerId || activeMixerId();
    return NG.DevScrapers[id] || NG.DevScrapers.xr18 || null;
  }

  function hexStr(u8, limit = 48) {
    if (!u8) return '';
    const n = Math.min(limit, u8.length);
    const out = [];
    for (let i = 0; i < n; i++) out.push(u8[i].toString(16).padStart(2, '0'));
    return out.join(' ') + (u8.length > limit ? ` ... (+${u8.length - limit}B)` : '');
  }

  function fmtOscArgs(args) {
    if (!Array.isArray(args) || !args.length) return '';
    return args.map(a => {
      if (a instanceof Uint8Array) return `<blob:${a.length}B>`;
      if (typeof a === 'number') return Number.isInteger(a) ? String(a) : a.toFixed(5);
      return JSON.stringify(a);
    }).join(', ');
  }

  function serializeArgsForJson(args) {
    if (!Array.isArray(args)) return [];
    return args.map(a => {
      if (a instanceof Uint8Array) return { type: 'blob', bytes: a.length, hexPreview: hexStr(a, 32) };
      if (typeof a === 'number') return Number.isInteger(a) ? a : Number(a.toFixed(6));
      return a;
    });
  }

  function getScrapeBucket(mixerId) {
    if (!state.scrapeMap[mixerId]) {
      state.scrapeMap[mixerId] = {
        mixerId,
        capturedAt: new Date().toISOString(),
        entries: new Map(),     // key -> { count, lastVal, lastRawArgs, handled, transport, hex }
        unhandled: new Map(),   // key -> { val, transport, count, hex }
        opStats: new Map(),     // opKey -> { total, handled, unhandled, sampleHex, sampleSummary }
        meterStats: new Map(),  // meterAddr -> { count, lastBytes, lastTs }
        stepLogs: [],           // { stepTitle, ts, deltaCount, lines }
        faderSamples: [],       // { ts, strip, rawVal, dbEst }
        extra: {}               // Eklentiye özel kalıcı alanlar (X32 libs, Qu-24 raw blocks vb.)
      };
    }
    return state.scrapeMap[mixerId];
  }

  function getFxBucket(mixerId) {
    if (!state.fxMap[mixerId]) {
      state.fxMap[mixerId] = {
        mixerId,
        capturedAt: new Date().toISOString(),
        activeTypes: {},        // slot1..8 -> typeId
        slotMeta: {},           // slot1..8 -> { type, insert, srcL, srcR }
        types: new Map(),       // typeId -> { typeId, insert, srcL, srcR, pars: {}, designNote: '', updatedAt: '' }
        liveLog: [],
        quFrames: [],           // Qu-24 için 3000 kayda kadar canlı çerçeve tamponu
        designNotes: [],
        extra: {}               // Qu-24 presetSnapshots, byteDiff, motorNotes vb.
      };
    }
    return state.fxMap[mixerId];
  }

  /* ---------------- Ortak Kayıt Yardımcıları ---------------- */
  let probeCollector = null;
  let fxSweepCollector = null;

  function recordEntry(bucket, key, valDesc, rawArgs, transport, handled, hexPreview) {
    if (!key) return;
    const prev = bucket.entries.get(key) || {
      count: 0,
      lastVal: '',
      lastRawArgs: null,
      handled,
      transport: transport || 'osc',
      hex: ''
    };
    prev.count += 1;
    prev.lastVal = valDesc;
    if (rawArgs !== undefined) prev.lastRawArgs = rawArgs;
    prev.transport = transport || prev.transport;
    if (handled !== null && handled !== undefined) prev.handled = handled;
    if (hexPreview) prev.hex = hexPreview;
    bucket.entries.set(key, prev);

    if (handled === false) {
      const uPrev = bucket.unhandled.get(key) || { val: valDesc, transport, count: 0, hex: hexPreview || '' };
      uPrev.val = valDesc;
      uPrev.count += 1;
      if (hexPreview) uPrev.hex = hexPreview;
      bucket.unhandled.set(key, uPrev);
    }

    if (state.scraping && bucket._curStepRec) {
      const rec = bucket._curStepRec;
      rec.deltaCount += 1;
      const nowIso = new Date().toISOString().slice(11, 23);
      if (rec.lines.length < 400) {
        rec.lines.push(`[${nowIso}] (${transport}) ${key} -> ${valDesc}${handled === false ? ' [UNHANDLED]' : ''}`);
      }
    }
  }

  function recordOpStat(bucket, opKey, handled, hex, summary) {
    if (!opKey) return;
    const cur = bucket.opStats.get(opKey) || { total: 0, handled: 0, unhandled: 0, sampleHex: '', sampleSummary: '' };
    cur.total += 1;
    if (handled) cur.handled += 1;
    else cur.unhandled += 1;
    if (hex) cur.sampleHex = hex;
    if (summary) cur.sampleSummary = summary;
    bucket.opStats.set(opKey, cur);
  }

  function pushRawLog(tr, key, val, handled) {
    if (!state.modalOpen || state.freezeUi) return;
    const nowIso = new Date().toISOString().slice(11, 23);
    state.rawLog.unshift({ ts: nowIso, tr, key, val, handled });
    if (state.rawLog.length > 100) state.rawLog.pop();
    scheduleModalRefresh();
  }

  function recordOscFxPacket(pkt, fxb, nowIso) {
    const addr = pkt.address || '';
    const isFxAddr = /^\/fx\/|^\/rtn\/[1-4]\/|^\/fxrtn\/|^\/fxsend\/|^\/(ch|bus|lr|main|mtx)\/.*\/insert\//.test(addr);
    if (!isFxAddr) return;
    const arg0 = Array.isArray(pkt.args) ? pkt.args[0] : undefined;
    if (fxSweepCollector) {
      fxSweepCollector.set(addr, { args: pkt.args || [], val: arg0, ts: performance.now() });
    }
    const mSlot = addr.match(/^\/fx\/([1-8])\/(type|insert|source\/l|source\/r|par\/(\d{2}))$/);
    if (mSlot) {
      const sNum = +mSlot[1];
      const kind = mSlot[2];
      if (!fxb.slotMeta[sNum]) fxb.slotMeta[sNum] = { type: null, insert: null, srcL: null, srcR: null };
      if (kind === 'type' && typeof arg0 === 'number') {
        const tid = arg0 | 0;
        fxb.activeTypes[sNum] = tid;
        fxb.slotMeta[sNum].type = tid;
        if (!fxb.types.has(tid)) {
          fxb.types.set(tid, { typeId: tid, insert: fxb.slotMeta[sNum].insert, srcL: null, srcR: null, pars: {}, designNote: '', updatedAt: nowIso });
        }
      } else if (kind === 'insert' && typeof arg0 === 'number') {
        fxb.slotMeta[sNum].insert = arg0 | 0;
        const tid = fxb.activeTypes[sNum];
        if (tid != null && fxb.types.has(tid)) fxb.types.get(tid).insert = arg0 | 0;
      } else if (kind === 'source/l' && typeof arg0 === 'number') {
        fxb.slotMeta[sNum].srcL = arg0 | 0;
      } else if (kind === 'source/r' && typeof arg0 === 'number') {
        fxb.slotMeta[sNum].srcR = arg0 | 0;
      } else if (mSlot[3]) {
        const pNum = +mSlot[3];
        const tid = fxb.activeTypes[sNum];
        if (tid != null && typeof arg0 === 'number' && !Number.isNaN(arg0)) {
          if (!fxb.types.has(tid)) {
            fxb.types.set(tid, { typeId: tid, insert: fxb.slotMeta[sNum].insert, srcL: null, srcR: null, pars: {}, designNote: '', updatedAt: nowIso });
          }
          const tRec = fxb.types.get(tid);
          const isInt = Number.isInteger(arg0) && (arg0 === 0 || arg0 === 1 || arg0 > 1);
          const prevP = tRec.pars[pNum] || { val: arg0, rawType: isInt ? 'int' : 'float', min: arg0, max: arg0, count: 0 };
          prevP.val = arg0;
          if (!Number.isInteger(arg0)) prevP.rawType = 'float';
          if (arg0 < prevP.min) prevP.min = arg0;
          if (arg0 > prevP.max) prevP.max = arg0;
          prevP.count += 1;
          tRec.pars[pNum] = prevP;
          tRec.updatedAt = nowIso;
        }
      }
    }
    if (state.fxListening || state.fxScanning) {
      fxb.liveLog.push(`[${nowIso}] ${addr} = ${fmtOscArgs(pkt.args)}`);
      if (fxb.liveLog.length > 400) fxb.liveLog.shift();
    }
  }

  /* ---------------- Canlı Paket Dinleyici (_rxTap) ---------------- */
  function onBridgeRxPacket(pkt) {
    if (!pkt) return;
    const mId = activeMixerId();
    const bucket = getScrapeBucket(mId);
    const fxb = getFxBucket(mId);
    const nowIso = new Date().toISOString().slice(11, 23);
    const plugin = getScraper(mId);

    // 0. OSC metre akışı (/meters/*) — rawLog'u boğmadan say
    if (pkt.transport === 'osc-meter') {
      const ms = bucket.meterStats.get(pkt.address) || { count: 0, lastBytes: 0, lastTs: nowIso };
      ms.count += 1;
      ms.lastBytes = pkt.bytes || 0;
      ms.lastTs = nowIso;
      bucket.meterStats.set(pkt.address, ms);
      return;
    }

    // Eklenti kendi paket ayrıştırıcısına sahipse önce ona ver
    if (plugin && typeof plugin.onPacket === 'function') {
      const ctx = {
        nowIso,
        fxb,
        probeCollector,
        fxSweepCollector,
        fxListening: state.fxListening,
        fxScanning: state.fxScanning,
        recordEntry: (k, v, raw, tr, h, hx) => recordEntry(bucket, k, v, raw, tr, h, hx),
        recordOpStat: (op, h, hx, sum) => recordOpStat(bucket, op, h, hx, sum),
        pushRawLog,
        recordOscFxPacket: () => recordOscFxPacket(pkt, fxb, nowIso),
        scheduleRefresh: scheduleModalRefresh
      };
      const consumed = plugin.onPacket(pkt, bucket, fxb, ctx);
      if (consumed === true) return;
    }

    // Varsayılan OSC yakalayıcı (fallback)
    if (pkt.transport === 'osc') {
      recordOscFxPacket(pkt, fxb, nowIso);
      const key = pkt.address;
      const valDesc = fmtOscArgs(pkt.args);
      const rawArgs = serializeArgsForJson(pkt.args);
      if (probeCollector) {
        probeCollector.set(pkt.address, { val: valDesc, rawArgs, handled: pkt.handled, ts: performance.now() });
      }
      recordEntry(bucket, key, valDesc, rawArgs, 'osc', pkt.handled, '');
      pushRawLog('osc', key, valDesc, pkt.handled);
    }
  }

  let refreshTimer = null;
  function scheduleModalRefresh() {
    if (refreshTimer || !state.modalOpen) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      if (state.modalOpen) updateLiveViews();
    }, 280);
  }

  function syncRxTapState() {
    const br = NG.MixerBridge;
    if (!br) return;
    const needTap = !!(state.unlocked && (state.modalOpen || state.scraping || state.probing || state.fxListening || state.fxScanning || state.unlocked));
    // Test Admin (2027) kapalıysa 0 RX tap, 0 bellek yükü!
    br._rxTap = state.unlocked ? onBridgeRxPacket : null;
    void needTap;
  }

  /* ---------------- Ortak OSC 2-Dalgalı (Burst + Retry) Kazıyıcı ---------------- */
  async function runOscTwoWaveSweep(addrs, ctx) {
    const { br, drv, setProgress, isCancelled, setProbeCollector, getProbeCollector } = ctx;
    const collector = new Map();
    setProbeCollector(collector);

    if (typeof drv.meterSubscribeCmds === 'function') {
      const subs = drv.meterSubscribeCmds();
      subs.forEach(s => br._sendRaw(s.address, s.args || []));
    }

    // 1. Dalga: Hız kontrollü seri tarama (10 paket / 20ms)
    const BURST = 10;
    const DELAY_MS = 20;
    for (let i = 0; i < addrs.length; i++) {
      if (isCancelled()) break;
      const addr = addrs[i];
      br._sendRaw(addr, []);
      if (i % BURST === BURST - 1 || i === addrs.length - 1) {
        setProgress(i + 1, addrs.length, `1. Dalga (${i + 1}/${addrs.length}): ${addr}`);
        await sleep(DELAY_MS);
      }
    }

    if (!isCancelled()) {
      setProgress(addrs.length, addrs.length, 'Yanıtlar toplanıyor (450 ms)...');
      await sleep(450);
    }

    // 2. Dalga: Yanıtsız kalan adresler için otomatik Retry (Wi-Fi paket kaybı koruması)
    if (!isCancelled()) {
      const curCol = getProbeCollector() || collector;
      const missed = addrs.filter(a => !curCol.has(a));
      if (missed.length > 0 && missed.length <= 1500) {
        setProgress(addrs.length, addrs.length, `2. Dalga Yeniden Deneme (${missed.length} yanıtsız adres)...`);
        for (let i = 0; i < missed.length; i++) {
          if (isCancelled()) break;
          br._sendRaw(missed[i], []);
          if (i % 8 === 7 || i === missed.length - 1) {
            setProgress(addrs.length, addrs.length, `2. Dalga Retry (${i + 1}/${missed.length}): ${missed[i]}`);
            await sleep(24);
          }
        }
        await sleep(500);
      }
    }

    const finalCol = getProbeCollector() || collector;
    const probeRes = addrs.map(addr => {
      const hit = finalCol.get(addr);
      return {
        addr,
        ok: !!hit,
        val: hit ? hit.val : 'CEVAP YOK',
        rawArgs: hit ? hit.rawArgs : null,
        handled: hit ? hit.handled : null
      };
    });
    setProbeCollector(null);
    return { probeRes };
  }

  /* ---------------- Ortak OSC FX DNA Kazıyıcı (0..59) ---------------- */
  function classifyFxDesign(rec) {
    const pNums = Object.keys(rec.pars || {}).map(Number).sort((a, b) => a - b);
    const cnt = pNums.length;
    let intCnt = 0, fltCnt = 0;
    pNums.forEach(k => {
      if (rec.pars[k].rawType === 'int') intCnt++;
      else fltCnt++;
    });
    let layout = 'STANDARD_KNOB';
    if (cnt >= 60) layout = 'DUAL_GEQ_31_OR_64PAR';
    else if (cnt >= 31 && cnt <= 34) layout = 'STEREO_GEQ_31';
    else if (cnt >= 45) layout = 'MULTIBAND_OR_COMPLEX_50+';
    else if (cnt >= 16) layout = 'DUAL_AB_OR_EXTENDED';
    else if (intCnt >= fltCnt && cnt > 0) layout = 'SWITCH_HEAVY_PANEL';
    return { cnt, intCnt, fltCnt, layout, pNums };
  }

  async function runOscFxDnaSweep(opts, ctx) {
    const { maxSlot, isX32 } = opts;
    const { br, fxb, slot, setFxProgress, isFxStopped, setFxSweepCollector, getFxSweepCollector } = ctx;
    const sNum = Math.max(1, Math.min(maxSlot, slot | 0));
    const maxType = 59;

    setFxProgress(0, maxType + 1, `Tüm FX slotları (1..${maxSlot}) mevcut durum okunuyor...`);
    for (let s = 1; s <= maxSlot; s++) {
      br._sendRaw(`/fx/${s}/type`, []);
      if (isX32) {
        br._sendRaw(`/fx/${s}/source/l`, []);
        br._sendRaw(`/fx/${s}/source/r`, []);
      } else {
        br._sendRaw(`/fx/${s}/insert`, []);
      }
      await sleep(25);
    }
    await sleep(260);

    const origMeta = fxb.slotMeta[sNum] || {};
    const origType = origMeta.type != null ? origMeta.type : 0;
    const origIns = origMeta.insert != null ? origMeta.insert : null;
    const origSrcL = origMeta.srcL != null ? origMeta.srcL : null;
    const origSrcR = origMeta.srcR != null ? origMeta.srcR : null;

    for (let tid = 0; tid <= maxType; tid++) {
      if (isFxStopped()) break;
      setFxProgress(tid + 1, maxType + 1, `FX${sNum} taranıyor: Type ${tid}/${maxType} (par/01..64)...`);

      const col = new Map();
      setFxSweepCollector(col);
      br._sendRaw(`/fx/${sNum}/type`, [{ type: 'i', value: tid }]);
      await sleep(85);

      br._sendRaw(`/fx/${sNum}/type`, []);
      if (isX32) {
        br._sendRaw(`/fx/${sNum}/source/l`, []);
        br._sendRaw(`/fx/${sNum}/source/r`, []);
      } else {
        br._sendRaw(`/fx/${sNum}/insert`, []);
      }
      for (let p = 1; p <= 64; p++) {
        br._sendRaw(`/fx/${sNum}/par/${pad2(p)}`, []);
        if (p % 16 === 0) await sleep(18);
      }
      await sleep(175);

      const curCol = getFxSweepCollector() || col;
      const tHit = curCol.get(`/fx/${sNum}/type`);
      const realTid = tHit && typeof tHit.val === 'number' ? (tHit.val | 0) : tid;
      if (realTid === tid) {
        const rec = fxb.types.get(tid) || {
          typeId: tid, insert: null, srcL: null, srcR: null,
          pars: {}, designNote: '', updatedAt: new Date().toISOString().slice(11, 23)
        };
        const insHit = curCol.get(`/fx/${sNum}/insert`);
        if (insHit && typeof insHit.val === 'number') rec.insert = insHit.val | 0;
        const slHit = curCol.get(`/fx/${sNum}/source/l`);
        const srHit = curCol.get(`/fx/${sNum}/source/r`);
        if (slHit && typeof slHit.val === 'number') rec.srcL = slHit.val | 0;
        if (srHit && typeof srHit.val === 'number') rec.srcR = srHit.val | 0;
        for (let p = 1; p <= 64; p++) {
          const pHit = curCol.get(`/fx/${sNum}/par/${pad2(p)}`);
          if (pHit && typeof pHit.val === 'number' && !Number.isNaN(pHit.val)) {
            const v = pHit.val;
            const isInt = Number.isInteger(v) && (v === 0 || v === 1 || v > 1);
            const prev = rec.pars[p] || { val: v, rawType: isInt ? 'int' : 'float', min: v, max: v, count: 0 };
            prev.val = v;
            if (!Number.isInteger(v)) prev.rawType = 'float';
            if (v < prev.min) prev.min = v;
            if (v > prev.max) prev.max = v;
            prev.count += 1;
            rec.pars[p] = prev;
          }
        }
        fxb.types.set(tid, rec);
      }
      setFxSweepCollector(null);
    }

    // Slotu başlangıç haline döndür
    br._sendRaw(`/fx/${sNum}/type`, [{ type: 'i', value: origType }]);
    if (isX32) {
      if (origSrcL !== null) { await sleep(35); br._sendRaw(`/fx/${sNum}/source/l`, [{ type: 'i', value: origSrcL }]); }
      if (origSrcR !== null) { await sleep(35); br._sendRaw(`/fx/${sNum}/source/r`, [{ type: 'i', value: origSrcR }]); }
    } else if (origIns !== null) {
      await sleep(40);
      br._sendRaw(`/fx/${sNum}/insert`, [{ type: 'i', value: origIns }]);
    }

    setFxProgress(maxType + 1, maxType + 1, `✓ Tamamlandı: ${fxb.types.size} benzersiz FX motoru kazındı (FX${sNum} eski haline döndü)`);
  }

  /* ---------------- Kapsamlı Tam Harita Kazıma Motoru ---------------- */
  async function runSweep(mode = 'full') {
    const br = NG.MixerBridge;
    const mId = activeMixerId();
    const plugin = getScraper(mId);
    const bucket = getScrapeBucket(mId);

    state.probeMode = mode;
    state.probing = true;
    state.cancelRequested = false;
    state.probeDone = 0;
    state.probeTotal = 0;
    state.probePhase = `${mId.toUpperCase()} kazıma hazırlanıyor...`;
    syncRxTapState();
    renderModalBodyOnly();

    const drv = br && br.getDriver ? br.getDriver() : null;
    const brMode = br ? br.mode : 'demo';
    const connected = !!(br && br.connected && brMode !== 'demo');
    const meters = (br && br.meters) || {};
    let probeRes = [];

    if (connected && plugin && typeof plugin.runFullSweep === 'function') {
      const res = await plugin.runFullSweep({
        br,
        drv,
        mode,
        bucket,
        fxb: getFxBucket(mId),
        sleep,
        isCancelled: () => state.cancelRequested,
        setProgress: (done, total, phase) => {
          state.probeDone = done;
          state.probeTotal = total;
          state.probePhase = phase;
          updateProgressOnly();
        },
        setProbeCollector: c => { probeCollector = c; },
        getProbeCollector: () => probeCollector
      });
      if (res && Array.isArray(res.probeRes)) probeRes = res.probeRes;
    }

    probeCollector = null;
    state.probing = false;
    state.probePhase = state.cancelRequested ? 'Tarama kullanıcı tarafından durduruldu' : '';

    const rtaArr = meters.rta || [];
    let rtaActiveBins = 0;
    let rtaMax = -90;
    for (let i = 0; i < rtaArr.length; i++) {
      if (rtaArr[i] > -89) rtaActiveBins++;
      if (rtaArr[i] > rtaMax) rtaMax = rtaArr[i];
    }

    const auxObj = (NG.S && NG.S.ch && NG.S.ch[16]) || null;
    state.probeReport = {
      ts: new Date().toLocaleTimeString('tr-TR'),
      modeUsed: mode,
      cancelled: state.cancelRequested,
      mixerId: mId,
      bridgeMode: brMode,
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
      mappedOkCount: probeRes.filter(x => x.ok && x.handled === true).length,
      missingInDriverProbes: probeRes.filter(x => x.ok && x.handled === false)
    };
    syncRxTapState();
    renderModalBodyOnly();
  }

  /* ---------------- FX Kazıyıcı Tetikleyici ---------------- */
  async function runAutoFxSweep() {
    const br = NG.MixerBridge;
    const mId = activeMixerId();
    const plugin = getScraper(mId);
    const fxb = getFxBucket(mId);
    const connectedLive = !!(br && br.connected && br.mode !== 'demo');
    if (!connectedLive) {
      NG.showToast && NG.showToast('⚠ FX kazıma için gerçek miksere bağlanın');
      return;
    }
    if (!plugin || typeof plugin.runFxSweep !== 'function') {
      NG.showToast && NG.showToast('⚠ Bu mikser için FX kazıyıcı eklentisi bulunamadı');
      return;
    }

    state.fxScanning = true;
    state.fxStopReq = false;
    state.fxDone = 0;
    state.fxTotal = 0;
    syncRxTapState();
    syncLauncherBtn();
    renderModalBodyOnly();

    try {
      await plugin.runFxSweep({
        br,
        drv: br.getDriver ? br.getDriver() : null,
        bucket: getScrapeBucket(mId),
        fxb,
        slot: state.fxSlot,
        sleep,
        isFxStopped: () => state.fxStopReq,
        setFxProgress: (done, total, msg) => {
          state.fxDone = done;
          state.fxTotal = total;
          state.fxProgress = msg;
          updateFxProgressOnly();
        },
        setFxSweepCollector: c => { fxSweepCollector = c; },
        getFxSweepCollector: () => fxSweepCollector,
        setFxListening: on => { state.fxListening = !!on; },
        render: () => renderModalBodyOnly()
      });
    } finally {
      fxSweepCollector = null;
      state.fxScanning = false;
      state.fxStopReq = false;
      syncRxTapState();
      syncLauncherBtn();
      renderModalBodyOnly();
    }
  }

  /* ---------------- Kapsamlı Fark & Boşluk (Gap) Analizi ---------------- */
  function buildGapAnalysis(mId) {
    const bucket = getScrapeBucket(mId);
    const rep = state.probeReport && state.probeReport.mixerId === mId ? state.probeReport : null;
    const plugin = getScraper(mId);
    const caps = plugin && typeof plugin.getCapabilities === 'function' ? plugin.getCapabilities() : null;

    const missingInDriver = [];
    bucket.unhandled.forEach((info, k) => {
      missingInDriver.push({ key: k, transport: info.transport, count: info.count, sampleVal: info.val, hex: info.hex });
    });

    const missedByMixer = rep ? rep.probeRes.filter(r => !r.ok).map(r => r.addr) : [];
    const missedGroups = {};
    missedByMixer.forEach(addr => {
      const parts = addr.split('/').filter(Boolean);
      const grp = parts.length >= 2 ? `/${parts[0]}/${parts[1]}` : `/${parts[0] || ''}`;
      missedGroups[grp] = (missedGroups[grp] || 0) + 1;
    });

    const opMatrix = [];
    bucket.opStats.forEach((st, opKey) => {
      opMatrix.push({ opKey, ...st });
    });
    opMatrix.sort((a, b) => a.unhandled === b.unhandled ? b.total - a.total : b.unhandled - a.unhandled);

    return {
      caps,
      missingInDriver,
      missedByMixer,
      missedGroups,
      opMatrix
    };
  }

  function buildUiStateSnapshot() {
    const S = NG.S || {};
    const G = NG.G || {};
    return {
      mixer: S.mixer,
      sr: S.sr,
      sel: S.sel,
      channelsCount: Array.isArray(S.ch) ? S.ch.length : 0,
      channels: Array.isArray(S.ch) ? S.ch.map((c, i) => ({
        idx: i, name: c.name, src: c.src, db: c.db, mute: c.mute, pan: c.pan,
        gain: c.gain, trim: c.trim, v48: c.v48, pad: c.pad, phase: c.phase,
        lc: c.lc, lcFreq: c.lcFreq, lrAssign: c.lrAssign, link: c.link,
        amix: c.amix, amixW: c.amixW,
        eq: c.eq, gate: c.gate, comp: c.comp, ducker: c.ducker
      })) : [],
      busesCount: Array.isArray(S.buses) ? S.buses.length : 0,
      buses: Array.isArray(S.buses) ? S.buses.map((b, i) => ({
        idx: i, name: b.name, db: G.busDb ? G.busDb[i] : 0, mute: !!(G.busMute && G.busMute[i]),
        pan: b.pan, eq: b.eq, geq28: b.geq28, comp: b.comp, dlyOn: b.dlyOn, dlyMs: b.dlyMs
      })) : [],
      mainLr: {
        db: G.mdb, mute: G.mmute,
        eq: S.mainLr && S.mainLr.eq, geq28: S.mainLr && S.mainLr.geq28,
        comp: S.mainLr && S.mainLr.comp, dlyOn: S.mainLr && S.mainLr.dlyOn, dlyMs: S.mainLr && S.mainLr.dlyMs
      },
      fxRack: Array.isArray(S.fxRack) ? S.fxRack.map((f, i) => ({
        slot: i + 1, name: f.name, quHwName: f.quHwName, xrTypeId: f.xrTypeId,
        kind: f.kind, mode: f.mode, db: G.fxDb ? G.fxDb[i] : 0, mute: !!(G.fxMute && G.fxMute[i]),
        main: f.main, p1: f.p1, p2: f.p2, p3: f.p3, damp: f.damp, lc: f.lc, width: f.width,
        geqA: f.geqA, geqB: f.geqB
      })) : []
    };
  }

  /* ---------------- Rapor & Full-Map Metni + JSON Oluşturma ---------------- */
  function buildFullMapText() {
    const mId = activeMixerId();
    const br = NG.MixerBridge;
    const plugin = getScraper(mId);
    const bucket = getScrapeBucket(mId);
    const fxb = getFxBucket(mId);
    const rep = state.probeReport && state.probeReport.mixerId === mId ? state.probeReport : null;
    const gap = buildGapAnalysis(mId);
    const extraRep = (plugin && typeof plugin.buildExtraReport === 'function')
      ? plugin.buildExtraReport(bucket, fxb, rep)
      : { txtSections: [], jsonExtra: {} };
    const lines = [];

    lines.push('==================================================================');
    lines.push(`NEXTGEN MIX FULL MAP & SCRAPER REPORT (${mId.toUpperCase()} · ${plugin ? plugin.name : mId})`);
    lines.push(`Tarih: ${new Date().toISOString()}`);
    lines.push(`Durum: ${br ? `${br.health} (${br.healthMsg || '-'})` : 'NO BRIDGE'} | Mod: ${br ? br.mode : '-'} | IP: ${br ? br.host + ':' + br.port : '-'}`);
    if (br && br.mixerInfo) {
      lines.push(`Donanim: ${br.mixerInfo.model || '-'} | FW: ${br.mixerInfo.firmware || '-'} | Ad: ${br.mixerInfo.name || '-'}`);
    }
    if (gap.caps) {
      lines.push(`Yetenekler: CH=${gap.caps.channels} | Bus=${gap.caps.buses} | FX=${gap.caps.fxSlots} | GEQ=${gap.caps.geq} | Automix=${gap.caps.automix} | Lib=${gap.caps.library}`);
    }
    if (rep) {
      lines.push(`Son Tarama (${rep.modeUsed.toUpperCase()}): OK=${rep.okCount} | Driver Eslesen=${rep.mappedOkCount} | Driver Eksik=${rep.missingInDriverProbes.length} | Yanitsiz=${rep.missCount}`);
      lines.push(`Metre Canli: ${rep.metersLive} | RTA Aktif Bin: ${rep.rtaActiveBins}/${rep.rtaBinsTotal} (Max ${rep.rtaMaxDb} dB) | AMIX: ${rep.amixLive}`);
    }
    lines.push('==================================================================');

    // 1. [MISSING_IN_DRIVER]
    lines.push('');
    lines.push(`[1] [MISSING_IN_DRIVER] DRIVER TARAFINDAN ISLENMEYEN ADRESLER & CERCEVELER (${gap.missingInDriver.length})`);
    if (gap.missingInDriver.length) {
      gap.missingInDriver.forEach(u => {
        lines.push(`  [MISSING_IN_DRIVER] (${u.transport} x${u.count}) ${u.key} => ${u.sampleVal}`);
      });
    } else {
      lines.push('  (Yok — yakalanan tüm gelen veriler driver tarafından işlendi)');
    }

    // 2. OP-CODE ÖZET MATRİSİ
    if (gap.opMatrix.length) {
      lines.push('');
      lines.push(`[2] PROTOKOL KOMUT / OPCODE KAPSAMA MATRISI (${gap.opMatrix.length} benzersiz kod)`);
      gap.opMatrix.forEach(op => {
        const tag = op.unhandled > 0 && op.handled === 0 ? '[EKSIK]' : (op.unhandled > 0 ? '[KISMI]' : '[TAMAM]');
        lines.push(`  ${tag} ${op.opKey} (toplam=${op.total}, islenen=${op.handled}, eksik=${op.unhandled}) | ornek: ${op.sampleSummary || op.sampleHex}`);
      });
    }

    // 3. MİKSERE ÖZEL EK BLOKLAR (XR18 FX DNA, X32 /-libs/, Qu-24 74B Preset DNA + Byte-Diff + Notlar)
    if (extraRep && Array.isArray(extraRep.txtSections) && extraRep.txtSections.length) {
      extraRep.txtSections.forEach(sec => {
        if (sec) {
          lines.push('');
          lines.push(sec);
        }
      });
    }

    // 4. METRE & RTA AKIŞ İSTATİSTİĞİ
    if (bucket.meterStats.size) {
      lines.push('');
      lines.push(`[METERS] CANLI METRE / RTA / AMM PAKET AKISI (${bucket.meterStats.size} akis)`);
      bucket.meterStats.forEach((st, addr) => {
        lines.push(`  ${addr}: ${st.count} paket · son=${st.lastBytes}B @ ${st.lastTs}`);
      });
    }

    // 5. FADER KALİBRASYON ÖLÇÜMLERİ
    if (bucket.faderSamples.length) {
      lines.push('');
      lines.push(`[FADER] FADER EGRISI / HASSASIYET ORNEKLERI (${bucket.faderSamples.length})`);
      bucket.faderSamples.forEach(s => lines.push(`  [${s.ts}] ${s.strip} raw=${s.rawVal} (est=${s.dbEst} dB)`));
    }

    // 6. [NO_REPLY_FROM_MIXER] YANITSIZ PROBE GRUPLARI
    if (gap.missedByMixer.length) {
      lines.push('');
      lines.push(`[NO_REPLY_FROM_MIXER] MIKSERDEN YANIT ALINAMAYAN ADRES GRUPLARI (Toplam ${gap.missedByMixer.length})`);
      Object.keys(gap.missedGroups).sort().forEach(grp => {
        lines.push(`  [NO_REPLY_FROM_MIXER] ${grp}/* -> ${gap.missedGroups[grp]} yanitsiz`);
      });
    }

    // 7. ADIM ADIM KAZIMA KAYITLARI
    if (bucket.stepLogs.length) {
      lines.push('');
      lines.push(`[STEPS] ADIM ADIM KAZIMA KAYITLARI (${bucket.stepLogs.length} adim)`);
      bucket.stepLogs.forEach(st => {
        lines.push(`## ${st.stepTitle} (paket=${st.deltaCount})`);
        st.lines.forEach(l => lines.push('  ' + l));
      });
    }

    // 8. YAKALANAN TÜM BENZERSİZ ADRESLER / ÇERÇEVELER
    lines.push('');
    lines.push(`[ALL] TUM YAKALANAN BENZERSIZ ADRESLER & CERCEVELER (${bucket.entries.size})`);
    Array.from(bucket.entries.entries()).sort((a, b) => a[0].localeCompare(b[0])).forEach(([k, info]) => {
      lines.push(`${k} (${info.transport} x${info.count}${info.handled === false ? ', UNHANDLED' : ''}) = ${info.lastVal}`);
    });

    return lines.join('\n');
  }

  function buildFullMapJson() {
    const mId = activeMixerId();
    const br = NG.MixerBridge;
    const plugin = getScraper(mId);
    const bucket = getScrapeBucket(mId);
    const fxb = getFxBucket(mId);
    const rep = state.probeReport && state.probeReport.mixerId === mId ? state.probeReport : null;
    const gap = buildGapAnalysis(mId);
    const extraRep = (plugin && typeof plugin.buildExtraReport === 'function')
      ? plugin.buildExtraReport(bucket, fxb, rep)
      : { txtSections: [], jsonExtra: {} };

    const entriesObj = {};
    Array.from(bucket.entries.entries()).sort((a, b) => a[0].localeCompare(b[0])).forEach(([k, info]) => {
      entriesObj[k] = {
        transport: info.transport || 'osc',
        count: info.count,
        handledByDriver: info.handled,
        lastValueFormatted: info.lastVal,
        lastRawArgs: info.lastRawArgs,
        hex: info.hex || undefined
      };
    });

    const metersObj = {};
    bucket.meterStats.forEach((st, addr) => { metersObj[addr] = st; });

    return {
      schema: 'nextgen_mix_full_map_v3',
      exportedAt: new Date().toISOString(),
      mixer: {
        id: mId,
        name: plugin ? plugin.name : mId,
        transportType: plugin ? plugin.transportType : 'osc',
        capabilities: gap.caps,
        mode: br ? br.mode : 'demo',
        connected: !!(br && br.connected),
        host: br ? br.host : '',
        port: br ? br.port : 0,
        health: br ? br.health : 'unknown',
        healthMsg: br ? br.healthMsg : '',
        info: (br && br.mixerInfo) || null
      },
      summary: {
        uniqueAddressCount: bucket.entries.size,
        unhandledCount: gap.missingInDriver.length,
        missedByMixerCount: gap.missedByMixer.length,
        faderSampleCount: bucket.faderSamples.length,
        recordedStepCount: bucket.stepLogs.length
      },
      gapAnalysis: {
        missingInDriver: gap.missingInDriver,
        missedGroups: gap.missedGroups,
        missedAddresses: gap.missedByMixer,
        opCodeCoverage: gap.opMatrix
      },
      mixerSpecificReport: (extraRep && extraRep.jsonExtra) || {},
      fxMap: buildFxMapObject(),
      meterStreams: metersObj,
      auditReport: rep ? {
        timestamp: rep.ts,
        modeUsed: rep.modeUsed,
        cancelled: rep.cancelled,
        metersLive: rep.metersLive,
        rta: { totalBins: rep.rtaBinsTotal, activeBins: rep.rtaActiveBins, maxDb: rep.rtaMaxDb },
        amixLive: rep.amixLive,
        auxUiSrc: rep.auxUiSrc,
        probeStats: {
          total: rep.probeRes.length,
          ok: rep.okCount,
          mappedOk: rep.mappedOkCount,
          missingInDriver: rep.missingInDriverProbes.length,
          missed: rep.missCount
        },
        probes: rep.probeRes
      } : null,
      faderCalibrationSamples: bucket.faderSamples,
      guidedStepLogs: bucket.stepLogs,
      uiStateSnapshot: buildUiStateSnapshot(),
      capturedMap: entriesObj
    };
  }

  /* ---------------- FX Raporu ---------------- */
  function buildFxMapObject() {
    const mId = activeMixerId();
    const br = NG.MixerBridge;
    const fxb = getFxBucket(mId);
    const fxRackUi = (NG.S && Array.isArray(NG.S.fxRack))
      ? NG.S.fxRack.map((s, idx) => ({
          slot: idx + 1,
          name: s.name,
          sub: s.sub,
          kind: s.kind,
          mode: s.mode,
          xrTypeId: s.xrTypeId,
          quTypeId: s.quTypeId,
          dual: !!s.dual,
          insTargetA: s.insTargetA || null,
          insTargetB: s.insTargetB || null
        }))
      : [];
    const sortedTypes = Array.from(fxb.types.values()).sort((a, b) => a.typeId - b.typeId).map(rec => {
      const info = classifyFxDesign(rec);
      return {
        typeId: rec.typeId,
        insert: rec.insert,
        srcL: rec.srcL,
        srcR: rec.srcR,
        activeParamCount: info.cnt,
        intSwitchCount: info.intCnt,
        floatKnobCount: info.fltCnt,
        suggestedPanelLayout: info.layout,
        designNote: rec.designNote || '',
        pars: rec.pars
      };
    });
    return {
      app: 'NextGenMix',
      reportType: 'fx-full-map',
      mixerId: mId,
      modelInfo: (br && br.mixerInfo) || null,
      capturedAt: new Date().toISOString(),
      slotMeta: fxb.slotMeta,
      uiFxRackSnapshot: fxRackUi,
      designNotes: fxb.designNotes,
      fxTypesCount: sortedTypes.length,
      fxTypes: sortedTypes,
      extra: fxb.extra || {},
      quFrames: fxb.quFrames,
      liveLog: fxb.liveLog
    };
  }

  function buildFxMapText() {
    const mId = activeMixerId();
    const obj = buildFxMapObject();
    const plugin = getScraper(mId);
    const bucket = getScrapeBucket(mId);
    const fxb = getFxBucket(mId);
    const lines = [];
    lines.push('==================================================================');
    lines.push(`NEXTGEN MIX · FX FULL MAP & RACK DESIGN REPORT (${obj.mixerId.toUpperCase()})`);
    lines.push(`Tarih: ${obj.capturedAt}`);
    if (obj.modelInfo) {
      lines.push(`Donanim: ${obj.modelInfo.model || '-'} | FW: ${obj.modelInfo.firmware || '-'} | IP: ${obj.modelInfo.ip || '-'}`);
    }
    lines.push(`Yakalanan FX Motoru: ${obj.fxTypesCount} | Canli FX Olayi: ${obj.liveLog.length} | Cerceve: ${obj.quFrames.length}`);
    lines.push('==================================================================');

    if (plugin && typeof plugin.buildExtraReport === 'function') {
      const ex = plugin.buildExtraReport(bucket, fxb, state.probeReport);
      if (ex && Array.isArray(ex.fxTxtSections)) {
        ex.fxTxtSections.forEach(s => { if (s) { lines.push(''); lines.push(s); } });
      }
    }

    lines.push('');
    lines.push('[1] FX RACK SLOT OZETI & MEVCUT UI DURUMU');
    obj.uiFxRackSnapshot.forEach(s => {
      const sm = obj.slotMeta[s.slot] || {};
      lines.push(`  FX${s.slot}: UI="${s.name}" (${s.kind}/${s.mode}) | HW_Type=${sm.type ?? s.xrTypeId ?? '-'} | HW_Ins=${sm.insert ?? '-'} | SrcL=${sm.srcL ?? '-'} SrcR=${sm.srcR ?? '-'}`);
    });

    if (obj.designNotes.length) {
      lines.push('');
      lines.push(`[2] KULLANICI FX TASARIM & PANEL NOTLARI (${obj.designNotes.length})`);
      obj.designNotes.forEach(n => lines.push(`  - [${n.ts}] (Slot FX${n.slot}, Type ${n.typeId ?? '?'}) ${n.text}`));
    }

    if (obj.fxTypes.length) {
      lines.push('');
      lines.push(`[3] FX RACK TASARIM HARITASI & PARAMETRE PROFILI (${obj.fxTypesCount} MOTOR)`);
      obj.fxTypes.forEach(t => {
        lines.push(`  Type ${pad2(t.typeId)} | Par=${pad2(t.activeParamCount)} (Knob:${t.floatKnobCount}, Sw:${t.intSwitchCount}) | Panel=${t.suggestedPanelLayout} | Ins=${t.insert ?? '-'}${t.designNote ? ' | Not: ' + t.designNote : ''}`);
      });

      lines.push('');
      lines.push('[4] DETAYLI FX PARAMETRE TABLOSU (par/01..64 · Tip · Varsayilan · Min..Max)');
      obj.fxTypes.forEach(t => {
        lines.push(`  --- FX TYPE ${pad2(t.typeId)} (${t.activeParamCount} aktif parametre, Panel: ${t.suggestedPanelLayout}) ---`);
        const pKeys = Object.keys(t.pars).map(Number).sort((a, b) => a - b);
        pKeys.forEach(k => {
          const p = t.pars[k];
          const vStr = typeof p.val === 'number' ? (Number.isInteger(p.val) ? String(p.val) : p.val.toFixed(5)) : String(p.val);
          const rng = (p.min !== p.max)
            ? ` [min=${Number.isInteger(p.min) ? p.min : p.min.toFixed(4)} .. max=${Number.isInteger(p.max) ? p.max : p.max.toFixed(4)}]`
            : '';
          lines.push(`    par/${pad2(k)} (${p.rawType}) = ${vStr}${rng}`);
        });
      });
    }

    if (obj.quFrames.length) {
      lines.push('');
      lines.push(`[5] QU-24 FX KUTUPHANE & HAM HEX CERCEVELERI (${obj.quFrames.length})`);
      obj.quFrames.slice(-200).forEach(l => lines.push('  ' + l));
    }

    if (obj.liveLog.length) {
      lines.push('');
      lines.push(`[6] CANLI FX DINLEME KRONOLOJIK GUNLUGU (Son ${obj.liveLog.length})`);
      obj.liveLog.slice(-200).forEach(l => lines.push('  ' + l));
    }
    return lines.join('\n');
  }

  function copyFxReport() {
    copyTextSafe(buildFxMapText(), '📋 FX Full Map Raporu kopyalandı');
  }

  function downloadFxReport(ext) {
    const mId = activeMixerId();
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    if (ext === 'json') {
      const jsonStr = JSON.stringify(buildFxMapObject(), null, 2);
      if (typeof NG.downloadTextFile === 'function') {
        NG.downloadTextFile(`nextgen_fx_map_${mId}_${ts}.json`, jsonStr, 'application/json');
      } else {
        triggerBlobDownload(`nextgen_fx_map_${mId}_${ts}.json`, jsonStr, 'application/json;charset=utf-8');
      }
      return;
    }
    const txt = buildFxMapText();
    if (typeof NG.downloadTextFile === 'function') {
      NG.downloadTextFile(`nextgen_fx_map_${mId}_${ts}.txt`, txt, 'text/plain');
    } else {
      triggerBlobDownload(`nextgen_fx_map_${mId}_${ts}.txt`, txt, 'text/plain;charset=utf-8');
    }
  }

  /* ---------------- Ortak OSC FX Paneli (XR18 & X32) ---------------- */
  function renderOscFxPanel(hostEl, ctx) {
    const { mId, fxb, maxSlot, title } = ctx;
    const curSlot = Math.max(1, Math.min(maxSlot, state.fxSlot | 0));
    const curMeta = fxb.slotMeta[curSlot] || {};
    const curType = curMeta.type != null ? curMeta.type : '-';
    const pct = state.fxTotal > 0 ? Math.min(100, Math.round((state.fxDone / state.fxTotal) * 100)) : 0;
    const slotBtns = Array.from({ length: maxSlot }, (_, i) => {
      const sn = i + 1;
      return `<button type="button" class="dt-btn ${curSlot === sn ? 'cy' : ''}" data-fxslot="${sn}" ${state.fxScanning ? 'disabled' : ''}>FX${sn}</button>`;
    }).join('');

    hostEl.innerHTML = `
      <div class="dt-card">
        <div class="dt-card-h">
          <b>${escHtml(title || `${mId.toUpperCase()} FX DNA KAZIYICI (0..59)`)}</b>
          <div class="dt-row">
            ${state.fxScanning
              ? `<button type="button" class="dt-btn rd" id="dtFxStopBtn">⏹ TARAMAYI DURDUR</button>`
              : `<button type="button" class="dt-btn gr" id="dtFxSweepBtn">⚡ TÜM FX MOTORLARINI KAZI (0..59)</button>`}
            <button type="button" class="dt-btn ${state.fxListening ? 'rd' : 'am'}" id="dtFxListenBtn">
              ${state.fxListening ? '⏹ CANLI DİNLEMEYİ DURDUR' : '🔴 CANLI FX DİNLE'}
            </button>
            <button type="button" class="dt-btn cy" id="dtFxCopyBtn">📋 KOPYALA</button>
            <button type="button" class="dt-btn" id="dtFxDlTxtBtn">⬇ .TXT</button>
            <button type="button" class="dt-btn" id="dtFxDlJsonBtn">⬇ .JSON</button>
          </div>
        </div>
        <div class="dt-row" style="align-items:center;">
          <span class="dt-lbl">TEST SLOTU:</span>
          ${slotBtns}
          <span class="dt-meta-r">Aktif FX${curSlot} Tipi: <b>${curType}</b>${curMeta.srcL != null ? ` · Src L/R: ${curMeta.srcL}/${curMeta.srcR ?? '-'}` : ''}</span>
        </div>
        <div class="dt-prog ${state.fxScanning || state.fxProgress ? '' : 'hidden'}" id="dtFxProgWrap">
          <div class="dt-prog-bar"><div class="dt-prog-fill" id="dtFxProgFill" style="width:${pct}%"></div></div>
          <div class="dt-prog-txt" id="dtFxProgTxt">${escHtml(state.fxProgress || '')}</div>
        </div>
        <div class="dt-row">
          <input id="dtFxNoteIn" class="dt-text-in" placeholder="Aktif FX adı / ön panel tasarım notu (örn. 4 knob + 2 switch, Dual A/B)...">
          <button type="button" class="dt-btn cy" id="dtFxAddNoteBtn">📝 NOT EKLE</button>
        </div>
        <div class="dt-grid">
          <div class="dt-kpi ok"><small>KAZINAN FX MOTORU</small><b>${fxb.types.size} ADET</b></div>
          <div class="dt-kpi ${state.fxListening ? 'ok' : ''}"><small>CANLI FX OLAYI</small><b>${fxb.liveLog.length} KAYIT</b></div>
          <div class="dt-kpi"><small>TASARIM NOTLARI</small><b>${fxb.designNotes.length} NOT</b></div>
        </div>
      </div>
      <div class="dt-card">
        <div class="dt-card-h"><b>📄 FX FULL MAP &amp; DNA ÇIKTISI</b></div>
        <pre class="dt-pre" id="dtFxPreOut"></pre>
      </div>
    `;
    const pre = document.getElementById('dtFxPreOut');
    if (pre) pre.textContent = buildFxMapText();
    hostEl.querySelectorAll('[data-fxslot]').forEach(b => {
      b.onclick = () => { state.fxSlot = +b.dataset.fxslot; renderModalBodyOnly(); };
    });
    const swBtn = document.getElementById('dtFxSweepBtn');
    if (swBtn) swBtn.onclick = () => runAutoFxSweep();
    const stpBtn = document.getElementById('dtFxStopBtn');
    if (stpBtn) stpBtn.onclick = () => { state.fxStopReq = true; };
    const lsBtn = document.getElementById('dtFxListenBtn');
    if (lsBtn) lsBtn.onclick = () => {
      state.fxListening = !state.fxListening;
      syncRxTapState();
      syncLauncherBtn();
      renderModalBodyOnly();
    };
    const addNoteBtn = document.getElementById('dtFxAddNoteBtn');
    if (addNoteBtn) addNoteBtn.onclick = () => {
      const inp = document.getElementById('dtFxNoteIn');
      const txt = inp ? inp.value.trim() : '';
      if (!txt) return;
      const ts = new Date().toISOString().slice(11, 19);
      const tid = fxb.slotMeta[curSlot] ? fxb.slotMeta[curSlot].type : null;
      fxb.designNotes.push({ ts, slot: curSlot, typeId: tid, text: txt });
      if (tid != null && fxb.types.has(tid)) fxb.types.get(tid).designNote = txt;
      inp.value = '';
      NG.showToast && NG.showToast('📝 FX tasarım notu eklendi');
      renderModalBodyOnly();
    };
    const cpBtn = document.getElementById('dtFxCopyBtn');
    if (cpBtn) cpBtn.onclick = () => copyFxReport();
    const dlT = document.getElementById('dtFxDlTxtBtn');
    if (dlT) dlT.onclick = () => downloadFxReport('txt');
    const dlJ = document.getElementById('dtFxDlJsonBtn');
    if (dlJ) dlJ.onclick = () => downloadFxReport('json');
  }

  /* ---------------- UI / Modal Oluşturma & Sıfır-Zıplamalı Render ---------------- */
  function ensureDom() {
    let btn = document.getElementById('devTestLaunchBtn');
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'devTestLaunchBtn';
      btn.type = 'button';
      btn.className = 'hidden';
      btn.title = 'Test Admin 2027 · Full Map Kazıyıcı (Sürüklenebilir)';
      btn.onclick = () => {
        if (btn._dragMoved) { btn._dragMoved = false; return; }
        NG.DevTest.open();
      };
      let dragStart = null;
      btn.addEventListener('pointerdown', e => {
        const r = btn.getBoundingClientRect();
        dragStart = { id: e.pointerId, sx: e.clientX, sy: e.clientY, left: r.left, top: r.top };
        btn._dragMoved = false;
      });
      window.addEventListener('pointermove', e => {
        if (!dragStart || e.pointerId !== dragStart.id) return;
        const dx = e.clientX - dragStart.sx;
        const dy = e.clientY - dragStart.sy;
        if (!btn._dragMoved && Math.hypot(dx, dy) > 6) btn._dragMoved = true;
        if (btn._dragMoved) {
          const maxL = Math.max(8, window.innerWidth - btn.offsetWidth - 8);
          const maxT = Math.max(8, window.innerHeight - btn.offsetHeight - 8);
          btn.style.left = Math.max(8, Math.min(maxL, dragStart.left + dx)) + 'px';
          btn.style.top = Math.max(8, Math.min(maxT, dragStart.top + dy)) + 'px';
          btn.style.right = 'auto';
          btn.style.bottom = 'auto';
        }
      });
      window.addEventListener('pointerup', e => {
        if (dragStart && e.pointerId === dragStart.id) dragStart = null;
      });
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
    btn.classList.toggle('rec', !!(state.scraping || state.probing || state.fxListening || state.fxScanning));
    if (state.probing) {
      btn.textContent = `⏳ KAZIYOR (${state.probeDone}/${state.probeTotal || '?'})`;
    } else if (state.fxScanning) {
      btn.textContent = `🎛 FX (${state.fxDone}/${state.fxTotal || '?'})`;
    } else if (state.fxListening) {
      btn.textContent = `● FX DİNLE (${activeMixerId().toUpperCase()})`;
    } else if (state.scraping) {
      btn.textContent = `● KAYIT (${activeMixerId().toUpperCase()})`;
    } else {
      btn.textContent = `🧪 TEST · 2027`;
    }
  }

  function updateProgressOnly() {
    syncLauncherBtn();
    const wrap = document.getElementById('dtProgWrap');
    const fill = document.getElementById('dtProgFill');
    const txt = document.getElementById('dtProgTxt');
    if (wrap) wrap.classList.toggle('hidden', !state.probing && !state.probePhase);
    if (fill && state.probeTotal > 0) {
      const pct = Math.min(100, Math.round((state.probeDone / state.probeTotal) * 100));
      fill.style.width = pct + '%';
    }
    if (txt) txt.textContent = state.probePhase || '';
  }

  function updateFxProgressOnly() {
    syncLauncherBtn();
    const wrap = document.getElementById('dtFxProgWrap');
    const fill = document.getElementById('dtFxProgFill');
    const txt = document.getElementById('dtFxProgTxt');
    if (wrap) wrap.classList.toggle('hidden', !state.fxScanning && !state.fxProgress);
    if (fill && state.fxTotal > 0) {
      const pct = Math.min(100, Math.round((state.fxDone / state.fxTotal) * 100));
      fill.style.width = pct + '%';
    }
    if (txt) txt.textContent = state.fxProgress || '';
  }

  function updateLiveViews() {
    syncLauncherBtn();
    const mId = activeMixerId();
    const bucket = getScrapeBucket(mId);
    const kpiUnique = document.getElementById('dtKpiUnique');
    const kpiUnhand = document.getElementById('dtKpiUnhand');
    const kpiStep = document.getElementById('dtKpiStep');
    const kpiFdr = document.getElementById('dtKpiFdr');
    if (kpiUnique) kpiUnique.textContent = `${bucket.entries.size} ADET`;
    if (kpiUnhand) kpiUnhand.textContent = `${bucket.unhandled.size} ADET`;
    if (kpiFdr) kpiFdr.textContent = `${bucket.faderSamples.length} ÖLÇÜM`;
    if (kpiStep && state.scraping && bucket._curStepRec) {
      kpiStep.textContent = `CANLI · ${bucket._curStepRec.deltaCount} PAKET`;
    }

    if (state.freezeUi) return;

    if (state.tab === 'audit') {
      const pre = document.getElementById('dtPreOut');
      if (pre) pre.textContent = buildFullMapText();
    } else if (state.tab === 'scrape') {
      const sp = document.getElementById('dtScrapePre');
      if (sp) {
        const activeRec = bucket._curStepRec;
        sp.textContent = (activeRec && activeRec.lines.length)
          ? activeRec.lines.slice(-24).join('\n') + '\n\n' + buildFullMapText()
          : buildFullMapText();
      }
    } else if (state.tab === 'gap') {
      const gp = document.getElementById('dtGapPre');
      if (gp) gp.textContent = buildGapText(mId);
    } else if (state.tab === 'fx') {
      const fp = document.getElementById('dtFxPreOut');
      if (fp) fp.textContent = buildFxMapText();
      const plugin = getScraper(mId);
      if (plugin && typeof plugin.updateFxLiveDom === 'function') {
        plugin.updateFxLiveDom(getFxBucket(mId));
      }
    } else if (state.tab === 'raw') {
      const rp = document.getElementById('dtRawPre');
      if (rp) {
        rp.textContent = state.rawLog.length
          ? state.rawLog.map(x => `[${x.ts}] (${x.tr}) ${x.key} => ${x.val}${x.handled === false ? ' [UNHANDLED]' : ''}`).join('\n')
          : 'Henüz yakalanan paket yok. Miksere bağlanıp bir kontrolü hareket ettirin veya Tarama başlatın.';
      }
    }
  }

  function buildGapText(mId) {
    const gap = buildGapAnalysis(mId);
    const plugin = getScraper(mId);
    const rep = state.probeReport && state.probeReport.mixerId === mId ? state.probeReport : null;
    const out = [];
    out.push(`=== ${mId.toUpperCase()} (${plugin ? plugin.name : mId}) YETENEK & EKSİK / UYUMSUZ RAPORU ===`);
    if (gap.caps) {
      out.push('');
      out.push('0) MİKSER DONANIM YETENEK ÖZETİ (CAPABILITIES):');
      out.push(`  • Giriş Kanalları : ${gap.caps.channels}`);
      out.push(`  • Çıkış / Bus     : ${gap.caps.buses}`);
      out.push(`  • FX Rack         : ${gap.caps.fxSlots}`);
      out.push(`  • GEQ / RTA       : ${gap.caps.geq}`);
      out.push(`  • Automix / AMM   : ${gap.caps.automix}`);
      out.push(`  • Donanım Kütüph. : ${gap.caps.library}`);
      if (gap.caps.notes) out.push(`  • Not             : ${gap.caps.notes}`);
    }
    if (rep) {
      out.push('');
      out.push(`Son Tarama: OK=${rep.okCount} | Driver İşledi=${rep.mappedOkCount} | [MISSING_IN_DRIVER]=${rep.missingInDriverProbes.length} | [NO_REPLY_FROM_MIXER]=${rep.missCount}`);
    }
    out.push('');
    out.push(`1) [MISSING_IN_DRIVER] MİKSER GÖNDERDİ AMA DRIVER İŞLEMEDİ (${gap.missingInDriver.length} adet):`);
    if (gap.missingInDriver.length) {
      gap.missingInDriver.forEach(u => out.push(`  [MISSING_IN_DRIVER] (${u.transport} x${u.count}) ${u.key} => ${u.sampleVal}`));
    } else {
      out.push('  (Yok — tüm gelen paketler driver tarafından işlendi)');
    }

    if (gap.opMatrix.length) {
      out.push('');
      out.push(`2) PROTOKOL KOMUT / OPCODE MATRİSİ (${gap.opMatrix.length} grup):`);
      gap.opMatrix.forEach(op => {
        const tag = op.unhandled > 0 && op.handled === 0 ? '[EKSİK]' : (op.unhandled > 0 ? '[KISMİ]' : '[TAMAM]');
        out.push(`  ${tag} ${op.opKey} (tot=${op.total}, ok=${op.handled}, miss=${op.unhandled}) | ${op.sampleSummary || op.sampleHex}`);
      });
    }

    out.push('');
    out.push(`3) [NO_REPLY_FROM_MIXER] YANITSIZ / DESTEKLENMEYEN ADRES GRUPLARI (${gap.missedByMixer.length} toplam):`);
    if (gap.missedByMixer.length) {
      Object.keys(gap.missedGroups).sort().forEach(g => out.push(`  [NO_REPLY_FROM_MIXER] ${g}/* (${gap.missedGroups[g]} yanıtsız)`));
    } else {
      out.push('  (Yok veya henüz tam tarama yapılmadı)');
    }
    return out.join('\n');
  }

  function exportActionRowHtml(suffix) {
    return `
      <button type="button" class="dt-btn cy" id="dtCopyTxtBtn${suffix}">📋 TXT KOPYALA</button>
      <button type="button" class="dt-btn cy" id="dtCopyJsonBtn${suffix}">📋 JSON KOPYALA</button>
      <button type="button" class="dt-btn am" id="dtDlRepBtn${suffix}">⬇ .TXT + .JSON İNDİR</button>
      <button type="button" class="dt-btn ${state.freezeUi ? 'am' : ''}" id="dtFreezeBtn${suffix}">${state.freezeUi ? '▶ AKIŞI ÇÖZ' : '⏸ EKRANI DONDUR'}</button>
      <button type="button" class="dt-btn rd" id="dtResetMapBtn${suffix}">🗑 SIFIRLA</button>
    `;
  }

  function wireExportButtons(suffix) {
    const ct = document.getElementById(`dtCopyTxtBtn${suffix}`);
    if (ct) ct.onclick = () => copyReportTxt();
    const cj = document.getElementById(`dtCopyJsonBtn${suffix}`);
    if (cj) cj.onclick = () => copyReportJson();
    const dl = document.getElementById(`dtDlRepBtn${suffix}`);
    if (dl) dl.onclick = () => downloadReport();
    const fr = document.getElementById(`dtFreezeBtn${suffix}`);
    if (fr) fr.onclick = () => { state.freezeUi = !state.freezeUi; renderModalBodyOnly(); };
    const rs = document.getElementById(`dtResetMapBtn${suffix}`);
    if (rs) rs.onclick = () => {
      const mId = activeMixerId();
      delete state.scrapeMap[mId];
      delete state.fxMap[mId];
      state.probeReport = null;
      state.rawLog = [];
      NG.showToast && NG.showToast(`🗑 ${mId.toUpperCase()} kazıma verisi sıfırlandı`);
      renderModalBodyOnly();
    };
  }

  function renderModalBodyOnly() {
    const body = document.getElementById('dtBodyHost');
    if (!body) return;
    const mId = activeMixerId();
    const plugin = getScraper(mId);
    const br = NG.MixerBridge;
    const bucket = getScrapeBucket(mId);
    const fxb = getFxBucket(mId);
    const steps = (plugin && typeof plugin.getGuidedSteps === 'function') ? plugin.getGuidedSteps() : [];
    const r = state.probeReport && state.probeReport.mixerId === mId ? state.probeReport : null;
    const connectedLive = !!(br && br.connected && br.mode !== 'demo');
    const isQu = plugin ? plugin.transportType === 'qu-tcp' : mId === 'qu24';

    if (state.tab === 'audit') {
      const pct = state.probeTotal > 0 ? Math.min(100, Math.round((state.probeDone / state.probeTotal) * 100)) : 0;
      body.innerHTML = `
        <div class="dt-card">
          <div class="dt-card-h">
            <b>🕷️ ${mId.toUpperCase()} TAM HARİTA KAZIYICI &amp; OTOMATİK DENETİM</b>
            <div class="dt-row">${exportActionRowHtml('1')}</div>
          </div>
          <div class="dt-row" style="gap:8px;">
            ${state.probing
              ? `<button type="button" class="dt-btn dt-cta rd" id="dtCancelAuditBtn">■ KAZIMAYI DURDUR</button>`
              : `<button type="button" class="dt-btn dt-cta gr" id="dtRunFullBtn">🕷️ ${isQu ? 'QU-24 TAM DUMP & KÜTÜPHANE ÇEK' : 'TAM HARİTA KAZIMA (A-Z)'}</button>
                 ${!isQu ? `<button type="button" class="dt-btn dt-cta" id="dtRunQuickBtn">⚡ HIZLI DENETİM</button>` : ''}`}
          </div>
          <div class="dt-prog ${state.probing || state.probePhase ? '' : 'hidden'}" id="dtProgWrap">
            <div class="dt-prog-bar"><div class="dt-prog-fill" id="dtProgFill" style="width:${pct}%"></div></div>
            <div class="dt-prog-txt" id="dtProgTxt">${escHtml(state.probePhase || '')}</div>
          </div>
          ${!connectedLive ? `<div class="dt-badge warn">⚠ Şu an DEMO modundasın. Gerçek tablet/telefon üzerinden miksere bağlanıp Tam Harita Kazıma çalıştırın.</div>` : ''}
          <div class="dt-grid">
            <div class="dt-kpi ${connectedLive ? 'ok' : 'warn'}">
              <small>BAĞLANTI &amp; PROTOKOL</small>
              <b>${br ? `${mId.toUpperCase()} · ${br.mode.toUpperCase()}` : '-'}</b>
            </div>
            <div class="dt-kpi ${r && r.metersLive ? 'ok' : 'warn'}">
              <small>CANLI METRE / RTA</small>
              <b>${r ? `${r.metersLive ? 'AKTİF' : 'YOK'} · RTA ${r.rtaActiveBins}/${r.rtaBinsTotal} (${r.rtaMaxDb} dB)` : (br && br.meters && br.meters.live ? 'AKTİF' : 'BEKLİYOR')}</b>
            </div>
            <div class="dt-kpi ${bucket.unhandled.size ? 'warn' : 'ok'}">
              <small>DRIVER EKSİK (UNHANDLED)</small>
              <b id="dtKpiUnhand">${bucket.unhandled.size} ADET</b>
            </div>
            <div class="dt-kpi">
              <small>YAKALANAN BENZERSİZ HARİTA</small>
              <b id="dtKpiUnique">${bucket.entries.size} ADET</b>
            </div>
          </div>
        </div>
        <div class="dt-card">
          <div class="dt-card-h"><b>📄 TAM HARİTA RAPORU (.TXT ÖNİZLEME)</b></div>
          <pre class="dt-pre" id="dtPreOut"></pre>
        </div>
      `;
      const pre = document.getElementById('dtPreOut');
      if (pre) pre.textContent = buildFullMapText();
      const rf = document.getElementById('dtRunFullBtn');
      if (rf) rf.onclick = () => runSweep('full');
      const rq = document.getElementById('dtRunQuickBtn');
      if (rq) rq.onclick = () => runSweep('quick');
      const ca = document.getElementById('dtCancelAuditBtn');
      if (ca) ca.onclick = () => { state.cancelRequested = true; };
      wireExportButtons('1');
      return;
    }

    if (state.tab === 'scrape') {
      const curStep = steps[state.scrapeStepIdx] || { title: 'Adım 1', hint: 'Miksere bağlanıp kayıt başlatın.' };
      const activeRec = bucket._curStepRec;
      body.innerHTML = `
        <div class="dt-step-box">
          <h4>${escHtml(curStep.title)} (${state.scrapeStepIdx + 1}/${Math.max(1, steps.length)})</h4>
          <p>${escHtml(curStep.hint)}</p>
          <div class="dt-row" style="margin-top:4px;gap:8px;">
            <button type="button" class="dt-btn dt-cta ${state.scraping ? 'rd' : 'gr'}" id="dtStepToggleBtn">
              ${state.scraping ? '⏹ BU ADIMI BİTİR & KAYDET' : '● BU ADIMDA KAYDA BAŞLA'}
            </button>
            <button type="button" class="dt-btn dt-cta" id="dtPrevStepBtn" ${state.scrapeStepIdx <= 0 ? 'disabled' : ''}>◀ ÖNCEKİ</button>
            <button type="button" class="dt-btn dt-cta am" id="dtNextStepBtn" ${state.scrapeStepIdx >= steps.length - 1 ? 'disabled' : ''}>SONRAKİ ADIM ▸</button>
          </div>
          <div class="dt-row" style="margin-top:4px;">${exportActionRowHtml('2')}</div>
        </div>
        <div class="dt-grid">
          <div class="dt-kpi ${state.scraping ? 'ok' : ''}">
            <small>ADIM KAYIT DURUMU</small>
            <b id="dtKpiStep">${state.scraping && activeRec ? `CANLI · ${activeRec.deltaCount} PAKET` : 'HAZIR'}</b>
          </div>
          <div class="dt-kpi">
            <small>FADER KALİBRASYON ÖRNEĞİ</small>
            <b id="dtKpiFdr">${bucket.faderSamples.length} ÖLÇÜM</b>
          </div>
          <div class="dt-kpi">
            <small>KAYITLI ADIM SAYISI</small>
            <b>${bucket.stepLogs.length} / ${steps.length}</b>
          </div>
          <div class="dt-kpi ${bucket.unhandled.size ? 'warn' : 'ok'}">
            <small>EKSİK / UNHANDLED</small>
            <b id="dtKpiUnhand">${bucket.unhandled.size} ADET</b>
          </div>
        </div>
        <div class="dt-card">
          <div class="dt-card-h"><b>🗺 CANLI FULL MAP &amp; ADIM GÜNLÜĞÜ</b></div>
          <pre class="dt-pre" id="dtScrapePre"></pre>
        </div>
      `;
      const sp = document.getElementById('dtScrapePre');
      if (sp) {
        sp.textContent = (activeRec && activeRec.lines.length)
          ? activeRec.lines.slice(-24).join('\n') + '\n\n' + buildFullMapText()
          : buildFullMapText();
      }
      const stBtn = document.getElementById('dtStepToggleBtn');
      if (stBtn) stBtn.onclick = () => toggleStepRecord();
      const prevB = document.getElementById('dtPrevStepBtn');
      if (prevB) prevB.onclick = () => { stopStepIfActive(); state.scrapeStepIdx = Math.max(0, state.scrapeStepIdx - 1); renderModalBodyOnly(); };
      const nextB = document.getElementById('dtNextStepBtn');
      if (nextB) nextB.onclick = () => { stopStepIfActive(); state.scrapeStepIdx = Math.min(steps.length - 1, state.scrapeStepIdx + 1); renderModalBodyOnly(); };
      wireExportButtons('2');
      return;
    }

    if (state.tab === 'gap') {
      const gap = buildGapAnalysis(mId);
      const caps = gap.caps;
      body.innerHTML = `
        <div class="dt-card">
          <div class="dt-card-h">
            <b>🧩 YETENEK ÖZETİ &amp; EKSİK / UYUMSUZ ANALİZİ (${mId.toUpperCase()})</b>
            <div class="dt-row">${exportActionRowHtml('3')}</div>
          </div>
          ${caps ? `
          <div class="dt-grid">
            <div class="dt-kpi"><small>KANALLAR</small><b>${escHtml(caps.channels)}</b></div>
            <div class="dt-kpi"><small>ÇIKIŞ / BUS</small><b>${escHtml(caps.buses)}</b></div>
            <div class="dt-kpi"><small>FX RACK</small><b>${escHtml(caps.fxSlots)}</b></div>
            <div class="dt-kpi"><small>GEQ / AUTOMIX</small><b>${escHtml(caps.geq)} · ${escHtml(caps.automix)}</b></div>
            <div class="dt-kpi ${gap.missingInDriver.length ? 'warn' : 'ok'}"><small>DRIVER EKSİK (UNHANDLED)</small><b>${gap.missingInDriver.length} ADET</b></div>
            <div class="dt-kpi ${gap.missedByMixer.length ? 'warn' : 'ok'}"><small>YANITSIZ (NO_REPLY)</small><b>${gap.missedByMixer.length} ADET</b></div>
          </div>` : ''}
          <pre class="dt-pre" style="max-height:380px;" id="dtGapPre"></pre>
        </div>
      `;
      const gp = document.getElementById('dtGapPre');
      if (gp) gp.textContent = buildGapText(mId);
      wireExportButtons('3');
      return;
    }

    if (state.tab === 'fx') {
      if (plugin && typeof plugin.renderFxPanel === 'function') {
        plugin.renderFxPanel(body, {
          mId,
          br,
          bucket,
          fxb,
          state,
          runAutoFxSweep,
          stopFxSweep: () => { state.fxStopReq = true; },
          toggleFxListen: () => {
            state.fxListening = !state.fxListening;
            syncRxTapState();
            syncLauncherBtn();
            renderModalBodyOnly();
          },
          copyFxReport,
          downloadFxReport,
          downloadFullReport: downloadReport,
          buildFxMapText,
          render: () => renderModalBodyOnly(),
          updateFxProgressOnly
        });
      } else {
        body.innerHTML = `<div class="dt-card"><div class="dt-badge warn">Bu mikser için FX kazıyıcı eklentisi yüklenmedi.</div></div>`;
      }
      return;
    }

    if (state.tab === 'quproxy') {
      if (NG.Qu24ProxyWizard && typeof NG.Qu24ProxyWizard.render === 'function') {
        NG.Qu24ProxyWizard.render(body, () => {
          if (state.modalOpen && state.tab === 'quproxy') renderModalBodyOnly();
        });
      } else {
        body.innerHTML = `<div class="dt-card"><div class="dt-badge warn">Qu-24 TCP Proxy Sihirbazı modülü yüklenmedi.</div></div>`;
      }
      return;
    }

    // Raw live RX log + Kilit Yönetimi
    body.innerHTML = `
      <div class="dt-card">
        <div class="dt-card-h">
          <b>📡 CANLI HAM RX PAKET AKIŞI (SON 100 PAKET/ÇERÇEVE)</b>
          <div class="dt-row">
            <button type="button" class="dt-btn ${state.freezeUi ? 'am' : ''}" id="dtFreezeRawBtn">${state.freezeUi ? '▶ AKIŞI ÇÖZ' : '⏸ EKRANI DONDUR'}</button>
            <button type="button" class="dt-btn" id="dtClearRawBtn">TEMİZLE</button>
            <button type="button" class="dt-btn rd" id="dtLockOutBtn">🔒 TEST ADMIN ÇIKIŞ (2027 KAPAT)</button>
          </div>
        </div>
        <pre class="dt-pre" style="max-height:420px;" id="dtRawPre"></pre>
      </div>
    `;
    const rp = document.getElementById('dtRawPre');
    if (rp) {
      rp.textContent = state.rawLog.length
        ? state.rawLog.map(x => `[${x.ts}] (${x.tr}) ${x.key} => ${x.val}${x.handled === false ? ' [UNHANDLED]' : ''}`).join('\n')
        : 'Henüz yakalanan paket yok. Miksere bağlanıp bir kontrolü hareket ettirin veya Tarama başlatın.';
    }
    const frRaw = document.getElementById('dtFreezeRawBtn');
    if (frRaw) frRaw.onclick = () => { state.freezeUi = !state.freezeUi; renderModalBodyOnly(); };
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
    const plugin = getScraper(mId);
    const steps = (plugin && typeof plugin.getGuidedSteps === 'function') ? plugin.getGuidedSteps() : [];
    if (state.scraping) {
      stopStepIfActive();
    } else {
      const curStep = steps[state.scrapeStepIdx] || { title: 'Adım 1' };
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

  function copyReportTxt() {
    copyTextSafe(buildFullMapText(), '📋 Full Map TXT panoya kopyalandı');
  }

  function copyReportJson() {
    const jsonStr = JSON.stringify(buildFullMapJson(), null, 2);
    copyTextSafe(jsonStr, '📋 Full Map JSON panoya kopyalandı');
  }

  function triggerBlobDownload(filename, content, mimeType) {
    if (typeof NG.downloadTextFile === 'function') {
      return NG.downloadTextFile(filename, content, mimeType);
    }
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
    stopStepIfActive();
    const txt = buildFullMapText();
    const jsonStr = JSON.stringify(buildFullMapJson(), null, 2);
    const mId = activeMixerId();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const txtFilename = `nextgen_full_map_${mId}_${timestamp}.txt`;
    const jsonFilename = `nextgen_full_map_${mId}_${timestamp}.json`;

    const nf = window.NativeFiles || window.NativeFile;
    if (nf && typeof nf.saveTextFile === 'function') {
      try {
        const r1 = String(nf.saveTextFile(txtFilename, txt, 'text/plain') || '');
        const r2 = String(nf.saveTextFile(jsonFilename, jsonStr, 'application/json') || '');
        if (r1.startsWith('OK:') && r2.startsWith('OK:')) {
          NG.showToast && NG.showToast(`✓ Kaydedildi: ${r1.slice(3)} + .json`);
          return;
        }
        if (typeof nf.shareFile === 'function') {
          nf.shareFile(txtFilename, 'text/plain', txt);
          NG.showToast && NG.showToast(`📤 Paylaşım açıldı: ${txtFilename}`);
          return;
        }
      } catch (err) {
        console.error('[DevTest] NativeFile.saveTextFile hatası:', err);
      }
    }

    triggerBlobDownload(txtFilename, txt, 'text/plain;charset=utf-8');
    setTimeout(() => {
      triggerBlobDownload(jsonFilename, jsonStr, 'application/json;charset=utf-8');
    }, 350);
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
                Lisans yüklemeden tüm mikserlere (XR18, X32, Qu-24) bağlanmak ve modüler tam harita kazıyıcıyı açmak için Test Admin şifresini (<b>2027</b>) girin.
              </p>
              <div class="dt-pin-row">
                <input id="dtPinInput" class="dt-pin-in" type="password" inputmode="numeric" maxlength="6" placeholder="••••">
                <button type="button" class="dt-btn am" id="dtPinGoBtn">AÇ (TEST ADMIN)</button>
              </div>
              ${state.pinError ? `<div class="dt-badge err">${escHtml(state.pinError)}</div>` : ''}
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

    const mId = activeMixerId();
    const plugin = getScraper(mId);
    modal.innerHTML = `
      <div class="dt-win">
        <div class="dt-head">
          <div class="dt-title">
            <b>🧪 TEST ADMIN (2027) · ${mId.toUpperCase()} MODÜLER FULL MAP KAZIYICI</b>
            <span class="dt-badge ok">LİSANS BYPASS AÇIK</span>
            ${plugin ? `<span class="dt-badge">${escHtml(plugin.transportType.toUpperCase())}</span>` : ''}
          </div>
          <button type="button" class="dt-btn" id="dtCloseBtn">✕ KAPAT</button>
        </div>
        <div class="dt-tabs">
          <button type="button" class="dt-tab ${state.tab === 'audit' ? 'on' : ''}" data-dttab="audit">🕷️ TAM HARİTA KAZIMA</button>
          <button type="button" class="dt-tab ${state.tab === 'scrape' ? 'on' : ''}" data-dttab="scrape">🗺 ADIM ADIM CANLI KAYIT</button>
          <button type="button" class="dt-tab ${state.tab === 'gap' ? 'on' : ''}" data-dttab="gap">🧩 EKSİK / UYUMSUZ (GAP)</button>
          <button type="button" class="dt-tab ${state.tab === 'fx' ? 'on' : ''}" data-dttab="fx">🎛 FX KAZIYICI (FX MAP)</button>
          <button type="button" class="dt-tab ${state.tab === 'quproxy' ? 'on' : ''}" data-dttab="quproxy">🧙 QU-24 PROXY SİHİRBAZI</button>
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

  /* ---------------- Eklentilere Sunulan Ortak Çekirdek API'si ---------------- */
  NG.DevScraperCore = {
    pad2,
    pad3,
    sleep,
    escHtml,
    hexStr,
    fmtOscArgs,
    serializeArgsForJson,
    classifyFxDesign,
    runOscTwoWaveSweep,
    runOscFxDnaSweep,
    renderOscFxPanel,
    register(plugin) {
      if (plugin && plugin.id) NG.DevScrapers[plugin.id] = plugin;
    }
  };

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

  function boot() {
    syncRxTapState();
    syncLauncherBtn();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
