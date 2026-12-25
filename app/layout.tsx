import type { Metadata } from "next";
import { Inter, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ToolHeader } from "./components/ToolHeader";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-editorial",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const SITE_URL = "https://flash-juice.devee-music.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Flash Juice — Sped Up, Nightcore & Slowed + Reverb | deVee",
  description:
    "Make sped up, nightcore, and slowed + reverb tracks online free. Tape-accurate speed & pitch, stereo reverb, live A/B waveform player, and instant WAV export.",
  keywords: [
    "sped up song maker",
    "slowed and reverb maker",
    "nightcore generator online",
    "speed up audio online free",
    "tiktok sped up version maker",
    "audio speed changer",
    "deVee tools",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "Flash Juice by deVee",
    title: "Flash Juice — Free Sped Up & Slowed + Reverb Song Maker",
    description:
      "Turn any MP3 or WAV into a clean sped-up, nightcore, or slowed + reverb version with instant waveform preview and studio WAV export.",
    images: [{ url: "/opengraph-image.png", width: 1200, height: 630, alt: "Flash Juice by deVee" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Flash Juice — Free Sped Up & Slowed + Reverb Song Maker",
    description:
      "Sped up, nightcore, and slowed + reverb maker with live A/B preview and free 16-bit WAV export.",
    images: ["/twitter-image.png"],
  },
  manifest: "/site.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Flash Juice",
    statusBarStyle: "black-translucent",
  },
  icons: [
    { rel: "icon", url: "/favicon-32-v4.png", sizes: "32x32", type: "image/png" },
    { rel: "icon", url: "/favicon-16-v4.png", sizes: "16x16", type: "image/png" },
    { rel: "icon", url: "/favicon-v4.ico", sizes: "32x32" },
    { rel: "icon", url: "/favicon-48-v5.png", sizes: "48x48", type: "image/png" },
    { rel: "icon", url: "/favicon-96-v5.png", sizes: "96x96", type: "image/png" },
    { rel: "icon", url: "/favicon-144-v5.png", sizes: "144x144", type: "image/png" },
    { rel: "icon", url: "/favicon-192-v5.png", sizes: "192x192", type: "image/png" },
    { rel: "icon", url: "/favicon-512-v5.png", sizes: "512x512", type: "image/png" },
    { rel: "apple-touch-icon", url: "/apple-touch-icon-v3.png", sizes: "180x180", type: "image/png" },
  ],
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://flash-juice.devee-music.com/#website",
      "name": "deVee Music",
      "alternateName": "Flash Juice by deVee",
      "url": "https://flash-juice.devee-music.com/"
    },
    {
      "@type": "SoftwareApplication",
      "@id": "https://flash-juice.devee-music.com/#app",
      "name": "Flash Juice",
      "url": "https://flash-juice.devee-music.com/",
      "applicationCategory": "MultimediaApplication",
      "operatingSystem": "Any (Web Browser)",
      "browserRequirements": "Requires modern HTML5 browser",
      "isAccessibleForFree": true,
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "USD"
      },
      "description": "Make sped up, nightcore, and slowed + reverb tracks online free. Tape-accurate speed & pitch, stereo reverb, live A/B waveform player, and instant WAV export.",
      "featureList": [
        "1-click Sped Up, Nightcore, and Slowed + Reverb presets",
        "Analog tape-style varispeed pitch and tempo control",
        "Stereo reverb, bass boost, and live A/B waveform player",
        "Supports MP3, WAV, M4A, and FLAC with free 16-bit WAV export",
        "100% private client-side Web Audio processing with zero uploads"
      ],
      "isPartOf": {
        "@type": "WebSite",
        "name": "deVee Music",
        "url": "https://www.devee-music.com/"
      },
      "creator": {
        "@type": "Organization",
        "name": "deVee Studio",
        "url": "https://www.devee-music.com"
      }
    },
    {
      "@type": "FAQPage",
      "@id": "https://flash-juice.devee-music.com/#faq",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "How do I make a TikTok sped up or slowed + reverb version of my song?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Upload your MP3, WAV, M4A, or FLAC to Flash Juice, choose a 1-click preset like Sped Up, Nightcore, or Slowed + Reverb, fine-tune speed, reverb, and bass while listening live, and export a studio 16-bit WAV file."
          }
        },
        {
          "@type": "Question",
          "name": "Are my unreleased songs uploaded to a server?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "No. Flash Juice runs 100% locally inside your browser using the Web Audio API so your audio files never leave your device."
          }
        }
      ]
    }
  ]
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`h-full ${inter.variable} ${instrumentSerif.variable} ${jetbrainsMono.variable}`}
    >
      <body className="relative min-h-full flex flex-col bg-black text-white antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <div className="relative z-10 flex flex-col min-h-full">
          <ToolHeader />
          {children}
        </div>
      </body>
    </html>
  );
}
