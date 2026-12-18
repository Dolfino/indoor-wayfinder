import {KeyLogin} from "./AdminKeys";
import { useEffect, useRef, useState } from "react";

export default function AdminLogin({
  refresh,
  setup,
  close,
  login,
}: {
  refresh: () => Promise<void>;
  setup: boolean;
  close: () => void;
  login: (password: string, code: string) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Acesso administrativo"
      onCancel={(event) => (busy ? event.preventDefault() : close())}
      className="m-auto rounded-xl shadow-xl w-96 max-w-[95vw] backdrop:bg-slate-900/60"
    >
      <form
        className="p-6 flex flex-col gap-4 text-slate-800 text-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          if(busy)return;
          const values = new FormData(e.currentTarget);
          if (setup && values.get("confirmation") !== values.get("password")) {
            setError("As senhas precisam ser iguais.");
            return;
          }
          setBusy(true);
          try {
            await login(
              String(values.get("password")),
              String(values.get("code") || ""),
            );
          } catch (err) {
            setError(err instanceof Error ? err.message : "Falha ao entrar.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 className="font-bold text-lg">
          {setup ? "Ativar administrador" : "Acesso administrativo"}
        </h2>
        {!setup && <KeyLogin refresh={refresh} busy={busy} wait={setBusy} fail={setError}/>}
        {setup && (
          <>
            <p>
              Use o código de ativação do servidor e crie uma senha de pelo
              menos 12 caracteres.
            </p>
            <label>
              Código de ativação
              <input
                className="border rounded p-2 w-full mt-1"
                name="code"
                autoComplete="off"
                type="password"
                required
              />
            </label>
          </>
        )}
        <label>
          {setup ? "Nova senha" : "Senha"}
          <input
            className="border rounded p-2 w-full mt-1"
            name="password"
            type="password"
            required
            minLength={12}
            maxLength={256}
            autoComplete={setup ? "new-password" : "current-password"}
          />
        </label>
        {setup && (
          <label>
            Confirme a senha
            <input
              className="border rounded p-2 w-full mt-1"
              type="password"
              autoComplete="new-password"
              required
              name="confirmation"
            />
          </label>
        )}
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-between">
          <button type="button" onClick={close} disabled={busy}>
            Cancelar
          </button>
          <button
            disabled={busy}
            className="rounded bg-emerald-800 px-4 py-2 text-white font-semibold"
          >
            {setup ? "Ativar e entrar" : "Entrar"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
