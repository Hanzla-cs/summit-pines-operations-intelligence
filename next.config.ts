import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{
      source: "/datasets/SYNTHETIC-DEMO-2024.csv",
      headers: [{
        key: "Content-Disposition",
        value: 'attachment; filename="SYNTHETIC-DEMO-2024.csv"',
      }],
    }];
  },
};
export default config;
