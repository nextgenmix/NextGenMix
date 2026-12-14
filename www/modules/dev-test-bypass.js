/* =========================================================
   NEXTGEN MIX · modules/dev-test-bypass.js
   [GEÇİCİ GELİŞTİRİCİ TEST & TAM HARİTA KAZIYICI (PYTHON-SCRAPER SEVİYESİ)]
   - Test Admin Şifresi: 2027 (LİSANS veya ACCESS PIN alanından da geçerli)
   - XR18/MR18, X32/M32 ve Allen & Heath Qu-24 için eksiksiz tam harita kazıma,
     eksik/uyumsuz parametre analizi, Qu-24 51326/51325 tam kütüphane + FX dökümü,
     fader eğrisi kalibrasyonu ve .TXT + .JSON dışa aktarım.
   - Modüler SCRAPER_PROFILES mimarisi ile ileride eklenecek mikserlere hazır.
   - Kararlı sürüme geçerken bu dosya ve index.html satırı APK'dan çıkarılır.
   ========================================================= */
(() => {
  'use strict';
  const NG = (window.NG = window.NG || {});

  const TEST_PIN = '2027';
  const STORAGE_KEY = 'ngmix_dev_admin_2027_v1';
  const pad2 = n => String(n).padStart(2, '0');
  const pad3 = n => String(n).padStart(3, '0');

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
    fxMap: {}, // mixerId -> { types: Map, liveLog: [], quFrames: [], designNotes: [] }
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
        faderSamples: []        // { ts, strip, rawVal, dbEst }
      };
    }
    return state.scrapeMap[mixerId];
  }

  /* =========================================================================
     MODÜLER MİKSER PROFİL & TAM ADRES AĞACI ÜRETİCİLERİ (PYTHON SCRAPER)
     İleride yeni mikser eklendikçe SCRAPER_PROFILES içine profil eklenir.
     ========================================================================= */
  const SCRAPER_PROFILES = {
    xr18: {
      name: 'Behringer XR18 / MR18',
      quickAddresses() {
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
      },
      fullAddresses() {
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

        // AUX IN Stereo Return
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

        // FX Rack 1..4: Tüm 64 Parametre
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
    },

    x32: {
      name: 'Behringer X32 / M32',
      quickAddresses() {
        return [
          '/xinfo', '/status', '/-prefs/rta/source', '/-prefs/rta/pos', '/-stat/rta/source',
          '/config/sync/source', '/config/sync/rate', '/config/card/mode', '/config/mute/1', '/config/chlink/1-2',
          '/ch/01/mix/fader', '/ch/01/mix/on', '/ch/01/config/source', '/ch/01/preamp/trim',
          '/headamp/000/gain', '/headamp/000/phantom', '/ch/01/eq/on', '/ch/01/gate/on', '/ch/01/dyn/on',
          '/auxin/01/mix/fader', '/bus/01/mix/fader', '/mtx/01/mix/fader', '/main/st/mix/fader', '/main/m/mix/fader',
          '/dca/1/fader', '/fx/1/type', '/fx/1/source/l', '/fx/1/source/r', '/fx/1/par/01', '/fx/5/type',
          '/config/routing/IN/1-8', '/config/routing/AES50A/1-8', '/config/routing/CARD/1-8',
          '/outputs/p16/01/src', '/-show/showfile/show/name'
        ];
      },
      fullAddresses() {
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

        // Routing blokları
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

        return list;
      }
    },

    qu24: {
      name: 'Allen & Heath Qu-24',
      quickAddresses: () => [],
      fullAddresses: () => []
    }
  };

  function getProfile(mixerId) {
    return SCRAPER_PROFILES[mixerId] || SCRAPER_PROFILES.xr18;
  }

  function getGuidedSteps(mixerId) {
    if (mixerId === 'qu24') {
      return [
        {
          title: '1) 51326 Tam Çekim + Fabrika FX (7f 1a) + 25.8KB Dump',
          hint: 'Hiçbir tuşa basmadan önce "Otomatik Test" sekmesinden Tam Kazıma çalıştır veya burada 3 sn bekle; 51326 + MIDI + UDP akışı kaydolur.'
        },
        {
          title: '2) Fader Hassasiyeti (CH1 → +10, +5, 0, -5, -10, -20, -30, -∞)',
          hint: 'Qu-Pad veya fiziksel Qu-24 CH1 faderını yukarıdaki dB noktalarına getirip 0.5 sn bırak.'
        },
        {
          title: '3) FX 1–4 Efekt Seçimi & Parametre Kazıma (Çok Önemli!)',
          hint: 'Qu-24 FX ekranından FX1..FX4 motorlarını/presetlerini değiştirip Decay/PreDelay/Route (Mix->Ret vs Insert) oynat; her 9B f7 & 7f 07 paketi tek tek yakalanır.'
        },
        {
          title: '4) Giriş Kaynağı + Preamp / PEQ / Gate / Comp / Ducker',
          hint: 'CH1/ST1 Local ↔ dSNAKE ↔ USB kaynağını, Gain, +48V, HPF, PEQ, Gate, 4-Tip Comp ve Ducker ayarlarını değiştir.'
        },
        {
          title: '5) Mix 1–10 / GRP / MTX / 28-GEQ / AMM / dSNAKE Patch / Scene',
          hint: 'Mix send, Out 28-GEQ, AMM Priority, I/O dSNAKE patch ve 1 Scene recall tetikle.'
        }
      ];
    }
    const appName = mixerId === 'x32' ? 'X32-Edit / Mikser' : 'X-Air Edit / Mikser';
    return [
      {
        title: '1) Boşta Dinleme & Canlı Metreler / RTA',
        hint: `Mikser bağlıyken bekle. Canlı /meters akışları (${mixerId === 'x32' ? '/meters/0, /meters/1, /meters/14' : '/meters/1, /meters/4, /meters/6, /meters/7'}) izlenir.`
      },
      {
        title: '2) Fader Eğrisi Testi (CH01: +10, +5, 0, -5, -10, -20, -30, -60, -∞)',
        hint: `${appName} üzerinden CH01 faderını yukarıdaki dB noktalarına tek tek getir ve bırak.`
      },
      {
        title: `3) ${mixerId === 'x32' ? 'Aux / Card / Stagebox Giriş Kaynağı' : 'AUX IN (17/18) USB ↔ Analog + CH01 USB'}`,
        hint: `${appName} içinde giriş kaynağını USB Playback ile Analog Line/Mic arasında değiştir.`
      },
      {
        title: '4) RTA Kaynağı & Preamp / PEQ / Gate / Comp / Sidechain',
        hint: `${appName} içinde PEQ RTA kaynağını değiştir; Gain / +48V / Gate / Comp / Sidechain ayarlarını oynat.`
      },
      {
        title: '5) FX Slotları / Routing / Snapshot & Eksik Özellik Taraması',
        hint: `${appName} üzerinden FX tipi, Insert/Send, Output Routing, Automix ve Snapshot değiştir.`
      }
    ];
  }

  function getFxBucket(mixerId) {
    if (!state.fxMap[mixerId]) {
      state.fxMap[mixerId] = {
        mixerId,
        capturedAt: new Date().toISOString(),
        activeTypes: {}, // slot1..8 -> typeId
        slotMeta: {},    // slot1..8 -> { type, insert, srcL, srcR }
        types: new Map(), // typeId -> { typeId, insert, srcL, srcR, pars: {}, designNote: '', updatedAt: '' }
        liveLog: [],
        quFrames: [],
        designNotes: []
      };
    }
    return state.fxMap[mixerId];
  }

  /* ---------------- Canlı Paket Dinleyici (_rxTap) ---------------- */
  let probeCollector = null;
  let fxSweepCollector = null;

  function recordFxPacket(pkt, mId, nowIso) {
    const fxb = getFxBucket(mId);
    if (pkt.transport === 'osc') {
      const addr = pkt.address || '';
      const isFxAddr = /^\/fx\/|^\/rtn\/[1-4]\/|^\/fxsend\/|^\/(ch|bus|lr|main)\/.*\/insert\//.test(addr);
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
    } else if ((pkt.transport === 'qu-native' || pkt.transport === 'qu-midi') && (state.fxListening || state.fxScanning)) {
      // 0xFE Active Sensing (1 byte) ve boş 7f 06 20 65 nabızlarını filtrele -> FX/dSNAKE/SigGen çerçeveleri taşmasın!
      if (pkt.raw && pkt.raw.length === 1 && pkt.raw[0] === 0xFE) return;
      const evTxt = (pkt.events && pkt.events.join(' | ')) || '';
      const rawHex = hexStr(pkt.raw, 64);
      if (rawHex === '7f 06 20 65' && !evTxt) return;
      const isQuFx = /fx|7f 06|7f 07|7f 1a|7f 1b|7f 18|f7|reverb|delay|chorus|flang|phaser|adt|dsnake/i.test(evTxt + ' ' + rawHex);
      if (isQuFx || pkt.transport === 'qu-midi') {
        fxb.quFrames.push(`[${nowIso}] (${pkt.transport}) ${evTxt || 'raw'} :: ${rawHex}`);
        if (fxb.quFrames.length > 250) fxb.quFrames.shift();
        fxb.liveLog.push(`[${nowIso}] (${pkt.transport}) ${evTxt || rawHex}`);
        if (fxb.liveLog.length > 400) fxb.liveLog.shift();
      }
    }
  }

  function recordEntry(bucket, key, valDesc, rawArgs, transport, handled, hexPreview) {
    if (!key) return;
    const prev = bucket.entries.get(key) || {
      count: 0,
      lastVal: '',
      lastRawArgs: null,
      handled: handled,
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

  function onBridgeRxPacket(pkt) {
    if (!pkt) return;
    const mId = activeMixerId();
    const bucket = getScrapeBucket(mId);
    const nowIso = new Date().toISOString().slice(11, 23);
    recordFxPacket(pkt, mId, nowIso);

    // 0. OSC metre akışı (/meters/1, /meters/4, /meters/0 vb.) — rawLog'u boğmadan say
    if (pkt.transport === 'osc-meter') {
      const ms = bucket.meterStats.get(pkt.address) || { count: 0, lastBytes: 0, lastTs: nowIso };
      ms.count += 1;
      ms.lastBytes = pkt.bytes || 0;
      ms.lastTs = nowIso;
      bucket.meterStats.set(pkt.address, ms);
      return;
    }

    if (pkt.transport === 'osc') {
      const key = pkt.address;
      const valDesc = fmtOscArgs(pkt.args);
      const rawArgs = serializeArgsForJson(pkt.args);
      if (probeCollector) {
        probeCollector.set(pkt.address, { val: valDesc, rawArgs, handled: pkt.handled, ts: performance.now() });
      }
      if (/^\/ch\/01\/mix\/fader$/.test(pkt.address) && Array.isArray(pkt.args) && typeof pkt.args[0] === 'number') {
        const drv = NG.MixerBridge && NG.MixerBridge.getDriver ? NG.MixerBridge.getDriver() : null;
        const conv = drv && (drv.conv || drv);
        const dbEst = conv && typeof conv.floatToFaderDb === 'function' ? conv.floatToFaderDb(pkt.args[0]) : null;
        bucket.faderSamples.push({ ts: nowIso, strip: 'CH01', rawVal: Number(pkt.args[0].toFixed(6)), dbEst });
        if (bucket.faderSamples.length > 200) bucket.faderSamples.shift();
      }
      recordEntry(bucket, key, valDesc, rawArgs, 'osc', pkt.handled, '');
      if (state.modalOpen && !state.freezeUi) {
        state.rawLog.unshift({ ts: nowIso, tr: 'osc', key, val: valDesc, handled: pkt.handled });
        if (state.rawLog.length > 100) state.rawLog.pop();
        scheduleModalRefresh();
      }
      return;
    }

    if (pkt.transport === 'qu-udp') {
      const addr = `QU_UDP:0x${Number(pkt.cmd || 0).toString(16).padStart(2, '0')}`;
      const ms = bucket.meterStats.get(addr) || { count: 0, lastBytes: 0, lastTs: nowIso };
      ms.count += 1;
      ms.lastBytes = pkt.raw ? pkt.raw.length : 0;
      ms.lastTs = nowIso;
      bucket.meterStats.set(addr, ms);
      recordEntry(bucket, addr, `${ms.lastBytes}B (${hexStr(pkt.raw, 16)})`, null, 'qu-udp', true, hexStr(pkt.raw, 24));
      return;
    }

    // Qu-24 Native 51326 veya MIDI 51325: her tekil çerçeveyi kayıpsız işle!
    if (pkt.transport === 'qu-native' || pkt.transport === 'qu-midi') {
      const frames = Array.isArray(pkt.frames) && pkt.frames.length ? pkt.frames : null;
      if (frames) {
        for (let i = 0; i < frames.length; i++) {
          const fr = frames[i];
          const valDesc = `${fr.summary || ''} | hex=[${fr.hex || ''}]`.trim();
          recordEntry(bucket, fr.key, valDesc, fr, pkt.transport, fr.handled, fr.hex);
          if (fr.opKey) recordOpStat(bucket, fr.opKey, fr.handled, fr.hex, fr.summary);
          else if (fr.kind === '7f' || fr.kind === 'midi-nrpn' || fr.kind === 'midi-sysex') {
            recordOpStat(bucket, fr.key.split(':').slice(0, 2).join(':'), fr.handled, fr.hex, fr.summary);
          }
          // Qu-24 F7 CH1 fader örneği yakala
          if (fr.kind === 'f7' && fr.b1 === 0x03 && fr.b2 === 0x04 && fr.b3 === 0x07 && fr.ch === 0x00) {
            const dbEst = +((fr.u16 - 0x8000) / 256).toFixed(2);
            bucket.faderSamples.push({ ts: nowIso, strip: 'CH01(51326)', rawVal: fr.u16, dbEst: fr.u16 <= 0x0100 ? -100 : dbEst });
            if (bucket.faderSamples.length > 200) bucket.faderSamples.shift();
          }
          if (state.modalOpen && !state.freezeUi) {
            state.rawLog.unshift({ ts: nowIso, tr: pkt.transport, key: fr.key, val: valDesc, handled: fr.handled });
            if (state.rawLog.length > 100) state.rawLog.pop();
          }
        }
      } else {
        const key = `${pkt.transport === 'qu-native' ? 'QU_51326' : 'QU_MIDI'}:${(pkt.events && pkt.events[0]) || 'raw'}`;
        const valDesc = (pkt.events && pkt.events.join(' | ')) || hexStr(pkt.raw, 48);
        recordEntry(bucket, key, valDesc, pkt.events || valDesc, pkt.transport, pkt.handled, hexStr(pkt.raw, 48));
        if (state.modalOpen && !state.freezeUi) {
          state.rawLog.unshift({ ts: nowIso, tr: pkt.transport, key, val: valDesc, handled: pkt.handled });
          if (state.rawLog.length > 100) state.rawLog.pop();
        }
      }
      if (state.modalOpen && !state.freezeUi) scheduleModalRefresh();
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
    const needTap = !!(state.unlocked || state.modalOpen || state.scraping || state.probing || state.fxListening || state.fxScanning);
    br._rxTap = needTap ? onBridgeRxPacket : null;
  }

  /* ---------------- Kapsamlı Tam Harita Kazıma Motoru ---------------- */
  async function runSweep(mode = 'full') {
    const br = NG.MixerBridge;
    const mId = activeMixerId();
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
    const probeRes = [];
    probeCollector = new Map();

    if (connected && drv && drv.transport !== 'tcp') {
      if (typeof drv.meterSubscribeCmds === 'function') {
        const subs = drv.meterSubscribeCmds();
        subs.forEach(s => br._sendRaw(s.address, s.args || []));
      }

      const prof = getProfile(mId);
      const addrs = mode === 'quick' ? prof.quickAddresses() : prof.fullAddresses();
      state.probeTotal = addrs.length;

      // 1. Dalga: Hız kontrollü seri tarama (10 paket / 20ms)
      const BURST = 10;
      const DELAY_MS = 20;
      for (let i = 0; i < addrs.length; i++) {
        if (state.cancelRequested) break;
        const addr = addrs[i];
        br._sendRaw(addr, []);
        state.probeDone = i + 1;
        if (i % BURST === BURST - 1 || i === addrs.length - 1) {
          state.probePhase = `1. Dalga (${i + 1}/${addrs.length}): ${addr}`;
          updateProgressOnly();
          await new Promise(r => setTimeout(r, DELAY_MS));
        }
      }

      if (!state.cancelRequested) {
        state.probePhase = 'Yanıtlar toplanıyor (450 ms)...';
        updateProgressOnly();
        await new Promise(r => setTimeout(r, 450));
      }

      // 2. Dalga: Yanıtsız kalan adresler için otomatik Retry (Wi-Fi paket kaybı koruması)
      if (!state.cancelRequested) {
        const missed = addrs.filter(a => !probeCollector.has(a));
        if (missed.length > 0 && missed.length <= 1200) {
          state.probePhase = `2. Dalga Yeniden Deneme (${missed.length} yanıtsız adres)...`;
          updateProgressOnly();
          for (let i = 0; i < missed.length; i++) {
            if (state.cancelRequested) break;
            br._sendRaw(missed[i], []);
            if (i % 8 === 7 || i === missed.length - 1) {
              state.probePhase = `2. Dalga Retry (${i + 1}/${missed.length}): ${missed[i]}`;
              updateProgressOnly();
              await new Promise(r => setTimeout(r, 24));
            }
          }
          await new Promise(r => setTimeout(r, 500));
        }
      }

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
      state.probeTotal = 100;
      state.probeDone = 15;
      state.probePhase = 'Qu-24 51326 Tam Dump (0x06), FX Lib (0x1a), Kanal Lib (0x1b/18) & 100 Sahne (0x16) çekiliyor...';
      updateProgressOnly();
      if (br.requestFullSync) await br.requestFullSync();
      state.probeDone = 70;
      state.probePhase = 'Büyük blok yanıtları bekleniyor (1.8 sn)...';
      updateProgressOnly();
      await new Promise(r => setTimeout(r, 1800));
      state.probeDone = 100;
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

    const bucket = getScrapeBucket(mId);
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

  /* ---------------- Kapsamlı Fark & Boşluk (Gap) Analizi ---------------- */
  function buildGapAnalysis(mId) {
    const bucket = getScrapeBucket(mId);
    const rep = state.probeReport;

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

    const qu24Data = mId === 'qu24' ? extractQu24DumpSummary() : null;

    return {
      missingInDriver,
      missedByMixer,
      missedGroups,
      opMatrix,
      qu24Data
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
      hwFactoryLibCount: Array.isArray(q.hwFactoryLib) ? q.hwFactoryLib.length : 0,
      hwFactoryLib: Array.isArray(q.hwFactoryLib) ? q.hwFactoryLib : [],
      hwUserPresetsCount: Array.isArray(q.hwUserPresets) ? q.hwUserPresets.length : 0,
      hwUserPresets: Array.isArray(q.hwUserPresets) ? q.hwUserPresets : [],
      scenesCount: scenes.length,
      scenes,
      rawDumpsMeta: {
        dump06: raw.dump06 ? { ts: raw.dump06.ts, len: raw.dump06.len, hasB64: !!raw.dump06.b64 } : null,
        fxLib1A: raw.fxLib1A || null,
        factLib1B: raw.factLib1B || null,
        userLib18: raw.userLib18 || null,
        scenes16: raw.scenes16 || null,
        dump07: raw.dump07_06 || raw.dump07_05 || null
      },
      rawDump06Base64: raw.dump06 ? raw.dump06.b64 : ''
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
    const bucket = getScrapeBucket(mId);
    const rep = state.probeReport;
    const gap = buildGapAnalysis(mId);
    const lines = [];

    lines.push('==================================================================');
    lines.push(`NEXTGEN MIX FULL MAP & SCRAPER REPORT (${mId.toUpperCase()})`);
    lines.push(`Tarih: ${new Date().toISOString()}`);
    lines.push(`Durum: ${br ? `${br.health} (${br.healthMsg || '-'})` : 'NO BRIDGE'} | Mod: ${br ? br.mode : '-'} | IP: ${br ? br.host + ':' + br.port : '-'}`);
    if (br && br.mixerInfo) {
      lines.push(`Donanim: ${br.mixerInfo.model || '-'} | FW: ${br.mixerInfo.firmware || '-'} | Ad: ${br.mixerInfo.name || '-'}`);
    }
    if (rep) {
      lines.push(`Son Tarama (${rep.modeUsed.toUpperCase()}): OK=${rep.okCount} | Driver Eslesen=${rep.mappedOkCount} | Driver Eksik=${rep.missingInDriverProbes.length} | Yanitsiz=${rep.missCount}`);
      lines.push(`Metre Canli: ${rep.metersLive} | RTA Aktif Bin: ${rep.rtaActiveBins}/${rep.rtaBinsTotal} (Max ${rep.rtaMaxDb} dB) | AMIX: ${rep.amixLive}`);
    }
    lines.push('==================================================================');

    // 1. BİZDE OLMAYAN / EKSİK (UNHANDLED)
    lines.push('');
    lines.push(`[1] DRIVER TARAFINDAN ISLENMEYEN / EKSIK ADRESLER & CERCEVELER (${gap.missingInDriver.length})`);
    if (gap.missingInDriver.length) {
      gap.missingInDriver.forEach(u => {
        lines.push(`  [MISSING] (${u.transport} x${u.count}) ${u.key} => ${u.sampleVal}`);
      });
    } else {
      lines.push('  (Yok — yakalanan tüm gelen veriler driver tarafından işlendi)');
    }

    // 2. OP-CODE ÖZET MATRİSİ (Özellikle Qu-24 F7/7F/NRPN)
    if (gap.opMatrix.length) {
      lines.push('');
      lines.push(`[2] PROTOKOL KOMUT / OPCODE KAPSAMA MATRISI (${gap.opMatrix.length} benzersiz kod)`);
      gap.opMatrix.forEach(op => {
        const tag = op.unhandled > 0 && op.handled === 0 ? '[EKSIK]' : (op.unhandled > 0 ? '[KISMI]' : '[TAMAM]');
        lines.push(`  ${tag} ${op.opKey} (toplam=${op.total}, islenen=${op.handled}, eksik=${op.unhandled}) | ornek: ${op.sampleSummary || op.sampleHex}`);
      });
    }

    // 3. QU-24 TAM KÜTÜPHANE, FX & SAHNE DÖKÜMÜ
    if (gap.qu24Data) {
      const q = gap.qu24Data;
      lines.push('');
      lines.push(`[3] QU-24 DONANIM KUTUPHANELERI, FX & SAHNELER (Aktif Sahne: "${q.activeSceneName}")`);
      lines.push(`  • Dump Durumu: 0x06=${q.rawDumpsMeta.dump06 ? q.rawDumpsMeta.dump06.len + 'B' : 'YOK'} | 0x1A(FX)=${q.hwFxLibCount} | 0x1B(FactCH)=${q.hwFactoryLibCount} | 0x18(UserCH)=${q.hwUserPresetsCount} | 0x16(Scenes)=${q.scenesCount}`);
      if (q.hwFxSlots.length) {
        lines.push('  --- Aktif 4 FX Slotu (74B Ham Blok) ---');
        q.hwFxSlots.forEach(s => {
          lines.push(`    FX${s.slot}: "${s.name}" (engine=${s.engine}, sub=${s.subtype}) | rawHex=${s.rawHex}`);
        });
      }
      if (q.hwFxLib.length) {
        lines.push(`  --- Qu-24 Fabrika FX Kutuphanesi (${q.hwFxLib.length} adet) ---`);
        q.hwFxLib.forEach(fx => {
          lines.push(`    #${pad2(fx.idx)} [eng:${fx.eng}] ${fx.name}`);
        });
      }
      if (q.hwFactoryLib.length) {
        lines.push(`  --- Qu-24 Fabrika Kanal Kutuphanesi (${q.hwFactoryLib.length} adet) ---`);
        q.hwFactoryLib.forEach(it => lines.push(`    #${pad2(it.idx)} [cat:${it.cat}] ${it.name}`));
      }
      if (q.hwUserPresets.length) {
        lines.push(`  --- Qu-24 User Kanal Kutuphanesi (${q.hwUserPresets.length} adet) ---`);
        q.hwUserPresets.forEach(it => lines.push(`    #${pad2(it.idx)} [cat:${it.cat}] ${it.name}`));
      }
      if (q.scenes.length) {
        lines.push(`  --- Qu-24 Sahneler (${q.scenes.length} adet) ---`);
        q.scenes.forEach(sc => lines.push(`    Scene ${pad3(sc.slot)}: ${sc.name}`));
      }
    }

    // 4. XR18 / X32 FX PARAMETRE DÖKÜMÜ (/fx/*/type, source, par/01..64)
    if (mId === 'xr18' || mId === 'x32') {
      const fxKeys = [];
      bucket.entries.forEach((info, k) => {
        if (k.startsWith('/fx/')) fxKeys.push([k, info]);
      });
      if (fxKeys.length) {
        lines.push('');
        lines.push(`[4] ${mId.toUpperCase()} FX RACK PARAMETRE HARITASI (${fxKeys.length} kayit)`);
        fxKeys.sort((a, b) => a[0].localeCompare(b[0])).forEach(([k, info]) => {
          lines.push(`  ${k} = ${info.lastVal}`);
        });
      }
    }

    // 5. METRE & RTA AKIŞ İSTATİSTİĞİ
    if (bucket.meterStats.size) {
      lines.push('');
      lines.push(`[5] CANLI METRE / RTA / AMM PAKET AKISI (${bucket.meterStats.size} akis)`);
      bucket.meterStats.forEach((st, addr) => {
        lines.push(`  ${addr}: ${st.count} paket · son=${st.lastBytes}B @ ${st.lastTs}`);
      });
    }

    // 6. FADER KALİBRASYON ÖLÇÜMLERİ
    if (bucket.faderSamples.length) {
      lines.push('');
      lines.push(`[6] FADER EGRISI / HASSASIYET ORNEKLERI (${bucket.faderSamples.length})`);
      bucket.faderSamples.forEach(s => lines.push(`  [${s.ts}] ${s.strip} raw=${s.rawVal} (est=${s.dbEst} dB)`));
    }

    // 7. YANITSIZ PROBE GRUPLARI (MİKSERDE OLMAYAN / YANLIŞ ADRES)
    if (gap.missedByMixer.length) {
      lines.push('');
      lines.push(`[7] MIKSERDEN YANIT ALINAMAYAN ADRES GRUPLARI (Toplam ${gap.missedByMixer.length})`);
      Object.keys(gap.missedGroups).sort().forEach(grp => {
        lines.push(`  ${grp}/* -> ${gap.missedGroups[grp]} yanitsiz`);
      });
    }

    // 8. ADIM ADIM KAZIMA KAYITLARI
    if (bucket.stepLogs.length) {
      lines.push('');
      lines.push(`[8] ADIM ADIM KAZIMA KAYITLARI (${bucket.stepLogs.length} adim)`);
      bucket.stepLogs.forEach(st => {
        lines.push(`## ${st.stepTitle} (paket=${st.deltaCount})`);
        st.lines.forEach(l => lines.push('  ' + l));
      });
    }

    // 9. YAKALANAN TÜM BENZERSİZ ADRESLER / ÇERÇEVELER
    lines.push('');
    lines.push(`[9] TUM YAKALANAN BENZERSIZ ADRESLER & CERCEVELER (${bucket.entries.size})`);
    Array.from(bucket.entries.entries()).sort((a, b) => a[0].localeCompare(b[0])).forEach(([k, info]) => {
      lines.push(`${k} (${info.transport} x${info.count}${info.handled === false ? ', UNHANDLED' : ''}) = ${info.lastVal}`);
    });

    return lines.join('\n');
  }

  function buildFullMapJson() {
    const mId = activeMixerId();
    const br = NG.MixerBridge;
    const bucket = getScrapeBucket(mId);
    const rep = state.probeReport;
    const gap = buildGapAnalysis(mId);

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
      schema: 'nextgen_mix_full_map_v2',
      exportedAt: new Date().toISOString(),
      mixer: {
        id: mId,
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
      qu24HardwareDump: gap.qu24Data,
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

  /* ---------------- FX'e Özel Otomatik Tarama & Tasarım Haritası ---------------- */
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

  async function runAutoFxSweep() {
    const br = NG.MixerBridge;
    const mId = activeMixerId();
    const fxb = getFxBucket(mId);
    const connectedLive = !!(br && br.connected && br.mode !== 'demo');
    if (!connectedLive) {
      NG.showToast && NG.showToast('⚠ FX kazıma için gerçek miksere bağlanın');
      return;
    }

    state.fxScanning = true;
    state.fxStopReq = false;
    syncRxTapState();
    syncLauncherBtn();

    if (mId === 'qu24') {
      state.fxProgress = 'Qu-24 Native 51326: 7f 06 (Miks/FX), 7f 1A (Fabrika FX), 7f 1B (Fabrika CH) & 7f 18 (User CH) sorgulanıyor...';
      renderModalBodyOnly();
      if (br._tcp && br._tcp.isAuxConnected && br._tcp.isAuxConnected()) {
        // 1. 7f 06 25.8KB tam miks + 4×74B aktif FX bloğu
        br._tcp.sendAux(new Uint8Array([0x7f, 0x04, 0x02, 0x00, 0x02, 0x00]));
        await new Promise(r => setTimeout(r, 650));
        // 2. 7f 1A (Fabrika FX Kütüphanesi), 7f 1B (Fabrika CH), 7f 18 (Kullanıcı CH)
        const drv = br.getDriver ? br.getDriver() : null;
        const reqs = (drv && typeof drv.buildNativeLibraryRequests === 'function')
          ? drv.buildNativeLibraryRequests()
          : [
              new Uint8Array([0x7f, 0x04, 0x04, 0x00, 0x1a, 0x64, 0x00, 0x00]),
              new Uint8Array([0x7f, 0x04, 0x04, 0x00, 0x1b, 0x64, 0x00, 0x00]),
              new Uint8Array([0x7f, 0x04, 0x04, 0x00, 0x19, 0x64, 0x00, 0x00])
            ];
        for (let i = 0; i < reqs.length; i++) {
          br._tcp.sendAux(reqs[i]);
          await new Promise(r => setTimeout(r, 380));
        }
        await new Promise(r => setTimeout(r, 500));
      } else if (br.requestFullSync) {
        br.requestFullSync();
        await new Promise(r => setTimeout(r, 900));
      }
      state.fxScanning = false;
      state.fxListening = true;
      const qu = NG.S && NG.S.qu24;
      const fxCnt = (qu && Array.isArray(qu.hwFxLib)) ? qu.hwFxLib.length : 0;
      const chCnt = (qu && Array.isArray(qu.hwFactoryLib)) ? qu.hwFactoryLib.length : 0;
      state.fxProgress = `Qu-24 FX kütüphanesi: ${fxCnt} FX / ${chCnt} CH · Canlı FX dinleme açık (Qu-Pad / mikserden FX oynatabilirsiniz)`;
      syncRxTapState();
      syncLauncherBtn();
      renderModalBodyOnly();
      return;
    }

    // XR18 / X32: Seçili slotta 0..59 arası tüm FX motorlarını sırayla yükle ve par/01..64 oku
    const maxSlot = mId === 'x32' ? 8 : 4;
    const slot = Math.max(1, Math.min(maxSlot, state.fxSlot | 0));
    const maxType = 59;

    // 1) Önce tüm slotların mevcut durumunu oku
    state.fxProgress = `Tüm FX slotları (1..${maxSlot}) mevcut durum okunuyor...`;
    renderModalBodyOnly();
    for (let s = 1; s <= maxSlot; s++) {
      br._sendRaw(`/fx/${s}/type`, []);
      if (mId === 'x32') {
        br._sendRaw(`/fx/${s}/source/l`, []);
        br._sendRaw(`/fx/${s}/source/r`, []);
      } else {
        br._sendRaw(`/fx/${s}/insert`, []);
      }
      await new Promise(r => setTimeout(r, 25));
    }
    await new Promise(r => setTimeout(r, 260));
    const origType = fxb.slotMeta[slot] && fxb.slotMeta[slot].type != null ? fxb.slotMeta[slot].type : 0;
    const origIns = fxb.slotMeta[slot] && fxb.slotMeta[slot].insert != null ? fxb.slotMeta[slot].insert : null;

    // 2) 0..59 arası her FX motorunu tara
    for (let tid = 0; tid <= maxType; tid++) {
      if (state.fxStopReq) break;
      state.fxProgress = `FX${slot} taranıyor: Type ${tid}/${maxType} (par/01..64)...`;
      renderModalBodyOnly();

      fxSweepCollector = new Map();
      br._sendRaw(`/fx/${slot}/type`, [{ type: 'i', value: tid }]);
      await new Promise(r => setTimeout(r, 85));

      br._sendRaw(`/fx/${slot}/type`, []);
      if (mId === 'x32') {
        br._sendRaw(`/fx/${slot}/source/l`, []);
        br._sendRaw(`/fx/${slot}/source/r`, []);
      } else {
        br._sendRaw(`/fx/${slot}/insert`, []);
      }
      for (let p = 1; p <= 64; p++) {
        const pp = String(p).padStart(2, '0');
        br._sendRaw(`/fx/${slot}/par/${pp}`, []);
        if (p % 16 === 0) await new Promise(r => setTimeout(r, 18));
      }
      await new Promise(r => setTimeout(r, 175));

      const tHit = fxSweepCollector.get(`/fx/${slot}/type`);
      const realTid = tHit && typeof tHit.val === 'number' ? (tHit.val | 0) : tid;
      if (realTid === tid) {
        const rec = fxb.types.get(tid) || { typeId: tid, insert: null, srcL: null, srcR: null, pars: {}, designNote: '', updatedAt: new Date().toISOString().slice(11, 23) };
        const insHit = fxSweepCollector.get(`/fx/${slot}/insert`);
        if (insHit && typeof insHit.val === 'number') rec.insert = insHit.val | 0;
        const slHit = fxSweepCollector.get(`/fx/${slot}/source/l`);
        const srHit = fxSweepCollector.get(`/fx/${slot}/source/r`);
        if (slHit && typeof slHit.val === 'number') rec.srcL = slHit.val | 0;
        if (srHit && typeof srHit.val === 'number') rec.srcR = srHit.val | 0;
        for (let p = 1; p <= 64; p++) {
          const pp = String(p).padStart(2, '0');
          const pHit = fxSweepCollector.get(`/fx/${slot}/par/${pp}`);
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
      fxSweepCollector = null;
    }

    // 3) Slotu eski haline geri yükle
    br._sendRaw(`/fx/${slot}/type`, [{ type: 'i', value: origType }]);
    if (origIns !== null && mId !== 'x32') {
      await new Promise(r => setTimeout(r, 40));
      br._sendRaw(`/fx/${slot}/insert`, [{ type: 'i', value: origIns }]);
    }

    state.fxScanning = false;
    state.fxStopReq = false;
    state.fxProgress = `✓ Tamamlandı: ${fxb.types.size} benzersiz FX motoru kazındı (FX${slot} eski haline döndü)`;
    syncRxTapState();
    syncLauncherBtn();
    renderModalBodyOnly();
  }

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
    const qu = (NG.S && NG.S.qu24) || null;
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
      quHwFxBlocks: (mId === 'qu24' && qu && Array.isArray(qu.hwFxBlocks)) ? qu.hwFxBlocks : [],
      quHwFxLib: (mId === 'qu24' && qu && Array.isArray(qu.hwFxLib)) ? qu.hwFxLib : [],
      quHwFactoryLib: (mId === 'qu24' && qu && Array.isArray(qu.hwFactoryLib)) ? qu.hwFactoryLib : [],
      quHwUserPresets: (mId === 'qu24' && qu && Array.isArray(qu.hwUserPresets)) ? qu.hwUserPresets : [],
      quFrames: fxb.quFrames,
      liveLog: fxb.liveLog
    };
  }

  function buildFxMapText() {
    const obj = buildFxMapObject();
    const lines = [];
    lines.push('==================================================================');
    lines.push(`NEXTGEN MIX · FX FULL MAP & RACK DESIGN REPORT (${obj.mixerId.toUpperCase()})`);
    lines.push(`Tarih: ${obj.capturedAt}`);
    if (obj.modelInfo) {
      lines.push(`Donanim: ${obj.modelInfo.model || '-'} | FW: ${obj.modelInfo.firmware || '-'} | IP: ${obj.modelInfo.ip || '-'}`);
    }
    lines.push(`Yakalanan FX Motoru: ${obj.fxTypesCount} | Canli FX Olayi: ${obj.liveLog.length} | Qu-24 Cerceve: ${obj.quFrames.length}`);
    if (obj.mixerId === 'qu24') {
      lines.push(`Qu-24 Donanim Kutuphanesi: FX(0x1A)=${obj.quHwFxLib.length} | Fabrika CH(0x1B)=${obj.quHwFactoryLib.length} | User CH(0x18)=${obj.quHwUserPresets.length}`);
    }
    lines.push('==================================================================');

    if (obj.quHwFxBlocks.length) {
      lines.push('');
      lines.push(`[QU-FX] AKTIF 4 FX SLOTU (74B HAM BLOK)`);
      obj.quHwFxBlocks.forEach(b => {
        lines.push(`  FX${b.slot}: "${b.name}" (eng=${b.engine}, sub=${b.sub}, mode=${b.mode}, dest=0x${Number(b.dest || 0).toString(16)}) | hex=${b.rawHex}`);
      });
    }
    if (obj.quHwFxLib.length) {
      lines.push('');
      lines.push(`[QU-0x1A] QU-24 FABRIKA FX KUTUPHANESI (${obj.quHwFxLib.length} PRESET)`);
      obj.quHwFxLib.forEach(x => lines.push(`  #${String(x.idx).padStart(3, '0')} (eng=${x.eng}) ${x.name}`));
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

    lines.push('');
    lines.push(`[3] FX RACK TASARIM HARITASI & PARAMETRE PROFILI (${obj.fxTypesCount} MOTOR)`);
    obj.fxTypes.forEach(t => {
      lines.push(`  Type ${String(t.typeId).padStart(2, '0')} | Par=${String(t.activeParamCount).padStart(2, '0')} (Knob:${t.floatKnobCount}, Sw:${t.intSwitchCount}) | Panel=${t.suggestedPanelLayout} | Ins=${t.insert ?? '-'}${t.designNote ? ' | Not: ' + t.designNote : ''}`);
    });

    lines.push('');
    lines.push('[4] DETAYLI FX PARAMETRE TABLOSU (par/01..64 · Tip · Varsayilan · Min..Max)');
    obj.fxTypes.forEach(t => {
      lines.push(`  --- FX TYPE ${String(t.typeId).padStart(2, '0')} (${t.activeParamCount} aktif parametre, Panel: ${t.suggestedPanelLayout}) ---`);
      const pKeys = Object.keys(t.pars).map(Number).sort((a, b) => a - b);
      pKeys.forEach(k => {
        const p = t.pars[k];
        const vStr = typeof p.val === 'number' ? (Number.isInteger(p.val) ? String(p.val) : p.val.toFixed(5)) : String(p.val);
        const rng = (p.min !== p.max)
          ? ` [min=${Number.isInteger(p.min) ? p.min : p.min.toFixed(4)} .. max=${Number.isInteger(p.max) ? p.max : p.max.toFixed(4)}]`
          : '';
        lines.push(`    par/${String(k).padStart(2, '0')} (${p.rawType}) = ${vStr}${rng}`);
      });
    });

    if (obj.quFrames.length) {
      lines.push('');
      lines.push(`[5] QU-24 FX KUTUPHANE & HAM HEX CERCEVELERI (${obj.quFrames.length})`);
      obj.quFrames.forEach(l => lines.push('  ' + l));
    }

    if (obj.liveLog.length) {
      lines.push('');
      lines.push(`[6] CANLI FX DINLEME KRONOLOJIK GUNLUGU (Son ${obj.liveLog.length})`);
      obj.liveLog.forEach(l => lines.push('  ' + l));
    }
    return lines.join('\n');
  }

  function copyFxReport() {
    const txt = buildFxMapText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(
        () => NG.showToast && NG.showToast('📋 FX Full Map Raporu kopyalandı'),
        () => {}
      );
    }
  }

  function downloadFxReport(ext) {
    const mId = activeMixerId();
    if (ext === 'json') {
      const jsonStr = JSON.stringify(buildFxMapObject(), null, 2);
      if (typeof NG.downloadTextFile === 'function') {
        NG.downloadTextFile(`nextgen_fx_map_${mId}.json`, jsonStr, 'application/json');
      }
      return;
    }
    const txt = buildFxMapText();
    if (typeof NG.downloadTextFile === 'function') {
      NG.downloadTextFile(`nextgen_fx_map_${mId}.txt`, txt, 'text/plain');
    }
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
      // Sürüklenebilir yüzer pil (dokunmatik & fare) — sahne kontrolünü asla kapatmaz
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
      btn.textContent = `🎛 FX KAZIMA...`;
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

  // Scroll ve buton odaklarını bozmadan yalnızca canlı sayaç & <pre> içeriğini günceller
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
    const rep = state.probeReport;
    const out = [];
    out.push(`=== ${mId.toUpperCase()} EKSİK / UYUMSUZ / BOŞLUK RAPORU ===`);
    if (rep) {
      out.push(`Son Tarama: OK=${rep.okCount} | Driver İşledi=${rep.mappedOkCount} | Driver Eksik=${rep.missingInDriverProbes.length} | Yanıtsız=${rep.missCount}`);
    }
    out.push('');
    out.push(`1) BİZDE OLMAYAN (MİKSER GÖNDERDİ AMA DRIVER İŞLEMEDİ): ${gap.missingInDriver.length} adet`);
    gap.missingInDriver.forEach(u => out.push(`  ✕ (${u.transport} x${u.count}) ${u.key} => ${u.sampleVal}`));

    if (gap.opMatrix.length) {
      out.push('');
      out.push(`2) PROTOKOL KOMUT / OPCODE MATRİSİ (${gap.opMatrix.length} grup):`);
      gap.opMatrix.forEach(op => {
        const tag = op.unhandled > 0 && op.handled === 0 ? '[EKSİK]' : (op.unhandled > 0 ? '[KISMİ]' : '[TAMAM]');
        out.push(`  ${tag} ${op.opKey} (tot=${op.total}, ok=${op.handled}, miss=${op.unhandled}) | ${op.sampleSummary || op.sampleHex}`);
      });
    }

    if (gap.qu24Data) {
      const q = gap.qu24Data;
      out.push('');
      out.push(`3) QU-24 EFEKT & KÜTÜPHANE ÖZETİ:`);
      out.push(`  • Fabrika FX (7f 1a): ${q.hwFxLibCount} adet | Aktif 4 FX Slot: ${q.hwFxSlots.length} | Fabrika CH (7f 1b): ${q.hwFactoryLibCount} | User CH (7f 18): ${q.hwUserPresetsCount} | Sahne (7f 16): ${q.scenesCount}`);
      q.hwFxSlots.forEach(s => out.push(`    Slot ${s.slot}: "${s.name}" eng=${s.engine} sub=${s.subtype}`));
    }

    out.push('');
    out.push(`4) MİKSERİN YANIT VERMEDİĞİ / DESTEKLEMEDİĞİ ADRES GRUPLARI (${gap.missedByMixer.length} toplam):`);
    Object.keys(gap.missedGroups).sort().forEach(g => out.push(`  • ${g}/* (${gap.missedGroups[g]} yanıtsız)`));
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
    if (fr) fr.onclick = () => {
      state.freezeUi = !state.freezeUi;
      renderModalBodyOnly();
    };
    const rs = document.getElementById(`dtResetMapBtn${suffix}`);
    if (rs) rs.onclick = () => {
      const mId = activeMixerId();
      delete state.scrapeMap[mId];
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
    const br = NG.MixerBridge;
    const bucket = getScrapeBucket(mId);
    const steps = getGuidedSteps(mId);
    const r = state.probeReport;
    const connectedLive = !!(br && br.connected && br.mode !== 'demo');
    const isQu = mId === 'qu24';

    if (state.tab === 'audit') {
      const pct = state.probeTotal > 0 ? Math.min(100, Math.round((state.probeDone / state.probeTotal) * 100)) : 0;
      body.innerHTML = `
        <div class="dt-card">
          <div class="dt-card-h">
            <b>🕷️ ${mId.toUpperCase()} TAM HARİTA KAZIYICI &amp; OTOMATİK DENETİM</b>
            <div class="dt-row">
              ${exportActionRowHtml('1')}
            </div>
          </div>
          <div class="dt-row" style="gap:8px;">
            ${state.probing
              ? `<button type="button" class="dt-btn dt-cta rd" id="dtCancelAuditBtn">■ KAZIMAYI DURDUR</button>`
              : `<button type="button" class="dt-btn dt-cta gr" id="dtRunFullBtn">🕷️ ${isQu ? 'QU-24 TAM DUMP ÇEK' : 'TAM HARİTA KAZIMA (A-Z)'}</button>
                 ${!isQu ? `<button type="button" class="dt-btn dt-cta" id="dtRunQuickBtn">⚡ HIZLI DENETİM</button>` : ''}`
            }
          </div>
          <div class="dt-prog ${state.probing || state.probePhase ? '' : 'hidden'}" id="dtProgWrap">
            <div class="dt-prog-bar"><div class="dt-prog-fill" id="dtProgFill" style="width:${pct}%"></div></div>
            <div class="dt-prog-txt" id="dtProgTxt">${state.probePhase || ''}</div>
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
              <small>BİZDE EKSİK (UNHANDLED)</small>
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
      const curStep = steps[state.scrapeStepIdx] || steps[0];
      const activeRec = bucket._curStepRec;
      body.innerHTML = `
        <div class="dt-step-box">
          <h4>${curStep.title} (${state.scrapeStepIdx + 1}/${steps.length})</h4>
          <p>${curStep.hint}</p>
          <div class="dt-row" style="margin-top:4px;gap:8px;">
            <button type="button" class="dt-btn dt-cta ${state.scraping ? 'rd' : 'gr'}" id="dtStepToggleBtn">
              ${state.scraping ? '⏹ BU ADIMI BİTİR & KAYDET' : '● BU ADIMDA KAYDA BAŞLA'}
            </button>
            <button type="button" class="dt-btn dt-cta" id="dtPrevStepBtn" ${state.scrapeStepIdx <= 0 ? 'disabled' : ''}>◀ ÖNCEKİ</button>
            <button type="button" class="dt-btn dt-cta am" id="dtNextStepBtn" ${state.scrapeStepIdx >= steps.length - 1 ? 'disabled' : ''}>SONRAKİ ADIM ▸</button>
          </div>
          <div class="dt-row" style="margin-top:4px;">
            ${exportActionRowHtml('2')}
          </div>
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
      body.innerHTML = `
        <div class="dt-card">
          <div class="dt-card-h">
            <b>🧩 BİZDE OLAN / OLMAYAN / UYUMSUZ ANALİZİ (${mId.toUpperCase()})</b>
            <div class="dt-row">${exportActionRowHtml('3')}</div>
          </div>
          <pre class="dt-pre" style="max-height:430px;" id="dtGapPre"></pre>
        </div>
      `;
      const gp = document.getElementById('dtGapPre');
      if (gp) gp.textContent = buildGapText(mId);
      wireExportButtons('3');
      return;
    }

    if (state.tab === 'fx') {
      const fxb = getFxBucket(mId);
      const maxSlot = mId === 'x32' ? 8 : 4;
      const curSlot = Math.max(1, Math.min(maxSlot, state.fxSlot | 0));
      const curType = fxb.slotMeta[curSlot] && fxb.slotMeta[curSlot].type != null ? fxb.slotMeta[curSlot].type : '-';
      const slotBtns = Array.from({ length: maxSlot }, (_, i) => {
        const sn = i + 1;
        return `<button type="button" class="dt-btn ${curSlot === sn ? 'cy' : ''}" data-fxslot="${sn}" ${state.fxScanning ? 'disabled' : ''}>FX${sn}</button>`;
      }).join('');
      body.innerHTML = `
        <div class="dt-card">
          <div class="dt-card-h">
            <b>🎛 ${mId.toUpperCase()} FX KAZIYICI · TÜM PARAMETRELER &amp; RACK TASARIM HARİTASI</b>
            <div class="dt-row">
              ${state.fxScanning
                ? `<button type="button" class="dt-btn rd" id="dtFxStopBtn">⏹ TARAMAYI DURDUR</button>`
                : `<button type="button" class="dt-btn gr" id="dtFxSweepBtn">⚡ ${mId === 'qu24' ? 'QU-24 FX KÜTÜPHANESİNİ ÇEK' : 'TÜM FX MOTORLARINI KAZI (0..59)'}</button>`}
              <button type="button" class="dt-btn ${state.fxListening ? 'rd' : 'am'}" id="dtFxListenBtn">
                ${state.fxListening ? '⏹ CANLI DİNLEMEYİ DURDUR' : '🔴 CANLI FX DİNLE'}
              </button>
              <button type="button" class="dt-btn cy" id="dtFxCopyBtn">📋 KOPYALA</button>
              <button type="button" class="dt-btn" id="dtFxDlTxtBtn">⬇ .TXT</button>
              <button type="button" class="dt-btn" id="dtFxDlJsonBtn">⬇ .JSON</button>
            </div>
          </div>
          <div class="dt-row" style="margin-top:6px;align-items:center;">
            <span style="font-size:11px;color:#9db4c8;font-weight:700;">TEST SLOTU:</span>
            ${slotBtns}
            <span style="font-size:11px;color:#7ee6ff;margin-left:auto;">Aktif FX${curSlot} Tipi: <b>${curType}</b></span>
          </div>
          ${state.fxProgress ? `<div class="dt-badge ok" style="margin-top:6px;">${state.fxProgress}</div>` : ''}
          <div class="dt-row" style="margin-top:6px;">
            <input id="dtFxNoteIn" class="dt-pin-in" style="flex:1;text-align:left;font-size:11px;" placeholder="İsteğe bağlı: Aktif FX adı / ön panel tasarım notu (örn. 4 knob + 2 switch, Dual A/B)...">
            <button type="button" class="dt-btn cy" id="dtFxAddNoteBtn">📝 NOT EKLE</button>
          </div>
          <div class="dt-grid" style="margin-top:8px;">
            <div class="dt-kpi ok">
              <small>KAZINAN FX MOTORU</small>
              <b>${fxb.types.size} ADET</b>
            </div>
            <div class="dt-kpi ${state.fxListening ? 'ok' : ''}">
              <small>CANLI FX OLAYI</small>
              <b>${fxb.liveLog.length} KAYIT</b>
            </div>
            <div class="dt-kpi">
              <small>QU-24 FX ÇERÇEVESİ</small>
              <b>${fxb.quFrames.length} ADET</b>
            </div>
            <div class="dt-kpi">
              <small>TASARIM NOTLARI</small>
              <b>${fxb.designNotes.length} NOT</b>
            </div>
          </div>
        </div>
        <div class="dt-card">
          <div class="dt-card-h"><b>📄 FX FULL MAP &amp; TASARIM ÇIKTISI (ANTIGRAVITY RAPORU)</b></div>
          <pre class="dt-pre" id="dtFxPreOut"></pre>
        </div>
      `;
      const pre = document.getElementById('dtFxPreOut');
      if (pre) pre.textContent = buildFxMapText();
      body.querySelectorAll('[data-fxslot]').forEach(b => {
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

  function copyReportTxt() {
    copyTextSafe(buildFullMapText(), '📋 Full Map TXT panoya kopyalandı');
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
    stopStepIfActive();
    const txt = buildFullMapText();
    const jsonStr = JSON.stringify(buildFullMapJson(), null, 2);
    const mId = activeMixerId();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const txtFilename = `nextgen_full_map_${mId}_${timestamp}.txt`;
    const jsonFilename = `nextgen_full_map_${mId}_${timestamp}.json`;

    if (window.NativeFile && typeof window.NativeFile.saveBoth === 'function') {
      try {
        const rawRes = window.NativeFile.saveBoth(txtFilename, txt, jsonFilename, jsonStr);
        const parsed = JSON.parse(rawRes);
        if (Array.isArray(parsed) && parsed.length === 2) {
          const isOk = v => v && !String(v).startsWith('ERROR') && !String(v).includes('failed');
          if (isOk(parsed[0]) && isOk(parsed[1])) {
            NG.showToast && NG.showToast('✓ Downloads/NextGenMix/ klasörüne TXT + JSON kaydedildi');
            return;
          }
          console.warn('[DevTest] NativeFile.saveBoth kısmi/hatalı yanıt:', parsed);
        }
      } catch (err) {
        console.error('[DevTest] NativeFile.saveBoth hatası:', err);
      }
    }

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
                Lisans yüklemeden tüm mikserlere (XR18, X32, Qu-24) bağlanmak ve tam harita kazıyıcıyı açmak için Test Admin şifresini (<b>2027</b>) girin.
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
            <b>🧪 TEST ADMIN (2027) · ${mId} PYTHON-GRADE FULL MAP KAZIYICI</b>
            <span class="dt-badge ok">LİSANS BYPASS AÇIK</span>
          </div>
          <button type="button" class="dt-btn" id="dtCloseBtn">✕ KAPAT</button>
        </div>
        <div class="dt-tabs">
          <button type="button" class="dt-tab ${state.tab === 'audit' ? 'on' : ''}" data-dttab="audit">🕷️ TAM HARİTA KAZIMA</button>
          <button type="button" class="dt-tab ${state.tab === 'scrape' ? 'on' : ''}" data-dttab="scrape">🗺 ADIM ADIM CANLI KAYIT</button>
          <button type="button" class="dt-tab ${state.tab === 'gap' ? 'on' : ''}" data-dttab="gap">🧩 EKSİK / UYUMSUZ</button>
          <button type="button" class="dt-tab ${state.tab === 'fx' ? 'on' : ''}" data-dttab="fx">🎛 FX KAZIYICI (FX MAP)</button>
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
