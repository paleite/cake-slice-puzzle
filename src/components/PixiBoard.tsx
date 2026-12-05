import { Application } from "pixi.js";
import { useEffect, useRef, useState } from "react";

import type { SlotId } from "../game/types";
import { diagnostics } from "../lib/diagnostics";
import { isPageSuspended } from "../lib/page-lifecycle";
import { cancelOwnedFrame,debugCount, debugIssue, requestOwnedFrame } from "../lib/performance-debug";
import { beginMeasure, endMeasure, recordDuration, recordGauge, recordingId } from "../lib/performance-recorder";
import type { BoardView } from "../presentation/board-view";
import { BOARD_VIEWBOX } from "../presentation/camera";
import type { Presentation } from "../presentation/model";
import { prefersReducedMotion } from "../presentation/motion";
import { createPixiBoardArt, drawPixiBoard } from "../presentation/pixi-board-art";
import type { FlightSpriteArt } from "../presentation/pixi-flight-sprites";
import { getRotationDelta } from "../presentation/plate-geometry";
import { getBeatDurationMs } from "../presentation/timing";
import { useGameStore } from "../store/game-store";
import { useCommitCount } from "./use-commit-count";

type Renderer = Readonly<{ application: Application; art: ReturnType<typeof createPixiBoardArt>; usable: () => boolean }>;

