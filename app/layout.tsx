import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import { Inter, Geist, Geist_Mono } from "next/font/google";
import { cn } from "@/lib/utils";
import { appearanceBootSource } from "@/lib/appearance.mjs";
import { ScrollToTop } from "@/components/scroll-to-top";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "KMLabs",
  description: "Single-batch 3D print cost calculator, product pricing and quotations.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn("font-sans", inter.variable, geist.variable, geistMono.variable)} suppressHydrationWarning>
      <body>
        <Script id="kmlabs-theme" strategy="beforeInteractive">
          {appearanceBootSource()}
        </Script>
        {children}
        <ScrollToTop />
      </body>
    </html>
  );
}
