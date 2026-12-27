import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "dist/**",
    "next-env.d.ts",
  ]),
  // Allow `any` in test files for mocking flexibility
  {
    files: ["**/*.test.ts", "**/*.test.tsx"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      // Mocks of next/image render a plain <img>
      "@next/next/no-img-element": "off",
    },
  },
  // Ignore coverage and Playwright output
  globalIgnores(["coverage/**", "test-results/**", "playwright-report/**"]),
]);

export default eslintConfig;
