/* =========================================================
   NEXTGEN MIX · modules/tools.js
   Touch-Optimized 3-Menu Architecture + Ceremony Safe Mode
   =========================================================
   ARCHITECTURAL INTEGRATION BLUEPRINT (DESKTOP / PYTHON-OSC):
   1. [BACKEND-HOOK: REMOTE_PC_PLAYER]
      - When S.tools.player.sourceMode === "MIXER PC (OSC)", route transport
        commands (play, pause, stop, seek, gain, load_file) over WebSocket/OSC
        to the Python backend running on the mixer-connected PC (pygame/vlc).
   2. [BACKEND-HOOK: CEREMONY_SAFE_AUTO_MUTE]
      - When S.tools.player.ceremonySafe === true and autoMutePodium === true:
        On PLAY start -> send OSC `/ch/01/mix/on 0` (Mute podium mic) &
        `/bus/01/mix/fader` lock. On PLAY stop/ended -> restore podium mic
        (`/ch/01/mix/on 1`) only if `autoRestoreMic` is enabled, or keep muted
        safely until engineer unmutes.
   3. [BACKEND-HOOK: AFS_CONSOLE_PEQ_WRITE]
      - When S.tools.feedback.enabled === true, map active notch filters
        (hz, q, gain) directly to Main LR or Aux Bus PEQ bands via OSC
        (e.g., `/lr/eq/1/f`, `/lr/eq/1/q`, `/lr/eq/1/g` on X32/XR18).
   4. [BACKEND-HOOK: LOOPBACK_CABLE_PROBE]
      - Trigger low-level pulse on assigned Aux Out and read phase/amplitude
        return on Input Ch 1-2 via Python sounddevice/FFT to detect real
        pin continuity, polarity swap (Pin 2/3), and ground short.
   ========================================================= */
