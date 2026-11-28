# Cake Slice Puzzle

[Play the game](https://paleite.github.io/cake-slice-puzzle/)

A mobile-first, deterministic cake-sorting puzzle with illustrated 2.5D cakes, a perspective tabletop and offline-capable PWA support. Built with React, TypeScript, Vite and SVG — no 3D engine.

## How to play

Choose one of the three upcoming plates, then tap an empty space on the 4 × 5 board. Matching cake slices consolidate across connected neighboring plates. A complete cake of six matching slices clears and earns points; successive clears within a placement can increase the reward. The next batch of plates appears after the current batch is used.

The game ends when the board is full. Undo previous placements or restart from the settings menu. Your game and personal best are saved locally in your browser; there is no account, backend or shared leaderboard.

## Development

Requires Node.js 24 and npm.

```bash
npm ci
npm run dev
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run lint` | Report advisory ESLint warnings |
| `npm test` | Run the Vitest suite |
| `npm run build` | Type-check and build production assets |
| `npm run preview` | Serve the production build locally |

The committed `package-lock.json` is the dependency source of truth. TypeScript is constrained to the 6.0 release line for compatibility with the type-aware ESLint tooling.

## Architecture

| Area | Responsibility |
| --- | --- |
| `src/game/` | Deterministic domain rules, seeded plate generation, transfers, scoring and resolution |
| `src/store/` | Zustand store, undo history, selection and presentation lifecycle |
| `src/presentation/` | Pure view models, camera projection, cake geometry, material palettes and animation timing |
| `src/components/` | React UI, procedural SVG scenes, accessible interaction targets and animation driver |
| `src/lib/` | Zod-validated local persistence and personal best |
| `src/assets/` | Decorative artwork and bundled font |

The domain resolves each placement before presentation. The animation driver plays the resulting rotation, transfer, clear and settle beats without changing the underlying game rules. Only domain state and the personal best are persisted; transient presentation data and undo history are not.

The board uses a shared pinhole perspective camera. Ceramic plates, cake segments, cut faces and flying slices use projected world-space geometry. Adjacent matching slices share continuous cake bodies with subtle portion seams; SVG gradients, shadows and deterministic material details provide depth. Projected HTML targets keep interactions aligned with the scene.

## Verification and deployment

Pull requests targeting `main` run advisory ESLint checks separately from the test and production-build workflow. ESLint uses the core recommended, typescript-eslint recommended type-checked, React X strict type-checked and React Hooks recommended presets. Dedicated JSX accessibility linting is deferred. Enabled rules report warnings, not errors.

Pushes to `main` run tests and the production build, then publish the verified `dist/` artifact directly to GitHub Pages. Lint does not run on main pushes. Deployment uses GitHub Actions as the Pages source and the `github-pages` environment — no generated publishing branch is required.

See [Actions](https://github.com/paleite/cake-slice-puzzle/actions) for check and deployment results. To redeploy, run **CI and GitHub Pages** manually on `main`.
