"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/components/I18nProvider";

const items = [
  { href: "/", key: "nav.home" as const, icon: "M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { href: "/review", key: "nav.review" as const, icon: "M4 4h9a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-5a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h5z" },
  { href: "/quiz", key: "nav.quiz" as const, icon: "M9 3h6l6 6v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm2 9 2.5 2.5L18 10" },
  { href: "/cards", key: "nav.cards" as const, icon: "M8 6h11a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM5 9v9a1 1 0 0 0 1 1h9" },
  { href: "/progress", key: "nav.progress" as const, icon: "M4 20V10m5 10V4m5 16v-7m5 7V8" },
  { href: "/ai", key: "nav.ai" as const, icon: "M12 3l1.7 4.6L18 9l-4.3 1.4L12 15l-1.7-4.6L6 9l4.3-1.4zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z" },
];

export default function BottomNav() {
  const { t } = useI18n();
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-3xl items-stretch justify-around px-2 pb-[env(safe-area-inset-bottom)]">
        {items.map((it) => {
          const active = pathname === it.href;
          return (
            <Link
              key={it.href}
              href={it.href}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
                active ? "text-indigo-600" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <svg viewBox="0 0 24 24" className={`h-6 w-6 ${active ? "stroke-indigo-600" : "stroke-slate-400"}`} fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={it.icon} />
              </svg>
              {t(it.key)}
              <span className={`h-0.5 w-6 rounded-full ${active ? "bg-indigo-600" : "bg-transparent"}`} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
