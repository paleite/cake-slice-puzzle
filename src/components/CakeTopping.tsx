import { diagnostics } from "../lib/diagnostics";
import type { CakeTypeId } from "../game/types";

const BLUEBERRY_CLUSTER = [
  { id: "left", x: -3.2, y: -2.5 },
  { id: "right", x: 3, y: -3.7 },
  { id: "front", x: 0, y: 2 },
] as const;

export function CakeTopping({ flavor, uid }: { flavor: CakeTypeId; uid: string }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="1.2" cy="2.1" rx="5.6" ry="3.1" fill={diagnostics.noGradients ? "#784139" : `url(#${uid}-topping-shadow)`} opacity={diagnostics.noGradients ? ".18" : undefined} />
      {flavor === "strawberry" && (
        <>
          <path d="M-4.5-2C-8-7-3-9 0-6.5C4-10 8-5 4.5-1L0 5Z" fill="#d95069" stroke="#a84d58" strokeWidth=".65" />
          <path d="M-4-6-5-8-1-7 0-10 2-7 5-8 4-6 0-4.5Z" fill="#65985c" />
          <path d="M-4-4Q-5-2-2-1" stroke="#ffb6c2" strokeWidth="1" fill="none" />
          <g fill="#fff0bf"><circle cx="-2.1" cy="-3.7" r=".6"/><circle cx="2.2" cy="-3" r=".6"/><circle cy=".3" r=".6"/></g>
        </>
      )}
      {flavor === "mint" && (
        <>
          <path d="M0 3Q-9-1-7-7Q0-10 0 3Z" fill="#4b9b65" stroke="#397c50" strokeWidth=".65" />
          <path d="M0 3Q0-9 7-8Q11-2 0 3Z" fill="#76b982" stroke="#397c50" strokeWidth=".65" />
          <path d="M-5-5 0 3 5-5" stroke="#c4eeb6" strokeWidth=".75" fill="none" />
        </>
      )}
      {flavor === "blueberry" && (
        <g>
          {BLUEBERRY_CLUSTER.map(({ id, x, y }) => (
            <g key={id} transform={`translate(${x} ${y})`}>
              <circle r="3.5" fill="#5967af" stroke="#47477d" strokeWidth=".6" />
              <path d="m-1.6-1 1.6.7 1.4-1-.4 1.6.9 1.2-1.7-.4-1.3.7.3-1.5Z" fill="#aeb8eb"/>
              <circle cx="-1.3" cy="-1.8" r=".65" fill="#d9e2ff"/>
            </g>
          ))}
        </g>
      )}
      {flavor === "lemon" && (
        <>
          <path d="M-6 2A6 6 0 0 1 6 2Z" fill="#fff5b0" stroke="#b18a39" strokeWidth=".8"/>
          <path d="M-4.7 1A4.7 4.7 0 0 1 4.7 1Z" fill="#f6ce45"/>
          <path d="M0 1v-4.7M0 1l-3.4-3.1M0 1l3.4-3.1" stroke="#fff8ce" strokeWidth=".8"/>
        </>
      )}
      {flavor === "orange" && (
        <>
          <ellipse cy="-1" rx="5.7" ry="4.5" fill="#f9b363" stroke="#ba743a" strokeWidth=".75"/>
          <ellipse cy="-1.2" rx="4.5" ry="3.4" fill="#ed8b32" stroke="#ffe2a0" strokeWidth=".8"/>
          <path d="M0-4.5V2.2M-4-3 4 1M-4 1 4-3" stroke="#ffe6b0" strokeWidth=".75"/>
          <path d="M0-5Q2-8 5-7L3-4Z" fill="#66975a"/>
        </>
      )}
      {flavor === "chocolate" && (
        <g transform="rotate(13)">
          <rect x="-5.3" y="-6" width="10.6" height="9" rx="1.2" fill="#6e4335" stroke="#56372b" strokeWidth=".8" />
          <path d="M-4.3-5h8.5M0-5v7M-4.3-1.5h8.5" stroke="#bd8b70" strokeWidth=".8" fill="none"/>
          <path d="M-4.5-4.8h3.6" stroke="#d6a78b" strokeWidth="1" />
        </g>
      )}
    </g>
  );
}
