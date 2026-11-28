import eslint from "./tools/lint/node_modules/@eslint/js/src/index.js";
import reactX from "./tools/lint/node_modules/@eslint-react/eslint-plugin/dist/index.js";
import reactHooks from "./tools/lint/node_modules/eslint-plugin-react-hooks/index.js";
import jsxA11y from "./tools/lint/node_modules/eslint-plugin-jsx-a11y/lib/index.js";
import typescriptEslint from "./tools/lint/node_modules/typescript-eslint/dist/index.js";

// Scope recommended configurations to the actual TypeScript projects. The
// separate lint package supplies the classic TypeScript compiler API.
const typeScriptFiles = ["src/**/*.{ts,tsx}", "vite.config.ts"];
const reactFiles = ["src/**/*.{ts,tsx}"];
const jsxFiles = ["src/**/*.tsx"];
const rootDirectory = import.meta.dirname;

function forFiles(configuration, files) {
  return (Array.isArray(configuration) ? configuration : [configuration])
    .map((entry) => ({ ...entry, files }));
}

function advisoryRule(rule) {
  const severity = Array.isArray(rule) ? rule[0] : rule;
  if (severity === 0 || severity === "off") return rule;
  return Array.isArray(rule) ? ["warn", ...rule.slice(1)] : "warn";
}

const configurations = [
  { ignores: ["dist/**", "coverage/**", "tools/lint/**", "**/*.tsbuildinfo"] },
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
  ...forFiles(jsxA11y.flatConfigs.recommended, jsxFiles),
  {
    files: reactFiles,
    settings: { "react-x": { version: "19.0.0" } },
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

// Preserve every preset's disabled rules and rule options, changing only
// severity. Findings are advisory; parser/configuration failures remain errors.
export default configurations.map((configuration) => ({
  ...configuration,
  ...(configuration.rules && {
    rules: Object.fromEntries(
      Object.entries(configuration.rules).map(([name, rule]) => [name, advisoryRule(rule)]),
    ),
  }),
}));
