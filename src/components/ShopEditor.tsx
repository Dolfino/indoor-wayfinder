import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { api } from "@/utils/useSharedSurvey";
import { SECTORS, type ObjectItem, type Category } from "@/utils/types";

type Profile = {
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
  initial,
  close,
  saved,
}: {
  stores: ObjectItem[];
  categories: Category[];
  initial?: ObjectItem;
  close: () => void;
  saved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shop, pick] = useState(initial);
  const [query, search] = useState("");
  const [limit, more] = useState(40);
  const [data, set] = useState<Profile>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    let live = true;
    fail("");
    set(undefined);
    if (shop)
      api<Profile>("profile", { id: shop.id, brand: shop.brand || shop.name })
        .then((p) => {
          if (live) set(p);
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
        if (!busy) close();
      }}
      className="m-auto w-[94vw] max-w-lg max-h-[92dvh] rounded-2xl text-slate-800 shadow-xl backdrop:bg-slate-950/50"
    >
      <header className="sticky top-0 bg-white flex items-center justify-between px-5 py-2 border-b">
        <h2 className="font-bold text-lg">
          {shop ? "Editar estabelecimento" : "Encontrar estabelecimento"}
        </h2>
        <button
          className="p-3 text-emerald-800 font-bold"
          disabled={busy}
          onClick={close}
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
            <button
              disabled={busy}
              className="text-emerald-800 pb-3"
              onClick={() => pick(undefined)}
            >
              ← Escolher outro local
            </button>
            <h3 className="font-bold text-lg">{shop.name}</h3>
            <p className="text-sm text-slate-600 mb-4">
              {sector(shop)} · {shop.desc}
            </p>
            {!data && !error && <p>Carregando cadastro…</p>}
            {data && (
              <form
                className="grid gap-4"
                onSubmit={async (e) => {
                  e.preventDefault();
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
                <label className="font-semibold">
                  Categoria
                  <select
                    className={input}
                    value={data.category ?? shop.categoryId}
                    onChange={(e) => set({ ...data, category: e.target.value })}
                  >
                    <option value="">Sem categoria</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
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
                  Ao salvar, os visitantes poderão usar os contatos preenchidos. Apague um contato para remover o botão. Só o administrador pode editar.
                </p>
                <button
                  disabled={busy}
                  className="bg-emerald-800 text-white rounded-lg py-3 font-bold"
                >
                  {busy ? "Salvando…" : "Salvar alterações"}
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
