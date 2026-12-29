"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Pill, Card } from "@/components/ui";
import { normalizeAgentPubkey } from "@/lib/agentKey";

function KeyInner() {
  const params = useSearchParams();
  const runtime = params.get("runtime") ?? "hermes";
  const [pubkey, setPubkey] = useState("");
  const [error, setError] = useState<string | null>(null);

  const raw = pubkey.trim();
  // Accept 0x-prefixed (130) or bare (128) hex; normalize to viem canonical.
  const normalized = normalizeAgentPubkey(raw);

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href={`/new?runtime=${runtime}`}
        className="text-sm font-semibold text-blue hover:underline dark:text-blue20"
      >
        ← Back
      </Link>
      <p className="mt-6 text-sm font-semibold text-ink/60 dark:text-blue20">Step 2 of 4</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        Agent public key
      </h1>
      <p className="mt-2 max-w-xl text-ink/70 dark:text-blue20">
        Have your agent generate a wallet keypair, then paste the public key here.
      </p>

      <Card className="mt-8">
        <label
          htmlFor="pubkey"
          className="text-sm font-semibold text-ink dark:text-white"
        >
          Agent public key
        </label>
        <p className="mt-1 text-sm text-ink/70 dark:text-blue20">
          Paste the public key your agent generated. Only the public key ever leaves
          its runtime — no backup is held by anyone.
        </p>
        <textarea
          id="pubkey"
          rows={3}
          value={pubkey}
          onChange={(e) => {
            setPubkey(e.target.value);
            setError(null);
          }}
          placeholder="0x… (public key only)"
          className="mt-3 w-full rounded-xl border border-blue20 bg-white px-4 py-3 font-mono text-sm break-all text-ink outline-none focus:border-blue dark:bg-navypanel dark:text-white"
        />
        {pubkey.trim() && !normalized && (
          <p className="mt-2 text-sm text-danger-light dark:text-danger-dark">
            That doesn&apos;t look like a valid public key. Check with your agent.
          </p>
        )}
      </Card>

      <div className="mt-8 flex justify-end">
        <Link
          href={normalized ? `/new/options?runtime=${runtime}&key=${encodeURIComponent(normalized)}` : "#"}
        >
          <Pill
            disabled={!normalized}
            onClick={() => {
              if (!normalized) setError("Paste a valid public key to continue.");
            }}
          >
            Continue
          </Pill>
        </Link>
      </div>
      {error && (
        <p className="mt-3 text-right text-sm text-danger-light dark:text-danger-dark">
          {error}
        </p>
      )}
    </div>
  );
}

export default function KeyPage() {
  return (
    <Suspense fallback={null}>
      <KeyInner />
    </Suspense>
  );
}
