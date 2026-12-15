import test from "node:test";
import assert from "node:assert/strict";
import {
  crossReport,
  category,
  persistent,
  diverges,
  months,
} from "../src/utils/occupancy.ts";
const book = [
  ["LUC", "Rua", "Tipo", "SETOR", "Contrato", "Nome fantasia (MARCA)"],
  ["L100", "A", "BOX", "Setor Azul", "505", "MARCA"],
];
const head = [
  "LUC",
  "SETOR",
  "CONTRATO",
  "STATUS",
  "ROTA",
  "OCUPAÇÃO",
  "RESULTADO",
  "Cliente",
  ...months,
].join(";");
const row = [
  "L100",
  "Setor Azul",
  "505",
  "ATIVO",
  "ROTA 05",
  "AUSENTE",
  "AUSENTE",
  '"Teste; interno"',
  ...Array(9).fill(""),
  "AUSENTE",
  "AUSENTE",
  "PRESENTE",
].join(";");
function run(line: string) {
  return crossReport(
    head + "\r\n" + line,
    book,
    { "azul:L100": ["A", "BOX", 0, 0, 20, 30] },
    [],
  );
}
test("Separa a presença mensal do resultado e descarta os campos pessoais", () => {
  const [current] = run(row);
  assert.equal(category(current, 11), "Presente");
  assert.equal(diverges(current, 11), true);
  assert.equal(current.mapped, true);
  assert.equal(persistent(current, 11), false);
  assert.equal(JSON.stringify(current).includes("interno"), false);
  assert.equal(
    persistent(run(row.replace("PRESENTE", "AUSENTE"))[0], 11),
    true,
  );
  assert.equal(
    category(run(row.replace("PRESENTE", "#N/D"))[0], 11),
    "Sem dado",
  );
});
test("Impede duplicação e exclui divergências contratuais do grupo de ausentes", () => {
  assert.throws(() => run(row + "\n" + row));
  assert.equal(
    category(run(row.replace("505", "504"))[0], 10),
    "Conferir cadastro",
  );
  assert.equal(
    category(run(row.replace("ATIVO", "INATIVO"))[0], 10),
    "Inativo",
  );
  assert.equal(run(row.replace("L100", "L101"))[0].link, "missing");
});
