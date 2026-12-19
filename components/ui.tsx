import type { AgentStatus } from "@/lib/types";

export function Pill({
  children,
  variant = "primary",
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline" | "danger" | "ghost";
}) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45";
  const styles = {
    primary: "bg-blue text-white hover:bg-blue-hover",
    outline:
      "border border-blue20 text-blue hover:bg-blue10 dark:text-white dark:hover:bg-navypanel",
    danger: "border border-danger-light text-danger-light hover:bg-blue10 dark:border-danger-dark dark:text-danger-dark dark:hover:bg-navypanel",
    ghost: "text-blue hover:bg-blue10 dark:text-white dark:hover:bg-navypanel",
  } as const;
  return (
    <button className={`${base} ${styles[variant]} ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function Card({
  children,
  className = "",
  interactive = false,
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div
      className={`rounded-card border border-blue20 bg-white p-5 md:p-6 dark:bg-navypanel ${
        interactive ? "transition-colors hover:bg-blue10 dark:hover:bg-navypanel-hover" : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function StatusChip({ status }: { status: AgentStatus }) {
  const styles: Record<AgentStatus, string> = {
    Active: "bg-blue10 text-success-light dark:bg-navypanel-hover dark:text-success-dark-text",
    Probation: "bg-blue10 text-blue dark:bg-navypanel-hover dark:text-blue20",
    Paused: "bg-blue20 text-ink dark:bg-navypanel-hover dark:text-white",
    Revoked: "bg-blue10 text-danger-light dark:bg-navypanel-hover dark:text-danger-dark",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-sm font-semibold text-ink/60 dark:text-blue20/80">{children}</p>
  );
}
