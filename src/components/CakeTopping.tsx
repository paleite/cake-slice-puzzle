import { diagnostics } from "../lib/diagnostics";
import type { CakeTypeId } from "../game/types";
import { TOPPING_SHAPES } from "../presentation/cake-details";
import { SvgArtShapes } from "./SvgArtShapes";

export function CakeTopping({ flavor, uid }: { flavor: CakeTypeId; uid: string }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="1.2" cy="2.1" rx="5.6" ry="3.1" fill={diagnostics.noGradients ? "#784139" : `url(#${uid}-topping-shadow)`} opacity={diagnostics.noGradients ? ".18" : undefined} />
      <SvgArtShapes shapes={TOPPING_SHAPES[flavor]}/>
    </g>
  );
}
