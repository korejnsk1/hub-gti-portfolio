import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, KeyRound, Phone } from "lucide-react";
import { api } from "../../lib/api";
import { isValidCpf, maskCpf, stripCpf } from "../../lib/cpf";
import { Alert, Spinner } from "../../components/ui";
import AuthShell from "./AuthShell";
import { Field, invalidCls } from "./fields";
import { isValidPhone, maskPhone, phoneDigits } from "./masks";

// Pedido de redefinição de senha: a equipe confere os dados e entra em contato pelo telefone.

const BACK = (
  <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-slate-800 dark:text-gray-400 dark:hover:text-gray-200">
    <ArrowLeft size={14} /> Voltar ao login
  </Link>
);

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ cpf: "", name: "", phone: "" });
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const cpfValid = isValidCpf(form.cpf);
  const canSubmit = cpfValid && form.name.trim().length >= 3 && isValidPhone(form.phone);

  async function submit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    setErr("");
    setLoading(true);
    try {
      await api.post("/auth/forgot-password", { cpf: stripCpf(form.cpf), name: form.name.trim(), phone: phoneDigits(form.phone) });
      setSent(true);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Não foi possível enviar a solicitação");
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <AuthShell title="Solicitação enviada" subtitle="O suporte foi notificado." footer={BACK}>
        <div className="card space-y-4 p-6">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400"><CheckCircle2 size={22} /></span>
          <p className="text-sm text-slate-600 dark:text-gray-300">
            Sua solicitação foi registrada. Em breve a equipe de suporte entrará em contato pelo número{" "}
            <span className="font-semibold">{form.phone}</span> com as instruções para acessar sua conta.
          </p>
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-400">
            Aguarde o contato do suporte. Não compartilhe sua senha com ninguém.
          </p>
          <Link to="/" className="btn-primary w-full">Voltar ao login</Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Esqueci minha senha" subtitle="Informe seus dados. O suporte confere e redefine a sua senha." footer={BACK}>
      <form onSubmit={submit} className="card space-y-4 p-6">
        <Field id="fp-cpf" label="CPF" error={form.cpf.length >= 14 && !cpfValid ? "CPF inválido" : ""}>
          <input
            id="fp-cpf"
            inputMode="numeric"
            placeholder="000.000.000-00"
            className={`field-input ${invalidCls(form.cpf.length >= 14 && !cpfValid)}`}
            value={form.cpf}
            onChange={(e) => setForm({ ...form, cpf: maskCpf(e.target.value) })}
            autoFocus
          />
        </Field>
        <Field id="fp-name" label="Nome completo" hint="Exatamente como no cadastro.">
          <input id="fp-name" className="field-input" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field id="fp-phone" label="Telefone para contato" error={form.phone && !isValidPhone(form.phone) && phoneDigits(form.phone).length >= 11 ? "Telefone inválido" : ""}>
          <div className="relative">
            <Phone size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
            <input
              id="fp-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="(92) 99999-9999"
              className="field-input pl-9"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: maskPhone(e.target.value) })}
            />
          </div>
        </Field>
        <Alert message={err} />
        <button type="submit" disabled={!canSubmit || loading} className="btn-primary w-full py-2.5">
          {loading ? <Spinner className="h-4 w-4" /> : <KeyRound size={16} />}
          {loading ? "Enviando..." : "Solicitar redefinição"}
        </button>
      </form>
    </AuthShell>
  );
}