(function () {
  "use strict";

  const NG = (window.NG = window.NG || {});
  const S = (window.NGState = window.NGState || NG.state || NG.S || {});

  const $ = (id) => document.getElementById(id);

  const T = (S.tools = S.tools || {
    activeTab: "recorder", // "recorder" | "siggen" | "afscab"
    recorder: {
      armed: true,
      state: "stopped",
      elapsedSec: 0,
      source: "MAIN LR POST",
      format: "WAV 24-bit / 48kHz",
      levelL: 0.24,
      levelR: 0.22,
      peakHoldL: 0.36,
      peakHoldR: 0.34,
      clips: 0,
      freeGb: 148.6,
      selectedId: "rec-3",
      filter: "all",
      tracks: [
        { id: "rec-1", name: "Kultur_Merkezi_Prova", date: "Bugun · 09:40", dur: "14:22", size: "242 MB", fmt: "WAV 48k", tag: "PROVA" },
        { id: "rec-2", name: "Konferans_Ses_Testi", date: "Bugun · 11:15", dur: "06:48", size: "114 MB", fmt: "WAV 48k", tag: "TEST" },
        { id: "rec-3", name: "Ana_Salon_Konser_L", date: "Bugun · 14:05", dur: "42:10", size: "710 MB", fmt: "WAV 48k", tag: "CANLI" },
        { id: "rec-4", name: "Sahne_Arkasi_Mon_Ref", date: "Dun · 19:30", dur: "09:05", size: "153 MB", fmt: "WAV 48k", tag: "MON" }
      ]
    },
    player: {
      sourceMode: "LOCAL DEVICE", // "LOCAL DEVICE" | "MIXER PC (OSC)"
      ceremonySafe: false,        // Tören / Protokol Güvenlik Kilidi
      autoMutePodium: true,       // Marş çalarken Ch 1 kürsü mikrofonunu sustur
      podiumCh: 1,
      playing: false,
      posSec: 0,
      durSec: 77,
      loop: false,
      autoplayNext: false,
      gainDb: -3.0,
      target: "MAIN LR",
      activeCueId: "cue-1",
      cues: [
        { id: "cue-1", title: "Istiklal_Marsi_Orkestra_Resmi.wav", dur: "01:17", sec: 77, fmt: "WAV", url: "" },
        { id: "cue-2", title: "Saygi_Durusu_Ti_Sesi.wav", dur: "01:05", sec: 65, fmt: "WAV", url: "" },
        { id: "cue-3", title: "WalkIn_Lounge_112bpm.mp3", dur: "02:44", sec: 164, fmt: "MP3", url: "" },
        { id: "cue-4", title: "Protocole_Giris_Fanfare.flac", dur: "00:32", sec: 32, fmt: "FLAC", url: "" },
        { id: "cue-5", title: "Sahne_Intro_Video_Audio.mp4", dur: "03:18", sec: 198, fmt: "MP4", url: "" }
      ]
    },
    siggen: {
      on: false,
      wave: "PINK",
      freqHz: 1000,
      levelDbfs: -20,
      target: "MAIN LR"
    },
    feedback: {
      enabled: true,
      mode: "SPEECH",
      autoLearn: true,
      maxFilters: 8,
      stepDb: -6,
      filters: [
        { id: 1, hz: 245, q: 12.0, gain: -6.0, active: true, locked: false },
        { id: 2, hz: 680, q: 16.0, gain: -9.0, active: true, locked: true },
        { id: 3, hz: 1920, q: 14.0, gain: -4.5, active: true, locked: false },
        { id: 4, hz: 3450, q: 18.0, gain: -7.5, active: true, locked: false },
        { id: 5, hz: 0, q: 12.0, gain: 0, active: false, locked: false },
        { id: 6, hz: 0, q: 12.0, gain: 0, active: false, locked: false },
        { id: 7, hz: 0, q: 12.0, gain: 0, active: false, locked: false },
        { id: 8, hz: 0, q: 12.0, gain: 0, active: false, locked: false }
      ],
      selectedSlot: 2
    },
    cable: {
      type: "XLR-3 BAL", // "XLR-3 BAL" | "TRS BAL" | "TS INST"
      selectedPin: 0,
      testing: false,
      pins: [
        { num: "1", title: "GND / SHIELD", note: "Pin 1 -> Pin 1 süreklilik", state: "PASS", ohm: "0.2 Ω" },
        { num: "2", title: "HOT (+ / TIP)", note: "Pin 2 -> Tip sinyal hattı", state: "PASS", ohm: "0.3 Ω" },
        { num: "3", title: "COLD (- / RING)", note: "Pin 3 -> Ring dönüş hattı", state: "PASS", ohm: "0.3 Ω" },
        { num: "S", title: "SHELL / LUG", note: "Gövde izolasyonu (Float)", state: "OPEN", ohm: ">20 MΩ" }
      ]
    }
  });

  // Gerçek HTML5 Yerel/Uzak Medya Oynatıcı (MP3, WAV, FLAC, MP4)
  const mediaEl = document.createElement("audio");
  mediaEl.preload = "metadata";
  mediaEl.addEventListener("timeupdate", () => {
    if (mediaEl.src) {
      T.player.posSec = Math.floor(mediaEl.currentTime || 0);
      if (isFinite(mediaEl.duration) && mediaEl.duration > 0) {
        T.player.durSec = Math.floor(mediaEl.duration);
      }
      updateLiveUi();
    }
  });
  mediaEl.addEventListener("ended", () => {
    // Ceremony Safe aktifse parça bittiği an kesin durdur, loop/autoNext çalıştırma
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
    } else {
      T.player.playing = false;
      renderToolsScreen();
    }
  });

  // [BACKEND-HOOK: CEREMONY_SAFE_AUTO_MUTE]
  function applyCeremonyMicHook(isPlayingNow) {
    const ply = T.player;
    if (!ply.ceremonySafe || !ply.autoMutePodium) return;
    const chIdx = (ply.podiumCh || 1) - 1;
    if (Array.isArray(S.ch) && S.ch[chIdx]) {
      S.ch[chIdx].mute = !!isPlayingNow;
      if (typeof NG.renderAll === "function") NG.renderAll();
    }
    if (NG.MixerBridge && typeof NG.MixerBridge.setMute === "function") {
      NG.MixerBridge.setMute(chIdx, !!isPlayingNow);
    } else if (typeof NG.sendOsc === "function") {
      const chPad = String(ply.podiumCh || 1).padStart(2, "0");
      NG.sendOsc(`/ch/${chPad}/mix/on`, isPlayingNow ? 0 : 1);
    }
  }

  function syncMediaPlayback() {
    const ply = T.player;
    const cue = getActiveCue();
    mediaEl.volume = clamp(Math.pow(10, ply.gainDb / 20), 0, 1);

    applyCeremonyMicHook(ply.playing);

    if (ply.sourceMode === "MIXER PC (OSC)") {
      // [BACKEND-HOOK: REMOTE_PC_PLAYER]
      if (typeof NG.sendOsc === "function") {
        NG.sendOsc("/ngmix/player/cmd", ply.playing ? "play" : "pause", cue ? cue.title : "", ply.gainDb);
      }
      mediaEl.pause();
      return;
    }

    if (cue && cue.url) {
      if (mediaEl.src !== cue.url) {
        mediaEl.src = cue.url;
      }
      if (ply.playing) {
        mediaEl.play().catch(() => { ply.playing = false; });
      } else {
        mediaEl.pause();
      }
    } else {
      mediaEl.pause();
    }
  }

  // Gerçek Web Audio API Signal Generator Motoru
  let audioCtx = null;
  let activeNode = null;
  let gainNode = null;

  function syncWebAudioSigGen() {
    const sg = T.siggen;
    if (NG.MixerBridge && typeof NG.MixerBridge.setOscillator === "function") {
      NG.MixerBridge.setOscillator({
        on: sg.on,
        wave: sg.wave,
        freqHz: sg.freqHz,
        levelDbfs: sg.levelDbfs,
        target: sg.target
      });
    }
    if (activeNode) {
      try { activeNode.stop(); } catch (_) {}
      try { activeNode.disconnect(); } catch (_) {}
      activeNode = null;
    }
    if (!sg.on) return;

    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();

    if (!gainNode) {
      gainNode = audioCtx.createGain();
      gainNode.connect(audioCtx.destination);
    }
    const linearGain = Math.pow(10, sg.levelDbfs / 20) * 0.35;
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
        const white = Math.random() * 2 - 1;
        if (sg.wave === "PINK") {
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
          b6 = white * 0.115926;
        } else {
          output[i] = white * 0.25;
        }
      }
      const whiteNoise = audioCtx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;
      whiteNoise.loop = true;
      whiteNoise.connect(gainNode);
      whiteNoise.start();
      activeNode = whiteNoise;
    }
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    const p2 = (n) => String(n).padStart(2, "0");
    return hh > 0 ? `${p2(hh)}:${p2(mm)}:${p2(ss)}` : `${p2(mm)}:${p2(ss)}`;
  }

  function fmtHz(hz) {
    if (!hz || hz <= 0) return "---";
    return hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz` : `${Math.round(hz)} Hz`;
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function getActiveCue() {
    return T.player.cues.find((c) => c.id === T.player.activeCueId) || T.player.cues[0];
  }

  function getSelectedTrack() {
    return T.recorder.tracks.find((t) => t.id === T.recorder.selectedId) || T.recorder.tracks[0];
  }

  function syncLeftRails() {
    const topRail = $("tlRailTop");
    const botRail = $("tlRailBot");
    if (!topRail || !botRail) return;

    const tab = T.activeTab;

    topRail.innerHTML = `
      <button class="rb ${tab === "recorder" ? "cyan on" : ""}" data-tltab="recorder">REC / PLAY</button>
      <button class="rb ${tab === "siggen" ? "green on" : ""}" data-tltab="siggen">SIG GEN</button>
      <button class="rb ${tab === "afscab" ? "amber on" : ""}" data-tltab="afscab">AFS / CABLE</button>
      <div class="tl-rail-sep"></div>
      <div class="tl-rail-stat">
        <small>CEREMONY</small>
        <b class="${T.player.ceremonySafe ? "tl-c-am" : "tl-c-mu"}">${T.player.ceremonySafe ? "SAFE ON" : "NORMAL"}</b>
      </div>
    `;

    if (tab === "recorder") {
      botRail.innerHTML = `
        <button class="rb ${T.player.ceremonySafe ? "amber on" : ""}" data-tlact="ply-safe">CEREMONY<br>SAFE</button>
        <button class="rb ${T.player.sourceMode === "LOCAL DEVICE" ? "cyan on" : ""}" data-tlact="ply-srcmode" data-val="LOCAL DEVICE">LOCAL<br>DEVICE</button>
        <button class="rb ${T.player.sourceMode === "MIXER PC (OSC)" ? "cyan on" : ""}" data-tlact="ply-srcmode" data-val="MIXER PC (OSC)">MIXER PC<br>(REMOTE)</button>
        <button class="rb red" data-tlact="tl-panic-mute">MUTE<br>ALL</button>
      `;
    } else if (tab === "siggen") {
      botRail.innerHTML = `
        <button class="rb ${T.siggen.on ? "green on" : ""}" data-tlact="sg-toggle">OUTPUT<br>${T.siggen.on ? "ON" : "OFF"}</button>
        <button class="rb ${T.siggen.wave === "PINK" ? "cyan on" : ""}" data-tlact="sg-wave" data-val="PINK">PINK<br>NOISE</button>
        <button class="rb ${T.siggen.wave === "SINE" && T.siggen.freqHz === 1000 ? "cyan on" : ""}" data-tlact="sg-hz" data-val="1000">1 kHz<br>TONE</button>
        <button class="rb red" data-tlact="tl-panic-mute">MUTE<br>ALL</button>
      `;
    } else {
      botRail.innerHTML = `
        <button class="rb ${T.feedback.enabled ? "amber on" : ""}" data-tlact="fb-toggle">AFS<br>${T.feedback.enabled ? "ON" : "OFF"}</button>
        <button class="rb ${T.feedback.autoLearn ? "cyan on" : ""}" data-tlact="fb-learn">AUTO<br>LEARN</button>
        <button class="rb ${T.cable.testing ? "cyan on" : ""}" data-tlact="cab-test">TEST<br>ALL PINS</button>
        <button class="rb red" data-tlact="fb-clear">CLEAR<br>AFS</button>
      `;
    }
  }

  function renderRecorderView() {
    const rec = T.recorder;
    const ply = T.player;
    const cue = getActiveCue();
    const selTrack = getSelectedTrack();
    const pct = ply.durSec > 0 ? clamp((ply.posSec / ply.durSec) * 100, 0, 100) : 0;

    const filteredTracks = rec.tracks.filter((tr) => {
      if (rec.filter === "all") return true;
      return tr.tag === rec.filter;
    });

    return `
      <div class="tl-rec-grid">
        <div class="tl-card">
          <div class="tl-ch">
            <div class="tl-ctitle"><i class="led ${rec.state === "recording" ? "tl-led-rd" : rec.state === "paused" ? "tl-led-am" : ""}"></i>MULTI / STEREO RECORDER</div>
            <span class="tl-badge ${rec.state === "recording" ? "rd" : rec.state === "paused" ? "am" : "cy"}">${rec.state.toUpperCase()}</span>
          </div>

          <div class="tl-rec-top">
            <div class="tl-clock-box ${rec.state === "recording" ? "rec" : rec.state === "paused" ? "pause" : ""}">
              <small>ELAPSED TIME · ${rec.source}</small>
              <b id="tlRecClock">${fmtTime(rec.elapsedSec)}</b>
              <em>${rec.format}</em>
            </div>

            <div class="tl-meters-box">
              <div class="tl-mbar-row">
                <span>L</span>
                <div class="tl-mbar"><i id="tlRecBarL" style="width:${Math.round(rec.levelL * 100)}%"></i><u id="tlRecPkL" style="left:${Math.min(98, Math.round(rec.peakHoldL * 100))}%"></u></div>
                <b id="tlRecDbL">${rec.levelL > 0.02 ? (20 * Math.log10(rec.levelL)).toFixed(1) : "-∞"}</b>
              </div>
              <div class="tl-mbar-row">
                <span>R</span>
                <div class="tl-mbar"><i id="tlRecBarR" style="width:${Math.round(rec.levelR * 100)}%"></i><u id="tlRecPkR" style="left:${Math.min(98, Math.round(rec.peakHoldR * 100))}%"></u></div>
                <b id="tlRecDbR">${rec.levelR > 0.02 ? (20 * Math.log10(rec.levelR)).toFixed(1) : "-∞"}</b>
              </div>
              <div class="tl-rec-meta">
                <span>CLIPS: <b>${rec.clips}</b></span>
                <span>FREE: <b>${rec.freeGb.toFixed(1)} GB</b></span>
              </div>
            </div>
          </div>

          <div class="tl-transport">
            <button class="tl-tbtn arm ${rec.armed ? "on" : ""}" data-tlact="rec-arm">● ARM</button>
            <button class="tl-tbtn rec ${rec.state === "recording" ? "on" : ""}" data-tlact="rec-start">⏺ RECORD</button>
            <button class="tl-tbtn pause ${rec.state === "paused" ? "on" : ""}" data-tlact="rec-pause">❚❚ PAUSE</button>
            <button class="tl-tbtn stop" data-tlact="rec-stop">■ SAVE</button>
            <button class="tl-tbtn mark" data-tlact="rec-mark">+ MARK</button>
          </div>

          <div class="tl-rec-opts">
            <div class="tl-opt-grp">
              <small>SOURCE</small>
              <div class="tl-seg3">
                ${["MAIN LR POST", "MAIN LR PRE", "2-TRK USB"].map((s) => `
                  <button class="${rec.source === s ? "on" : ""}" data-tlact="rec-src" data-val="${s}">${s.replace("MAIN LR ", "")}</button>
                `).join("")}
              </div>
            </div>
            <div class="tl-opt-grp">
              <small>FORMAT</small>
              <div class="tl-seg3">
                ${["WAV 24-bit / 48kHz", "WAV 16-bit / 48kHz", "MP3 320 kbps"].map((f) => `
                  <button class="${rec.format === f ? "on" : ""}" data-tlact="rec-fmt" data-val="${f}">${f.split(" ")[0]}</button>
                `).join("")}
              </div>
            </div>
          </div>
        </div>

        <div class="tl-card tl-ply-card ${ply.ceremonySafe ? "safe-mode" : ""}">
          <div class="tl-ch">
            <div class="tl-ctitle">MEDIA / CUE PLAYER</div>
            <div class="tl-ply-head-r">
              <button class="tl-src-pill safe ${ply.ceremonySafe ? "on" : ""}" data-tlact="ply-safe">🔒 TÖREN</button>
              <button class="tl-src-pill ${ply.sourceMode === "LOCAL DEVICE" ? "on" : ""}" data-tlact="ply-srcmode" data-val="LOCAL DEVICE">LOCAL</button>
              <button class="tl-src-pill pc ${ply.sourceMode === "MIXER PC (OSC)" ? "on" : ""}" data-tlact="ply-srcmode" data-val="MIXER PC (OSC)">PC</button>
            </div>
          </div>

          ${ply.ceremonySafe ? `
            <div class="tl-safe-banner">
              <span>TÖREN KİLİDİ AKTİF · Tek Çalım &amp; Kazanç Kilitli</span>
              <button class="${ply.autoMutePodium ? "on" : ""}" data-tlact="ply-safe-mic">CH${ply.podiumCh} AUTO-MUTE: ${ply.autoMutePodium ? "ON" : "OFF"}</button>
            </div>
          ` : ""}

          <div class="tl-now">
            <div class="tl-now-top">
              <div>
                <small>${ply.sourceMode} · ${ply.target}</small>
                <b id="tlPlyTitle">${cue.title}</b>
              </div>
              <span class="tl-time-chip" id="tlPlyTime">${fmtTime(ply.posSec)} / ${cue.dur}</span>
            </div>

            <div class="tl-seek" id="tlPlySeek">
              <div class="tl-seek-bg">
                <i id="tlPlyFill" style="width:${pct.toFixed(1)}%"></i>
              </div>
              <span class="tl-seek-dot" id="tlPlyDot" style="left:${pct.toFixed(1)}%"></span>
            </div>

            <div class="tl-ply-ctrls">
              <button class="tl-pbtn" data-tlact="ply-prev" ${ply.ceremonySafe ? "disabled" : ""}>⏮ PREV</button>
              <button class="tl-pbtn go ${ply.playing ? "on" : ""}" data-tlact="ply-toggle">${ply.playing ? "❚❚ PAUSE" : "▶ PLAY"}</button>
              <button class="tl-pbtn" data-tlact="ply-stop">■ STOP</button>
              <button class="tl-pbtn" data-tlact="ply-next" ${ply.ceremonySafe ? "disabled" : ""}>NEXT ⏭</button>
              <button class="tl-pbtn mini ${ply.loop ? "on" : ""}" data-tlact="ply-loop" ${ply.ceremonySafe ? "disabled" : ""}>LOOP</button>
              <button class="tl-pbtn mini ${ply.autoplayNext ? "am on" : ""}" data-tlact="ply-auto" ${ply.ceremonySafe ? "disabled" : ""}>AUTO</button>
            </div>
          </div>

          <div class="tl-ply-sub">
            <div class="tl-gain-pill">
              <small>PLAYER LEVEL ${ply.ceremonySafe ? "(LOCKED)" : ""}</small>
              <div>
                <button data-tlact="ply-gain" data-d="-1" ${ply.ceremonySafe ? "disabled" : ""}>−</button>
                <b id="tlPlyGain">${ply.gainDb > 0 ? "+" + ply.gainDb.toFixed(1) : ply.gainDb.toFixed(1)} dB</b>
                <button data-tlact="ply-gain" data-d="1" ${ply.ceremonySafe ? "disabled" : ""}>+</button>
              </div>
            </div>
            <div class="tl-target-grp">
              <small>BUS TARGET</small>
              <div>
                ${["MAIN LR", "AUX 1-2", "PFL CUE"].map((tg) => `
                  <button class="${ply.target === tg ? "on" : ""}" data-tlact="ply-target" data-val="${tg}">${tg}</button>
                `).join("")}
              </div>
            </div>
          </div>

          <div class="tl-cue-bar">
            <small>PLAYLIST (MP3 / WAV / FLAC / MP4)</small>
            <button class="tl-add-file" data-tlact="ply-pick-file">+ ADD FILE</button>
            <input type="file" id="tlLocalFileInput" accept="audio/*,video/mp4,.flac,.wav,.mp3,.ogg" multiple hidden>
          </div>

          <div class="tl-cue-list">
            ${ply.cues.map((c, idx) => `
              <div class="tl-cue-row ${c.id === ply.activeCueId ? "active" : ""} ${ply.ceremonySafe && c.id !== ply.activeCueId ? "locked-dim" : ""}" data-tlact="ply-select" data-id="${c.id}">
                <span class="tl-cue-num">0${idx + 1}</span>
                <span class="tl-cue-name">${c.title}</span>
                <span class="tl-cue-fmt">${c.fmt}</span>
                <span class="tl-cue-dur">${c.dur}</span>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="tl-card">
          <div class="tl-ch">
            <div class="tl-ctitle">RECORDED TAKES</div>
            <div class="tl-filters">
              ${["all", "CANLI", "PROVA", "TEST"].map((flt) => `
                <button class="${rec.filter === flt ? "on" : ""}" data-tlact="rec-filter" data-val="${flt}">${flt === "all" ? "ALL" : flt}</button>
              `).join("")}
            </div>
          </div>

          <div class="tl-takes">
            ${filteredTracks.map((tr) => `
              <div class="tl-take ${tr.id === rec.selectedId ? "sel" : ""}" data-tlact="rec-select" data-id="${tr.id}">
                <div class="tl-take-main">
                  <b>${tr.name}</b>
                  <small>${tr.date} · ${tr.fmt} · ${tr.size}</small>
                </div>
                <span class="tl-tag">${tr.tag}</span>
                <span class="tl-take-dur">${tr.dur}</span>
              </div>
            `).join("")}
          </div>

          <div class="tl-lib-foot">
            <div class="tl-sel-info">
              <small>SELECTED TAKE</small>
              <b>${selTrack ? selTrack.name : "-"}</b>
            </div>
            <div class="tl-lib-btns">
              <button class="btn cyan" data-tlact="take-load">▶ LOAD TO PLAYER</button>
              <button class="btn redo" data-tlact="take-del">✕ DELETE</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderSigGenView() {
    const sg = T.siggen;
    const freqStr = sg.freqHz >= 1000 ? `${(sg.freqHz / 1000).toFixed(2)} kHz` : `${Math.round(sg.freqHz)} Hz`;

    const presets = [
      { name: "LINE CHECK · 1 kHz", desc: "Sinyal yolu & kazanç doğrulama", wave: "SINE", hz: 1000, db: -18, badge: "1 kHz" },
      { name: "SYSTEM ALIGN · PINK", desc: "PA & Monitör spektrum kalibrasyonu", wave: "PINK", hz: 1000, db: -20, badge: "PINK" },
      { name: "SUBWOOFER · 63 Hz", desc: "Bas kabin faz & crossover kontrolü", wave: "SINE", hz: 63, db: -16, badge: "63 Hz" },
      { name: "HF DRIVER · 10 kHz", desc: "Tiz sürücü & horn süreklilik testi", wave: "SINE", hz: 10000, db: -24, badge: "10 kHz" }
    ];

    return `
      <div class="tl-sg-stage">
        <div class="tl-sg-metal" id="tlSigGenCard">
          <span class="tl-screw tl"></span>
          <span class="tl-screw tr"></span>
          <span class="tl-screw bl"></span>
          <span class="tl-screw br"></span>

          <div class="tl-ch">
            <span class="tl-sg-plate">SG-48 · PRECISION AUDIO SIGNAL GENERATOR</span>
            <button class="tl-metal-pwr ${sg.on ? "on" : ""}" data-tlact="sg-toggle"><i></i>${sg.on ? "OUTPUT ACTIVE" : "OUTPUT MUTED"}</button>
          </div>

          <div class="tl-sg-lcd">
            <div class="tl-lcd-cell">
              <small>WAVEFORM / FREQUENCY</small>
              <b id="tlSgFreqVal">${sg.wave === "PINK" || sg.wave === "WHITE" ? `${sg.wave} NOISE` : freqStr}</b>
            </div>
            <div class="tl-lcd-cell lvl">
              <small>OUTPUT LEVEL</small>
              <b id="tlSgLvlVal">${sg.levelDbfs} dBFS</b>
            </div>
            <div class="tl-lcd-cell dst">
              <small>ROUTING BUS</small>
              <b>${sg.target}</b>
            </div>
          </div>

          <div class="tl-sg-waves">
            ${["SINE", "PINK", "WHITE", "SWEEP"].map((w) => `
              <button class="tl-mkey ${sg.wave === w ? "on" : ""}" data-tlact="sg-wave" data-val="${w}">${w}</button>
            `).join("")}
          </div>

          <div class="tl-sg-sliders">
            <div class="tl-metal-slot">
              <div class="tl-metal-slot-top">
                <small>FREQUENCY TUNE</small>
                <div class="tl-nudge-grp">
                  <button data-tlact="sg-nudge-hz" data-d="-10">−</button>
                  <button data-tlact="sg-nudge-hz" data-d="10">+</button>
                </div>
              </div>
              <input type="range" id="tlSgFreqSlider" min="20" max="20000" step="1" value="${sg.freqHz}" ${sg.wave === "PINK" || sg.wave === "WHITE" ? "disabled" : ""}>
            </div>
            <div class="tl-metal-slot">
              <div class="tl-metal-slot-top">
                <small>OUTPUT ATTENUATION</small>
                <div class="tl-nudge-grp">
                  <button data-tlact="sg-nudge-db" data-d="-1">−</button>
                  <button data-tlact="sg-nudge-db" data-d="1">+</button>
                </div>
              </div>
              <input type="range" id="tlSgLvlSlider" min="-60" max="0" step="1" value="${sg.levelDbfs}">
            </div>
          </div>

          <div class="tl-sg-foot">
            <div class="tl-mini-sel">
              <small>DEST BUS</small>
              ${["MAIN LR", "AUX 1-2", "AUX 3-4"].map((dst) => `
                <button class="tl-mkey cy ${sg.target === dst ? "on" : ""}" data-tlact="sg-dest" data-val="${dst}">${dst}</button>
              `).join("")}
            </div>
            <div class="tl-quick-hz">
              <button class="tl-mkey" data-tlact="sg-hz" data-val="100">100 Hz</button>
              <button class="tl-mkey" data-tlact="sg-hz" data-val="1000">1 kHz</button>
              <button class="tl-mkey" data-tlact="sg-hz" data-val="10000">10 kHz</button>
            </div>
          </div>
        </div>

        <div class="tl-sg-metal tl-sg-side">
          <span class="tl-screw tl"></span>
          <span class="tl-screw tr"></span>
          <span class="tl-screw bl"></span>
          <span class="tl-screw br"></span>

          <div class="tl-ch">
            <span class="tl-sg-plate">FIELD CALIBRATION MACROS</span>
          </div>

          <div class="tl-preset-list">
            ${presets.map((p) => `
              <button class="tl-preset-btn" data-tlact="sg-preset" data-wave="${p.wave}" data-hz="${p.hz}" data-db="${p.db}">
                <div>
                  <b>${p.name}</b>
                  <small>${p.desc}</small>
                </div>
                <span>${p.badge}</span>
              </button>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  function renderAfsCableView() {
    const fb = T.feedback;
    const cab = T.cable;
    const activeCount = fb.filters.filter((f) => f.active).length;
    const selF = fb.filters.find((f) => f.id === fb.selectedSlot) || fb.filters[0];

    return `
      <div class="tl-afscab-grid">
        <div class="tl-card tl-fb-card">
          <div class="tl-ch">
            <div class="tl-ctitle">FEEDBACK SUPPRESSOR (AFS) · 8-BAND NOTCH</div>
            <div class="tl-fb-head-r">
              <span class="tl-badge ${fb.enabled ? "am" : ""}">${activeCount}/${fb.maxFilters} ACTIVE</span>
              <button class="tl-pwr am ${fb.enabled ? "on" : ""}" data-tlact="fb-toggle">${fb.enabled ? "● AFS ON" : "○ BYPASS"}</button>
            </div>
          </div>

          <div class="tl-fb-top">
            <div class="tl-seg3">
              ${["SPEECH", "MUSIC", "LIVE"].map((m) => `
                <button class="${fb.mode === m ? "on" : ""}" data-tlact="fb-mode" data-val="${m}">${m}</button>
              `).join("")}
            </div>
            <button class="tl-fb-act ${fb.autoLearn ? "on" : ""}" data-tlact="fb-learn">AUTO LEARN</button>
            <button class="tl-fb-act warn" data-tlact="fb-clear">CLEAR ALL</button>
          </div>

          <div class="tl-fb-slots">
            ${fb.filters.map((flt) => `
              <button class="tl-fbslot ${flt.active ? "act" : ""} ${flt.locked ? "lk" : ""} ${flt.id === fb.selectedSlot ? "sel" : ""}" data-tlact="fb-sel" data-id="${flt.id}">
                <span>FILTER ${flt.id}</span>
                <b>${flt.active ? fmtHz(flt.hz) : "OPEN"}</b>
                <small>${flt.active ? `Q:${flt.q.toFixed(0)} · ${flt.gain.toFixed(1)}dB` : (flt.locked ? "LOCKED" : "--")}</small>
              </button>
            `).join("")}
          </div>

          <div class="tl-fb-detail">
            <div>
              <small>SELECTED FILTER F${selF.id}</small>
              <b>${selF.active ? `${fmtHz(selF.hz)} · Q ${selF.q.toFixed(0)} · ${selF.gain.toFixed(1)} dB` : "Boş notch filtresi"}</b>
            </div>
            <div class="tl-fb-d-btns">
              <button class="${selF.locked ? "on" : ""}" data-tlact="fb-lock" data-id="${selF.id}">${selF.locked ? "🔒 LOCKED" : "🔓 LOCK"}</button>
              <button data-tlact="fb-notch-add">+ SIMULATE RING</button>
            </div>
          </div>
        </div>

        <div class="tl-card tl-cab-card">
          <div class="tl-ch">
            <div class="tl-ctitle">TOUCH CABLE PROBE</div>
            <span class="tl-badge gr">${cab.type}</span>
          </div>

          <div class="tl-seg3">
            ${["XLR-3 BAL", "TRS BAL", "TS INST"].map((tp) => `
              <button class="${cab.type === tp ? "on" : ""}" data-tlact="cab-type" data-val="${tp}">${tp}</button>
            `).join("")}
          </div>

          <div class="tl-cab-pins">
            ${cab.pins.map((p, idx) => `
              <button class="tl-pin-btn ${cab.selectedPin === idx ? "sel" : ""} ${p.state === "SHORT" ? "fault" : ""}" data-tlact="cab-pin-tap" data-idx="${idx}">
                <span class="tl-pin-num">${p.num}</span>
                <span class="tl-pin-lbl">
                  <b>${p.title}</b>
                  <small>${p.note}</small>
                </span>
                <span class="tl-pin-ohm">${p.ohm}</span>
                <span class="tl-pin-st ${p.state === "PASS" ? "ok" : p.state === "OPEN" ? "fl" : "wn"}">${p.state}</span>
              </button>
            `).join("")}
          </div>

          <div class="tl-cab-actions">
            <button class="btn cyan" data-tlact="cab-test">${cab.testing ? "PROBING..." : "▶ TEST ALL PINS"}</button>
            <button class="btn redo" data-tlact="cab-sim-fault">SIMULATE FAULT</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderToolsScreen() {
    const host = $("toolsScreen");
    if (!host) return;

    let bodyHtml = "";
    if (T.activeTab === "recorder") bodyHtml = renderRecorderView();
    else if (T.activeTab === "siggen") bodyHtml = renderSigGenView();
    else bodyHtml = renderAfsCableView();

    host.innerHTML = `
      <aside class="tl-rail-top rail" id="tlRailTop"></aside>
      <aside class="tl-rail-bot rail" id="tlRailBot"></aside>
      <div class="tl-center" id="tlCenter">
        ${bodyHtml}
      </div>
    `;

    syncLeftRails();
    bindToolsEvents();
  }

  function updateLiveUi() {
    const app = $("app");
    if (!app || app.dataset.screen !== "tools") return;

    const rec = T.recorder;
    const ply = T.player;
    const cue = getActiveCue();

    const clk = $("tlRecClock");
    if (clk) clk.textContent = fmtTime(rec.elapsedSec);

    const barL = $("tlRecBarL");
    const barR = $("tlRecBarR");
    const pkL = $("tlRecPkL");
    const pkR = $("tlRecPkR");
    const dbL = $("tlRecDbL");
    const dbR = $("tlRecDbR");
    if (barL) barL.style.width = `${Math.round(rec.levelL * 100)}%`;
    if (barR) barR.style.width = `${Math.round(rec.levelR * 100)}%`;
    if (pkL) pkL.style.left = `${Math.min(98, Math.round(rec.peakHoldL * 100))}%`;
    if (pkR) pkR.style.left = `${Math.min(98, Math.round(rec.peakHoldR * 100))}%`;
    if (dbL) dbL.textContent = rec.levelL > 0.02 ? `${(20 * Math.log10(rec.levelL)).toFixed(1)}` : "-∞";
    if (dbR) dbR.textContent = rec.levelR > 0.02 ? `${(20 * Math.log10(rec.levelR)).toFixed(1)}` : "-∞";

    const pTime = $("tlPlyTime");
    if (pTime && cue) pTime.textContent = `${fmtTime(ply.posSec)} / ${cue.dur}`;

    const pct = ply.durSec > 0 ? clamp((ply.posSec / ply.durSec) * 100, 0, 100) : 0;
    const pFill = $("tlPlyFill");
    const pDot = $("tlPlyDot");
    if (pFill) pFill.style.width = `${pct.toFixed(1)}%`;
    if (pDot) pDot.style.left = `${pct.toFixed(1)}%`;
  }

  function handleAction(el) {
    const act = el.dataset.tlact;
    const val = el.dataset.val;
    const id = el.dataset.id;
    if (!act) return;

    const rec = T.recorder;
    const ply = T.player;
    const sg = T.siggen;
    const fb = T.feedback;
    const cab = T.cable;

    switch (act) {
      case "rec-arm":
        rec.armed = !rec.armed;
        break;
      case "rec-start":
        if (!rec.armed) rec.armed = true;
        rec.state = "recording";
        break;
      case "rec-pause":
        if (rec.state === "recording") rec.state = "paused";
        else if (rec.state === "paused") rec.state = "recording";
        break;
      case "rec-stop": {
        if (rec.elapsedSec > 0) {
          const newId = "rec-" + Date.now();
          rec.tracks.unshift({
            id: newId,
            name: `Take_${String(rec.tracks.length + 1).padStart(2, "0")}_${rec.source.split(" ")[0]}`,
            date: "Simdi",
            dur: fmtTime(rec.elapsedSec),
            size: `${Math.max(12, Math.round(rec.elapsedSec * 0.28))} MB`,
            fmt: rec.format.split(" / ")[0],
            tag: "CANLI"
          });
          rec.selectedId = newId;
          rec.freeGb = Math.max(4.0, +(rec.freeGb - 0.3).toFixed(1));
        }
        rec.state = "stopped";
        rec.elapsedSec = 0;
        break;
      }
      case "rec-mark":
        rec.clips += 1;
        break;
      case "rec-src":
        rec.source = val;
        break;
      case "rec-fmt":
        rec.format = val;
        break;
      case "rec-filter":
        rec.filter = val;
        break;
      case "rec-select":
        rec.selectedId = id;
        break;
      case "take-load": {
        const tr = getSelectedTrack();
        if (tr) {
          const cueId = "cue-take-" + tr.id;
          if (!ply.cues.some((c) => c.id === cueId)) {
            ply.cues.unshift({
              id: cueId,
              title: `${tr.name}.wav`,
              dur: tr.dur,
              sec: 120,
              fmt: "WAV",
              url: ""
            });
          }
          ply.activeCueId = cueId;
          ply.posSec = 0;
          ply.playing = true;
          syncMediaPlayback();
        }
        break;
      }
      case "take-del": {
        if (rec.tracks.length > 1) {
          rec.tracks = rec.tracks.filter((t) => t.id !== rec.selectedId);
          rec.selectedId = rec.tracks[0].id;
        }
        break;
      }
      case "ply-safe":
        ply.ceremonySafe = !ply.ceremonySafe;
        if (ply.ceremonySafe) {
          ply.loop = false;
          ply.autoplayNext = false;
          ply.gainDb = -3.0;
        }
        break;
      case "ply-safe-mic":
        ply.autoMutePodium = !ply.autoMutePodium;
        break;
      case "ply-srcmode":
        ply.sourceMode = val;
        syncMediaPlayback();
        break;
      case "ply-pick-file": {
        const inp = $("tlLocalFileInput");
        if (inp) inp.click();
        return;
      }
      case "ply-toggle":
        ply.playing = !ply.playing;
        syncMediaPlayback();
        break;
      case "ply-stop":
        ply.playing = false;
        ply.posSec = 0;
        if (mediaEl.src) mediaEl.currentTime = 0;
        syncMediaPlayback();
        break;
      case "ply-prev": {
        if (ply.ceremonySafe) break;
        const idx = ply.cues.findIndex((c) => c.id === ply.activeCueId);
        const prevIdx = (idx - 1 + ply.cues.length) % ply.cues.length;
        ply.activeCueId = ply.cues[prevIdx].id;
        ply.posSec = 0;
        syncMediaPlayback();
        break;
      }
      case "ply-next": {
        if (ply.ceremonySafe) break;
        const idx = ply.cues.findIndex((c) => c.id === ply.activeCueId);
        const nextIdx = (idx + 1) % ply.cues.length;
        ply.activeCueId = ply.cues[nextIdx].id;
        ply.posSec = 0;
        syncMediaPlayback();
        break;
      }
      case "ply-select":
        if (ply.ceremonySafe) break;
        ply.activeCueId = id;
        ply.posSec = 0;
        ply.playing = true;
        syncMediaPlayback();
        break;
      case "ply-loop":
        if (!ply.ceremonySafe) ply.loop = !ply.loop;
        break;
      case "ply-auto":
        if (!ply.ceremonySafe) ply.autoplayNext = !ply.autoplayNext;
        break;
      case "ply-gain": {
        if (ply.ceremonySafe) break;
        const d = Number(el.dataset.d || 0);
        ply.gainDb = clamp(ply.gainDb + d, -24, 12);
        syncMediaPlayback();
        break;
      }
      case "ply-target":
        ply.target = val;
        break;
      case "sg-toggle":
        sg.on = !sg.on;
        syncWebAudioSigGen();
        break;
      case "sg-wave":
        sg.wave = val;
        syncWebAudioSigGen();
        break;
      case "sg-dest":
        sg.target = val;
        if (NG.MixerBridge && typeof NG.MixerBridge.setOscillator === "function") {
          NG.MixerBridge.setOscillator({ target: sg.target });
        }
        break;
      case "sg-hz":
        sg.freqHz = clamp(Number(val) || 1000, 20, 20000);
        if (sg.wave === "PINK" || sg.wave === "WHITE") sg.wave = "SINE";
        syncWebAudioSigGen();
        break;
      case "sg-nudge-hz": {
        const d = Number(el.dataset.d || 0);
        sg.freqHz = clamp(sg.freqHz + d, 20, 20000);
        if (sg.wave === "PINK" || sg.wave === "WHITE") sg.wave = "SINE";
        syncWebAudioSigGen();
        break;
      }
      case "sg-nudge-db": {
        const d = Number(el.dataset.d || 0);
        sg.levelDbfs = clamp(sg.levelDbfs + d, -60, 0);
        syncWebAudioSigGen();
        break;
      }
      case "sg-preset":
        sg.wave = el.dataset.wave || "SINE";
        sg.freqHz = Number(el.dataset.hz || 1000);
        sg.levelDbfs = Number(el.dataset.db || -20);
        sg.on = true;
        syncWebAudioSigGen();
        break;
      case "fb-toggle":
        fb.enabled = !fb.enabled;
        if (NG.MixerBridge && NG.MixerBridge.setAfsLrEq) NG.MixerBridge.setAfsLrEq(fb.enabled, fb.filters);
        break;
      case "fb-mode":
        fb.mode = val;
        break;
      case "fb-learn":
        fb.autoLearn = !fb.autoLearn;
        if (fb.autoLearn) {
          const empty = fb.filters.find((f) => !f.active);
          if (empty) {
            empty.active = true;
            empty.hz = [310, 820, 1450, 2680, 4120, 5600][Math.floor(Math.random() * 6)];
            empty.q = 16;
            empty.gain = fb.stepDb;
            fb.selectedSlot = empty.id;
          }
          if (NG.MixerBridge && NG.MixerBridge.setAfsLrEq) NG.MixerBridge.setAfsLrEq(fb.enabled, fb.filters);
        }
        break;
      case "fb-clear":
        fb.filters.forEach((f) => {
          if (!f.locked) {
            f.active = false;
            f.hz = 0;
            f.gain = 0;
          }
        });
        if (NG.MixerBridge && NG.MixerBridge.setAfsLrEq) NG.MixerBridge.setAfsLrEq(fb.enabled, fb.filters);
        break;
      case "fb-sel":
        fb.selectedSlot = Number(id);
        break;
      case "fb-lock": {
        const target = fb.filters.find((f) => f.id === Number(id));
        if (target) target.locked = !target.locked;
        break;
      }
      case "fb-notch-add": {
        const empty = fb.filters.find((f) => !f.active) || fb.filters.find((f) => !f.locked);
        if (empty) {
          empty.active = true;
          empty.hz = 500 + ((empty.id * 470) % 4500);
          empty.q = 16;
          empty.gain = fb.stepDb;
          fb.selectedSlot = empty.id;
          if (NG.MixerBridge && NG.MixerBridge.setAfsLrEq) NG.MixerBridge.setAfsLrEq(fb.enabled, fb.filters);
        }
        break;
      }
      case "cab-type":
        cab.type = val;
        break;
      case "cab-pin-tap": {
        const idx = Number(el.dataset.idx || 0);
        cab.selectedPin = idx;
        const p = cab.pins[idx];
        if (p && p.state === "SHORT") {
          p.state = "PASS";
          p.ohm = "0.2 Ω";
        }
        break;
      }
      case "cab-test":
        cab.testing = true;
        cab.pins.forEach((p, idx) => {
          p.state = idx === 3 ? "OPEN" : "PASS";
          p.ohm = idx === 3 ? ">20 MΩ" : "0.2 Ω";
        });
        setTimeout(() => {
          cab.testing = false;
          const app = $("app");
          if (app && app.dataset.screen === "tools") renderToolsScreen();
        }, 350);
        break;
      case "cab-sim-fault":
        cab.pins[2].state = "SHORT";
        cab.pins[2].ohm = "0.0 Ω (GND)";
        cab.selectedPin = 2;
        break;
      case "tl-panic-mute":
        sg.on = false;
        ply.playing = false;
        syncWebAudioSigGen();
        syncMediaPlayback();
        if (NG.G) NG.G.mmute = true;
        if (NG.MixerBridge) NG.MixerBridge.setLrMute(true);
        if (typeof NG.renderAll === "function") NG.renderAll();
        break;
    }

    renderToolsScreen();
  }

  function bindToolsEvents() {
    const host = $("toolsScreen");
    if (!host) return;

    host.querySelectorAll("[data-tltab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        T.activeTab = btn.dataset.tltab;
        renderToolsScreen();
      });
    });

    host.querySelectorAll("[data-tlact]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        handleAction(el);
      });
    });

    const fileInp = $("tlLocalFileInput");
    if (fileInp) {
      fileInp.addEventListener("change", (e) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        files.forEach((f, idx) => {
          const url = URL.createObjectURL(f);
          const ext = (f.name.split(".").pop() || "AUDIO").toUpperCase();
          const newCueId = "cue-local-" + Date.now() + "-" + idx;
          T.player.cues.unshift({
            id: newCueId,
            title: f.name,
            dur: "--:--",
            sec: 180,
            fmt: ext,
            url
          });
          if (idx === 0 && !T.player.ceremonySafe) {
            T.player.activeCueId = newCueId;
            T.player.posSec = 0;
            T.player.playing = true;
          }
        });
        syncMediaPlayback();
        renderToolsScreen();
      });
    }

    const freqSl = $("tlSgFreqSlider");
    if (freqSl) {
      freqSl.addEventListener("input", () => {
        T.siggen.freqHz = Number(freqSl.value);
        const fVal = $("tlSgFreqVal");
        if (fVal && T.siggen.wave !== "PINK" && T.siggen.wave !== "WHITE") {
          fVal.textContent = T.siggen.freqHz >= 1000
            ? `${(T.siggen.freqHz / 1000).toFixed(2)} kHz`
            : `${Math.round(T.siggen.freqHz)} Hz`;
        }
        if (activeNode && activeNode.frequency && audioCtx) {
          activeNode.frequency.setTargetAtTime(T.siggen.freqHz, audioCtx.currentTime, 0.02);
        }
        if (NG.MixerBridge && NG.MixerBridge.setOscillator) NG.MixerBridge.setOscillator({ freqHz: T.siggen.freqHz });
      });
    }

    const lvlSl = $("tlSgLvlSlider");
    if (lvlSl) {
      lvlSl.addEventListener("input", () => {
        T.siggen.levelDbfs = Number(lvlSl.value);
        const lVal = $("tlSgLvlVal");
        if (lVal) lVal.textContent = `${T.siggen.levelDbfs} dBFS`;
        if (gainNode && audioCtx) {
          const linearGain = Math.pow(10, T.siggen.levelDbfs / 20) * 0.35;
          gainNode.gain.setTargetAtTime(linearGain, audioCtx.currentTime, 0.02);
        }
        if (NG.MixerBridge && NG.MixerBridge.setOscillator) NG.MixerBridge.setOscillator({ levelDbfs: T.siggen.levelDbfs });
      });
    }

    const seek = $("tlPlySeek");
    if (seek) {
      seek.addEventListener("click", (e) => {
        if (T.player.ceremonySafe) return;
        const rect = seek.getBoundingClientRect();
        if (!rect.width) return;
        const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
        const cue = getActiveCue();
        T.player.durSec = cue ? cue.sec : 160;
        T.player.posSec = Math.round(ratio * T.player.durSec);
        if (mediaEl.src && isFinite(mediaEl.duration)) {
          mediaEl.currentTime = ratio * mediaEl.duration;
        }
        updateLiveUi();
      });
    }
  }

  setInterval(() => {
    const rec = T.recorder;
    const ply = T.player;
    const cue = getActiveCue();

    if (rec.state === "recording") {
      rec.elapsedSec += 1;
      rec.levelL = clamp(0.45 + Math.random() * 0.42, 0.05, 0.96);
      rec.levelR = clamp(0.42 + Math.random() * 0.45, 0.05, 0.96);
      rec.peakHoldL = Math.max(rec.peakHoldL * 0.96, rec.levelL);
      rec.peakHoldR = Math.max(rec.peakHoldR * 0.96, rec.levelR);
      if (rec.levelL > 0.93 || rec.levelR > 0.93) rec.clips += 1;
    } else if (rec.state === "stopped") {
      rec.levelL = Math.max(0.03, rec.levelL * 0.75);
      rec.levelR = Math.max(0.03, rec.levelR * 0.75);
    }

    if (ply.playing && (!cue || !cue.url || ply.sourceMode === "MIXER PC (OSC)")) {
      ply.durSec = cue ? cue.sec : 160;
      ply.posSec += 1;
      if (ply.posSec >= ply.durSec) {
        if (ply.ceremonySafe) {
          ply.playing = false;
          ply.posSec = 0;
          applyCeremonyMicHook(false);
          renderToolsScreen();
        } else if (ply.loop) {
          ply.posSec = 0;
        } else if (ply.autoplayNext) {
          const idx = ply.cues.findIndex((c) => c.id === ply.activeCueId);
          ply.activeCueId = ply.cues[(idx + 1) % ply.cues.length].id;
          ply.posSec = 0;
        } else {
          ply.playing = false;
          ply.posSec = ply.durSec;
        }
      }
    }

    updateLiveUi();
  }, 1000);

  NG.renderTools = renderToolsScreen;

  function initToolsObserver() {
    const app = $("app");
    if (!app) return;

    const obs = new MutationObserver(() => {
      if (app.dataset.screen === "tools") {
        renderToolsScreen();
      }
    });
    obs.observe(app, { attributes: true, attributeFilter: ["data-screen"] });

    if (app.dataset.screen === "tools") {
      renderToolsScreen();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initToolsObserver);
  } else {
    initToolsObserver();
  }
})();