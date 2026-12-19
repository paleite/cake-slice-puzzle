import { type CSSProperties,useState } from "react";

import bombAsset from "../assets/cake/bomb.svg";
import logoAsset from "../assets/cake-slice-puzzle-semantic.svg";
import { bombInventory, CHARGES_PER_BOMB, MAX_BOMBS } from "../game/bombs";
import { GAME_CONFIG } from "../game/config";
import { CAKE_TYPES, type Plate as PlateType } from "../game/types";
import { diagnostics } from "../lib/diagnostics";
import { requestFactoryReset } from "../lib/factory-reset";
import { BOARD_VIEWBOX } from "../presentation/camera";
import { buildHudView } from "../presentation/hud-view";
import { useGameStore } from "../store/game-store";
import { rejectionMessage } from "../store/placement-queue";
import { GameBoard } from "./GameBoard";
import { HudScores } from "./HudScores";
import { PerformanceTracking } from "./PerformanceTracking";
import { Plate } from "./Plate";
import { Tray } from "./Tray";
import { useCommitCount } from "./use-commit-count";
import { usePresentationDriver } from "./use-presentation-driver";

const HERO_PLATE: PlateType = {
  id: "hero",
  slices: CAKE_TYPES.slice(0, GAME_CONFIG.plateCapacity).map((cakeTypeId) => ({ cakeTypeId })),
};

