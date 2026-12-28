import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

// Convite ao manual no primeiro acesso de quem não é da equipe (uma vez por aparelho). Fica nos
// chamados do usuário, que é onde ele cai ao entrar — na página inicial o redirecionamento
// acontece antes de o aviso poder aparecer.

const STAFF_ROLES = ["TECHNICIAN", "ADMIN", "CHEFE_SETOR"];
const keyFor = (id) => `manual_seen_${id}`;

function seen(id) { try { return !!localStorage.getItem(keyFor(id)); } catch { return true; } }

// O convite ainda vai aparecer para este usuário (outros avisos esperam a vez dele)
export function manualPending(user) {
  return !!user && !STAFF_ROLES.includes(user.role) && !seen(user.id);
}

export default function ManualWelcome() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!user || STAFF_ROLES.includes(user.role) || seen(user.id)) return undefined;
    const t = setTimeout(() => setOpen(true), 600);
    return () => clearTimeout(t);
  }, [user?.id]);

  function dismiss() {
    try { if (user?.id) localStorage.setItem(keyFor(user.id), "1"); } catch { /* sem armazenamento */ }
    setOpen(false);
  }

  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Manual do usuário" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-600 dark:bg-brand-900/40 dark:text-brand-400"><BookOpen size={20} /></span>
          <button type="button" onClick={dismiss} aria-label="Fechar" className="mt-0.5 text-slate-400 transition hover:text-slate-600 dark:hover:text-gray-200"><X size={16} /></button>
        </div>
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-gray-100">Olá, {user?.name?.split(" ")[0]}!</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-gray-400">
            Preparamos um <strong className="text-slate-700 dark:text-gray-200">Manual do Usuário</strong> com o passo a passo para abrir chamados e acompanhar o atendimento da GTI.
          </p>
        </div>
        <div className="flex flex-col gap-2 pt-1">
          <Link to="/manual" onClick={dismiss} className="btn-primary w-full"><BookOpen size={16} /> Ver o manual</Link>
          <button type="button" onClick={dismiss} className="py-1.5 text-sm text-slate-500 transition hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200">Agora não</button>
        </div>
      </div>
    </div>
  );
}
