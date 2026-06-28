import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([
    ".next/**",
    ".next-build/**",
    ".next-webpack/**",
    ".next-auth/**",
    ".next-auth-final/**",
    ".next-dashboard-final/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);
