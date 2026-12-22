import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { EmbedBridge } from "@/components/EmbedBridge";
import { archivo } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Perpetuals Finance on the web",
    template: "%s · Perpetuals Finance on the web",
  },
  description:
    "Web recreation of the Perpetuals Finance iOS app: the shared trading core and a real time Liquid Glass material study. Live prices, simulated money.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#020f1a",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="min-h-dvh bg-bg-canvas text-text-primary">
        {children}
        <EmbedBridge />
      </body>
    </html>
  );
}
