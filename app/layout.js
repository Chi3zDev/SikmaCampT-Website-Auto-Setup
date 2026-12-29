import { Plus_Jakarta_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

// Font utama: Plus Jakarta Sans (400–800) — huruf manusiawi, bukan font tech generik.
const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
});

// Mono buat label formulir & angka — rasa formulir cetak/bengkel.
const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
});

export const metadata = {
  applicationName: "S1kmaCampT Auto Setup",
  title: "S1kmaCampT Auto Setup — Bengkel blueprint server Discord",
  description:
    "S1kmaCampT Auto Setup: ceritakan server Discord kamu, dapat rancangan (blueprint) dari AI, lalu bot yang membangunnya.",
  openGraph: {
    title: "S1kmaCampT Auto Setup — Bengkel blueprint server Discord",
    description:
      "S1kmaCampT Auto Setup: ceritakan server Discord kamu, dapat rancangan (blueprint) dari AI, lalu bot yang membangunnya.",
    siteName: "S1kmaCampT Auto Setup",
    type: "website",
  },
};

export const viewport = {
  themeColor: "#16130f",
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body className={`${sans.variable} ${mono.variable}`}>{children}</body>
    </html>
  );
}
