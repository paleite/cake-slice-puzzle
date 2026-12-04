import { useCommitCount } from "./use-commit-count";
import type { CSSProperties } from "react";

type HudScoresProps = {
  score: number;
  highScore: number;
  newRecord: boolean;
};

export function HudScores(props: HudScoresProps) {
  useCommitCount("HudScores");
  return buildHudScoresMarkup(props);
}

/** Pure JSX construction; animation identity can be tested independently of hooks. */
export function buildHudScoresMarkup({ score, highScore, newRecord }: HudScoresProps) {
  const scoreText = score.toLocaleString();
  const bestText = highScore.toLocaleString();

  return (
    <div className="hud__scores">
      {/* Keep layout containers mounted; only animate their own keyed content.
          Current score and best score often have the same numeric value. */}
      <div className="hud__score-line">
        <span className="visually-hidden">Current score</span>
        <strong
          className="hud__value"
          key={`score:${score}`}
          style={{ "--score-characters": scoreText.length } as CSSProperties}
        >
          {scoreText}
        </strong>
      </div>
      <div className="hud__record-line">
        <div className={`hud__record${newRecord ? " hud__record--new" : ""}`} key={`best:${highScore}`}>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="hud__crown">
            <path d="m3 6 5 4 4-6 4 6 5-4-2.5 12h-13Z" fill="currentColor" stroke="#fff5d7" strokeWidth="1.2" strokeLinejoin="round" />
          </svg>
          <span className="hud__record-label">Best</span>
          <strong style={{ "--best-characters": bestText.length } as CSSProperties}>{bestText}</strong>
        </div>
      </div>
    </div>
  );
}
