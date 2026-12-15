import type { ObjectItem, SectorId } from "./types";

export type Catalog = Record<
  string,
  [string, string, number, number, number, number]
>;
export type Names = Record<string, string>;
export interface Survey {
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
): ObjectItem[] {
  const groups: ObjectItem[] = [];
  for (const key of Object.keys(names)
    .filter((k) => catalog[k] && !conflicts(k, catalog, manual))
    .sort(
      (a, b) =>
        a.split(":")[0].localeCompare(b.split(":")[0]) ||
        catalog[a][2] - catalog[b][2] ||
        catalog[a][3] - catalog[b][3],
    )) {
    const [sector, luc] = key.split(":");
    const [street, kind, x, y, width, height] = catalog[key];
    const name = names[key],
      last = groups[groups.length - 1];
    const type = kind === "BOX" ? "box" : kind === "LOJA" ? "loja" : "quiosque";
    if (
      last &&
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
      continue;
    }
    groups.push({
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
  return groups;
}
