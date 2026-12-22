import { builtinModules } from "node:module";

import js from "@eslint/js";
import prettier from "eslint-config-prettier/flat";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const nodeBuiltinMessage = "Game packages must stay pure: node builtins are not allowed.";
const randomMessage = "Use the seeded generator from @bgp/game-core.";
const clockMessage = "Game packages must not read the system clock.";

export default defineConfig(
  globalIgnores(["**/dist/**", "**/.turbo/**", "**/.studio/**", "**/test-results/**"]),
  js.configs.recommended,
  tseslint.configs.strict,
  {
    // Tests index fixtures of known shape; an assertion failure there is just a failing test.
    files: ["packages/*/{test,sim}/**/*.ts", "apps/*/test/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/no-dynamic-delete": "off",
    },
  },
  {
    files: ["packages/game-*/src/**/*.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: randomMessage },
        { object: "globalThis", property: "Date", message: clockMessage },
      ],
      "no-restricted-globals": ["error", { name: "Date", message: clockMessage }],
      "no-restricted-imports": [
        "error",
        {
          paths: builtinModules.map((name) => ({ name, message: nodeBuiltinMessage })),
          patterns: [
            {
              group: ["node:*", ...builtinModules.map((name) => `${name}/*`)],
              message: nodeBuiltinMessage,
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "ImportExpression", message: "Game packages must use static imports." },
      ],
    },
  },
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ...reactHooks.configs.flat.recommended,
  },
  {
    // The product UI draws views; it never plays the game or ships the studio.
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ignores: ["apps/web/src/studio/**", "apps/web/src/main.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@bgp/game-hex",
              message: "Import @bgp/game-hex/board: the package root carries the rules engine.",
            },
            {
              name: "@bgp/game-core",
              importNames: ["createRng", "nextInt", "shuffle"],
              message: "Randomness belongs to the server-side engine, never to the interface.",
            },
          ],
          patterns: [
            {
              group: ["**/studio", "**/studio/**"],
              message: "The studio is development-only; only main.tsx may load it, behind DEV.",
            },
          ],
        },
      ],
    },
  },
  prettier,
);
