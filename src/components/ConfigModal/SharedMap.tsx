import {useEffect,useState} from "react";
import {api} from "@/utils/useSharedSurvey";
import type {LayoutControls} from "@/utils/useInfrastructure";
import {SECTOR_META_MAP,type SectorId} from "@/utils/types";

const button="rounded-lg px-3 py-2.5 bg-emerald-800 text-white text-sm font-semibold disabled:opacity-50";
export function Publication({sync,sector}:{sync:LayoutControls;sector:SectorId}){
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  const {objects,locationPoints,corridorLines}=sync.layout;
  const counts=objects.length+" acessos e serviços · "+locationPoints.length+" pontos · "+corridorLines.length+" trechos";
  const name=SECTOR_META_MAP[sector].name;
  const pending=sync.dirty || !sync.version;
  return <section className={"rounded-xl border p-4 mb-4 text-sm "+(pending?"bg-amber-50 border-amber-200":"bg-emerald-50 border-emerald-100")}>
    <strong>{sync.conflict?"Outra versão foi publicada":pending?"Prévia neste navegador":"Infraestrutura publicada · versão "+sync.version}</strong>
    <p className="mt-1">{counts}</p>
    {pending && <p className="mt-1 text-slate-700">{sync.conflict?
      "O rascunho foi mantido. Exporte o JSON em Infraestrutura antes de carregar a versão mais recente se quiser guardar uma cópia.":
      "Confira as três áreas. Ao publicar, as mudanças deste setor ficarão visíveis para todos."}</p>}
    {pending && <div className="mt-3 flex gap-2 flex-wrap">
      {!sync.conflict && <button type="button" className={button} disabled={busy} onClick={async()=>{
        if(!confirm("Publicar a infraestrutura do "+name+" para todos os dispositivos?\n\n"+counts+"\n\nEssa ação atualiza as rotas e os pontos do setor."))return;
        wait(true);fail("");
        try {await sync.publish()}catch(e){fail((e as Error).message)}finally{wait(false)}
      }}>{busy?"Publicando…":"Publicar infraestrutura"}</button>}
      {sync.dirty && <button type="button" disabled={busy} className="py-2 px-3 font-semibold text-slate-700" onClick={()=>{
        if(confirm("Descartar o rascunho local do "+name+" e voltar à última versão salva?")){sync.discard();fail("")}
      }}>{sync.conflict?"Carregar versão publicada":"Descartar rascunho"}</button>}
    </div>}
    {error && <p className="text-red-700 mt-2" role="alert">{error}</p>}
  </section>;
}

type Archived={id:string;sector:SectorId;name:string;date:string;count:number;address:string;occupied:boolean};
export function ArchiveList({sector,mapVersion,refresh}:{sector:SectorId;mapVersion:number;refresh:()=>Promise<void>}){
  const [rows,setRows]=useState<Archived[]>();
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  const [message,notify]=useState("");
  useEffect(()=>{
    let live=true;
    api<Archived[]>("archives").then(items=>{if(live)setRows(items.filter(item=>item.sector===sector))})
      .catch(e=>{if(live)fail(e.message)});
    return ()=>{live=false};
  },[sector,mapVersion]);
  return <section>
    <h3 className="font-bold text-lg">Fichas arquivadas</h3>
    <p className="text-sm text-slate-600 my-3">Recupere uma loja nos espaços originais. Os contatos voltam ao público ao salvar a ficha. Para publicar as fotos, marque “Mostrar fotos no mapa público” antes de salvar.</p>
    {error && <p role="alert" className="text-red-700 mb-3">{error}</p>}
    {message && <p role="status" className="bg-emerald-50 p-3 rounded-lg text-emerald-900 mb-3">{message}</p>}
    {!rows && !error && <p>Consultando fichas…</p>}
    {rows?.length===0 && <p className="bg-white p-5 rounded-xl border text-sm">Nenhuma ficha arquivada neste setor.</p>}
    {rows?.map(item=><article key={item.id} className="rounded-xl border bg-white p-4 mb-3 flex items-center justify-between flex-wrap gap-3">
      <div><strong>{item.name}</strong><p className="text-sm text-slate-600">{item.address}</p>
        <p className="text-xs mt-1">Arquivada em {new Date(item.date).toLocaleDateString("pt-BR")} · {item.count} {item.count===1?"espaço":"espaços"}</p></div>
      {item.occupied ? <span className="text-sm text-amber-800">Espaço ocupado</span> :
      <button type="button" className={button} disabled={busy} onClick={async()=>{
        if(!confirm("Recuperar “"+item.name+"” no "+SECTOR_META_MAP[sector].name+"? A loja voltará ao mapa público. Fotos e contatos continuarão privados."))return;
        wait(true);fail("");notify("");
        try{
          await api("recover",{archiveId:item.id,mapVersion});
          setRows(old=>old?.filter(r=>r.id!==item.id));
          notify(item.name+" voltou ao mapa. Confira a ficha em Estabelecimentos.");
          await refresh();
        }catch(e){fail((e as Error).message)}finally{wait(false)}
      }}>Recuperar ficha</button>}
    </article>)}
  </section>;
}
