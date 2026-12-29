"use client";

import { useEffect, useRef, useState } from "react";

// Efek Tahun Baru 2027 — HANYA kembang api.
//
// Sesuai permintaan terakhir, tampilan sengaja dibuat bersih: tidak ada
// bulan, bintang/Milky Way, awan, meteor, angin, lampu tali, banner
// hitung mundur, skyline kota, confetti, balon, maupun sparkles. Semua
// sistem dekoratif lain sudah dihapus dari komponen ini.
//
// Yang tersisa hanya kembang api otomatis 6 jenis (peony, chrysanthemum,
// willow, crackle, ring, palm) dengan fisika partikelnya masing-masing.
// Bunyi letusan disintesis WebAudio (tanpa file suara) dan baru aktif
// setelah pengguna pertama kali berinteraksi dengan halaman, mengikuti
// kebijakan autoplay browser. Klik layar TIDAK memicu kembang api.
//
// Canvas dirender fixed dengan pointer-events: none (di globals.css),
// jadi tidak pernah menghalangi klik UI.
const FIREWORK_TYPES = ["peony", "chrysanthemum", "willow", "crackle", "ring", "palm"];
const SPARK_COLORS = ["#f4b942", "#e4572e", "#f2e9d8", "#8fb573", "#e8a33d", "#fff3d6", "#ff7a66", "#d93a2b"];
const MAX_SPARKS = 1100;
const MAX_ROCKETS = 4;

function rand(a, b) {
  return a + Math.random() * (b - a);
}
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export default function NewYearEffects() {
  const canvasRef = useRef(null);
  const [enabled, setEnabled] = useState(true);

  // Sekali saat mount: hormati prefers-reduced-motion sistem operasi.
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
    let W = window.innerWidth;
    let H = window.innerHeight;
    const DPR = Math.min(2, window.devicePixelRatio || 1);
    let rockets = [];
    let sparks = [];
    let lastType = "";
    let nextLaunch = performance.now() + 600;

    function resize() {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    resize();

    // ---------------- kembang api ----------------

    function launchFirework() {
      // Hindari jenis yang sama dua kali berturut-turut supaya variasinya terasa.
      let type = pick(FIREWORK_TYPES);
      if (type === lastType) type = pick(FIREWORK_TYPES);
      lastType = type;

      const x = rand(W * 0.1, W * 0.9);
      const ty = clamp(rand(H * 0.12, H * 0.44), 72, H * 0.6);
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
      if (sparks.length > MAX_SPARKS) sparks.splice(0, sparks.length - MAX_SPARKS);
      playExplosionSound(rk.type);
    }

    function pushSpark(s) {
      if (sparks.length < MAX_SPARKS) sparks.push(s);
    }

    function updateFireworks(dt) {
      for (let i = rockets.length - 1; i >= 0; i--) {
        const rk = rockets[i];
        rk.y += rk.vy * dt;
        rk.vy += 0.13 * dt;
        if (Math.random() < 0.6) {
          pushSpark({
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
        if (s.trail && Math.random() < s.trail) {
          pushSpark({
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
            for (let k = 0; k < 2; k++) {
              pushSpark({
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

    function drawFireworks() {
      ctx.clearRect(0, 0, W, H);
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
      for (let i = 0; i < 30; i++) {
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

    // ---------------- loop utama ----------------

    function frame(now) {
      const dt = clamp((now - last) / 16.667, 0, 3);
      last = now;

      if (!document.hidden) {
        if (now >= nextLaunch && rockets.length < MAX_ROCKETS) {
          launchFirework();
          // Desktop sedikit lebih rapat daripada mobile, tapi tetap lega.
          nextLaunch = now + (W < 640 ? rand(1300, 2200) : rand(1000, 1800));
        }
        updateFireworks(dt);
      } else {
        // Tab tersembunyi: jangan menumpuk jadwal peluncuran.
        nextLaunch = now + 800;
      }

      drawFireworks();
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const unlockAudio = () => ensureAudio();
    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("keydown", unlockAudio);
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
      if (audioCtx) audioCtx.close().catch(() => {});
    };
  }, [enabled]);

  if (!enabled) return null;
  return <canvas ref={canvasRef} className="newyear-canvas" aria-hidden="true" />;
}
