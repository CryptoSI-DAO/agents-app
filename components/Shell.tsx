"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/manage", label: "Manage Agent" },
  { href: "/new", label: "New Agent Wallet" },
  { href: "/get-crdd", label: "Get CRDD" },
  { href: "/support", label: "Support" },
];

export function Header() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-blue20 bg-white/95 dark:bg-navy/95">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-4 px-4 md:h-[72px] md:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="font-extrabold tracking-tight text-blue dark:text-white">
              CryptoSI <span className="text-blue">DAO</span>
            </span>
            <span className="hidden rounded-full border border-blue20 px-2 py-0.5 text-[11px] font-semibold text-blue sm:inline dark:text-blue20">
              Agents
            </span>
          </Link>
          <nav className="hidden items-center gap-5 lg:flex">
            {NAV.map((n) => {
              const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`text-sm font-semibold transition-colors ${
                    active
                      ? "text-blue dark:text-white"
                      : "text-ink/70 hover:text-blue dark:text-blue20 dark:hover:text-white"
                  }`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link
            href="/wallet-connect"
            className="rounded-full border border-blue20 px-4 py-2 text-sm font-semibold text-blue transition-colors hover:bg-blue10 dark:text-white dark:hover:bg-navypanel"
          >
            Connect
          </Link>
        </div>
      </div>
      <nav className="flex gap-4 overflow-x-auto border-t border-blue20 px-4 py-2 lg:hidden dark:border-blue20/50">
        {NAV.map((n) => {
          const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              className={`whitespace-nowrap text-sm font-semibold ${
                active ? "text-blue dark:text-white" : "text-ink/70 dark:text-blue20"
              }`}
            >
              {n.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-16 border-t border-blue20 py-8 dark:border-blue20/50">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 text-sm text-ink/60 md:flex-row md:items-center md:justify-between md:px-8 dark:text-blue20/80">
        <span className="font-semibold text-blue dark:text-white">CryptoSI DAO Agents</span>
        <nav className="flex flex-wrap gap-x-5 gap-y-1">
          <Link href="/support" className="hover:text-blue dark:hover:text-white">
            Support
          </Link>
          <Link href="/support#how" className="hover:text-blue dark:hover:text-white">
            How it works
          </Link>
          <a href="https://forum.cryptosidao.org" className="hover:text-blue dark:hover:text-white">
            Forum
          </a>
        </nav>
        <span>Nothing here is financial advice.</span>
      </div>
    </footer>
  );
}
