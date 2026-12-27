import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["**/*.test.{ts,tsx}"],
    coverage: {
      // Files no test imports count too
      include: ["{app,components,hooks,lib}/**/*.{ts,tsx}", "{server,proxy,instrumentation}.ts"],
      reporter: ["text", "json", "json-summary", "html"],
      exclude: ["node_modules/", "*.config.*", "out/", ".next/"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});
