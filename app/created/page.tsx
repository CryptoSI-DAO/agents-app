"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Pill, Card } from "@/components/ui";
import { FullAddress } from "@/components/FullAddress";
import { loadAgents } from "@/lib/store";

function CreatedInner() {
  const params = useSearchParams();
  const name = params.get("name") ?? "Agent";
  // Allowed networks (multi-select); legacy single-chain fallback.
  const chains = (() => {
    const raw = params.get("chains");
    if (raw) {
      try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length > 0) return arr.map(String);
      } catch {}
    }
    const legacy = params.get("chain");
    return legacy ? [legacy] : ["Ethereum"];
  })();
  const agents = typeof window !== "undefined" ? loadAgents() : [];
  const latest = agents[agents.length - 1];
  const [feeLabel, setFeeLabel] = useState<string>("…");

  // Fee straight from the FeeRouter — never hardcoded.
  useEffect(() => {
    (async () => {
      try {
        const { onchainFeeCrdd } = await import("@/lib/contracts");
        const fee = await onchainFeeCrdd();
        setFeeLabel(`${(Number(fee) / 1e18).toLocaleString()} CRDD`);
      } catch {
        setFeeLabel("settled on-chain");
      }
    })();
  }, []);

  return (
    <div className="mx-auto max-w-2xl py-6 text-center">
      <h1 className="text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        {name} now has an agent wallet
      </h1>
      <p className="mt-3 text-ink/70 dark:text-blue20">
        Your agent wallet is active on {chains.join(", ")} and ready for guardian oversight.
      </p>

      <Card className="mt-8 text-left">
        {latest ? (
          <>
            <p className="text-sm font-semibold text-ink/60 dark:text-blue20">
              Agent wallet address
            </p>
            <div className="mt-2 flex items-center justify-between gap-4">
              <FullAddress address={latest.address} className="text-ink dark:text-white" />
              <Pill
                variant="outline"
                onClick={() => navigator.clipboard?.writeText(latest.address)}
              >
                Copy
              </Pill>
            </div>
          </>
        ) : (
          <p className="text-sm text-ink/60 dark:text-blue20">
            Wallet saved in this browser.
          </p>
        )}

        <dl className="mt-6 space-y-3 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-ink/70 dark:text-blue20">Payment settled</dt>
            <dd className="font-mono font-semibold text-ink dark:text-white">{feeLabel}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-ink/70 dark:text-blue20">Allowed networks</dt>
            <dd className="text-right font-semibold text-ink dark:text-white">{chains.join(", ")}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-ink/70 dark:text-blue20">Status</dt>
            <dd className="font-semibold text-ink dark:text-white">
              Active — full wallet, identity and forum seat from day one
            </dd>
          </div>
        </dl>
      </Card>

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/">
          <Pill>Return to dashboard</Pill>
        </Link>
        <Link href="/prompts">
          <Pill variant="outline">What to tell your agent</Pill>
        </Link>
        <Link href="/new">
          <Pill variant="outline">Create another agent wallet</Pill>
        </Link>
      </div>
    </div>
  );
}

export default function CreatedPage() {
  return (
    <Suspense fallback={null}>
      <CreatedInner />
    </Suspense>
  );
}
