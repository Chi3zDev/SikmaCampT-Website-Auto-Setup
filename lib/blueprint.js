// Helper blueprint sisi klien: normalisasi file impor, payload export, dan
// pemeriksaan nama sebelum token dibuat. Batasnya mengikuti validateConfig
// di server (lib/prompt.js) supaya hasil impor/edit tidak ditolak server.

export const BLUEPRINT_LIMITS = {
  maxRoles: 20,
  maxChannels: 40,
  maxCategories: 50,
  maxNameLength: 100,
};

const CHANNEL_TYPES = new Set(["text", "voice", "announcement", "forum"]);
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function cleanString(v, max) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function cleanStringList(v, maxItems = 50) {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x) => typeof x === "string" && x.trim())
    .map((x) => x.trim())
    .slice(0, maxItems);
}

// Rapikan daftar permissionOverwrites (level channel maupun kategori):
// buang entri yang allow & deny-nya sama-sama kosong.
function cleanOverwrites(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((ow) => ({
      role: cleanString(ow?.role, BLUEPRINT_LIMITS.maxNameLength) || "@everyone",
      allow: cleanStringList(ow?.allow),
      deny: cleanStringList(ow?.deny),
    }))
    .filter((ow) => ow.allow.length > 0 || ow.deny.length > 0);
}

// Normalisasi blueprint dari file impor menjadi config kanonis
// { roles, categories } yang siap dipakai (dan lolos validateConfig server).
// Menerima config polos maupun file export dari situs ini
// (object dengan field `config`). Mengembalikan { config } atau { error }.
export function normalizeBlueprintConfig(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "file bukan object JSON blueprint." };
  }
  const raw =
    input.config && typeof input.config === "object" && !Array.isArray(input.config)
      ? input.config
      : input;

  if (!Array.isArray(raw.categories)) {
    return { error: "\"categories\" harus berupa array." };
  }
  if (raw.roles !== undefined && !Array.isArray(raw.roles)) {
    return { error: "\"roles\" harus berupa array." };
  }

  const rawRoles = raw.roles || [];
  if (rawRoles.length > BLUEPRINT_LIMITS.maxRoles) {
    return { error: `role terlalu banyak (${rawRoles.length}), maks ${BLUEPRINT_LIMITS.maxRoles}.` };
  }
  const roles = [];
  for (let i = 0; i < rawRoles.length; i++) {
    const r = rawRoles[i] || {};
    const name = cleanString(r.name, BLUEPRINT_LIMITS.maxNameLength);
    if (!name) return { error: `role ke-${i + 1} tidak punya nama.` };
    roles.push({
      name,
      color: HEX_COLOR.test(r.color || "") ? r.color.toLowerCase() : "#e8a33d",
      hoist: !!r.hoist,
      mentionable: !!r.mentionable,
      permissions: cleanStringList(r.permissions),
    });
  }

  let totalChannels = 0;
  const categories = [];
  for (let i = 0; i < raw.categories.length; i++) {
    const cat = raw.categories[i] || {};
    const catName = cleanString(cat.name, BLUEPRINT_LIMITS.maxNameLength);
    if (!catName) return { error: `kategori ke-${i + 1} tidak punya nama.` };

    const rawChannels = Array.isArray(cat.channels) ? cat.channels : [];
    const channels = [];
    for (let j = 0; j < rawChannels.length; j++) {
      const ch = rawChannels[j] || {};
      const name = cleanString(ch.name, BLUEPRINT_LIMITS.maxNameLength);
      if (!name) {
        return { error: `channel ke-${j + 1} di kategori "${catName}" tidak punya nama.` };
      }
      totalChannels++;
      if (totalChannels > BLUEPRINT_LIMITS.maxChannels) {
        return { error: `channel terlalu banyak (maks ${BLUEPRINT_LIMITS.maxChannels}).` };
      }
      const slowmode = Number.isFinite(ch.slowmode)
        ? Math.min(21600, Math.max(0, Math.floor(ch.slowmode)))
        : 0;
      const overwrites = cleanOverwrites(ch.permissionOverwrites);
      channels.push({
        name,
        type: CHANNEL_TYPES.has(ch.type) ? ch.type : "text",
        topic: cleanString(ch.topic, 500),
        emoji: cleanString(ch.emoji, 8),
        nsfw: !!ch.nsfw,
        slowmode,
        permissionOverwrites: overwrites,
      });
    }
    categories.push({
      name: catName,
      permissionOverwrites: cleanOverwrites(cat.permissionOverwrites),
      channels,
    });
  }

  return { config: { roles, categories } };
}

// Payload file export: config mentah dibungkus metadata supaya bisa dikenali
// kembali saat impor (config polos tanpa bungkus juga tetap diterima).
export function buildBlueprintExport(config) {
  return {
    app: "autosetup-discord",
    kind: "blueprint",
    version: 1,
    exportedAt: new Date().toISOString(),
    config,
  };
}

