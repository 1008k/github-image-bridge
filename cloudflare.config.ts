import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "github-image-bridge",
    compatibilityDate: "2026-10-01",
    entrypoint: "src/oauth.mjs",
    workersDev: true,
    env: {
      OAUTH_KV: bindings.kv({}),
      IMAGES: bindings.images({}),
      AUTH_RATE_LIMIT: bindings.rateLimit({
        namespace: "1001",
        simple: { limit: 10, period: 60 },
      }),
      MCP_BASE_URL: bindings.secret(),
      GITHUB_ALLOWED_OWNERS: bindings.secret(),
      GITHUB_TOKEN: bindings.secret(),
      MCP_ACCESS_SECRET: bindings.secret(),
    },
  },
});
