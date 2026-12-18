import { photos } from "./photos.mjs";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
const { categories, objects } = JSON.parse(
  readFileSync(new URL("../src/assets/db.json", import.meta.url), "utf8"),
);

export function profiles(db, catalog, released) {
  db.exec("BEGIN IMMEDIATE");
  try {
    if (
      !db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='shop_categories'",
        )
        .get()
    ) {
      db.exec(
        "CREATE TABLE shop_categories(id TEXT PRIMARY KEY, name TEXT NOT NULL)",
      );
      const seed = db.prepare("INSERT INTO shop_categories VALUES(?,?)");
      for (const c of categories) seed.run(c.id, c.name);
    }
    db.exec("COMMIT");
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
  const options = () =>
    db.prepare("SELECT id,name FROM shop_categories ORDER BY rowid").all();
  const normalize = (s) =>
    s
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  db.exec(
    "CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, brand TEXT, category TEXT, instagram TEXT, whatsapp TEXT, version INTEGER)",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS published_contacts(id TEXT PRIMARY KEY, version INTEGER NOT NULL)",
  );
  const published = db.prepare(
    "SELECT version FROM published_contacts WHERE id=?",
  );
  const lookup = db.prepare("SELECT * FROM profiles WHERE id=?");
  // Keep the survey brand as the identity for photos, contacts and later imports.
  db.exec("CREATE TABLE IF NOT EXISTS shop_names(id TEXT PRIMARY KEY, brand TEXT NOT NULL, name TEXT NOT NULL)");
  const displayName = db.prepare("SELECT name FROM shop_names WHERE id=? AND brand=?");
  const renamed = db.prepare("SELECT id,brand,name FROM shop_names");
  const list = db.prepare("SELECT id, brand, category FROM profiles");
  const upsert = db.prepare(
    "INSERT INTO profiles VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET brand=excluded.brand, category=excluded.category, instagram=excluded.instagram, whatsapp=excluded.whatsapp, version=excluded.version",
  );
  function brandOf(id, names) {
    const match = /^luc-([a-z]+)-([A-Z0-9]+)$/.exec(id);
    return match
      ? names[match[1] + ":" + match[2]]
      : released(id) ? undefined : objects.find((o) => o.id === id)?.name;
  }
  const gallery=photos(db,brandOf);
  return {
    gallery,
    options,
    displayNames(names) {
      return Object.fromEntries(renamed.all()
        .filter(r => brandOf(r.id, names) === r.brand)
        .map(r => [r.id, r.name]));
    },
    manage(body, latest, send) {
      const { action, id, previous } = body;
      const name =
        typeof body.name === "string"
          ? body.name.trim().replace(/\s+/g, " ")
          : "";
      if (!["create", "rename", "delete"].includes(action)) return send(400);
      db.exec("BEGIN IMMEDIATE");
      try {
        const all = options();
        if (
          action !== "create" &&
          !all.some((c) => c.id === id && c.name === previous)
        )
          return send(409);
        let key = id;
        if (action === "delete") {
          const names = JSON.parse(latest().names);
          const assigned = new Map(
            list
              .all()
              .filter((r) => brandOf(r.id, names) === r.brand)
              .map((r) => [r.id, r.category]),
          );
          const linked =
            [...assigned.values()].some((v) => v.split(",").includes(id)) ||
            objects.some((o) => !assigned.has(o.id) && o.categoryId === id) ||
            (id === "cat-alim" &&
              Object.keys(names).some(
                (k) =>
                  catalog[k]?.[1] === "ALIMENTACAO" &&
                  !assigned.has("luc-" + k.replace(":", "-")),
              ));
          if (linked) return send(423);
          db.prepare("DELETE FROM shop_categories WHERE id=?").run(id);
        } else {
          if (
            name.length > 60 ||
            !/[\p{L}\p{N}]/u.test(name) ||
            normalize(name) === "sem categoria"
          )
            return send(400);
          if (
            all.some(
              (c) =>
                (action === "create" || c.id !== id) &&
                normalize(c.name) === normalize(name),
            )
          )
            return send(422);
          if (action === "create") {
            key = "cat-" + randomUUID();
            db.prepare("INSERT INTO shop_categories VALUES(?,?)").run(
              key,
              name,
            );
          } else
            db.prepare("UPDATE shop_categories SET name=? WHERE id=?").run(
              name,
              id,
            );
        }
        db.exec("COMMIT");
        return send(200, { id: key, options: options() });
      } finally {
        if (db.isTransaction) db.exec("ROLLBACK");
      }
    },
    contact(id, brand, latest) {
      if (!id || !brand) return {};
      const row = lookup.get(id);
      if (
        !row ||
        row.brand !== brand ||
        published.get(id)?.version !== row.version ||
        brandOf(id, JSON.parse(latest().names)) !== brand
      )
        return {};
      return { instagram: row.instagram, whatsapp: row.whatsapp };
    },
    categories(names) {
      return Object.fromEntries(
        list
          .all()
          .filter((r) => brandOf(r.id, names) === r.brand)
          .map((r) => [r.id, r.category]),
      );
    },
    handle(body, latest, send, images, assignBoxes) {
      const { id, brand, category, instagram, whatsapp, version } = body;
      if (typeof id !== "string" || !brand || typeof brand !== "string")
        return send(400);
      db.exec("BEGIN IMMEDIATE");
      try {
        if (body.boxKeys !== undefined || body.addresses !== undefined || body.drawing !== undefined) {
          if (!Number.isSafeInteger(version)) return send(400);
          const status = assignBoxes(body);
          if (status !== 200) return send(status);
        }
        if (brandOf(id, JSON.parse(latest().names)) !== brand) return send(409);
        const row = lookup.get(id);
        const current = row?.version ?? 0;
        if (version === undefined)
          return send(
            200,
            row?.brand === brand
              ? {...row,displayName:displayName.get(id,brand)?.name ?? brand,...gallery.fields(id,brand)}
              : { version: current, instagram: "", whatsapp: "" },
          );
        if (version !== current) return send(409);
        if (body.displayName !== undefined) {
          if (typeof body.displayName !== "string") return send(400);
          const name = body.displayName.trim().replace(/\s+/gu, " ");
          if (!name || name.length > 100 || /[\p{Cc}\p{Cf}]/u.test(name)) return send(400);
          if (name === brand) db.prepare("DELETE FROM shop_names WHERE id=?").run(id);
          else db.prepare("INSERT OR REPLACE INTO shop_names VALUES (?,?,?)").run(id, brand, name);
        }
        const valid = new Set(options().map((c) => c.id));
        const ids =
          typeof category === "string" && category ? category.split(",") : [];
        if (
          typeof category !== "string" ||
          ids.length !== new Set(ids).size ||
          ids.some((k) => !valid.has(k))
        )
          return send(400);
        if (
          typeof instagram !== "string" ||
          (instagram &&
            !/^(?!\.)(?!.*\.\.)(?!.*\.$)[a-zA-Z0-9._]{1,30}$/.test(instagram))
        )
          return send(400);
        if (
          typeof whatsapp !== "string" ||
          (whatsapp && !/^\+[1-9]\d{9,14}$/.test(whatsapp))
        )
          return send(400);
        if(images && !gallery.replace(id,brand,images,body.publishPhotos===true))return send(400);
        upsert.run(id, brand, category, instagram, whatsapp, current + 1);
        if (body.publishContacts === true)
          db.prepare(
            "INSERT OR REPLACE INTO published_contacts VALUES (?,?)",
          ).run(id, current + 1);
        db.exec("COMMIT");
        return send(200, {version:current+1});
      } finally {
        if (db.isTransaction) db.exec("ROLLBACK");
      }
    },
  };
}
