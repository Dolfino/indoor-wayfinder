import {useEffect,useState} from "react";
import {FiKey,FiShield} from "react-icons/fi";
import {api} from "@/utils/useSharedSurvey";

type KeyInfo={id:string;label:string;created:number;used:number|null};
const supported=window.isSecureContext && !!window.PublicKeyCredential && location.hostname!=="127.0.0.1";
const primary="flex gap-2 items-center justify-center rounded-lg p-3 font-semibold bg-emerald-800 text-white disabled:opacity-60";
const field="block w-full mt-1 rounded-lg border p-3 text-base font-normal";
const date=(time:number)=>new Date(time).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});

function message(e:unknown){
  if(e instanceof Error && e.name==="Error")return e.message;
  return "O aparelho não confirmou a chave. Tente novamente ou use a senha.";
}
function LocalLink(){
  return location.hostname==="127.0.0.1"?
    <a className="text-emerald-800 underline" href={location.origin.replace("127.0.0.1","localhost")+"/?admin=1"}>Abrir a prévia com chaves de acesso em localhost</a>:
    <p>Use um navegador compatível com chaves de acesso em uma conexão segura.</p>;
}

export function KeyLogin({busy,wait,fail,refresh}:{
  busy:boolean;wait:(b:boolean)=>void;fail:(s:string)=>void;refresh:()=>Promise<void>
}){
  if(!supported)return location.hostname==="127.0.0.1"?<LocalLink/>:null;
  return <button type="button" className={primary} disabled={busy} onClick={async()=>{
    wait(true);fail("");
    try {
      const {startAuthentication}=await import("@simplewebauthn/browser");
      const optionsJSON=await api<Parameters<typeof startAuthentication>[0]["optionsJSON"]>("key-login",{});
      const response=await startAuthentication({optionsJSON});
      await api("key-login-finish",{response});
      await refresh();
    } catch(e){fail(message(e))}
    finally{wait(false)}
  }}><FiKey size={18}/>Entrar com chave de acesso</button>;
}

export default function AdminKeys(){
  const [keys,setKeys]=useState<KeyInfo[]>();
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  const [notice,notify]=useState("");
  const [target,choose]=useState<KeyInfo>();
  useEffect(()=>{
    let active=true;
    api<KeyInfo[]>("keys").then(list=>{if(active)setKeys(list)}).catch(e=>{if(active)fail(message(e))});
    return ()=>{active=false};
  },[]);
  return <div className="text-sm max-w-xl mx-auto">
    <h3 className="text-lg font-bold flex items-center gap-2"><FiShield className="text-emerald-800"/>Chaves de acesso</h3>
    <p className="mt-2 mb-4 text-slate-600">Entre com a digital, o rosto ou o PIN do aparelho. A senha administrativa continua disponível. Uma chave pode ser sincronizada entre seus aparelhos.</p>
    {keys && <form key={target?.id??"new"} className="bg-white border rounded-xl p-4 grid gap-3 mb-5" onSubmit={async e=>{
      e.preventDefault();
      if(busy)return;
      const form=e.currentTarget;
      const body=Object.fromEntries(new FormData(form));
      wait(true);fail("");notify("");
      try{
        if(target){
          setKeys(await api<KeyInfo[]>("key-remove",{id:target.id,password:body.password}));
          notify("Chave revogada. As outras sessões foram encerradas.");
          choose(undefined);
        }else{
          const {startRegistration}=await import("@simplewebauthn/browser");
          const optionsJSON=await api<Parameters<typeof startRegistration>[0]["optionsJSON"]>("key-register",body);
          const response=await startRegistration({optionsJSON});
          setKeys(await api<KeyInfo[]>("key-register-finish",{response}));
          notify("Chave cadastrada. Na próxima entrada, escolha “Entrar com chave de acesso”.");
        }
        form.reset();
      }catch(e){fail(message(e))}
      finally{wait(false)}
    }}>
      {target?<p className="break-words">Revogar <strong>{target.label}</strong>? Todas as cópias dessa chave perderão o acesso ao mapa e as demais sessões serão encerradas.</p>:
        supported?<label className="font-semibold">Nome da chave<input className={field} placeholder="Ex. Meu celular" name="label" maxLength={50} required disabled={busy}/></label>:<LocalLink/>}
      {(target||supported)&&<>
        <label className="font-semibold">Confirme a senha administrativa<input className={field} type="password" name="password" autoComplete="current-password" minLength={12} maxLength={256} required disabled={busy}/></label>
        <button disabled={busy} className={primary+(target?" !bg-red-700":"")}><FiKey/>{busy?"Aguarde…":target?"Confirmar revogação":"Cadastrar chave"}</button>
        {target&&<button type="button" disabled={busy} onClick={()=>{choose(undefined);fail("")}}>Cancelar</button>}
      </>}
    </form>}
    {error && <p role="alert" className="text-red-700 mb-3">{error}</p>}
    {notice && <p role="status" className="text-emerald-800 mb-3">{notice}</p>}
    <h4 className="font-semibold mb-2">Chaves cadastradas{keys && " · "+keys.length+"/10"}</h4>
    {keys?.length===0 && <p>Nenhuma chave cadastrada.</p>}
    {keys?.map(k=><div key={k.id} className="bg-white border rounded-xl p-4 mb-2 flex flex-wrap items-center gap-2">
      <div className="flex-1 min-w-36 break-words"><strong>{k.label}</strong>
      <p className="text-xs mt-1 text-slate-600">Criada em {date(k.created)}<br/>{k.used?"Último acesso em "+date(k.used):"Ainda não utilizada"}</p></div>
      <button type="button" className="text-red-700 p-2 font-semibold" disabled={busy} onClick={e=>{
        choose(k);fail("");notify("");e.currentTarget.closest("div.max-w-xl")?.scrollIntoView({block:"start"});
      }}>Revogar</button>
    </div>)}
  </div>
}
