import {useMemo, useState} from "react";
import {matchStreet,streetOptions} from "@/utils/suggestStreet";
import type {Catalog,Spaces} from "@/utils/survey";
import type {ObjectItem} from "@/utils/types";

export default function StreetField({shop,spaceKey,catalog,spaces,stores,value,required,change}:{
  shop:ObjectItem; spaceKey:string; catalog:Catalog; spaces:Spaces; stores:ObjectItem[];
  value:string; required:boolean; change:(street:string)=>void;
}) {
  const [manual,setManual] = useState(false);
  const {nearby,others} = useMemo(()=>streetOptions(shop,spaceKey,catalog,spaces,stores),
    [shop,spaceKey,catalog,spaces,stores]);
  const names = [...nearby,...others];
  const selected = matchStreet(value,names);
  const style = "mt-1 w-full min-w-0 rounded-lg border border-slate-300 p-3 text-base font-normal bg-white";
  const option = (name:string)=><option key={name} value={name}>{name}</option>;
  return <div className="min-w-0">
    <label className="block font-semibold">Rua
      {manual ? <input autoFocus className={style} placeholder="Rua ou avenida" required={required}
        maxLength={100} value={value} onChange={e=>change(e.target.value)}/> :
        <select className={style} required={required} value={selected}
          onChange={e=>e.target.value==="__manual__" ? setManual(true) : change(e.target.value)}>
          <option value="" disabled>Selecione a rua</option>
          {selected && !names.includes(selected) && option(selected)}
          {!!nearby.length && <optgroup label="Mais próximas">{nearby.map(option)}</optgroup>}
          {!!others.length && <optgroup label="Ruas do setor">{others.map(option)}</optgroup>}
          <option value="__manual__">Digitar outra rua…</option>
        </select>}
    </label>
    {manual && <button type="button" className="py-2 text-sm font-semibold text-emerald-800"
      onClick={()=>setManual(false)}>Voltar à lista</button>}
  </div>;
}
