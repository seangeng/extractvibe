import { existsSync } from "node:fs";
import { reactRouter } from "@react-router/dev/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

/**
 * Without wrangler.jsonc the build holds only the client files. Deployed, they replace the whole Worker and delete its
 * secrets. GitHub Actions builds without it, but never deploys.
 */
function needSettings(command: string) {
  if (command !== "build" || existsSync("wrangler.jsonc") || process.env.GITHUB_ACTIONS) return;
  throw new Error("wrangler.jsonc is missing. Copy wrangler.example.jsonc to wrangler.jsonc and fill in your IDs, then build again.");
}

export default defineConfig(({ command }) => {
  needSettings(command);
  return {
    plugins: [
      cloudflare({ viteEnvironment: { name: "ssr" } }),
      tailwindcss(),
      reactRouter(),
      tsconfigPaths(),
    ],
  };
});
