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
- Di server, key dipakai sekali buat manggil provider lalu dibuang: **tidak disimpan, tidak masuk Redis/token, tidak ditulis ke log.**
- Daftar provider/model ada di `lib/aiProviders.js` (client & server berbagi file yang sama, tanpa secret), diperbarui per **26 Desember 2026** mengikuti katalog resmi tiap provider. Model lama yang sudah retired otomatis diarahkan ke pengganti resminya (`replacementForRetiredModel`), jadi pengguna lama tidak error. Model di luar preset bisa diketik manual.
- Base URL custom divalidasi ketat (wajib https, port 443 saja, localhost/IP privat/metadata ditolak) supaya tidak bisa dipakai buat SSRF dari server.

## Fix emoji dobel di channel

Dulu nama channel kadang keluar dobel emoji seperti `📢┃📢-pengumuman`, karena AI menaruh emoji di `name` sekaligus di field `emoji`, lalu website menempelkan lagi. Sudah diperbaiki berlapis:

1. Prompt AI (`lib/prompt.js`) disuruh menaruh emoji **hanya** di field `emoji` (satu saja), `name` tanpa emoji sama sekali.
2. `sanitizeConfig()` di server membersihkan hasil AI sebelum dikirim ke browser.
3. `applyStyle()` di `lib/textStyle.js` membersihkan lagi sebelum emoji ditempel sesuai gaya pemisah pilihan user, dan `POST /api/setup` menjalankan `dedupeStyledName()` sebagai pengaman terakhir sebelum config disimpan ke Redis.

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

## Alur

```
User → isi deskripsi + API key sendiri (wajib) → POST /api/generate → provider AI pilihan user (pakai key user) balikin JSON struktur
User → preview blueprint → klik konfirmasi → POST /api/setup → simpan config di Redis (TTL 30 menit) → dapat token
Bot Discord → /autosetup <token> → GET /api/setup/<token> → ambil config (sekali pakai, langsung dihapus) → bot eksekusi ke server
```

## Setup lokal

```bash
npm install
cp .env.example .env.local
# isi UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, AUTOSETUP_BOT_SECRET
# (API key AI TIDAK perlu diset di server — pengguna wajib bawa key sendiri)
npm run dev
```

Buka http://localhost:3000

### Dapetin API keys (buat user/pengunjung website)

- **Gemini API key**: https://aistudio.google.com/apikey — gratis, tinggal login akun Google.
- **OpenAI / Anthropic / Groq / OpenRouter / DeepSeek**: ambil dari dashboard masing-masing (link resmi per provider ada di halaman utama, sudah tertera di `lib/aiProviders.js`).
- **Upstash Redis**: https://upstash.com — bikin database Redis gratis (dipakai buat nyimpen config sementara pakai token, otomatis expired). Setelah dibuat, copy `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN` dari dashboard.
- **AUTOSETUP_BOT_SECRET**: bebas isi string acak (misal generate lewat `openssl rand -hex 32`). Ini buat mastiin cuma bot kamu yang bisa nge-fetch config dari endpoint token, bukan sekadar nebak token orang.

## Menjalankan bot Discord (hosting)

Website di Vercel tidak bisa menjalankan bot ini: bot `discord.js` harus **menyala terus** memegang koneksi WebSocket ke Discord, sedangkan Vercel itu serverless (proses mati setelah request selesai). Bot jalan dari `index.js` (`npm run bot`), command `/autosetup` ada di `commands/autosetup.js`, eksekusinya di `lib/executor.js`.

Setel variabel berikut sebagai environment variables di panel hosting (jangan commit `.env` — file itu sudah masuk `.gitignore`; contoh lengkapnya di `.env.example`):

| Variabel | Isi |
|---|---|
| `DISCORD_TOKEN` | Token bot dari Discord Developer Portal → Bot |
| `CLIENT_ID` | Application ID (Portal → General Information) |
| `AUTOSETUP_WEB_URL` | URL publik website, mis. `https://autosetup.sikmacamp.web.id` |
| `AUTOSETUP_BOT_SECRET` | String acak panjang, **harus sama persis** dengan yang di Vercel |
| `OWNER_IDS` | ID user Discord kamu (pisah koma) — selalu boleh menjalankan command di server mana pun |
| `GUILD_ID` | Opsional — kalau diisi, command hanya terdaftar di guild ini (langsung aktif); kalau kosong terdaftar global (bisa delay ±1 jam menyebar) |

Undang bot ke server tujuan (ganti `CLIENT_ID`; permission di bawah = Manage Channels + Manage Roles + View Channel):

