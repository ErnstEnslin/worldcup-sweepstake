"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import ThemeToggle from "./theme-toggle";

export default function Navigation() {
  const path = usePathname();
  return <nav aria-label="Main">
    {[["/", "Leaderboard"], ["/matches", "Matches"], ["/picks", "Teams"]].map(([href, title]) =>
      <Link key={href} href={href} aria-current={path === href ? "page" : path.startsWith(href + "/") ? "location" : undefined}>{title}</Link>
    )}
    <ThemeToggle />
  </nav>;
}
