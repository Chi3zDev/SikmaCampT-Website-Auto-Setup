// Mapping buat font "small caps" - gak ada blok unicode linear buat ini,
// jadi tabelnya di-hardcode (huruf besar/kecil sumber dianggap sama).
const SMALL_CAPS_MAP = {
  a: "ᴀ", b: "ʙ", c: "ᴄ", d: "ᴅ", e: "ᴇ", f: "ꜰ", g: "ɢ", h: "ʜ",
  i: "ɪ", j: "ᴊ", k: "ᴋ", l: "ʟ", m: "ᴍ", n: "ɴ", o: "ᴏ", p: "ᴘ",
  q: "ǫ", r: "ʀ", s: "ꜱ", t: "ᴛ", u: "ᴜ", v: "ᴠ", w: "ᴡ", x: "x",
  y: "ʏ", z: "ᴢ",
};

// Mathematical Sans-Serif Bold - ini blok unicode resmi jadi bisa dihitung dari offset.
function toBoldSansChar(ch) {
  const code = ch.codePointAt(0);
  if (ch >= "a" && ch <= "z") return String.fromCodePoint(0x1d5ee + (code - 97));
  if (ch >= "A" && ch <= "Z") return String.fromCodePoint(0x1d5d4 + (code - 65));
  if (ch >= "0" && ch <= "9") return String.fromCodePoint(0x1d7ec + (code - 48));
  return ch;
}

export const FONT_STYLES = [
  { id: "normal", label: "Normal", transform: (s) => s },
  {
    id: "smallcaps",
    label: "ꜱᴍᴀʟʟ ᴄᴀᴘꜱ",
    transform: (s) =>
      [...s].map((ch) => SMALL_CAPS_MAP[ch.toLowerCase()] || ch).join(""),
  },
  {
    id: "boldsans",
    label: "𝗕𝗼𝗹𝗱 𝘀𝗮𝗻𝘀",
    transform: (s) => [...s].map(toBoldSansChar).join(""),
  },
];

// Pemisah/hiasan emoji buat nama channel. Fungsi return nama channel yang udah jadi.
// `position` dipakai khusus buat style "tree" (ᴘᴏsɪsɪ pertama/tengah/terakhir di dalam category).
export const CONNECTOR_STYLES = [
  {
    id: "none",
    label: "Tanpa hiasan",
    apply: (name) => name,
  },
  {
    id: "pipe",
    label: "emoji┃nama",
    apply: (name, emoji) => (emoji ? `${emoji}┃${name}` : name),
  },
  {
    id: "bracket",
    label: "「 emoji」 nama",
    apply: (name, emoji) => (emoji ? `「 ${emoji}」 ${name}` : name),
  },
  {
    id: "doublepipe",
    label: "emoji〢nama",
    apply: (name, emoji) => (emoji ? `${emoji}〢${name}` : name),
  },
  {
    id: "dashpipe",
    label: "emoji┆nama",
    apply: (name, emoji) => (emoji ? `${emoji}┆${name}` : name),
  },
  {
    id: "tree",
    label: "Garis (╭・│╰・)",
    apply: (name, emoji, position) => {
      const connector = position === "first" ? "╭・" : position === "last" ? "╰・" : "│";
      return emoji ? `${emoji}${connector}${name}` : `${connector}${name}`;
    },
  },
];

export function getFontStyle(id) {
  return FONT_STYLES.find((f) => f.id === id) || FONT_STYLES[0];
}

export function getConnectorStyle(id) {
  return CONNECTOR_STYLES.find((c) => c.id === id) || CONNECTOR_STYLES[0];
}

// ---------------------------------------------------------------------------
// Anti emoji-dobel
//
// Penyebab bug emoji dobel: AI sering mengembalikan emoji di DUA tempat
// sekaligus, misalnya { name: "📢-pengumuman", emoji: "📢" }. Connector style
// lalu menambah emoji lagi di depan -> "📢┃📢-pengumuman".
//
// Fix-nya ada di 3 lapis:
//  1. prompt AI disuruh naruh emoji HANYA di field `emoji` (lib/prompt.js)
//  2. config dari AI dibersihkan server-side (sanitizeConfig di lib/prompt.js)
//  3. applyStyle di bawah membersihkan lagi sebelum emoji ditempel, plus
//     dedupeStyledName() buat config yang sudah terlanjur ber-emoji-dobel
//     (dipakai juga di POST /api/setup sebelum config disimpan).
// ---------------------------------------------------------------------------

const EXTENDED_PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

// Karakter pemisah/dekorasi yang biasa ditulis AI di antara emoji dan nama:
// spasi, strip, semua gaya garis connector, kurung, titik dua, dsb.
const SEPARATOR_CHARS = new Set([
  " ", "\t", "-", "–", "—", "─", "_", "~", "*", ":", "：", "·", "•", "/",
  "\\", "|", "┃", "‖", "〢", "┆", "│", "╭", "╰", "・", "「", "」", "[", "]",
  "(", ")", "<", ">", "{", "}", "\"", "'",
]);

let segmenter = null;
function graphemes(str) {
  const s = String(str ?? "");
  try {
    if (!segmenter && typeof Intl !== "undefined" && Intl.Segmenter) {
      segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    }
    if (segmenter) return [...segmenter.segment(s)].map((part) => part.segment);
  } catch {
    // browser lama tanpa Segmenter: fallback per-codepoint di bawah
  }
  return [...s];
}

