// Minta bot berhenti di tengah jalan — dipanggil browser pemilik token
// (token adalah kredensialnya, sama seperti endpoint status GET).
//
// Bot memeriksa flag `cancelRequested` pada status token di antara
// langkah-langkah setup (lewat GET /api/setup/[token]/status) dan berhenti
// dengan rapi pada pemeriksaan berikutnya. Endpoint ini hanya menandai
// permintaan; penghentian aktual dilakukan bot.

import { getStatus, updateStatus } from "@/lib/tokenStore";

const TERMINAL_STATES = new Set(["done", "failed"]);

export async function POST(req, { params }) {
  const { token } = params;
  if (!token || token.length > 64) {
    return Response.json({ error: "Token tidak valid" }, { status: 400 });
  }

  let existing;
  try {
    existing = await getStatus(token);
  } catch (err) {
    console.error("Gagal membaca status token dari Supabase:", err);
    return Response.json(
      { error: "Penyimpanan token sedang bermasalah di server. Coba lagi sebentar lagi." },
      { status: 502 }
    );
  }

  if (!existing) {
    return Response.json(
      { error: "Status token tidak ditemukan atau sudah kedaluwarsa" },
      { status: 404 }
    );
  }
  if (TERMINAL_STATES.has(existing.state)) {
    return Response.json({ error: "Setup sudah selesai, tidak ada yang bisa dihentikan" }, { status: 409 });
  }

  try {
    const updated = await updateStatus(token, {
      ...existing,
      cancelRequested: true,
      updatedAt: Date.now(),
    });
    if (!updated) {
      return Response.json(
        { error: "Status token tidak ditemukan atau sudah kedaluwarsa" },
        { status: 404 }
      );
    }
  } catch (err) {
    console.error("Gagal menulis permintaan stop ke Supabase:", err);
    return Response.json(
      { error: "Penyimpanan token sedang bermasalah di server. Coba lagi sebentar lagi." },
      { status: 502 }
    );
  }

  return Response.json({ ok: true, cancelRequested: true });
}
