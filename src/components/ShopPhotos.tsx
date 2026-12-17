import { useEffect, useRef, useState } from "react";
import { FiCamera, FiImage, FiX } from "react-icons/fi";
import { api } from "@/utils/useSharedSurvey";
import type { ObjectItem } from "@/utils/types";

const src = (key: string) =>
  key.startsWith("data:") ? key : "/api/wayfinder/photo/" + key;
async function compress(file: File) {
  const img = new Image();
  const url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    for (const size of [1200, 960, 720, 500]) {
      const scale = Math.min(1, size / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const value = canvas.toDataURL("image/jpeg", 0.82);
      if (value.length <= 310000) return value;
    }
    throw Error();
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function PhotoEditor({
  photos,
  published,
  change,
  wait,
  busy,
}: {
  photos: string[];
  published: boolean;
  change: (photos: string[], published: boolean) => void;
  wait: (busy: boolean) => void;
  busy: boolean;
}) {
  const [error, fail] = useState("");
  async function add(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length + photos.length > 3)
      return fail("Escolha até " + (3 - photos.length) + " foto(s).");
    if (!files.length) return;
    wait(true);
    fail("");
    try {
      const next = [...photos];
      for (const file of files) next.push(await compress(file));
      change(next, false);
    } catch {
      fail("Não foi possível preparar a foto. Tente uma imagem JPEG ou PNG.");
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset className="min-w-0 border-t pt-3" disabled={busy}>
      <legend className="font-semibold pr-2">
        Fotos do estabelecimento · {photos.length}/3
      </legend>
      <div className="grid grid-cols-3 gap-2">
        {photos.map((key, i) => (
          <div key={i} className="relative">
            <img
              src={src(key)}
              alt={"Foto " + (i + 1)}
              className="rounded-lg w-full aspect-square object-cover"
            />
            <button
              type="button"
              aria-label={"Remover foto " + (i + 1)}
              onClick={() => {
                fail("");
                change(
                  photos.filter((_, j) => i !== j),
                  published && photos.length > 1,
                );
              }}
              className="absolute top-0 right-0 rounded-full bg-slate-900/80 text-white p-2"
            >
              <FiX />
            </button>
          </div>
        ))}
      </div>
      {photos.length < 3 && (
        <div className="flex gap-2 my-2">
          {[true, false].map((camera) => (
            <label
              key={String(camera)}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-emerald-700 py-3 text-emerald-800 cursor-pointer text-sm font-semibold focus-within:ring"
            >
              {camera ? <FiCamera /> : <FiImage />}
              {camera ? "Tirar foto" : "Galeria"}
              <input
                type="file"
                className="sr-only"
                accept="image/*"
                capture={camera ? "environment" : undefined}
                multiple={!camera}
                onChange={(e) => void add(e.currentTarget)}
              />
            </label>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {photos.length > 0 && (
        <label className="flex gap-2 items-center mt-3 font-semibold text-sm">
          <input
            type="checkbox"
            className="w-5 h-5 accent-emerald-800"
            checked={published}
            onChange={(e) => change(photos, e.target.checked)}
          />
          Mostrar fotos no mapa público
        </label>
      )}
      <p className="text-xs text-slate-600 mt-2">
        Ao adicionar fotos, confirme novamente a publicação antes de salvar.
        Desmarcado, só o administrador vê a galeria.
      </p>
    </fieldset>
  );
}

export function Gallery({ shop }: { shop: ObjectItem }) {
  const [keys, set] = useState<string[]>([]);
  const [index, select] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const route =
    "gallery?" +
    new URLSearchParams({ id: shop.id, brand: shop.sourceBrand || shop.brand || shop.name });
  useEffect(() => {
    let live = true;
    set([]);
    select(null);
    void api<string[]>(route)
      .then((v) => {
        if (live) set(v);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [route]);
  if (!keys.length) return null;
  return (
    <>
      <button
        type="button"
        className="flex items-center justify-center gap-2 py-3 px-3 rounded-lg bg-slate-800 text-white text-sm font-semibold"
        onClick={() => {
          select(0);
          dialog.current?.showModal();
        }}
      >
        <FiImage />
        Ver fotos ({keys.length})
      </button>
      <dialog
        ref={dialog}
        aria-label="Fotos do estabelecimento"
        className="m-auto w-[94vw] max-w-2xl rounded-xl backdrop:bg-black/70 p-3"
        onClose={() => select(null)}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <strong>{shop.name}</strong>
          <button
            type="button"
            aria-label="Fechar fotos"
            className="p-3"
            onClick={() => dialog.current?.close()}
          >
            <FiX />
          </button>
        </div>
        {index !== null && keys[index] && (
          <>
            <img
              key={keys[index]}
              className="w-full h-[55dvh] object-contain bg-slate-100"
              src={src(keys[index])}
              alt={"Foto " + (index + 1) + " de " + shop.name}
            />
            <div className="mt-2 flex items-center justify-between">
              <button
                type="button"
                className="p-3 disabled:opacity-40"
                disabled={!index}
                onClick={() => select(index - 1)}
              >
                Anterior
              </button>
              {index + 1} / {keys.length}
              <button
                type="button"
                className="p-3 disabled:opacity-40"
                disabled={index >= keys.length - 1}
                onClick={() => select(index + 1)}
              >
                Próxima
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
