// Penyimpanan token setup di Supabase (Postgres via REST/PostgREST).
//
// SERVER-ONLY: file ini memakai service role key — jangan pernah diimpor
// dari komponen klien. Tabel `autosetup_tokens` RLS-nya aktif tanpa policy
// publik, jadi hanya key server ini yang bisa membaca/menulis.
//
// Env yang dibutuhkan (di Vercel): SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.

export const TOKEN_TTL_SECONDS = 60 * 30; // token hidup 30 menit

const TABLE = "autosetup_tokens";

function supabaseConfig() {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).replace(/\/+$/, "");
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "";
  if (!url || !key) {
    throw new Error(
      "Env SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diset di server"
    );
  }
  return { url, key };
}

async function sbFetch(path, { method = "GET", prefer, body } = {}) {
  const { url, key } = supabaseConfig();
  const res = await fetch(`${url}/rest/v1/${TABLE}${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Supabase ${method} gagal (HTTP ${res.status}): ${text.slice(0, 300)}`
    );
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function qs(params) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) u.set(k, v);
  return `?${u.toString()}`;
}

// Simpan config baru di bawah token + status awal "waiting" dalam satu baris.
// Opsi eksekusi (mode preview/apply, notifyOwnerDm, wipeRoles) ikut disimpan
// dan dibaca bot saat claim — lihat sanitizeTokenOptions di route POST setup.
// Mengembalikan { status, expiresAt }.
export async function createToken(token, config, options = {}) {
  const now = Date.now();
  const status = { state: "waiting", createdAt: now, updatedAt: now };
  const expiresAt = new Date(now + TOKEN_TTL_SECONDS * 1000).toISOString();

  // Bersih-bersih best-effort: hapus baris yang sudah kedaluwarsa > 1 hari.
  sbFetch(
    qs({ expires_at: `lt.${new Date(now - 86400000).toISOString()}` }),
    { method: "DELETE" }
  ).catch(() => {});

  await sbFetch("", {
    method: "POST",
    prefer: "return=minimal",
    body: { token, config, status, options, expires_at: expiresAt },
  });
  return { status, expiresAt };
}

// Status live token, atau null bila token tidak ada / sudah kedaluwarsa.
export async function getStatus(token) {
  const rows = await sbFetch(
    qs({
      token: `eq.${token}`,
      expires_at: `gt.${new Date().toISOString()}`,
      select: "status",
    })
  );
  return rows?.[0]?.status ?? null;
}

// Timpa status token. Mengembalikan baris terbaru, atau null bila token
// tidak ada / sudah kedaluwarsa.
export async function updateStatus(token, status) {
  const rows = await sbFetch(
    qs({
      token: `eq.${token}`,
      expires_at: `gt.${new Date().toISOString()}`,
      select: "token,status",
    }),
    {
      method: "PATCH",
      prefer: "return=representation",
      body: { status },
    }
  );
  return rows?.[0] ?? null;
}

// Ambil config SEKALI PAKAI untuk bot: tandai consumed_at dan — bila status
// masih "waiting" — majukan ke "running", semua dalam satu PATCH bersyarat
// (consumed_at masih null) sehingga dua pengambilan bersamaan tidak bisa
// sama-sama berhasil. Mengembalikan { config, options }, atau null bila token tidak
// ditemukan / sudah kedaluwarsa / sudah pernah diambil.
export async function claimTokenConfig(token) {
  const nowIso = new Date().toISOString();
  const rows = await sbFetch(
    qs({
      token: `eq.${token}`,
      expires_at: `gt.${nowIso}`,
      select: "config,status,consumed_at,options",
    })
  );
  const row = rows?.[0];
  if (!row || row.consumed_at) return null;

  const status =
    row.status && typeof row.status === "object" ? row.status : {};
  const isWaiting = !status.state || status.state === "waiting";
  const body = { consumed_at: nowIso };
  if (isWaiting) {
    body.status = {
      ...status,
      state: "running",
      startedAt: status.startedAt || Date.now(),
      updatedAt: Date.now(),
    };
  }

  const updated = await sbFetch(
    qs({
      token: `eq.${token}`,
      consumed_at: "is.null",
      expires_at: `gt.${nowIso}`,
      select: "config,options",
    }),
    { method: "PATCH", prefer: "return=representation", body }
  );
  if (!updated?.length) return null; // kalah balapan: sudah diambil proses lain
  return { config: updated[0].config, options: updated[0].options ?? {} };
}
