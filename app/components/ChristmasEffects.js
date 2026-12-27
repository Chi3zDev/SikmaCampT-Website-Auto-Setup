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

// --- File suara asli (bukan sintetis), dimuat malas dari /public/sfx ---
// Lonceng: "Sleigh bells jingling, then fading" oleh GowlerMusic, CC BY 4.0
//   https://freesound.org/people/GowlerMusic/sounds/265458
// Tawa: "Santa's deep ho ho ho" oleh Orange Free Sounds, domain publik
//   https://orangefreesounds.com/ho-ho-ho/
// Diperoleh lewat repo soundboard mayerwin/christmas-soundboard (sumber orisinal & lisensi per file ada di CREDITS.md repo tersebut).
const sfxAudioFiles = { bells: null, laugh: null };
// Penanda file suara yang benar-benar gagal dimuat/diputar (error fatal).
// Kegagalan autoplay (NotAllowedError, belum ada gestur) TIDAK dicatat di
// sini — file dicoba lagi di lintas berikutnya.
const sfxFileFailed = { bells: false, laugh: false };
function getSfxFile(kind) {
  if (typeof window === "undefined" || typeof window.Audio !== "function") return null;
  if (!sfxAudioFiles[kind]) {
    try {
      const a = new window.Audio(
        kind === "bells" ? "/sfx/sleigh-bells.mp3" : "/sfx/santa-ho-ho-ho.mp3"
      );
      a.preload = "auto";
      sfxAudioFiles[kind] = a;
    } catch {
      return null;
    }
  }
  return sfxAudioFiles[kind];
}
function playSfxFile(kind, volume) {
  if (sfxFileFailed[kind]) return false;
  const a = getSfxFile(kind);
  if (!a) return false;
  try {
    a.volume = clamp(volume, 0, 1);
    a.currentTime = 0;
    const pr = a.play();
    if (pr && typeof pr.catch === "function") {
      pr.catch((e) => {
        if (!e || e.name !== "NotAllowedError") sfxFileFailed[kind] = true;
      });
    }
    return true;
  } catch {
    return false;
  }
}
let sfxUnlocked = false;
// Dipanggil pada gestur pengguna pertama: muat kedua file suara dan buka
// kunci pemutarannya (browser tertentu menolak play() di luar handler
// gestur kecuali elemennya pernah diputar saat gestur — trik play bisu
// ini membuka kunci itu). Tanpa ini rekaman bisa bisu dan yang terdengar
// hanya bunyi sintetis cadangannya.
function unlockSfxFiles() {
  if (sfxUnlocked) return;
  sfxUnlocked = true;
  for (const kind of ["bells", "laugh"]) {
    const a = getSfxFile(kind);
    if (!a) continue;
    try {
      a.muted = true;
      const pr = a.play();
      if (pr && typeof pr.then === "function") {
        pr.then(() => {
          try {
            a.pause();
            a.currentTime = 0;
          } catch {
            // abaikan
          }
          a.muted = false;
        }).catch(() => {
          a.muted = false;
        });
      } else {
        a.muted = false;
      }
    } catch {
      a.muted = false;
    }
  }
}
function stopSfxFile(kind) {
  const a = sfxAudioFiles[kind];
  if (!a) return;
  try {
    a.pause();
    a.currentTime = 0;
  } catch {
    // abaikan
  }
}

