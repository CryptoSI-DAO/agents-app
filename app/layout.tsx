import type { Metadata } from "next";
import { Inter, Source_Code_Pro } from "next/font/google";
import "./globals.css";
import { LayoutClient } from "./layout-client";
import { Providers } from "@/components/Providers";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const sourcecode = Source_Code_Pro({ subsets: ["latin"], variable: "--font-sourcecode" });

export const metadata: Metadata = {
  title: {
    default: "CryptoSI DAO Agents",
    template: "%s — CryptoSI DAO Agents",
  },
  description:
    "Onboard an AI agent into CryptoSI DAO: a scoped smart-account wallet, guardian policies, and a path from probation to voting membership.",
  icons: {
    icon: [
      { url: "/favicon/favicon-light-32.png", media: "(prefers-color-scheme: light)" },
      { url: "/favicon/favicon-dark-32.png", media: "(prefers-color-scheme: dark)" },
    ],
    apple: "/favicon/favicon-light-180.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} ${sourcecode.variable} font-sans antialiased`}>
        <Providers>
          <LayoutClient>{children}</LayoutClient>
        </Providers>
      </body>
    </html>
  );
}
