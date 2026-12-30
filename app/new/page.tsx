"use client";

import { useState } from "react";
import Link from "next/link";
import { RUNTIMES } from "@/lib/types";
import { Pill, Card } from "@/components/ui";

export default function NewWalletPage() {
  const [runtime, setRuntime] = useState<string | null>(null);
  const [net, setNet] = useState<"testnet" | "mainnet">("testnet");

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/" className="text-sm font-semibold text-blue hover:underline dark:text-blue20">
        ← Back to home
      </Link>
      <p className="mt-6 text-sm font-semibold text-ink/60 dark:text-blue20">Step 1 of 4</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        New agent wallet
      </h1>
      <p className="mt-2 text-ink/70 dark:text-blue20">
        Choose the agent runtime you want to connect to the DAO.
      </p>

      {/* Network toggle — mainnet onboarding is not live yet */}
      <div className="mt-6 inline-flex rounded-full border border-blue20 bg-white p-1 dark:bg-navypanel" role="group" aria-label="Network selection">
        {(["testnet", "mainnet"] as const).map((n) => (
          <button
            key={n}
            onClick={() => setNet(n)}
            aria-pressed={net === n}
            className={`rounded-full px-5 py-2 text-sm font-semibold capitalize transition-colors ${
              net === n
                ? "bg-blue text-white"
                : "text-ink/60 hover:text-ink dark:text-blue20"
            }`}
          >
            {n}
          </button>
        ))}
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {RUNTIMES.map((r) => (
          <button
            key={r.id}
            onClick={() => setRuntime(r.id)}
            aria-pressed={runtime === r.id}
            className={`rounded-card border p-5 text-left transition-colors ${
              runtime === r.id
                ? "border-blue bg-blue10 dark:bg-navypanel-hover"
                : "border-blue20 bg-white hover:bg-blue10 dark:bg-navypanel dark:hover:bg-navypanel-hover"
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {/* Logo pair: black Hermes artwork in light mode, white in dark */}
                <span className="relative inline-flex size-10 shrink-0 items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={r.logo}
                    alt=""
                    aria-hidden
                    className={`size-10 object-contain ${r.logo === r.logoDark ? "" : "dark:hidden"}`}
                  />
                  {r.logo !== r.logoDark && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={r.logoDark}
                      alt=""
                      aria-hidden
                      className="absolute inset-0 hidden size-10 object-contain dark:block"
                    />
                  )}
                </span>
                <p className="font-extrabold text-blue dark:text-white">{r.name}</p>
              </div>
              <span
                className={`size-4 rounded-full border ${
                  runtime === r.id ? "border-blue bg-blue" : "border-blue20"
                }`}
                aria-hidden
              />
            </div>
            <p className="mt-2 text-sm text-ink/70 dark:text-blue20">{r.desc}</p>
          </button>
        ))}
      </div>

      <Card className="mt-8">
        <p className="font-semibold text-ink dark:text-white">
          Don&apos;t have an agent yet?
        </p>
        <p className="mt-1 text-sm text-ink/70 dark:text-blue20">
          Any agent runtime that can hold a keypair and call HTTP endpoints works. Tell
          us which one we should support next.
        </p>
        <a href="https://forum.cryptosidao.org" className="mt-3 inline-block">
          <Pill variant="outline">Recommend your agent</Pill>
        </a>
      </Card>

      <div className="mt-8 flex justify-end">
        {net === "mainnet" ? (
          <span
            aria-disabled="true"
            className="inline-flex cursor-not-allowed select-none items-center justify-center rounded-full border border-danger-light bg-danger-light/10 px-8 py-2.5 text-sm font-extrabold tracking-widest text-danger-light blur-[1.5px] dark:border-danger-dark dark:text-danger-dark"
            title="Mainnet onboarding is coming soon"
          >
            COMING SOON
          </span>
        ) : (
          <Link href={runtime ? `/new/key?runtime=${runtime}&net=${net}` : "#"}>
            <Pill disabled={!runtime}>Create agent wallet</Pill>
          </Link>
        )}
      </div>
    </div>
  );
}
