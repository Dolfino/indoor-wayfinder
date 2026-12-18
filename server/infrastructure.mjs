import {readFileSync} from "node:fs";

const base = JSON.parse(readFileSync(new URL("../src/assets/db.json", import.meta.url),"utf8"));
const sectors = ["verde","branco","azul","amarelo","roxo"];
const kinds = ["elevador","escada","escada_rolante","esteira_rolante","entrada_saida","banheiro","servico"];
const commercial = o => ["box","loja","quiosque"].includes(o.type);
const coordinate = (v,max) => Number.isFinite(v) && v>=0 && v<=max;
const point = (x,y) => coordinate(x,3329) && coordinate(y,3600);
const text = (s,max) => typeof s==="string" && s.length<=max && !/[\p{Cc}\p{Cf}]/u.test(s);
const groups = ["objects","locationPoints","corridorLines"];
const fields = {
  objects:["type","categoryId","desc","x","y","width","height","entranceX","entranceY","portalToSectorId","portalTargetObjectId"],
  locationPoints:["cx","cy"],
  corridorLines:["x1","x2","y1","y2"],
};

function valid(group,o) {
  if (!o || !text(o.name,160) || !o.name.trim() || !text(o.id,150) || !o.id.trim() ||
      o.id.startsWith("luc-") || Object.hasOwn(Object.prototype,o.id)) return false;
  if (group==="locationPoints") return point(o.cx,o.cy);
  if (group==="corridorLines") return point(o.x1,o.y1) && point(o.x2,o.y2) && (o.x1!==o.x2 || o.y1!==o.y2);
  return kinds.includes(o.type) && text(o.categoryId,100) && text(o.desc,1000) &&
    point(o.x,o.y) && point(o.width,o.height) && o.width>0 && o.height>0 &&
    point(o.x+o.width,o.y+o.height) && point(o.entranceX,o.entranceY) &&
    (!o.portalToSectorId || (sectors.includes(o.portalToSectorId) && o.portalToSectorId!==o.sectorId)) &&
    (!o.portalTargetObjectId || text(o.portalTargetObjectId,150));
}

export function infrastructure(db) {
  db.exec("CREATE TABLE IF NOT EXISTS infrastructure(sector TEXT, version INTEGER, data TEXT NOT NULL, PRIMARY KEY(sector,version))");
  const latest = db.prepare("SELECT version,data FROM infrastructure WHERE sector=? ORDER BY version DESC LIMIT 1");
  function snapshot(){
    const result = {};
    for (const sector of sectors) {
      const row=latest.get(sector);
      if (row) result[sector]={...JSON.parse(row.data),version:row.version};
    }
    return result;
  }
  function combined(layouts,group) {
    return [...base[group].filter(o=>!layouts[o.sectorId] || (group==="objects" && commercial(o))),
      ...Object.values(layouts).flatMap(l=>l[group])];
  }
  function publish({sector,version,layout},check) {
    if (!sectors.includes(sector) || !layout) return 400;
    db.exec("BEGIN IMMEDIATE");
    try {
      const layouts=snapshot();
      if (version!==(layouts[sector]?.version ?? 0)) return 409;
      const clean={};
      layouts[sector]=clean;
      for (const group of groups) {
        const rows=layout[group];
        if (!Array.isArray(rows) || rows.length>2000 || (group!=="objects" && !rows.length) ||
            rows.some(o=>!valid(group,o) || o.sectorId!==sector)) return 400;
        clean[group]=rows.map(o=>Object.fromEntries(["id","name","sectorId",...fields[group]].map(k=>[k,o[k]])));
        const ids=combined(layouts,group).map(o=>o.id);
        if (new Set(ids).size!==ids.length) return 400;
      }
      if (!check(clean.objects)) return 412;
      db.prepare("INSERT INTO infrastructure VALUES(?,?,?)").run(sector,version+1,JSON.stringify(clean));
      db.prepare("DELETE FROM infrastructure WHERE sector=? AND version<?").run(sector,version-4);
      db.exec("COMMIT");
      return 200;
    } finally {
      if(db.isTransaction) db.exec("ROLLBACK");
    }
  }
  return {snapshot,publish,objects:()=>combined(snapshot(),"objects")};
}
