"use client";

import { useState, useMemo, useEffect, useRef, Fragment } from "react";
import { FONT_STYLES, CONNECTOR_STYLES, applyStyle } from "@/lib/textStyle";
import { recommendBots } from "@/lib/botRecommendations";
import { AI_PROVIDERS, getAIProvider } from "@/lib/aiProviders";
import {
  describePermission,
  CHANNEL_TYPE_INFO,
  PERMISSION_DESCRIPTIONS,
  COMMON_CHANNEL_PERMISSIONS,
  DANGEROUS_PERMISSIONS,
} from "@/lib/permissionInfo";
import {
  BLUEPRINT_LIMITS,
  normalizeBlueprintConfig,
  buildBlueprintExport,
  findBlueprintNameErrors,
  buildValidationReport,
} from "@/lib/blueprint";
import NewYearEffects from "@/app/components/NewYearEffects";
import { BLUEPRINT_PRESETS } from "@/lib/presets";

const CUSTOM_MODEL = "__custom__";
const BYOK_STORAGE_KEY = "autosetup:byok:v1";
const DRAFT_STORAGE_KEY = "autosetup:draft:v1";
const LIBRARY_STORAGE_KEY = "autosetup:library:v1";
const BOT_INVITE_URL =
  "https://discord.com/oauth2/authorize?client_id=1526562930286530683&permissions=8&scope=bot%20applications.commands";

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

// Preset permission role untuk editor (sekali klik, tetap bisa diubah manual).
const ROLE_PERMISSION_PRESETS = {
  Administrator: ["Administrator"],
  Moderator: [
    "ManageChannels",
    "ManageMessages",
    "KickMembers",
    "BanMembers",
    "ModerateMembers",
    "ViewAuditLog",
    "ManageThreads",
    "AddReactions",
    "EmbedLinks",
    "AttachFiles",
    "ReadMessageHistory",
  ],
  Member: [
    "ViewChannel",
    "SendMessages",
    "SendMessagesInThreads",
    "AddReactions",
    "EmbedLinks",
    "AttachFiles",
    "ReadMessageHistory",
    "Connect",
    "Speak",
    "Stream",
    "UseApplicationCommands",
    "ChangeNickname",
  ],
};

const SLOWMODE_PRESETS = [0, 5, 10, 30, 60, 120, 300];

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

const PERM_SHORT_LABEL = {
  ViewChannel: "Lihat",
  SendMessages: "Kirim",
  SendMessagesInThreads: "Thread",
  AddReactions: "Reaksi",
  EmbedLinks: "Embed",
  AttachFiles: "File",
  ReadMessageHistory: "Riwayat",
  MentionEveryone: "@semua",
  Connect: "Gabung",
  Speak: "Bicara",
  Stream: "Stream",
};

