import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    // Banco inexistente: se algum teste escapar do mock, falha em vez de chegar no Neon.
    env: {
      TZ: "America/Belem",
      AUTH_SECRET: "test-secret",
      DATABASE_URL: "postgresql://test:test@localhost:1/cycla_test",
      DIRECT_URL: "postgresql://test:test@localhost:1/cycla_test",
    },
    setupFiles: ["./src/test/setup.ts"],
    mockReset: true,
  },
});
