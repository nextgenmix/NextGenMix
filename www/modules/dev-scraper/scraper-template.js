/* =========================================================
   NEXTGEN MIX · modules/dev-scraper/scraper-template.js
   [REFERANS ŞABLON — index.html'E YÜKLENMEZ]
   Yeni bir mikser sürücüsü (örn. SQ-5, Wing, Ui24R, TF1) eklendiğinde
   bu dosyayı `scraper-<mixerId>.js` olarak kopyalayıp doldurun ve
   `www/index.html` ile `www/sw.js` içine ekleyin.
   ========================================================= */
(() => {
  'use strict';
  const NG = (window.NG = window.NG || {});
  NG.DevScrapers = NG.DevScrapers || {};
  const core = NG.DevScraperCore;

  // 1) Yeni mikser kimliğini (NG.Drivers anahtarı ile birebir aynı) belirleyin:
  const MIXER_ID = 'my_mixer';

  NG.DevScrapers[MIXER_ID] = {
    id: MIXER_ID,
    name: 'Örnek Dijital Mikser (Model Adı)',
    transportType: 'osc', // 'osc' | 'qu-tcp'

    /**
     * Donanım yetenek özeti — GAP sekmesinde ve rapor üst bilgisinde görünür.
     */
    getCapabilities() {
      return {
        channels: '32 Mono + 4 Stereo',
        buses: '12 MixBus + 4 Matrix + Main LR',
        fxSlots: '8 FX Rack',
        geq: '31-Band GEQ + RTA',
        automix: '16-CH AMM',
        library: 'Factory/User Channel & FX Library',
        scenes: '100 Scenes',
        notes: 'Protokol ve özel donanım notları'
      };
    },

    /**
     * Adım adım canlı saha kayıt rehberi (Scrape sekmesi).
     */
    getGuidedSteps() {
      return [
        {
          title: '1) Boşta Dinleme & Metre/RTA Akışı',
          hint: 'Miksere bağlanıp 3 saniye bekle; canlı metre paketleri doğrulanır.'
        },
        {
          title: '2) Fader Eğrisi Kalibrasyonu (CH01: +10, 0, -10, -20, -∞)',
          hint: 'CH01 faderını referans dB noktalarına getirip bırak.'
        },
        {
          title: '3) Preamp / PEQ / Gate / Comp / Sends / FX',
          hint: 'Mikserden temel DSP ve FX parametrelerini oynat; UNHANDLED paketleri yakala.'
        }
      ];
    },

    /**
     * A'dan Z'ye tüm parametre + kütüphane kazıma.
     * OSC mikserlerde core.runOscTwoWaveSweep(addrs, ctx) doğrudan kullanılabilir.
     */
    async runFullSweep(ctx) {
      const addrs = ['/xinfo', '/status']; // Hızlı veya tam adres listesi üretin
      if (core && typeof core.runOscTwoWaveSweep === 'function') {
        return core.runOscTwoWaveSweep(addrs, ctx);
      }
      return { probeRes: [] };
    },

    /**
     * FX motoru / preset DNA kazıma.
     */
    async runFxSweep(ctx) {
      if (core && typeof core.runOscFxDnaSweep === 'function') {
        return core.runOscFxDnaSweep({ maxSlot: 4, isX32: false }, ctx);
      }
    },

    /**
     * Canlı gelen paket ayrıştırma + handled / UNHANDLED işaretleme.
     * `true` dönerseniz çekirdek fallback işlemini atlar.
     */
    onPacket(pkt, bucket, fxb, ctx) {
      if (pkt.transport !== 'osc') return false;
      ctx.recordOscFxPacket();
      const valDesc = core.fmtOscArgs(pkt.args);
      const rawArgs = core.serializeArgsForJson(pkt.args);
      if (ctx.probeCollector) {
        ctx.probeCollector.set(pkt.address, { val: valDesc, rawArgs, handled: pkt.handled, ts: performance.now() });
      }
      ctx.recordEntry(pkt.address, valDesc, rawArgs, 'osc', pkt.handled, '');
      ctx.pushRawLog('osc', pkt.address, valDesc, pkt.handled);
      return true;
    },

    /**
     * FX sekmesinde miksere özel paneli çizer.
     */
    renderFxPanel(hostEl, ctx) {
      if (core && typeof core.renderOscFxPanel === 'function') {
        core.renderOscFxPanel(hostEl, {
          mId: MIXER_ID,
          fxb: ctx.fxb,
          maxSlot: 4,
          title: `${MIXER_ID.toUpperCase()} FX DNA KAZIYICI`
        });
      }
    },

    /**
     * .TXT ve .JSON raporuna eklenecek miksere özel bloklar.
     */
    buildExtraReport(bucket, fxb, rep) {
      void bucket; void fxb; void rep;
      return {
        txtSections: [],
        fxTxtSections: [],
        jsonExtra: {}
      };
    }
  };
})();
