import { useState } from "react";
import { Link } from "react-router-dom";
import { Briefcase, Building2, ChevronRight, Hash, KeyRound, Mail, Pencil, Phone, Shield } from "lucide-react";
import { CopyButton } from "../../components/UserInfoModal";
import { useAuth } from "../../context/AuthContext";
import { maskCpf } from "../../lib/cpf";
import { maskPhone } from "../auth/masks";
import ProfileEditForm from "./ProfileEditForm";
import ProfilePhoto from "./ProfilePhoto";

// Quem é o usuário logado: foto, função e dados de cadastro. Qualquer usuário troca a própria foto e
// edita nome, e-mail, telefone e matrícula; setor, vínculo e núcleo ficam com a GTI.

const ROLE_LABEL = { ADMIN: "Administrador", TECHNICIAN: "Técnico", CHEFE_SETOR: "Chefe de Setor", USER: "Usuário" };
const VINCULO = { GOVERNO: "Servidor do Governo", TERCEIRIZADO: "Terceirizado", ESTAGIARIO: "Estagiário" };

function Row({ icon: Icon, label, value, mono, copy }) {
  if (!value) return null;
  return (
    <div className="flex items-center gap-3 py-2.5">
      <Icon size={15} className="shrink-0 text-slate-400 dark:text-gray-500" />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-400 dark:text-gray-500">{label}</p>
        <p className={`truncate text-sm text-slate-800 dark:text-gray-100 ${mono ? "font-mono" : ""}`} title={String(value)}>{value}</p>
      </div>
      {copy && <CopyButton value={value} copyLabel={label} />}
    </div>
  );
}

export default function IdentityCard() {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  return (
    <aside aria-label="Seus dados" className="card p-5 lg:sticky lg:top-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <ProfilePhoto />
        <div className="min-w-0">
          <p className="break-words text-base font-semibold text-slate-900 dark:text-gray-100">{user?.name}</p>
          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-gray-700/50 dark:text-gray-300">
            <Shield size={10} /> {user?.role === "SECTOR_STAFF" ? (user.sectorInfo?.name ?? user.sector) : (ROLE_LABEL[user?.role] ?? user?.role)}
          </span>
        </div>
      </div>

      {editing ? (
        <ProfileEditForm onDone={() => setEditing(false)} />
      ) : (
        <>
          <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100 dark:divide-gray-700/60 dark:border-gray-700/60">
            <Row icon={Hash} label="CPF" value={user?.cpf ? maskCpf(user.cpf) : ""} mono copy />
            <Row icon={Mail} label="E-mail" value={user?.email} copy />
            <Row icon={Phone} label="Telefone" value={user?.telefone ? maskPhone(user.telefone) : ""} copy />
            <Row icon={Hash} label="Matrícula" value={user?.matricula} copy />
            <Row icon={Building2} label="Setor" value={user?.department?.name} />
            <Row icon={Briefcase} label="Vínculo" value={VINCULO[user?.prefixo]} />
            <Row icon={Shield} label="Núcleo" value={user?.unit?.name} />
          </div>
          <button type="button" onClick={() => setEditing(true)} className="btn-secondary mt-4 w-full px-4 py-2 text-sm"><Pencil size={14} /> Editar meus dados</button>
        </>
      )}

      <Link to="/trocar-senha" className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4 text-sm font-medium text-brand-600 transition hover:text-brand-700 dark:border-gray-700/60 dark:text-brand-400 dark:hover:text-brand-300">
        <KeyRound size={14} /> Alterar senha <ChevronRight size={14} className="ml-auto" />
      </Link>
    </aside>
  );
}
