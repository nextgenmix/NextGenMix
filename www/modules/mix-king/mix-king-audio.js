/* =========================================================
   NEXTGEN MIX · modules/mix-king/mix-king-audio.js
   Web Audio API Sentezleyici Motoru (NG._mkAudio)
   - Sıfır harici ses dosyası, playHit için 65 ms sınırlayıcı
   - Kapalıyken destroy() ile AudioContext tamamen kapatılır
   ========================================================= */
(function () {
  "use strict";

  const NG = (window.NG = window.NG || {});

  function createAudioEngine() {
    let ctx = null;
    let master = null;
    let noiseBuf = null;
    let muted = false;
    let lastHitAudioTs = 0;

    function ensure() {
      if (muted) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
          ctx = new AC();
          master = ctx.createGain();
          master.gain.value = 0.22;
          master.connect(ctx.destination);
          const len = Math.floor(ctx.sampleRate * 0.42);
          noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
          const data = noiseBuf.getChannelData(0);
          for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        } catch (_) {
          ctx = null;
          master = null;
          return null;
        }
      }
      if (ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function setMuted(m) {
      muted = Boolean(m);
      if (master && ctx) {
        try {
          master.gain.setTargetAtTime(muted ? 0 : 0.22, ctx.currentTime, 0.015);
        } catch (_) {}
      }
    }

    function tone(type, f0, f1, dur, vol, delay) {
      const c = ensure();
      if (!c || !master) return;
      const t0 = c.currentTime + (delay || 0);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t0);
      if (f1 && f1 !== f0) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(24, f1), t0 + dur);
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    function noise(dur, freq, vol) {
      const c = ensure();
      if (!c || !master || !noiseBuf) return;
      const t0 = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const flt = c.createBiquadFilter();
      flt.type = "bandpass";
      flt.frequency.setValueAtTime(freq || 420, t0);
      flt.frequency.exponentialRampToValueAtTime(85, t0 + dur);
      flt.Q.value = 1.3;
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(master);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    }

    function playLaser(power) {
      if (power === "hpf") {
        tone("sawtooth", 1320, 310, 0.09, 0.15);
      } else if (power === "v48") {
        tone("triangle", 980, 260, 0.075, 0.14);
      } else if (power === "overdrive") {
        tone("sawtooth", 1120, 420, 0.08, 0.15);
      } else {
        tone("triangle", 820, 240, 0.06, 0.11);
      }
    }

    function playHit() {
      const now = performance.now();
      if (now - lastHitAudioTs < 65) return;
      lastHitAudioTs = now;
      tone("square", 320, 145, 0.04, 0.08);
    }

    function playRicochet() {
      tone("sine", 1480, 740, 0.075, 0.12);
    }

    function playExplode(big) {
      noise(big ? 0.36 : 0.16, big ? 260 : 520, big ? 0.36 : 0.2);
      tone("sine", big ? 135 : 185, 34, big ? 0.34 : 0.14, big ? 0.35 : 0.2);
    }

    function playPowerup() {
      tone("triangle", 523, 523, 0.08, 0.16, 0);
      tone("triangle", 659, 659, 0.08, 0.16, 0.06);
      tone("triangle", 784, 1046, 0.13, 0.18, 0.12);
    }

    function playHeal() {
      tone("sine", 587, 587, 0.08, 0.16, 0);
      tone("sine", 784, 784, 0.09, 0.16, 0.06);
      tone("triangle", 1175, 1175, 0.14, 0.18, 0.12);
    }

    function playMuteBomb() {
      noise(0.38, 600, 0.4);
      tone("sawtooth", 270, 40, 0.4, 0.34);
      tone("sine", 115, 28, 0.44, 0.36);
    }

    function playShield() {
      tone("sine", 440, 880, 0.18, 0.18);
      tone("triangle", 660, 1320, 0.2, 0.12, 0.05);
    }

    function playWarning() {
      tone("sawtooth", 440, 680, 0.18, 0.18, 0);
      tone("sawtooth", 440, 680, 0.18, 0.18, 0.24);
      tone("sawtooth", 520, 780, 0.22, 0.18, 0.48);
    }

    function playEnrage() {
      noise(0.32, 320, 0.32);
      tone("sawtooth", 220, 75, 0.38, 0.3);
      tone("square", 440, 160, 0.34, 0.2, 0.06);
    }

    function playBeam() {
      noise(0.28, 920, 0.24);
      tone("sawtooth", 680, 190, 0.34, 0.24);
    }

    function playMissile() {
      noise(0.14, 1100, 0.14);
      tone("triangle", 520, 210, 0.12, 0.12);
    }

    function playWarp() {
      tone("sine", 260, 1400, 0.14, 0.15);
      tone("triangle", 1100, 320, 0.12, 0.1, 0.05);
    }

    function playPlayerHit() {
      noise(0.26, 240, 0.36);
      tone("sawtooth", 210, 56, 0.26, 0.28);
    }

    function playVictory() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5];
      notes.forEach((f, i) => tone("triangle", f, f, 0.16, 0.2, i * 0.11));
    }

    function playGameOver() {
      const notes = [392, 349, 311, 233];
      notes.forEach((f, i) => tone("sawtooth", f, f * 0.92, 0.22, 0.17, i * 0.14));
    }

    function playBeat(step, stageIdx) {
      const roots = [55, 61.74, 65.41, 73.42, 82.41];
      const base = roots[stageIdx % roots.length];
      const pat = [1, 1, 1.5, 1, 1.25, 1, 1.5, 1.333];
      const freq = base * pat[step % pat.length];
      tone("sawtooth", freq, freq * 0.98, 0.11, 0.075);
      if (step % 4 === 0) {
        tone("sine", 115, 38, 0.11, 0.13);
      }
    }

    function destroy() {
      if (ctx) {
        try {
          if (master) master.gain.value = 0;
          ctx.close().catch(() => {});
        } catch (_) {}
      }
      ctx = null;
      master = null;
      noiseBuf = null;
    }

    return {
      isMuted: () => muted,
      setMuted,
      playLaser,
      playHit,
      playRicochet,
      playExplode,
      playPowerup,
      playHeal,
      playMuteBomb,
      playShield,
      playWarning,
      playEnrage,
      playBeam,
      playMissile,
      playWarp,
      playPlayerHit,
      playVictory,
      playGameOver,
      playBeat,
      destroy
    };
  }

  NG._mkAudio = {
    createAudioEngine
  };
})();
