import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { BlueprintProvider } from "@/context/BlueprintContext";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

/** Render per request so every response carries a fresh CSP nonce (see src/middleware.ts). */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "FrankenStack · SaaS Builder & Production-Readiness Workbench",
  description:
    "Five developer tools stitched into one: design tokens with WCAG math, typed API generation, migration dry-runs, a deterministic security scanner with auto-patching, and DevOps/FinOps launch configs.",
  applicationName: "FrankenStack",
};

export const viewport: Viewport = {
  themeColor: "#110f0d",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-ash-950 font-sans text-ash-100 antialiased">
        <BlueprintProvider>{children}</BlueprintProvider>
      </body>
    </html>
  );
}
