import { nanoid } from "nanoid";
import { redis, TOKEN_TTL_SECONDS } from "@/lib/redis";
import { validateConfig } from "@/lib/prompt";
import { dedupeStyledName } from "@/lib/textStyle";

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
    await redis.set(`autosetup:${token}`, JSON.stringify(config), {
      ex: TOKEN_TTL_SECONDS,
    });
  } catch (err) {
    console.error("Gagal menyimpan config token ke Redis:", err);
    return Response.json(
      { error: "Penyimpanan token sedang bermasalah di server. Coba lagi sebentar lagi." },
      { status: 502 }
    );
  }

  // Status awal untuk panel token di website (status setup live). Bot akan
  // memperbaruinya lewat POST /api/setup/[token]/status saat setup berjalan.
  // Best-effort: kegagalan menulis status TIDAK boleh menggagalkan token —
  // status hanya informatif, sedangkan token adalah jalur kritisnya.
  try {
    await redis.set(
      `autosetup:${token}:status`,
      JSON.stringify({ state: "waiting", createdAt: Date.now(), updatedAt: Date.now() }),
      { ex: TOKEN_TTL_SECONDS }
    );
  } catch (err) {
    console.error("Gagal menulis status awal token:", err);
  }

  return Response.json({
    token,
    expiresInMinutes: TOKEN_TTL_SECONDS / 60,
  });
}
