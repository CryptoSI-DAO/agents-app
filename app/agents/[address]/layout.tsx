import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Agent Wallet",
  robots: { index: false, follow: false },
};

export default function AgentLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}
