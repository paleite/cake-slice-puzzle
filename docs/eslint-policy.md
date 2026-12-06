# ESLint policy: Cake Slice Puzzle

Status: adopted by merged PR #36; follow-up hardening adds executable policy verification. The supplied Agent Canonical Specification is the normative policy; Master Preference Specification provides rationale. The repository already uses ESLint 10 and Vite, not Next.js. The migration must not change game semantics, render behavior, scheduler ownership or service-worker behavior.

## Preset registry

| Preset | Effect | Use when | Do not use when |
| --- | --- | --- | --- |
| typescript-eslint recommendedTypeChecked | Recommended rules with type information | TS files belong to explicit app/node projects | Untyped JS tooling or files outside those projects |
| React-X strict-type-checked | Existing strict React correctness coverage | Typed React application and hooks | Node tooling or untyped JS |
| import-x flatConfigs.typescript | TS import parsing and resolution settings | TypeScript project graph is available | Pure JavaScript |
| promise flat/recommended | Promise correctness | Promise-based startup, assets and worker/application async paths | A future zone where a documented incompatibility makes it inappropriate |
| react-refresh only-export-components, Vite options | Fast Refresh export contract, permits constant exports | Vite React TSX modules | Tests, non-React code, non-Vite modules |

Plain recommended presets: ESLint JS, import-x, React Hooks, JSX accessibility and Vitest. Prettier is a final config-only compatibility layer; do not install eslint-plugin-prettier. Existing React-X and jsx-a11y-x remain, instead of introducing overlapping legacy React/JSX plugins.

## Condition contracts

Owner for each block: repository maintainers. Revalidation: before merging this migration, at the next lint dependency upgrade, and on 2027-01-05 for any remaining migration issue.

| Category | Target | Reason / effect | Rollback or revalidation |
| --- | --- | --- | --- |
| tooling + zone | src/**/*.ts, src/**/*.tsx, vite.config.ts | Explicit, separate tsconfig.app.json and tsconfig.node.json provide typed linting; resolver-next uses their solution reference graph | Revisit when TS project boundaries change |
| runtime + zone | src/**/*.{ts,tsx}, except **/*.worker.ts for browser globals | Browser application; existing React-X and hooks checks, hooks dependency severity stays warning | Retain hooks correctness; only escalate after maturity evidence |
| runtime + risk | src/**/*.worker.ts | Worker globals, no direct window/document/storage capabilities despite shared DOM typings | Revalidate if a separate worker TS project replaces these checks |
| zone + risk | src/game/**/*.ts, src/worker/resolution-scheduler.ts, src/**/*.worker.ts | Forbid direct UI library imports into core logic and worker entrypoints | Revalidate if rendering ownership changes |
| runtime + zone | vite.config.ts, eslint.config.mjs, scripts/**/*.mjs | Node globals; JS tools deliberately receive no type-aware rules; Vite default export is host configuration | Revisit if tooling becomes part of a typed project |
| zone | src/**/*.{test,spec}.{ts,tsx} | Vitest recommended rules, explicit any allowed to exercise foreign/invalid inputs; retain other unsafe-type checks | Remove relaxation when fixtures no longer need it; do not broaden |
| zone | vite.config.ts | Explicit any permitted only in framework configuration; named-export preference does not apply | Revisit if host contract changes or no interop remains |
| zone + maturity | non-test src/**/*.{ts,tsx} | Named exports, strict explicit-any and type-aware nullability/condition rules; no strict-null-check rules added to Vite tsconfig which lacks strictNullChecks | Validate real diagnostics and actual types, not only lint counts |
| runtime | non-test src/**/*.tsx | Vite HMR boundary and constant exports | Remove if Vite React integration changes |
| runtime + zone | src/components/PixiBoard.tsx | React.lazy consumes the existing module default | Remove exemption if lazy loading changes to an explicit named-export adapter |
| risk | src/worker/resolution-client.ts | Keep runtime message discriminant guard; types alone cannot verify incoming worker payloads | Revalidate with a runtime protocol parser |
| zone + risk | src/game/tray-survival{,-comparison}.test.ts | Only successful certification promises a witness; retain three line-specific conditional-assertion exceptions, not a zone-wide disable | Revalidate if generative tests are split into separately certified/uncertified fixtures |
| tooling | all linted files | Unused-symbol compound: unused-imports owns both import cleanup and remaining unused symbols; core/TS unused-vars disabled to avoid duplication | If removing plugin, restore core/TS unused-vars in respective zones |
| tooling | all linted files | simple-import-sort is sole ordering owner, import-x/order disabled | Restore import-x/order only if removing simple-import-sort |

The core no-shadow and no-return-await checks are superseded by their TypeScript-aware equivalents in TS zones. Generated dist, coverage and tsbuildinfo are excluded. No Next.js, TanStack Query, Testing Library, jest-dom or Playwright plugin: those technologies are absent in the current package and test layout. Unicorn, Sonar and diff-only gating are deferred, not baseline requirements.

## Compatibility decisions

