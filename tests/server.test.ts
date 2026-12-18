import test from "node:test";
import sharp from "sharp";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { wayfinder } from "../server/wayfinder.mjs";
import { surveyStores, withSpaces } from "../src/utils/survey.ts";

test("Publicação por setor, conflitos e recuperação privada de ficha arquivada",async t=>{
  const directory=mkdtempSync(join(tmpdir(),"mall-sync-"));
  const origin="http://127.0.0.1:4186";
  const db=JSON.parse(readFileSync(new URL("../src/assets/db.json",import.meta.url),"utf8"));
  const initial=JSON.parse(readFileSync(new URL("../server/initial.json",import.meta.url),"utf8"));
  const server=wayfinder({directory,origin,initial}).listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(async()=>{server.close();await once(server,"close");rmSync(directory,{recursive:true,force:true})});
  const url="http://127.0.0.1:"+server.address().port+"/api/wayfinder/";
  let cookie="";
  const request=(route,body=undefined)=>fetch(url+route,{method:body?"POST":"GET",headers:{cookie,origin,"content-type":"application/json"},body:JSON.stringify(body)});
  const state=async()=> (await fetch(url+"state")).json();
  assert.equal((await request("archives")).status,401);
  for(const route of ["recover","infrastructure"])assert.equal((await request(route,{})).status,401);
  const auth=await request("login",{password:randomUUID(),code:readFileSync(join(directory,"ativacao.txt"),"utf8")});
  cookie=auth.headers.get("set-cookie").split(";")[0];
  for(const sector of ["verde","azul","amarelo","roxo","branco"]){
    const layout=Object.fromEntries(["objects","locationPoints","corridorLines"].map(group=>[group,
      db[group].filter(o=>o.sectorId===sector&&!["box","loja","quiosque"].includes(o.type))]));
    layout.locationPoints[0].name="Entrada "+sector;
    const body={version:0,sector,layout};
    assert.equal((await request("infrastructure",body)).status,200,sector);
    assert.equal((await request("infrastructure",body)).status,409);
    assert.equal((await request("infrastructure",{...body,version:1,layout:{...layout,locationPoints:[]}})).status,400);
    assert.equal((await state()).layouts[sector].locationPoints[0].name,"Entrada "+sector);
  }
  const keys=["verde:RDRJM1263","verde:RSNJG1264"];
  const shop={id:"cf-custom-1793385904686",brand:"Loja Nova Sul"};
  const photo=await sharp({create:{width:100,height:100,channels:3,background:"red"}}).jpeg().toBuffer();
  const fields={category:"cat-fem",instagram:"testeloja",whatsapp:"",publishContacts:true};
  assert.equal((await request("profile",{...shop,...fields,version:0,displayName:"Teste Sul",publishPhotos:true,photos:["data:image/jpeg;base64,"+photo.toString("base64")]})).status,200);
  assert.equal((await request("release",{...shop,keys,version:1,mapVersion:0})).status,200);
  const [entry]=await (await request("archives")).json();
  assert.equal(entry.name,"Teste Sul");
  const recover={archiveId:entry.id,mapVersion:1};
  assert.equal((await request("recover",recover)).status,200);
  assert.equal((await request("recover",recover)).status,409);
  const profile=await (await request("profile",shop)).json();
  assert.equal(profile.instagram,fields.instagram);
  assert.equal(profile.photos.length,1);
  assert.equal((await fetch(url+"photo/"+profile.photos[0])).status,404);
  assert.deepEqual(await (await fetch(url+"contact?"+new URLSearchParams(shop))).json(),{});
  assert.equal((await state()).displayNames[shop.id],"Teste Sul");
  assert.equal((await request("release",{...shop,keys,version:profile.version,mapVersion:2})).status,200);
  const [again]=await (await request("archives")).json();
  assert.equal((await request("publish",{version:3,changes:{[keys[0]]:"Outra marca"}})).status,200);
  assert.equal((await request("recover",{archiveId:again.id,mapVersion:4})).status,412);
  assert.equal((await state()).names[keys[0]],"Outra marca");
});

