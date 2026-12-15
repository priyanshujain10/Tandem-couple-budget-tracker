import type { Metadata, Viewport } from "next";
import { DM_Sans, Fredoka } from "next/font/google";
import { StoreProvider } from "@/lib/store";
import "./globals.css";

const fredoka = Fredoka({ subsets: ["latin"], variable: "--font-fredoka", display: "swap" });
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dmsans", display: "swap" });

export const metadata: Metadata = {
  title: "Tandem — money, together & solo",
  description: "A playful budget tracker for couples, with a private tracker for each partner.",
  applicationName: "Tandem",
  appleWebApp: { capable: true, title: "Tandem", statusBarStyle: "default" },
  icons: { icon: "/pwa-icon?s=192", apple: "/pwa-icon?s=180" },
};

export const viewport: Viewport = {
  themeColor: "#ffc531",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fredoka.variable} ${dmSans.variable}`}>
      <body>
        <StoreProvider>
          <div className="app-frame">{children}</div>
        </StoreProvider>
      </body>
    </html>
  );
}
