import { fileURLToPath } from "node:url";

import eslint from "@eslint/js";
import reactX from "@eslint-react/eslint-plugin";
import vitest from "@vitest/eslint-plugin";
import prettier from "eslint-config-prettier/flat";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import { importX } from "eslint-plugin-import-x";
import jsxA11yX from "eslint-plugin-jsx-a11y-x";
import promise from "eslint-plugin-promise";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import unusedImports from "eslint-plugin-unused-imports";
import globals from "globals";
import typescriptEslint from "typescript-eslint";

const applicationFiles = ["src/**/*.{ts,tsx}"];
const testFiles = ["src/**/*.{test,spec}.{ts,tsx}"];
const workerEntrypoints = ["src/**/*.worker.ts"];
const nodeTypeScriptFiles = ["vite.config.ts"];
const nodeJavaScriptFiles = ["eslint.config.mjs", "scripts/**/*.mjs"];
const typeScriptFiles = [...applicationFiles, ...nodeTypeScriptFiles];
const lintedFiles = [...typeScriptFiles, ...nodeJavaScriptFiles];
const rootDirectory = fileURLToPath(new URL("./", import.meta.url));

function forFiles(configuration, files) {
  return (Array.isArray(configuration) ? configuration : [configuration])
    .map((entry) => ({ ...entry, files }));
}