test("Liberar Loja Nova Sul devolve dois boxes independentes e impede reutilização dos contatos", async t => {
  const directory = mkdtempSync(join(tmpdir(),"mall-release-"));
  const origin = "http://127.0.0.1:4186";
  const server = wayfinder({directory,origin}).listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(async () => {
    server.close();
    await once(server,"close");
    rmSync(directory,{recursive:true,force:true});
  });
  const url = "http://127.0.0.1:"+server.address().port+"/api/wayfinder/";
  let cookie = "";
  const post = (route,body) => fetch(url+route,{method:"POST",headers:{origin,cookie,"content-type":"application/json"},body:JSON.stringify(body)});
  const state = async () => (await fetch(url+"state")).json();
  const keys = ["verde:RDRJM1263","verde:RSNJG1264"];
  const shop = {id:"cf-custom-1793385904686",brand:"Loja Nova Sul",version:0,mapVersion:0,keys};
  assert.equal((await post("release",shop)).status,401);
  const login = await post("login",{password:randomUUID(),code:readFileSync(join(directory,"ativacao.txt"),"utf8")});
  cookie = login.headers.get("set-cookie").split(";")[0];
  const fields = {instagram:"antiga",whatsapp:"",category:"cat-fem",publishContacts:true};
  assert.equal((await post("profile",{...shop,...fields})).status,200);
  assert.equal((await post("release",shop)).status,409);
  shop.version++;
  assert.equal((await post("release",{...shop,keys:keys.slice(1)})).status,409);
  assert.equal((await post("release",shop)).status,200);
  assert.equal((await state()).spaces[shop.id].released,true);
  const audit = new DatabaseSync(join(directory,"mall.sqlite"),{readOnly:true});
  try {
    const archived = JSON.parse(audit.prepare("SELECT data FROM released_shops").get().data);
    assert.equal(archived.target,shop.id);
    assert.equal(archived.profile.instagram,fields.instagram);
    assert.equal(archived.shop.name,shop.brand);
  } finally {
    audit.close();
  }
  assert.equal((await post("profile",{...shop,...fields})).status,409);
  for (const emptyBox of keys) assert.equal((await post("profile",{emptyBox})).status,200);
  const joined = {id:"luc-verde-RDRJM1263",brand:"Teste",displayName:"Teste",boxKeys:keys,mapVersion:1,version:0,...fields};
  assert.equal((await post("profile",joined)).status,200);
  assert.equal((await post("release",{...joined,keys,version:1,mapVersion:2})).status,200);
  assert.deepEqual((await state()).names,{});
  assert.deepEqual((await state()).links,{});
  const empty = await (await post("profile",{emptyBox:keys[0]})).json();
  assert.equal(empty.instagram,"");
  assert.equal((await post("profile",{...joined,boxKeys:[keys[0]],mapVersion:3,version:empty.version,instagram:""})).status,200);
  assert.equal((await state()).names[keys[1]],undefined);
  const pipoca = JSON.parse(readFileSync(new URL("../src/assets/db.json",import.meta.url),"utf8")).objects.find(o=>o.name==="Pipoca");
  assert.equal((await post("release",{id:pipoca.id,brand:pipoca.name,keys:[],mapVersion:4,version:0})).status,200);
  const [key,space] = Object.entries((await state()).spaces).find(([,s])=>s.cell);
  assert.deepEqual(space.cell.slice(2),[pipoca.x,pipoca.y,pipoca.width,pipoca.height]);
  assert.equal((await post("profile",{emptyBox:key})).status,200);
  assert.equal((await post("remove-drawing",{key,mapVersion:5})).status,400);
  assert.equal((await post("remove-drawing",{key:keys[1],mapVersion:5})).status,400);
  const manual = "verde:M"+"A".repeat(32);
  const drawing = {kind:"LOJA",x:1900,y:2807,width:21,height:22};
  const draft = {...joined,id:"luc-"+manual.replace(":","-"),drawing,boxKeys:[manual],mapVersion:5,
    addresses:{[manual]:{street:"Rua Teste",number:"1"}}};
  assert.equal((await post("profile",draft)).status,200);
  assert.equal((await post("remove-drawing",{key:manual,mapVersion:6})).status,409);
  assert.equal((await post("release",{...draft,mapVersion:6,version:1,keys:[manual]})).status,200);
  assert.ok((await state()).spaces[manual].cell);
  assert.equal((await post("remove-drawing",{key:manual,mapVersion:7})).status,200);
  assert.equal((await state()).spaces[manual],undefined);
});

