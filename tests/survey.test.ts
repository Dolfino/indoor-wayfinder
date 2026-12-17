import test from "node:test";
import assert from "node:assert/strict";
import suggestions from "../src/assets/spaceSuggestions.ts";
import {
  compare,
  withSpaces,
  spaceAddress,
  spaceCode,
  surveyStores,
  type Catalog,
} from "../src/utils/survey.ts";

test("Sugestões dos cinco setores preservam a numeração e respeitam demarcações manuais", () => {
  const available = withSpaces({}, {});
  for (const sector of ["verde", "azul", "amarelo", "roxo", "branco"]) {
    const keys = Object.keys(suggestions).filter(key => key.startsWith(sector + ":"));
    assert.ok(keys.length > 0);
    for (const key of keys) {
      assert.deepEqual(available[key], suggestions[key].slice(0, 6));
      assert.equal(spaceCode(key, {}), "LUC a confirmar");
      assert.equal(spaceAddress(key, available, {}).number, suggestions[key][6]);
    }
    const key = keys[0];
    const manual = { street: "Rua A", number: "10", cell: available[key] };
    assert.equal(withSpaces({}, { [sector + ":manual"]: manual })[key], undefined);
    assert.ok(withSpaces({}, { "outro:manual": manual })[key]);
  }
});

const catalog: Catalog = {
  "verde:ABC1107": ["Rua A", "BOX", 100, 100, 30, 50],
  "verde:ABC1111": ["Rua A", "BOX", 100, 154, 30, 50],
};
const header = [
  "LUC",
  "Rua",
  "Tipo",
  "Setor",
  "Nome fantasia (MARCA)",
  "Situação",
];
const row = ["ABC1107", "Rua A", "BOX", "SETOR VERDE", "Luz"];
const names = { "verde:ABC1107": "LUZ" };

test("Inclui, mantém ou atualiza pelo setor e pela LUC", () => {
  assert.equal(compare([header, row], catalog, {}, [])[0].action, "Incluir");
  assert.equal(compare([header, row], catalog, names, [])[0].action, "Manter");
  assert.equal(
    compare([header, row], catalog, { "verde:ABC1107": "SOL" }, [])[0].action,
    "Atualizar",
  );
  assert.throws(() => compare([["LUC"], row], catalog, {}, []));
});
test("Pendências não autorizam substituições", () => {
  for (const r of [
    [...row, "Desocupado"],
    [...row.slice(0, 4), ""],
    [...row.slice(0, 4), "SEM MARCA"],
    [...row.slice(0, 3), "Azul", "Luz"],
    ["ABC1115", ...row.slice(1)],
    [row[0], "Rua B", ...row.slice(2)],
  ]) {
    assert.equal(compare([header, r], catalog, names, [])[0].action, "Revisar");
  }
  assert.deepEqual(
    compare([header, row, row], catalog, names, []).map((r) => r.action),
    ["Revisar", "Revisar"],
  );
});
test("Preserva áreas manuais e separa novamente marcas que mudaram", () => {
  const both = { ...names, "verde:ABC1111": "LUZ" };
  assert.equal(surveyStores(both, catalog, [])[0].height, 104);
  assert.equal(
    surveyStores({ ...both, "verde:ABC1111": "SOL" }, catalog, []).length,
    2,
  );
  assert.equal(
    surveyStores(names, catalog, [
      {
        id: "1",
        sectorId: "verde",
        name: "Loja",
        desc: "",
        categoryId: "",
        x: 100,
        y: 100,
      },
    ]).length,
    0,
  );
});
