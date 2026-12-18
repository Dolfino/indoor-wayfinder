import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import type { Names, Survey } from "./survey";
import type { Layouts } from "./useInfrastructure";

import type { Category } from "./types";
type State = { spaces?: Survey["spaces"]; links?: Names; displayNames?: Names; options?: Category[]; categories?: Record<string,string>; admin: boolean; setup: boolean; version: number; names: Names };
class SessionExpired extends Error {}
export async function api<T>(route: string, body?: unknown): Promise<T> {
  const response = await fetch("/api/wayfinder/" + route, {
    cache: "no-store",
    signal: AbortSignal.timeout(route === "profile" ? 60000 : 10000),
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("application/json")
  ) {
    if (route.startsWith("key-") && response.status === 401)
      throw Error(route.endsWith("finish")?"Chave inválida, revogada ou solicitação expirada. Tente novamente ou use a senha.":"Confira a senha e a sessão administrativa.");
    if (route==="key-register" && response.status===400)throw Error("Confira o nome da chave e o limite de dez chaves.");
    if (response.status === 401)
      throw new SessionExpired(
        route === "login"
          ? "Senha ou código inválido."
          : "Sessão expirada. Entre novamente.",
      );
    if (route==="category") throw Error(response.status===423?"Categoria em uso. Remova os vínculos antes de excluir.":response.status===422?"Já existe uma categoria com esse nome.":response.status===409?"Lista alterada. Reabra as categorias.":"Confira o nome da categoria.");
    if (response.status === 409 && ["profile","release","remove-drawing"].includes(route)) throw Error("Cadastro atualizado em outro aparelho. Feche e reabra a loja.");
    if (response.status === 412 && route==="release") throw Error("Há outra demarcação sobre este espaço. Confira a planta antes de remover.");
    if (response.status === 423 && route==="profile") throw Error("A outra ficha tem dados cadastrados ou foi selecionada parcialmente. Abra a ficha que deseja preservar e confira os boxes.");
    if (response.status === 412 && route==="profile") throw Error("A área cobre outro espaço. Use o + existente ou redesenhe dentro dos limites.");
    if (response.status === 422 && route==="profile") throw Error("Selecione espaços vizinhos, sem deixar intervalos entre eles.");
    if (route==="recover" && response.status===412) throw Error("O espaço foi ocupado ou alterado. Nenhum cadastro foi substituído.");
    if (route==="recover" && response.status===409) throw Error("O mapa mudou. Atualize a página antes de recuperar a ficha.");
    if (route==="infrastructure") throw Error(response.status===409?"Outro aparelho publicou uma versão mais recente. O rascunho foi mantido.":response.status===412?"Uma demarcação cobre uma loja. Confira a planta.":"Confira os pontos, acessos e corredores. O setor precisa de pelo menos um ponto e um trecho.");
    if (response.status === 409)
      throw Error(
        "O mapa foi alterado. Feche e reabra a importação para comparar novamente.",
      );
    if (response.status === 429)
      throw Error("Aguarde um minuto antes de tentar novamente.");
    if (response.status === 400)
      throw Error("Confira os dados informados e as posições cadastradas.");
    throw Error("Serviço do mapa indisponível.");
  }
  return response.json();
}
export function useSharedSurvey(param: string | null) {
  const [layouts,setLayouts]=useState<Layouts>({});
  const [options,setOptions]=useState<Category[]>();
  const [shopCategories,setShopCategories]=useState<Record<string,string>>({});
  const [displayNames,setDisplayNames]=useState<Names>({});
  const [isAdmin, setAdmin] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [setup, setSetup] = useState(false);
  const [survey, setSurvey] = useState<Survey>({
    version: -1,
    names: {},
    history: [],
  });
  const [showSurvey, setShowSurvey] = useState(false);
  const seq = useRef(0);
  const first = useRef(param);
  const disconnected = useRef(false);
  const adminSession = useRef(false);
  const refresh = useCallback(
    async (force = false) => {
      const n = ++seq.current;
      const state = await api<State & {layouts?:Layouts}>("state");
      if (n !== seq.current) return;
      setLayouts(old=>JSON.stringify(old)===JSON.stringify(state.layouts ?? {})?old:state.layouts ?? {});
      setSetup(state.setup);
      setDisplayNames(prev => JSON.stringify(prev) === JSON.stringify(state.displayNames ?? {}) ? prev : state.displayNames ?? {});
      setOptions(prev=>JSON.stringify(prev)===JSON.stringify(state.options)?prev:state.options);
      setShopCategories(prev=>JSON.stringify(prev)===JSON.stringify(state.categories??{})?prev:state.categories??{});
      disconnected.current = false;
      adminSession.current = state.admin;
      setAdmin(state.admin);
      if (!state.admin) setShowSurvey(false);
      if (state.admin) setLoginOpen(false);
      setSurvey((prev) =>
        prev.version === state.version || (!force && showSurvey && state.admin)
          ? prev
          : {
              names: state.names,
              links: state.links,
              spaces: state.spaces,
              version: state.version,
              history: [],
            },
      );
      if (!state.admin && ["true", "1"].includes(first.current || ""))
        setLoginOpen(true);
      first.current = null;
    },
    [showSurvey],
  );
  const logout = useCallback(async () => {
    try {
      for (const key of Object.keys(sessionStorage))
        if (key.startsWith("mall:shop-draft:")) sessionStorage.removeItem(key);
    } catch { /* Storage may be disabled. */ }
    ++seq.current;
    adminSession.current = false;
    setAdmin(false);
    setShowSurvey(false);
    setLoginOpen(false);
    try {
      await api("logout", {});
      await refresh(true);
    } catch {
      toast.error(
        "Não foi possível confirmar a saída. Feche o navegador e verifique a conexão.",
      );
    }
  }, [refresh]);
  function toggleAdmin() {
    if (isAdmin) void logout();
    else
      void refresh()
        .then(() => setLoginOpen(true))
        .catch(() => toast.error("Serviço do mapa indisponível."));
  }
  useEffect(() => {
    const sync = () =>
      refresh().catch((error) => {
        // A network failure on camera return does not revoke the session.
        if (error instanceof SessionExpired) {
          adminSession.current = false;
          setAdmin(false);
          setShowSurvey(false);
          return;
        }
        if (adminSession.current && !disconnected.current) {
          toast.warn("Sem comunicação com o mapa. Confira a conexão antes de salvar.");
          disconnected.current = true;
        }
        if (first.current !== null) {
          first.current = null;
          toast.error(
            "Serviço do mapa indisponível. Não foi possível carregar os nomes compartilhados.",
          );
        }
      });
    if (["false", "0"].includes(first.current || "")) {
      first.current = null;
      void logout();
    } else void sync();
    const timer = setInterval(sync, 15000);
    window.addEventListener("focus", sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", sync);
      ++seq.current;
    };
  }, [refresh, logout]);
  useEffect(() => {
    const toggle = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        toggleAdmin();
      }
    };
    window.addEventListener("keydown", toggle);
    return () => window.removeEventListener("keydown", toggle);
  });
  async function login(password: string, code: string) {
    await api("login", { password, code });
    await refresh(true);
  }
  async function openImport() {
    if (!isAdmin) return;
    try {
      await refresh(true);
      const history = await api<Survey["history"]>("history");
      setSurvey((prev) => ({ ...prev, history }));
      setShowSurvey(true);
    } catch {
      toast.error("Não foi possível carregar o histórico. Verifique a sessão.");
    }
  }
  async function applySurvey(changes: Names | number) {
    if (!isAdmin || !showSurvey) throw Error("Acesso restrito.");
    const version = survey.version;
    if (typeof changes === "number")
      await api("restore", { version, restore: changes });
    else await api("publish", { version, changes });
    await refresh(true);
    toast.success("Alterações publicadas no mapa compartilhado.");
  }
  return {
    layouts,
    displayNames,
    isAdmin,
    options: isAdmin ? options : undefined, setOptions,
    shopCategories: isAdmin ? shopCategories : undefined, refresh,
    toggleAdmin,
    loginOpen,
    setup,
    login,
    closeLogin: () => setLoginOpen(false),
    survey,
    showSurvey,
    openImport,
    closeImport: () => setShowSurvey(false),
    applySurvey,
  };
}
