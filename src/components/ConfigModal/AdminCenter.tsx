import AdminKeys from "../AdminKeys";
import type {LayoutControls} from "@/utils/useInfrastructure";
import {ArchiveList,Publication} from "./SharedMap";
import {FiArchive,FiKey} from "react-icons/fi";
import {useEffect, useRef, useState, type ReactNode} from "react";
import {FiShoppingBag,FiMap,FiMapPin,FiGitCommit,FiLayers,FiUpload,FiX,FiEdit2,FiPlus,FiSearch,FiGrid,FiBarChart2,FiFileText,FiChevronRight} from "react-icons/fi";
import {SECTORS, type ObjectItem,type SectorId} from "@/utils/types";
import {localShopKey} from "@/utils/localShop";

const sections = [
  ["shops","Estabelecimentos",FiShoppingBag],
  ["spaces","Sem cadastro",FiGrid],
  ["list","Infraestrutura",FiLayers],
  ["points","Localização",FiMapPin],
  ["corridors","Corredores",FiGitCommit],
  ["imports","Importações",FiUpload],
  ["archives","Fichas arquivadas",FiArchive],
  ["keys","Chaves de acesso",FiKey],
] as const;
type Section = typeof sections[number][0];
export type ActiveTab = Section | "form" | "point-form";
export const commercial = (o:ObjectItem) => !o.portalToSectorId && ["loja","box","quiosque"].includes(o.type ?? "loja");
const normalize = (s:string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();

function summary(o:ObjectItem) {
  const kind = o.type==="box"?"Box":o.type==="quiosque"?"Quiosque":"Loja";
  const codes=(o.boxKeys??[]).map(k=>k.split(":")[1]).filter(k=>/^[A-Z0-9]+\d{4}$/.test(k) && !/^M[A-F0-9]{32}$|^PX\d+Y/.test(k));
  const street=o.desc.split(" · ")[0];
  const address=o.address || (codes.length && !o.unassigned
    ? street+", "+codes.map(c=>c.slice(-4)).join(", ") : "");
  return [kind,localShopKey(o)?"Rascunho neste navegador":address,!o.unassigned && codes.join(" · "),o.categoryName].filter(Boolean).join(" · ");
}

export default function AdminCenter({tab,go,sector,switchSector,shops,available,sync,mapVersion,refresh,onShop,onDraw,onImport,onOccupancy,close,children}:{
  tab:ActiveTab;go:(tab:Section)=>void;sector:SectorId;switchSector:(s:SectorId)=>void;
  shops:ObjectItem[];available:ObjectItem[];sync:LayoutControls;mapVersion:number;refresh:()=>Promise<void>;onShop:(o:ObjectItem)=>void;onDraw:()=>void;
  onImport:()=>void;onOccupancy:()=>void;close:()=>void;children:ReactNode;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const d=dialog.current!;
    d.showModal();
    return ()=>d.close();
  },[]);
  const current = tab==="form" ? "list" : tab==="point-form" ? "points" : tab;
  const [query,setQuery]=useState("");
  const [kind,setKind]=useState("");
  const [limit,setLimit]=useState(40);
  const empty=current==="spaces";
  const list=empty?available:shops;
  const term=normalize(query.trim());
  const filtered=list.filter(o=>(!kind || kind===o.type) &&
    normalize([o.name,o.desc,o.address,o.categoryName,...(o.boxKeys??[])].join(" ")).includes(term));
  const reset=()=>{setQuery("");setKind("");setLimit(40)};
  const select=(s:Section)=>{reset();go(s)};
  const field="bg-white rounded-lg border border-slate-200 text-sm min-w-0 px-3 h-11";
  return <dialog ref={dialog} aria-label="Central de Administração" onCancel={e=>{e.preventDefault();close()}}
    className="m-auto w-screen max-w-full h-[100dvh] max-h-[100dvh] md:w-[94vw] md:max-w-6xl md:h-[88dvh] md:rounded-2xl bg-white text-slate-800 shadow-2xl backdrop:bg-slate-950/50">
    <div className="flex flex-col h-full">
      <header className="flex flex-wrap items-center border-b gap-2 px-4 py-3 md:px-6">
        <div className="flex items-center gap-3 flex-1">
          <span className="hidden md:flex p-2.5 rounded-xl bg-emerald-50 text-emerald-800"><FiMap size={21}/></span>
          <h2 className="font-bold text-base md:text-xl">Central de Administração</h2>
        </div>
        <button type="button" aria-label="Fechar central" onClick={close} className="md:order-last center w-11 h-11 rounded-lg hover:bg-slate-100"><FiX size={22}/></button>
        <div className="flex gap-2 w-full md:w-auto">
          <select aria-label="Setor da administração" value={sector} onChange={e=>{reset();switchSector(e.target.value as SectorId)}} className={field+" flex-1 font-semibold"}>
            {SECTORS.map(s=><option key={s.id} value={s.id}>{s.shortName}</option>)}
          </select>
          <select aria-label="Seção administrativa" value={current} onChange={e=>select(e.target.value as Section)} className={field+" md:hidden flex-1 text-emerald-800 font-semibold"}>
            {sections.map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select>
        </div>
      </header>
      <div className="flex flex-1 min-h-0">
        <nav aria-label="Seções administrativas" className="hidden md:flex flex-col w-56 shrink-0 overflow-y-auto p-3 border-r gap-1">
          {sections.map(([id,label,Icon])=><button key={id} type="button" aria-current={current===id?"page":undefined}
            onClick={()=>select(id)} className={"flex items-center gap-3 text-sm text-left px-3 py-3.5 rounded-lg "+(current===id?"bg-emerald-50 font-bold text-emerald-900":"text-slate-600 hover:bg-slate-50")}>
            <Icon size={17}/>{label}</button>)}
        </nav>
        <div key={tab+sector} className="flex-1 min-w-0 overflow-y-auto bg-slate-50 p-4 md:p-6">
          {current==="shops" || empty ? <>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-lg font-bold">{empty?"Espaços sem cadastro":"Estabelecimentos"} <span className="text-sm text-emerald-800 bg-emerald-100 rounded-full py-0.5 px-2">{list.length}</span></h3>
              {empty && <button type="button" onClick={onDraw} className="flex gap-2 items-center rounded-lg bg-emerald-800 text-white px-3 py-3 text-sm font-semibold"><FiPlus/>Demarcar espaço</button>}
            </div>
            <p className="text-sm mt-1 text-slate-600">{empty?"Escolha um espaço para cadastrar. O sinal + não indica disponibilidade para locação.":"Selecione uma loja, box ou quiosque para editar sua ficha."}</p>
            <div className="flex gap-2 my-4 flex-wrap">
              <label className={field+" flex flex-1 items-center gap-2 min-w-[160px]"}><FiSearch className="text-slate-500 shrink-0"/>
                <input type="search" aria-label="Pesquisar no setor" placeholder="Nome, rua ou LUC" value={query} onChange={e=>{setQuery(e.target.value);setLimit(40)}} className="bg-transparent w-full min-w-0 h-full"/>
              </label>
              <select value={kind} aria-label="Tipo de espaço" onChange={e=>{setKind(e.target.value);setLimit(40)}} className={field}>
                <option value="">Todos os tipos</option><option value="loja">Lojas</option><option value="box">Boxes</option><option value="quiosque">Quiosques</option>
              </select>
            </div>
            <div className="bg-white rounded-xl border divide-y overflow-hidden">
              {filtered.slice(0,limit).map(o=><button type="button" key={o.id} onClick={()=>onShop(o)}
                className="flex gap-3 items-center text-left w-full py-3 px-4 hover:bg-emerald-50">
                <span className="flex-1 min-w-0 break-words">
                  <strong className="block text-sm">{empty?o.desc:o.brand || o.name}</strong>
                  <span className="block text-xs text-slate-600 mt-1">{summary(o)}</span>
                </span>
                <span className="rounded-lg p-2 bg-emerald-50 text-emerald-800">{empty?<FiPlus size={18}/>:<FiEdit2 size={17}/>}</span>
              </button>)}
              {!filtered.length && <p className="text-sm p-5 text-slate-600">Nenhum resultado neste setor.</p>}
            </div>
            {limit<filtered.length && <button type="button" className="w-full py-4 text-emerald-800 font-semibold" onClick={()=>setLimit(limit+40)}>Mostrar mais ({limit} de {filtered.length})</button>}
          </> : current==="keys" ? <AdminKeys/> : current==="archives" ? <ArchiveList sector={sector} mapVersion={mapVersion} refresh={refresh}/> : current==="imports" ? <>
            <h3 className="font-bold text-lg mb-4">Importações</h3>
            {([[FiFileText,"Levantamento do mall","Conferir nomes e LUCs da planilha Excel antes de publicar.",onImport],
              [FiBarChart2,"Ocupação financeira","Consultar e importar o relatório de ocupação. Acesso administrativo.",onOccupancy]
            ] as const).map(([Icon,label,hint,action])=><button type="button" key={String(label)} onClick={action} className="bg-white border flex items-center gap-4 rounded-xl text-left p-4 mb-3 w-full hover:border-emerald-700">
              <Icon className="text-emerald-700 shrink-0" size={21}/><span className="flex-1"><strong>{String(label)}</strong><span className="block text-sm text-slate-600 mt-1">{String(hint)}</span></span><FiChevronRight/></button>)}
          </> : <>
            {tab!=="form" && tab!=="point-form" && <Publication sync={sync} sector={sector}/>}
            {children}
          </>}
        </div>
      </div>
    </div>
  </dialog>;
}
