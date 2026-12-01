# Connected cake activation

A placement can act as a catalyst: connected existing plates can transfer without the new plate donating or receiving slices. This is intentional under the existing resolution contract.

A single 340 ms presentation beat precedes the first transfer. The board shows the exact pre-transfer state and the score does not advance. For each flavor that actually transfers in the certified plan, a breadth-first traversal of the matching orthogonal component traces activation from the incoming slot. Each hop receives a colored ring with the original stagger (up to 65 ms per hop, capped at 190 ms total). Rings last 280 ms, with a quick onset and a long opacity fade. The same overlay stays mounted during the first rotation beat so the last rings can finish without being cut off. No extra presentation time is added. Disconnected plates and unused flavors do not pulse. Multiple flavors use concentric rings. Subsequent rotation, transfer, clear and settle beats are unchanged. Clear-only and no-transfer placements do not acquire a new beat. Reduced motion skips presentation as before.

The same HTML/CSS overlay works above shared SVG, split SVG and Pixi. It adds no filters, SVG scene, canvas or idle animation loop. It is aria-hidden and cannot intercept hit targets. The screen-reader status describes activation. The resolver, worker cache, scores, persistence and undo contracts are unchanged.

## Redmi feedback (Pixi experiment)

Normal browsing: immediately black. Incognito: game can be visible and playable, but intermittent black frames and partially visible UI (e.g. only tray) persist. Combined with the no-board test, switching the board renderer alone has not resolved the problem. This does not establish whether site state, browser context, shared background/HUD/tray, compositor, viewport sync or another issue is responsible. Further component isolation and a static-page negative control are separate work, not part of the activation feature.

## Demand-driven activation experiment

For an actual matching placement, connectivity feedback now starts while the exact worker resolves the move. The preview marks potential origin-connected flavors with at least one matching neighbor; it is not a claim that every marked plate will transfer. The first rotation waits for the exact result and remaining activation window (340 ms from placement), with the original 280 ms ring fade continuing into rotation. Slow searches may outlast the highlight; the placed board remains visible while pending. Reduced motion skips feedback timing. No resolver or score rule is changed. See [performance batch](performance/evidence/2026-12-01-demand-driven.md).
