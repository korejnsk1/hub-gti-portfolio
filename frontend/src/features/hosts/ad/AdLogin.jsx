import { useState } from "react";
import { Eye, EyeOff, KeyRound, Lock, LogIn, ShieldCheck } from "lucide-react";
import { Spinner } from "../../../components/ui";
import { maskCpf, stripCpf } from "../../../lib/cpf";
import { adLogin, useAdSession } from "./adSession";

// Login no AD: o login vem do CPF de quem está no HUB (pode trocar, ex.: conta administrativa
// separada); a senha é sempre digitada e sai do estado assim que o formulário é enviado.
export default function AdLogin({ myCpf, findAccount, cfg }) {
  const session = useAdSession();
  const mine = stripCpf(myCpf);
  const [login, setLogin] = useState(mine ? maskCpf(mine) : "");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const connecting = session.status === "connecting";
  const isCpf = /^[\d.\-]*$/.test(login);

  async function submit(e) {
    e.preventDefault();
    const pw = password;
    setPassword("");
    setShow(false);
    await adLogin(login, pw, findAccount);
  }

  return (
    <div className="mx-auto max-w-md py-6 md:py-10">
      <form onSubmit={submit} autoComplete="off" className="card space-y-5 p-6" aria-labelledby="ad-login-title">
        <header className="space-y-3 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-300">
            <ShieldCheck size={24} />
          </span>
          <div>
            <h2 id="ad-login-title" className="text-lg font-semibold text-slate-900 dark:text-gray-100">Entrar no Active Directory</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">
              <span className="font-mono">{cfg.server}</span> · conexão criptografada
            </p>
          </div>
        </header>

        {session.notice && (
          <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:ring-amber-800">{session.notice}</p>
        )}

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="field-label !mb-0" htmlFor="ad-login">Login {isCpf ? "(CPF)" : ""}</label>
            {mine && stripCpf(login) !== mine && (
              <button type="button" onClick={() => setLogin(maskCpf(mine))} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">Usar meu CPF</button>
            )}
          </div>
          <div className="flex">
            <span className="inline-flex items-center rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">{cfg.netbios}\</span>
            <input
              id="ad-login"
              className="field-input !rounded-l-none font-mono"
              value={login}
              onChange={(e) => setLogin(isCpf && /^[\d.\-]*$/.test(e.target.value) ? maskCpf(e.target.value) : e.target.value)}
              autoComplete="off"
              spellCheck={false}
              required
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="field-label" htmlFor="ad-password">Senha do AD</label>
          <div className="relative">
            <KeyRound size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="ad-password"
              type={show ? "text" : "password"}
              className="field-input pl-9 pr-10"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
              data-lpignore="true"
              data-1p-ignore="true"
              required
              autoFocus={!!mine}
            />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Esconder senha" : "Mostrar senha"}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-gray-200">
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>

        {session.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{session.error}</p>}

        <button type="submit" disabled={connecting || !login.trim() || !password} className="btn-primary w-full justify-center py-2.5 text-sm disabled:opacity-50">
          {connecting ? <Spinner className="h-4 w-4 !text-white" /> : <LogIn size={15} />} {connecting ? "Conectando…" : "Conectar"}
        </button>

        <p className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-gray-400">
          <Lock size={12} className="mt-0.5 shrink-0" />
          A senha serve só para esta conexão: não fica salva no HUB nem no navegador. A sessão cai ao recarregar a página ou depois de {cfg.idleMin} minutos sem uso.
        </p>
      </form>
      <p className="mt-3 text-center text-[11px] text-slate-400 dark:text-gray-500">Demonstração: qualquer conta e qualquer senha entram; digite <span className="font-mono">errada</span> para ver o erro de credencial.</p>
    </div>
  );
}
