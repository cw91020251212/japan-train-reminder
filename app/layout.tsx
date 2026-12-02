import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "終點前提醒",
  description: "日本車票行程及香港港鐵到站提醒；日本可用前景定位或手動報站，香港使用手動報站。",
  applicationName: "終點前提醒",
  appleWebApp: { capable: true, title: "終點前提醒", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  themeColor: "#141414",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>{children}<Script src="/railmap-launcher.js" strategy="afterInteractive" /></body>
    </html>
  );
}
