import { buildSystemPrompt, buildRevisionSystemPrompt, validateConfig, sanitizeConfig } from "@/lib/prompt";
import {
  getAIProvider,
  resolveModel,
  generateText,
  extractJsonText,
  validateCustomBaseUrl,
  AIProviderError,
} from "@/lib/aiProviders";

// Website ini TIDAK menyediakan API key server. Generate selalu memakai
// API key milik pengguna sendiri (BYOK) yang dikirim lewat body request
// ini. Key hanya dipakai sekali buat memanggil provider pilihan user,
// lalu dibuang — tidak disimpan, tidak di-log, dan tidak diteruskan ke
// mana pun selain endpoint provider tersebut.
function requireUserApiKey(bodyApiKey, providerLabel) {
  const key = typeof bodyApiKey === "string" ? bodyApiKey.trim() : "";
  if (!key) {
    throw new AIProviderError(
      `API key wajib diisi. Website ini tidak menyediakan API key — tempel API key ${providerLabel} milikmu sendiri di bagian "API key kamu sendiri".`,
      400
    );
  }
  if (key.length > 512) {
    throw new AIProviderError("API key terlalu panjang (maks 512 karakter)", 400);
  }
  return key;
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

  // Revisi blueprint yang sudah ada (mode lanjutan setelah generate):
  // klien mengirim baseConfig = blueprint saat ini + prompt = instruksi ubahnya.
  const baseConfig =
    body?.baseConfig && typeof body.baseConfig === "object" ? body.baseConfig : null;
  if (baseConfig) {
    const baseError = validateConfig(baseConfig);
    if (baseError) {
      return Response.json(
        { error: `Blueprint saat ini tidak valid untuk direvisi: ${baseError}` },
        { status: 400 }
      );
    }
    if (JSON.stringify(baseConfig).length > 60000) {
      return Response.json({ error: "Blueprint saat ini terlalu besar untuk direvisi" }, { status: 400 });
    }
  }

  const provider = getAIProvider(body?.provider);

  let apiKey;
  let model;
  try {
    apiKey = requireUserApiKey(body?.apiKey, provider.label);
    model = resolveModel(provider, body?.model);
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
      systemPrompt: baseConfig
        ? buildRevisionSystemPrompt(mode, baseConfig)
        : buildSystemPrompt(mode),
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
      usingOwnKey: true,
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
