// Status setup live per token — dipakai panel token di website.
// Disimpan sebagai kolom jsonb `status` pada baris token di Supabase
// (tabel autosetup_tokens, lihat lib/tokenStore.js).
//
// GET  /api/setup/[token]/status  — dibaca browser pemilik token (token
//      adalah kredensialnya, sama seperti token-box yang ditampilkan).
//      Membalas { state, summary?, error?, createdAt, startedAt?, updatedAt }.
// POST /api/setup/[token]/status  — hanya bot (header x-bot-secret, sama
//      seperti GET config). Body: { state, summary?, error? } dengan
//      state salah satu dari "running" | "done" | "failed".
//      summary opsional: { roles, categories, channels, wiped } (number).
//      error wajib untuk state "failed". Status final (done/failed) tidak
//      bisa ditimpa lagi (409).

import { getStatus, updateStatus } from "@/lib/tokenStore";

const TERMINAL_STATES = new Set(["done", "failed"]);
const ALLOWED_STATES = new Set(["running", "done", "failed"]);
const STORE_ERROR = "Penyimpanan token sedang bermasalah di server. Coba lagi sebentar lagi.";

// Langkah-langkah setup per item dari bot (status live yang rinci).
// Setiap kiriman menggantikan daftar sebelumnya secara utuh — bot selalu
// mengirim daftar lengkap terbaru, bukan potongan.
const STEP_STATES = new Set(["pending", "running", "done", "failed", "skipped"]);

function cleanSteps(v) {
  if (!Array.isArray(v)) return undefined;
  const out = [];
  for (const s of v.slice(0, 200)) {
    if (!s || typeof s !== "object") continue;
    const label = typeof s.label === "string" ? s.label.trim().slice(0, 120) : "";
    if (!label) continue;
    const detail = typeof s.detail === "string" ? s.detail.trim().slice(0, 200) : "";
    out.push({
      label,
      state: STEP_STATES.has(s.state) ? s.state : "pending",
      ...(detail ? { detail } : {}),
    });
  }
  return out.length ? out : undefined;
}

function cleanCount(v) {
  return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : undefined;
}

export async function GET(req, { params }) {
  const { token } = params;
  if (!token || token.length > 64) {
    return Response.json({ error: "Token tidak valid" }, { status: 400 });
  }

  let status;
  try {
    status = await getStatus(token);
  } catch (err) {
    console.error("Gagal membaca status token dari Supabase:", err);
    return Response.json({ error: STORE_ERROR }, { status: 502 });
  }

  if (!status) {
    return Response.json(
      { error: "Status token tidak ditemukan atau sudah kedaluwarsa" },
      { status: 404 }
    );
  }
  return Response.json(status);
}

export async function POST(req, { params }) {
  // Lapisan proteksi yang sama dengan pengambilan config: bot wajib kirim
  // header x-bot-secret yang cocok dengan env AUTOSETUP_BOT_SECRET.
  const expectedSecret = process.env.AUTOSETUP_BOT_SECRET;
  if (expectedSecret) {
    const givenSecret = req.headers.get("x-bot-secret");
    if (givenSecret !== expectedSecret) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const { token } = params;
  if (!token || token.length > 64) {
    return Response.json({ error: "Token tidak valid" }, { status: 400 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Body tidak valid" }, { status: 400 });
  }

  const state = body?.state;
  if (!ALLOWED_STATES.has(state)) {
    return Response.json(
      { error: 'state harus salah satu dari "running", "done", "failed"' },
      { status: 400 }
    );
  }

  const errorText = typeof body?.error === "string" ? body.error.trim().slice(0, 500) : "";
  if (state === "failed" && !errorText) {
    return Response.json({ error: 'state "failed" wajib menyertakan field error' }, { status: 400 });
  }

  let existing;
  try {
    existing = await getStatus(token);
  } catch (err) {
    console.error("Gagal membaca status token dari Supabase:", err);
    return Response.json({ error: STORE_ERROR }, { status: 502 });
  }
  if (!existing) {
    return Response.json(
      { error: "Status token tidak ditemukan atau sudah kedaluwarsa" },
      { status: 404 }
    );
  }
  if (TERMINAL_STATES.has(existing?.state)) {
    return Response.json({ error: "Status sudah final" }, { status: 409 });
  }

  const rawSummary = body?.summary && typeof body.summary === "object" ? body.summary : null;
  const summary = rawSummary
    ? {
        roles: cleanCount(rawSummary.roles),
        categories: cleanCount(rawSummary.categories),
        channels: cleanCount(rawSummary.channels),
        wiped: cleanCount(rawSummary.wiped),
        rolesWiped: cleanCount(rawSummary.rolesWiped),
      }
    : undefined;

  const steps = cleanSteps(body?.steps);

  const now = Date.now();
  const next = {
    ...(existing || {}),
    state,
    ...(steps ? { steps } : {}),
    updatedAt: now,
    ...(state === "running" ? { startedAt: existing?.startedAt || now } : {}),
    ...(summary ? { summary } : {}),
    ...(errorText ? { error: errorText } : {}),
  };

  try {
    const updated = await updateStatus(token, next);
    if (!updated) {
      return Response.json(
        { error: "Status token tidak ditemukan atau sudah kedaluwarsa" },
        { status: 404 }
      );
    }
  } catch (err) {
    console.error("Gagal menulis status token ke Supabase:", err);
    return Response.json({ error: STORE_ERROR }, { status: 502 });
  }
  return Response.json({ ok: true, status: next });
}