export default function ChristmasEffects() {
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
    let stars = [];
    let milkyStars = [];
    let spans = [];
    let bulbs = [];
    let flakes = [];
    let caps = [];
    let rockets = [];
    let sparks = [];
    let chunks = [];
    let cachedDocHeight = 0;
    // Kompensasi pergeseran posisi canvas di layar (bila browser
    // menggesernya saat scroll) — lihat blok sinkronisasi di frame().
    let driftX = 0;
    let driftY = 0;
    let lastScrollY = -1;
    let resizeTimer = 0;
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
      // Bintang rapat di sepanjang pita Milky Way (param tt + offset tegak lurus)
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

    // Sumbu pita Milky Way: garis diagonal lembut melintasi langit
    function milkyAxis(tt) {
      return {
        x: -40 + tt * (W + 80),
        y: -30 + tt * H * 0.52 + Math.sin(tt * 9 + 1.3) * 16,
      };
    }

    function drawMilkyWay(now) {
      // Gumpalan cahaya samar biru-putih di sepanjang pita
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
      // Bintang-bintang kecil rapat di sepanjang pita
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
          "h1, p, label, .hint, .section-title, .step-title, .eyebrow, .stamp, button, input, select, textarea"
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
      // Manusia salju dipertahankan saat salju dikumpulkan ulang (mis. setelah
      // scroll/resize): kaitkan kembali ke objek cap baru milik elemen yang sama
      // supaya animasi bentuknya tidak terulang dari awal setiap kali scroll.
      if (snowman) {
        const rebound = next.find((c) => c.el === snowman.cap.el);
        if (rebound) snowman.cap = rebound;
        else snowman = null;
      }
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
      for (const c of chunks) {
        ctx.fillStyle = c.color || "#ffffff";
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

    // Cadangan tawa sintetis "ho ho ho" bila file rekaman gagal dimuat:
    // tiga suku kata sawtooth berfrekuensi menurun.
    function synthSantaLaugh(intensity = 1) {
      if (!audioReady()) return;
      const base = rand(105, 125);
      for (let i = 0; i < 3; i++) {
        const f = base * (1 - i * 0.12);
        tone({ freq: f, endFreq: f * 0.72, dur: 0.22, gain: 0.3 * intensity, type: "sawtooth", when: i * 0.26 });
        tone({ freq: f / 2, endFreq: f * 0.36, dur: 0.22, gain: 0.18 * intensity, type: "triangle", when: i * 0.26 });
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
      alt: 130,
      dropAt: 0.5,
      dropped: false,
      laughAt: 0.35,
      laughed: false,
      bellsFile: false,
    };

    // Posisi kereta Santa di layar untuk satu frame (dipakai updateSanta &
    // drawSanta): x membujur mengikuti t (0..1), y bergelombang halus,
    // pitch miring mengikuti tanjakan/penurunan lintasan.
    function santaPos(now) {
      const t = santa.t || 0;
      const scale = clamp(W / 1150, 0.55, 1.05);
      const travel = W + 560;
      const x = santa.dir === 1 ? -280 + t * travel : W + 280 - t * travel;
      const y =
        santa.alt -
        Math.sin(t * Math.PI) * 34 +
        Math.sin(now * 0.0016) * 6 +
        Math.sin(now * 0.0043) * 2;
      const pitch = -Math.cos(t * Math.PI) * 0.055 + Math.cos(now * 0.0016) * 0.03;
      return { x, y, scale, t, pitch };
    }

    function updateSanta(now) {
      if (santa.state === "idle") {
        if (now >= santa.nextAt) {
          santa.state = "fly";
          santa.dir = Math.random() < 0.5 ? 1 : -1;
          santa.t0 = now;
          santa.speed = clamp(W * 0.13, 70, 120);
          santa.dur = ((W + 560) / santa.speed) * 1000;
          santa.nextBell = 0;
          santa.alt = rand(92, Math.min(205, Math.max(120, H * 0.24)));
          santa.dropAt = rand(0.3, 0.72);
          santa.dropped = false;
          santa.laughAt = rand(0.16, 0.5);
          santa.laughed = false;
          // Lonceng rekaman asli berbunyi selama lintas; volumenya mengikuti posisi.
          santa.bellsFile = playSfxFile("bells", 0.12);
        }
        return;
      }
      const t = (now - santa.t0) / santa.dur;
      if (t >= 1) {
        santa.state = "idle";
        santa.nextAt = now + rand(24000, 50000);
        santa.bellsFile = false;
        stopSfxFile("bells");
        return;
      }
      santa.t = t;

      // Jejak bubuk emas ajaib berjatuhan di belakang kereta
      const p = santaPos(now);
      if (p.x > -80 && p.x < W + 80 && Math.random() < 0.55) {
        chunks.push({
          x: p.x - santa.dir * 64 * p.scale + rand(-6, 6),
          y: p.y + rand(0, 14) * p.scale,
          vx: rand(-0.4, 0.1) - santa.dir * 0.7,
          vy: rand(-0.5, 0.2),
          life: rand(30, 62),
          max: 62,
          r: rand(0.9, 2.1),
          color: Math.random() < 0.7 ? "#f4b942" : "#fff3d6",
        });
      }

      // Sekali per lintas: tawa "ho ho ho", lalu menjatuhkan kado berparasut
      if (!santa.laughed && t >= santa.laughAt) {
        santa.laughed = true;
        const loud = 0.35 + 0.65 * Math.sin(t * Math.PI);
        const played = playSfxFile("laugh", clamp(loud, 0, 1));
        if (!played) synthSantaLaugh(loud);
      }
      if (!santa.dropped && t >= santa.dropAt) {
        santa.dropped = true;
        spawnFallingGift(p.x - santa.dir * 6 * p.scale, p.y + 14 * p.scale);
      }

      if (now >= santa.nextBell) {
        const pan = santa.dir === 1 ? t * 2 - 1 : 1 - t * 2;
        const loud = 0.35 + 0.65 * Math.sin(t * Math.PI);
        if (santa.bellsFile) {
          if (sfxFileFailed.bells) {
            stopSfxFile("bells");
            santa.bellsFile = false;
          } else {
            const a = sfxAudioFiles.bells;
            if (a) a.volume = clamp(loud * 0.9, 0, 1);
            santa.nextBell = now + 180;
          }
        } else if (audioReady()) {
          // Lonceng sintetis (cadangan): makin keras di tengah layar; pan mengikuti arah.
          bellStrike(pan, loud);
          if (Math.random() < 0.4) {
            setTimeout(() => bellStrike(pan, loud * 0.8), 90);
          }
          santa.nextBell = now + rand(130, 300);
        } else {
          santa.nextBell = now + 200;
        }
      }
    }

    function drawReindeer(x, y, s, phase, gallop, isLead, tint) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      const body = tint;
      const dark = "#2e2013";
      const legCol = "#3d2c1c";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Kaki dua ruas (jauh dulu, lalu dekat): sepasang depan & belakang
      // bergerak berlawanan sefase gallop; lutut menekuk dua arah.
      const legs = [
        [-17, Math.PI, true],
        [12, 0, true],
        [-11, Math.PI + 0.45, false],
        [18, 0.45, false],
      ];
      for (const [hx, off, far] of legs) {
        const ph = gallop * 2 + phase + off;
        const swing = Math.sin(ph) * 8.5;
        const lift = Math.max(0, Math.sin(ph + 0.9)) * 2.5;
        const kneeX = hx + swing * 0.42 + (hx < 0 ? 2.5 : -2);
        const kneeY = 14 - lift * 0.4;
        const hoofX = hx + swing;
        const hoofY = 23 - lift;
        ctx.strokeStyle = far ? dark : legCol;
        ctx.lineWidth = far ? 3.6 : 4.4;
        ctx.beginPath();
        ctx.moveTo(hx, 5);
        ctx.lineTo(kneeX, kneeY);
        ctx.lineTo(hoofX, hoofY);
        ctx.stroke();
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.arc(hoofX, hoofY, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Badan + bayangan perut + kilau punggung
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.beginPath();
      ctx.ellipse(0, 3.5, 22, 7, 0, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.13)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -1, 24, 9.5, 0, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      // Ekor berkibar dua helai
      const wag = Math.sin(gallop * 2 + phase) * 3;
      ctx.strokeStyle = body;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-24, -3);
      ctx.quadraticCurveTo(-31, -6 + wag, -35, -2 + wag);
      ctx.moveTo(-24, -1);
      ctx.quadraticCurveTo(-30, 1 + wag * 0.6, -33, 4 + wag * 0.8);
      ctx.stroke();

      // Leher + surai gelap di belakangnya, kepala & telinga ikut headBob gallop
      const headBob = Math.sin(gallop * 2 + phase + 0.6) * 1.2;
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(15, -4);
      ctx.lineTo(29, -19 + headBob);
      ctx.lineTo(39, -13 + headBob);
      ctx.lineTo(26, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath();
      ctx.moveTo(15, -4);
      ctx.lineTo(29, -19 + headBob);
      ctx.lineTo(33, -15 + headBob);
      ctx.lineTo(21, 1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(38, -17 + headBob, 10, 6, -0.35, 0, Math.PI * 2);
      ctx.fill();
      // Moncong lebih terang + lubang hidung
      ctx.fillStyle = "rgba(242,233,216,0.35)";
      ctx.beginPath();
      ctx.ellipse(44, -14 + headBob, 6, 4, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.arc(47.5, -13.5 + headBob, 1.1, 0, Math.PI * 2);
      ctx.fill();
      // Telinga
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(31, -20 + headBob, 4.5, 2, -0.7, 0, Math.PI * 2);
      ctx.fill();
      // Mata dengan kilau
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.arc(39, -19 + headBob, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(39.5, -19.6 + headBob, 0.55, 0, Math.PI * 2);
      ctx.fill();

      // Tanduk bercabang: yang jauh lebih gelap di belakang kepala, lalu yang dekat
      const antler = (col, ox, oy) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(34 + ox, -22 + oy + headBob);
        ctx.quadraticCurveTo(28 + ox, -31 + oy + headBob, 21 + ox, -36 + oy + headBob);
        ctx.moveTo(30 + ox, -27 + oy + headBob);
        ctx.lineTo(24 + ox, -33 + oy + headBob);
        ctx.moveTo(25 + ox, -33 + oy + headBob);
        ctx.lineTo(20 + ox, -34 + oy + headBob);
        ctx.moveTo(37 + ox, -23 + oy + headBob);
        ctx.lineTo(38 + ox, -33 + oy + headBob);
        ctx.moveTo(38 + ox, -30 + oy + headBob);
        ctx.lineTo(44 + ox, -33 + oy + headBob);
        ctx.stroke();
      };
      antler("#cbb894", -5, 2);
      antler("#eadfc4", 0, 0);

      // Hidung rusa pemimpin merah menyala lembut
      if (isLead) {
        const glow = ctx.createRadialGradient(50, -13 + headBob, 0, 50, -13 + headBob, 8);
        glow.addColorStop(0, "rgba(217,58,43,0.55)");
        glow.addColorStop(1, "rgba(217,58,43,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(50, -13 + headBob, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#d93a2b";
        ctx.beginPath();
        ctx.arc(50, -13 + headBob, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tali dada + kalung lonceng emas
      ctx.save();
      ctx.translate(16, -2);
      ctx.rotate(0.5);
      ctx.fillStyle = "#6e2a20";
      ctx.fillRect(-2, -8, 4, 16);
      ctx.restore();
      ctx.fillStyle = "#8c3226";
      ctx.fillRect(26, -11, 5, 8);
      ctx.fillStyle = "#f4b942";
      ctx.beginPath();
      ctx.arc(28.5, -1, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#8a5a1d";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(26.4, -0.4);
      ctx.lineTo(30.6, -0.4);
      ctx.stroke();
      ctx.restore();
    }

    function drawSanta(now) {
      if (santa.state !== "fly") return;
      const p = santaPos(now);
      const { x, y, scale, pitch } = p;
      const gallop = Math.sin(now * 0.011);
      const bob = Math.sin(now * 0.011) * 1.5;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(pitch * santa.dir);
      ctx.scale(santa.dir * scale, scale);

      // Tali kekang melandai dari tangan Santa ke rusa terdepan (kendur berayun)
      const sag = Math.sin(now * 0.007) * 3;
      ctx.strokeStyle = "rgba(232,220,192,0.8)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(17, -27);
      ctx.quadraticCurveTo(68, -24 + sag, 120, -19);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(17, -26);
      ctx.quadraticCurveTo(62, -16 + sag, 112, -9);
      ctx.stroke();

      // Tiga rusa: pemimpin paling besar di depan, dua lainnya makin kecil & jauh
      drawReindeer(218, -30 + bob * 0.7, 0.72, 1.4, gallop * 0.9 + 1.2, false, "#3b2a1c");
      drawReindeer(150, -16 + bob, 0.85, 0.6, gallop + 0.6, false, "#483322");
      drawReindeer(78, -2, 1, 0, gallop, true, "#58402c");

      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Lengan jauh melambai ke penonton (di belakang badan)
      ctx.save();
      ctx.translate(-4, -35);
      ctx.rotate(-0.85 + Math.sin(now * 0.0055) * 0.38);
      ctx.strokeStyle = "#a93226";
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(10, -3);
      ctx.lineTo(15, -10);
      ctx.stroke();
      ctx.fillStyle = "#f7f2e7";
      ctx.beginPath();
      ctx.arc(15.5, -11, 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Karung mainan tambatan di belakang Santa, mainan mengintip dari mulutnya
      ctx.fillStyle = "#7a5a38";
      ctx.beginPath();
      ctx.moveTo(-52, -34);
      ctx.quadraticCurveTo(-64, -26, -60, -14);
      ctx.quadraticCurveTo(-56, -4, -44, -5);
      ctx.quadraticCurveTo(-32, -6, -33, -18);
      ctx.quadraticCurveTo(-40, -30, -52, -34);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#5e4426";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-40, -30);
      ctx.quadraticCurveTo(-46, -36, -52, -33);
      ctx.stroke();
      ctx.fillStyle = "#e8a33d";
      ctx.beginPath();
      ctx.arc(-56, -32, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f2e9d8";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-59.5, -34);
      ctx.quadraticCurveTo(-56, -31, -52.5, -34);
      ctx.stroke();
      ctx.fillStyle = "#9c6b4a";
      ctx.beginPath();
      ctx.arc(-44, -34, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-48.5, -37, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-39.5, -37, 2, 0, Math.PI * 2);
      ctx.fill();

      // Kereta luncur: alas berujung melengkung ke depan + penyangga badan
      ctx.strokeStyle = "#2b2118";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-60, 10);
      ctx.quadraticCurveTo(0, 19, 42, 11);
      ctx.quadraticCurveTo(57, 7, 55, -5);
      ctx.quadraticCurveTo(54, -11, 48, -12);
      ctx.stroke();
      ctx.strokeStyle = "#8a5a1d";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-56, 13.5);
      ctx.quadraticCurveTo(0, 21.5, 40, 13.5);
      ctx.stroke();
      ctx.strokeStyle = "#5e3324";
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(-34, 0);
      ctx.lineTo(-38, 12);
      ctx.moveTo(22, 1);
      ctx.lineTo(26, 12);
      ctx.stroke();

      // Badan kereta merah dengan sandaran tinggi di belakang
      ctx.fillStyle = "#b03a2a";
      ctx.beginPath();
      ctx.moveTo(-64, -30);
      ctx.quadraticCurveTo(-67, -12, -62, 0);
      ctx.quadraticCurveTo(-40, 7, 4, 5);
      ctx.quadraticCurveTo(34, 4, 44, -4);
      ctx.quadraticCurveTo(52, -12, 46, -20);
      ctx.quadraticCurveTo(38, -12, 26, -10);
      ctx.lineTo(-44, -16);
      ctx.quadraticCurveTo(-58, -18, -60, -28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ctx.beginPath();
      ctx.moveTo(-62, -2);
      ctx.quadraticCurveTo(-40, 7, 4, 5);
      ctx.quadraticCurveTo(34, 4, 44, -4);
      ctx.lineTo(40, -1);
      ctx.quadraticCurveTo(0, 3, -58, -4);
      ctx.closePath();
      ctx.fill();
      // List emas + bintang di sisi badan, lalu kursi pengemudi
      ctx.strokeStyle = "#e8a33d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-58, -24);
      ctx.quadraticCurveTo(-10, -13, 28, -13);
      ctx.stroke();
      ctx.fillStyle = "#f4b942";
      ctx.save();
      ctx.translate(-32, -8);
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const ang = (k / 10) * Math.PI * 2 - Math.PI / 2;
        const rr = k % 2 === 0 ? 4.4 : 1.9;
        const px = Math.cos(ang) * rr;
        const py = Math.sin(ang) * rr;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = "#7c271c";
      ctx.beginPath();
      ctx.moveTo(-34, -14);
      ctx.lineTo(2, -12);
      ctx.lineTo(4, -6);
      ctx.lineTo(-32, -6);
      ctx.closePath();
      ctx.fill();

      // Kaki Santa dengan boot mengarah ke depan
      ctx.strokeStyle = "#33261a";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-4, -13);
      ctx.lineTo(13, -10);
      ctx.lineTo(21, -6);
      ctx.stroke();
      ctx.fillStyle = "#f7f2e7";
      ctx.fillRect(15, -13, 5, 6);
      ctx.fillStyle = "#1d150e";
      ctx.beginPath();
      ctx.moveTo(18, -9);
      ctx.quadraticCurveTo(28, -8, 29, -4);
      ctx.lineTo(18, -3);
      ctx.closePath();
      ctx.fill();

      // Syal hijau berkibar ke belakang searah angin
      const scarfWave = Math.sin(now * 0.011) * 3 + Math.sin(now * 0.009) * 1.5;
      ctx.fillStyle = "#38613c";
      ctx.beginPath();
      ctx.moveTo(-12, -37);
      ctx.quadraticCurveTo(-26, -35 + scarfWave, -38, -31 + scarfWave * 1.4);
      ctx.quadraticCurveTo(-27, -30 + scarfWave, -13, -31);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#38613c";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const fy = -31 + scarfWave * 1.4 + i * 1.6 - 1.6;
        ctx.moveTo(-38, fy);
        ctx.lineTo(-42, fy + 0.6);
      }
      ctx.stroke();

      // Tubuh Santa berbaju merah: punggung, perut membulat, tepi putih, sabuk
      ctx.fillStyle = "#c0392b";
      ctx.beginPath();
      ctx.moveTo(-25, -13);
      ctx.quadraticCurveTo(-29, -30, -19, -39);
      ctx.quadraticCurveTo(-8, -44, 2, -38);
      ctx.quadraticCurveTo(10, -30, 8, -18);
      ctx.quadraticCurveTo(6, -11, -4, -11);
      ctx.quadraticCurveTo(-16, -11, -25, -13);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#f7f2e7";
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(1, -38);
      ctx.quadraticCurveTo(8, -28, 6, -16);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-24, -14);
      ctx.quadraticCurveTo(-10, -10.5, 5, -12);
      ctx.stroke();
      ctx.fillStyle = "#2b2118";
      ctx.fillRect(-21, -24, 28, 5);
      ctx.strokeStyle = "#f4b942";
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-3, -24.5, 7, 6);

      // Lengan dekat memegang tali kekang
      ctx.strokeStyle = "#c0392b";
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-2, -34);
      ctx.lineTo(9, -30);
      ctx.lineTo(17, -27);
      ctx.stroke();
      ctx.fillStyle = "#f7f2e7";
      ctx.beginPath();
      ctx.arc(17.5, -27, 3.1, 0, Math.PI * 2);
      ctx.fill();

      // Kepala: wajah, pipi merona, mata, alis, kumis & janggut bergelombang
      const headY = Math.sin(now * 0.011 + 0.8) * 0.8;
      ctx.save();
      ctx.translate(0, headY);
      ctx.fillStyle = "#f2cfa4";
      ctx.beginPath();
      ctx.arc(-3, -45, 8.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e8b98a";
      ctx.beginPath();
      ctx.arc(4.6, -43.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(224,122,95,0.5)";
      ctx.beginPath();
      ctx.arc(2.5, -41.5, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2b2118";
      ctx.beginPath();
      ctx.arc(1.5, -46.5, 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f7f2e7";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-1, -49.5);
      ctx.quadraticCurveTo(2, -50.5, 4.5, -49.3);
      ctx.stroke();
      // Janggut dengan ombak animasi di tepi bawah
      const bw = Math.sin(now * 0.008) * 1.6;
      ctx.fillStyle = "#f7f2e7";
      ctx.beginPath();
      ctx.moveTo(-8, -47);
      ctx.quadraticCurveTo(5, -49, 7.5, -43);
      ctx.quadraticCurveTo(8.5, -36, 4, -31 + bw);
      ctx.quadraticCurveTo(1, -34 + bw * 0.5, -2, -30 + bw);
      ctx.quadraticCurveTo(-5, -34 + bw * 0.5, -8, -32 + bw);
      ctx.quadraticCurveTo(-10.5, -38, -8, -47);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(198,186,166,0.75)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-4, -38);
      ctx.quadraticCurveTo(-2, -35 + bw * 0.6, -3, -32 + bw);
      ctx.moveTo(2, -40);
      ctx.quadraticCurveTo(4, -37 + bw * 0.6, 3, -33 + bw);
      ctx.stroke();
      ctx.fillStyle = "#f7f2e7";
      ctx.beginPath();
      ctx.ellipse(4.5, -40.5, 4.2, 1.9, 0.35, 0, Math.PI * 2);
      ctx.fill();
      // Topi: kerucut merunduk dengan pom-pom berkibar + pita putih tebal
      const tipX = 9 + Math.sin(now * 0.0075) * 2.2;
      const tipY = -47 + Math.sin(now * 0.0095) * 1.6;
      ctx.fillStyle = "#c0392b";
      ctx.beginPath();
      ctx.moveTo(-11, -51);
      ctx.quadraticCurveTo(-8, -62, 2, -60);
      ctx.quadraticCurveTo(8, -58, tipX, tipY);
      ctx.quadraticCurveTo(4, -52, 6, -50.5);
      ctx.lineTo(-11, -50);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#f7f2e7";
      ctx.beginPath();
      ctx.ellipse(-2.5, -50.8, 10, 3.1, 0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(tipX, tipY - 0.5, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Lentera hangat berayun di depan kereta
      const swing = Math.sin(now * 0.006) * 0.18;
      ctx.save();
      ctx.translate(47, -18);
      ctx.rotate(swing);
      const flick = 0.8 + 0.2 * Math.sin(now * 0.02);
      const glow = ctx.createRadialGradient(0, 3, 0, 0, 3, 24);
      glow.addColorStop(0, `rgba(244,185,66,${0.5 * flick})`);
      glow.addColorStop(1, "rgba(244,185,66,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 3, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#2b2118";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.fillStyle = "#f4b942";
      ctx.fillRect(-3, 0, 6, 8);
      ctx.strokeRect(-3, 0, 6, 8);
      ctx.fillStyle = "#fff3d6";
      ctx.beginPath();
      ctx.ellipse(0, 4, 1.6, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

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

    // Pinus gaya spruce (seperti lukisan referensi): cabang-cabang merunduk
    // berlapis-lapis keluar dari batang — kecil & rapat di puncak, makin
    // panjang dan lebar ke bawah — dengan goresan jarum halus dan salju
    // menempel di sisi atas tiap cabang. Ukuran tiap cabang asimetris
    // deterministik (seeded) supaya pohon tidak tampak seperti segitiga.
    function drawPine(x, groundY, h, color, phase, now, snowy, c = ctx) {
      c.save();
      c.translate(x, groundY);
      c.rotate(Math.sin(now * 0.001 + phase) * 0.01 * (0.5 + wind.value));
      c.lineCap = "round";
      c.lineJoin = "round";

      // Batang meruncing ke atas (sebagian besar tertutup cabang bawah)
      c.fillStyle = "#33261a";
      c.beginPath();
      c.moveTo(-h * 0.035, 2);
      c.lineTo(-h * 0.012, -h * 0.5);
      c.lineTo(h * 0.012, -h * 0.5);
      c.lineTo(h * 0.035, 2);
      c.closePath();
      c.fill();

      const layers = 9;
      const needles = h >= 66;
      for (let i = 0; i < layers; i++) {
        const f = i / (layers - 1); // 0 di puncak -> 1 di bawah
        const y = -h * (0.94 - f * 0.74);
        const lenBase = h * (0.13 + 0.4 * Math.pow(f, 1.12));
        const thick = lenBase * 0.22 + 2;
        for (const side of [-1, 1]) {
          const seedOff = phase * 91 + i * 17 + (side > 0 ? 5 : 11);
          const len = lenBase * (0.82 + seeded(seedOff) * 0.38);
          const droop = len * (0.34 + seeded(seedOff + 3) * 0.22);
          const tipX = side * len;
          const tipY = y + droop;
          const midX = side * len * 0.52;
          const midY = y - len * 0.06 + droop * 0.25;
          // Bentuk cabang: tepi atas dari pangkal ke ujung, tepi bawah kembali
          c.beginPath();
          c.moveTo(0, y);
          c.quadraticCurveTo(midX, midY, tipX, tipY);
          c.quadraticCurveTo(side * len * 0.5, tipY + thick * 0.3, 0, y + thick);
          c.closePath();
          c.fillStyle = color;
          c.fill();
          // Bayangan di sisi bawah cabang
          c.strokeStyle = "rgba(4,18,12,0.35)";
          c.lineWidth = Math.max(1.2, thick * 0.4);
          c.beginPath();
          c.moveTo(side * len * 0.18, y + thick * 0.72);
          c.quadraticCurveTo(
            side * len * 0.55,
            tipY + thick * 0.18,
            tipX * 0.92,
            tipY + thick * 0.1
          );
          c.stroke();
          // Kilau permukaan di sisi atas (hanya bila tidak bersalju)
          if (!snowy) {
            c.strokeStyle = "rgba(168,214,188,0.12)";
            c.lineWidth = Math.max(1.4, thick * 0.35);
            c.beginPath();
            c.moveTo(side * len * 0.1, y + 1.2);
            c.quadraticCurveTo(
              side * len * 0.5,
              midY + 1.6,
              tipX * 0.8,
              tipY - thick * 0.3
            );
            c.stroke();
          }
          // Goresan jarum halus sepanjang cabang
          if (needles) {
            c.strokeStyle = "rgba(168,214,188,0.20)";
            c.lineWidth = 1.1;
            c.beginPath();
            const n = 7;
            for (let k = 0; k < n; k++) {
              const tt = 0.16 + (k / n) * 0.78;
              const mt = 1 - tt;
              const px = 2 * mt * tt * midX + tt * tt * tipX;
              const py = mt * mt * y + 2 * mt * tt * midY + tt * tt * tipY;
              const nl = (3.5 + seeded(seedOff + k * 3) * 3) * (0.7 + f * 0.5);
              c.moveTo(px, py);
              c.lineTo(px + side * nl * 0.55, py + nl * 0.85);
            }
            c.stroke();
          }
          // Salju tebal menempel di sisi atas cabang
          if (snowy) {
            c.strokeStyle = "rgba(247,242,231,0.9)";
            c.lineWidth = Math.max(1.6, thick * 0.45);
            c.beginPath();
            c.moveTo(side * len * 0.06, y + 1);
            c.quadraticCurveTo(
              midX * 0.85,
              midY + 1.5,
              tipX * 0.78,
              tipY - thick * 0.35
            );
            c.stroke();
          }
        }
      }

      // Pucuk leader tegak di puncak (+ salju bila bersalju)
      c.strokeStyle = color;
      c.lineWidth = Math.max(2, h * 0.02);
      c.beginPath();
      c.moveTo(0, -h * 0.9);
      c.lineTo(h * 0.015, -h * 1.0);
      c.stroke();
      if (snowy) {
        c.fillStyle = "rgba(247,242,231,0.95)";
        c.beginPath();
        c.ellipse(0, -h * 0.97, Math.max(2.5, h * 0.045), 2.4, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // Sprite pinus: tiap pohon digambar SEKALI ke canvas offscreen, lalu
    // per frame cukup di-blit (drawImage). Sebelumnya belasan pohon di
    // dasar halaman digambar ulang penuh tiap frame (ratusan goresan per
    // pohon) — itulah penyebab fps drop saat berada di dasar halaman.
    const pineSprites = new Map();
    function pineSprite(h, color, phase, snowy) {
      const key = color + "|" + (snowy ? 1 : 0) + "|" + h.toFixed(1) + "|" + phase.toFixed(2);
      const hit = pineSprites.get(key);
      if (hit) return hit;
      if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const halfW = Math.ceil(h * 0.72) + 6;
      const topPad = Math.ceil(h * 1.08) + 5;
      const botPad = Math.ceil(h * 0.34) + 5;
      const spr = document.createElement("canvas");
      spr.width = Math.ceil(halfW * 2 * dpr);
      spr.height = Math.ceil((topPad + botPad) * dpr);
      const sctx = spr.getContext("2d");
      if (!sctx) return null;
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // now dipilih agar sin(now * 0.001 + phase) = 0: goncangan nol di sprite.
      drawPine(halfW, topPad, h, color, phase, -phase * 1000, snowy, sctx);
      const entry = { canvas: spr, halfW, topPad, w: halfW * 2, hgt: topPad + botPad };
      if (pineSprites.size > 160) pineSprites.clear();
      pineSprites.set(key, entry);
      return entry;
    }
    function drawPineSprite(x, groundY, h, color, phase, now, snowy) {
      const spr = pineSprite(h, color, phase, snowy);
      if (!spr) {
        drawPine(x, groundY, h, color, phase, now, snowy);
        return;
      }
      ctx.save();
      ctx.translate(x, groundY);
      ctx.rotate(Math.sin(now * 0.001 + phase) * 0.01 * (0.5 + wind.value));
      ctx.drawImage(spr.canvas, -spr.halfW, -spr.topPad, spr.w, spr.hgt);
      ctx.restore();
    }

    function drawDecoratedTree(x, groundY, h, now, seedBase) {
      const phase = seedBase;
      const sway = Math.sin(now * 0.0009 + phase) * 0.008 * (0.5 + wind.value);
      const topY = groundY - h;
      const baseHalf = h * 0.35;
      const halfAt = (y) => {
        const f = clamp((y - topY) / h, 0, 1);
        return Math.max(4, f * baseHalf);
      };
      const gs = h / 190; // skala relatif untuk hiasan berukuran tetap

      // Bayangan lembut di atas salju
      ctx.fillStyle = "rgba(96,110,135,0.20)";
      ctx.beginPath();
      ctx.ellipse(x, groundY + 4, baseHalf * 1.2, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(x, groundY);
      ctx.rotate(sway);
      ctx.translate(-x, -groundY);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Batang
      ctx.fillStyle = "#3a2a1c";
      ctx.fillRect(x - h * 0.028, groundY - 13 * gs, h * 0.056, 14 * gs);

      // Empat tingkat dedaunan merunduk; salju tebal menempel di sisi cabangnya
      const tiers = [
        [0.04, 0.34],
        [0.28, 0.57],
        [0.51, 0.79],
        [0.72, 0.97],
      ];
      for (const [f0, f1] of tiers) {
        const ty = topY + h * f0;
        const by = Math.min(groundY - 3 * gs, topY + h * (f1 + 0.05));
        const hw = halfAt(by) * 1.04;
        const tierH = by - ty;
        const baseY = by - tierH * 0.08;
        const tierPath = () => {
          ctx.beginPath();
          ctx.moveTo(x, ty);
          ctx.lineTo(x + hw, baseY);
          const scallops = 4;
          for (let k = 0; k < scallops; k++) {
            const x1 = x + hw - (2 * hw * k) / scallops;
            const x2 = x + hw - (2 * hw * (k + 1)) / scallops;
            ctx.quadraticCurveTo((x1 + x2) / 2, by + tierH * 0.05, x2, baseY);
          }
          ctx.lineTo(x - hw, baseY);
          ctx.closePath();
        };
        tierPath();
        ctx.fillStyle = "#1e3d26";
        ctx.fill();
        ctx.save();
        tierPath();
        ctx.clip();
        ctx.fillStyle = "rgba(0,0,0,0.17)";
        ctx.fillRect(x - hw - 2, by - tierH * 0.3, hw * 2 + 4, tierH * 0.36);
        ctx.fillStyle = "rgba(255,255,255,0.05)";
        ctx.fillRect(x - hw - 2, ty, hw * 2 + 4, tierH * 0.3);
        ctx.restore();
        // Salju tebal di sepanjang sisi cabang (garis tebal, bukan coretan tipis)
        const snowTo = 0.6;
        ctx.strokeStyle = "rgba(247,242,231,0.95)";
        ctx.lineWidth = Math.max(2.2, hw * 0.11);
        ctx.beginPath();
        ctx.moveTo(x, ty + 2.5 * gs);
        ctx.lineTo(x - hw * snowTo, ty + (baseY - ty) * snowTo);
        ctx.moveTo(x, ty + 2.5 * gs);
        ctx.lineTo(x + hw * snowTo, ty + (baseY - ty) * snowTo);
        ctx.stroke();
      }

      // Rantai lampu: swag melengkung antar tepi cabang dengan bola lampu berkelip
      const garlandRows = [0.34, 0.57, 0.79];
      const bulbCols = ["#f4b942", "#ffd977", "#ffb35c", "#fff1cf"];
      garlandRows.forEach((f, row) => {
        const gy = topY + h * f;
        const hw = halfAt(gy) * 0.95;
        const sag = h * 0.075;
        const x0 = x - hw;
        const x1 = x + hw;
        const cxp = x;
        const cyp = gy + sag * 2;
        ctx.strokeStyle = "rgba(244,185,66,0.45)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x0, gy);
        ctx.quadraticCurveTo(cxp, cyp, x1, gy);
        ctx.stroke();
        for (let k = 1; k < 10; k++) {
          const tt = k / 10;
          const mt = 1 - tt;
          const px = mt * mt * x0 + 2 * mt * tt * cxp + tt * tt * x1;
          const py = mt * mt * gy + 2 * mt * tt * cyp + tt * tt * gy;
          const tw = 0.5 + 0.5 * Math.sin(now * 0.005 + k * 1.4 + row * 2.1 + seedBase);
          ctx.globalAlpha = 0.35 + 0.6 * tw;
          ctx.fillStyle = bulbCols[(k + row) % bulbCols.length];
          ctx.beginPath();
          ctx.arc(px, py, 2 * gs + 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.globalAlpha = 1;

      // Hiasan bola berwarna dengan titik kilau
      const ornamentColors = ["#d93a2b", "#f4b942", "#e8a33d", "#76a852", "#e8e3d3", "#7fb0c9"];
      for (let i = 0; i < 26; i++) {
        const f = 0.18 + seeded(seedBase * 31 + i * 3) * 0.74;
        const yy = topY + h * f;
        const hw = halfAt(yy) * 0.8;
        const xx = x + (seeded(seedBase * 57 + i * 7) - 0.5) * 2 * hw;
        const r = (2.2 + seeded(seedBase * 13 + i * 11) * 1.5) * gs + 0.5;
        const tw = 0.7 + 0.3 * Math.sin(now * 0.003 + i * 1.7 + seedBase);
        ctx.globalAlpha = tw;
        ctx.fillStyle = ornamentColors[i % ornamentColors.length];
        ctx.beginPath();
        ctx.arc(xx, yy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = tw * 0.85;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(xx - r * 0.32, yy - r * 0.36, r * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Kilau bintang kecil sesekali di dedaunan
      ctx.strokeStyle = "#fff3d6";
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 8; i++) {
        const f = 0.15 + seeded(seedBase * 71 + i * 5) * 0.75;
        const yy = topY + h * f;
        const hw = halfAt(yy) * 0.7;
        const xx = x + (seeded(seedBase * 97 + i * 9) - 0.5) * 2 * hw;
        const tw = Math.sin(now * 0.004 + i * 2.3 + seedBase);
        if (tw < 0.75) continue;
        const len = (3 + tw * 2.5) * gs + 1;
        ctx.globalAlpha = (tw - 0.75) * 3.2;
        ctx.beginPath();
        ctx.moveTo(xx - len, yy);
        ctx.lineTo(xx + len, yy);
        ctx.moveTo(xx, yy - len);
        ctx.lineTo(xx, yy + len);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Bintang puncak: cahaya berdenyut + sinar kilau bersilangan
      const starR = (9 + Math.sin(now * 0.003 + seedBase) * 1.2) * gs + 3;
      const starGlow = ctx.createRadialGradient(x, topY - 3, 0, x, topY - 3, starR * 3.4);
      starGlow.addColorStop(0, "rgba(244,185,66,0.5)");
      starGlow.addColorStop(1, "rgba(244,185,66,0)");
      ctx.fillStyle = starGlow;
      ctx.beginPath();
      ctx.arc(x, topY - 3, starR * 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,243,214,0.75)";
      ctx.lineWidth = 1.4;
      const ray = starR * (1.7 + 0.25 * Math.sin(now * 0.005 + seedBase));
      ctx.beginPath();
      ctx.moveTo(x - ray, topY - 3);
      ctx.lineTo(x + ray, topY - 3);
      ctx.moveTo(x, topY - 3 - ray);
      ctx.lineTo(x, topY - 3 + ray);
      ctx.stroke();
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

      // Kotak kado di kaki pohon (berskala mengikuti pohon), pita silang + simpul pita
      const gifts = [
        [-52, 15, 12, "#d93a2b"],
        [36, 13, 10, "#e8a33d"],
        [55, 10, 8, "#4f7a4a"],
      ];
      for (const [gx0, gw0, gh0, gc] of gifts) {
        const gw = gw0 * gs;
        const gh = gh0 * gs;
        const gx = x + gx0 * gs;
        ctx.fillStyle = "rgba(96,110,135,0.25)";
        ctx.beginPath();
        ctx.ellipse(gx, groundY + 1.5, gw * 0.62, 2.2 * gs + 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = gc;
        ctx.fillRect(gx - gw / 2, groundY - gh, gw, gh);
        ctx.strokeStyle = "rgba(242,233,216,0.9)";
        ctx.lineWidth = 1.3 * gs + 0.4;
        ctx.beginPath();
        ctx.moveTo(gx, groundY - gh);
        ctx.lineTo(gx, groundY);
        ctx.moveTo(gx - gw / 2, groundY - gh / 2);
        ctx.lineTo(gx + gw / 2, groundY - gh / 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(242,233,216,0.95)";
        ctx.save();
        ctx.translate(gx, groundY - gh);
        ctx.rotate(0.5);
        ctx.beginPath();
        ctx.ellipse(-2.4 * gs, 0, 2.6 * gs + 0.5, 1.4 * gs + 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.translate(gx, groundY - gh);
        ctx.rotate(-0.5);
        ctx.beginPath();
        ctx.ellipse(2.4 * gs, 0, 2.6 * gs + 0.5, 1.4 * gs + 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    // ---------------- kado Santa yang jatuh ke dasar halaman ----------------
    let fallingGifts = [];
    let landedGifts = [];

    function spawnFallingGift(sx, syScreen) {
      fallingGifts.push({
        x: sx + rand(-12, 12),
        yDoc: syScreen + window.scrollY + 12,
        vy: rand(0.25, 0.55),
        term: rand(1.25, 1.65),
        phase: rand(0, Math.PI * 2),
        s: rand(13, 17),
        color: pick(["#c0392b", "#e8a33d", "#4f7a4a", "#7a4a8c", "#2e6f8e"]),
        ribbon: pick(["#f2e9d8", "#f4b942", "#e8a33d"]),
        landed: false,
      });
    }

    function updateGifts(dt, now) {
      if (!fallingGifts.length) return;
      for (const g of fallingGifts) {
        if (g.landed) continue;
        // Parasut mengembangkan kecepatan terminal yang pelan + oleng tertiup angin
        g.vy = Math.min(g.vy + 0.02 * dt, g.term);
        g.yDoc += g.vy * dt;
        g.x += (Math.sin(now * 0.0018 + g.phase) * 0.45 + wind.value * 0.18) * dt;
        const gy = frontHillDocY(g.x);
        if (g.yDoc >= gy) {
          g.yDoc = gy;
          g.landed = true;
          landedGifts.push(g);
        }
      }
      fallingGifts = fallingGifts.filter((g) => !g.landed);
      if (landedGifts.length > 14) landedGifts.splice(0, landedGifts.length - 14);
    }

    // Kotak kado dengan pita silang (dipakai kado jatuh maupun yang sudah mendarat)
    function drawGiftBox(x, yBase, s, color, ribbon, bow) {
      const bw = s;
      const bh = s * 0.78;
      ctx.fillStyle = color;
      ctx.fillRect(x - bw / 2, yBase - bh, bw, bh);
      ctx.fillStyle = "rgba(0,0,0,0.14)";
      ctx.fillRect(x - bw / 2, yBase - bh * 0.3, bw, bh * 0.3);
      ctx.strokeStyle = ribbon;
      ctx.lineWidth = Math.max(1.4, s * 0.12);
      ctx.beginPath();
      ctx.moveTo(x, yBase - bh);
      ctx.lineTo(x, yBase);
      ctx.moveTo(x - bw / 2, yBase - bh * 0.5);
      ctx.lineTo(x + bw / 2, yBase - bh * 0.5);
      ctx.stroke();
      if (bow) {
        ctx.fillStyle = ribbon;
        ctx.save();
        ctx.translate(x, yBase - bh);
        ctx.rotate(0.55);
        ctx.beginPath();
        ctx.ellipse(-s * 0.16, 0, s * 0.17, s * 0.09, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(-1.1);
        ctx.beginPath();
        ctx.ellipse(s * 0.16, 0, s * 0.17, s * 0.09, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // Debu salju di atas tutup kado
      ctx.fillStyle = "rgba(247,242,231,0.85)";
      ctx.beginPath();
      ctx.ellipse(x, yBase - bh + 1, bw * 0.32, Math.max(1.2, s * 0.08), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Menggambar semua kado: yang sudah mendarat di salju dasar (koordinat
    // dokumen -> layar) lalu yang masih jatuh dengan parasut.
    function drawGifts(now) {
      for (const g of landedGifts) {
        const sy = g.yDoc - window.scrollY;
        if (sy < -40 || sy > H + 40) continue;
        ctx.fillStyle = "rgba(96,110,135,0.22)";
        ctx.beginPath();
        ctx.ellipse(g.x, sy + 2, g.s * 0.62, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        drawGiftBox(g.x, sy, g.s, g.color, g.ribbon, true);
      }
      for (const g of fallingGifts) {
        const sy = g.yDoc - window.scrollY;
        if (sy < -90 || sy > H + 40) continue;
        const rot = Math.sin(now * 0.002 + g.phase) * 0.13;
        const canopyR = g.s * 0.95;
        const stringLen = g.s * 1.75;
        ctx.save();
        ctx.translate(g.x, sy);
        ctx.rotate(rot);
        // Parasut belang warna kado
        for (let k = 0; k < 4; k++) {
          const a0 = Math.PI + (k * Math.PI) / 4;
          const a1 = a0 + Math.PI / 4;
          ctx.beginPath();
          ctx.moveTo(0, -stringLen);
          ctx.arc(0, -stringLen, canopyR, a0, a1);
          ctx.closePath();
          ctx.fillStyle = k % 2 === 0 ? g.color : "#f7f2e7";
          ctx.fill();
        }
        ctx.strokeStyle = "rgba(242,233,216,0.8)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-canopyR * 0.92, -stringLen + 2);
        ctx.lineTo(-g.s / 2, -g.s * 0.78);
        ctx.moveTo(canopyR * 0.92, -stringLen + 2);
        ctx.lineTo(g.s / 2, -g.s * 0.78);
        ctx.moveTo(0, -stringLen - canopyR * 0.6);
        ctx.lineTo(0, -g.s * 0.78);
        ctx.stroke();
        drawGiftBox(0, 0, g.s, g.color, g.ribbon, true);
        ctx.restore();
      }
    }

    // Bukit salju + hutan pinus + dua pohon natal besar di DASAR HALAMAN.
    // groundY dihitung dari jarak viewport ke dasar dokumen (distToBottom):
    // saat tepat di dasar halaman groundY = H - 10 (seluruh dasar terlihat utuh);
    // makin jauh dari dasar, groundY makin ke bawah layar sampai tak terlihat.
    const FRONT_HILL = { liftA: 5, liftB: 6, phase: 4.1 };
    function hillLineY(x, groundY, liftA, liftB, phase) {
      return (
        groundY -
        liftA -
        liftB * Math.sin(x * 0.004 + phase) -
        liftB * 0.5 * Math.sin(x * 0.011 + phase * 2)
      );
    }
    function frontHillDocY(x) {
      const docBase = (cachedDocHeight || document.documentElement.scrollHeight) - 10;
      return hillLineY(x, docBase, FRONT_HILL.liftA, FRONT_HILL.liftB, FRONT_HILL.phase);
    }

    function drawPageBottomScenery(now) {
      const docH = cachedDocHeight || document.documentElement.scrollHeight;
      const distToBottom = docH - window.scrollY - H;
      if (distToBottom > 360 || distToBottom < -120) return;
      const groundY = H + distToBottom - 10;

      const hillPath = (liftA, liftB, phase) => {
        ctx.beginPath();
        ctx.moveTo(-24, groundY + 60);
        for (let x = -24; x <= W + 24; x += 30) {
          ctx.lineTo(x, hillLineY(x, groundY, liftA, liftB, phase));
        }
        ctx.lineTo(W + 24, groundY + 60);
        ctx.closePath();
      };

      // Lapisan bukit belakang (siluet hijau gelap)
      ctx.fillStyle = "#262019";
      hillPath(16, 9, 1.7);
      ctx.fill();

      // Hutan pinus belakang
      const backSpacing = 54;
      const backCount = Math.ceil(W / backSpacing) + 2;
      for (let i = 0; i < backCount; i++) {
        const x = i * backSpacing + seeded(i * 13) * 26 - 20;
        const h = 44 + seeded(i * 29) * 58;
        drawPineSprite(x, groundY + 4, h, "#234237", i * 1.31, now, false);
      }

      // Bukit depan BERSALJU (palet selaras salju di panel: putih -> krem)
      const snowGrad = ctx.createLinearGradient(0, groundY - 26, 0, groundY + 60);
      snowGrad.addColorStop(0, "#fdfaf1");
      snowGrad.addColorStop(0.35, "#f6efe0");
      snowGrad.addColorStop(1, "#e2d4b8");
      ctx.fillStyle = snowGrad;
      hillPath(FRONT_HILL.liftA, FRONT_HILL.liftB, FRONT_HILL.phase);
      ctx.fill();
      ctx.strokeStyle = "rgba(122,106,78,0.28)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = -24; x <= W + 24; x += 30) {
        const y =
          hillLineY(x, groundY, FRONT_HILL.liftA, FRONT_HILL.liftB, FRONT_HILL.phase) + 2.5;
        if (x === -24) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Glitter berkelip di atas salju dasar
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < 70; i++) {
        const tw = 0.5 + 0.5 * Math.sin(now * 0.004 + i * 2.39);
        if (tw < 0.72) continue;
        const sx = seeded(i * 3.71) * W;
        const sy =
          hillLineY(sx, groundY, FRONT_HILL.liftA, FRONT_HILL.liftB, FRONT_HILL.phase) +
          4 +
          seeded(i * 9.13) * 18;
        ctx.globalAlpha = (tw - 0.72) * 2.6;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Barisan pinus depan (sedikit lebih besar, berujung salju)
      const frontSpacing = 96;
      const frontCount = Math.ceil(W / frontSpacing) + 2;
      for (let i = 0; i < frontCount; i++) {
        const x = i * frontSpacing + seeded(i * 41 + 7) * 40 - 16;
        if (W > 700 && ((x > 40 && x < 190) || (x > W - 190 && x < W - 40))) continue;
        const h = 66 + seeded(i * 53 + 3) * 64;
        drawPineSprite(x, groundY + 6, h, "#1a3a2a", i * 2.17, now, true);
      }

      // Dua pohon natal besar di sudut bawah halaman
      const small = W < 640;
      const treeScale = small ? 0.55 : 1;
      drawDecoratedTree(small ? 46 : 78, groundY + 8, 190 * treeScale, now, 2.3);
      drawDecoratedTree(W - (small ? 46 : 78), groundY + 8, 168 * treeScale, now, 5.1);

      // Kado yang mendarat digambar kemudian oleh drawGifts (di depan salju panel).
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
      // Bayangan mungil di atas salju panel + gundukan pangkal yang menyatu
      ctx.fillStyle = "rgba(74,60,38,0.13)";
      ctx.beginPath();
      ctx.ellipse(x, surf + 2, radii[0] * scales[0] * 1.15, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(246,239,224,0.85)";
      ctx.beginPath();
      ctx.ellipse(x, surf + 1, radii[0] * scales[0] * 1.3, 3.2, 0, 0, Math.PI * 2);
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
        const grad = ctx.createRadialGradient(x - r * 0.32, centers[i] - r * 0.42, r * 0.12, x, centers[i], r * 1.12);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.55, "#f8f2e3");
        grad.addColorStop(0.85, "#f0e7d0");
        grad.addColorStop(1, "#e6dabd");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(x, centers[i], r, r * squash(scales[i]), 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glitter berkelip di permukaan bola (selaras kilau salju panel)
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      for (let i = 0; i < 3; i++) {
        if (scales[i] < 0.3) continue;
        for (let k = 0; k < 3; k++) {
          const ang = -2.2 + seeded(snowman.phase * 10 + i * 7 + k * 3) * 1.6;
          const rr = radii[i] * scales[i] * (0.45 + seeded(i * 13 + k * 5) * 0.4);
          const px = x + Math.cos(ang) * rr;
          const py = centers[i] + Math.sin(ang) * rr * squash(scales[i]);
          if (Math.sin(now * 0.003 + snowman.phase + i * 2 + k * 1.7) > 0.9) {
            ctx.beginPath();
            ctx.arc(px, py, 1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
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

      // Kunci langit ke viewport live: di browser mobile ukuran viewport
      // berubah saat scroll (toolbar tampil/sembunyi) dan event resize
      // bisa terlewat — bila berubah, samakan ukuran canvas sekarang juga.
      // Sekalian ukur posisi canvas di layar: bila browser menggeser
      // canvas fixed mengikuti scroll (rect.top/left != 0, mis. WebView
      // lama), gambar digeser balik lewat driftX/driftY di bawah supaya
      // bulan, Milky Way, lampu, dan Santa tetap diam di posisi layar.
      if (window.scrollY !== lastScrollY) {
        lastScrollY = window.scrollY;
        if (window.innerWidth !== W || window.innerHeight !== H) scheduleResize();
        const rect = canvas.getBoundingClientRect();
        driftX = -rect.left;
        driftY = -rect.top;
      }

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
      updateGifts(dt, now);
      checkTouchCollapses();

      ctx.clearRect(0, 0, W, H);
      ctx.save();
      if (driftX || driftY) ctx.translate(driftX, driftY);
      drawStars(now);
      drawMilkyWay(now);
      drawMoon();
      drawClouds();
      drawMeteors();
      drawFireworks(now);
      drawPageBottomScenery(now);
      drawStringLights(now);
      for (const cap of caps) drawCap(cap, now);
      drawSnowman(now);
      // Kado (yang jatuh maupun sudah mendarat) digambar di depan tumpukan
      // salju; Santa paling depan di antara semua elemen dunia.
      drawGifts(now);
      drawSanta(now);
      drawFlakes();
      drawChunks();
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
      // Klik pada tumpukan salju tetap meruntuhkannya. Kembang api tidak
      // lagi dipicu oleh sentuhan/klik layar — hanya muncul otomatis.
      collapseAt(e.clientX, e.clientY);
    }

    resize();
    raf = requestAnimationFrame(frame);

    const observer = new MutationObserver(queueRefresh);
    observer.observe(document.body, { childList: true, subtree: true });

    window.addEventListener("resize", scheduleResize);
    // Browser mobile mengubah viewport visual saat toolbar tampil/sembunyi
    // ketika scroll; samakan ukuran canvas supaya langit (bulan/awan/Santa)
    // tidak tampak bergeser mengikuti scroll.
    if (window.visualViewport && typeof window.visualViewport.addEventListener === "function") {
      window.visualViewport.addEventListener("resize", scheduleResize);
    }
    window.addEventListener("scroll", queueRefresh, { passive: true });
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);
    window.addEventListener("click", onClick);
    const unlockAudio = () => {
      ensureAudio();
      unlockSfxFiles();
    };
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
      if (resizeTimer) clearTimeout(resizeTimer);
      stopSfxFile("bells");
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", scheduleResize);
      if (window.visualViewport && typeof window.visualViewport.removeEventListener === "function") {
        window.visualViewport.removeEventListener("resize", scheduleResize);
      }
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
    </>
  );
}
