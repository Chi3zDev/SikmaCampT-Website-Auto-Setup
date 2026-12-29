# Autosetup Web — Bengkel Blueprint Discord

Website AI generator buat bagian pertama dari project autosetup bot: user deskripsiin server Discord yang diinginkan, AI generate rancangan (roles + categories + channels) dalam JSON, user konfirmasi, lalu website ngasih **token** sekali-pakai. Token itu nanti dipakai bot Discord lewat command `/autosetup <token>`.

> **Edisi Natal:** langit malam berbintang + bulan, lampu natal yang bergoyang, kembang api, Santa & rusa beterbangan melintas di atas layar — lengkap dengan bunyi lonceng kereta, tawa "ho ho ho", dan sesekali menjatuhkan kado berparasut yang mendarat di salju dasar halaman dekat pohon natal, salju menumpuk **di tepi atas heading, panel, dan tombol** — bisa meleleh saat kursor diarahkan ke atasnya, ambruk saat diklik, dan runtuh sendiri kalau tumbuh sampai menyentuh teks di atas tombol — manusia salju yang tumbuh sendiri di atas tumpukan panel, kembang api 6 jenis dengan bunyi letusan masing-masing (semua disintesis WebAudio), angin, awan, meteor, dan hutan pinus + dua pohon natal besar di dasar halaman (berdiri di atas tanah bersalju berbukit di tepian paling bawah dokumen, muncul saat kamu scroll sampai dasar). Semua digambar satu canvas `pointer-events: none` (`app/components/ChristmasEffects.js`), jadi tidak pernah menghalangi klik tombol.

> **Kredit suara:** lonceng kereta "Sleigh bells jingling, then fading" oleh GowlerMusic — CC BY 4.0 (freesound.org/people/GowlerMusic/sounds/265458); tawa Santa "Santa's deep ho ho ho" oleh Orange Free Sounds — domain publik (orangefreesounds.com/ho-ho-ho). Kedua file tersimpan di `public/sfx/` dan diperoleh lewat repo mayerwin/christmas-soundboard.

## API key milik pengguna (wajib) — tidak ada key server

Website ini **tidak menyediakan API key AI sama sekali** (biar kuota/tagihan pemilik website tidak dipakai pengunjung sembarangan). Buat generate, pengguna **wajib** mengisi API key miliknya sendiri di langkah 02 halaman utama, dengan pilihan provider + model:

| Provider | Model bawaan yang bisa dipilih |
|---|---|
| Gemini (Google AI) | Gemini 4 Hydrogen (penerus Flash), 4 Neon, 4 Carbon, 3.8 Flash, 3.6 Flash, 3.5 Flash-Lite |
| ChatGPT (OpenAI) | GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna, GPT-5.4, GPT-5.4 mini |
| Claude (Anthropic) | Sonnet 5.6, Haiku 5.5, Opus 5.6, Fable 5.2 |
| Groq | GPT-OSS 120B, GPT-OSS 20B, Qwen 3.8 27B (preview) |
| OpenRouter | GPT-6 Luna, GPT-6.2 Sol, Gemini 4 Neon/Carbon, Claude Sonnet 5.6, DeepSeek V4.1 Flash 1214 |
| DeepSeek | DeepSeek V4.1 Flash (`deepseek-flash`), V4 Pro (difase-out) |
| Custom | endpoint OpenAI-compatible apa pun + Base URL sendiri |

Cara kerjanya:

- Tombol **Generate** tidak aktif sampai API key (dan, untuk provider custom, Base URL + nama model) terisi. Di server, request tanpa key langsung ditolak `400` — tidak ada fallback ke env apa pun.
- Key user hanya disimpan di `localStorage` browsernya sendiri (bisa dimatikan lewat checkbox "ingat di browser ini"), dan hanya dikirim ke `POST /api/generate` **saat generate**.
- Di server, key dipakai sekali buat manggil provider lalu dibuang: **tidak disimpan, tidak masuk penyimpanan token, tidak ditulis ke log.**
- Daftar provider/model ada di `lib/aiProviders.js` (client & server berbagi file yang sama, tanpa secret), diperbarui per **26 Desember 2026** mengikuti katalog resmi tiap provider. Model lama yang sudah retired otomatis diarahkan ke pengganti resminya (`replacementForRetiredModel`), jadi pengguna lama tidak error. Model di luar preset bisa diketik manual.
- Base URL custom divalidasi ketat (wajib https, port 443 saja, localhost/IP privat/metadata ditolak) supaya tidak bisa dipakai buat SSRF dari server.