export default function PixiBoard({ view, presentation, onReadyChange }: {
  view: BoardView;
  presentation: Presentation | null;
  onReadyChange: (ready: boolean) => void;
}) {
  useCommitCount("PixiBoard");
  const hostRef = useRef<HTMLDivElement>(null);
  const [renderer, setRenderer] = useState<Renderer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const previousRotationsRef = useRef<ReadonlyMap<SlotId, number>>(new Map());

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) { return; }
    const application = new Application();
    let disposed = false;
    // Disposal can occur during either await; re-read the lifecycle state at each continuation.
    const isDisposed = () => disposed;
    let initialized = false;
    let contextAvailable = true;
    let resumeResize: (() => void) | undefined;
    let observer: ResizeObserver | undefined;
    let contextLost: ((event: Event) => void) | undefined;
    let flightSprites: FlightSpriteArt | undefined;

    const destroy = () => {
      if (!initialized) { return; }
      initialized = false;
      observer?.disconnect();
      resumeResize = undefined;
      if (contextLost !== undefined) { application.canvas.removeEventListener("webglcontextlost", contextLost); }
      if (flightSprites !== undefined) {
        flightSprites.root.removeFromParent();
        flightSprites.destroy();
        flightSprites = undefined;
      }
      application.destroy({ removeView: true }, { children: true });
      debugCount("pixi.destroyed");
    };

    const initialize = async () => {
      try {
        await application.init({
          preference: "webgl",
          antialias: true,
          autoDensity: true,
          resolution: diagnostics.pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2),
          backgroundAlpha: 0,
          width: Math.max(1, host.clientWidth),
          height: Math.max(1, host.clientHeight),
          autoStart: false,
          sharedTicker: false,
        });
        initialized = true;
        debugCount("pixi.initialized");
        if (isDisposed()) { destroy(); return; }

        if (diagnostics.flightSprites) {
          try {
            const { loadFlightSpriteArt } = await import("../presentation/pixi-flight-sprites");
            const loaded = await loadFlightSpriteArt();
            if (isDisposed()) { loaded.destroy(); return; }
            flightSprites = loaded;
            debugCount("pixi.flightAtlasLoaded");
          } catch (reason) {
            debugIssue("FLIGHT_ATLAS_FAILED", String(reason));
          }
        }
        if (isDisposed()) { destroy(); return; }
        const art = createPixiBoardArt(flightSprites);
        application.stage.addChild(art.root);
        // Publish exactly one canvas, after the application and retained art exist.
        host.replaceChildren(application.canvas);
        contextLost = (event) => {
          event.preventDefault();
          contextAvailable = false;
          debugIssue("WEBGL_CONTEXT_LOST", "Pixi WebGL context lost; reload to retry.");
          setError("WebGL context lost. Reload to retry.");
          setRenderer(null);
          onReadyChange(false);
          observer?.disconnect();
        };
        application.canvas.addEventListener("webglcontextlost", contextLost);
        let lastWidth = application.screen.width;
        let lastHeight = application.screen.height;
        application.stage.scale.set(lastWidth / BOARD_VIEWBOX.width, lastHeight / BOARD_VIEWBOX.height);
        const resize = () => {
          if (disposed || !initialized || !contextAvailable || isPageSuspended()) { return; }
          debugCount("pixi.resizeEvents");
          const width = Math.max(1, host.clientWidth);
          const height = Math.max(1, host.clientHeight);
          if (width === lastWidth && height === lastHeight) { return; }
          lastWidth = width;
          lastHeight = height;
          const resizeSpan = beginMeasure();
          application.renderer.resize(width, height);
          debugCount("pixi.resizes");
          application.stage.scale.set(width / BOARD_VIEWBOX.width, height / BOARD_VIEWBOX.height);
          application.render();
          endMeasure("pixi.resizeAndSubmit", resizeSpan);
          recordGauge("pixi.canvasPixels", application.canvas.width * application.canvas.height);
          debugCount("pixi.draws");
        };
        resumeResize = resize;
        observer = new ResizeObserver(resize);
        observer.observe(host);
        resize();
        recordGauge("pixi.canvasPixels", application.canvas.width * application.canvas.height);
        setRenderer({ application, art, usable: () => initialized && !disposed && contextAvailable });
      } catch (reason) {
        if (!disposed) {
          debugIssue("PIXI_INITIALIZATION_FAILED", String(reason));
          setError(reason instanceof Error ? reason.message : String(reason));
          onReadyChange(false);
        }
        destroy();
      }
    };
    let initializationStarted = false;
    function startIfVisible() {
      if (disposed || initializationStarted || isPageSuspended()) { return; }
      initializationStarted = true;
      void initialize();
    }
    function resumeResizeIfReady() {
      resumeResize?.();
    }
    document.addEventListener("visibilitychange", startIfVisible);
    window.addEventListener("pageshow", startIfVisible);
    document.addEventListener("visibilitychange", resumeResizeIfReady);
    window.addEventListener("pageshow", resumeResizeIfReady);
    startIfVisible();
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", startIfVisible);
      window.removeEventListener("pageshow", startIfVisible);
      document.removeEventListener("visibilitychange", resumeResizeIfReady);
      window.removeEventListener("pageshow", resumeResizeIfReady);
      destroy();
    };
  }, [onReadyChange]);

  useEffect(() => {
    if (renderer === null) { return; }
    const reduced = prefersReducedMotion();
    const previous = previousRotationsRef.current;
    const rotates = (presentation?.phase === "rotate" || presentation?.phase === "settle") &&
      view.slots.some(slot => Math.abs(getRotationDelta(previous.get(slot.id) ?? 0, view.plateRotations.get(slot.id) ?? 0)) > .001);
    const animated = rotates || view.sectorMotions.size > 0 || view.flights.length > 0 || view.clearingSlotIds.size > 0;
    const duration = animated && presentation !== null ? getBeatDurationMs(presentation) : 0;
    const started = performance.now();
    let frame = 0;
    let cancelled = false;
    let lastFrame: number | null = null;
    let frameRecordingId: number | null = null;

    function render(now: number) {
      if (cancelled || renderer === null || !renderer.usable() || isPageSuspended()) { return; }
      const elapsed = reduced ? duration : Math.min(duration, now - started);
      const id = recordingId();
      if (id !== null) {
        if (id === frameRecordingId && lastFrame !== null && animated) { recordDuration("pixi.animationFrameGap", now - lastFrame, id); }
        lastFrame = now;
        frameRecordingId = id;
      }
      try {
        const geometrySpan = beginMeasure();
        const dirty = drawPixiBoard(renderer.art, view, presentation, elapsed, duration, previous, reduced);
        endMeasure("pixi.prepareFrame", geometrySpan);
        if (dirty) {
          const submitSpan = beginMeasure();
          renderer.application.render();
          endMeasure("pixi.submitFrame", submitSpan);
          debugCount("pixi.draws");
        } else { debugCount("pixi.unchangedFrames"); }
      } catch (reason) {
        debugIssue("PIXI_RENDER_FAILED", String(reason));
        setError(reason instanceof Error ? reason.message : String(reason));
        onReadyChange(false);
        return;
      }
      onReadyChange(true);
      if (elapsed < duration) { frame = requestOwnedFrame(render); }
      else { previousRotationsRef.current = view.plateRotations; }
    }
    function visibility() {
      cancelOwnedFrame(frame);
      if (!isPageSuspended() && useGameStore.getState().presentation === presentation) { frame = requestOwnedFrame(render); }
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", visibility);
    window.addEventListener("pageshow", visibility);
    // Canvas draws and renderer errors occur at a frame boundary, not during
    // React's effect setup. The owner cancels even the first scheduled frame.
    if (!isPageSuspended()) { frame = requestOwnedFrame(render); }
    return () => {
      cancelled = true;
      cancelOwnedFrame(frame);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", visibility);
      window.removeEventListener("pageshow", visibility);
      previousRotationsRef.current = view.plateRotations;
    };
  }, [renderer, view, presentation, onReadyChange]);

  return (
    <>
      <div ref={hostRef} className="board-pixi" data-state={error !== null ? "failed" : renderer === null ? "loading" : "ready"} aria-hidden="true"/>
      {error !== null ? (
        <div className="board-diagnostic-placeholder" role="alert"><span>Could not render the game: {error}</span><a href="?profile=legacy">Try previous rendering</a></div>
      ) : renderer === null ? (
        <div className="board-diagnostic-placeholder" role="status">Initializing WebGL…</div>
      ) : null}
    </>
  );
}
