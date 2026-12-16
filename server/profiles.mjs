import { readFileSync } from "node:fs";
const { categories, objects } = JSON.parse(
  readFileSync(new URL("../src/assets/db.json", import.meta.url), "utf8"),
);

export function profiles(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, brand TEXT, category TEXT, instagram TEXT, whatsapp TEXT, version INTEGER)",
  );
  db.exec("CREATE TABLE IF NOT EXISTS published_contacts(id TEXT PRIMARY KEY, version INTEGER NOT NULL)");
  const published = db.prepare("SELECT version FROM published_contacts WHERE id=?");
  const lookup = db.prepare("SELECT * FROM profiles WHERE id=?");
  const list = db.prepare("SELECT id, brand, category FROM profiles");
  const upsert = db.prepare(
    "INSERT INTO profiles VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET brand=excluded.brand, category=excluded.category, instagram=excluded.instagram, whatsapp=excluded.whatsapp, version=excluded.version",
  );
  function brandOf(id, names) {
    const match = /^luc-([a-z]+)-([A-Z0-9]+)$/.exec(id);
    return match
      ? names[match[1] + ":" + match[2]]
      : objects.find((o) => o.id === id)?.name;
  }
  return {
    contact(id, brand, latest) {
      if (!id || !brand) return {};
      const row = lookup.get(id);
      if (!row || row.brand !== brand || published.get(id)?.version !== row.version ||
          brandOf(id, JSON.parse(latest().names)) !== brand) return {};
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
    handle(body, latest, send) {
      const { id, brand, category, instagram, whatsapp, version } = body;
      if (typeof id !== "string" || !brand || typeof brand !== "string")
        return send(400);
      db.exec("BEGIN IMMEDIATE");
      try {
        if (brandOf(id, JSON.parse(latest().names)) !== brand) return send(409);
        const row = lookup.get(id);
        const current = row?.version ?? 0;
        if (version === undefined)
          return send(
            200,
            row?.brand === brand
              ? row
              : { version: current, instagram: "", whatsapp: "" },
          );
        if (version !== current) return send(409);
        if (category !== "" && !categories.some((c) => c.id === category))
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
        upsert.run(id, brand, category, instagram, whatsapp, current + 1);
        if (body.publishContacts === true)
          db.prepare("INSERT OR REPLACE INTO published_contacts VALUES (?,?)").run(id, current + 1);
        db.exec("COMMIT");
        return send(200);
      } finally {
        if (db.isTransaction) db.exec("ROLLBACK");
      }
    },
  };
}
