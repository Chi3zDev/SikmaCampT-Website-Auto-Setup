// Status setup live per token — dipakai panel token di website.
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

import { redis, TOKEN_TTL_SECONDS } from "@/lib/redis";

const TERMINAL_STATES = new Set(["done", "failed"]);
const ALLOWED_STATES = new Set(["running", "done", "failed"]);

function statusKey(token) {
  return `autosetup:${token}:status`;
}

function parseStatus(raw) {
  if (!raw) return null;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
}

function cleanCount(v) {
  return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : undefined;
}

export async function GET(req, { params }) {
  const { token } = params;
  if (!token || token.length > 64) {
    return Response.json({ error: "Token tidak valid" }, { status: 400 });
  }

  const status = parseStatus(await redis.get(statusKey(token)));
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

  const key = statusKey(token);
  const existing = parseStatus(await redis.get(key));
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
      }
    : undefined;

  const now = Date.now();
  const next = {
    ...(existing || {}),
    state,
    updatedAt: now,
    ...(state === "running" ? { startedAt: existing?.startedAt || now } : {}),
    ...(summary ? { summary } : {}),
    ...(errorText ? { error: errorText } : {}),
  };

  await redis.set(key, JSON.stringify(next), { ex: TOKEN_TTL_SECONDS });
  return Response.json({ ok: true, status: next });
}
