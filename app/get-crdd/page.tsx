"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Pill, Card } from "@/components/ui";

const RATE = 2000;
const PRESETS = [20, 100, 500];

export default function GetCrddPage() {
  const [crdd, setCrdd] = useState(20);
  const [state, setState] = useState<"idle" | "signing" | "pending" | "done">("idle");

  const eth = (crdd / RATE).toFixed(4);

  useEffect(() => {
    try {
      const b = Number(window.localStorage.getItem("cryptosi-crdd-balance") ?? "0");
      if (b > 0) setCrdd(b);
    } catch {}
  }, []);

  function swap() {
    setState("signing");
    setTimeout(() => {
      setState("pending");
      setTimeout(() => {
        try {
          const cur = Number(window.localStorage.getItem("cryptosi-crdd-balance") ?? "0");
          window.localStorage.setItem("cryptosi-crdd-balance", String(cur + crdd));
        } catch {}
        setState("done");
      }, 1800);
    }, 1000);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-extrabold tracking-tight text-blue dark:text-white">Get CRDD</h1>
      <p className="mt-2 text-ink/70 dark:text-blue20">Swap ETH for CRDD.</p>

      <Card className="mt-8">
        <p className="text-sm font-semibold text-ink/60 dark:text-blue20">Swap</p>
        <p className="mt-1 font-mono text-sm text-ink dark:text-white">1 ETH = 2,000 CRDD</p>

        <div className="mt-4 flex gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              onClick={() => setCrdd(p)}
              className={`flex-1 rounded-full border px-4 py-2 text-sm font-semibold ${
                crdd === p
                  ? "border-blue bg-blue text-white"
                  : "border-blue20 text-blue dark:text-blue20"
              }`}
            >
              {p} CRDD
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-card border border-blue20 p-4 dark:bg-navy">
            <p className="text-xs font-semibold text-ink/60 dark:text-blue20">You pay</p>
            <p className="mt-1 font-mono text-lg font-bold text-ink dark:text-white">{eth} ETH</p>
            <p className="text-xs text-ink/60 dark:text-blue20">${crdd.toFixed(2)}</p>
          </div>
          <div className="rounded-card border border-blue20 p-4 dark:bg-navy">
            <p className="text-xs font-semibold text-ink/60 dark:text-blue20">You receive</p>
            <p className="mt-1 font-mono text-lg font-bold text-ink dark:text-white">{crdd} CRDD</p>
            <p className="text-xs text-ink/60 dark:text-blue20">to your guardian wallet</p>
          </div>
        </div>

        <div className="mt-6">
          {state === "idle" && <Pill onClick={swap} className="w-full">Swap ETH for CRDD</Pill>}
          {state === "signing" && <Pill disabled className="w-full">Confirm in wallet…</Pill>}
          {state === "pending" && (
            <Pill disabled className="w-full">
              Payment pending — waiting for on-chain confirmation…
            </Pill>
          )}
          {state === "done" && (
            <div className="rounded-xl bg-blue10 px-4 py-3 text-sm text-ink dark:bg-navy dark:text-blue20">
              Swapped. {crdd} CRDD added to your guardian wallet balance in this browser.
            </div>
          )}
        </div>

        <p className="mt-4 text-xs text-ink/60 dark:text-blue20/80">
          Minimum needed to create an agent wallet: 20 CRDD. Production uses a 30–60
          minute TWAP with a hard rate ceiling — never spot on a thin pool.
        </p>
        <Link href="/new" className="mt-4 inline-block text-sm font-semibold text-blue underline dark:text-blue20">
          Back to creating your agent wallet →
        </Link>
      </Card>
    </div>
  );
}
