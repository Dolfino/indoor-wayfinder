import {PhotoEditor} from "./ShopPhotos";
import BoxPicker from "./BoxPicker";
import StreetField from "./StreetField";
import {forShopEditor} from "@/utils/localShop";
import {suggestStreet} from "@/utils/suggestStreet";
import {boxAddress, spaceAddress, spaceCode, pendingLocation, releaseKeys, type Catalog, type Spaces, type Address} from "@/utils/survey";
import {FiTrash2} from "react-icons/fi";
import CategoryPicker from "./CategoryPicker";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { api } from "@/utils/useSharedSurvey";
import { SECTORS, type ObjectItem, type Category } from "@/utils/types";

type Profile = {
  kind?: string;
  addresses?: Record<string,Address>;
  boxKeys?: string[];
  mapVersion?: number;
  displayName?: string;
  photos?:string[];
  publishPhotos?:boolean;
  version: number;
  category?: string;
  instagram: string;
  whatsapp: string;
};
const input =
  "mt-1 w-full rounded-lg border border-slate-300 p-3 text-base font-normal bg-white";
const resumeKey = "mall:shop-draft:camera";
export function resumePhotoEditor(mapVersion:number):ObjectItem | undefined {
  try {
    const raw=sessionStorage.getItem(resumeKey);
    if (!raw) return;
    const pending=JSON.parse(raw);
    if(pending.mapVersion===mapVersion && pending.shop?.id) return pending.shop;
    sessionStorage.removeItem(resumeKey);
    toast.warn("O mapa mudou. Reabra o estabelecimento para conferir o cadastro.");
  } catch { /* Browser storage is optional. */ }
}
export default function ShopEditor({
  catalog,spaces,
  available, mapVersion,
  stores,
  categories,
  updateOptions,
  initial,
  close:leave,
  saved,
}: {
  catalog: Catalog;
  spaces: Spaces;
  available: ObjectItem[];
  mapVersion: number;
  stores: ObjectItem[];
  categories: Category[];
  updateOptions: (options:Category[])=>void;
  initial: ObjectItem;
  close: () => void;
  saved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shop] = useState(() => forShopEditor(initial)!);
  const openedVersion = useRef(mapVersion);
  const [data, set] = useState<Profile>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [original, remember] = useState<Profile>();
  const [draftStatus, status] = useState("");
  const brand = shop && (shop.sourceBrand || shop.brand || shop.name);
  const draftKey = shop ? "mall:shop-draft:" + JSON.stringify([shop.id,brand]) : "";
  function prepareCamera() {
    try {
      if(dirty) sessionStorage.setItem(draftKey,JSON.stringify(data));
      sessionStorage.setItem(resumeKey,JSON.stringify({shop:initial,mapVersion:openedVersion.current}));
    } catch {
      status("Não há espaço para guardar o rascunho. Salve antes de sair.");
      return window.confirm("Não foi possível proteger o rascunho contra recarregamentos. Continuar mesmo assim?");
    }
    return true;
  }
  function close(){
    try { sessionStorage.removeItem(resumeKey); } catch { /* Storage disabled. */ }
    leave();
  }
  function clearDraft() {
    try { sessionStorage.removeItem(draftKey); } catch { /* Storage disabled. */ }
    status("");
  }
  const [processing,processPhoto]=useState(false);
  const root = shop?.boxKeys?.[0];
  const localDraft = shop?.drawn && !!shop.name;
  const drawing = useMemo(() => shop?.drawn ? {kind:data?.kind ?? "BOX", x:shop.x!, y:shop.y!, width:shop.width!, height:shop.height!,
    ...(localDraft ? {entranceX:shop.entranceX,entranceY:shop.entranceY,description:shop.desc} : {})} : undefined,
    [shop,localDraft,data?.kind]);
  const cells = useMemo<Catalog>(() => drawing && root ? {...catalog,[root]:["",drawing.kind,drawing.x,drawing.y,drawing.width,drawing.height]} : catalog,
    [drawing,root,catalog]);
  const visibleSpaces: Spaces = {...spaces};
  const suggested = useMemo(() => {
    const result = new Map<string,string>();
    for (const key of data?.boxKeys ?? []) {
      if (!cells[key] || spaces[key] || (!pendingLocation(key) && !(drawing && key === root))) continue;
      const street = suggestStreet(key,cells[key],catalog,spaces);
      if (street) result.set(key,street);
    }
    return result;
  }, [data?.boxKeys, cells, drawing, root, catalog, spaces]);
  if (root && drawing) visibleSpaces[root] = {cell:cells[root],street:"",number:""};
  for (const [key,street] of suggested) {
    visibleSpaces[key] = {...visibleSpaces[key],...spaceAddress(key,cells,visibleSpaces),street};
  }
  for (const [key,address] of Object.entries(data?.addresses ?? {})) visibleSpaces[key] = {...visibleSpaces[key],...address};
  const selected = data?.boxKeys ?? (shop ? [shop.id] : []);
  const edits: Record<string,Address> = Object.fromEntries(Object.entries(data?.addresses ?? {}).filter(([key])=>selected.includes(key)));
  function addressFor(key:string):Address {
    if (cells[key]) return spaceAddress(key,cells,visibleSpaces);
    const [street="",number=""] = shop?.address?.split(/,\s*/) ?? [];
    return visibleSpaces[key] ?? {street,number};
  }
  const changedBoxes = JSON.stringify(data?.boxKeys) !== JSON.stringify(original?.boxKeys);
  const dirty =
    data?.kind !== original?.kind || !!Object.keys(edits).length ||
    changedBoxes ||
    data?.displayName !== original?.displayName ||
    JSON.stringify(data?.photos??[]) !== JSON.stringify(original?.photos??[]) || !!data?.publishPhotos !== !!original?.publishPhotos ||
    data?.instagram !== original?.instagram ||
    data?.whatsapp !== original?.whatsapp ||
    (data?.category ?? shop?.categoryId) !==
      (original?.category ?? shop?.categoryId);
  useEffect(()=>{
    if(!data || !original || !draftKey) return;
    if(!dirty){clearDraft();return}
    try {
      sessionStorage.setItem(draftKey,JSON.stringify(data));
      status("Rascunho nesta aba. Falta salvar no servidor.");
    } catch {
      status("Sem espaço para rascunho. Salve antes de fechar.");
    }
  },[data,original,dirty,draftKey]);
  const canLeave = () => {
    if(!dirty)return true;
    try {
      if(sessionStorage.getItem(draftKey)===JSON.stringify(data))
        return window.confirm("Fechar sem enviar? O rascunho ficará nesta aba até sair do modo administrador.");
    } catch { /* No draft available. */ }
    return window.confirm("Não há rascunho salvo. Descartar alterações?");
  };
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    let live = true;
    fail("");
    status("");
    set(undefined);
    remember(undefined);
    if (shop)
      (shop.drawn ? Promise.resolve<Profile>({version:0,instagram:"",whatsapp:"",displayName:shop.name,kind:shop.type?.toUpperCase() ?? "BOX"}) :
        api<Profile>("profile", shop.unassigned ? {emptyBox:shop.boxKeys![0]} : { id: shop.id, brand }))
        .then((p) => {
          if (live) {
            let draft:Profile|undefined;
            try {
              const raw=sessionStorage.getItem(draftKey);
              if(raw)draft=JSON.parse(raw);
            }catch { /* Always show server data if storage is unavailable. */ }
            p.displayName ??= brand;
            p.boxKeys = shop.boxKeys;
            p.mapVersion = openedVersion.current;
            if (draft?.boxKeys && draft.mapVersion !== p.mapVersion) draft = undefined;
            set(draft?.version===p.version ? { ...p, ...draft } : p);
            remember(p);
          }
        })
        .catch((e) => {
          if (live) fail(e.message);
        });
    return () => {
      live = false;
    };
  }, [shop,draftKey,brand]);
  const sector = (o: ObjectItem) =>
    SECTORS.find((s) => s.id === o.sectorId)?.name;
  async function releaseShop() {
    if (!shop || !original || busy || processing || shop.unassigned) return;
    const keys = releaseKeys(shop,catalog);
    const count = keys.length || 1;
    const places = keys.map(k => boxAddress([k],catalog,spaces)).join("\n");
    if (!window.confirm([
      'Remover “' + shop.name + '” do mapa?',
      count === 1 ? "O espaço voltará a exibir + para o administrador." :
        "Os " + count + " espaços voltarão a exibir + separadamente para o administrador.",
      places,
      "A demarcação será mantida. A ficha, as fotos e os contatos serão arquivados e sairão do mapa público.",
      dirty ? "As alterações não salvas serão descartadas." : "",
    ].filter(Boolean).join("\n\n"))) return;
    wait(true);
    fail("");
    try {
      await api("release",{id:shop.id,brand,version:original.version,mapVersion:original.mapVersion,keys});
      clearDraft();
      toast.success(count === 1 ? "Espaço liberado para novo cadastro." : count+" espaços liberados para novos cadastros.");
      saved();
      close();
    } catch (e) {
      fail(e instanceof TypeError || e instanceof DOMException ? "Remoção não confirmada. Recarregue o mapa para conferir." : (e as Error).message);
      wait(false);
    }
  }
  async function removeDrawing() {
    if (!root || !original || busy || processing || !window.confirm("Excluir esta demarcação manual? O retângulo e o sinal + sairão do mapa. Para cadastrar uma loja aqui, cancele e preencha a ficha.")) return;
    wait(true);
    fail("");
    try {
      await api("remove-drawing",{key:root,mapVersion:original.mapVersion});
      clearDraft();
      saved();
      close();
      toast.success("Demarcação removida.");
    } catch (e) {
      wait(false);
      fail((e as Error).message);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="Cadastro de lojas"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy && !processing && canLeave()) close();
      }}
      className="m-auto md:mr-0 w-[96vw] max-w-lg max-h-[96dvh] md:max-h-[100dvh] md:h-[100dvh] rounded-2xl md:rounded-none text-slate-800 shadow-xl backdrop:bg-slate-950/50"
    >
      <header className="sticky top-0 z-10 bg-white flex items-center justify-between px-5 py-2 border-b">
        <h2 className="font-bold text-lg">
          {shop?.unassigned ? "Cadastrar estabelecimento" : "Editar estabelecimento"}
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
            {!data && <h3 className="font-bold text-lg">{shop.name}</h3>}
            <p className="text-sm text-slate-600 mb-4">
              {[sector(shop),shop.drawn ? "Sem LUC" : shop.type, !shop.drawn && (shop.address || (shop.unassigned && shop.desc))].filter(Boolean).join(" · ")}
            </p>
            {localDraft && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              Esta demarcação está salva apenas neste navegador. Confira a rua e o número.
              Ao salvar, a loja aparecerá no mapa público e poderá ser editada em outros aparelhos.
            </p>}
            {!data && !error && <p>Carregando cadastro…</p>}
            {data && (
              <form
                className="grid gap-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if(processing||busy)return;
                  for (const key of selected) {
                    if (pendingLocation(key) && !spaces[key]) edits[key] = addressFor(key);
                  }
                  const displayName = data.displayName?.trim().replace(/\s+/g, " ");
                  if (!displayName || displayName.length > 100 || /[\p{Cc}\p{Cf}]/u.test(displayName))
                    return fail("Informe um nome válido de até 100 caracteres.");
                  if (shop.unassigned && /^[=+@-]|^S\/P$/i.test(displayName))
                    return fail("Informe o nome fantasia, sem símbolos no início.");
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
                  if (Object.values(edits).some(a=>!a.street.trim() || !a.number.trim()))
                    return fail("Preencha a rua e o número do espaço.");
                  if (changedBoxes && !window.confirm("Confirmar os espaços de " + displayName + "?\n" +
                    selected.map(k=>spaceCode(k,visibleSpaces)+" · "+addressFor(k).street+", "+addressFor(k).number).join("\n") +
                    "\nOs espaços separados ficarão sem nome. Fotos e contatos permanecem na ficha principal.")) return;
                  wait(true);
                  fail("");
                  try {
                    const result=await api<{version?:number}>("profile", {
                      id: shop.id,
                      brand: shop.unassigned ? displayName : brand,
                      ...(shop.unassigned || changedBoxes || Object.keys(edits).length ?
                        {boxKeys:data.boxKeys,mapVersion:data.mapVersion,addresses:edits,drawing} : {}),
                      displayName,
                      version: data.version,
                      publishContacts: true,
                      photos:shop.unassigned ? data.photos ?? [] : data.photos,
                      publishPhotos:data.publishPhotos,
                      category: data.category ?? shop.categoryId,
                      instagram,
                      whatsapp,
                    });
                    if(result.version!==data.version+1)throw Error("O servidor não confirmou o salvamento. Reabra a loja para conferir.");
                    clearDraft();
                    toast.success("Cadastro salvo no servidor · "+displayName);
                    saved();
                    close();
                  } catch (e) {
                    fail(e instanceof TypeError || e instanceof DOMException ? "Envio não confirmado. Confira a conexão e tente novamente." : (e as Error).message);
                    wait(false);
                  }
                }}
              >
                <label className="font-semibold">
                  Nome do estabelecimento
                  <input className={input} required maxLength={100} disabled={busy}
                    value={data.displayName ?? ""}
                    onChange={e => set({ ...data, displayName: e.target.value })} />
                  <span className="block mt-1 text-sm font-normal text-slate-600">
                    O nome aparece no mapa e na busca. A alteração vale só para esta ficha.
                  </span>
                </label>
                {drawing && <label className="font-semibold">Tipo de espaço
                  <select className={input} value={data.kind} onChange={e=>set({...data,kind:e.target.value})}>
                    <option value="BOX">Box</option><option value="LOJA">Loja</option><option value="QUIOSQUE">Quiosque</option>
                  </select>
                </label>}
                <CategoryPicker options={categories} update={updateOptions} value={data.category ?? shop.categoryId} change={category=>set({...data,category})}/>
                <h3 className="border-t pt-4 font-bold text-emerald-800">Localização e espaços</h3>
                {selected.map(key=>{
                  const address = addressFor(key);
                  const required = (drawing && key === root) || !!data.addresses?.[key] || !!pendingLocation(key);
                  const update = (value:Address) => set({...data,addresses:{...data.addresses,[key]:value}});
                  return <fieldset key={key} disabled={busy} className="min-w-0">
                    {data.boxKeys && <legend className="text-sm font-semibold text-emerald-800 mb-1">{spaceCode(key,visibleSpaces)}</legend>}
                    {pendingLocation(key) && <p className="text-sm text-slate-600 mb-2">{pendingLocation(key)}. Confira a rua e o número no local antes de salvar.</p>}
                    {suggested.get(key) === address.street && <p className="text-sm text-emerald-800 mb-2">Rua sugerida pela posição no mapa. Confira antes de salvar.</p>}
                    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_6rem] gap-2">
                      <StreetField shop={shop} spaceKey={key} catalog={cells} spaces={spaces} stores={stores}
                        required={!!required} value={address.street} change={street=>update({...address,street})}/>
                      <label className="font-semibold">Número
                        <input className={input} placeholder="Nº" required={required} maxLength={20} value={address.number}
                          onChange={e=>update({...address,number:e.target.value})}/>
                      </label>
                    </div>
                  </fieldset>;
                })}
                {data.boxKeys && <BoxPicker catalog={cells} spaces={visibleSpaces} shop={shop} stores={stores} available={available} selected={data.boxKeys}
                  disabled={busy||processing} change={boxKeys=>set({...data,boxKeys})}/>}
                <h3 className="border-t pt-4 font-bold text-emerald-800">Contatos</h3>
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
                <PhotoEditor prepare={prepareCamera} photos={data.photos??[]} published={!!data.publishPhotos} busy={busy||processing} wait={processPhoto} change={(photos,publishPhotos)=>set(prev=>prev&&({...prev,photos,publishPhotos}))}/>
                {!shop.unassigned && !shop.portalToSectorId && (shop.boxKeys || ["box","loja","quiosque"].includes(shop.type ?? "")) &&
                  <button type="button" disabled={busy||processing} onClick={releaseShop}
                    className="flex items-center justify-center gap-2 rounded-lg border border-red-200 text-red-700 font-semibold py-3 hover:bg-red-50">
                    <FiTrash2 aria-hidden="true"/> Remover loja e liberar espaço
                  </button>}
                {shop.unassigned && root && spaces[root]?.cell && !spaces[root].preset &&
                  <button type="button" disabled={busy||processing} onClick={removeDrawing}
                    className="rounded-lg border border-red-200 text-red-700 font-semibold py-3 hover:bg-red-50">
                    Excluir demarcação manual
                  </button>}
                <div className="sticky bottom-0 bg-white border-t py-3 z-10">
                {error && <p role="alert" className="text-red-700 text-sm mb-2">{error}</p>}
                {dirty && <div className="flex items-center gap-2 text-xs mb-2 text-amber-900">
                  <span>{draftStatus}</span>
                  <button type="button" className="ml-auto p-2 underline" disabled={busy||processing} onClick={()=>{
                    if(window.confirm("Descartar o rascunho e voltar ao cadastro salvo?")){clearDraft();set(original);fail("")}
                  }}>Descartar</button>
                </div>}
                <button type="submit"
                  disabled={busy||processing}
                  className="w-full bg-emerald-800 text-white rounded-lg py-3 font-bold"
                >
                  {processing?"Preparando foto…":busy ? "Salvando…" : shop.unassigned ? "Salvar estabelecimento" : "Salvar alterações"}
                </button>
                </div>
              </form>
            )}
        {!data && error && (
          <p role="alert" className="text-red-700 mt-3">
            {error}
          </p>
        )}
      </div>
    </dialog>
  );
}
