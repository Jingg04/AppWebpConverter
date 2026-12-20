import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { FluxProvider } from "@/components/FluxProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "FluxWebP Pro — 100% Client-Side Image & Video Optimization Platform",
  description:
    "Convert and compress 32+ image formats (RAW, PSD, HEIC, SVG, TIFF, WebP, PNG, JPEG, AVIF) and transcode high-res video with HandBrake WebAssembly presets — 100% privately inside your browser.",
  icons: {
    icon: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="font-sans antialiased selection:bg-[#6366F1]/40 selection:text-white">
        <FluxProvider>
          <AppShell>{children}</AppShell>
        </FluxProvider>
      </body>
    </html>
  );
}
