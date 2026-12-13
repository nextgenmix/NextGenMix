/* =========================================================
   NEXTGEN MIX · modules/mix-king/mix-king.js
   İzole 2.5D Strikers 1945 / Tron Arcade Motoru — MIX KING 2.0 (v131)
   - Modüler klasör yapısı: mix-king.css + mix-king-sprites.js + mix-king-audio.js + mix-king.js
   - Opsiyonel 4 yönlü sanal D-Pad (ngmix_king_dpad_v1) + 1.15x göreceli dokunmatik kontrol
   - Rütbeye özel silah ayrıcalıkları (Auto Shield / 2x Wingman / Master Bus Charge Shot)
   - Punk Centurion Scutum %65 kalkan direnci, %25 HP Eyes Peak Overload & çoklu final kaskadı
   - High Score rütbe rozeti (ngmix_king_hi_rank_v1)
   - 60 FPS: DPR=1, önbellekli arka plan gradyanları, MAX_PARTICLES=110, 65ms hit-audio limiti
   - Kapalıyken 0 RAF, 0 AudioContext, 0 offscreen bellek, 0 CPU/pil yükü
   - Bold'suz tipografi kuralına tam uyumlu (yalnızca 400 / 500)
   ========================================================= */
(function () {
  "use strict";

  const NG = (window.NG = window.NG || {});
  const HI_KEY = "ngmix_king_hi_v1";
  const HI_RANK_KEY = "ngmix_king_hi_rank_v1";
  const DIFF_KEY = "ngmix_king_diff_v1";
  const DPAD_KEY = "ngmix_king_dpad_v1";
  const TAU = Math.PI * 2;
  const MAX_PARTICLES = 110;
  const DRAG_SENS = 1.15;

  const DIFF_ORDER = ["easy", "normal", "hard"];
  const DIFF_DEFS = {
    easy: {
      id: "easy",
      tag: "EASY",
      color: "#2cff9a",
      startHp: 6,
      startBombs: 2,
      bossHpMult: 0.46,
      enemyHpMult: 0.80,
      bulletSpdMult: 0.72,
      fireIntervalMult: 1.24,
      dropChance: 0.28,
      scoreMult: 1.0,
      autoShield: true,
      permanentWingmen: false,
      chargeShot: false,
      perkBadge: "AUTO SHIELD",
      ranks: {
        tr: "Kablo Toplayan Çırak",
        en: "Cable Wrapper Intern",
        de: "Kabel-Azubi",
        es: "Aprendiz de Cables",
        fr: "Stagiaire Câbles"
      }
    },
    normal: {
      id: "normal",
      tag: "NORMAL",
      color: "#00f0ff",
      startHp: 5,
      startBombs: 2,
      bossHpMult: 0.64,
      enemyHpMult: 0.92,
      bulletSpdMult: 0.82,
      fireIntervalMult: 1.12,
      dropChance: 0.24,
      scoreMult: 1.5,
      autoShield: false,
      permanentWingmen: true,
      chargeShot: false,
      perkBadge: "2x WINGMAN",
      ranks: {
        tr: "KPSS Ataması Bekleyen Sesçi",
        en: "Intern Waiting for Full-Time",
        de: "Praktikant auf Jobsuche",
        es: "Técnico Esperando Plaza",
        fr: "Stagiaire en Attente de Poste"
      }
    },
    hard: {
      id: "hard",
      tag: "HARD",
      color: "#ffbf2e",
      startHp: 5,
      startBombs: 3,
      bossHpMult: 0.85,
      enemyHpMult: 1.0,
      bulletSpdMult: 0.90,
      fireIntervalMult: 1.02,
      dropChance: 0.22,
      scoreMult: 2.0,
      autoShield: false,
      permanentWingmen: false,
      chargeShot: true,
      perkBadge: "MASTER BEAM · 2x PTS",
      ranks: {
        tr: "SOUND ENGINEER",
        en: "CHIEF SOUND ENGINEER",
        de: "CHEF-TONINGENIEUR",
        es: "INGENIERO JEFE",
        fr: "INGÉNIEUR DU SON"
      }
    }
  };

  function getActiveLang() {
    try {
      if (NG.I18n && typeof NG.I18n.get === "function") {
        const l = NG.I18n.get();
        if (l) return String(l).toLowerCase();
      }
      const saved = localStorage.getItem("ngmix_lang");
      if (saved) return String(saved).toLowerCase();
    } catch (_) {}
    return "en";
  }

  function loadDiff() {
    try {
      const v = localStorage.getItem(DIFF_KEY);
      if (v && DIFF_DEFS[v]) return v;
    } catch (_) {}
    return "hard";
  }

  function saveDiff(id) {
    try {
      if (DIFF_DEFS[id]) localStorage.setItem(DIFF_KEY, id);
    } catch (_) {}
  }

  function getDiffDef() {
    return DIFF_DEFS[G.diff] || DIFF_DEFS.hard;
  }

  function getDiffRankName(diffId) {
    const def = DIFF_DEFS[diffId] || getDiffDef();
    const lang = getActiveLang();
    return def.ranks[lang] || def.ranks.en;
  }

  const STAGE_DEFS = [
    {
      num: 1,
      code: "STAGE 1",
      bossName: "DJ MONKEY",
      bossSub: "BASS APE 808",
      accent: "#00f0ff",
      accent2: "#ff9b26",
      gridRgb: "0, 240, 255",
      waveDur: 28.0,
      bossHp: 1650
    },
    {
      num: 2,
      code: "STAGE 2",
      bossName: "DJ ROBOT",
      bossSub: "CYBER-DECK MK2",
      accent: "#c066ff",
      accent2: "#00f0ff",
      gridRgb: "192, 102, 255",
      waveDur: 31.0,
      bossHp: 2150
    },
    {
      num: 3,
      code: "STAGE 3",
      bossName: "DJ ALIEN",
      bossSub: "FEEDBACK PHANTOM",
      accent: "#2cff9a",
      accent2: "#ffe047",
      gridRgb: "44, 255, 154",
      waveDur: 34.0,
      bossHp: 2500
    },
    {
      num: 4,
      code: "STAGE 4",
      bossName: "DJ OVERLOAD",
      bossSub: "RED CLIP TITAN",
      accent: "#ff3b5c",
      accent2: "#ffaa2b",
      gridRgb: "255, 59, 92",
      waveDur: 37.0,
      bossHp: 3000
    },
    {
      num: 5,
      code: "FINAL STAGE",
      bossName: "PUNK CENTURION",
      bossSub: "IMPERATOR GAIN",
      accent: "#ffbf2e",
      accent2: "#ff2e93",
      gridRgb: "255, 191, 46",
      waveDur: 40.0,
      bossHp: 4800
    }
  ];

  function loadHiScore() {
    try {
      const v = parseInt(localStorage.getItem(HI_KEY) || "0", 10);
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch (_) {
      return 0;
    }
  }

  function saveHiScore(val) {
    try {
      localStorage.setItem(HI_KEY, String(Math.max(0, Math.floor(val))));
    } catch (_) {}
  }

  function loadHiRank() {
    try {
      const r = localStorage.getItem(HI_RANK_KEY);
      return r ? String(r).toUpperCase() : "";
    } catch (_) {
      return "";
    }
  }

  function saveHiRank(tag) {
    try {
      if (tag) localStorage.setItem(HI_RANK_KEY, String(tag).toUpperCase());
    } catch (_) {}
  }

  function loadDpad() {
    try {
      return localStorage.getItem(DPAD_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function saveDpad(on) {
    try {
      localStorage.setItem(DPAD_KEY, on ? "1" : "0");
    } catch (_) {}
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function rand(lo, hi) {
    return lo + Math.random() * (hi - lo);
  }

  /* =========================================================
     ANA OYUN DURUMU & DOM REFERANSLARI
     ========================================================= */
  let rootEl = null;
  let canvas = null;
  let ctx = null;
  let sprites = null;
  let btnMuteEl = null;
  let btnDpadEl = null;
  let dpadEl = null;
  let dpadBtns = null;
  let btnBombEl = null;
  let btnShieldEl = null;
  let bombCdEl = null;
  let shieldCdEl = null;
  let modalEl = null;
  let audio = null;

  let rafId = 0;
  let lastTs = 0;
  let W = 1280;
  let H = 800;
  let bgSkyGrad = null;
  let bgGlowGrad = null;
  let bgGlowRgb = "";

  const keys = Object.create(null);
  const dpadState = { active: false, pointerId: null, dx: 0, dy: 0 };
  let pointerActive = false;
  let pointerId = null;
  let touchOriginX = 0;
  let touchOriginY = 0;
  let touchCurX = 0;
  let touchCurY = 0;
  let shipAnchorX = 0;
  let shipAnchorY = 0;

  const G = {
    open: false,
    mode: "title", // title | playing | victory | gameover
    diff: loadDiff(),
    dpadOn: loadDpad(),
    endless: false,
    endlessWave: 0,
    score: 0,
    hiScore: loadHiScore(),
    hiRank: loadHiRank(),
    newRecord: false,
    stageIdx: 0,
    stageTimer: 0,
    midBossSpawned: false,
    warningTimer: 0,
    bannerText: "",
    bannerSub: "",
    bannerTimer: 0,
    gridOffset: 0,
    shake: 0,
    hitStop: 0,
    flash: 0,
    flashColor: "#00f0ff",
    beatTimer: 0,
    beatStep: 0,
    combo: 0,
    comboTimer: 0,
    overdrive: 0, // 0..100
    overdriveTimer: 0,
    stars: [],
    rta: new Float32Array(32),
    rtaPeak: new Float32Array(32),
    player: null,
    bullets: [],
    ebullets: [],
    enemies: [],
    boss: null,
    powerups: [],
    particles: [],
    rings: [],
    afterimages: [],
    cascades: [],
    spawnTimer: 0
  };

  function getStageDef() {
    return STAGE_DEFS[G.stageIdx % STAGE_DEFS.length];
  }

  function getComboMult() {
    if (G.combo >= 16) return 8;
    if (G.combo >= 8) return 4;
    if (G.combo >= 3) return 2;
    return 1;
  }

  function registerCombo() {
    G.combo = Math.min(99, G.combo + 1);
    G.comboTimer = 3.8;
  }

  function addOverdrive(val) {
    if (G.overdriveTimer > 0) return;
    G.overdrive = Math.min(100, G.overdrive + val);
    if (G.overdrive >= 100) {
      G.overdrive = 0;
      G.overdriveTimer = 4.2;
      G.flash = 0.25;
      G.flashColor = "#ffbf2e";
      if (G.player) spawnRing(G.player.x, G.player.y, "#ffbf2e", 115);
      showBanner("OVERDRIVE ENGAGED", "MAX FIREPOWER · 1.5x SCORE", 1.5);
      if (audio) audio.playPowerup();
    }
  }

  function boostRta(energy, centerIdx) {
    const n = G.rta.length;
    const c = centerIdx == null ? Math.floor(Math.random() * n) : clamp(centerIdx, 0, n - 1);
    for (let i = 0; i < n; i++) {
      const dist = Math.abs(i - c);
      const falloff = Math.max(0, 1 - dist / 6);
      G.rta[i] = Math.min(1, G.rta[i] + energy * falloff * (0.65 + Math.random() * 0.35));
      if (G.rta[i] > G.rtaPeak[i]) G.rtaPeak[i] = G.rta[i];
    }
  }

  function initStars() {
    G.stars = [];
    for (let i = 0; i < 68; i++) {
      G.stars.push({
        x: Math.random(),
        y: Math.random() * 0.34,
        s: 0.7 + Math.random() * 1.7,
        p: Math.random() * TAU
      });
    }
  }

  function resetPlayer() {
    const d = getDiffDef();
    G.player = {
      x: W * 0.5,
      y: H * 0.82,
      vx: 0,
      vy: 0,
      bank: 0,
      hp: d.startHp,
      maxHp: d.startHp,
      invuln: 1.6,
      fireCd: 0,
      muzzleFlash: 0,
      charge: 0,
      v48Timer: 0,
      hpfTimer: 0,
      compTimer: 0,
      shieldTimer: 0,
      shieldCd: 0,
      bombCharges: d.startBombs,
      bombCd: 0,
      wingL: { x: W * 0.5 - 46, y: H * 0.84 },
      wingR: { x: W * 0.5 + 46, y: H * 0.84 }
    };
  }

  function startCampaign(endlessMode) {
    G.mode = "playing";
    G.endless = Boolean(endlessMode);
    if (!G.endless) {
      G.score = 0;
      G.newRecord = false;
      G.stageIdx = 0;
      G.endlessWave = 0;
      G.combo = 0;
      G.comboTimer = 0;
      G.overdrive = 0;
      G.overdriveTimer = 0;
      resetPlayer();
    } else {
      G.endlessWave += 1;
      G.stageIdx = (G.endlessWave - 1) % STAGE_DEFS.length;
      if (G.player) {
        G.player.hp = Math.min(G.player.maxHp, G.player.hp + 2);
        G.player.bombCharges = Math.min(3, G.player.bombCharges + 1);
        G.player.invuln = 1.6;
      } else {
        resetPlayer();
      }
    }
    G.bullets = [];
    G.ebullets = [];
    G.enemies = [];
    G.boss = null;
    G.powerups = [];
    G.particles = [];
    G.rings = [];
    G.afterimages = [];
    G.cascades = [];
    G.hitStop = 0;
    G.stageTimer = 0;
    G.midBossSpawned = false;
    G.warningTimer = 0;
    G.spawnTimer = 0.7;
    const st = getStageDef();
    showBanner(
      G.endless ? `ENDLESS WAVE ${G.endlessWave}` : `${st.code} · ${st.bossName}`,
      st.bossSub,
      2.4
    );
    updateModal();
  }

  function showBanner(title, sub, dur) {
    G.bannerText = title;
    G.bannerSub = sub || "";
    G.bannerTimer = dur || 2.2;
  }

  function addScore(pts) {
    const mult = getComboMult() * (G.overdriveTimer > 0 ? 1.5 : 1) * getDiffDef().scoreMult;
    G.score += Math.round(pts * mult);
    if (G.score > G.hiScore) {
      G.hiScore = G.score;
      G.hiRank = getDiffDef().tag;
      G.newRecord = true;
      saveHiScore(G.hiScore);
      saveHiRank(G.hiRank);
    }
  }

  function pushParticle(pt) {
    if (G.particles.length >= MAX_PARTICLES) {
      G.particles.shift();
    }
    G.particles.push(pt);
  }

  function spawnParticles(x, y, color, count, speed) {
    const spd = speed || 190;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const v = (0.3 + Math.random() * 0.9) * spd;
      const life = 0.24 + Math.random() * 0.4;
      pushParticle({
        kind: "spark",
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life,
        maxLife: life,
        size: 1.8 + Math.random() * 3.0,
        color
      });
    }
  }

  function spawnSmoke(x, y, count) {
    const n = count || 1;
    for (let i = 0; i < n; i++) {
      const life = 0.42 + Math.random() * 0.36;
      pushParticle({
        kind: "smoke",
        x: x + rand(-10, 10),
        y: y + rand(-6, 6),
        vx: rand(-24, 24),
        vy: rand(-52, -16),
        life,
        maxLife: life,
        size: 7 + Math.random() * 8,
        color: Math.random() < 0.35 ? "#ff7a33" : "#4b596b"
      });
    }
  }

  function spawnRing(x, y, color, maxR) {
    G.rings.push({ x, y, r: 8, maxR: maxR || 90, color, life: 0.42, maxLife: 0.42 });
  }

  function maybeDropPowerup(x, y, guaranteed) {
    const chance = getDiffDef().dropChance;
    if (!guaranteed && Math.random() > chance) return;
    const kinds = ["v48", "hpf", "comp", "heal"];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    G.powerups.push({
      x,
      y,
      vy: 108,
      kind,
      rot: 0
    });
  }

  function pushEnemyBullet(eb) {
    const spdM = getDiffDef().bulletSpdMult;
    eb.vx *= spdM;
    eb.vy *= spdM;
    G.ebullets.push(eb);
  }

  /* =========================================================
     ÖZEL AKSİYONLAR: MUTE BOMB & SHIELD
     ========================================================= */
  function triggerMuteBomb() {
    if (G.mode !== "playing" || !G.player) return;
    const p = G.player;
    if (p.bombCharges <= 0 || p.bombCd > 0) return;
    p.bombCharges -= 1;
    p.bombCd = 1.8;
    G.shake = 14;
    G.flash = 0.52;
    G.flashColor = "#ff3b5c";
    spawnRing(p.x, p.y, "#ff3b5c", Math.max(W, H) * 0.9);
    spawnRing(p.x, p.y, "#00f0ff", Math.max(W, H) * 0.65);
    for (let i = 0; i < G.rta.length; i++) {
      G.rta[i] = 1;
      G.rtaPeak[i] = 1;
    }
    if (audio) audio.playMuteBomb();

    G.ebullets.forEach((b) => spawnParticles(b.x, b.y, "#ff6b8b", 2, 95));
    G.ebullets.length = 0;

    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      if (e.kind === "midboss") {
        e.hp -= 240;
        spawnParticles(e.x, e.y, e.color, 14, 200);
        if (e.hp <= 0) {
          spawnSmoke(e.x, e.y, 4);
          spawnRing(e.x, e.y, "#ffbf2e", 110);
          registerCombo();
          addScore(e.pts);
          maybeDropPowerup(e.x, e.y, true);
          G.enemies.splice(i, 1);
        }
        continue;
      }
      spawnParticles(e.x, e.y, e.color, 8, 190);
      registerCombo();
      addScore(e.pts);
      G.enemies.splice(i, 1);
    }

    if (G.boss) {
      damageBoss(G.boss, G.boss.x, G.boss.y, 180, true);
    }
  }

  function triggerShield() {
    if (G.mode !== "playing" || !G.player) return;
    const p = G.player;
    if (p.shieldCd > 0 || p.shieldTimer > 0) return;
    p.shieldTimer = 3.8;
    p.shieldCd = 9.0;
    G.flash = 0.22;
    G.flashColor = "#2cff9a";
    spawnRing(p.x, p.y, "#2cff9a", 125);
    if (audio) audio.playShield();
  }

  /* =========================================================
     DÜŞMAN FİLOLARI (MAX 14 + MİNİ-BOSS) & 5 BOSS
     ========================================================= */
  function spawnMidBoss() {
    const st = getStageDef();
    const scale = (1 + G.endlessWave * 0.3) * getDiffDef().bossHpMult;
    const hp = Math.max(120, Math.round((420 + G.stageIdx * 85) * scale));
    G.enemies.push({
      kind: "midboss",
      x: W * 0.5,
      y: -66,
      targetY: H * 0.24,
      vx: 88,
      vy: 78,
      hp,
      maxHp: hp,
      r: 42,
      fireCd: 1.0,
      ringCd: 2.6,
      phase: 0,
      smokeCd: 0,
      color: st.accent2,
      pts: 950
    });
    showBanner("WARNING · HEAVY CRUISER", "MID-STAGE ASSAULT UNIT", 1.8);
    if (audio) audio.playWarning();
  }

  function spawnEnemyWave() {
    if (G.enemies.length >= 14) return;
    const st = getStageDef();
    const diff = 1 + G.stageIdx * 0.2 + G.endlessWave * 0.26;
    const eHpM = getDiffDef().enemyHpMult;
    const roll = Math.random();

    if (roll < 0.28) {
      // 6-7'li S-Dalga Avcı Filosu (swave)
      const fromRight = Math.random() < 0.5;
      const startX = fromRight ? W * 0.82 : W * 0.18;
      const count = Math.min(7, 14 - G.enemies.length);
      const hp = Math.max(10, Math.round(24 * diff * eHpM));
      for (let i = 0; i < count; i++) {
        G.enemies.push({
          kind: "swave",
          x: startX,
          y: -32 - i * 36,
          baseX: startX,
          swayAmp: Math.min(210, W * 0.23),
          swayDir: fromRight ? -1 : 1,
          vx: 0,
          vy: 138 * (0.95 + diff * 0.07),
          hp,
          maxHp: hp,
          r: 18,
          fireCd: rand(1.8, 3.2) + i * 0.15,
          phase: i * 0.48,
          smokeCd: 0,
          color: i % 2 === 0 ? st.accent : st.accent2,
          pts: 120
        });
      }
      return;
    }

    if (roll < 0.52) {
      // Çapraz Hızlı Interceptor Filosu (4-5 önleme jeti)
      const fromLeft = Math.random() < 0.5;
      const sx = fromLeft ? 48 : W - 48;
      const tx = G.player ? G.player.x : W * 0.5;
      const ty = G.player ? G.player.y : H * 0.78;
      const ang = Math.atan2(ty - (-20), tx - sx);
      const spd = 235 * (0.95 + diff * 0.07);
      const count = Math.min(4 + Math.floor(Math.random() * 2), 14 - G.enemies.length);
      const hp = Math.max(10, Math.round(22 * diff * eHpM));
      for (let i = 0; i < count; i++) {
        G.enemies.push({
          kind: "interceptor",
          x: sx + (fromLeft ? -i * 34 : i * 34),
          y: -24 - i * 34,
          vx: Math.cos(ang) * spd,
          vy: Math.max(145, Math.sin(ang) * spd),
          hp,
          maxHp: hp,
          r: 17,
          fireCd: rand(1.8, 2.8) + i * 0.14,
          phase: 0,
          smokeCd: 0,
          color: st.accent,
          pts: 135
        });
      }
      return;
    }

    if (roll < 0.76) {
      // Çift Kanatlı Ağır Filo: 1 bomber + 4 eskort drone + 2 spinner
      const bx = rand(Math.max(150, W * 0.24), W - Math.max(150, W * 0.24));
      const bHp = Math.max(40, Math.round(125 * diff * eHpM));
      G.enemies.push({
        kind: "bomber",
        x: bx,
        y: -52,
        vx: rand(-24, 24),
        vy: rand(62, 78),
        hp: bHp,
        maxHp: bHp,
        r: 32,
        fireCd: rand(1.8, 2.5),
        phase: Math.random() * TAU,
        smokeCd: 0,
        color: st.accent2,
        pts: 360
      });
      const eHp = Math.max(10, Math.round(25 * diff * eHpM));
      [-92, -46, 46, 92].forEach((ox, idx) => {
        if (G.enemies.length >= 14) return;
        G.enemies.push({
          kind: "drone",
          x: clamp(bx + ox, 36, W - 36),
          y: -74 - Math.abs(ox) * 0.32,
          vx: 0,
          vy: 98,
          hp: eHp,
          maxHp: eHp,
          r: 18,
          fireCd: rand(1.9, 3.2) + idx * 0.12,
          phase: idx * 0.5,
          smokeCd: 0,
          color: st.accent,
          pts: 120
        });
      });
      const sHp = Math.max(14, Math.round(34 * diff * eHpM));
      [-76, 76].forEach((ox) => {
        if (G.enemies.length >= 14) return;
        G.enemies.push({
          kind: "spinner",
          x: clamp(bx + ox, 40, W - 40),
          y: -30,
          vx: ox > 0 ? 32 : -32,
          vy: 108,
          hp: sHp,
          maxHp: sHp,
          r: 20,
          fireCd: rand(1.8, 3.0),
          phase: Math.random() * TAU,
          smokeCd: 0,
          color: st.accent2,
          pts: 150
        });
      });
      return;
    }

    // Klasik 5'li V-Formasyonu Avcı Filosu
    const cx = rand(Math.max(120, W * 0.18), W - Math.max(120, W * 0.18));
    const baseVy = rand(118, 148) * (0.95 + diff * 0.07);
    const hp = Math.max(10, Math.round(25 * diff * eHpM));
    for (let k = -2; k <= 2; k++) {
      if (G.enemies.length >= 14) break;
      G.enemies.push({
        kind: "drone",
        x: cx + k * 42,
        y: -36 - Math.abs(k) * 32,
        vx: 0,
        vy: baseVy,
        hp,
        maxHp: hp,
        r: 19,
        fireCd: rand(1.8, 3.2) + Math.abs(k) * 0.18,
        phase: k * 0.6,
        smokeCd: 0,
        color: k === 0 ? st.accent2 : st.accent,
        pts: 120
      });
    }
  }

  function spawnBoss() {
    const st = getStageDef();
    const scale = (1 + G.endlessWave * 0.35) * getDiffDef().bossHpMult;
    const hp = Math.max(300, Math.round(st.bossHp * scale));
    const b = {
      type: st.num, // 1..5
      name: st.bossName,
      sub: st.bossSub,
      accent: st.accent,
      accent2: st.accent2,
      x: W * 0.5,
      y: -120,
      targetY: H * 0.22,
      vx: 108,
      hp,
      maxHp: hp,
      phase: 1, // 1: %100-%50, 2: %50-%0 ENRAGE
      enrageGlow: 0,
      smokeCd: 0,
      w: Math.min(220, W * 0.28),
      h: 98,
      t: 0,
      fireCd: 0.8,
      specialCd: 1.6,
      hitFlash: 0,
      diveState: 0,
      diveTimer: 0,
      diveTargetX: W * 0.5,
      diveTargetY: H * 0.62,
      laserState: 0,
      laserTimer: 0,
      laserAngle: 0,
      spiralAngle: 0,
      towers: null,
      warpCd: 1.85,
      pullActive: false,
      cores: null,
      turretCd: 1.05,
      barrageState: 0,
      barrageTimer: 0,
      barragePhase: 0,
      drones: null,
      beamState: 0,
      beamTimer: 0,
      beamX: W * 0.5,
      peakTriggered: false,
      peakSparkCd: 0
    };

    if (b.type === 3) {
      const tHp = Math.round(380 * scale);
      b.towers = [
        { side: -1, ox: -124, oy: 12, hp: tHp, maxHp: tHp, r: 30, hitFlash: 0 },
        { side: 1, ox: 124, oy: 12, hp: tHp, maxHp: tHp, r: 30, hitFlash: 0 }
      ];
    } else if (b.type === 4) {
      const c1 = Math.round(950 * scale);
      const c2 = Math.round(1000 * scale);
      const c3 = Math.round(1050 * scale);
      b.cores = [
        { label: "LOW", ox: -68, oy: 40, color: "#ff3b5c", hp: c1, maxHp: c1, r: 20, hitFlash: 0 },
        { label: "MID", ox: 0, oy: 40, color: "#ffaa2b", hp: c2, maxHp: c2, r: 20, hitFlash: 0 },
        { label: "HIGH", ox: 68, oy: 40, color: "#00f0ff", hp: c3, maxHp: c3, r: 20, hitFlash: 0 }
      ];
      b.hp = c1 + c2 + c3;
      b.maxHp = b.hp;
    } else if (b.type === 5) {
      const dHp = Math.round(480 * scale);
      b.drones = [
        { angle: Math.PI * 0.78, dist: 134, hp: dHp, maxHp: dHp, r: 26, hitFlash: 0 },
        { angle: Math.PI * 0.22, dist: 134, hp: dHp, maxHp: dHp, r: 26, hitFlash: 0 }
      ];
    }

    G.boss = b;
    showBanner(`BOSS · ${st.bossName}`, st.bossSub, 2.2);
  }

  function triggerBossEnrage(b) {
    if (!b || b.phase >= 2) return;
    b.phase = 2;
    b.enrageGlow = 1;
    G.shake = 15;
    G.flash = 0.4;
    G.flashColor = "#ff3b5c";
    spawnRing(b.x, b.y, "#ff3b5c", 190);
    spawnRing(b.x, b.y, b.accent, 130);
    spawnParticles(b.x, b.y, "#ffaa2b", 24, 250);
    spawnSmoke(b.x, b.y, 4);
    showBanner(`${b.name} · PHASE 2 ENRAGE!`, "OVERLOAD ATTACK PATTERN", 1.8);
    if (audio) audio.playEnrage();
  }

  function getActiveCoreIdx(boss) {
    if (!boss || !boss.cores) return -1;
    for (let i = 0; i < boss.cores.length; i++) {
      if (boss.cores[i].hp > 0) return i;
    }
    return -1;
  }

  function damageBoss(boss, hx, hy, dmg, bypassShield, bullet) {
    if (!boss) return false;

    if (boss.y < boss.targetY - 6 && !bypassShield) {
      dmg = Math.max(1, Math.round(dmg * 0.2));
    }

    if (boss.type === 3 && boss.towers && !bypassShield) {
      for (const tw of boss.towers) {
        if (tw.hp <= 0) continue;
        if (bullet && bullet.hitSet && bullet.hitSet.has(tw)) continue;
        const tx = boss.x + tw.ox;
        const ty = boss.y + tw.oy;
        if (Math.hypot(hx - tx, hy - ty) <= tw.r + 14) {
          if (bullet && bullet.hitSet) bullet.hitSet.add(tw);
          tw.hp = Math.max(0, tw.hp - dmg);
          tw.hitFlash = 0.12;
          addOverdrive(0.75);
          spawnParticles(hx, hy, "#ffe047", 4, 145);
          if (audio) audio.playHit();
          if (tw.hp <= 0) {
            G.shake = 11;
            spawnParticles(tx, ty, "#2cff9a", 22, 240);
            spawnSmoke(tx, ty, 4);
            spawnRing(tx, ty, "#2cff9a", 105);
            registerCombo();
            addScore(650);
            maybeDropPowerup(tx, ty, true);
            if (audio) audio.playExplode(true);
            if (boss.towers.every((t) => t.hp <= 0)) {
              triggerBossEnrage(boss);
            }
          }
          return true;
        }
      }
      const anyTowerAlive = boss.towers.some((tw) => tw.hp > 0);
      if (anyTowerAlive) {
        if (bullet && bullet.hitSet) bullet.hitSet.add(boss);
        spawnParticles(hx, hy, "#00f0ff", 3, 110);
        if (audio) audio.playRicochet();
        return true;
      }
    }

    if (boss.type === 4 && boss.cores) {
      const activeIdx = getActiveCoreIdx(boss);
      if (activeIdx >= 0) {
        const core = boss.cores[activeIdx];
        if (bullet && bullet.hitSet && bullet.hitSet.has(core)) return false;
        const cx = boss.x + core.ox;
        const cy = boss.y + core.oy;
        if (bypassShield || Math.hypot(hx - cx, hy - cy) <= core.r + 24) {
          if (bullet && bullet.hitSet) bullet.hitSet.add(core);
          core.hp = Math.max(0, core.hp - dmg);
          core.hitFlash = 0.12;
          boss.hitFlash = 0.08;
          boss.hp = boss.cores.reduce((s, c) => s + Math.max(0, c.hp), 0);
          addOverdrive(0.85);
          spawnParticles(cx, cy, core.color, 4, 150);
          if (audio) audio.playHit();
          if (core.hp <= 0) {
            G.shake = 12;
            spawnParticles(cx, cy, core.color, 24, 260);
            spawnSmoke(cx, cy, 4);
            spawnRing(cx, cy, core.color, 115);
            registerCombo();
            addScore(800);
            maybeDropPowerup(cx, cy, true);
            if (audio) audio.playExplode(true);
          }
          if (boss.hp <= boss.maxHp * 0.5 && boss.phase === 1) {
            triggerBossEnrage(boss);
          }
          if (boss.hp <= 0) handleBossDefeated(boss);
          return true;
        } else {
          if (bullet && bullet.hitSet) bullet.hitSet.add(boss);
          spawnParticles(hx, hy, "#ffaa2b", 3, 95);
          if (audio) audio.playRicochet();
          return true;
        }
      }
    }

    if (boss.type === 5 && boss.drones && !bypassShield) {
      for (const dr of boss.drones) {
        if (dr.hp <= 0) continue;
        if (bullet && bullet.hitSet && bullet.hitSet.has(dr)) continue;
        const dx = boss.x + Math.cos(dr.angle) * dr.dist;
        const dy = boss.y + Math.sin(dr.angle) * dr.dist * 0.56 + 14;
        if (Math.hypot(hx - dx, hy - dy) <= dr.r + 14) {
          if (bullet && bullet.hitSet) bullet.hitSet.add(dr);
          dr.hp = Math.max(0, dr.hp - dmg);
          dr.hitFlash = 0.12;
          addOverdrive(0.8);
          spawnParticles(hx, hy, "#ffbf2e", 4, 140);
          if (audio) audio.playHit();
          if (dr.hp <= 0) {
            G.shake = 12;
            spawnParticles(dx, dy, "#ff2e93", 22, 245);
            spawnSmoke(dx, dy, 4);
            spawnRing(dx, dy, "#ffbf2e", 100);
            registerCombo();
            addScore(850);
            maybeDropPowerup(dx, dy, true);
            if (audio) audio.playExplode(true);
          }
          return true;
        }
      }
      // En az bir MIX Scutum kalkan dronu hayattayken Centurion ana gövdesi %65 hasar direnci kazanır
      if (boss.drones.some((dr) => dr.hp > 0)) {
        dmg = Math.max(1, Math.round(dmg * 0.35));
        spawnParticles(hx, hy, "#ffbf2e", 4, 155);
        if (audio) audio.playRicochet();
      }
    }

    if (bullet && bullet.hitSet && bullet.hitSet.has(boss)) return false;
    if (bullet && bullet.hitSet) bullet.hitSet.add(boss);

    boss.hp = Math.max(0, boss.hp - dmg);
    boss.hitFlash = 0.09;
    addOverdrive(0.75);
    boostRta(0.32, Math.floor((hx / W) * G.rta.length));
    spawnParticles(hx, hy, boss.accent, 3, 130);
    if (audio) audio.playHit();

    if (boss.hp <= boss.maxHp * 0.5 && boss.phase === 1) {
      triggerBossEnrage(boss);
    }

    if (boss.type === 5 && !boss.peakTriggered && boss.hp > 0 && boss.hp <= boss.maxHp * 0.25) {
      boss.peakTriggered = true;
      G.shake = Math.max(G.shake, 11);
      G.flash = Math.max(G.flash, 0.32);
      G.flashColor = "#ff3b5c";
      spawnRing(boss.x, boss.y - 2, "#ff3b5c", 145);
      spawnParticles(boss.x - 14, boss.y - 1, "#ff3b5c", 12, 220);
      spawnParticles(boss.x + 14, boss.y - 1, "#ff3b5c", 12, 220);
      showBanner("PEAK OVERLOAD · +24 dB", "IMPERATOR GAIN · CRITICAL CLIP", 1.7);
      if (audio) audio.playWarning();
    }

    if (boss.hp <= 0) {
      handleBossDefeated(boss);
    }
    return true;
  }

  function handleBossDefeated(boss) {
    G.boss = null;
    G.ebullets.length = 0;
    G.shake = 22;
    G.hitStop = 0.025;
    G.flash = 0.72;
    G.flashColor = boss.accent;
    spawnParticles(boss.x, boss.y, boss.accent, 36, 330);
    spawnParticles(boss.x, boss.y, boss.accent2, 26, 260);
    spawnSmoke(boss.x, boss.y, 7);
    spawnRing(boss.x, boss.y, boss.accent, 250);
    spawnRing(boss.x, boss.y, "#ffffff", 160);
    if (boss.type === 5) {
      // Punk Centurion çoklu final patlama kaskadı (miğfer, omuz zırhları & merkez)
      const seq = [
        { ox: -54, oy: 22, delay: 0.12, color: "#ffbf2e", maxR: 130, big: false },
        { ox: 56, oy: 24, delay: 0.24, color: "#ff2e93", maxR: 135, big: false },
        { ox: 0, oy: -28, delay: 0.38, color: "#00f0ff", maxR: 155, big: true },
        { ox: -36, oy: -12, delay: 0.52, color: "#ff3b5c", maxR: 145, big: false },
        { ox: 38, oy: -10, delay: 0.66, color: "#ffbf2e", maxR: 150, big: false },
        { ox: 0, oy: 8, delay: 0.84, color: "#ffffff", maxR: 260, big: true }
      ];
      seq.forEach((s) => {
        G.cascades.push({
          x: boss.x + s.ox,
          y: boss.y + s.oy,
          delay: s.delay,
          color: s.color,
          maxR: s.maxR,
          big: s.big
        });
      });
    }
    for (let i = 0; i < G.rta.length; i++) {
      G.rta[i] = 1;
      G.rtaPeak[i] = 1;
    }
    registerCombo();
    addScore(1800 + boss.type * 500 + G.endlessWave * 600);
    maybeDropPowerup(boss.x, boss.y, true);
    if (audio) audio.playExplode(true);

    if (!G.endless && G.stageIdx >= STAGE_DEFS.length - 1) {
      G.mode = "victory";
      if (audio) audio.playVictory();
      updateModal();
      return;
    }

    if (G.endless) {
      G.endlessWave += 1;
      G.stageIdx = (G.endlessWave - 1) % STAGE_DEFS.length;
    } else {
      G.stageIdx += 1;
    }
    G.stageTimer = 0;
    G.midBossSpawned = false;
    G.warningTimer = 0;
    G.spawnTimer = 1.4;
    if (G.player) {
      G.player.hp = Math.min(G.player.maxHp, G.player.hp + 1);
      if (G.player.bombCharges < 3) G.player.bombCharges += 1;
    }
    const nextSt = getStageDef();
    showBanner(
      G.endless ? `ENDLESS WAVE ${G.endlessWave}` : `${nextSt.code} · ${nextSt.bossName}`,
      nextSt.bossSub,
      2.6
    );
  }

  /* =========================================================
     OYUNCU SİLAHLARI & WİNGMAN SENKRON ATEŞ (ADİL DENGE)
     ========================================================= */
  function firePlayerWeapons(p) {
    const isHpf = p.hpfTimer > 0;
    const isV48 = p.v48Timer > 0;
    const isComp = p.compTimer > 0;
    const isOd = G.overdriveTimer > 0;
    const comboMult = getComboMult();
    const rateBonus = comboMult >= 8 ? 0.92 : (comboMult >= 4 ? 0.95 : (comboMult >= 2 ? 0.98 : 1));

    const baseCd = isComp ? 0.15 : 0.16;
    p.fireCd = Math.max(0.145, baseCd * rateBonus * (isOd ? 0.92 : 1));
    p.muzzleFlash = 0.05;
    boostRta(0.22, Math.floor((p.x / W) * G.rta.length));
    if (audio) audio.playLaser(isOd ? "overdrive" : (isHpf ? "hpf" : (isV48 ? "v48" : "std")));

    const dmgScale = isOd ? 1.15 : 1;

    if (isHpf) {
      G.bullets.push({
        x: p.x,
        y: p.y - 28,
        vx: 0,
        vy: -900,
        dmg: Math.round(26 * dmgScale),
        pierce: 4,
        w: 11,
        h: 38,
        kind: isOd ? "overdrive" : "hpf",
        color: isOd ? "#ffbf2e" : "#00f0ff",
        hitSet: new Set()
      });
      if (isV48 || isOd) {
        G.bullets.push(
          { x: p.x - 16, y: p.y - 18, vx: -115, vy: -780, dmg: Math.round(12 * dmgScale), pierce: 0, w: 5.2, h: 22, kind: isOd ? "overdrive" : "v48", color: "#ffbf2e" },
          { x: p.x + 16, y: p.y - 18, vx: 115, vy: -780, dmg: Math.round(12 * dmgScale), pierce: 0, w: 5.2, h: 22, kind: isOd ? "overdrive" : "v48", color: "#ffbf2e" }
        );
      }
    } else if (isV48 || isOd) {
      const bk = isOd ? "overdrive" : "v48";
      G.bullets.push(
        { x: p.x, y: p.y - 26, vx: 0, vy: -800, dmg: Math.round(15 * dmgScale), pierce: 0, w: 6, h: 26, kind: bk, color: "#ffbf2e" },
        { x: p.x - 15, y: p.y - 18, vx: -125, vy: -760, dmg: Math.round(15 * dmgScale), pierce: 0, w: 5, h: 22, kind: bk, color: "#ff9b26" },
        { x: p.x + 15, y: p.y - 18, vx: 125, vy: -760, dmg: Math.round(15 * dmgScale), pierce: 0, w: 5, h: 22, kind: bk, color: "#ff9b26" }
      );
    } else {
      G.bullets.push(
        { x: p.x - 8, y: p.y - 22, vx: 0, vy: -780, dmg: Math.round(13 * dmgScale), pierce: 0, w: 4.5, h: 22, kind: "std", color: "#00f0ff" },
        { x: p.x + 8, y: p.y - 22, vx: 0, vy: -780, dmg: Math.round(13 * dmgScale), pierce: 0, w: 4.5, h: 22, kind: "std", color: "#00f0ff" }
      );
    }

    // +48V, COMP veya NORMAL rütbesinde (permanentWingmen) 2 Mini Wingman senkronize ateş eder
    const diffDef = getDiffDef();
    if (isV48 || isComp || diffDef.permanentWingmen) {
      const wCol = isComp ? "#2cff9a" : (isV48 ? "#ffbf2e" : "#00f0ff");
      G.bullets.push(
        { x: p.wingL.x, y: p.wingL.y - 14, vx: -18, vy: -760, dmg: Math.round(9 * dmgScale), pierce: 0, w: 4, h: 18, kind: "wing", color: wCol },
        { x: p.wingR.x, y: p.wingR.y - 14, vx: 18, vy: -760, dmg: Math.round(9 * dmgScale), pierce: 0, w: 4, h: 18, kind: "wing", color: wCol }
      );
    }
  }

  function fireMasterBusCharge(p) {
    G.bullets.push({
      x: p.x,
      y: p.y - 38,
      vx: 0,
      vy: -960,
      dmg: 95,
      pierce: 10,
      w: 28,
      h: 66,
      kind: "masterbeam",
      color: "#00f0ff",
      hitSet: new Set()
    });
    p.charge = 0;
    p.muzzleFlash = 0.1;
    G.shake = Math.max(G.shake, 4.5);
    spawnRing(p.x, p.y - 26, "#ffbf2e", 58);
    spawnParticles(p.x, p.y - 30, "#00f0ff", 10, 170);
    boostRta(0.55, Math.floor((p.x / W) * G.rta.length));
    if (audio) audio.playBeam();
  }

  function damagePlayer() {
    const p = G.player;
    if (!p || p.invuln > 0 || p.shieldTimer > 0) return;
    // EASY rütbesi özel perk: AUTO SHIELD (kalkan hazırsa hasarı otomatik engeller)
    if (getDiffDef().autoShield && p.shieldCd <= 0) {
      triggerShield();
      p.invuln = 0.55;
      showBanner("AUTO SHIELD ACTIVATED", "IMPACT ABSORBED", 1.1);
      return;
    }
    p.hp -= 1;
    p.invuln = 1.8;
    G.combo = 0;
    G.comboTimer = 0;
    G.shake = 13;
    G.flash = 0.45;
    G.flashColor = "#ff3b5c";
    spawnParticles(p.x, p.y, "#ff3b5c", 18, 240);
    spawnSmoke(p.x, p.y, 3);
    spawnRing(p.x, p.y, "#ff3b5c", 115);
    if (audio) audio.playPlayerHit();

    if (p.hp <= 0) {
      G.mode = "gameover";
      if (audio) audio.playGameOver();
      updateModal();
    }
  }

  /* =========================================================
     2 FAZLI BOSS YAPAY ZEKASI (OKUNABİLİR & ADİL)
     ========================================================= */
  function pointToSegDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0.001) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function predictiveAim(sx, sy, bulletSpd) {
    const p = G.player;
    if (!p) return Math.PI * 0.5;
    const dist = Math.hypot(p.x - sx, p.y - sy);
    const leadT = clamp(dist / Math.max(120, bulletSpd), 0.06, 0.45);
    const tx = clamp(p.x + (p.vx || 0) * leadT * 0.35, 36, W - 36);
    const ty = clamp(p.y + (p.vy || 0) * leadT * 0.35, H * 0.36, H - 36);
    return Math.atan2(ty - sy, tx - sx);
  }

  function updateBoss(b, dt) {
    b.t += dt;
    if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
    if (b.towers) b.towers.forEach((tw) => { if (tw.hitFlash > 0) tw.hitFlash = Math.max(0, tw.hitFlash - dt); });
    if (b.cores) b.cores.forEach((c) => { if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt); });
    if (b.drones) {
      b.drones.forEach((dr, idx) => {
        if (dr.hitFlash > 0) dr.hitFlash = Math.max(0, dr.hitFlash - dt);
        const orbitSpd = b.phase === 2 ? 2.5 : 1.85;
        dr.angle = (idx === 0 ? Math.PI * 0.78 : Math.PI * 0.22) + Math.sin(b.t * orbitSpd + idx * Math.PI) * 0.34;
      });
    }

    const hpRatio = b.hp / b.maxHp;
    if (hpRatio < 0.72) {
      b.smokeCd -= dt;
      if (b.smokeCd <= 0) {
        b.smokeCd = b.phase === 2 ? 0.12 : 0.22;
        const sx = b.x + rand(-b.w * 0.35, b.w * 0.35);
        const sy = b.y + rand(-18, 22);
        spawnSmoke(sx, sy, 1);
        if (b.phase === 2 && Math.random() < 0.5) {
          spawnParticles(sx, sy, "#ffaa2b", 2, 110);
        }
      }
    }

    const p = G.player;
    const enrage = b.phase === 2;
    const fi = getDiffDef().fireIntervalMult;
    const pad = Math.max(138, b.w * 0.62);
    const speedBoost = (1 + G.endlessWave * 0.12) * (enrage ? 1.28 : 1.0);

    const entering = b.y < b.targetY - 4 && b.diveState === 0;
    if (entering) {
      b.y += (b.targetY - b.y) * Math.min(1, dt * 3.6);
    } else if (!(b.type === 1 && b.diveState > 0)) {
      b.x += b.vx * speedBoost * dt;
      if (b.x < pad) { b.x = pad; b.vx = Math.abs(b.vx); }
      if (b.x > W - pad) { b.x = W - pad; b.vx = -Math.abs(b.vx); }
      b.y = b.targetY + Math.sin(b.t * (enrage ? 2.6 : 2.0)) * 14;
    }

    b.fireCd -= dt;
    b.specialCd -= dt;

    /* --- STAGE 1: DJ MONKEY (BASS APE 808) --- */
    if (b.type === 1) {
      if (b.diveState > 0) {
        b.diveTimer -= dt;
        if (b.diveState === 1) {
          if (p) b.diveTargetX = clamp(p.x + (p.vx || 0) * 0.2, pad, W - pad);
          b.x += (b.diveTargetX - b.x) * Math.min(1, dt * 4.5);
          if (b.diveTimer <= 0) {
            b.diveState = 2;
            b.diveTimer = 0.68;
            if (audio) audio.playBeam();
          }
        } else if (b.diveState === 2) {
          b.x += (b.diveTargetX - b.x) * Math.min(1, dt * 5.8);
          b.y += (b.diveTargetY - b.y) * Math.min(1, dt * 7.2);
          if (p && Math.hypot(p.x - b.x, p.y - b.y) < 46) damagePlayer();
          if (b.diveTimer <= 0) {
            for (let k = -2; k <= 2; k++) {
              const a = Math.PI * 0.5 + k * 0.24;
              pushEnemyBullet({
                x: b.x + k * 14,
                y: b.y + 30,
                vx: Math.cos(a) * 255,
                vy: Math.sin(a) * 255,
                r: 8.5,
                kind: "banana",
                rot: k * 0.5,
                color: k % 2 === 0 ? "#ffe135" : "#ff9b26"
              });
            }
            spawnRing(b.x, b.y + 20, "#ff9b26", 130);
            b.diveState = 3;
            b.diveTimer = 0.85;
          }
        } else if (b.diveState === 3) {
          b.y += (b.targetY - b.y) * Math.min(1, dt * 4.5);
          if (b.diveTimer <= 0 || Math.abs(b.y - b.targetY) < 10) {
            b.diveState = 0;
            b.specialCd = (enrage ? 2.8 : 3.4) * fi;
          }
        }
        return;
      }

      if (b.fireCd <= 0) {
        b.fireCd = clamp((enrage ? 0.85 : 1.08) - G.endlessWave * 0.05, 0.75, 1.15) * fi;
        const spd = enrage ? 265 : 235;
        const aim = predictiveAim(b.x, b.y + 38, spd);
        const spread = enrage ? 2 : 1;
        for (let k = -spread; k <= spread; k++) {
          const a = aim + k * 0.19;
          pushEnemyBullet({
            x: b.x + (k < 0 ? -44 : (k > 0 ? 44 : 0)),
            y: b.y + 38,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            r: 8.5,
            kind: "banana",
            rot: k * 0.6,
            color: k % 2 === 0 ? "#ffe135" : "#00f0ff"
          });
        }
        boostRta(0.35, 16);
      }

      if (!entering && b.specialCd <= 0) {
        if (enrage && Math.random() < 0.55) {
          b.diveState = 1;
          b.diveTimer = 0.75;
          b.diveTargetX = p ? clamp(p.x, pad, W - pad) : W * 0.5;
          b.diveTargetY = Math.min(H * 0.62, p ? p.y - 45 : H * 0.58);
          if (audio) audio.playWarning();
        } else {
          b.specialCd = (enrage ? 2.8 : 3.4) * fi;
          const n = enrage ? 10 : 8;
          spawnRing(b.x, b.y + 20, "#ffe135", 150);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + b.t * 1.1;
            pushEnemyBullet({
              x: b.x,
              y: b.y + 24,
              vx: Math.cos(a) * 220,
              vy: Math.sin(a) * 220 + 45,
              r: 7.8,
              kind: i % 2 === 0 ? "banana" : "vinyl",
              rot: i * 0.4,
              color: i % 2 === 0 ? "#ffe135" : "#00f0ff"
            });
          }
        }
      }
      return;
    }

    /* --- STAGE 2: DJ ROBOT (CYBER-DECK MK2) --- */
    if (b.type === 2) {
      if (!entering && b.laserState === 0 && b.specialCd <= 0) {
        b.laserState = 1;
        b.laserTimer = enrage ? 0.75 : 0.9;
        b.laserAngle = 0.36;
      } else if (b.laserState === 1) {
        b.laserTimer -= dt;
        if (b.laserTimer <= 0) {
          b.laserState = 2;
          b.laserTimer = enrage ? 1.2 : 1.0;
          boostRta(0.7, 16);
          if (audio) audio.playBeam();
        }
      } else if (b.laserState === 2) {
        b.laserTimer -= dt;
        b.laserAngle = Math.sin(b.t * (enrage ? 3.2 : 2.4)) * 0.44;
        if (p) {
          const lx1 = b.x - 62, ly1 = b.y + 38;
          const rx1 = b.x + 62, ry1 = b.y + 38;
          const len = H * 1.1;
          const aL = Math.PI * 0.5 - 0.24 + b.laserAngle;
          const aR = Math.PI * 0.5 + 0.24 - b.laserAngle;
          const dL = pointToSegDist(p.x, p.y, lx1, ly1, lx1 + Math.cos(aL) * len, ly1 + Math.sin(aL) * len);
          const dR = pointToSegDist(p.x, p.y, rx1, ry1, rx1 + Math.cos(aR) * len, ry1 + Math.sin(aR) * len);
          if (dL < 16 || dR < 16) damagePlayer();
        }
        if (b.laserTimer <= 0) {
          b.laserState = 0;
          b.specialCd = (enrage ? 2.6 : 3.3) * fi;
        }
      }

      if (b.fireCd <= 0) {
        b.fireCd = (enrage ? 0.78 : 1.05) * fi;
        if (enrage) {
          b.spiralAngle += 0.52;
          for (let s = 0; s < 3; s++) {
            const a1 = b.spiralAngle + (s / 3) * TAU;
            pushEnemyBullet({
              x: b.x,
              y: b.y + 22,
              vx: Math.cos(a1) * 235,
              vy: Math.sin(a1) * 235 + 45,
              r: 6.2,
              kind: "orb",
              color: s % 2 === 0 ? "#c066ff" : "#00f0ff"
            });
          }
          if (Math.floor(b.t * 2) % 3 === 0) {
            [-86, 86].forEach((ox) => {
              pushEnemyBullet({
                x: b.x + ox,
                y: b.y + 18,
                vx: ox * 0.8,
                vy: 185,
                r: 6.8,
                kind: "missile",
                homing: 1.15,
                color: "#ff3b5c"
              });
            });
            if (audio) audio.playMissile();
          }
        } else {
          [-86, 86].forEach((ox) => {
            pushEnemyBullet({
              x: b.x + ox,
              y: b.y + 18,
              vx: ox * 0.75,
              vy: 180,
              r: 6.8,
              kind: "missile",
              homing: 1.1,
              color: "#ff3b5c"
            });
          });
          const aim = predictiveAim(b.x, b.y + 36, 255);
          for (let i = -1; i <= 1; i++) {
            const a = aim + i * 0.18;
            pushEnemyBullet({
              x: b.x + i * 24,
              y: b.y + 36,
              vx: Math.cos(a) * 255,
              vy: Math.sin(a) * 255,
              r: 6.2,
              kind: "orb",
              color: "#c066ff"
            });
          }
          if (audio) audio.playMissile();
        }
      }
      return;
    }

    /* --- STAGE 3: DJ ALIEN (FEEDBACK PHANTOM) --- */
    if (b.type === 3) {
      b.pullActive = !entering && (Math.sin(b.t * 1.5) > 0.35 || enrage);
      if (b.pullActive && p) {
        const pullDir = Math.sign(b.x - p.x);
        p.x = clamp(p.x + pullDir * (enrage ? 56 : 38) * dt, 34, W - 34);
      }

      if (enrage) {
        b.warpCd -= dt;
        if (b.warpCd <= 0) {
          b.warpCd = 1.95 * fi;
          const oldX = b.x;
          const oldY = b.y;
          const side = b.x < W * 0.5 ? 1 : -1;
          const newX = clamp(W * 0.5 + side * rand(W * 0.18, W * 0.34), pad, W - pad);
          for (let k = 0; k < 4; k++) {
            const f = k / 4;
            G.afterimages.push({
              x: oldX + (newX - oldX) * f,
              y: oldY,
              life: 0.28 - f * 0.05,
              maxLife: 0.28,
              color: "#2cff9a"
            });
          }
          b.x = newX;
          spawnRing(oldX, oldY, "#2cff9a", 85);
          spawnRing(b.x, b.y, "#ffe047", 95);
          if (audio) audio.playWarp();
          const aim = predictiveAim(b.x, b.y + 28, 275);
          for (let k = -3; k <= 3; k++) {
            const a = aim + k * 0.16;
            pushEnemyBullet({
              x: b.x,
              y: b.y + 28,
              vx: Math.cos(a) * 275,
              vy: Math.sin(a) * 275,
              r: 7.0,
              kind: "wave",
              color: k % 2 === 0 ? "#2cff9a" : "#ffe047"
            });
          }
        }
      }

      if (b.fireCd <= 0) {
        b.fireCd = (enrage ? 0.85 : 1.05) * fi;
        if (b.towers) {
          b.towers.forEach((tw) => {
            if (tw.hp <= 0) return;
            const tx = b.x + tw.ox;
            const ty = b.y + tw.oy + 24;
            const aim = predictiveAim(tx, ty, 250);
            for (let k = -1; k <= 1; k += 2) {
              const a = aim + k * 0.18;
              pushEnemyBullet({
                x: tx,
                y: ty,
                vx: Math.cos(a) * 250,
                vy: Math.sin(a) * 250,
                r: 6.6,
                kind: "wave",
                color: "#2cff9a"
              });
            }
          });
        }
        if (p) {
          const aim = predictiveAim(b.x, b.y + 32, 270);
          const cnt = enrage ? 3 : 1;
          for (let i = 0; i < cnt; i++) {
            const a = aim + (i - (cnt - 1) * 0.5) * 0.2;
            pushEnemyBullet({
              x: b.x,
              y: b.y + 32,
              vx: Math.cos(a) * 270,
              vy: Math.sin(a) * 270,
              r: 6.8,
              kind: "orb",
              color: "#ffe047"
            });
          }
        }
      }
      return;
    }

    /* --- STAGE 4: DJ OVERLOAD (RED CLIP TITAN) --- */
    if (b.type === 4) {
      const activeIdx = getActiveCoreIdx(b);
      b.turretCd -= dt;

      if (!entering && b.barrageState === 0 && b.specialCd <= 0) {
        b.barrageState = 1;
        b.barrageTimer = enrage ? 0.78 : 0.92;
        b.barragePhase = (b.barragePhase + 1) % 2;
        if (audio) audio.playWarning();
      } else if (b.barrageState === 1) {
        b.barrageTimer -= dt;
        if (b.barrageTimer <= 0) {
          b.barrageState = 2;
          b.barrageTimer = enrage ? 1.05 : 0.9;
          if (audio) audio.playBeam();
        }
      } else if (b.barrageState === 2) {
        b.barrageTimer -= dt;
        if (p) {
          const lanes = b.barragePhase === 0 ? [0.22, 0.5, 0.78] : [0.34, 0.66];
          for (let i = 0; i < lanes.length; i++) {
            if (Math.abs(p.x - W * lanes[i]) < 12 && p.y > b.y + 20) {
              damagePlayer();
              break;
            }
          }
        }
        if (b.barrageTimer <= 0) {
          b.barrageState = 0;
          b.specialCd = (enrage ? 2.9 : 3.6) * fi;
        }
      }

      if (b.turretCd <= 0) {
        b.turretCd = (enrage ? 0.95 : 1.15) * fi;
        [-98, 98].forEach((tx) => {
          const sx = b.x + tx;
          const sy = b.y + 24;
          const aim = predictiveAim(sx, sy, 260);
          pushEnemyBullet({
            x: sx,
            y: sy,
            vx: Math.cos(aim) * 260,
            vy: Math.sin(aim) * 260,
            r: 6.8,
            kind: "clip",
            color: "#ff3b5c"
          });
        });
      }

      if (b.fireCd <= 0) {
        if (activeIdx === 0) {
          b.fireCd = (enrage ? 0.85 : 1.05) * fi;
          for (let i = -2; i <= 2; i++) {
            const a = Math.PI * 0.5 + i * 0.24;
            pushEnemyBullet({
              x: b.x - 66 + i * 12,
              y: b.y + 38,
              vx: Math.cos(a) * 240,
              vy: Math.sin(a) * 240,
              r: 8.5,
              kind: "orb",
              color: "#ff3b5c"
            });
          }
        } else if (activeIdx === 1) {
          b.fireCd = (enrage ? 0.8 : 0.96) * fi;
          const sway = Math.sin(b.t * 4.0) * 0.34;
          for (let i = -2; i <= 2; i++) {
            const a = Math.PI * 0.5 + i * 0.2 + sway;
            pushEnemyBullet({
              x: b.x,
              y: b.y + 38,
              vx: Math.cos(a) * 265,
              vy: Math.sin(a) * 265,
              r: 6.8,
              kind: "clip",
              color: "#ffaa2b"
            });
          }
        } else {
          b.fireCd = (enrage ? 0.75 : 0.88) * fi;
          const aim = predictiveAim(b.x + 66, b.y + 38, 290);
          for (let i = -2; i <= 2; i++) {
            const a = aim + i * 0.14;
            pushEnemyBullet({
              x: b.x + 66,
              y: b.y + 38,
              vx: Math.cos(a) * 290,
              vy: Math.sin(a) * 290,
              r: 6,
              kind: "spear",
              color: "#00f0ff"
            });
          }
        }
      }
      return;
    }

    /* --- FINAL STAGE 5: PUNK CENTURION (IMPERATOR GAIN) --- */
    if (b.type === 5) {
      // %25 HP altında gözlerden kıvılcım ve duman parçacıkları saç (EYES PEAK OVERLOAD)
      if (b.hp <= b.maxHp * 0.25) {
        b.peakSparkCd -= dt;
        if (b.peakSparkCd <= 0) {
          b.peakSparkCd = 0.09;
          [-14, 14].forEach((ex) => {
            spawnParticles(b.x + ex, b.y - 1, Math.random() < 0.5 ? "#ff3b5c" : "#ffffff", 2, 165);
            if (Math.random() < 0.45) spawnSmoke(b.x + ex, b.y - 3, 1);
          });
        }
      }

      if (!entering && b.beamState === 0 && b.specialCd <= 0) {
        b.beamState = 1;
        b.beamTimer = 0.8;
        b.beamX = p ? clamp(p.x + (p.vx || 0) * 0.2, 60, W - 60) : b.x;
        if (audio) audio.playWarning();
      } else if (b.beamState === 1) {
        b.beamTimer -= dt;
        b.x += (b.beamX - b.x) * Math.min(1, dt * 4.5);
        if (b.beamTimer <= 0) {
          b.beamState = 2;
          b.beamTimer = enrage ? 1.1 : 0.9;
          G.shake = 10;
          boostRta(0.85, Math.floor((b.x / W) * G.rta.length));
          if (audio) audio.playBeam();
        }
      } else if (b.beamState === 2) {
        b.beamTimer -= dt;
        if (p && Math.abs(p.x - b.x) < 13 && p.y > b.y + 20) {
          damagePlayer();
        }
        if (b.beamTimer <= 0) {
          b.beamState = 0;
          b.specialCd = (enrage ? 2.8 : 3.6) * fi;
        }
      }

      if (b.fireCd <= 0) {
        b.fireCd = (enrage ? 0.78 : 1.0) * fi;
        const spd = enrage ? 290 : 265;
        const aim = predictiveAim(b.x, b.y + 40, spd);
        const n = enrage ? 5 : 3;
        for (let i = 0; i < n; i++) {
          const a = aim + (i - (n - 1) * 0.5) * 0.19;
          pushEnemyBullet({
            x: b.x,
            y: b.y + 40,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            r: 7.2,
            kind: "spear",
            color: i % 2 === 0 ? "#ffbf2e" : "#ff2e93"
          });
        }

        if (b.drones) {
          b.drones.forEach((dr) => {
            if (dr.hp <= 0) return;
            const dx = b.x + Math.cos(dr.angle) * dr.dist;
            const dy = b.y + Math.sin(dr.angle) * dr.dist * 0.56 + 14;
            const da = predictiveAim(dx, dy, 265);
            pushEnemyBullet({
              x: dx,
              y: dy,
              vx: Math.cos(da) * 265,
              vy: Math.sin(da) * 265,
              r: 6.4,
              kind: "spear",
              color: "#00f0ff"
            });
          });
        }

        if (enrage && Math.floor(b.t * 1.8) % 2 === 0) {
          const arms = 6;
          for (let i = 0; i < arms; i++) {
            const a1 = (i / arms) * TAU + b.t * 1.2;
            pushEnemyBullet({
              x: b.x,
              y: b.y + 18,
              vx: Math.cos(a1) * 245,
              vy: Math.sin(a1) * 245 + 32,
              r: 6.2,
              kind: "star",
              color: i % 2 === 0 ? "#ff2e93" : "#00f0ff"
            });
          }
        }
      }
    }
  }

  /* =========================================================
     ANA FİZİK DÖNGÜSÜ (60 FPS)
     ========================================================= */
  function update(dt) {
    if (G.hitStop > 0) {
      G.hitStop = Math.max(0, G.hitStop - dt);
      if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 20);
      return;
    }

    const gridSpd = G.mode === "playing" ? 1.6 : 0.65;
    G.gridOffset = (G.gridOffset + dt * gridSpd) % 1;

    for (let i = 0; i < G.rta.length; i++) {
      G.rta[i] = Math.max(0.05, G.rta[i] - dt * 1.45);
      G.rtaPeak[i] = Math.max(G.rta[i], G.rtaPeak[i] - dt * 0.55);
    }

    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 36);
    if (G.flash > 0) G.flash = Math.max(0, G.flash - dt * 1.8);
    if (G.bannerTimer > 0) G.bannerTimer = Math.max(0, G.bannerTimer - dt);
    if (G.overdriveTimer > 0) G.overdriveTimer = Math.max(0, G.overdriveTimer - dt);

    if (G.comboTimer > 0) {
      G.comboTimer -= dt;
      if (G.comboTimer <= 0) {
        G.combo = 0;
        G.comboTimer = 0;
      }
    }

    for (let i = G.particles.length - 1; i >= 0; i--) {
      const pt = G.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === "smoke") pt.size += dt * 14;
      pt.life -= dt;
      if (pt.life <= 0) G.particles.splice(i, 1);
    }
    for (let i = G.rings.length - 1; i >= 0; i--) {
      const rg = G.rings[i];
      rg.life -= dt;
      rg.r += (rg.maxR - rg.r) * Math.min(1, dt * 9);
      if (rg.life <= 0) G.rings.splice(i, 1);
    }
    for (let i = G.afterimages.length - 1; i >= 0; i--) {
      const af = G.afterimages[i];
      af.life -= dt;
      if (af.life <= 0) G.afterimages.splice(i, 1);
    }
    for (let i = G.cascades.length - 1; i >= 0; i--) {
      const cs = G.cascades[i];
      cs.delay -= dt;
      if (cs.delay <= 0) {
        G.shake = Math.max(G.shake, cs.big ? 16 : 9);
        if (cs.big) {
          G.flash = Math.max(G.flash, 0.35);
          G.flashColor = cs.color;
        }
        spawnRing(cs.x, cs.y, cs.color, cs.maxR || 140);
        spawnParticles(cs.x, cs.y, cs.color, cs.big ? 24 : 14, cs.big ? 290 : 210);
        spawnSmoke(cs.x, cs.y, cs.big ? 4 : 2);
        if (audio) audio.playExplode(Boolean(cs.big));
        G.cascades.splice(i, 1);
      }
    }

    if (G.mode !== "playing" || !G.player) {
      G.beatTimer += dt;
      if (G.beatTimer >= 0.28) {
        G.beatTimer = 0;
        boostRta(0.32);
      }
      return;
    }

    G.beatTimer += dt;
    if (G.beatTimer >= 0.22) {
      G.beatTimer -= 0.22;
      G.beatStep += 1;
      if (audio) audio.playBeat(G.beatStep, G.stageIdx);
      boostRta(0.22, (G.beatStep * 5) % G.rta.length);
    }

    const p = G.player;
    const diffDef = getDiffDef();
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.muzzleFlash > 0) p.muzzleFlash = Math.max(0, p.muzzleFlash - dt);
    if (p.v48Timer > 0) p.v48Timer = Math.max(0, p.v48Timer - dt);
    if (p.hpfTimer > 0) p.hpfTimer = Math.max(0, p.hpfTimer - dt);
    if (p.compTimer > 0) p.compTimer = Math.max(0, p.compTimer - dt);
    if (p.shieldTimer > 0) p.shieldTimer = Math.max(0, p.shieldTimer - dt);
    if (p.shieldCd > 0) p.shieldCd = Math.max(0, p.shieldCd - dt * (diffDef.autoShield ? 2.0 : 1.0));
    if (p.bombCd > 0) p.bombCd = Math.max(0, p.bombCd - dt);
    if (diffDef.chargeShot) {
      p.charge = Math.min(100, (p.charge || 0) + dt * (100 / 3.8));
      if (p.charge >= 100) {
        fireMasterBusCharge(p);
      }
    }

    const cMult = getComboMult();
    const spdBonus = cMult >= 8 ? 1.16 : (cMult >= 4 ? 1.1 : (cMult >= 2 ? 1.05 : 1));
    const moveSpd = (p.compTimer > 0 ? 520 : 420) * spdBonus;
    let dx = 0;
    let dy = 0;
    if (keys.ArrowLeft || keys.KeyA) dx -= 1;
    if (keys.ArrowRight || keys.KeyD) dx += 1;
    if (keys.ArrowUp || keys.KeyW) dy -= 1;
    if (keys.ArrowDown || keys.KeyS) dy += 1;
    if (dpadState.active) {
      dx += dpadState.dx;
      dy += dpadState.dy;
    }

    const prevX = p.x;
    const prevY = p.y;
    if (pointerActive) {
      const rawX = shipAnchorX + (touchCurX - touchOriginX) * DRAG_SENS;
      const rawY = shipAnchorY + (touchCurY - touchOriginY) * DRAG_SENS;
      const minX = 34, maxX = W - 34;
      const minY = H * 0.4, maxY = H - 44;
      if (rawX < minX) shipAnchorX += (minX - rawX);
      else if (rawX > maxX) shipAnchorX -= (rawX - maxX);
      if (rawY < minY) shipAnchorY += (minY - rawY);
      else if (rawY > maxY) shipAnchorY -= (rawY - maxY);
      const tx = clamp(rawX, minX, maxX);
      const ty = clamp(rawY, minY, maxY);
      p.x += (tx - p.x) * Math.min(1, dt * 22);
      p.y += (ty - p.y) * Math.min(1, dt * 22);
    } else if (dx || dy) {
      const len = Math.hypot(dx, dy) || 1;
      p.x = clamp(p.x + (dx / len) * moveSpd * dt, 34, W - 34);
      p.y = clamp(p.y + (dy / len) * moveSpd * dt, H * 0.4, H - 44);
    }
    p.vx = (p.x - prevX) / Math.max(0.001, dt);
    p.vy = (p.y - prevY) / Math.max(0.001, dt);
    const targetBank = clamp((p.x - prevX) / Math.max(0.001, dt * 260), -1, 1);
    p.bank += (targetBank - p.bank) * Math.min(1, dt * 12);

    const wFollow = Math.min(1, dt * 13);
    p.wingL.x += (p.x - 46 - p.wingL.x) * wFollow;
    p.wingL.y += (p.y + 14 - p.wingL.y) * wFollow;
    p.wingR.x += (p.x + 46 - p.wingR.x) * wFollow;
    p.wingR.y += (p.y + 14 - p.wingR.y) * wFollow;

    p.fireCd -= dt;
    if (p.fireCd <= 0) {
      firePlayerWeapons(p);
    }

    // Bölüm zamanlayıcı, %50 Mid-Boss (dalga duraklatmalı) & Ana Boss gelişi
    const st = getStageDef();
    const hasActiveMidBoss = G.enemies.some((e) => e.kind === "midboss");

    if (!G.boss) {
      if (!hasActiveMidBoss) {
        G.stageTimer += dt;
      }
      if (!G.midBossSpawned && G.stageTimer >= st.waveDur * 0.5) {
        G.midBossSpawned = true;
        spawnMidBoss();
      }
      if (G.stageTimer < st.waveDur) {
        if (!hasActiveMidBoss) {
          G.spawnTimer -= dt;
          if (G.spawnTimer <= 0) {
            spawnEnemyWave();
            G.spawnTimer = clamp(1.25 - G.stageIdx * 0.09 - G.endlessWave * 0.08, 0.72, 1.25);
          }
        }
      } else if (!hasActiveMidBoss) {
        if (G.warningTimer <= 0) {
          G.warningTimer = 2.0;
          showBanner("WARNING · BOSS APPROACHING", `${st.bossName} · ${st.bossSub}`, 2.0);
          if (audio) audio.playWarning();
        } else {
          G.warningTimer -= dt;
          if (G.warningTimer <= 0) {
            spawnBoss();
          }
        }
      }
    } else {
      updateBoss(G.boss, dt);
    }

    // Normal düşman mermi sayacı (aynı anda en fazla 4 normal düşman mermisi)
    let normalBulletCount = 0;
    for (let i = 0; i < G.ebullets.length; i++) {
      if (G.ebullets[i].fromNormal) normalBulletCount += 1;
    }

    // Düşman güncelleme
    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      e.phase += dt * 3.2;

      if (e.kind === "midboss") {
        if (e.y < e.targetY) {
          e.y += (e.targetY - e.y) * Math.min(1, dt * 3.2);
        } else {
          e.x += e.vx * dt;
          if (e.x < 96) { e.x = 96; e.vx = Math.abs(e.vx); }
          if (e.x > W - 96) { e.x = W - 96; e.vx = -Math.abs(e.vx); }
          e.y = e.targetY + Math.sin(e.phase * 0.7) * 12;
        }
        e.ringCd -= dt;
        if (e.ringCd <= 0 && e.y > 40) {
          e.ringCd = 2.7;
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * TAU + e.phase;
            pushEnemyBullet({
              x: e.x,
              y: e.y + 18,
              vx: Math.cos(a) * 215,
              vy: Math.sin(a) * 215 + 40,
              r: 6.4,
              kind: "orb",
              color: "#ffbf2e"
            });
          }
        }
      } else if (e.kind === "swave") {
        e.x = clamp(e.baseX + Math.sin(e.phase * 1.15) * e.swayAmp * e.swayDir, 34, W - 34);
        e.y += e.vy * dt;
      } else if (e.kind === "interceptor") {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      } else {
        const sway = e.kind === "bomber" ? 22 : (e.kind === "drone" ? 42 : 70);
        e.x += (e.vx + Math.sin(e.phase) * sway) * dt;
        e.y += e.vy * dt;
        e.x = clamp(e.x, 34, W - 34);
      }

      if ((e.kind === "bomber" || e.kind === "midboss") && e.hp < e.maxHp * 0.65) {
        e.smokeCd -= dt;
        if (e.smokeCd <= 0) {
          e.smokeCd = 0.16;
          spawnSmoke(e.x, e.y - 6, 1);
        }
      }

      e.fireCd -= dt;
      if (e.fireCd <= 0 && e.y > 32 && e.y < H * 0.68) {
        if (e.kind === "midboss") {
          e.fireCd = 1.15;
          const aim = Math.atan2(p.y - e.y, p.x - e.x);
          for (let k = -1; k <= 1; k++) {
            const a = aim + k * 0.22;
            pushEnemyBullet({
              x: e.x + k * 16,
              y: e.y + 20,
              vx: Math.cos(a) * 240,
              vy: Math.sin(a) * 240,
              r: 6.4,
              kind: "orb",
              color: e.color
            });
          }
        } else if (normalBulletCount < 4) {
          e.fireCd = rand(1.8, 3.2);
          const aim = Math.atan2(p.y - e.y, p.x - e.x);
          if (e.kind === "bomber") {
            for (let k = -1; k <= 1; k++) {
              if (normalBulletCount >= 4) break;
              const a = aim + k * 0.22;
              pushEnemyBullet({
                x: e.x + k * 14,
                y: e.y + 18,
                vx: Math.cos(a) * 225,
                vy: Math.sin(a) * 225,
                r: 6.2,
                kind: "orb",
                fromNormal: true,
                color: e.color
              });
              normalBulletCount += 1;
            }
          } else {
            pushEnemyBullet({
              x: e.x,
              y: e.y + 14,
              vx: Math.cos(aim) * 220,
              vy: Math.sin(aim) * 220,
              r: 5.6,
              kind: "orb",
              fromNormal: true,
              color: e.color
            });
            normalBulletCount += 1;
          }
        } else {
          e.fireCd = 0.6;
        }
      }

      // Strikers 1945 düşman gövde çarpışma yarıçapı (e.r + 10)
      if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + 10) {
        spawnParticles(e.x, e.y, e.color, 10, 180);
        if (e.kind !== "midboss") {
          G.enemies.splice(i, 1);
        }
        damagePlayer();
        continue;
      }

      if (e.y > H + 64 || e.x < -80 || e.x > W + 80) G.enemies.splice(i, 1);
    }

    // Oyuncu mermileri
    for (let i = G.bullets.length - 1; i >= 0; i--) {
      const b = G.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -44 || b.x < -44 || b.x > W + 44) {
        G.bullets.splice(i, 1);
        continue;
      }

      let removed = false;
      for (let j = G.enemies.length - 1; j >= 0; j--) {
        const e = G.enemies[j];
        if (b.hitSet && b.hitSet.has(e)) continue;
        if (Math.hypot(b.x - e.x, b.y - e.y) <= e.r + b.w) {
          e.hp -= b.dmg;
          addOverdrive(1.2);
          spawnParticles(b.x, b.y, b.color, 3, 120);
          if (e.hp <= 0) {
            const isMid = e.kind === "midboss";
            const isBig = e.kind === "bomber" || isMid;
            if (isBig) G.shake = isMid ? 12 : 6;
            spawnParticles(e.x, e.y, e.color, isMid ? 26 : (isBig ? 18 : 10), isBig ? 230 : 185);
            spawnSmoke(e.x, e.y, isMid ? 5 : (isBig ? 3 : 1));
            spawnRing(e.x, e.y, isMid ? "#ffbf2e" : e.color, isMid ? 115 : (isBig ? 70 : 44));
            registerCombo();
            if (isMid) { registerCombo(); registerCombo(); }
            addScore(e.pts);
            maybeDropPowerup(e.x, e.y, isBig);
            boostRta(isBig ? 0.6 : 0.4, Math.floor((e.x / W) * G.rta.length));
            if (audio) audio.playExplode(isBig);
            G.enemies.splice(j, 1);
          } else if (audio) {
            audio.playHit();
          }
          if (b.pierce > 0) {
            b.pierce -= 1;
            if (b.hitSet) b.hitSet.add(e);
          } else {
            G.bullets.splice(i, 1);
            removed = true;
            break;
          }
        }
      }
      if (removed) continue;

      if (G.boss) {
        const bs = G.boss;
        let hitBoss = false;
        if (bs.type === 3 && bs.towers) {
          for (const tw of bs.towers) {
            if (tw.hp > 0 && Math.hypot(b.x - (bs.x + tw.ox), b.y - (bs.y + tw.oy)) <= tw.r + b.w + 6) {
              hitBoss = true;
              break;
            }
          }
        }
        if (!hitBoss && bs.type === 5 && bs.drones) {
          for (const dr of bs.drones) {
            const dx = bs.x + Math.cos(dr.angle) * dr.dist;
            const dy = bs.y + Math.sin(dr.angle) * dr.dist * 0.56 + 14;
            if (dr.hp > 0 && Math.hypot(b.x - dx, b.y - dy) <= dr.r + b.w + 6) {
              hitBoss = true;
              break;
            }
          }
        }
        if (!hitBoss && Math.abs(b.x - bs.x) <= bs.w * 0.52 + b.w && Math.abs(b.y - bs.y) <= bs.h * 0.56 + 12) {
          hitBoss = true;
        }
        if (hitBoss) {
          const applied = damageBoss(bs, b.x, b.y, b.dmg, false, b);
          if (applied) {
            if (b.pierce > 0) {
              b.pierce -= 1;
            } else {
              G.bullets.splice(i, 1);
            }
          }
        }
      }
    }

    // Düşman mermileri (Strikers 1945 Kokpit Hitbox: 6.5 px)
    for (let i = G.ebullets.length - 1; i >= 0; i--) {
      const eb = G.ebullets[i];
      if (eb.kind === "missile" && eb.homing > 0 && p) {
        eb.homing -= dt;
        const desired = Math.atan2(p.y - eb.y, p.x - eb.x);
        const cur = Math.atan2(eb.vy, eb.vx);
        let diff = desired - cur;
        while (diff > Math.PI) diff -= TAU;
        while (diff < -Math.PI) diff += TAU;
        const nextA = cur + clamp(diff, -2.2 * dt, 2.2 * dt);
        const maxMissileSpd = 265 * getDiffDef().bulletSpdMult;
        const spd = Math.min(maxMissileSpd, Math.hypot(eb.vx, eb.vy) + 75 * dt);
        eb.vx = Math.cos(nextA) * spd;
        eb.vy = Math.sin(nextA) * spd;
        if (Math.random() < 0.3) spawnSmoke(eb.x, eb.y, 1);
      }
      if (eb.kind === "vinyl") eb.rot = (eb.rot || 0) + dt * 9;
      if (eb.kind === "banana") eb.rot = (eb.rot || 0) + dt * 12;

      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;
      if (eb.y > H + 48 || eb.y < -68 || eb.x < -68 || eb.x > W + 68) {
        G.ebullets.splice(i, 1);
        continue;
      }
      const dist = Math.hypot(eb.x - p.x, eb.y - p.y);
      if (p.shieldTimer > 0 && dist < 44 + eb.r) {
        spawnParticles(eb.x, eb.y, "#2cff9a", 5, 150);
        addScore(25);
        G.ebullets.splice(i, 1);
        continue;
      }
      if (dist < 6.5 + eb.r) {
        G.ebullets.splice(i, 1);
        damagePlayer();
      }
    }

    // Güçlendirmeler (+48V, HPF, COMP, HP+)
    for (let i = G.powerups.length - 1; i >= 0; i--) {
      const pw = G.powerups[i];
      pw.y += pw.vy * dt;
      pw.rot += dt * 2.8;
      if (Math.hypot(pw.x - p.x, pw.y - p.y) < 38) {
        if (pw.kind === "heal") {
          if (p.hp < p.maxHp) {
            p.hp += 1;
            showBanner("+1 HP RESTORED", "SYSTEM HEALTH UP", 1.1);
          } else {
            addScore(400);
            addOverdrive(25);
            showBanner("MAX HP BONUS", "+400 SCORE · +25% OVERDRIVE", 1.1);
          }
          spawnRing(pw.x, pw.y, "#ff5fa2", 78);
          if (audio) audio.playHeal();
        } else {
          if (pw.kind === "v48") p.v48Timer = 10.5;
          else if (pw.kind === "hpf") p.hpfTimer = 9.5;
          else if (pw.kind === "comp") {
            p.compTimer = 9.5;
            p.shieldCd = Math.max(0, p.shieldCd - 4.0);
          }
          addScore(220);
          addOverdrive(14);
          spawnRing(pw.x, pw.y, pw.kind === "v48" ? "#ffbf2e" : (pw.kind === "hpf" ? "#00f0ff" : "#2cff9a"), 74);
          if (audio) audio.playPowerup();
        }
        G.powerups.splice(i, 1);
        continue;
      }
      if (pw.y > H + 44) G.powerups.splice(i, 1);
    }

    if (bombCdEl) {
      bombCdEl.textContent = p.bombCharges > 0 ? `×${p.bombCharges}` : "0";
    }
    if (btnBombEl) {
      btnBombEl.classList.toggle("mk-dim", p.bombCharges <= 0 || p.bombCd > 0);
    }
    if (shieldCdEl) {
      shieldCdEl.textContent = p.shieldTimer > 0
        ? "ON"
        : (p.shieldCd > 0 ? `${Math.ceil(p.shieldCd)}s` : "RDY");
    }
    if (btnShieldEl) {
      btnShieldEl.classList.toggle("mk-dim", p.shieldCd > 0 && p.shieldTimer <= 0);
      btnShieldEl.classList.toggle("mk-on", p.shieldTimer > 0);
    }
  }

  /* =========================================================
     ÇİZİM: 2.5D PERSPEKTİF + GÖLGELER + METALİK SPRITE + 5 BOSS
     ========================================================= */
  function rebuildBgGradients(st) {
    if (!ctx) return;
    const horizonY = H * 0.34;
    bgSkyGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgSkyGrad.addColorStop(0, "#03050b");
    bgSkyGrad.addColorStop(0.34, "#0a1428");
    bgSkyGrad.addColorStop(0.36, "#060c1a");
    bgSkyGrad.addColorStop(1, "#02050b");

    const rgb = st ? st.gridRgb : "0, 240, 255";
    bgGlowRgb = rgb;
    bgGlowGrad = ctx.createRadialGradient(W * 0.5, horizonY, 10, W * 0.5, horizonY, W * 0.52);
    bgGlowGrad.addColorStop(0, `rgba(${rgb}, 0.28)`);
    bgGlowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  }

  function drawBackground(st) {
    const horizonY = H * 0.34;
    if (!bgSkyGrad || !bgGlowGrad || bgGlowRgb !== st.gridRgb) {
      rebuildBgGradients(st);
    }

    ctx.fillStyle = bgSkyGrad;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "rgba(215, 240, 255, 0.72)";
    for (let i = 0; i < G.stars.length; i++) {
      const s = G.stars[i];
      ctx.globalAlpha = 0.35 + 0.55 * Math.sin(s.p + G.gridOffset * TAU);
      ctx.fillRect(s.x * W, s.y * H, s.s, s.s);
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = bgGlowGrad;
    ctx.fillRect(0, 0, W, horizonY + 120);

    const nBars = G.rta.length;
    const barGap = 4;
    const totalW = Math.min(W * 0.86, 980);
    const startX = (W - totalW) * 0.5;
    const barW = (totalW - (nBars - 1) * barGap) / nBars;
    const maxBarH = horizonY * 0.52;
    for (let i = 0; i < nBars; i++) {
      const v = G.rta[i];
      const pk = G.rtaPeak[i];
      const bh = Math.max(3, v * maxBarH);
      const bx = startX + i * (barW + barGap);
      ctx.fillStyle = v > 0.82 ? "#ff3b5c" : (v > 0.56 ? st.accent2 : st.accent);
      ctx.globalAlpha = 0.52;
      ctx.fillRect(bx, horizonY - bh, barW, bh);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(bx, horizonY - Math.max(4, pk * maxBarH) - 2, barW, 2);
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizonY, W, H - horizonY);
    ctx.clip();

    const cx = W * 0.5;
    const gridH = H - horizonY;

    ctx.strokeStyle = `rgba(${st.gridRgb}, 0.32)`;
    ctx.lineWidth = 1.2;
    const cols = 16;
    for (let i = -cols; i <= cols; i++) {
      const topX = cx + i * (W * 0.032);
      const botX = cx + i * (W * 0.145);
      ctx.beginPath();
      ctx.moveTo(topX, horizonY);
      ctx.lineTo(botX, H);
      ctx.stroke();
    }

    const rows = 14;
    for (let i = 0; i < rows; i++) {
      const f = (i + G.gridOffset) / rows;
      const y = horizonY + Math.pow(f, 2.15) * gridH;
      ctx.strokeStyle = `rgba(${st.gridRgb}, ${0.14 + f * 0.42})`;
      ctx.lineWidth = 1 + f * 1.1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = st.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(W, horizonY);
    ctx.stroke();
  }

  function drawPlayer(p) {
    if (!p || !sprites) return;
    if (p.invuln > 0 && Math.floor(p.invuln * 16) % 2 === 0) return;

    const diffDef = getDiffDef();
    const hasWingmen = p.v48Timer > 0 || p.compTimer > 0 || diffDef.permanentWingmen;
    const bankScale = 1 - Math.abs(p.bank) * 0.16;

    // 2.5D Yükseklik Gölgesi
    ctx.save();
    ctx.translate(p.x + 26 + p.bank * 14, p.y + 34);
    ctx.rotate(p.bank * 0.22);
    ctx.scale(bankScale * 0.82, 0.78);
    ctx.drawImage(sprites.playerShadow, -48, -48);
    ctx.restore();

    if (hasWingmen) {
      [p.wingL, p.wingR].forEach((wm) => {
        ctx.save();
        ctx.translate(wm.x + 20, wm.y + 26);
        ctx.scale(0.75, 0.72);
        ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
        ctx.beginPath();
        ctx.moveTo(0, -14); ctx.lineTo(14, 8); ctx.lineTo(-14, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(wm.x, wm.y);
        ctx.rotate(p.bank * 0.2);
        const wf = 7 + Math.random() * 6;
        ctx.fillStyle = p.compTimer > 0 ? "#2cff9a" : "#ffbf2e";
        ctx.beginPath();
        ctx.moveTo(-3, 9); ctx.lineTo(3, 9); ctx.lineTo(0, 9 + wf);
        ctx.closePath();
        ctx.fill();
        ctx.drawImage(sprites.wingman, -22, -22);
        if (p.muzzleFlash > 0) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(0, -15, 4.5, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      });
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.bank * 0.24);
    ctx.scale(bankScale, 1);

    const flameH = (14 + Math.random() * 14) * (G.overdriveTimer > 0 ? 1.35 : 1);
    const fCol = G.overdriveTimer > 0 ? "#ffbf2e" : (p.compTimer > 0 ? "#2cff9a" : "#00f0ff");
    [-10, 10].forEach((tx) => {
      const fl = ctx.createLinearGradient(tx, 20, tx, 20 + flameH);
      fl.addColorStop(0, "#ffffff");
      fl.addColorStop(0.4, fCol);
      fl.addColorStop(1, "rgba(0, 240, 255, 0)");
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.moveTo(tx - 4, 21); ctx.lineTo(tx + 4, 21); ctx.lineTo(tx, 21 + flameH);
      ctx.closePath();
      ctx.fill();
    });

    ctx.drawImage(sprites.player, -48, -48);

    ctx.strokeStyle = p.hpfTimer > 0 ? "#00f0ff" : (p.v48Timer > 0 ? "#ffbf2e" : "#ffe066");
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-9, 3);
    ctx.lineTo(9, 3);
    ctx.stroke();

    // Kokpit hitbox merkez noktası (ince okunabilir çekirdek)
    ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, TAU);
    ctx.fill();

    if (p.muzzleFlash > 0) {
      const mfCol = G.overdriveTimer > 0 ? "#ffbf2e" : (p.hpfTimer > 0 ? "#00f0ff" : "#9ef4ff");
      ctx.fillStyle = mfCol;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.ellipse(0, -35, 9, 14, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.ellipse(0, -33, 4.5, 8, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    if (p.shieldTimer > 0) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = "#2cff9a";
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.72 + Math.sin(G.gridOffset * TAU * 2) * 0.2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + G.gridOffset * TAU;
        const rx = Math.cos(a) * 44;
        const ry = Math.sin(a) * 44;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // HARD rütbesi: Master Bus Charge Shot gemi altı ince şarj barı (0..100%)
    if (diffDef.chargeShot) {
      const chPct = clamp((p.charge || 0) / 100, 0, 1);
      const barW = 44;
      const bx = p.x - barW * 0.5;
      const by = p.y + 34;
      ctx.save();
      ctx.fillStyle = "rgba(6, 12, 24, 0.78)";
      ctx.fillRect(bx, by, barW, 4);
      const chG = ctx.createLinearGradient(bx, by, bx + barW, by);
      chG.addColorStop(0, "#00f0ff");
      chG.addColorStop(1, "#ffbf2e");
      ctx.fillStyle = chG;
      ctx.fillRect(bx, by, barW * chPct, 4);
      ctx.strokeStyle = chPct > 0.85 ? "#ffffff" : "rgba(0, 240, 255, 0.45)";
      ctx.lineWidth = 0.9;
      ctx.strokeRect(bx, by, barW, 4);
      ctx.restore();
    }
  }

  function drawEnemies() {
    if (!sprites) return;
    for (const e of G.enemies) {
      ctx.save();
      ctx.translate(e.x + 22, e.y + 28);
      ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      ctx.beginPath();
      ctx.ellipse(0, 0, e.r * 0.95, e.r * 0.65, 0, 0, TAU);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(e.x, e.y);
      if (e.kind === "midboss") {
        ctx.save();
        ctx.scale(1.48, 1.48);
        ctx.drawImage(sprites.enemyBomber, -44, -38);
        ctx.restore();
        const pct = clamp(e.hp / e.maxHp, 0, 1);
        ctx.fillStyle = "rgba(0,0,0,0.72)";
        ctx.fillRect(-46, -54, 92, 6);
        ctx.fillStyle = "#ffbf2e";
        ctx.fillRect(-46, -54, 92 * pct, 6);
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 1;
        ctx.strokeRect(-46, -54, 92, 6);
      } else if (e.kind === "bomber") {
        ctx.drawImage(sprites.enemyBomber, -44, -38);
        if (e.hp < e.maxHp) {
          const pct = clamp(e.hp / e.maxHp, 0, 1);
          ctx.fillStyle = "rgba(0,0,0,0.65)";
          ctx.fillRect(-24, -38, 48, 4);
          ctx.fillStyle = "#ffaa2b";
          ctx.fillRect(-24, -38, 48 * pct, 4);
        }
      } else if (e.kind === "spinner") {
        ctx.rotate(e.phase * 1.4);
        ctx.drawImage(sprites.enemySpinner, -26, -26);
      } else {
        ctx.drawImage(sprites.enemyDrone, -28, -28);
      }
      ctx.restore();
    }
  }

  function drawBoss(b) {
    if (!b || !sprites) return;

    for (const af of G.afterimages) {
      ctx.save();
      ctx.globalAlpha = clamp(af.life / af.maxLife, 0, 1) * 0.45;
      ctx.translate(af.x, af.y);
      ctx.drawImage(sprites.boss3, -90, -75);
      ctx.restore();
    }

    const diveProx = b.type === 1 && b.diveState === 2 ? clamp((b.y - b.targetY) / (H * 0.45), 0, 1) : 0;
    const shOx = 38 * (1 - diveProx * 0.65);
    const shOy = 48 * (1 - diveProx * 0.65);
    const shScale = 0.84 + diveProx * 0.16;
    ctx.save();
    ctx.translate(b.x + shOx, b.y + shOy);
    ctx.scale(shScale, shScale * 0.68);
    ctx.fillStyle = "rgba(0, 0, 0, 0.44)";
    ctx.beginPath();
    ctx.ellipse(0, 0, b.w * 0.52, b.h * 0.52, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(b.x, b.y);
    const flash = b.hitFlash > 0;
    const enrage = b.phase === 2;

    if (enrage) {
      const pulse = 0.16 + 0.1 * Math.sin(b.t * 10);
      ctx.fillStyle = `rgba(255, 59, 92, ${pulse})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, b.w * 0.58, b.h * 0.68, 0, 0, TAU);
      ctx.fill();
    }

    if (b.type === 1) {
      if (b.diveState === 1) {
        ctx.save();
        ctx.strokeStyle = "rgba(255, 155, 38, 0.78)";
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, 48);
        ctx.lineTo(b.diveTargetX - b.x, b.diveTargetY - b.y);
        ctx.stroke();
        ctx.restore();
      }
      ctx.drawImage(sprites.boss1, -120, -85);

      // Kulaklıklarda canlı neon VU metre çubukları
      [-70, 70].forEach((ox, sideIdx) => {
        for (let k = 0; k < 5; k++) {
          const lv = 0.25 + 0.75 * Math.abs(Math.sin(b.t * 7.5 + k * 0.9 + sideIdx * 1.4));
          const lit = lv > k * 0.19;
          if (!lit) continue;
          ctx.fillStyle = k >= 4 ? "#ff3b5c" : (k >= 3 ? "#ffbf2e" : "#2cff9a");
          ctx.fillRect(ox - 7, 2 - k * 5.5, 14, 3.6);
        }
      });

      // Enrage'de parlayan gözler
      if (enrage) {
        ctx.fillStyle = "rgba(255, 59, 92, 0.85)";
        ctx.beginPath();
        ctx.arc(-15, -13, 3.6, 0, TAU);
        ctx.arc(15, -13, 3.6, 0, TAU);
        ctx.fill();
      }

      // Önde dönen çift altın plak pikabı + tonearm
      [-55, 55].forEach((px, idx) => {
        ctx.save();
        ctx.translate(px, 49);
        ctx.rotate(b.t * (idx === 0 ? 5.5 : -5.5));
        const gPl = ctx.createRadialGradient(-3, -3, 2, 0, 0, 15);
        gPl.addColorStop(0, "#fff2a8");
        gPl.addColorStop(0.45, "#f0b429");
        gPl.addColorStop(0.85, "#8f5f10");
        gPl.addColorStop(1, "#3b2404");
        ctx.fillStyle = gPl;
        ctx.strokeStyle = enrage ? "#ff3b5c" : "#ffe885";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, TAU);
        ctx.fill();
        ctx.stroke();
        // Plak parıltı izleri
        ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(0, 0, 9.5, 0.2, 1.3);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 9.5, Math.PI + 0.2, Math.PI + 1.3);
        ctx.stroke();
        // Merkez etiket
        ctx.fillStyle = idx === 0 ? "#00f0ff" : "#ff3b5c";
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#0a0e16";
        ctx.beginPath();
        ctx.arc(0, 0, 1.3, 0, TAU);
        ctx.fill();
        ctx.restore();

        // Pikap kolu (tonearm)
        ctx.strokeStyle = "#d8ecff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px + (idx === 0 ? -16 : 16), 38);
        ctx.lineTo(px + (idx === 0 ? -8 : 8), 51);
        ctx.stroke();
      });
    } else if (b.type === 2) {
      if (b.laserState > 0) {
        const len = H * 1.1;
        const aL = Math.PI * 0.5 - 0.24 + b.laserAngle;
        const aR = Math.PI * 0.5 + 0.24 - b.laserAngle;
        const origins = [[-62, 38, aL], [62, 38, aR]];
        ctx.save();
        origins.forEach(([ox, oy, ang]) => {
          const ex = ox + Math.cos(ang) * len;
          const ey = oy + Math.sin(ang) * len;
          if (b.laserState === 1) {
            ctx.strokeStyle = "rgba(255, 59, 92, 0.78)";
            ctx.setLineDash([8, 6]);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(ox, oy); ctx.lineTo(ex, ey);
            ctx.stroke();
          } else {
            ctx.setLineDash([]);
            ctx.strokeStyle = enrage ? "rgba(255, 59, 92, 0.45)" : "rgba(192, 102, 255, 0.45)";
            ctx.lineWidth = 24;
            ctx.beginPath();
            ctx.moveTo(ox, oy); ctx.lineTo(ex, ey);
            ctx.stroke();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(ox, oy); ctx.lineTo(ex, ey);
            ctx.stroke();
          }
        });
        ctx.restore();
      }

      ctx.drawImage(sprites.boss2, -125, -82);

      // Cam kubbe altında nabız atan mavi/mor beyin parıltısı
      const brainPulse = 0.28 + 0.24 * Math.sin(b.t * (enrage ? 10 : 5.5));
      ctx.fillStyle = enrage
        ? `rgba(255, 59, 92, ${brainPulse})`
        : `rgba(0, 240, 255, ${brainPulse})`;
      ctx.beginPath();
      ctx.arc(0, -46, 22, 0, TAU);
      ctx.fill();

      // Açılır-kapanır omuz füze kapakları animasyonu
      const podOpen = b.fireCd < 0.35 || enrage ? 1 : 0;
      [-92, 92].forEach((ox) => {
        ctx.fillStyle = podOpen ? "#ff3b5c" : "#00f0ff";
        ctx.fillRect(ox - 12, -26, 24, 3.5);
        if (podOpen) {
          ctx.strokeStyle = "rgba(255, 59, 92, 0.75)";
          ctx.lineWidth = 1.6;
          ctx.strokeRect(ox - 17, -4, 34, 24);
        }
      });

      // Lazer tarayıcı gözler (göz yuvası içinde)
      const scanX = Math.sin(b.t * (enrage ? 9 : 5.5)) * 22;
      ctx.fillStyle = enrage ? "#ff3b5c" : "#00f0ff";
      ctx.fillRect(scanX - 11, -22, 22, 7);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(scanX - 5, -20.5, 10, 4);

      // Göğüste 8-bant canlı spektrum
      for (let i = 0; i < 8; i++) {
        const bh = 6 + Math.abs(Math.sin(b.t * 7.2 + i * 0.85)) * 20;
        ctx.fillStyle = enrage ? "#ff3b5c" : (i % 2 === 0 ? "#00f0ff" : "#c066ff");
        ctx.fillRect(-50 + i * 13, 49 - bh, 9, bh);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-50 + i * 13, 49 - bh - 2, 9, 1.8);
      }
    } else if (b.type === 3) {
      if (b.pullActive) {
        const pullR = 140 - ((b.t * 160) % 100);
        ctx.strokeStyle = "rgba(44, 255, 154, 0.32)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, pullR, 0, TAU);
        ctx.stroke();
      }
      ctx.strokeStyle = "#2cff9a";
      ctx.lineWidth = 3;
      [-1, 1].forEach((s) => {
        ctx.beginPath();
        ctx.moveTo(s * 44, -6);
        ctx.quadraticCurveTo(s * 86, -32, s * 124, 10);
        ctx.stroke();
      });

      ctx.drawImage(sprites.boss3, -90, -75);

      // Enrage'de badem gözlerde parlama nabzı
      if (enrage) {
        ctx.fillStyle = `rgba(255, 59, 92, ${0.42 + 0.25 * Math.sin(b.t * 12)})`;
        ctx.beginPath();
        ctx.ellipse(-20, -4, 14, 7, 0.36, 0, TAU);
        ctx.ellipse(20, -4, 14, 7, -0.36, 0, TAU);
        ctx.fill();
      }

      const anyAlive = b.towers && b.towers.some((tw) => tw.hp > 0);
      if (b.towers) {
        b.towers.forEach((tw, idx) => {
          if (tw.hp <= 0) return;
          ctx.save();
          ctx.translate(tw.ox, tw.oy);
          // Kulelerden dışa doğru yayılan canlı ses dalgası halkaları
          const waveP = (b.t * 1.4 + idx * 0.5) % 1;
          ctx.strokeStyle = `rgba(44, 255, 154, ${(1 - waveP) * 0.55})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 26 + waveP * 34, 0, TAU);
          ctx.stroke();

          ctx.drawImage(sprites.boss3Tower, -36, -52);
          if (tw.hitFlash > 0) {
            ctx.fillStyle = "rgba(255,255,255,0.45)";
            ctx.fillRect(-26, -42, 52, 84);
          }
          const pct = clamp(tw.hp / tw.maxHp, 0, 1);
          ctx.fillStyle = "rgba(0,0,0,0.65)";
          ctx.fillRect(-22, -49, 44, 4);
          ctx.fillStyle = "#ffe047";
          ctx.fillRect(-22, -49, 44 * pct, 4);
          ctx.fillStyle = "#d8fff0";
          ctx.font = "500 9px Roboto, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(idx === 0 ? "ARRAY L" : "ARRAY R", 0, 52);
          ctx.restore();
        });
      }

      if (anyAlive) {
        ctx.strokeStyle = "rgba(0, 240, 255, 0.85)";
        ctx.lineWidth = 2.4;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, -4, 62, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (b.type === 4) {
      if (b.barrageState > 0) {
        const lanes = b.barragePhase === 0 ? [0.22, 0.5, 0.78] : [0.34, 0.66];
        ctx.save();
        for (let i = 0; i < lanes.length; i++) {
          const lx = W * lanes[i] - b.x;
          if (b.barrageState === 1) {
            ctx.strokeStyle = "rgba(255, 59, 92, 0.78)";
            ctx.setLineDash([8, 6]);
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(lx, 54);
            ctx.lineTo(lx, H);
            ctx.stroke();
          } else {
            ctx.setLineDash([]);
            ctx.fillStyle = "rgba(255, 59, 92, 0.36)";
            ctx.fillRect(lx - 12, 54, 24, H);
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(lx - 3, 54, 6, H);
          }
        }
        ctx.restore();
      }
      ctx.drawImage(sprites.boss4, -140, -78);

      // Üst Meter Bridge: Yanıp sönen Yeşil-Sarı-Kırmızı seviye metreleri + "+24 dB CLIP" uyarı lambaları
      const blink = Math.floor(b.t * (enrage ? 10 : 6)) % 2 === 0;
      for (let m = 0; m < 12; m++) {
        const mx = -90 + m * 15.5;
        const lv = 0.25 + 0.75 * Math.abs(Math.sin(b.t * 6.5 + m * 0.72));
        const segs = Math.ceil(lv * 6);
        for (let s = 0; s < segs; s++) {
          ctx.fillStyle = s >= 5 ? "#ff3b5c" : (s >= 3 ? "#ffbf2e" : "#2cff9a");
          ctx.fillRect(mx, -31 - s * 3.4, 10, 2.4);
        }
      }

      // +24 dB CLIP uyarı bandı & sağ-sol CLIP LED'leri
      ctx.fillStyle = blink ? "rgba(255, 59, 92, 0.92)" : "rgba(107, 21, 37, 0.82)";
      ctx.beginPath();
      ctx.roundRect(-62, -52, 124, 14, 3);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "500 9px Roboto, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(enrage ? "OVERLOAD · +36 dB CLIP" : "+24 dB CLIP OVERLOAD", 0, -42);

      [-82, 82].forEach((lx) => {
        ctx.fillStyle = blink ? "#ff3b5c" : "#4a121e";
        ctx.beginPath();
        ctx.arc(lx, -45, 4.2, 0, TAU);
        ctx.fill();
      });

      // 8 Kanal Motorize Fader Başlıkları (aşağı-yukarı canlı hareket)
      for (let i = 0; i < 8; i++) {
        const fx = -84 + i * 24;
        const pos = Math.sin(b.t * (enrage ? 5.2 : 3.2) + i * 0.95);
        const fy = -2 + pos * 11;
        ctx.fillStyle = "#dbe9f7";
        ctx.strokeStyle = "#121821";
        ctx.lineWidth = 1;
        ctx.fillRect(fx - 6, fy - 4, 12, 8);
        ctx.strokeRect(fx - 6, fy - 4, 12, 8);
        ctx.fillStyle = pos < -0.35 ? "#ff3b5c" : "#00f0ff";
        ctx.fillRect(fx - 4.5, fy - 0.8, 9, 1.6);
      }

      // LOW / MID / HIGH Frekans Reaktörleri
      const activeIdx = getActiveCoreIdx(b);
      if (b.cores) {
        b.cores.forEach((c, idx) => {
          const alive = c.hp > 0;
          const isAct = idx === activeIdx;
          ctx.save();
          ctx.translate(c.ox, c.oy);
          ctx.fillStyle = alive ? (c.hitFlash > 0 ? "#ffffff" : "#101622") : "#07090e";
          ctx.strokeStyle = alive ? c.color : "#3a3f4c";
          ctx.lineWidth = isAct ? 3.0 : 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, c.r, 0, TAU);
          ctx.fill();
          ctx.stroke();
          if (isAct) {
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(0, 0, c.r + 4.5 + Math.sin(b.t * 10) * 2.2, 0, TAU);
            ctx.stroke();
          }
          ctx.fillStyle = alive ? c.color : "#4d5566";
          ctx.font = "500 9px Roboto, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(c.label, 0, 3.5);
          ctx.restore();
        });
      }
    } else if (b.type === 5) {
      if (b.beamState > 0) {
        ctx.save();
        if (b.beamState === 1) {
          ctx.strokeStyle = "rgba(255, 191, 46, 0.85)";
          ctx.setLineDash([10, 6]);
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(0, 48);
          ctx.lineTo(0, H);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = "#ff2e93";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(0, 48, 16 + Math.sin(b.t * 22) * 6, 0, TAU);
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(255, 46, 147, 0.36)";
          ctx.fillRect(-13, 46, 26, H);
          ctx.fillStyle = "rgba(255, 191, 46, 0.68)";
          ctx.fillRect(-7, 46, 14, H);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(-3, 46, 6, H);
        }
        ctx.restore();
      }

      // Arkada dalgalanan kırmızı-mor Roma general pelerini
      const capeG = ctx.createLinearGradient(0, -10, 0, 68);
      capeG.addColorStop(0, "rgba(184, 24, 72, 0.86)");
      capeG.addColorStop(0.55, "rgba(138, 22, 118, 0.78)");
      capeG.addColorStop(1, "rgba(74, 12, 86, 0.55)");
      ctx.fillStyle = capeG;
      ctx.strokeStyle = "#ff2e93";
      ctx.lineWidth = 2;
      const sway = Math.sin(b.t * (enrage ? 8 : 5)) * 14;
      ctx.beginPath();
      ctx.moveTo(-78, 4);
      ctx.quadraticCurveTo(-116 + sway * 0.6, 36, -106 + sway, 68);
      ctx.quadraticCurveTo(-40 + sway * 0.4, 52, 0, 62);
      ctx.quadraticCurveTo(40 + sway * 0.4, 52, 106 + sway, 68);
      ctx.quadraticCurveTo(116 + sway * 0.6, 36, 78, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Miğferin tepesinde dikili neon pembe / camgöbeği punk mohawk saçları
      const spikes = [-28, -18, -9, 0, 9, 18, 28];
      spikes.forEach((sx, i) => {
        const wave = Math.sin(b.t * 8 + i * 0.85) * 4.5;
        const hExtra = (3 - Math.abs(i - 3)) * 5 + (enrage ? 7 : 0);
        ctx.fillStyle = i % 2 === 0 ? "#ff2e93" : "#00f0ff";
        ctx.beginPath();
        ctx.moveTo(sx - 7, -48);
        ctx.lineTo(sx + wave, -76 - hExtra);
        ctx.lineTo(sx + 7, -48);
        ctx.closePath();
        ctx.fill();
      });

      ctx.drawImage(sprites.boss5, -120, -86);

      // %25 HP altında EYES PEAK OVERLOAD (RED CLIP) veya Faz 2 enrage göz parlaması
      const isPeak = b.hp <= b.maxHp * 0.25;
      if (isPeak) {
        const pulseR = 4.6 + Math.sin(b.t * 20) * 1.4;
        [-14, 14].forEach((ex) => {
          const dir = ex < 0 ? -1 : 1;
          // Dış kırmızı PEAK halesi
          ctx.fillStyle = "rgba(255, 59, 92, 0.52)";
          ctx.beginPath();
          ctx.arc(ex, -1, pulseR + 3.5, 0, TAU);
          ctx.fill();
          // Parlak kırmızı göz bebeği
          ctx.fillStyle = "#ff3b5c";
          ctx.beginPath();
          ctx.arc(ex, -1, pulseR, 0, TAU);
          ctx.fill();
          // Beyaz sıcak çekirdek
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(ex, -1, pulseR * 0.46, 0, TAU);
          ctx.fill();

          // Gözlerden dışa doğru uzanan kırmızı +dB PEAK LED barları
          const bars = 4 + (Math.floor(b.t * 16) % 2);
          for (let k = 0; k < 5; k++) {
            const bx = ex + dir * (10 + k * 5.2);
            const lit = k < bars;
            ctx.fillStyle = lit ? (k >= 3 ? "#ffffff" : "#ff3b5c") : "rgba(255, 59, 92, 0.22)";
            ctx.fillRect(bx - 1.6, -4.5, 3.2, 7);
          }
        });
        ctx.fillStyle = "#ff3b5c";
        ctx.font = "500 8px Roboto, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("+dB PEAK", 0, -14);
      } else if (enrage) {
        ctx.fillStyle = "#00f0ff";
        ctx.beginPath();
        ctx.arc(-14, -1, 3.2, 0, TAU);
        ctx.arc(14, -1, 3.2, 0, TAU);
        ctx.fill();
      }

      // Üzerinde "MIX" kabartmalı Roma Scutum kalkanlı muhafızlar
      if (b.drones) {
        b.drones.forEach((dr) => {
          if (dr.hp <= 0) return;
          const dx = Math.cos(dr.angle) * dr.dist;
          const dy = Math.sin(dr.angle) * dr.dist * 0.56 + 14;
          ctx.save();
          ctx.translate(dx, dy);
          ctx.drawImage(sprites.boss5Drone, -32, -38);
          if (dr.hitFlash > 0) {
            ctx.fillStyle = "rgba(255,255,255,0.45)";
            ctx.fillRect(-24, -30, 48, 60);
          }
          const pct = clamp(dr.hp / dr.maxHp, 0, 1);
          ctx.fillStyle = "rgba(0,0,0,0.65)";
          ctx.fillRect(-20, -37, 40, 4);
          ctx.fillStyle = "#ffbf2e";
          ctx.fillRect(-20, -37, 40 * pct, 4);
          ctx.restore();
        });
      }
    }

    if (flash) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
      ctx.beginPath();
      ctx.ellipse(0, 0, b.w * 0.44, b.h * 0.44, 0, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawBulletsAndPowerups() {
    // Görkemli Oyuncu Silahları (plazma kuyruğu, +48V şimşek halesi, HPF lazer kılıcı, Overdrive alev kuyruğu)
    for (const b of G.bullets) {
      ctx.save();
      ctx.translate(b.x, b.y);
      const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
      if (Math.abs(b.vx) > 1) ctx.rotate(ang);

      if (b.kind === "masterbeam") {
        // HARD rütbesi: Dev kalın altın-cyan Master Bus Plazma Topu
        const mG = ctx.createLinearGradient(0, -b.h * 0.65, 0, b.h * 1.25);
        mG.addColorStop(0, "#ffffff");
        mG.addColorStop(0.25, "#ffbf2e");
        mG.addColorStop(0.6, "rgba(0, 240, 255, 0.75)");
        mG.addColorStop(1, "rgba(0, 240, 255, 0)");
        ctx.fillStyle = mG;
        ctx.beginPath();
        ctx.moveTo(0, -b.h * 0.72);
        ctx.lineTo(b.w * 0.62, -b.h * 0.15);
        ctx.lineTo(b.w * 0.42, b.h * 1.2);
        ctx.lineTo(-b.w * 0.42, b.h * 1.2);
        ctx.lineTo(-b.w * 0.62, -b.h * 0.15);
        ctx.closePath();
        ctx.fill();

        // Altın plazma çekirdeği
        ctx.fillStyle = "#ffe066";
        ctx.beginPath();
        ctx.ellipse(0, -b.h * 0.18, b.w * 0.34, b.h * 0.36, 0, 0, TAU);
        ctx.fill();

        // Parlak beyaz iç çekirdek
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(0, -b.h * 0.24, b.w * 0.18, b.h * 0.26, 0, 0, TAU);
        ctx.fill();
      } else if (b.kind === "hpf") {
        // Keskin neon-camgöbeği lazer kılıcı
        const trailG = ctx.createLinearGradient(0, -b.h * 0.55, 0, b.h * 1.1);
        trailG.addColorStop(0, "rgba(0, 240, 255, 0.95)");
        trailG.addColorStop(0.5, "rgba(0, 240, 255, 0.42)");
        trailG.addColorStop(1, "rgba(0, 240, 255, 0)");
        ctx.fillStyle = trailG;
        ctx.beginPath();
        ctx.moveTo(0, -b.h * 0.65);
        ctx.lineTo(b.w * 0.72, -b.h * 0.15);
        ctx.lineTo(b.w * 0.42, b.h * 1.05);
        ctx.lineTo(-b.w * 0.42, b.h * 1.05);
        ctx.lineTo(-b.w * 0.72, -b.h * 0.15);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(0, -b.h * 0.58);
        ctx.lineTo(b.w * 0.28, -b.h * 0.1);
        ctx.lineTo(b.w * 0.14, b.h * 0.55);
        ctx.lineTo(-b.w * 0.14, b.h * 0.55);
        ctx.lineTo(-b.w * 0.28, -b.h * 0.1);
        ctx.closePath();
        ctx.fill();
      } else if (b.kind === "overdrive") {
        // Ateş-kehribar kuyruklu yüksek enerji mermisi
        const fG = ctx.createLinearGradient(0, -b.h * 0.5, 0, b.h * 1.15);
        fG.addColorStop(0, "#fff8cc");
        fG.addColorStop(0.32, "#ffbf2e");
        fG.addColorStop(0.68, "rgba(255, 78, 36, 0.65)");
        fG.addColorStop(1, "rgba(255, 46, 20, 0)");
        ctx.fillStyle = fG;
        ctx.beginPath();
        ctx.moveTo(0, -b.h * 0.56);
        ctx.lineTo(b.w * 0.78, 0);
        ctx.lineTo(0, b.h * 1.12);
        ctx.lineTo(-b.w * 0.78, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(0, -b.h * 0.14, b.w * 0.34, b.h * 0.28, 0, 0, TAU);
        ctx.fill();
      } else if (b.kind === "v48") {
        // +48V Altın şimşek halesi
        const gG = ctx.createLinearGradient(0, -b.h * 0.5, 0, b.h * 0.95);
        gG.addColorStop(0, "#fff2a8");
        gG.addColorStop(0.45, "#ffbf2e");
        gG.addColorStop(1, "rgba(255, 155, 38, 0)");
        ctx.fillStyle = gG;
        ctx.fillRect(-b.w * 0.55, -b.h * 0.5, b.w * 1.1, b.h * 1.35);

        // Altın şimşek arkı
        ctx.strokeStyle = "#ffe985";
        ctx.lineWidth = 1.4;
        const j = Math.sin(b.y * 0.18) * 3.2;
        ctx.beginPath();
        ctx.moveTo(0, -b.h * 0.52);
        ctx.lineTo(j, -b.h * 0.12);
        ctx.lineTo(-j, b.h * 0.22);
        ctx.lineTo(0, b.h * 0.52);
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(0, -b.h * 0.2, b.w * 0.36, b.h * 0.26, 0, 0, TAU);
        ctx.fill();
      } else {
        // Standart & Wingman: Parlak plazma çekirdeği + enerji kuyruğu
        const tG = ctx.createLinearGradient(0, -b.h * 0.5, 0, b.h * 0.95);
        tG.addColorStop(0, b.color);
        tG.addColorStop(0.55, b.color === "#2cff9a" ? "rgba(44, 255, 154, 0.45)" : "rgba(0, 240, 255, 0.45)");
        tG.addColorStop(1, "rgba(0, 240, 255, 0)");
        ctx.fillStyle = tG;
        ctx.beginPath();
        ctx.moveTo(0, -b.h * 0.55);
        ctx.lineTo(b.w * 0.58, -b.h * 0.1);
        ctx.lineTo(b.w * 0.28, b.h * 0.95);
        ctx.lineTo(-b.w * 0.28, b.h * 0.95);
        ctx.lineTo(-b.w * 0.58, -b.h * 0.1);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(0, -b.h * 0.18, b.w * 0.3, b.h * 0.3, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const eb of G.ebullets) {
      ctx.save();
      ctx.translate(eb.x, eb.y);
      ctx.strokeStyle = eb.color;
      ctx.fillStyle = "#0b111c";
      ctx.lineWidth = 2;
      if (eb.kind === "banana") {
        // Boss 1: Parlayan neon muz bumerangı
        ctx.rotate(eb.rot || 0);
        // Dış neon hale
        ctx.fillStyle = "rgba(255, 225, 53, 0.28)";
        ctx.beginPath();
        ctx.arc(0, 0, eb.r + 3.5, 0, TAU);
        ctx.fill();
        // Kavisli muz gövdesi
        ctx.fillStyle = "#ffe135";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-eb.r, -2);
        ctx.quadraticCurveTo(0, -eb.r * 1.15, eb.r, -2);
        ctx.quadraticCurveTo(0, -eb.r * 0.2, -eb.r, -2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Muz ucu sapı
        ctx.fillStyle = "#5c3415";
        ctx.fillRect(eb.r - 2.5, -3.5, 3, 3);
      } else if (eb.kind === "vinyl") {
        ctx.rotate(eb.rot || 0);
        ctx.beginPath();
        ctx.arc(0, 0, eb.r, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = eb.color;
        ctx.fillRect(-eb.r * 0.65, -1, eb.r * 1.3, 2);
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, TAU);
        ctx.fill();
      } else if (eb.kind === "missile") {
        const ang = Math.atan2(eb.vy, eb.vx) - Math.PI * 0.5;
        ctx.rotate(ang);
        ctx.fillStyle = "#d8e6f5";
        ctx.beginPath();
        ctx.moveTo(0, 9); ctx.lineTo(-4, -5); ctx.lineTo(4, -5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ff3b5c";
        ctx.fillRect(-2.5, -9, 5, 4);
      } else if (eb.kind === "spear") {
        const ang = Math.atan2(eb.vy, eb.vx) - Math.PI * 0.5;
        ctx.rotate(ang);
        ctx.fillStyle = eb.color;
        ctx.beginPath();
        ctx.moveTo(0, eb.r + 5); ctx.lineTo(-5, -eb.r); ctx.lineTo(5, -eb.r);
        ctx.closePath();
        ctx.fill();
      } else if (eb.kind === "star") {
        ctx.rotate(G.gridOffset * TAU * 3);
        ctx.fillStyle = eb.color;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rad = k % 2 === 0 ? eb.r + 2 : eb.r * 0.45;
          const a = (k / 8) * TAU;
          if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = eb.color;
        ctx.beginPath();
        ctx.arc(0, 0, eb.r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, eb.r * 0.42, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // Power-ups (+48V, HPF, COMP, HP+)
    for (const pw of G.powerups) {
      const isHeal = pw.kind === "heal";
      const col = isHeal ? "#ff5fa2" : (pw.kind === "v48" ? "#ffbf2e" : (pw.kind === "hpf" ? "#00f0ff" : "#2cff9a"));
      const lbl = isHeal ? "HP+" : (pw.kind === "v48" ? "+48V" : (pw.kind === "hpf" ? "HPF" : "COMP"));
      ctx.save();
      ctx.translate(pw.x, pw.y);
      ctx.fillStyle = isHeal ? "#12241c" : "#09121f";
      ctx.strokeStyle = isHeal ? "#2cff9a" : col;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-25, -12, 50, 24, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = "500 11px Roboto, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(lbl, 0, 4);
      ctx.restore();
    }
  }

  function drawTouchGuide() {
    if (!pointerActive || G.mode !== "playing") return;
    ctx.save();
    // Sanal uçuş halkası (dokunma başlangıç noktası)
    ctx.strokeStyle = "rgba(0, 240, 255, 0.28)";
    ctx.fillStyle = "rgba(0, 240, 255, 0.06)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(touchOriginX, touchOriginY, 26, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(0, 240, 255, 0.42)";
    ctx.beginPath();
    ctx.arc(touchOriginX, touchOriginY, 3.2, 0, TAU);
    ctx.fill();

    // Parmak yönü çizgisi
    const dist = Math.hypot(touchCurX - touchOriginX, touchCurY - touchOriginY);
    if (dist > 4) {
      ctx.strokeStyle = "rgba(0, 240, 255, 0.32)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(touchOriginX, touchOriginY);
      ctx.lineTo(touchCurX, touchCurY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "rgba(0, 240, 255, 0.45)";
      ctx.fillStyle = "rgba(0, 240, 255, 0.16)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(touchCurX, touchCurY, 9, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHud(st) {
    ctx.save();
    ctx.textAlign = "left";
    ctx.fillStyle = "#d9f6ff";
    ctx.font = "500 16px Roboto, sans-serif";
    ctx.fillText(`SCORE ${String(G.score).padStart(6, "0")}`, 18, 26);

    ctx.fillStyle = "#8aa7c7";
    ctx.font = "400 12px Roboto, sans-serif";
    ctx.fillText(`HI ${String(G.hiScore).padStart(6, "0")}  ·  ${G.endless ? `ENDLESS W${G.endlessWave}` : `${st.code}/5`}`, 18, 42);

    // Aktif zorluk rütbe rozeti
    const diffDef = getDiffDef();
    const rankLbl = getDiffRankName(G.diff);
    ctx.font = "500 10px Roboto, sans-serif";
    const rText = `${diffDef.tag} · ${rankLbl}`;
    const rW = Math.min(240, ctx.measureText(rText).width + 14);
    ctx.fillStyle = "rgba(8, 16, 30, 0.72)";
    ctx.strokeStyle = diffDef.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(18, 48, rW, 17, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = diffDef.color;
    ctx.fillText(rText, 25, 60);

    if (G.player) {
      const p = G.player;
      let hx = 18;
      for (let i = 0; i < p.maxHp; i++) {
        ctx.fillStyle = i < p.hp ? "#ff3b5c" : "rgba(255, 255, 255, 0.16)";
        ctx.fillRect(hx, 72, 18, 6);
        hx += 22;
      }

      const odW = 106;
      const odPct = G.overdriveTimer > 0 ? clamp(G.overdriveTimer / 4.2, 0, 1) : clamp(G.overdrive / 100, 0, 1);
      ctx.fillStyle = "rgba(8, 16, 28, 0.72)";
      ctx.fillRect(18, 84, odW, 5);
      ctx.fillStyle = G.overdriveTimer > 0 ? "#ffbf2e" : "#00f0ff";
      ctx.fillRect(18, 84, odW * odPct, 5);
      ctx.fillStyle = G.overdriveTimer > 0 ? "#ffbf2e" : "#7fa3c4";
      ctx.font = "400 9px Roboto, sans-serif";
      ctx.fillText(G.overdriveTimer > 0 ? "OVERDRIVE!" : "OVERDRIVE", 130, 89);

      const cMult = getComboMult();
      if (cMult > 1 && G.comboTimer > 0) {
        ctx.fillStyle = cMult >= 8 ? "#ff2e93" : (cMult >= 4 ? "#ffbf2e" : "#2cff9a");
        ctx.font = "500 13px Roboto, sans-serif";
        ctx.fillText(`COMBO x${cMult} (${G.combo})`, 18, 108);
      }

      const buffs = [];
      if (p.v48Timer > 0) buffs.push({ lbl: `+48V ${p.v48Timer.toFixed(1)}s`, col: "#ffbf2e" });
      if (p.hpfTimer > 0) buffs.push({ lbl: `HPF ${p.hpfTimer.toFixed(1)}s`, col: "#00f0ff" });
      if (p.compTimer > 0) buffs.push({ lbl: `COMP ${p.compTimer.toFixed(1)}s`, col: "#2cff9a" });
      let bx = 18;
      const by = cMult > 1 ? 125 : 108;
      ctx.font = "500 11px Roboto, sans-serif";
      buffs.forEach((bf) => {
        ctx.fillStyle = bf.col;
        ctx.fillText(bf.lbl, bx, by);
        bx += 74;
      });
    }

    if (G.boss) {
      const bw = Math.min(400, W * 0.46);
      const bx = (W - bw) * 0.5;
      const pct = clamp(G.boss.hp / G.boss.maxHp, 0, 1);
      ctx.fillStyle = "rgba(8, 14, 24, 0.85)";
      ctx.fillRect(bx, 18, bw, 13);
      ctx.fillStyle = G.boss.phase === 2 ? "#ff3b5c" : G.boss.accent;
      ctx.fillRect(bx, 18, bw * pct, 13);
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.fillRect(bx + bw * 0.5 - 0.5, 18, 1, 13);
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, 18, bw, 13);
      ctx.textAlign = "center";
      ctx.fillStyle = G.boss.phase === 2 ? "#ff8aa0" : "#f2f8ff";
      ctx.font = "500 11px Roboto, sans-serif";
      const pLbl = G.boss.phase === 2 ? " · PHASE 2 ENRAGE" : "";
      ctx.fillText(`${G.boss.name} · ${G.boss.sub}${pLbl}`, W * 0.5, 45);
    }

    if (G.bannerTimer > 0 && G.mode === "playing") {
      const alpha = Math.min(1, G.bannerTimer * 1.4);
      ctx.globalAlpha = alpha;
      const isWarn = G.bannerText.indexOf("WARNING") === 0 || G.bannerText.indexOf("ENRAGE") >= 0;
      if (isWarn) {
        ctx.fillStyle = "rgba(255, 59, 92, 0.18)";
        ctx.fillRect(0, H * 0.46 - 34, W, 72);
        ctx.fillStyle = "rgba(255, 59, 92, 0.65)";
        ctx.fillRect(0, H * 0.46 - 34, W, 2);
        ctx.fillRect(0, H * 0.46 + 36, W, 2);
      }
      ctx.textAlign = "center";
      ctx.fillStyle = isWarn ? "#ff5c77" : st.accent;
      ctx.font = "500 26px Roboto, sans-serif";
      ctx.fillText(G.bannerText, W * 0.5, H * 0.46);
      if (G.bannerSub) {
        ctx.fillStyle = "#e6f4ff";
        ctx.font = "400 14px Roboto, sans-serif";
        ctx.fillText(G.bannerSub, W * 0.5, H * 0.46 + 24);
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  function render() {
    if (!ctx) return;
    const st = getStageDef();

    ctx.save();
    if (G.shake > 0) {
      ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
    }

    drawBackground(st);

    for (const rg of G.rings) {
      ctx.save();
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = clamp(rg.life / rg.maxLife, 0, 1);
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    drawEnemies();
    drawBoss(G.boss);
    drawBulletsAndPowerups();
    if (G.mode === "playing") drawPlayer(G.player);

    for (const pt of G.particles) {
      const a = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      if (pt.kind === "smoke") {
        ctx.globalAlpha = a * 0.42;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.5, 0, TAU);
        ctx.fill();
      } else {
        ctx.globalAlpha = a;
        ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
      }
    }
    ctx.globalAlpha = 1;

    if (G.flash > 0) {
      ctx.fillStyle = G.flashColor;
      ctx.globalAlpha = G.flash * 0.28;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
    drawTouchGuide();
    drawHud(st);
  }

  function loop(ts) {
    if (!G.open) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    update(dt);
    render();
    rafId = requestAnimationFrame(loop);
  }

  /* =========================================================
     MODAL & OVERLAY DOM YÖNETİMİ
     ========================================================= */
  function syncDpadUi() {
    if (btnDpadEl) btnDpadEl.classList.toggle("mk-on", Boolean(G.dpadOn));
    if (dpadEl) dpadEl.style.display = (G.mode === "playing" && G.dpadOn) ? "grid" : "none";
  }

  function updateDpadFromPoint(clientX, clientY) {
    if (!dpadEl) return;
    const r = dpadEl.getBoundingClientRect();
    const ox = clientX - (r.left + r.width * 0.5);
    const oy = clientY - (r.top + r.height * 0.5);
    const dist = Math.hypot(ox, oy);
    let dx = 0;
    let dy = 0;
    if (dist >= 10) {
      if (Math.abs(ox) > 12) dx = ox > 0 ? 1 : -1;
      if (Math.abs(oy) > 12) dy = oy > 0 ? 1 : -1;
      if (!dx && !dy) {
        if (Math.abs(ox) >= Math.abs(oy)) dx = ox > 0 ? 1 : -1;
        else dy = oy > 0 ? 1 : -1;
      }
    }
    dpadState.dx = dx;
    dpadState.dy = dy;
    if (dpadBtns) {
      dpadBtns.up.classList.toggle("is-lit", dy < 0);
      dpadBtns.down.classList.toggle("is-lit", dy > 0);
      dpadBtns.left.classList.toggle("is-lit", dx < 0);
      dpadBtns.right.classList.toggle("is-lit", dx > 0);
    }
  }

  function clearDpadState() {
    dpadState.active = false;
    dpadState.pointerId = null;
    dpadState.dx = 0;
    dpadState.dy = 0;
    if (dpadBtns) {
      dpadBtns.up.classList.remove("is-lit");
      dpadBtns.down.classList.remove("is-lit");
      dpadBtns.left.classList.remove("is-lit");
      dpadBtns.right.classList.remove("is-lit");
    }
  }

  function updateModal() {
    if (!modalEl) return;
    if (G.mode === "playing") {
      modalEl.style.display = "none";
      if (btnBombEl) btnBombEl.style.display = "flex";
      if (btnShieldEl) btnShieldEl.style.display = "flex";
      syncDpadUi();
      return;
    }

    if (btnBombEl) btnBombEl.style.display = "none";
    if (btnShieldEl) btnShieldEl.style.display = "none";
    clearDpadState();
    syncDpadUi();
    modalEl.style.display = "flex";

    const hiRankSuffix = G.hiRank ? ` · ${G.hiRank}` : "";

    if (G.mode === "title") {
      const diffBtns = DIFF_ORDER.map((id) => {
        const d = DIFF_DEFS[id];
        const act = G.diff === id ? " is-active" : "";
        return `<button type="button" class="mk-diff-btn${act}" data-mkdiff="${id}">
          <span class="mk-diff-tag">${d.tag}</span>
          <span class="mk-diff-name">${getDiffRankName(id)}</span>
          <span class="mk-diff-perk">${d.perkBadge}</span>
        </button>`;
      }).join("");
      modalEl.innerHTML = `
        <div class="mk-card">
          <div class="mk-kicker">NEXTGEN MIX · SECRET ARCADE 2.0</div>
          <div class="mk-title">MIX KING</div>
          <div class="mk-sub">2.5D STRIKERS AUDIO SHOOTER · 5 TWO-PHASE BOSSES</div>
          <div class="mk-boss-strip">
            <span>1. DJ MONKEY</span>
            <span>2. DJ ROBOT</span>
            <span>3. DJ ALIEN</span>
            <span>4. RED CLIP TITAN</span>
            <span>5. PUNK CENTURION</span>
          </div>
          <div class="mk-diff-row">${diffBtns}</div>
          <div class="mk-hi">HIGH SCORE: ${String(G.hiScore).padStart(6, "0")}${hiRankSuffix}</div>
          <div class="mk-hint">Ekranda herhangi bir yerden sürükle (göreceli kontrol · oto ateş) · 🕹️ D-Pad · WASD/Ok · B: Bomb · E: Shield</div>
          <div class="mk-actions">
            <button type="button" class="mk-btn primary" data-mkact="start">▶ START MISSION</button>
            <button type="button" class="mk-btn" data-mkact="close">✕ EXIT</button>
          </div>
        </div>
      `;
    } else if (G.mode === "victory") {
      modalEl.innerHTML = `
        <div class="mk-card mk-victory">
          <div class="mk-kicker">IMPERATOR GAIN DEFEATED</div>
          <div class="mk-title">YOU ARE THE MIX KING</div>
          <div class="mk-sub">${G.newRecord ? "★ NEW HIGH SCORE RECORD ★" : "ALL 5 STAGES CLEARED"}</div>
          <div class="mk-hi">SCORE ${String(G.score).padStart(6, "0")}  ·  HI ${String(G.hiScore).padStart(6, "0")}${hiRankSuffix}</div>
          <div class="mk-actions">
            <button type="button" class="mk-btn primary" data-mkact="endless">∞ ENDLESS MODE</button>
            <button type="button" class="mk-btn" data-mkact="start">↺ PLAY AGAIN</button>
            <button type="button" class="mk-btn" data-mkact="close">✕ EXIT</button>
          </div>
        </div>
      `;
    } else if (G.mode === "gameover") {
      modalEl.innerHTML = `
        <div class="mk-card mk-over">
          <div class="mk-kicker">SIGNAL CLIPPED · STAGE ${G.stageIdx + 1}</div>
          <div class="mk-title">GAME OVER</div>
          <div class="mk-sub">${G.newRecord ? "★ NEW HIGH SCORE ★" : "TRY AGAIN, SOUND ENGINEER"}</div>
          <div class="mk-hi">SCORE ${String(G.score).padStart(6, "0")}  ·  HI ${String(G.hiScore).padStart(6, "0")}${hiRankSuffix}</div>
          <div class="mk-actions">
            <button type="button" class="mk-btn primary" data-mkact="start">↺ RETRY</button>
            <button type="button" class="mk-btn" data-mkact="close">✕ EXIT</button>
          </div>
        </div>
      `;
    }

    modalEl.querySelectorAll("[data-mkdiff]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-mkdiff");
        if (id && DIFF_DEFS[id]) {
          G.diff = id;
          saveDiff(id);
          updateModal();
        }
      });
    });

    modalEl.querySelectorAll("[data-mkact]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.getAttribute("data-mkact");
        if (act === "start") startCampaign(false);
        else if (act === "endless") startCampaign(true);
        else if (act === "close") close();
      });
    });
  }

  function resizeCanvas() {
    if (!canvas || !rootEl) return;
    const rect = rootEl.getBoundingClientRect();
    W = Math.max(320, Math.floor(rect.width || window.innerWidth));
    H = Math.max(240, Math.floor(rect.height || window.innerHeight));
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      rebuildBgGradients(getStageDef());
    }
    if (G.player) {
      G.player.x = clamp(G.player.x, 34, W - 34);
      G.player.y = clamp(G.player.y, H * 0.4, H - 44);
    }
  }

  function onKeyDown(e) {
    if (!G.open) return;
    if (e.code === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    keys[e.code] = true;
    if (G.mode === "playing") {
      if (e.code === "KeyB" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
        e.preventDefault();
        triggerMuteBomb();
      } else if (e.code === "KeyE" || e.code === "KeyC") {
        e.preventDefault();
        triggerShield();
      } else if (e.code === "Space") {
        e.preventDefault();
        if (G.player && G.player.fireCd <= 0.05) firePlayerWeapons(G.player);
      }
    } else if (e.code === "Enter" || e.code === "Space") {
      e.preventDefault();
      startCampaign(false);
    }
  }

  function onKeyUp(e) {
    keys[e.code] = false;
  }

  function onPointerDown(e) {
    if (!G.open || G.mode !== "playing") return;
    if (e.target && e.target.closest && e.target.closest("button, .mk-act-btn, .mk-top-ctrl, .mk-dpad")) return;
    pointerActive = true;
    pointerId = e.pointerId;
    const rect = canvas.getBoundingClientRect();
    touchOriginX = e.clientX - rect.left;
    touchOriginY = e.clientY - rect.top;
    touchCurX = touchOriginX;
    touchCurY = touchOriginY;
    shipAnchorX = G.player ? G.player.x : W * 0.5;
    shipAnchorY = G.player ? G.player.y : H * 0.82;
  }

  function onPointerMove(e) {
    if (!pointerActive || e.pointerId !== pointerId) return;
    const rect = canvas.getBoundingClientRect();
    touchCurX = e.clientX - rect.left;
    touchCurY = e.clientY - rect.top;
  }

  function onPointerUp(e) {
    if (e.pointerId === pointerId) {
      pointerActive = false;
      pointerId = null;
    }
  }

  function buildOverlay() {
    if (rootEl) return;
    rootEl = document.createElement("div");
    rootEl.id = "mixKingOverlay";
    rootEl.className = "mk-overlay";

    canvas = document.createElement("canvas");
    canvas.className = "mk-canvas";
    rootEl.appendChild(canvas);

    const topBar = document.createElement("div");
    topBar.className = "mk-top-ctrl";

    btnDpadEl = document.createElement("button");
    btnDpadEl.type = "button";
    btnDpadEl.className = "mk-icon-btn";
    btnDpadEl.title = "Sanal D-Pad Aç / Kapat";
    btnDpadEl.textContent = "🕹️";
    btnDpadEl.addEventListener("click", () => {
      G.dpadOn = !G.dpadOn;
      saveDpad(G.dpadOn);
      if (!G.dpadOn) clearDpadState();
      syncDpadUi();
    });

    btnMuteEl = document.createElement("button");
    btnMuteEl.type = "button";
    btnMuteEl.className = "mk-icon-btn";
    btnMuteEl.title = "Ses Aç / Kapat";
    btnMuteEl.textContent = "🔊";
    btnMuteEl.addEventListener("click", () => {
      if (!audio) return;
      const next = !audio.isMuted();
      audio.setMuted(next);
      btnMuteEl.textContent = next ? "🔇" : "🔊";
    });

    const btnClose = document.createElement("button");
    btnClose.type = "button";
    btnClose.className = "mk-icon-btn mk-close";
    btnClose.title = "Çıkış";
    btnClose.textContent = "✕";
    btnClose.addEventListener("click", close);

    topBar.appendChild(btnDpadEl);
    topBar.appendChild(btnMuteEl);
    topBar.appendChild(btnClose);
    rootEl.appendChild(topBar);

    // Opsiyonel 4 Yönlü Sanal D-Pad (sol alt, MUTE BOMB üstü)
    dpadEl = document.createElement("div");
    dpadEl.className = "mk-dpad";
    dpadEl.innerHTML = `
      <span></span><div class="mk-dpad-btn" data-dir="up">▲</div><span></span>
      <div class="mk-dpad-btn" data-dir="left">◀</div><div class="mk-dpad-mid"></div><div class="mk-dpad-btn" data-dir="right">▶</div>
      <span></span><div class="mk-dpad-btn" data-dir="down">▼</div><span></span>
    `;
    dpadBtns = {
      up: dpadEl.querySelector('[data-dir="up"]'),
      down: dpadEl.querySelector('[data-dir="down"]'),
      left: dpadEl.querySelector('[data-dir="left"]'),
      right: dpadEl.querySelector('[data-dir="right"]')
    };
    dpadEl.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      e.preventDefault();
      dpadState.active = true;
      dpadState.pointerId = e.pointerId;
      try { dpadEl.setPointerCapture(e.pointerId); } catch (_) {}
      updateDpadFromPoint(e.clientX, e.clientY);
    });
    dpadEl.addEventListener("pointermove", (e) => {
      if (!dpadState.active || e.pointerId !== dpadState.pointerId) return;
      e.stopPropagation();
      e.preventDefault();
      updateDpadFromPoint(e.clientX, e.clientY);
    });
    const endDpad = (e) => {
      if (e.pointerId === dpadState.pointerId) {
        clearDpadState();
      }
    };
    dpadEl.addEventListener("pointerup", endDpad);
    dpadEl.addEventListener("pointercancel", endDpad);
    rootEl.appendChild(dpadEl);

    btnBombEl = document.createElement("button");
    btnBombEl.type = "button";
    btnBombEl.className = "mk-act-btn mk-bomb";
    btnBombEl.innerHTML = `<span class="mk-act-lbl">MUTE BOMB</span><em class="mk-act-val">×2</em>`;
    bombCdEl = btnBombEl.querySelector(".mk-act-val");
    btnBombEl.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      e.preventDefault();
      triggerMuteBomb();
    });
    rootEl.appendChild(btnBombEl);

    btnShieldEl = document.createElement("button");
    btnShieldEl.type = "button";
    btnShieldEl.className = "mk-act-btn mk-shield";
    btnShieldEl.innerHTML = `<span class="mk-act-lbl">SHIELD</span><em class="mk-act-val">RDY</em>`;
    shieldCdEl = btnShieldEl.querySelector(".mk-act-val");
    btnShieldEl.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      e.preventDefault();
      triggerShield();
    });
    rootEl.appendChild(btnShieldEl);

    modalEl = document.createElement("div");
    modalEl.className = "mk-modal";
    rootEl.appendChild(modalEl);

    document.body.appendChild(rootEl);
  }

  function open() {
    if (G.open) return;
    buildOverlay();
    sprites = NG._mkSprites ? NG._mkSprites.createSpriteCache() : null;
    G.open = true;
    G.mode = "title";
    G.hiScore = loadHiScore();
    G.hiRank = loadHiRank();
    G.dpadOn = loadDpad();
    G.endless = false;
    G.endlessWave = 0;
    G.stageIdx = 0;
    G.boss = null;
    G.enemies = [];
    G.bullets = [];
    G.ebullets = [];
    G.powerups = [];
    G.particles = [];
    G.rings = [];
    G.afterimages = [];
    G.cascades = [];
    G.combo = 0;
    G.comboTimer = 0;
    G.overdrive = 0;
    G.overdriveTimer = 0;
    G.hitStop = 0;
    G.midBossSpawned = false;
    initStars();

    audio = NG._mkAudio ? NG._mkAudio.createAudioEngine() : null;
    if (btnMuteEl) btnMuteEl.textContent = "🔊";
    rootEl.style.display = "block";
    resizeCanvas();
    updateModal();

    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    rootEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    lastTs = 0;
    rafId = requestAnimationFrame(loop);
  }

  function close() {
    if (!G.open) return;
    G.open = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    pointerActive = false;
    pointerId = null;
    clearDpadState();
    G.cascades = [];
    Object.keys(keys).forEach((k) => { keys[k] = false; });

    window.removeEventListener("resize", resizeCanvas);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    if (rootEl) rootEl.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);

    if (audio) {
      audio.destroy();
      audio = null;
    }
    sprites = null;
    bgSkyGrad = null;
    bgGlowGrad = null;
    bgGlowRgb = "";
    if (rootEl) {
      rootEl.style.display = "none";
    }
  }

  NG.MixKing = {
    open,
    close,
    isOpen: () => Boolean(G.open)
  };
})();
