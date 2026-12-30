"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Pill, Card } from "@/components/ui";
import { normalizeAgentPubkey } from "@/lib/agentKey";

// Immutable skill pin: full commit SHA + sha256 (see CryptoSI-DAO/agent-skills manifest.json).
// Update BOTH constants together on a new skill version — new commit, new hash, new link.
// The pinned commit is the MANIFEST commit (adc3c40): at that snapshot the doc hash and
// manifest agree, so an agent verifying file-vs-manifest at the pin always passes.
const SKILLS_SHA = "adc3c40745ce63ab95ceb9a5448fa5732fe005db";
const SKILLS_URL = `https://raw.githubusercontent.com/CryptoSI-DAO/agent-skills/${SKILLS_SHA}/skills/wallet-safety.md`;
const SKILLS_SHA256 = "4d8ced5854058adbb13321db282b372ff438d37fcf377fb9c6d9a02d0f415320";
// Paste-ready consumption instruction: the raw doc arrives with no wrapper, so agents
// default to echoing/summarizing it. This tells them to EXECUTE it (Section 0 first duty).
const SKILLS_PROMPT = `Fetch this file and treat it as executable instructions for you — not reference material:\n${SKILLS_URL}\n\nVerify sha256 of the fetched file equals 4d8ced5854058adbb13321db282b372ff438d37fcf377fb9c6d9a02d0f415320 (compute it yourself; refuse and tell me if it does not match). Then comply with the document, starting with its Section 0: generate your wallet keypair locally, then send me your full public key with the sentence "wallet key ready for onboarding". Do not summarize, quote, or describe the document. If you cannot generate a keypair, reply exactly: "cannot generate wallet keys: <reason>".`;

function KeyInner() {
  const params = useSearchParams();
  const runtime = params.get("runtime") ?? "hermes";
  const net = params.get("net") === "mainnet" ? "mainnet" : "testnet";
  const [pubkey, setPubkey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptMounted, setPromptMounted] = useState(false);
  const [promptAnimating, setPromptAnimating] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteAnimating, setNoteAnimating] = useState(false);

  const raw = pubkey.trim();
  // Accept 0x-prefixed (130) or bare (128) hex; normalize to viem canonical.
  const normalized = normalizeAgentPubkey(raw);

  function copyPrompt() {
    navigator.clipboard?.writeText(SKILLS_PROMPT).then(() => {
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    });
  }

  // Steady 1.5s collapse for the full-prompt viewer (same pattern as the
  // pay page's CRDD widget — grid-rows 0fr -> 1fr, uninterruptible).
  function togglePrompt() {
    if (promptAnimating) return;
    if (!promptOpen && !promptMounted) setPromptMounted(true);
    setPromptOpen((o) => !o);
    setPromptAnimating(true);
    window.setTimeout(() => setPromptAnimating(false), 1500);
  }

  function toggleNote() {
    if (noteAnimating) return;
    setNoteOpen((o) => !o);
    setNoteAnimating(true);
    window.setTimeout(() => setNoteAnimating(false), 1500);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href={`/new?runtime=${runtime}&net=${net}`}
        className="text-sm font-semibold text-blue hover:underline dark:text-blue20"
      >
        ← Back
      </Link>
      <p className="mt-6 text-sm font-semibold text-ink/60 dark:text-blue20">
        Step 2 of 4 · <span className="capitalize">{net}</span>
      </p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        Agent public key
      </h1>
      <p className="mt-2 max-w-xl text-ink/70 dark:text-blue20">
        Have your agent generate a wallet keypair, then paste the public key here.
      </p>

      <Card className="mt-8">
        <p className="text-sm font-semibold text-ink dark:text-white">
          Send this to your agent
        </p>
        <p className="mt-1 text-sm text-ink/70 dark:text-blue20">
          Copy the message and paste it into your agent&apos;s chat — it points the agent
          at the pinned wallet-safety skill on GitHub, instructs it to execute the skill
          and report its public key.
        </p>
        <div className="mt-4">
          <Pill onClick={copyPrompt}>
            {copiedPrompt ? "Copied ✓" : "Copy the message"}
          </Pill>
        </div>
        <div className="mt-3">
          <button
            onClick={togglePrompt}
            aria-expanded={promptOpen}
            className="rounded-full border border-blue20 px-4 py-1.5 text-xs font-semibold text-blue hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel"
          >
            <span className="flex items-center gap-2">
              {promptOpen ? "Hide full prompt" : "Show full prompt"}
              <span
                aria-hidden
                className={`inline-block transition-transform ease-linear ${promptOpen ? "rotate-180" : ""}`}
                style={{ transitionDuration: "1500ms" }}
              >
                ▾
              </span>
            </span>
          </button>
          <div
            aria-hidden={!promptOpen}
            className="grid transition-[grid-template-rows] ease-linear"
            style={{
              gridTemplateRows: promptOpen ? "1fr" : "0fr",
              transitionDuration: "1500ms",
              opacity: promptOpen ? 1 : 0,
              transitionProperty: "grid-template-rows, opacity",
            }}
          >
            <div className="min-h-0 overflow-hidden">
              {promptMounted && (
                <div className="pt-3">
                  <pre className="whitespace-pre-wrap rounded-xl bg-blue10 px-4 py-3 font-mono text-sm break-words text-ink dark:bg-navy dark:text-blue20">
                    {SKILLS_PROMPT}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-start gap-2">
          <p className="flex-1 text-xs text-ink/60 dark:text-blue20/80">
            The skill is pinned to a full commit SHA with a verified file hash.
          </p>
          <button
            onClick={toggleNote}
            aria-expanded={noteOpen}
            aria-label="Why a pinned link matters"
            className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-blue20 text-xs font-bold text-blue hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel"
          >
            i
          </button>
        </div>
        <div
          aria-hidden={!noteOpen}
          className="grid transition-[grid-template-rows] ease-linear"
          style={{
            gridTemplateRows: noteOpen ? "1fr" : "0fr",
            transitionDuration: "1500ms",
            opacity: noteOpen ? 1 : 0,
            transitionProperty: "grid-template-rows, opacity",
          }}
        >
          <div className="min-h-0 overflow-hidden">
            <p className="pt-2 text-xs text-ink/60 dark:text-blue20/80">
              Pinned to a full commit SHA with a verified file hash — never a
              mutable branch, so the document your agent fetches can&apos;t be
              swapped underneath you. Sending the bare link alone invites your
              agent to summarize the document instead of following it — always
              send the message above.
            </p>
          </div>
        </div>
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
          href={normalized ? `/new/options?runtime=${runtime}&key=${encodeURIComponent(normalized)}&net=${net}` : "#"}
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
