import type { Metadata, Viewport } from "next";
import { Vazirmatn, Noto_Sans_KR } from "next/font/google";
import "./globals.css";
import BottomNav from "@/components/BottomNav";
import ServiceWorker from "@/components/ServiceWorker";
import SyncBoot from "@/components/SyncBoot";
import { I18nProvider } from "@/components/I18nProvider";

const vazir = Vazirmatn({
  subsets: ["arabic"],
  variable: "--font-vazir",
  weight: ["400", "500", "700", "800"],
  display: "swap",
});

const kr = Noto_Sans_KR({
  subsets: ["latin"],
  variable: "--font-kr",
  weight: ["400", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Word Loop",
  description: "Word Loop — مرور لغات با تصویر و تلفظ صوتی، آزمون و پیگیری پیشرفت، چندزبانه و همگام‌سازی بین دستگاه‌ها — به‌صورت آفلاین",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Word Loop" },
  icons: {
    icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#4f46e5",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className={`${vazir.variable} ${kr.variable}`}>
      <body className="min-h-dvh antialiased">
        <I18nProvider>
          <main className="mx-auto w-full max-w-3xl px-4 pb-24 pt-5">{children}</main>
          <BottomNav />
          <ServiceWorker />
          <SyncBoot />
        </I18nProvider>
      </body>
    </html>
  );
}
