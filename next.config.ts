import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Wizard Step 2 was /new/skills (deprecated skills section removed) — keep
      // in-flight agent runs alive; query string (?runtime=…) passes through.
      { source: "/new/skills", destination: "/new/key", permanent: true },
    ];
  },
};

export default nextConfig;
