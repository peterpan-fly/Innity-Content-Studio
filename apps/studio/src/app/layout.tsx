import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@ics/studio-ui/styles.css";
import "@ics/studio-ui/work.css";
import "@ics/studio-ui/products.css";
import "@ics/studio-ui/landing.css";
import "./pages.css";

export const metadata: Metadata = { title: "Innity Content Studio", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
const FONTS = "https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;600;700&family=Poppins:wght@700&family=Baloo+2:wght@700&family=Outfit:wght@700&family=Jost:wght@600&family=Noto+Sans+SC:wght@400;700&display=swap";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head><link rel="stylesheet" href={FONTS} precedence="default" /></head>
      <body>{children}</body>
    </html>
  );
}
