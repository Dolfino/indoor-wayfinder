import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { preparePhotos } from "./photos.mjs";
import { profiles } from "./profiles.mjs";
import { occupancy } from "./occupancy.mjs";
import { adjacent, surveyStores, withSpaces, pendingLocation } from "../src/utils/survey.ts";

const derive = promisify(scrypt);
const token = () => randomBytes(32).toString("hex");
const digest = (s) => createHash("sha256").update(s).digest();
const baseCatalog = JSON.parse(
  readFileSync(new URL("../src/assets/luc.json", import.meta.url), "utf8"),
);
const manual = JSON.parse(
  readFileSync(new URL("../src/assets/db.json", import.meta.url), "utf8"),
).objects;
function allowed(key, catalog = baseCatalog) {
  const cell = catalog[key];
  if (!Object.hasOwn(catalog, key)) return false;
  const [, , x, y, w, h] = cell;
  return !manual.some(
    (o) =>
      (o.sectorId || "verde") === key.split(":")[0] &&
      o.x < x + w &&
      o.y < y + h &&
      o.x + (o.width ?? 75) > x &&
      o.y + (o.height ?? 70) > y,
  );
}

export function wayfinder({ directory, origin, initial = {} }) {
  const site = new URL(origin);
  const secure = site.protocol === "https:";
  if (
    origin !== site.origin ||
    (!secure && !["127.0.0.1", "localhost"].includes(site.hostname))
  )
    throw Error("Defina a origem HTTPS ou local do mapa.");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(directory, "mall.sqlite"));
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS admin(id INTEGER PRIMARY KEY CHECK(id=1),salt TEXT NOT NULL,hash BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS revisions(version INTEGER PRIMARY KEY, names TEXT NOT NULL, changed INTEGER NOT NULL, date TEXT NOT NULL);`);
  db.prepare("INSERT OR IGNORE INTO revisions SELECT 0,?,0,'' WHERE NOT EXISTS (SELECT 1 FROM revisions)")
    .run(JSON.stringify(initial));
  // A base anterior omitia estes boxes por sobreposição com desenhos manuais.
  // Migre apenas a base original, sem reaplicar após uma edição ou reversão.
  const boxes = ["verde:RDRJM1271", "verde:RDRJM1275", "verde:RSNJG1272", "verde:RSNJG1276"];
  const original = db.prepare("SELECT names FROM revisions WHERE version=0 AND NOT EXISTS (SELECT 1 FROM revisions WHERE version>0)").get();
  if (original && boxes.every(key => initial[key] === "AERO GIRL" && allowed(key))) {
    const names = JSON.parse(original.names);
    if (boxes.every(key => !Object.hasOwn(names, key))) {
      for (const key of boxes) names[key] = initial[key];
      db.prepare("INSERT OR IGNORE INTO revisions VALUES(1,?,?,?)")
        .run(JSON.stringify(names), boxes.length, new Date().toISOString());
    }
  }
  const attendance = occupancy(db);
  const shops = profiles(db, baseCatalog);
  const activation = join(directory, "ativacao.txt");
  const account = () => db.prepare("SELECT * FROM admin WHERE id=1").get();
  if (!account()) {
    try {
      writeFileSync(activation, token() + "\n", { flag: "wx", mode: 0o600 });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  const sessions = new Map();
  let attempts = [];
  const lifetime = 3600;
  const cookie = secure ? "__Host-wayfinder" : "wayfinder_local";
  const latest = () =>
    db.prepare("SELECT * FROM revisions ORDER BY version DESC LIMIT 1").get();
  db.exec("CREATE TABLE IF NOT EXISTS box_links(version INTEGER PRIMARY KEY REFERENCES revisions(version) ON DELETE CASCADE, links TEXT NOT NULL)");
  const linksAt = version => JSON.parse(db.prepare("SELECT links FROM box_links WHERE version=?").get(version)?.links ?? "{}");
  db.exec("CREATE TABLE IF NOT EXISTS map_spaces(version INTEGER PRIMARY KEY REFERENCES revisions(version) ON DELETE CASCADE, data TEXT NOT NULL)");
  const spacesAt = version => JSON.parse(db.prepare("SELECT data FROM map_spaces WHERE version=?").get(version)?.data ?? "{}");
  function record(old, names, links, spaces) {
    const before = JSON.parse(old.names), prior = linksAt(old.version);
    const previous = spacesAt(old.version);
    const count = [...new Set([...Object.keys(before), ...Object.keys(names), ...Object.keys(previous), ...Object.keys(spaces)])]
      .filter(k => before[k] !== names[k] || prior[k] !== links[k] || JSON.stringify(spaces[k]) !== JSON.stringify(previous[k])).length;
    if (!count) return;
    db.prepare("INSERT INTO revisions VALUES(?,?,?,?)").run(old.version+1, JSON.stringify(names), count, new Date().toISOString());
    db.prepare("INSERT INTO box_links VALUES(?,?)").run(old.version+1, JSON.stringify(links));
    db.prepare("INSERT INTO map_spaces VALUES(?,?)").run(old.version+1, JSON.stringify(spaces));
    db.prepare("DELETE FROM revisions WHERE version<?").run(old.version-4);
  }
  // Runs inside the profile transaction, after image preparation. A failed
  // profile save must never leave a half-registered shop on the public map.
  function assignBoxes(body) {
    const old = latest(), keys = body.boxKeys;
    if (body.mapVersion !== old.version) return 409;
    const spaces = spacesAt(old.version), catalog = withSpaces(baseCatalog,spaces);
    const names = JSON.parse(old.names), links = linksAt(old.version);
    const addresses = body.addresses ?? {};
    if (typeof addresses !== "object" || Array.isArray(addresses)) return 400;
    if (body.drawing !== undefined) {
      const root = keys?.[0], d = body.drawing;
      if (typeof root !== "string" || !/^(verde|azul|amarelo|roxo|branco):M[A-F0-9]{32}$/.test(root) ||
          catalog[root] || !d || !["BOX","LOJA","QUIOSQUE"].includes(d.kind) || !addresses[root]) return 400;
      const {x,y,width:w,height:h} = d;
      if (![x,y,w,h].every(Number.isSafeInteger) || x<0 || y<0 || w<12 || h<12 || x+w>3329 || y+h>3600) return 400;
      const prefix = root.split(":")[0]+":";
      if (Object.entries(catalog).some(([k,[,,a,b,c,e]]) =>
          k.startsWith(prefix) && x<a+c && y<b+e && x+w>a && y+h>b)) return 412;
      catalog[root] = ["",d.kind,x,y,w,h];
      if (!allowed(root,catalog)) return 412;
      spaces[root] = {cell:catalog[root]};
      if (d.entranceX !== undefined || d.entranceY !== undefined) {
        if (!Number.isFinite(d.entranceX) || !Number.isFinite(d.entranceY) ||
            d.entranceX < 0 || d.entranceX > 3329 || d.entranceY < 0 || d.entranceY > 3600) return 400;
        spaces[root].entranceX = d.entranceX;
        spaces[root].entranceY = d.entranceY;
      }
      if (d.description !== undefined) {
        if (typeof d.description !== "string" || d.description.length > 1000) return 400;
        spaces[root].description = d.description.trim();
      }
    }
    const legacy = keys === undefined && manual.some(o => o.id === body.id && ["box","loja","quiosque"].includes(o.type));
    for (const [key,address] of Object.entries(addresses)) {
      if (legacy ? key !== body.id : !Array.isArray(keys) || !keys.includes(key)) return 400;
      if (typeof address?.street !== "string" || typeof address.number !== "string") return 400;
      const street = address.street.trim().replace(/\s+/g," "), number = address.number.trim();
      if (!street || !number || street.length>100 || number.length>20 || /[\p{Cc}\p{Cf}]/u.test(street+number)) return 400;
      spaces[key] = {...spaces[key],street,number};
      if (spaces[key].cell) spaces[key].cell[0] = street;
    }
    if (legacy) {
      record(old,names,links,spaces);
      return 200;
    }
    if (!Array.isArray(keys) || !keys.length || keys.length > Object.keys(catalog).length ||
        new Set(keys).size !== keys.length || keys.some(k => typeof k !== "string" || !allowed(k,catalog) ||
          k.split(":")[0] !== keys[0].split(":")[0])) return 400;
    const root = keys[0];
    if (keys.some(k => pendingLocation(k) && (!spaces[k]?.street || !spaces[k]?.number))) return 400;
    if (body.id !== "luc-"+root.replace(":","-") || typeof body.brand !== "string" ||
        !body.brand.trim() || body.brand.length > 100 || /[\p{Cc}\p{Cf}]/u.test(body.brand)) return 400;
    if (names[root] ? names[root] !== body.brand : body.brand !== body.displayName) return 409;
    if (!names[root] && (/^[=+@-]|^S\/P$/i.test(body.brand) || body.brand !== body.brand.trim().replace(/\s+/g," "))) return 400;
    const reached = new Set([root]);
    for (const key of reached)
      for (const other of keys) if (!reached.has(other) && adjacent(key,other,catalog)) reached.add(other);
    if (reached.size !== keys.length) return 422;
    const stores = surveyStores(names, catalog, manual, links);
    const primary = stores.find(s => s.id === body.id);
    if (names[root] && !primary) return 409;
    if (primary && JSON.stringify(primary.boxKeys) === JSON.stringify(keys)) {
      record(old,names,links,spaces);
      return 200;
    }
    const protectedShop = db.prepare("SELECT 1 FROM profiles WHERE id=? AND (instagram<>'' OR whatsapp<>'' OR category<>'') UNION ALL SELECT 1 FROM shop_photos WHERE shop=?");
    for (const store of stores) {
      if (store === primary || !store.boxKeys?.some(k => reached.has(k))) continue;
      if (!store.boxKeys.every(k => reached.has(k))) return 423;
    }
    for (const key of keys) {
      const id = "luc-"+key.replace(":","-");
      if (key !== root && !primary?.boxKeys.includes(key) && protectedShop.get(id,id)) return 423;
    }
    for (const key of primary?.boxKeys ?? []) {
      delete names[key];
      delete links[key];
    }
    for (const key of keys) {
      names[key] = body.brand;
      links[key] = root;
    }
    record(old,names,links,spaces);
    return 200;
  }
  const history = () =>
    db
      .prepare(
        "SELECT version,date,changed AS count FROM revisions ORDER BY version DESC LIMIT 5 OFFSET 0",
      )
      .all()
      .filter(
        (r) =>
          r.version > 0 &&
          db
            .prepare("SELECT 1 FROM revisions WHERE version=?")
            .get(r.version - 1),
      );
  function publish(body, restore) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const old = latest();
      if (body.version !== old.version) return 409;
      const before = JSON.parse(old.names);
      let names = { ...before };
      let links = linksAt(old.version);
      let spaces = spacesAt(old.version);
      if (restore) {
        if (!Number.isSafeInteger(body.restore)) return 400;
        const previous = db
          .prepare("SELECT names FROM revisions WHERE version=?")
          .get(body.restore - 1);
        if (!previous) return 409;
        names = JSON.parse(previous.names);
        links = linksAt(body.restore - 1);
        spaces = spacesAt(body.restore - 1);
      } else {
        const changes = body.changes;
        if (!changes || typeof changes !== "object" || Array.isArray(changes))
          return 400;
        for (const [key, value] of Object.entries(changes)) {
          if (
            !allowed(key) ||
            typeof value !== "string" ||
            !value.trim() ||
            value.length > 100 ||
            /^[=+@-]|[\u0000-\u001f]|^(SEM MARCA|S\/P|NAO TEM|DESOCUPADO|FECHADO|SEM PLACA|NÃO TEM|VAGO)$/i.test(
              value.trim(),
            )
          )
            return 400;
          names[key] = value.trim();
        }
      }
      for (const [key,root] of Object.entries(links))
        if (names[key] !== names[root]) links[key] = key;
      record(old,names,links,spaces);
      db.exec("COMMIT");
      return 200;
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
    }
  }
  const server = createServer(async (req, res) => {
    function send(status, payload = {}) {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(payload));
    }
    try {
      const route = new URL(req.url, origin).pathname;
      const prefix = "/api/wayfinder/";
      if (!route.startsWith(prefix)) return send(404);
      const action = route.slice(prefix.length);
      const now = Date.now();
      for (const [id, end] of sessions) if (end <= now) sessions.delete(id);
      const id = (req.headers.cookie || "")
        .split(/; */)
        .find((v) => v.startsWith(cookie + "="))
        ?.slice(cookie.length + 1);
      const authenticated = !!id && sessions.has(id);
      const setCookie = (value, ttl) =>
        res.setHeader(
          "Set-Cookie",
          cookie +
            "=" +
            value +
            "; Max-Age=" +
            ttl +
            "; HttpOnly; Path=/; SameSite=Strict" +
            (secure ? "; Secure" : ""),
        );
      if (req.method === "GET") {
        if (action === "occupancy")
          return authenticated ? send(200, attendance.read()) : send(401);
        if (action === "session") return send(authenticated ? 200 : 401);
        if (action === "history")
          return authenticated ? send(200, history()) : send(401);
        if(action==="gallery"){
          const params=new URL(req.url,origin).searchParams;
          return send(200,shops.gallery.publicKeys(params.get("id"),params.get("brand"),latest));
        }
        if(action.startsWith("photo/")){
          const bytes=shops.gallery.read(action.slice(6),authenticated,latest);
          if(!bytes)return send(404);
          res.writeHead(200,{"Content-Type":"image/webp","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
          return res.end(bytes);
        }
        if (action === "contact") {
          const params = new URL(req.url, origin).searchParams;
          return send(200, shops.contact(params.get("id"), params.get("brand"), latest));
        }
        if (action !== "state") return send(404);
        const current = latest();
        const names = JSON.parse(current.names);
        return send(200, {
          version: current.version,
          links: linksAt(current.version),
          spaces: spacesAt(current.version),
          names,
          displayNames: shops.displayNames(names),
          ...(authenticated ? { options: shops.options(), categories: shops.categories(names) } : {}),
          admin: authenticated,
          setup: !account(),
        });
      }
      if (
        req.method !== "POST" ||
        req.headers.origin !== origin ||
        !req.headers["content-type"]?.startsWith("application/json")
      )
        return send(403);
      if (action === "logout") {
        sessions.delete(id);
        setCookie("", 0);
        return send(200);
      }
      if (action !== "login" && !authenticated) return send(401);
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (action === "login" ? 2048 : 1024 * 1024)) return send(413);
        chunks.push(chunk);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString());
      } catch {
        return send(400);
      }
      if (!body || typeof body !== "object") return send(400);
      if (action === "login") {
        attempts = attempts.filter((v) => now - v < 60000);
        if (attempts.length >= 8) return send(429);
        attempts.push(now);
        const existing = account();
        if (
          typeof body.password !== "string" ||
          body.password.length < 12 ||
          body.password.length > 256
        )
          return send(400);
        if (
          !existing &&
          (typeof body.code !== "string" ||
            !timingSafeEqual(
              digest(body.code.trim()),
              digest(readFileSync(activation, "utf8").trim()),
            ))
        )
          return send(401);
        const salt = existing?.salt || token();
        const hash = await derive(body.password, salt, 64);
        if (!existing) {
          if (account()) return send(409);
          db.prepare("INSERT INTO admin VALUES(1,?,?)").run(salt, hash);
          rmSync(activation, { force: true });
        } else if (!timingSafeEqual(existing.hash, hash)) return send(401);
        attempts = [];
        sessions.delete(id);
        const next = token();
        sessions.set(next, Date.now() + lifetime * 1000);
        setCookie(next, lifetime);
        return send(200);
      }
      if (!sessions.has(id)) return send(401);
      if (action === "category") return shops.manage(body, latest, send);
      if (action === "profile") {
        if (typeof body.emptyBox === "string") {
          const key = body.emptyBox;
          const current = latest();
          if (!allowed(key,withSpaces(baseCatalog,spacesAt(current.version))) || JSON.parse(current.names)[key]) return send(409);
          const version = db.prepare("SELECT version FROM profiles WHERE id=?").get("luc-"+key.replace(":","-"))?.version ?? 0;
          return send(200,{version,instagram:"",whatsapp:"",displayName:""});
        }
        if (typeof body.id === "string" && body.id.startsWith("luc-")) {
          const key = body.id.slice(4).replace("-",":");
          const root = linksAt(latest().version)[key];
          if (root && root !== key) return send(409);
        }
        let images;
        if(body.photos!==undefined){
          try { images=await preparePhotos(body.photos); } catch {return send(400);}
          if(!(sessions.get(id)>Date.now()))return send(401);
        }
        return shops.handle(body,latest,send,images,assignBoxes);
      }
      if (action === "occupancy") return send(attendance.save(body));
      if (!["publish", "restore"].includes(action)) return send(404);
      return send(publish(body, action === "restore"));
    } catch {
      if (!res.headersSent) send(500);
    }
  });
  server.on("close", () => db.close());
  return server;
}

if (import.meta.main) {
  const directory =
    process.env.MALL_DATA || join(homedir(), ".indoor-wayfinder");
  const origin = process.env.MALL_ORIGIN || "http://127.0.0.1:4186";
  const initial = process.env.MALL_INITIAL
    ? JSON.parse(readFileSync(process.env.MALL_INITIAL, "utf8"))
    : {};
  wayfinder({ directory, origin, initial }).listen(
    Number(process.env.MALL_PORT || 4190),
    process.env.MALL_HOST || "127.0.0.1",
  );
}
