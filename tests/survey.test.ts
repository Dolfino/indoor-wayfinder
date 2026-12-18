import test from "node:test";
import assert from "node:assert/strict";
import suggestions from "../src/assets/spaceSuggestions.ts";
import { suggestStreet,streetOptions,matchStreet } from "../src/utils/suggestStreet.ts";

test("Lista de ruas considera cada espaço, deduplica e separa os setores", () => {
  const cells:Catalog = {
    "verde:A":["RUA A","BOX",10,10,30,50],
    "verde:B":["RUA B","BOX",600,10,30,50],
    "verde:C":["Rua Á","BOX",10,70,30,50],
    "azul:D":["RUA D","BOX",10,10,30,50],
  };
  const shop = {id:"id",sectorId:"verde" as const,name:"Teste",desc:"",categoryId:""};
  const spaces = {"verde:A":{street:"Rua corrigida",number:"12"}};
  assert.deepEqual(streetOptions(shop,"verde:A",cells,spaces,[]),
    {nearby:["RUA A","Rua corrigida"],others:["RUA B"]});
  assert.deepEqual(streetOptions(shop,"verde:B",cells,{},[]),
    {nearby:["RUA B"],others:["RUA A"]});
  assert.equal(matchStreet("TRAVESSA PARA",["TRAVESSA PARÁ"]),"TRAVESSA PARÁ");
  assert.equal(matchStreet("Outra via",["RUA A"]),"Outra via");
});

test("Rua sugerida respeita a frente da loja, o setor e os endereços já cadastrados", () => {
  const shop: Catalog[string] = ["","LOJA",795,1449,167,202];
  assert.equal(suggestStreet("branco:M",shop,{},{}),"TRAVESSA PARÁ");
  assert.equal(suggestStreet("branco:M",["","LOJA",795,1241,167,202],{},{}),"AV DOMINGOS OLÍMPIO");
  assert.equal(suggestStreet("branco:M",shop,{},{"branco:M":{street:"Rua manual",number:"1"}}),"");
  assert.equal(suggestStreet("verde:M",shop,{},{}),"");
  const boxes: Catalog = {
    "azul:A":["Rua A","BOX",100,100,25,42],
    "azul:B":["Rua A","BOX",100,192,25,42],
    "azul:C":["Rua B","BOX",128,146,25,42],
    "roxo:D":["Rua C","BOX",100,192,25,42],
  };
  const box: Catalog[string] = ["","BOX",100,146,25,42];
  assert.equal(suggestStreet("azul:M",box,boxes,{}),"Rua A");
  boxes["azul:B"][0] = "Rua B";
  assert.equal(suggestStreet("azul:M",box,boxes,{}),"");
});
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
