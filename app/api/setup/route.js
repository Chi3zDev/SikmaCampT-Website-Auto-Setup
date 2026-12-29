import { nanoid } from "nanoid";
import { createToken, TOKEN_TTL_SECONDS } from "@/lib/tokenStore";
import { validateConfig } from "@/lib/prompt";
import { dedupeStyledName } from "@/lib/textStyle";

// Opsi eksekusi token dari panel "Opsi eksekusi" di website. Semua opsional
// dengan default aman; nilai di luar whitelist dibuang di sini (server-side).
// - mode: "apply" (eksekusi betulan) | "preview" (dry-run: bot hanya melapor)
// - notifyOwnerDm: bot memberi tahu owner server progres setup lewat DM
// - wipeRoles: "exceptBot" (hapus semua role lama kecuali role bot) | "keep"
function sanitizeTokenOptions(input) {
  const o = input && typeof input === "object" ? input : {};
  return {
    mode: o.mode === "preview" ? "preview" : "apply",
    notifyOwnerDm: o.notifyOwnerDm !== false,
    wipeRoles: o.wipeRoles === "keep" ? "keep" : "exceptBot",
  };
}

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Body tidak valid" }, { status: 400 });
  }

  // Config yang masuk ke sini sudah distyle di browser (emoji + pemisah sudah
  // ditempel). Sebagai pengaman terakhir, buang emoji dobel kalau ada yang
  // lolos (misal kiriman lama dari cache browser sebelum fix emoji-dobel).
  const rawConfig = body?.config;
  const config =
    rawConfig && typeof rawConfig === "object"
      ? {
          ...rawConfig,
          categories: (rawConfig.categories || []).map((cat) => ({
            ...cat,
            name: cat.name ? dedupeStyledName(cat.name) : cat.name,
            channels: (cat.channels || []).map((ch) => ({
              ...ch,
              name: ch?.name ? dedupeStyledName(ch.name) : ch?.name,
            })),
          })),
        }
      : rawConfig;

  const validationError = validateConfig(config);
  if (validationError) {
    return Response.json({ error: validationError }, { status: 400 });
  }

  const token = nanoid(10);

  try {
    // Config + status awal ("waiting") tersimpan atomik dalam satu baris
    // di Supabase — tidak ada lagi penulisan kedua yang bisa gagal di tengah.
    await createToken(token, config, sanitizeTokenOptions(body?.options));
  } catch (err) {
    console.error("Gagal menyimpan token ke Supabase:", err);
    return Response.json(
      { error: "Penyimpanan token sedang bermasalah di server. Coba lagi sebentar lagi." },
      { status: 502 }
    );
  }

  return Response.json({
    token,
    expiresInMinutes: TOKEN_TTL_SECONDS / 60,
  });
}
