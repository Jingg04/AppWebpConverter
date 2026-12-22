import type { Metadata, Viewport } from "next";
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

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8FAFC" },
    { media: "(prefers-color-scheme: dark)", color: "#0B0F19" },
  ],
};

export const metadata: Metadata = {
  title: "Lucky Convertor — Fast, Private Image & Video Converter",
  description:
    "Convert and compress photos (WebP, PNG, JPEG, AVIF, HEIC, RAW, PSD) and videos (480p to 4K/8K, 60/120fps) privately right on your phone or computer — zero uploads.",
  icons: {
    icon: "/favicon.svg",
  },
};

const COLOR_SCHEME_INIT = `try{var s=localStorage.getItem("color-scheme");if(s==="light"||s==="dark"){document.querySelector('meta[name="color-scheme"]').content=s;}}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_INIT }} />
      </head>
      <body className="font-sans antialiased selection:bg-[#6366F1]/40 selection:text-white">
        <FluxProvider>
          <AppShell>{children}</AppShell>
        </FluxProvider>
      </body>
    </html>
  );
}
