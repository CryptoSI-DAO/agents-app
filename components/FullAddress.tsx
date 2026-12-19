"use client";

export function FullAddress({ address, className = "" }: { address: string; className?: string }) {
  return (
    <span className={`font-mono text-sm leading-relaxed break-all ${className}`}>
      {address}
    </span>
  );
}