## Fix emoji dobel di channel

Dulu nama channel kadang keluar dobel emoji seperti `📢┃📢-pengumuman`, karena AI menaruh emoji di `name` sekaligus di field `emoji`, lalu website menempelkan lagi. Sudah diperbaiki berlapis:

1. Prompt AI (`lib/prompt.js`) disuruh menaruh emoji **hanya** di field `emoji` (satu saja), `name` tanpa emoji sama sekali.
2. `sanitizeConfig()` di server membersihkan hasil AI sebelum dikirim ke browser.
3. `applyStyle()` di `lib/textStyle.js` membersihkan lagi sebelum emoji ditempel sesuai gaya pemisah pilihan user, dan `POST /api/setup` menjalankan `dedupeStyledName()` sebagai pengaman terakhir sebelum config disimpan ke Supabase.

## Penjelasan permission di preview

Nama **role**, **kategori**, dan **channel** di panel hasil blueprint bisa diklik (ada hint teksnya dan ikon ⓘ). Klik akan membuka modal berisi penjelasan permission-nya dalam bahasa sehari-hari (kamus di `lib/permissionInfo.js`):

- **Role** — daftar permission role tersebut beserta artinya, plus info hoist/mentionable.
- **Channel** — tipe channel, topik, slowmode, status NSFW, dan tiap overwrite permission (role apa boleh/tidak boleh apa).
- **Kategori** — daftar isi kategorinya; nama channel di modal bisa diklik lagi untuk lanjut ke detail channel.

## Edit blueprint, export/import JSON, dan contoh prompt

- Hasil generate bisa **diubah** sebelum token dibuat: klik tombol **Edit** di panel hasil, lalu ganti nama role/kategori/channel, warna role, tipe channel, tambah/hapus item (batas: 20 role, 40 channel). Gaya font & pemisah emoji tetap diterapkan otomatis di mode **Pratinjau**.
- Panel hasil punya dua mode tampilan: **Kartu** (chip role + daftar kategori) dan **Pohon** (outline kategori → channel, lalu role) — klik nama tetap membuka penjelasan permission.
- **Unduh JSON** mengunduh blueprint (config mentah + metadata) sebagai file `blueprint-autosetup.json`. **Impor JSON** di langkah 03 memuat file tersebut (atau file blueprint sejenis) tanpa generate — tanpa API key. Normalisasi & batas jumlahnya ada di `lib/blueprint.js`.
- Chip contoh prompt di langkah 03 mengisi deskripsi server dengan satu klik.

## Preset, checklist, autosave & status token live

- **Preset** (`lib/presets.js`): blueprint statis Komunitas/Gaming/Kelas Online/Toko Online — panel "Jalan pintas" di halaman utama memuatnya tanpa AI/API key; setelah itu bisa diedit dan dibuatkan token seperti biasa.
- **Cascade rename role**: mengganti nama role di mode Edit otomatis memperbarui `permissionOverwrites` yang menunjuk nama lama; menghapus role membersihkan overwrite terkait supaya tidak yatim.
- **Checklist kesiapan**: tombol "Konfirmasi & buat token" hanya aktif setelah tiga hal dicentang (bot sudah diundang ke server tujuan, pengguna punya Manage Server, hierarki role bot sudah benar).
- **Autosave**: config/prompt/gaya terakhir tersimpan di localStorage (`autosetup:draft:v1`, tanpa API key) dan ditawarkan untuk dipulihkan lewat banner setelah refresh. API key tetap hanya di storage BYOK (`autosetup:byok:v1`).
- **Token**: panel token menampilkan countdown live, peringatan <5 menit, tombol "Salin perintah lengkap" (`/autosetup token:…`), dan "Buat token baru" setelah hangus — blueprint tidak perlu digenerate ulang.
- **Editor lanjutan**: mode Edit punya editor permission role (preset Administrator/Moderator/Member + centang per permission, dengan tanda ⚠ untuk yang sensitif), hoist/mentionable, topik/slowmode/NSFW channel, matriks overwrite visual per channel **dan per kategori** (klik sel: netral → allow → deny), resep channel sekali klik (Staff only, Pengumuman terkunci, Read-only, Forum Q&A, Slow chat), dan geser urutan role/kategori/channel (seret gagang ⠿ atau tombol ↑ ↓). Sebelum token dibuat ada laporan validasi blueprint (duplikat, referensi overwrite yatim, permission sensitif) dan rencana aksi bot rinci.
- **Revisi AI & pustaka**: kotak "Revisi dengan AI" di panel hasil mengedit blueprint yang sudah ada lewat instruksi teks (BUKAK key sendiri, sama seperti generate). Pustaka blueprint menyimpan sampai 24 blueprint bernama di localStorage browser untuk dipakai ulang tanpa generate/impor ulang.

