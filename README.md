# Autosetup Web — Bengkel Blueprint Discord

Website AI generator buat bagian pertama dari project autosetup bot: user deskripsiin server Discord yang diinginkan, AI generate rancangan (roles + categories + channels) dalam JSON, user konfirmasi, lalu website ngasih **token** sekali-pakai. Token itu nanti dipakai bot Discord lewat command `/autosetup <token>`.

> **Edisi Natal:** langit malam berbintang + bulan, lampu natal yang bergoyang, kembang api (klik layar buat meledakkan!), dan salju yang menumpuk **hanya di tepi atas heading & panel** — bisa meleleh saat kursor diarahkan ke atasnya dan ambruk saat diklik. Semua digambar satu canvas `pointer-events: none` (`app/components/ChristmasEffects.js`), jadi tidak pernah menghalangi klik tombol. Tombol "Salju: on/off" di pojok kanan bawah buat mematikan efeknya.

## API key milik pengguna (wajib) — tidak ada key server

Website ini **tidak menyediakan API key AI sama sekali** (biar kuota/tagihan pemilik website tidak dipakai pengunjung sembarangan). Buat generate, pengguna **wajib** mengisi API key miliknya sendiri di langkah 02 halaman utama, dengan pilihan provider + model:

| Provider | Model bawaan yang bisa dipilih |
|---|---|
| Gemini (Google AI) | Gemini 3.6 Flash, 2.5 Flash/Pro, 2.0 Flash |
| ChatGPT (OpenAI) | GPT-4o mini / 4o, GPT-4.1 / 4.1 mini, o4-mini |
| Claude (Anthropic) | Sonnet 4.5, 3.5 Sonnet, 3.5 Haiku |
| Groq | Llama 3.3 70B, Llama 3.1 8B, DeepSeek R1 distill, Qwen3 |
| OpenRouter | GPT-4o mini, Gemini 2.5 Flash, Claude Sonnet 4, Llama 3.3, DeepSeek V3 |
| DeepSeek | DeepSeek Chat (V3), DeepSeek Reasoner (R1) |
| Custom | endpoint OpenAI-compatible apa pun + Base URL sendiri |

Cara kerjanya:

- Tombol **Generate** tidak aktif sampai API key (dan, untuk provider custom, Base URL + nama model) terisi. Di server, request tanpa key langsung ditolak `400` — tidak ada fallback ke env apa pun.
- Key user hanya disimpan di `localStorage` browsernya sendiri (bisa dimatikan lewat checkbox "ingat di browser ini"), dan hanya dikirim ke `POST /api/generate` **saat generate**.
- Di server, key dipakai sekali buat manggil provider lalu dibuang: **tidak disimpan, tidak masuk Redis/token, tidak ditulis ke log.**
- Daftar provider/model ada di `lib/aiProviders.js` (client & server berbagi file yang sama, tanpa secret). Model di luar preset bisa diketik manual.
- Base URL custom divalidasi ketat (wajib https, port 443 saja, localhost/IP privat/metadata ditolak) supaya tidak bisa dipakai buat SSRF dari server.

## Fix emoji dobel di channel

Dulu nama channel kadang keluar dobel emoji seperti `📢┃📢-pengumuman`, karena AI menaruh emoji di `name` sekaligus di field `emoji`, lalu website menempelkan lagi. Sudah diperbaiki berlapis:

1. Prompt AI (`lib/prompt.js`) disuruh menaruh emoji **hanya** di field `emoji` (satu saja), `name` tanpa emoji sama sekali.
2. `sanitizeConfig()` di server membersihkan hasil AI sebelum dikirim ke browser.
3. `applyStyle()` di `lib/textStyle.js` membersihkan lagi sebelum emoji ditempel sesuai gaya pemisah pilihan user, dan `POST /api/setup` menjalankan `dedupeStyledName()` sebagai pengaman terakhir sebelum config disimpan ke Redis.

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
