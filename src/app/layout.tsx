import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { BlueprintProvider } from "@/context/BlueprintContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "FrankenStack · SaaS Builder & Production-Readiness Workbench",
  description:
    "Five developer tools stitched into one: design tokens with WCAG math, typed API generation, migration dry-runs, a deterministic security scanner with auto-patching, and DevOps/FinOps launch configs.",
  applicationName: "FrankenStack",
};

export const viewport: Viewport = {
  themeColor: "#07090c",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen font-sans antialiased">
        <BlueprintProvider>{children}</BlueprintProvider>
      </body>
    </html>
  );
}
