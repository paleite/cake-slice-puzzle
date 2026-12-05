import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { buildHudScoresMarkup } from "./hud-scores-markup";
import { HudScores } from "./HudScores";

type ElementProps = { children?: ReactNode; className?: string };

function children(element: ReactElement<ElementProps>) {
  // These assertions inspect the component's direct JSX children, not React's
  // flattened child collection (which rewrites keys).
  const directChildren = element.props.children;
  const candidates: readonly unknown[] = Array.isArray(directChildren)
    ? directChildren
    : [directChildren];
  return candidates.filter((child): child is ReactElement<ElementProps> =>
    isValidElement<ElementProps>(child));
}

describe("HUD score identity", () => {
  it("keeps stable layout parents and separate animation identities when score equals best", () => {
    for (const [score, highScore] of [[600, 600], [700, 700], [800, 800], [600, 800], [0, 800]]) {
      const tree = buildHudScoresMarkup({ score, highScore, newRecord: score === highScore });
      const [scoreLine, bestLine] = children(tree);
      expect(scoreLine.props.className).toBe("hud__score-line");
      expect(bestLine.props.className).toBe("hud__record-line");
      const currentScore = children(scoreLine).find((child) => child.props.className === "hud__value");
      const best = children(bestLine)[0];
      expect(currentScore?.key).toBe(`score:${score}`);
      expect(best.key).toBe(`best:${highScore}`);
      expect(currentScore?.key).not.toBe(best.key);
      expect(currentScore?.props.children).toBe(score.toLocaleString());
      expect(children(best).at(-1)?.props.children).toBe(highScore.toLocaleString());
    }
  });

  it("renders only one current-score element and one best capsule at each score", () => {
    for (const score of [600, 700, 800, 1000, Number.MAX_SAFE_INTEGER]) {
      const markup = renderToStaticMarkup(<HudScores score={score} highScore={score} newRecord />);
      expect(markup.match(/class="hud__value"/g)).toHaveLength(1);
      expect(markup.match(/class="hud__record hud__record--new"/g)).toHaveLength(1);
      expect(markup).toContain(score.toLocaleString());
    }
  });
});
