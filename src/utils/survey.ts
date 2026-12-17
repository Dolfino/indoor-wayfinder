import type { ObjectItem, SectorId } from "./types";

export type Catalog = Record<
  string,
  [string, string, number, number, number, number]
>;
export type Names = Record<string, string>;
export type Address = { street: string; number: string };
export type Spaces = Record<string, Address & { cell?: Catalog[string] }>;
export function withSpaces(base: Catalog, spaces: Spaces): Catalog {
  const merged = {...base};
  for (const [key,space] of Object.entries(spaces)) {
    if (space.cell) merged[key] = space.cell;
  }
  return merged;
}
export function spaceCode(key: string, spaces: Spaces) {
  return spaces[key]?.cell ? "Sem LUC" : key.split(":")[1];
}
export function spaceAddress(key: string, catalog: Catalog, spaces: Spaces): Address {
  return {street: spaces[key]?.street ?? catalog[key][0], number:spaces[key]?.number ?? key.slice(-4)};
}
export function spaceType(kind:string) {
  return kind === "BOX" ? "box" : kind === "LOJA" ? "loja" : "quiosque";
}
export interface Survey {
  spaces?: Spaces;
  links?: Names;
  version: number;
  names: Names;
  history: { date: string; count: number; version: number }[];
}

const clean = (v = "") => v.trim().replace(/\s+/g, " ").toUpperCase();
const fold = (v: string) =>
  clean(v)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
export function conflicts(key: string, catalog: Catalog, manual: ObjectItem[]) {
  const [, , x, y, w, h] = catalog[key];
  const sector = key.split(":")[0];
  return manual.some(
    (o) =>
      o.sectorId === sector &&
      o.x !== undefined &&
      o.y !== undefined &&
      o.x < x + w &&
      o.x + (o.width ?? 75) > x &&
      o.y < y + h &&
      o.y + (o.height ?? 70) > y,
  );
}

export function compare(
  rows: string[][],
  catalog: Catalog,
  current: Names,
  manual: ObjectItem[],
) {
  const header = rows[0]?.map(fold) ?? [];
  const index = (name: string) => {
    if (
      !header.includes(name) ||
      header.indexOf(name) !== header.lastIndexOf(name)
    )
      throw Error("Confira a coluna " + name + " na primeira aba.");
    return header.indexOf(name);
  };
  const [code, road, type, section, brand] = [
    "LUC",
    "RUA",
    "TIPO",
    "SETOR",
    "NOME FANTASIA (MARCA)",
  ].map(index);
  const status = header.indexOf("SITUACAO"),
    owner = header.indexOf("LOJISTA");
  const input = rows
    .slice(1)
    .filter((r) => r.some((v) => v?.trim()) && fold(r[type]) !== "MIDIA")
    .map((r) => {
      const sector = fold(r[section])
        .replace(/^SETOR /, "")
        .toLowerCase();
      const luc = clean(r[code]);
      return { r, sector, luc, key: sector + ":" + luc };
    });
  if (!input.length) throw Error("Nenhum espaço comercial encontrado.");
  const seen = new Set<string>(),
    duplicates = new Set<string>();
  for (const { key } of input) {
    if (seen.has(key)) duplicates.add(key);
    seen.add(key);
  }
  return input.map(({ r, sector, luc, key }) => {
    const cell = catalog[key],
      before = current[key] || "",
      name = clean(r[brand]);
    const state = fold(r[status]);
    let reason = "";
    if (!luc || !sector) reason = "LUC ou setor ausente";
    else if (duplicates.has(key)) reason = "LUC duplicada";
    else if (!cell) reason = "Posição não confirmada";
    else if (fold(cell[0]) !== fold(r[road]) || fold(cell[1]) !== fold(r[type]))
      reason = "Rua ou tipo divergente";
    else if (conflicts(key, catalog, manual)) reason = "Demarcação manual";
    else if (
      state &&
      !["OCUPADO", "OCUPADA", "ATIVO", "ATIVA", "ABERTO", "ABERTA"].includes(
        state,
      )
    )
      reason = "Revisar situação";
    else if (!name) reason = "Marca em branco";
    else if (
      name.length > 100 ||
      /^[=+@-]|^S\/P$|^SL\/P$|S\/ PLACA|SEM PLACA|SEM NOME|S\/ NOME|SEM MARCA|NAO TEM|ALUGUEL|OBS:|[?]|FECHAD[AO]|DESOCUPAD[AO]|BOX NAO EXISTE|^VAG[AO]$|NAO VISITAD[AO]|SEM IDENTIFICACAO/.test(
        fold(name),
      ) ||
      (name === clean(r[owner]) && name.split(" ").length >= 4)
    )
      reason = "Revisar marca";
    const action = reason
      ? "Revisar"
      : !before
        ? "Incluir"
        : before === name
          ? "Manter"
          : "Atualizar";
    return { sector, luc, key, before, name, reason, action };
  });
}

