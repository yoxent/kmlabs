import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import { Inter } from "next/font/google";
import { cn } from "@/lib/utils";
import { ScrollToTop } from "@/components/scroll-to-top";

const inter = Inter({subsets:['latin'],variable:'--font-sans'});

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
    <html lang="en" className={cn("font-sans", inter.variable)} suppressHydrationWarning>
      <body>
        <Script id="kmlabs-theme" strategy="beforeInteractive">
          {`(function(){try{var t=localStorage.getItem("kmlabs-theme")||"system";var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var h=document.documentElement;h.classList.toggle("dark",d);h.style.colorScheme=d?"dark":"light";}catch(e){}})();`}
        </Script>
        {children}
        <ScrollToTop />
      </body>
    </html>
  );
}
