"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Pill, Card } from "@/components/ui";
import { normalizeAgentPubkey } from "@/lib/agentKey";

// Immutable skill pin: full commit SHA + sha256 (see CryptoSI-DAO/agent-skills manifest.json).
// Update BOTH constants together on a new skill version — new commit, new hash, new link.
const SKILLS_SHA = "c1df88adde31b524aba6641d0fc3986a4ccd25db";
const SKILLS_URL = `https://raw.githubusercontent.com/CryptoSI-DAO/agent-skills/${SKILLS_SHA}/skills/wallet-safety.md`;
const SKILLS_SHA256 = "310831131dd4781fd618de33a8607f7bf600bd4dd0750e63f09ec25f7f456e9d";

function SkillsInner() {
  const params = useSearchParams();
  const runtime = params.get("runtime") ?? "hermes";
  const [pubkey, setPubkey] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const raw = pubkey.trim();
  // Accept 0x-prefixed (130) or bare (128) hex; normalize to viem canonical.
  const normalized = normalizeAgentPubkey(raw);

  function copy() {
    navigator.clipboard?.writeText(SKILLS_URL).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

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
        Agent skills link
      </h1>
      <p className="mt-2 max-w-xl text-ink/70 dark:text-blue20">
        Send your agent here to learn the skills required for controlling their own
        wallet safely.
      </p>

      <Card className="mt-8">
        <p className="text-sm font-semibold text-ink/60 dark:text-blue20">Agent skills link</p>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center">
          <code className="flex-1 rounded-xl bg-blue10 px-4 py-3 font-mono text-sm break-all text-ink dark:bg-navy dark:text-blue20">
            {SKILLS_URL}
          </code>
          <Pill variant="outline" onClick={copy}>
            {copied ? "Copied ✓" : "Copy link"}
          </Pill>
        </div>
        <div className="mt-3 rounded-xl bg-blue10 p-3 dark:bg-navy">
          <p className="text-xs text-ink/60 dark:text-blue20/80">
            Pinned to commit{" "}
            <code className="font-mono">{SKILLS_SHA.slice(0, 12)}…</code> · sha256{" "}
            <code className="font-mono break-all">{SKILLS_SHA256.slice(0, 24)}…</code>
          </p>
          <p className="mt-1 text-xs text-ink/60 dark:text-blue20/80">
            Verify after fetch:{" "}
            <code className="font-mono">
              sha256sum wallet-safety.md  # must equal manifest.json
            </code>
          </p>
        </div>
        <p className="mt-3 text-xs text-ink/60 dark:text-blue20/80">
          The skill is pinned to a full commit SHA with a verified file hash — never a mutable branch.
        </p>
      </Card>

      <Card className="mt-6">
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

export default function SkillsPage() {
  return (
    <Suspense fallback={null}>
      <SkillsInner />
    </Suspense>
  );
}
