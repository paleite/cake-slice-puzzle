import { useEffect, useRef, useState } from "react";
import { Application } from "pixi.js";
import { diagnostics } from "../lib/diagnostics";
import { BOARD_VIEWBOX } from "../presentation/camera";
import type { BoardView } from "../presentation/board-view";
import type { Presentation } from "../presentation/model";
import { prefersReducedMotion } from "../presentation/motion";
import { getBeatDurationMs } from "../presentation/timing";
import { createPixiBoardArt, drawPixiBoard } from "../presentation/pixi-board-art";
import type { SlotId } from "../game/types";

type Renderer = Readonly<{ application: Application; art: ReturnType<typeof createPixiBoardArt> }>;

export default function PixiBoard({ view, presentation, onReadyChange }: {
  view: BoardView;
  presentation: Presentation | null;
  onReadyChange: (ready: boolean) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [renderer, setRenderer] = useState<Renderer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const previousRotations = useRef<ReadonlyMap<SlotId, number>>(new Map());

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return;
    const application = new Application();
    let disposed = false;
    let initialized = false;
    let observer: ResizeObserver | undefined;
    let contextLost: ((event: Event) => void) | undefined;

    const destroy = () => {
      if (!initialized) return;
      initialized = false;
      observer?.disconnect();
      if (contextLost !== undefined) application.canvas.removeEventListener("webglcontextlost", contextLost);
      application.destroy({ removeView: true }, { children: true });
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
        if (disposed) { destroy(); return; }

        const art = createPixiBoardArt();
        application.stage.addChild(art.root);
        host.appendChild(application.canvas);
        contextLost = (event) => {
          event.preventDefault();
          setError("WebGL context lost. Reload to retry the Pixi experiment.");
          setRenderer(null);
          onReadyChange(false);
          observer?.disconnect();
        };
        application.canvas.addEventListener("webglcontextlost", contextLost);
        const resize = () => {
          if (disposed || !initialized) return;
          const width = Math.max(1, host.clientWidth);
          const height = Math.max(1, host.clientHeight);
          application.renderer.resize(width, height);
          application.stage.scale.set(width / BOARD_VIEWBOX.width, height / BOARD_VIEWBOX.height);
          application.render();
        };
        observer = new ResizeObserver(resize);
        observer.observe(host);
        resize();
        setRenderer({ application, art });
      } catch (reason) {
        if (!disposed) {
          setError(reason instanceof Error ? reason.message : String(reason));
          onReadyChange(false);
        }
        destroy();
      }
    };
    void initialize();
    return () => { disposed = true; destroy(); };
  }, [onReadyChange]);

  useEffect(() => {
    if (renderer === null) return;
    const duration = presentation === null ? 0 : getBeatDurationMs(presentation);
    const reduced = prefersReducedMotion();
    const previous = previousRotations.current;
    const started = performance.now();
    let frame = 0;
    let cancelled = false;

    function render(now: number) {
      if (cancelled || renderer === null) return;
      const elapsed = reduced ? duration : Math.min(duration, now - started);
      try {
        drawPixiBoard(renderer.art, view, presentation, elapsed, duration, previous, reduced);
        renderer.application.render();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
        onReadyChange(false);
        return;
      }
      if (now === started) onReadyChange(true);
      if (elapsed < duration) frame = requestAnimationFrame(render);
      else previousRotations.current = view.plateRotations;
    }
    render(started);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      previousRotations.current = view.plateRotations;
    };
  }, [renderer, view, presentation, onReadyChange]);

  return (
    <>
      <div ref={hostRef} className="board-pixi" data-state={error !== null ? "failed" : renderer === null ? "loading" : "ready"} aria-hidden="true"/>
      {error !== null ? (
        <div className="board-diagnostic-placeholder" role="alert">PixiJS could not render: {error}</div>
      ) : renderer === null ? (
        <div className="board-diagnostic-placeholder" role="status">Initializing WebGL…</div>
      ) : null}
    </>
  );
}
