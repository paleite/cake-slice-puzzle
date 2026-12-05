import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { ESLint } from "eslint";

const rootDirectory = fileURLToPath(new URL("../", import.meta.url));
const eslint = new ESLint({ cwd: rootDirectory });
const enabled = (configuration, rule) => {
  const severity = configuration.rules?.[rule]?.[0];
  return severity === 1 || severity === 2;
};
const requireRules = (configuration, rules, zone) => {
  for (const rule of rules) {
    assert.ok(enabled(configuration, rule), zone + " must enable " + rule);
  }
};
const configurations = {
  game: await eslint.calculateConfigForFile("src/game/game.ts"),
  worker: await eslint.calculateConfigForFile("src/worker/resolution.worker.ts"),
  component: await eslint.calculateConfigForFile("src/components/GameBoard.tsx"),
  test: await eslint.calculateConfigForFile("src/game/game.test.ts"),
  vite: await eslint.calculateConfigForFile("vite.config.ts"),
  script: await eslint.calculateConfigForFile("scripts/verify-service-worker.mjs"),
};
for (const [zone, configuration] of Object.entries(configurations)) {
  assert.ok(configuration, zone + " must have an effective configuration");
  requireRules(configuration, ["unused-imports/no-unused-imports", "unused-imports/no-unused-vars", "simple-import-sort/imports", "import-x/no-duplicates", "eqeqeq", "curly"], zone);
  assert.equal(configuration.rules["no-unused-vars"][0], 0, zone + " must not double-report unused variables");
  assert.notEqual(configuration.rules["import-x/order"][0], 1, zone + " must not have a second import sorter");
  assert.notEqual(configuration.rules["import-x/order"][0], 2, zone + " must not have a second import sorter");
  assert.equal(configuration.linterOptions.reportUnusedDisableDirectives, 1, zone + " must report unused directives");
}
for (const zone of ["game", "worker", "component", "test", "vite"]) {
  const configuration = configurations[zone];
  requireRules(configuration, ["@typescript-eslint/no-floating-promises", "@typescript-eslint/no-misused-promises", "@typescript-eslint/consistent-type-imports", "@typescript-eslint/return-await"], zone);
  assert.equal(configuration.rules["@typescript-eslint/no-unused-vars"][0], 0, zone + " must not double-report TypeScript unused variables");
  assert.equal(configuration.languageOptions.parserOptions.project, zone === "vite" ? "./tsconfig.node.json" : "./tsconfig.app.json");
  assert.ok(configuration.settings["import-x/resolver-next"]?.length, zone + " must resolve TypeScript imports");
}
for (const zone of ["game", "worker", "component"]) {
  requireRules(configurations[zone], ["@typescript-eslint/no-unnecessary-condition", "@typescript-eslint/no-explicit-any"], zone);
}
requireRules(configurations.component, ["react-hooks/rules-of-hooks", "react-hooks/exhaustive-deps", "react-refresh/only-export-components"], "component");
requireRules(configurations.test, ["vitest/no-conditional-expect"], "test");
assert.equal(configurations.test.rules["@typescript-eslint/no-explicit-any"][0], 0);
assert.ok(!enabled(configurations.test, "react-refresh/only-export-components"));
assert.ok(!enabled(configurations.script, "@typescript-eslint/no-floating-promises"));
requireRules(configurations.worker, ["no-restricted-globals", "no-restricted-imports"], "worker");
requireRules(configurations.game, ["no-restricted-imports"], "game");
assert.ok(!enabled(configurations.component, "no-restricted-imports"));
assert.ok(!enabled(configurations.component, "no-restricted-globals"));
assert.ok(!Object.hasOwn(configurations.worker.languageOptions.globals, "document"));
assert.ok(Object.hasOwn(configurations.component.languageOptions.globals, "document"));
assert.ok(Object.hasOwn(configurations.script.languageOptions.globals, "process"));
assert.ok(!Object.hasOwn(configurations.script.languageOptions.globals, "document"));
assert.equal(await eslint.isPathIgnored("dist/generated.js"), true);

// Real files exercise the project's TypeScript program, not an untyped mock.
// Unique scratch directories prevent concurrent runs from overwriting tracked files.
const scratchDirectory = await mkdtemp(join(rootDirectory, "src", "eslint-policy-fixture-"));
const gameDirectory = await mkdtemp(join(rootDirectory, "src", "game", "eslint-policy-fixture-"));
try {
  const typedPath = join(scratchDirectory, "typed.ts");
  const workerPath = join(scratchDirectory, "boundary.worker.ts");
  const domainPath = join(gameDirectory, "boundary.ts");
  await writeFile(typedPath, 'export function fixture(): void { Promise.resolve(1); }\nconst unusedFixture = 1;\n');
  await writeFile(workerPath, 'export function fixture(): void { console.log(document.title); }\n');
  await writeFile(domainPath, 'import { createElement } from "react";\nexport const fixture = createElement("div");\n');
  for (const [path, expectedRules] of [
    [typedPath, ["@typescript-eslint/no-floating-promises", "unused-imports/no-unused-vars"]],
    [workerPath, ["no-restricted-globals"]],
    [domainPath, ["no-restricted-imports"]],
  ]) {
    const [result] = await eslint.lintFiles([relative(rootDirectory, path)]);
    assert.equal(result.fatalErrorCount, 0, path + " must parse with its real project");
    for (const rule of expectedRules) {
      assert.equal(result.messages.filter(message => message.ruleId === rule).length, 1, path + " must report exactly one " + rule);
    }
    assert.ok(!result.messages.some(message => message.ruleId === "no-unused-vars" || message.ruleId === "@typescript-eslint/no-unused-vars"), "Unused-variable diagnostics must have one owner");
  }
  const [cleanJavaScript] = await eslint.lintText("export function fixture() { return 1; }", { filePath: "scripts/verify-eslint-policy.mjs" });
  assert.equal(cleanJavaScript.fatalErrorCount, 0);
  assert.equal(cleanJavaScript.messages.length, 0);
} finally {
  await rm(scratchDirectory, { recursive: true, force: true });
  await rm(gameDirectory, { recursive: true, force: true });
}

console.log("ESLint policy verified: typed and runtime boundaries, unique diagnostic owners, ignored generated output, and executable negative fixtures.");
