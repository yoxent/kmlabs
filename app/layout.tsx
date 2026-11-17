import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "KMLabs 3D Print Pricing",
  description: "Single-batch 3D print cost calculator, product pricing and quotations.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
