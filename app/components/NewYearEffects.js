"use client";

import { useEffect, useRef, useState } from "react";

// Efek Tahun Baru 2027, digambar semua di satu <canvas> fixed yang
// pointer-events: none (klik mouse selalu tembus ke UI di bawahnya).
// Tema Natal sebelumnya (Santa, rusa, manusia salju, kado, pohon Natal,
// salju menumpuk, lonceng) sudah dibuang seluruhnya.
//
// Isinya:
//  - Langit malam tahun baru: bintang berkelip + pita Milky Way + bulan,
//    awan melintas, meteor sesekali, dan angin yang bertiup
//  - Tulisan langit "SELAMAT TAHUN BARU 2027" bercahaya dengan hitung
//    mundur langsung (dihitung ke 1 Jan 2027 waktu lokal browser)
//  - Lampu tali pesta melengkung di atas layar, bohlamnya bergoyang
//    tertiup angin dan berkelip warna-warni
//  - Kembang api 6 jenis (peony, chrysanthemum, willow, crackle, ring, palm)
//    muncul otomatis dari balik skyline kota — masing-masing dengan fisika
//    partikel dan bunyi letutannya sendiri, semua disintesis WebAudio
//    tanpa file suara. Klik layar TIDAK memicu kembang api.
//  - Skyline kota di dasar layar (gedung siluet berlampu jendela, lampu
//    suar merah di atap yang berkedip, bunting/umbul-umbul pesta)
//  - Confetti warna-warni yang turun terus-menerus dan "menyingkir" saat
//    kursor mendekatinya, plus balon pesta yang naik dari bawah layar
//    sambil bergoyang

const SPARK_COLORS = ["#f4b942", "#e4572e", "#f2e9d8", "#a3b18a", "#e8a33d", "#fff3d6", "#d93a2b"];
const BULB_COLORS = ["#e4572e", "#f4b942", "#fff1cf", "#8fb573", "#e8a33d", "#d93a2b"];
const CONFETTI_COLORS = ["#f4b942", "#e4572e", "#ff7a66", "#2ec4b6", "#7c5cff", "#ff5d8f", "#f2e9d8", "#e8a33d"];
const BALLOON_COLORS = ["#e4572e", "#f4b942", "#2ec4b6", "#ff5d8f", "#7c5cff", "#e8a33d"];

