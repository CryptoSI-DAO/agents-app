import type { NextConfig } from "next";

// Immutable skill pin — keep in sync with app/new/skills/page.tsx (SKILLS_SHA).
const SKILLS_SHA = "c1df88adde31b524aba6641d0fc3986a4ccd25db";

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
