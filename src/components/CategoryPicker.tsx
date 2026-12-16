import { useState } from "react";
import { FiEdit2, FiTrash2, FiPlus } from "react-icons/fi";
import { api } from "@/utils/useSharedSurvey";
import type { Category } from "@/utils/types";

export default function CategoryPicker({
  options,
  value,
  change,
  update,
}: {
  options: Category[];
  value: string;
  change: (value: string) => void;
  update: (options: Category[]) => void;
}) {
  const [open, toggle] = useState(false);
  const [target, edit] = useState<Category>();
  const [name, type] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const selected = value.split(",").filter(Boolean);
  const labels = options
    .filter((c) => selected.includes(c.id))
    .map((c) => c.name);
  function start(c?: Category) {
    edit(c);
    type(c?.name ?? "");
    fail("");
  }
  async function save(remove?: Category) {
    const item = remove ?? target;
    if (
      remove &&
      !confirm("Excluir “" + remove.name + "” da lista dos cinco setores?")
    )
      return;
    wait(true);
    fail("");
    try {
      const result = await api<{ id: string; options: Category[] }>(
        "category",
        {
          action: remove ? "delete" : target ? "rename" : "create",
          id: item?.id,
          previous: item?.name,
          name,
        },
      );
      update(result.options);
      if (!item) change([...selected, result.id].join(","));
      if (remove) change(selected.filter((k) => k !== remove.id).join(","));
      start();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset disabled={busy} className="min-w-0">
      <legend className="font-semibold">Categorias</legend>
      <button
        type="button"
        className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-left"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <span className="float-right ml-1 text-emerald-800 font-semibold">
          {open ? "Concluir" : "Selecionar"}
        </span>
        {labels.join(", ") || "Sem categoria"}
      </button>
      {open && (
        <div className="mt-2 border rounded-lg p-2">
          <p className="text-xs text-slate-600 mb-2">
            Marque uma ou mais opções e salve a loja. Alterações na lista valem
            imediatamente nos cinco setores.
          </p>
          <div className="flex gap-1">
            <input
              aria-label="Nome da categoria"
              maxLength={60}
              className="border rounded p-2 min-w-0 flex-1"
              placeholder="Nova categoria"
              value={name}
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (name.trim()) void save();
                }
              }}
            />
            <button
              type="button"
              className="px-2 bg-emerald-800 disabled:opacity-50 text-white rounded min-h-11"
              disabled={!name.trim()}
              aria-label={target ? "Renomear" : "Adicionar categoria"}
              onClick={() => save()}
            >
              {target ? "Renomear" : <FiPlus />}
            </button>
          </div>
          {target && (
            <button
              type="button"
              className="text-sm text-blue-800 py-2"
              onClick={() => start()}
            >
              Cancelar alteração de {target.name}
            </button>
          )}
          {error && (
            <p className="text-red-700 text-sm" role="alert">
              {error}
            </p>
          )}
          <div className="max-h-56 overflow-y-auto mt-2">
            {options.map((c) => (
              <div key={c.id} className="flex items-center border-t">
                <label className="flex items-center gap-2 flex-1 min-w-0 min-h-11 text-sm break-words">
                  <input
                    type="checkbox"
                    className="w-5 h-5 shrink-0 accent-emerald-800"
                    checked={selected.includes(c.id)}
                    onChange={(e) =>
                      change(
                        (e.target.checked
                          ? [...selected, c.id]
                          : selected.filter((k) => k !== c.id)
                        ).join(","),
                      )
                    }
                  />
                  <span className="break-all">{c.name}</span>
                </label>
                <button
                  type="button"
                  aria-label={"Renomear " + c.name}
                  className="p-3 text-slate-600"
                  onClick={() => start(c)}
                >
                  <FiEdit2 />
                </button>
                <button
                  type="button"
                  aria-label={"Excluir " + c.name}
                  className="p-3 text-red-700"
                  onClick={() => save(c)}
                >
                  <FiTrash2 />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </fieldset>
  );
}
