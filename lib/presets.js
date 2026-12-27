// Preset blueprint statis — jalan pintas tanpa AI / tanpa API key.
// Config di sini mengikuti bentuk kanonis yang sama dengan hasil generate
// (dan batas validateConfig server: maks 20 role, 40 channel), jadi preset
// bisa langsung diedit, di-export, dan dibuat tokennya seperti biasa.
// BYOK tetap wajib hanya untuk *generate* — preset tidak memanggil AI.

export const BLUEPRINT_PRESETS = [
  {
    id: "komunitas",
    label: "Server Komunitas",
    desc: "Buat komunitas santai: pengumuman, obrolan, meme, dan ruang staff.",
    config: {
      roles: [
        { name: "Admin", color: "#d93a2b", hoist: true, mentionable: true, permissions: ["Administrator"] },
        { name: "Moderator", color: "#e8a33d", hoist: true, mentionable: true, permissions: ["ManageMessages", "KickMembers", "ViewChannel"] },
        { name: "Donatur", color: "#f4b942", hoist: true, mentionable: true, permissions: ["SendMessages", "ViewChannel", "Connect"] },
        { name: "Member", color: "#5865f2", hoist: false, mentionable: false, permissions: ["SendMessages", "ViewChannel", "Connect"] },
      ],
      categories: [
        {
          name: "📌 Informasi",
          channels: [
            { name: "pengumuman", type: "announcement", emoji: "📢", topic: "Info penting dari admin", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "peraturan", type: "text", emoji: "📜", topic: "Baca sebelum chat ya", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "perkenalan", type: "text", emoji: "👋", topic: "Sapa dulu biar akrab", slowmode: 0, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "💬 Obrolan",
          channels: [
            { name: "obrolan-umum", type: "text", emoji: "💬", topic: "Ngobrol apa saja yang sopan", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "meme", type: "text", emoji: "🎲", topic: "Meme & hal lucu", slowmode: 3, nsfw: false, permissionOverwrites: [] },
            { name: "tanya-jawab", type: "text", emoji: "❓", topic: "Bingung? Tanya di sini", slowmode: 0, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "🔊 Voice",
          channels: [
            { name: "Ngobrol Santai", type: "voice", emoji: "", topic: "", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "Ngobrol Santai 2", type: "voice", emoji: "", topic: "", slowmode: 0, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "🛠️ Staff",
          channels: [
            {
              name: "chat-staff", type: "text", emoji: "🔒", topic: "Khusus tim server", slowmode: 0, nsfw: false,
              permissionOverwrites: [
                { role: "@everyone", allow: [], deny: ["ViewChannel"] },
                { role: "Admin", allow: ["ViewChannel"], deny: [] },
                { role: "Moderator", allow: ["ViewChannel"], deny: [] },
              ],
            },
            {
              name: "log-mod", type: "text", emoji: "📋", topic: "Catatan tindakan moderasi", slowmode: 0, nsfw: false,
              permissionOverwrites: [
                { role: "@everyone", allow: [], deny: ["ViewChannel"] },
                { role: "Admin", allow: ["ViewChannel"], deny: [] },
                { role: "Moderator", allow: ["ViewChannel"], deny: [] },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    id: "gaming",
    label: "Server Gaming",
    desc: "Buat mabar dan turnamen kecil: cari tim, clip, dan voice scrim.",
    config: {
      roles: [
        { name: "Admin", color: "#d93a2b", hoist: true, mentionable: true, permissions: ["Administrator"] },
        { name: "Moderator", color: "#e8a33d", hoist: true, mentionable: true, permissions: ["ManageMessages", "KickMembers", "ViewChannel"] },
        { name: "Pro Player", color: "#b04a8a", hoist: true, mentionable: true, permissions: ["SendMessages", "ViewChannel", "Connect"] },
        { name: "Member", color: "#5865f2", hoist: false, mentionable: false, permissions: ["SendMessages", "ViewChannel", "Connect"] },
      ],
      categories: [
        {
          name: "📢 Info",
          channels: [
            { name: "pengumuman", type: "announcement", emoji: "📢", topic: "Info turnamen & update game", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "jadwal-turnamen", type: "text", emoji: "🗓️", topic: "Jadwal pertandingan terdekat", slowmode: 0, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "🎮 Main Bareng",
          channels: [
            { name: "cari-tim", type: "text", emoji: "🎮", topic: "Cari teman mabar di sini", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "clip-highlights", type: "text", emoji: "🎬", topic: "Pamer momen epic kamu", slowmode: 5, nsfw: false, permissionOverwrites: [] },
            { name: "meme-gaming", type: "text", emoji: "🎲", topic: "Receh gaming", slowmode: 3, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "🏆 Turnamen",
          channels: [
            { name: "pendaftaran", type: "text", emoji: "📝", topic: "Daftar tim untuk turnamen berikutnya", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "hasil-turnamen", type: "text", emoji: "🏆", topic: "Hasil dan klasemen terbaru", slowmode: 0, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "🔊 Voice",
          channels: [
            { name: "Lobby 1", type: "voice", emoji: "", topic: "", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "Lobby 2", type: "voice", emoji: "", topic: "", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            {
              name: "Scrim", type: "voice", emoji: "", topic: "", slowmode: 0, nsfw: false,
              permissionOverwrites: [
                { role: "@everyone", allow: [], deny: ["ViewChannel"] },
                { role: "Admin", allow: ["ViewChannel", "Connect"], deny: [] },
                { role: "Moderator", allow: ["ViewChannel", "Connect"], deny: [] },
                { role: "Pro Player", allow: ["ViewChannel", "Connect"], deny: [] },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    id: "kelas-online",
    label: "Kelas Online",
    desc: "Untuk les/bimbel: materi, kumpul tugas, diskusi, dan ruang guru privat.",
    config: {
      roles: [
        { name: "Guru", color: "#d93a2b", hoist: true, mentionable: true, permissions: ["ManageChannels", "ManageRoles", "ManageMessages", "ViewChannel"] },
        { name: "Asisten", color: "#e8a33d", hoist: true, mentionable: true, permissions: ["ManageMessages", "ViewChannel"] },
        { name: "Siswa", color: "#5865f2", hoist: false, mentionable: false, permissions: ["SendMessages", "ViewChannel", "Connect"] },
      ],
      categories: [
        {
          name: "📢 Pengumuman",
          channels: [
            { name: "pengumuman-guru", type: "announcement", emoji: "📢", topic: "Info kelas dari guru", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "jadwal-belajar", type: "text", emoji: "🗓️", topic: "Jadwal pertemuan minggu ini", slowmode: 0, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "📚 Materi & Tugas",
          channels: [
            { name: "materi", type: "text", emoji: "📚", topic: "Ringkasan dan file materi", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "kumpul-tugas", type: "text", emoji: "📝", topic: "Kumpulkan tugas sesuai format guru", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "hasil-dan-nilai", type: "text", emoji: "🏆", topic: "Pengumuman hasil latihan", slowmode: 0, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "💬 Diskusi",
          channels: [
            { name: "tanya-jawab", type: "text", emoji: "❓", topic: "Tanya pelajaran di sini", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "ngobrol", type: "text", emoji: "💬", topic: "Ngobrol santai antar siswa", slowmode: 3, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "🔊 Kelas Voice",
          channels: [
            { name: "Kelas Utama", type: "voice", emoji: "", topic: "", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "Ruang Belajar", type: "voice", emoji: "", topic: "", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            {
              name: "rapat-guru", type: "text", emoji: "🔒", topic: "Khusus guru & asisten", slowmode: 0, nsfw: false,
              permissionOverwrites: [
                { role: "@everyone", allow: [], deny: ["ViewChannel"] },
                { role: "Guru", allow: ["ViewChannel"], deny: [] },
                { role: "Asisten", allow: ["ViewChannel"], deny: [] },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    id: "toko-online",
    label: "Toko Online",
    desc: "Untuk jualan: katalog, cara order, testimoni, dan antrean admin.",
    config: {
      roles: [
        { name: "Owner", color: "#d93a2b", hoist: true, mentionable: true, permissions: ["Administrator"] },
        { name: "Admin Toko", color: "#e8a33d", hoist: true, mentionable: true, permissions: ["ManageChannels", "ManageMessages", "ViewChannel"] },
        { name: "Kurir", color: "#76a852", hoist: false, mentionable: true, permissions: ["SendMessages", "ViewChannel"] },
        { name: "Pelanggan", color: "#5865f2", hoist: false, mentionable: false, permissions: ["SendMessages", "ViewChannel", "Connect"] },
      ],
      categories: [
        {
          name: "🛍️ Katalog",
          channels: [
            { name: "katalog-produk", type: "announcement", emoji: "🛍️", topic: "Produk terbaru selalu di sini", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "promo", type: "announcement", emoji: "🏷️", topic: "Diskon dan promo berjalan", slowmode: 0, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "🧾 Cara Order",
          channels: [
            { name: "cara-order", type: "text", emoji: "🧾", topic: "Langkah order dari awal sampai selesai", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "format-order", type: "text", emoji: "📝", topic: "Contoh format pesan order yang benar", slowmode: 0, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "💬 Bantuan & Testimoni",
          channels: [
            { name: "tanya-admin", type: "text", emoji: "❓", topic: "Tanya stok & produk ke admin", slowmode: 0, nsfw: false, permissionOverwrites: [] },
            { name: "testimoni", type: "text", emoji: "⭐", topic: "Kiriman & ulasan pelanggan", slowmode: 5, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "🔊 Voice",
          channels: [
            { name: "CS Voice", type: "voice", emoji: "", topic: "", slowmode: 0, nsfw: false, permissionOverwrites: [] },
          ],
        },
        {
          name: "🔒 Staff",
          channels: [
            {
              name: "order-masuk", type: "text", emoji: "🔒", topic: "Antrean order yang perlu diproses", slowmode: 0, nsfw: false,
              permissionOverwrites: [
                { role: "@everyone", allow: [], deny: ["ViewChannel"] },
                { role: "Owner", allow: ["ViewChannel"], deny: [] },
                { role: "Admin Toko", allow: ["ViewChannel"], deny: [] },
              ],
            },
            {
              name: "stok-gudang", type: "text", emoji: "📋", topic: "Catatan stok barang", slowmode: 0, nsfw: false,
              permissionOverwrites: [
                { role: "@everyone", allow: [], deny: ["ViewChannel"] },
                { role: "Owner", allow: ["ViewChannel"], deny: [] },
                { role: "Admin Toko", allow: ["ViewChannel"], deny: [] },
                { role: "Kurir", allow: ["ViewChannel"], deny: [] },
              ],
            },
          ],
        },
      ],
    },
  },
];
