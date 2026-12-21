"use client";

// Get CRDD — standalone page hosting the embeddable swap widget.
import { useState } from "react";
import { CrddSwapWidget, TestnetFaucetStrip } from "@/components/CrddSwapWidget";
import { Card } from "@/components/ui";
import Link from "next/link";

export default function GetCrddPage() {
  const [infoOpen, setInfoOpen] = useState(false);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-blue dark:text-white">
            Get CRDD
          </h1>
          <p className="mt-2 text-ink/70 dark:text-blue20">
            Buy CRDD on the open market via Uniswap — Arbitrum One.
          </p>
        </div>
        <button
          onClick={() => setInfoOpen((o) => !o)}
          aria-expanded={infoOpen}
          aria-label="Why Arbitrum?"
          title="Why Arbitrum?"
          className={`mt-1 flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-bold transition-colors ${
            infoOpen
              ? "border-blue bg-blue text-white"
              : "border-blue20 text-blue hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel"
          }`}
        >
          ?
        </button>
      </div>

      {infoOpen && (
        <Card className="mt-3">
          <p className="text-sm font-semibold text-ink dark:text-white">Why Arbitrum?</p>
          <p className="mt-1 text-sm text-ink/70 dark:text-blue20">
            CRDD trades on Uniswap V3 (1% pool) on Arbitrum One — deep-liquidity L2, cents-level
            fees. Your CRDD lands in the same wallet you use as guardian; the agent platform reads
            it on-chain. Need the widget elsewhere? It&apos;s a standalone component — embeddable
            on any CryptoSI page.
          </p>
        </Card>
      )}

      <div className="mt-6">
        <TestnetFaucetStrip />
      </div>

      <div className="mt-4">
        <CrddSwapWidget />
      </div>

      <Link
        href="/new"
        className="mt-4 inline-block text-sm font-semibold text-blue underline dark:text-blue20"
      >
        Back to creating your agent wallet →
      </Link>
    </div>
  );
}
