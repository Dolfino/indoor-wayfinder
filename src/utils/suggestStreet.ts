import type { Catalog, Spaces } from "./survey";

// Horizontal streets between the two central blocks of the Branco/Cinza plan.
// Compare the storefront edge, not the centre of a shop in the opposite row.
const whiteFronts = [
  [541, 687, "TRAVESSA BATURITÉ"],
  [1095, 1241, "AV DOMINGOS OLÍMPIO"],
  [1650, 1794, "TRAVESSA PARÁ"],
] as const;

export function suggestStreet(key:string, cell:Catalog[string], catalog:Catalog, spaces:Spaces) {
  if (spaces[key]?.street || cell[0]) return "";
  const prefix = key.split(":")[0] + ":";
  const [,kind,x,y,w,h] = cell;
  const cx = x+w/2;
  if (prefix === "branco:" && ((cx > 786 && cx < 1139) || (cx > 1823 && cx < 2177))) {
    const fronts = whiteFronts.filter(([top,bottom]) =>
      Math.abs(y+h-top) <= 16 || Math.abs(y-bottom) <= 16);
    if (fronts.length) return fronts.length === 1 ? fronts[0][2] : "";
  }

  // Opposite sides of a paired row can face different streets. Only use
  // aligned neighbours of comparable size, with matching evidence.
  const streets = new Map<string,number>();
  for (const other in catalog) {
    if (other === key || !other.startsWith(prefix)) continue;
    const [label,type,a,b,width,height] = catalog[other];
    const street = spaces[other]?.street || label;
    if (!street || type !== kind) continue;
    const sameColumn = Math.abs(cx-a-width/2) <= Math.min(w,width)*0.25 &&
      Math.abs(w-width) <= w*0.35 && Math.max(y-b-height,b-y-h) <= Math.min(240,3*height);
    const sameRow = Math.abs(y+h/2-b-height/2) <= Math.min(h,height)*0.25 &&
      Math.abs(h-height) <= h*0.35 && Math.max(x-a-width,a-x-w) <= Math.min(240,2*width);
    if (sameColumn || (sameRow && kind !== "BOX")) streets.set(street,(streets.get(street) ?? 0)+1);
  }
  for (const [street,count] of streets) {
    if (count >= 2 && streets.size === 1) return street;
  }
  return "";
}
