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
import { FiSettings, FiGitCommit, FiLock, FiEdit, FiLogOut, FiBarChart2, FiPlusSquare } from "react-icons/fi";
import { FaFileExcel } from "react-icons/fa6";
import Tooltip from "./ui/Tooltip";

function Toolbar({ onShop, onImport, onOccupancy, onDraw }: { onDraw:()=>void; onShop:()=>void; onImport: () => void; onOccupancy: () => void }) {
  const { navigation, setIsEditMode } = useContext(
    NavigationContext
  ) as NavigationContextType;
  const {
    activeSector,
    setActiveSector,
    setIsConfigModalOpen,
    isDrawingCorridor,
    setIsDrawingCorridor,
    setIsDemarcating,
    setIsAddingPoint,
    isAdmin,
    toggleAdmin,
  } = useContext(MapDataContext) as MapDataContextType;

  return (
    <div className="flex flex-none flex-wrap gap-2 mb-3 relative z-20 items-center">
      <SearchBar />

      {/* Seletor rápido de Setor (útil em mobile e desktop) */}
      <Tooltip content="Alternar Setor do Mapa" className="bg-slate-800">
        <select
          value={activeSector}
          onChange={(e) => setActiveSector(e.target.value as SectorId)}
          aria-label="Selecionar setor do mapa"
          className="h-12 px-2.5 rounded bg-white border border-gray-200 text-xs font-bold text-gray-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer flex-none"
        >
          {SECTORS.map((sec) => (
            <option key={sec.id} value={sec.id}>
              📍 {sec.name}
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
        <div role="group" aria-label="Administração" className="flex w-full flex-wrap justify-between gap-y-2 md:contents">
          {[
            { label: "Editar loja", Icon: FiEdit, action: onShop, color: "bg-emerald-800 text-white" },
            { label: "Demarcar sem LUC", Icon: FiPlusSquare, action: () => {
              setIsEditMode(false); setIsDrawingCorridor(false); setIsAddingPoint(false); onDraw();
            }, color: "bg-sky-800 text-white" },
            { label: "Importar Excel", Icon: FaFileExcel, action: onImport, color: "bg-emerald-700 hover:bg-emerald-800 text-white" },
            { label: "Ocupação", Icon: FiBarChart2, action: onOccupancy, color: "bg-slate-700 hover:bg-slate-800 text-white" },
            { label: "Sair do modo admin", Icon: FiLogOut, action: toggleAdmin, color: "bg-white text-slate-700 border" },
          ].map(({ label, Icon, action, color }) => (
            <button key={label} type="button" onClick={action} title={label} aria-label={label}
              className={`h-12 w-12 md:w-auto md:px-3 center rounded text-sm font-semibold shadow-sm ${color}`}>
              <Icon className="md:hidden" aria-hidden="true" size={20} />
              <span className="hidden md:inline">{label}</span>
            </button>
          ))}
          <Tooltip
            content="Desenhar Retas dos Corredores (Malha de Rotas)"
            className="bg-orange-600"
          >
            <button
              type="button"
              onClick={() => {
                setIsEditMode(false);
                setIsDemarcating(false);
                setIsAddingPoint(false);
                setIsDrawingCorridor((prev) => !prev);
              }}
              className={`h-12 w-12 center rounded text-white shadow-sm transition-colors ${
                isDrawingCorridor
                  ? "bg-orange-600 ring-2 ring-orange-300"
                  : "bg-orange-500 hover:bg-orange-600"
              }`}
              aria-label="desenhar retas dos corredores"
            >
              <FiGitCommit className="text-lg" />
            </button>
          </Tooltip>
          <Tooltip content="Configurações & Demarcação" className="bg-slate-800">
            <button
              type="button"
              onClick={() => setIsConfigModalOpen(true)}
              className="h-12 w-12 bg-slate-800 hover:bg-slate-900 center rounded text-white shadow-sm transition-colors"
              aria-label="configurações e demarcação"
            >
              <FiSettings className="text-lg" />
            </button>
          </Tooltip>
        </div>
      )}

      {navigation.end && isDesktop && <DesktopRouteDetails />}
    </div>
  );
}

export default Toolbar;