test("Demarcação sem LUC, endereços e união de loja e quiosque são persistentes e reversíveis", async t => {
  const directory = mkdtempSync(join(tmpdir(), "mall-areas-"));
  const origin = "http://127.0.0.1:4186";
  const server = wayfinder({directory, origin}).listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(async () => {
    server.close();
    await once(server,"close");
    rmSync(directory,{recursive:true,force:true});
  });
  const url = "http://127.0.0.1:"+server.address().port+"/api/wayfinder/";
  let cookie = "";
  const post = (route,body) => fetch(url+route,{method:"POST",headers:{origin,cookie,"content-type":"application/json"},body:JSON.stringify(body)});
  const state = async () => (await fetch(url+"state")).json();
  const key = "verde:M"+"B".repeat(32);
  const drawing = {kind:"QUIOSQUE",x:1900,y:2807,width:21,height:22};
  const create = {id:"luc-"+key.replace(":","-"),brand:"Modelo",displayName:"Modelo",version:0,mapVersion:0,
    boxKeys:[key],category:"",instagram:"",whatsapp:"",drawing,addresses:{[key]:{street:"Rua Teste",number:"A1"}}};
  const save = async changes => (await post("profile",{...create,...changes})).status;
  assert.equal(await save({}),401);
  const login = await post("login",{password:randomUUID(),code:readFileSync(join(directory,"ativacao.txt"),"utf8")});
  cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal(await save({drawing:{...drawing,x:-1}}),400);
  assert.equal(await save({drawing:{...drawing,x:1814}}),412);
  assert.equal(await save({drawing:{...drawing,x:1845}}),412);
  assert.equal(await save({addresses:{}}),400);
  assert.equal(await save({instagram:"bad name"}),400);
  assert.deepEqual((await state()).spaces,{});
  assert.equal(await save({drawing:{...drawing,entranceX:-2,entranceY:2829}}),400);
  assert.equal(await save({drawing:{...drawing,entranceX:1910,entranceY:2829,description:"Perto da entrada"}}),200);
  const base = JSON.parse(readFileSync(new URL("../src/assets/luc.json",import.meta.url),"utf8"));
  const stores = s => surveyStores(s.names,withSpaces(base,s.spaces),[],s.links,s.spaces);
  const first = stores(await state())[0];
  assert.equal(first.entranceX,1910);
  assert.equal(first.entranceY,2829);
  assert.equal(first.desc,"Perto da entrada");
  assert.equal(first.address,"Rua Teste, A1");
  assert.equal(first.type,"quiosque");
  assert.ok(!first.name.includes(key.slice(6)));
  const second = "verde:M"+"C".repeat(32);
  const add = {id:"luc-"+second.replace(":","-"),boxKeys:[second,key],mapVersion:1,
    drawing:{...drawing,kind:"LOJA",y:2833},
    addresses:{[second]:{street:"Rua Teste",number:"A2"}}};
  assert.equal(await save({...add,drawing}),412);
  assert.equal(await save(add),200);
  const joined = stores(await state());
  assert.equal(joined.length,1);
  assert.equal(joined[0].parts.length,2);
  assert.equal(joined[0].address,"Rua Teste, A2, A1");
  assert.equal(await save({...add,version:1,mapVersion:2,drawing:undefined,boxKeys:[second]}),200);
  assert.equal((await post("profile",{emptyBox:key})).status,200);
  const shop = "verde:APCBR1250";
  assert.equal(await save({id:"luc-verde-APCBR1250",boxKeys:[shop],drawing:undefined,mapVersion:3,
    addresses:{[shop]:{street:"Av. Teste",number:"1250 B"}}}),200);
  assert.equal(stores(await state()).find(o=>o.id==="luc-verde-APCBR1250").address,"Av. Teste, 1250 B");
  assert.equal((await post("restore",{version:4,restore:1})).status,200);
  assert.deepEqual((await state()).spaces,{});
  const pendingKey="verde:ESTEIRAB";
  const pendingShop={id:"luc-verde-ESTEIRAB",boxKeys:[pendingKey],drawing:undefined,mapVersion:5};
  assert.equal(await save({...pendingShop,addresses:{}}),400);
  assert.equal(await save({...pendingShop,addresses:{[pendingKey]:{street:"Rua Teste",number:"123"}}}),200);
  const registered = stores(await state())[0];
  assert.equal(registered.address,"Rua Teste, 123");
  assert.ok(!registered.name.includes("ESTEIRAB"));
});

