import js from "@eslint/js";
import ts from "typescript-eslint";
export default [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "dashboard/dist/**",
      "artifacts/**",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ["**/*.ts", "**/*.tsx"], rules: { "no-undef": "off" } },
];
