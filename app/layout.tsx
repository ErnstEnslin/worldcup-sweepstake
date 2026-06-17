// app/layout.tsx
import type { Metadata } from "next";
import { Anton, Manrope } from "next/font/google";
import Link from "next/link";
import ThemeToggle from "./theme-toggle";
import "./globals.css";

const display = Anton({ subsets: ["latin"], weight: "400", variable: "--font-display" });
const body = Manrope({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Office World Cup Sweepstake 2026",
  description: "Live leaderboard for our World Cup 2026 sweepstake.",
};

// Applies the saved theme before paint so there's no flash of the wrong colours.
const themeScript = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <body className="font-body min-h-screen">
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <header style={{ background: "var(--head-bg)", borderBottom: "3px solid var(--gold-bright)" }}>
          <div className="mx-auto max-w-5xl px-5 py-5 flex items-center justify-between gap-4">
            <Link href="/" className="leading-none">
              <div className="font-display text-2xl sm:text-3xl" style={{ color: "var(--head-text)" }}>
                WORLD CUP <span style={{ color: "var(--gold-bright)" }}>SWEEPSTAKE</span>
              </div>
              <div className="text-[10px] sm:text-xs uppercase tracking-[0.3em] mt-1" style={{ color: "var(--gold-bright)" }}>
                2026 · USA · Canada · Mexico
              </div>
            </Link>
            <nav className="flex items-center gap-4 sm:gap-5 text-sm font-semibold" style={{ color: "var(--head-text)" }}>
              <Link href="/" className="hover:opacity-80 transition">Leaderboard</Link>
              <Link href="/matches" className="hover:opacity-80">Matches</Link>
              <Link href="/picks" className="hover:opacity-80 transition">Teams</Link>
              <ThemeToggle />
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-5 py-10">{children}</main>
        <footer className="mx-auto max-w-5xl px-5 pb-12 text-xs text-center" style={{ color: "var(--muted)" }}>
          Data via API-Football · updates every few minutes during matches.
        </footer>
      </body>
    </html>
  );
}