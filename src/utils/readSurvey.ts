import { unzipSync, strFromU8 } from "fflate";

// Lê somente textos e valores da primeira planilha. Não executa fórmulas.
export async function readRows(file: File) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 12 * 1024 * 1024)
    throw Error("Escolha uma planilha .xlsx de até 12 MB.");
  let total = 0;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      if (
        !/^xl\/(workbook.xml|_rels\/workbook.xml.rels|sharedStrings.xml|worksheets\/sheet\d+.xml)$/.test(
          entry.name,
        )
      )
        return false;
      total += entry.originalSize;
      if (total > 32 * 1024 * 1024) throw Error("Planilha muito grande.");
      return true;
    },
  });
  function xml(path: string) {
    if (!files[path]) throw Error("Estrutura de planilha inválida.");
    const text = strFromU8(files[path]);
    if (text.includes("<!DOCTYPE")) throw Error("XML não permitido.");
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.querySelector("parsererror")) throw Error("Planilha ilegível.");
    return doc;
  }
  const id = xml("xl/workbook.xml")
    .querySelector("sheet")
    ?.getAttribute("r:id");
  const path = Array.from(
    xml("xl/_rels/workbook.xml.rels").querySelectorAll("Relationship"),
  )
    .find((e) => e.getAttribute("Id") === id)
    ?.getAttribute("Target");
  if (!path || !/^((\/xl\/)?worksheets\/sheet\d+\.xml)$/.test(path))
    throw Error("Primeira aba inválida.");
  const strings = files["xl/sharedStrings.xml"]
    ? Array.from(
        xml("xl/sharedStrings.xml").querySelectorAll("si"),
        (e) => e.textContent || "",
      )
    : [];
  const sheet = xml(path.startsWith("/") ? path.slice(1) : "xl/" + path);
  const rows = sheet.querySelectorAll("sheetData > row");
  if (rows.length > 20000) throw Error("Limite de 20 mil linhas.");
  return Array.from(rows, (row) => {
    const values: string[] = [];
    for (const c of Array.from(row.querySelectorAll("c"))) {
      const col = c.getAttribute("r")?.match(/^[A-Z]+/)?.[0];
      if (!col || col.length > 2) continue;
      const i =
        Array.from(col).reduce((n, s) => n * 26 + s.charCodeAt(0) - 64, 0) - 1;
      const t = c.getAttribute("t"),
        v = c.querySelector("v")?.textContent || "";
      values[i] =
        c.querySelector("f") || t === "e"
          ? ""
          : t === "s"
            ? strings[Number(v)] || ""
            : t === "inlineStr"
              ? c.querySelector("is")?.textContent || ""
              : v;
    }
    return values;
  });
}