test("Boxes vizinhos compartilham a ficha, com separação, proteção e reversão", async t => {
  const directory = mkdtempSync(join(tmpdir(), "mall-boxes-"));
  const origin = "http://127.0.0.1:4186";
  const initial = JSON.parse(readFileSync(new URL("../server/initial.json",import.meta.url),"utf8"));
  const server = wayfinder({directory, origin, initial}).listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(async () => {
    server.close();
    await once(server,"close");
    rmSync(directory,{recursive:true,force:true});
  });
  const url = "http://127.0.0.1:"+server.address().port+"/api/wayfinder/";
  let cookie = "";
  const post = (route,body) => fetch(url+route,{method:"POST",headers:{origin,cookie,"content-type":"application/json"},body:JSON.stringify(body)});
  const state = async () => (await fetch(url+"state")).json();
  const left = "verde:RDRJM1279", right = "verde:RSNJG1280";
  const create = {id:"luc-verde-RDRJM1279",brand:"Modelo",displayName:"Modelo",version:0,mapVersion:0,
    boxKeys:[left,right],category:"",instagram:"modelo",whatsapp:"",publishContacts:true};
  assert.equal((await post("profile",create)).status,401);
  const login = await post("login",{password:randomUUID(),code:readFileSync(join(directory,"ativacao.txt"),"utf8")});
  cookie = login.headers.get("set-cookie").split(";")[0];
  const save = async changes => (await post("profile",{...create,...changes})).status;
  assert.equal(await save({boxKeys:[left,left]}),400);
  assert.equal(await save({boxKeys:[left,"verde:ADDCX1107"]}),422);
  assert.equal(await save({boxKeys:[left,"verde:RDRJM1275"]}),423);
  assert.equal(await save({instagram:"invalid username"}),400);
  assert.equal((await state()).version,0);
  assert.equal(await save({}),200);
  assert.equal(await save({}),409);
  const joined = await state();
  assert.equal(joined.links[right],left);
  assert.equal(joined.names[right],"Modelo");
  assert.equal(joined.names["verde:RDRJM1275"],"AERO GIRL");
  assert.equal(await save({boxKeys:[left],mapVersion:1,version:1}),200);
  assert.equal((await state()).names[right],undefined);
  const other = {id:"luc-verde-RSNJG1280",boxKeys:[right],brand:"Outra",displayName:"Outra",mapVersion:2};
  assert.equal(await save(other),200);
  assert.equal(await save({version:2,mapVersion:3}),423);
  assert.equal((await state()).names[right],"Outra");
  assert.equal(await save({...other,mapVersion:3,version:1,instagram:""}),200);
  assert.equal(await save({version:2,mapVersion:3}),200);
  assert.equal((await state()).links[right],left);
  assert.equal((await post("restore",{version:4,restore:4})).status,200);
  const restored = await state();
  assert.equal(restored.links[right],right);
  assert.equal(restored.names[right],"Outra");
});

test("Corrige os quatro boxes da Aero Girl uma vez e mantém os dois S/P sem marca", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "mall-verde-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
  const initial = read("../server/initial.json");
  const codes = ["RDRJM1271", "RDRJM1275", "RSNJG1272", "RSNJG1276"];
  const before = { ...initial };
  for (const code of codes) delete before["verde:" + code];
  async function start(seed: Record<string, string>) {
    const server = wayfinder({ directory, origin: "http://127.0.0.1:4186", initial: seed }).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    try {
      assert.ok(address && typeof address !== "string");
      return await (await fetch("http://127.0.0.1:" + address.port + "/api/wayfinder/state")).json();
    } finally {
      server.close();
      await once(server, "close");
    }
  }
  await start(before);
  const state = await start(initial);
  assert.equal(state.version, 1);
  assert.deepEqual(state.names, initial);
  assert.equal((await start(initial)).version, 1);
  for (const code of ["RDRJM1279", "RSNJG1280"]) assert.equal(state.names["verde:" + code], undefined);
  const stores = surveyStores(state.names, read("../src/assets/luc.json"), read("../src/assets/db.json").objects);
  const block = stores.filter(s => s.sectorId === "verde" && s.x != null && s.y != null &&
    s.x >= 1970 && s.x < 2030 && s.y >= 2800 && s.y < 2985);
  assert.deepEqual(block.map(s => [s.brand, s.desc]), [
    ["AERO GIRL", "RUA DR JOÃO MOREIRA · RDRJM1271 · RDRJM1275"],
    ["AERO GIRL", "RUA SENADOR JAGUARIBE · RSNJG1272 · RSNJG1276"],
  ]);
});

