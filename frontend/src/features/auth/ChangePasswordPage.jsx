import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Check, ShieldCheck } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { Alert, Spinner } from "../../components/ui";
import AuthShell from "./AuthShell";
import { PasswordField } from "./fields";
import { passwordStrength } from "./masks";

// Troca de senha: voluntária (pede a senha atual) ou obrigatória no primeiro acesso depois de
// uma redefinição feita pela GTI (não pede a atual).

const BAR_TONE = ["", "bg-red-500", "bg-amber-500", "bg-lime-500", "bg-emerald-500"];

function Strength({ value }) {
  const { score, label } = passwordStrength(value);
  if (!value) return null;
  return (
    <div className="space-y-1" aria-live="polite">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => <span key={i} className={`h-1 flex-1 rounded-full ${i <= score ? BAR_TONE[score] : "bg-slate-200 dark:bg-gray-700"}`} />)}
      </div>
      <p className="text-xs text-slate-500 dark:text-gray-400">Força da senha: <span className="font-medium">{label}</span></p>
    </div>
  );
}

function Rule({ ok, children }) {
  return (
    <li className={`flex items-center gap-1.5 text-xs ${ok ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-gray-500"}`}>
      <Check size={12} className={ok ? "" : "opacity-30"} /> {children}
    </li>
  );
}

export default function ChangePasswordPage() {
  const { user, refreshUser } = useAuth();
  const nav = useNavigate();
  const forced = !!user?.mustChangePassword;
  const isStaff = ["TECHNICIAN", "ADMIN"].includes(user?.role);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const longEnough = next.length >= 6;
  const matches = next.length > 0 && next === confirm;
  const canSubmit = (forced || current.length >= 6) && longEnough && matches;

  async function submit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    setErr("");
    setLoading(true);
    try {
      await api.post("/auth/change-password", { currentPassword: forced ? undefined : current, newPassword: next });
      await refreshUser();
      // Troca obrigatória: "/" leva à página principal de cada um (painel do módulo, da GTI ou os chamados)
      nav(forced ? "/" : (isStaff ? "/perfil" : "/"));
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao alterar senha");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={forced ? "Defina sua nova senha" : "Alterar senha"}
      subtitle={forced ? "Por segurança, crie uma nova senha antes de continuar." : "Informe a senha atual e escolha uma nova."}
      footer={!forced && (
        <Link to={isStaff ? "/perfil" : "/"} className="inline-flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-slate-800 dark:text-gray-400 dark:hover:text-gray-200">
          <ArrowLeft size={14} /> Cancelar
        </Link>
      )}
    >
      <form onSubmit={submit} className="card space-y-4 p-6">
        {!forced && <PasswordField id="cp-current" label="Senha atual" value={current} onChange={setCurrent} placeholder="Sua senha atual" autoFocus />}
        <PasswordField id="cp-new" label="Nova senha" value={next} onChange={setNext} placeholder="Mínimo 6 caracteres" autoComplete="new-password" autoFocus={forced} />
        <Strength value={next} />
        <PasswordField
          id="cp-confirm"
          label="Confirmar nova senha"
          value={confirm}
          onChange={setConfirm}
          placeholder="Repita a nova senha"
          autoComplete="new-password"
          error={confirm && !matches ? "As senhas não coincidem" : ""}
        />
        <ul className="space-y-1">
          <Rule ok={longEnough}>Pelo menos 6 caracteres</Rule>
          <Rule ok={matches}>As duas senhas são iguais</Rule>
        </ul>
        <Alert message={err} />
        <button type="submit" disabled={!canSubmit || loading} className="btn-primary w-full py-2.5">
          {loading ? <Spinner className="h-4 w-4" /> : <ShieldCheck size={16} />}
          {loading ? "Salvando..." : "Salvar nova senha"}
        </button>
      </form>
    </AuthShell>
  );
}
