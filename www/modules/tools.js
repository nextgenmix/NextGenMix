/* =========================================================
   NEXTGEN MIX · modules/tools.js
   4-Modüllü XR18 & Evrensel Sahne Araçları:
   1) RTA & 6-Bant AFS (Canlı 60fps Spektrum + Feedback Avcısı)
   2) SIG GEN (XR18 Osilatör + Log Frekans + Canlı Dalga + Sweep)
   3) PLAYER & REC (Tören Kilidi + Yerel/Ağ Medya + Referans Kayıt)
   4) HAT / KABLO (Gerçek Loopback Line Check + XLR/TRS/TS Pin Rehberi)
   ========================================================= */
(function () {
  "use strict";

  const NG = (window.NG = window.NG || {});
  const S = (window.NGState = window.NGState || NG.state || NG.S || {});
  const $ = (id) => document.getElementById(id);

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }
  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    const p2 = (n) => String(n).padStart(2, "0");
    return hh > 0 ? `${p2(hh)}:${p2(mm)}:${p2(ss)}` : `${p2(mm)}:${p2(ss)}`;
  }
  function fmtHz(hz) {
    if (!hz || hz <= 0) return "---";
    return hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz` : `${Math.round(hz)} Hz`;
  }
  // Logaritmik frekans dönüşümü (20 Hz .. 20 kHz <-> 0 .. 1000)
  function hzToLogPos(hz) { return Math.round((Math.log(clamp(hz, 20, 20000) / 20) / Math.log(1000)) * 1000); }
  function logPosToHz(pos) { return Math.round(20 * Math.pow(1000, clamp(pos, 0, 1000) / 1000)); }

  /* ---------------- Merkezi Tools State ---------------- */
  const T = (S.tools = {
    activeTab: "rta", // "rta" | "rtaafs" | "siggen" | "recorder" | "cable"
    rta: {
      source: "MAIN LR",
      speed: "FAST", // "FAST" | "AVG"
      peakHold: true,
      freeze: false,
      lastPeakHz: 1920,
      lastPeakDb: -14.2
    },
    feedback: {
      enabled: true,
      target: "main", // "main" | "bus:0" .. "bus:5"
      mode: "SPEECH",
      stepDb: -6.0,
      selectedSlot: 1,
      filters: [
        { id: 1, hz: 245,  q: 10.0, gain: -6.0, active: true,  locked: false },
        { id: 2, hz: 680,  q: 10.0, gain: -9.0, active: true,  locked: true  },
        { id: 3, hz: 1920, q: 10.0, gain: -6.0, active: true,  locked: false },
        { id: 4, hz: 0,    q: 10.0, gain: 0.0,  active: false, locked: false },
        { id: 5, hz: 0,    q: 10.0, gain: 0.0,  active: false, locked: false },
        { id: 6, hz: 0,    q: 10.0, gain: 0.0,  active: false, locked: false }
      ]
    },
    siggen: {
      on: false,
      wave: "PINK",        // "SINE" | "PINK" | "WHITE" | "SWEEP"
      freqHz: 1000,
      levelDbfs: -20,
      target: "MAIN LR",   // "MAIN LR" | "BUS 1" .. "BUS 6"
      outMode: "XR18"      // "XR18" | "LOCAL" | "BOTH"
    },
    recorder: {
      armed: true,
      state: "stopped",    // "stopped" | "recording" | "paused"
      elapsedSec: 0,
      source: "TABLET MİK",
      realMic: false,
      levelL: 0.12,
      levelR: 0.10,
      peakHoldL: 0.20,
      peakHoldR: 0.18,
      selectedId: "rec-1",
      tracks: [
        { id: "rec-1", name: "Salon_Soundcheck_Ref", date: "Örnek", dur: "02:15", size: "12 MB", fmt: "WEBM", url: "" },
        { id: "rec-2", name: "Konusmaci_Prova_Kaydi", date: "Örnek", dur: "01:40", size: "9 MB", fmt: "WEBM", url: "" }
      ]
    },
    player: {
      sourceMode: "LOCAL", // "LOCAL" | "NETWORK"
      ceremonySafe: false,
      autoMutePodium: true,
      autoRestoreMics: false, // Parça bitince mikrofonları otomatik aç (varsayılan güvenli KAPALI)
      muteChannels: [0, 1, 2], // Çoklu otomatik susturulacak kanallar (0-based: CH01, CH02, CH03)
      playing: false,
      posSec: 0,
      durSec: 77,
      loop: false,
      autoplayNext: false,
      gainDb: -3.0,
      urlDraft: "",
      showUrlBox: false,
      armStopUntil: 0,      // Tören kilidinde kazara STOP / UNLOCK koruması (çift dokunuş)
      armUnlockUntil: 0,
      armVscMode: "",       // "usb" | "analog" (çift dokunuş güvenlik onayı)
      armVscUntil: 0,
      activeCueId: "cue-1",
      cues: [
        { id: "cue-1", title: "Istiklal_Marsi_Orkestra_Resmi.wav", dur: "01:17", sec: 77,  fmt: "WAV",  src: "LOCAL", url: "" },
        { id: "cue-2", title: "Saygi_Durusu_Ti_Sesi.wav",          dur: "01:05", sec: 65,  fmt: "WAV",  src: "LOCAL", url: "" },
        { id: "cue-3", title: "WalkIn_Lounge_112bpm.mp3",          dur: "02:44", sec: 164, fmt: "MP3",  src: "LOCAL", url: "" },
        { id: "cue-4", title: "Protokol_Giris_Fanfare.flac",       dur: "00:32", sec: 32,  fmt: "FLAC", src: "LOCAL", url: "" }
      ]
    },
    cable: {
      type: "XLR-3 BAL",   // "XLR-3 BAL" | "TRS BAL" | "TS INST"
      outDest: "BUS 1",    // "BUS 1".."BUS 6" | "MAIN LR"
      inCh: 0,             // 0..15 (CH01..CH16)
      loopActive: false
    }
  });

  /* ---------------- HTML5 Medya Oynatıcı (Yerel Dosya + Ağ HTTP URL) ---------------- */
  const mediaEl = document.createElement("audio");
  mediaEl.preload = "metadata";
  mediaEl.addEventListener("timeupdate", () => {
    if (mediaEl.src) {
      T.player.posSec = Math.floor(mediaEl.currentTime || 0);
      if (isFinite(mediaEl.duration) && mediaEl.duration > 0) T.player.durSec = Math.floor(mediaEl.duration);
      updateLiveDom();
    }
  });
  mediaEl.addEventListener("ended", () => {
    if (T.player.ceremonySafe) {
      T.player.playing = false;
      T.player.posSec = 0;
      applyCeremonyMicHook(false);
      renderToolsScreen();
      return;
    }
    if (T.player.loop) {
      mediaEl.currentTime = 0;
      mediaEl.play().catch(() => {});
    } else if (T.player.autoplayNext) {
      const idx = T.player.cues.findIndex(c => c.id === T.player.activeCueId);
      const next = T.player.cues[(idx + 1) % T.player.cues.length];
      if (next) { T.player.activeCueId = next.id; T.player.posSec = 0; syncMediaPlayback(); renderToolsScreen(); }
    } else {
      T.player.playing = false;
      renderToolsScreen();
    }
  });

  function getActiveCue() {
    return T.player.cues.find(c => c.id === T.player.activeCueId) || T.player.cues[0];
  }
  function getSelectedTrack() {
    return T.recorder.tracks.find(t => t.id === T.recorder.selectedId) || T.recorder.tracks[0];
  }

  function applyCeremonyMicHook(isPlayingNow) {
    const ply = T.player;
    if (!ply.ceremonySafe || !ply.autoMutePodium) return;
    if (!isPlayingNow && !ply.autoRestoreMics) return; // Parça bitince güvenli kal (autoRestore kapalıysa açma)
    const chList = Array.isArray(ply.muteChannels) ? ply.muteChannels : [0];
    chList.forEach(idx => {
      const chIdx = clamp(idx | 0, 0, 15);
      if (Array.isArray(S.ch) && S.ch[chIdx]) S.ch[chIdx].mute = !!isPlayingNow;
      if (NG.MixerBridge && typeof NG.MixerBridge.setMute === "function") {
        NG.MixerBridge.setMute(chIdx, !!isPlayingNow);
      }
    });
    if (typeof NG.renderAll === "function") NG.renderAll();
  }

  function syncMediaPlayback() {
    const ply = T.player;
    const cue = getActiveCue();
    mediaEl.volume = clamp(Math.pow(10, ply.gainDb / 20), 0, 1);
    applyCeremonyMicHook(ply.playing);

    if (cue && cue.url) {
      if (mediaEl.src !== cue.url) mediaEl.src = cue.url;
      if (ply.playing) mediaEl.play().catch(() => { ply.playing = false; });
      else mediaEl.pause();
    } else {
      mediaEl.pause();
    }
  }

  /* ---------------- Web Audio + XR18 OSC Signal Generator (Gerçek SWEEP + Çıkış Seçici) ---------------- */
  let audioCtx = null;
  let activeNode = null;
  let gainNode = null;
  let sweepTimer = 0;

  function stopLocalAudioNode() {
    if (sweepTimer) { clearInterval(sweepTimer); sweepTimer = 0; }
    if (activeNode) {
      try { activeNode.stop(); } catch (_) {}
      try { activeNode.disconnect(); } catch (_) {}
      activeNode = null;
    }
  }

  function syncSigGen() {
    const sg = T.siggen;
    const sendToXr18 = sg.outMode === "XR18" || sg.outMode === "BOTH";
    const playLocal = sg.outMode === "LOCAL" || sg.outMode === "BOTH";

    if (NG.MixerBridge && typeof NG.MixerBridge.setOscillator === "function") {
      NG.MixerBridge.setOscillator({
        on: sg.on && sendToXr18,
        wave: sg.wave === "SWEEP" ? "SINE" : sg.wave,
        freqHz: sg.freqHz,
        levelDbfs: sg.levelDbfs,
        target: sg.target
      });
    }

    stopLocalAudioNode();
    if (!sg.on) return;

    // Gerçek SWEEP taraması (40 Hz -> 12 kHz logaritmik)
    if (sg.wave === "SWEEP") {
      let sweepPhase = 0;
      sweepTimer = setInterval(() => {
        if (!T.siggen.on || T.siggen.wave !== "SWEEP") { clearInterval(sweepTimer); sweepTimer = 0; return; }
        sweepPhase = (sweepPhase + 0.025) % 1;
        const hz = Math.round(40 * Math.pow(300, sweepPhase));
        T.siggen.freqHz = hz;
        if (activeNode && activeNode.frequency && audioCtx) {
          activeNode.frequency.setTargetAtTime(hz, audioCtx.currentTime, 0.03);
        }
        if (sendToXr18 && NG.MixerBridge && NG.MixerBridge.setOscillator) {
          NG.MixerBridge.setOscillator({ freqHz: hz });
        }
        const fv = $("tlSgFreqVal");
        if (fv) fv.textContent = `SWEEP · ${fmtHz(hz)}`;
        const fsl = $("tlSgFreqSlider");
        if (fsl) fsl.value = String(hzToLogPos(hz));
      }, 90);
    }

    if (!playLocal) return;

    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();
    if (!gainNode) { gainNode = audioCtx.createGain(); gainNode.connect(audioCtx.destination); }

    const linearGain = Math.pow(10, sg.levelDbfs / 20) * 0.32;
    gainNode.gain.setTargetAtTime(linearGain, audioCtx.currentTime, 0.02);

    if (sg.wave === "SINE" || sg.wave === "SWEEP") {
      const osc = audioCtx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(sg.freqHz, audioCtx.currentTime);
      osc.connect(gainNode);
      osc.start();
      activeNode = osc;
    } else {
      const bufferSize = audioCtx.sampleRate * 2;
      const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const w = Math.random() * 2 - 1;
        if (sg.wave === "PINK") {
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
          output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.05;
          b6 = w * 0.115926;
        } else {
          output[i] = w * 0.22;
        }
      }
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      src.connect(gainNode);
      src.start();
      activeNode = src;
    }
  }

  /* ---------------- Aktif Mikser Meta (Qu-24 / X32 / XR18 dinamik başlık & çıkışlar) ---------------- */
  function getToolsMixerMeta() {
    const m = (S && (S.mixer === "qu24" || S.mixer === "x32")) ? S.mixer : "xr18";
    if (m === "qu24") {
      return {
        id: "qu24", lbl: "Qu-24", rtaSrc: "Qu-24 31-Bant RTA", afsDestKind: "28-BANT GEQ", hasHwOsc: false,
        vscTitle: "🎛 24-CH + ST VIRTUAL SOUNDCHECK (Qu-24)",
        vscDesc: "Qu-Drive / USB-B çok kanallı kayıttan sahne öncesi soundcheck için tüm 27 girişi tek tıkla çevirin (çift dokunuş güvenlikli):",
        vscUsbSub: "CH1–24 + ST1–3 → USB", vscAnaSub: "CH1–24 + ST1–3 → LOCAL",
        afsTargets: [
          { key: "main", lbl: "MAIN LR" },
          { key: "bus:0", lbl: "MIX 1" }, { key: "bus:1", lbl: "MIX 2" }, { key: "bus:2", lbl: "MIX 3" },
          { key: "bus:3", lbl: "MIX 4" }, { key: "bus:4", lbl: "MIX 5-6" }, { key: "bus:5", lbl: "MIX 7-8" }, { key: "bus:6", lbl: "MIX 9-10" }
        ],
        dests: ["MAIN LR", "MIX 1", "MIX 2", "MIX 3", "MIX 4", "MIX 5-6", "MIX 7-8", "MIX 9-10"]
      };
    }
    if (m === "x32") {
      return {
        id: "x32", lbl: "X32", rtaSrc: "X32 /meters/14 RTA", afsDestKind: "6-BANT PEQ", hasHwOsc: true,
        vscTitle: "🎛 32-CH VIRTUAL SOUNDCHECK (X32)",
        vscDesc: "X-USB / X-LIVE kartındaki çok kanallı kayıttan sahne öncesi soundcheck için tüm girişleri tek tıkla çevirin (çift dokunuş güvenlikli):",
        vscUsbSub: "CH1–32 → CARD / USB", vscAnaSub: "CH1–32 → LOCAL / AES50",
        afsTargets: [
          { key: "main", lbl: "MAIN LR" },
          { key: "bus:0", lbl: "BUS 1" }, { key: "bus:1", lbl: "BUS 2" }, { key: "bus:2", lbl: "BUS 3" },
          { key: "bus:3", lbl: "BUS 4" }, { key: "bus:4", lbl: "BUS 5" }, { key: "bus:5", lbl: "BUS 6" }
        ],
        dests: ["MAIN LR", "BUS 1", "BUS 2", "BUS 3", "BUS 4", "BUS 5", "BUS 6"]
      };
    }
    return {
      id: "xr18", lbl: "XR18", rtaSrc: "XR18 /meters/4", afsDestKind: "PEQ", hasHwOsc: true,
      vscTitle: "🎛 18-CH VIRTUAL SOUNDCHECK (XR18)",
      vscDesc: "XR18 USB-B'ye bağlı bilgisayardaki 18 kanallı kayıttan sahne öncesi soundcheck yapmak için tüm girişleri tek tıkla çevirin (çift dokunuş güvenlikli):",
      vscUsbSub: "16 CH + AUX IN → USB 1–18", vscAnaSub: "16 CH → XLR · AUX → LINE 17/18",
      afsTargets: [
        { key: "main", lbl: "MAIN LR" },
        { key: "bus:0", lbl: "AUX 1" }, { key: "bus:1", lbl: "AUX 2" }, { key: "bus:2", lbl: "AUX 3" },
        { key: "bus:3", lbl: "AUX 4" }, { key: "bus:4", lbl: "AUX 5" }, { key: "bus:5", lbl: "AUX 6" }
      ],
      dests: ["MAIN LR", "AUX 1", "AUX 2", "AUX 3", "AUX 4", "AUX 5", "AUX 6"]
    };
  }

  /* ---------------- AFS 6-Bant Notch -> Main LR / BUS / Qu-24 28-Bant GEQ Yazımı ---------------- */
  function parseAfsTarget() {
    const tm = getToolsMixerMeta();
    const tgt = T.feedback.target || "main";
    const found = tm.afsTargets.find(x => x.key === tgt);
    if (tgt.startsWith("bus:")) {
      const idx = clamp(+tgt.slice(4), 0, Math.max(5, tm.afsTargets.length - 2));
      return { kind: "bus", idx, label: found ? found.lbl : ("BUS " + (idx + 1)) };
    }
    return { kind: "main", idx: 0, label: "MAIN LR" };
  }

  function pushAfsToConsole() {
    const fb = T.feedback;
    const pt = parseAfsTarget();
    const dstObj = pt.kind === "bus" ? (S.buses && S.buses[pt.idx]) : S.mainLr;
    if (S && S.mixer === "qu24" && dstObj && NG.ensureGeq28) {
      const g28 = NG.ensureGeq28(dstObj);
      g28.on = fb.enabled;
      fb.filters.forEach(f => {
        if (!f || !f.hz) return;
        const b = clamp(Math.round(Math.log2(clamp(f.hz, 31.5, 16000) / 31.5) * 3), 0, 27);
        if (f.active) g28.bands[b] = clamp(f.gain || -6, -12, 0);
      });
    } else if (dstObj && dstObj.eq && Array.isArray(dstObj.eq.bands)) {
      dstObj.eq.on = fb.enabled;
      fb.filters.forEach((f, i) => {
        if (dstObj.eq.bands[i] && f.active && f.hz > 0) {
          dstObj.eq.bands[i].on = true;
          dstObj.eq.bands[i].f = f.hz;
          dstObj.eq.bands[i].g = f.gain;
          dstObj.eq.bands[i].q = f.q;
        }
      });
    }
    if (NG.MixerBridge && typeof NG.MixerBridge.setAfsLrEq === "function") {
      NG.MixerBridge.setAfsLrEq(fb.enabled, fb.filters, pt.kind, pt.idx);
    }
  }

  /* ---------------- Sol Menü & Hızlı Aksiyonlar ---------------- */
  function syncLeftRails() {
    const topRail = $("tlRailTop");
    const botRail = $("tlRailBot");
    if (!topRail || !botRail) return;
    const tab = T.activeTab;

    topRail.innerHTML = `
      <button type="button" class="rb ${tab === "rta" ? "cyan on" : ""}" data-tltab="rta">RTA / SPEC</button>
      <button type="button" class="rb ${tab === "rtaafs" ? "amber on" : ""}" data-tltab="rtaafs">AFS</button>
      <button type="button" class="rb ${tab === "siggen" ? "green on" : ""}" data-tltab="siggen">SIG GEN</button>
      <button type="button" class="rb ${tab === "recorder" ? "cyan on" : ""}" data-tltab="recorder">TÖREN / PLAY</button>
      <button type="button" class="rb ${tab === "cable" ? "cyan on" : ""}" data-tltab="cable">HAT / KABLO</button>
      <div class="tl-rail-sep"></div>
      <div class="tl-rail-stat">
        <small>TÖREN KİLİDİ</small>
        <b class="${T.player.ceremonySafe ? "tl-c-am" : "tl-c-mu"}">${T.player.ceremonySafe ? "SAFE ON" : "NORMAL"}</b>
      </div>
    `;

    const anyToolActive = !!(T.siggen.on || T.cable.loopActive || (T.player.playing && !T.player.ceremonySafe));
    const stopToolBtn = `<button type="button" class="rb ${anyToolActive ? "red on" : ""}" data-tlact="tl-stop-tools">■ TEST / SES<br>DURDUR</button>`;

    if (tab === "rta") {
      const appEl = $("app");
      const isPhone = !!(appEl && appEl.classList.contains("is-phone"));
      const rawM = (NG.RtaEngine && NG.RtaEngine.cfg.mode) || "both";
      const m = (isPhone && rawM === "both") ? "bar" : rawM;
      const sens = (NG.RtaEngine && NG.RtaEngine.cfg.sensitivity) || "MED";
      const modeLbl = m === "spec" ? "L/R SPEC" : (m === "both" ? "İKİSİ" : "RTA BAR");
      const modeCls = m === "spec" ? "amber on" : (m === "both" ? "green on" : "cyan on");
      botRail.innerHTML = `
        <button type="button" class="rb ${modeCls}" data-tlact="rta-viewmode">${modeLbl}</button>
        <button type="button" class="rb cyan" data-tlact="rta-cfg">⚙ RTA<br>AYAR</button>
        <button type="button" class="rb ${T.rta.freeze ? "amber on" : ""}" data-tlact="rta-freeze">❄ RTA<br>DONDUR</button>
        ${m !== "bar" ? `<button type="button" class="rb ${sens === "HIGH" ? "green on" : ""}" data-tlact="rta-sens-cycle">HASSAS<br>${sens}</button>` : ""}
      `;
    } else if (tab === "rtaafs") {
      botRail.innerHTML = `
        <button type="button" class="rb ${T.feedback.enabled ? "amber on" : ""}" data-tlact="fb-toggle">AFS<br>${T.feedback.enabled ? "ON" : "OFF"}</button>
        <button type="button" class="rb cyan" data-tlact="fb-cut-peak">⚡ ÖTENİ<br>KES</button>
        <button type="button" class="rb ${T.rta.freeze ? "cyan on" : ""}" data-tlact="rta-freeze">❄ RTA<br>DONDUR</button>
        <button type="button" class="rb red" data-tlact="fb-clear">CLEAR<br>AFS</button>
      `;
    } else if (tab === "siggen") {
      botRail.innerHTML = `
        <button type="button" class="rb ${T.siggen.on ? "green on" : ""}" data-tlact="sg-toggle">OUTPUT<br>${T.siggen.on ? "ON" : "OFF"}</button>
        <button type="button" class="rb ${T.siggen.wave === "PINK" ? "cyan on" : ""}" data-tlact="sg-wave" data-val="PINK">PINK<br>NOISE</button>
        <button type="button" class="rb ${T.siggen.wave === "SINE" && T.siggen.freqHz === 1000 ? "cyan on" : ""}" data-tlact="sg-hz" data-val="1000">1 kHz<br>TONE</button>
        ${stopToolBtn}
      `;
    } else if (tab === "recorder") {
      botRail.innerHTML = `
        <button type="button" class="rb ${T.player.ceremonySafe ? "amber on" : ""}" data-tlact="ply-safe">TÖREN<br>SAFE</button>
        <button type="button" class="rb ${T.player.sourceMode === "LOCAL" ? "cyan on" : ""}" data-tlact="ply-srcmode" data-val="LOCAL">TABLET<br>YEREL</button>
        <button type="button" class="rb ${T.player.sourceMode === "NETWORK" ? "cyan on" : ""}" data-tlact="ply-srcmode" data-val="NETWORK">AĞ / PC<br>URL</button>
        ${stopToolBtn}
      `;
    } else {
      botRail.innerHTML = `
        <button type="button" class="rb ${T.cable.loopActive ? "green on" : ""}" data-tlact="cab-loop-toggle">1 kHz<br>${T.cable.loopActive ? "DURDUR" : "TEST ET"}</button>
        ${stopToolBtn}
      `;
    }
  }

  /* ---------------- 0) ÖZEL RTA & STEREO L/R SPECTROGRAM GÖRÜNÜMÜ ---------------- */
  function renderRtaProView() {
    const rta = T.rta;
    const tm = getToolsMixerMeta();
    const eng = NG.RtaEngine;
    const appEl = $("app");
    const isPhone = !!(appEl && appEl.classList.contains("is-phone"));
    const rawMode = (eng && eng.cfg.mode) || "both";
    // Telefonda yalnızca BAR veya L/R SPEC; tablette varsayılan İKİSİ (bölünmüş)
    const mode = (isPhone && rawMode === "both") ? "bar" : rawMode;
    const isSpec = mode === "spec";
    const isBoth = mode === "both";
    const hasSpec = isSpec || isBoth;
    const sens = (eng && eng.cfg.sensitivity) || "MED";
    const pos = (eng && eng.cfg.pos) || "POST";
    const nBands = eng && eng.getMixerBandCount ? eng.getMixerBandCount() : (tm.id === "qu24" ? 31 : 100);
    const srcLabel = eng && eng.getActiveSourceLabel ? eng.getActiveSourceLabel() : "MAIN LR";
    const showPos = tm.id !== "qu24";
    const titleMode = isSpec ? "STEREO SPECTROGRAM" : (isBoth ? `${nBands}-BANT RTA + L/R SPECTROGRAM` : `${nBands}-BANT RTA`);

    return `
      <div class="tl-rtapro-shell">
        <div class="tl-card tl-rtapro-card">
          <div class="tl-ch tl-rtapro-head">
            <div class="tl-ctitle">
              <span>📊 ${tm.lbl} ${titleMode}</span>
              <span class="tl-rta-src-chip" id="tlRtaProSrc">KANAL: ${esc(srcLabel)}</span>
            </div>
            <div class="tl-rta-tools">
              <span class="tl-peak-pill" id="tlRtaProPeak">PEAK: ${fmtHz(rta.lastPeakHz)} (${rta.lastPeakDb.toFixed(1)} dB)</span>
              <div class="tl-rtapro-seg">
                <button type="button" class="${mode === "bar" ? "on" : ""}" data-tlact="rta-setmode" data-val="bar">${nBands}-BAR</button>
                <button type="button" class="${mode === "spec" ? "on-am" : ""}" data-tlact="rta-setmode" data-val="spec">L/R SPEC</button>
                ${!isPhone ? `<button type="button" class="${mode === "both" ? "on-gr" : ""}" data-tlact="rta-setmode" data-val="both">İKİSİ</button>` : ""}
              </div>
              ${showPos ? `<button type="button" class="tl-mini-btn ${pos === "PRE" ? "on-am" : "on"}" data-tlact="rta-pos-toggle">${pos}</button>` : ""}
              <button type="button" class="tl-mini-btn" data-tlact="rta-cfg">⚙ RTA</button>
              <button type="button" class="tl-mini-btn ${rta.freeze ? "on-am" : ""}" data-tlact="rta-freeze">❄ FREEZE</button>
            </div>
          </div>

          <div class="tl-rtapro-stage ${hasSpec ? "is-spec" : ""}">
            <canvas id="tlRtaProCanvas"></canvas>
          </div>

          ${hasSpec ? `
            <div class="tl-rtapro-foot">
              <div class="tl-rtapro-sens">
                <span class="tl-sens-lbl">Sensitivity:</span>
                <button type="button" class="tl-sens-btn ${sens === "LOW" ? "on" : ""}" data-tlact="rta-sens" data-val="LOW">Low</button>
                <button type="button" class="tl-sens-btn ${sens === "MED" ? "on" : ""}" data-tlact="rta-sens" data-val="MED">Med</button>
                <button type="button" class="tl-sens-btn ${sens === "HIGH" ? "on" : ""}" data-tlact="rta-sens" data-val="HIGH">High</button>
              </div>
              <span class="tl-rtapro-hint">Left / Right canlı şelale · 0–8 sn · PAFL veya seçili kanalı takip eder</span>
            </div>
          ` : ""}
        </div>
      </div>`;
  }

  /* ---------------- 1) 6-BANT AFS FEEDBACK AVCISI GÖRÜNÜMÜ ---------------- */
  function renderRtaAfsView() {
    const rta = T.rta;
    const fb = T.feedback;
    const tm = getToolsMixerMeta();
    const pt = parseAfsTarget();
    const activeCount = fb.filters.filter(f => f.active).length;
    const selF = fb.filters.find(f => f.id === fb.selectedSlot) || fb.filters[0];
    const afsTargets = tm.afsTargets;

    return `
      <div class="tl-rta-shell">
        <div class="tl-card tl-rta-card">
          <div class="tl-ch">
            <div class="tl-ctitle">🎯 FEEDBACK AVCISI RTA (${tm.rtaSrc})</div>
            <div class="tl-rta-tools">
              <span class="tl-peak-pill" id="tlRtaPeakPill">PEAK: ${fmtHz(rta.lastPeakHz)} (${rta.lastPeakDb.toFixed(1)} dB)</span>
              <button type="button" class="tl-mini-btn ${rta.speed === "FAST" ? "on" : ""}" data-tlact="rta-speed" data-val="FAST">FAST</button>
              <button type="button" class="tl-mini-btn ${rta.speed === "AVG" ? "on" : ""}" data-tlact="rta-speed" data-val="AVG">AVG</button>
              <button type="button" class="tl-mini-btn ${rta.peakHold ? "on" : ""}" data-tlact="rta-pkhold">PEAK HOLD</button>
              <button type="button" class="tl-mini-btn ${rta.freeze ? "on-am" : ""}" data-tlact="rta-freeze">❄ FREEZE</button>
            </div>
          </div>

          <div class="tl-rta-stage">
            <canvas id="tlRtaCanvas"></canvas>
            <div class="tl-rta-axis">
              <span>31 Hz</span><span>63 Hz</span><span>125 Hz</span><span>250 Hz</span><span>500 Hz</span><span>1 kHz</span><span>2 kHz</span><span>4 kHz</span><span>8 kHz</span><span>16 kHz</span>
            </div>
          </div>
        </div>

        <div class="tl-card tl-afs-card">
          <div class="tl-ch">
            <div class="tl-ctitle">🎯 6-BANT AFS NOTCH → <b>${pt.label}</b> ${tm.afsDestKind}</div>
            <div class="tl-afs-right">
              <span class="tl-badge ${fb.enabled ? "am" : ""}">${activeCount}/6 AKTİF</span>
              <button type="button" class="tl-mini-btn on-cy" data-tlact="fb-cut-peak">⚡ ÖTEN FREKANSI KES</button>
              <button type="button" class="tl-mini-btn warn" data-tlact="fb-clear">TEMİZLE</button>
              <button type="button" class="tl-pwr am ${fb.enabled ? "on" : ""}" data-tlact="fb-toggle">${fb.enabled ? "● AFS ON" : "○ BYPASS"}</button>
            </div>
          </div>

          <div class="tl-afs-targets">
            <small>HEDEF EQ:</small>
            ${afsTargets.map(tg => `
              <button type="button" class="tl-tgt-btn ${fb.target === tg.key ? "on" : ""}" data-tlact="fb-target" data-val="${tg.key}">${tg.lbl}</button>
            `).join("")}
          </div>

          <div class="tl-afs-slots6">
            ${fb.filters.map(flt => `
              <button type="button" class="tl-fbslot ${flt.active ? "act" : ""} ${flt.locked ? "lk" : ""} ${flt.id === fb.selectedSlot ? "sel" : ""}" data-tlact="fb-sel" data-id="${flt.id}">
                <span>BANT ${flt.id}${flt.locked ? " 🔒" : ""}</span>
                <b>${flt.active ? fmtHz(flt.hz) : "BOŞ"}</b>
                <small>${flt.active ? `Q:${flt.q.toFixed(0)} · ${flt.gain.toFixed(1)} dB` : "--"}</small>
              </button>
            `).join("")}
          </div>

          <div class="tl-fb-detail">
            <div>
              <small>SEÇİLİ NOTCH · BANT ${selF.id} (${pt.label})</small>
              <b>${selF.active ? `${fmtHz(selF.hz)} · Q ${selF.q.toFixed(1)} · ${selF.gain.toFixed(1)} dB` : "Boş bant — '⚡ ÖTEN FREKANSI KES' ile yakalayın"}</b>
            </div>
            <div class="tl-fb-d-btns">
              <button type="button" data-tlact="fb-gain-step" data-d="-3" ${selF.active ? "" : "disabled"}>−3 dB</button>
              <button type="button" data-tlact="fb-gain-step" data-d="3" ${selF.active ? "" : "disabled"}>+3 dB</button>
              <button type="button" class="${selF.locked ? "on" : ""}" data-tlact="fb-lock" data-id="${selF.id}">${selF.locked ? "🔒 KİLİTLİ" : "🔓 KİLİTLE"}</button>
              <button type="button" data-tlact="fb-del-one" data-id="${selF.id}" ${selF.active && !selF.locked ? "" : "disabled"}>✕ SİL</button>
            </div>
          </div>
        </div>
      </div>`;
  }

  /* ---------------- 2) SIG GEN (GERÇEK XR18 OSİLATÖR + LOG FREKANS + CANLI DALGA) ---------------- */
  function renderSigGenView() {
    const sg = T.siggen;
    const tm = getToolsMixerMeta();
    if (!tm.hasHwOsc && sg.outMode === "XR18") sg.outMode = "LOCAL";
    const freqStr = sg.wave === "PINK" || sg.wave === "WHITE"
      ? `${sg.wave} NOISE`
      : (sg.wave === "SWEEP" ? `SWEEP · ${fmtHz(sg.freqHz)}` : fmtHz(sg.freqHz));
    const logPos = hzToLogPos(sg.freqHz);
    const dests = tm.dests;
    if (!dests.includes(sg.target)) sg.target = "MAIN LR";

    const presets = [
      { name: "LINE CHECK · 1 kHz",   desc: "Sinyal yolu & kazanç doğrulama",       wave: "SINE",  hz: 1000,  db: -18, badge: "1 kHz" },
      { name: "SYSTEM ALIGN · PINK",  desc: "PA & Monitör spektrum kalibrasyonu",   wave: "PINK",  hz: 1000,  db: -20, badge: "PINK"  },
      { name: "SUBWOOFER · 63 Hz",    desc: "Bas kabin faz & crossover kontrolü",   wave: "SINE",  hz: 63,    db: -16, badge: "63 Hz" },
      { name: "HF DRIVER · 10 kHz",   desc: "Tiz sürücü & horn süreklilik testi",   wave: "SINE",  hz: 10000, db: -24, badge: "10 kHz"},
      { name: "FULL SWEEP · 40–12k",  desc: "Oda rezonansı & kabin tarama",         wave: "SWEEP", hz: 100,   db: -22, badge: "SWEEP" }
    ];

    return `
      <div class="tl-sg-stage">
        <div class="tl-sg-metal" id="tlSigGenCard">
          <div class="tl-ch">
            <span class="tl-sg-plate">SG-48 · ${tm.lbl} OSİLATÖR &amp; SİNYAL JENERATÖRÜ</span>
            <button type="button" class="tl-metal-pwr ${sg.on ? "on" : ""}" data-tlact="sg-toggle"><i></i>${sg.on ? "OUTPUT ACTIVE" : "OUTPUT MUTED"}</button>
          </div>

          <div class="tl-sg-lcd">
            <div class="tl-lcd-cell">
              <small>WAVEFORM / FREQUENCY</small>
              <b id="tlSgFreqVal">${freqStr}</b>
            </div>
            <div class="tl-lcd-cell lvl">
              <small>OUTPUT LEVEL</small>
              <b id="tlSgLvlVal">${sg.levelDbfs} dBFS</b>
            </div>
            <div class="tl-lcd-cell dst">
              <small>${tm.lbl} HEDEFİ</small>
              <b>${tm.hasHwOsc ? sg.target : "TABLET SESİ"}</b>
            </div>
          </div>

          <div class="tl-sg-wave-vis">
            <canvas id="tlSgWaveCanvas"></canvas>
            <div class="tl-sg-outmode">
              <button type="button" class="${sg.outMode === "XR18" ? "on" : ""}" data-tlact="sg-outmode" data-val="XR18">${tm.hasHwOsc ? (tm.lbl + " OSC") : "Qu-24 (YAKINDA)"}</button>
              <button type="button" class="${sg.outMode === "LOCAL" ? "on" : ""}" data-tlact="sg-outmode" data-val="LOCAL">TABLET</button>
              <button type="button" class="${sg.outMode === "BOTH" ? "on" : ""}" data-tlact="sg-outmode" data-val="BOTH">İKİSİ</button>
            </div>
          </div>

          <div class="tl-sg-waves">
            ${["SINE", "PINK", "WHITE", "SWEEP"].map(w => `
              <button type="button" class="tl-mkey ${sg.wave === w ? "on" : ""}" data-tlact="sg-wave" data-val="${w}">${w}</button>
            `).join("")}
          </div>

          <div class="tl-sg-sliders">
            <div class="tl-metal-slot">
              <div class="tl-metal-slot-top">
                <small>FREQUENCY (LOG · 20 Hz – 20 kHz)</small>
                <div class="tl-nudge-grp">
                  <button type="button" data-tlact="sg-hz" data-val="63">63</button>
                  <button type="button" data-tlact="sg-hz" data-val="250">250</button>
                  <button type="button" data-tlact="sg-hz" data-val="1000">1k</button>
                  <button type="button" data-tlact="sg-hz" data-val="10000">10k</button>
                </div>
              </div>
              <input type="range" id="tlSgFreqSlider" min="0" max="1000" step="1" value="${logPos}" ${sg.wave === "PINK" || sg.wave === "WHITE" ? "disabled" : ""}>
            </div>
            <div class="tl-metal-slot">
              <div class="tl-metal-slot-top">
                <small>OUTPUT LEVEL (−60 .. 0 dBFS)</small>
                <div class="tl-nudge-grp">
                  <button type="button" data-tlact="sg-nudge-db" data-d="-3">−3</button>
                  <button type="button" data-tlact="sg-nudge-db" data-d="-1">−1</button>
                  <button type="button" data-tlact="sg-nudge-db" data-d="1">+1</button>
                </div>
              </div>
              <input type="range" id="tlSgLvlSlider" min="-60" max="0" step="1" value="${sg.levelDbfs}">
            </div>
          </div>

          <div class="tl-sg-dest7">
            <small>${tm.lbl} DEST:</small>
            ${dests.map(dst => `
              <button type="button" class="tl-mkey cy ${sg.target === dst ? "on" : ""}" data-tlact="sg-dest" data-val="${dst}">${dst.replace("MAIN ", "")}</button>
            `).join("")}
          </div>
        </div>

        <div class="tl-sg-metal tl-sg-side">
          <div class="tl-ch">
            <span class="tl-sg-plate">SAHA KALİBRASYON MAKROLARI</span>
          </div>
          <div class="tl-preset-list">
            ${presets.map(p => `
              <button type="button" class="tl-preset-btn" data-tlact="sg-preset" data-wave="${p.wave}" data-hz="${p.hz}" data-db="${p.db}">
                <div><b>${p.name}</b><small>${p.desc}</small></div>
                <span>${p.badge}</span>
              </button>
            `).join("")}
          </div>
        </div>
      </div>`;
  }

  /* ---------------- 3) TÖREN & SAHNE OYNATICI + ÇOKLU MİK KİLİDİ + 18-CH VIRTUAL SOUNDCHECK ---------------- */
  function renderRecorderView() {
    const ply = T.player;
    const cue = getActiveCue();
    const pct = ply.durSec > 0 ? clamp((ply.posSec / ply.durSec) * 100, 0, 100) : 0;
    const now = Date.now();
    const stopArmed = ply.ceremonySafe && ply.playing && now < (ply.armStopUntil || 0);
    const unlockArmed = ply.ceremonySafe && ply.playing && now < (ply.armUnlockUntil || 0);
    const vscUsbArmed = ply.armVscMode === "usb" && now < (ply.armVscUntil || 0);
    const vscAnaArmed = ply.armVscMode === "analog" && now < (ply.armVscUntil || 0);

    const usbCount = Array.isArray(S.ch) ? S.ch.filter(c => c.src === "USB B").length : 0;
    const anaCount = Array.isArray(S.ch) ? (S.ch.length - usbCount) : 17;
    const isAllUsb = Array.isArray(S.ch) && usbCount === S.ch.length;
    const muteSet = new Set(Array.isArray(ply.muteChannels) ? ply.muteChannels : [0]);

    return `
      <div class="tl-pr-grid">
        <!-- SOL GENİŞ KART: TÖREN & SAHNE MEDYA OYNATICI (TABLET + AĞ URL) -->
        <div class="tl-card tl-ply-card ${ply.ceremonySafe ? "safe-mode" : ""}">
          <div class="tl-ch">
            <div class="tl-ctitle">🎵 TÖREN &amp; SAHNE MEDYA OYNATICI</div>
            <div class="tl-ply-head-r">
              <button type="button" class="tl-src-pill safe ${ply.ceremonySafe ? "on" : ""} ${unlockArmed ? "armed" : ""}" data-tlact="ply-safe">
                ${unlockArmed ? "⚠ TEKRAR BAS: AÇ" : (ply.ceremonySafe ? "🔒 TÖREN KİLİDİ: AÇIK" : "🔓 TÖREN KİLİDİ")}
              </button>
              <button type="button" class="tl-src-pill ${ply.sourceMode === "LOCAL" ? "on" : ""}" data-tlact="ply-srcmode" data-val="LOCAL">TABLET</button>
              <button type="button" class="tl-src-pill pc ${ply.sourceMode === "NETWORK" ? "on" : ""}" data-tlact="ply-srcmode" data-val="NETWORK">AĞ / PC</button>
            </div>
          </div>

          ${ply.ceremonySafe ? `
            <div class="tl-safe-banner">
              <span>🔒 EL ÇARPMA KORUMASI AKTİF · Tek Çalım · ${muteSet.size} Mikrofon Oto-Mute · Çalarken Durdur/Aç Çift Dokunuşlu</span>
            </div>` : ""}

          <div class="tl-now">
            <div class="tl-now-top">
              <div>
                <small>${cue ? (cue.src === "NETWORK" ? "AĞ / PC YAYINI" : "TABLET YEREL DOSYA") : "HAZIR"} · ${cue ? cue.fmt : ""}</small>
                <b id="tlPlyTitle">${cue ? esc(cue.title) : "Parça Seçin"}</b>
              </div>
              <span class="tl-time-chip" id="tlPlyTime">${fmtTime(ply.posSec)} / ${cue ? cue.dur : "00:00"}</span>
            </div>

            <div class="tl-seek ${ply.ceremonySafe ? "locked" : ""}" id="tlPlySeek">
              <div class="tl-seek-bg"><i id="tlPlyFill" style="width:${pct.toFixed(1)}%"></i></div>
              <span class="tl-seek-dot" id="tlPlyDot" style="left:${pct.toFixed(1)}%"></span>
            </div>

            <div class="tl-ply-ctrls">
              <button type="button" class="tl-pbtn" data-tlact="ply-prev" ${ply.ceremonySafe ? "disabled" : ""}>⏮</button>
              <button type="button" class="tl-pbtn go ${ply.playing ? "on" : ""}" data-tlact="ply-toggle" ${ply.ceremonySafe && ply.playing ? "disabled title='Tören kilidi: Çalarken Pause kilitli'" : ""}>${ply.playing ? "❚❚ ÇALIYOR" : "▶ PLAY"}</button>
              <button type="button" class="tl-pbtn ${stopArmed ? "stop-armed" : ""}" data-tlact="ply-stop">${stopArmed ? "⚠ EMİN MİSİN?" : "■ STOP"}</button>
              <button type="button" class="tl-pbtn" data-tlact="ply-next" ${ply.ceremonySafe ? "disabled" : ""}>⏭</button>
              <button type="button" class="tl-pbtn mini ${ply.loop ? "on" : ""}" data-tlact="ply-loop" ${ply.ceremonySafe ? "disabled" : ""}>LOOP</button>
              <button type="button" class="tl-pbtn mini ${ply.autoplayNext ? "am on" : ""}" data-tlact="ply-auto" ${ply.ceremonySafe ? "disabled" : ""}>AUTO</button>
              <div class="tl-gain-inline">
                <button type="button" data-tlact="ply-gain" data-d="-1" ${ply.ceremonySafe ? "disabled" : ""}>−</button>
                <b id="tlPlyGain">${ply.gainDb > 0 ? "+" + ply.gainDb.toFixed(1) : ply.gainDb.toFixed(1)} dB</b>
                <button type="button" data-tlact="ply-gain" data-d="1" ${ply.ceremonySafe ? "disabled" : ""}>+</button>
              </div>
            </div>
          </div>

          <div class="tl-cue-bar">
            <small>ÇALMA LİSTESİ (${ply.cues.length}) · MP3 / WAV / FLAC / MP4 / AĞ URL</small>
            <div style="display:flex;gap:5px">
              <button type="button" class="tl-add-file" data-tlact="ply-pick-file">+ TABLETTEN EKLE</button>
              <button type="button" class="tl-add-file net" data-tlact="ply-toggle-url">+ AĞ / PC URL</button>
            </div>
            <input type="file" id="tlLocalFileInput" accept="audio/*,video/mp4,.flac,.wav,.mp3,.ogg" multiple hidden>
          </div>

          ${ply.showUrlBox ? `
            <div class="tl-url-box">
              <input id="tlNetUrlIn" type="text" value="${esc(ply.urlDraft)}" placeholder="Örn: http://192.168.1.50:8080/mars.mp3 (Ağdaki PC ses paylaşım adresi)">
              <button type="button" class="btn cyan" data-tlact="ply-add-url">EKLE</button>
            </div>` : ""}

          <div class="tl-cue-list">
            ${ply.cues.map((c, idx) => `
              <div class="tl-cue-row ${c.id === ply.activeCueId ? "active" : ""} ${ply.ceremonySafe && c.id !== ply.activeCueId ? "locked-dim" : ""}" data-tlact="ply-select" data-id="${c.id}">
                <span class="tl-cue-num">${String(idx + 1).padStart(2, "0")}</span>
                <span class="tl-cue-name">${esc(c.title)}</span>
                <span class="tl-cue-fmt ${c.src === "NETWORK" ? "net" : ""}">${c.src === "NETWORK" ? "AĞ" : c.fmt}</span>
                <span class="tl-cue-dur">${c.dur}</span>
              </div>
            `).join("")}
          </div>
        </div>

        <!-- SAĞ SÜTUN: 1) ÇOKLU MİKROFON TÖREN OTO-MUTE + 2) 18-CH VIRTUAL SOUNDCHECK -->
        <div class="tl-pr-right">
          <div class="tl-card tl-cer-panel">
            <div class="tl-ch">
              <div class="tl-ctitle">🎙 TÖREN OTO-MUTE KANALLARI (${muteSet.size} SEÇİLİ)</div>
              <button type="button" class="tl-mini-btn ${ply.autoMutePodium ? "on-am" : ""}" data-tlact="ply-safe-mic">OTO-MUTE: ${ply.autoMutePodium ? "ON" : "OFF"}</button>
            </div>
            <div class="tl-cer-hint">Tören Kilidi açıkken <b>▶ PLAY</b> basılınca işaretli tüm kanallar otomatik susturulur:</div>
            <div class="tl-cer-grid">
              ${Array.from({ length: Math.min(S.ch.length, NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16) }, (_, ci) => {
                const ch = S.ch[ci];
                const on = muteSet.has(ci);
                return `
                  <button type="button" class="tl-cer-ch ${on ? "on" : ""}" data-tlact="ply-mutech" data-val="${ci}" title="CH${String(ci + 1).padStart(2, "0")} · ${esc(ch ? ch.name : "")}">
                    <b>${String(ci + 1).padStart(2, "0")}</b>
                    <span>${esc(ch ? ch.name : "")}</span>
                  </button>`;
              }).join("")}
            </div>
            <div class="tl-cer-foot">
              <button type="button" class="tl-mini-btn" data-tlact="ply-mutech-preset" data-val="mics">MİK 1–4</button>
              <button type="button" class="tl-mini-btn" data-tlact="ply-mutech-preset" data-val="all">TÜMÜ (${Math.min(S.ch.length, NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16)})</button>
              <button type="button" class="tl-mini-btn warn" data-tlact="ply-mutech-preset" data-val="none">TEMİZLE</button>
              <button type="button" class="tl-mini-btn ${ply.autoRestoreMics ? "on" : ""}" data-tlact="ply-restore-tog" style="margin-left:auto">BİTİNCE AÇ: ${ply.autoRestoreMics ? "ON" : "OFF"}</button>
            </div>
          </div>

          <div class="tl-card tl-vsc-panel ${isAllUsb ? "is-usb" : ""}">
            <div class="tl-ch">
              <div class="tl-ctitle">${getToolsMixerMeta().vscTitle}</div>
              <span class="tl-badge ${isAllUsb ? "am" : "ok"}">${anaCount} ANALOG · ${usbCount} USB</span>
            </div>
            <div class="tl-cer-hint">
              ${getToolsMixerMeta().vscDesc}
            </div>
            <div class="tl-vsc-btns">
              <button type="button" class="tl-vsc-btn usb ${isAllUsb ? "active" : ""} ${vscUsbArmed ? "armed" : ""}" data-tlact="vsc-all" data-val="usb">
                <b>${vscUsbArmed ? "⚠ TEKRAR BAS: TÜMÜ USB" : "💻 VIRTUAL SOUNDCHECK"}</b>
                <small>${getToolsMixerMeta().vscUsbSub}</small>
              </button>
              <button type="button" class="tl-vsc-btn ana ${!isAllUsb && usbCount === 0 ? "active" : ""} ${vscAnaArmed ? "armed" : ""}" data-tlact="vsc-all" data-val="analog">
                <b>${vscAnaArmed ? "⚠ TEKRAR BAS: CANLIYA DÖN" : "🎤 CANLI SAHNE (ANALOG)"}</b>
                <small>${getToolsMixerMeta().vscAnaSub}</small>
              </button>
            </div>
          </div>
        </div>
      </div>`;
  }

  /* ---------------- 4) GERÇEK LOOPBACK HAT TESTİ + XLR / TRS / TS PİN REHBERİ ---------------- */
  function openCabChannelPicker() {
    const old = document.querySelector(".tl-cab-picker-ov");
    if (old) old.remove();
    const tm = getToolsMixerMeta();
    const chLim = Math.min(S.ch.length, tm.id === "qu24" ? 24 : (tm.id === "x32" ? 32 : 16));
    const ov = document.createElement("div");
    ov.className = "tl-cab-picker-ov";
    ov.style.cssText = "position:fixed;inset:0;z-index:9950;background:rgba(3,6,10,0.82);display:flex;align-items:center;justify-content:center;padding:12px;touch-action:pan-y;";
    ov.innerHTML = `
      <div style="width:min(560px,95vw);max-height:82vh;background:#0c141d;border:1.5px solid #2b455e;border-radius:11px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 16px 44px rgba(0,0,0,0.72);">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;background:#111d29;border-bottom:1px solid #22364a;">
          <b style="font:800 11.5px/1 var(--sans,system-ui);color:#8ad8ff;letter-spacing:0.4px;">🔌 DÖNÜŞ GİRİŞ KANALI SEÇ (CH01–CH${String(chLim).padStart(2, "0")})</b>
          <button type="button" class="tl-mini-btn" data-cabclose="1">✕ KAPAT</button>
        </div>
        <div style="padding:10px;overflow-y:auto;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;touch-action:pan-y;">
          ${Array.from({ length: chLim }, (_, i) => {
            const c = S.ch[i];
            const on = T.cable.inCh === i;
            return `<button type="button" data-cabch="${i}" style="height:40px;padding:4px 6px;border-radius:7px;border:1px solid ${on ? "#2ee673" : "#25394d"};background:${on ? "#0f2e1e" : "#111b26"};color:${on ? "#89ffb5" : "#d8e7f4"};display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:2px;cursor:pointer;touch-action:manipulation;overflow:hidden;">
              <b style="font:900 10px/1 var(--mono,monospace);color:${on ? "#2ee673" : "#5ee0ff"};">CH${String(i + 1).padStart(2, "0")}</b>
              <span style="font:700 9.5px/1.1 var(--sans,system-ui);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;">${esc(c ? c.name : "")}</span>
            </button>`;
          }).join("")}
        </div>
      </div>`;
    const close = () => ov.remove();
    ov.addEventListener("click", e => { if (e.target === ov) close(); });
    const clBtn = ov.querySelector("[data-cabclose]");
    if (clBtn) clBtn.addEventListener("click", close);
    ov.querySelectorAll("[data-cabch]").forEach(btn => {
      btn.addEventListener("click", () => {
        T.cable.inCh = +btn.dataset.cabch || 0;
        close();
        renderToolsScreen();
      });
    });
    document.body.appendChild(ov);
  }

  function renderCableView() {
    const cab = T.cable;
    const chObj = S.ch[cab.inCh] || S.ch[0];
    const sigLv = cab.loopActive ? clamp((chObj._lv || 0.65), 0.15, 0.96) : clamp(chObj._lv || 0.04, 0, 1);
    const sigDb = cab.loopActive ? (chObj._in > -55 ? chObj._in : -19.5) : (chObj._in || -60);
    const detected = cab.loopActive && sigDb > -40;

    const pinSpecs = {
      "XLR-3 BAL": [
        { num: "1", title: "PIN 1 · GND / SHIELD", col: "#8ea7c2", note: "Şase / Ekranlama (Toprak). Kopuksa 50Hz dip gürültüsü oluşur." },
        { num: "2", title: "PIN 2 · HOT (+)",      col: "#ff5460", note: "Pozitif canlı sinyal hattı. Pin 3 ile yer değişirse faz 180° ters döner." },
        { num: "3", title: "PIN 3 · COLD (−)",     col: "#1ec8ff", note: "Negatif balanslı dönüş hattı. Kısa devrede seviye -6 dB düşer." }
      ],
      "TRS BAL": [
        { num: "T", title: "TIP · HOT (+) / SOL",  col: "#ff5460", note: "Balanslı mono (+) veya Stereo Sol (L) kanal." },
        { num: "R", title: "RING · COLD (−) / SAĞ",col: "#1ec8ff", note: "Balanslı mono (−) veya Stereo Sağ (R) kanal." },
        { num: "S", title: "SLEEVE · GND / SHIELD",col: "#8ea7c2", note: "Ortak toprak / ekranlama." }
      ],
      "TS INST": [
        { num: "T", title: "TIP · SİNYAL (+)",     col: "#ff9f1c", note: "Balanssız enstrüman (Gitar / Klavye / Bağlama) canlı uç." },
        { num: "S", title: "SLEEVE · GND / SHIELD",col: "#8ea7c2", note: "Toprak ekranlama. Uzun mesafede mutlaka DI-Box kullanın." }
      ]
    };
    const pins = pinSpecs[cab.type] || pinSpecs["XLR-3 BAL"];

    const tm = getToolsMixerMeta();
    const chLim = Math.min(S.ch.length, tm.id === "qu24" ? 24 : (tm.id === "x32" ? 32 : 16));
    return `
      <div class="tl-cab-grid">
        <div class="tl-card">
          <div class="tl-ch">
            <div class="tl-ctitle">🔌 GERÇEK LOOPBACK HAT TESTİ (${tm.lbl} OSİLATÖR → GİRİŞ)</div>
            <span class="tl-badge ${detected ? "ok" : (cab.loopActive ? "am" : "cy")}">${detected ? "✓ SİNYAL DOĞRULANDI" : (cab.loopActive ? "TEST AKTİF" : "HAZIR")}</span>
          </div>

          <div class="tl-loop-desc">
            Test etmek istediğiniz kabloyu seçili <b>${tm.id === "qu24" ? "MIX OUT" : "AUX OUT (BUS)"}</b> çıkışından seçili <b>GİRİŞ (CH)</b> kanalına bağlayın ve <b>1 kHz TEST BAŞLAT</b> butonuna dokunun.
          </div>

          <div class="tl-loop-row">
            <div class="tl-loop-box">
              <small>1) TEST TONU ÇIKIŞI (1 kHz · −20 dBFS)</small>
              <div class="tl-loop-btns">
                ${tm.dests.map(d => `
                  <button type="button" class="${cab.outDest === d ? "on" : ""}" data-tlact="cab-dest" data-val="${d}">${d.replace("MAIN ", "")}</button>
                `).join("")}
              </div>
            </div>
            <div class="tl-loop-box">
              <small>2) DÖNÜŞ GİRİŞ KANALI (CH01–CH${String(chLim).padStart(2, "0")})</small>
              <button type="button" class="tl-loop-sel" data-tlact="cab-pick-ch" style="display:flex;align-items:center;justify-content:space-between;text-align:left;cursor:pointer;">
                <span>CH${String(cab.inCh + 1).padStart(2, "0")} · ${esc(chObj ? chObj.name : "")}</span>
                <span>▾</span>
              </button>
            </div>
          </div>

          <div class="tl-loop-meter-card ${detected ? "ok" : ""}">
            <div class="tl-lm-top">
              <span>DÖNÜŞ SİNYALİ: <b>CH${String(cab.inCh + 1).padStart(2, "0")} · ${esc(chObj.name)}</b></span>
              <b id="tlLoopDb">${sigDb <= -58 ? "-∞ dB" : (sigDb.toFixed(1) + " dB")}</b>
            </div>
            <div class="tl-mbar" style="height:18px"><i id="tlLoopBar" style="width:${Math.round(sigLv * 100)}%"></i></div>
            <div class="tl-lm-stat" id="tlLoopStat">
              ${detected ? "✓ Hat sağlam — 1 kHz test sinyali dönüş kanalında algılandı!" : (cab.loopActive ? "Test tonu gönderiliyor... Kabloyu ve kanal kazancını (Gain) kontrol edin." : "Test kapalı — Başlatmak için aşağıdaki butona dokunun.")}
            </div>
          </div>

          <button type="button" class="tl-metal-pwr ${cab.loopActive ? "on" : ""}" data-tlact="cab-loop-toggle" style="width:100%;height:42px;justify-content:center">
            <i></i>${cab.loopActive ? "■ 1 kHz HAT TESTİNİ DURDUR" : "▶ 1 kHz LOOPBACK HAT TESTİNİ BAŞLAT"}
          </button>
        </div>

        <div class="tl-card">
          <div class="tl-ch">
            <div class="tl-ctitle">📘 XLR / TRS / TS PİN BAĞLANTI &amp; ARIZA REHBERİ</div>
            <span class="tl-badge ok">${cab.type}</span>
          </div>

          <div class="tl-seg3">
            ${["XLR-3 BAL", "TRS BAL", "TS INST"].map(tp => `
              <button type="button" class="${cab.type === tp ? "on" : ""}" data-tlact="cab-type" data-val="${tp}">${tp}</button>
            `).join("")}
          </div>

          <div class="tl-cab-pins">
            ${pins.map(p => `
              <div class="tl-pin-card" style="--pc:${p.col}">
                <span class="tl-pin-num">${p.num}</span>
                <div class="tl-pin-lbl">
                  <b>${p.title}</b>
                  <small>${p.note}</small>
                </div>
              </div>
            `).join("")}
          </div>

          <div class="tl-trouble-box">
            <b>HIZLI SAHNE ARIZA İPUÇLARI</b>
            <ul>
              <li><b>50/60 Hz Vızıltı (Hum):</b> Pin 1 kopuk veya toprak döngüsü → DI-Box <i>GND LIFT</i> açın.</li>
              <li><b>İnce / Boş Ses:</b> Pin 2 ve Pin 3 ters bağlanmış → Kanal PREAMP'tan <b>Ø 180°</b> deneyin.</li>
              <li><b>+48V Çalışmıyor:</b> Balanslı 3 uçtan biri kopuk — TS kablo Phantom taşımaz.</li>
            </ul>
          </div>
        </div>
      </div>`;
  }

  /* ---------------- Ana Render & Olay Bağlama ---------------- */
  function renderToolsScreen() {
    const host = $("toolsScreen");
    if (!host) return;

    let bodyHtml = "";
    if (T.activeTab === "rta") bodyHtml = renderRtaProView();
    else if (T.activeTab === "rtaafs") bodyHtml = renderRtaAfsView();
    else if (T.activeTab === "siggen") bodyHtml = renderSigGenView();
    else if (T.activeTab === "recorder") bodyHtml = renderRecorderView();
    else bodyHtml = renderCableView();

    host.innerHTML = `
      <aside class="tl-rail-top rail" id="tlRailTop"></aside>
      <aside class="tl-rail-bot rail" id="tlRailBot"></aside>
      <div class="tl-center" id="tlCenter">${bodyHtml}</div>
    `;

    syncLeftRails();
    bindToolsEvents();
    startToolsAnimLoop();
  }

  function handleAction(el) {
    const act = el.dataset.tlact;
    const val = el.dataset.val;
    const id = el.dataset.id;
    if (!act) return;

    const rta = T.rta, fb = T.feedback, sg = T.siggen, rec = T.recorder, ply = T.player, cab = T.cable;

    switch (act) {
      /* RTA & AFS */
      case "rta-viewmode":
        if (NG.RtaEngine) {
          const appEl = $("app");
          const isPhone = !!(appEl && appEl.classList.contains("is-phone"));
          const cur = NG.RtaEngine.cfg.mode || "both";
          if (isPhone) {
            NG.RtaEngine.cfg.mode = cur === "spec" ? "bar" : "spec";
          } else {
            NG.RtaEngine.cfg.mode = cur === "both" ? "bar" : (cur === "bar" ? "spec" : "both");
          }
          if (NG.RtaEngine.saveCfg) NG.RtaEngine.saveCfg();
        }
        break;
      case "rta-setmode":
        if (NG.RtaEngine && (val === "bar" || val === "spec" || val === "both")) {
          NG.RtaEngine.cfg.mode = val;
          if (NG.RtaEngine.saveCfg) NG.RtaEngine.saveCfg();
        }
        break;
      case "rta-sens":
        if (NG.RtaEngine && (val === "LOW" || val === "MED" || val === "HIGH")) {
          NG.RtaEngine.cfg.sensitivity = val;
          if (NG.RtaEngine.saveCfg) NG.RtaEngine.saveCfg();
        }
        break;
      case "rta-sens-cycle":
        if (NG.RtaEngine) {
          const cur = NG.RtaEngine.cfg.sensitivity || "MED";
          NG.RtaEngine.cfg.sensitivity = cur === "LOW" ? "MED" : (cur === "MED" ? "HIGH" : "LOW");
          if (NG.RtaEngine.saveCfg) NG.RtaEngine.saveCfg();
        }
        break;
      case "rta-pos-toggle":
        if (NG.RtaEngine) {
          NG.RtaEngine.cfg.pos = NG.RtaEngine.cfg.pos === "PRE" ? "POST" : "PRE";
          if (NG.G) NG.G.rtaPost = (NG.RtaEngine.cfg.pos === "POST");
          if (NG.MixerBridge && NG.MixerBridge.setRtaPos) NG.MixerBridge.setRtaPos(NG.RtaEngine.cfg.pos === "POST");
          if (NG.RtaEngine.saveCfg) NG.RtaEngine.saveCfg();
        }
        break;
      case "rta-cfg":
        if (NG.RtaEngine && NG.RtaEngine.openSettings) NG.RtaEngine.openSettings();
        return;
      case "rta-speed": rta.speed = val; break;
      case "rta-pkhold": rta.peakHold = !rta.peakHold; break;
      case "rta-freeze": rta.freeze = !rta.freeze; break;
      case "fb-toggle":
        fb.enabled = !fb.enabled;
        pushAfsToConsole();
        break;
      case "fb-target":
        fb.target = val;
        pushAfsToConsole();
        if (NG.MixerBridge && typeof NG.MixerBridge.setRtaSource === "function") {
          const isBus = String(val || "").startsWith("bus:");
          NG.MixerBridge.setRtaSource(isBus ? "bus" : "main", isBus ? (+val.split(":")[1] || 0) : 0);
        }
        break;
      case "fb-sel":
        fb.selectedSlot = Number(id);
        break;
      case "fb-lock": {
        const f = fb.filters.find(x => x.id === Number(id));
        if (f) f.locked = !f.locked;
        break;
      }
      case "fb-gain-step": {
        const f = fb.filters.find(x => x.id === fb.selectedSlot);
        if (f && f.active) {
          f.gain = clamp(f.gain + Number(el.dataset.d || 0), -15, 0);
          pushAfsToConsole();
        }
        break;
      }
      case "fb-del-one": {
        const f = fb.filters.find(x => x.id === Number(id));
        if (f && !f.locked) { f.active = false; f.hz = 0; f.gain = 0; pushAfsToConsole(); }
        break;
      }
      case "fb-cut-peak": {
        const slot = fb.filters.find(f => !f.active) || fb.filters.find(f => !f.locked);
        if (slot) {
          slot.active = true;
          slot.hz = Math.round(rta.lastPeakHz || 1920);
          slot.q = 10.0;
          slot.gain = fb.stepDb;
          fb.selectedSlot = slot.id;
          fb.enabled = true;
          pushAfsToConsole();
        }
        break;
      }
      case "fb-clear":
        fb.filters.forEach(f => { if (!f.locked) { f.active = false; f.hz = 0; f.gain = 0; } });
        pushAfsToConsole();
        break;

      /* SIG GEN */
      case "sg-toggle": sg.on = !sg.on; syncSigGen(); break;
      case "sg-wave": sg.wave = val; syncSigGen(); break;
      case "sg-outmode": sg.outMode = val; syncSigGen(); break;
      case "sg-dest": sg.target = val; syncSigGen(); break;
      case "sg-hz":
        sg.freqHz = clamp(Number(val) || 1000, 20, 20000);
        if (sg.wave === "PINK" || sg.wave === "WHITE" || sg.wave === "SWEEP") sg.wave = "SINE";
        syncSigGen();
        break;
      case "sg-nudge-db":
        sg.levelDbfs = clamp(sg.levelDbfs + Number(el.dataset.d || 0), -60, 0);
        syncSigGen();
        break;
      case "sg-preset":
        sg.wave = el.dataset.wave || "SINE";
        sg.freqHz = Number(el.dataset.hz || 1000);
        sg.levelDbfs = Number(el.dataset.db || -20);
        sg.on = true;
        syncSigGen();
        break;

      /* PLAYER & TÖREN KİLİDİ & 18-CH VIRTUAL SOUNDCHECK */
      case "ply-safe": {
        const now = Date.now();
        if (ply.ceremonySafe && ply.playing) {
          if (now >= (ply.armUnlockUntil || 0)) {
            ply.armUnlockUntil = now + 2600;
            setTimeout(() => { if ($("app") && $("app").dataset.screen === "tools") renderToolsScreen(); }, 2700);
            break;
          }
          ply.armUnlockUntil = 0;
        }
        ply.ceremonySafe = !ply.ceremonySafe;
        ply.armStopUntil = 0;
        if (ply.ceremonySafe) { ply.loop = false; ply.autoplayNext = false; ply.gainDb = -3.0; }
        break;
      }
      case "ply-safe-mic": ply.autoMutePodium = !ply.autoMutePodium; break;
      case "ply-restore-tog": ply.autoRestoreMics = !ply.autoRestoreMics; break;
      case "ply-mutech": {
        const monoLim = Math.max(1, Math.min(S.ch.length, NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16));
        const ci = clamp(Number(val) | 0, 0, monoLim - 1);
        if (!Array.isArray(ply.muteChannels)) ply.muteChannels = [];
        const pos = ply.muteChannels.indexOf(ci);
        if (pos >= 0) ply.muteChannels.splice(pos, 1);
        else ply.muteChannels.push(ci);
        ply.muteChannels.sort((a, b) => a - b);
        break;
      }
      case "ply-mutech-preset": {
        const monoLim = Math.max(1, Math.min(S.ch.length, NG.getMixerCaps ? NG.getMixerCaps().monoCh : 16));
        if (val === "mics") ply.muteChannels = [0, 1, 2, 3];
        else if (val === "all") ply.muteChannels = Array.from({ length: monoLim }, (_, i) => i);
        else ply.muteChannels = [];
        break;
      }
      case "vsc-all": {
        const now = Date.now();
        if (ply.armVscMode !== val || now >= (ply.armVscUntil || 0)) {
          ply.armVscMode = val;
          ply.armVscUntil = now + 3000;
          setTimeout(() => { if ($("app") && $("app").dataset.screen === "tools") renderToolsScreen(); }, 3100);
          break;
        }
        ply.armVscMode = "";
        ply.armVscUntil = 0;
        const isUsb = val === "usb";
        if (Array.isArray(S.ch)) S.ch.forEach(c => { c.src = isUsb ? "USB B" : "LOCAL XLR"; });
        if (NG.MixerBridge && typeof NG.MixerBridge.setAllChannelsInputSource === "function") {
          NG.MixerBridge.setAllChannelsInputSource(isUsb);
        }
        if (typeof NG.renderAll === "function") NG.renderAll();
        break;
      }
      case "ply-srcmode": ply.sourceMode = val; break;
      case "ply-pick-file": { const inp = $("tlLocalFileInput"); if (inp) inp.click(); return; }
      case "ply-toggle-url": ply.showUrlBox = !ply.showUrlBox; break;
      case "ply-add-url": {
        const inp = $("tlNetUrlIn");
        const url = (inp ? inp.value : "").trim();
        if (url && /^https?:\/\//i.test(url)) {
          const fname = decodeURIComponent(url.split("/").pop().split("?")[0] || "Ag_Ses_Akisi");
          const newId = "cue-net-" + Date.now();
          ply.cues.unshift({ id: newId, title: fname, dur: "--:--", sec: 180, fmt: "HTTP", src: "NETWORK", url });
          ply.activeCueId = newId;
          ply.sourceMode = "NETWORK";
          ply.showUrlBox = false;
          ply.urlDraft = "";
        }
        break;
      }
      case "ply-toggle":
        if (ply.ceremonySafe && ply.playing) break; // Tören kilidi: çalarken el çarpmasıyla pause engelli
        ply.playing = !ply.playing;
        ply.armStopUntil = 0;
        syncMediaPlayback();
        break;
      case "ply-stop": {
        const now = Date.now();
        if (ply.ceremonySafe && ply.playing) {
          if (now >= (ply.armStopUntil || 0)) {
            ply.armStopUntil = now + 2600;
            setTimeout(() => { if ($("app") && $("app").dataset.screen === "tools") renderToolsScreen(); }, 2700);
            break;
          }
        }
        ply.armStopUntil = 0;
        ply.armUnlockUntil = 0;
        ply.playing = false;
        ply.posSec = 0;
        if (mediaEl.src) mediaEl.currentTime = 0;
        syncMediaPlayback();
        break;
      }
      case "ply-prev": {
        if (ply.ceremonySafe) break;
        const idx = ply.cues.findIndex(c => c.id === ply.activeCueId);
        ply.activeCueId = ply.cues[(idx - 1 + ply.cues.length) % ply.cues.length].id;
        ply.posSec = 0; syncMediaPlayback();
        break;
      }
      case "ply-next": {
        if (ply.ceremonySafe) break;
        const idx = ply.cues.findIndex(c => c.id === ply.activeCueId);
        ply.activeCueId = ply.cues[(idx + 1) % ply.cues.length].id;
        ply.posSec = 0; syncMediaPlayback();
        break;
      }
      case "ply-select":
        if (ply.ceremonySafe) break;
        ply.activeCueId = id; ply.posSec = 0; ply.playing = true; syncMediaPlayback();
        break;
      case "ply-loop": if (!ply.ceremonySafe) ply.loop = !ply.loop; break;
      case "ply-auto": if (!ply.ceremonySafe) ply.autoplayNext = !ply.autoplayNext; break;
      case "ply-gain":
        if (!ply.ceremonySafe) { ply.gainDb = clamp(ply.gainDb + Number(el.dataset.d || 0), -24, 12); syncMediaPlayback(); }
        break;
      case "rec-select": rec.selectedId = id; break;
      case "take-load": {
        const tr = getSelectedTrack();
        if (tr) {
          const cid = "cue-take-" + tr.id;
          if (!ply.cues.some(c => c.id === cid)) {
            ply.cues.unshift({ id: cid, title: tr.name + "." + (tr.fmt || "webm").toLowerCase(), dur: tr.dur, sec: 120, fmt: tr.fmt, src: "LOCAL", url: tr.url || "" });
          }
          ply.activeCueId = cid; ply.posSec = 0; ply.playing = true; syncMediaPlayback();
        }
        break;
      }
      case "take-del":
        if (rec.tracks.length > 1) { rec.tracks = rec.tracks.filter(t => t.id !== rec.selectedId); rec.selectedId = rec.tracks[0].id; }
        break;

      /* LOOPBACK HAT / KABLO */
      case "cab-type": cab.type = val; break;
      case "cab-pick-ch":
        openCabChannelPicker();
        return;
      case "cab-dest":
        cab.outDest = val;
        if (cab.loopActive && NG.MixerBridge && NG.MixerBridge.setOscillator) {
          NG.MixerBridge.setOscillator({ on: true, wave: "SINE", freqHz: 1000, levelDbfs: -20, target: cab.outDest });
        }
        break;
      case "cab-loop-toggle":
        cab.loopActive = !cab.loopActive;
        if (NG.MixerBridge && NG.MixerBridge.setOscillator) {
          NG.MixerBridge.setOscillator({ on: cab.loopActive, wave: "SINE", freqHz: 1000, levelDbfs: -20, target: cab.outDest });
        }
        break;

      /* TOOLS TEST / SES DURDUR (MAIN LR'ye dokunmaz; Tören Kilidi açıkken marşı kesmez) */
      case "tl-stop-tools":
        sg.on = false;
        cab.loopActive = false;
        syncSigGen();
        if (NG.MixerBridge && NG.MixerBridge.setOscillator) NG.MixerBridge.setOscillator({ on: false });
        if (!ply.ceremonySafe) {
          ply.playing = false;
          ply.posSec = 0;
          if (mediaEl.src) mediaEl.currentTime = 0;
          syncMediaPlayback();
        }
        break;
    }

    renderToolsScreen();
  }

  function bindToolsEvents() {
    const host = $("toolsScreen");
    if (!host) return;
    host.querySelectorAll("[data-tltab]").forEach(btn => btn.addEventListener("click", () => {
      T.activeTab = btn.dataset.tltab;
      renderToolsScreen();
    }));
    host.querySelectorAll("[data-tlact]").forEach(el => el.addEventListener("click", e => {
      e.stopPropagation();
      handleAction(el);
    }));

    const fileInp = $("tlLocalFileInput");
    if (fileInp) {
      fileInp.addEventListener("change", e => {
        Array.from(e.target.files || []).forEach((f, idx) => {
          const url = URL.createObjectURL(f);
          const ext = (f.name.split(".").pop() || "AUDIO").toUpperCase();
          const newId = "cue-loc-" + Date.now() + "-" + idx;
          T.player.cues.unshift({ id: newId, title: f.name, dur: "--:--", sec: 180, fmt: ext, src: "LOCAL", url });
          if (idx === 0 && !T.player.ceremonySafe) { T.player.activeCueId = newId; T.player.posSec = 0; T.player.playing = true; }
        });
        syncMediaPlayback();
        renderToolsScreen();
      });
    }

    const freqSl = $("tlSgFreqSlider");
    if (freqSl) {
      freqSl.addEventListener("input", () => {
        T.siggen.freqHz = logPosToHz(+freqSl.value);
        const fv = $("tlSgFreqVal");
        if (fv && T.siggen.wave !== "PINK" && T.siggen.wave !== "WHITE") fv.textContent = fmtHz(T.siggen.freqHz);
        if (activeNode && activeNode.frequency && audioCtx) activeNode.frequency.setTargetAtTime(T.siggen.freqHz, audioCtx.currentTime, 0.02);
        if ((T.siggen.outMode === "XR18" || T.siggen.outMode === "BOTH") && NG.MixerBridge && NG.MixerBridge.setOscillator) {
          NG.MixerBridge.setOscillator({ freqHz: T.siggen.freqHz });
        }
      });
    }

    const lvlSl = $("tlSgLvlSlider");
    if (lvlSl) {
      lvlSl.addEventListener("input", () => {
        T.siggen.levelDbfs = +lvlSl.value;
        const lv = $("tlSgLvlVal");
        if (lv) lv.textContent = `${T.siggen.levelDbfs} dBFS`;
        if (gainNode && audioCtx) gainNode.gain.setTargetAtTime(Math.pow(10, T.siggen.levelDbfs / 20) * 0.32, audioCtx.currentTime, 0.02);
        if ((T.siggen.outMode === "XR18" || T.siggen.outMode === "BOTH") && NG.MixerBridge && NG.MixerBridge.setOscillator) {
          NG.MixerBridge.setOscillator({ levelDbfs: T.siggen.levelDbfs });
        }
      });
    }

    const seek = $("tlPlySeek");
    if (seek) {
      seek.addEventListener("click", e => {
        if (T.player.ceremonySafe) return;
        const rect = seek.getBoundingClientRect();
        if (!rect.width) return;
        const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
        const cue = getActiveCue();
        T.player.durSec = cue ? cue.sec : 160;
        T.player.posSec = Math.round(ratio * T.player.durSec);
        if (mediaEl.src && isFinite(mediaEl.duration)) mediaEl.currentTime = ratio * mediaEl.duration;
        updateLiveDom();
      });
    }
  }

  /* ---------------- 30fps Canlı RTA, SigGen Dalga & Loopback Animasyon Motoru ---------------- */
  let animRaf = 0;
  let tlLastTs = 0;
  let rtaBarGrad = null, rtaBarGradH = 0, rtaBarGradCtx = null;
  let lastFreezeSig = "";
  const RTA_N = 64;
  const rtaCur = new Float32Array(RTA_N).fill(0.05);
  const rtaPeak = new Float32Array(RTA_N).fill(0.05);

  function prepCanvas(cv) {
    const cw = cv.clientWidth, ch = cv.clientHeight;
    if (cw < 10 || ch < 10) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(cw * dpr), h = Math.round(ch * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W: cw, H: ch };
  }

  function stopToolsAnimLoop() {
    if (animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
    if (NG.MetersUtility && NG.MetersUtility.stopMetersLoop) NG.MetersUtility.stopMetersLoop();
  }
  NG.stopToolsAnim = stopToolsAnimLoop;

  function startToolsAnimLoop() {
    const appEl = $("app");
    if (animRaf || !appEl || appEl.dataset.screen !== "tools") return;
    lastFreezeSig = "";
    const step = (now) => {
      const app = $("app");
      if (!app || app.dataset.screen !== "tools") {
        animRaf = 0;
        return;
      }
      animRaf = requestAnimationFrame(step);
      if (now - tlLastTs < 33) return;
      tlLastTs = now;
      const t = now * 0.001;

      const rtaProCv = $("tlRtaProCanvas");
      if (rtaProCv) drawRtaProCanvas(rtaProCv);

      const rtaCv = $("tlRtaCanvas");
      if (rtaCv) drawRtaCanvas(rtaCv, t);

      const sgCv = $("tlSgWaveCanvas");
      if (sgCv) drawSigGenWave(sgCv, t);
    };
    animRaf = requestAnimationFrame(step);
  }

  function drawRtaProCanvas(cv) {
    const g = prepCanvas(cv);
    if (!g || !NG.RtaEngine) return;
    const { ctx, W, H } = g;
    const eng = NG.RtaEngine;
    const appEl = $("app");
    const isPhone = !!(appEl && appEl.classList.contains("is-phone"));
    const rawMode = eng.cfg.mode || "both";
    const mode = (isPhone && rawMode === "both") ? "bar" : rawMode;
    const res = mode === "spec"
      ? eng.drawStereoSpec("toolsRtaPro", ctx, W, H, performance.now(), { freeze: T.rta.freeze })
      : (mode === "both" && eng.drawSplitRtaAndSpec
          ? eng.drawSplitRtaAndSpec("toolsRtaPro", ctx, W, H, performance.now(), { freeze: T.rta.freeze })
          : eng.draw("toolsRtaPro", ctx, W, H, performance.now(), { forceMode: "bar", freeze: T.rta.freeze, drawGrid: true, drawAxes: true }));

    T.rta.lastPeakHz = res.peakHz;
    T.rta.lastPeakDb = res.peakDb;
    const pkEl = $("tlRtaProPeak");
    if (pkEl) pkEl.textContent = `PEAK: ${fmtHz(res.peakHz)} (${res.peakDb.toFixed(1)} dB)`;
    const srcEl = $("tlRtaProSrc");
    if (srcEl && eng.getActiveSourceLabel) {
      const want = `KANAL: ${eng.getActiveSourceLabel()}`;
      if (srcEl.textContent !== want) srcEl.textContent = want;
    }
  }

  function drawRtaCanvas(cv, t) {
    const g = prepCanvas(cv);
    if (!g) return;
    const { ctx, W, H } = g;
    const rta = T.rta, fb = T.feedback;

    if (rta.freeze) {
      const fSig = `${W}x${H}|${rta.peakHold}|${fb.enabled}|${fb.filters.map(f => f.active ? f.hz + '/' + f.gain : '').join(',')}`;
      if (fSig === lastFreezeSig) return;
      lastFreezeSig = fSig;
    } else {
      lastFreezeSig = "";
    }

    ctx.clearRect(0, 0, W, H);
    // Yatay dB ızgarası
    ctx.strokeStyle = "rgba(32, 52, 74, 0.5)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      const y = (H / 5) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    const br = NG.MixerBridge;
    const lm = (br && br.mode === "udp" && br.connected && br.meters && br.meters.live) ? br.meters : null;
    const isDemo = !lm && typeof NG.isDemoActive === "function" && NG.isDemoActive();
    const smooth = rta.speed === "AVG" ? 0.14 : 0.42;

    let maxV = 0, maxI = 28;
    for (let i = 0; i < RTA_N; i++) {
      const f = 20 * Math.pow(1000, i / (RTA_N - 1));
      if (!rta.freeze) {
        let tgt = 0;
        if (lm) {
          const rStart = Math.min(99, Math.floor((i / RTA_N) * 100));
          const rEnd = Math.min(100, Math.max(rStart + 1, Math.floor(((i + 1) / RTA_N) * 100)));
          let binDb = -90;
          for (let ri = rStart; ri < rEnd; ri++) {
            if (lm.rta[ri] > binDb) binDb = lm.rta[ri];
          }
          tgt = binDb <= -89 ? 0 : clamp((binDb + 82) / 58, 0.02, 1.0);
        } else if (isDemo) {
          // Gerçekçi sahne spektrumu (yana kaymayan, yerinde dikey sıçrayan müzik + hafif 2.0 kHz feedback tepe)
          const logF = Math.log10(f);
          const kickP = Math.pow(Math.max(0, Math.sin(t * 6.2)), 6) * 0.30;
          const voxP = (0.5 + 0.5 * Math.sin(t * 2.9) * Math.cos(t * 1.7)) * 0.22;
          const sub = Math.exp(-Math.pow((logF - 1.82) / 0.17, 2)) * (0.26 + kickP);
          const mid = Math.exp(-Math.pow((logF - 2.65) / 0.38, 2)) * (0.36 + voxP);
          const ring = Math.exp(-Math.pow((i - 42) / 1.4, 2)) * (0.28 + 0.10 * Math.sin(t * 2.2));
          const seed = (((i * 2654435761) >>> 0) % 1000) / 1000;
          const jitter = (Math.random() - 0.38) * 0.12 + Math.sin(t * (3.2 + seed * 5.2) + seed * 17) * 0.05;
          tgt = clamp(0.08 + sub + mid + ring + jitter, 0.04, 0.95);
        }
        // Aktif AFS notch filtreleri spektrumda gerçekten keser
        if (fb.enabled) {
          fb.filters.forEach(flt => {
            if (!flt.active || !flt.hz) return;
            const oct = Math.log2(f / flt.hz);
            const cut = Math.exp(-0.5 * Math.pow(oct / (1 / Math.max(4, flt.q || 10)), 2)) * (Math.abs(flt.gain) / 28);
            tgt = Math.max(0.03, tgt - cut);
          });
        }
        rtaCur[i] += (tgt - rtaCur[i]) * smooth;
        if (rtaCur[i] > rtaPeak[i]) rtaPeak[i] = rtaCur[i];
        else rtaPeak[i] = Math.max(rtaCur[i], rtaPeak[i] - (rta.peakHold ? 0.0025 : 0.04));
      }
      if (rtaCur[i] > maxV) { maxV = rtaCur[i]; maxI = i; }
    }

    const bw = W / RTA_N;
    if (!rtaBarGrad || rtaBarGradH !== H || rtaBarGradCtx !== ctx) {
      rtaBarGrad = ctx.createLinearGradient(0, H, 0, 14);
      rtaBarGrad.addColorStop(0.00, "rgba(30, 200, 255, 0.82)");
      rtaBarGrad.addColorStop(0.56, "rgba(46, 230, 115, 0.86)");
      rtaBarGrad.addColorStop(0.76, "rgba(255, 208, 38, 0.90)");
      rtaBarGrad.addColorStop(0.88, "rgba(255, 159, 28, 0.94)");
      rtaBarGrad.addColorStop(0.96, "rgba(255, 59, 71, 0.98)");
      rtaBarGradH = H;
      rtaBarGradCtx = ctx;
    }
    const barGrad = rtaBarGrad;
    for (let i = 0; i < RTA_N; i++) {
      const v = rtaCur[i];
      const bh = v * (H - 14);
      const x = i * bw + 1;
      const w = Math.max(2, bw - 2);
      ctx.fillStyle = barGrad;
      ctx.fillRect(x, H - bh, w, bh);
      if (rta.peakHold) {
        const py = H - rtaPeak[i] * (H - 14);
        ctx.fillStyle = rtaPeak[i] >= 0.84 ? "#ff5a67" : (rtaPeak[i] >= 0.68 ? "#ffb84d" : "#7ee6ff");
        ctx.fillRect(x, py - 2, w, 2);
      }
    }

    // Aktif 6-Bant AFS Notch Eğrisi (Kırmızı bindirme)
    if (fb.enabled) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 3) {
        const f = 20 * Math.pow(1000, x / W);
        let notchDb = 0;
        fb.filters.forEach(flt => {
          if (!flt.active || !flt.hz) return;
          const oct = Math.log2(f / flt.hz);
          notchDb += flt.gain * Math.exp(-0.5 * Math.pow(oct / (1 / Math.max(4, flt.q || 10)), 2));
        });
        const y = 18 - (notchDb / 15) * (H * 0.42);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "#ff5460";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    rta.lastPeakHz = Math.round(20 * Math.pow(1000, maxI / (RTA_N - 1)));
    rta.lastPeakDb = -60 + maxV * 58;
    const pill = $("tlRtaPeakPill");
    if (pill) pill.textContent = `PEAK: ${fmtHz(rta.lastPeakHz)} (${rta.lastPeakDb.toFixed(1)} dB)`;
  }

  function drawSigGenWave(cv, t) {
    const g = prepCanvas(cv);
    if (!g) return;
    const { ctx, W, H } = g;
    const sg = T.siggen;
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(32, 52, 74, 0.5)";
    ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();

    const amp = sg.on ? clamp((sg.levelDbfs + 60) / 60, 0.12, 1) * (H * 0.4) : 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 2) {
      let y = H / 2;
      if (sg.on) {
        if (sg.wave === "PINK" || sg.wave === "WHITE") {
          const n = Math.sin(x * 0.9 + t * 40) * Math.cos(x * 2.1 - t * 27);
          y = H / 2 + n * amp * (sg.wave === "PINK" ? 0.78 : 0.95);
        } else {
          const cyc = clamp(Math.log10(Math.max(20, sg.freqHz)) * 2.2, 1.5, 10);
          y = H / 2 + Math.sin((x / W) * Math.PI * 2 * cyc - t * 8) * amp;
        }
      }
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = sg.on ? "#2ee673" : "#3a526b";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function updateLiveDom() {
    const app = $("app");
    if (!app || app.dataset.screen !== "tools") return;
    const rec = T.recorder, ply = T.player, cue = getActiveCue();
    if ($("tlRecClock")) $("tlRecClock").textContent = fmtTime(rec.elapsedSec);
    if ($("tlRecBarL")) $("tlRecBarL").style.width = `${Math.round(rec.levelL * 100)}%`;
    if ($("tlRecBarR")) $("tlRecBarR").style.width = `${Math.round(rec.levelR * 100)}%`;
    if ($("tlRecPkL")) $("tlRecPkL").style.left = `${Math.min(98, Math.round(rec.peakHoldL * 100))}%`;
    if ($("tlRecPkR")) $("tlRecPkR").style.left = `${Math.min(98, Math.round(rec.peakHoldR * 100))}%`;
    if ($("tlRecDbL")) $("tlRecDbL").textContent = rec.levelL > 0.02 ? (20 * Math.log10(rec.levelL)).toFixed(1) : "-∞";
    if ($("tlRecDbR")) $("tlRecDbR").textContent = rec.levelR > 0.02 ? (20 * Math.log10(rec.levelR)).toFixed(1) : "-∞";
    if ($("tlPlyTime") && cue) $("tlPlyTime").textContent = `${fmtTime(ply.posSec)} / ${cue.dur}`;
    const pct = ply.durSec > 0 ? clamp((ply.posSec / ply.durSec) * 100, 0, 100) : 0;
    if ($("tlPlyFill")) $("tlPlyFill").style.width = `${pct.toFixed(1)}%`;
    if ($("tlPlyDot")) $("tlPlyDot").style.left = `${pct.toFixed(1)}%`;
  }

  setInterval(() => {
    const rec = T.recorder, ply = T.player;
    const app = $("app");
    const onTools = !!(app && app.dataset.screen === "tools");
    if (!onTools && rec.state !== "recording" && !ply.playing) return;
    const cue = getActiveCue();
    if (rec.state === "recording") {
      rec.elapsedSec += 1;
      rec.levelL = clamp(0.42 + Math.random() * 0.44, 0.05, 0.94);
      rec.levelR = clamp(0.38 + Math.random() * 0.46, 0.05, 0.94);
      rec.peakHoldL = Math.max(rec.peakHoldL * 0.95, rec.levelL);
      rec.peakHoldR = Math.max(rec.peakHoldR * 0.95, rec.levelR);
    } else {
      rec.levelL = Math.max(0.03, rec.levelL * 0.72);
      rec.levelR = Math.max(0.03, rec.levelR * 0.72);
    }
    if (ply.playing && (!cue || !cue.url)) {
      ply.durSec = cue ? cue.sec : 120;
      ply.posSec += 1;
      if (ply.posSec >= ply.durSec) {
        if (ply.ceremonySafe) { ply.playing = false; ply.posSec = 0; applyCeremonyMicHook(false); renderToolsScreen(); }
        else if (ply.loop) { ply.posSec = 0; }
        else { ply.playing = false; ply.posSec = ply.durSec; }
      }
    }
    updateLiveDom();
  }, 1000);

  NG.renderTools = renderToolsScreen;

  function initToolsObserver() {
    const app = $("app");
    if (!app) return;
    new MutationObserver(() => { if (app.dataset.screen === "tools") renderToolsScreen(); })
      .observe(app, { attributes: true, attributeFilter: ["data-screen"] });
    if (app.dataset.screen === "tools") renderToolsScreen();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initToolsObserver);
  else initToolsObserver();
})();
