# Cake Slice Puzzle

Greenfield PWA prototype for a deterministic cake-slice plate-merging puzzle.

## Run

```bash
npm ci
npm run dev
```

## Production build

```bash
npm test
npm run build
npm run preview
```

## Advisory linting

```bash
npm ci
npm ci --prefix tools/lint
npm run lint
```

ESLint uses the core recommended rules, type-aware typescript-eslint recommended rules, React X strict-type-checked rules, official React Hooks recommended rules, and JSX accessibility recommended rules. All enabled rule severities are warnings; disabled rules stay disabled. Lint runs only for pull requests targeting `main`. It never gates the deployment workflow, and rule warnings do not fail the lint command. Configuration and parser failures remain actionable infrastructure errors.

The lint dependencies are isolated in `tools/lint` because the game uses TypeScript 7, whereas the type-aware ESLint ecosystem used here requires the classic TypeScript API. ESLint 9 and React X 2.9.3 also maintain compatibility with the current JSX accessibility plugin. This does not change the game compiler. Use the root flat config in editors.

## CI and deployment

The committed `package-lock.json` is the dependency source of truth. Use Node.js 24 and `npm ci` for reproducible installs.

The [CI and GitHub Pages workflow](.github/workflows/pages.yml) runs tests and the production build for pull requests targeting `main` and pushes to `main`. Only successful builds from `main` are published. The workflow uploads `dist/` as a Pages artifact and deploys it to the `github-pages` environment; there is no need to commit build output to `gh-pages`.

One-time migration: in **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source. If the existing `github-pages` environment restricts deployment to `gh-pages`, allow `main` instead. Leave the old `gh-pages` branch intact until the first successful artifact deployment.

To retry after configuration or a transient failure, open **Actions → CI and GitHub Pages → Run workflow**, choose `main`, and run it. The live site is [Cake Slice Puzzle](https://paleite.github.io/cake-slice-puzzle/).

## Layers

- `src/game/` — pure domain: board state, generator, resolver, completion, transfers. No React, no DOM, no timing.
- `src/presentation/` — pure presentation model: phase, step timing, frame projection, board/HUD/tray view builders, palette. No React.
- `src/store/` — wiring: owns domain state plus the ephemeral presentation queue; persists domain state only.
- `src/components/` — rendering: one driver advances presentation beats; components map view builders to markup.
- `src/assets/` — generated kawaii isometric cake slices, plate, background tile, and the bundled rounded UI font.

A presentation beat is `rotate` → `resolve` → `settle`. The rotate beat turns the outgoing slice toward the target and shows the target's final color-sorted arrangement with the incoming wedges hidden. The resolve beat flies each slice into its hidden target wedge or clears a completed cake. The settle beat returns plates to their base orientation. Rotation angles are derived from board geometry and plate slice order, never persisted. Because target gaps are placed at each incoming slice's final sorted position, colors finish grouped and slices do not re-sort under the landing.

## Current v1 resolver rule

Matching slices consolidate across connected orthogonal plate components reached from the newly placed plate.

A plate must have free capacity to receive slices. If only one of two matching plates has free capacity, matching slices move toward that plate even when it contains the smaller matching group.

If both plates have free capacity, matching slices move toward the larger existing matching group. If both matching groups have equal size, the plate with more free capacity receives them; stable board-slot order breaks the remaining ties. This is what lets two adjacent mixed plates exchange colors in opposite directions instead of piling both colors onto the newly placed plate.

A merge discovers the complete connected component before moving slices. The target is the eligible plate with the largest existing matching group; more free capacity breaks equal-group ties, then stable board-slot order. All matching sources contribute until target capacity is full. A transfer that completes a six-slice cake has candidate priority. Completed cakes clear immediately. Each cake type consolidates at most once between clears, then resolution repeats for the remaining cake types. A clear re-arms every cake type so a freed plate can chain into further merges.

The resolver is intentionally isolated in `src/game/` so this rule can be replaced after comparing the prototype against the target game's behavior.
