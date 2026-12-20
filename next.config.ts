import type { NextConfig } from "next";

// Immutable skill pin — keep in sync with app/new/skills/page.tsx (SKILLS_SHA).
const SKILLS_SHA = "5d3e83b9a45a2fce69d2f8e3e668bdfad0bd1e41";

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
