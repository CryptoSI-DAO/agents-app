import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Connect Wallet",
  robots: { index: false, follow: false },
};

export default function WalletConnectLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}
