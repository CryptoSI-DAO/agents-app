"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Pill, Card, SectionLabel } from "@/components/ui";
import { loadAgents } from "@/lib/store";

type Profile = {
  name: string;
  safe: string;
  module: string;
  unrestricted: boolean;
  expiresAt: bigint;
  perTxCapWei: bigint;
  dailyCapWei: bigint;
  crdd: number;
  eth: number;
};

function fmtWei(w: bigint, d = 4): string {
  const n = Number(w) / 1e18;
  return n >= 1e15 ? "unlimited" : n.toLocaleString(undefined, { maximumFractionDigits: d });
}

function shortAddr(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

function PromptsInner() {
  const params = useSearchParams();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "generic">("loading");
  const [copied, setCopied] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { onchainGetAgent, onchainSession, onchainUnrestricted, onchainCrddBalance, onchainEthBalance } =
          await import("@/lib/contracts");
        const safe =
          params.get("safe") ??
          (() => {
            const agents = loadAgents();
            return agents[agents.length - 1]?.address ?? null;
          })() ??
          // fresh device, no local record: discover from the registry (same as manage)
          (await (async () => {
            try {
              const { onchainRoster } = await import("@/lib/contracts");
              const roster = await onchainRoster();
              return roster[roster.length - 1]?.safe ?? null;
            } catch {
              return null;
            }
          })());
        if (!safe) {
          setState("generic");
          return;
        }
        const oa = await onchainGetAgent(safe as `0x${string}`);
        const [unrestricted, s, crdd, eth] = await Promise.all([
          onchainUnrestricted(oa.module),
          onchainSession(oa.module),
          onchainCrddBalance(safe as `0x${string}`),
          onchainEthBalance(safe as `0x${string}`),
        ]);
        setProfile({
          name: oa.name || "Your agent",
          safe,
          module: oa.module,
          unrestricted,
          expiresAt: s.expiresAt,
          perTxCapWei: s.perTxCap,
          dailyCapWei: s.dailyCap,
          crdd: Number(crdd / 10n ** 18n),
          eth: Number(eth) / 1e18,
        });
        setState("ready");
      } catch {
        setState("generic");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const S = profile?.safe ?? "<AGENT_SAFE_ADDRESS>";
  const M = profile?.module ?? "<SESSION_MODULE_ADDRESS>";
  const unlimited = profile?.unrestricted ?? true;
  const dailyCap = profile ? fmtWei(profile.dailyCapWei) : "<DAILY_CAP>";

  const sections: {
    label: string;
    note: string;
    locked?: boolean;
    prompts: { title: string; body: string; caption: string }[];
  }[] = [
    {
      label: "Read the chain",
      note: "No signatures. The agent reads public state and reports back — safe to run anytime.",
      prompts: [
        {
          title: "Wallet report",
          body: `Report your wallet: read the ETH and CRDD balances of your Safe ${S} on Sepolia and summarize what you're holding.`,
          caption: "Agent reads balances from RPC and reports — nothing is signed.",
        },
        {
          title: "Know your powers",
          body: `Read your session module ${M}: report your session key, expiry, per-transaction and daily caps, and whether unrestricted mode is on. Then tell me in plain words what you are allowed to do right now.`,
          caption: "The agent reads its own module — the same state this page shows.",
        },
        {
          title: "Pause check",
          body: "Check whether your session module is paused. If it is, confirm you cannot act until my guardian resumes you, and stand by.",
          caption: "Guardian pause is enforced by the module — the agent can verify it honestly.",
        },
      ],
    },
    {
      label: "Move funds",
      note: unlimited
        ? "Your agent runs unrestricted — every target is allowed. Previews before signing are still house rules."
        : "Capped agents enforce on-chain allow-lists. Per-category bundles ship next; until then transacting targets must be widened by your guardian.",
      locked: !unlimited,
      prompts: [
        {
          title: "Send ETH — with preview",
          body: `Send 0.001 ETH from your Safe ${S} to <recipient address>. Show me the exact transaction — recipient, amount, estimated gas — before you sign. If anything looks off, refuse and tell me.`,
          caption: "Signs through the session module. Gas paid from the Safe's ETH.",
        },
        {
          title: "Send CRDD",
          body: `Send 100 CRDD from your Safe ${S} to <recipient address>. Preview the transaction first, then execute.`,
          caption: "ERC-20 transfer signed by the session key via the module.",
        },
        {
          title: "Swap on Uniswap",
          body: `Swap 1,000 CRDD for ETH on Uniswap (Sepolia), maximum 0.5% slippage. Show me the quote first; execute only if the price impact is sane.`,
          caption: "The same router the get CRDD page uses — but driven by your agent.",
        },
      ],
    },
    {
      label: "Safety & discipline",
      note: "Standing rules make agents predictable. Paste once, per agent.",
      prompts: [
        {
          title: "House rules",
          body: `House rules: never sign a transaction without showing me a preview first. Refuse anything that would exceed ${dailyCap} ETH per day of spending. If your module reports paused or revoked, stand down and notify me immediately. Acknowledge by repeating these rules in your own words.`,
          caption: unlimited
            ? "Unrestricted mode means the module won't stop overspend — rules in the agent's head are the second guard."
            : "Matches the on-chain daily cap — belt and suspenders.",
        },
        {
          title: "Dry run",
          body: `Dry run: walk me through exactly what you would sign to send 0.05 ETH to my guardian wallet — show the calldata and the module path — but do NOT sign anything. This is a drill.`,
          caption: "Exercises the full signing path with zero risk.",
        },
        {
          title: "Incident report",
          body: "Give me a status report: your balances, session expiry, caps used today, and the last three transactions you signed. Flag anything you can't account for.",
          caption: "Good after any pause/resume or before topping up funds.",
        },
      ],
    },
  ];

  function copy(i: number, text: string) {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(i);
      setTimeout(() => setCopied(null), 2000);
    });
  }

  let idx = -1;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/" className="text-sm font-semibold text-blue hover:underline dark:text-blue20">
        ← Dashboard
      </Link>
      <p className="mono-label mt-6 text-signal">Agent owner&apos;s manual</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        Suggested prompts
      </h1>
      <p className="mt-2 max-w-xl text-ink/70 dark:text-blue20">
        Copy-paste these to your AI agent once its key is onboarded. Each prompt maps to a
        real module capability — nothing here is aspirational.
      </p>

      {state === "ready" && profile && (
        <Card className="mt-6">
          <SectionLabel>Live profile · read from the chain</SectionLabel>
          <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-ink/60 dark:text-blue20/80">Agent</p>
              <p className="font-semibold text-ink dark:text-white">{profile.name}</p>
            </div>
            <div>
              <p className="text-xs text-ink/60 dark:text-blue20/80">Mode</p>
              <p className="font-semibold text-ink dark:text-white">
                {profile.unrestricted ? "Everything (unrestricted)" : "Capped / allow-list"}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink/60 dark:text-blue20/80">Session</p>
              <p className="font-semibold text-ink dark:text-white">
                {profile.expiresAt >= 2n ** 64n - 1000n ? "No expiry" : `Expires ${new Date(Number(profile.expiresAt) * 1000).toLocaleDateString()}`}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink/60 dark:text-blue20/80">Daily cap</p>
              <p className="font-mono font-semibold text-ink dark:text-white">{fmtWei(profile.dailyCapWei)} ETH</p>
            </div>
            <div>
              <p className="text-xs text-ink/60 dark:text-blue20/80">Holding</p>
              <p className="font-mono font-semibold text-ink dark:text-white">
                {profile.crdd.toLocaleString()} CRDD · {profile.eth.toLocaleString(undefined, { maximumFractionDigits: 4 })} ETH
              </p>
            </div>
            <div>
              <p className="text-xs text-ink/60 dark:text-blue20/80">Safe</p>
              <p className="font-mono font-semibold text-ink dark:text-white">{shortAddr(profile.safe)}</p>
            </div>
          </div>
        </Card>
      )}

      {state === "generic" && (
        <p className="mt-4 rounded-xl bg-blue10 px-4 py-3 text-xs font-semibold text-blue dark:bg-navypanel dark:text-blue20">
          No onboarded agent found in this browser — prompts below use placeholders. Onboard an
          agent first and this page fills itself with real addresses and powers.
        </p>
      )}

      <div className="mt-8 space-y-8">
        {sections.map((sec) => (
          <div key={sec.label}>
            <p className="text-sm font-bold text-ink dark:text-white">{sec.label}</p>
            <p className="mt-1 text-xs text-ink/60 dark:text-blue20/80">{sec.note}</p>
            <div className="mt-3 space-y-3">
              {sec.prompts.map((p) => {
                idx += 1;
                const i = idx;
                const locked = sec.locked;
                return (
                  <div
                    key={p.title}
                    className={`rounded-card border p-4 ${
                      locked
                        ? "border-blue20 opacity-55 dark:border-navypanel-hover"
                        : "border-blue20 dark:border-navypanel-hover"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-ink dark:text-white">{p.title}</p>
                      <Pill
                        variant="outline"
                        className="!px-3 !py-1 text-xs"
                        disabled={locked}
                        onClick={() => copy(i, p.body)}
                      >
                        {copied === i ? "Copied ✓" : "Copy prompt"}
                      </Pill>
                    </div>
                    <p className="mt-2 rounded-lg bg-blue10 p-3 font-mono text-xs leading-relaxed text-ink/85 dark:bg-navy dark:text-blue20/90">
                      {p.body}
                    </p>
                    <p className="mt-2 text-xs text-ink/55 dark:text-blue20/70">
                      {locked ? "Requires per-category on-chain bundles — shipping next." : p.caption}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <Card className="mt-8">
        <p className="text-sm font-bold text-ink dark:text-white">What agents can&apos;t do yet</p>
        <p className="mt-2 text-sm text-ink/70 dark:text-blue20">
          Sweeping funds to your guardian (needs the agent&apos;s co-signature — ships with
          per-category bundles), scoped permissions below Everything mode, and self-revocation
          (that power belongs to the DAO treasury). If a prompt ever needs one of those, the
          honest answer today is: not yet on-chain.
        </p>
      </Card>
    </div>
  );
}

export default function PromptsPage() {
  return (
    <Suspense fallback={null}>
      <PromptsInner />
    </Suspense>
  );
}
