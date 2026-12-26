import { buildSystemPrompt, validateConfig, sanitizeConfig } from "@/lib/prompt";
import {
  getAIProvider,
  resolveModel,
  generateText,
  extractJsonText,
  validateCustomBaseUrl,
  AIProviderError,
} from "@/lib/aiProviders";

// Resolve API key yang dipakai untuk satu request:
//  1. Key milik user sendiri (BYOK) dari body — hanya dipakai request ini.
//  2. Server key dari env sesuai provider (GEMINI_API_KEY, OPENAI_API_KEY, dst).
// Key user TIDAK disimpan, tidak di-log, dan tidak diteruskan ke mana pun
// selain endpoint provider yang dipilih user.
function resolveApiKey(provider, bodyApiKey) {
  const userKey = typeof bodyApiKey === "string" ? bodyApiKey.trim() : "";
  if (userKey) {
    if (userKey.length > 512) {
      throw new AIProviderError("API key terlalu panjang (maks 512 karakter)", 400);
    }
    return { apiKey: userKey, usingOwnKey: true };
  }
  const serverKey = provider.envKey ? (process.env[provider.envKey] || "").trim() : "";
  if (serverKey) return { apiKey: serverKey, usingOwnKey: false };
  return { apiKey: null, usingOwnKey: false };
}

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Body tidak valid" }, { status: 400 });
  }

  const prompt = (body?.prompt || "").trim();
  const mode = body?.mode === "full" ? "full" : "basic";
  if (!prompt) {
    return Response.json({ error: "Deskripsi server tidak boleh kosong" }, { status: 400 });
  }
  if (prompt.length > 2000) {
    return Response.json({ error: "Deskripsi terlalu panjang (maks 2000 karakter)" }, { status: 400 });
  }

  const provider = getAIProvider(body?.provider);
  const hasOwnProviderChoice = typeof body?.provider === "string" && body.provider !== "";

  let apiKey;
  let usingOwnKey;
  let model;
  try {
    ({ apiKey, usingOwnKey } = resolveApiKey(provider, body?.apiKey));
    model = resolveModel(provider, body?.model);
    if (!apiKey) {
      // Provider custom memang tidak punya server key; provider lain berarti
      // env-nya belum diset pemilik website.
      return Response.json(
        {
          error: provider.custom
            ? "Isi API key kamu dulu di bagian \"API key sendiri\" (provider custom tidak punya key server)."
            : !hasOwnProviderChoice
              ? `Tidak ada API key yang tersedia. Isi API key ${provider.label} kamu sendiri di website, atau set ${provider.envKey} di server.`
              : `Server tidak punya ${provider.envKey} untuk ${provider.label}, dan kamu belum mengisi API key sendiri. Isi key kamu di bagian "API key sendiri" atau pilih provider lain.`,
        },
        { status: 400 }
      );
    }
  } catch (err) {
    if (err instanceof AIProviderError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }

  // Base URL custom (kalau ada) divalidasi di sini juga supaya error SSRF
  // muncul sebagai 400 yang jelas, bukan error fetch yang membingungkan.
  let baseUrl = provider.custom ? body?.baseUrl : provider.baseUrl;
  if (provider.custom) {
    try {
      baseUrl = validateCustomBaseUrl(body?.baseUrl);
    } catch (err) {
      if (err instanceof AIProviderError) {
        return Response.json({ error: err.message }, { status: err.status });
      }
      throw err;
    }
  }

  try {
    const text = await generateText({
      provider,
      model,
      apiKey,
      baseUrl,
      systemPrompt: buildSystemPrompt(mode),
      userPrompt: prompt,
    });

    const config = sanitizeConfig(extractJsonText(text));

    const validationError = validateConfig(config);
    if (validationError) {
      return Response.json({ error: `Hasil AI tidak valid: ${validationError}` }, { status: 502 });
    }

    return Response.json({
      config,
      provider: provider.id,
      providerLabel: provider.label,
      model,
      usingOwnKey,
    });
  } catch (err) {
    if (err instanceof AIProviderError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    // Jangan pernah membocorkan isi request (termasuk API key user) ke log.
    console.error("generate gagal:", err?.name || "unknown error");
    return Response.json({ error: `Gagal menghubungi ${provider.label}` }, { status: 502 });
  }
}