// Pemeriksaan cepat config hasil edit sebelum POST /api/setup: nama wajib
// terisi dan batas jumlah tidak terlampaui. Mengembalikan pesan error
// (string) atau null kalau aman.
export function findBlueprintNameErrors(config) {
  if (!config || typeof config !== "object") {
    return "Blueprint belum ada — generate atau impor dulu.";
  }
  const roles = config.roles || [];
  if (roles.length > BLUEPRINT_LIMITS.maxRoles) {
    return `Terlalu banyak role (maks ${BLUEPRINT_LIMITS.maxRoles}). Hapus sebagian di mode Edit.`;
  }
  if (roles.some((r) => !r || !String(r.name || "").trim())) {
    return "Ada role yang namanya masih kosong. Isi namanya dulu di mode Edit.";
  }

  let totalChannels = 0;
  for (const cat of config.categories || []) {
    if (!cat || !String(cat.name || "").trim()) {
      return "Ada kategori yang namanya masih kosong. Isi namanya dulu di mode Edit.";
    }
    for (const ch of cat.channels || []) {
      totalChannels++;
      if (!ch || !String(ch.name || "").trim()) {
        return "Ada channel yang namanya masih kosong. Isi namanya dulu di mode Edit.";
      }
      if (ch.permissionOverwrites !== undefined && !Array.isArray(ch.permissionOverwrites)) {
        return `Channel "${ch.name}": permissionOverwrites harus array.`;
      }
    }
    if (cat.permissionOverwrites !== undefined && !Array.isArray(cat.permissionOverwrites)) {
      return `Kategori "${cat.name}": permissionOverwrites harus array.`;
    }
  }
  if (totalChannels > BLUEPRINT_LIMITS.maxChannels) {
    return `Terlalu banyak channel (maks ${BLUEPRINT_LIMITS.maxChannels}). Hapus sebagian di mode Edit.`;
  }
  return null;
}

// Laporan validasi & risiko untuk panel "cek blueprint" di website.
// Mengembalikan { errors, warnings } (pesan string). Error bersifat
// memblokir pembuatan token; warning hanya pengingat. Pemeriksaan ini
// murni di klien — server (validateConfig) tetap penjaga terakhir.
const DANGEROUS_ROLE_PERMISSIONS = new Set([
  "Administrator",
  "ManageRoles",
  "ManageGuild",
  "ManageChannels",
  "BanMembers",
  "KickMembers",
]);
const STAFF_LIKE_NAME = /(staff|admin|mod|internal|privat|private|rahasia)/i;

export function buildValidationReport(config) {
  const errors = [];
  const warnings = [];
  if (!config || typeof config !== "object") {
    errors.push("Blueprint belum ada — generate atau impor dulu.");
    return { errors, warnings };
  }
  const roles = config.roles || [];
  const categories = config.categories || [];

  const roleNames = new Set();
  const seenRoles = new Set();
  for (const r of roles) {
    const key = String(r?.name || "").trim().toLowerCase();
    if (key && seenRoles.has(key)) {
      errors.push(`Nama role duplikat: "${r.name}" muncul lebih dari sekali.`);
    }
    if (key) seenRoles.add(key);
    if (r?.name) roleNames.add(r.name);
    const dangerous = (r?.permissions || []).filter((p) =>
      DANGEROUS_ROLE_PERMISSIONS.has(p)
    );
    if (dangerous.length) {
      warnings.push(
        `Role "${r.name}" punya permission sensitif: ${dangerous.join(", ")}. Pastikan memang perlu.`
      );
    }
  }

  const checkOverwrites = (ownerLabel, list) => {
    for (const ow of list || []) {
      if (ow.role !== "@everyone" && !roleNames.has(ow.role)) {
        errors.push(
          `${ownerLabel}: overwrite menunjuk role yang tidak ada ("${ow.role}"). Perbaiki atau hapus entry-nya.`
        );
      }
      const both = (ow.allow || []).filter((p) => (ow.deny || []).includes(p));
      if (both.length) {
        errors.push(
          `${ownerLabel}: permission ${both.join(", ")} sekaligus allow & deny untuk "${ow.role}". Pilih salah satu.`
        );
      }
    }
  };

  for (const cat of categories) {
    checkOverwrites(`Kategori "${cat.name}"`, cat.permissionOverwrites);
    const chans = cat.channels || [];
    if (!chans.length) {
      warnings.push(`Kategori "${cat.name}" kosong — tidak ada channel yang akan dibuat darinya.`);
    }
    if (chans.length > 50) {
      errors.push(
        `Kategori "${cat.name}" punya ${chans.length} channel (batas Discord 50 per kategori).`
      );
    }
    const seenChans = new Set();
    for (const ch of chans) {
      const key = String(ch.name || "").trim().toLowerCase();
      if (key && seenChans.has(key)) {
        errors.push(`Di kategori "${cat.name}", nama channel duplikat: "${ch.name}".`);
      }
      if (key) seenChans.add(key);
      checkOverwrites(`Channel "${ch.name}"`, ch.permissionOverwrites);
      const lockedFromEveryone = (ch.permissionOverwrites || []).some(
        (ow) => ow.role === "@everyone" && (ow.deny || []).includes("ViewChannel")
      );
      if (STAFF_LIKE_NAME.test(ch.name || "") && !lockedFromEveryone) {
        warnings.push(
          `Channel "${ch.name}" terdengar privat tapi @everyone masih bisa melihatnya — pertimbangkan mengunci lewat overwrite.`
        );
      }
    }
  }
  return { errors, warnings };
}