export function surveyStores(
  names: Names,
  catalog: Catalog,
  manual: ObjectItem[],
  links: Names = {},
  spaces: Spaces = {},
): ObjectItem[] {
  const groups: ObjectItem[] = [];
  const attached = new Map<string, string[]>();
  for (const [key, root] of Object.entries(links)) {
    if (key !== root && names[key] && names[key] === names[root] && catalog[key] && catalog[root] &&
        !conflicts(key,catalog,manual) && !conflicts(root,catalog,manual)) {
      attached.set(root, [...(attached.get(root) ?? []), key]);
    }
  }
  for (const key of Object.keys(names)
    .filter((k) => catalog[k] && !conflicts(k, catalog, manual))
    .sort(
      (a, b) =>
        a.split(":")[0].localeCompare(b.split(":")[0]) ||
        catalog[a][2] - catalog[b][2] ||
        catalog[a][3] - catalog[b][3],
    )) {
    const [sector, luc] = key.split(":");
    if (attached.get(links[key])?.includes(key)) continue;
    const [street, kind, x, y, width, height] = catalog[key];
    const name = names[key],
      last = groups[groups.length - 1];
    const type = spaceType(kind);
    if (
      last &&
      !links[key] && !links[last.boxKeys?.[0] ?? ""] &&
      last.sectorId === sector &&
      last.brand === name &&
      last.x === x &&
      last.width === width &&
      last.type === type &&
      last.desc.startsWith(street + " · ") &&
      last.y !== undefined &&
      last.height !== undefined &&
      y >= last.y + last.height &&
      y - last.y - last.height <= 9 &&
      [2, 4].includes(
        Math.abs(Number(last.desc.slice(-4)) - Number(luc.slice(-4))),
      )
    ) {
      last.height = y + height - last.y;
      last.desc += " · " + luc;
      last.boxKeys?.push(key);
      continue;
    }
    groups.push({
      boxKeys:[key],
      id: "luc-" + sector + "-" + luc,
      brand: name,
      name: name + " · " + luc,
      sectorId: sector as SectorId,
      desc: street + " · " + luc,
      categoryId: kind === "ALIMENTACAO" ? "cat-alim" : "",
      type,
      x,
      y,
      width,
      height,
    });
  }
  for (const store of groups) {
    const root = store.boxKeys?.[0];
    if (!root || !store.boxKeys) continue;
    if (attached.has(root)) {
      store.boxKeys = [root, ...attached.get(root)!];
      store.parts = store.boxKeys.map(key => {
        const [, , x,y,width,height] = catalog[key];
        return {x,y,width,height};
      });
    }
    if (attached.has(root) || store.boxKeys.some(k => spaces[k])) {
      store.address = boxAddress(store.boxKeys, catalog, spaces);
      store.desc = store.boxKeys.map(k => boxAddress([k], catalog, spaces)+" · "+spaceCode(k,spaces)).join(" / ");
      if (spaces[root]?.cell) store.name = store.brand + " · " + boxAddress([root],catalog,spaces);
    }
  }
  return groups;
}

export function boxAddress(keys: string[], catalog: Catalog, spaces: Spaces = {}) {
  const streets = new Map<string,string[]>();
  for (const key of keys) {
    const {street,number} = spaceAddress(key,catalog,spaces);
    streets.set(street, [...(streets.get(street) ?? []), number]);
  }
  return [...streets].map(([street, numbers]) => street + ", " + numbers.join(", ")).join(" / ");
}

export function adjacent(a: string, b: string, catalog: Catalog) {
  const [, , x,y,w,h] = catalog[a], [, , u,v,p,q] = catalog[b];
  const dx = Math.max(x-u-p, u-x-w), dy = Math.max(y-v-q, v-y-h);
  return (dx <= 10 && dy < -5) || (dy <= 10 && dx < -5);
}
