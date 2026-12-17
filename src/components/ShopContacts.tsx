import { Gallery } from "./ShopPhotos";
import { useEffect, useState } from "react";
import { FaInstagram, FaWhatsapp } from "react-icons/fa6";
import type { ObjectItem } from "@/utils/types";
import { api } from "@/utils/useSharedSurvey";

type Contact = { instagram?: string; whatsapp?: string };

export default function ShopContacts({ shop, details = false }: { shop?: ObjectItem | null; details?: boolean }) {
  const route = shop && "contact?" + new URLSearchParams({
    id: shop.id, brand: shop.brand || shop.name,
  });
  const [result, setResult] = useState<{route:string; contact:Contact}>();
  useEffect(() => {
    if (!route) return;
    let live = true;
    const load = () => api<Contact>(route)
      .then(contact => { if (live) setResult({route,contact}); })
      .catch(() => { if (live) setResult(undefined); });
    void load();
    const timer = window.setInterval(load, 30000);
    return () => { live = false; clearInterval(timer); };
  }, [route]);
  if (!route || result?.route !== route) return null;
  const {instagram, whatsapp} = result.contact;
  if (details && !instagram && !whatsapp) return null;
  const phone = whatsapp?.replace(/^\+55(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

  const style = "flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold text-white";
  return (
    <div className={details ? "mt-2 grid grid-cols-1 gap-2" : "flex flex-wrap gap-2 p-3 pt-1"}>
      {!details && shop && <Gallery shop={shop}/>}
      {instagram && <a className={style+" bg-pink-700 hover:bg-pink-800"}
        href={"https://www.instagram.com/"+encodeURIComponent(instagram)+"/"}
        target="_blank" rel="noopener noreferrer">
        <FaInstagram className="shrink-0" aria-hidden size={18}/>
        {details ? <span className="break-all"><span className="sr-only">Instagram </span>@{instagram}</span> : "Instagram"}
      </a>}
      {whatsapp && <a className={style+" bg-emerald-700 hover:bg-emerald-800"}
        href={"https://wa.me/"+whatsapp.replace(/\D/g,"")}
        target="_blank" rel="noopener noreferrer">
        <FaWhatsapp className="shrink-0" aria-hidden size={18}/>
        {details ? <span className="whitespace-nowrap"><span className="sr-only">WhatsApp </span>{phone}</span> : "WhatsApp"}
      </a>}
    </div>
  );
}
