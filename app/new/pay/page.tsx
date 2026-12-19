"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CRDD_PER_WALLET_RECORD, TREASURY_ADDRESS, type PermissionKey } from "@/lib/types";
import { Pill, Card } from "@/components/ui";
import { FullAddress } from "@/components/FullAddress";
import { saveAgents, loadAgents } from "@/lib/store";
import type { AgentWallet } from "@/lib/types";
import { randomAddress } from "@/lib/demo";

const RATE = 2000; // 1 ETH = 2,000 CRDD (prototype static rate; production: 30–60 min TWAP + ceiling)

type PayState = "review" | "signing" | "pending" | "confirmed" | "rejected";

function PayInner() {
  const params = useSearchParams();
  const runtime = params.get("runtime") ?? "hermes";
  const pubkey = params.get("key") ?? "";
  const name = params.get("name") ?? "";
  const chain = params.get("chain") ?? "Ethereum";
  const perms = useMemo<Record<PermissionKey, boolean>>(() => {
    try {
      return JSON.parse(params.get("perms") ?? "{}");
    } catch {
      return { daos: false, defi: false, trading: true, flush: false };
    }
  }, [params]);
  const guardian = params.get("guardian") ?? "";

  const flushSelected = !!perms.flush;
  const totalCrdd = CRDD_PER_WALLET_RECORD + (flushSelected ? 10 : 0);
  const ethCost = totalCrdd / RATE;

  const [crddBalance, setCrddBalance] = useState<number>(0);
  const [state, setState] = useState<PayState>("review");
  const [txHash, setTxHash] = useState<string>("");

  useEffect(() => {
    try {
      setCrddBalance(Number(window.localStorage.getItem("cryptosi-crdd-balance") ?? "0"));
    } catch {}
  }, []);

  const insufficient = crddBalance < totalCrdd;

  function pay() {
    setState("signing");
    // Prototype: simulate wallet signature → on-chain confirmation.
    setTimeout(() => {
      setState("pending");
      const hash =
        "0x" + Array.from({ length: 64 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
      setTxHash(hash);
      setTimeout(() => {
        const addr = randomAddress();
        const now = Date.now();
        const agent: AgentWallet = {
          name: name || "Agent",
          address: addr,
          runtime,
          chain,
          status: "Probation",
          permissions: perms,
          dailyCap: 500,
          sessionExpiresAt: now + 90 * 86400000,
          probation: true,
          createdAt: now,
          balances: { crdd: 0, eth: 0, usdc: 0 },
          actions: [
            { ts: now, label: "Wallet record created", status: "Confirmed" },
            { ts: now, label: "Guardian policy initialized", status: "Confirmed" },
            { ts: now, label: `Network: ${chain}`, status: "Confirmed" },
          ],
        };
        saveAgents([...loadAgents(), agent]);
        try {
          window.localStorage.setItem(
            "cryptosi-crdd-balance",
            String(crddBalance - totalCrdd)
          );
        } catch {}
        setState("confirmed");
      }, 2200);
    }, 1200);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href={`/new/options?runtime=${runtime}&key=${encodeURIComponent(pubkey)}`}
        className="text-sm font-semibold text-blue hover:underline dark:text-blue20"
      >
        ← Back
      </Link>
      <p className="mt-6 text-sm font-semibold text-ink/60 dark:text-blue20">Step 4 of 4</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        Final stage
      </h1>

      <Card className="mt-8">
        <p className="text-sm font-semibold text-ink/60 dark:text-blue20">Swap</p>
        <p className="mt-1 font-mono text-sm text-ink dark:text-white">1 ETH = 2,000 CRDD</p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-card border border-blue20 p-4 dark:bg-navy">
            <p className="text-xs font-semibold text-ink/60 dark:text-blue20">You pay</p>
            <p className="mt-1 font-mono text-lg font-bold text-ink dark:text-white">
              {ethCost.toFixed(4)} ETH
            </p>
            <p className="text-xs text-ink/60 dark:text-blue20">≈ ${ (totalCrdd).toFixed(2) }</p>
          </div>
          <div className="rounded-card border border-blue20 p-4 dark:bg-navy">
            <p className="text-xs font-semibold text-ink/60 dark:text-blue20">You receive</p>
            <p className="mt-1 font-mono text-lg font-bold text-ink dark:text-white">
              {totalCrdd} CRDD
            </p>
            <p className="text-xs text-ink/60 dark:text-blue20">swapped in the same flow</p>
          </div>
        </div>

        <div className="mt-6 border-t border-blue20 pt-4 dark:border-blue20/50">
          <p className="text-sm font-semibold text-ink dark:text-white">Invoice</p>
          <dl className="mt-3 space-y-2 text-sm">
            <Row label="Agent" value={name || "—"} />
            <Row label="Model selection" value="Free" />
            <Row label="DAOs" value={perms.daos ? "Free" : "—"} />
            <Row label="DeFi" value={perms.defi ? "Free" : "—"} />
            <Row label="Trading" value={perms.trading ? "Free" : "—"} />
            <Row label="Flush to guardian wallet" value={flushSelected ? "10 CRDD" : "—"} />
            <Row label="Creating wallet record" value={`${CRDD_PER_WALLET_RECORD} CRDD`} />
          </dl>
          <div className="mt-4 flex items-center justify-between border-t border-blue20 pt-3 dark:border-blue20/50">
            <p className="font-extrabold text-ink dark:text-white">Total</p>
            <p className="text-right">
              <span className="font-mono font-bold text-ink dark:text-white">{totalCrdd} CRDD</span>
              <span className="ml-2 text-sm text-ink/60 dark:text-blue20">(${totalCrdd.toFixed(2)})</span>
            </p>
          </div>
        </div>

        <div className="mt-6">
          <p className="text-xs font-semibold text-ink/60 dark:text-blue20">
            Treasury — payment goes to this address, shown in full
          </p>
          <FullAddress address={TREASURY_ADDRESS} className="mt-1 text-ink dark:text-blue20" />
        </div>

        <div className="mt-6 flex flex-col items-stretch gap-3">
          {state === "review" && (
            <Pill onClick={pay} disabled={insufficient} className="w-full">
              {insufficient ? `Insufficient CRDD — need ${totalCrdd}` : "PAY"}
            </Pill>
          )}
          {state === "signing" && (
            <Pill disabled className="w-full">
              Confirm in wallet…
            </Pill>
          )}
          {state === "pending" && (
            <Pill disabled className="w-full">
              Payment pending — waiting for on-chain confirmation…
            </Pill>
          )}
          {state === "rejected" && (
            <>
              <div className="rounded-xl border border-danger-light px-4 py-3 text-sm text-danger-light dark:border-danger-dark dark:text-danger-dark">
                Signature rejected or RPC error. Nothing was charged — try again.
              </div>
              <Pill onClick={() => setState("review")} className="w-full">
                Retry payment
              </Pill>
            </>
          )}
          {insufficient && state === "review" && (
            <Link href="/get-crdd" className="text-center text-sm font-semibold text-blue underline dark:text-blue20">
              Don&apos;t have CRDD yet? Get CRDD →
            </Link>
          )}
          {state === "confirmed" && (
            <Link href={`/created?name=${encodeURIComponent(name || "Agent")}&chain=${encodeURIComponent(chain)}`}>
              <Pill className="w-full">Continue</Pill>
            </Link>
          )}
        </div>

        {state === "pending" && (
          <p className="mt-4 text-xs text-ink/60 dark:text-blue20/80">
            The account is created only after the payment is confirmed on-chain. No
            countdown — we wait for the chain, not the clock.
          </p>
        )}
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-ink/70 dark:text-blue20">{label}</dt>
      <dd className="font-mono text-ink dark:text-white">{value}</dd>
    </div>
  );
}

export default function PayPage() {
  return (
    <Suspense fallback={null}>
      <PayInner />
    </Suspense>
  );
}