### Status setup live (kontrak API untuk bot)

Bot memperbarui status token lewat endpoint berkunci secret yang sama dengan pengambilan config (header `x-bot-secret` = `AUTOSETUP_BOT_SECRET`):

- `GET /api/setup/[token]` (lama): mengambil config sekali pakai; status otomatis berubah `waiting → running`.
- `POST /api/setup/[token]/status` — body `{ "state": "running" | "done" | "failed", "summary": { "roles": n, "categories": n, "channels": n, "wiped": n }, "error": "..." }`. Field `error` wajib untuk `"failed"`. Status final (`done`/`failed`) tidak bisa ditimpa lagi (409).
- `GET /api/setup/[token]/status` — dibaca panel token di browser (polling 4 detik): `{ state, summary?, error?, createdAt, startedAt?, updatedAt }`; 404 kalau status sudah kedaluwarsa.

Di sisi bot: panggil `done` setelah build selesai dengan ringkasan dari executor, dan `failed` (dengan pesan error) bila build melempar exception — supaya pengguna melihat hasil akhirnya dari website, bukan hanya dari pesan Discord.

### Opsi token, langkah live, stop & DM owner (kontrak bot)

Token sekarang membawa **opsi eksekusi** dari panel "Opsi eksekusi" website. `POST /api/setup` menerima `options` (disanitasi server; nilai liar dibuang):

```json
{ "mode": "apply" | "preview", "notifyOwnerDm": true, "wipeRoles": "exceptBot" | "keep" }
```

- `GET /api/setup/[token]` membalas `{ config, options }` (`options` vakum `{}` untuk token lama). Bot membacanya sebelum eksekusi.
- **`mode: "preview"`** (dry-run): bot **tidak** membuat/menghapus apa pun — hanya mensimulasikan rencana, tetap mengirim `steps` dan menutup dengan `done` (summary = rencana hitungan) supaya panel website menunjukkan hasil simulasinya.
- **`wipeRoles: "exceptBot"`**: bot menghapus semua role lama **kecuali** `@everyone`, role terkelola/integrasi (termasuk role bot itu sendiri). Laporkan jumlahnya sebagai `summary.rolesWiped` pada status final. Nilai `"keep"`: jangan hapus role mana pun.
- **`notifyOwnerDm: true`**: bot meng-DM owner server (`guild.ownerId`) kabar progres — mulai, selesai (dengan ringkasan), atau gagal (dengan pesan error). DM gagal (owner menutup DM) bukan kegagalan setup: abaikan saja.
- **Permission overwrite kategori**: `categories[].permissionOverwrites` kini bagian dari skema config — terapkan ke channel kategori di Discord (overwrite channel yang lebih spesifik tetap menang).
- **Langkah live**: `POST /api/setup/[token]/status` menerima field opsional `steps: [{ label, state, detail? }]` (state: `pending|running|done|failed|skipped`, maks 200). Kirim daftar lengkap terbaru setiap ada perubahan langkah; website menampilkannya sebagai checklist berjalan di panel token. Field `summary`/`error` tetap seperti sebelumnya.
- **Stop dari website**: pemilik token menekan "Minta bot berhenti" → `POST /api/setup/[token]/cancel` menandai `cancelRequested: true` pada status. Bot memeriksa flag ini (lewat `GET /api/setup/[token]/status`) **di antara langkah-langkah** dan bila aktif: berhenti rapi lalu kirim status final `failed` dengan error `"Setup dihentikan oleh pengguna."` supaya panel tidak menggantung.

