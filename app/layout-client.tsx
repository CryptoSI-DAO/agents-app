"use client";

import { useEffect } from "react";
import { loadTheme } from "@/lib/store";
import { Header, Footer } from "@/components/Shell";

export function LayoutClient({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (loadTheme() === "dark") {
      document.documentElement.classList.add("dark");
    }
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 md:px-8">
        {children}
      </main>
      <Footer />
    </div>
  );
}