function rand(a, b) {
  return a + Math.random() * (b - a);
}
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
// Deterministik: angka pseudo-acak stabil dari seed, supaya elemen langit
// dan gedung tidak bergeser/berkedip tiap frame atau rebuild.
function seeded(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export default function NewYearEffects() {
  const canvasRef = useRef(null);
  const [enabled, setEnabled] = useState(true);

  // Sekali saat mount: hormati prefers-reduced-motion sistem operasi.
  // Tidak ada lagi tombol on/off — efek & suara selalu menyala untuk
  // semua orang (kecuali yang memang meminta gerak dikurangi di OS).
  useEffect(() => {
    try {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setEnabled(false);
    } catch {
      // abaikan — default efek menyala
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    let W = 0;
    let H = 0;
    let DPR = Math.min(2, window.devicePixelRatio || 1);
    let stars = [];
    let milkyStars = [];
    let spans = [];
    let bulbs = [];
    let rockets = [];
    let sparks = [];
    let confetti = [];
    let balloons = [];
    let sparkles = [];
    let skylineCanvas = null;
    let skylineH = 0;
    let beacons = [];
    let buntingSpans = [];
    let yearSprite = null;
    let yearSpriteW = 0;
    let yearSpriteH = 0;
    let countdownSprite = null;
    let countdownW = 0;
    let countdownH = 0;
    let countdownText = "";
    // Kompensasi pergeseran posisi canvas di layar (bila browser
    // menggesernya saat scroll) — lihat blok sinkronisasi di frame().
    let driftX = 0;
    let driftY = 0;
    let lastScrollY = -1;
    let resizeTimer = 0;
    const mouse = { x: -9999, y: -9999 };
    let nextAutoFirework = performance.now() + 1200;
    let nextSparkle = performance.now() + 700;

    const FIREWORK_TYPES = ["peony", "chrysanthemum", "willow", "crackle", "ring", "palm"];
    const NYE_TARGET = new Date(2027, 0, 1, 0, 0, 0);

    const clouds = Array.from({ length: 6 }, () => ({
      x: Math.random() * 1600,
      y: rand(24, 190),
      s: rand(80, 175),
      v: rand(0.08, 0.26),
      a: rand(0.05, 0.11),
    }));
    let meteors = [];
    let nextMeteor = performance.now() + 6000;
    const wind = { value: 0.3, gust: 0 };
    let windStreaks = [];

    // ---------------- langit: bintang + tali lampu pesta ----------------

    function buildLights() {
      spans = [];
      bulbs = [];
      const spacing = clamp(W / 4, 165, 285);
      let x = -30;
      let y = 0;
      let ci = 0;
      while (x < W + 60) {
        const nx = x + spacing * rand(0.85, 1.15);
        const ny = y + rand(-3, 7);
        spans.push({ x0: x, y0: y, x1: nx, y1: ny, sag: rand(30, 52) });
        x = nx;
        y = ny;
      }
      for (const span of spans) {
        const count = Math.max(4, Math.floor(Math.abs(span.x1 - span.x0) / 27));
        const midX = (span.x0 + span.x1) / 2;
        const midY = Math.max(span.y0, span.y1) + span.sag;
        for (let k = 1; k < count; k++) {
          const t = k / count;
          const bx = (1 - t) * (1 - t) * span.x0 + 2 * (1 - t) * t * midX + t * t * span.x1;
          const by = (1 - t) * (1 - t) * span.y0 + 2 * (1 - t) * t * midY + t * t * span.y1;
          bulbs.push({
            x: bx,
            y: by,
            drop: rand(7, 14),
            color: BULB_COLORS[ci++ % BULB_COLORS.length],
            phase: rand(0, Math.PI * 2),
          });
        }
      }
    }

    function buildSky() {
      // Posisi bintang dinormalkan (0..1) & deterministik (seeded): rebuild
      // saat viewport berubah di tengah scroll tidak membuat langit
      // melompat ke posisi acak baru. Jumlah dihitung dari lebar saja
      // (stabil selama scroll vertikal).
      const starCount = clamp(Math.floor(W / 7), 90, 250);
      stars = Array.from({ length: starCount }, (_, i) => ({
        nx: seeded(i * 3.1 + 0.7),
        ny: seeded(i * 5.3 + 2.9),
        r:
          seeded(i * 7.7 + 4) < 0.06
            ? 1.6 + seeded(i * 9.1) * 0.6
            : 0.4 + seeded(i * 9.1) * 1.0,
        ph: seeded(i * 11.3 + 1) * Math.PI * 2,
        sp: 0.4 + seeded(i * 13.7 + 2) * 1.2,
      }));
      milkyStars = [];
      const milkyCount = clamp(Math.floor(W / 6), 90, 260);
      for (let i = 0; i < milkyCount; i++) {
        milkyStars.push({
          tt: seeded(i * 3.9 + 5.5),
          off: (seeded(i * 6.1 + 0.3) + seeded(i * 8.3 + 1.7) - 1) * 30,
          r: 0.5 + seeded(i * 9.7 + 3) * 1.0,
          a: 0.3 + seeded(i * 12.1 + 6) * 0.55,
          ph: seeded(i * 14.3 + 8) * Math.PI * 2,
          sp: 0.4 + seeded(i * 15.9 + 4) * 1.2,
        });
      }
      buildLights();
    }

    function drawStars(time) {
      for (const s of stars) {
        const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 0.001 * s.sp + s.ph));
        ctx.globalAlpha = a;
        ctx.fillStyle = "#f2e9d8";
        ctx.beginPath();
        ctx.arc(s.nx * W, s.ny * H, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function milkyAxis(tt) {
      return {
        x: -40 + tt * (W + 80),
        y: -30 + tt * H * 0.52 + Math.sin(tt * 9 + 1.3) * 16,
      };
    }

    function drawMilkyWay(now) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const puffs = 22;
      for (let i = 0; i < puffs; i++) {
        const tt = i / (puffs - 1);
        const c = milkyAxis(tt);
        const r = 70 + seeded(i * 7.3) * 90;
        const a = 0.028 + 0.02 * (0.5 + 0.5 * Math.sin(now * 0.00018 + i * 1.7));
        const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
        g.addColorStop(0, `rgba(196,212,255,${a})`);
        g.addColorStop(1, "rgba(196,212,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      for (const s of milkyStars) {
        const c = milkyAxis(s.tt);
        const tw = 0.55 + 0.45 * Math.sin(now * 0.001 * s.sp + s.ph);
        ctx.globalAlpha = s.a * tw;
        ctx.fillStyle = "#eef1ff";
        ctx.beginPath();
        ctx.arc(c.x + s.off * 0.35, c.y + s.off, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function drawMoon() {
      const small = W < 640;
      const mx = W - (small ? 62 : 118);
      const my = small ? 86 : 104;
      const r = small ? 20 : 30;

      const glow = ctx.createRadialGradient(mx, my, 0, mx, my, r * 4.2);
      glow.addColorStop(0, "rgba(255,240,200,0.22)");
      glow.addColorStop(0.4, "rgba(255,240,200,0.07)");
      glow.addColorStop(1, "rgba(255,240,200,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, r * 4.2, 0, Math.PI * 2);
      ctx.fill();

      const disc = ctx.createLinearGradient(mx - r, my - r, mx + r, my + r);
      disc.addColorStop(0, "#fffbe9");
      disc.addColorStop(1, "#e3d5b3");
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(175,160,120,0.28)";
      for (const [fx, fy, fr] of [
        [-0.32, -0.14, 0.18],
        [0.26, 0.3, 0.13],
        [0.05, -0.42, 0.1],
        [0.38, -0.28, 0.08],
      ]) {
        ctx.beginPath();
        ctx.arc(mx + fx * r, my + fy * r, fr * r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawStringLights(time) {
      ctx.strokeStyle = "rgba(242,233,216,0.28)";
      ctx.lineWidth = 1.4;
      for (const span of spans) {
        const midX = (span.x0 + span.x1) / 2;
        const midY = Math.max(span.y0, span.y1) + span.sag;
        ctx.beginPath();
        ctx.moveTo(span.x0, span.y0);
        ctx.quadraticCurveTo(midX, midY, span.x1, span.y1);
        ctx.stroke();
      }

      ctx.globalCompositeOperation = "lighter";
      for (const bulb of bulbs) {
        const sway = Math.sin(time * 0.0016 + bulb.phase) * (1.6 + bulb.drop * 0.28);
        const tipX = bulb.x + sway;
        const tipY = bulb.y + bulb.drop;
        const tw = 0.68 + 0.32 * Math.sin(time * 0.003 + bulb.phase * 2.1);

        const glow = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 11);
        glow.addColorStop(0, bulb.color);
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = 0.34 * tw;
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 11, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";

      ctx.strokeStyle = "rgba(242,233,216,0.5)";
      ctx.lineWidth = 1;
      for (const bulb of bulbs) {
        const sway = Math.sin(time * 0.0016 + bulb.phase) * (1.6 + bulb.drop * 0.28);
        const tipX = bulb.x + sway;
        const tipY = bulb.y + bulb.drop;
        ctx.beginPath();
        ctx.moveTo(bulb.x + sway * 0.25, bulb.y);
        ctx.lineTo(tipX, tipY - 2);
        ctx.stroke();

        ctx.fillStyle = bulb.color;
        ctx.beginPath();
        ctx.arc(tipX, tipY + 1.5, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(tipX - 0.8, tipY + 0.7, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ---------------- banner langit: "2027" + hitung mundur ----------------

    function makeSprite(w, h) {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.ceil(w * DPR));
      c.height = Math.max(1, Math.ceil(h * DPR));
      const g = c.getContext("2d");
      if (g) g.scale(DPR, DPR);
      return { c, g };
    }

    function buildYearBanner() {
      const small = W < 640;
      const fontSize = clamp(W * 0.085, 42, 104);
      const labelSize = clamp(fontSize * 0.17, 10, 17);
      const padX = 28;
      const labelText = "SELAMAT TAHUN BARU";
      const { c, g } = makeSprite(10, 10);
      if (!g) return;

      g.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const numW = g.measureText("2027").width * 1.12;
      g.font = `600 ${labelSize}px "IBM Plex Mono", monospace`;
      const labelW = g.measureText(labelText).width * 1.55;
      const w = Math.max(numW, labelW) + padX * 2;
      const h = labelSize * 1.5 + fontSize * 1.22 + 14;

      const sized = makeSprite(w, h);
      const s = sized.g;
      if (!s) return;
      const cx = w / 2;

      s.textAlign = "center";
      s.textBaseline = "middle";
      s.fillStyle = "rgba(244,185,66,0.92)";
      s.font = `600 ${labelSize}px "IBM Plex Mono", monospace`;
      // Letter-spacing manual: gambar per karakter dengan jarak ekstra.
      const spaced = labelText.split("").join("  ");
      s.fillText(spaced, cx, labelSize * 0.85);

      const grad = s.createLinearGradient(0, labelSize * 1.5, 0, labelSize * 1.5 + fontSize * 1.22);
      grad.addColorStop(0, "#fff3d6");
      grad.addColorStop(0.45, "#f4b942");
      grad.addColorStop(1, "#e4572e");
      s.font = `800 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      s.shadowColor = "rgba(244,185,66,0.55)";
      s.shadowBlur = 26;
      s.fillStyle = grad;
      s.fillText("2027", cx, labelSize * 1.5 + fontSize * 0.62);
      s.shadowBlur = 0;

      yearSprite = sized.c;
      yearSpriteW = w;
      yearSpriteH = h;
      countdownText = "";
    }

    function countdownLabel() {
      const diff = NYE_TARGET.getTime() - Date.now();
      if (diff <= 0) return "Selamat Tahun Baru 2027!";
      const totalSec = Math.floor(diff / 1000);
      const d = Math.floor(totalSec / 86400);
      const hh = String(Math.floor((totalSec % 86400) / 3600)).padStart(2, "0");
      const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
      const ss = String(totalSec % 60).padStart(2, "0");
      return d > 0 ? `Hitung mundur: ${d} hari ${hh}:${mm}:${ss} lagi` : `Hitung mundur: ${hh}:${mm}:${ss} lagi`;
    }

    function buildCountdownSprite(text) {
      const fontSize = clamp(W * 0.021, 12, 19);
      const padX = 18;
      const padY = 9;
      const meas = makeSprite(10, 10).g;
      if (!meas) return;
      meas.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
      const w = meas.measureText(text).width + padX * 2;
      const h = fontSize * 1.35 + padY * 2;
      const sized = makeSprite(w, h);
      const s = sized.g;
      if (!s) return;
      const chipPath = () => {
        s.beginPath();
        if (typeof s.roundRect === "function") s.roundRect(1, 1, w - 2, h - 2, 4);
        else s.rect(1, 1, w - 2, h - 2);
      };
      s.fillStyle = "rgba(21,18,14,0.72)";
      chipPath();
      s.fill();
      s.strokeStyle = "rgba(244,185,66,0.5)";
      s.lineWidth = 1;
      chipPath();
      s.stroke();
      s.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
      s.textAlign = "center";
      s.textBaseline = "middle";
      s.fillStyle = "#f4b942";
      s.fillText(text, w / 2, h / 2 + 1);
      countdownSprite = sized.c;
      countdownW = w;
      countdownH = h;
      countdownText = text;
    }

    function drawYearBanner(now) {
      if (!yearSprite) return;
      const text = countdownLabel();
      if (text !== countdownText) buildCountdownSprite(text);
      const cx = W / 2;
      const topY = H < 560 ? 96 : H * 0.155;
      ctx.save();
      ctx.globalAlpha = 0.94 + 0.06 * Math.sin(now * 0.0018);
      ctx.drawImage(yearSprite, cx - yearSpriteW / 2, topY, yearSpriteW, yearSpriteH);
      ctx.restore();
      if (countdownSprite) {
        ctx.drawImage(countdownSprite, cx - countdownW / 2, topY + yearSpriteH + 8, countdownW, countdownH);
      }
    }

    // ---------------- confetti ----------------

    function buildConfetti() {
      const count = clamp(Math.round(W / 13), 36, 105);
      confetti = Array.from({ length: count }, () => ({
        bx: rand(-20, W + 20),
        y: rand(-H, H),
        ox: 0,
        oy: 0,
        w: rand(5, 10),
        h: rand(3, 6),
        vy: rand(0.45, 1.5),
        vx: rand(-0.25, 0.25),
        rot: rand(0, Math.PI * 2),
        vr: rand(-0.05, 0.05),
        shape: Math.floor(rand(0, 3)),
        color: pick(CONFETTI_COLORS),
        phase: rand(0, Math.PI * 2),
      }));
    }

    function updateConfetti(dt, now) {
      const decay = Math.pow(0.965, dt);
      for (const p of confetti) {
        p.bx += (p.vx + wind.value * 0.45 + Math.sin(now * 0.001 + p.phase) * 0.3) * dt;
        p.y += p.vy * dt * (0.75 + wind.value * 0.35);
        p.rot += p.vr * dt;
        // Interaksi hover: keping di dekat kursor tersisih, lalu kembali pelan.
        const x = p.bx + p.ox;
        const dx = x - mouse.x;
        const dy = p.y - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 70 * 70 && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const push = (1 - d / 70) * 1.5 * dt;
          p.ox += (dx / d) * push;
          p.oy += (dy / d) * push * 0.7;
        }
        p.ox *= decay;
        p.oy *= decay;
        if (p.y > H + 24) {
          p.y = rand(-40, -10);
          p.bx = rand(-20, W + 20);
          p.ox = 0;
          p.oy = 0;
        }
        if (p.bx < -30) p.bx = W + 24;
        if (p.bx > W + 30) p.bx = -24;
      }
    }

    function drawConfetti() {
      for (const p of confetti) {
        ctx.save();
        ctx.translate(p.bx + p.ox, p.y + p.oy);
        ctx.rotate(p.rot);
        ctx.globalAlpha = 0.88;
        ctx.fillStyle = p.color;
        if (p.shape === 1) {
          ctx.beginPath();
          ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 2) {
          ctx.fillRect(-p.w / 2, -p.h * 0.22, p.w, p.h * 0.44);
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    // ---------------- balon pesta ----------------

    function buildBalloons() {
      const count = W < 640 ? 5 : clamp(Math.round(W / 150), 7, 11);
      balloons = Array.from({ length: count }, () => ({
        x: rand(20, Math.max(60, W - 20)),
        y: rand(H * 0.25, H + 120),
        ox: 0,
        r: rand(13, 24),
        color: pick(BALLOON_COLORS),
        speed: rand(0.28, 0.6),
        phase: rand(0, Math.PI * 2),
        sway: rand(6, 16),
      }));
    }

    function updateBalloons(dt, now) {
      const decay = Math.pow(0.97, dt);
      for (const b of balloons) {
        b.y -= b.speed * dt * (0.8 + wind.value * 0.15);
        b.ox *= decay;
        const x = b.x + Math.sin(now * 0.0009 + b.phase) * b.sway + b.ox;
        const dx = x - mouse.x;
        const dy = b.y - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 80 * 80 && d2 > 0.01) {
          const d = Math.sqrt(d2);
          b.ox += (dx / d) * (1 - d / 80) * 1.1 * dt;
        }
        if (b.y < -70) {
          b.y = H + rand(40, 110);
          b.x = rand(20, Math.max(60, W - 20));
          b.ox = 0;
        }
      }
    }

    function drawBalloons(now) {
      for (const b of balloons) {
        const swayX = Math.sin(now * 0.0009 + b.phase) * b.sway;
        const tilt = Math.sin(now * 0.0011 + b.phase) * 0.07;
        const x = b.x + swayX + b.ox;
        const y = b.y;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tilt);
        const grad = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.4, b.r * 0.15, 0, 0, b.r * 1.25);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.25, b.color);
        grad.addColorStop(1, b.color);
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, 0, b.r * 0.82, b.r, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = "#fffbe9";
        ctx.beginPath();
        ctx.ellipse(-b.r * 0.3, -b.r * 0.42, b.r * 0.18, b.r * 0.3, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(-3, b.r - 1);
        ctx.lineTo(3, b.r - 1);
        ctx.lineTo(0, b.r + 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = "rgba(242,233,216,0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y + b.r + 4);
        ctx.quadraticCurveTo(
          x + Math.sin(now * 0.0016 + b.phase) * 7,
          y + b.r * 1.9,
          x + Math.sin(now * 0.0013 + b.phase + 1) * 10,
          y + b.r * 2.7
        );
        ctx.stroke();
      }
    }

    // ---------------- kilau bintang sesekali ----------------

    function updateSparkles(dt, now) {
      if (now > nextSparkle && sparkles.length < 5) {
        sparkles.push({
          x: rand(W * 0.06, W * 0.94),
          y: rand(H * 0.08, H * 0.5),
          r: rand(5, 11),
          life: rand(36, 60),
          max: 60,
        });
        sparkles[sparkles.length - 1].max = sparkles[sparkles.length - 1].life;
        nextSparkle = now + rand(500, 1400);
      }
      for (const s of sparkles) s.life -= dt;
      sparkles = sparkles.filter((s) => s.life > 0);
    }

    function drawSparkles() {
      ctx.lineCap = "round";
      for (const s of sparkles) {
        const t = clamp(s.life / s.max, 0, 1);
        const a = Math.sin(t * Math.PI);
        const r = s.r * (0.4 + 0.6 * a);
        ctx.globalAlpha = 0.85 * a;
        ctx.strokeStyle = "#fff3d6";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(s.x - r, s.y);
        ctx.lineTo(s.x + r, s.y);
        ctx.moveTo(s.x, s.y - r);
        ctx.lineTo(s.x, s.y + r);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // ---------------- kembang api ----------------

    function launchFirework(targetX, targetY, forcedType) {
      const type = forcedType || pick(FIREWORK_TYPES);
      const x =
        typeof targetX === "number" ? clamp(targetX + rand(-26, 26), 24, W - 24) : rand(W * 0.12, W * 0.88);
      const ty =
        typeof targetY === "number" ? clamp(targetY, 92, H * 0.72) : rand(H * 0.1, H * 0.42);
      const color = type === "willow" ? "#f4b942" : pick(SPARK_COLORS);
      rockets.push({ x, y: H + 6, vy: rand(-13.5, -10.8), ty, type, color });
      playLaunchWhistle(type);
    }

    function explode(rk) {
      const spawn = (angle, speed, opts = {}) => {
        const life = opts.life ?? rand(50, 95);
        sparks.push({
          x: rk.x,
          y: rk.y,
          px: rk.x,
          py: rk.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life,
          max: life,
          r: opts.r ?? rand(1, 2.1),
          color: opts.color || rk.color,
          grav: opts.grav ?? 0.55,
          drag: opts.drag ?? 0.015,
          trail: opts.trail || 0,
          crackle: !!opts.crackle,
          flicker: !!opts.flicker,
        });
      };
      const fullCircle = (n, fn) => {
        for (let i = 0; i < n; i++) fn(i, (i / n) * Math.PI * 2 + rand(-0.04, 0.04));
      };
      switch (rk.type) {
        case "willow":
          fullCircle(64, (i, a) =>
            spawn(a, rand(0.5, 3.1), {
              life: rand(130, 185),
              grav: 1.55,
              drag: 0.03,
              trail: 0.5,
              color: Math.random() < 0.82 ? "#f4b942" : rk.color,
            })
          );
          break;
        case "crackle":
          fullCircle(56, (i, a) => spawn(a, rand(0.7, 3.9), { life: rand(34, 54), grav: 0.7, crackle: true }));
          break;
        case "ring":
          for (let i = 0; i < 52; i++) {
            spawn((i / 52) * Math.PI * 2, 3.3 + rand(-0.07, 0.07), {
              life: rand(52, 64),
              grav: 0.35,
              color: i % 2 ? rk.color : "#fff3d6",
            });
          }
          break;
        case "palm":
          for (let i = 0; i < 34; i++) {
            spawn(-Math.PI / 2 + rand(-0.95, 0.95), rand(2.2, 5.2), {
              life: rand(90, 130),
              grav: 1.15,
              drag: 0.02,
              trail: 0.3,
            });
          }
          break;
        case "chrysanthemum":
          fullCircle(110, (i, a) => spawn(a, rand(0.8, 4.7), { life: rand(70, 100), trail: 0.45 }));
          break;
        default: // peony
          fullCircle(90, (i, a) => spawn(a, rand(0.8, 4.3), { life: rand(55, 85) }));
      }
      if (sparks.length > 1100) sparks.splice(0, sparks.length - 1100);
      playExplosionSound(rk.type);
    }

    function updateFireworks(dt) {
      for (let i = rockets.length - 1; i >= 0; i--) {
        const rk = rockets[i];
        rk.y += rk.vy * dt;
        rk.vy += 0.13 * dt;
        if (Math.random() < 0.6) {
          sparks.push({
            x: rk.x + rand(-1, 1),
            y: rk.y + rand(0, 5),
            px: rk.x,
            py: rk.y,
            vx: rand(-0.3, 0.3),
            vy: rand(0.4, 1.1),
            life: rand(10, 22),
            max: 22,
            r: rand(0.8, 1.6),
            color: rk.color,
            grav: 0.4,
            drag: 0.03,
            trail: 0,
            crackle: false,
            flicker: false,
          });
        }
        if (rk.y <= rk.ty || rk.vy > -1.2) {
          explode(rk);
          rockets.splice(i, 1);
        }
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.px = s.x;
        s.py = s.y;
        const drag = s.drag ?? 0.015;
        s.vx -= s.vx * drag * dt;
        s.vy = s.vy * (1 - drag * dt) + 0.05 * (s.grav ?? 0.55) * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.trail && Math.random() < s.trail && sparks.length < 1100) {
          sparks.push({
            x: s.x,
            y: s.y,
            px: s.x,
            py: s.y,
            vx: rand(-0.15, 0.15),
            vy: rand(0, 0.25),
            life: rand(12, 26),
            max: 26,
            r: 0.8,
            color: s.color,
            grav: 0.3,
            drag: 0.06,
            trail: 0,
            crackle: false,
            flicker: false,
          });
        }
        s.life -= dt;
        if (s.life <= 0) {
          if (s.crackle) {
            for (let k = 0; k < 2 && sparks.length < 1100; k++) {
              sparks.push({
                x: s.x,
                y: s.y,
                px: s.x,
                py: s.y,
                vx: rand(-0.9, 0.9),
                vy: rand(-0.7, 0.9),
                life: rand(25, 65),
                max: 65,
                r: rand(0.6, 1.3),
                color: Math.random() < 0.6 ? "#f4b942" : "#fff3d6",
                grav: 0.25,
                drag: 0.05,
                trail: 0,
                crackle: false,
                flicker: true,
              });
            }
          }
          sparks.splice(i, 1);
        }
      }
    }

    function drawFireworks(now) {
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      for (const s of sparks) {
        const t = clamp(s.life / s.max, 0, 1);
        ctx.globalAlpha = s.flicker ? t * (0.25 + 0.75 * Math.random()) : t;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.r;
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    // ---------------- audio: semua disintesis WebAudio, tanpa file suara ----------------
    // AudioContext hanya boleh berbunyi setelah ada interaksi pengguna
    // (pointerdown/keydown pertama akan membuka kuncinya). Kembang api yang
    // meledak sebelum itu tetap terlihat, hanya tidak bersuara.

    let audioCtx = null;
    let masterGain = null;
    let noiseBuffer = null;

    function ensureAudio() {
      if (audioCtx) {
        if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        return audioCtx;
      }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.9;
        masterGain.connect(audioCtx.destination);
        const len = audioCtx.sampleRate;
        noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        return audioCtx;
      } catch {
        return null;
      }
    }

    function audioReady() {
      return !!audioCtx && audioCtx.state === "running";
    }

    function tone({ freq, endFreq, dur = 0.3, gain = 0.1, type = "sine", when = 0, pan = 0 }) {
      if (!audioReady()) return;
      const t0 = audioCtx.currentTime + when;
      const osc = audioCtx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      let node = g;
      if (pan !== 0 && audioCtx.createStereoPanner) {
        const panner = audioCtx.createStereoPanner();
        panner.pan.value = clamp(pan, -1, 1);
        g.connect(panner);
        node = panner;
      }
      osc.connect(g);
      node.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }

    function noiseBurst({ dur = 0.5, filterFreq = 800, filterEnd = 120, type = "lowpass", gain = 0.5, when = 0, q = 0.8 }) {
      if (!audioReady() || !noiseBuffer) return;
      const t0 = audioCtx.currentTime + when;
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      const filter = audioCtx.createBiquadFilter();
      filter.type = type;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(filterFreq, t0);
      if (filterEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(30, filterEnd), t0 + dur);
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(masterGain);
      src.start(t0);
      src.stop(t0 + dur + 0.05);
    }

    function playLaunchWhistle(type) {
      if (!audioReady()) return;
      if (type === "ring" || type === "crackle") return;
      tone({ freq: 520, endFreq: 1450, dur: 0.85, gain: 0.025 });
    }

    function playCrackleSound() {
      const n = 30;
      for (let i = 0; i < n; i++) {
        noiseBurst({
          dur: 0.035,
          filterFreq: 3400,
          filterEnd: 2600,
          type: "highpass",
          gain: rand(0.04, 0.15),
          when: rand(0.05, 1.9),
        });
      }
    }

    function playExplosionSound(type) {
      if (!audioReady()) return;
      switch (type) {
        case "willow":
          noiseBurst({ dur: 1.15, filterFreq: 620, filterEnd: 85, gain: 0.3 });
          tone({ freq: 58, endFreq: 30, dur: 0.7, gain: 0.32 });
          break;
        case "crackle":
          noiseBurst({ dur: 0.45, filterFreq: 1600, filterEnd: 300, gain: 0.48 });
          tone({ freq: 95, endFreq: 45, dur: 0.3, gain: 0.32 });
          playCrackleSound();
          break;
        case "ring":
          noiseBurst({ dur: 0.3, filterFreq: 2400, filterEnd: 500, gain: 0.4 });
          tone({ freq: 110, endFreq: 55, dur: 0.22, gain: 0.22 });
          break;
        case "palm":
          noiseBurst({ dur: 0.9, filterFreq: 1000, filterEnd: 140, type: "bandpass", gain: 0.28, q: 1.3 });
          tone({ freq: 65, endFreq: 32, dur: 0.5, gain: 0.38 });
          break;
        case "chrysanthemum":
          noiseBurst({ dur: 0.6, filterFreq: 1200, filterEnd: 160, gain: 0.38 });
          tone({ freq: 82, endFreq: 40, dur: 0.4, gain: 0.38 });
          break;
        default: // peony
          noiseBurst({ dur: 0.7, filterFreq: 900, filterEnd: 110, gain: 0.52 });
          tone({ freq: 72, endFreq: 34, dur: 0.55, gain: 0.55 });
      }
    }

    // ---------------- angin, meteor, awan ----------------

    function updateWind(dt, now) {
      const t = now * 0.00013;
      const base = 0.45 + 0.3 * Math.sin(t) + 0.25 * Math.sin(t * 2.7 + 1.3);
      if (Math.random() < dt * 0.004) wind.gust = 1;
      wind.gust = Math.max(0, wind.gust - dt * 0.006);
      wind.value = clamp(base * 0.45 + wind.gust * 0.85, 0.06, 1.25);

      for (const c of clouds) {
        c.x += (c.v + wind.value * 0.4) * dt;
        if (c.x > W + 240) c.x = -240;
      }
      if (wind.value > 0.62 && Math.random() < dt * 0.5) {
        windStreaks.push({
          x: -40,
          y: rand(30, H * 0.8),
          len: rand(34, 95),
          v: rand(6, 13),
          life: 1,
        });
      }
      for (const s of windStreaks) {
        s.x += s.v * (0.5 + wind.value) * dt;
        s.life -= dt * 0.012;
      }
      windStreaks = windStreaks.filter((s) => s.x < W + 130 && s.life > 0);
    }

    function updateMeteors(dt, now) {
      if (now > nextMeteor && meteors.length < 2) {
        meteors.push({
          x: rand(W * 0.15, W * 0.85),
          y: rand(10, H * 0.25),
          vx: rand(4, 7) * (Math.random() < 0.5 ? -1 : 1),
          vy: rand(2, 3.4),
          life: rand(50, 80),
          max: 80,
        });
        meteors[meteors.length - 1].max = meteors[meteors.length - 1].life;
        nextMeteor = now + rand(6000, 14000);
      }
      for (const m of meteors) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.life -= dt;
      }
      meteors = meteors.filter((m) => m.life > 0 && m.x > -60 && m.x < W + 60 && m.y < H);
    }

    function drawClouds() {
      for (const c of clouds) {
        for (const [ox, oy, os] of [
          [0, 0, 1],
          [-0.55, 0.1, 0.62],
          [0.6, 0.06, 0.72],
          [0.1, -0.16, 0.55],
        ]) {
          const bx = c.x + ox * c.s;
          const by = c.y + oy * c.s;
          const grad = ctx.createRadialGradient(bx, by, 0, bx, by, c.s * os);
          grad.addColorStop(0, `rgba(214,224,238,${c.a})`);
          grad.addColorStop(1, "rgba(214,224,238,0)");
          ctx.fillStyle = grad;
          ctx.save();
          ctx.translate(bx, by);
          ctx.scale(1, 0.38);
          ctx.translate(-bx, -by);
          ctx.beginPath();
          ctx.arc(bx, by, c.s * os, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    function drawMeteors() {
      ctx.lineCap = "round";
      for (const m of meteors) {
        const t = clamp(m.life / m.max, 0, 1);
        const tx = m.x - m.vx * 11;
        const ty = m.y - m.vy * 11;
        const grad = ctx.createLinearGradient(m.x, m.y, tx, ty);
        grad.addColorStop(0, `rgba(255,250,235,${0.9 * t})`);
        grad.addColorStop(1, "rgba(255,250,235,0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
    }

    function drawWindStreaks() {
      ctx.lineCap = "round";
      ctx.lineWidth = 1.1;
      for (const s of windStreaks) {
        ctx.strokeStyle = `rgba(242,233,216,${0.16 * s.life})`;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.quadraticCurveTo(s.x + s.len * 0.5, s.y - 3, s.x + s.len, s.y);
        ctx.stroke();
      }
    }

    // ---------------- skyline kota + bunting (sprite statis, digambar ulang hanya saat resize) ----------------

    function buildSkyline() {
      skylineH = clamp(Math.round(H * 0.15), 72, 132);
      beacons = [];
      buntingSpans = [];
      const sized = makeSprite(W, skylineH);
      const s = sized.g;
      if (!s) return;
      skylineCanvas = sized.c;

      const shades = ["#121826", "#17202f", "#0f1622", "#1b2434", "#131c2a"];
      let x = -24;
      let bi = 0;
      while (x < W + 24) {
        const bw = 44 + seeded(bi * 3.7 + 1) * 54;
        const bh = skylineH * (0.34 + seeded(bi * 5.1 + 2) * 0.62);
        const topY = skylineH - bh;
        s.fillStyle = shades[bi % shades.length];
        s.fillRect(x, topY, bw, bh + 2);

        // Antena + suar di sebagian atap
        if (seeded(bi * 7.9 + 3) < 0.4) {
          const ax = x + bw * (0.3 + seeded(bi * 9.3) * 0.4);
          const ah = 8 + seeded(bi * 4.4 + 6) * 12;
          s.strokeStyle = shades[(bi + 2) % shades.length];
          s.lineWidth = 2;
          s.beginPath();
          s.moveTo(ax, topY);
          s.lineTo(ax, topY - ah);
          s.stroke();
          beacons.push({ x: ax, y: topY - ah, phase: rand(0, Math.PI * 2) });
        }

        // Jendela menyala
        const cols = Math.max(2, Math.floor(bw / 13));
        const rows = Math.max(2, Math.floor(bh / 15));
        for (let cx2 = 0; cx2 < cols; cx2++) {
          for (let ry = 0; ry < rows; ry++) {
            const lit = seeded(bi * 31.7 + cx2 * 3.3 + ry * 7.1);
            if (lit < 0.38) continue;
            const warm = seeded(bi * 13.1 + cx2 + ry * 5) < 0.75;
            s.fillStyle = warm
              ? `rgba(255,${190 + Math.floor(seeded(cx2 * 3 + ry) * 40)},120,${0.45 + lit * 0.5})`
              : `rgba(180,220,255,${0.35 + lit * 0.4})`;
            s.fillRect(x + 6 + cx2 * 13, topY + 9 + ry * 15, 5, 7);
          }
        }
        x += bw + 2 + seeded(bi * 6.3 + 8) * 6;
        bi++;
      }

      // Ujung atas gedung memudar lembut supaya siluet tidak menutupi
      // konten halaman di belakangnya secara keras.
      s.globalCompositeOperation = "destination-out";
      const fade = s.createLinearGradient(0, 0, 0, skylineH * 0.5);
      fade.addColorStop(0, "rgba(0,0,0,1)");
      fade.addColorStop(1, "rgba(0,0,0,0)");
      s.fillStyle = fade;
      s.fillRect(0, 0, W, skylineH * 0.5);
      s.globalCompositeOperation = "source-over";

      // Tanah
      s.fillStyle = "#0a0e15";
      s.fillRect(0, skylineH - 12, W, 12);
      s.fillStyle = "rgba(242,233,216,0.13)";
      s.fillRect(0, skylineH - 12, W, 1.5);

      // Bunting: tali umbul-umbul melintasi bagian depan skyline
      const spanCount = W < 640 ? 2 : 3;
      for (let i2 = 0; i2 < spanCount; i2++) {
        const x0 = (W / spanCount) * i2 + 8;
        const x1 = (W / spanCount) * (i2 + 1) - 8;
        const y0 = skylineH * (0.18 + seeded(i2 * 4.2 + 1) * 0.2);
        const y1 = skylineH * (0.18 + seeded(i2 * 6.8 + 5) * 0.2);
        const flags = [];
        const n = Math.max(7, Math.floor((x1 - x0) / 26));
        for (let f = 0; f <= n; f++) {
          flags.push({ t: f / n, color: CONFETTI_COLORS[f % CONFETTI_COLORS.length] });
        }
        buntingSpans.push({ x0, y0, x1, y1, sag: 16 + seeded(i2 * 9.1) * 12, flags, phase: rand(0, Math.PI * 2) });
      }
    }

    function drawSkyline(now) {
      if (!skylineCanvas) return;
      const baseY = H - skylineH;
      ctx.drawImage(skylineCanvas, 0, baseY, W, skylineH);

      // Suar atap berkedip
      for (const b of beacons) {
        const a = 0.15 + 0.85 * Math.max(0, Math.sin(now * 0.0022 + b.phase));
        ctx.globalAlpha = a;
        ctx.fillStyle = "#ff5040";
        ctx.beginPath();
        ctx.arc(b.x, baseY + b.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Bunting bergoyang tertiup angin
      for (const span of buntingSpans) {
        const sway = Math.sin(now * 0.0016 + span.phase) * (2 + wind.value * 2.5);
        const midX = (span.x0 + span.x1) / 2;
        const midY = Math.max(span.y0, span.y1) + span.sag + sway * 0.4;
        ctx.strokeStyle = "rgba(242,233,216,0.35)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(span.x0, baseY + span.y0);
        ctx.quadraticCurveTo(midX, baseY + midY, span.x1, baseY + span.y1);
        ctx.stroke();
        for (const f of span.flags) {
          const t = f.t;
          const px = (1 - t) * (1 - t) * span.x0 + 2 * (1 - t) * t * midX + t * t * span.x1;
          const py = (1 - t) * (1 - t) * (baseY + span.y0) + 2 * (1 - t) * t * (baseY + midY) + t * t * (baseY + span.y1);
          const fw = 9;
          const fh = 12;
          const flutter = Math.sin(now * 0.004 + span.phase + t * 9) * 1.6;
          ctx.fillStyle = f.color;
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.moveTo(px - fw / 2, py);
          ctx.lineTo(px + fw / 2, py);
          ctx.lineTo(px + flutter * 0.4, py + fh);
          ctx.closePath();
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    // ---------------- loop utama ----------------

    function frame(now) {
      // Jadwalkan frame berikutnya di awal: kalau ada error di tengah frame,
      // loop animasi tidak ikut mati permanen.
      raf = requestAnimationFrame(frame);
      const dt = clamp((now - last) / 16.666, 0.1, 3);
      last = now;

      // Kunci langit ke viewport live: di browser mobile ukuran viewport
      // berubah saat scroll (toolbar tampil/sembunyi) dan event resize
      // bisa terlewat — bila berubah, samakan ukuran canvas sekarang juga.
      // Sekalian ukur posisi canvas di layar: bila browser menggeser
      // canvas fixed mengikuti scroll (rect.top/left != 0, mis. WebView
      // lama), gambar digeser balik lewat driftX/driftY di bawah supaya
      // bulan, Milky Way, lampu, dan banner 2027 tetap diam di posisi layar.
      if (window.scrollY !== lastScrollY) {
        lastScrollY = window.scrollY;
        if (window.innerWidth !== W || window.innerHeight !== H) scheduleResize();
        const rect = canvas.getBoundingClientRect();
        driftX = -rect.left;
        driftY = -rect.top;
      }

      if (now >= nextAutoFirework) {
        launchFirework();
        if (Math.random() < 0.28) launchFirework();
        nextAutoFirework = now + rand(2000, 4600);
      }

      updateFireworks(dt);
      updateWind(dt, now);
      updateMeteors(dt, now);
      updateSparkles(dt, now);
      updateConfetti(dt, now);
      updateBalloons(dt, now);

      ctx.clearRect(0, 0, W, H);
      ctx.save();
      if (driftX || driftY) ctx.translate(driftX, driftY);
      drawStars(now);
      drawMilkyWay(now);
      drawMoon();
      drawClouds();
      drawMeteors();
      drawSparkles();
      drawYearBanner(now);
      drawFireworks(now);
      drawSkyline(now);
      drawBalloons(now);
      drawConfetti();
      drawStringLights(now);
      drawWindStreaks();
      ctx.restore();
    }

    // Resize canvas ditunda sebentar (trailing debounce): perubahan ukuran
    // viewport saat scroll (toolbar mobile tampil/sembunyi) tidak membuat
    // canvas dibersihkan lalu dibangun ulang berulang-ulang di tengah
    // gestur scroll — itulah yang membuat langit tampak melompat/bergeser.
    function scheduleResize() {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = 0;
        resize();
      }, 140);
    }

    function resize() {
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.floor(W * DPR);
      canvas.height = Math.floor(H * DPR);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      buildSky();
      buildSkyline();
      buildYearBanner();
      buildCountdownSprite(countdownLabel());
      buildConfetti();
      buildBalloons();
    }

    function onMouseMove(e) {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    }
    function onMouseLeave() {
      mouse.x = -9999;
      mouse.y = -9999;
    }
    function onScrollCheck() {
      if (window.scrollY !== lastScrollY) {
        lastScrollY = window.scrollY;
        if (window.innerWidth !== W || window.innerHeight !== H) scheduleResize();
      }
    }

    resize();
    raf = requestAnimationFrame(frame);

    // Font display (Plus Jakarta Sans / IBM Plex Mono) mungkin baru selesai
    // dimuat setelah resize pertama — bangun ulang sprite teks saat siap.
    if (document.fonts && typeof document.fonts.ready?.then === "function") {
      document.fonts.ready.then(() => {
        buildYearBanner();
        buildCountdownSprite(countdownLabel());
      }).catch(() => {});
    }

    window.addEventListener("resize", scheduleResize);
    if (window.visualViewport && typeof window.visualViewport.addEventListener === "function") {
      window.visualViewport.addEventListener("resize", scheduleResize);
    }
    window.addEventListener("scroll", onScrollCheck, { passive: true });
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);
    const unlockAudio = () => {
      ensureAudio();
    };
    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("keydown", unlockAudio);

    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", scheduleResize);
      if (window.visualViewport && typeof window.visualViewport.removeEventListener === "function") {
        window.visualViewport.removeEventListener("resize", scheduleResize);
      }
      window.removeEventListener("scroll", onScrollCheck);
      window.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseleave", onMouseLeave);
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [enabled]);

  return <canvas ref={canvasRef} className="newyear-canvas" aria-hidden="true" />;
}
