# Cake Slice Puzzle

A cozy cake-sorting puzzle. Match slices, clear plates and beat your high score.

**[Play the game](https://paleite.github.io/cake-slice-puzzle/)**

## How to play

Place plates on the board to combine matching slices. Complete cakes of six matching slices to earn points and free up space. The game ends when the board is full.

Your progress and high score are saved locally, and you can play offline.

## Development

Requires Node.js 24.

```sh
npm ci
npm run dev
```

Run checks and build for production:

```sh
npm run lint
npm test
npm run build
```

Built with React, TypeScript, Zustand, Vite and PixiJS, with a legacy SVG rendering profile. Hosted on GitHub Pages.

## Performance engineering

See the [living performance roadmap](docs/performance-roadmap.md) for prioritized optimization checklists, illustrated designs, measurement and debug-mode plans, experiment history and the mandatory pull request protocol. The [Android rendering and queued gameplay plan](docs/android-rendering-and-queue.md) documents the two playable rendering profiles and queued input design. The old diagnostic matrix is archived. The roadmap describes prospective work; inclusion is not a commitment or evidence of implementation.
