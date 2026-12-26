"use client";

import { useEffect, useRef, useState } from "react";

// Efek Natal interaktif, digambar semua di satu <canvas> fixed yang
// pointer-events: none (klik mouse selalu tembus ke UI di bawahnya).
//
// Isinya:
//  - Langit malam: bintang berkelip + bulan lembut bercahaya
//  - String lights: kabel melengkung di atas layar, bohlamnya bergoyang
//    tertiup "angin" dan berkelip warna-warni
//  - Santa & rusa beterbangan di atas layar sesekali (dengan bunyi lonceng
//    kerincing bila audio sudah dibuka pengguna), angin sesekali bertiup,
//    awan melintas, dan meteor jatuh sesekali
//  - Manusia salju tumbuh sendiri di atas tumpukan salju panel yang tinggi,
//    pakai fisika pegas, dan hancur kalau saljunya runtuh/meleleh
//  - Pemandangan dasar halaman: bukit salju, hutan pinus, dan dua pohon
//    natal besar berhias di sudut bawah halaman
//  - Kembang api 6 jenis (peony, chrysanthemum, willow, crackle, ring, palm)
//    masing-masing dengan fisika partikel & bunyi letutannya sendiri,
//    semua disintesis WebAudio tanpa file suara
//  - Kembang api: meledak otomatis sesekali, dan setiap klik layar meluncurkan
//    roket ke titik klik itu
//  - Salju jatuh yang menumpuk di permukaan atas (heading, tepi atas panel,
//    dan tombol dengan aturan runtuh-saat-menyentuh). Tiap permukaan punya
//    sendiri: ada sudut longsor (avalanche kalau selisih tinggi tetangga
//    melewati batas), meleleh pelan saat kursor diarahkan/diam di atasnya,
//    dan ambruk berhamburan jadi partikel salju saat diklik.
//  - Tombol "Salju: on/off" di pojok kanan bawah buat mematikan efeknya.
//
// Kenapa tidak pakai library snowpile dari npm? Paket itu ada, tapi tidak
// terawat dan tidak mendukung tumpukan salju per-elemen yang bisa meleleh/
// diklik. Implementasi canvas + physics sederhana ini justru dibuat supaya
// perilakunya pas dengan kebutuhan di atas.

// Permukaan yang boleh menampung salju: heading halaman, tepi atas panel,
// dan tombol. Label/input/select/chip TIDAK diberi tumpukan supaya teks
// tidak pernah tertutup. Khusus tombol ada aturan sentuh: kalau tumpukan
// tumbuh sampai menyentuh teks/elemen di atasnya, salju runtuh ke bawah.
const SNOWY_SELECTOR = ["h1", ".panel", "button:not(.fx-toggle):not(.entity-link):not(.modal-close)"].join(",");

const SPARK_COLORS = ["#f4b942", "#e4572e", "#f2e9d8", "#a3b18a", "#e8a33d", "#fff3d6", "#d93a2b"];
const BULB_COLORS = ["#e4572e", "#f4b942", "#fff1cf", "#8fb573", "#e8a33d", "#d93a2b"];

