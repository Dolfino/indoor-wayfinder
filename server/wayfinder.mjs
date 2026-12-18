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
import { adjacent, surveyStores, withSpaces, pendingLocation, releaseKeys } from "../src/utils/survey.ts";

const derive = promisify(scrypt);
const token = () => randomBytes(32).toString("hex");
const digest = (s) => createHash("sha256").update(s).digest();
const baseCatalog = JSON.parse(
  readFileSync(new URL("../src/assets/luc.json", import.meta.url), "utf8"),
);
import { passkeys } from "./passkeys.mjs";
import { infrastructure } from "./infrastructure.mjs";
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
  const layouts=infrastructure(db);
  let manual=layouts.objects();
  function allowed(key, catalog = baseCatalog, spaces = {}) {
    const cell = catalog[key];
    if (!Object.hasOwn(catalog, key)) return false;
    const [, , x, y, w, h] = cell;
    return !manual.some(
      (o) =>
        !spaces[o.id]?.released && (o.sectorId || "verde") === key.split(":")[0] &&
        o.x < x + w &&
        o.y < y + h &&
        o.x + (o.width ?? 75) > x &&
        o.y + (o.height ?? 70) > y,
    );
  }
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
  // WebAuthn uses a domain name. The local preview also serves localhost.
  const keyOrigin = !secure && site.hostname==="127.0.0.1" ? origin.replace("127.0.0.1","localhost") : origin;
  const keys = passkeys(db,keyOrigin);
  let attempts = [];
  const lifetime = 3600;
  const cookie = secure ? "__Host-wayfinder" : "wayfinder_local";
  const latest = () =>
    db.prepare("SELECT * FROM revisions ORDER BY version DESC LIMIT 1").get();
  db.exec("CREATE TABLE IF NOT EXISTS box_links(version INTEGER PRIMARY KEY REFERENCES revisions(version) ON DELETE CASCADE, links TEXT NOT NULL)");
  const linksAt = version => JSON.parse(db.prepare("SELECT links FROM box_links WHERE version=?").get(version)?.links ?? "{}");
  db.exec("CREATE TABLE IF NOT EXISTS map_spaces(version INTEGER PRIMARY KEY REFERENCES revisions(version) ON DELETE CASCADE, data TEXT NOT NULL)");
  const spacesAt = version => JSON.parse(db.prepare("SELECT data FROM map_spaces WHERE version=?").get(version)?.data ?? "{}");
  const shops = profiles(db, baseCatalog, id => spacesAt(latest().version)[id]?.released);
  function archives(){
    return db.prepare("SELECT * FROM released_shops ORDER BY released_at DESC").all()
      .map(row=>({...row,...JSON.parse(row.data)})).filter(a=>a.target===a.shop.id);
  }
  function recover(body){
    db.exec("BEGIN IMMEDIATE");
    try {
      const old=latest();
      const entry=archives().find(a=>a.archive_id===body.archiveId);
      if (!entry || body.mapVersion!==old.version) return 409;
      const {target,shop,addresses,displayName,profile}=entry;
      const keys=Object.keys(addresses), names=JSON.parse(old.names), links=linksAt(old.version);
      const spaces=spacesAt(old.version), catalog=withSpaces(baseCatalog,spaces);
      if (!keys.length || keys.some(k=>names[k] || links[k] || !allowed(k,catalog,spaces))) return 412;
      if (shop.boxKeys) {
        const root=shop.boxKeys[0];
        if (!keys.includes(root)) return 412;
        for(const key of keys) {
          names[key]=shop.brand;
          links[key]=root;
        }
      } else {
        if (!spaces[target]?.released) return 412;
        delete spaces[target].released;
        if (!spaces[target].street) delete spaces[target];
        for (const key of keys) if (spaces[key]?.preset) delete spaces[key];
      }
      const current=db.prepare("SELECT version,brand FROM profiles WHERE id=?").get(target);
      if (current?.brand) return 412;
      const version=(current?.version ?? 0)+1, brand=shop.brand ?? shop.name;
      const options=new Set(shops.options().map(c=>c.id));
      const category=(profile?.category ?? shop.categoryId ?? "").split(",").filter(id=>options.has(id)).join(",");
      db.prepare("INSERT OR REPLACE INTO profiles VALUES(?,?,?,?,?,?)")
        .run(target,brand,category,profile?.instagram ?? "",profile?.whatsapp ?? "",version);
      if (displayName) db.prepare("INSERT OR REPLACE INTO shop_names VALUES(?,?,?)").run(target,brand,displayName);
      db.prepare("UPDATE shop_photos SET shop=?,visible=0 WHERE shop=? AND brand=?").run(target,entry.archive_id,brand);
      db.prepare("DELETE FROM published_contacts WHERE id=?").run(target);
      db.prepare("DELETE FROM released_shops WHERE archive_id=?").run(entry.archive_id);
      record(old,names,links,spaces);
      db.exec("COMMIT");
      return 200;
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
    }
  }
  db.exec("CREATE TABLE IF NOT EXISTS released_shops(archive_id TEXT PRIMARY KEY, released_at TEXT NOT NULL, data TEXT NOT NULL)");
  function removeDrawing(body) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const old = latest(), key = body.key;
      if (old.version !== body.mapVersion) return 409;
      const spaces = spacesAt(old.version), names = JSON.parse(old.names), links = linksAt(old.version);
      if (typeof key !== "string" || !/^(verde|branco|azul|amarelo|roxo):M[A-F0-9]{32}$/.test(key) ||
          !spaces[key]?.cell || spaces[key].preset || baseCatalog[key]) return 400;
      if (names[key] || links[key] || Object.values(links).includes(key)) return 409;
      delete spaces[key];
      record(old,names,links,spaces);
      db.exec("COMMIT");
      return 200;
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
    }
  }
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
  function release(body) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const old = latest();
      if (body.mapVersion !== old.version) return 409;
      const {id,brand,version} = body;
      if (typeof id !== "string" || typeof brand !== "string") return 400;
      const current = db.prepare("SELECT version FROM profiles WHERE id=?").get(id)?.version ?? 0;
      if (version !== current) return 409;
      const names = JSON.parse(old.names), links = linksAt(old.version), spaces = spacesAt(old.version);
      const catalog = withSpaces(baseCatalog,spaces);
      const active = manual.filter(o => !spaces[o.id]?.released);
      const legacy = active.find(o => o.id === id && !o.portalToSectorId && ["box","loja","quiosque"].includes(o.type));
      const shop = legacy ?? surveyStores(names,catalog,active,links,spaces).find(o => o.id === id);
      if (!shop || (shop.brand ?? shop.name) !== brand) return 409;
      const keys = releaseKeys(shop,catalog);
      if (JSON.stringify(keys) !== JSON.stringify(body.keys)) return 409;
      if (legacy) {
        if (keys.some(k => names[k])) return 409;
        const address = spaces[id] ?? {street:"",number:""};
        spaces[id] = {...address,released:true};
        if (!keys.length) {
          const key = legacy.sectorId+":M"+randomBytes(16).toString("hex").toUpperCase();
          const cell = [address.street,legacy.type.toUpperCase(),legacy.x,legacy.y,legacy.width,legacy.height];
          catalog[key] = cell;
          spaces[key] = {...address,cell,preset:true,entranceX:legacy.entranceX,entranceY:legacy.entranceY};
          keys.push(key);
        }
      }
      if (!keys.length || keys.some(k => !allowed(k,catalog,spaces))) return 412;
      for (const key of keys) {
        delete names[key];
        delete links[key];
      }
      // Keep a version tombstone to reject stale forms even for the same brand.
      for (const target of new Set([id,...keys.map(k=>"luc-"+k.replace(":","-"))])) {
        const profile = db.prepare("SELECT * FROM profiles WHERE id=?").get(target);
        if (target === id || profile?.brand) {
          const archive = "archive-"+token();
          const displayName = db.prepare("SELECT name FROM shop_names WHERE id=?").get(target)?.name;
          const addresses = Object.fromEntries(keys.map(k=>[k,spaces[k] ?? catalog[k]]));
          db.prepare("INSERT INTO released_shops VALUES (?,?,?)").run(archive,new Date().toISOString(),
            JSON.stringify({target,shop,profile,displayName,addresses}));
          // Archive photos without copying blobs or keeping any public keys active.
          db.prepare("UPDATE shop_photos SET shop=?,visible=0 WHERE shop=?").run(archive,target);
        }
        db.prepare("DELETE FROM published_contacts WHERE id=?").run(target);
        db.prepare("DELETE FROM shop_names WHERE id=?").run(target);
        db.prepare("UPDATE profiles SET brand='',category='',instagram='',whatsapp='',version=version+1 WHERE id=?").run(target);
      }
      record(old,names,links,spaces);
      db.exec("COMMIT");
      return 200;
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
    }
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
      if (!allowed(root,catalog,spaces)) return 412;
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
        new Set(keys).size !== keys.length || keys.some(k => typeof k !== "string" || !allowed(k,catalog,spaces) ||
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
    const stores = surveyStores(names, catalog, manual.filter(o=>!spaces[o.id]?.released), links);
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
            !allowed(key,baseCatalog,spaces) ||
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
        if (action === "keys") return authenticated ? send(200,keys.list()) : send(401);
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
        if (action==="archives") {
          if (!authenticated) return send(401);
          const names=JSON.parse(latest().names);
          return send(200,archives().map(a=>({
            id:a.archive_id, date:a.released_at, sector:a.shop.sectorId, name:a.displayName || a.shop.brand || a.shop.name,
            count:Object.keys(a.addresses).length, occupied:Object.keys(a.addresses).some(k=>!!names[k]),
            address:a.shop.address || a.shop.desc,
          })));
        }
        if (action !== "state") return send(404);
        const current = latest();
        const names = JSON.parse(current.names);
        return send(200, {
          version: current.version,
          links: linksAt(current.version),
          spaces: spacesAt(current.version),
          names,
          layouts:layouts.snapshot(),
          displayNames: shops.displayNames(names),
          ...(authenticated ? { options: shops.options(), categories: shops.categories(names) } : {}),
          admin: authenticated,
          setup: !account(),
        });
      }
      if (
        req.method !== "POST" ||
        (req.headers.origin !== origin && req.headers.origin !== keyOrigin) ||
        !req.headers["content-type"]?.startsWith("application/json")
      )
        return send(403);
      if (action === "logout") {
        sessions.delete(id);
        setCookie("", 0);
        return send(200);
      }
      const keyLogin = action==="key-login" || action==="key-login-finish";
      if (action !== "login" && !keyLogin && !authenticated) return send(401);
      if (action.startsWith("key-") && req.headers.origin!==keyOrigin) return send(403);
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (action === "login" ? 2048 : action.startsWith("key-") ? 65536 : 1024 * 1024)) return send(413);
        chunks.push(chunk);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString());
      } catch {
        return send(400);
      }
      if (!body || typeof body !== "object") return send(400);
      function signIn() {
        sessions.delete(id);
        const next = token();
        sessions.set(next, Date.now() + lifetime * 1000);
        setCookie(next, lifetime);
        return send(200);
      }
      const manage=action==="key-register" || action==="key-remove";
      if (action === "login" || manage) {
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
        if(manage && !existing) return send(401);
        const salt = existing?.salt || token();
        const hash = await derive(body.password, salt, 64);
        if (!existing) {
          if (account()) return send(409);
          db.prepare("INSERT INTO admin VALUES(1,?,?)").run(salt, hash);
          rmSync(activation, { force: true });
        } else if (!timingSafeEqual(existing.hash, hash)) return send(401);
        attempts = [];
        if (!manage) return signIn();
        if (!(sessions.get(id)>Date.now())) return send(401);
        if (action==="key-remove") {
          if(!keys.remove(body.id))return send(404);
          for(const other of sessions.keys())if(other!==id)sessions.delete(other);
          return send(200,keys.list());
        }
        if(typeof body.label!=="string" || !body.label.trim() || body.label.length>50 || keys.list().length>=10)return send(400);
      }
      if (action==="key-register" || action==="key-login" || action==="key-register-finish" || action==="key-login-finish") {
        const name=cookie+"_challenge";
        const challenge=(req.headers.cookie || "").split(/; */).find(c=>c.startsWith(name+"="))?.slice(name.length+1);
        const session=keyLogin ? null : id;
        if (!action.endsWith("-finish")) {
          const start=await keys.start(session,keyLogin ? undefined : body.label.trim());
          if (!start) return send(429);
          res.setHeader("Set-Cookie",name+"="+start.key+"; Max-Age=120; HttpOnly; Path=/; SameSite=Strict"+(secure?"; Secure":""));
          return send(200,start.options);
        }
        if (!await keys.finish(challenge,session,body.response,()=>sessions.get(id)>Date.now())) return send(401);
        return keyLogin ? signIn() : send(200,keys.list());
      }
      if (!sessions.has(id)) return send(401);
      if (action === "category") return shops.manage(body, latest, send);
      if (action === "recover") return send(recover(body));
      if (action === "infrastructure") {
        const status=layouts.publish(body,objects=>{
          const old=latest(), spaces=spacesAt(old.version), catalog=withSpaces(baseCatalog,spaces);
          const occupied=Object.keys(JSON.parse(old.names)).filter(k=>k.startsWith(body.sector+":") && catalog[k] && allowed(k,catalog,spaces));
          return objects.every(o=>!occupied.some(k=>{
            const [,,x,y,w,h]=catalog[k];
            return x<o.x+o.width && x+w>o.x && y<o.y+o.height && y+h>o.y;
          }));
        });
        if (status===200) manual=layouts.objects();
        return send(status);
      }
      if (action === "release") return send(release(body));
      if (action === "remove-drawing") return send(removeDrawing(body));
      if (action === "profile") {
        if (typeof body.emptyBox === "string") {
          const key = body.emptyBox;
          const current = latest();
          const spaces = spacesAt(current.version);
          if (!allowed(key,withSpaces(baseCatalog,spaces),spaces) || JSON.parse(current.names)[key]) return send(409);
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
