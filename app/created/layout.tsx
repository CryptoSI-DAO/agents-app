import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Wallet Created",
  robots: { index: false, follow: false },
};

export default function CreatedLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}
