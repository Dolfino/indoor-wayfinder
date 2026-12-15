import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { compare, type Catalog, type Names, type Survey } from "@/utils/survey";
import { readRows } from "@/utils/readSurvey";
import type { ObjectItem } from "@/utils/types";

type Props = {
  catalog: Catalog;
  survey: Survey;
  manual: ObjectItem[];
  close: () => void;
  apply: (changes: Names | number) => Promise<void>;
};
const tabs = ["Incluir", "Atualizar", "Revisar", "Manter", "Histórico"];
export default function SurveyDialog({
  catalog,
  survey,
  manual,
  close,
  apply,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<ReturnType<typeof compare>>([]);
  const [tab, setTab] = useState("Incluir");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const [excluded, setExcluded] = useState(new Set<string>());
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function load(file: File) {
    setBusy(true);
    setRows([]);
    setError("");
    setExcluded(new Set());
    setQuery("");
    setLimit(60);
    try {
      const result = compare(
        await readRows(file),
        catalog,
        survey.names,
        manual,
      );
      setRows(result);
      setTab(tabs.find((t) => result.some((r) => r.action === t)) || "Revisar");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível ler o Excel.",
      );
    } finally {
      setBusy(false);
    }
  }
  const changes = rows.filter(
    (r) => ["Incluir", "Atualizar"].includes(r.action) && !excluded.has(r.key),
  );
  const matches = rows.filter(
    (r) =>
      r.action === tab &&
      [r.sector, r.luc, r.before, r.name, r.reason]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  async function commit(names: Names | number, message: string) {
    if (!window.confirm(message)) return;
    try {
      setBusy(true);
      await apply(names);
      close();
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
    }
  }
  function approve() {
    const names: Names = {};
    for (const row of changes) names[row.key] = row.name;
    commit(
      names,
      "Aplicar " +
        changes.length +
        " alterações selecionadas em todos os setores desta planilha? As pendências serão preservadas.",
    );
  }
  function report() {
    const cell = (s: string) =>
      '"' + (/^[=+@-]/.test(s) ? "'" : "") + s.replace(/"/g, '""') + '"';
    const csv = rows
      .filter((r) => r.reason)
      .map((r) =>
        [r.sector, r.luc, r.before, r.name, r.reason].map(cell).join(";"),
      );
    const url = URL.createObjectURL(
      new Blob(
        ["\uFEFFSetor;LUC;Atual;Planilha;Motivo\r\n" + csv.join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "pendencias-mall.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return createPortal(
    <dialog
      ref={dialog}
      aria-label="Importar levantamento"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else close();
      }}
      className="m-auto rounded-xl shadow-2xl w-[960px] max-w-[96vw] backdrop:bg-slate-900/60 text-slate-800"
    >
      <div className="flex flex-col max-h-[90dvh] p-4 sm:p-6 gap-3 text-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            Importar levantamento de lojistas
          </h2>
          <button
            disabled={busy}
            onClick={close}
            className="p-2 text-slate-600"
          >
            Fechar
          </button>
        </div>
        <p>
          Selecione o Excel do financeiro. A primeira aba será comparada por
          setor e LUC. Só os nomes aprovados e seus códigos serão enviados ao
          servidor e exibidos para todos os visitantes deste mapa.
        </p>
        <input
          type="file"
          accept=".xlsx"
          aria-label="Planilha do financeiro"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void load(file);
          }}
        />
        {busy && <p role="status">Processando…</p>}
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-1">
          {tabs.map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              className={
                "px-3 py-2 rounded font-semibold " +
                (tab === t ? "bg-emerald-800 text-white" : "bg-slate-100")
              }
              onClick={() => {
                setTab(t);
                setLimit(60);
                setQuery("");
              }}
            >
              {t} (
              {t === "Histórico"
                ? survey.history.length
                : rows.filter((r) => r.action === t).length}
              )
            </button>
          ))}
        </div>
        {tab === "Histórico" ? (
          <div className="overflow-auto">
            <p>
              Últimas cinco operações no servidor. Restaurar recupera os nomes
              anteriores à operação escolhida para todos os visitantes.
            </p>
            {survey.history.map((h, i) => (
              <div className="flex justify-between border-b py-3" key={i}>
                {new Date(h.date).toLocaleString("pt-BR")} · {h.count}{" "}
                alterações
                <button
                  disabled={busy}
                  className="text-emerald-800 font-bold"
                  onClick={() =>
                    commit(
                      h.version,
                      "Restaurar o conjunto completo de nomes anterior a esta operação?",
                    )
                  }
                >
                  Restaurar
                </button>
              </div>
            ))}
          </div>
        ) : (
          rows.length > 0 && (
            <>
              <input
                className="border rounded p-2"
                placeholder="Filtrar por setor, LUC, nome ou motivo"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(60);
                }}
              />
              <div className="overflow-auto min-h-[90px]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100">
                    <tr>
                      {["Setor", "LUC", "Atual", "Planilha", "Decisão"].map(
                        (t) => (
                          <th className="p-2" key={t}>
                            {t}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {matches.slice(0, limit).map((r, i) => (
                      <tr className="border-b" key={i}>
                        {[r.sector, r.luc, r.before, r.name].map((v, j) => (
                          <td className="p-2" key={j}>
                            {v || "—"}
                          </td>
                        ))}
                        <td className="p-2">
                          {r.reason ||
                            (r.action === "Manter" ? (
                              "Sem alteração"
                            ) : (
                              <label>
                                <input
                                  type="checkbox"
                                  checked={!excluded.has(r.key)}
                                  onChange={() => {
                                    const next = new Set(excluded);
                                    if (!next.delete(r.key)) next.add(r.key);
                                    setExcluded(next);
                                  }}
                                />{" "}
                                Aplicar
                              </label>
                            ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {matches.length > limit && (
                  <button
                    className="p-2 underline"
                    onClick={() => setLimit(limit + 100)}
                  >
                    Mostrar mais
                  </button>
                )}
              </div>
              <p className="text-xs">
                A aprovação inclui os itens marcados em Incluir e Atualizar,
                mesmo fora do filtro. Linhas ausentes, em branco ou em revisão
                não apagam nomes.
              </p>
              <div className="flex flex-wrap justify-between gap-2">
                <button className="text-emerald-800 font-bold" onClick={report}>
                  Baixar pendências (.csv)
                </button>
                <button
                  disabled={busy || !changes.length}
                  className="bg-emerald-800 text-white py-2 px-4 rounded disabled:opacity-40"
                  onClick={approve}
                >
                  Aprovar {changes.length} alterações
                </button>
              </div>
            </>
          )
        )}
      </div>
    </dialog>,
    document.body,
  );
}
