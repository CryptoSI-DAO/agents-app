import type { NextConfig } from "next";

// Immutable skill pin — keep in sync with app/new/skills/page.tsx (SKILLS_SHA).
// adc3c40 = the MANIFEST commit for wallet-safety v3 (doc sha256 4d8ced58… agrees with manifest at this snapshot).
const SKILLS_SHA = "adc3c40745ce63ab95ceb9a5448fa5732fe005db";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Legacy/demo route: send anyone (and any agent) to the SHA-pinned skill.
      {
        source: "/skills/:slug",
        destination: `https://raw.githubusercontent.com/CryptoSI-DAO/agent-skills/${SKILLS_SHA}/skills/:slug.md`,
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
