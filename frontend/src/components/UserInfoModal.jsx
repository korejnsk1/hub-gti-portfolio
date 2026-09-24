import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Spinner } from "./ui";
import { User, X, Building2, Mail, Phone, CreditCard, UserCheck, CalendarDays } from "lucide-react";

export const ROLE_LABEL = { ADMIN: "Admin", TECHNICIAN: "Técnico", CHEFE_SETOR: "Chefe de Setor", USER: "Usuário" };

// Cartão com os dados de cadastro de um usuário, aberto a partir de qualquer nome clicável
// (tela de chamado, auditoria...). Busca os dados sozinho a partir do id.
export default function UserInfoModal({ userId, onClose }) {
  const [state, setState] = useState({ loading: true, data: null, error: "" });

  useEffect(() => {
    let alive = true;
    setState({ loading: true, data: null, error: "" });
    api.get(`/users/${userId}`)
      .then(({ data }) => { if (alive) setState({ loading: false, data, error: "" }); })
      .catch((e) => {
        if (!alive) return;
        const error = e.response?.status === 404
          ? "Usuário não encontrado — a conta pode ter sido excluída."
          : e.response?.data?.error || "Erro ao carregar dados do usuário";
        setState({ loading: false, data: null, error });
      });
    return () => { alive = false; };
  }, [userId]);

  const { loading, data, error } = state;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        {loading ? (
          <div className="flex justify-center py-6"><Spinner className="h-6 w-6" /></div>
        ) : error ? (
          <>
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            <div className="flex justify-end">
              <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Fechar</button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400">
                  <User size={20} />
                </span>
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-gray-100 truncate">{data.name}</div>
                  <div className="text-xs text-slate-500 dark:text-gray-400">
                    {ROLE_LABEL[data.role] || data.role}
                    {!data.active && <span className="text-red-500 dark:text-red-400"> · Inativo</span>}
                  </div>
                </div>
              </div>
              <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-300 transition shrink-0">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-2 text-sm">
              {data.department && (
                <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                  <Building2 size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                  {data.department.name}
                  {data.unit && <span className="text-slate-400 dark:text-gray-500"> · {data.unit.name}</span>}
                </div>
              )}
              {data.email && (
                <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                  <Mail size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                  {data.email}
                </div>
              )}
              {data.telefone && (
                <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                  <Phone size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                  {data.telefone}
                </div>
              )}
              {data.cpf && (
                <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                  <CreditCard size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                  CPF {data.cpf}
                </div>
              )}
              {data.matricula && (
                <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                  <UserCheck size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                  Matrícula {data.matricula}
                </div>
              )}
              {data.createdAt && (
                <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                  <CalendarDays size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                  Cadastrado em {new Date(data.createdAt).toLocaleDateString("pt-BR")}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
