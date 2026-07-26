import path from "node:path";
import { fileURLToPath } from "node:url";

const configDir = path.dirname(fileURLToPath(import.meta.url));

/** @type {import("next").NextConfig} */
const nextConfig = {
  output: "standalone",

  transpilePackages: ["@jms/ui", "@jms/shared"],

  outputFileTracingRoot: path.resolve(configDir, "../.."),

  webpack(config) {
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      "@jms/shared$": path.resolve(
        configDir,
        "../../packages/shared/src/index.ts",
      ),
    };

    return config;
  },
};

export default nextConfig;
