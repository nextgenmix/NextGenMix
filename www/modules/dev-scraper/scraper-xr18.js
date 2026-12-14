/* =========================================================
   NEXTGEN MIX · modules/dev-scraper/scraper-xr18.js
   [GEÇİCİ GELİŞTİRİCİ EKLENTİSİ — BEHRINGER XR18 / MR18]
   - 2 dalgalı (Burst + Retry) tam OSC adres ağacı kazıyıcı
   - 0..59 FX DNA kazıyıcı (par/01..64 tip, varsayılan, min/max, panel)
   - [MISSING_IN_DRIVER] & [NO_REPLY_FROM_MIXER] round-trip boşluk raporu
   ========================================================= */
(() => {
  'use strict';
  const NG = (window.NG = window.NG || {});
  NG.DevScrapers = NG.DevScrapers || {};
  const core = NG.DevScraperCore;
  if (!core) return;
  const { pad2 } = core;

  function quickAddresses() {
    return [
      '/xinfo', '/status', '/-stat/rta/source', '/-prefs/rta/source', '/-prefs/rta/pos',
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
      '/fx/1/type', '/fx/1/insert', '/fx/1/par/01', '/fxsend/1/mix/fader', '/rtn/1/mix/fader',
      '/-snap/index', '/-snap/01/name', '/routing/aux/01/pos', '/routing/usb/01/pos'
    ];
  }

  function fullAddresses() {
    const list = [
      '/xinfo', '/status',
      '/-stat/rta/source', '/-stat/rta/pos', '/-stat/solo', '/-stat/keysolo', '/-stat/tapesw',
      '/-stat/tape/state', '/-stat/tape/file',
      '/-prefs/rta/source', '/-prefs/rta/pos', '/-prefs/rta/mode',
      '/-prefs/ip/addr', '/-prefs/ip/mask', '/-prefs/ip/gw', '/-prefs/clock/rate',
      '/config/audio/sr', '/config/amixenable/X', '/config/amixenable/Y',
      '/config/osc/on', '/config/osc/type', '/config/osc/level', '/config/osc/f1', '/config/osc/f2', '/config/osc/dest',
      '/config/solo/level', '/config/solo/source', '/config/solo/sourcetrim', '/config/solo/dim',
      '/config/solo/dimatt', '/config/solo/mono', '/config/solo/delay', '/config/solo/delaytime'
    ];
    for (let m = 1; m <= 4; m++) list.push(`/config/mute/${m}`);
    for (let c = 1; c <= 15; c += 2) list.push(`/config/chlink/${c}-${c + 1}`);
    list.push('/config/buslink/1-2', '/config/buslink/3-4', '/config/buslink/5-6');

    // 16 Mono Giriş Kanalı + Headamp
    for (let ch = 1; ch <= 16; ch++) {
      const nn = pad2(ch);
      const p = `/ch/${nn}`;
      list.push(
        `/headamp/${nn}/gain`, `/headamp/${nn}/phantom`,
        `${p}/config/name`, `${p}/config/color`, `${p}/config/icon`, `${p}/config/insrc`,
        `${p}/preamp/trim`, `${p}/preamp/invert`, `${p}/preamp/hpon`, `${p}/preamp/hpf`,
        `${p}/preamp/rtnsw`, `${p}/preamp/rtntrim`,
        `${p}/gate/on`, `${p}/gate/mode`, `${p}/gate/thr`, `${p}/gate/range`,
        `${p}/gate/attack`, `${p}/gate/hold`, `${p}/gate/release`,
        `${p}/gate/filter/on`, `${p}/gate/filter/type`, `${p}/gate/filter/f`, `${p}/gate/keysrc`,
        `${p}/dyn/on`, `${p}/dyn/mode`, `${p}/dyn/det`, `${p}/dyn/env`,
        `${p}/dyn/thr`, `${p}/dyn/ratio`, `${p}/dyn/mgain`, `${p}/dyn/mix`, `${p}/dyn/knee`,
        `${p}/dyn/attack`, `${p}/dyn/hold`, `${p}/dyn/release`,
        `${p}/dyn/filter/on`, `${p}/dyn/filter/type`, `${p}/dyn/filter/f`, `${p}/dyn/keysrc`,
        `${p}/eq/on`, `${p}/insert/on`, `${p}/insert/sel`,
        `${p}/mix/fader`, `${p}/mix/on`, `${p}/mix/pan`, `${p}/mix/lr`,
        `${p}/mix/01/pan`, `${p}/mix/03/pan`, `${p}/mix/05/pan`,
        `${p}/grp/dca`, `${p}/grp/mute`,
        `${p}/automix/group`, `${p}/automix/weight`
      );
      for (let b = 1; b <= 4; b++) {
        list.push(`${p}/eq/${b}/type`, `${p}/eq/${b}/f`, `${p}/eq/${b}/g`, `${p}/eq/${b}/q`);
      }
      for (let s = 1; s <= 10; s++) {
        const sn = pad2(s);
        list.push(`${p}/mix/${sn}/level`, `${p}/mix/${sn}/on`, `${p}/mix/${sn}/tap`);
      }
    }

    // AUX IN Stereo Return (17/18)
    list.push(
      '/rtn/aux/config/name', '/rtn/aux/config/color', '/rtn/aux/config/rtnsrc', '/rtn/aux/config/rtnsw',
      '/rtn/aux/preamp/invert', '/rtn/aux/preamp/rtnsw', '/rtn/aux/preamp/rtntrim',
      '/rtn/aux/eq/on', '/rtn/aux/mix/fader', '/rtn/aux/mix/on', '/rtn/aux/mix/pan', '/rtn/aux/mix/lr',
      '/rtn/aux/mix/01/pan', '/rtn/aux/mix/03/pan', '/rtn/aux/mix/05/pan', '/rtn/aux/grp/mute'
    );
    for (let b = 1; b <= 4; b++) {
      list.push(`/rtn/aux/eq/${b}/type`, `/rtn/aux/eq/${b}/f`, `/rtn/aux/eq/${b}/g`, `/rtn/aux/eq/${b}/q`);
    }
    for (let s = 1; s <= 10; s++) {
      const sn = pad2(s);
      list.push(`/rtn/aux/mix/${sn}/level`, `/rtn/aux/mix/${sn}/on`, `/rtn/aux/mix/${sn}/tap`);
    }

    // FX Return 1..4 & FX Send 1..4
    for (let f = 1; f <= 4; f++) {
      list.push(
        `/rtn/${f}/config/name`, `/rtn/${f}/config/color`, `/rtn/${f}/eq/on`,
        `/rtn/${f}/mix/fader`, `/rtn/${f}/mix/on`, `/rtn/${f}/mix/pan`, `/rtn/${f}/mix/lr`, `/rtn/${f}/grp/mute`,
        `/fxsend/${f}/config/name`, `/fxsend/${f}/config/color`, `/fxsend/${f}/mix/fader`, `/fxsend/${f}/mix/on`, `/fxsend/${f}/grp/mute`
      );
      for (let b = 1; b <= 4; b++) {
        list.push(`/rtn/${f}/eq/${b}/type`, `/rtn/${f}/eq/${b}/f`, `/rtn/${f}/eq/${b}/g`, `/rtn/${f}/eq/${b}/q`);
      }
      for (let bs = 1; bs <= 6; bs++) {
        const bsn = pad2(bs);
        list.push(`/rtn/${f}/mix/${bsn}/level`, `/rtn/${f}/mix/${bsn}/on`, `/rtn/${f}/mix/${bsn}/tap`);
      }
    }

    // Bus 1..6
    for (let bi = 1; bi <= 6; bi++) {
      const bp = `/bus/${bi}`;
      list.push(
        `${bp}/config/name`, `${bp}/config/color`, `${bp}/insert/on`, `${bp}/insert/sel`,
        `${bp}/eq/on`, `${bp}/mix/fader`, `${bp}/mix/on`, `${bp}/mix/pan`, `${bp}/mix/lr`, `${bp}/grp/mute`,
        `${bp}/dyn/on`, `${bp}/dyn/mode`, `${bp}/dyn/det`, `${bp}/dyn/env`,
        `${bp}/dyn/thr`, `${bp}/dyn/ratio`, `${bp}/dyn/mgain`, `${bp}/dyn/mix`, `${bp}/dyn/knee`,
        `${bp}/dyn/attack`, `${bp}/dyn/hold`, `${bp}/dyn/release`,
        `${bp}/dyn/filter/on`, `${bp}/dyn/filter/type`, `${bp}/dyn/filter/f`, `${bp}/dyn/keysrc`
      );
      for (let b = 1; b <= 6; b++) {
        list.push(`${bp}/eq/${b}/type`, `${bp}/eq/${b}/f`, `${bp}/eq/${b}/g`, `${bp}/eq/${b}/q`);
      }
    }

    // Main LR
    list.push(
      '/lr/config/name', '/lr/config/color', '/lr/insert/on', '/lr/insert/sel',
      '/lr/eq/on', '/lr/mix/fader', '/lr/mix/on', '/lr/mix/pan',
      '/lr/dyn/on', '/lr/dyn/mode', '/lr/dyn/det', '/lr/dyn/env',
      '/lr/dyn/thr', '/lr/dyn/ratio', '/lr/dyn/mgain', '/lr/dyn/mix', '/lr/dyn/knee',
      '/lr/dyn/attack', '/lr/dyn/hold', '/lr/dyn/release'
    );
    for (let b = 1; b <= 6; b++) {
      list.push(`/lr/eq/${b}/type`, `/lr/eq/${b}/f`, `/lr/eq/${b}/g`, `/lr/eq/${b}/q`);
    }

    // FX Rack 1..4 × 64 Parametre
    for (let fx = 1; fx <= 4; fx++) {
      list.push(`/fx/${fx}/type`, `/fx/${fx}/insert`);
      for (let p = 1; p <= 64; p++) list.push(`/fx/${fx}/par/${pad2(p)}`);
    }

    // Routing (Main, Aux, P16, USB, Phones)
    for (let i = 1; i <= 2; i++) list.push(`/routing/main/${pad2(i)}/pos`, `/routing/main/${pad2(i)}/src`);
    for (let i = 1; i <= 6; i++) list.push(`/routing/aux/${pad2(i)}/pos`, `/routing/aux/${pad2(i)}/src`);
    for (let i = 1; i <= 16; i++) list.push(`/routing/p16/${pad2(i)}/pos`, `/routing/p16/${pad2(i)}/src`);
    for (let i = 1; i <= 18; i++) list.push(`/routing/usb/${pad2(i)}/pos`, `/routing/usb/${pad2(i)}/src`);
    list.push('/routing/phones/pos', '/routing/phones/src');

    // 64 Snapshot
    list.push('/-snap/index', '/-snap/name');
    for (let s = 1; s <= 64; s++) list.push(`/-snap/${pad2(s)}/name`);

    return list;
  }

  core.register({
    id: 'xr18',
    name: 'Behringer XR18 / MR18',
    transportType: 'osc',

    getCapabilities() {
      return {
        channels: '16 Mono Mic/Line + 1 Stereo AUX IN (17/18)',
        buses: '6 Aux Bus + Main LR (6-Band PEQ + Comp + Insert)',
        fxSlots: '4 FX Rack (Send / Dual A-B Insert · 64 Par)',
        geq: '31-Band FX GEQ + 100-Bin RTA (/meters/4)',
        automix: '16-CH Gain Sharing X/Y (/meters/7)',
        library: '64 Hardware Snapshots (/-snap/01..64)',
        scenes: '64 Snapshots',
        notes: 'UDP OSC Port 10024 · 48/44.1 kHz · 4-Segment Fader Curve'
      };
    },

    getGuidedSteps() {
      return [
        {
          title: '1) Boşta Dinleme & Canlı Metreler / RTA',
          hint: 'XR18 bağlıyken 3 sn bekle. Canlı /meters/1, /meters/4 (RTA), /meters/6 ve /meters/7 (Automix) akışları doğrulanır.'
        },
        {
          title: '2) Fader Eğrisi Testi (CH01: +10, +5, 0, -5, -10, -20, -30, -60, -∞)',
          hint: 'X-Air Edit veya mikser üzerinden CH01 faderını yukarıdaki dB noktalarına tek tek getir ve bırak.'
        },
        {
          title: '3) AUX IN (17/18) USB ↔ Analog + CH01 USB Switch',
          hint: 'X-Air Edit içinde AUX IN ve CH01 giriş kaynağını USB Playback ile Analog Line/Mic arasında değiştir.'
        },
        {
          title: '4) RTA Kaynağı & Preamp / PEQ / Gate / Comp / Sidechain',
          hint: 'PEQ RTA kaynağını değiştir; Gain / +48V / Gate / Comp / 23-Kaynaklı Sidechain ayarlarını oynat.'
        },
        {
          title: '5) FX1–4 / Routing / Automix X-Y / 64 Snapshot',
          hint: 'FX tipi, Insert/Send, Output Routing, Automix X/Y ve Snapshot değiştir.'
        }
      ];
    },

    async runFullSweep(ctx) {
      const addrs = ctx.mode === 'quick' ? quickAddresses() : fullAddresses();
      return core.runOscTwoWaveSweep(addrs, ctx);
    },

    async runFxSweep(ctx) {
      return core.runOscFxDnaSweep({ maxSlot: 4, isX32: false }, ctx);
    },

    onPacket(pkt, bucket, fxb, ctx) {
      if (pkt.transport !== 'osc') return false;
      ctx.recordOscFxPacket();
      const key = pkt.address;
      const valDesc = core.fmtOscArgs(pkt.args);
      const rawArgs = core.serializeArgsForJson(pkt.args);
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
        mId: 'xr18',
        fxb: ctx.fxb,
        maxSlot: 4,
        title: '🎛 XR18 / MR18 FX DNA KAZIYICI (FX1..FX4 · 0..59 MOTOR)'
      });
    },

    buildExtraReport(bucket, fxb, rep) {
      const txtSections = [];
      const fxKeys = [];
      bucket.entries.forEach((info, k) => {
        if (k.startsWith('/fx/')) fxKeys.push([k, info]);
      });
      if (fxKeys.length) {
        const sec = [`[XR18-FX] FX RACK PARAMETRE HARITASI (${fxKeys.length} kayit)`];
        fxKeys.sort((a, b) => a[0].localeCompare(b[0])).forEach(([k, info]) => {
          sec.push(`  ${k} = ${info.lastVal}`);
        });
        txtSections.push(sec.join('\n'));
      }

      if (fxb && fxb.types && fxb.types.size) {
        const sec = [`[XR18-FX-DNA] KAZINAN FX MOTORLARI (${fxb.types.size} motor · 0..59)`];
        Array.from(fxb.types.values()).sort((a, b) => a.typeId - b.typeId).forEach(rec => {
          const info = core.classifyFxDesign(rec);
          sec.push(`  Type ${pad2(rec.typeId)} | Par=${pad2(info.cnt)} (Float:${info.fltCnt}, Int:${info.intCnt}) | Panel=${info.layout} | Ins=${rec.insert ?? '-'}${rec.designNote ? ' | Not: ' + rec.designNote : ''}`);
        });
        txtSections.push(sec.join('\n'));
      }

      const missingInDriver = rep ? rep.probeRes.filter(p => p.ok && p.handled === false).map(p => p.addr) : [];
      const noReplyFromMixer = rep ? rep.probeRes.filter(p => !p.ok).map(p => p.addr) : [];
      if (missingInDriver.length || noReplyFromMixer.length) {
        const sec = [`[XR18-ROUNDTRIP] BOSLUK KONTROLU (MISSING_IN_DRIVER=${missingInDriver.length}, NO_REPLY_FROM_MIXER=${noReplyFromMixer.length})`];
        missingInDriver.slice(0, 80).forEach(a => sec.push(`  [MISSING_IN_DRIVER] ${a}`));
        noReplyFromMixer.slice(0, 80).forEach(a => sec.push(`  [NO_REPLY_FROM_MIXER] ${a}`));
        txtSections.push(sec.join('\n'));
      }

      return {
        txtSections,
        fxTxtSections: [],
        jsonExtra: {
          xr18RoundTrip: {
            missingInDriverCount: missingInDriver.length,
            missingInDriver,
            noReplyFromMixerCount: noReplyFromMixer.length,
            noReplyFromMixer
          }
        }
      };
    }
  });
})();
