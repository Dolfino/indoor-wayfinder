import {PhotoEditor} from "./ShopPhotos";
import CategoryPicker from "./CategoryPicker";
import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { api } from "@/utils/useSharedSurvey";
import { STORE_TYPE_META } from "@/utils/types";
import { FiInfo, FiNavigation } from "react-icons/fi";
import { SECTORS, type ObjectItem, type Category } from "@/utils/types";

type Profile = {
  photos?:string[];
  publishPhotos?:boolean;
  version: number;
  category?: string;
  instagram: string;
  whatsapp: string;
};
const clean = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const input =
  "mt-1 w-full rounded-lg border border-slate-300 p-3 text-base font-normal bg-white";
export default function ShopEditor({
  stores,
  categories,
  updateOptions,
  initial,
  close,
  saved,
  navigate,
}: {
  stores: ObjectItem[];
  categories: Category[];
  updateOptions: (options:Category[])=>void;
  initial?: ObjectItem;
  close: () => void;
  saved: () => void;
  navigate: (shop: ObjectItem) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shop, pick] = useState(initial);
  const [query, search] = useState("");
  const [limit, more] = useState(40);
  const [data, set] = useState<Profile>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [info, showInfo] = useState(false);
  const [original, remember] = useState<Profile>();
  const [processing,processPhoto]=useState(false);
  const dirty =
    data?.photos !== original?.photos || data?.publishPhotos !== original?.publishPhotos ||
    data?.instagram !== original?.instagram ||
    data?.whatsapp !== original?.whatsapp ||
    (data?.category ?? shop?.categoryId) !==
      (original?.category ?? shop?.categoryId);
  const canLeave = () =>
    !dirty || window.confirm("Descartar alterações não salvas?");
  const meta = STORE_TYPE_META[shop?.type ?? "loja"] || STORE_TYPE_META.loja;
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    let live = true;
    fail("");
    set(undefined);
    remember(undefined);
    showInfo(false);
    if (shop)
      api<Profile>("profile", { id: shop.id, brand: shop.brand || shop.name })
        .then((p) => {
          if (live) {
            set(p);
            remember(p);
          }
        })
        .catch((e) => {
          if (live) fail(e.message);
        });
    return () => {
      live = false;
    };
  }, [shop]);
  const results = shop
    ? []
    : stores.filter((o) =>
        clean([o.name, o.desc, o.sectorId].join(" ")).includes(
          clean(query.trim()),
        ),
      );
  const sector = (o: ObjectItem) =>
    SECTORS.find((s) => s.id === o.sectorId)?.name;
  return (
    <dialog
      ref={dialog}
      aria-label="Cadastro de lojas"
      onCancel={(e) => {
        e.preventDefault();
        if (info) showInfo(false);
        else if (!busy && !processing && canLeave()) close();
      }}
      className="m-auto w-[94vw] max-w-lg max-h-[92dvh] rounded-2xl text-slate-800 shadow-xl backdrop:bg-slate-950/50"
    >
      <header className="sticky top-0 bg-white flex items-center justify-between px-5 py-2 border-b">
        <h2 className="font-bold text-lg">
          {info
            ? "Informações do local"
            : shop
              ? "Editar estabelecimento"
              : "Encontrar estabelecimento"}
        </h2>
        <button
          className="p-3 text-emerald-800 font-bold"
          disabled={busy||processing}
          onClick={() => {
            if (canLeave()) close();
          }}
        >
          Fechar
        </button>
      </header>
      <div className="p-5">
        {!shop ? (
          <>
            <input
              className={input}
              aria-label="Nome ou LUC"
              placeholder="Buscar por nome ou LUC"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                more(40);
              }}
            />
            <p className="text-sm text-slate-500 my-3">
              {results.length} locais nos cinco setores
            </p>
            {results.slice(0, limit).map((o) => (
              <button
                key={o.id}
                onClick={() => pick(o)}
                className="w-full text-left border-t py-3 hover:bg-emerald-50"
              >
                <strong>{o.name}</strong>
                <span className="block text-sm text-slate-600">
                  {sector(o)} · {o.desc}
                </span>
              </button>
            ))}
            {results.length > limit && (
              <button
                className="p-3 text-emerald-800"
                onClick={() => more(limit + 40)}
              >
                Mostrar mais
              </button>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-sm">
              <button
                disabled={busy||processing}
                className="text-emerald-800 min-h-11"
                onClick={() => {
                  if (canLeave()) pick(undefined);
                }}
              >
                ← Outro local
              </button>
              <button
                type="button"
                disabled={busy||processing}
                onClick={() => showInfo(!info)}
                className="flex items-center gap-1 rounded-lg px-2 min-h-11 font-semibold bg-blue-50 text-blue-800"
              >
                <FiInfo aria-hidden />
                {info ? "Voltar à edição" : "Ver informações"}
              </button>
            </div>
            <h3 className="font-bold text-lg">{shop.name}</h3>
            <p className="text-sm text-slate-600 mb-4">
              {sector(shop)} · {shop.desc}
            </p>
            {info && (
              <div className="grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <strong>
                    {categories.filter(c=>(original?.category ?? shop.categoryId).split(",").includes(c.id)).map(c=>c.name).join(", ") || "Local"}
                  </strong>
                  <span
                    className={`rounded border px-2 py-1 ${meta.badgeClass}`}
                  >
                    {meta.icon} {meta.label}
                  </span>
                </div>
                {shop.x !== undefined && shop.y !== undefined && (
                  <p className="text-sm text-slate-600">
                    Posição: ({shop.x}, {shop.y}) • {shop.width ?? 75}×
                    {shop.height ?? 70}px
                  </p>
                )}
                <button
                  type="button"
                  className="flex justify-center items-center gap-2 rounded-lg py-3 bg-blue-600 font-bold text-white"
                  onClick={() => {
                    if (canLeave()) {
                      close();
                      navigate(shop);
                    }
                  }}
                >
                  <FiNavigation aria-hidden />
                  Traçar Rota
                </button>
              </div>
            )}
            {!info && !data && !error && <p>Carregando cadastro…</p>}
            {!info && data && (
              <form
                className="grid gap-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if(processing||busy)return;
                  const instagram = data.instagram.trim().replace(/^@/, "");
                  const digits = data.whatsapp.replace(/\D/g, "");
                  const whatsapp = digits
                    ? (data.whatsapp.trim().startsWith("+")
                        ? "+"
                        : digits.length <= 11
                          ? "+55"
                          : "+") + digits
                    : "";
                  if (
                    (instagram &&
                      !/^(?!\.)(?!.*\.\.)(?!.*\.$)[a-zA-Z0-9._]{1,30}$/.test(
                        instagram,
                      )) ||
                    data.instagram.trim() === "@"
                  )
                    return fail("Digite o usuário do Instagram, sem o link.");
                  if (
                    data.whatsapp.trim() &&
                    (!/^[\d ()+-]+$/.test(data.whatsapp) ||
                      !/^\+[1-9]\d{9,14}$/.test(whatsapp) ||
                      (whatsapp.startsWith("+55") &&
                        !/^\+55[1-9]\d{9,10}$/.test(whatsapp)))
                  )
                    return fail("Confira o WhatsApp com DDD.");
                  wait(true);
                  fail("");
                  try {
                    await api("profile", {
                      id: shop.id,
                      brand: shop.brand || shop.name,
                      version: data.version,
                      publishContacts: true,
                      photos:data.photos,
                      publishPhotos:data.publishPhotos,
                      category: data.category ?? shop.categoryId,
                      instagram,
                      whatsapp,
                    });
                    toast.success("Cadastro salvo");
                    saved();
                    close();
                  } catch (e) {
                    fail((e as Error).message);
                    wait(false);
                  }
                }}
              >
                <PhotoEditor photos={data.photos??[]} published={!!data.publishPhotos} busy={busy||processing} wait={processPhoto} change={(photos,publishPhotos)=>set(prev=>prev&&({...prev,photos,publishPhotos}))}/>
                <CategoryPicker options={categories} update={updateOptions} value={data.category ?? shop.categoryId} change={category=>set({...data,category})}/>
                <label className="font-semibold">
                  Instagram
                  <input
                    className={input}
                    autoCapitalize="none"
                    placeholder="@nomedaloja"
                    value={data.instagram}
                    onChange={(e) =>
                      set({ ...data, instagram: e.target.value })
                    }
                  />
                </label>
                <label className="font-semibold">
                  WhatsApp com DDD
                  <input
                    className={input}
                    type="tel"
                    placeholder="(85) 99999-9999"
                    value={data.whatsapp}
                    onChange={(e) => set({ ...data, whatsapp: e.target.value })}
                  />
                </label>
                <p className="text-sm text-slate-600">
                  Ao salvar, os visitantes poderão usar os contatos preenchidos.
                  Apague um contato para remover o botão. Só o administrador
                  pode editar.
                </p>
                <button
                  disabled={busy||processing}
                  className="bg-emerald-800 text-white rounded-lg py-3 font-bold"
                >
                  {processing?"Preparando foto…":busy ? "Salvando…" : "Salvar alterações"}
                </button>
              </form>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-red-700 mt-3">
            {error}
          </p>
        )}
      </div>
    </dialog>
  );
}