- Use import-x/resolver-next with createTypeScriptImportResolver instead of the legacy string resolver. Keep explicit extensions for JSON and Vite assets, extensionless source imports.
- Use separate type imports, type aliases, strict equality (intentional nullish comparisons exempted to preserve null/undefined checks), explicit blocks, named internal exports, correct return-await handling, and import/export sorting. The all-braces rule is restored after Prettier's compatibility layer so it is actually enforced. Do not copy deprecated padding-line-between-statements; formatting is not a correctness requirement.
- Retain the current warning-as-failure gate. A warn rule still fails CI, so staged adoption requires an explicit migration decision, not a severity trick.
- No-unnecessary-condition is particularly sensitive to optimistic indexed-access types: app tsconfig does not enable noUncheckedIndexedAccess. Never remove bounds checks, defensive external-input validation or lifecycle guards merely to satisfy the rule. Correct the type model (or use a narrowly justified exception) before changing behavior. Do not enable the strict-null-check-dependent rules in vite.config.ts. Model guarded indexed reads as potentially undefined locally without changing indexing in performance-sensitive paths; model browser feature detection as optional at the capability boundary. A repository-wide noUncheckedIndexedAccess migration is a separate change. The 2026-12-05 compiler probe produced 207 diagnostics across application and test files with that flag enabled; do not enable it via mass non-null assertions.
- Review import-sorting fixes for side-effect order, and avoid mechanically replacing logical OR with nullish coalescing where falsy values are semantically relevant.

## Verification / merge gate

The dependency graph resolved with strict peer checks and npm ci. The committed lockfile exactly matched the npm-generated Git blob hash. The initial typed lint reported 47 errors and 71 warnings; the first reviewed source migration reduced substantive errors to four, before the final test refinements, and revealed 374 braces warnings by explicitly restoring curly. Full tests and production build passed on that candidate. PR #36 subsequently passed normal CI and merged.

1. Regenerate package-lock.json with Node 24, npm install --package-lock-only --strict-peer-deps, and run npm ci. Reject peer overrides or force flags.
2. Run npm run lint; inspect effective ESLint configs for a game module, worker, TSX, Vitest test, vite.config.ts, JS config and service-worker verification script using eslint --print-config. Verify that every configured rule exists, the typed project matches each TS zone, and asset imports resolve. Check unused-symbol diagnostic deduplication in TS and JS.
3. Run npm run lint:fix and review the diff. Fix real defects manually; do not delete checks, change resolver/scoring math, reorder initialization side effects or disable rules broadly. Record each justified exception with its condition, reason, owner and revalidation.
4. Run npm run lint, npm test, npm run build and node scripts/verify-service-worker.mjs. Compare diagnostics to the previous main configuration, test counts and existing seeded resolver behavior.
5. Commit generated lockfile and reviewed source fixes. Require normal zero-warning CI before removing draft status. Do not merge this intermediate branch.

Migration verification: GitHub Actions executed npm, lint, tests and build. Typed autofix API encountered a TypeScript internal error; a temporary syntax-only autofix pass applied only sorting, explicit blocks, shorthand and type-import/type-definition rules. On the first committed correctness batch, typed lint reported 0 errors and 444 warnings; the mechanical pass reduced that to 2 duplicate import errors and 0 warnings, with 185/185 tests, production build and service-worker verification passing. The remaining mixed type import was consolidated without weakening either rule. All 85 generated source blobs were checked against Git hashes, then exact single-line brace insertions were spaced and the final import corrected. The temporary workflow was removed; ordinary full typed lint remains the merge gate. A follow-up isolated CI run verified the actual npm run lint:fix command on deliberately unbraced application TypeScript and Vite configuration code, followed by a clean full lint run. The earlier selective programmatic autofix crash was not reproduced by this CLI path. Baseline npm audit reported 14 findings; the first candidate reported the same severity counts, not proof of identical vulnerabilities.

Verification runs: [first reviewed source batch](https://github.com/paleite/cake-slice-puzzle/actions/runs/47461970472), [mechanical pass](https://github.com/paleite/cake-slice-puzzle/actions/runs/47462366435), [committed correctness baseline](https://github.com/paleite/cake-slice-puzzle/actions/runs/47462366416).

## Executable policy verification

Run `npm run lint:verify` on demand when changing ESLint configuration, lint dependencies, TypeScript project boundaries, or the verifier itself. It verifies effective rule severities, TypeScript project ownership, import resolution, unused-symbol deduplication, test and runtime scopes, and generated-file exclusions. The verifier is not part of routine CI; the existing zero-warning `npm run lint` gate remains mandatory. Temporary real TypeScript fixtures must produce the expected diagnostics. This is a lint-policy regression check, not a substitute for application tests or full typed lint. Runtime import restrictions check direct dependencies; they do not prove transitive module purity.

Follow-up verification: [dirty-worktree autofix and indexed-access probe](https://github.com/paleite/cake-slice-puzzle/actions/runs/47535897630), [policy verification and normal CI](https://github.com/paleite/cake-slice-puzzle/actions/runs/47535897104). The audit probe found the same 14 package-level vulnerability findings, with both direct and transitive tooling dependencies involved. Security updates are reviewed separately from policy changes.
