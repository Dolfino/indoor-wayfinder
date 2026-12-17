import {
  ObjectItem,
  STORE_TYPE_META,
  StoreType,
  SECTOR_META_MAP,
} from "@/utils/types";
import { Gallery } from "./ShopPhotos";
import ShopContacts from "./ShopContacts";
import { FiNavigation, FiEdit2, FiArrowRight } from "react-icons/fi";
import { Dialog, DialogBody, DialogHeader } from "./ui/Dialog";

interface ObjectItemDetailsDialogProps {
  open: boolean;
  onClose: () => void;
  object: ObjectItem;
  objectNavigation: () => void;
  onEditStore?: (store: ObjectItem) => void;
  onEnterPortalSector?: () => void;
}

function ObjectItemDetailsDialog({
  open,
  onClose,
  object,
  objectNavigation,
  onEditStore,
  onEnterPortalSector,
}: ObjectItemDetailsDialogProps) {
  const stType = (object.type || "loja") as StoreType;
  const meta = STORE_TYPE_META[stType] || STORE_TYPE_META.loja;
  const portalTargetMeta = object.portalToSectorId
    ? SECTOR_META_MAP[object.portalToSectorId]
    : null;

  return (
    <>
      <Dialog
        open={open}
        handler={() => {
          onClose();
        }}
      >
        <div className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between w-full pr-6">
            <span className="text-xs uppercase font-bold tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
              {object.categoryName || "Local"}
            </span>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded border ${meta.badgeClass}`}
            >
              {meta.icon} {meta.label}
            </span>
          </div>
        </DialogHeader>
        <DialogBody>
          <div className="mb-12">
            <p className="text-xl font-bold text-gray-900">
              {meta.isAccessOrService ? `${meta.icon} ` : ""}
              {object.name}
            </p>
            <p className="text-sm text-gray-600 mt-1">{object.desc}</p>
            {portalTargetMeta && (
              <div className="mt-3 p-2.5 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-indigo-900">
                  🔗 Passagem / Conexão direta para o{" "}
                  <strong>{portalTargetMeta.name}</strong>
                </span>
                {onEnterPortalSector && (
                  <button
                    type="button"
                    onClick={onEnterPortalSector}
                    className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1 ${portalTargetMeta.activeBtnClass}`}
                  >
                    <span>Abrir {portalTargetMeta.shortName}</span>
                    <FiArrowRight />
                  </button>
                )}
              </div>
            )}
            {object.x !== undefined && object.y !== undefined && (
              <p className="text-xs text-gray-400 mt-2">
                Posição: ({object.x}, {object.y}) • {object.width}×{object.height}px
              </p>
            )}
            {open && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Gallery shop={object} />
                <ShopContacts shop={object} details />
              </div>
            )}
          </div>
          <div className="inline-flex rounded-md right-0 bottom-0 p-3 absolute gap-2 items-center">
            {onEditStore && (
              <button
                type="button"
                className="text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-full w-11 h-11 inline-flex justify-center items-center shadow-sm transition-colors"
                onClick={() => onEditStore(object)}
                title="Editar local"
                aria-label="Editar local"
              >
                <FiEdit2 aria-hidden="true" size={19} />
              </button>
            )}
            <button
              type="button"
              className="text-white bg-blue-600 hover:bg-blue-700 focus:outline-none font-medium rounded-full text-sm px-4 py-2.5 text-center inline-flex items-center gap-2 shadow-md transition-colors"
              onClick={objectNavigation}
              title="Traçar rota até este local"
            >
              <FiNavigation className="text-base" />
              <span className="font-semibold text-xs">Traçar Rota</span>
            </button>
          </div>
        </DialogBody>
        </div>
      </Dialog>
    </>
  );
}

export default ObjectItemDetailsDialog;
