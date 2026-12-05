import { buildHudScoresMarkup, type HudScoresProps } from "./hud-scores-markup";
import { useCommitCount } from "./use-commit-count";

export function HudScores(props: HudScoresProps) {
  useCommitCount("HudScores");
  return buildHudScoresMarkup(props);
}
