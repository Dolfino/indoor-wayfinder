import sharp from "sharp";
import { randomUUID } from "node:crypto";

// Resize before starting the synchronous profile transaction.
export async function preparePhotos(items) {
  if (!Array.isArray(items) || items.length > 3) throw Error();
  const result = [];
  for (const item of items) {
    if (typeof item !== "string") throw Error();
    if (/^[a-f0-9-]{36}$/.test(item)) {
      result.push({ key: item });
      continue;
    }
    const prefix = "data:image/jpeg;base64,";
    if (!item.startsWith(prefix) || item.length > 310000) throw Error();
    const bytes = Buffer.from(item.slice(prefix.length), "base64");
    if (bytes.readUInt16BE(0) !== 0xffd8) throw Error();
    const source = sharp(bytes, { limitInputPixels: 1600000 }).rotate();
    let image;
    for (const [size, quality] of [
      [960, 78],
      [800, 68],
      [640, 56],
      [480, 45],
    ]) {
      image = await source
        .clone()
        .resize(size, size, { fit: "inside", withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();
      if (image.length <= 90 * 1024) break;
    }
    if (image.length > 90 * 1024) throw Error();
    result.push({ key: randomUUID(), image });
  }
  if (new Set(result.map((p) => p.key)).size !== items.length) throw Error();
  return result;
}

export function photos(db, brandOf) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS shop_photos(key TEXT PRIMARY KEY, shop TEXT, brand TEXT, pos INTEGER, visible INTEGER, image BLOB); CREATE INDEX IF NOT EXISTS photos_shop ON shop_photos(shop,brand)",
  );
  const list = db.prepare(
    "SELECT key,visible FROM shop_photos WHERE shop=? AND brand=? ORDER BY pos",
  );
  return {
    fields(id, brand) {
      const rows = list.all(id, brand);
      return {
        photos: rows.map((r) => r.key),
        publishPhotos: !!rows[0]?.visible,
      };
    },
    publicKeys(id, brand, latest) {
      if (!id || !brand || brandOf(id, JSON.parse(latest().names)) !== brand)
        return [];
      return list
        .all(id, brand)
        .filter((r) => r.visible)
        .map((r) => r.key);
    },
    read(key, admin, latest) {
      const row = db.prepare("SELECT * FROM shop_photos WHERE key=?").get(key);
      if (
        !row ||
        (!admin && !row.visible) ||
        brandOf(row.shop, JSON.parse(latest().names)) !== row.brand
      )
        return;
      return row.image;
    },
    replace(id, brand, items, publish) {
      const old = list.all(id, brand);
      if (items.some((p) => !p.image && !old.some((r) => r.key === p.key)))
        return false;
      db.prepare("DELETE FROM shop_photos WHERE shop=? AND brand<>?").run(
        id,
        brand,
      );
      for (const r of old)
        if (!items.some((p) => p.key === r.key))
          db.prepare("DELETE FROM shop_photos WHERE key=?").run(r.key);
      items.forEach(({ key, image }, pos) => {
        if (image)
          db.prepare("INSERT INTO shop_photos VALUES(?,?,?,?,?,?)").run(
            key,
            id,
            brand,
            pos,
            Number(publish),
            image,
          );
        else
          db.prepare("UPDATE shop_photos SET pos=?,visible=? WHERE key=?").run(
            pos,
            Number(publish),
            key,
          );
      });
      return true;
    },
  };
}