// Editor permission overwrite visual: matriks role × permission umum.
// Klik sel berganti netral → allow (+) → deny (−) → netral. Permission di
// luar daftar umum (dari AI/impor) tetap dipertahankan sebagai chip di
// bawah matriks supaya tidak hilang diam-diam.
function OverwriteEditor({ entries, roleNames, onChange }) {
  const list = Array.isArray(entries) ? entries : [];
  const targets = ["@everyone", ...(roleNames || []).filter((n) => n && n !== "@everyone")];

  const entryFor = (role) => list.find((e) => e.role === role);
  const cellState = (role, perm) => {
    const e = entryFor(role);
    if (!e) return 0;
    if ((e.deny || []).includes(perm)) return -1;
    if ((e.allow || []).includes(perm)) return 1;
    return 0;
  };

  function commit(next) {
    const clean = next
      .map((e) => ({ role: e.role, allow: e.allow || [], deny: e.deny || [] }))
      .filter((e) => e.allow.length > 0 || e.deny.length > 0);
    onChange(clean);
  }

  function setCell(role, perm, state) {
    const next = list.map((e) => ({ role: e.role, allow: [...(e.allow || [])], deny: [...(e.deny || [])] }));
    let entry = next.find((e) => e.role === role);
    if (!entry) {
      entry = { role, allow: [], deny: [] };
      next.push(entry);
    }
    entry.allow = entry.allow.filter((p) => p !== perm);
    entry.deny = entry.deny.filter((p) => p !== perm);
    if (state === 1) entry.allow.push(perm);
    if (state === -1) entry.deny.push(perm);
    commit(next);
  }

  function applyQuick(kind) {
    if (kind === "clear") {
      onChange([]);
      return;
    }
    const next = list.map((e) => ({ role: e.role, allow: [...(e.allow || [])], deny: [...(e.deny || [])] }));
    const set = (role, perm, state) => {
      let entry = next.find((e) => e.role === role);
      if (!entry) {
        entry = { role, allow: [], deny: [] };
        next.push(entry);
      }
      entry.allow = entry.allow.filter((p) => p !== perm);
      entry.deny = entry.deny.filter((p) => p !== perm);
      if (state === 1) entry.allow.push(perm);
      if (state === -1) entry.deny.push(perm);
    };
    const staffRoles = (roleNames || []).filter((n) => n && /staff|mod|admin|helper/i.test(n));
    if (kind === "lock") {
      set("@everyone", "ViewChannel", -1);
    } else if (kind === "staff") {
      set("@everyone", "ViewChannel", -1);
      staffRoles.forEach((n) => set(n, "ViewChannel", 1));
    } else if (kind === "readonly") {
      set("@everyone", "ViewChannel", 1);
      set("@everyone", "ReadMessageHistory", 1);
      set("@everyone", "SendMessages", -1);
      set("@everyone", "MentionEveryone", -1);
    }
    commit(next);
  }

  const uncommonFor = (role) => {
    const e = entryFor(role);
    if (!e) return [];
    return [
      ...(e.allow || []).map((p) => ({ p, kind: "allow" })),
      ...(e.deny || []).map((p) => ({ p, kind: "deny" })),
    ].filter((x) => !COMMON_CHANNEL_PERMISSIONS.includes(x.p));
  };

  function removeUncommon(role, perm, kind) {
    const next = list.map((e) =>
      e.role === role
        ? {
            role: e.role,
            allow: (e.allow || []).filter((p) => !(kind === "allow" && p === perm)),
            deny: (e.deny || []).filter((p) => !(kind === "deny" && p === perm)),
          }
        : e
    );
    commit(next);
  }

  return (
    <div className="ow-editor">
      <div className="btn-row seg-row ow-quick">
        <button type="button" className="ghost small" onClick={() => applyQuick("lock")}>
          Kunci dari publik
        </button>
        <button type="button" className="ghost small" onClick={() => applyQuick("staff")}>
          Hanya staff
        </button>
        <button type="button" className="ghost small" onClick={() => applyQuick("readonly")}>
          Read-only member
        </button>
        <button type="button" className="ghost small danger-text" onClick={() => applyQuick("clear")}>
          Bersihkan
        </button>
      </div>
      <p className="hint ow-hint">
        Klik sel untuk berganti: netral → <strong>allow (+)</strong> → <strong>deny (−)</strong>. Baris @everyone
        adalah bawaan semua member.
      </p>
      <div className="ow-grid" role="grid" aria-label="Matriks permission overwrite">
        <span className="ow-corner" role="columnheader">Role</span>
        {COMMON_CHANNEL_PERMISSIONS.map((p) => (
          <span key={p} className="ow-head" role="columnheader" title={`${p} — ${describePermission(p)}`}>
            {PERM_SHORT_LABEL[p] || prettyPermissionLabel(p)}
          </span>
        ))}
        {targets.map((role) => (
          <Fragment key={role}>
            <span className="ow-role" role="rowheader" title={role}>
              {role}
            </span>
            {COMMON_CHANNEL_PERMISSIONS.map((p) => {
              const st = cellState(role, p);
              return (
                <button
                  type="button"
                  key={`${role}-${p}`}
                  role="gridcell"
                  aria-label={`${role}: ${p} ${
                    st === 1 ? "diizinkan" : st === -1 ? "ditolak" : "netral"
                  }. Klik untuk mengubah.`}
                  title={`${role} — ${p}: ${describePermission(p)} Klik untuk mengubah.`}
                  className={`ow-cell ow-state-${st === 1 ? "allow" : st === -1 ? "deny" : "neutral"}`}
                  onClick={() => setCell(role, p, st === 0 ? 1 : st === 1 ? -1 : 0)}
                >
                  {st === 1 ? "+" : st === -1 ? "−" : "·"}
                </button>
              );
            })}
          </Fragment>
        ))}
      </div>
      {targets.map((role) => {
        const extra = uncommonFor(role);
        if (!extra.length) return null;
        return (
          <div className="ow-extra" key={`extra-${role}`}>
            <span className="ow-extra-label">{role} (lanjutan):</span>
            {extra.map((x) => (
              <span key={`${role}-${x.kind}-${x.p}`} className={`ow-chip ow-chip-${x.kind}`}>
                {x.kind === "allow" ? "+" : "−"} {x.p}
                <button
                  type="button"
                  className="ow-chip-x"
                  title={`Hapus ${x.p} (${x.kind}) untuk ${role}`}
                  onClick={() => removeUncommon(role, x.p, x.kind)}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function prettyPermissionLabel(name) {
  return String(name || "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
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
  const [library, setLibrary] = useState([]); // pustaka blueprint tersimpan (lokal)
  const [libraryName, setLibraryName] = useState("");
  const [reviseText, setReviseText] = useState(""); // instruksi revisi AI
  const [revising, setRevising] = useState(false);
  const [optPreview, setOptPreview] = useState(false); // mode pratinjau (dry-run)
  const [optNotifyDm, setOptNotifyDm] = useState(true); // bot DM owner soal progres
  const [optWipeRoles, setOptWipeRoles] = useState(true); // hapus role lama kecuali role bot
  const [stopBusy, setStopBusy] = useState(false);

  // Muat pustaka blueprint dari localStorage sekali saat halaman dibuka.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setLibrary(parsed.filter((x) => x && x.config && typeof x.name === "string"));
        }
      }
    } catch {}
  }, []);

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
  const validationReport = useMemo(
    () => (config ? buildValidationReport(config) : null),
    [config]
  );
  const reportHasErrors = (validationReport?.errors?.length || 0) > 0;
  const allReady = readyBot && readyManage && readyHierarchy && !reportHasErrors;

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
        cat.permissionOverwrites = Array.isArray(cat.permissionOverwrites)
          ? cat.permissionOverwrites
          : [];
        for (const ch of cat.channels) {
          ch.permissionOverwrites = Array.isArray(ch.permissionOverwrites)
            ? ch.permissionOverwrites
            : [];
        }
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
          for (const ow of cat.permissionOverwrites || []) {
            if (ow.role === oldName) ow.role = patch.name;
          }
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
          if (Array.isArray(cat.permissionOverwrites)) {
            cat.permissionOverwrites = cat.permissionOverwrites.filter(
              (ow) => ow.role !== removed.name
            );
          }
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
  // --- Urutan (tombol geser + seret) dan resep channel ---
  const swapInPlace = (arr, i, j) => {
    if (j < 0 || j >= arr.length || i === j) return;
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  };
  const moveRole = (i, dir) => mutateConfig((c) => swapInPlace(c.roles, i, i + dir));
  const moveCat = (i, dir) => mutateConfig((c) => swapInPlace(c.categories, i, i + dir));
  const moveChan = (ci, hi, dir) =>
    mutateConfig((c) => swapInPlace(c.categories[ci].channels, hi, hi + dir));

  const dragSrcRef = useRef(null);
  function dragStart(kind, from, catIndex) {
    dragSrcRef.current = { kind, from, catIndex };
  }
  function dragOverItem(e, kind, to, catIndex) {
    e.preventDefault();
    const src = dragSrcRef.current;
    if (!src || src.kind !== kind || src.from === to) return;
    if (kind === "chan" && src.catIndex !== catIndex) return;
    mutateConfig((c) => {
      const arr =
        kind === "role"
          ? c.roles
          : kind === "cat"
            ? c.categories
            : c.categories[src.catIndex].channels;
      if (!arr || src.from >= arr.length || to >= arr.length) return;
      const [item] = arr.splice(src.from, 1);
      arr.splice(to, 0, item);
    });
    src.from = to;
  }

  // Resep cepat channel: atur tipe/topik/slowmode/overwrite dalam sekali klik.
  function applyRecipe(ci, hi, recipe) {
    mutateConfig((c) => {
      const ch = c.categories[ci]?.channels?.[hi];
      if (!ch) return;
      ch.permissionOverwrites = Array.isArray(ch.permissionOverwrites)
        ? ch.permissionOverwrites
        : [];
      const ensure = (role) => {
        let entry = ch.permissionOverwrites.find((o) => o.role === role);
        if (!entry) {
          entry = { role, allow: [], deny: [] };
          ch.permissionOverwrites.push(entry);
        }
        entry.allow = Array.isArray(entry.allow) ? entry.allow : [];
        entry.deny = Array.isArray(entry.deny) ? entry.deny : [];
        return entry;
      };
      const setCell = (role, perm, state) => {
        const entry = ensure(role);
        entry.allow = entry.allow.filter((p) => p !== perm);
        entry.deny = entry.deny.filter((p) => p !== perm);
        if (state === 1) entry.allow.push(perm);
        if (state === -1) entry.deny.push(perm);
      };
      const staffRoles = (c.roles || [])
        .map((r) => r.name)
        .filter((n) => n && /staff|mod|admin|helper/i.test(n));
      if (recipe === "staff") {
        setCell("@everyone", "ViewChannel", -1);
        staffRoles.forEach((n) => setCell(n, "ViewChannel", 1));
      } else if (recipe === "locked") {
        ch.type = "announcement";
        setCell("@everyone", "SendMessages", -1);
        setCell("@everyone", "MentionEveryone", -1);
        staffRoles.forEach((n) => setCell(n, "SendMessages", 1));
      } else if (recipe === "readonly") {
        setCell("@everyone", "ViewChannel", 1);
        setCell("@everyone", "ReadMessageHistory", 1);
        setCell("@everyone", "SendMessages", -1);
        setCell("@everyone", "MentionEveryone", -1);
      } else if (recipe === "forum") {
        ch.type = "forum";
        if (!ch.topic) ch.topic = "Diskusi & tanya jawab komunitas.";
      } else if (recipe === "slowchat") {
        ch.slowmode = 30;
      }
      ch.permissionOverwrites = ch.permissionOverwrites.filter(
        (e) => (e.allow || []).length > 0 || (e.deny || []).length > 0
      );
    });
  }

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

  // --- Pustaka blueprint: banyak draft bernama di localStorage ---
  function persistLibrary(list) {
    setLibrary(list);
    try {
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(list));
    } catch {}
  }
  function saveToLibrary() {
    if (!config) return;
    const name =
      libraryName.trim() ||
      `Blueprint ${new Date().toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`;
    const item = {
      id: `${Date.now()}`,
      name,
      savedAt: Date.now(),
      config: JSON.parse(JSON.stringify(config)),
    };
    persistLibrary([item, ...library].slice(0, 24));
    setLibraryName("");
    setNotice(`Blueprint "${name}" disimpan ke pustaka.`);
  }
  function loadFromLibrary(item) {
    setConfig(JSON.parse(JSON.stringify(item.config)));
    setToken(null);
    setTokenExpiresAt(null);
    setSetupStatus(null);
    setLastUsed(null);
    setViewMode("preview");
    setTreeView(false);
    setNotice(`Blueprint "${item.name}" dimuat dari pustaka. Periksa pratinjaunya, lalu buat token.`);
    setTimeout(
      () => document.getElementById("hasil-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }),
      80
    );
  }
  function duplicateInLibrary(item) {
    const copy = {
      ...item,
      id: `${Date.now()}`,
      name: `${item.name} (salinan)`,
      savedAt: Date.now(),
      config: JSON.parse(JSON.stringify(item.config)),
    };
    persistLibrary([copy, ...library].slice(0, 24));
  }
  function deleteFromLibrary(id) {
    persistLibrary(library.filter((x) => x.id !== id));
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

  // Revisi blueprint yang sudah ada dengan AI: kirim blueprint saat ini +
    // instruksi perubahan; server mengeditnya lewat prompt revisi (BYOK sama).
    async function handleRevise() {
      if (!config) return;
      setError("");
      setNotice("");
      if (!hasKey) {
        setError(
          "API key wajib diisi untuk revisi AI. Website ini tidak menyediakan API key — tempel key milikmu sendiri di langkah 02."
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
      if (!reviseText.trim()) {
        setError("Tulis dulu perubahan yang diminta, misalnya: tambahkan channel meme di kategori Santai.");
        return;
      }
      setRevising(true);
      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: reviseText.trim(),
            mode,
            provider: providerId,
            model: effectiveModel,
            ...(provider.custom ? { baseUrl: customBaseUrl.trim() } : {}),
            apiKey: apiKey.trim(),
            baseConfig: config,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(
            data.error || `Server mengembalikan error (HTTP ${res.status}). Coba lagi sebentar lagi.`
          );
        } else {
          const norm = normalizeBlueprintConfig(data.config);
          if (norm.error) {
            setError(`Hasil revisi tidak valid: ${norm.error}`);
          } else {
            setConfig(norm.config);
            setToken(null);
            setTokenExpiresAt(null);
            setSetupStatus(null);
            setReviseText("");
            setNotice("Blueprint berhasil direvisi. Periksa hasilnya di bawah, lalu buat token baru.");
          }
        }
      } catch {
        setError("Tidak bisa menghubungi server. Periksa koneksi internetmu, lalu coba lagi.");
      } finally {
        setRevising(false);
      }
    }

    // Minta bot berhenti di tengah setup (bot memeriksa flag ini antar langkah).
    async function handleStop() {
      if (!token || stopBusy) return;
      setStopBusy(true);
      setError("");
      try {
        const res = await fetch(`/api/setup/${token}/cancel`, { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error || `Gagal meminta bot berhenti (HTTP ${res.status}). Coba lagi sebentar lagi.`);
        } else {
          setSetupStatus((prev) => (prev ? { ...prev, cancelRequested: true } : prev));
        }
      } catch {
        setError("Tidak bisa menghubungi server. Periksa koneksi internetmu, lalu coba lagi.");
      } finally {
        setStopBusy(false);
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
    const report = buildValidationReport(config);
    if (report.errors.length > 0) {
      setError(`Blueprint masih punya ${report.errors.length} error validasi: ${report.errors[0]}`);
      return;
    }
    setConfirming(true);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: styledConfig,
          options: {
            mode: optPreview ? "preview" : "apply",
            notifyOwnerDm: optNotifyDm,
            wipeRoles: optWipeRoles ? "exceptBot" : "keep",
          },
        }),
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
      <NewYearEffects />
      <main className="wrap">
        <div className="head-row">
          <div className="eyebrow site-name">S1kmaCampT Auto Setup</div>
          <div className="head-actions">
            <div className="stamp">Happy New Year 2027</div>
            <a
              className="btn-link primary invite-btn"
              href={BOT_INVITE_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="Invite bot S1kmaCampT Auto Setup ke server Discord kamu"
            >
              Invite Bot
            </a>
          </div>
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
          <p className="section-title">Pustaka blueprint kamu</p>
          <p className="hint" style={{ marginTop: 0 }}>
            Simpan blueprint dengan nama — tersimpan di browser ini saja (maks 24), tidak terkirim ke
            mana pun selain saat token dibuat.
          </p>
          <div className="lib-save-row">
            <input
              type="text"
              className="lib-name-input"
              value={libraryName}
              maxLength={60}
              placeholder="Nama blueprint (opsional)"
              onChange={(e) => setLibraryName(e.target.value)}
              aria-label="Nama blueprint untuk pustaka"
              disabled={!config}
            />
            <button
              type="button"
              className="ghost small"
              onClick={saveToLibrary}
              disabled={!config}
              title={config ? "Simpan blueprint yang sedang tampil" : "Generate/impor blueprint dulu"}
            >
              Simpan yang ini
            </button>
          </div>
          {library.length === 0 ? (
            <p className="hint" style={{ marginBottom: 0 }}>
              Pustaka masih kosong. Setelah blueprint ada di panel hasil, simpan di sini untuk dipakai lagi kapan saja tanpa generate ulang.
            </p>
          ) : (
            <div className="lib-list">
              {library.map((item) => (
                <div className="lib-row" key={item.id}>
                  <span className="lib-row-name" title={item.name}>
                    {item.name}
                  </span>
                  <span className="lib-row-meta">
                    {(item.config.roles || []).length} role · {(item.config.categories || []).length} kategori
                  </span>
                  <span className="lib-row-actions">
                    <button type="button" className="ghost small" onClick={() => loadFromLibrary(item)}>
                      Pakai
                    </button>
                    <button type="button" className="ghost small" onClick={() => duplicateInLibrary(item)}>
                      Duplikat
                    </button>
                    <button
                      type="button"
                      className="ghost small danger-text"
                      onClick={() => deleteFromLibrary(item.id)}
                    >
                      Hapus
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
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

            <div className="revise-box">
              <input
                type="text"
                className="revise-input"
                value={reviseText}
                maxLength={2000}
                placeholder="Minta perubahan… contoh: tambahkan channel meme di kategori Santai, kunci channel staff-log"
                onChange={(e) => setReviseText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !revising && reviseText.trim()) handleRevise();
                }}
                aria-label="Instruksi revisi blueprint untuk AI"
                disabled={revising}
              />
              <button
                type="button"
                className="ghost small"
                onClick={handleRevise}
                disabled={revising || !reviseText.trim()}
                title={
                  hasKey
                    ? "AI mengedit blueprint ini sesuai instruksi (pakai API key milikmu)"
                    : "Isi API key milikmu di langkah 02 dulu"
                }
              >
                {revising ? "Merevisi…" : "Revisi dengan AI"}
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
                  itu. Seret gagang <strong>⠿</strong> (atau tombol ↑ ↓) untuk mengubah urutan. Kotak{" "}
                  <strong>Lanjutan</strong> berisi permission role, topik/slowmode channel, dan editor
                  overwrite visual. Tombol <strong>ⓘ</strong> membuka penjelasan permission.
                </p>

                <p className="mini-label">
                  Roles ({roleCount}/{BLUEPRINT_LIMITS.maxRoles})
                </p>
                {(config.roles || []).map((role, i) => (
                  <div className="edit-item" key={i}>
                    <div className="edit-row" onDragOver={(e) => dragOverItem(e, "role", i)}>
                      <span
                        className="drag-handle"
                        draggable
                        title="Seret untuk mengubah urutan role"
                        aria-hidden="true"
                        onDragStart={(e) => {
                          dragStart("role", i);
                          e.dataTransfer.effectAllowed = "move";
                          try {
                            e.dataTransfer.setData("text/plain", String(i));
                          } catch {}
                        }}
                        onDragEnd={() => {
                          dragSrcRef.current = null;
                        }}
                      >
                        ⠿
                      </span>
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
                        className="ghost small move-btn"
                        disabled={i === 0}
                        onClick={() => moveRole(i, -1)}
                        title="Geser role ke atas"
                        aria-label="Geser role ke atas"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="ghost small move-btn"
                        disabled={i === (config.roles || []).length - 1}
                        onClick={() => moveRole(i, 1)}
                        title="Geser role ke bawah"
                        aria-label="Geser role ke bawah"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="ghost small danger-text"
                        onClick={() => delRole(i)}
                      >
                        Hapus
                      </button>
                    </div>
                    <div className="edit-adv-row">
                      <label className="mini-check">
                        <input
                          type="checkbox"
                          checked={!!role.hoist}
                          onChange={(e) => updRole(i, { hoist: e.target.checked })}
                        />{" "}
                        Hoist (tampil terpisah di daftar member)
                      </label>
                      <label className="mini-check">
                        <input
                          type="checkbox"
                          checked={!!role.mentionable}
                          onChange={(e) => updRole(i, { mentionable: e.target.checked })}
                        />{" "}
                        Mentionable (bisa di-@)
                      </label>
                      <span className="hint-inline">{(role.permissions || []).length} permission</span>
                    </div>
                    <details className="adv-box">
                      <summary>Permission role ini</summary>
                      <div className="btn-row seg-row adv-presets">
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => updRole(i, { permissions: [] })}
                        >
                          Kosongkan
                        </button>
                        {Object.entries(ROLE_PERMISSION_PRESETS).map(([pname, perms]) => (
                          <button
                            key={pname}
                            type="button"
                            className="ghost small"
                            onClick={() => updRole(i, { permissions: [...perms] })}
                            title={`Pakai preset permission ${pname}`}
                          >
                            {pname}
                          </button>
                        ))}
                      </div>
                      <div className="perm-check-grid">
                        {Object.keys(PERMISSION_DESCRIPTIONS)
                          .sort()
                          .map((p) => {
                            const danger = DANGEROUS_PERMISSIONS.has(p);
                            const checked = (role.permissions || []).includes(p);
                            return (
                              <label
                                key={p}
                                className={`perm-check${danger ? " perm-danger" : ""}`}
                                title={describePermission(p)}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const cur = role.permissions || [];
                                    updRole(i, {
                                      permissions: e.target.checked
                                        ? [...cur, p]
                                        : cur.filter((x) => x !== p),
                                    });
                                  }}
                                />
                                <span>
                                  {p}
                                  {danger ? " ⚠" : ""}
                                </span>
                              </label>
                            );
                          })}
                      </div>
                      <p className="hint adv-hint">
                        ⚠ = permission sensitif, hati-hati memberikannya. Arahkan kursor ke nama permission untuk penjelasannya.
                      </p>
                    </details>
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
                    <div className="edit-row" onDragOver={(e) => dragOverItem(e, "cat", i)}>
                      <span
                        className="drag-handle"
                        draggable
                        title="Seret untuk mengubah urutan kategori"
                        aria-hidden="true"
                        onDragStart={(e) => {
                          dragStart("cat", i);
                          e.dataTransfer.effectAllowed = "move";
                          try {
                            e.dataTransfer.setData("text/plain", String(i));
                          } catch {}
                        }}
                        onDragEnd={() => {
                          dragSrcRef.current = null;
                        }}
                      >
                        ⠿
                      </span>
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
                        className="ghost small move-btn"
                        disabled={i === 0}
                        onClick={() => moveCat(i, -1)}
                        title="Geser kategori ke atas"
                        aria-label="Geser kategori ke atas"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="ghost small move-btn"
                        disabled={i === (config.categories || []).length - 1}
                        onClick={() => moveCat(i, 1)}
                        title="Geser kategori ke bawah"
                        aria-label="Geser kategori ke bawah"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="ghost small danger-text"
                        onClick={() => delCat(i)}
                      >
                        Hapus
                      </button>
                    </div>
                    <details className="adv-box">
                      <summary>Permission kategori (overwrite untuk semua channel di dalamnya)</summary>
                      <OverwriteEditor
                        entries={cat.permissionOverwrites || []}
                        roleNames={(config.roles || []).map((r) => r.name)}
                        onChange={(entries) => updCat(i, { permissionOverwrites: entries })}
                      />
                    </details>
                    {(cat.channels || []).map((ch, j) => (
                      <div className="edit-item" key={j}>
                        <div
                          className="edit-row edit-chan-row"
                          onDragOver={(e) => dragOverItem(e, "chan", j, i)}
                        >
                          <span
                            className="drag-handle"
                            draggable
                            title="Seret untuk mengubah urutan channel"
                            aria-hidden="true"
                            onDragStart={(e) => {
                              dragStart("chan", j, i);
                              e.dataTransfer.effectAllowed = "move";
                              try {
                                e.dataTransfer.setData("text/plain", String(j));
                              } catch {}
                            }}
                            onDragEnd={() => {
                              dragSrcRef.current = null;
                            }}
                          >
                            ⠿
                          </span>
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
                            className="ghost small move-btn"
                            disabled={j === 0}
                            onClick={() => moveChan(i, j, -1)}
                            title="Geser channel ke atas"
                            aria-label="Geser channel ke atas"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="ghost small move-btn"
                            disabled={j === (cat.channels || []).length - 1}
                            onClick={() => moveChan(i, j, 1)}
                            title="Geser channel ke bawah"
                            aria-label="Geser channel ke bawah"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="ghost small danger-text"
                            onClick={() => delChan(i, j)}
                          >
                            Hapus
                          </button>
                        </div>
                        <div className="edit-adv-row">
                          <input
                            type="text"
                            className="topic-input"
                            value={ch.topic || ""}
                            maxLength={500}
                            placeholder="Topik channel (opsional)"
                            onChange={(e) => updChan(i, j, { topic: e.target.value })}
                            aria-label="Topik channel"
                          />
                          <label className="mini-check">
                            Slowmode{" "}
                            <select
                              className="slow-select"
                              value={
                                SLOWMODE_PRESETS.includes(ch.slowmode || 0) ? ch.slowmode || 0 : ""
                              }
                              onChange={(e) =>
                                updChan(i, j, { slowmode: Number(e.target.value) })
                              }
                              aria-label="Preset slowmode"
                              title="Preset slowmode (detik)"
                            >
                              <option value="">custom</option>
                              {SLOWMODE_PRESETS.map((s) => (
                                <option key={s} value={s}>
                                  {s === 0 ? "Nonaktif" : `${s}d`}
                                </option>
                              ))}
                            </select>
                          </label>
                          <input
                            type="number"
                            className="slow-input"
                            min={0}
                            max={21600}
                            value={ch.slowmode || 0}
                            onChange={(e) => {
                              const v = Math.min(
                                21600,
                                Math.max(0, Math.floor(Number(e.target.value) || 0))
                              );
                              updChan(i, j, { slowmode: v });
                            }}
                            aria-label="Slowmode dalam detik"
                            title="Slowmode dalam detik (0 = nonaktif, maks 21600)"
                          />
                          <span className="hint-inline">detik</span>
                          <label className="mini-check">
                            <input
                              type="checkbox"
                              checked={!!ch.nsfw}
                              onChange={(e) => updChan(i, j, { nsfw: e.target.checked })}
                            />{" "}
                            NSFW
                          </label>
                        </div>
                        <details className="adv-box">
                          <summary>Permission channel (overwrite) & resep cepat</summary>
                          <div className="btn-row seg-row adv-presets">
                            <button
                              type="button"
                              className="ghost small"
                              onClick={() => applyRecipe(i, j, "staff")}
                              title="Sembunyikan dari publik, tampilkan ke role staff/mod/admin"
                            >
                              Resep: Staff only
                            </button>
                            <button
                              type="button"
                              className="ghost small"
                              onClick={() => applyRecipe(i, j, "locked")}
                              title="Ubah jadi pengumuman terkunci — cuma staff yang bisa posting"
                            >
                              Resep: Pengumuman terkunci
                            </button>
                            <button
                              type="button"
                              className="ghost small"
                              onClick={() => applyRecipe(i, j, "readonly")}
                              title="Semua orang bisa membaca, tidak bisa mengirim pesan"
                            >
                              Resep: Read-only
                            </button>
                            <button
                              type="button"
                              className="ghost small"
                              onClick={() => applyRecipe(i, j, "forum")}
                              title="Ubah jadi channel forum untuk diskusi & tanya jawab"
                            >
                              Resep: Forum Q&A
                            </button>
                            <button
                              type="button"
                              className="ghost small"
                              onClick={() => applyRecipe(i, j, "slowchat")}
                              title="Slowmode 30 detik antar pesan"
                            >
                              Resep: Slow chat 30d
                            </button>
                          </div>
                          <OverwriteEditor
                            entries={ch.permissionOverwrites || []}
                            roleNames={(config.roles || []).map((r) => r.name)}
                            onChange={(entries) =>
                              updChan(i, j, { permissionOverwrites: entries })
                            }
                          />
                        </details>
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
            {validationReport &&
              (validationReport.errors.length > 0 || validationReport.warnings.length > 0 ? (
                <div className="report-box" aria-live="polite">
                  <p className="mini-label" style={{ marginTop: 0 }}>
                    Hasil cek blueprint
                  </p>
                  {validationReport.errors.map((m, idx) => (
                    <p key={`e${idx}`} className="report-line report-error">
                      ✕ {m}
                    </p>
                  ))}
                  {validationReport.warnings.map((m, idx) => (
                    <p key={`w${idx}`} className="report-line report-warning">
                      ! {m}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="report-ok">
                  ✓ Blueprint lolos semua cek otomatis (tidak ada duplikat nama, referensi overwrite
                  valid, tidak ada permission role yang sensitif).
                </p>
              ))}

            <details className="plan-box">
              <summary>Rencana aksi bot — pratinjau sebelum eksekusi</summary>
              <ul className="plan-list">
                <li>
                  {optPreview
                    ? "MODE PRATINJAU: bot hanya mensimulasikan dan melapor — tidak membuat/menghapus apa pun."
                    : "Mode eksekusi betulan di server tujuan."}
                </li>
                <li>
                  Channel lama di server dihapus (bersih-bersih), lalu struktur baru dibuat dari
                  blueprint ini.
                </li>
                {optWipeRoles ? (
                  <li>
                    Semua role lama dihapus <strong>kecuali role milik bot itu sendiri</strong>
                    {optPreview ? " (tidak dijalankan dalam mode pratinjau)" : ""}.
                  </li>
                ) : (
                  <li>Role lama di server dipertahankan (hapus role dimatikan).</li>
                )}
                {optNotifyDm && (
                  <li>Owner server menerima DM dari bot soal progres setup (mulai → selesai/gagal).</li>
                )}
                {(config.roles || []).map((r, idx) => (
                  <li key={`pr${idx}`}>
                    Buat role <strong>{r.name}</strong>
                    {isHexColor(r.color) ? ` (${r.color})` : ""}
                    {(r.permissions || []).length
                      ? ` — ${(r.permissions || []).length} permission`
                      : ""}
                    {r.hoist ? " · hoist" : ""}
                    {r.mentionable ? " · mentionable" : ""}
                  </li>
                ))}
                {(config.categories || []).map((cat, idx) => (
                  <Fragment key={`pc${idx}`}>
                    <li className="plan-cat">
                      Buat kategori <strong>{cat.name}</strong>
                      {(cat.permissionOverwrites || []).length ? " — dengan overwrite kategori" : ""}
                    </li>
                    {(cat.channels || []).map((ch, j) => {
                      const locked = (ch.permissionOverwrites || []).some(
                        (ow) => ow.role === "@everyone" && (ow.deny || []).includes("ViewChannel")
                      );
                      return (
                        <li key={`pch${idx}-${j}`} className="plan-chan">
                          Buat channel {CHANNEL_TYPE_LABEL[ch.type] || "#"} <strong>{ch.name}</strong>{" "}
                          ({ch.type})
                          {locked ? " · terkunci dari publik" : ""}
                          {ch.slowmode ? ` · slowmode ${ch.slowmode}d` : ""}
                          {ch.nsfw ? " · NSFW" : ""}
                        </li>
                      );
                    })}
                  </Fragment>
                ))}
              </ul>
              <p className="hint" style={{ marginBottom: 0 }}>
                Nama ditampilkan mentah (tanpa gaya font/emoji) — gaya diterapkan otomatis saat token
                dibuat.
              </p>
            </details>

            <div className="ready-box opt-box">
              <p className="mini-label" style={{ marginTop: 0 }}>
                Opsi eksekusi
              </p>
              <label className="check-row" htmlFor="opt-preview">
                <input
                  id="opt-preview"
                  type="checkbox"
                  checked={optPreview}
                  onChange={(e) => setOptPreview(e.target.checked)}
                />
                <span>
                  Mode pratinjau (dry-run) — bot hanya mensimulasikan, tidak membuat apa pun
                </span>
              </label>
              <label className="check-row" htmlFor="opt-notify">
                <input
                  id="opt-notify"
                  type="checkbox"
                  checked={optNotifyDm}
                  onChange={(e) => setOptNotifyDm(e.target.checked)}
                />
                <span>Beri tahu owner server lewat DM soal progres setup</span>
              </label>
              <label className="check-row" htmlFor="opt-wipe-roles">
                <input
                  id="opt-wipe-roles"
                  type="checkbox"
                  checked={optWipeRoles}
                  onChange={(e) => setOptWipeRoles(e.target.checked)}
                />
                <span>Hapus semua role lama kecuali role milik bot</span>
              </label>
              <p className="hint" style={{ marginBottom: 0 }}>
                Opsi ini disimpan bersama token dan dikerjakan bot saat /autosetup dijalankan.
              </p>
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
                Centang ketiga checklist kesiapan dan pastikan blueprint lolos cek validasi di atas
                dulu — ini mencegah token terbuang karena bot belum siap atau blueprint bermasalah.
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
              {(setupStatus?.state === "waiting" || setupStatus?.state === "running") &&
                !setupStatus?.cancelRequested && (
                  <button
                    type="button"
                    className="ghost danger-text"
                    onClick={handleStop}
                    disabled={stopBusy}
                    title="Bot akan berhenti di langkah berikutnya setelah memeriksa permintaan ini"
                  >
                    {stopBusy ? "Meminta berhenti…" : "Minta bot berhenti"}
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
                    {setupStatus.summary?.rolesWiped
                      ? ` Role lama dihapus (selain role bot): ${setupStatus.summary.rolesWiped}.`
                      : ""}
                  </>
                )}
                {setupStatus.state === "failed" && (
                  <>Setup gagal di Discord: {setupStatus.error || "error tidak diketahui."}</>
                )}
                {setupStatus.cancelRequested && (
                  <span className="status-cancel">
                    {" "}
                    Stop diminta — bot akan berhenti di langkah berikutnya.
                  </span>
                )}
                {Array.isArray(setupStatus.steps) && setupStatus.steps.length > 0 && (
                  <ul className="steps-list">
                    {setupStatus.steps.map((step, idx) => (
                      <li key={idx} className={`step-row step-state-${step.state}`}>
                        <span className="step-mark" aria-hidden="true">
                          {step.state === "done"
                            ? "✓"
                            : step.state === "running"
                              ? "▸"
                              : step.state === "failed"
                                ? "✕"
                                : step.state === "skipped"
                                  ? "–"
                                  : "○"}
                        </span>
                        <span>
                          {step.label}
                          {step.detail ? ` — ${step.detail}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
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