## Alur

```
User → isi deskripsi + API key sendiri (wajib) → POST /api/generate → provider AI pilihan user (pakai key user) balikin JSON struktur
User → preview blueprint → klik konfirmasi → POST /api/setup → simpan config di Supabase (TTL 30 menit) → dapat token
Bot Discord → /autosetup <token> → GET /api/setup/<token> → ambil config (sekali pakai, langsung dihapus) → bot eksekusi ke server
```

## Setup lokal

```bash
npm install
cp .env.example .env.local
# isi SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AUTOSETUP_BOT_SECRET
# (API key AI TIDAK perlu diset di server — pengguna wajib bawa key sendiri)
npm run dev
```

Buka http://localhost:3000

### Dapetin API keys (buat user/pengunjung website)

- **Gemini API key**: https://aistudio.google.com/apikey — gratis, tinggal login akun Google.
- **OpenAI / Anthropic / Groq / OpenRouter / DeepSeek**: ambil dari dashboard masing-masing (link resmi per provider ada di halaman utama, sudah tertera di `lib/aiProviders.js`).
- **Supabase**: https://supabase.com — bikin project Postgres gratis, lalu buat tabel `autosetup_tokens` (kolom: `token` text PK, `config` jsonb, `status` jsonb, `consumed_at` timestamptz, `created_at` timestamptz, `expires_at` timestamptz) dengan RLS aktif tanpa policy publik — hanya server yang bisa akses pakai service role key. Tabel ini nyimpen config sementara pakai token (TTL 30 menit, baris kedaluwarsa dibersihkan berkala). Copy `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` (rahasia, server-only) dari dashboard project.
- **AUTOSETUP_BOT_SECRET**: bebas isi string acak (misal generate lewat `openssl rand -hex 32`). Ini buat mastiin cuma bot kamu yang bisa nge-fetch config dari endpoint token, bukan sekadar nebak token orang.

## Deploy ke Vercel

1. Push folder ini ke repo GitHub.
2. Import project di https://vercel.com/new.
3. Di tab **Environment Variables**, masukin variabel dari `.env.example` (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `AUTOSETUP_BOT_SECRET`, `AUTOSETUP_WEB_URL`). **Tidak ada API key AI yang perlu diset di server.**
4. Deploy. Vercel otomatis detect Next.js.

Setelah deploy, endpoint yang dipakai bot adalah:

```
GET https://<domain-vercel-kamu>/api/setup/<token>
Header: x-bot-secret: <AUTOSETUP_BOT_SECRET yang sama>
```

## Struktur JSON yang dihasilkan AI

```json
{
  "roles": [
    { "name": "Moderator", "color": "#5865F2", "hoist": true, "mentionable": true, "permissions": ["ManageChannels", "KickMembers"] }
  ],
  "categories": [
    {
      "name": "GENERAL",
      "channels": [
        { "name": "welcome", "type": "text", "topic": "Selamat datang di server!" },
        { "name": "Voice Santai", "type": "voice", "topic": "" }
      ]
    }
  ]
}
```

Ini schema yang sama yang bakal dipakai bot Discord nanti buat baca dan eksekusi setup — jadi kalau lo mau custom field tambahan, ubah di `lib/prompt.js` (system prompt + validator) biar konsisten dua sisi.

## Catatan keamanan

- Token cuma valid 30 menit dan otomatis hangus sekali dipakai (ditandai terpakai di Supabase setelah bot fetch).
- Endpoint `/api/setup/<token>` butuh header `x-bot-secret` yang cocok — jadi walau token bocor/ketebak, tanpa secret ini tetap ditolak.
- API key pengguna hanya ada di browser pengunjung + transit sekali di `POST /api/generate`. Server tidak menyimpannya dan tidak me-log isinya (error upstream pun dimapping jadi pesan umum per status, tanpa detail key). Konsekuensinya: **server tetap bisa melihat key yang sedang transit** — itu sifat semua proxy BYOK server-side, jadi jelaskan ke pengunjung dan jangan pernah commit/log key apa pun.
- Belum ada rate-limiting di `/api/generate` — kalau nanti dipublish luas, tambahin rate limit (misal per-IP) biar endpoint ini tidak disalahgunakan sebagai proxy gratis buat numpang lewat key orang lain.
