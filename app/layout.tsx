import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "終點前提醒",
  description: "畫面開著時，在目的站前兩站進入緩衝區就提醒。這一版只含青梅線福生到青梅。",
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
      <body>{children}</body>
    </html>
  );
}
