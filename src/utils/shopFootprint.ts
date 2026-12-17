import type { ObjectItem } from "./types";

type Rect = NonNullable<ObjectItem["parts"]>[number];

// Close only the narrow gaps between adjacent faces. Never fill a missing
// corner of an L-shaped shop, which can belong to a different establishment.
export function shopFootprint(parts: Rect[]) {
  const areas = [...parts];
  for (const horizontal of [true, false]) {
    const start = horizontal ? "x" : "y";
    const size = horizontal ? "width" : "height";
    const cross = horizontal ? "y" : "x";
    const span = horizontal ? "height" : "width";
    areas.sort((a,b) => a[cross]-b[cross] || a[span]-b[span] || a[start]-b[start]);
    for (let i = 1; i < areas.length; i++) {
      const a = areas[i-1], b = areas[i];
      if (a[cross] !== b[cross] || a[span] !== b[span] || b[start] > a[start]+a[size]+10) continue;
      areas.splice(i-1, 2, {...a, [size]: Math.max(a[size], b[start]+b[size]-a[start])});
      i--;
    }
  }
  const label = areas.reduce((a,b) => a.width*a.height >= b.width*b.height ? a : b);
  const pieces = [...areas];
  for (const a of areas) for (const b of areas) {
    const dx = b.x-a.x-a.width, dy = b.y-a.y-a.height;
    const x = Math.max(a.x,b.x), y = Math.max(a.y,b.y);
    const w = Math.min(a.x+a.width,b.x+b.width)-x;
    const h = Math.min(a.y+a.height,b.y+b.height)-y;
    if (dx>0 && dx<=10 && h>5) pieces.push({x:b.x-dx,y,width:dx,height:h});
    if (dy>0 && dy<=10 && w>5) pieces.push({x,y:b.y-dy,width:w,height:dy});
  }
  const path = areas.length > 1
    ? pieces.map(r => `M${r.x} ${r.y}h${r.width}v${r.height}h-${r.width}Z`).join("")
    : undefined;
  return {label,path};
}
