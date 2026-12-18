import {useMemo,useState,useRef} from "react";
import {toast} from "react-toastify";
import {SECTORS,type SectorId,type ObjectItem,type LocationPoint,type CorridorLine} from "./types";
import {api} from "./useSharedSurvey";

export type Layout = {objects:ObjectItem[];locationPoints:LocationPoint[];corridorLines:CorridorLine[]};
export type Layouts = Partial<Record<SectorId,Layout & {version:number}>>;
const storage = "centro-fashion:infrastructure-drafts-v1";
const shop = (o:ObjectItem)=>["loja","box","quiosque"].includes(o.type ?? "loja");
function part(data:Layout,sector:SectorId):Layout {
  return {
    objects:data.objects.filter(o=>!shop(o) && o.sectorId===sector),
    locationPoints:data.locationPoints.filter(o=>o.sectorId===sector),
    corridorLines:data.corridorLines.filter(o=>o.sectorId===sector),
  };
}

export function useInfrastructure(initial:Layout,shared:Layouts,admin:boolean,refresh:()=>Promise<void>){
  const [drafts,setDrafts]=useState<Layouts>(()=>{
    try {return JSON.parse(localStorage.getItem(storage) || "{}") ?? {}} catch {return {}}
  });
  const latest=useRef(drafts);
  const [shops,setShops]=useState(()=>initial.objects.filter(shop));
  const view=useMemo(()=>{
    const rows=SECTORS.map(({id})=>(admin && drafts[id]) || shared[id] || part(initial,id));
    return {
      objects:[...shops,...rows.flatMap(l=>l.objects)],
      locationPoints:rows.flatMap(l=>l.locationPoints),
      corridorLines:rows.flatMap(l=>l.corridorLines),
    };
  },[initial,shops,drafts,shared,admin]);
  function persist(next:Layouts){
    latest.current=next;
    setDrafts(next);
    try {localStorage.setItem(storage,JSON.stringify(next))}
    catch {toast.error("Sem armazenamento local. O rascunho só está disponível nesta aba.")}
  }
  function edit(changes:Partial<Layout>){
    if(changes.objects){
      const updated=changes.objects.filter(shop);
      if(JSON.stringify(updated)!==JSON.stringify(shops)){
        setShops(updated);
        try {localStorage.setItem("centro-fashion:stores-v3",JSON.stringify([...updated,...initial.objects.filter(o=>!shop(o))]))}
        catch {toast.error("Não foi possível guardar as lojas neste navegador.")}
      }
    }
    if(!admin)return;
    const next={...latest.current};
    let changed=false;
    for(const {id} of SECTORS){
      const row=part({...view,...changes},id);
      if(JSON.stringify(part(view,id))===JSON.stringify(row))continue;
      next[id]={...row,version:drafts[id]?.version ?? shared[id]?.version ?? 0};
      changed=true;
    }
    if(changed)persist(next);
  }
  function discard(id:SectorId){
    const next={...latest.current};
    delete next[id];
    persist(next);
  }
  function controls(id:SectorId){
    const layout=part(view,id),draft=drafts[id],version=shared[id]?.version ?? 0;
    return {
      layout,version,dirty:!!draft,conflict:!!draft && version!==draft.version,
      discard:()=>discard(id),
      publish:async()=>{
        await api("infrastructure",{sector:id,layout,version:draft?.version ?? version});
        await refresh();
        if(latest.current[id]===draft)discard(id);
      },
    };
  }
  return {view,edit,controls};
}
export type LayoutControls = ReturnType<ReturnType<typeof useInfrastructure>["controls"]>;
