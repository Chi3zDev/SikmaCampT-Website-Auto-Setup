// Penjelasan permission Discord dalam bahasa sehari-hari (Bahasa Indonesia).
// Dipakai modal detail saat nama role / kategori / channel diklik di preview
// blueprint, supaya pengguna paham permission apa yang sebenarnya diberikan
// ke tiap role dan channel oleh blueprint yang dibuat AI.

export const PERMISSION_DESCRIPTIONS = {
  Administrator:
    "Kekuatan penuh: bisa melakukan hampir semua hal di server, termasuk mengubah pengaturan server dan permission role lain. Sangat berbahaya kalau disalahgunakan — cukup berikan ke owner saja.",
  ManageChannels: "Bisa membuat, mengedit, dan menghapus channel dan kategori.",
  ManageRoles: "Bisa membuat role baru dan mengedit role yang posisinya lebih rendah dari role miliknya.",
  ManageGuild: "Bisa mengubah nama, ikon, dan pengaturan umum server.",
  ManageEmojisAndStickers: "Bisa menambah dan menghapus emoji/stiker custom server.",
  ManageGuildExpressions: "Bisa menambah dan menghapus emoji, stiker, dan soundboard custom server.",
  ManageEvents: "Bisa membuat dan mengelola event terjadwal di server.",
  CreateEvents: "Bisa membuat event terjadwal di server.",
  ViewChannel: "Bisa melihat channel ini. Tanpa permission ini, channel tidak muncul sama sekali buat role tersebut.",
  SendMessages: "Bisa mengirim pesan teks di channel ini.",
  SendMessagesInThreads: "Bisa mengirim pesan di dalam thread.",
  CreatePublicThreads: "Bisa memulai thread publik yang bisa dilihat semua orang.",
  CreatePrivateThreads: "Bisa memulai thread privat yang hanya bisa dilihat orang yang diundang.",
  ManageThreads: "Bisa mengunci, mengedit, dan menghapus thread milik siapa pun.",
  EmbedLinks: "Link yang dikirim akan tampil sebagai embed (pratinjau berbingkai) di channel.",
  AttachFiles: "Bisa mengunggah file dan gambar di channel ini.",
  ReadMessageHistory: "Bisa men-scroll dan membaca pesan-pesan lama di channel ini.",
  MentionEveryone: "Bisa me-mention @everyone, @here, dan semua role sekaligus.",
  AddReactions: "Bisa menambahkan reaksi emoji ke pesan orang lain.",
  UseExternalEmojis: "Bisa memakai emoji dari server lain (bukan emoji bawaan server ini).",
  UseExternalStickers: "Bisa memakai stiker dari server lain.",
  ManageMessages: "Bisa menghapus pesan siapa pun dan menyematkan (pin) pesan di channel ini.",
  PinMessages: "Bisa menyematkan (pin) pesan di channel ini.",
  SendPolls: "Bisa membuat polling di channel ini.",
  SendTTSMessages: "Bisa mengirim pesan text-to-speech (/tts) yang dibacakan keras-keras.",
  UseEmbeddedActivities: "Bisa memulai aktivitas bersama (nonton bareng, game) di voice channel.",
  UseApplicationCommands: "Bisa memakai command dari bot (yang diawali garis miring).",
  Connect: "Bisa bergabung ke voice channel ini.",
  Speak: "Bisa berbicara dengan mikrofon di voice channel ini.",
  Stream: "Bisa membagikan layar atau kamera (video) di voice channel ini.",
  UseSoundboard: "Bisa memainkan soundboard di voice channel ini.",
  UseVAD: "Suaranya terdeteksi otomatis saat bicara (voice activity), tanpa perlu push-to-talk.",
  PrioritySpeaker: "Suaranya diprioritaskan saat banyak orang bicara bersamaan di voice.",
  MuteMembers: "Bisa membisukan mikrofon member lain secara paksa di voice channel.",
  DeafenMembers: "Bisa memaksa member lain menonaktifkan audio (deafen) di voice channel.",
  MoveMembers: "Bisa memindahkan member dari satu voice channel ke voice channel lain.",
  RequestToSpeak: "Bisa mengajukan diri untuk ikut bicara di stage channel.",
  ChangeNickname: "Bisa mengubah nama panggilan (nickname) miliknya sendiri.",
  ManageNicknames: "Bisa mengubah nama panggilan member lain.",
  KickMembers: "Bisa mengeluarkan member dari server. Member tersebut masih bisa bergabung lagi kalau punya link undangan.",
  BanMembers: "Bisa memblokir member dari server, sehingga tidak bisa bergabung lagi sampai blokirnya dicabut.",
  ModerateMembers: "Bisa memberi timeout (mute sementara) ke member, biasanya sampai 28 hari.",
  ViewAuditLog: "Bisa melihat log audit: catatan siapa melakukan apa di server.",
  ViewGuildInsights: "Bisa melihat analitik server (statistik pertumbuhan dan aktivitas).",
  ManageWebhooks: "Bisa membuat dan mengelola webhook di channel ini.",
  SendVoiceMessages: "Bisa mengirim pesan suara (voice message) di channel ini.",
};

export function prettyPermission(name) {
  return String(name || "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
}

export function describePermission(name) {
  if (!name) return "";
  return (
    PERMISSION_DESCRIPTIONS[name] ||
    `Permission "${prettyPermission(name)}" — hak akses Discord terkait aksi ini untuk role yang memilikinya.`
  );
}

export const CHANNEL_TYPE_INFO = {
  text: {
    label: "Text",
    desc: "Channel chat teks biasa. Semua pembahasan tertulis berlangsung di sini — bisa diberi topik, slowmode, dan permission per-role.",
  },
  voice: {
    label: "Voice",
    desc: "Channel suara untuk ngobrol pakai mikrofon. Permission yang relevan di sini adalah bergabung (Connect) dan berbicara (Speak), bukan mengirim pesan teks.",
  },
  announcement: {
    label: "Announcement",
    desc:
      "Channel pengumuman untuk berita resmi server. Di server bertipe Community, biasanya member biasa hanya bisa membaca — yang bisa mengirim cuma role yang diberi permission SendMessages lewat overwrite.",
  },
  forum: {
    label: "Forum",
    desc: "Channel forum: setiap postingan menjadi thread sendiri dengan judul, cocok untuk diskusi terstruktur, laporan bug, atau showcase karya.",
  },
};

export function describeChannelType(type) {
  return CHANNEL_TYPE_INFO[type] || CHANNEL_TYPE_INFO.text;
}

// Permission channel yang paling sering dipakai — ditampilkan sebagai kolom
// matriks di editor overwrite visual.
export const COMMON_CHANNEL_PERMISSIONS = [
  "ViewChannel",
  "SendMessages",
  "SendMessagesInThreads",
  "AddReactions",
  "EmbedLinks",
  "AttachFiles",
  "ReadMessageHistory",
  "MentionEveryone",
  "Connect",
  "Speak",
  "Stream",
];

// Permission role yang sensitif/berbahaya — editor memberi tanda peringatan.
export const DANGEROUS_PERMISSIONS = new Set([
  "Administrator",
  "ManageRoles",
  "ManageGuild",
  "ManageChannels",
  "BanMembers",
  "KickMembers",
]);
