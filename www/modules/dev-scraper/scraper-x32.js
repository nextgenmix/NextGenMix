/* =========================================================
   NEXTGEN MIX · modules/dev-scraper/scraper-x32.js
   [GEÇİCİ GELİŞTİRİCİ EKLENTİSİ — BEHRINGER X32 / M32]
   - 2 dalgalı (Burst + Retry) tam OSC adres ağacı kazıyıcı
   - Fabrika & Kullanıcı Kütüphanesi Kazıyıcı:
     /-libs/ch/001..100, /-libs/fx/001..100, /-libs/r/001..100
   - 8 Slotluk FX DNA kazıyıcı (FX1..FX8 · 0..59 · type/source/par)
   ========================================================= */
(() => {
  'use strict';
  const NG = (window.NG = window.NG || {});
  NG.DevScrapers = NG.DevScrapers || {};
  const core = NG.DevScraperCore;
  if (!core) return;
  const { pad2, pad3 } = core;

  function quickAddresses() {
    return [
      '/xinfo', '/status', '/-prefs/rta/source', '/-prefs/rta/pos', '/-stat/rta/source',
      '/config/sync/source', '/config/sync/rate', '/config/card/mode', '/config/mute/1', '/config/chlink/1-2',
      '/ch/01/mix/fader', '/ch/01/mix/on', '/ch/01/config/source', '/ch/01/preamp/trim',
      '/headamp/000/gain', '/headamp/000/phantom', '/ch/01/eq/on', '/ch/01/gate/on', '/ch/01/dyn/on',
      '/auxin/01/mix/fader', '/bus/01/mix/fader', '/mtx/01/mix/fader', '/main/st/mix/fader', '/main/m/mix/fader',
      '/dca/1/fader', '/fx/1/type', '/fx/1/source/l', '/fx/1/source/r', '/fx/1/par/01', '/fx/5/type',
      '/config/routing/IN/1-8', '/config/routing/AES50A/1-8', '/config/routing/CARD/1-8',
      '/outputs/p16/01/src', '/-show/showfile/show/name',
      '/-libs/ch/001', '/-libs/fx/001', '/-libs/r/001'
    ];
  }

  function fullAddresses() {
    const list = [
      '/xinfo', '/status',
      '/-prefs/rta/source', '/-prefs/rta/pos', '/-prefs/rta/mode',
      '/-stat/rta/source', '/-stat/selidx', '/-stat/solo',
      '/config/sync/source', '/config/sync/rate', '/config/card/mode',
      '/config/amixenable/X', '/config/amixenable/Y',
      '/config/osc/on', '/config/osc/type', '/config/osc/level', '/config/osc/f1', '/config/osc/f2', '/config/osc/dest',
      '/config/solo/level', '/config/solo/source', '/config/solo/dim', '/config/solo/mono',
      '/-show/showfile/show/name', '/-show/prepos/current'
    ];
    for (let m = 1; m <= 6; m++) list.push(`/config/mute/${m}`);
    for (let c = 1; c <= 31; c += 2) list.push(`/config/chlink/${c}-${c + 1}`);
    for (let a = 1; a <= 7; a += 2) list.push(`/config/auxlink/${a}-${a + 1}`);
    for (let b = 1; b <= 15; b += 2) list.push(`/config/buslink/${b}-${b + 1}`);
    for (let x = 1; x <= 5; x += 2) list.push(`/config/mtxlink/${x}-${x + 1}`);

    // Routing blokları (IN, OUT, AES50A/B, CARD, PLAY)
    ['1-8', '9-16', '17-24', '25-32'].forEach(blk => {
      list.push(`/config/routing/IN/${blk}`, `/config/routing/CARD/${blk}`, `/config/routing/PLAY/${blk}`);
    });
    list.push('/config/routing/IN/AUX', '/config/routing/OUT/1-8', '/config/routing/OUT/9-16');
    ['1-8', '9-16', '17-24', '25-32', '33-40', '41-48'].forEach(blk => {
      list.push(`/config/routing/AES50A/${blk}`, `/config/routing/AES50B/${blk}`);
    });

    // Headamps (Local 000..031 + AES50 yoklama noktaları)
    for (let h = 0; h < 32; h++) {
      const ha = pad3(h);
      list.push(`/headamp/${ha}/gain`, `/headamp/${ha}/phantom`);
    }
    [32, 48, 64, 80, 96].forEach(h => {
      const ha = pad3(h);
      list.push(`/headamp/${ha}/gain`, `/headamp/${ha}/phantom`);
    });

    // 32 Ana Giriş Kanalı
    for (let ch = 1; ch <= 32; ch++) {
      const p = `/ch/${pad2(ch)}`;
      list.push(
        `${p}/config/name`, `${p}/config/color`, `${p}/config/icon`, `${p}/config/source`,
        `${p}/preamp/trim`, `${p}/preamp/invert`, `${p}/preamp/hpon`, `${p}/preamp/hpf`,
        `${p}/gate/on`, `${p}/gate/mode`, `${p}/gate/thr`, `${p}/gate/range`,
        `${p}/gate/attack`, `${p}/gate/hold`, `${p}/gate/release`,
        `${p}/gate/filter/on`, `${p}/gate/filter/type`, `${p}/gate/filter/f`, `${p}/gate/keysrc`,
        `${p}/dyn/on`, `${p}/dyn/mode`, `${p}/dyn/det`, `${p}/dyn/env`,
        `${p}/dyn/thr`, `${p}/dyn/ratio`, `${p}/dyn/mgain`, `${p}/dyn/mix`, `${p}/dyn/knee`,
        `${p}/dyn/attack`, `${p}/dyn/hold`, `${p}/dyn/release`,
        `${p}/dyn/filter/on`, `${p}/dyn/filter/type`, `${p}/dyn/filter/f`, `${p}/dyn/keysrc`,
        `${p}/eq/on`, `${p}/insert/on`, `${p}/insert/pos`, `${p}/insert/sel`,
        `${p}/mix/fader`, `${p}/mix/on`, `${p}/mix/pan`, `${p}/mix/st`, `${p}/mix/mono`, `${p}/mix/mlevel`,
        `${p}/grp/dca`, `${p}/grp/mute`
      );
      if (ch <= 8) list.push(`${p}/automix/group`, `${p}/automix/weight`);
      for (let b = 1; b <= 4; b++) {
        list.push(`${p}/eq/${b}/type`, `${p}/eq/${b}/f`, `${p}/eq/${b}/g`, `${p}/eq/${b}/q`);
      }
      for (let s = 1; s <= 16; s++) {
        const sn = pad2(s);
        list.push(`${p}/mix/${sn}/level`, `${p}/mix/${sn}/on`, `${p}/mix/${sn}/type`);
        if (s % 2 === 1) list.push(`${p}/mix/${sn}/pan`);
      }
    }

    // 8 Aux In & 8 FX Return
    for (let a = 1; a <= 8; a++) {
      const ap = `/auxin/${pad2(a)}`;
      list.push(
        `${ap}/config/name`, `${ap}/config/color`, `${ap}/config/source`,
        `${ap}/preamp/trim`, `${ap}/preamp/invert`, `${ap}/eq/on`,
        `${ap}/mix/fader`, `${ap}/mix/on`, `${ap}/mix/pan`, `${ap}/mix/st`, `${ap}/grp/dca`, `${ap}/grp/mute`
      );
      for (let b = 1; b <= 4; b++) list.push(`${ap}/eq/${b}/type`, `${ap}/eq/${b}/f`, `${ap}/eq/${b}/g`, `${ap}/eq/${b}/q`);
      for (let s = 1; s <= 16; s++) list.push(`${ap}/mix/${pad2(s)}/level`, `${ap}/mix/${pad2(s)}/on`);

      const fp = `/fxrtn/${pad2(a)}`;
      list.push(`${fp}/config/name`, `${fp}/config/color`, `${fp}/eq/on`, `${fp}/mix/fader`, `${fp}/mix/on`, `${fp}/mix/pan`, `${fp}/mix/st`, `${fp}/grp/dca`, `${fp}/grp/mute`);
      for (let b = 1; b <= 4; b++) list.push(`${fp}/eq/${b}/type`, `${fp}/eq/${b}/f`, `${fp}/eq/${b}/g`, `${fp}/eq/${b}/q`);
      for (let s = 1; s <= 16; s++) list.push(`${fp}/mix/${pad2(s)}/level`, `${fp}/mix/${pad2(s)}/on`);
    }

    // 16 MixBus
    for (let bi = 1; bi <= 16; bi++) {
      const bp = `/bus/${pad2(bi)}`;
      list.push(
        `${bp}/config/name`, `${bp}/config/color`, `${bp}/insert/on`, `${bp}/insert/pos`, `${bp}/insert/sel`,
        `${bp}/eq/on`, `${bp}/dyn/on`, `${bp}/dyn/thr`, `${bp}/dyn/ratio`, `${bp}/dyn/mgain`,
        `${bp}/dyn/attack`, `${bp}/dyn/hold`, `${bp}/dyn/release`, `${bp}/dyn/mix`,
        `${bp}/mix/fader`, `${bp}/mix/on`, `${bp}/mix/pan`, `${bp}/mix/st`, `${bp}/mix/mono`, `${bp}/mix/mlevel`,
        `${bp}/grp/dca`, `${bp}/grp/mute`
      );
      for (let b = 1; b <= 6; b++) list.push(`${bp}/eq/${b}/type`, `${bp}/eq/${b}/f`, `${bp}/eq/${b}/g`, `${bp}/eq/${b}/q`);
      for (let mx = 1; mx <= 6; mx++) list.push(`${bp}/mix/${pad2(mx)}/level`, `${bp}/mix/${pad2(mx)}/on`);
    }

    // 6 Matrix + Main ST / Mono + 8 DCA
    for (let mx = 1; mx <= 6; mx++) {
      const mp = `/mtx/${pad2(mx)}`;
      list.push(`${mp}/config/name`, `${mp}/config/color`, `${mp}/insert/on`, `${mp}/insert/sel`, `${mp}/eq/on`, `${mp}/dyn/on`, `${mp}/mix/fader`, `${mp}/mix/on`);
      for (let b = 1; b <= 6; b++) list.push(`${mp}/eq/${b}/type`, `${mp}/eq/${b}/f`, `${mp}/eq/${b}/g`, `${mp}/eq/${b}/q`);
    }
    ['/main/st', '/main/m'].forEach(mp => {
      list.push(`${mp}/config/name`, `${mp}/config/color`, `${mp}/insert/on`, `${mp}/insert/sel`, `${mp}/eq/on`, `${mp}/dyn/on`, `${mp}/dyn/thr`, `${mp}/dyn/ratio`, `${mp}/mix/fader`, `${mp}/mix/on`, `${mp}/mix/pan`);
      for (let b = 1; b <= 6; b++) list.push(`${mp}/eq/${b}/type`, `${mp}/eq/${b}/f`, `${mp}/eq/${b}/g`, `${mp}/eq/${b}/q`);
    });
    for (let d = 1; d <= 8; d++) {
      list.push(`/dca/${d}/fader`, `/dca/${d}/on`, `/dca/${d}/config/name`, `/dca/${d}/config/color`, `/dca/${d}/config/icon`);
    }

    // 8 FX Slotu × 64 Parametre
    for (let fx = 1; fx <= 8; fx++) {
      list.push(`/fx/${fx}/type`, `/fx/${fx}/source/l`, `/fx/${fx}/source/r`);
      for (let p = 1; p <= 64; p++) list.push(`/fx/${fx}/par/${pad2(p)}`);
    }

    // Fiziksel Çıkışlar + P16
    for (let i = 1; i <= 16; i++) list.push(`/outputs/main/${pad2(i)}/src`, `/outputs/main/${pad2(i)}/pos`, `/outputs/p16/${pad2(i)}/src`, `/outputs/p16/${pad2(i)}/pos`);
    for (let i = 1; i <= 6; i++) list.push(`/outputs/aux/${pad2(i)}/src`, `/outputs/aux/${pad2(i)}/pos`);
    for (let i = 1; i <= 2; i++) list.push(`/outputs/aes/${pad2(i)}/src`, `/outputs/aes/${pad2(i)}/pos`, `/outputs/rec/${pad2(i)}/src`, `/outputs/rec/${pad2(i)}/pos`);

    // 100 Sahne Adı
    for (let s = 0; s < 100; s++) list.push(`/-show/showfile/scene/${pad3(s)}/name`);

    // X32 Fabrika & Kullanıcı Kütüphaneleri (/-libs/ch, /-libs/fx, /-libs/r · 001..100)
    for (let i = 1; i <= 100; i++) {
      const nnn = pad3(i);
      list.push(`/-libs/ch/${nnn}`, `/-libs/fx/${nnn}`, `/-libs/r/${nnn}`);
    }

    return list;
  }

  function ensureLibsStore(bucket) {
    if (!bucket.extra.x32Libs) {
      bucket.extra.x32Libs = { ch: {}, fx: {}, r: {} };
    }
    return bucket.extra.x32Libs;
  }

  core.register({
    id: 'x32',
    name: 'Behringer X32 / M32',
    transportType: 'osc',

    getCapabilities() {
      return {
        channels: '32 Mono + 8 Aux In + 8 FX Return',
        buses: '16 MixBus + 6 Matrix + Main ST/M + 8 HW DCA + 6 MG',
        fxSlots: '8 FX Rack (FX1–4 Send/Ins + FX5–8 Insert Only · 64 Par)',
        geq: '31-Band FX GEQ + 100-Bin RTA (/meters/14)',
        automix: '8-CH Automix X/Y (CH1–8)',
        library: '100 CH + 100 FX + 100 Routing Presets (/-libs/*) + 100 Scenes',
        scenes: '100 Showfile Scenes',
        notes: 'UDP OSC Port 10023 · AES50 A/B Stagebox · Card/Dante · P16 Ultranet'
      };
    },

    getGuidedSteps() {
      return [
        {
          title: '1) Boşta Dinleme & Canlı Metreler / RTA',
          hint: 'X32 bağlıyken bekle. Canlı /meters/0, /meters/1 ve /meters/14 (RTA) akışları doğrulanır.'
        },
        {
          title: '2) Fader Eğrisi Testi (CH01: +10, +5, 0, -5, -10, -20, -30, -60, -∞)',
          hint: 'X32-Edit veya mikser üzerinden CH01 faderını yukarıdaki dB noktalarına tek tek getir ve bırak.'
        },
        {
          title: '3) Aux / Card / AES50 Stagebox Giriş Kaynağı',
          hint: 'X32-Edit içinde giriş kaynağını Local, AES50 A/B ve Card (USB/Dante) arasında değiştir.'
        },
        {
          title: '4) RTA Kaynağı & Preamp / PEQ / Gate / Comp / Sidechain',
          hint: 'PEQ RTA kaynağını değiştir; Gain / +48V / Gate / Comp / Sidechain ayarlarını oynat.'
        },
        {
          title: '5) FX 1–8 / Routing / /-libs/ Kütüphane / Sahne',
          hint: 'FX1–8 tipi, Source L/R, Output Routing, DCA 1–8 ve 1 Sahne yüklemesini test et.'
        }
      ];
    },

    async runFullSweep(ctx) {
      const addrs = ctx.mode === 'quick' ? quickAddresses() : fullAddresses();
      return core.runOscTwoWaveSweep(addrs, ctx);
    },

    async runFxSweep(ctx) {
      return core.runOscFxDnaSweep({ maxSlot: 8, isX32: true }, ctx);
    },

    onPacket(pkt, bucket, fxb, ctx) {
      if (pkt.transport !== 'osc') return false;
      ctx.recordOscFxPacket();
      const key = pkt.address;
      const valDesc = core.fmtOscArgs(pkt.args);
      const rawArgs = core.serializeArgsForJson(pkt.args);

      // /-libs/ch|fx|r/001..100 kütüphane yanıtlarını ayrı tabloda sakla
      const mLib = key.match(/^\/-libs\/(ch|fx|r)\/(\d{3})(?:\/(.*))?$/);
      if (mLib) {
        const libs = ensureLibsStore(bucket);
        const cat = mLib[1];
        const idx = mLib[2];
        const sub = mLib[3] || 'summary';
        if (!libs[cat][idx]) libs[cat][idx] = {};
        libs[cat][idx][sub] = valDesc;
      }

      if (ctx.probeCollector) {
        ctx.probeCollector.set(key, { val: valDesc, rawArgs, handled: pkt.handled, ts: performance.now() });
      }
      if (/^\/ch\/01\/mix\/fader$/.test(key) && Array.isArray(pkt.args) && typeof pkt.args[0] === 'number') {
        const drv = NG.MixerBridge && NG.MixerBridge.getDriver ? NG.MixerBridge.getDriver() : null;
        const conv = drv && (drv.conv || drv);
        const dbEst = conv && typeof conv.floatToFaderDb === 'function' ? conv.floatToFaderDb(pkt.args[0]) : null;
        bucket.faderSamples.push({ ts: ctx.nowIso, strip: 'CH01', rawVal: Number(pkt.args[0].toFixed(6)), dbEst });
        if (bucket.faderSamples.length > 200) bucket.faderSamples.shift();
      }
      ctx.recordEntry(key, valDesc, rawArgs, 'osc', pkt.handled, '');
      ctx.pushRawLog('osc', key, valDesc, pkt.handled);
      return true;
    },

    renderFxPanel(hostEl, ctx) {
      core.renderOscFxPanel(hostEl, {
        mId: 'x32',
        fxb: ctx.fxb,
        maxSlot: 8,
        title: '🎛 X32 / M32 8-SLOT FX DNA KAZIYICI (FX1..FX8 · 0..59 MOTOR)'
      });
    },

    buildExtraReport(bucket, fxb, rep) {
      const txtSections = [];
      const libs = ensureLibsStore(bucket);

      const chKeys = Object.keys(libs.ch).sort();
      const fxLibKeys = Object.keys(libs.fx).sort();
      const rKeys = Object.keys(libs.r).sort();
      if (chKeys.length || fxLibKeys.length || rKeys.length) {
        const sec = [`[X32-LIBS] FABRIKA & KULLANICI KUTUPHANELERI (CH=${chKeys.length} | FX=${fxLibKeys.length} | ROUTING=${rKeys.length})`];
        if (chKeys.length) {
          sec.push('  --- /-libs/ch/ (Kanal Presetleri) ---');
          chKeys.forEach(k => sec.push(`    #${k}: ${JSON.stringify(libs.ch[k])}`));
        }
        if (fxLibKeys.length) {
          sec.push('  --- /-libs/fx/ (Efekt Presetleri) ---');
          fxLibKeys.forEach(k => sec.push(`    #${k}: ${JSON.stringify(libs.fx[k])}`));
        }
        if (rKeys.length) {
          sec.push('  --- /-libs/r/ (Routing Presetleri) ---');
          rKeys.forEach(k => sec.push(`    #${k}: ${JSON.stringify(libs.r[k])}`));
        }
        txtSections.push(sec.join('\n'));
      }

      const fxKeys = [];
      bucket.entries.forEach((info, k) => {
        if (k.startsWith('/fx/')) fxKeys.push([k, info]);
      });
      if (fxKeys.length) {
        const sec = [`[X32-FX] 8-SLOT FX RACK PARAMETRE HARITASI (${fxKeys.length} kayit)`];
        fxKeys.sort((a, b) => a[0].localeCompare(b[0])).forEach(([k, info]) => {
          sec.push(`  ${k} = ${info.lastVal}`);
        });
        txtSections.push(sec.join('\n'));
      }

      if (fxb && fxb.types && fxb.types.size) {
        const sec = [`[X32-FX-DNA] KAZINAN FX MOTORLARI (${fxb.types.size} motor · 0..59)`];
        Array.from(fxb.types.values()).sort((a, b) => a.typeId - b.typeId).forEach(rec => {
          const info = core.classifyFxDesign(rec);
          sec.push(`  Type ${pad2(rec.typeId)} | Par=${pad2(info.cnt)} (Float:${info.fltCnt}, Int:${info.intCnt}) | SrcL=${rec.srcL ?? '-'} SrcR=${rec.srcR ?? '-'} | Panel=${info.layout}`);
        });
        txtSections.push(sec.join('\n'));
      }

      const missingInDriver = rep ? rep.probeRes.filter(p => p.ok && p.handled === false).map(p => p.addr) : [];
      const noReplyFromMixer = rep ? rep.probeRes.filter(p => !p.ok).map(p => p.addr) : [];

      return {
        txtSections,
        fxTxtSections: [],
        jsonExtra: {
          x32Libraries: {
            channelCount: chKeys.length,
            fxCount: fxLibKeys.length,
            routingCount: rKeys.length,
            ch: libs.ch,
            fx: libs.fx,
            r: libs.r
          },
          x32RoundTrip: {
            missingInDriverCount: missingInDriver.length,
            noReplyFromMixerCount: noReplyFromMixer.length
          }
        }
      };
    }
  });
})();
