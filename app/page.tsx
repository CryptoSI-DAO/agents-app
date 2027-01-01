"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { loadAgents } from "@/lib/store";
import type { AgentWallet } from "@/lib/types";
import { Pill, Card, StatusChip, SectionLabel } from "@/components/ui";
import { FullAddress } from "@/components/FullAddress";

export default function DashboardPage() {
  const [agents, setAgents] = useState<AgentWallet[] | null>(null);

  useEffect(() => {
    setAgents(loadAgents());
    // Live balances: CRDD + ETH straight from the chain (USDC has no deployment
    // on this chain — hiding it rather than showing a fake 0.00 tile).
    (async () => {
      try {
        const { onchainRoster, onchainCrddBalance, onchainEthBalance } = await import("@/lib/contracts");
        const roster = await onchainRoster();
        const local = loadAgents();
        const next = await Promise.all(
          local.map(async (a) => {
            const r = roster.find((x) => x.safe.toLowerCase() === a.address.toLowerCase());
            if (!r) return a;
            const [crdd, eth] = await Promise.all([
              onchainCrddBalance(r.safe),
              onchainEthBalance(r.safe),
            ]);
            return {
              ...a,
              balances: {
                crdd: Number(crdd / 10n ** 18n),
                eth: Number(eth) / 1e18,
                usdc: 0,
              },
            };
          })
        );
        setAgents(next);
      } catch {
        /* RPC hiccup — keep whatever we have */
      }
    })();
  }, []);

  if (agents === null) return null; // hydration guard

  if (agents.length === 0) {
    return (
      <div className="mx-auto max-w-2xl py-10 text-center md:py-16">
        <p className="mono-label text-signal">CryptoSI DAO · Agent wallets</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-blue md:text-4xl dark:text-white">
          No agent wallets yet
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-ink/70 dark:text-blue20">
          Create a smart-account wallet for your AI agent with daily spend limits,
          guardian policies, and rotatable session keys.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/new">
            <Pill>Create new agent wallet</Pill>
          </Link>
          <Link href="/wallet-connect">
            <Pill variant="outline">Connect wallet</Pill>
          </Link>
        </div>

        <div className="mt-14 grid gap-4 text-left md:grid-cols-3">
          <Card className="rise-in">
            <SectionLabel>01 · Custody</SectionLabel>
            <p className="mt-2 font-bold text-blue dark:text-white">Connect guardian wallet</p>
            <p className="mt-2 text-sm text-ink/70 dark:text-blue20">
              Use your own wallet to sign guardian policies and retain full custody.
            </p>
          </Card>
          <Card className="rise-in" style={{ animationDelay: "60ms" } as React.CSSProperties}>
            <SectionLabel>02 · Limits</SectionLabel>
            <p className="mt-2 font-bold text-blue dark:text-white">Set spend limits</p>
            <p className="mt-2 text-sm text-ink/70 dark:text-blue20">
              Cap daily spend in ETH — lowering is instant on-chain, raising needs your agent's co-signature.
            </p>
          </Card>
          <Card className="rise-in" style={{ animationDelay: "120ms" } as React.CSSProperties}>
            <SectionLabel>03 · Control</SectionLabel>
            <p className="mt-2 font-bold text-blue dark:text-white">Monitor or pause anytime</p>
            <p className="mt-2 text-sm text-ink/70 dark:text-blue20">
              Review live transactions and rotate or revoke session keys in one click.
            </p>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold tracking-tight text-blue dark:text-white">
          Dashboard
        </h1>
        <Link href="/new">
          <Pill>Create new agent wallet</Pill>
        </Link>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        {agents.map((a) => {
          const daysLeft = Math.max(
            0,
            Math.ceil((a.sessionExpiresAt - Date.now()) / 86400000)
          );
          return (
            <Card key={a.address} className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-lg font-extrabold text-blue dark:text-white">
                      {a.name}
                    </h2>
                    <StatusChip status={a.status} />
                  </div>
                  <FullAddress address={a.address} className="mt-1 text-ink/60 dark:text-blue20" />
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold text-ink dark:text-white">Balances (live on-chain)</p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                  <Tok name="CRDD" amt={a.balances?.crdd ?? 0} />
                  <Tok name="ETH" amt={a.balances?.eth ?? 0} decimals />
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold text-ink dark:text-white">
                  Previous 3 actions
                </p>
                <ul className="mt-2 space-y-1 text-sm text-ink/70 dark:text-blue20">
                  {a.actions.slice(0, 3).map((act, i) => (
                    <li key={i}>
                      {act.label}
                      {act.amount ? ` — ${act.amount}` : ""}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-auto flex items-center gap-3 border-t border-blue20 pt-4 dark:border-blue20/50">
                <Link href={`/agents/${a.address}`} className="flex-1">
                  <Pill variant="outline" className="w-full">
                    Manage
                  </Pill>
                </Link>
                <Link href={`/prompts?safe=${a.address}`}>
                  <Pill variant="outline">Prompts</Pill>
                </Link>
                <Link href={`/agents/${a.address}#danger`}>
                  <Pill variant="danger">Pause / remove</Pill>
                </Link>
              </div>

              {daysLeft <= 14 && a.status !== "Revoked" && !a.onchainUnlimited && (
                <p className="rounded-xl bg-blue10 px-4 py-2 text-xs font-semibold text-blue dark:bg-navypanel-hover dark:text-blue20">
                  Session expires in {daysLeft} days — renewal prompt at day 83.
                </p>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function Tok({ name, amt, decimals = false }: { name: string; amt: number; decimals?: boolean }) {
  return (
    <div className="rounded-xl bg-blue10 px-3 py-2 dark:bg-navy">
      <p className="text-xs font-semibold text-ink/60 dark:text-blue20">{name}</p>
      <p className="font-mono text-sm font-semibold text-ink dark:text-white">
        {amt.toLocaleString(undefined, {
          minimumFractionDigits: decimals ? 2 : 0,
          maximumFractionDigits: decimals ? 2 : 0,
        })}
      </p>
    </div>
  );
}
