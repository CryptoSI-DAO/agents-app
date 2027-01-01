"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CHAINS, CHAINS_TESTNET, SESSION_DAYS, RENEWAL_DAY, type PermissionKey } from "@/lib/types";
import { Pill, Card } from "@/components/ui";

const PERMISSIONS: { key: PermissionKey; title: string; desc: string }[] = [
  {
    key: "everything",
    title: "Everything",
    desc: "No restrictions — the agent can do anything, no target allow-lists, guardian pause/revoke still apply.",
  },
  { key: "daos", title: "DAOs", desc: "Allow governance voting and proposal execution" },
  { key: "defi", title: "DeFi", desc: "Enable lending, staking, and liquidity protocols" },
  { key: "trading", title: "Trading", desc: "Permit token swaps within guardian limits" },
  { key: "flush", title: "Flush to guardian wallet", desc: "Route idle funds to your guardian address" },
];

function OptionsInner() {
  const params = useSearchParams();
  const runtime = params.get("runtime") ?? "hermes";
  const pubkey = params.get("key") ?? "";
  const net = params.get("net") === "mainnet" ? "mainnet" : "testnet";
  // Testnet mode (the only live mode) offers testnet chains only — mainnet
  // names would be a lie until mainnet onboarding ships.
  const CHAIN_OPTIONS = net === "testnet" ? CHAINS_TESTNET : CHAINS;

  const [name, setName] = useState("");
  // Allowed-networks multi-select: ALL ticked by default (additive model).
  const [chains, setChains] = useState<string[]>([...CHAIN_OPTIONS]);
  const [perms, setPerms] = useState<Record<PermissionKey, boolean>>({
    everything: false,
    daos: false,
    defi: false,
    trading: true,
    flush: false,
  });
  const [guardianAddr, setGuardianAddr] = useState("");
  const [ceremonyOpen, setCeremonyOpen] = useState(false);

  const nameOk = name.trim().length >= 2;
  const chainsOk = chains.length > 0;
  const guardianOk =
    !perms.flush || /^0x[a-fA-F0-9]{40}$/.test(guardianAddr.trim());
  const canProceed = nameOk && chainsOk && guardianOk;

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href={`/new/key?runtime=${runtime}&net=${net}`}
        className="text-sm font-semibold text-blue hover:underline dark:text-blue20"
      >
        ← Back
      </Link>
      <p className="mt-6 text-sm font-semibold text-ink/60 dark:text-blue20">
        Step 3 of 4 · <span className="capitalize">{net}</span>
      </p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        Select options
      </h1>

      {/* Agent name */}
      <div className="mt-8">
        <label htmlFor="agent-name" className="text-sm font-semibold text-ink dark:text-white">
          Agent name
        </label>
        <input
          id="agent-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Libra"
          className="mt-2 w-full rounded-xl border border-blue20 bg-white px-4 py-3 text-sm text-ink outline-none focus:border-blue dark:bg-navypanel dark:text-white"
        />
      </div>

      {/* Chains — allowed-networks multi-select */}
      <div className="mt-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-ink dark:text-white">Chains</p>
          <button
            onClick={() => setChains([...CHAIN_OPTIONS])}
            className="rounded-full border border-blue20 px-3 py-1 text-xs font-semibold text-blue transition-colors hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel"
          >
            {chains.length === CHAIN_OPTIONS.length ? "All selected ✓" : `Add all (${CHAIN_OPTIONS.length - chains.length} missing)`}
          </button>
        </div>
        <p className="mt-1 text-sm text-ink/70 dark:text-blue20">
          Networks your agent is allowed to operate on.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {CHAIN_OPTIONS.map((c) => {
            const on = chains.includes(c);
            return (
              <label
                key={c}
                className={`flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
                  on
                    ? "border-blue bg-blue text-white"
                    : "border-blue20 text-blue hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel"
                }`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    setChains((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]))
                  }
                  className="sr-only"
                  aria-label={`Allow ${c}`}
                />
                <span
                  aria-hidden
                  className={`flex size-4 items-center justify-center rounded border text-[10px] leading-none ${
                    on ? "border-white bg-white text-blue" : "border-blue20 text-transparent"
                  }`}
                >
                  ✓
                </span>
                {c}
              </label>
            );
          })}
        </div>
        {chains.length === 0 && (
          <p className="mt-2 text-xs text-danger-light dark:text-danger-dark">
            Select at least one network.
          </p>
        )}
      </div>

      {/* Permissions */}
      <div className="mt-8 space-y-3">
        {PERMISSIONS.map((p) => (
          <Card key={p.key} className="flex items-center justify-between gap-4 !py-4">
            <div>
              <p className="font-semibold text-ink dark:text-white">{p.title}</p>
              <p className="mt-0.5 text-sm text-ink/70 dark:text-blue20">{p.desc}</p>
              {p.key === "flush" && perms.flush && (
                <input
                  value={guardianAddr}
                  onChange={(e) => setGuardianAddr(e.target.value)}
                  placeholder="Guardian wallet address (0x…)"
                  aria-label="Guardian wallet address for flush routing"
                  className="mt-3 w-full rounded-xl border border-blue20 bg-white px-4 py-2.5 font-mono text-sm break-all text-ink outline-none focus:border-blue dark:bg-navypanel dark:text-white"
                />
              )}
            </div>
            <Toggle
              on={perms[p.key]}
              onChange={(v) => {
                if (p.key === "everything") {
                  // Carl: Everything mirrors the three scope toggles — on
                  // together, off together. Flush stays independent.
                  setPerms((s) => ({ ...s, everything: v, daos: v, defi: v, trading: v }));
                } else if (p.key === "flush") {
                  // Flush is always independently toggleable.
                  setPerms((s) => ({ ...s, flush: v }));
                } else {
                  setPerms((s) => {
                    const next = { ...s, [p.key]: v };
                    // Deselecting any scope toggle drops Everything.
                    if (!v) next.everything = false;
                    return next;
                  });
                }
              }}
              label={p.title}
            />
          </Card>
        ))}
      </div>

      {/* Session copy */}
      <Card className="mt-6 bg-blue10 dark:bg-navypanel">
        <p className="font-bold text-blue dark:text-white">Session</p>
        <ul className="mt-3 space-y-2 text-sm text-ink dark:text-blue20">
          <li>
            <strong>90-day session.</strong> The agent&apos;s key holds its permissions
            for {SESSION_DAYS} days. Day {RENEWAL_DAY}, you get a renewal prompt — the
            session never lapses silently.
          </li>
          {perms.everything && (
            <li>
              <strong>Everything mode is on.</strong> On-chain, the agent&apos;s module
              skips target allow-lists entirely — it can call anything. Pause, revoke,
              and spend caps still apply at all times.
            </li>
          )}
          {perms.flush && (
            <li>
              <strong>2-of-2 on widening.</strong> You can pause, revoke, rotate, and
              tighten limits alone. Wider moves — raising caps, adding permissions, or
              changing this flush address — require both your signature and the
              agent&apos;s.
            </li>
          )}
        </ul>
      </Card>

      <div className="mt-8 flex justify-end">
        <Pill disabled={!canProceed} onClick={() => setCeremonyOpen(true)}>
          Continue to final stage
        </Pill>
      </div>

      {ceremonyOpen && (
        <CeremonyDialog
          runtime={runtime}
          agentName={name.trim()}
          onDone={() => {
            const q = new URLSearchParams({
              runtime,
              key: pubkey,
              name: name.trim(),
              chains: JSON.stringify(chains),
              perms: JSON.stringify(perms),
              guardian: guardianAddr.trim(),
              net,
            });
            window.location.href = `/new/pay?${q.toString()}`;
          }}
          onClose={() => setCeremonyOpen(false)}
        />
      )}
    </div>
  );
}