test("Protege publicações, guarda cinco versões e mantém o banco após reinício", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "mall-test-"));
  const origin = "http://127.0.0.1:4186";
  const file = join(directory, "ativacao.txt");
  let server, url;
  const start = async () => {
    server = wayfinder({ directory, origin }).listen(0, "127.0.0.1");
    await once(server, "listening");
    url = "http://127.0.0.1:" + server.address().port + "/api/wayfinder/";
  };
  const stop = async () => {
    server.close();
    await once(server, "close");
  };
  await start();
  t.after(async () => {
    if (server.listening) await stop();
    rmSync(directory, { recursive: true, force: true });
  });
  const request = (path, body, cookie = "", site = origin) =>
    fetch(url + path, {
      headers: { cookie, origin: site, "content-type": "application/json" },
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
    });
  const password = randomUUID();
  const attendance = {
    version: 0,
    rows: [
      {
        key: "verde:ADDCX1107",
        route: "ROTA 01",
        status: "ATIVO",
        general: "A",
        result: "A",
        months: "NNNNNNNNNAAP",
        link: "ok",
        mapped: true,
      },
    ],
  };
  assert.equal((await request("occupancy")).status, 401);
  assert.equal((await request("occupancy", attendance)).status, 401);
  const data = { version: 0, changes: { "verde:ADDCX1107": "LUZ" } };
  assert.equal((await request("publish", data)).status, 401);
  assert.equal((await request("history")).status, 401);
  assert.equal(
    (await request("restore", { version: 0, restore: 1 })).status,
    401,
  );
  assert.equal(
    (await request("login", { password, code: "invalido" })).status,
    401,
  );
  const login = await request("login", {
    password,
    code: readFileSync(file, "utf8"),
  });
  assert.equal(login.status, 200);
  assert.ok(!existsSync(file));
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const profile={id:"cf-custom-1793379571338",brand:"Farmácia",version:0,instagram:"teste_privado",whatsapp:"+5585999999999",category:"cat-fem"};
  for (const displayName of ["   ", "A".repeat(101), 42]) {
    assert.equal((await request("profile",{...profile,displayName},cookie)).status,400);
  }
  assert.equal((await request("profile",profile)).status,401);
  assert.equal((await request("profile",{...profile,instagram:"bad link"},cookie)).status,400);
  assert.equal((await request("profile",profile,cookie)).status,200);
  assert.equal((await request("profile",profile,cookie)).status,409);
  const saved=await (await request("profile",{id:profile.id,brand:profile.brand},cookie)).json();
  assert.equal(saved.instagram,profile.instagram);
  const route="contact?"+new URLSearchParams({id:profile.id,brand:profile.brand});
  assert.deepEqual(await (await request(route)).json(),{});
  const update={...profile,version:1,publishContacts:true};
  assert.equal((await request("profile",update)).status,401);
  assert.equal((await request("profile",update,cookie)).status,200);
  assert.deepEqual(await (await request(route)).json(),{instagram:profile.instagram,whatsapp:profile.whatsapp});
  assert.deepEqual(await (await request(route+"X")).json(),{});
  assert.equal((await request("profile",{...update,version:2,instagram:""},cookie)).status,200);
  assert.deepEqual(await (await request(route)).json(),{instagram:"",whatsapp:profile.whatsapp});
  const publicData=await (await request("state")).json();
  assert.ok(!Object.hasOwn(publicData, "categories"));
  assert.equal((await request("profile", {id:profile.id,brand:profile.brand})).status,401);
  const adminData=await (await request("state",undefined,cookie)).json();
  assert.equal(adminData.categories[profile.id],profile.category);
  const create = {action:"create",name:"Calçados"};
  assert.equal((await request("category",create)).status,401);
  const {id}=await (await request("category",create,cookie)).json();
  assert.ok(id);
  assert.equal((await request("category",{...create,name:" CALCADOS "},cookie)).status,422);
  const combo = profile.category+","+id;
  assert.equal((await request("profile",{...update,version:3,category:combo},cookie)).status,200);
  assert.equal((await request("category",{action:"rename",id,previous:create.name,name:"Sapatos"},cookie)).status,200);
  assert.equal((await request("category",{action:"delete",id,previous:"Sapatos"},cookie)).status,423);
  const free=await (await request("category",create,cookie)).json();
  assert.equal((await request("category",{action:"delete",id:free.id,previous:create.name},cookie)).status,200);
  const jpeg=await sharp({create:{width:1200,height:900,channels:3,background:"green"}}).jpeg().toBuffer();
  const photo="data:image/jpeg;base64,"+jpeg.toString("base64");
  const album={...update,version:4,category:combo,photos:[photo,photo,photo]};
  const kiosk={id:"cf-custom-1793379623440",brand:"Pipoca"};
  const kioskSave=await request("profile",{...album,...kiosk,version:0,category:"cat-alim",publishPhotos:false},cookie);
  assert.deepEqual(await kioskSave.json(),{version:1});
  const gallery=route.replace("contact","gallery");
  assert.equal((await request("profile",{...album,photos:Array(4).fill(photo)},cookie)).status,400);
  assert.equal((await request("profile",{...album,photos:["data:image/jpeg;base64,YQ=="]},cookie)).status,400);
  assert.equal((await request("profile",album,cookie)).status,200);
  const keys=(await (await request("profile",{id:profile.id,brand:profile.brand},cookie)).json()).photos;
  assert.equal(keys.length,3);
  assert.deepEqual(await (await request(gallery)).json(),[]);
  assert.equal((await request("photo/"+keys[0])).status,404);
  assert.equal((await request("photo/"+keys[0],undefined,cookie)).status,200);
  const publish={...album,photos:keys,publishPhotos:true,version:5,displayName:" Farmácia   Central "};
  assert.equal((await request("profile",publish)).status,401);
  assert.equal((await request("profile",publish,cookie)).status,200);
  assert.equal((await (await request("state")).json()).displayNames[profile.id],"Farmácia Central");
  assert.deepEqual(await (await request(route)).json(),{instagram:profile.instagram,whatsapp:profile.whatsapp});
  assert.deepEqual(await (await request(gallery)).json(),keys);
  const fileResponse=await request("photo/"+keys[0]);
  assert.equal(fileResponse.headers.get("content-type"),"image/webp");
  const bytes=Buffer.from(await fileResponse.arrayBuffer());
  assert.ok(bytes.length<=90*1024);
  assert.equal((await sharp(bytes).metadata()).width,960);
  assert.equal((await request("profile",{...publish,version:6,photos:keys.slice(1),publishPhotos:false},cookie)).status,200);
  assert.equal((await request("photo/"+keys[0],undefined,cookie)).status,404);
  assert.equal((await request("photo/"+keys[1])).status,404);
  assert.ok(!JSON.stringify(publicData).includes(profile.instagram));
  assert.ok(!JSON.stringify(publicData).includes(profile.whatsapp));
  assert.equal(
    (
      await request(
        "occupancy",
        { version: 0, rows: [{ ...attendance.rows[0], client: "private" }] },
        cookie,
      )
    ).status,
    400,
  );
  assert.equal((await request("occupancy", attendance, cookie)).status, 200);
  assert.equal((await request("occupancy", attendance, cookie)).status, 409);
  assert.deepEqual(
    (await (await request("occupancy", undefined, cookie)).json()).rows,
    attendance.rows,
  );
  assert.equal(
    (await request("publish", data, cookie, "http://localhost:2222")).status,
    403,
  );
  assert.equal(
    (
      await request(
        "publish",
        { version: 0, changes: { "verde:INVALIDO": "x" } },
        cookie,
      )
    ).status,
    400,
  );
  for (let i = 0; i < 7; i++) {
    const res = await request(
      "publish",
      { version: i, changes: { "verde:ADDCX1107": "Marca" + i } },
      cookie,
    );
    assert.equal(res.status, 200);
  }
  assert.equal((await request("publish", data, cookie)).status, 409);
  assert.equal(
    (await (await request("history", undefined, cookie)).json()).length,
    5,
  );
  assert.equal(
    (await request("restore", { version: 7, restore: 3 }, cookie)).status,
    200,
  );
  assert.equal((await request("logout", {}, cookie)).status, 200);
  assert.equal((await request("occupancy", undefined, cookie)).status, 401);
  assert.equal((await request("history", undefined, cookie)).status, 401);
  await stop();
  await start();
  const state = await (await request("state")).json();
  assert.deepEqual(state, {
    layouts: {},
    displayNames: { [profile.id]: "Farmácia Central" },
    links: {},
    spaces: {},
    version: 8,
    names: { "verde:ADDCX1107": "Marca1" },
    setup: false,
    admin: false,
  });
  const again = await request("login", { password });
  assert.equal(again.status, 200);
  const reopened=await (await request("profile",kiosk,again.headers.get("set-cookie").split(";")[0])).json();
  assert.equal(reopened.instagram,album.instagram);
  assert.equal(reopened.whatsapp,album.whatsapp);
  assert.equal(reopened.photos.length,3);
  assert.equal(reopened.publishPhotos,false);
  const restored = await (await request("state", undefined, again.headers.get("set-cookie").split(";")[0])).json();
  assert.equal(restored.categories[profile.id],combo);
  assert.equal(restored.options.find(c=>c.id===id).name,"Sapatos");
  assert.ok(!restored.options.some(c=>c.id===free.id));
});

