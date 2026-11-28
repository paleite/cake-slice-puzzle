import type { ArtShape } from "../presentation/cake-details";

export function SvgArtShapes({ shapes }: { shapes: readonly ArtShape[] }) {
  return <>{shapes.map((shape, index) => {
    const transform = [
      shape.translate === undefined ? "" : `translate(${shape.translate.join(" ")})`,
      shape.rotate === undefined ? "" : `rotate(${shape.rotate})`,
    ].filter(Boolean).join(" ") || undefined;
    const paint = { fill: shape.fill ?? "none", stroke: shape.stroke, strokeWidth: shape.strokeWidth, opacity: shape.opacity, transform, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
    // Each shape is immutable, with fixed order in its artwork definition.
    const key = `${shape.kind}-${index}`;
    switch (shape.kind) {
      case "path": return <path key={key} d={shape.d} {...paint}/>;
      case "circle": return <circle key={key} cx={shape.cx} cy={shape.cy} r={shape.r} {...paint}/>;
      case "ellipse": return <ellipse key={key} cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} {...paint}/>;
      case "rect": return <rect key={key} x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.rx} {...paint}/>;
    }
  })}</>;
}
