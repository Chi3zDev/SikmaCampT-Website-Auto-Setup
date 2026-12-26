// Provider AI yang bisa dipakai buat generate blueprint.
//
// Website ini tidak punya API key server. Semua generate WAJIB memakai
// API key milik pengguna sendiri (BYOK) yang dikirim per-request dari
// browser: dipakai sekali buat memanggil provider, lalu dibuang —
// tidak disimpan di server, tidak ikut masuk token/Redis, tidak di-log.
//
// File ini dipakai client (daftar provider/model di UI) DAN server
// (route /api/generate). Jangan taruh secret apa pun di sini.

export const AI_PROVIDERS = [
  {
    id: "gemini",
    label: "Gemini (Google AI)",
    kind: "gemini",
    getKeyUrl: "https://aistudio.google.com/apikey",
    getKeyLabel: "aistudio.google.com/apikey",
    // Per Desember 2026: lini utama adalah Gemini 4 (Hydrogen adalah penerus
    // lini Flash, Neon versi cepatnya). Seri 2.5 sudah deprecated dan
    // 2.0 dimatikan, jadi tidak lagi ditawarkan di sini.
    defaultModel: "gemini-4-hydrogen",
    models: [
      { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (penerus Flash)" },
      { id: "gemini-4-neon", label: "Gemini 4 Neon (cepat)" },
      { id: "gemini-4-carbon", label: "Gemini 4 Carbon (paling pintar)" },
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (murah)" },
      { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash" },
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (paling hemat)" },
    ],
  },
  {
    id: "openai",
    label: "ChatGPT (OpenAI)",
    kind: "openai",
    baseUrl: "https://api.openai.com/v1",
    getKeyUrl: "https://platform.openai.com/api-keys",
    getKeyLabel: "platform.openai.com/api-keys",
    // GPT-5 / GPT-5 mini / o3 dimatikan 11 Des 2026; penggantinya lini GPT-6.
    // Semua model di bawah mendukung endpoint Chat Completions yang kita pakai
    // (model "Pro"/Codex yang khusus Responses API sengaja tidak ditawarkan).
    defaultModel: "gpt-6.1-terra",
    models: [
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol (flagship)" },
      { id: "gpt-6.1-terra", label: "GPT-6.1 Terra (seimbang, pengganti seri mini)" },
      { id: "gpt-6-luna", label: "GPT-6 Luna (paling hemat)" },
      { id: "gpt-5.4", label: "GPT-5.4" },
      { id: "gpt-5.4-mini", label: "GPT-5.4 mini" },
    ],
  },
  {
    id: "anthropic",
    label: "Claude (Anthropic)",
    kind: "anthropic",
    getKeyUrl: "https://console.anthropic.com/settings/keys",
    getKeyLabel: "console.anthropic.com (Settings → API Keys)",
    // Claude Sonnet 4.5 retired 30 Nov 2026 — lini sekarang seri 5.x.
    defaultModel: "claude-sonnet-5-6",
    models: [
      { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (cepat & hemat)" },
      { id: "claude-opus-5-6", label: "Claude Opus 5.6 (paling pintar)" },
      { id: "claude-fable-5-2", label: "Claude Fable 5.2 (reasoning panjang)" },
    ],
  },
  {
    id: "groq",
    label: "Groq (LLM super cepat)",
    kind: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    getKeyUrl: "https://console.groq.com/keys",
    getKeyLabel: "console.groq.com/keys",
    // Llama 3.3 70B / 3.1 8B / Qwen3 32B dimatikan Groq di 2026; pengganti
    // resminya GPT-OSS. Qwen3.8 27B adalah penerus Qwen3.6 27B.
    defaultModel: "openai/gpt-oss-120b",
    models: [
      { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B (pengganti Llama 3.3 70B)" },
      { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B (cepat & hemat, pengganti Llama 3.1 8B)" },
      { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B (preview)" },
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter (banyak model, satu key)",
    kind: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    getKeyUrl: "https://openrouter.ai/keys",
    getKeyLabel: "openrouter.ai/keys",
    defaultModel: "openai/gpt-6-luna",
    models: [
      { id: "openai/gpt-6-luna", label: "OpenAI GPT-6 Luna (hemat)" },
      { id: "openai/gpt-6.2-sol", label: "OpenAI GPT-6.2 Sol" },
      { id: "google/gemini-4-neon", label: "Google Gemini 4 Neon" },
      { id: "google/gemini-4-carbon", label: "Google Gemini 4 Carbon" },
      { id: "anthropic/claude-sonnet-5-6", label: "Anthropic Claude Sonnet 5.6" },
      { id: "deepseek/deepseek-v4.1-flash-1214", label: "DeepSeek V4.1 Flash 1214" },
    ],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    kind: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    getKeyUrl: "https://platform.deepseek.com/api_keys",
    getKeyLabel: "platform.deepseek.com/api_keys",
    // deepseek-chat / deepseek-reasoner dimatikan 24 Jul 2026. Model saat ini
    // adalah V4.1 Flash; mode thinking sekarang diatur parameter, bukan nama
    // model, jadi cukup pakai deepseek-flash.
    defaultModel: "deepseek-flash",
    models: [
      { id: "deepseek-flash", label: "DeepSeek V4.1 Flash (model saat ini)" },
      { id: "deepseek-v4-pro", label: "DeepSeek V4 Pro (sedang difase-out ke Flash)" },
    ],
  },
  {
    id: "custom",
    label: "Custom (endpoint OpenAI-compatible)",
    kind: "openai",
    getKeyUrl: "",
    getKeyLabel: "",
    defaultModel: "",
    models: [],
    custom: true,
  },
];

export function getAIProvider(id) {
  return AI_PROVIDERS.find((p) => p.id === id) || AI_PROVIDERS[0];
}

const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._\-:/+]{0,99}$/;

export function isValidModelId(model) {
  return typeof model === "string" && MODEL_RE.test(model.trim());
}

// Model-model yang sudah retired/dimatikan providernya, beserta penggantinya.
// Penting buat pengguna lama yang nama modelnya masih tersimpan di browser:
// diarahkan ke pengganti resmi alih-alih error "model not found".
const RETIRED_MODEL_REPLACEMENTS = {
  // Gemini (reroute resmi Google per 1 Des 2026)
  "gemini-2.5-flash": "gemini-3.5-flash-lite",
  "gemini-2.5-pro": "gemini-3.8-flash",
  "gemini-2.0-flash": "gemini-3.8-flash",
  "gemini-3.6-flash-preview": "gemini-4-hydrogen",
  // OpenAI (shutdown 11 Des 2026)
  "gpt-5": "gpt-6.2-sol",
  "gpt-5-mini": "gpt-6.1-terra",
  "gpt-5-nano": "gpt-6-luna",
  "gpt-5-pro": "gpt-6.2-sol",
  o3: "gpt-6.2-sol",
  "o3-pro": "gpt-6.2-sol",
  "o4-mini": "gpt-6.1-terra",
  "gpt-4o": "gpt-6.1-terra",
  "gpt-4o-mini": "gpt-6-luna",
  "gpt-4.1": "gpt-6.1-terra",
  "gpt-4.1-mini": "gpt-6-luna",
  // Anthropic
  "claude-3-5-sonnet-latest": "claude-sonnet-5-6",
  "claude-3-5-haiku-latest": "claude-haiku-5-5",
  "claude-3-5-sonnet-20241022": "claude-sonnet-5-6",
  "claude-3-5-haiku-20241022": "claude-haiku-5-5",
  // Groq (shutdown 2026)
  "llama-3.3-70b-versatile": "openai/gpt-oss-120b",
  "llama-3.1-8b-instant": "openai/gpt-oss-20b",
  "qwen/qwen3-32b": "openai/gpt-oss-120b",
  "qwen/qwen3.6-27b": "qwen/qwen3.8-27b",
  "deepseek-r1-distill-llama-70b": "openai/gpt-oss-120b",
  // DeepSeek (legacy dimatikan 24 Jul 2026)
  "deepseek-chat": "deepseek-flash",
  "deepseek-reasoner": "deepseek-flash",
  "deepseek-v4-flash": "deepseek-flash",
  "deepseek-v4-flash-vision-exp": "deepseek-flash",
};

const RETIRED_PREFIX_REPLACEMENTS = [
  ["claude-sonnet-4-5", "claude-sonnet-5-6"],
  ["claude-sonnet-4-", "claude-sonnet-5-6"],
  ["claude-haiku-4-5", "claude-haiku-5-5"],
  ["claude-opus-4-", "claude-opus-5-6"],
  ["gpt-5-2025", "gpt-6.2-sol"],
  ["gpt-5-mini-2025", "gpt-6.1-terra"],
  ["gpt-5-nano-2025", "gpt-6-luna"],
];

export function replacementForRetiredModel(model) {
  const m = (model || "").trim();
  if (RETIRED_MODEL_REPLACEMENTS[m]) return RETIRED_MODEL_REPLACEMENTS[m];
  for (const [prefix, replacement] of RETIRED_PREFIX_REPLACEMENTS) {
    if (m.startsWith(prefix)) return replacement;
  }
  return null;
}

// Model yang diminta user kalau valid, selain itu fallback ke default provider.
// Buat provider custom, model wajib diisi user (tidak ada default yang masuk akal).
export function resolveModel(provider, requested) {
  const model = (requested || "").trim();
  const retiredReplacement = replacementForRetiredModel(model);
  if (retiredReplacement) return retiredReplacement;
  if (isValidModelId(model)) return model;
  if (provider.defaultModel) return provider.defaultModel;
  throw new AIProviderError(
    `Model untuk ${provider.label} wajib diisi (misal nama model dari provider kamu).`,
    400
  );
}

export class AIProviderError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = "AIProviderError";
    this.status = status;
  }
}

// Ambil JSON dari balasan model yang kadang masih dibungkus code fence
// ```json ... ``` atau diselipkan teks sebelum/sesudahnya.
export function extractJsonText(text) {
  if (!text || !String(text).trim()) {
    throw new AIProviderError("AI membalas kosong, coba generate ulang", 502);
  }
  const raw = String(text).trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidates = [];
  if (fenced) candidates.push(fenced[1]);
  candidates.push(raw);
  const firstBrace = raw.indexOf("{");
  const lastBrace = raw.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(raw.slice(firstBrace, lastBrace + 1));
  }
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // coba kandidat berikutnya
    }
  }
  throw new AIProviderError(
    "AI mengembalikan format yang tidak bisa dibaca, coba generate ulang atau ganti model",
    502
  );
}

// --- Validasi Base URL buat provider custom -------------------------------
// Base URL berasal dari browser user, jadi ini permukaan SSRF: server tidak
// boleh bisa disuruh nge-fetch alamat internal (localhost/metadata cloud/IP
// privat). Karena itu: wajib https, port 443 saja, tanpa kredensial di URL,
// dan host/IP privat ditolak.

function isPrivateOrReservedIp(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  // IPv6
  if (host.includes(":")) {
    if (host === "::1" || host === "::") return true;
    if (/^fe[89ab]/.test(host)) return true; // fe80::/10 link-local
    if (/^f[cd]/.test(host)) return true; // fc00::/7 unique-local
    const mapped = host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateOrReservedIp(mapped[1]);
    return false;
  }

  // IPv4 (URL parser WHATWG juga menormalkan bentuk aneh kayak 2130706433
  // atau 0x7f000001 jadi dotted-quad, jadi cek di sini cukup).
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = m.slice(1).map(Number);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local + metadata 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  if (a >= 224) return true; // multicast/reserved
  return false;
}

export function validateCustomBaseUrl(raw) {
  const value = (raw || "").trim();
  if (!value) {
    throw new AIProviderError("Base URL wajib diisi untuk provider custom", 400);
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new AIProviderError("Base URL custom tidak valid (harus URL lengkap, contoh https://api.contoh.com/v1)", 400);
  }
  if (url.protocol !== "https:") {
    throw new AIProviderError("Base URL custom harus pakai https://", 400);
  }
  if (url.username || url.password) {
    throw new AIProviderError("Base URL custom tidak boleh mengandung username/password", 400);
  }
  if (url.port && url.port !== "443") {
    throw new AIProviderError("Base URL custom hanya boleh di port 443 (tanpa port juga boleh)", 400);
  }
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new AIProviderError("Base URL custom tidak boleh menunjuk ke localhost/alamat internal", 400);
  }
  if (isPrivateOrReservedIp(host)) {
    throw new AIProviderError("Base URL custom tidak boleh menunjuk ke alamat IP privat/internal", 400);
  }
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.origin}${path === "/" ? "" : path}`;
}

// --- Pemanggilan provider ---------------------------------------------------

async function fetchWithTimeout(url, options, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function upstreamErrorMessage(res) {
  try {
    const data = await res.json();
    const msg =
      data?.error?.message || data?.error?.string || data?.message || data?.detail || "";
    return typeof msg === "string" ? msg.slice(0, 200) : "";
  } catch {
    return "";
  }
}

function throwForStatus(provider, model, status, upstreamMsg) {
  if (status === 401 || status === 403) {
    // Sengaja tidak menampilkan detail key apa pun — cukup arahkan user mengecek key-nya.
    throw new AIProviderError(
      `API key ${provider.label} ditolak (${status}). Cek lagi key-nya: pastikan benar, aktif, dan punya saldo/kuota di provider tersebut.`,
      400
    );
  }
  if (status === 404) {
    throw new AIProviderError(
      `Model "${model}" tidak ditemukan atau tidak tersedia untuk key kamu di ${provider.label}. Pilih model lain atau isi nama model yang benar.`,
      400
    );
  }
  if (status === 429) {
    throw new AIProviderError(
      `Kuota/rate limit ${provider.label} sedang habis atau terlalu sering dipanggil. Tunggu sebentar atau ganti model/provider.`,
      429
    );
  }
  throw new AIProviderError(
    `${provider.label} lagi error (status ${status})${upstreamMsg ? `: ${upstreamMsg}` : ""}. Coba lagi sebentar lagi.`,
    502
  );
}

async function callGemini({ provider, model, apiKey, systemPrompt, userPrompt }) {
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.7 },
      }),
    }
  );
  if (!res.ok) throwForStatus(provider, model, res.status, await upstreamErrorMessage(res));
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p?.text || "").join("");
}

async function callAnthropic({ provider, model, apiKey, systemPrompt, userPrompt }) {
  const res = await fetchWithTimeout("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
  });
  if (!res.ok) throwForStatus(provider, model, res.status, await upstreamErrorMessage(res));
  const data = await res.json();
  const blocks = Array.isArray(data?.content) ? data.content : [];
  return blocks
    .filter((b) => b?.type === "text")
    .map((b) => b.text || "")
    .join("");
}

async function callOpenAICompatible({ provider, model, apiKey, baseUrl, systemPrompt, userPrompt }) {
  const base = (baseUrl || provider.baseUrl || "").replace(/\/+$/, "");
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider.id === "openrouter") headers["X-Title"] = "SikmaCampT Autosetup";
  const res = await fetchWithTimeout(`${base}/chat/completions`, {
    method: "POST",
    headers,
    // response_format sengaja tidak dipaksa: tidak semua model/endpoint
    // OpenAI-compatible mendukungnya. Prompt sudah memaksa JSON-only dan
    // extractJsonText() membersihkan sisanya.
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });
  if (!res.ok) throwForStatus(provider, model, res.status, await upstreamErrorMessage(res));
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => part?.text || part?.content || "").join("");
  }
  return "";
}

// Panggil provider yang dipilih dan kembalikan teks mentah balasannya.
// apiKey di sini SELALU sudah final (milik pengguna sendiri — resolusinya
// di route handler). Fungsi ini tidak me-log key.
export async function generateText({ provider, model, apiKey, baseUrl, systemPrompt, userPrompt }) {
  const resolvedBaseUrl = provider.custom ? validateCustomBaseUrl(baseUrl) : baseUrl;
  const args = { provider, model, apiKey, baseUrl: resolvedBaseUrl, systemPrompt, userPrompt };
  try {
    switch (provider.kind) {
      case "gemini":
        return await callGemini(args);
      case "anthropic":
        return await callAnthropic(args);
      case "openai":
        return await callOpenAICompatible(args);
      default:
        throw new AIProviderError(`Provider "${provider.id}" tidak dikenal`, 400);
    }
  } catch (err) {
    if (err instanceof AIProviderError) throw err;
    if (err?.name === "AbortError") {
      throw new AIProviderError(
        `Permintaan ke ${provider.label} timeout (45 detik). Provider-nya lagi lambat, coba generate ulang atau ganti model.`,
        504
      );
    }
    throw new AIProviderError(
      `Tidak bisa menghubungi ${provider.label}. Cek koneksi internet kamu lalu coba lagi.`,
      502
    );
  }
}
