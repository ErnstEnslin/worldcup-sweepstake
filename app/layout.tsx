// app/layout.tsx
import type { Metadata } from "next";
import { Anton, Manrope } from "next/font/google";
import Link from "next/link";
import Navigation from "./navigation";
import "./globals.css";

const display = Anton({ subsets: ["latin"], weight: "400", variable: "--font-display" });
const body = Manrope({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Office World Cup Sweepstake 2026",
  description: "Final standings and match reports for our World Cup 2026 sweepstake.",
};

// Applies the saved theme before paint so there's no flash of the wrong colours.
const themeScript = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':true;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <body className="font-body min-h-screen">
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <header className="mast">
          <div className="frame">
            <Link href="/" className="brand">World Cup Sweepstake <span>26</span></Link>
            <Navigation />
          </div>
        </header>
        <main>{children}</main>
        <footer className="frame py-12 text-xs text-center">World Cup 2026 · Results archive · Data via ESPN</footer>
      </body>
    </html>
  );
}
