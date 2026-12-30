/* =========================================================
   NEXTGEN MIX · modules/dev-scraper/scraper-qu24.js
   [GEÇİCİ GELİŞTİRİCİ EKLENTİSİ — ALLEN & HEATH QU-24 "CİĞER SÖKÜCÜ"]
   - 51326 TCP + 51325 MIDI + UDP kayıpsız ham blok & kütüphane yakalama
     (7f 06, 7f 1A, 7f 1B, 7f 18, 7f 16 — base64 + hex + ayrıştırılmış liste)
   - 3000 kayıtlık canlı quFrames tamponu (0xFE & boş 7f 06 20 65 filtreli)
   - Otomatik FX1 Fabrika Preset DNA Kazıyıcısı (presetSnapshots[idx] · 74B)
   - 6 Ana Motor İçin Canlı Byte-Diff Knob Öğretici:
     SMR, GATED, TAP DELAY, ADT, MOD, HYPABASS + Motor Tasarım Notları
   ========================================================= */
(() => {
  'use strict';
  const NG = (window.NG = window.NG || {});
  NG.DevScrapers = NG.DevScrapers || {};
  const core = NG.DevScraperCore;
  if (!core) return;
  const { pad2, pad3, escHtml, hexStr, sleep } = core;

  const QU_MOTORS = [
    { id: 'SMR',       label: 'SMR Reverb' },
    { id: 'GATED',     label: 'Gated Verb' },
    { id: 'TAP DELAY', label: 'Tap Delay' },
    { id: 'ADT',       label: 'ADT' },
    { id: 'MOD',       label: 'Modulation' }
  ];

  const MAX_QU_FRAMES = 3000;

  function ensureQuFxExtra(fxb) {
    if (!fxb.extra.qu24) {
      fxb.extra.qu24 = {
        presetSnapshots: {},  // idx -> { idx, name, eng, sub, rawHex74B, bytes74 }
        selectedMotor: 'SMR',
        learning: false,
        baseline74: null,     // Array(74) of bytes
        baselineName: '',
        baselineHex: '',
        knobDiffs: {},        // motorId -> Map-like obj: key -> { source, offset, paramId, opKey, min, max, lastVal, count, hex }
        motorNotes: {}        // motorId -> string
      };
    }
    return fxb.extra.qu24;
  }

  function getCurrentFx1Block() {
    const q = NG.S && NG.S.qu24;
    const b0 = q && Array.isArray(q.hwFxBlocks) ? q.hwFxBlocks[0] : null;
    if (!b0) return null;
    let bytes74 = Array.isArray(b0.bytes74) && b0.bytes74.length === 74 ? b0.bytes74.slice() : null;
    if (!bytes74 && typeof b0.rawHex === 'string') {
      const parts = b0.rawHex.trim().split(/\s+/).map(x => parseInt(x, 16)).filter(n => !Number.isNaN(n));
      if (parts.length >= 74) bytes74 = parts.slice(0, 74);
    }
    return {
      name: b0.name || '',
      eng: b0.engine ?? 0,
      sub: b0.sub ?? 0,
      rawHex74B: b0.rawHex || (bytes74 ? bytes74.map(b => b.toString(16).padStart(2, '0')).join(' ') : ''),
      bytes74: bytes74 || []
    };
  }

  function extractQu24DumpSummary() {
    const S = NG.S || {};
    const q = S.qu24 || {};
    const raw = NG._qu24RawDumps || {};
    const scenes = (S.hwSnapState && Array.isArray(S.hwSnapState.names))
      ? S.hwSnapState.names.map((nm, idx) => nm ? { slot: idx + 1, name: nm } : null).filter(Boolean)
      : [];
    return {
      activeSceneName: q.activeSceneName || '',
      hwFxLibCount: Array.isArray(q.hwFxLib) ? q.hwFxLib.length : 0,
      hwFxLib: Array.isArray(q.hwFxLib) ? q.hwFxLib : [],
      hwFxSlots: Array.isArray(q.hwFxSlots) ? q.hwFxSlots : [],
      hwFxBlocks: Array.isArray(q.hwFxBlocks) ? q.hwFxBlocks : [],
      hwFactoryLibCount: Array.isArray(q.hwFactoryLib) ? q.hwFactoryLib.length : 0,
      hwFactoryLib: Array.isArray(q.hwFactoryLib) ? q.hwFactoryLib : [],
      hwUserPresetsCount: Array.isArray(q.hwUserPresets) ? q.hwUserPresets.length : 0,
      hwUserPresets: Array.isArray(q.hwUserPresets) ? q.hwUserPresets : [],
      scenesCount: scenes.length,
      scenes,
      rawBlocks: {
        dump06: raw.dump06 ? { ts: raw.dump06.ts, len: raw.dump06.len, b64: raw.dump06.b64 || '' } : null,
        fxLib1A: raw.fxLib1A ? { ts: raw.fxLib1A.ts, len: raw.fxLib1A.len, count: raw.fxLib1A.count, b64: raw.fxLib1A.b64 || '', hex: raw.fxLib1A.hex || '' } : null,
        factLib1B: raw.factLib1B ? { ts: raw.factLib1B.ts, len: raw.factLib1B.len, count: raw.factLib1B.count, b64: raw.factLib1B.b64 || '', hex: raw.factLib1B.hex || '' } : null,
        userLib18: raw.userLib18 ? { ts: raw.userLib18.ts, len: raw.userLib18.len, count: raw.userLib18.count, b64: raw.userLib18.b64 || '', hex: raw.userLib18.hex || '' } : null,
        scenes16: raw.scenes16 ? { ts: raw.scenes16.ts, len: raw.scenes16.len, loaded: raw.scenes16.loaded, b64: raw.scenes16.b64 || '' } : null,
        dump07_06: raw.dump07_06 || null,
        dump07_05: raw.dump07_05 || null
      }
    };
  }

  function recordKnobDiff(qfx, key, info) {
    const mot = qfx.selectedMotor || 'SMR';
    if (!qfx.knobDiffs[mot]) qfx.knobDiffs[mot] = {};
    const prev = qfx.knobDiffs[mot][key] || {
      source: info.source,
      offset: info.offset,
      paramId: info.paramId,
      opKey: info.opKey || '',
      min: info.val,
      max: info.val,
      lastVal: info.val,
      count: 0,
      hex: info.hex || ''
    };
    prev.lastVal = info.val;
    if (typeof info.val === 'number') {
      if (info.val < prev.min) prev.min = info.val;
      if (info.val > prev.max) prev.max = info.val;
    }
    prev.count += 1;
    if (info.hex) prev.hex = info.hex;
    qfx.knobDiffs[mot][key] = prev;
  }

  function compareFx1WithBaseline(qfx) {
    if (!qfx.learning || !Array.isArray(qfx.baseline74) || qfx.baseline74.length !== 74) return false;
    const cur = getCurrentFx1Block();
    if (!cur || !Array.isArray(cur.bytes74) || cur.bytes74.length !== 74) return false;
    let changed = false;
    for (let i = 0; i < 74; i++) {
      if (cur.bytes74[i] !== qfx.baseline74[i]) {
        const key = `74B_OFF_${pad2(i)}`;
        // 22..73 arası 16-bit LE parametre çiftleri için paramId tahmini
        const pId = i >= 22 && i < 70 ? Math.floor((i - 22) / 2) : null;
        const val = (i >= 22 && i < 70 && i % 2 === 0 && i + 1 < 74)
          ? (cur.bytes74[i] | (cur.bytes74[i + 1] << 8))
          : cur.bytes74[i];
        recordKnobDiff(qfx, key, {
          source: '7f 07 (74B)',
          offset: i,
          paramId: pId != null ? `P${pad2(pId)}` : `B${pad2(i)}`,
          opKey: '7F_07_06',
          val,
          hex: `off[${i}]: 0x${qfx.baseline74[i].toString(16).padStart(2, '0')} -> 0x${cur.bytes74[i].toString(16).padStart(2, '0')}`
        });
        changed = true;
      }
    }
    return changed;
  }

  function renderKnobDiffTableHtml(qfx) {
    const mot = qfx.selectedMotor || 'SMR';
    const diffs = qfx.knobDiffs[mot] || {};
    const keys = Object.keys(diffs);
    if (!keys.length) {
      return `<div class="dt-empty-note">${qfx.learning
        ? `🔴 ${escHtml(mot)} dinleniyor... Fiziksel Qu-24 veya Qu-Pad'den bir FX1 knob'u çevirin.`
        : `Henüz ${escHtml(mot)} için öğrenilen knob yok. "🔴 KNOB ÖĞREN" butonuna basıp Qu-24'ten knob çevirin.`}</div>`;
    }
    const rows = keys.map(k => {
      const d = diffs[k];
      const minStr = typeof d.min === 'number' ? `0x${d.min.toString(16).padStart(4, '0')} (${d.min})` : String(d.min);
      const maxStr = typeof d.max === 'number' ? `0x${d.max.toString(16).padStart(4, '0')} (${d.max})` : String(d.max);
      const curStr = typeof d.lastVal === 'number' ? `0x${d.lastVal.toString(16).padStart(4, '0')}` : String(d.lastVal);
      return `<tr>
        <td>${escHtml(d.source)}</td>
        <td>${d.offset != null ? `off ${d.offset}` : '-'}</td>
        <td>${escHtml(d.paramId || '-')}</td>
        <td>${escHtml(minStr)} .. ${escHtml(maxStr)}</td>
        <td>${escHtml(curStr)} (x${d.count})</td>
        <td class="dt-mono-cell">${escHtml(d.hex || '')}</td>
      </tr>`;
    }).join('');
    return `
      <div class="dt-table-wrap">
        <table class="dt-table">
          <thead>
            <tr><th>Kaynak</th><th>Offset</th><th>ParamId</th><th>Min .. Max</th><th>Son</th><th>Ham Hex / Fark</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  core.register({
    id: 'qu24',
    name: 'Allen & Heath Qu-24',
    transportType: 'qu-tcp',

    getCapabilities() {
      return {
        channels: '24 Mono Mic/Line + 3 Stereo (ST1–3)',
        buses: 'MIX 1–10 + GRP 1–4 + MTX 1–4 + Main LR + 4 DCA + 4 MG',
        fxSlots: '4 RackExtra FX (SMR, Gated, Tap Delay, ADT, Mod · 74B Blok)',
        geq: '28-Band Output GEQ (31.5 Hz–16 kHz) + 31-Band Stereo RTA (UDP 7F 24)',
        automix: '16-CH AMM (TCP 51326 · UDP 7F 28)',
        library: '7F 1A Factory FX + 7F 1B Factory CH + 7F 18 User CH + 100 Scenes (7F 16)',
        scenes: '100 Hardware Scenes',
        notes: 'TCP 51326 (Native Binary) + TCP 51325 (MIDI NRPN/SysEx) + UDP 49152/49153'
      };
    },

    getGuidedSteps() {
      return [
        {
          title: '1) NG Mix -> Qu-24 FX Değiştirme & Canlı Knob Doğrulama (1 dk)',
          hint: 'NG Mix FX ekranından EFEKT SEÇ ile Plate / Hall / Tap Delay / Gated / Chorus seçip Front Panel knob ve switchlerini çevir; Qu-24 konsol ekranında değerlerin oynadığını kontrol et.'
        },
        {
          title: '2) Kalan 2 Küçük Donanım Kodu: Talkback & SoftKey 1–2 (15 sn)',
          hint: 'Canlı log açıkken fiziksel Qu-24 (veya Mixing Station) üzerinden Talkback tuşuna 1 kez, ardından SoftKey 1 ve SoftKey 2 tuşlarına 1’er kez bas.'
        },
        {
          title: '3) Qu-Drive 18-CH USB Transport Doğrulama (İsteğe Bağlı)',
          hint: 'Qu-24’e USB disk takılıysa NG Mix Routing -> Qu-DRIVE 18-CH ekranından Play / Stop (veya fiziksel Qu-Drive tuşuna) 1 kez basıp çalıştığını doğrula.'
        },
        {
          title: '4) Raporu Al (.TXT / .JSON)',
          hint: 'Yukarıdaki 2–3 adımı bitirince "📋 KOPYALA" veya "⬇ .TXT" ile raporu kaydet — Talkback & SoftKey kodlarını aynı gün sıfır tahminle ekleyelim.'
        }
      ];
    },

    async runFullSweep(ctx) {
      const { br, drv, setProgress, isCancelled } = ctx;
      setProgress(10, 100, 'Qu-24 51326: 7f 06 (25.8KB Tam Miks + 4×74B FX) isteniyor...');
      if (br._tcp && br._tcp.isAuxConnected && br._tcp.isAuxConnected()) {
        br._tcp.sendAux(new Uint8Array([0x7F, 0x04, 0x02, 0x00, 0x02, 0x00]));
        await sleep(650);
        if (!isCancelled()) {
          setProgress(35, 100, 'Qu-24 51326: 7f 1A (Fabrika FX), 7f 1B (Fabrika CH), 7f 18 (User CH) & 7f 16 (100 Sahne)...');
          const reqs = [
            new Uint8Array([0x7F, 0x04, 0x02, 0x00, 0x06, 0x00]), // 0x16: 100 Sahne
            ...(drv && typeof drv.buildNativeLibraryRequests === 'function'
              ? drv.buildNativeLibraryRequests()
              : [
                  new Uint8Array([0x7F, 0x04, 0x04, 0x00, 0x1A, 0x64, 0x00, 0x00]),
                  new Uint8Array([0x7F, 0x04, 0x04, 0x00, 0x1B, 0x64, 0x00, 0x00]),
                  new Uint8Array([0x7F, 0x04, 0x04, 0x00, 0x19, 0x64, 0x00, 0x00])
                ])
          ];
          for (let i = 0; i < reqs.length; i++) {
            if (isCancelled()) break;
            br._tcp.sendAux(reqs[i]);
            setProgress(40 + i * 12, 100, `Qu-24 Kütüphane bloğu (${i + 1}/${reqs.length}) bekleniyor...`);
            await sleep(420);
          }
        }
        if (!isCancelled()) {
          setProgress(88, 100, 'Çok parçalı TCP blokları birleştiriliyor (900 ms)...');
          await sleep(900);
        }
      } else if (br.requestFullSync) {
        await br.requestFullSync();
        await sleep(1600);
      }
      setProgress(100, 100, '✓ Qu-24 51326 + MIDI + UDP tam blok çekimi tamamlandı');
      return { probeRes: [] };
    },

    async runFxSweep(ctx) {
      const { br, drv, fxb, setFxProgress, isFxStopped } = ctx;
      const qfx = ensureQuFxExtra(fxb);

      if (!br._tcp || !br._tcp.isAuxConnected || !br._tcp.isAuxConnected()) {
        setFxProgress(0, 1, '⚠ Qu-24 Native 51326 bağlantısı aktif değil — önce Qu-24’e bağlanın');
        return;
      }

      // 1) Mevcut FX1 durumunu ve 7f 1A fabrika FX listesini çek
      setFxProgress(0, 100, 'Mevcut FX1 durumu (7f 06) ve Fabrika FX Listesi (7f 1A) çekiliyor...');
      br._tcp.sendAux(new Uint8Array([0x7F, 0x04, 0x02, 0x00, 0x02, 0x00]));
      await sleep(550);
      br._tcp.sendAux(new Uint8Array([0x7F, 0x04, 0x04, 0x00, 0x1A, 0x64, 0x00, 0x00]));
      await sleep(550);

      const origFx1 = getCurrentFx1Block();
      let lib = (NG.S && NG.S.qu24 && Array.isArray(NG.S.qu24.hwFxLib)) ? NG.S.qu24.hwFxLib.slice() : [];
      if (!lib.length) {
        // Qu-24 v1.95 7f 1A boş dönerse 0..87 fabrika indekslerini doğrudan FX1'de tara
        lib = Array.from({ length: 88 }, (_, idx) => ({ idx, eng: 0, name: `Preset #${idx}` }));
      }

      // Başlangıç FX1 preset indeksini bul (geri yüklemek için)
      let origIdx = null;
      if (origFx1 && origFx1.name) {
        const hit = lib.find(it => it.name === origFx1.name && it.eng === origFx1.eng)
          || lib.find(it => it.name.toLowerCase() === origFx1.name.toLowerCase());
        if (hit) origIdx = hit.idx;
      }

      // 2) Listedeki her preset indeksini sırayla yalnızca FX1 slotuna yükle ve 74B bloğu kaydet
      const total = lib.length;
      let captured = 0;
      for (let i = 0; i < total; i++) {
        if (isFxStopped()) break;
        const item = lib[i];
        setFxProgress(i + 1, total, `FX1 Preset ${i + 1}/${total}: #${item.idx} ${item.name}`);

        const cmd = (drv && typeof drv.cmdFxType === 'function')
          ? drv.cmdFxType(0, item.idx)
          : { rawBytes: new Uint8Array([0xF7, 0x1B, 0x1A, 0x07, 0x00, 0x00, item.idx & 0x7F, 0x00, 0x00]), native51326: true };
        const rawSend = cmd && (cmd.rawBytes || cmd.bytes);
        if (rawSend) {
          if (cmd.native51326) br._tcp.sendAux(rawSend);
          else if (br._tcp.send) br._tcp.send(rawSend);
        }

        await sleep(320);

        const cur = getCurrentFx1Block();
        qfx.presetSnapshots[item.idx] = {
          idx: item.idx,
          name: (cur && cur.name) || item.name,
          libName: item.name,
          eng: cur ? cur.eng : item.eng,
          sub: cur ? cur.sub : 0,
          rawHex74B: cur ? cur.rawHex74B : '',
          bytes74: cur ? cur.bytes74 : []
        };
        captured++;
      }

      // 3) Bitince veya durdurulunca FX1'i başlangıç haline geri yükle
      if (origIdx !== null) {
        setFxProgress(total, total, `FX1 başlangıç presetine (#${origIdx} ${origFx1 ? origFx1.name : ''}) geri yükleniyor...`);
        const restoreCmd = (drv && typeof drv.cmdFxType === 'function')
          ? drv.cmdFxType(0, origIdx)
          : { rawBytes: new Uint8Array([0xF7, 0x1B, 0x1A, 0x07, 0x00, 0x00, origIdx & 0x7F, 0x00, 0x00]), native51326: true };
        const restoreRaw = restoreCmd && (restoreCmd.rawBytes || restoreCmd.bytes);
        if (restoreRaw) {
          if (restoreCmd.native51326) br._tcp.sendAux(restoreRaw);
          else if (br._tcp.send) br._tcp.send(restoreRaw);
        }
        await sleep(320);
      }

      setFxProgress(
        captured,
        total,
        isFxStopped()
          ? `⏹ Durduruldu: ${captured}/${total} FX1 preset 74B DNA kaydedildi (FX1 eski haline döndü)`
          : `✓ Tamamlandı: ${captured}/${total} FX1 Fabrika Preset 74B DNA kaydedildi (FX1 eski haline döndü)`
      );
    },

    onPacket(pkt, bucket, fxb, ctx) {
      const qfx = ensureQuFxExtra(fxb);

      if (pkt.transport === 'qu-udp') {
        const addr = `QU_UDP:0x${Number(pkt.cmd || 0).toString(16).padStart(2, '0')}`;
        const ms = bucket.meterStats.get(addr) || { count: 0, lastBytes: 0, lastTs: ctx.nowIso };
        ms.count += 1;
        ms.lastBytes = pkt.raw ? pkt.raw.length : 0;
        ms.lastTs = ctx.nowIso;
        bucket.meterStats.set(addr, ms);
        ctx.recordEntry(addr, `${ms.lastBytes}B (${hexStr(pkt.raw, 16)})`, null, 'qu-udp', true, hexStr(pkt.raw, 24));
        return true;
      }

      if (pkt.transport !== 'qu-native' && pkt.transport !== 'qu-midi') return false;

      // 0xFE Active Sensing (1 byte) ve boş 7f 06 20 65 nabızlarını filtrele
      if (pkt.raw && pkt.raw.length === 1 && pkt.raw[0] === 0xFE) return true;
      const evTxt = (pkt.events && pkt.events.join(' | ')) || '';
      const rawHexHead = hexStr(pkt.raw, 4);
      if (rawHexHead === '7f 06 20 65' && !evTxt && (!pkt.frames || !pkt.frames.length)) return true;

      const frames = Array.isArray(pkt.frames) && pkt.frames.length ? pkt.frames : null;
      let diffUpdated = false;

      if (frames) {
        for (let i = 0; i < frames.length; i++) {
          const fr = frames[i];
          const valDesc = `${fr.summary || ''} | hex=[${fr.hex || ''}]`.trim();
          ctx.recordEntry(fr.key, valDesc, fr, pkt.transport, fr.handled, fr.hex);
          if (fr.opKey) ctx.recordOpStat(fr.opKey, fr.handled, fr.hex, fr.summary);
          else if (fr.kind === '7f' || fr.kind === 'midi-nrpn' || fr.kind === 'midi-sysex') {
            ctx.recordOpStat(fr.key.split(':').slice(0, 2).join(':'), fr.handled, fr.hex, fr.summary);
          }

          // Fader kalibrasyon örneği (CH1 51326 — 0x03 veya 0x5B istemci yankısı)
          if (fr.kind === 'f7' && (fr.b1 === 0x03 || fr.b1 === 0x5B) && fr.b2 === 0x04 && fr.b3 === 0x07 && fr.ch === 0x00) {
            const dbEst = +((fr.u16 - 0x8000) / 256).toFixed(2);
            bucket.faderSamples.push({ ts: ctx.nowIso, strip: 'CH01(51326)', rawVal: fr.u16, dbEst: fr.u16 <= 0x0100 ? -100 : dbEst });
            if (bucket.faderSamples.length > 200) bucket.faderSamples.shift();
          }

          // Canlı Byte-Diff Knob Öğretici: 9B F7 çerçeveleri veya 7f 07 (74B)
          if (qfx.learning) {
            if (fr.kind === 'f7') {
              const opKey = fr.opKey || `F7_${pad2(fr.b1)}_${pad2(fr.b2)}_${pad2(fr.b3)}`;
              const diffKey = `${opKey}:ch${fr.ch}:p${fr.sub}`;
              recordKnobDiff(qfx, diffKey, {
                source: '9B/F7',
                offset: fr.sub,
                paramId: `0x${Number(fr.sub || 0).toString(16).padStart(2, '0')} (${fr.sub})`,
                opKey,
                val: fr.u16,
                hex: fr.hex || ''
              });
              diffUpdated = true;
            } else if (fr.kind === '7f' && fr.cmd === 0x07) {
              if (compareFx1WithBaseline(qfx)) diffUpdated = true;
            }
          }

          // 3000 kayıtlık canlı quFrames tamponu
          if (ctx.fxListening || ctx.fxScanning || qfx.learning || fr.kind === '7f' || (fr.kind === 'f7' && (fr.b1 === 0x1B || fr.b1 === 0x20 || fr.b2 === 0x1A))) {
            fxb.quFrames.push(`[${ctx.nowIso}] (${pkt.transport}) ${fr.key} :: ${fr.summary || ''} [${fr.hex || ''}]`);
            if (fxb.quFrames.length > MAX_QU_FRAMES) fxb.quFrames.shift();
          }

          ctx.pushRawLog(pkt.transport, fr.key, valDesc, fr.handled);
        }
      } else {
        const key = `${pkt.transport === 'qu-native' ? 'QU_51326' : 'QU_MIDI'}:${(pkt.events && pkt.events[0]) || 'raw'}`;
        const valDesc = evTxt || hexStr(pkt.raw, 48);
        ctx.recordEntry(key, valDesc, pkt.events || valDesc, pkt.transport, pkt.handled, hexStr(pkt.raw, 48));
        if (ctx.fxListening || ctx.fxScanning || qfx.learning) {
          fxb.quFrames.push(`[${ctx.nowIso}] (${pkt.transport}) ${valDesc}`);
          if (fxb.quFrames.length > MAX_QU_FRAMES) fxb.quFrames.shift();
        }
        ctx.pushRawLog(pkt.transport, key, valDesc, pkt.handled);
      }

      if (diffUpdated) ctx.scheduleRefresh();
      return true;
    },

    updateFxLiveDom(fxb) {
      const qfx = ensureQuFxExtra(fxb);
      const host = document.getElementById('dtQuDiffHost');
      if (host) host.innerHTML = renderKnobDiffTableHtml(qfx);
      const fCnt = document.getElementById('dtQuFrameCnt');
      if (fCnt) fCnt.textContent = `${fxb.quFrames.length} / ${MAX_QU_FRAMES}`;
      const pCnt = document.getElementById('dtQuPresetCnt');
      if (pCnt) pCnt.textContent = `${Object.keys(qfx.presetSnapshots).length} PRESET`;
    },

    renderFxPanel(hostEl, ctx) {
      const { fxb, state, runAutoFxSweep, stopFxSweep, toggleFxListen, copyFxReport, downloadFxReport, buildFxMapText, render } = ctx;
      const qfx = ensureQuFxExtra(fxb);
      const q = (NG.S && NG.S.qu24) || {};
      const hwLibCnt = Array.isArray(q.hwFxLib) ? q.hwFxLib.length : 0;
      const snapCnt = Object.keys(qfx.presetSnapshots).length;
      const pct = state.fxTotal > 0 ? Math.min(100, Math.round((state.fxDone / state.fxTotal) * 100)) : 0;
      const motorNote = qfx.motorNotes[qfx.selectedMotor] || '';

      const motorBtns = QU_MOTORS.map(m =>
        `<button type="button" class="dt-btn ${qfx.selectedMotor === m.id ? 'cy' : ''}" data-qumot="${escHtml(m.id)}">${escHtml(m.label)}</button>`
      ).join('');

      hostEl.innerHTML = `
        <div class="dt-card">
          <div class="dt-card-h">
            <b>🎛 QU-24 FX1 FABRİKA PRESET DNA KAZIYICI (74B HAM BLOK)</b>
            <div class="dt-row">
              ${state.fxScanning
                ? `<button type="button" class="dt-btn rd" id="dtFxStopBtn">⏹ DURDUR</button>`
                : `<button type="button" class="dt-btn gr" id="dtFxSweepBtn">⚡ FX1 TÜM FABRİKA PRESET DNA KAZI</button>`}
              <button type="button" class="dt-btn ${state.fxListening ? 'rd' : 'am'}" id="dtFxListenBtn">
                ${state.fxListening ? '⏹ CANLI DİNLEMEYİ DURDUR' : '🔴 CANLI FX DİNLE'}
              </button>
              <button type="button" class="dt-btn cy" id="dtFxCopyBtn">📋 KOPYALA</button>
              <button type="button" class="dt-btn" id="dtFxDlTxtBtn">⬇ .TXT</button>
              <button type="button" class="dt-btn" id="dtFxDlJsonBtn">⬇ .JSON</button>
            </div>
          </div>
          <div class="dt-prog ${state.fxScanning || state.fxProgress ? '' : 'hidden'}" id="dtFxProgWrap">
            <div class="dt-prog-bar"><div class="dt-prog-fill" id="dtFxProgFill" style="width:${pct}%"></div></div>
            <div class="dt-prog-txt" id="dtFxProgTxt">${escHtml(state.fxProgress || '')}</div>
          </div>
          <div class="dt-grid">
            <div class="dt-kpi ok"><small>7F 1A FABRİKA FX</small><b>${hwLibCnt} ADET</b></div>
            <div class="dt-kpi ok"><small>KAZINAN 74B PRESET DNA</small><b id="dtQuPresetCnt">${snapCnt} PRESET</b></div>
            <div class="dt-kpi"><small>CANLI ÇERÇEVE TAMPONU</small><b id="dtQuFrameCnt">${fxb.quFrames.length} / ${MAX_QU_FRAMES}</b></div>
            <div class="dt-kpi ${qfx.learning ? 'warn' : ''}"><small>BYTE-DIFF ÖĞRETİCİ</small><b>${qfx.learning ? '🔴 AKTİF (' + escHtml(qfx.selectedMotor) + ')' : 'HAZIR'}</b></div>
          </div>
        </div>

        <div class="dt-card">
          <div class="dt-card-h">
            <b>🔬 5 ANA MOTOR CANLI BYTE-DIFF KNOB ÖĞRETİCİ</b>
            <div class="dt-row">
              <button type="button" class="dt-btn ${qfx.learning ? 'rd' : 'am'}" id="dtQuLearnBtn">
                ${qfx.learning ? '⏹ ÖĞRENMEYİ DURDUR' : '🔴 KNOB ÖĞREN'}
              </button>
              <button type="button" class="dt-btn" id="dtQuClearDiffBtn">🗑 BU MOTORU TEMİZLE</button>
            </div>
          </div>
          <div class="dt-row">
            <span class="dt-lbl">MOTOR SEÇ:</span>
            ${motorBtns}
          </div>
          ${qfx.baselineName ? `<div class="dt-badge">Referans 74B FX1: ${escHtml(qfx.baselineName)}</div>` : ''}
          <div id="dtQuDiffHost">${renderKnobDiffTableHtml(qfx)}</div>
          <div class="dt-note-box">
            <label class="dt-lbl" for="dtQuMotorNote">📝 PANEL &amp; DÜĞME TASARIM NOTU (${escHtml(qfx.selectedMotor)} — .JSON içine kaydedilir):</label>
            <textarea id="dtQuMotorNote" class="dt-textarea" rows="2" placeholder="Örn: 4 ana encoder (PreDelay, Decay, HF Damp, Width) + 2 alt toggle (Mod, Diff)...">${escHtml(motorNote)}</textarea>
          </div>
        </div>

        <div class="dt-card">
          <div class="dt-card-h"><b>📄 QU-24 FX FULL MAP &amp; 74B DNA RAPORU</b></div>
          <pre class="dt-pre" id="dtFxPreOut"></pre>
        </div>
      `;

      const pre = document.getElementById('dtFxPreOut');
      if (pre) pre.textContent = buildFxMapText();

      const swBtn = document.getElementById('dtFxSweepBtn');
      if (swBtn) swBtn.onclick = () => runAutoFxSweep();
      const stpBtn = document.getElementById('dtFxStopBtn');
      if (stpBtn) stpBtn.onclick = () => stopFxSweep();
      const lsBtn = document.getElementById('dtFxListenBtn');
      if (lsBtn) lsBtn.onclick = () => toggleFxListen();
      const cpBtn = document.getElementById('dtFxCopyBtn');
      if (cpBtn) cpBtn.onclick = () => copyFxReport();
      const dlT = document.getElementById('dtFxDlTxtBtn');
      if (dlT) dlT.onclick = () => downloadFxReport('txt');
      const dlJ = document.getElementById('dtFxDlJsonBtn');
      if (dlJ) dlJ.onclick = () => downloadFxReport('json');

      hostEl.querySelectorAll('[data-qumot]').forEach(b => {
        b.onclick = () => {
          qfx.selectedMotor = b.dataset.qumot;
          render();
        };
      });

      const learnBtn = document.getElementById('dtQuLearnBtn');
      if (learnBtn) learnBtn.onclick = () => {
        if (!qfx.learning) {
          const cur = getCurrentFx1Block();
          qfx.baseline74 = cur && cur.bytes74.length === 74 ? cur.bytes74.slice() : null;
          qfx.baselineName = cur ? cur.name : 'FX1 (canlı F7 dinleme)';
          qfx.baselineHex = cur ? cur.rawHex74B : '';
          qfx.learning = true;
          NG.showToast && NG.showToast(`🔴 ${qfx.selectedMotor} Knob Öğrenme açık — Qu-24’ten knob çevirin`);
        } else {
          qfx.learning = false;
          NG.showToast && NG.showToast('⏹ Knob Öğrenme durduruldu');
        }
        render();
      };

      const clrBtn = document.getElementById('dtQuClearDiffBtn');
      if (clrBtn) clrBtn.onclick = () => {
        qfx.knobDiffs[qfx.selectedMotor] = {};
        render();
      };

      const noteTa = document.getElementById('dtQuMotorNote');
      if (noteTa) {
        noteTa.addEventListener('input', () => {
          qfx.motorNotes[qfx.selectedMotor] = noteTa.value;
        });
      }
    },

    buildExtraReport(bucket, fxb) {
      const q = extractQu24DumpSummary();
      const qfx = ensureQuFxExtra(fxb);
      const txtSections = [];
      const fxTxtSections = [];

      // 1. Donanım Kütüphaneleri & Aktif 4 FX Slotu
      const sec1 = [`[QU24-HW] DONANIM KUTUPHANELERI, FX & SAHNELER (Aktif Sahne: "${q.activeSceneName}")`];
      sec1.push(`  • Ham Bloklar: 0x06=${q.rawBlocks.dump06 ? q.rawBlocks.dump06.len + 'B' : 'YOK'} | 0x1A(FX)=${q.hwFxLibCount} | 0x1B(FactCH)=${q.hwFactoryLibCount} | 0x18(UserCH)=${q.hwUserPresetsCount} | 0x16(Scenes)=${q.scenesCount}`);
      if (q.hwFxSlots.length) {
        sec1.push('  --- Aktif 4 FX Slotu (74B Ham Blok) ---');
        q.hwFxSlots.forEach(s => {
          sec1.push(`    FX${s.slot}: "${s.name}" (eng=${s.engine}, sub=${s.subtype}) | rawHex=${s.rawHex}`);
        });
      }
      if (q.hwFxLib.length) {
        sec1.push(`  --- Fabrika FX Kutuphanesi 7f 1A (${q.hwFxLib.length} adet) ---`);
        q.hwFxLib.forEach(fx => sec1.push(`    #${pad2(fx.idx)} [eng:${fx.eng}] ${fx.name}`));
      }
      if (q.hwFactoryLib.length) {
        sec1.push(`  --- Fabrika Kanal Kutuphanesi 7f 1B (${q.hwFactoryLib.length} adet) ---`);
        q.hwFactoryLib.forEach(it => sec1.push(`    #${pad2(it.idx)} [cat:${it.cat}] ${it.name}`));
      }
      if (q.hwUserPresets.length) {
        sec1.push(`  --- User Kanal Kutuphanesi 7f 18 (${q.hwUserPresets.length} adet) ---`);
        q.hwUserPresets.forEach(it => sec1.push(`    #${pad2(it.idx)} [cat:${it.cat}] ${it.name}`));
      }
      if (q.scenes.length) {
        sec1.push(`  --- Qu-24 Sahneler 7f 16 (${q.scenes.length} adet) ---`);
        q.scenes.forEach(sc => sec1.push(`    Scene ${pad3(sc.slot)}: ${sc.name}`));
      }
      txtSections.push(sec1.join('\n'));

      // 2. FX1 Fabrika Preset 74B DNA Dökümü
      const snapKeys = Object.keys(qfx.presetSnapshots).map(Number).sort((a, b) => a - b);
      if (snapKeys.length) {
        const sec2 = [`[QU24-FX1-DNA] OTOMATIK KAZINAN FX1 FABRIKA PRESET 74B BLOKLARI (${snapKeys.length} preset)`];
        snapKeys.forEach(idx => {
          const sn = qfx.presetSnapshots[idx];
          sec2.push(`  #${pad2(sn.idx)} "${sn.name}" (eng=${sn.eng}, sub=${sn.sub}) | 74B=${sn.rawHex74B}`);
        });
        const str2 = sec2.join('\n');
        txtSections.push(str2);
        fxTxtSections.push(str2);
      }

      // 3. 6 Ana Motor Byte-Diff Knob Tablosu & Tasarım Notları
      const diffLines = [];
      QU_MOTORS.forEach(m => {
        const diffs = qfx.knobDiffs[m.id] || {};
        const dKeys = Object.keys(diffs);
        const note = (qfx.motorNotes[m.id] || '').trim();
        if (dKeys.length || note) {
          diffLines.push(`  === MOTOR: ${m.id} (${dKeys.length} knob farki) ===`);
          if (note) diffLines.push(`    Tasarim Notu: ${note}`);
          dKeys.forEach(k => {
            const d = diffs[k];
            diffLines.push(`    - [${d.source}] off=${d.offset} paramId=${d.paramId} min=${d.min} max=${d.max} last=${d.lastVal} (x${d.count}) | ${d.hex}`);
          });
        }
      });
      if (diffLines.length) {
        const sec3 = `[QU24-BYTEDIFF] 6 MOTOR KNOB OGRETICI & PANEL NOTLARI\n` + diffLines.join('\n');
        txtSections.push(sec3);
        fxTxtSections.push(sec3);
      }

      return {
        txtSections,
        fxTxtSections,
        jsonExtra: {
          qu24HardwareDump: q,
          qu24Fx1PresetSnapshots: qfx.presetSnapshots,
          qu24ByteDiffKnobMap: qfx.knobDiffs,
          qu24MotorDesignNotes: qfx.motorNotes,
          qu24FramesCount: fxb.quFrames.length
        }
      };
    }
  });
})();