const configurations = [
  { ignores: ["dist/**", "coverage/**", "**/*.tsbuildinfo"] },
  ...forFiles(eslint.configs.recommended, lintedFiles),
  // Non-recommended preset registry: see docs/eslint-policy.md.
  ...forFiles(typescriptEslint.configs.recommendedTypeChecked, typeScriptFiles),
  {
    name: "cake/typescript-app-project",
    files: applicationFiles,
    languageOptions: { parserOptions: { project: "./tsconfig.app.json", tsconfigRootDir: rootDirectory } },
  },
  {
    name: "cake/typescript-node-project",
    files: nodeTypeScriptFiles,
    languageOptions: { parserOptions: { project: "./tsconfig.node.json", tsconfigRootDir: rootDirectory } },
  },
  {
    name: "cake/browser",
    files: applicationFiles,
    ignores: workerEntrypoints,
    languageOptions: { globals: globals.browser },
  },
  {
    name: "cake/worker",
    files: workerEntrypoints,
    languageOptions: { globals: globals.worker },
    rules: {
      // TypeScript shares DOM declarations with the app; forbid window-only capabilities in worker entrypoints.
      "no-restricted-globals": ["error", {
        globals: ["window", "document", "localStorage", "sessionStorage"],
        checkGlobalObject: true,
        globalObjects: ["self"],
      }],
    },
  },
  {
    name: "cake/node-tooling",
    files: [...nodeTypeScriptFiles, ...nodeJavaScriptFiles],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  ...forFiles(importX.flatConfigs.recommended, lintedFiles),
  ...forFiles(importX.flatConfigs.typescript, typeScriptFiles),
  {
    name: "cake/import-resolution",
    files: lintedFiles,
    settings: {
      "import-x/resolver-next": [
        createTypeScriptImportResolver({
          project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)),
        }),
      ],
    },
  },
  ...forFiles(promise.configs["flat/recommended"], lintedFiles),
  ...forFiles(reactX.configs["strict-type-checked"], applicationFiles),
  ...forFiles(reactHooks.configs.flat.recommended, applicationFiles),
  ...forFiles(jsxA11yX.configs.recommended, ["src/**/*.tsx"]),
  {
    name: "cake/shared-correctness",
    files: lintedFiles,
    plugins: {
      "simple-import-sort": simpleImportSort,
      "unused-imports": unusedImports,
    },
    rules: {
      // The unused-imports pair owns unused symbols, including import autofix.
      "no-unused-vars": "off",
      "unused-imports/no-unused-imports": "error",
      "unused-imports/no-unused-vars": [
        "error",
        {
          args: "all",
          argsIgnorePattern: "^_",
          caughtErrors: "all",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      "simple-import-sort/imports": "warn",
      "simple-import-sort/exports": "warn",
      // Sorting belongs to simple-import-sort, not import-x.
      "import-x/order": "off",
      "import-x/no-duplicates": "error",
      // Deliberate nullish comparisons cover null and undefined; other comparisons are strict.
      eqeqeq: ["error", "always", { null: "ignore" }],
      curly: ["warn", "all"],
      "object-shorthand": "warn",
    },
  },
  {
    name: "cake/typescript-correctness",
    files: typeScriptFiles,
    rules: {
      // Deduplicate with unused-imports/no-unused-vars (see policy compound).
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      "@typescript-eslint/consistent-type-imports": [
        "warn",
        {
          prefer: "type-imports",
          disallowTypeAnnotations: true,
          fixStyle: "separate-type-imports",
        },
      ],
      // The extension understands TypeScript's type and value namespaces.
      "no-shadow": "off",
      "@typescript-eslint/no-shadow": "error",
      // The typed extension supersedes this obsolete core check.
      "no-return-await": "off",
      "@typescript-eslint/return-await": ["error", "error-handling-correctness-only"],
      "import-x/extensions": [
        "error",
        "ignorePackages",
        { ts: "never", tsx: "never", js: "never", jsx: "never", json: "always", css: "always", svg: "always", png: "always", woff2: "always" },
      ],
    },
  },
  {
    name: "cake/application-types",
    files: applicationFiles,
    ignores: testFiles,
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unnecessary-condition": "error",
      "@typescript-eslint/prefer-nullish-coalescing": "error",
      "import-x/no-default-export": "warn",
    },
  },
  {
    name: "cake/domain-renderer-boundary",
    files: ["src/game/**/*.ts", "src/worker/resolution-scheduler.ts", ...workerEntrypoints],
    rules: {
      // Core game/search code and worker entrypoints do not own rendering or React lifecycles.
      "no-restricted-imports": ["error", {
        patterns: [{ group: ["react", "react/*", "react-dom", "react-dom/*", "pixi.js", "pixi.js/*"], message: "Keep game and worker logic independent of UI/rendering libraries." }],
      }],
    },
  },
  {
    name: "cake/lazy-pixi-entrypoint",
    files: ["src/components/PixiBoard.tsx"],
    rules: {
      // React.lazy consumes the module default; preserve its existing host contract.
      "import-x/no-default-export": "off",
    },
  },
  {
    name: "cake/react-correctness",
    files: applicationFiles,
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      ...(reactX.rules["no-duplicate-key"] ? { "@eslint-react/no-duplicate-key": "warn" } : {}),
    },
  },
  {
    ...reactRefresh.configs.vite(),
    name: "cake/vite-fast-refresh",
    files: ["src/**/*.tsx"],
    ignores: testFiles,
  },
  {
    ...vitest.configs.recommended,
    name: "cake/vitest",
    files: testFiles,
    rules: {
      ...vitest.configs.recommended.rules,
      // Tests can intentionally exercise invalid input and mock foreign APIs.
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    name: "cake/vite-configuration",
    files: nodeTypeScriptFiles,
    rules: {
      // Config interop is a different boundary from app/domain code.
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: lintedFiles,
    linterOptions: { reportUnusedDisableDirectives: "warn", reportUnusedInlineConfigs: "warn" },
  },
  // Config-only Prettier compatibility, never the Prettier execution plugin.
  ...forFiles(prettier, lintedFiles),
  {
    name: "cake/explicit-blocks",
    files: lintedFiles,
    // The all-braces variant is compatible with Prettier; restore the explicit-block policy.
    rules: { curly: ["warn", "all"] },
  },
];

// Warnings fail CI via --max-warnings 0; there is no changed-lines loophole.
export default configurations;