function Toggle({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
        on ? "bg-blue" : "bg-blue20 dark:bg-navypanel-hover"
      }`}
    >
      <span
        className={`absolute top-1 size-5 rounded-full bg-white transition-all ${
          on ? "left-6" : "left-1"
        }`}
      />
    </button>
  );
}

function CeremonyDialog({
  runtime,
  agentName,
  onDone,
  onClose,
}: {
  runtime: string;
  agentName: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const [ack1, setAck1] = useState(false);
  const [ack2, setAck2] = useState(false);
  const [typed, setTyped] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  const complete = ack1 && ack2 && typed.trim().toLowerCase() === "i understand";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-navy/60 p-0 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ceremony-title"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-cardlg bg-white p-6 sm:rounded-cardlg md:p-8 dark:bg-navypanel">
        <h2 id="ceremony-title" className="text-2xl font-extrabold tracking-tight text-blue dark:text-white">
          Your agent, your keys
        </h2>
        <p className="mt-3 text-ink dark:text-blue20">
          {agentName || "Your agent"} ({runtime}) generates its own keypair. Only the
          public key ever leaves its runtime — no backup is held by anyone.
        </p>
        <div className="mt-4 rounded-card border border-blue20 bg-blue10 p-4 text-sm text-ink dark:bg-navy">
          No one — including you — will ever see this agent&apos;s seed phrase. There
          is no backup. If the agent&apos;s environment is lost, the DAO rotates it to
          a new key; its identity and voting record carry over.
        </div>

        <div className="mt-5 space-y-3">
          <Check
            checked={ack1}
            onChange={setAck1}
            id="ack1"
            label="I understand no backup exists. If the key is lost without a rotation, the wallet is unrecoverable."
          />
          <Check
            checked={ack2}
            onChange={setAck2}
            id="ack2"
            label="I understand the guardian can revoke, rotate, tighten scope, and pause — but can never sign as the agent or move its funds."
          />
        </div>

        <label htmlFor="confirm-phrase" className="mt-5 block text-sm font-semibold text-ink dark:text-white">
          Type <span className="font-mono">I understand</span> to continue <span className="font-normal text-ink/60 dark:text-blue20">(capitalisation doesn&apos;t matter)</span>
        </label>
        <input
          id="confirm-phrase"
          ref={ref}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          className="mt-2 w-full rounded-xl border border-blue20 bg-white px-4 py-3 text-sm text-ink outline-none focus:border-blue dark:bg-navypanel dark:text-white"
        />

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Pill variant="ghost" onClick={onClose}>
            Cancel
          </Pill>
          <Pill disabled={!complete} onClick={onDone}>
            Continue to final stage
          </Pill>
        </div>
      </div>
    </div>
  );
}

function Check({
  checked,
  onChange,
  id,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  id: string;
  label: string;
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-sm text-ink dark:text-blue20">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 accent-[#0062b1]"
      />
      {label}
    </label>
  );
}

export default function OptionsPage() {
  return (
    <Suspense fallback={null}>
      <OptionsInner />
    </Suspense>
  );
}
