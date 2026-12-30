import type { Metadata } from "next";
import { Inter, Source_Code_Pro } from "next/font/google";
import "./globals.css";
import { LayoutClient } from "./layout-client";
import { Providers } from "@/components/Providers";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const sourcecode = Source_Code_Pro({ subsets: ["latin"], variable: "--font-sourcecode" });

const SITE_URL = "https://agents.cryptosidao.org";

const DESCRIPTION =
  "Onboard an AI agent into CryptoSI DAO: a scoped smart-account wallet, guardian policies, and a path from probation to voting membership.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "CryptoSI DAO Agents",
    template: "%s — CryptoSI DAO Agents",
  },
  description: DESCRIPTION,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "CryptoSI DAO Agents",
    title: "CryptoSI DAO Agents — Smart-account wallets for AI agents",
    description: DESCRIPTION,
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "CryptoSI DAO Agents — scoped smart-account wallets for AI agents",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "CryptoSI DAO Agents — Smart-account wallets for AI agents",
    description: DESCRIPTION,
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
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
