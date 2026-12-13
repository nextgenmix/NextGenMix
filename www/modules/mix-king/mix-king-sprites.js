/* =========================================================
   NEXTGEN MIX · modules/mix-king/mix-king-sprites.js
   Offscreen Canvas Metalik Sprite Önbelleği (NG._mkSprites)
   - Sıfır harici görsel, oyun açılışında bir kez çizilir, kapanışta serbest bırakılır
   ========================================================= */
(function () {
  "use strict";

  const NG = (window.NG = window.NG || {});
  const TAU = Math.PI * 2;

  function makeOffscreen(w, h, drawFn) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (g) drawFn(g, w, h);
    return c;
  }

  function drawRivets(g, pts, col) {
    g.fillStyle = col || "rgba(220, 240, 255, 0.55)";
    for (let i = 0; i < pts.length; i++) {
      g.beginPath();
      g.arc(pts[i][0], pts[i][1], 1.25, 0, TAU);
      g.fill();
    }
  }

  function createSpriteCache() {
    const cache = {};

    // 1. Oyuncu Gemisi — Strikers 1945 metalik ağır fader jeti (96x96)
    cache.player = makeOffscreen(96, 96, (g) => {
      g.translate(48, 48);

      const wingGrad = g.createLinearGradient(-34, -8, 34, 20);
      wingGrad.addColorStop(0, "#1d324a");
      wingGrad.addColorStop(0.28, "#4c6f94");
      wingGrad.addColorStop(0.5, "#8db4d8");
      wingGrad.addColorStop(0.72, "#3f6082");
      wingGrad.addColorStop(1, "#16273b");
      g.fillStyle = wingGrad;
      g.strokeStyle = "#9ce8ff";
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(0, -34);
      g.lineTo(10, -14);
      g.lineTo(36, 10);
      g.lineTo(34, 18);
      g.lineTo(15, 14);
      g.lineTo(12, 24);
      g.lineTo(6, 20);
      g.lineTo(-6, 20);
      g.lineTo(-12, 24);
      g.lineTo(-15, 14);
      g.lineTo(-34, 18);
      g.lineTo(-36, 10);
      g.lineTo(-10, -14);
      g.closePath();
      g.fill();
      g.stroke();

      g.fillStyle = "rgba(8, 18, 32, 0.45)";
      g.beginPath();
      g.moveTo(-12, -2); g.lineTo(-31, 12); g.lineTo(-29, 15); g.lineTo(-12, 7);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(12, -2); g.lineTo(31, 12); g.lineTo(29, 15); g.lineTo(12, 7);
      g.closePath();
      g.fill();

      [-10, 10].forEach((tx) => {
        const tg = g.createLinearGradient(tx - 5, 14, tx + 5, 25);
        tg.addColorStop(0, "#6d88a3");
        tg.addColorStop(0.5, "#223447");
        tg.addColorStop(1, "#0d1722");
        g.fillStyle = tg;
        g.strokeStyle = "#b4d6f2";
        g.lineWidth = 1.1;
        g.fillRect(tx - 4.5, 14, 9, 9);
        g.strokeRect(tx - 4.5, 14, 9, 9);
      });

      const bodyGrad = g.createLinearGradient(-11, -24, 11, 20);
      bodyGrad.addColorStop(0, "#9bc0e0");
      bodyGrad.addColorStop(0.35, "#4e7094");
      bodyGrad.addColorStop(0.7, "#243b54");
      bodyGrad.addColorStop(1, "#122133");
      g.fillStyle = bodyGrad;
      g.strokeStyle = "#e6f7ff";
      g.lineWidth = 1.3;
      g.beginPath();
      g.roundRect(-10, -22, 20, 40, 5);
      g.fill();
      g.stroke();

      g.strokeStyle = "rgba(255, 255, 255, 0.32)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-6, -18); g.lineTo(-6, 15);
      g.moveTo(6, -18); g.lineTo(6, 15);
      g.stroke();

      const glassGrad = g.createLinearGradient(0, -20, 0, -2);
      glassGrad.addColorStop(0, "#e2ffff");
      glassGrad.addColorStop(0.35, "#00d4ff");
      glassGrad.addColorStop(1, "#083554");
      g.fillStyle = glassGrad;
      g.strokeStyle = "#b8f4ff";
      g.lineWidth = 1.1;
      g.beginPath();
      g.ellipse(0, -10, 5.5, 10, 0, 0, TAU);
      g.fill();
      g.stroke();

      g.fillStyle = "rgba(255,255,255,0.78)";
      g.beginPath();
      g.ellipse(-1.8, -14, 1.8, 4.2, -0.2, 0, TAU);
      g.fill();

      drawRivets(g, [
        [-22, 6], [-16, 10], [22, 6], [16, 10],
        [-8, 6], [8, 6], [-8, 13], [8, 13]
      ]);
    });

    // 1b. Oyuncu Gölge Silueti (96x96)
    cache.playerShadow = makeOffscreen(96, 96, (g) => {
      g.translate(48, 48);
      g.fillStyle = "rgba(0, 0, 0, 0.48)";
      g.beginPath();
      g.moveTo(0, -34);
      g.lineTo(10, -14);
      g.lineTo(36, 10);
      g.lineTo(34, 18);
      g.lineTo(15, 14);
      g.lineTo(12, 24);
      g.lineTo(-12, 24);
      g.lineTo(-15, 14);
      g.lineTo(-34, 18);
      g.lineTo(-36, 10);
      g.lineTo(-10, -14);
      g.closePath();
      g.fill();
    });

    // 2. Mini Wingman Uçağı (44x44)
    cache.wingman = makeOffscreen(44, 44, (g) => {
      g.translate(22, 22);
      const wg = g.createLinearGradient(-14, -10, 14, 12);
      wg.addColorStop(0, "#385675");
      wg.addColorStop(0.5, "#9ec8eb");
      wg.addColorStop(1, "#1c3148");
      g.fillStyle = wg;
      g.strokeStyle = "#ffbf2e";
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(0, -14);
      g.lineTo(14, 7);
      g.lineTo(5, 11);
      g.lineTo(0, 7);
      g.lineTo(-5, 11);
      g.lineTo(-14, 7);
      g.closePath();
      g.fill();
      g.stroke();

      g.fillStyle = "#00f0ff";
      g.beginPath();
      g.ellipse(0, -3, 2.8, 5, 0, 0, TAU);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.8)";
      g.fillRect(-1, -6, 1.4, 3);
    });

    // 3. Düşman: Avcı Uçağı (V-Formasyonu / S-Wave / Interceptor) (56x56)
    cache.enemyDrone = makeOffscreen(56, 56, (g) => {
      g.translate(28, 28);
      const eg = g.createLinearGradient(-20, -18, 20, 18);
      eg.addColorStop(0, "#1c2838");
      eg.addColorStop(0.5, "#5a728c");
      eg.addColorStop(1, "#141d29");
      g.fillStyle = eg;
      g.strokeStyle = "#99c4e6";
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(0, 19);
      g.lineTo(6, 4);
      g.lineTo(22, -6);
      g.lineTo(19, -13);
      g.lineTo(6, -8);
      g.lineTo(4, -17);
      g.lineTo(-4, -17);
      g.lineTo(-6, -8);
      g.lineTo(-19, -13);
      g.lineTo(-22, -6);
      g.lineTo(-6, 4);
      g.closePath();
      g.fill();
      g.stroke();

      g.fillStyle = "#ff4d6d";
      g.beginPath();
      g.ellipse(0, 3, 3.5, 6, 0, 0, TAU);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.75)";
      g.fillRect(-1.5, 0, 1.5, 3);
      drawRivets(g, [[-12, -7], [12, -7], [-5, -12], [5, -12]]);
    });

    // 4. Düşman: Ağır Clipper / Zırhlı Bombardıman / Mid-Boss (88x76)
    cache.enemyBomber = makeOffscreen(88, 76, (g) => {
      g.translate(44, 38);
      const bg = g.createLinearGradient(-36, -24, 36, 26);
      bg.addColorStop(0, "#242c38");
      bg.addColorStop(0.35, "#607085");
      bg.addColorStop(0.65, "#3b4657");
      bg.addColorStop(1, "#181e27");
      g.fillStyle = bg;
      g.strokeStyle = "#ffb84d";
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(-38, -6);
      g.lineTo(-34, 8);
      g.lineTo(-14, 14);
      g.lineTo(-9, 26);
      g.lineTo(9, 26);
      g.lineTo(14, 14);
      g.lineTo(34, 8);
      g.lineTo(38, -6);
      g.lineTo(18, -14);
      g.lineTo(14, -26);
      g.lineTo(-14, -26);
      g.lineTo(-18, -14);
      g.closePath();
      g.fill();
      g.stroke();

      [-20, 20].forEach((tx) => {
        g.fillStyle = "#161d26";
        g.strokeStyle = "#9ab2c9";
        g.lineWidth = 1.2;
        g.beginPath();
        g.roundRect(tx - 6, -16, 12, 22, 3);
        g.fill();
        g.stroke();
      });

      g.fillStyle = "#ff3b5c";
      g.beginPath();
      g.ellipse(0, 10, 6.5, 8.5, 0, 0, TAU);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.65)";
      g.beginPath();
      g.ellipse(-2, 7, 2, 3.5, 0, 0, TAU);
      g.fill();

      drawRivets(g, [
        [-30, 0], [-24, 6], [30, 0], [24, 6],
        [-10, -18], [10, -18], [-8, 18], [8, 18]
      ]);
    });

    // 5. Düşman: Metalik Türbin Spinner (52x52)
    cache.enemySpinner = makeOffscreen(52, 52, (g) => {
      g.translate(26, 26);
      const rg = g.createRadialGradient(-4, -4, 2, 0, 0, 21);
      rg.addColorStop(0, "#92b0cc");
      rg.addColorStop(0.6, "#34485e");
      rg.addColorStop(1, "#111a24");
      g.fillStyle = rg;
      g.strokeStyle = "#00f0ff";
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(0, 0, 19, 0, TAU);
      g.fill();
      g.stroke();

      g.strokeStyle = "#d5edff";
      g.lineWidth = 2.2;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        g.beginPath();
        g.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
        g.lineTo(Math.cos(a) * 18, Math.sin(a) * 18);
        g.stroke();
      }
      g.fillStyle = "#ff9b26";
      g.beginPath();
      g.arc(0, 0, 5.5, 0, TAU);
      g.fill();
      drawRivets(g, [[12, 12], [-12, 12], [-12, -12], [12, -12]]);
    });

    // 6. BOSS 1 — DJ MONKEY (BASS APE 808) Portre & Çift Pikap (240x170)
    cache.boss1 = makeOffscreen(240, 170, (g) => {
      g.translate(120, 85);

      // DJ Kulaklık Kafa Bandı (metalik + neon cyan şerit)
      const bandGrad = g.createLinearGradient(-74, -72, 74, -12);
      bandGrad.addColorStop(0, "#1d2d40");
      bandGrad.addColorStop(0.5, "#9ec2e6");
      bandGrad.addColorStop(1, "#182433");
      g.strokeStyle = bandGrad;
      g.lineWidth = 12;
      g.lineCap = "round";
      g.beginPath();
      g.arc(0, -10, 66, Math.PI * 1.05, Math.PI * 1.95);
      g.stroke();
      g.strokeStyle = "#00f0ff";
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(0, -10, 66, Math.PI * 1.08, Math.PI * 1.92);
      g.stroke();

      // Dev DJ Kulaklık Kapları (sol & sağ + VU metre yuvası)
      [-70, 70].forEach((ox) => {
        const s = ox < 0 ? -1 : 1;
        // İç yastık
        g.fillStyle = "#141820";
        g.strokeStyle = "#3a495c";
        g.lineWidth = 1.4;
        g.beginPath();
        g.roundRect(ox - s * 14 - 8, -32, 16, 48, 7);
        g.fill();
        g.stroke();
        // Dış metal kap
        const cg = g.createLinearGradient(ox - 17, -34, ox + 17, 20);
        cg.addColorStop(0, "#758da6");
        cg.addColorStop(0.45, "#2b3b4e");
        cg.addColorStop(1, "#101824");
        g.fillStyle = cg;
        g.strokeStyle = "#ff9b26";
        g.lineWidth = 2.2;
        g.beginPath();
        g.roundRect(ox - 16, -34, 32, 52, 10);
        g.fill();
        g.stroke();
        // VU Metre koyu cam yuvası
        g.fillStyle = "#060b12";
        g.strokeStyle = "rgba(0, 240, 255, 0.55)";
        g.lineWidth = 1.1;
        g.beginPath();
        g.roundRect(ox - 10, -24, 20, 32, 4);
        g.fill();
        g.stroke();
      });

      // Koyu Kahverengi Tüylü Goril Kafası + Tüy Tutamları
      const furG = g.createRadialGradient(-8, -22, 8, 0, -6, 62);
      furG.addColorStop(0, "#6b4228");
      furG.addColorStop(0.5, "#3f2414");
      furG.addColorStop(0.85, "#26140a");
      furG.addColorStop(1, "#160a05");
      g.fillStyle = furG;
      g.strokeStyle = "#8a5636";
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(-48, -14);
      g.quadraticCurveTo(-56, -36, -38, -48);
      g.lineTo(-28, -58);
      g.lineTo(-14, -52);
      g.lineTo(0, -64); // tepe tüy tutamı
      g.lineTo(14, -52);
      g.lineTo(28, -58);
      g.lineTo(38, -48);
      g.quadraticCurveTo(56, -36, 48, -14);
      g.quadraticCurveTo(58, 4, 46, 20);
      g.quadraticCurveTo(32, 34, 0, 36);
      g.quadraticCurveTo(-32, 34, -46, 20);
      g.quadraticCurveTo(-58, 4, -48, -14);
      g.closePath();
      g.fill();
      g.stroke();

      // Yanak tüy çizgileri
      g.strokeStyle = "rgba(155, 98, 62, 0.45)";
      g.lineWidth = 1.5;
      [-44, 44].forEach((fx) => {
        const s = fx < 0 ? -1 : 1;
        g.beginPath();
        g.moveTo(fx, -6); g.lineTo(fx + s * 8, 0);
        g.moveTo(fx - s * 2, 4); g.lineTo(fx + s * 7, 10);
        g.stroke();
      });

      // Açık Tenli Goril Yüz Maskesi (üst göz bölgesi + alt ağız/çene)
      const skinG = g.createRadialGradient(0, 2, 4, 0, 4, 40);
      skinG.addColorStop(0, "#e6b892");
      skinG.addColorStop(0.55, "#c48b62");
      skinG.addColorStop(1, "#8c5938");
      g.fillStyle = skinG;
      g.beginPath();
      // Göz çevresi maskesi
      g.ellipse(-16, -14, 17, 12, -0.1, 0, TAU);
      g.ellipse(16, -14, 17, 12, 0.1, 0, TAU);
      g.fill();
      // Burun ve çene bölgesi
      g.beginPath();
      g.ellipse(0, 10, 32, 23, 0, 0, TAU);
      g.fill();
      g.strokeStyle = "rgba(74, 38, 18, 0.65)";
      g.lineWidth = 1.4;
      g.stroke();

      // Belirgin Kaslı Goril Kaş Kemeri (Brow Ridge)
      const browG = g.createLinearGradient(0, -34, 0, -18);
      browG.addColorStop(0, "#59341e");
      browG.addColorStop(1, "#29150b");
      g.fillStyle = browG;
      g.beginPath();
      g.moveTo(-38, -22);
      g.quadraticCurveTo(-18, -34, 0, -26);
      g.quadraticCurveTo(18, -34, 38, -22);
      g.quadraticCurveTo(22, -16, 0, -18);
      g.quadraticCurveTo(-22, -16, -38, -22);
      g.closePath();
      g.fill();

      // Göz Çukurları & Parlak İfadeli Gözler
      [-15, 15].forEach((ex) => {
        g.fillStyle = "#1c0f08";
        g.beginPath();
        g.ellipse(ex, -13, 10, 6.5, 0, 0, TAU);
        g.fill();
        g.fillStyle = "#fff5d6";
        g.beginPath();
        g.ellipse(ex, -13, 6.5, 4.2, 0, 0, TAU);
        g.fill();
        g.fillStyle = "#1b1008";
        g.beginPath();
        g.arc(ex, -13, 3.1, 0, TAU);
        g.fill();
        g.fillStyle = "#00f0ff";
        g.beginPath();
        g.arc(ex + 1.2, -14.2, 1.3, 0, TAU);
        g.fill();
      });

      // Geniş Goril Burnu & Çift Burun Deliği
      g.fillStyle = "#9c6744";
      g.beginPath();
      g.ellipse(0, 0, 15, 8.5, 0, 0, TAU);
      g.fill();
      g.fillStyle = "#2b160c";
      g.beginPath();
      g.ellipse(-6, 1, 3.8, 2.5, 0.25, 0, TAU);
      g.ellipse(6, 1, 3.8, 2.5, -0.25, 0, TAU);
      g.fill();
      g.strokeStyle = "#5c331c";
      g.lineWidth = 1.3;
      g.beginPath();
      g.arc(0, 0, 14, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();

      // Kararlı Sırıtış Ağzı & Diş Vurgusu
      g.fillStyle = "#2b120b";
      g.beginPath();
      g.moveTo(-20, 14);
      g.quadraticCurveTo(0, 28, 20, 14);
      g.quadraticCurveTo(0, 19, -20, 14);
      g.closePath();
      g.fill();
      g.fillStyle = "#f7eed8";
      g.beginPath();
      g.moveTo(-14, 16);
      g.quadraticCurveTo(0, 21, 14, 16);
      g.lineTo(12, 20);
      g.quadraticCurveTo(0, 23, -12, 20);
      g.closePath();
      g.fill();

      // Ön DJ Çift Pikap Konsolu
      const deckGrad = g.createLinearGradient(-96, 32, 96, 68);
      deckGrad.addColorStop(0, "#1a2636");
      deckGrad.addColorStop(0.5, "#465e78");
      deckGrad.addColorStop(1, "#121c29");
      g.fillStyle = deckGrad;
      g.strokeStyle = "#ffbf2e";
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(-94, 32, 188, 34, 8);
      g.fill();
      g.stroke();

      // Ortada Mikser Crossfader & EQ Düğmeleri
      g.fillStyle = "#0b121c";
      g.fillRect(-20, 36, 40, 26);
      g.strokeStyle = "#00f0ff";
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(-14, 56); g.lineTo(14, 56);
      g.stroke();
      g.fillStyle = "#ffbf2e";
      g.fillRect(-3, 52, 6, 8);
      [-10, 0, 10].forEach((kx) => {
        g.fillStyle = "#ff9b26";
        g.beginPath();
        g.arc(kx, 43, 2.8, 0, TAU);
        g.fill();
      });
      drawRivets(g, [[-86, 39], [-86, 59], [86, 39], [86, 59]]);
    });

    // 7. BOSS 2 — DJ ROBOT (CYBER-DECK MK2) Krom Yüz & Cam Kubbeli Dijital Beyin (250x165)
    cache.boss2 = makeOffscreen(250, 165, (g) => {
      g.translate(125, 82);

      // Açılır-Kapanır Omuz Füze Podları (sol & sağ)
      [-92, 92].forEach((ox) => {
        const pg = g.createLinearGradient(ox - 20, -36, ox + 20, 24);
        pg.addColorStop(0, "#9db4cc");
        pg.addColorStop(0.45, "#3a4c63");
        pg.addColorStop(1, "#141c29");
        g.fillStyle = pg;
        g.strokeStyle = "#00f0ff";
        g.lineWidth = 2;
        g.beginPath();
        g.roundRect(ox - 20, -32, 40, 56, 7);
        g.fill();
        g.stroke();
        // Menteşe kapağı çizgisi
        g.strokeStyle = "#c066ff";
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(ox - 16, -8); g.lineTo(ox + 16, -8);
        g.stroke();
        // 2'li füze yuvası
        [-8, 8].forEach((rx) => {
          g.fillStyle = "#090e17";
          g.strokeStyle = "#ff3b5c";
          g.lineWidth = 1.3;
          g.beginPath();
          g.arc(ox + rx, 8, 5.5, 0, TAU);
          g.fill();
          g.stroke();
          g.fillStyle = "#ff3b5c";
          g.beginPath();
          g.arc(ox + rx, 8, 2.2, 0, TAU);
          g.fill();
        });
        drawRivets(g, [[ox - 13, -24], [ox + 13, -24], [ox - 13, -14], [ox + 13, -14]]);
      });

      // Göğüs / Omuz Zırh Gövdesi (8-bant spektrum yuvası)
      const chestG = g.createLinearGradient(-74, 14, 74, 62);
      chestG.addColorStop(0, "#243045");
      chestG.addColorStop(0.5, "#6b82a3");
      chestG.addColorStop(1, "#182130");
      g.fillStyle = chestG;
      g.strokeStyle = "#c066ff";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-74, 10);
      g.lineTo(74, 10);
      g.lineTo(64, 58);
      g.lineTo(-64, 58);
      g.closePath();
      g.fill();
      g.stroke();

      // Göğüs 8-bant spektrum ekran yuvası
      g.fillStyle = "#070b14";
      g.strokeStyle = "#00f0ff";
      g.lineWidth = 1.4;
      g.beginPath();
      g.roundRect(-56, 20, 112, 32, 5);
      g.fill();
      g.stroke();

      // Kafatası Üstü Şeffaf Cam Kubbe + Parlayan Mavi/Mor Dijital Beyin
      const domeBg = g.createRadialGradient(0, -44, 6, 0, -40, 44);
      domeBg.addColorStop(0, "rgba(64, 24, 128, 0.92)");
      domeBg.addColorStop(0.65, "rgba(18, 28, 66, 0.92)");
      domeBg.addColorStop(1, "rgba(8, 16, 36, 0.96)");
      g.fillStyle = domeBg;
      g.beginPath();
      g.arc(0, -34, 42, Math.PI, TAU);
      g.closePath();
      g.fill();

      // Dijital Beyin Kıvrımları (sol & sağ lob)
      g.strokeStyle = "#c066ff";
      g.lineWidth = 2.6;
      g.lineCap = "round";
      [
        [[-26, -38], [-18, -54], [-6, -48], [-14, -38]],
        [[-20, -48], [-8, -62], [-3, -52], [-8, -42]],
        [[26, -38], [18, -54], [6, -48], [14, -38]],
        [[20, -48], [8, -62], [3, -52], [8, -42]]
      ].forEach((pts) => {
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        g.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
        g.stroke();
      });
      // Sinir devre hatları & parlak düğümler
      g.strokeStyle = "#00f0ff";
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(-24, -40); g.lineTo(-10, -44); g.lineTo(-4, -56);
      g.moveTo(24, -40); g.lineTo(10, -44); g.lineTo(4, -56);
      g.moveTo(-12, -52); g.lineTo(12, -52);
      g.stroke();
      [[-24, -40], [-10, -44], [-4, -56], [24, -40], [10, -44], [4, -56], [0, -48]].forEach(([nx, ny]) => {
        g.fillStyle = "#e0ffff";
        g.beginPath();
        g.arc(nx, ny, 2.2, 0, TAU);
        g.fill();
      });

      // Cam Kubbe Dış Çerçeve & Parlak Cam Yansıması
      g.strokeStyle = "#8ceeff";
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(0, -34, 42, Math.PI, TAU);
      g.stroke();
      g.strokeStyle = "rgba(255, 255, 255, 0.55)";
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(0, -34, 35, Math.PI * 1.15, Math.PI * 1.42);
      g.stroke();

      // İnsansı Gümüş/Krom Robot Yüzü (elmacık kemikleri & köşeli çene)
      const faceG = g.createLinearGradient(-44, -34, 44, 24);
      faceG.addColorStop(0, "#4b5c70");
      faceG.addColorStop(0.28, "#dbe9f7");
      faceG.addColorStop(0.5, "#f5fbff");
      faceG.addColorStop(0.72, "#a4b8cc");
      faceG.addColorStop(1, "#394859");
      g.fillStyle = faceG;
      g.strokeStyle = "#c0e4ff";
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(-42, -34);
      g.lineTo(42, -34);
      g.lineTo(46, -10);
      g.lineTo(36, 8);   // sağ elmacık kemiği
      g.lineTo(22, 22);  // sağ çene
      g.lineTo(-22, 22); // sol çene
      g.lineTo(-36, 8);  // sol elmacık kemiği
      g.lineTo(-46, -10);
      g.closePath();
      g.fill();
      g.stroke();

      // Elmacık kemiği faset gölgeleri & burun köprüsü
      g.fillStyle = "rgba(25, 38, 56, 0.28)";
      g.beginPath();
      g.moveTo(-42, -8); g.lineTo(-24, -4); g.lineTo(-28, 12); g.lineTo(-36, 8);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(42, -8); g.lineTo(24, -4); g.lineTo(28, 12); g.lineTo(36, 8);
      g.closePath();
      g.fill();

      // Burun köprüsü
      g.strokeStyle = "#52657a";
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(0, -24); g.lineTo(-5, 0); g.lineTo(0, 3); g.lineTo(5, 0); g.closePath();
      g.stroke();

      // Çene / Ağız Mekanik Izgarası
      g.fillStyle = "#182330";
      g.beginPath();
      g.roundRect(-18, 8, 36, 8, 3);
      g.fill();
      g.strokeStyle = "#00f0ff";
      g.lineWidth = 1.1;
      for (let mx = -12; mx <= 12; mx += 6) {
        g.beginPath();
        g.moveTo(mx, 9); g.lineTo(mx, 15);
        g.stroke();
      }

      // Lazer Tarayıcı Göz Yuvası
      g.fillStyle = "#070b14";
      g.strokeStyle = "#00f0ff";
      g.lineWidth = 1.4;
      g.beginPath();
      g.roundRect(-36, -25, 72, 13, 4);
      g.fill();
      g.stroke();
      drawRivets(g, [[-38, -28], [38, -28], [-28, 14], [28, 14]]);
    });

    // 8. BOSS 3 — DJ ALIEN (FEEDBACK PHANTOM) Portre & Line-Array Kule (180x150 & 72x104)
    cache.boss3 = makeOffscreen(180, 150, (g) => {
      g.translate(90, 75);

      // Biyomekanik Kablolar (şakaklar & boyun)
      g.lineCap = "round";
      [-1, 1].forEach((s) => {
        g.strokeStyle = "#18332c";
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(s * 34, -22);
        g.bezierCurveTo(s * 66, -34, s * 76, 6, s * 54, 42);
        g.stroke();
        g.strokeStyle = "#2cff9a";
        g.lineWidth = 2;
        g.setLineDash([4, 4]);
        g.beginPath();
        g.moveTo(s * 34, -22);
        g.bezierCurveTo(s * 66, -34, s * 76, 6, s * 54, 42);
        g.stroke();
        g.setLineDash([]);
      });

      // Uzun Kafataslı, Çıkık Elmacık Kemikli Gri/Turkuaz Uzaylı Yüzü
      const ag = g.createRadialGradient(-8, -26, 8, 0, -4, 66);
      ag.addColorStop(0, "#a6c9c2");
      ag.addColorStop(0.42, "#55827b");
      ag.addColorStop(0.78, "#254542");
      ag.addColorStop(1, "#0d1f20");
      g.fillStyle = ag;
      g.strokeStyle = "#2cff9a";
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(0, -64); // uzun kafatası tepesi
      g.bezierCurveTo(42, -62, 54, -24, 44, 4);   // sağ şakak & çıkık elmacık
      g.bezierCurveTo(38, 22, 22, 46, 0, 56);     // ince sivri çene
      g.bezierCurveTo(-22, 46, -38, 22, -44, 4);  // sol elmacık
      g.bezierCurveTo(-54, -24, -42, -62, 0, -64);
      g.closePath();
      g.fill();
      g.stroke();

      // Alın & Elmacık Kemiği Biyomekanik Hatları
      g.strokeStyle = "rgba(44, 255, 154, 0.36)";
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(0, -56); g.lineTo(0, -28);
      g.moveTo(-26, -42); g.quadraticCurveTo(-18, -24, -36, 4);
      g.moveTo(26, -42); g.quadraticCurveTo(18, -24, 36, 4);
      g.stroke();

      // Büyük Parlak Sarı-Yeşil Badem Gözler
      [-20, 20].forEach((ex) => {
        const s = ex < 0 ? 1 : -1;
        g.save();
        g.translate(ex, -4);
        g.rotate(s * 0.36);
        const eg = g.createRadialGradient(-2, -2, 2, 0, 0, 19);
        eg.addColorStop(0, "#ffffa8");
        eg.addColorStop(0.45, "#b8ff2e");
        eg.addColorStop(0.85, "#195e3a");
        eg.addColorStop(1, "#061c12");
        g.fillStyle = eg;
        g.strokeStyle = "#081c16";
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(-18, 0);
        g.quadraticCurveTo(0, -14, 18, 0);
        g.quadraticCurveTo(0, 12, -18, 0);
        g.closePath();
        g.fill();
        g.stroke();
        // Parlak cam yansıması
        g.fillStyle = "rgba(255, 255, 255, 0.78)";
        g.beginPath();
        g.ellipse(-5, -4, 4.5, 2.2, -0.2, 0, TAU);
        g.fill();
        g.restore();
      });

      // İnce Burun Yarıkları & Ağız Çizgisi
      g.fillStyle = "#0b241f";
      g.beginPath();
      g.ellipse(-4, 20, 1.8, 3.6, 0.2, 0, TAU);
      g.ellipse(4, 20, 1.8, 3.6, -0.2, 0, TAU);
      g.fill();
      g.strokeStyle = "#0b241f";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-11, 35);
      g.quadraticCurveTo(0, 39, 11, 35);
      g.stroke();

      // Şakak Biyomekanik Soketleri
      drawRivets(g, [[-34, -22], [34, -22], [-30, 12], [30, 12]], "#ffe047");
    });

    cache.boss3Tower = makeOffscreen(72, 104, (g) => {
      g.translate(36, 52);
      // 4 Katlı Dev Line-Array Hoparlör Kulesi
      const tg = g.createLinearGradient(-26, -42, 26, 42);
      tg.addColorStop(0, "#4e6473");
      tg.addColorStop(0.5, "#1b2833");
      tg.addColorStop(1, "#0c131a");
      g.fillStyle = tg;
      g.strokeStyle = "#ffe047";
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(-26, -42, 52, 84, 6);
      g.fill();
      g.stroke();

      // 4 Line-Array Kabin Modülü
      for (let k = 0; k < 4; k++) {
        const my = -36 + k * 20;
        g.fillStyle = "#0d151d";
        g.strokeStyle = "rgba(44, 255, 154, 0.55)";
        g.lineWidth = 1.1;
        g.fillRect(-22, my, 44, 17);
        g.strokeRect(-22, my, 44, 17);
        // Sol/Sağ Woofer Konisi + Orta Horn Tweeter
        [-12, 12].forEach((wx) => {
          g.fillStyle = "#263847";
          g.strokeStyle = "#2cff9a";
          g.lineWidth = 1.2;
          g.beginPath();
          g.arc(wx, my + 8.5, 6.2, 0, TAU);
          g.fill();
          g.stroke();
          g.fillStyle = "#ffe047";
          g.beginPath();
          g.arc(wx, my + 8.5, 2, 0, TAU);
          g.fill();
        });
        g.fillStyle = "#1a2b38";
        g.fillRect(-3.5, my + 3, 7, 11);
      }
      drawRivets(g, [[-21, -38], [21, -38], [-21, 38], [21, 38]], "#2cff9a");
    });

    // 9. BOSS 4 — RED CLIP TITAN (DJ OVERLOAD) Dev Uçan Dijital Ses Mikseri (280x155)
    cache.boss4 = makeOffscreen(280, 155, (g) => {
      g.translate(140, 78);

      // Yan Taret Kanatları
      [-118, 118].forEach((tx) => {
        g.fillStyle = "#242c38";
        g.strokeStyle = "#ffaa2b";
        g.lineWidth = 1.8;
        g.beginPath();
        g.arc(tx, 14, 14, 0, TAU);
        g.fill();
        g.stroke();
        g.fillStyle = "#ff3b5c";
        g.fillRect(tx - 3.5, 16, 7, 16);
      });

      // Ana Dijital Mikser Konsol Şasisi
      const chG = g.createLinearGradient(0, -64, 0, 62);
      chG.addColorStop(0, "#3d4654");
      chG.addColorStop(0.28, "#252c38");
      chG.addColorStop(0.75, "#191e28");
      chG.addColorStop(1, "#0f131a");
      g.fillStyle = chG;
      g.strokeStyle = "#ff3b5c";
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(-108, -62);
      g.lineTo(108, -62);
      g.lineTo(124, 46);
      g.lineTo(104, 60);
      g.lineTo(-104, 60);
      g.lineTo(-124, 46);
      g.closePath();
      g.fill();
      g.stroke();

      // Yan Koyu Kırmızı / Alüminyum Konsol Yanakları
      [-1, 1].forEach((s) => {
        g.fillStyle = "#591c28";
        g.strokeStyle = "#ff788e";
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(s * 102, -60);
        g.lineTo(s * 109, -60);
        g.lineTo(s * 124, 46);
        g.lineTo(s * 112, 46);
        g.closePath();
        g.fill();
        g.stroke();
      });

      // Üst Meter Bridge & Ekran Çerçevesi
      g.fillStyle = "#080c14";
      g.strokeStyle = "#4d5d73";
      g.lineWidth = 1.4;
      g.beginPath();
      g.roundRect(-96, -54, 192, 28, 4);
      g.fill();
      g.stroke();

      // 8 Kanal Fader Rayları (dB çizgileri + kanal slotları)
      for (let i = 0; i < 8; i++) {
        const fx = -84 + i * 24;
        // Kanal şerit zemini
        g.fillStyle = "rgba(255, 255, 255, 0.04)";
        g.fillRect(fx - 9, -20, 18, 40);
        // Fader oluğu
        g.fillStyle = "#05080e";
        g.fillRect(fx - 1.8, -16, 3.6, 32);
        // 0 dB çizgisi
        g.strokeStyle = "rgba(255, 191, 46, 0.55)";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(fx - 6, -4); g.lineTo(fx + 6, -4);
        g.stroke();
      }

      // Alt Reaktör Bölgesi Ayırıcı Şerit
      g.strokeStyle = "rgba(255, 59, 92, 0.5)";
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(-104, 24); g.lineTo(104, 24);
      g.stroke();
      drawRivets(g, [[-98, -56], [98, -56], [-108, 48], [108, 48]], "#ffbf2e");
    });

    // 10. BOSS 5 — PUNK CENTURION (IMPERATOR GAIN) Roma Miğferli İnsan Yüzü & MIX Scutum (240x165 & 64x76)
    cache.boss5 = makeOffscreen(240, 165, (g) => {
      g.translate(120, 86);

      // Altın/Bronz Omuz Zırhı (Lorica Segmentata)
      const shG = g.createLinearGradient(-96, 12, 96, 56);
      shG.addColorStop(0, "#4d3112");
      shG.addColorStop(0.28, "#d49c37");
      shG.addColorStop(0.5, "#ffe48f");
      shG.addColorStop(0.72, "#bd8224");
      shG.addColorStop(1, "#3b230a");
      g.fillStyle = shG;
      g.strokeStyle = "#ffe8a3";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-54, 10);
      g.lineTo(-96, 22);
      g.lineTo(-82, 54);
      g.lineTo(0, 62);
      g.lineTo(82, 54);
      g.lineTo(96, 22);
      g.lineTo(54, 10);
      g.closePath();
      g.fill();
      g.stroke();

      // Omuz zırh dilimleri
      g.strokeStyle = "rgba(56, 30, 6, 0.6)";
      g.lineWidth = 1.6;
      [-76, -64, 64, 76].forEach((sx) => {
        g.beginPath();
        g.moveTo(sx, 20); g.lineTo(sx * 0.88, 52);
        g.stroke();
      });

      // Miğferin İçindeki Kararlı İnsan Yüzü
      const faceG = g.createRadialGradient(0, 2, 4, 0, 6, 36);
      faceG.addColorStop(0, "#f5cba7");
      faceG.addColorStop(0.65, "#d99d73");
      faceG.addColorStop(1, "#9c6240");
      g.fillStyle = faceG;
      g.beginPath();
      g.roundRect(-28, -20, 56, 54, 16);
      g.fill();

      // Çatık Kararlı Kaşlar
      g.strokeStyle = "#2b160c";
      g.lineWidth = 3.2;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(-22, -10); g.lineTo(-6, -5);
      g.moveTo(22, -10); g.lineTo(6, -5);
      g.stroke();

      // Keskin Gözler
      [-14, 14].forEach((ex) => {
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.ellipse(ex, -1, 6.2, 3.6, 0, 0, TAU);
        g.fill();
        g.fillStyle = "#1c130d";
        g.beginPath();
        g.arc(ex, -1, 2.5, 0, TAU);
        g.fill();
      });

      // Gölgeli Burun & Kararlı Ağız
      g.strokeStyle = "#8c5334";
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(0, -6); g.lineTo(-3, 10); g.lineTo(3, 10);
      g.stroke();
      g.strokeStyle = "#522518";
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(-10, 20);
      g.quadraticCurveTo(0, 18, 10, 20);
      g.stroke();

      // Altın/Bronz Roma Centurion Miğferi (Kubbe + Alın Siperliği + Yanak/Çene Zırhı)
      const helmG = g.createLinearGradient(-44, -56, 44, -10);
      helmG.addColorStop(0, "#6e4716");
      helmG.addColorStop(0.35, "#f5cc66");
      helmG.addColorStop(0.65, "#c98e2b");
      helmG.addColorStop(1, "#4d2f0c");
      g.fillStyle = helmG;
      g.strokeStyle = "#ffeb9e";
      g.lineWidth = 2;
      // Miğfer kubbesi
      g.beginPath();
      g.arc(0, -18, 40, Math.PI, TAU);
      g.lineTo(44, -12);
      g.quadraticCurveTo(0, -24, -44, -12);
      g.closePath();
      g.fill();
      g.stroke();

      // Yanak Koruyucuları (Cheek Guards) & Çene Zırhı
      [-1, 1].forEach((s) => {
        g.fillStyle = helmG;
        g.strokeStyle = "#ffdf80";
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(s * 38, -14);
        g.lineTo(s * 42, 14);
        g.lineTo(s * 24, 34);
        g.lineTo(s * 14, 28);
        g.lineTo(s * 26, 12);
        g.lineTo(s * 26, -12);
        g.closePath();
        g.fill();
        g.stroke();
      });
      // Alt çene zırhı tokası
      g.fillStyle = "#b87e22";
      g.strokeStyle = "#ffe494";
      g.lineWidth = 1.5;
      g.beginPath();
      g.roundRect(-14, 26, 28, 10, 4);
      g.fill();
      g.stroke();

      // Alın zırh şeridi & perçinler
      drawRivets(g, [
        [-32, -18], [-16, -22], [0, -24], [16, -22], [32, -18],
        [-32, 12], [32, 12], [-78, 34], [78, 34]
      ], "#fff4bf");
    });

    // Boss 5 Muhafız: Üzerinde "MIX" Kabartmalı Roma Scutum Kalkanı (64x76)
    cache.boss5Drone = makeOffscreen(64, 76, (g) => {
      g.translate(32, 38);
      // Kavisli Roma Scutum Kalkan Gövdesi
      const sg = g.createLinearGradient(-24, -30, 24, 30);
      sg.addColorStop(0, "#a81d38");
      sg.addColorStop(0.45, "#d62848");
      sg.addColorStop(1, "#5c0d1e");
      g.fillStyle = sg;
      g.strokeStyle = "#ffcf4d";
      g.lineWidth = 3;
      g.beginPath();
      g.roundRect(-24, -30, 48, 60, 8);
      g.fill();
      g.stroke();

      // İç altın kenar süsü & Roma yıldırım/kanat çizgileri
      g.strokeStyle = "rgba(255, 224, 130, 0.72)";
      g.lineWidth = 1.4;
      g.strokeRect(-18, -24, 36, 48);
      g.beginPath();
      g.moveTo(-16, -20); g.lineTo(-6, -10);
      g.moveTo(16, -20); g.lineTo(6, -10);
      g.moveTo(-16, 20); g.lineTo(-6, 10);
      g.moveTo(16, 20); g.lineTo(6, 10);
      g.stroke();

      // Merkez Metal Umbo & "MIX" Kabartması
      g.fillStyle = "#3a250b";
      g.strokeStyle = "#ffe596";
      g.lineWidth = 1.8;
      g.beginPath();
      g.roundRect(-20, -11, 40, 22, 6);
      g.fill();
      g.stroke();

      g.fillStyle = "#ffe89e";
      g.font = "500 13px Roboto, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("MIX", 0, 1);

      drawRivets(g, [[-19, -25], [19, -25], [-19, 25], [19, 25]], "#fff0b3");
    });

    return cache;
  }

  NG._mkSprites = {
    createSpriteCache
  };
})();
