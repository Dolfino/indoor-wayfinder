import test from "node:test";
import assert from "node:assert/strict";
import { shopFootprint } from "../src/utils/shopFootprint.ts";

const left = {x:1959,y:2291,width:39,height:53};
const right = {x:2002,y:2291,width:40,height:53};
const lower = {...left,y:2349};

test("GAUSS FIT ocupa um retângulo sem a divisória entre as duas ruas", () => {
  const parts = [right,left];
  assert.deepEqual(shopFootprint(parts),{label:{...left,width:83},path:undefined});
  assert.deepEqual(parts,[right,left]);
  assert.deepEqual(shopFootprint([lower,left]).label,{...left,height:111});
  assert.deepEqual(shopFootprint([left,right,lower,{...right,y:2349}]),{
    label:{...left,width:83,height:111},path:undefined
  });
});

test("União em L mantém o canto vizinho livre e o nome na faixa mais larga", () => {
  const result = shopFootprint([right,lower,left]);
  assert.deepEqual(result.label,{...left,width:83});
  assert.deepEqual(result.path?.split("Z").filter(Boolean).sort(),[
    "M1959 2291h83v53h-83", "M1959 2344h39v5h-39", "M1959 2349h39v53h-39"
  ]);
});
