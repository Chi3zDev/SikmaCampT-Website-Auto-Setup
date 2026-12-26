"use client";

import { useState, useMemo, useEffect } from "react";
import { FONT_STYLES, CONNECTOR_STYLES, applyStyle } from "@/lib/textStyle";
import { recommendBots } from "@/lib/botRecommendations";
import { AI_PROVIDERS, getAIProvider } from "@/lib/aiProviders";
import ChristmasEffects from "@/app/components/ChristmasEffects";

const CUSTOM_MODEL = "__custom__";
const BYOK_STORAGE_KEY = "autosetup:byok:v1";

const CHANNEL_TYPE_LABEL = {
  text: "#",
  voice: "))",
  announcement: "!",
  forum: "◆",
};

const SETUP_MODES = [
  { id: "basic", label: "Basic", desc: "Channel, role, dan permission role saja." },
  { id: "full", label: "Full", desc: "Tambah permission per-channel, slowmode, dan channel privat otomatis." },
];

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState("basic");
  const [config, setConfig] = useState(null); // config mentah dari AI, gak berubah
  const [fontStyleId, setFontStyleId] = useState("normal");
  const [connectorStyleId, setConnectorStyleId] = useState("none");
  const [token, setToken] = useState(null);
  const [expiresInMinutes, setExpiresInMinutes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  // --- API key milik pengguna (wajib) ---
  // Website tidak menyediakan API key. Key hanya tersimpan di localStorage
  // browser ini (kalau user mencentang "ingat") dan hanya dikirim ke server
  // saat generate — tidak pernah disimpan server / ikut ke token.
  const [providerId, setProviderId] = useState(AI_PROVIDERS[0].id);
  const [modelChoice, setModelChoice] = useState(AI_PROVIDERS[0].defaultModel);
  const [customModel, setCustomModel] = useState("");
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [rememberKey, setRememberKey] = useState(true);
  const [byokLoaded, setByokLoaded] = useState(false);
  const [lastUsed, setLastUsed] = useState(null);

  const provider = useMemo(() => getAIProvider(providerId), [providerId]);
  const effectiveModel = modelChoice === CUSTOM_MODEL ? customModel.trim() : modelChoice;
  const hasKey = apiKey.trim().length > 0;
  const customReady = !provider.custom || (customBaseUrl.trim().length > 0 && effectiveModel.length > 0);
  const generateReady = prompt.trim().length > 0 && hasKey && effectiveModel && customReady;

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(BYOK_STORAGE_KEY) || "null");
      if (saved && typeof saved === "object") {
        const p = getAIProvider(saved.providerId);
        if (saved.providerId && AI_PROVIDERS.some((x) => x.id === saved.providerId)) {
          setProviderId(saved.providerId);
          setModelChoice(saved.modelChoice || p.defaultModel || CUSTOM_MODEL);
        }
        if (typeof saved.customModel === "string") setCustomModel(saved.customModel);
        if (typeof saved.customBaseUrl === "string") setCustomBaseUrl(saved.customBaseUrl);
        if (typeof saved.apiKey === "string") setApiKey(saved.apiKey);
        if (typeof saved.rememberKey === "boolean") setRememberKey(saved.rememberKey);
      }
    } catch {
      // localStorage tidak tersedia / isinya rusak — pakai default
    }
    setByokLoaded(true);
  }, []);

  useEffect(() => {
    if (!byokLoaded) return;
    try {
      if (rememberKey) {
        window.localStorage.setItem(
          BYOK_STORAGE_KEY,
          JSON.stringify({ providerId, modelChoice, customModel, customBaseUrl, apiKey, rememberKey })
        );
      } else {
        window.localStorage.removeItem(BYOK_STORAGE_KEY);
      }
    } catch {
      // abaikan — key tetap dipakai untuk sesi ini saja
    }
  }, [byokLoaded, rememberKey, providerId, modelChoice, customModel, customBaseUrl, apiKey]);

  function handleProviderChange(id) {
    const p = getAIProvider(id);
    setProviderId(id);
    setLastUsed(null);
    setModelChoice(p.custom ? CUSTOM_MODEL : p.defaultModel);
  }

  function handleClearKey() {
    setApiKey("");
    setShowKey(false);
  }

  const styledConfig = useMemo(
    () => applyStyle(config, fontStyleId, connectorStyleId),
    [config, fontStyleId, connectorStyleId]
  );

  const recommendedBots = useMemo(() => (config ? recommendBots(prompt) : []), [config, prompt]);

  async function handleGenerate() {
    setError("");
    setToken(null);

    if (!hasKey) {
      setError(
        "API key wajib diisi. Website ini tidak menyediakan API key — tempel key milikmu sendiri di langkah 02."
      );
      return;
    }
    if (provider.custom && !customBaseUrl.trim()) {
      setError("Untuk provider custom, Base URL wajib diisi dulu (contoh: https://api.contoh.com/v1).");
      return;
    }
    if (!effectiveModel) {
      setError("Nama model wajib diisi dulu.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          mode,
          provider: providerId,
          model: effectiveModel,
          // Provider custom: base URL dari user. Provider lain: server yang menentukan.
          ...(provider.custom ? { baseUrl: customBaseUrl.trim() } : {}),
          apiKey: apiKey.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal generate, coba lagi");
        setConfig(null);
        setLastUsed(null);
      } else {
        setConfig(data.config);
        setLastUsed({
          providerLabel: data.providerLabel || provider.label,
          model: data.model || effectiveModel,
        });
      }
    } catch {
      setError("Gagal menghubungi server");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm() {
    setError("");
    setConfirming(true);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: styledConfig }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal membuat token");
      } else {
        setToken(data.token);
        setExpiresInMinutes(data.expiresInMinutes);
      }
    } catch {
      setError("Gagal menghubungi server");
    } finally {
      setConfirming(false);
    }
  }

  function handleCopy() {
    if (!token) return;
    navigator.clipboard?.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <>
      <ChristmasEffects />
      <main className="wrap">
        <div className="head-row">
          <div className="eyebrow">Autosetup — Bengkel blueprint Discord</div>
          <div className="stamp">Edisi Natal</div>
        </div>
        <h1>Ceritakan servermu. Bot kami yang membangunnya.</h1>
        <p className="sub">
          Tulis gambaran server Discord yang kamu mau. AI menyusun rancangan category, channel, dan
          role-nya. Kalau cocok, kamu dapat token — jalankan <code>/autosetup</code> di server
          tujuanmu untuk eksekusi.
        </p>

        <div className="panel">
          <div className="step-head">
            <span className="step-no">01</span>
            <span className="step-title">Mode setup</span>
          </div>
          <div className="btn-row" style={{ marginTop: 0, marginBottom: 16 }}>
            {SETUP_MODES.map((m) => (
              <button
                key={m.id}
                className={mode === m.id ? "primary" : "ghost"}
                onClick={() => setMode(m.id)}
                type="button"
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className="hint" style={{ marginTop: -8, marginBottom: 0 }}>
            {SETUP_MODES.find((m) => m.id === mode)?.desc}
          </p>

          <div className="step-head step-gap">
            <span className="step-no">02</span>
            <span className="step-title">API key kamu sendiri</span>
          </div>
          <p className="hint" style={{ marginTop: 0 }}>
            Website ini <strong>tidak menyediakan API key</strong>. Generate selalu memakai key
            milikmu sendiri, jadi kuota dan biaya tercatat di akun provider kamu, bukan di sini.
            Pilih provider dan modelnya — misalnya ChatGPT (OpenAI) atau Gemini. Key hanya dikirim
            ke server <strong>saat kamu klik generate</strong>, dipakai sekali buat memanggil
            provider pilihanmu, lalu dibuang: tidak disimpan di server, tidak ikut masuk token,
            dan tidak ditulis ke log.
          </p>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="ai-provider">
                Provider AI <span className="req">wajib</span>
              </label>
              <select
                id="ai-provider"
                value={providerId}
                onChange={(e) => handleProviderChange(e.target.value)}
              >
                {AI_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="ai-model">
                Model <span className="req">wajib</span>
              </label>
              <select id="ai-model" value={modelChoice} onChange={(e) => setModelChoice(e.target.value)}>
                {provider.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
                <option value={CUSTOM_MODEL}>Model lain (ketik manual)…</option>
              </select>
            </div>
          </div>

          {modelChoice === CUSTOM_MODEL && (
            <div className="field">
              <label htmlFor="ai-custom-model">
                Nama model manual <span className="req">wajib</span>
              </label>
              <input
                id="ai-custom-model"
                type="text"
                placeholder={
                  provider.custom
                    ? "Contoh: gpt-4o-mini, llama-3.3-70b-versatile, atau nama model dari provider kamu"
                    : "Ketik nama model persis dari provider (misal model keluaran terbaru)"
                }
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          )}

          {provider.custom && (
            <div className="field">
              <label htmlFor="ai-base-url">
                Base URL endpoint (OpenAI-compatible) <span className="req">wajib</span>
              </label>
              <input
                id="ai-base-url"
                type="text"
                placeholder="https://api.contoh.com/v1"
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <p className="hint" style={{ marginTop: 8 }}>
                Wajib https:// dan tanpa port selain 443. Endpoint <code>/chat/completions</code> akan
                ditempel otomatis di belakangnya. Alamat localhost/IP privat ditolak server demi keamanan.
              </p>
            </div>
          )}

          <div className="field">
            <label htmlFor="ai-api-key">
              API key {provider.label} <span className="req">wajib</span>
            </label>
            <div className="key-row">
              <input
                id="ai-api-key"
                type={showKey ? "text" : "password"}
                placeholder={`Tempel API key ${provider.label} milikmu`}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                required
              />
              <button type="button" className="ghost" onClick={() => setShowKey((v) => !v)}>
                {showKey ? "Sembunyikan" : "Lihat"}
              </button>
              {apiKey && (
                <button type="button" className="ghost" onClick={handleClearKey}>
                  Hapus
                </button>
              )}
            </div>
            <label className="check-row" htmlFor="ai-remember-key">
              <input
                id="ai-remember-key"
                type="checkbox"
                checked={rememberKey}
                onChange={(e) => setRememberKey(e.target.checked)}
              />
              <span>
                Ingat di browser ini saja (localStorage). Matikan kalau pakai komputer bersama — key
                kamu bisa terbaca siapa pun yang membuka browser ini.
              </span>
            </label>
            {provider.getKeyUrl ? (
              <p className="hint" style={{ marginTop: 10 }}>
                Belum punya key? Ambil di{" "}
                <a href={provider.getKeyUrl} target="_blank" rel="noopener noreferrer">
                  {provider.getKeyLabel}
                </a>
                .
              </p>
            ) : (
              <p className="hint" style={{ marginTop: 10 }}>
                Pakai API key dari penyedia endpoint custom kamu sendiri.
              </p>
            )}
          </div>

          <div className="step-head step-gap">
            <span className="step-no">03</span>
            <span className="step-title">Deskripsi server</span>
          </div>
          <div className="field-head">
            <label htmlFor="prompt">
              Gambaran servermu <span className="req">wajib</span>
            </label>
            <span className="char-count">{prompt.length}/2000</span>
          </div>
          <textarea
            id="prompt"
            placeholder="Contoh: server komunitas Minecraft survival RPG, ada tim moderator, channel untuk trading, event, dan showcase build pemain."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            maxLength={2000}
          />
          <div className="btn-row">
            <button className="primary" onClick={handleGenerate} disabled={loading || !generateReady}>
              {loading ? "Menyusun blueprint..." : "Generate blueprint"}
            </button>
            {config && (
              <button className="ghost" onClick={handleGenerate} disabled={loading || !generateReady}>
                Generate ulang
              </button>
            )}
          </div>
          {!hasKey && !loading && (
            <p className="hint">
              Langkah 02 belum lengkap: tempel API key milikmu untuk mengaktifkan tombol generate.
            </p>
          )}
          {error && <div className="error">{error}</div>}
          {lastUsed && (
            <p className="hint">
              Blueprint terakhir dibuat pakai <strong>{lastUsed.providerLabel}</strong> •{" "}
              <code>{lastUsed.model}</code> • API key milikmu sendiri
            </p>
          )}
        </div>

        {config && (
          <div className="panel">
            <p className="section-title">Gaya tampilan</p>
            <div style={{ marginBottom: 20 }}>
              <label style={{ marginBottom: 6 }}>Font</label>
              <div className="btn-row" style={{ marginTop: 0 }}>
                {FONT_STYLES.map((f) => (
                  <button
                    key={f.id}
                    className={fontStyleId === f.id ? "primary" : "ghost"}
                    onClick={() => setFontStyleId(f.id)}
                    type="button"
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label style={{ marginBottom: 6 }}>Pemisah emoji channel</label>
              <div className="btn-row" style={{ marginTop: 0 }}>
                {CONNECTOR_STYLES.map((c) => (
                  <button
                    key={c.id}
                    className={connectorStyleId === c.id ? "primary" : "ghost"}
                    onClick={() => setConnectorStyleId(c.id)}
                    type="button"
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {config && (
          <div className="panel">
            <p className="section-title">Roles</p>
            <div style={{ marginBottom: 26 }}>
              {(styledConfig.roles || []).map((role, i) => (
                <span className="role-chip" key={i}>
                  <span className="role-dot" style={{ background: role.color || "#e8a33d" }} />
                  {role.name}
                </span>
              ))}
              {(!styledConfig.roles || styledConfig.roles.length === 0) && (
                <span style={{ color: "var(--muted)", fontSize: 13 }}>Tidak ada role diusulkan.</span>
              )}
            </div>

            <p className="section-title">Categories &amp; channels</p>
            <ul className="tree">
              {(styledConfig.categories || []).map((cat, i) => (
                <li key={i}>
                  <div className="cat-name">{cat.name}</div>
                  <ul className="chan-list">
                    {(cat.channels || []).map((ch, j) => (
                      <li key={j}>
                        <span className="type">{CHANNEL_TYPE_LABEL[ch.type] || "#"}</span>
                        {ch.name}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>

            {!token && (
              <div className="btn-row">
                <button className="primary" onClick={handleConfirm} disabled={confirming}>
                  {confirming ? "Membuat token..." : "Konfirmasi & buat token"}
                </button>
              </div>
            )}
          </div>
        )}

        {config && recommendedBots.length > 0 && (
          <div className="panel">
            <p className="section-title">Rekomendasi bot buat server ini</p>
            {recommendedBots.map((bot) => (
              <div key={bot.name} style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 15 }}>{bot.name}</strong>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--muted)" }}>
                    {bot.category}
                  </span>
                </div>
                <p style={{ fontSize: 14, color: "var(--muted)", margin: "4px 0 6px" }}>{bot.reason}</p>
                <a
                  href={bot.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--red-bright)" }}
                >
                  Cari di top.gg →
                </a>
              </div>
            ))}
            <p className="hint">
              Rekomendasi berdasarkan deskripsi server kamu, bukan endorsement — cek dulu review &amp;
              permission yang diminta sebelum invite bot manapun ke server.
            </p>
          </div>
        )}

        {token && (
          <div className="panel">
            <p className="section-title">Token setup — berlaku {expiresInMinutes} menit</p>
            <div className="token-box" onClick={handleCopy} title="Klik untuk copy">
              {token}
            </div>
            <p className="hint">
              {copied ? "Sudah tersalin. " : ""}Buka Discord, di server tujuan jalankan:
              <br />
              <code>/autosetup token:{token}</code>
              <br />
              Token cuma bisa dipakai sekali dan otomatis hangus setelah {expiresInMinutes} menit.
            </p>
          </div>
        )}

        <p className="foot-note">
          Efek natal: klik layar untuk kembang api. Arahkan kursor ke salju di tepi atas panel untuk
          melelehkannya; klik saljunya untuk meruntuhkannya.
        </p>
      </main>
    </>
  );
}
