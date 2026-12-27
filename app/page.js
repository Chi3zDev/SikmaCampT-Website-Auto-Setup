"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { FONT_STYLES, CONNECTOR_STYLES, applyStyle } from "@/lib/textStyle";
import { recommendBots } from "@/lib/botRecommendations";
import { AI_PROVIDERS, getAIProvider } from "@/lib/aiProviders";
import { describePermission, CHANNEL_TYPE_INFO } from "@/lib/permissionInfo";
import {
  BLUEPRINT_LIMITS,
  normalizeBlueprintConfig,
  buildBlueprintExport,
  findBlueprintNameErrors,
} from "@/lib/blueprint";
import ChristmasEffects from "@/app/components/ChristmasEffects";
import { BLUEPRINT_PRESETS } from "@/lib/presets";

const CUSTOM_MODEL = "__custom__";
const BYOK_STORAGE_KEY = "autosetup:byok:v1";
const DRAFT_STORAGE_KEY = "autosetup:draft:v1";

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

// Chip contoh prompt di langkah 03 — klik untuk mengisi deskripsi.
const EXAMPLE_PROMPTS = [
  {
    label: "Komunitas Minecraft",
    prompt:
      "Server komunitas Minecraft survival RPG, ada tim moderator, channel trading, event mingguan, dan showcase build pemain.",
  },
  {
    label: "Kelas pemrograman",
    prompt:
      "Server belajar pemrograman buat pemula, ada kelas per bahasa, ruang diskusi, latihan, dan showcase proyek member.",
  },
  {
    label: "Gaming mabar",
    prompt:
      "Komunitas gaming santai buat mabar Valorant dan Mobile Legends, ada channel cari tim, clip highlights, dan info turnamen kecil.",
  },
  {
    label: "Toko online",
    prompt:
      "Server jualan toko aksesoris HP, ada katalog produk, testimoni, cara order, dan pengumuman promo.",
  },
  {
    label: "Fotografi",
    prompt:
      "Komunitas fotografi dan videografi, ada galeri karya, kritik foto, tantangan mingguan, dan tips editing.",
  },
  {
    label: "Les matematika",
    prompt:
      "Server les matematika online, ada materi per bab, latihan soal, dan ruang tanya jawab.",
  },
];

