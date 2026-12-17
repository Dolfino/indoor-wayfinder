import { useState } from "react";
import luc from "@/assets/luc.json";
import { adjacent, boxAddress, type Catalog } from "@/utils/survey";
import type { ObjectItem } from "@/utils/types";

const catalog = luc as unknown as Catalog;

export default function BoxPicker({shop, stores, available, selected, disabled, change}: {
  shop: ObjectItem;
  stores: ObjectItem[];
  available: ObjectItem[];
  selected: string[];
  disabled: boolean;
  change: (keys: string[]) => void;
}) {
  const [open, toggle] = useState(!!shop.unassigned);
  const original = shop.boxKeys!;
  const nearby = open ? [...available,...stores].filter(s =>
    s.sectorId === shop.sectorId && s.id !== shop.id && s.boxKeys?.some(k =>
      selected.includes(k) || selected.some(other => adjacent(k,other,catalog)))) : [];
  const detached = original.filter(k => !selected.includes(k));
  function option(keys: string[], title: string, fixed = false) {
    const checked = selected.includes(keys[0]);
    return (
      <label key={keys[0]} className="flex items-center gap-3 py-2 border-t min-h-12">
        <input type="checkbox" className="w-5 h-5 shrink-0 accent-emerald-800"
          disabled={fixed} checked={checked}
          onChange={() => change(checked ? selected.filter(k => !keys.includes(k)) : [...selected,...keys])}/>
        <span className="min-w-0 break-words">
          <strong className="block">{title}</strong>
          {boxAddress(keys,catalog)}
          <span className="block text-xs text-slate-500">{keys.map(k => k.split(":")[1]).join(" · ")}</span>
        </span>
      </label>
    );
  }
  return (
    <fieldset disabled={disabled} className="min-w-0 border rounded-xl px-3 text-sm">
      <button type="button" className="flex justify-between items-center w-full min-h-12 gap-2 text-left font-semibold text-emerald-800"
        aria-expanded={open} onClick={() => toggle(!open)}>
        <span>{selected.length === 1 ? "1 box" : selected.length + " boxes"}</span>
        <span>{open ? "Recolher" : "Unificar ou separar"}</span>
      </button>
      {open && <>
        <p className="text-slate-600 mb-2">Marque os boxes vizinhos da mesma loja. Desmarque para separar. O box principal mantém o cadastro.</p>
        {original.map((k,i) => option([k], i === 0 ? "Box principal" : "Nesta ficha", i === 0))}
        {nearby.map(s => option(s.boxKeys!,s.unassigned ? "Sem nome" : "Unificar com " + s.name))}
        {detached.length > 0 && <p className="text-amber-900 py-2">Ficarão sem nome para novo cadastro: {boxAddress(detached,catalog)}.</p>}
        {nearby.some(s => !s.unassigned && selected.includes(s.boxKeys![0])) &&
          <p className="text-amber-900 py-2">O nome desta ficha substituirá o da outra. Se ela tiver fotos, categorias ou contatos, a união será bloqueada.</p>}
      </>}
    </fieldset>
  );
}
