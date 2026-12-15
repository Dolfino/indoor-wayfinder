import { compare, type Catalog } from "./survey.ts";
import type { ObjectItem } from "./types";

export const months =
  "JANEIRO FEVEREIRO MARÇO ABRIL MAIO JUNHO JULHO AGOSTO SETEMBRO OUTUBRO NOVEMBRO DEZEMBRO".split(
    " ",
  );
export const reading: Record<string, string> = {
  P: "Presente",
  A: "Ausente",
  N: "Sem dado",
  "#": "#N/D",
};
export interface Occupancy {
  key: string;
  route: string;
  status: string;
  general: string;
  result: string;
  months: string;
  link: "ok" | "missing" | "different";
  mapped: boolean;
}
const clean = (s = "") => s.trim().toUpperCase();
function csv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (ch === ";" || ch === "\n" || ch === "\r")) {
      row.push(value.trim());
      value = "";
      if (ch !== ";") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (ch === "\r" && text[i + 1] === "\n") i++;
      }
    } else value += ch;
  }
  if (quoted) throw Error("Aspas sem fechamento no relatório.");
  if (value || row.length) rows.push([...row, value.trim()]);
  return rows;
}
function column(header: string[], field: string) {
  const i = header.findIndex((h) => clean(h) === field);
  if (i < 0)
    throw Error(
      "Falta a coluna " + field + ". Confira os arquivos selecionados.",
    );
  return i;
}
function flag(s: string) {
  switch (clean(s)) {
    case "PRESENTE":
      return "P";
    case "AUSENTE":
      return "A";
    case "#N/D":
    case "#N/A":
      return "#";
    case "":
      return "N";
    default:
      throw Error(
        "Há uma leitura diferente de PRESENTE, AUSENTE, #N/D ou vazio.",
      );
  }
}
export function crossReport(
  text: string,
  book: string[][],
  catalog: Catalog,
  manual: ObjectItem[],
): Occupancy[] {
  const [head, ...rows] = csv(text);
  if (!rows.length || rows.length > 5000 || !book.length)
    throw Error(
      "Confira o CSV separado por ponto e vírgula e a primeira aba do Excel.",
    );
  const [code, sector, contract, status, route, occupation, result, ...dates] =
    [
      "LUC",
      "SETOR",
      "CONTRATO",
      "STATUS",
      "ROTA",
      "OCUPAÇÃO",
      "RESULTADO",
      ...months,
    ].map((h) => column(head, h));
  const [bc, bs, bn] = ["LUC", "SETOR", "CONTRATO"].map((h) =>
    column(book[0], h),
  );
  const makeKey = (s: string, k: string) =>
    clean(s)
      .toLowerCase()
      .replace(/^setor +/, "") +
    ":" +
    clean(k);
  const contracts = new Map<string, string>();
  for (const r of book.slice(1)) {
    const key = makeKey(r[bs], r[bc]);
    contracts.set(key, contracts.has(key) ? "" : clean(r[bn]));
  }
  const mapped = new Set(
    compare(book, catalog, {}, manual)
      .filter((v) => v.action === "Incluir")
      .map((v) => v.key),
  );
  const seen = new Set();
  return rows.map((r, i) => {
    const key = makeKey(r[sector], r[code]);
    if (
      r.length !== head.length ||
      !/^(verde|branco|azul|roxo|amarelo):[A-Z0-9-]{3,24}$/.test(key) ||
      seen.has(key) ||
      !["ATIVO", "INATIVO"].includes(clean(r[status])) ||
      !/^(ROTA \d{1,3})?$/.test(clean(r[route])) ||
      head.some(
        (h, j) => clean(h) === "SETOR" && clean(r[sector]) !== clean(r[j]),
      )
    )
      throw Error(
        "Confira setor, LUC, rota, status ou duplicidade na linha " +
          (i + 2) +
          ".",
      );
    seen.add(key);
    return {
      key,
      status: clean(r[status]),
      route: clean(r[route]),
      general: flag(r[occupation]),
      result: flag(r[result]),
      months: dates.map((j) => flag(r[j])).join(""),
      link: !contracts.has(key)
        ? "missing"
        : contracts.get(key) && contracts.get(key) === clean(r[contract])
          ? "ok"
          : "different",
      mapped: mapped.has(key),
    };
  });
}
export function category(row: Occupancy, month: number) {
  if (row.status === "INATIVO") return "Inativo";
  if (row.link !== "ok") return "Conferir cadastro";
  const state = row.months[month];
  return state === "A" ? "Ausente" : state === "P" ? "Presente" : "Sem dado";
}
export function diverges(r: Occupancy, month: number) {
  const m = r.months[month];
  return (
    "PA".includes(m) &&
    [r.general, r.result].some((v) => "PA".includes(v) && m !== v)
  );
}
export const persistent = (r: Occupancy, month: number) =>
  month >= 2 &&
  category(r, month) === "Ausente" &&
  r.months.slice(month - 2, month + 1) === "AAA";
