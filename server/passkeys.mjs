import {randomBytes} from "node:crypto";
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from "@simplewebauthn/server";

export function passkeys(db, origin) {
  const rpID = new URL(origin).hostname;
  db.exec("CREATE TABLE IF NOT EXISTS admin_keys(id TEXT PRIMARY KEY, rp TEXT NOT NULL, label TEXT NOT NULL, public_key BLOB NOT NULL, counter INTEGER NOT NULL, created INTEGER NOT NULL, used INTEGER)");
  const list = () => db.prepare("SELECT id,label,created,used FROM admin_keys WHERE rp=? ORDER BY created DESC").all(rpID);
  const pending = new Map();
  const verification = {expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true};
  async function start(session, label) {
    const now = Date.now();
    for (const [key, entry] of pending) {
      if (entry.end <= now || (session && session === entry.session)) pending.delete(key);
    }
    if (!session && pending.size >= 128) return;
    const options = session ? await generateRegistrationOptions({
      rpID, rpName:"Centro Fashion · Indoor Wayfinder", userName:"Administrador",
      userID: new TextEncoder().encode("wayfinder-admin-1"),
      excludeCredentials:list().map(({id})=>({id})),
      authenticatorSelection:{residentKey:"required",userVerification:"required"},
      attestationType:"none", timeout:90000,
    }) : await generateAuthenticationOptions({rpID,userVerification:"required",timeout:90000});
    const key=randomBytes(32).toString("hex");
    pending.set(key,{session,label,challenge:options.challenge,end:now+120000});
    return {key,options};
  }
  async function finish(key, session, response, active) {
    const entry=pending.get(key);
    pending.delete(key);
    if (!entry || entry.session!==session || entry.end<=Date.now() || typeof response?.id!=="string") return false;
    const opts={...verification,response,expectedChallenge:entry.challenge};
    if (session) {
      const result=await verifyRegistrationResponse(opts).catch(()=>null);
      if (!result?.verified || !active() || list().length>=10) return false;
      const {id,publicKey,counter}=result.registrationInfo.credential;
      return db.prepare("INSERT OR IGNORE INTO admin_keys VALUES(?,?,?,?,?,?,NULL)")
        .run(id,rpID,entry.label,publicKey,counter,Date.now()).changes===1;
    }
    const row=db.prepare("SELECT id,public_key,counter FROM admin_keys WHERE rp=? AND id=?").get(rpID,response.id);
    if (!row) return false;
    const result=await verifyAuthenticationResponse({...opts,
      credential:{id:row.id,publicKey:row.public_key,counter:row.counter},
    }).catch(()=>null);
    if (!result?.verified) return false;
    return db.prepare("UPDATE admin_keys SET used=?,counter=? WHERE id=? AND rp=? AND counter=? AND public_key=?")
      .run(Date.now(),result.authenticationInfo.newCounter,row.id,rpID,row.counter,row.public_key).changes===1;
  }
  function remove(id) {
    return typeof id==="string" && db.prepare("DELETE FROM admin_keys WHERE id=? AND rp=?").run(id,rpID).changes===1;
  }
  return {list,start,finish,remove};
}
