import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://gemini-read-my-face.vercel.app"),
  title: "Read My Face · Gemini 4 Neon Expression & Subtext Studio",
  description:
    "Interactive 60fps 3D face mesh tracking and Gemini 4 Neon multimodal micro-expression & vocal subtext analysis right in your browser.",
  openGraph: {
    title: "Read My Face · Powered by Gemini 4 Neon",
    description:
      "60fps 3D facial expression tracking + Gemini 4 Neon real-time Mechanics & Subtext decoding.",
    type: "website",
    images: [{ url: "/cover.jpg", width: 1920, height: 1080, alt: "Read My Face Studio" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Read My Face · Powered by Gemini 4 Neon",
    description:
      "60fps 3D facial expression tracking + Gemini 4 Neon Mechanics & Subtext decoding in your browser.",
    images: ["/cover.jpg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans antialiased bg-[#080B0D] text-white selection:bg-[#38D9A9]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
