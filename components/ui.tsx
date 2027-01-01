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
    "inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45";
  const styles = {
    primary: "bg-blue text-white hover:bg-blue-hover shadow-[0_1px_2px_rgba(0,73,132,0.25)]",
    outline:
      "border border-blue20 text-blue hover:bg-blue10 hover:border-signal/40 dark:text-white dark:border-navypanel-hover dark:hover:bg-navypanel dark:hover:border-signal/30",
    danger: "border border-danger-light text-danger-light hover:bg-danger-light/5 dark:border-danger-dark dark:text-danger-dark dark:hover:bg-danger-dark/10",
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
  style,
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={style}
      className={`card-elevated rounded-card border border-blue20 bg-white p-5 md:p-6 dark:bg-navypanel ${
        interactive
          ? "transition-colors duration-150 hover:bg-blue10 dark:hover:bg-navypanel-hover"
          : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function StatusChip({ status }: { status: AgentStatus }) {
  const styles: Record<AgentStatus, string> = {
    Active: "bg-blue10 text-success-light dark:bg-navypanel-hover dark:text-success-dark-text",
    Paused: "bg-blue20 text-ink dark:bg-navypanel-hover dark:text-white",
    Revoked: "bg-blue10 text-danger-light dark:bg-navypanel-hover dark:text-danger-dark",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${styles[status]}`}
    >
      {status === "Active" && (
        <span className="live-dot size-1.5 rounded-full bg-success-light dark:bg-success-dark-text" />
      )}
      {status}
    </span>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="mono-label text-ink/55 dark:text-blue20/75">{children}</p>;
}
