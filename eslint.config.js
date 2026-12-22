import { builtinModules } from "node:module";

import js from "@eslint/js";
import prettier from "eslint-config-prettier/flat";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const nodeBuiltinMessage = "Game packages must stay pure: node builtins are not allowed.";
const randomMessage = "Use the seeded generator from @bgp/game-core.";
const clockMessage = "Game packages must not read the system clock.";

export default defineConfig(
  globalIgnores(["**/dist/**", "**/.turbo/**"]),
  js.configs.recommended,
  tseslint.configs.strict,
  {
    // Tests index fixtures of known shape; an assertion failure there is just a failing test.
    files: ["packages/*/{test,sim}/**/*.ts", "apps/*/test/**/*.ts"],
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
  prettier,
);
