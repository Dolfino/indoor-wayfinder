import { useState, useEffect, useRef } from "react";
import { api } from "@/utils/useSharedSurvey";
import {
  category,
  crossReport,
  diverges,
  months,
  persistent,
  reading,
  type Occupancy,
} from "@/utils/occupancy";
import { readRows } from "@/utils/readSurvey";
import type { Catalog, Names } from "@/utils/survey";
import type { ObjectItem } from "@/utils/types";
import "./occupancy.css";

const floors = import.meta.glob("../assets/img/centro-fashion-setor-*.webp", {
  eager: true,
  import: "default",
}) as Record<string, string>;
const colors: Record<string, string> = {
  Ausente: "#b64009",
  Presente: "#047857",
  Inativo: "#783ead",
  "Conferir cadastro": "#175bbe",
  "Sem dado": "#475569",
};
const sectorOf = (r: Occupancy) => r.key.split(":")[0];
const code = (r: Occupancy) => r.key.split(":")[1];
type Snapshot = { version: number; updated: string; rows: Occupancy[] };
type Props = {
  catalog: Catalog;
  manual: ObjectItem[];
  names: Names;
  close: () => void;
};
export default function OccupancyDialog({
  catalog,
  manual,
  names,
  close,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [saved, setSaved] = useState<Snapshot>();
  const [draft, setDraft] = useState<Occupancy[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState(false);
  const [month, setMonth] = useState(11),
    [mode, setMode] = useState("Ausente");
  const [sector, setSector] = useState(""),
    [route, setRoute] = useState(""),
    [query, setQuery] = useState("");
  const [key, setKey] = useState("");
  const [zoom, setZoom] = useState(1);
  const rows = draft ?? saved?.rows ?? [];
  const [offset, setOffset] = useState([0, 0]);
  const drag = useRef<{
    x: number;
    y: number;
    start: number[];
    scale: number;
  } | null>(null);
  const overview = () => {
    setZoom(1);
    setOffset([0, 0]);
  };
  useEffect(() => {
    ref.current?.showModal();
    api<Snapshot>("occupancy")
      .then((s) => {
        setSaved(s);
        if (!s.rows.length) setFiles(true);
      })
      .catch((e) => setError(e.message));
  }, []);
  function reset() {
    setSector("");
    setRoute("");
    setQuery("");
    setKey("");
    setMode("Ausente");
    setMonth(11);
    overview();
  }
  async function preview(form: HTMLFormElement) {
    setError("");
    setBusy(true);
    try {
      const data = new FormData(form),
        csv = data.get("csv") as File,
        excel = data.get("xlsx") as File;
      if (csv.size > 12 * 1024 * 1024) throw Error("O CSV deve ter até 12 MB.");
      const bytes = await csv.arrayBuffer();
      let text;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        text = new TextDecoder("windows-1252").decode(bytes);
      }
      setDraft(crossReport(text, await readRows(excel), catalog, manual));
      reset();
      setFiles(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Confira os arquivos.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (
      !draft ||
      !saved ||
      !confirm(
        "Substituir o relatório interno completo por esta prévia de " +
          draft.length +
          " LUCs? O mapa público não será alterado.",
      )
    )
      return;
    setError("");
    setBusy(true);
    try {
      await api("occupancy", { version: saved.version, rows: draft });
      setSaved(await api<Snapshot>("occupancy"));
      setDraft(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }
  const scoped = rows.filter(
    (r) =>
      (!sector || sectorOf(r) === sector) &&
      (!route || route === r.route) &&
      [r.key, catalog[r.key]?.[0], r.link === "ok" ? names[r.key] : ""]
        .join(" ")
        .toUpperCase()
        .includes(query.trim().toUpperCase()),
  );
  const filters: Record<string, (r: Occupancy) => boolean> = {
    Todas: () => true,
    Ausente: (r) => category(r, month) === "Ausente",
    "3 ausências seguidas": (r) => persistent(r, month),
    "Divergência mensal": (r) => diverges(r, month),
    Presente: (r) => category(r, month) === "Presente",
    "Sem dado": (r) => category(r, month) === "Sem dado",
    Inativo: (r) => r.status === "INATIVO",
    "Conferir cadastro": (r) => r.link !== "ok",
    "Pendências da prévia": (r) => r.link !== "missing" && !r.mapped,
    "Sem posição": (r) => !catalog[r.key],
    "Ausente com nome na prévia": (r) =>
      category(r, month) === "Ausente" && r.mapped,
    "Ausente com marca pendente": (r) =>
      category(r, month) === "Ausente" && !r.mapped,
  };
  const filtered = scoped
    .filter(filters[mode])
    .sort((a, b) => a.key.localeCompare(b.key));
  const selected = filtered.find((r) => r.key === key) ?? filtered[0];
  const floor = selected ? sectorOf(selected) : sector;
  const plotted = filtered.filter(
    (r) => sectorOf(r) === floor && catalog[r.key],
  );
  const box = selected && catalog[selected.key];
  const cx = zoom === 1 || !box ? 1664.5 : box[2] + box[4] / 2;
  const cy = zoom === 1 || !box ? 1800 : box[3] + box[5] / 2;
  const width = 3329 / zoom,
    height = 3600 / zoom;
  function focus(r: Occupancy) {
    setKey(r.key);
    setZoom(catalog[r.key] ? 5 : 1);
    setOffset([0, 0]);
  }
  function options(values: string[]) {
    return [...new Set(values)].sort().map((v) => (
      <option value={v} key={v}>
        {v.toUpperCase()}
      </option>
    ));
  }
  return (
    <dialog
      className="attendance"
      ref={ref}
      aria-label="Ocupação e funcionamento"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <div>
          <h2>Ocupação e funcionamento</h2>
          <p>
            Uso administrativo · {rows.length} LUCs{" "}
            {draft
              ? "· Prévia não salva"
              : saved?.updated
                ? "· Importado em " +
                  new Date(saved.updated).toLocaleDateString("pt-BR")
                : ""}
          </p>
        </div>
        {saved && !draft && (
          <button onClick={() => setFiles(!files)}>
            {files ? "Voltar" : "Atualizar relatório"}
          </button>
        )}
        {draft && (
          <>
            <button
              disabled={busy}
              onClick={() => {
                setDraft(undefined);
                reset();
              }}
            >
              Descartar
            </button>
            <button disabled={busy} className="primary" onClick={save}>
              Salvar relatório interno
            </button>
          </>
        )}
        <button disabled={busy} onClick={close}>
          Fechar
        </button>
      </header>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      {files ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void preview(e.currentTarget);
          }}
        >
          <h3>Conferir novo levantamento</h3>
          <p>
            Use os dois arquivos do mesmo período. O cruzamento ocorre neste
            navegador. Só os indicadores de presença, situação, rota e vínculo
            por LUC ficam no relatório interno. A importação substitui o
            relatório completo.
          </p>
          <label>
            Ocupação do financeiro (.csv)
            <input required name="csv" type="file" accept=".csv" />
          </label>
          <label>
            Lista de nomes fantasia (.xlsx)
            <input required name="xlsx" type="file" accept=".xlsx" />
          </label>
          <button disabled={busy} className="primary">
            {busy ? "Conferindo…" : "Conferir arquivos"}
          </button>
        </form>
      ) : !saved ? (
        <p>Carregando relatório…</p>
      ) : (
        <>
          <div className="filters" onChange={overview}>
            <select
              aria-label="Mês"
              value={month}
              onChange={(e) => setMonth(+e.target.value)}
            >
              {months.map((m, i) => (
                <option key={m} value={i}>
                  {m}
                </option>
              ))}
            </select>
            <select
              aria-label="Grupo"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              {Object.keys(filters).map((t) => (
                <option key={t} value={t}>
                  {t} ({scoped.filter(filters[t]).length})
                </option>
              ))}
            </select>
            <select
              aria-label="Setor"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
            >
              <option value="">Todos os setores</option>
              {options(rows.map(sectorOf))}
            </select>
            <select
              aria-label="Rota"
              value={route}
              onChange={(e) => setRoute(e.target.value)}
            >
              <option value="">Todas as rotas</option>
              {options(rows.map((r) => r.route).filter(Boolean))}
            </select>
            <input
              type="search"
              placeholder="LUC, rua ou marca publicada"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button onClick={reset}>Limpar filtros</button>
          </div>
          <p className="warn">
            Ausência na vistoria não comprova fechamento ou vacância. O CSV não
            identifica o ano dos meses. O grupo Ausente considera apenas
            contratos ativos com vínculo confirmado.
          </p>
          <div className="workspace">
            <section className="records">
              <h3>
                {filtered.length} LUCs ·{" "}
                {filtered.filter((r) => !catalog[r.key]).length} sem posição
              </h3>
              <div className="scroll">
                {filtered.map((r) => (
                  <button
                    key={r.key}
                    aria-pressed={selected === r}
                    onClick={() => focus(r)}
                  >
                    <b>{code(r)}</b> · {sectorOf(r).toUpperCase()} · {r.route}
                    <br />
                    <span style={{ color: colors[category(r, month)] }}>
                      {category(r, month)}
                    </span>{" "}
                    {r.link === "ok" && names[r.key]}{" "}
                    {!catalog[r.key] && "· Sem posição"}
                  </button>
                ))}
              </div>
            </section>
            {selected ? (
              <>
                <section className="plan">
                  <div>
                    <b>
                      {floor.toUpperCase()} · {plotted.length} no mapa
                    </b>
                    <button onClick={overview}>Visão geral</button>
                    <button
                      aria-label="Reduzir"
                      onClick={() => {
                        if (zoom <= 2) overview();
                        else setZoom(zoom / 2);
                      }}
                    >
                      −
                    </button>
                    <button
                      aria-label="Ampliar"
                      onClick={() => setZoom(Math.min(32, zoom * 2))}
                    >
                      +
                    </button>
                  </div>
                  <svg
                    aria-label="Mapa de presença"
                    viewBox={[
                      cx - width / 2 + offset[0],
                      cy - height / 2 + offset[1],
                      width,
                      height,
                    ].join(" ")}
                    onPointerDown={(e) => {
                      const svg = e.currentTarget;
                      drag.current = {
                        x: e.clientX,
                        y: e.clientY,
                        start: offset,
                        scale: svg.getScreenCTM()?.a || 1,
                      };
                      if (
                        e.target === svg ||
                        e.target instanceof SVGImageElement
                      )
                        svg.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      const d = drag.current;
                      if (d && e.buttons)
                        setOffset([
                          d.start[0] + (d.x - e.clientX) / d.scale,
                          d.start[1] + (d.y - e.clientY) / d.scale,
                        ]);
                    }}
                    onPointerUp={() => (drag.current = null)}
                    onPointerCancel={() => (drag.current = null)}
                  >
                    <image
                      href={
                        floors[
                          "../assets/img/centro-fashion-setor-" +
                            floor +
                            ".webp"
                        ]
                      }
                      width={3329}
                      height={3600}
                      opacity={0.4}
                    />
                    {[
                      ...plotted.filter((r) => r !== selected),
                      ...(box ? [selected] : []),
                    ].map((r) => {
                      const [, , x, y, w, h] = catalog[r.key];
                      return (
                        <rect
                          key={r.key}
                          data-luc={code(r)}
                          x={x}
                          y={y}
                          width={w}
                          height={h}
                          rx={2}
                          fill={colors[category(r, month)]}
                          stroke={r === selected ? "#101826" : "white"}
                          strokeWidth={r === selected ? 3 : 0.6}
                          vectorEffect="non-scaling-stroke"
                          onClick={() => focus(r)}
                        >
                          <title>
                            {code(r)} · {category(r, month)}
                          </title>
                        </rect>
                      );
                    })}
                  </svg>
                  <div className="legend">
                    {Object.entries(colors).map(([t, c]) => (
                      <span style={{ color: c }} key={t}>
                        ● {t}
                      </span>
                    ))}
                  </div>
                </section>
                <section className="detail">
                  <h3>
                    {code(selected)} · {selected.route}
                  </h3>
                  <p>{box?.[0] || "Sem posição confirmada"}</p>
                  <p>
                    {selected.link === "different"
                      ? "Contrato divergente"
                      : selected.link === "missing"
                        ? "LUC fora do levantamento"
                        : names[selected.key] || "Sem marca publicada"}
                  </p>
                  <dl>
                    {[
                      ["Contrato", selected.status],
                      ["Ocupação", reading[selected.general]],
                      ["Resultado", reading[selected.result]],
                      [months[month], reading[selected.months[month]]],
                      [
                        "Prévia de marcas",
                        selected.link === "missing"
                          ? "Sem LUC"
                          : selected.mapped
                            ? "Com nome"
                            : "Pendente",
                      ],
                    ].map(([label, v]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {diverges(selected, month) && (
                    <p className="warn">
                      O mês diverge da ocupação ou do resultado geral.
                    </p>
                  )}
                  {persistent(selected, month) && (
                    <p className="warn">
                      Três meses seguidos com ausência registrada.
                    </p>
                  )}
                  <h3>Histórico mensal</h3>
                  <div className="months">
                    {months.map((m, i) => (
                      <span
                        key={m}
                        style={{
                          color:
                            colors[reading[selected.months[i]]] ||
                            colors["Sem dado"],
                        }}
                      >
                        <b>{m.slice(0, 3)}</b> {reading[selected.months[i]]}
                      </span>
                    ))}
                  </div>
                </section>
              </>
            ) : (
              <p className="detail">Nenhuma LUC com esses filtros.</p>
            )}
          </div>
        </>
      )}
    </dialog>
  );
}