const COL_W = 4; // lebar satu kolom simulasi salju (px)
const MAX_SNOW_H = 8; // tinggi tumpukan maksimum (px)
const MAX_DIFF = 1.4; // selisih tinggi tetangga maksimum sebelum longsor (sudut tumpukan)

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
  const [sfxOn, setSfxOn] = useState(true);
  const sfxRef = useRef(true);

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

  useEffect(() => {
    try {
      const storedSfx = window.localStorage.getItem("autosetup:sfx");
      if (storedSfx !== null) {
        const on = storedSfx === "1";
        setSfxOn(on);
        sfxRef.current = on;
      }
    } catch {
      // abaikan — default suara menyala (bunyi baru keluar setelah interaksi)
    }
  }, []);

  function toggleSfx() {
    setSfxOn((v) => {
      const next = !v;
      sfxRef.current = next;
      try {
        window.localStorage.setItem("autosetup:sfx", next ? "1" : "0");
      } catch {
        // abaikan
      }
      return next;
    });
  }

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
    let cachedDocHeight = 0;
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
        ctx.fillStyle = "#f2e9d8";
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
          2.1 + 1.5 * Math.sin(i * 0.45 + s) + 1.0 * Math.sin(i * 0.13 + s * 2) + rand(-0.4, 0.4),
          0.7,
          5.2
        );
      }
      return h;
    }

    function collectCaps() {
      cachedDocHeight = document.documentElement.scrollHeight;
      const previous = new Map(caps.map((c) => [c.el, c]));
      const els = [...document.querySelectorAll(SNOWY_SELECTOR)];

      // Penghalang di atas permukaan: teks/elemen lain yang kalau disentuh
      // tumpukan salju dari bawah, salju itu harus runtuh ke bawah.
      const blockers = [
        ...document.querySelectorAll(
          "h1, p, label, .hint, .section-title, .step-title, .foot-note, .eyebrow, .stamp, button, input, select, textarea"
        ),
      ]
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { el, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        })
        .filter((b) => b.right > b.left && b.bottom > b.top);

      const next = [];
      els.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 24 || r.height < 8) return;
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return;

        // Jarak bebas ke elemen/teks terdekat di atasnya yang tumpang tindih horizontal
        let clearance = Infinity;
        for (const b of blockers) {
          if (b.el === el) continue;
          if (b.bottom > r.top + 2 || b.bottom < r.top - 90) continue;
          const overlap = Math.min(b.right, r.right) - Math.max(b.left, r.left);
          if (overlap < Math.min(b.right - b.left, r.width) * 0.25) continue;
          clearance = Math.min(clearance, r.top - b.bottom);
        }
        const isButton = el.tagName === "BUTTON";
        const maxH = clamp(Number.isFinite(clearance) ? clearance - 1.5 : MAX_SNOW_H, 2.5, MAX_SNOW_H);

        const cols = Math.max(6, Math.round(r.width / COL_W));
        const prev = previous.get(el);
        let h;
        if (prev && prev.cols > 0) {
          h = new Float32Array(cols);
          for (let i = 0; i < cols; i++) {
            const t = cols === 1 ? 0 : i / (cols - 1);
            const src = clamp(Math.round(t * (prev.cols - 1)), 0, prev.cols - 1);
            h[i] = prev.h[src];
          }
        } else {
          h = seedHeights(cols);
        }
        for (let i = 0; i < cols; i++) h[i] = clamp(h[i], 0, maxH);

        next.push({
          el,
          x: r.left,
          y: r.top,
          w: r.width,
          cols,
          h,
          seed: prev ? prev.seed : rand(0, 100),
          acc: prev ? prev.acc || 0 : 0,
          snowAge: prev ? prev.snowAge || 0 : 0,
          maxH,
          touchCollapse: isButton,
          kind: el.classList && el.classList.contains("panel") ? "panel" : isButton ? "button" : "heading",
        });
      });
      caps = next;
      if (snowman && !caps.includes(snowman.cap)) snowman = null;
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
      for (let i = 0; i < cap.cols; i++) cap.h[i] = clamp(cap.h[i], 0, cap.maxH || MAX_SNOW_H);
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
      // Tambahan salju halus berkala di semua permukaan atas, supaya tumpukan
      // tetap terisi walau tidak ada flake yang mendarat tepat di situ.
      for (const cap of caps) {
        cap.acc += dt * 0.55;
        while (cap.acc >= 1) {
          cap.acc -= 1;
          const i = Math.floor(Math.random() * cap.cols);
          cap.h[i] = Math.min(cap.maxH || MAX_SNOW_H, cap.h[i] + 0.7);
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
      grad.addColorStop(0.55, "#f6efe0");
      grad.addColorStop(1, "rgba(222,208,180,0.95)");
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

    // Salju runtuh ke bawah: serpihan salju jatuh menyusuri muka elemen.
    function collapseFall(cap, burst = 20) {
      for (let k = 0; k < burst; k++) {
        const cx = cap.x + rand(0, cap.w);
        chunks.push({
          x: cx,
          y: surfaceYAt(cap, cx),
          vx: rand(-0.5, 0.5),
          vy: rand(0.3, 1.2),
          life: rand(35, 70),
          max: 70,
          r: rand(1, 2.4),
        });
      }
      for (let i = 0; i < cap.cols; i++) cap.h[i] *= 0.1;
      cap.snowAge = 0;
      if (snowman && snowman.cap === cap) {
        spawnSnowmanDebris(snowman);
        snowman = null;
      }
    }

    // Aturan sentuh: khusus tombol — kalau tumpukan salju di tombol sudah
    // tumbuh hampir setinggi jarak ke teks/elemen di atasnya (menyentuh),
    // salju itu runtuh ke bawah sebelum benar-benar menutupi.
    function checkTouchCollapses() {
      for (const cap of caps) {
        if (!cap.touchCollapse) continue;
        let saturated = 0;
        for (let i = 0; i < cap.cols; i++) {
          if (cap.h[i] >= cap.maxH - 0.01) saturated++;
        }
        if (cap.cols > 0 && saturated / cap.cols > 0.55) collapseFall(cap, 18);
      }
    }

    // Klik pada tumpukan salju -> ambruk jadi serpihan yang beterbangan.
    function collapseAt(x, y) {
      for (const cap of caps) {
        if (x < cap.x || x > cap.x + cap.w) continue;
        const surf = surfaceYAt(cap, x);
        if (y < surf - 6 || y > cap.y + 10) continue;
        if (cap.kind === "button") {
          collapseFall(cap, 26);
          return true;
        }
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
        cap.snowAge = 0;
        if (snowman && snowman.cap === cap) {
          spawnSnowmanDebris(snowman);
          snowman = null;
        }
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
          landedCap.h[idx] = Math.min(landedCap.maxH || MAX_SNOW_H, landedCap.h[idx] + 0.45 + f.r * 0.22);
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

    // Serpihan salju yang beterbangan: tetesan lelehan saat salju mencair,
    // reruntuhan tumpukan yang ambruk, serpihan klik-runtuh, dan puing
    // manusia salju. Bentuk partikel: { x, y, vx, vy, life, max, r }.
    function updateChunks(dt) {
      const drag = Math.exp(-0.035 * dt);
      for (const c of chunks) {
        c.vy = Math.min(c.vy + 0.045 * dt, 3.4);
        c.vx = c.vx * drag + wind.value * 0.008 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.life -= dt;
      }
      chunks = chunks.filter(
        (c) => c.life > 0 && c.y < H + 8 && c.x > -24 && c.x < W + 24
      );
      if (chunks.length > 420) chunks.splice(0, chunks.length - 420);
    }

    function drawChunks() {
      ctx.fillStyle = "#ffffff";
      for (const c of chunks) {
        ctx.globalAlpha = clamp(c.life / c.max, 0, 1) * 0.95;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // ---------------- kembang api ----------------
    // Jenis ledakan (tiap jenis punya fisika partikel & bunyinya sendiri):
    //  - peony: bola klasik mekar merata
    //  - chrysanthemum: bola dengan ekor bintang yang mengalir
    //  - willow: ranting emas panjang yang menjuntai & jatuh ke bawah
    //  - crackle: letupan "kretek" susulan setelah ledakan utama
    //  - ring: cincin sempurna satu warna
    //  - palm: semburan telapak ke atas lalu melengkung jatuh
    const FIREWORK_TYPES = ["peony", "chrysanthemum", "willow", "crackle", "ring", "palm"];

    function launchFirework(targetX, targetY, forcedType) {
      const type = forcedType || pick(FIREWORK_TYPES);
      const x =
        typeof targetX === "number" ? clamp(targetX + rand(-26, 26), 24, W - 24) : rand(W * 0.12, W * 0.88);
      const ty =
        typeof targetY === "number" ? clamp(targetY, 92, H * 0.72) : rand(H * 0.12, H * 0.38);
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
        // Bintang berekor melahirkan partikel kecil di belakangnya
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
          // Jenis crackle: setelah padam, meletus lagi jadi serpihan kretek kecil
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
        // Serpihan kretek berkedip acak seperti api betulan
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
    // (pointerdown/keydown pertama akan membuka kuncinya). Santa yang lewat
    // sebelum itu tetap terlihat, hanya tidak bersuara.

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
      return !!audioCtx && audioCtx.state === "running" && sfxRef.current;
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
      // Roket cincin & kretek naik tanpa siulan; yang lain bersiul naik.
      if (type === "ring" || type === "crackle") return;
      tone({ freq: 520, endFreq: 1450, dur: 0.85, gain: 0.025 });
    }

    function playCrackleSound() {
      // Puluhan letupan kecil berisik tinggi menyusul selama ~2 detik.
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

    // Lonceng kerincing kereta Santa: deretan dentingan logam (nada dasar +
    // parsial tak harmonis khas lonceng), diputar l/r mengikuti posisi kereta.
    function bellStrike(pan, intensity = 1) {
      if (!audioReady()) return;
      const base = pick([1567, 1760, 2093, 2349, 2637]);
      const partials = [
        [1, 0.3, 0.5],
        [2.02, 0.17, 0.32],
        [2.74, 0.11, 0.2],
        [3.76, 0.06, 0.12],
        [5.4, 0.025, 0.07],
      ];
      for (const [ratio, gain, dur] of partials) {
        tone({ freq: base * ratio, dur, gain: gain * intensity * 0.55, pan });
      }
    }

    // ---------------- Santa & rusa terbang ----------------

    const santa = {
      state: "idle",
      nextAt: performance.now() + 7000,
      t0: 0,
      dur: 1,
      t: 0,
      dir: 1,
      speed: 100,
      nextBell: 0,
    };

    function updateSanta(now) {
      if (santa.state === "idle") {
        if (now >= santa.nextAt) {
          santa.state = "fly";
          santa.dir = Math.random() < 0.5 ? 1 : -1;
          santa.t0 = now;
          santa.speed = clamp(W * 0.13, 70, 120);
          santa.dur = ((W + 560) / santa.speed) * 1000;
          santa.nextBell = 0;
        }
        return;
      }
      const t = (now - santa.t0) / santa.dur;
      if (t >= 1) {
        santa.state = "idle";
        santa.nextAt = now + rand(24000, 50000);
        return;
      }
      santa.t = t;
      if (audioReady() && now >= santa.nextBell) {
        // Lonceng makin keras di tengah layar, mengecil di ujung; pan mengikuti arah.
        const pan = santa.dir === 1 ? t * 2 - 1 : 1 - t * 2;
        const loud = 0.35 + 0.65 * Math.sin(t * Math.PI);
        bellStrike(pan, loud);
        if (Math.random() < 0.4) {
          setTimeout(() => bellStrike(pan, loud * 0.8), 90);
        }
        santa.nextBell = now + rand(130, 300);
      }
    }

    function drawReindeer(x, y, s, phase, gallop, isLead, tint) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      const body = tint;
      const dark = "#33261a";
      ctx.lineCap = "round";
      // Kaki (digambar sebelum badan): depan & belakang bergantian saat gallop
      ctx.strokeStyle = dark;
      ctx.lineWidth = 4.5;
      const legs = [
        [-16, gallop * 7, 0],
        [-9, -gallop * 6, 2.2],
        [12, -gallop * 7, 0.9],
        [19, gallop * 6, 3],
      ];
      for (const [lx, swing, ph] of legs) {
        const sw = Math.sin(gallop * 2 + ph) * 8;
        ctx.beginPath();
        ctx.moveTo(lx, 6);
        ctx.lineTo(lx + sw * 0.5, 15);
        ctx.lineTo(lx + sw, 23);
        ctx.stroke();
      }
      // Badan
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      // Ekor berayun
      ctx.strokeStyle = body;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-24, -3);
      ctx.lineTo(-32, -10 + Math.sin(gallop * 2 + phase) * 3);
      ctx.stroke();
      // Leher & kepala
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(16, -4);
      ctx.lineTo(30, -18);
      ctx.lineTo(38, -14);
      ctx.lineTo(26, 3);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(37, -17, 10, 6, -0.35, 0, Math.PI * 2);
      ctx.fill();
      // Tanduk krem bercabang
      ctx.strokeStyle = "#e8dcc0";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(33, -21);
      ctx.lineTo(28, -32);
      ctx.moveTo(30, -27);
      ctx.lineTo(23, -30);
      ctx.moveTo(36, -22);
      ctx.lineTo(36, -34);
      ctx.moveTo(36, -29);
      ctx.lineTo(42, -31);
      ctx.stroke();
      // Mata & hidung (rusa pemimpin berhidung merah)
      ctx.fillStyle = "#f2e9d8";
      ctx.beginPath();
      ctx.arc(39, -19, 1.4, 0, Math.PI * 2);
      ctx.fill();
      if (isLead) {
        ctx.fillStyle = "#d93a2b";
        ctx.beginPath();
        ctx.arc(46, -15, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      // Kalung lonceng emas
      ctx.fillStyle = "#b03a2a";
      ctx.fillRect(27, -11, 5, 8);
      ctx.fillStyle = "#f4b942";
      ctx.beginPath();
      ctx.arc(29.5, -2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawSanta(now) {
      if (santa.state !== "fly") return;
      const t = santa.t || 0;
      const scale = clamp(W / 1150, 0.55, 1.05);
      const travel = W + 560;
      const x = santa.dir === 1 ? -280 + t * travel : W + 280 - t * travel;
      const y = 128 - Math.sin(t * Math.PI) * 30 + Math.sin(now * 0.0022) * 5;
      const gallop = Math.sin(now * 0.011);

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(santa.dir * scale, scale);

      // Tali kekang dari tangan Santa ke rusa terdepan
      ctx.strokeStyle = "rgba(232,220,192,0.75)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(14, -24);
      ctx.quadraticCurveTo(70, -30, 128, -38);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(14, -22);
      ctx.quadraticCurveTo(64, -20, 118, -26);
      ctx.stroke();

      // Tiga rusa: jauh lebih kecil & gelap, pemimpin paling besar di depan
      drawReindeer(212, -26, 0.72, 1.4, gallop * 0.9 + 1.2, false, "#3d2c1e");
      drawReindeer(142, -12, 0.85, 0.6, gallop + 0.6, false, "#463322");
      drawReindeer(72, 0, 1, 0, gallop, true, "#513b28");

      // Lingkungan grafis
      ctx.lineCap = "round";
      // Karung mainan di belakang Santa
      ctx.fillStyle = "#7a5a38";
      ctx.beginPath();
      ctx.ellipse(-40, -16, 20, 15, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-30, -27, 9, 7, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#a83a2c";
      ctx.beginPath();
      ctx.ellipse(-46, -26, 7, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Badan kereta luncur merah dengan ujung depan melengkung
      ctx.fillStyle = "#b03a2a";
      ctx.beginPath();
      ctx.moveTo(-62, -8);
      ctx.quadraticCurveTo(-10, 10, 36, 2);
      ctx.quadraticCurveTo(56, -2, 52, -20);
      ctx.lineTo(40, -18);
      ctx.quadraticCurveTo(42, -6, 26, -4);
      ctx.lineTo(-52, -18);
      ctx.closePath();
      ctx.fill();
      // Trim krem di tepian
      ctx.strokeStyle = "#f2e9d8";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-62, -8);
      ctx.quadraticCurveTo(-10, 10, 36, 2);
      ctx.stroke();
      // Alas luncur
      ctx.strokeStyle = "#2b2118";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-58, 8);
      ctx.quadraticCurveTo(0, 18, 44, 8);
      ctx.quadraticCurveTo(56, 4, 54, -6);
      ctx.stroke();

      // Santa duduk: tubuh merah, kepala + janggut putih, topi
      ctx.fillStyle = "#c0392b";
      ctx.beginPath();
      ctx.moveTo(-26, -12);
      ctx.quadraticCurveTo(-30, -36, -10, -40);
      ctx.quadraticCurveTo(8, -38, 6, -18);
      ctx.quadraticCurveTo(4, -8, -8, -8);
      ctx.closePath();
      ctx.fill();
      // Sabuk
      ctx.fillStyle = "#2b2118";
      ctx.fillRect(-24, -22, 26, 5);
      // Kepala
      ctx.fillStyle = "#f0c8a0";
      ctx.beginPath();
      ctx.arc(-6, -44, 7.5, 0, Math.PI * 2);
      ctx.fill();
      // Janggut putih
      ctx.fillStyle = "#f7f2e7";
      ctx.beginPath();
      ctx.ellipse(0, -38, 6.5, 8, 0.25, 0, Math.PI * 2);
      ctx.fill();
      // Topi Santa + pom-pom
      ctx.fillStyle = "#c0392b";
      ctx.beginPath();
      ctx.moveTo(-13, -48);
      ctx.quadraticCurveTo(-4, -62, 8, -58);
      ctx.quadraticCurveTo(2, -52, 3, -48);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#f7f2e7";
      ctx.fillRect(-14, -50, 18, 4);
      ctx.beginPath();
      ctx.arc(9, -58, 3.2, 0, Math.PI * 2);
      ctx.fill();
      // Lengan memegang tali kekang + kaki boot
      ctx.strokeStyle = "#c0392b";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-6, -32);
      ctx.lineTo(14, -24);
      ctx.stroke();
      ctx.fillStyle = "#f7f2e7";
      ctx.beginPath();
      ctx.arc(15, -24, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#2b2118";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(16, -6);
      ctx.stroke();

      // Lentera hangat di depan kereta
      const flick = 0.8 + 0.2 * Math.sin(now * 0.02);
      const glow = ctx.createRadialGradient(46, -16, 0, 46, -16, 26);
      glow.addColorStop(0, `rgba(244,185,66,${0.5 * flick})`);
      glow.addColorStop(1, "rgba(244,185,66,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(46, -16, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f4b942";
      ctx.fillRect(43, -20, 6, 8);
      ctx.strokeStyle = "#2b2118";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(43, -20, 6, 8);

      ctx.restore();
    }


    // ---------------- angin, awan, meteor, pemandangan bawah halaman ----------------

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

    // Deterministik: angka pseudo-acak stabil dari seed, supaya pohon-pohon
    // di dasar halaman tidak bergeser/berkedip tiap frame.
    function seeded(n) {
      const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    }

    function drawPine(x, groundY, h, color, phase, now, snowy) {
      ctx.save();
      ctx.translate(x, groundY);
      ctx.rotate(Math.sin(now * 0.001 + phase) * 0.011 * (0.5 + wind.value));
      ctx.fillStyle = "#2e2118";
      ctx.fillRect(-2.5, -7, 5, 7);
      ctx.fillStyle = color;
      const tiers = 3;
      for (let t = 0; t < tiers; t++) {
        const tierH = h * 0.44;
        const tierW = h * (0.5 - t * 0.11);
        const topY = -h + t * h * 0.27;
        const botY = topY + tierH;
        ctx.beginPath();
        ctx.moveTo(0, topY);
        ctx.lineTo(-tierW / 2, botY);
        // Tepi bawah bergerigi seperti cabang pinus
        const teeth = 5;
        for (let k = 1; k < teeth; k++) {
          const fx = -tierW / 2 + (tierW * k) / teeth;
          ctx.lineTo(fx - tierW / teeth / 2, botY);
          ctx.lineTo(fx, botY - tierH * 0.14);
        }
        ctx.lineTo(tierW / 2, botY);
        ctx.closePath();
        ctx.fill();
        if (snowy) {
          ctx.strokeStyle = "rgba(242,233,216,0.65)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(0, topY + 2);
          ctx.lineTo(-tierW / 2 + 3, botY - 2);
          ctx.moveTo(0, topY + 2);
          ctx.lineTo(tierW / 2 - 3, botY - 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function drawDecoratedTree(x, groundY, h, now, seedBase) {
      const phase = seedBase;
      const sway = Math.sin(now * 0.0009 + phase) * 0.008 * (0.5 + wind.value);
      const topY = groundY - h;
      const baseHalf = h * 0.34;
      const halfAt = (y) => {
        const f = clamp((y - topY) / h, 0, 1);
        return Math.max(4, f * baseHalf);
      };

      // Bayangan salju di tanah
      ctx.fillStyle = "rgba(242,233,216,0.10)";
      ctx.beginPath();
      ctx.ellipse(x, groundY + 3, baseHalf * 1.15, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(x, groundY);
      ctx.rotate(sway);
      ctx.translate(-x, -groundY);

      // Batang
      ctx.fillStyle = "#3a2a1c";
      ctx.fillRect(x - 5, groundY - 12, 10, 13);

      // Tiga tingkat dedaunan pinus
      ctx.fillStyle = "#1e3d26";
      const tiers = [
        [0.06, 0.42],
        [0.34, 0.66],
        [0.58, 0.92],
      ];
      for (const [f0, f1] of tiers) {
        const yTop = topY + h * f0;
        const yBot = topY + h * (f1 + 0.1);
        const hw = halfAt(yBot) * 1.06;
        ctx.beginPath();
        ctx.moveTo(x, yTop);
        ctx.lineTo(x - hw, yBot);
        const teeth = 6;
        for (let k = 1; k < teeth; k++) {
          const fx = x - hw + (2 * hw * k) / teeth;
          ctx.lineTo(fx - hw / teeth, yBot);
          ctx.lineTo(fx, yBot - h * 0.035);
        }
        ctx.lineTo(x + hw, yBot);
        ctx.closePath();
        ctx.fill();
        // Salju di tepi tiap tingkat
        ctx.strokeStyle = "rgba(242,233,216,0.7)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, yTop + 3);
        ctx.lineTo(x - hw + 4, yBot - 3);
        ctx.moveTo(x, yTop + 3);
        ctx.lineTo(x + hw - 4, yBot - 3);
        ctx.stroke();
      }

      // Hiasan bola berkelip
      const ornamentColors = ["#d93a2b", "#f4b942", "#e8a33d", "#76a852", "#f2e9d8"];
      for (let i = 0; i < 30; i++) {
        const f = 0.16 + seeded(seedBase * 31 + i * 3) * 0.78;
        const yy = topY + h * f;
        const hw = halfAt(yy) * 0.82;
        const xx = x + (seeded(seedBase * 57 + i * 7) - 0.5) * 2 * hw;
        const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(now * 0.004 + i * 1.7 + seedBase));
        ctx.globalAlpha = tw;
        ctx.fillStyle = ornamentColors[i % ornamentColors.length];
        ctx.beginPath();
        ctx.arc(xx, yy, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Rantai lampu melingkar dari puncak ke bawah
      ctx.fillStyle = "#ffd977";
      for (let k = 0; k <= 36; k++) {
        const tt = k / 36;
        const yy = topY + 8 + tt * h * 0.8;
        const ang = tt * Math.PI * 5 + seedBase;
        const rad = halfAt(yy) * 0.86;
        const xx = x + Math.cos(ang) * rad;
        if (Math.cos(ang) < -0.25) continue;
        const tw = 0.5 + 0.5 * Math.sin(now * 0.005 + k * 1.3);
        ctx.globalAlpha = 0.35 + 0.55 * tw;
        ctx.beginPath();
        ctx.arc(xx, yy, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Bintang di puncak dengan cahaya berdenyut
      const starR = 9 + Math.sin(now * 0.003 + seedBase) * 1.2;
      const starGlow = ctx.createRadialGradient(x, topY - 3, 0, x, topY - 3, starR * 3.2);
      starGlow.addColorStop(0, "rgba(244,185,66,0.5)");
      starGlow.addColorStop(1, "rgba(244,185,66,0)");
      ctx.fillStyle = starGlow;
      ctx.beginPath();
      ctx.arc(x, topY - 3, starR * 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f4b942";
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2 - Math.PI / 2;
        const rr = k % 2 === 0 ? starR : starR * 0.38;
        const px = x + Math.cos(ang) * rr;
        const py = topY - 3 + Math.sin(ang) * rr;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Kotak kado kecil di kaki pohon
      const gifts = [
        [-52, 15, 11, "#d93a2b"],
        [34, 13, 10, "#e8a33d"],
        [52, 10, 8, "#4f7a4a"],
      ];
      for (const [gx, gw, gh, gc] of gifts) {
        ctx.fillStyle = gc;
        ctx.fillRect(x + gx - gw / 2, groundY - gh, gw, gh);
        ctx.strokeStyle = "rgba(242,233,216,0.85)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x + gx, groundY - gh);
        ctx.lineTo(x + gx, groundY);
        ctx.moveTo(x + gx - gw / 2, groundY - gh / 2);
        ctx.lineTo(x + gx + gw / 2, groundY - gh / 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    // Bukit salju + hutan pinus + dua pohon natal besar di DASAR HALAMAN
    // (menempel di bawah dokumen, bukan melayang di viewport).
    function drawPageBottomScenery(now) {
      const docH = cachedDocHeight || document.documentElement.scrollHeight;
      const baseY = docH - window.scrollY - H;
      if (baseY > H + 320 || baseY < -320) return;
      const groundY = baseY + 8;

      const hillPath = (liftA, liftB, phase) => {
        ctx.beginPath();
        ctx.moveTo(-24, groundY + 60);
        for (let x = -24; x <= W + 24; x += 30) {
          const y =
            groundY -
            liftA -
            liftB * Math.sin(x * 0.004 + phase) -
            liftB * 0.5 * Math.sin(x * 0.011 + phase * 2);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(W + 24, groundY + 60);
        ctx.closePath();
      };

      // Lapisan bukit belakang
      ctx.fillStyle = "#282218";
      hillPath(16, 9, 1.7);
      ctx.fill();

      // Hutan pinus belakang
      const backSpacing = 54;
      const backCount = Math.ceil(W / backSpacing) + 2;
      for (let i = 0; i < backCount; i++) {
        const x = i * backSpacing + seeded(i * 13) * 26 - 20;
        const h = 44 + seeded(i * 29) * 58;
        drawPine(x, groundY + 4, h, "#232b1e", i * 1.31, now, false);
      }

      // Bukit depan bersalju
      ctx.fillStyle = "#1d1912";
      hillPath(5, 6, 4.1);
      ctx.fill();
      ctx.strokeStyle = "rgba(242,233,216,0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = -24; x <= W + 24; x += 30) {
        const y = groundY - 5 - 6 * Math.sin(x * 0.004 + 4.1) - 3 * Math.sin(x * 0.011 + 8.2) - 1.5;
        if (x === -24) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Barisan pinus depan (sedikit lebih besar, berujung salju)
      const frontSpacing = 96;
      const frontCount = Math.ceil(W / frontSpacing) + 2;
      for (let i = 0; i < frontCount; i++) {
        const x = i * frontSpacing + seeded(i * 41 + 7) * 40 - 16;
        if (W > 700 && ((x > 40 && x < 190) || (x > W - 190 && x < W - 40))) continue; // beri ruang pohon besar
        const h = 66 + seeded(i * 53 + 3) * 64;
        drawPine(x, groundY + 6, h, "#17211a", i * 2.17, now, true);
      }

      // Dua pohon natal besar di sudut bawah halaman
      const small = W < 640;
      const treeScale = small ? 0.55 : 1;
      drawDecoratedTree(small ? 46 : 78, groundY + 8, 190 * treeScale, now, 2.3);
      drawDecoratedTree(W - (small ? 46 : 78), groundY + 8, 168 * treeScale, now, 5.1);
    }

    // ---------------- manusia salju di atas tumpukan salju ----------------
    // Muncul sendiri di panel yang saljunya sudah cukup tinggi & lama:
    // bola bawah → tengah → kepala tumbuh berurutan dengan pegas (spring)
    // yang memantul sedikit, lalu tinggal diam sambil syal-nya berkibar
    // tertiup angin. Kalau salju panel runtuh, manusia salju ikut hancur
    // jadi serpihan.

    let snowman = null; // { cap, xFrac, build, balls:[{s,v}x3], phase }

    function avgHeight(cap) {
      if (!cap.cols) return 0;
      let sum = 0;
      for (let i = 0; i < cap.cols; i++) sum += cap.h[i];
      return sum / cap.cols;
    }

    function spawnSnowmanDebris(sm) {
      const cap = sm.cap;
      const x = cap.x + cap.w * sm.xFrac;
      const surf = surfaceYAt(cap, x);
      for (let k = 0; k < 20; k++) {
        chunks.push({
          x: x + rand(-9, 9),
          y: surf - rand(2, 26),
          vx: rand(-1.3, 1.3),
          vy: rand(-1.4, 0.2),
          life: rand(35, 70),
          max: 70,
          r: rand(1, 3),
        });
      }
    }

    function updateSnowman(dt) {
      if (snowman) {
        const cap = snowman.cap;
        if (!caps.includes(cap)) {
          snowman = null;
        } else if (avgHeight(cap) < 1.5) {
          snowman.build -= dt * 0.05;
          if (snowman.build <= 0) {
            spawnSnowmanDebris(snowman);
            snowman = null;
          }
        } else {
          snowman.build = clamp(snowman.build + dt * 0.045, 0, 1);
        }
      }
      if (!snowman) {
        let best = null;
        let bestW = 0;
        for (const cap of caps) {
          if (!cap.el.classList || !cap.el.classList.contains("panel")) continue;
          if (cap.w < 280) continue;
          cap.snowAge = clamp((cap.snowAge || 0) + (avgHeight(cap) > 3 ? dt : -dt * 0.6), 0, 300);
          if (cap.snowAge > 170 && cap.w > bestW) {
            best = cap;
            bestW = cap.w;
          }
        }
        if (best) {
          snowman = {
            cap: best,
            xFrac: 0.8,
            build: 0,
            balls: [
              { s: 0, v: 0 },
              { s: 0, v: 0 },
              { s: 0, v: 0 },
            ],
            phase: rand(0, 6),
          };
        }
      }
      if (snowman) {
        const targets = [
          snowman.build > 0.06 ? 1 : 0,
          snowman.build > 0.36 ? 1 : 0,
          snowman.build > 0.66 ? 1 : 0,
        ];
        snowman.balls.forEach((b, i) => {
          // Pegas: percepatan sebanding simpangan, redaman ringan -> memantul kecil
          const accel = (targets[i] - b.s) * 0.09;
          b.v = (b.v + accel * dt) * Math.pow(0.86, dt);
          b.s += b.v * dt;
        });
      }
    }

    function drawSnowman(now) {
      if (!snowman || snowman.build <= 0) return;
      const cap = snowman.cap;
      const x = cap.x + cap.w * snowman.xFrac;
      const surf = surfaceYAt(cap, x);
      const radii = [10, 7.2, 5.2];
      const scales = snowman.balls.map((b) => Math.max(0, b.s));
      if (scales[0] < 0.04) return;

      const squash = (s) => 1 - (s - 1) * 0.25;
      const centers = [];
      let cy = surf + 1;
      for (let i = 0; i < 3; i++) {
        const r = radii[i] * scales[i];
        cy -= r * squash(scales[i]);
        centers.push(cy);
        cy -= r * squash(scales[i]) * 0.82;
      }

      ctx.save();
      // Bayangan mungil di atas salju panel
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.beginPath();
      ctx.ellipse(x, surf + 2, radii[0] * scales[0] * 1.15, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Lengan ranting (digambar sebelum badan tengah supaya tersembunyi pangkalnya)
      if (scales[1] > 0.15) {
        const sway = Math.sin(now * 0.002 + snowman.phase) * 2 + wind.value * 3;
        ctx.strokeStyle = "#4a3520";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        // kiri
        ctx.beginPath();
        ctx.moveTo(x - radii[1] * scales[1] * 0.8, centers[1]);
        ctx.lineTo(x - radii[1] * scales[1] - 8, centers[1] - 6 + sway);
        ctx.moveTo(x - radii[1] * scales[1] - 5, centers[1] - 3 + sway * 0.7);
        ctx.lineTo(x - radii[1] * scales[1] - 8, centers[1] - 8 + sway);
        ctx.stroke();
        // kanan
        ctx.beginPath();
        ctx.moveTo(x + radii[1] * scales[1] * 0.8, centers[1]);
        ctx.lineTo(x + radii[1] * scales[1] + 8, centers[1] - 7 - sway);
        ctx.moveTo(x + radii[1] * scales[1] + 5, centers[1] - 4 - sway * 0.7);
        ctx.lineTo(x + radii[1] * scales[1] + 8, centers[1] - 9 - sway);
        ctx.stroke();
      }

      // Tiga bola salju
      for (let i = 0; i < 3; i++) {
        if (scales[i] < 0.04) continue;
        const r = radii[i] * scales[i];
        const grad = ctx.createRadialGradient(x - r * 0.35, centers[i] - r * 0.4, r * 0.15, x, centers[i], r * 1.15);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(1, "#e3d5b8");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(x, centers[i], r, r * squash(scales[i]), 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Kancing batubara di badan tengah
      if (scales[1] > 0.5) {
        ctx.fillStyle = "#2b2118";
        ctx.beginPath();
        ctx.arc(x, centers[1] - 2, 1.3, 0, Math.PI * 2);
        ctx.arc(x, centers[1] + 3, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Syal merah melingkari leher + ujungnya berkibar tertiup angin
      if (scales[2] > 0.35 && scales[1] > 0.35) {
        const neckY = centers[2] + radii[2] * scales[2] * 0.85;
        ctx.fillStyle = "#c0392b";
        ctx.fillRect(x - radii[2] * scales[2] * 0.95, neckY - 2, radii[2] * scales[2] * 1.9, 4);
        const flutter = Math.sin(now * 0.012 + snowman.phase) * 2;
        ctx.beginPath();
        ctx.moveTo(x + radii[2] * scales[2] * 0.7, neckY);
        ctx.quadraticCurveTo(
          x + radii[2] * scales[2] + 6 + wind.value * 4,
          neckY + 4 + flutter,
          x + radii[2] * scales[2] + 9 + wind.value * 6,
          neckY + 9 + flutter * 1.4
        );
        ctx.lineTo(x + radii[2] * scales[2] * 0.7 + 3, neckY + 6);
        ctx.closePath();
        ctx.fill();
      }

      // Wajah + hidung wortel + topi mini (muncul saat kepala terbentuk)
      if (scales[2] > 0.55) {
        const hr = radii[2] * scales[2];
        const hx = x;
        const hy = centers[2];
        ctx.fillStyle = "#2b2118";
        ctx.beginPath();
        ctx.arc(hx - hr * 0.32, hy - hr * 0.15, 1.1, 0, Math.PI * 2);
        ctx.arc(hx + hr * 0.32, hy - hr * 0.15, 1.1, 0, Math.PI * 2);
        ctx.fill();
        // Wortel menghadap kanan
        ctx.fillStyle = "#e07b2a";
        ctx.beginPath();
        ctx.moveTo(hx + hr * 0.2, hy + 1);
        ctx.lineTo(hx + hr + 5, hy + 3);
        ctx.lineTo(hx + hr * 0.2, hy + 5);
        ctx.closePath();
        ctx.fill();
        // Senyum tiga titik
        ctx.fillStyle = "#2b2118";
        for (const [dx, dy] of [
          [-0.3, 0.45],
          [0, 0.58],
          [0.3, 0.45],
        ]) {
          ctx.beginPath();
          ctx.arc(hx + hr * dx, hy + hr * dy, 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
        // Topi silinder mini miring
        ctx.save();
        ctx.translate(hx - 1, hy - hr * 0.92);
        ctx.rotate(-0.16);
        ctx.fillStyle = "#2b2118";
        ctx.fillRect(-hr * 0.62, -hr * 0.95, hr * 1.24, hr * 0.85);
        ctx.fillRect(-hr * 0.95, -hr * 0.18, hr * 1.9, hr * 0.22);
        ctx.fillStyle = "#c0392b";
        ctx.fillRect(-hr * 0.62, -hr * 0.42, hr * 1.24, hr * 0.22);
        ctx.restore();
      }

      ctx.restore();
    }


    // ---------------- loop utama ----------------

    function frame(now) {
      // Jadwalkan frame berikutnya di awal: kalau ada error di tengah frame,
      // loop animasi tidak ikut mati permanen.
      raf = requestAnimationFrame(frame);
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
      updateWind(dt, now);
      updateMeteors(dt, now);
      updateSnowman(dt);
      updateSanta(now);
      checkTouchCollapses();

      ctx.clearRect(0, 0, W, H);
      drawStars(now);
      drawMoon();
      drawClouds();
      drawMeteors();
      drawFireworks(now);
      drawSanta(now);
      drawPageBottomScenery(now);
      drawStringLights(now);
      for (const cap of caps) drawCap(cap, now);
      drawSnowman(now);
      drawFlakes();
      drawChunks();
      drawWindStreaks();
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
    const unlockAudio = () => ensureAudio();
    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("keydown", unlockAudio);
    function onCollapseSnowEvent(e) {
      const cap = caps.find((c) => c.el.dataset && c.el.dataset.snow === (e.detail && e.detail.snowId));
      if (cap) collapseFall(cap, 26);
    }
    window.addEventListener("autosetup:collapse-snow", onCollapseSnowEvent);
    let resizeObserver = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(queueRefresh);
      resizeObserver.observe(document.documentElement);
    }

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", queueRefresh);
      window.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseleave", onMouseLeave);
      window.removeEventListener("click", onClick);
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      window.removeEventListener("autosetup:collapse-snow", onCollapseSnowEvent);
      if (resizeObserver) resizeObserver.disconnect();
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
        {enabled ? "Salju: on" : "Salju: off"}
      </button>
      <button
        type="button"
        className="fx-toggle sfx-toggle"
        onClick={toggleSfx}
        aria-pressed={sfxOn}
        title={sfxOn ? "Matikan suara lonceng & kembang api" : "Nyalakan suara lonceng & kembang api"}
      >
        {sfxOn ? "Suara: on" : "Suara: off"}
      </button>
    </>
  );
}
