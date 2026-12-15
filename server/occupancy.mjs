// Only attendance flags and reconciliation results belong in the private table.
function valid(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 5000) return false;
  const seen = new Set();
  for (const r of rows) {
    if (
      !r ||
      typeof r !== "object" ||
      Object.keys(r).length !== 8 ||
      !["key", "route", "status", "general", "result", "months", "link"].every(
        (k) => typeof r[k] === "string",
      ) ||
      !/^(verde|branco|azul|roxo|amarelo):[A-Z0-9-]{3,24}$/.test(r.key) ||
      seen.has(r.key) ||
      !/^(ROTA \d{1,3})?$/.test(r.route) ||
      !["ATIVO", "INATIVO"].includes(r.status) ||
      !/^[APN#]{12}$/.test(r.months) ||
      !/^(A|P|N|#)$/.test(r.general) ||
      !/^(A|P|N|#)$/.test(r.result) ||
      !["missing", "ok", "different"].includes(r.link) ||
      typeof r.mapped !== "boolean"
    )
      return false;
    seen.add(r.key);
  }
  return true;
}

export function occupancy(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS attendance(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, updated TEXT NOT NULL, cells TEXT NOT NULL); INSERT OR IGNORE INTO attendance VALUES(1,0,'','[]');",
  );
  return {
    read() {
      const { version, updated, cells } = db
        .prepare("SELECT * FROM attendance WHERE id=1")
        .get();
      return { version, updated, rows: JSON.parse(cells) };
    },
    save({ version, rows }) {
      if (!Number.isSafeInteger(version) || !valid(rows)) return 400;
      const result = db
        .prepare(
          "UPDATE attendance SET version=version+1,updated=?,cells=? WHERE id=1 AND version=?",
        )
        .run(new Date().toISOString(), JSON.stringify(rows), version);
      return result.changes === 1 ? 200 : 409;
    },
  };
}
