import { fileURLToPath } from "node:url";
import eslint from "@eslint/js";
import reactX from "@eslint-react/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11yX from "eslint-plugin-jsx-a11y-x";
import typescriptEslint from "typescript-eslint";

// Scope recommended configurations to the actual TypeScript projects.
const typeScriptFiles = ["src/**/*.{ts,tsx}", "vite.config.ts"];
const reactFiles = ["src/**/*.{ts,tsx}"];
const rootDirectory = fileURLToPath(new URL("./", import.meta.url));

function forFiles(configuration, files) {
  return (Array.isArray(configuration) ? configuration : [configuration])
    .map((entry) => ({ ...entry, files }));
}

const configurations = [
  { ignores: ["dist/**", "coverage/**", "**/*.tsbuildinfo"] },
  ...forFiles(eslint.configs.recommended, typeScriptFiles),
  ...forFiles(typescriptEslint.configs.recommendedTypeChecked, typeScriptFiles),
  {
    files: typeScriptFiles,
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.app.json", "./tsconfig.node.json"],
        tsconfigRootDir: rootDirectory,
      },
    },
  },
  ...forFiles(reactX.configs["strict-type-checked"], reactFiles),
  ...forFiles(reactHooks.configs.flat.recommended, reactFiles),
  ...forFiles(jsxA11yX.configs.recommended, ["src/**/*.tsx"]),
  {
    files: reactFiles,
    rules: {
      // Enable the experimental key check explicitly when this plugin version provides it.
      ...(reactX.rules["no-duplicate-key"] ? { "@eslint-react/no-duplicate-key": "warn" } : {}),
    },
  },
  {
    files: typeScriptFiles,
    linterOptions: { reportUnusedDisableDirectives: "warn", reportUnusedInlineConfigs: "warn" },
  },
];

// Preserve the severity and options from each preset. Warnings also fail CI via --max-warnings 0.
export default configurations;
