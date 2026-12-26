"use client";

import { useEffect, useRef, useState } from "react";

// Efek Natal interaktif, digambar semua di satu <canvas> fixed yang
// pointer-events: none (klik mouse selalu tembus ke UI di bawahnya).
//
// Isinya:
//  - Langit malam: bintang berkelip + bulan lembut bercahaya
//  - String lights: kabel melengkung di atas layar, bohlamnya bergoyang
//    tertiup "angin" dan berkelip warna-warni
//  - Kembang api: meledak otomatis sesekali, dan setiap klik layar meluncurkan
//    roket ke titik klik itu
//  - Salju jatuh yang BENAR-BENAR menumpuk di atas elemen UI (heading, panel,
//    tombol, input, chip, ...). Tiap elemen punya simulasi heightfield salju
//    sendiri: ada sudut longsor (avalanche kalau selisih tinggi tetangga
//    melewati batas), meleleh pelan saat kursor diarahkan/diam di atasnya,
//    dan ambruk berhamburan jadi partikel salju saat diklik.
//  - Panel "❄ Salju" di pojok kanan bawah buat mematikan efeknya.
//
// Kenapa tidak pakai library snowpile dari npm? Paket itu ada, tapi tidak
// terawat dan tidak mendukung tumpukan salju per-elemen yang bisa meleleh/
// diklik. Implementasi canvas + physics sederhana ini justru dibuat supaya
// perilakunya pas dengan kebutuhan di atas.

const SNOWY_SELECTOR = [
  "h1",
  ".eyebrow",
  ".sub",
  ".panel",
  "button:not(.fx-toggle)",
  "textarea",
  "input",
  "select",
  "summary",
  ".token-box",
  ".role-chip",
  ".section-title",
  ".cat-name",
  "label",
].join(",");

const SPARK_COLORS = ["#ffd166", "#ff8fa3", "#7bf1a8", "#6fd3f5", "#fff1cf", "#ff7b54", "#c3a6ff"];
const BULB_COLORS = ["#ff5a5a", "#ffd166", "#6fe3ff", "#7bf1a8", "#ff9de2", "#fff1cf"];

const COL_W = 4; // lebar satu kolom simulasi salju (px)
const MAX_SNOW_H = 15; // tinggi tumpukan maksimum (px)
const MAX_DIFF = 2.0; // selisih tinggi tetangga maksimum sebelum longsor (sudut tumpukan)

