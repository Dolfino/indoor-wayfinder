import db from "@/assets/db.json";
import type { ObjectItem } from "./types";

// The original shops also have cf-custom IDs, but already have server profiles.
const originalIds = new Set(db.objects.map(o => o.id));

export function localShopKey(o: ObjectItem) {
  if (o.boxKeys || !o.sectorId || o.portalToSectorId || originalIds.has(o.id) ||
      !["loja","box","quiosque"].includes(o.type ?? "") ||
      !/^cf-custom-\d{1,16}$/.test(o.id)) return;
  // Keep the same drawing ID across retries and reloads of a local draft.
  return o.sectorId + ":M" + o.id.slice("cf-custom-".length).padStart(32,"0");
}

export function forShopEditor(o?: ObjectItem): ObjectItem | undefined {
  const key = o && localShopKey(o);
  if (!key || !o) return o;
  return {...o, id:"luc-"+key.replace(":","-"), boxKeys:[key], drawn:true, unassigned:true};
}