// Format sisa waktu token: m:ss
function formatCountdown(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState("basic");
  const [config, setConfig] = useState(null); // config mentah (AI / impor) — bisa diedit user; gaya diterapkan via styledConfig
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
  const [apiOpen, setApiOpen] = useState(true);
  const [detail, setDetail] = useState(null); // modal penjelasan permission
  const [viewMode, setViewMode] = useState("preview"); // panel hasil: "preview" | "edit"
  const [treeView, setTreeView] = useState(false); // pratinjau: false = kartu, true = pohon
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef(null);
  const [readyBot, setReadyBot] = useState(false);
  const [readyManage, setReadyManage] = useState(false);
  const [readyHierarchy, setReadyHierarchy] = useState(false);
  const [tokenExpiresAt, setTokenExpiresAt] = useState(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [setupStatus, setSetupStatus] = useState(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [pendingDraft, setPendingDraft] = useState(null);
  const [draftResolved, setDraftResolved] = useState(false);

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
          const savedModel = saved.modelChoice;
          const modelStillExists =
            savedModel === CUSTOM_MODEL || (savedModel && p.models.some((m) => m.id === savedModel));
          setModelChoice(modelStillExists ? savedModel : p.defaultModel || CUSTOM_MODEL);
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


  // --- Modal penjelasan permission (klik nama role/kategori/channel) ---
  useEffect(() => {
    if (!detail) return;
    function onKey(e) {
      if (e.key === "Escape") setDetail(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail]);

  function permissionRows(names) {
    return (names || []).filter(Boolean).map((n) => ({ label: n, text: describePermission(n) }));
  }

  function openRoleDetail(role) {
    const traits = [];
    if (role.hoist) traits.push("role ini tampil terpisah di daftar member (hoist)");
    if (role.mentionable) traits.push("role ini bisa di-mention memakai @namanya");
    setDetail({
      kind: "Role",
      title: role.name,
      color: role.color,
      intro: traits.length
        ? `Role ini ${traits.join(", ")}. Permission di bawah adalah hal yang bisa dilakukan member dengan role ini di seluruh server, kecuali dioverride di channel tertentu.`
        : "Permission di bawah adalah hal yang bisa dilakukan member dengan role ini di seluruh server, kecuali dioverride di channel tertentu.",
      blocks: [
        {
          heading: "Permission role ini",
          rows: permissionRows(role.permissions),
          empty:
            "Role ini tidak diberi permission khusus — member hanya bisa melihat dan mengirim pesan standar.",
        },
      ],
    });
  }

  function openChannelDetail(cat, ch) {
    const typeInfo = CHANNEL_TYPE_INFO[ch.type] || CHANNEL_TYPE_INFO.text;
    const blocks = [];
    const overwrites = ch.permissionOverwrites || [];
    if (overwrites.length > 0) {
      const rows = [];
      for (const ow of overwrites) {
        for (const perm of ow.allow || [])
          rows.push({ label: perm, text: describePermission(perm), tone: "allow", prefix: `${ow.role} boleh: ` });
        for (const perm of ow.deny || [])
          rows.push({ label: perm, text: describePermission(perm), tone: "deny", prefix: `${ow.role} tidak boleh: ` });
      }
      blocks.push({ heading: "Overwrite permission di channel ini", rows });
    } else {
      blocks.push({
        heading: "Overwrite permission",
        rows: [],
        empty:
          "Tidak ada overwrite khusus di channel ini. Semua role diperlakukan sama sesuai permission rolenya masing-masing — channel seperti ini biasanya terbuka (bisa dilihat dan dipakai) semua role.",
      });
    }
    if (ch.slowmode > 0) {
      blocks.push({
        heading: "Slowmode",
        rows: [
          {
            label: `Jeda ${ch.slowmode} detik antar pesan`,
            text: "Member harus menunggu selama ini sebelum bisa mengirim pesan berikutnya di channel ini. Biasanya tidak berlaku untuk role dengan permission ManageMessages atau Administrator.",
          },
        ],
      });
    }
    if (ch.nsfw) {
      blocks.push({
        heading: "Konten dewasa (NSFW)",
        rows: [
          {
            label: "Ditandai NSFW",
            text: "Channel ini ditandai berisi konten dewasa, jadi disembunyikan dari member yang belum berumur 18 tahun dan harus dikonfirmasi dulu untuk dibuka.",
          },
        ],
      });
    }
    setDetail({ kind: `Channel ${typeInfo.label}`, title: ch.name, intro: typeInfo.desc, topic: ch.topic || "", blocks });
  }

  function openCategoryDetail(cat) {
    const channels = cat.channels || [];
    setDetail({
      kind: "Kategori",
      title: cat.name,
      intro:
        "Kategori adalah folder pengelompok isi server. Di blueprint ini kategori tidak membawa permission sendiri — permission diatur satu per satu di channel di dalamnya, jadi channel dalam satu kategori tidak otomatis berbagi akses yang sama. Klik nama channel untuk detail permission-nya.",
      blocks: [
        {
          heading: `Isi kategori ini (${channels.length} channel)`,
          rows: channels.map((ch) => ({
            label: `${(CHANNEL_TYPE_INFO[ch.type] || CHANNEL_TYPE_INFO.text).label} · ${ch.name}`,
            text: ch.topic || (CHANNEL_TYPE_INFO[ch.type] || CHANNEL_TYPE_INFO.text).desc,
            onClick: () => openChannelDetail(cat, ch),
          })),
        },
      ],
    });
  }

  function toggleApi() {
    // Salju yang menumpuk di kepala bagian API key ikut runtuh dan jatuh ke bawah.
    window.dispatchEvent(new CustomEvent("autosetup:collapse-snow", { detail: { snowId: "api" } }));
    setApiOpen((v) => !v);
  }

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

  const roleCount = config?.roles?.length || 0;
  const channelTotal = (config?.categories || []).reduce(
    (n, c) => n + (c.channels?.length || 0),
    0
  );
  const catCount = config?.categories?.length || 0;
  const estSeconds = roleCount * 2 + catCount * 3 + channelTotal * 4;
  const estMin = Math.max(1, Math.round(estSeconds / 60));
  const estMax = Math.max(estMin + 1, Math.round((estSeconds * 1.8) / 60));
  const allReady = readyBot && readyManage && readyHierarchy;

  // --- Mode Edit: ubah config mentah lewat clone (state tetap immutable) ---
  // Token lama otomatis tidak berlaku lagi untuk tampilan: config berubah,
  // jadi panel token disembunyikan sampai user membuat token baru.
  function mutateConfig(fn) {
    setConfig((prev) => {
      if (!prev) return prev;
      const draft = JSON.parse(JSON.stringify(prev));
      draft.roles = Array.isArray(draft.roles) ? draft.roles : [];
      draft.categories = Array.isArray(draft.categories) ? draft.categories : [];
      for (const cat of draft.categories) {
        cat.channels = Array.isArray(cat.channels) ? cat.channels : [];
      }
      fn(draft);
      return draft;
    });
    setToken(null);
    setTokenExpiresAt(null);
    setSetupStatus(null);
    setNotice("");
  }
  const updRole = (i, patch) =>
    mutateConfig((c) => {
      const role = c.roles[i];
      if (!role) return;
      const oldName = role.name;
      Object.assign(role, patch);
      // Ganti nama role → permissionOverwrites yang menunjuk nama lama ikut
      // diperbarui, supaya tidak putus diam-diam saat bot membangun server.
      if (patch.name !== undefined && patch.name !== oldName) {
        for (const cat of c.categories) {
          for (const ch of cat.channels || []) {
            for (const ow of ch.permissionOverwrites || []) {
              if (ow.role === oldName) ow.role = patch.name;
            }
          }
        }
      }
    });
  const delRole = (i) =>
    mutateConfig((c) => {
      const removed = c.roles[i];
      c.roles.splice(i, 1);
      // Bersihkan overwrite yang menunjuk role yang dihapus (jadi yatim).
      if (removed?.name) {
        for (const cat of c.categories) {
          for (const ch of cat.channels || []) {
            if (Array.isArray(ch.permissionOverwrites)) {
              ch.permissionOverwrites = ch.permissionOverwrites.filter(
                (ow) => ow.role !== removed.name
              );
            }
          }
        }
      }
    });
  const addRole = () =>
    mutateConfig((c) =>
      c.roles.push({
        name: "Role baru",
        color: "#e8a33d",
        hoist: false,
        mentionable: false,
        permissions: [],
      })
    );
  const updCat = (i, patch) => mutateConfig((c) => Object.assign(c.categories[i], patch));
  const delCat = (i) => mutateConfig((c) => c.categories.splice(i, 1));
  const addCat = () =>
    mutateConfig((c) =>
      c.categories.push({
        name: "Kategori baru",
        channels: [{ name: "channel-baru", type: "text", topic: "", emoji: "" }],
      })
    );
  const updChan = (ci, hi, patch) =>
    mutateConfig((c) => Object.assign(c.categories[ci].channels[hi], patch));
  const delChan = (ci, hi) => mutateConfig((c) => c.categories[ci].channels.splice(hi, 1));
  const addChan = (ci) =>
    mutateConfig((c) =>
      c.categories[ci].channels.push({ name: "channel-baru", type: "text", topic: "", emoji: "" })
    );
  const isHexColor = (v) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);

  const recommendedBots = useMemo(() => (config ? recommendBots(prompt) : []), [config, prompt]);

  // --- Countdown token ---
  useEffect(() => {
    if (!token || !tokenExpiresAt) return;
    setNowTick(Date.now());
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [token, tokenExpiresAt]);
  const secondsLeft =
    token && tokenExpiresAt ? Math.max(0, Math.ceil((tokenExpiresAt - nowTick) / 1000)) : 0;

  // --- Polling status setup live untuk panel token ---
  useEffect(() => {
    if (!token) {
      setSetupStatus(null);
      return;
    }
    let stopped = false;
    let id = null;
    async function poll() {
      if (tokenExpiresAt && Date.now() > tokenExpiresAt) return;
      try {
        const res = await fetch(`/api/setup/${token}/status`);
        if (!res.ok) return;
        const data = await res.json();
        if (stopped) return;
        setSetupStatus(data);
        if ((data.state === "done" || data.state === "failed") && id) clearInterval(id);
      } catch {
        // abaikan — coba lagi putaran berikutnya
      }
    }
    poll();
    id = setInterval(poll, 4000);
    return () => {
      stopped = true;
      if (id) clearInterval(id);
    };
  }, [token, tokenExpiresAt]);

  // --- Autosave draft ke localStorage ---
  // Baca sekali saat mount. Kalau ada draft, jangan langsung diterapkan:
  // tampilkan banner Pulihkan/Buang, dan autosave ditahan sampai user memilih.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft && (draft.config || draft.prompt)) {
          setPendingDraft(draft);
          return;
        }
      }
    } catch {
      // abaikan — mulai dari nol
    }
    setDraftResolved(true);
  }, []);

  useEffect(() => {
    if (!draftResolved) return;
    const hasDraft = Boolean(config || prompt);
    const id = setTimeout(() => {
      try {
        if (!hasDraft) {
          window.localStorage.removeItem(DRAFT_STORAGE_KEY);
          return;
        }
        window.localStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({ config, prompt, mode, fontStyleId, connectorStyleId, savedAt: Date.now() })
        );
      } catch {
        // abaikan — localStorage penuh / tidak tersedia
      }
    }, 400);
    return () => clearTimeout(id);
  }, [draftResolved, config, prompt, mode, fontStyleId, connectorStyleId]);

  function restoreDraft() {
    if (!pendingDraft) return;
    if (pendingDraft.config) setConfig(pendingDraft.config);
    if (typeof pendingDraft.prompt === "string") setPrompt(pendingDraft.prompt);
    if (pendingDraft.mode) setMode(pendingDraft.mode);
    if (pendingDraft.fontStyleId) setFontStyleId(pendingDraft.fontStyleId);
    if (pendingDraft.connectorStyleId) setConnectorStyleId(pendingDraft.connectorStyleId);
    setPendingDraft(null);
    setDraftResolved(true);
  }

  function discardDraft() {
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // abaikan
    }
    setPendingDraft(null);
    setDraftResolved(true);
  }

  function handleCopyCommand() {
    if (!token) return;
    navigator.clipboard?.writeText(`/autosetup token:${token}`);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1500);
  }

  function loadPreset(preset) {
    const res = normalizeBlueprintConfig(preset.config);
    if (res.error) {
      setError(`Preset gagal dimuat: ${res.error}`);
      return;
    }
    setError("");
    setNotice("");
    setConfig(res.config);
    setToken(null);
    setTokenExpiresAt(null);
    setSetupStatus(null);
    setLastUsed(null);
    setViewMode("preview");
    setTreeView(false);
    setNotice(
      `Preset "${preset.label}" dimuat. Edit dulu kalau perlu, lalu buat token di panel hasil — tanpa API key.`
    );
    setTimeout(
      () => document.getElementById("hasil-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }),
      80
    );
  }

  async function handleGenerate() {
    setError("");
    setToken(null);
    setTokenExpiresAt(null);
    setSetupStatus(null);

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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          data.error || `Server mengembalikan error (HTTP ${res.status}). Coba lagi sebentar lagi.`
        );
        setConfig(null);
        setLastUsed(null);
      } else {
        setConfig(data.config);
        setViewMode("preview");
        setTreeView(false);
        setNotice("");
        setTimeout(
          () => document.getElementById("hasil-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }),
          80
        );
        setLastUsed({
          providerLabel: data.providerLabel || provider.label,
          model: data.model || effectiveModel,
        });
      }
    } catch {
      setError("Tidak bisa menghubungi server. Periksa koneksi internetmu, lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm() {
    setError("");
    setNotice("");
    const nameError = findBlueprintNameErrors(config);
    if (nameError) {
      setError(nameError);
      return;
    }
    setConfirming(true);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: styledConfig }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          data.error || `Server mengembalikan error (HTTP ${res.status}). Coba lagi sebentar lagi.`
        );
      } else {
        setToken(data.token);
        setExpiresInMinutes(data.expiresInMinutes);
        setTokenExpiresAt(Date.now() + (data.expiresInMinutes || 30) * 60 * 1000);
        setSetupStatus(null);
      }
    } catch {
      setError("Tidak bisa menghubungi server. Periksa koneksi internetmu, lalu coba lagi.");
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

  function handleExport() {
    if (!config) return;
    const payload = buildBlueprintExport(config);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "blueprint-autosetup.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setNotice(
      "Blueprint diunduh sebagai file JSON. Impor file ini kapan saja untuk memakai ulang tanpa generate ulang."
    );
  }

  async function handleImportFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // boleh memilih file yang sama lagi
    if (!file) return;
    setError("");
    setNotice("");
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setError("Impor gagal: file bukan JSON yang valid.");
      return;
    }
    const res = normalizeBlueprintConfig(parsed);
    if (res.error) {
      setError(`Impor gagal: ${res.error}`);
      return;
    }
    setConfig(res.config);
    setToken(null);
    setTokenExpiresAt(null);
    setSetupStatus(null);
    setLastUsed(null);
    setViewMode("preview");
    setTreeView(false);
    setNotice(
      "Blueprint berhasil diimpor. Periksa pratinjaunya di bawah, ubah kalau perlu, lalu buat token."
    );
    setTimeout(
      () => document.getElementById("hasil-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }),
      80
    );
  }

  return (
    <>
      <ChristmasEffects />
      <main className="wrap">
        <div className="head-row">
          <div className="eyebrow">AutosetupDiscord - S1kmaCampT</div>
          <div className="stamp">Merry Christmas</div>
        </div>
        <h1>Ceritakan servermu. Bot kami yang membangunnya.</h1>
        <p className="sub">
          Tulis gambaran server Discord yang kamu mau. AI menyusun rancangan category, channel, dan
          role-nya. Kalau cocok, kamu dapat token — jalankan <code>/autosetup</code> di server
          tujuanmu untuk eksekusi.
        </p>

        {pendingDraft && (
          <div className="notice restore-banner">
            <div>
              <strong>Blueprint terakhir ditemukan.</strong> Tersimpan{" "}
              {new Date(pendingDraft.savedAt || Date.now()).toLocaleString("id-ID", {
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              — pulihkan untuk melanjutkan, atau buang untuk mulai dari nol.
            </div>
            <div className="btn-row seg-row">
              <button type="button" className="primary" onClick={restoreDraft}>
                Pulihkan
              </button>
              <button type="button" className="ghost" onClick={discardDraft}>
                Buang
              </button>
            </div>
          </div>
        )}

        <div className="panel">
          <p className="section-title">Jalan pintas — mulai dari preset</p>
          <div className="preset-grid">
            {BLUEPRINT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="ghost preset-btn"
                onClick={() => loadPreset(preset)}
              >
                <span className="preset-label">{preset.label}</span>
                <span className="preset-desc">{preset.desc}</span>
              </button>
            ))}
          </div>
          <p className="hint" style={{ marginTop: 12 }}>
            Preset adalah blueprint statis — tidak memakai AI dan tidak butuh API key. Setelah dimuat
            bisa diedit seperti hasil generate.
          </p>
        </div>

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

          <div className="step-head step-gap step-head-toggle">
            <button
              type="button"
              className="step-toggle"
              data-snow="api"
              onClick={toggleApi}
              aria-expanded={apiOpen}
              title={apiOpen ? "Sembunyikan bagian API key" : "Tampilkan bagian API key"}
            >
              <span className="step-no">02</span>
              <span className="step-title">API key kamu sendiri</span>
              <span className="api-status">{hasKey ? `${provider.label} · key terisi` : provider.label}</span>
              <span className={`chev${apiOpen ? " open" : ""}`}>▾</span>
            </button>
          </div>
          <div className={`api-collapsible${apiOpen ? " open" : ""}`}>
            <div className="api-collapsible-inner">
          <p className="hint" style={{ marginTop: 0 }}>
            Website ini <strong>tidak menyediakan API key</strong>. Generate selalu memakai key
            milikmu sendiri, Pilih provider dan modelnya — misalnya ChatGPT (OpenAI) atau Gemini. Key hanya dikirim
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

            </div>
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
          <div className="prompt-chips">
            <span className="prompt-chips-label">Bingung mulai dari mana? Coba contoh:</span>
            {EXAMPLE_PROMPTS.map((ex) => (
              <button
                key={ex.label}
                type="button"
                className="prompt-chip"
                onClick={() => setPrompt(ex.prompt)}
                title={ex.prompt}
              >
                {ex.label}
              </button>
            ))}
          </div>
          <div className="btn-row" style={{ marginTop: 0 }}>
            <button className="primary" onClick={handleGenerate} disabled={loading || !generateReady}>
              {loading ? "Menyusun blueprint..." : "Generate blueprint"}
            </button>
            {config && (
              <button className="ghost" onClick={handleGenerate} disabled={loading || !generateReady}>
                Generate ulang
              </button>
            )}
            <button className="ghost" type="button" onClick={() => fileInputRef.current?.click()}>
              Impor JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={handleImportFile}
            />
          </div>
          <p className="hint" style={{ marginTop: 10 }}>
            Sudah punya file blueprint JSON dari sini? Klik <strong>Impor JSON</strong> untuk langsung
            memuatnya — tanpa generate dan tanpa API key.
          </p>
          {!hasKey && !loading && (
            <p className="hint">
              Langkah 02 belum lengkap: tempel API key milikmu untuk mengaktifkan tombol generate.
            </p>
          )}
          {error && <div className="error">{error}</div>}
          {notice && <div className="notice">{notice}</div>}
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
          <div className="panel" id="hasil-panel">
            <p className="section-title">Hasil blueprint</p>
            <div className="panel-toolbar">
              <div className="btn-row seg-row">
                <button
                  type="button"
                  className={viewMode === "preview" ? "primary" : "ghost"}
                  onClick={() => setViewMode("preview")}
                >
                  Pratinjau
                </button>
                <button
                  type="button"
                  className={viewMode === "edit" ? "primary" : "ghost"}
                  onClick={() => setViewMode("edit")}
                >
                  Edit
                </button>
              </div>
              {viewMode === "preview" && (
                <div className="btn-row seg-row">
                  <button
                    type="button"
                    className={!treeView ? "primary" : "ghost"}
                    onClick={() => setTreeView(false)}
                  >
                    Kartu
                  </button>
                  <button
                    type="button"
                    className={treeView ? "primary" : "ghost"}
                    onClick={() => setTreeView(true)}
                  >
                    Pohon
                  </button>
                </div>
              )}
              <button type="button" className="ghost" onClick={handleExport}>
                Unduh JSON
              </button>
            </div>

            {viewMode === "preview" && !treeView && (
              <>
                
                <p className="mini-label">Roles</p>
                <div style={{ marginBottom: 26 }}>
              {(styledConfig.roles || []).map((role, i) => (
                <button
                  type="button"
                  className="role-chip entity-link"
                  key={i}
                  onClick={() => openRoleDetail(role)}
                  title="Klik untuk penjelasan permission role ini"
                >
                  <span className="role-dot" style={{ background: role.color || "#e8a33d" }} />
                  {role.name}
                </button>
              ))}
              {(!styledConfig.roles || styledConfig.roles.length === 0) && (
                <span style={{ color: "var(--muted)", fontSize: 13 }}>Tidak ada role diusulkan.</span>
              )}
            </div>
                <p className="mini-label">Categories &amp; channels</p>
                <ul className="tree">
              {(styledConfig.categories || []).map((cat, i) => (
                <li key={i}>
                  <button
                  type="button"
                  className="cat-name entity-link"
                  onClick={() => openCategoryDetail(cat)}
                  title="Klik untuk detail kategori ini"
                >
                  {cat.name}
                </button>
                  <ul className="chan-list">
                    {(cat.channels || []).map((ch, j) => (
                      <li key={j}>
                        <span className="type">{CHANNEL_TYPE_LABEL[ch.type] || "#"}</span>
                        <button
                          type="button"
                          className="entity-link chan-link"
                          onClick={() => openChannelDetail(cat, ch)}
                          title="Klik untuk penjelasan permission channel ini"
                        >
                          {ch.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
              </>
            )}

            {viewMode === "preview" && treeView && (
              <>
                
                <div className="treeview">
                  {(styledConfig.categories || []).map((cat, i) => (
                    <div className="tv-cat" key={i}>
                      <button
                        type="button"
                        className="cat-name entity-link"
                        onClick={() => openCategoryDetail(cat)}
                        title="Klik untuk detail kategori ini"
                      >
                        <span className="tv-folder">▸</span> {cat.name}
                        <span className="tv-count">
                          {(cat.channels || []).length} channel
                        </span>
                      </button>
                      <ol className="tv-channels">
                        {(cat.channels || []).map((ch, j) => (
                          <li key={j}>
                            <span className="type">{CHANNEL_TYPE_LABEL[ch.type] || "#"}</span>
                            <button
                              type="button"
                              className="entity-link chan-link"
                              onClick={() => openChannelDetail(cat, ch)}
                              title="Klik untuk penjelasan permission channel ini"
                            >
                              {ch.name}
                            </button>
                            {ch.topic ? <span className="tv-topic">{ch.topic}</span> : null}
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                  <div className="tv-roles">
                    <p className="mini-label">Roles ({(styledConfig.roles || []).length})</p>
                    <div style={{ marginBottom: 26 }}>
              {(styledConfig.roles || []).map((role, i) => (
                <button
                  type="button"
                  className="role-chip entity-link"
                  key={i}
                  onClick={() => openRoleDetail(role)}
                  title="Klik untuk penjelasan permission role ini"
                >
                  <span className="role-dot" style={{ background: role.color || "#e8a33d" }} />
                  {role.name}
                </button>
              ))}
              {(!styledConfig.roles || styledConfig.roles.length === 0) && (
                <span style={{ color: "var(--muted)", fontSize: 13 }}>Tidak ada role diusulkan.</span>
              )}
            </div>
                  </div>
                </div>
              </>
            )}

            {viewMode === "edit" && (
              <div className="editor">
                <p className="hint" style={{ marginTop: 0 }}>
                  Kotak di bawah mengedit nama <strong>mentah</strong>. Gaya font, emoji, dan pemisah
                  diterapkan otomatis — lihat hasilnya di mode <strong>Pratinjau</strong>. Mengganti atau menghapus
                  role juga otomatis memperbarui/membersihkan overwrite channel yang menunjuk role
                  itu. Tombol{" "}
                  <strong>ⓘ</strong> membuka penjelasan permission.
                </p>

                <p className="mini-label">
                  Roles ({roleCount}/{BLUEPRINT_LIMITS.maxRoles})
                </p>
                {(config.roles || []).map((role, i) => (
                  <div className="edit-row" key={i}>
                    <input
                      type="color"
                      className="color-input"
                      value={isHexColor(role.color) ? role.color : "#e8a33d"}
                      onChange={(e) => updRole(i, { color: e.target.value })}
                      aria-label="Warna role"
                      title="Warna role"
                    />
                    <input
                      type="text"
                      className="edit-name"
                      value={role.name || ""}
                      maxLength={100}
                      onChange={(e) => updRole(i, { name: e.target.value })}
                      aria-label="Nama role"
                    />
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => openRoleDetail(role)}
                      title="Penjelasan permission role ini"
                    >
                      ⓘ
                    </button>
                    <button
                      type="button"
                      className="ghost small danger-text"
                      onClick={() => delRole(i)}
                    >
                      Hapus
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="ghost small"
                  disabled={roleCount >= BLUEPRINT_LIMITS.maxRoles}
                  onClick={addRole}
                >
                  + Role
                </button>

                <p className="mini-label">
                  Categories &amp; channels ({channelTotal}/{BLUEPRINT_LIMITS.maxChannels} channel)
                </p>
                {(config.categories || []).map((cat, i) => (
                  <div className="edit-cat" key={i}>
                    <div className="edit-row">
                      <input
                        type="text"
                        className="edit-name edit-cat-name"
                        value={cat.name || ""}
                        maxLength={100}
                        onChange={(e) => updCat(i, { name: e.target.value })}
                        aria-label="Nama kategori"
                      />
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => openCategoryDetail(cat)}
                        title="Penjelasan kategori ini"
                      >
                        ⓘ
                      </button>
                      <button
                        type="button"
                        className="ghost small danger-text"
                        onClick={() => delCat(i)}
                      >
                        Hapus
                      </button>
                    </div>
                    {(cat.channels || []).map((ch, j) => (
                      <div className="edit-row edit-chan-row" key={j}>
                        <select
                          className="type-select"
                          value={CHANNEL_TYPE_LABEL[ch.type] ? ch.type : "text"}
                          onChange={(e) => updChan(i, j, { type: e.target.value })}
                          aria-label="Tipe channel"
                          title="Tipe channel"
                        >
                          <option value="text"># teks</option>
                          <option value="voice">)) voice</option>
                          <option value="announcement">! pengumuman</option>
                          <option value="forum">◆ forum</option>
                        </select>
                        <input
                          type="text"
                          className="emoji-input"
                          value={ch.emoji || ""}
                          maxLength={8}
                          placeholder="emoji"
                          onChange={(e) => updChan(i, j, { emoji: e.target.value })}
                          aria-label="Emoji channel (opsional)"
                          title="Emoji channel (opsional, satu saja)"
                        />
                        <input
                          type="text"
                          className="edit-name"
                          value={ch.name || ""}
                          maxLength={100}
                          onChange={(e) => updChan(i, j, { name: e.target.value })}
                          aria-label="Nama channel"
                        />
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => openChannelDetail(cat, ch)}
                          title="Penjelasan permission channel ini"
                        >
                          ⓘ
                        </button>
                        <button
                          type="button"
                          className="ghost small danger-text"
                          onClick={() => delChan(i, j)}
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="ghost small"
                      disabled={channelTotal >= BLUEPRINT_LIMITS.maxChannels}
                      onClick={() => addChan(i)}
                    >
                      + Channel
                    </button>
                  </div>
                ))}
                <button type="button" className="ghost small" onClick={addCat}>
                  + Kategori
                </button>
              </div>
            )}

            <div className="ready-box">
              <p className="mini-label" style={{ marginTop: 0 }}>
                Cek kesiapan dulu
              </p>
              <label className="check-row" htmlFor="ready-bot">
                <input
                  id="ready-bot"
                  type="checkbox"
                  checked={readyBot}
                  onChange={(e) => setReadyBot(e.target.checked)}
                />
                <span>Bot Autosetup sudah diundang ke server tujuan (terlihat di daftar member)</span>
              </label>
              <label className="check-row" htmlFor="ready-manage">
                <input
                  id="ready-manage"
                  type="checkbox"
                  checked={readyManage}
                  onChange={(e) => setReadyManage(e.target.checked)}
                />
                <span>
                  Saya punya permission <strong>Manage Server</strong> di server itu (atau saya owner
                  bot)
                </span>
              </label>
              <label className="check-row" htmlFor="ready-hierarchy">
                <input
                  id="ready-hierarchy"
                  type="checkbox"
                  checked={readyHierarchy}
                  onChange={(e) => setReadyHierarchy(e.target.checked)}
                />
                <span>
                  Role bot berada di atas role lain di Settings → Roles (atau bot diberi Administrator)
                </span>
              </label>
            </div>
            <p className="hint">
              Akan dibuat: <strong>{roleCount}</strong> role, <strong>{catCount}</strong> kategori,{" "}
              <strong>{channelTotal}</strong> channel — estimasi ±{estMin}–{estMax} menit saat bot
              membangunnya di Discord.
            </p>

            {!token && (
              <div className="btn-row">
                <button
                  className="primary"
                  onClick={handleConfirm}
                  disabled={confirming || !allReady}
                >
                  {confirming ? "Membuat token..." : "Konfirmasi & buat token"}
                </button>
              </div>
            )}
            {!allReady && !token && (
              <p className="hint">
                Centang ketiga checklist di atas dulu — ini mencegah token terbuang karena bot belum
                siap di server tujuan.
              </p>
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
            <p className="section-title">
              Token setup —{" "}
              {secondsLeft > 0 ? (
                <span className={secondsLeft < 300 ? "countdown-urgent" : undefined}>
                  berlaku {formatCountdown(secondsLeft)} lagi
                </span>
              ) : (
                <span className="countdown-urgent">sudah hangus</span>
              )}
            </p>
            <div className="token-box" onClick={handleCopy} title="Klik untuk copy token">
              {token}
            </div>
            <p className="hint">
              {copied ? "Sudah tersalin. " : ""}Buka Discord, di server tujuan jalankan:
              <br />
              <code>/autosetup token:{token}</code>
              <br />
              Token cuma bisa dipakai sekali.
            </p>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button type="button" className="ghost" onClick={handleCopyCommand}>
                {copiedCmd ? "Perintah tersalin" : "Salin perintah lengkap"}
              </button>
              {secondsLeft <= 0 && (
                <button
                  type="button"
                  className="primary"
                  onClick={handleConfirm}
                  disabled={confirming || !allReady}
                >
                  {confirming ? "Membuat token..." : "Buat token baru"}
                </button>
              )}
            </div>
            {secondsLeft > 0 && setupStatus && (
              <div className={`status-line status-${setupStatus.state}`}>
                {setupStatus.state === "waiting" &&
                  "Menunggu bot mengambil blueprint… jalankan /autosetup di Discord."}
                {setupStatus.state === "running" && "Bot sedang membangun servermu di Discord…"}
                {setupStatus.state === "done" && (
                  <>
                    Selesai! Dibuat: <strong>{setupStatus.summary?.roles ?? "?"}</strong> role,{" "}
                    <strong>{setupStatus.summary?.categories ?? "?"}</strong> kategori,{" "}
                    <strong>{setupStatus.summary?.channels ?? "?"}</strong> channel.
                    {setupStatus.summary?.wiped
                      ? ` Channel lama dihapus: ${setupStatus.summary.wiped}.`
                      : ""}
                  </>
                )}
                {setupStatus.state === "failed" && (
                  <>Setup gagal di Discord: {setupStatus.error || "error tidak diketahui."}</>
                )}
              </div>
            )}
            {secondsLeft <= 0 && (
              <div className="status-line status-failed">
                Token ini hangus sebelum dipakai. Blueprintmu masih ada di atas — klik{" "}
                <strong>Buat token baru</strong> untuk melanjutkan tanpa generate ulang.
              </div>
            )}
          </div>
        )}

                {detail && (
          <div className="modal-overlay" onClick={() => setDetail(null)}>
            <div
              className="modal-dialog"
              role="dialog"
              aria-modal="true"
              aria-label={`Detail ${detail.title}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-head">
                <span className="modal-kind">{detail.kind}</span>
                <button
                  type="button"
                  className="ghost small modal-close"
                  onClick={() => setDetail(null)}
                  aria-label="Tutup detail"
                >
                  ×
                </button>
              </div>
              <div className="modal-title">
                {detail.color && <span className="role-dot" style={{ background: detail.color }} />}
                {detail.title}
              </div>
              {detail.topic && <p className="modal-topic">“{detail.topic}”</p>}
              <p className="modal-intro">{detail.intro}</p>
              {detail.blocks.map((block, bi) => (
                <div key={bi} className="modal-block">
                  <h4>{block.heading}</h4>
                  {block.rows.length > 0 ? (
                    <div className="perm-list">
                      {block.rows.map((row, ri) =>
                        row.onClick ? (
                          <button
                            type="button"
                            key={ri}
                            className="perm-row entity-link"
                            onClick={row.onClick}
                            title="Klik untuk detail channel ini"
                          >
                            <span className={`perm-name${row.tone ? ` tone-${row.tone}` : ""}`}>
                              {row.prefix || ""}
                              {row.label}
                            </span>
                            <span className="perm-desc">{row.text}</span>
                          </button>
                        ) : (
                          <div key={ri} className="perm-row">
                            <span className={`perm-name${row.tone ? ` tone-${row.tone}` : ""}`}>
                              {row.prefix || ""}
                              {row.label}
                            </span>
                            <span className="perm-desc">{row.text}</span>
                          </div>
                        )
                      )}
                    </div>
                  ) : (
                    <p className="perm-empty">{block.empty}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

      </main>
    </>
  );
}
