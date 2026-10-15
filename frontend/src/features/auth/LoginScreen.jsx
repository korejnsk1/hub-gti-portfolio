import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, KeyRound, Link2, LogIn, UserPlus } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Alert, Spinner } from "../../components/ui";
import { isValidCpf, maskCpf } from "../../lib/cpf";
import AuthShell from "./AuthShell";
import { Field, PasswordField } from "./fields";

// Tela de entrada (CPF e senha). Quem é da equipe vai para o painel (ou para o endereço pedido em
// ?next=); os demais, para os próprios chamados.

const STAFF_ROLES = ["TECHNICIAN", "ADMIN", "CHEFE_SETOR"];

export default function LoginScreen({ notice }) {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { login } = useAuth();
  const [cpf, setCpf] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const next = params.get("next");

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (!isValidCpf(cpf)) return setErr("CPF inválido. Verifique e tente novamente.");
    setLoading(true);
    try {
      const u = await login(cpf, password);
      nav(STAFF_ROLES.includes(u.role) ? (next?.startsWith("/painel") ? next : "/painel") : "/meus-chamados", { replace: true });
    } catch (ex) {
      setErr(ex.response?.data?.error || "Credenciais incorretas.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Entrar"
      subtitle="Use seu CPF e sua senha para acessar o HUB GTI."
      footer={
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
            <Link to="/cadastro" className="inline-flex items-center gap-1.5 font-medium text-brand-600 transition hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300">
              <UserPlus size={14} /> Primeiro acesso? Criar conta
            </Link>
            <Link to="/esqueci-senha" className="inline-flex items-center gap-1.5 text-slate-500 transition hover:text-brand-600 dark:text-gray-400 dark:hover:text-brand-400">
              <KeyRound size={14} /> Esqueci minha senha
            </Link>
          </div>
          <p className="flex items-start gap-2 rounded-xl bg-white/60 px-3 py-2.5 text-xs text-slate-500 dark:bg-gray-900/60 dark:text-gray-400">
            <Link2 size={13} className="mt-0.5 shrink-0 text-slate-400" />
            Para acompanhar um chamado já aberto, use o link recebido na tela de confirmação.
          </p>
        </div>
      }
    >
      {notice && (
        <div role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" /> <span>{notice}</span>
        </div>
      )}

      <form onSubmit={submit} className="card space-y-4 p-6">
        <Field id="login-cpf" label="CPF">
          <input
            id="login-cpf"
            inputMode="numeric"
            autoComplete="username"
            placeholder="000.000.000-00"
            className="field-input"
            value={cpf}
            onChange={(e) => setCpf(maskCpf(e.target.value))}
            autoFocus
          />
        </Field>
        <PasswordField id="login-password" label="Senha" value={password} onChange={setPassword} placeholder="Sua senha" />
        <Alert message={err} />
        <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
          {loading ? <Spinner className="h-4 w-4" /> : <LogIn size={16} />}
          {loading ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </AuthShell>
  );
}