export function GameScreen() {
  useCommitCount("GameScreen");
  usePresentationDriver();
  const [menuOpen, setMenuOpen] = useState(false);
  const bombCharges = useGameStore((state) => state.game.bombCharges);
  const bombArmed = useGameStore((state) => state.bombArmed);
  const toggleBomb = useGameStore((state) => state.toggleBomb);
  const { bombs, charges } = bombInventory({ bombCharges });
  const score = useGameStore((state) => state.game.score);
  const highScore = useGameStore((state) => state.highScore);
  const highScoreBeforePlacement = useGameStore((state) => state.highScoreBeforePlacement);
  const cakesCleared = useGameStore((state) => state.game.cakesCleared);
  const status = useGameStore((state) => state.game.status);
  const lastEvents = useGameStore((state) => state.lastEvents);
  const presentation = useGameStore((state) => state.presentation);
  const pending = useGameStore((state) => state.pendingPlacement !== null);
  const placementQueue = useGameStore((state) => state.placementQueue);
  const placementRejections = useGameStore((state) => state.placementRejections);
  const historyLength = useGameStore((state) => state.history.length);
  const undo = useGameStore((state) => state.undo);
  const restart = useGameStore((state) => state.restart);
  const factoryReset = useGameStore((state) => state.factoryReset);
  const canUndo = historyLength > 0 && presentation === null && !pending && placementQueue.length === 0;

  const hud = buildHudView({ score, cakesCleared, status }, presentation, lastEvents);

  const visibleHighScore = presentation === null
    ? highScore
    : Math.max(highScoreBeforePlacement, hud.score);
  const newRecord = lastEvents.some((event) => event.type === "clear")
    && visibleHighScore > highScoreBeforePlacement;

  return (
    <main className="game-shell">
      <div className="game-layout" style={{ "--board-aspect": BOARD_VIEWBOX.width / BOARD_VIEWBOX.height } as CSSProperties}>
        {diagnostics.noHud ? <div className="diagnostic-hud-placeholder" aria-hidden="true"/> : <header className="hud">
          <img className="hud__logo" src={logoAsset} alt="Cake Slice Puzzle" draggable={false} />
          <HudScores score={hud.score} highScore={visibleHighScore} newRecord={newRecord} />
          <div className="hud__actions">
            <button type="button" className="hud__control bomb-control" aria-pressed={bombArmed}
              aria-label={`${bombs} of ${MAX_BOMBS} bombs; ${bombs === MAX_BOMBS ? CHARGES_PER_BOMB : charges} of ${CHARGES_PER_BOMB} charges. Select bomb`}
              disabled={bombs === 0 || status !== "playing" || pending || presentation !== null || placementQueue.length > 0}
              onClick={toggleBomb}>
              <span className="bomb-control__inventory" aria-hidden="true">
                {Array.from({ length: MAX_BOMBS }, (_, index) => <img key={index} src={bombAsset} alt="" className={index < bombs ? "bomb-control__ready" : "bomb-control__empty"} draggable={false}/>) }
              </span>
              <span className="bomb-control__charges" aria-hidden="true">
                {Array.from({ length: CHARGES_PER_BOMB }, (_, index) => <span key={index} data-filled={index < charges || bombs === MAX_BOMBS}/>) }
              </span>
            </button>
            <button
              type="button"
              className="hud__control"
              onClick={undo}
              disabled={!canUndo}
              aria-label="Undo last move"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 14 4 9l5-5M4 9h10a5.5 5.5 0 0 1 0 11h-3" />
              </svg>
            </button>
            <button
              type="button"
              className="hud__control"
              aria-label="Settings"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.73v.5a2 2 0 0 1-1 1.73l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.73v-.5a2 2 0 0 1 1-1.73l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </button>
          </div>
          {menuOpen && (
            <div className="game-menu" aria-label="Game settings">
              <details>
                <summary>How to play</summary>
                <p>Select a plate, then tap an empty slot. While cakes are moving, you can queue the remaining plates, even for a slot that is about to become empty. Numbered marks show the order. A slot that is still occupied when its turn arrives releases the queued plate. Build complete cakes of six matching slices. New flavors unlock as you complete cakes, up to eight flavors. Double clears earn one bomb charge, triples earn three, and larger combos earn five. Ten charges earn a bomb (maximum one). Select a bomb and tap a slot to destroy it and its orthogonal neighbors before the board fills. Destroyed plates do not score. An entirely full board still ends the game. Placing a plate highlights potentially activated connected matching cakes. The exact resolution determines which slices move, so nearby cakes can merge even when your new plate stays in place.</p>
              </details>
              <button
                type="button"
                onClick={() => {
                  restart();
                  setMenuOpen(false);
                }}
              >
                Restart game
              </button>
              <PerformanceTracking />
              <a href={diagnostics.debug ? "?diagnostics=1&debug=1" : "?diagnostics=1"}>Rendering options</a>
              <button type="button" className="game-menu__destructive" onClick={() => { if (requestFactoryReset(factoryReset)) { setMenuOpen(false); } }}>Factory reset</button>
              <button type="button" onClick={() => setMenuOpen(false)}>Close</button>
            </div>
          )}
        </header>}

        <div className="visually-hidden" role="status">{placementQueue.length > 0 ? `${placementQueue.length} queued placement${placementQueue.length === 1 ? "" : "s"}. ` : ""}{pending ? "Activating matching cakes and resolving placement…" : bombArmed ? "Bomb selected. Choose a slot to detonate." : hud.message}</div>
        <div className="board-frame">
          <GameBoard />
          {placementRejections.length > 0 && <div className="placement-rejections" role="status">
            {placementRejections.map(rejection => <span className="placement-rejection" key={rejection.command.id}>{rejectionMessage(rejection)}</span>)}
          </div>}
          {!diagnostics.noBoard && !pending && !diagnostics.noMotion && hud.combo !== null && (
            <div key={score} className="combo-celebration" data-tier={Math.min(hud.combo.count, 5)} aria-hidden="true">
              <div className="combo-celebration__burst" />
              <div className="combo-celebration__card">
                <span className="combo-celebration__stars">{Array.from({ length: Math.min(hud.combo.count, 5) }, () => "★").join(" ")}</span>
                <strong>{hud.combo.label}</strong>
                <span>+{hud.combo.points.toLocaleString()}</span>
              </div>
            </div>
          )}
        </div>
        {diagnostics.noTray ? <div className="diagnostic-tray-placeholder" aria-hidden="true"/> : <Tray />}
      </div>

      {!diagnostics.noHud && !diagnostics.noTray && hud.phase === "complete" && !pending && placementQueue.length === 0 && (
        <div className="game-over" role="dialog" aria-modal="true" aria-label="Game over">
          <div className="game-over__card">
            <div className="game-over__cake" aria-hidden="true"><Plate plate={HERO_PLATE} /></div>
            <span className="hud__eyebrow">Game over</span>
            <h1>{score.toLocaleString()}</h1>
            <p>High score: <strong>{highScore.toLocaleString()}</strong></p>
            <p>{cakesCleared} complete cakes cleared</p>
            <button type="button" onClick={restart}>Play again</button>
          </div>
        </div>
      )}
    </main>
  );
}
