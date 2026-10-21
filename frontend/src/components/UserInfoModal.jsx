import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { copyText } from "../lib/clipboard";
import { Spinner } from "./ui";
import { User, X, Building2, Mail, Phone, CreditCard, UserCheck, CalendarDays, Check, Copy, MapPin } from "lucide-react";
import backdropClose from "../lib/backdropClose";

export const ROLE_LABEL = { ADMIN: "Admin", TECHNICIAN: "Técnico", CHEFE_SETOR: "Chefe de Setor", USER: "Usuário" };

// Botão que copia só o valor (sem rótulos como "CPF" ou "Matrícula"). O ícone vira um "ok" por
// um instante para confirmar que copiou.
export function CopyButton({ value, copyLabel }) {
  const [state, setState] = useState("idle"); // idle | ok | fail
  async function copy() {
    setState((await copyText(String(value))) ? "ok" : "fail");
    setTimeout(() => setState("idle"), 1500);
  }
  return (
    <button
      type="button"
      onClick={copy}
      title={state === "fail" ? "Não foi possível copiar" : `Copiar ${copyLabel}`}
      aria-label={`Copiar ${copyLabel}`}
      className="shrink-0 rounded-md p-1.5 text-slate-300 transition hover:bg-slate-100 hover:text-brand-600 focus-visible:text-brand-600 dark:text-gray-600 dark:hover:bg-gray-700 dark:hover:text-brand-400"
    >
      {state === "ok" ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} className={state === "fail" ? "text-red-500" : ""} />}
    </button>
  );
}

function CopyRow({ icon: Icon, label, value, copyLabel }) {
  return (
    <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
      <Icon size={14} className="shrink-0 text-slate-400 dark:text-gray-500" />
      <span className="min-w-0 flex-1 break-words">
        {label && <span className="text-slate-400 dark:text-gray-500">{label} </span>}
        {value}
      </span>
      <CopyButton value={value} copyLabel={copyLabel} />
    </div>
  );
}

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
      {...backdropClose(onClose)}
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
                  <div className="flex items-center gap-1">
                    <span className="truncate font-semibold text-slate-900 dark:text-gray-100">{data.name}</span>
                    <CopyButton value={data.name} copyLabel="nome" />
                  </div>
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
            <div className="space-y-0.5 text-sm">
              {data.department && <CopyRow icon={Building2} value={data.department.name} copyLabel="setor" />}
              {data.unit && <CopyRow icon={MapPin} value={data.unit.name} copyLabel="unidade" />}
              {data.email && <CopyRow icon={Mail} value={data.email} copyLabel="e-mail" />}
              {data.telefone && <CopyRow icon={Phone} value={data.telefone} copyLabel="telefone" />}
              {data.cpf && <CopyRow icon={CreditCard} label="CPF" value={data.cpf} copyLabel="CPF" />}
              {data.matricula && <CopyRow icon={UserCheck} label="Matrícula" value={data.matricula} copyLabel="matrícula" />}
              {data.createdAt && <CopyRow icon={CalendarDays} label="Cadastrado em" value={new Date(data.createdAt).toLocaleDateString("pt-BR")} copyLabel="data de cadastro" />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
