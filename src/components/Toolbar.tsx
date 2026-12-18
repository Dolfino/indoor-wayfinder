import { NavigationContext, MapDataContext } from "@/pages/Map";
import {
  NavigationContextType,
  MapDataContextType,
  SECTORS,
  SectorId,
} from "@/utils/types";
import { useContext } from "react";
import { isDesktop } from "react-device-detect";
import EditPositionButton from "./EditPositionButton";
import DesktopRouteDetails from "./DesktopRouteDetails";
import SearchBar from "./SearchBar";
import { FiSettings, FiLock, FiLogOut, FiPlus } from "react-icons/fi";
import Tooltip from "./ui/Tooltip";

function Toolbar({ onDraw }: { onDraw:()=>void }) {
  const { navigation, setIsEditMode } = useContext(
    NavigationContext
  ) as NavigationContextType;
  const {
    activeSector,
    setActiveSector,
    setIsConfigModalOpen,

    setIsDrawingCorridor,
    setIsDemarcating,
    setIsAddingPoint,
    isAdmin,
    toggleAdmin,
  } = useContext(MapDataContext) as MapDataContextType;

  return (
    <div className={"flex flex-none flex-wrap mb-3 relative z-20 items-center "+(isAdmin?"gap-1.5 sm:gap-2":"gap-2")}>
      <SearchBar />

      {/* Seletor rápido de Setor (útil em mobile e desktop) */}
      <Tooltip content="Alternar Setor do Mapa" className="bg-slate-800">
        <select
          value={activeSector}
          onChange={(e) => setActiveSector(e.target.value as SectorId)}
          aria-label="Selecionar setor do mapa"
          className={(isAdmin?"max-w-[calc(100vw-14.5rem)] sm:max-w-none px-1 sm:px-2.5 ":"px-2.5 ")+"h-12 rounded bg-white border border-gray-200 text-xs font-bold text-gray-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer flex-none"}
        >
          {SECTORS.map((sec) => (
            <option key={sec.id} value={sec.id}>
              📍 {isAdmin && !isDesktop ? sec.shortName : sec.name}
            </option>
          ))}
        </select>
      </Tooltip>

      <EditPositionButton />

      {!isAdmin && (
        <button
          type="button"
          aria-label="Admin — acesso administrativo"
          title="Acesso administrativo"
          className="h-12 w-12 inline-flex items-center justify-center rounded border border-slate-300 bg-white text-slate-800 shadow-sm hover:bg-slate-50"
          onClick={() => {
            if (window.self === window.top) return toggleAdmin();
            // Open the login first-party so browsers can use the secure session cookie.
            const url = new URL(window.location.href);
            url.searchParams.set("admin", "1");
            window.open(url.href, "_blank", "noopener,noreferrer");
          }}
        >
          <FiLock aria-hidden="true" size={19} />
        </button>
      )}

      {isAdmin && (
        <div role="group" aria-label="Administração" className="flex gap-1.5 sm:gap-2 items-center">
          <button type="button" title="Demarcar espaço" aria-label="Demarcar espaço"
            onClick={onDraw} className="h-12 w-12 center rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white">
            <FiPlus size={22}/>
          </button>
          <button type="button" title="Central de Administração" aria-label="Central de Administração"
            onClick={() => {
              setIsEditMode(false); setIsDemarcating(false); setIsDrawingCorridor(false); setIsAddingPoint(false);
              setIsConfigModalOpen(true);
            }} className="h-12 w-12 center rounded-lg bg-slate-800 hover:bg-slate-900 text-white">
            <FiSettings size={20}/>
          </button>
          <button type="button" title="Sair do modo admin" aria-label="Sair do modo admin"
            onClick={toggleAdmin} className="h-12 w-12 center rounded-lg bg-white border text-slate-700 hover:bg-slate-50">
            <FiLogOut size={19}/>
          </button>
        </div>
      )}

      {navigation.end && isDesktop && <DesktopRouteDetails />}
    </div>
  );
}

export default Toolbar;
