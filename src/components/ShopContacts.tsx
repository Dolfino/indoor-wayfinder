import { Gallery } from "./ShopPhotos";
import { useEffect, useState } from "react";
import { FaInstagram, FaWhatsapp } from "react-icons/fa6";
import type { ObjectItem } from "@/utils/types";
import { api } from "@/utils/useSharedSurvey";

type Contact = { instagram?: string; whatsapp?: string };

export default function ShopContacts({ shop, details = false }: { shop?: ObjectItem | null; details?: boolean }) {
  const route = shop && "contact?" + new URLSearchParams({
    id: shop.id, brand: shop.sourceBrand || shop.brand || shop.name,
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
  const message = "Olá! Encontrei vocês no mapa do Centro Fashion e gostaria de mais informações.";
  const style = "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white focus-visible:ring-2 focus-visible:ring-offset-2";
  return (
    <div className={details ? "flex gap-2" : "flex flex-wrap gap-2 p-3 pt-1"}>
      {!details && shop && <Gallery shop={shop}/>}
      {instagram && <a className={style+" bg-pink-700 hover:bg-pink-800"}
        aria-label="Abrir Instagram" title="Abrir Instagram"
        href={"https://www.instagram.com/"+encodeURIComponent(instagram)+"/"}
        target="_blank" rel="noopener noreferrer">
        <FaInstagram aria-hidden size={23}/>
      </a>}
      {whatsapp && <a className={style+" bg-emerald-700 hover:bg-emerald-800"}
        aria-label="Enviar mensagem pelo WhatsApp" title="Enviar mensagem pelo WhatsApp"
        href={"https://wa.me/"+whatsapp.replace(/\D/g,"")+"?text="+encodeURIComponent(message)}
        target="_blank" rel="noopener noreferrer">
        <FaWhatsapp aria-hidden size={23}/>
      </a>}
    </div>
  );
}