```
https://discord.com/oauth2/authorize?client_id=CLIENT_ID&permissions=268451496&scope=bot+applications.commands
```

Pastikan **role bot berada di atas** role-role yang akan dibuat/diatur (hierarki Discord) — kalau tidak, pembuatan role/overwrite ditolak. Paling simpel: beri bot permission Administrator saat invite, atau naikkan posisi role bot di Settings → Roles.

Yang boleh menjalankan `/autosetup`: **owner bot** (`OWNER_IDS`) atau member server tersebut dengan permission **Manage Server**. Jadi pengguna cukup mengundang bot ke servernya lalu menjalankan `/autosetup token:…` sendiri.

### Opsi hosting

1. **Discloud** (khusus bot Discord, paling simpel) — zip **tanpa** `node_modules` & `.git`, isinya di root zip: `index.js`, folder `commands/`, folder `lib/`, `package.json`, `discloud.config` (sudah ada di repo: `TYPE=bot`, `MAIN=index.js`, `RAM=256`). Upload dari dashboard/CLI, set env variables di panel hosting (lebih aman daripada `.env` di dalam zip). Biaya mulai ±US$2/bulan (pool RAM dibagi antar-bot). **Penting:** satu token bot hanya boleh jalan dari **satu** tempat — dua instance aktif dengan token sama membuat setiap command dibalas dua kali.
2. **Oracle Cloud Always Free** (gratis 24/7, perlu kartu untuk verifikasi + urus Linux sendiri):
   ```bash
   sudo apt update && sudo apt install -y nodejs npm git
   git clone <url-repo> autosetup && cd autosetup
   npm install
   cp .env.example .env   # isi nilainya
   chmod 600 .env
   npm install -g pm2
   pm2 start ecosystem.config.cjs && pm2 save && pm2 startup
   ```
   Catatan: instance Always Free bisa direclaim Oracle kalau terdeteksi idle berhari-hari — shape AMD micro yang kecil biasanya lebih aman daripada ARM besar yang kosong.
3. **Railway** — deploy dari GitHub, jalankan sebagai **worker** `npm run bot` (tanpa port), env di dashboard. Trial US$5 selama 30 hari; sesudahnya kredit Free hanya US$1/bulan, padahal bot 24/7 biasanya butuh ±US$2 memori — praktisnya perlu Hobby US$5/bulan.
4. **Render** — free web service-nya spin-down saat idle sehingga **tidak cocok** untuk bot; perlu background worker (mulai ±US$7/bulan).
5. **Gratis tanpa kartu** — layanan bot-hosting gratisan (mis. bot-hosting.net: RAM kecil, harus diperbarui manual dari dashboard tiap beberapa hari) sebagai jalan tengah sambil menunggu opsi berbayar.

Keamanan: token bot hanya di env hosting, jangan pernah di-commit atau ditempel ke situs pihak ketiga mana pun. Kalau bocor, reset langsung di Developer Portal.

Alternatif jangka panjang: rombak bot jadi **HTTP Interactions Endpoint** (Discord memanggil URL HTTPS situs, situs memverifikasi signature Ed25519) supaya bot bisa ikut jalan di Vercel tanpa hosting terpisah. Itu refactor besar karena `lib/executor.js` sekarang memakai objek guild discord.js — belum dikerjakan.

## Deploy ke Vercel

1. Push folder ini ke repo GitHub.
2. Import project di https://vercel.com/new.
3. Di tab **Environment Variables**, masukin variabel dari `.env.example` (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `AUTOSETUP_BOT_SECRET`, `AUTOSETUP_WEB_URL`). **Tidak ada API key AI yang perlu diset di server.**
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

- Token cuma valid 30 menit dan otomatis hangus sekali dipakai (dihapus dari Redis setelah bot fetch).
- Endpoint `/api/setup/<token>` butuh header `x-bot-secret` yang cocok — jadi walau token bocor/ketebak, tanpa secret ini tetap ditolak.
- API key pengguna hanya ada di browser pengunjung + transit sekali di `POST /api/generate`. Server tidak menyimpannya dan tidak me-log isinya (error upstream pun dimapping jadi pesan umum per status, tanpa detail key). Konsekuensinya: **server tetap bisa melihat key yang sedang transit** — itu sifat semua proxy BYOK server-side, jadi jelaskan ke pengunjung dan jangan pernah commit/log key apa pun.
- Belum ada rate-limiting di `/api/generate` — kalau nanti dipublish luas, tambahin rate limit (misal per-IP) biar endpoint ini tidak disalahgunakan sebagai proxy gratis buat numpang lewat key orang lain.
