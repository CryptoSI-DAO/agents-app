"use client";

// Collapsible wrapper for <CrddSwapWidget /> — starts minimised; opens/closes
// with a smooth, steady 1.5s height animation. Independent instance: mount
// anywhere (pay page, dashboard, etc.) without touching /get-crdd.
import { useEffect, useRef, useState } from "react";
import { CrddSwapWidget } from "@/components/CrddSwapWidget";

const ANIMATION_MS = 1500;

export function CrddSwapCollapsible({ buttonLabel = "Get CRDD" }: { buttonLabel?: string }) {
  const [open, setOpen] = useState(false);
  // Rendered = widget mounted in the DOM. Mounted only from first open onward,
  // so quotes/balances don't fire until the user asks for the widget.
  const [mounted, setMounted] = useState(false);
  const [animating, setAnimating] = useState(false);
  const innerRef = useRef<HTMLDivElement>(null);

  // Grid-rows animation: 0fr -> 1fr is the cleanest pure-CSS height auto
  // animation, and it stays steady (linear) for the full 1.5s.
  function toggle() {
    if (animating) return; // steady, uninterruptible transitions
    if (!open && !mounted) setMounted(true);
    setOpen((o) => !o);
    setAnimating(true);
    window.setTimeout(() => setAnimating(false), ANIMATION_MS);
  }

  // Keep the closing panel interactable-free while it collapses.
  useEffect(() => {
    if (innerRef.current) {
      innerRef.current.style.overflow = "hidden";
    }
  }, []);

  return (
    <div>
      <button
        onClick={toggle}
        aria-expanded={open}
        className={`w-full rounded-full border px-5 py-2.5 text-sm font-semibold transition-colors ${
          open
            ? "border-blue20 text-blue hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel"
            : "border-blue bg-blue text-white hover:bg-blue-hover"
        }`}
      >
        <span className="flex items-center justify-center gap-2">
          {buttonLabel}
          <span
            aria-hidden
            className={`inline-block transition-transform ease-linear ${open ? "rotate-180" : ""}`}
            style={{ transitionDuration: `${ANIMATION_MS}ms` }}
          >
            ▾
          </span>
        </span>
      </button>

      <div
        aria-hidden={!open}
        className="grid transition-[grid-template-rows] ease-linear"
        style={{
          gridTemplateRows: open ? "1fr" : "0fr",
          transitionDuration: `${ANIMATION_MS}ms`,
          // opacity fades alongside but never delays the height motion
          opacity: open ? 1 : 0,
          transitionProperty: "grid-template-rows, opacity",
        }}
      >
        <div ref={innerRef} className="min-h-0 overflow-hidden">
          {mounted && (
            <div className="pt-4">
              <CrddSwapWidget compact />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