test("Chaves de acesso exigem sessão, senha, origem e desafio válido",async t=>{
  const directory=mkdtempSync(join(tmpdir(),"mall-sync-"));
  const origin="http://localhost:4186";
  const initial=JSON.parse(readFileSync(new URL("../server/initial.json",import.meta.url),"utf8"));
  const server=wayfinder({directory,origin,initial}).listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(async()=>{server.close();await once(server,"close");rmSync(directory,{recursive:true,force:true})});
  const url="http://127.0.0.1:"+server.address().port+"/api/wayfinder/";
  let cookie="";
  const request=(route,body=undefined)=>fetch(url+route,{method:body?"POST":"GET",headers:{cookie,origin,"content-type":"application/json"},body:JSON.stringify(body)});

  const password=randomUUID();
  const code=readFileSync(join(directory,"ativacao.txt"),"utf8");
  const registration={password,label:"Celular"};
  assert.equal((await request("keys")).status,401);
  assert.equal((await request("key-register",registration)).status,401);
  assert.equal((await request("key-remove",{password,id:"x"})).status,401);
  assert.equal((await fetch(url+"key-login",{method:"POST",headers:{origin:"https://example.org","content-type":"application/json"},body:"{}"})).status,403);
  const login=await request("login",{password,code});
  cookie=login.headers.get("set-cookie").split(";")[0];
  assert.deepEqual(await (await request("keys")).json(),[]);
  assert.equal((await request("key-register",{...registration,password:randomUUID()})).status,401);
  assert.equal((await request("key-remove",{password:randomUUID(),id:"x"})).status,401);
  const start=await request("key-register",registration);
  const options=await start.json();
  assert.equal(options.rp.id,"localhost");
  assert.equal(options.authenticatorSelection.userVerification,"required");
  assert.equal(options.authenticatorSelection.residentKey,"required");
  cookie+="; "+start.headers.get("set-cookie").split(";")[0];
  assert.equal((await request("key-register-finish",{response:{id:"invalid"}})).status,401);
  assert.deepEqual(await (await request("keys")).json(),[]);
  await request("logout",{});
  cookie="";
  const challenge=await request("key-login",{});
  const auth=await challenge.json();
  assert.equal(auth.userVerification,"required");
  assert.notEqual(auth.challenge,options.challenge);
  cookie=challenge.headers.get("set-cookie").split(";")[0];
  assert.equal((await request("key-login-finish",{response:{id:"unknown"}})).status,401);
  assert.equal((await request("session")).status,401);
});