export function isEmojiGrapheme(g) {
  if (!g) return false;
  if (EXTENDED_PICTOGRAPHIC.test(g)) return true;
  // keycap (#️⃣, 1️⃣) & simbol teks yang diikuti variation selector
  if (g.includes("️⃣") || g.includes("⃣")) return true;
  if (/^[#*0-9]️/.test(g)) return true;
  for (const ch of g) {
    const cp = ch.codePointAt(0);
    if (
      (cp >= 0x1f000 && cp <= 0x1faff) ||
      (cp >= 0x2600 && cp <= 0x27bf) ||
      (cp >= 0x2300 && cp <= 0x23ff) ||
      (cp >= 0x2b00 && cp <= 0x2bff) ||
      cp === 0xfe0f ||
      cp === 0x200d
    ) {
      return true;
    }
  }
  return false;
}

export function extractFirstEmoji(str) {
  for (const g of graphemes(str)) {
    if (isEmojiGrapheme(g)) return g;
  }
  return "";
}

function isSeparatorGrapheme(g) {
  return SEPARATOR_CHARS.has(g);
}

// Pisahkan emoji + pemisah di awal string. Contoh:
//   "📢┃📢-pengumuman" -> { emoji: "📢", rest: "pengumuman" }
//   "「 📢 」pengumuman" -> { emoji: "📢", rest: "pengumuman" }
//   "pengumuman"        -> { emoji: "",   rest: "pengumuman" }
export function splitLeadingEmoji(name) {
  const units = graphemes(name);
  let emoji = "";
  let i = 0;
  while (i < units.length) {
    const g = units[i];
    if (isEmojiGrapheme(g)) {
      if (!emoji) emoji = g;
      i++;
    } else if (isSeparatorGrapheme(g)) {
      i++;
    } else {
      break;
    }
  }
  return { emoji, rest: units.slice(i).join("").trim() };
}

export function stripLeadingEmoji(name) {
  return splitLeadingEmoji(name).rest;
}

// Bersihkan satu channel mentah dari AI: nama tanpa emoji sama sekali,
// emoji diambil (satu saja) dari field `emoji`, fallback ke emoji di nama.
export function cleanChannel(ch) {
  if (!ch || typeof ch !== "object") return ch;
  const fromField = extractFirstEmoji(ch.emoji || "");
  const { emoji: fromName, rest } = splitLeadingEmoji(ch.name || "");
  const name = rest || String(ch.name || "").trim();
  return { ...ch, name, emoji: fromField || fromName || "" };
}

// Buang emoji kedua kalau sebuah nama yang SUDAH distyle ternyata berawal
// "emoji <pemisah> emoji <pemisah> nama". Separator & emoji pertama dipertahankan.
export function dedupeStyledName(name) {
  const str = String(name ?? "").trim();
  const units = graphemes(str);

  // Cari emoji pertama di kepala string (lewati pemisah pembuka kayak 「)
  let i = 0;
  while (i < units.length && isSeparatorGrapheme(units[i])) i++;
  if (i >= units.length || !isEmojiGrapheme(units[i])) return str;
  const firstEmoji = units[i];
  i++;

  // Kumpulkan pemisah persis apa adanya sampai konten berikutnya
  let separator = "";
  while (i < units.length && isSeparatorGrapheme(units[i])) {
    separator += units[i];
    i++;
  }
  if (i >= units.length) return str; // cuma emoji + pemisah, biarkan

  // Konten berikutnya ternyata emoji lagi -> dobel, buang emoji itu + pemisahnya
  if (isEmojiGrapheme(units[i])) {
    const { rest } = splitLeadingEmoji(units.slice(i).join(""));
    // Kalau dua emoji menempel langsung (📢📢 INFORMASI), sisakan satu spasi
    // biar hasilnya tetap "📢 INFORMASI", bukan "📢INFORMASI".
    return dedupeStyledName(`${firstEmoji}${separator || " "}${rest}`);
  }
  return str;
}

// Terapkan font + connector style ke seluruh config (roles, categories, channels).
// Font style kena ke semua nama. Connector style (emoji+garis) cuma kena ke nama channel.
export function applyStyle(config, fontStyleId, connectorStyleId) {
  if (!config) return config;

  const font = getFontStyle(fontStyleId);
  const connector = getConnectorStyle(connectorStyleId);

  const roles = (config.roles || []).map((role) => ({
    ...role,
    name: font.transform(role.name),
  }));

  const categories = (config.categories || []).map((cat) => {
    const channels = cat.channels || [];
    const styledChannels = channels.map((rawCh, idx) => {
      const position = idx === 0 ? "first" : idx === channels.length - 1 ? "last" : "middle";
      // Bersihkan dulu: nama channel dari AI sering sudah ber-emoji padahal
      // emoji juga ada di field terpisah. Tanpa ini hasilnya emoji dobel.
      const ch = cleanChannel(rawCh);
      const styledBaseName = font.transform(ch.name);
      return {
        ...ch,
        name: dedupeStyledName(connector.apply(styledBaseName, ch.emoji, position)),
      };
    });
    return {
      ...cat,
      name: dedupeStyledName(font.transform(cat.name)),
      channels: styledChannels,
    };
  });

  return { roles, categories };
}
