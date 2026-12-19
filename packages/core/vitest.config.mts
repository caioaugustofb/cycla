import { defineConfig } from "vitest/config";

// Fuso fixo das usuárias (UTC-3, sem horário de verão), onde os erros de data aparecem.
export default defineConfig({
  test: {
    env: { TZ: "America/Belem" },
  },
});
