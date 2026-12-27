import { claimTokenConfig } from "@/lib/tokenStore";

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

  let config;
  try {
    // One-time use + transisi status "running" ditangani claimTokenConfig.
    config = await claimTokenConfig(token);
  } catch (err) {
    console.error("Gagal membaca token dari Supabase:", err);
    return Response.json(
      { error: "Penyimpanan token sedang bermasalah di server. Coba lagi sebentar lagi." },
      { status: 502 }
    );
  }

  if (!config) {
    return Response.json({ error: "Token tidak ditemukan atau sudah kedaluwarsa" }, { status: 404 });
  }

  return Response.json({ config });
}
