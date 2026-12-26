# Autosetup Web 🎄

Website AI generator buat bagian pertama dari project autosetup bot: user deskripsiin server Discord yang diinginkan, AI generate rancangan (roles + categories + channels) dalam JSON, user konfirmasi, lalu website ngasih **token** sekali-pakai. Token itu nanti dipakai bot Discord lewat command `/autosetup <token>`.

> 🎄 **Edisi Natal:** langit malam berbintang + bulan, lampu natal yang bergoyang, kembang api (klik layar buat meledakkan!), dan salju yang benar-benar **menumpuk di atas elemen UI** — bisa meleleh saat kursor diarahkan ke atasnya dan ambruk saat diklik. Semua digambar satu canvas `pointer-events: none` (`app/components/ChristmasEffects.js`), jadi tidak pernah menghalangi klik tombol. Tombol "❄ Salju on/off" di pojok kanan bawah buat mematikan efeknya.

## API key sendiri (BYOK)

Pengunjung bisa memakai **API key miliknya sendiri** lewat panel "🔑 API key AI sendiri" di halaman utama, dengan pilihan provider + model:

| Provider | Server key (env) | Catatan |
|---|---|---|
| Gemini (Google AI) | `GEMINI_API_KEY` | default lama |
| ChatGPT (OpenAI) | `OPENAI_API_KEY` | GPT-4o mini / 4o / 4.1 / o4-mini |
| Claude (Anthropic) | `ANTHROPIC_API_KEY` | Sonnet / Haiku |
| Groq | `GROQ_API_KEY` | Llama, DeepSeek distill, Qwen |
| OpenRouter | `OPENROUTER_API_KEY` | banyak model, satu key |
| DeepSeek | `DEEPSEEK_API_KEY` | Chat (V3) / Reasoner (R1) |
| Custom | — (wajib key user) | endpoint OpenAI-compatible apa pun + Base URL sendiri |

Cara kerjanya:

- Key user hanya disimpan di `localStorage` browsernya sendiri (bisa dimatikan lewat checkbox "ingat di browser ini"), dan hanya dikirim ke `POST /api/generate` **saat generate**.
- Di server, key dipakai sekali buat manggil provider lalu dibuang: **tidak disimpan, tidak masuk Redis/token, tidak ditulis ke log.**
- Kalau field key dikosongkan, server memakai env key di atas untuk provider yang dipilih (perilaku lama tetap jalan).
- Daftar provider/model ada di `lib/aiProviders.js` (client & server berbagi file yang sama, tanpa secret). Model di luar preset bisa diketik manual.
- Base URL custom divalidasi ketat (wajib https, port 443 saja, localhost/IP privat/metadata ditolak) supaya tidak bisa dipakai buat SSRF dari server.

## Fix emoji dobel di channel

Dulu nama channel kadang keluar dobel emoji seperti `📢┃📢-pengumuman`, karena AI menaruh emoji di `name` sekaligus di field `emoji`, lalu website menempelkan lagi. Sudah diperbaiki berlapis:

1. Prompt AI (`lib/prompt.js`) disuruh menaruh emoji **hanya** di field `emoji` (satu saja), `name` tanpa emoji sama sekali.
2. `sanitizeConfig()` di server membersihkan hasil AI sebelum dikirim ke browser.
3. `applyStyle()` di `lib/textStyle.js` membersihkan lagi sebelum emoji ditempel sesuai gaya pemisah pilihan user, dan `POST /api/setup` menjalankan `dedupeStyledName()` sebagai pengaman terakhir sebelum config disimpan ke Redis.

## Alur

```
User → isi deskripsi (+ opsional API key sendiri) → POST /api/generate → provider AI pilihan (key user / key server) balikin JSON struktur
User → preview blueprint → klik konfirmasi → POST /api/setup → simpan config di Redis (TTL 30 menit) → dapat token
Bot Discord → /autosetup <token> → GET /api/setup/<token> → ambil config (sekali pakai, langsung dihapus) → bot eksekusi ke server
```

## Setup lokal

```bash
npm install
cp .env.example .env.local
# isi GEMINI_API_KEY, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, AUTOSETUP_BOT_SECRET
npm run dev
```

Buka http://localhost:3000

### Dapetin API keys

- **Gemini API key**: https://aistudio.google.com/apikey — gratis, tinggal login akun Google.
- **OpenAI / Anthropic / Groq / OpenRouter / DeepSeek**: ambil dari dashboard masing-masing (link resminya ada di dropdown provider di website, dan tercatat sebagai `envKey` per provider di `lib/aiProviders.js`).
- **Upstash Redis**: https://upstash.com — bikin database Redis gratis (dipakai buat nyimpen config sementara pakai token, otomatis expired). Setelah dibuat, copy `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN` dari dashboard.
- **AUTOSETUP_BOT_SECRET**: bebas isi string acak (misal generate lewat `openssl rand -hex 32`). Ini buat mastiin cuma bot kamu yang bisa nge-fetch config dari endpoint token, bukan sekadar nebak token orang.

## Deploy ke Vercel

1. Push folder ini ke repo GitHub.
2. Import project di https://vercel.com/new.
3. Di tab **Environment Variables**, masukin 4 variabel yang sama kayak `.env.example`.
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
- API key BYOK hanya ada di browser pengunjung + transit sekali di `POST /api/generate`. Server tidak menyimpannya dan tidak me-log isinya (error upstream pun dimapping jadi pesan umum per status, tanpa detail key). Konsekuensinya: **server tetap bisa melihat key yang sedang transit** — itu sifat semua proxy BYOK server-side, jadi jelaskan ke pengunjung dan jangan pernah commit/log key apa pun.
- Masih belum ada rate-limiting di `/api/generate` — kalau nanti dipublish luas, tambahin rate limit (misal per-IP). Mode BYOK mengurangi risiko kuota server jebol, tapi mode server-key tetap butuh rate limit.
