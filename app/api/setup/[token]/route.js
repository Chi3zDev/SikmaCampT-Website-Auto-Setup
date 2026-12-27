import { redis, TOKEN_TTL_SECONDS } from "@/lib/redis";

export async function GET(req, { params }) {
  // Lapisan proteksi tambahan: bot wajib kirim header x-bot-secret yang cocok
  // dengan env AUTOSETUP_BOT_SECRET. Set env yang sama di web (Vercel) dan di bot.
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

  const key = `autosetup:${token}`;
  const raw = await redis.get(key);

  if (!raw) {
    return Response.json({ error: "Token tidak ditemukan atau sudah kedaluwarsa" }, { status: 404 });
  }

  // One-time use: langsung hapus setelah diambil bot
  await redis.del(key);

  // Tandai status "running" untuk panel token di website. Best-effort:
  // kegagalan di sini tidak boleh menggagalkan pengiriman config ke bot.
  try {
    const statusKey = `autosetup:${token}:status`;
    const rawStatus = await redis.get(statusKey);
    const status = typeof rawStatus === "string" ? JSON.parse(rawStatus) : rawStatus;
    if (!status || status.state === "waiting") {
      await redis.set(
        statusKey,
        JSON.stringify({
          ...(status || {}),
          state: "running",
          startedAt: status?.startedAt || Date.now(),
          updatedAt: Date.now(),
        }),
        { ex: TOKEN_TTL_SECONDS }
      );
    }
  } catch {
    // abaikan — status bersifat informatif
  }

  const config = typeof raw === "string" ? JSON.parse(raw) : raw;
  return Response.json({ config });
}
