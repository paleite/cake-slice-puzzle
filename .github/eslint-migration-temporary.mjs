// Temporary, reviewable migration; only run in the read-only CI worktree.
import fs from "node:fs";
import assert from "node:assert/strict";
const patches = {
  "src/bootstrap.tsx": [
    [
      "import React from \"react\";",
      "import { StrictMode } from \"react\";"
    ],
    [
      "import ReactDOM from \"react-dom/client\";",
      "import { createRoot } from \"react-dom/client\";"
    ],
    [
      "ReactDOM.createRoot(",
      "createRoot("
    ],
    [
      "<React.StrictMode>",
      "<StrictMode>"
    ],
    [
      "</React.StrictMode>",
      "</StrictMode>"
    ]
  ],
  "src/components/GameBoard.tsx": [
    [
      "import { PlateScene } from \"./Plate\";",
      "import { PlateScene } from \"./PlateScene\";"
    ],
    [
      "memo(function GameBoard()",
      "memo(function GameBoardComponent()"
    ]
  ],
  "src/components/PlateArt.tsx": [
    [
      "memo(function PlateArt(",
      "memo(function PlateArtComponent("
    ]
  ],
  "src/components/Tray.tsx": [
    [
      "memo(function Tray()",
      "memo(function TrayComponent()"
    ]
  ],
  "src/components/PerformanceTracking.tsx": [
    [
      "      setCopyFailed(false);\n    }, () => {",
      "      setCopyFailed(false);\n      return undefined;\n    }, () => {"
    ],
    [
      "      console.warn(\"[cake:performance] Clipboard denied; reopen settings and retry copying the retained report.\");\n    }).finally",
      "      console.warn(\"[cake:performance] Clipboard denied; reopen settings and retry copying the retained report.\");\n      return undefined;\n    }).finally"
    ]
  ],
  "src/components/PixiBoard.tsx": [
    [
      "    let disposed = false;",
      "    let disposed = false;\n    // Disposal can occur during either await; re-read the lifecycle state at each continuation.\n    const isDisposed = () => disposed;"
    ],
    [
      "if (disposed) { destroy(); return; }",
      "if (isDisposed()) { destroy(); return; }"
    ],
    [
      "if (disposed) { loaded.destroy(); return; }",
      "if (isDisposed()) { loaded.destroy(); return; }"
    ]
  ],
  "src/game/completion.ts": [
    [
      "plate.slices[0]?.cakeTypeId",
      "plate.slices.at(0)?.cakeTypeId"
    ]
  ],
  "src/game/resolution-board.ts": [
    [
      "const donor = donors[index];",
      "const donor = donors[index] as Donor | undefined;"
    ]
  ],
  "src/game/resolution-request.ts": [
    [
      "game.slots.filter((slot) => slot.plate === null).length > GAME_CONFIG.traySize + 1",
      "game.slots.filter((candidateSlot) => candidateSlot.plate === null).length > GAME_CONFIG.traySize + 1"
    ]
  ],
  "src/lib/diagnostics.ts": [
    [
      "CSS.supports?.(",
      "(CSS as Partial<typeof CSS>).supports?.("
    ]
  ],
  "src/lib/game-performance.ts": [
    [
      "PerformanceObserver.supportedEntryTypes?.includes(\"longtask\")",
      "(PerformanceObserver as Partial<typeof PerformanceObserver>).supportedEntryTypes?.includes(\"longtask\")"
    ],
    [
      "  navigator.serviceWorker?.addEventListener(\"controllerchange\", () => recordBreadcrumb(\"serviceWorker.controllerchange\", { state: navigator.serviceWorker.controller?.state ?? null }), options);",
      "  const serviceWorker = (navigator as Partial<Navigator>).serviceWorker;\n  serviceWorker?.addEventListener(\"controllerchange\", () => recordBreadcrumb(\"serviceWorker.controllerchange\", { state: serviceWorker.controller?.state ?? null }), options);"
    ],
    [
      "  if (navigator.clipboard?.writeText !== undefined) {\n    await navigator.clipboard.writeText(report);",
      "  const clipboard = (navigator as { clipboard?: Partial<Clipboard> }).clipboard;\n  if (clipboard?.writeText !== undefined) {\n    await clipboard.writeText(report);"
    ]
  ],
  "src/presentation/board-view.ts": [
    [
      "const step = presentation.steps[stepIndex];",
      "const step = stepIndex < 0 ? undefined : presentation.steps.at(stepIndex);"
    ],
    [
      "const previousStep = presentation.steps[presentation.index - 1];",
      "const previousStep = presentation.index > 0 ? presentation.steps.at(presentation.index - 1) : undefined;"
    ],
    [
      "const incomingIndex = incomingIndexes[consumedCount];",
      "const incomingIndex = incomingIndexes.at(consumedCount);"
    ]
  ],
  "src/presentation/motion.ts": [
    [
      "window.matchMedia?.(",
      "(window as Partial<Window>).matchMedia?.("
    ]
  ],
  "src/presentation/pixi-flight-sprites.ts": [
    [
      "(_, row) => Array.from({ length: FLIGHT_ATLAS_FRAMES }, (_, column) =>",
      "(_rowValue, row) => Array.from({ length: FLIGHT_ATLAS_FRAMES }, (_columnValue, column) =>"
    ],
    [
      "let sprite = pool[used];",
      "let sprite = pool.at(used);"
    ]
  ],
  "src/store/game-store.ts": [
    [
      "        const [command, ...remaining] = current.placementQueue;\n        if (command === undefined) return;",
      "        const command = current.placementQueue.at(0);\n        if (command === undefined) return;\n        const remaining = current.placementQueue.slice(1);"
    ]
  ],
  "src/worker/resolution-client.ts": [
    [
      "          if (event.data.type === \"resolved\") deliver(event.data);",
      "          // Worker messages cross a runtime boundary; the static reply union is not a runtime validator.\n          // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- Retain the unknown-discriminant guard; revalidate if a runtime protocol parser is introduced.\n          if (event.data.type === \"resolved\") deliver(event.data);"
    ]
  ],
  "src/worker/resolution-scheduler.ts": [
    [
      "        if (checkpoint === undefined) {\n          checkpoint = { search: this.createSearch(request.startState, request.targetSlotId), visited: 0 };\n        }",
      "        checkpoint ??= { search: this.createSearch(request.startState, request.targetSlotId), visited: 0 };"
    ]
  ],
  "src/game/resolver.test.ts": [
    [
      "    const expectedPlates: Partial<Record<SlotId, CakeTypeId[]>> = expected;\n    for (const slot of result.state.slots) {\n      const expectedFlavors = expectedPlates[slot.id];\n      if (expectedFlavors !== undefined) {\n        expect(cakeTypesAt(result.state, slot.id).sort()).toEqual([...expectedFlavors].sort());\n      }\n    }",
      "    // The fixture declares the slots to check; assert each declared expectation, including missing slots.\n    for (const [slotId, expectedFlavors] of Object.entries(expected)) {\n      expect(cakeTypesAt(result.state, slotId as SlotId).sort()).toEqual([...expectedFlavors].sort());\n    }"
    ]
  ],
  "src/game/transfers.test.ts": [
    [
      "            if (candidate === null) {\n              expect(leftMatching + leftOther).toBe(6);\n              expect(rightMatching + rightOther).toBe(6);\n              continue;\n            }",
      "            expect(candidate !== null || leftMatching + leftOther === 6).toBe(true);\n            expect(candidate !== null || rightMatching + rightOther === 6).toBe(true);\n            if (candidate === null) continue;"
    ]
  ],
  "src/game/tray-survival-comparison.test.ts": [
    [
      "      if (result.status === \"certified\") {\n        expect(result.certificate?.status).toBe(\"solvable\");\n        expect(survives(replacement, \"planning\", seed)).toBe(true);\n      }",
      "      if (result.status === \"certified\") {\n        // Only a certified result promises a solvable certificate and witness.\n        // eslint-disable-next-line vitest/no-conditional-expect -- Exhaustive comparison also covers fallback and budget exhaustion.\n        expect(result.certificate?.status).toBe(\"solvable\");\n        // eslint-disable-next-line vitest/no-conditional-expect -- Planning success is the certified branch invariant.\n        expect(survives(replacement, \"planning\", seed)).toBe(true);\n      }"
    ]
  ],
  "src/game/tray-survival.test.ts": [
    [
      "          if (result.status === \"solvable\") expect(replay(game, result.witness)).toMatchObject({ tray: [], status: \"playing\" });",
      "          if (result.status === \"solvable\") {\n            // eslint-disable-next-line vitest/no-conditional-expect -- The exhaustive reference assertion above also verifies unsolvable cases; only solvable results carry a witness.\n            expect(replay(game, result.witness)).toMatchObject({ tray: [], status: \"playing\" });\n          }"
    ]
  ],
  "src/presentation/cake-geometry.test.ts": [
    [
      "      for (const segment of groupCakeSegments(sectors)) {",
      "      const segments = groupCakeSegments(sectors);\n      for (const segment of segments) {"
    ],
    [
      "        if (segment.count !== SECTOR_COUNT) {\n          expect(sectors[(segment.startIndex + SECTOR_COUNT - 1) % SECTOR_COUNT]).not.toBe(segment.flavor);\n          expect(sectors[(segment.startIndex + segment.count) % SECTOR_COUNT]).not.toBe(segment.flavor);\n        }\n      }",
      "      }\n      for (const segment of segments.filter(segment => segment.count !== SECTOR_COUNT)) {\n        expect(sectors[(segment.startIndex + SECTOR_COUNT - 1) % SECTOR_COUNT]).not.toBe(segment.flavor);\n        expect(sectors[(segment.startIndex + segment.count) % SECTOR_COUNT]).not.toBe(segment.flavor);\n      }"
    ]
  ],
  "src/presentation/camera.test.ts": [
    [
      "      if (slot.column < 3) {\n        const right = getCellPolygon(getBoardPosition(slot.row, slot.column + 1));\n        expect(corners[1]).toEqual(right[0]);\n        expect(corners[2]).toEqual(right[3]);\n      }\n      if (slot.row < 4) {\n        const below = getCellPolygon(getBoardPosition(slot.row + 1, slot.column));\n        expect(corners[2]).toEqual(below[1]);\n        expect(corners[3]).toEqual(below[0]);\n      }\n",
      ""
    ],
    [
      "    for (const slot of SLOT_LAYOUT) {\n      const corners = getCellPolygon(getSlotWorldPosition(slot.id));\n      expect(getCellTarget",
      "    for (const slot of SLOT_LAYOUT.filter(slot => slot.column < 3)) {\n      const corners = getCellPolygon(getSlotWorldPosition(slot.id));\n      const right = getCellPolygon(getBoardPosition(slot.row, slot.column + 1));\n      expect(corners[1]).toEqual(right[0]);\n      expect(corners[2]).toEqual(right[3]);\n    }\n    for (const slot of SLOT_LAYOUT.filter(slot => slot.row < 4)) {\n      const corners = getCellPolygon(getSlotWorldPosition(slot.id));\n      const below = getCellPolygon(getBoardPosition(slot.row + 1, slot.column));\n      expect(corners[2]).toEqual(below[1]);\n      expect(corners[3]).toEqual(below[0]);\n    }\n    for (const slot of SLOT_LAYOUT) {\n      const corners = getCellPolygon(getSlotWorldPosition(slot.id));\n      expect(getCellTarget"
    ]
  ],
  "src/game/resolution-search.test.ts": [
    [
      "            const target = before.slots.find((slot) => slot.id === event.targetSlotId);\n            if (source === undefined || target === undefined || target.plate === null) throw new Error(\"Missing transfer endpoint\");\n            expect(adjacent(source, target)).toBe(true);\n            expect(flavorCount(source, event.cakeTypeId)).toBeGreaterThanOrEqual(event.sliceCount);\n            expect(flavorCount(target, event.cakeTypeId)).toBeGreaterThan(0);\n            const received = (transferred.get(target.id) ?? 0) + event.sliceCount;\n            transferred.set(target.id, received);\n            expect(target.plate.slices.length + received).toBeLessThanOrEqual(6);",
      "            const transferTarget = before.slots.find((slot) => slot.id === event.targetSlotId);\n            if (source === undefined || transferTarget === undefined || transferTarget.plate === null) throw new Error(\"Missing transfer endpoint\");\n            expect(adjacent(source, transferTarget)).toBe(true);\n            expect(flavorCount(source, event.cakeTypeId)).toBeGreaterThanOrEqual(event.sliceCount);\n            expect(flavorCount(transferTarget, event.cakeTypeId)).toBeGreaterThan(0);\n            const received = (transferred.get(transferTarget.id) ?? 0) + event.sliceCount;\n            transferred.set(transferTarget.id, received);\n            expect(transferTarget.plate.slices.length + received).toBeLessThanOrEqual(6);"
    ]
  ],
  "src/presentation/board-view.test.ts": [
    [
      "wedges.map(({ flavor, start }) => [flavor, normalizeAngle(start)])",
      "wedges.map(({ flavor, start: startAngle }) => [flavor, normalizeAngle(startAngle)])"
    ]
  ],
  "src/components/HudScores.test.tsx": [
    [
      "import { buildHudScoresMarkup, HudScores } from \"./HudScores\";",
      "import { HudScores } from \"./HudScores\";\nimport { buildHudScoresMarkup } from \"./hud-scores-markup\";"
    ]
  ],
  "src/components/Plate.test.tsx": [
    [
      "import { PlateScene, platePreviewSource } from \"./Plate\";",
      "import { PlateScene } from \"./PlateScene\";\nimport { platePreviewSource } from \"./plate-preview-source\";"
    ]
  ],
  "eslint.config.mjs": [
    [
      "    name: \"cake/typescript-projects\",\n    files: typeScriptFiles,\n    languageOptions: {\n      parserOptions: {\n        project: [\"./tsconfig.app.json\", \"./tsconfig.node.json\"],\n        tsconfigRootDir: rootDirectory,\n      },\n    },\n  },",
      "    name: \"cake/typescript-app-project\",\n    files: applicationFiles,\n    languageOptions: { parserOptions: { project: \"./tsconfig.app.json\", tsconfigRootDir: rootDirectory } },\n  },\n  {\n    name: \"cake/typescript-node-project\",\n    files: nodeTypeScriptFiles,\n    languageOptions: { parserOptions: { project: \"./tsconfig.node.json\", tsconfigRootDir: rootDirectory } },\n  },"
    ],
    [
      "          project: [\n            fileURLToPath(new URL(\"./tsconfig.app.json\", import.meta.url)),\n            fileURLToPath(new URL(\"./tsconfig.node.json\", import.meta.url)),\n          ],",
      "          project: fileURLToPath(new URL(\"./tsconfig.json\", import.meta.url)),"
    ],
    [
      "      eqeqeq: \"error\",",
      "      // Deliberate nullish comparisons cover null and undefined; other comparisons are strict.\n      eqeqeq: [\"error\", \"always\", { null: \"ignore\" }],"
    ],
    [
      "  {\n    name: \"cake/react-correctness\",",
      "  {\n    name: \"cake/lazy-pixi-entrypoint\",\n    files: [\"src/components/PixiBoard.tsx\"],\n    rules: {\n      // React.lazy consumes the module default; preserve its existing host contract.\n      \"import-x/no-default-export\": \"off\",\n    },\n  },\n  {\n    name: \"cake/react-correctness\","
    ],
    [
      "  ...forFiles(prettier, lintedFiles),",
      "  ...forFiles(prettier, lintedFiles),\n  {\n    name: \"cake/explicit-blocks\",\n    files: lintedFiles,\n    // The all-braces variant is compatible with Prettier; restore the explicit-block policy.\n    rules: { curly: [\"warn\", \"all\"] },\n  },"
    ]
  ]
};
function read(path) { return fs.readFileSync(path,"utf8"); }
function write(path,content) { fs.writeFileSync(path,content); }
for(const [path,replacements] of Object.entries(patches)) {
  let content = read(path);
  for(const [oldText,newText] of replacements) {
    assert.ok(content.includes(oldText), "Missing exact source in "+path+": "+oldText.slice(0,100));
    content=content.split(oldText).join(newText);
  }
  write(path,content);
}
const hud=read("src/components/HudScores.tsx");
const typeStart=hud.indexOf("type HudScoresProps");
const wrapperStart=hud.indexOf("export function HudScores(");
const helperStart=hud.indexOf("/** Pure JSX");
assert.ok(typeStart>=0 && wrapperStart>=0 && helperStart>=0);
write("src/components/hud-scores-markup.tsx",'import type { CSSProperties } from "react";\n\nexport '+hud.slice(typeStart,wrapperStart)+hud.slice(helperStart));
write("src/components/HudScores.tsx",'import { buildHudScoresMarkup, type HudScoresProps } from "./hud-scores-markup";\nimport { useCommitCount } from "./use-commit-count";\n\n'+hud.slice(wrapperStart,helperStart).trimEnd()+"\n");
const plate=read("src/components/Plate.tsx");
const sceneStart=plate.indexOf("type PlateSceneProps");
const previewStart=plate.indexOf("// Tray and game-over art");
const plateStart=plate.indexOf("export const Plate =");
assert.ok(sceneStart>=0 && previewStart>=0 && plateStart>=0);
write("src/components/PlateScene.tsx","import { useCommitCount } from \"./use-commit-count\";\nimport { GAME_CONFIG } from \"../game/config\";\nimport { isCompletePlate } from \"../game/completion\";\nimport type { Plate as PlateType } from \"../game/types\";\nimport { CAKE_HEIGHT, visibleSectors } from \"../presentation/cake-geometry\";\nimport type { ObjectProjection } from \"../presentation/camera\";\nimport { sortSlicesByType } from \"../presentation/plate-geometry\";\nimport { CakeBody } from \"./CakeBody\";\nimport { COMPLETION_FACE_SHAPES } from \"../presentation/cake-details\";\nimport { SvgArtShapes } from \"./SvgArtShapes\";\nimport { PlateArt } from \"./PlateArt\";\nimport { useCakeRotation, useSectorMotionProgress } from \"./use-cake-motion\";\nimport { interpolateSectorOffsets, type SectorMotion } from \"../presentation/sector-motion\";\n\n"+plate.slice(sceneStart,previewStart).trimEnd()+"\n");
write("src/components/plate-preview-source.tsx","import { renderToStaticMarkup } from \"react-dom/server\";\nimport { debugCount } from \"../lib/performance-debug\";\nimport { beginMeasure, endMeasure, recordGauge } from \"../lib/performance-recorder\";\nimport type { Plate as PlateType } from \"../game/types\";\nimport { CENTER_WORLD_POSITION, createObjectProjection } from \"../presentation/camera\";\nimport { sortSlicesByType } from \"../presentation/plate-geometry\";\nimport { PlateScene } from \"./PlateScene\";\n\n"+plate.slice(previewStart,plateStart).replace("const previewProjection =","export const previewProjection =").trimEnd()+"\n");
write("src/components/Plate.tsx","import { memo } from \"react\";\nimport { diagnostics } from \"../lib/diagnostics\";\nimport type { Plate as PlateType } from \"../game/types\";\nimport { PlateScene } from \"./PlateScene\";\nimport { platePreviewSource, previewProjection } from \"./plate-preview-source\";\nimport { useCommitCount } from \"./use-commit-count\";\n\n"+plate.slice(plateStart).replace("memo(function Plate(","memo(function PlateComponent("));
