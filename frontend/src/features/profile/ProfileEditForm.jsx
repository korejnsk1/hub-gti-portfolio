import { useState } from "react";
import { Check } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Alert, Spinner } from "../../components/ui";
import { Field, invalidCls } from "../auth/fields";
import { isValidEmail, isValidPhone, maskPhone, phoneDigits } from "../auth/masks";

// Edição dos próprios dados de contato (qualquer usuário). Setor, vínculo e núcleo só a GTI altera.
// O servidor registra cada alteração na auditoria.

export default function ProfileEditForm({ onDone }) {
  const { user, refreshUser } = useAuth();
  const addToast = useToast();
  const [f, setF] = useState({
    name: user?.name ?? "",
    email: user?.email ?? "",
    telefone: maskPhone(user?.telefone ?? ""),
    matricula: user?.matricula ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: k === "telefone" ? maskPhone(e.target.value) : e.target.value }));

  const nameOk = f.name.trim().length >= 3;
  // Contas antigas podem não ter e-mail/telefone: vazio não impede salvar o resto, mas o que for
  // informado precisa ser válido (o servidor não aceita apagar esses dois dados)
  const emailOk = !f.email.trim() || isValidEmail(f.email);
  const phoneOk = !f.telefone || isValidPhone(f.telefone);
  const canSave = nameOk && emailOk && phoneOk && !saving;

  async function submit(e) {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setErr("");
    try {
      const { data } = await api.patch("/users/me", {
        name: f.name.trim(),
        ...(f.email.trim() && { email: f.email.trim() }),
        ...(f.telefone && { telefone: phoneDigits(f.telefone) }),
        matricula: f.matricula.trim() || null,
      });
      await refreshUser();
      addToast({ type: "success", message: data.changed?.length ? "Perfil atualizado" : "Nenhuma alteração a salvar" });
      onDone();
    } catch (ex) {
      setErr(ex.response?.data?.error || "Não foi possível salvar o perfil");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-gray-700/60">
      <Field id="pf-name" label="Nome completo" error={f.name && !nameOk ? "Mínimo de 3 caracteres" : ""}>
        <input id="pf-name" className={`field-input text-sm ${invalidCls(f.name && !nameOk)}`} autoComplete="name" value={f.name} onChange={set("name")} autoFocus />
      </Field>
      <Field id="pf-email" label="E-mail" error={!emailOk ? "E-mail inválido" : ""}>
        <input id="pf-email" type="email" className={`field-input text-sm ${invalidCls(!emailOk)}`} autoComplete="email" value={f.email} onChange={set("email")} />
      </Field>
      <Field id="pf-tel" label="Telefone" error={!phoneOk && phoneDigits(f.telefone).length >= 11 ? "Telefone inválido" : ""} hint="Usado pela GTI para falar com você.">
        <input id="pf-tel" type="tel" inputMode="numeric" className={`field-input text-sm ${invalidCls(!phoneOk && phoneDigits(f.telefone).length >= 11)}`} autoComplete="tel" placeholder="(92) 99999-9999" value={f.telefone} onChange={set("telefone")} />
      </Field>
      <Field id="pf-mat" label="Matrícula" optional>
        <input id="pf-mat" className="field-input text-sm" value={f.matricula} onChange={set("matricula")} />
      </Field>
      <Alert message={err} />
      <p className="text-[11px] leading-snug text-slate-400 dark:text-gray-500">Setor, vínculo e núcleo só a GTI altera. Todas as mudanças ficam registradas.</p>
      <div className="flex gap-2">
        <button type="submit" disabled={!canSave} className="btn-primary flex-1 px-4 py-2 text-sm">
          {saving ? <Spinner className="h-4 w-4 !text-white" /> : <Check size={14} />} Salvar
        </button>
        <button type="button" onClick={onDone} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
      </div>
    </form>
  );
}
