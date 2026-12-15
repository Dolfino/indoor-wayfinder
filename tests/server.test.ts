import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { wayfinder } from "../server/wayfinder.mjs";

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
    version: 8,
    names: { "verde:ADDCX1107": "Marca1" },
    setup: false,
    admin: false,
  });
  assert.equal((await request("login", { password })).status, 200);
});
