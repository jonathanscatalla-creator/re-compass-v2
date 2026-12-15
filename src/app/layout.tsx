import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import { AppStateProvider } from "@/context/AppStateContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "RE Compass (Philippines) — Spatial Decision Support & Grounded Knowledge Commons",
  description:
    "Responsible Energy Initiative Philippines (REI PH) spatial decision support platform, feature database, and grounded regulatory knowledge commons powered by Aura.",
  openGraph: {
    title: "RE Compass (Philippines)",
    description:
      "Responsible Energy Initiative Philippines (REI PH) spatial decision support platform, feature database, and grounded regulatory knowledge commons powered by Aura.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Barlow:wght@500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&family=Nunito+Sans:ital,opsz,wght@0,6..12,400;0,6..12,500;0,6..12,600;0,6..12,700;1,6..12,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen antialiased selection:bg-[#015193]/20 selection:text-[#192B41] dark:selection:bg-[#87B9CF]/25 dark:selection:text-[#FDF8F0]">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          <AppStateProvider>{children}</AppStateProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