function rand(a, b) {
  return a + Math.random() * (b - a);
}
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export default function ChristmasEffects() {
  const canvasRef = useRef(null);
  const [enabled, setEnabled] = useState(true);

  // Baca preferensi sekali saat mount: tersimpan > prefers-reduced-motion > nyala.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("autosetup:snow");
      if (stored !== null) setEnabled(stored === "1");
      else if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setEnabled(false);
    } catch {
      // localStorage tidak tersedia — biarkan default nyala
    }
  }, []);

  function toggle() {
    setEnabled((v) => {
      const next = !v;
      try {
        window.localStorage.setItem("autosetup:snow", next ? "1" : "0");
      } catch {
        // abaikan
      }
      return next;
    });
  }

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
    let stars = [];
    let spans = [];
    let bulbs = [];
    let flakes = [];
    let caps = [];
    let rockets = [];
    let sparks = [];
    let chunks = [];
    const mouse = { x: -9999, y: -9999 };
    let nextAutoFirework = performance.now() + 1400;
    let refreshQueued = false;

    // ---------------- langit: bintang + tali lampu ----------------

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
      const starCount = clamp(Math.floor(W / 7), 70, 190);
      stars = Array.from({ length: starCount }, () => ({
        x: Math.random() * W,
        y: Math.random() * H,
        r: rand(0.4, 1.5),
        ph: rand(0, Math.PI * 2),
        sp: rand(0.4, 1.6),
      }));
      buildLights();
    }

    function drawStars(time) {
      for (const s of stars) {
        const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 0.001 * s.sp + s.ph));
        ctx.globalAlpha = a;
        ctx.fillStyle = "#dceeff";
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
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
      // Kabel
      ctx.strokeStyle = "rgba(150,195,220,0.30)";
      ctx.lineWidth = 1.4;
      for (const span of spans) {
        const midX = (span.x0 + span.x1) / 2;
        const midY = Math.max(span.y0, span.y1) + span.sag;
        ctx.beginPath();
        ctx.moveTo(span.x0, span.y0);
        ctx.quadraticCurveTo(midX, midY, span.x1, span.y1);
        ctx.stroke();
      }

      // Bohlam bergoyang + berkelip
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

      ctx.strokeStyle = "rgba(190,215,232,0.55)";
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

    // ---------------- salju yang menumpuk di elemen UI ----------------

    function edgeFactor(cap, i) {
      const d = Math.min(i, cap.cols - 1 - i);
      return Math.min(1, 0.25 + d * 0.22); // tumpukan menipis di ujung elemen
    }

    function surfaceYAt(cap, x) {
      const t = clamp((x - cap.x) / cap.w, 0, 1);
      const idx = clamp(Math.floor(t * cap.cols), 0, cap.cols - 1);
      return cap.y - cap.h[idx] * edgeFactor(cap, idx);
    }

    function seedHeights(cols) {
      const h = new Float32Array(cols);
      const s = rand(0, 100);
      for (let i = 0; i < cols; i++) {
        h[i] = clamp(
          3.2 + 2.6 * Math.sin(i * 0.45 + s) + 1.8 * Math.sin(i * 0.13 + s * 2) + rand(-0.6, 0.6),
          1.1,
          9
        );
      }
      return h;
    }

    function collectCaps() {
      const previous = new Map(caps.map((c) => [c.el, c]));
      const next = [];
      document.querySelectorAll(SNOWY_SELECTOR).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 24 || r.height < 8) return;
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return;
        const cols = Math.max(6, Math.round(r.width / COL_W));
        const prev = previous.get(el);
        let h;
        if (prev && prev.cols > 0) {
          // Resample tinggi lama berdasarkan posisi relatif (resize/scroll aman)
          h = new Float32Array(cols);
          for (let i = 0; i < cols; i++) {
            const t = cols === 1 ? 0 : i / (cols - 1);
            const src = clamp(Math.round(t * (prev.cols - 1)), 0, prev.cols - 1);
            h[i] = prev.h[src];
          }
        } else {
          h = seedHeights(cols);
        }
        next.push({
          el,
          x: r.left,
          y: r.top,
          w: r.width,
          cols,
          h,
          seed: prev ? prev.seed : rand(0, 100),
          acc: 0,
        });
      });
      caps = next;
    }

    function queueRefresh() {
      if (refreshQueued) return;
      refreshQueued = true;
      requestAnimationFrame(() => {
        refreshQueued = false;
        collectCaps();
      });
    }

    // Longsor: kalau selisih tinggi dua kolom tetangga melewati sudut
    // tumpukan, salju mengalir dari kolom tinggi ke kolom rendah.
    function avalanche(cap) {
      for (let iter = 0; iter < 2; iter++) {
        for (let i = 0; i < cap.cols; i++) {
          if (i > 0 && cap.h[i] - cap.h[i - 1] > MAX_DIFF) {
            const m = ((cap.h[i] - cap.h[i - 1]) - MAX_DIFF) * 0.5;
            cap.h[i] -= m;
            cap.h[i - 1] += m;
          }
          if (i < cap.cols - 1 && cap.h[i] - cap.h[i + 1] > MAX_DIFF) {
            const m = ((cap.h[i] - cap.h[i + 1]) - MAX_DIFF) * 0.5;
            cap.h[i] -= m;
            cap.h[i + 1] += m;
          }
        }
      }
      // Salju di kolom paling ujung yang terlalu curam tumpah ke luar elemen
      if (cap.cols > 1) {
        if (cap.h[0] > cap.h[1] + MAX_DIFF) cap.h[0] -= (cap.h[0] - cap.h[1] - MAX_DIFF) * 0.6;
        const lastIdx = cap.cols - 1;
        if (cap.h[lastIdx] > cap.h[lastIdx - 1] + MAX_DIFF) {
          cap.h[lastIdx] -= (cap.h[lastIdx] - cap.h[lastIdx - 1] - MAX_DIFF) * 0.6;
        }
      }
      for (let i = 0; i < cap.cols; i++) cap.h[i] = clamp(cap.h[i], 0, MAX_SNOW_H);
    }

    function meltCaps(dt) {
      if (mouse.x < -100) return;
      for (const cap of caps) {
        if (mouse.x < cap.x - 30 || mouse.x > cap.x + cap.w + 30) continue;
        let avg = 0;
        for (let i = 0; i < cap.cols; i++) avg += cap.h[i];
        avg = cap.cols ? avg / cap.cols : 0;
        const surfApprox = cap.y - avg * 0.6;
        if (mouse.y < surfApprox - 26 || mouse.y > cap.y + 18) continue;
        for (let i = 0; i < cap.cols; i++) {
          if (cap.h[i] <= 0) continue;
          const cx = cap.x + ((i + 0.5) / cap.cols) * cap.w;
          const d = Math.abs(cx - mouse.x);
          if (d >= 34) continue;
          const surf = cap.y - cap.h[i] * edgeFactor(cap, i);
          const proxY = clamp(1 - Math.abs(mouse.y - surf) / 30, 0, 1);
          const melt = dt * (1 - d / 34) * proxY * 7;
          if (melt <= 0) continue;
          cap.h[i] = Math.max(0, cap.h[i] - melt);
          // Sesekali salju yang meleleh menetes dari permukaan
          if (Math.random() < 0.02 * (1 - d / 34)) {
            chunks.push({
              x: cx,
              y: surf + 1,
              vx: rand(-0.15, 0.15),
              vy: rand(0.2, 0.6),
              life: rand(18, 34),
              max: 34,
              r: rand(0.7, 1.4),
            });
          }
        }
      }
    }

    function ambientAccumulation(dt) {
      // Elemen yang berada di dalam panel (misal tombol) tidak bisa dicapai
      // salju yang jatuh dari langit karena panel di atasnya menahan dulu —
      // jadi semua elemen juga dapat tambahan salju halus secara berkala.
      for (const cap of caps) {
        cap.acc += dt * 1.1;
        while (cap.acc >= 1) {
          cap.acc -= 1;
          const i = Math.floor(Math.random() * cap.cols);
          cap.h[i] = Math.min(MAX_SNOW_H, cap.h[i] + 0.7);
        }
      }
    }

    function drawCap(cap, time) {
      let maxH = 0;
      for (let i = 0; i < cap.cols; i++) if (cap.h[i] > maxH) maxH = cap.h[i];
      if (maxH < 0.4) return;

      const pts = [];
      for (let i = 0; i < cap.cols; i++) {
        pts.push({
          x: cap.x + (cap.cols === 1 ? 0 : (i / (cap.cols - 1)) * cap.w),
          y: cap.y - cap.h[i] * edgeFactor(cap, i),
        });
      }

      ctx.beginPath();
      ctx.moveTo(cap.x - 1, cap.y + 2);
      ctx.lineTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mxp = (pts[i].x + pts[i + 1].x) / 2;
        const myp = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mxp, myp);
      }
      const lastPt = pts[pts.length - 1];
      ctx.lineTo(lastPt.x, lastPt.y);
      ctx.lineTo(cap.x + cap.w + 1, cap.y + 2);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, cap.y - MAX_SNOW_H, 0, cap.y + 3);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.55, "#eef6fd");
      grad.addColorStop(1, "rgba(199,224,243,0.95)");
      ctx.fillStyle = grad;
      ctx.fill();

      // Kilau di permukaan atas + glitter salju sesekali
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mxp = (pts[i].x + pts[i + 1].x) / 2;
        const myp = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mxp, myp);
      }
      ctx.lineTo(lastPt.x, lastPt.y);
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.9)";
      for (let i = 2; i < pts.length - 2; i += 7) {
        if (Math.sin(time * 0.003 + cap.seed + i * 1.7) > 0.93) {
          ctx.beginPath();
          ctx.arc(pts[i].x, pts[i].y - 0.5, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Klik pada tumpukan salju -> ambruk jadi serpihan yang beterbangan.
    function collapseAt(x, y) {
      for (const cap of caps) {
        if (x < cap.x || x > cap.x + cap.w) continue;
        const surf = surfaceYAt(cap, x);
        if (y < surf - 6 || y > cap.y + 10) continue;
        for (let k = 0; k < 26; k++) {
          const cx = cap.x + rand(0, cap.w);
          chunks.push({
            x: cx,
            y: surfaceYAt(cap, cx),
            vx: rand(-1.7, 1.7),
            vy: rand(-2.6, -0.4),
            life: rand(30, 62),
            max: 62,
            r: rand(1, 2.6),
          });
        }
        for (let i = 0; i < cap.cols; i++) cap.h[i] *= 0.12;
        return true;
      }
      return false;
    }

    // ---------------- salju jatuh ----------------

    function newFlake(atTop) {
      return {
        x: rand(0, W),
        y: atTop ? rand(-40, -4) : rand(0, H),
        r: rand(0.8, 2.8),
        vy: rand(0.45, 1.5),
        ph: rand(0, Math.PI * 2),
        amp: rand(0.2, 0.9),
        a: rand(0.35, 0.9),
      };
    }

    function updateFlakes(dt, time) {
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        const prevY = f.y;
        f.x += Math.sin(time * 0.001 + f.ph) * f.amp * dt * 0.4 + dt * 0.12;
        f.y += f.vy * dt * (0.65 + f.r * 0.16);

        // Mendarat di tumpukan elemen paling atas yang dilewatinya
        let landedCap = null;
        let landedSurf = Infinity;
        for (const cap of caps) {
          if (f.x < cap.x || f.x > cap.x + cap.w) continue;
          const surf = surfaceYAt(cap, f.x);
          if (prevY < surf && f.y >= surf && surf < landedSurf) {
            landedCap = cap;
            landedSurf = surf;
          }
        }
        if (landedCap) {
          const idx = clamp(
            Math.floor(((f.x - landedCap.x) / landedCap.w) * landedCap.cols),
            0,
            landedCap.cols - 1
          );
          landedCap.h[idx] = Math.min(MAX_SNOW_H, landedCap.h[idx] + 0.45 + f.r * 0.22);
          flakes[i] = newFlake(true);
          continue;
        }
        if (f.y > H + 6 || f.x < -8 || f.x > W + 8) flakes[i] = newFlake(true);
      }
    }

    function drawFlakes() {
      for (const f of flakes) {
        ctx.globalAlpha = f.a;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // ---------------- kembang api ----------------

    function launchFirework(targetX, targetY) {
      const x =
        typeof targetX === "number"
          ? clamp(targetX + rand(-26, 26), 24, W - 24)
          : rand(W * 0.12, W * 0.88);
      const ty =
        typeof targetY === "number" ? clamp(targetY, 86, H * 0.72) : rand(H * 0.12, H * 0.38);
      rockets.push({ x, y: H + 6, vy: rand(-13.5, -10.5), ty, color: pick(SPARK_COLORS) });
    }

    function explode(rk) {
      const count = Math.floor(rand(70, 115));
      const baseColor = Math.random() < 0.55 ? rk.color : pick(SPARK_COLORS);
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + rand(-0.06, 0.06);
        const speed = rand(0.8, 4.4) * (Math.random() < 0.18 ? 1.45 : 1);
        sparks.push({
          x: rk.x,
          y: rk.y,
          px: rk.x,
          py: rk.y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          life: rand(48, 100),
          max: 100,
          r: rand(1, 2.2),
          color: Math.random() < 0.75 ? baseColor : pick(SPARK_COLORS),
        });
      }
      if (sparks.length > 950) sparks.splice(0, sparks.length - 950);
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
        s.vx -= s.vx * 0.015 * dt;
        s.vy = s.vy * (1 - 0.015 * dt) + 0.045 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        if (s.life <= 0) sparks.splice(i, 1);
      }
    }

    function drawFireworks() {
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      for (const s of sparks) {
        const t = clamp(s.life / s.max, 0, 1);
        ctx.globalAlpha = t;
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

    function updateChunks(dt) {
      for (let i = chunks.length - 1; i >= 0; i--) {
        const c = chunks[i];
        c.vy += 0.16 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.life -= dt;
        if (c.life <= 0 || c.y > H + 6) chunks.splice(i, 1);
      }
    }

    function drawChunks() {
      for (const c of chunks) {
        ctx.globalAlpha = clamp(c.life / c.max, 0, 1) * 0.95;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // ---------------- loop utama ----------------

    function frame(now) {
      const dt = clamp((now - last) / 16.666, 0.1, 3);
      last = now;

      if (now >= nextAutoFirework) {
        launchFirework();
        nextAutoFirework = now + rand(2600, 6400);
      }

      updateFlakes(dt, now);
      for (const cap of caps) avalanche(cap);
      meltCaps(dt);
      ambientAccumulation(dt);
      updateFireworks(dt);
      updateChunks(dt);

      ctx.clearRect(0, 0, W, H);
      drawStars(now);
      drawMoon();
      drawFireworks();
      drawStringLights(now);
      for (const cap of caps) drawCap(cap, now);
      drawFlakes();
      drawChunks();

      raf = requestAnimationFrame(frame);
    }

    function resize() {
      const DPR = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.floor(W * DPR);
      canvas.height = Math.floor(H * DPR);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      buildSky();
      const target = clamp(Math.round(W / 8), 60, 170);
      while (flakes.length < target) flakes.push(newFlake(false));
      if (flakes.length > target) flakes.length = target;
      collectCaps();
    }

    function onMouseMove(e) {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    }
    function onMouseLeave() {
      mouse.x = -9999;
      mouse.y = -9999;
    }
    function onClick(e) {
      if (e.target && typeof e.target.closest === "function" && e.target.closest(".fx-toggle")) {
        return;
      }
      if (collapseAt(e.clientX, e.clientY)) return;
      launchFirework(e.clientX, e.clientY);
    }

    resize();
    raf = requestAnimationFrame(frame);

    const observer = new MutationObserver(queueRefresh);
    observer.observe(document.body, { childList: true, subtree: true });

    window.addEventListener("resize", resize);
    window.addEventListener("scroll", queueRefresh, { passive: true });
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);
    window.addEventListener("click", onClick);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", queueRefresh);
      window.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseleave", onMouseLeave);
      window.removeEventListener("click", onClick);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [enabled]);

  return (
    <>
      <canvas ref={canvasRef} className="christmas-canvas" aria-hidden="true" />
      <button
        type="button"
        className="fx-toggle"
        onClick={toggle}
        aria-pressed={enabled}
        title={enabled ? "Matikan efek salju & kembang api" : "Nyalakan efek salju & kembang api"}
      >
        {enabled ? "❄ Salju on" : "🌙 Salju off"}
      </button>
    </>
  );
}
