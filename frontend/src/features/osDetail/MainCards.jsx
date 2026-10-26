import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ClipboardCheck, ExternalLink, Flag, ImageIcon, Link2, Monitor, Plus, Trash2, Unlink, Upload, X, ZoomIn } from "lucide-react";
import { Spinner, StatusBadge } from "../../components/ui";
import { ASSET_STATUS_LABEL, ASSET_STATUS_STYLE, STATUS_LABEL, STATUS_STYLE } from "./constants";
import { InfoRow, fmtFieldValue } from "./format";
import SectionCard, { LinkAction } from "../../components/kit/SectionCard";
import { useAuth } from "../../context/AuthContext";
import { useOsFlagTypes } from "../ticketFlags/flags";
import { FlagChip } from "../ticketFlags/OsFlagChips";

// Cartões da coluna principal da OS (depois das informações): flags, ativos, OS
// pré-requisito, imagens e chamados vinculados.

// Flags da OS, do catálogo criado pelo ADMIN (Configurações › Flags › OS): aparecem coloridas ao lado
// do título no painel e servem de filtro. Também aparecem no item do Parqueamento vinculado enquanto a
// OS está ativa. Tirar a flag = resolvê-la (fica no histórico da OS).
export function FlagsCard({ os, onAdd, onResolve }) {
  const { user } = useAuth();
  const types = useOsFlagTypes();
  const [saving, setSaving] = useState(null);
  if (["CONCLUIDA", "CANCELADA"].includes(os.status)) return null;

  async function add(type) {
    setSaving(type.id);
    await onAdd(type.id);
    setSaving(null);
  }
  const applied = new Set((os.flags ?? []).map((f) => f.typeId).filter(Boolean));
  const free = types.filter((t) => !applied.has(t.id));

  return (
    <SectionCard
      icon={Flag} title="Flags" label="Flags"
      action={user?.role === "ADMIN" && <Link to="/painel/flags?tipo=os" className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">Gerenciar</Link>}
    >
      {os.flags?.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {os.flags.map((f) => (
            <FlagChip key={f.id} flag={f} size="md">
              <button type="button" onClick={() => onResolve(f.id)} title="Tirar a flag" aria-label={`Tirar a flag ${f.label}`} className="-mr-1 rounded-full p-0.5 transition hover:bg-black/10 dark:hover:bg-white/10"><X size={12} /></button>
            </FlagChip>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400 dark:text-gray-500">Sem flags. Elas aparecem ao lado do título da OS no painel.</p>
      )}
      {free.length > 0 && (
        <div role="group" aria-label="Adicionar flag" className="flex flex-wrap gap-1.5">
          {free.map((t) => (
            <button
              key={t.id} type="button" onClick={() => add(t)} disabled={saving != null} title={t.description || undefined}
              className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-[11px] text-slate-600 transition hover:border-solid disabled:opacity-50 dark:border-gray-600 dark:text-gray-300"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: t.color }} /> {saving === t.id ? "..." : `+ ${t.label}`}
            </button>
          ))}
        </div>
      )}
      {types.length === 0 && <p className="text-[11px] text-slate-400 dark:text-gray-500">Nenhuma flag de OS cadastrada{user?.role === "ADMIN" ? "." : " — peça a um administrador."}</p>}
    </SectionCard>
  );
}

// Uma OS pode ter mais de um ativo (ex.: termo de entrega com vários equipamentos)
export function AssetsCards({ os }) {
  if (!os.assets?.length) return null;
  const many = os.assets.length > 1;
  return (
    <div className="space-y-3">
      {many && <h2 className="flex items-center gap-2 px-1 text-sm font-semibold text-slate-700 dark:text-gray-300"><Monitor size={14} className="text-slate-400" /> Ativos vinculados ({os.assets.length})</h2>}
      {os.assets.map((a) => (
        <section key={a.id} aria-label={`Ativo ${a.hostname}`} className="card space-y-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300">
              {!many && <Monitor size={14} className="text-slate-400" />}
              {many ? a.hostname : "Ativo vinculado"}
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${ASSET_STATUS_STYLE[a.status] ?? "bg-slate-100 text-slate-500"}`}>{ASSET_STATUS_LABEL[a.status] ?? a.status}</span>
            </h3>
            <Link to={`/painel/ativos/${a.id}`} className="flex items-center gap-1 text-xs text-brand-600 hover:underline dark:text-brand-400"><span className="font-mono">{a.tombo ?? a.hostname}</span><ExternalLink size={11} /></Link>
          </div>
          <div className="flex items-start gap-3">
            {a.photoUrl && <img src={a.photoUrl} alt="" className="h-16 w-16 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-gray-700" />}
            <div className="grid flex-1 grid-cols-2 gap-3">
              <InfoRow label="Hostname" value={a.hostname} />
              {a.subcategory && <InfoRow label="Subcategoria" value={[a.subcategory.category?.name, a.subcategory.name].filter(Boolean).join(" / ")} />}
              {a.subcategory?.fields?.filter((f) => f.type !== "image").map((f) => {
                const v = a.attributes?.[f.key];
                if (v === undefined || v === null || v === "") return null;
                return <InfoRow key={f.key} label={f.label} value={f.type === "checkbox" ? (v ? "Sim" : "Não") : Array.isArray(v) ? v.join(", ") : String(v)} />;
              })}
              {a.setor && <InfoRow label="Setor" value={a.setor} />}
              {a.responsavel && <InfoRow label="Responsável" value={a.responsavel} />}
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}

export function PreVisitaCard({ os }) {
  const pv = os.preVisita;
  if (!pv) return null;
  const fields = pv.tipo?.fields ?? [];
  return (
    <SectionCard
      icon={ClipboardCheck}
      title={<>OS pré-requisito <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[pv.status] ?? "bg-slate-100 text-slate-500"}`}>{STATUS_LABEL[pv.status] ?? pv.status}</span></>}
      label="OS pré-requisito"
      action={<Link to={`/painel/os/${pv.id}`} className="flex items-center gap-1 text-xs text-brand-600 hover:underline dark:text-brand-400"><span className="font-mono">{pv.osNumber}</span><ExternalLink size={11} /></Link>}
    >
      <div className="space-y-2">
        {pv.tipo && <InfoRow label="Tipo" value={pv.tipo.name} />}
        {pv.formData && Object.keys(pv.formData).length > 0 && fields.slice(0, 3).map((f) => <InfoRow key={f.key} label={f.label} value={fmtFieldValue(f, pv.formData[f.key])} />)}
        {pv.tecnicos?.length > 0 && (
          <div>
            <div className="mb-1 text-xs text-slate-400 dark:text-gray-500">Técnicos</div>
            <div className="flex flex-wrap gap-1.5">{pv.tecnicos.map((t) => <span key={t.id} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-gray-800 dark:text-gray-400">{t.name}</span>)}</div>
          </div>
        )}
      </div>
    </SectionCard>
  );
}

// Linha do tempo das duas etapas (pré-visita → OS atual); a OS só inicia depois da pré-requisito
export function PreVisitaStepper({ os }) {
  const pv = os.preVisita;
  if (!pv) return null;
  const done = pv.status === "CONCLUIDA";
  const stages = [
    { key: "pre", label: pv.tipo?.name || "Pré-visita", status: pv.status, osNumber: pv.osNumber, href: `/painel/os/${pv.id}` },
    { key: "current", label: os.tipo?.name || "OS atual", status: os.status, osNumber: os.osNumber, href: null },
  ];
  const active = done ? 1 : 0;
  const tone = { ABERTA: "text-amber-600 dark:text-amber-400", EM_ANDAMENTO: "text-blue-600 dark:text-blue-400", CONCLUIDA: "text-emerald-600 dark:text-emerald-400", CANCELADA: "text-slate-400 dark:text-gray-500" };
  return (
    <section aria-label="Etapas da OS" className="card p-4">
      <div className="flex items-center">
        {stages.map((s, i) => {
          const isDone = s.status === "CONCLUIDA";
          const isActive = i === active;
          const dot = isDone ? "bg-emerald-500" : isActive ? "bg-brand-500 ring-4 ring-brand-200 dark:ring-brand-900/60" : "bg-slate-200 dark:bg-gray-700";
          return (
            <div key={s.key} className="flex flex-1 items-center">
              <div className={`flex flex-col items-center gap-1 ${i > active ? "opacity-40" : ""}`}>
                <span className={`h-3 w-3 shrink-0 rounded-full transition-all ${dot}`} />
                <div className="text-center">
                  <div className={`text-xs font-semibold ${isActive ? "text-slate-800 dark:text-gray-100" : "text-slate-500 dark:text-gray-400"}`}>{s.href ? <Link to={s.href} className="hover:underline">{s.label}</Link> : s.label}</div>
                  <div className={`mt-0.5 text-[11px] font-medium ${tone[s.status] ?? ""}`}>{STATUS_LABEL[s.status] ?? s.status}</div>
                  {s.href && <div className="font-mono text-[10px] text-slate-400 dark:text-gray-600">{s.osNumber}</div>}
                </div>
              </div>
              {i < stages.length - 1 && <span className={`mx-3 h-0.5 flex-1 rounded transition-colors ${done ? "bg-emerald-400" : "bg-slate-200 dark:bg-gray-700"}`} />}
            </div>
          );
        })}
      </div>
      {!done && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
          <AlertTriangle size={13} className="shrink-0" />
          <span>Esta OS só pode ser iniciada após a conclusão de <Link to={`/painel/os/${pv.id}`} className="font-semibold underline underline-offset-2">{pv.osNumber}</Link></span>
        </div>
      )}
    </section>
  );
}

export function ImagesCard({ os, isAdmin, uploading, onUpload, onOpen, onAskDelete }) {
  return (
    <SectionCard
      icon={ImageIcon}
      title="Imagens"
      count={os.images?.length}
      action={
        <label className={`flex cursor-pointer items-center gap-1 text-xs transition ${uploading ? "pointer-events-none text-slate-300 dark:text-gray-600" : "text-brand-600 hover:underline dark:text-brand-400"}`}>
          <input type="file" accept="image/*" multiple className="sr-only" aria-label="Adicionar imagens" onChange={(e) => { onUpload(Array.from(e.target.files)); e.target.value = ""; }} disabled={uploading} />
          {uploading ? <Spinner className="h-3.5 w-3.5" /> : <Upload size={12} />} {uploading ? "Enviando..." : "Adicionar"}
        </label>
      }
    >
      {!os.images?.length ? <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma imagem anexada.</p> : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {os.images.map((img) => (
            <div key={img.id} className="group relative aspect-video overflow-hidden rounded-lg bg-slate-100 dark:bg-gray-800">
              <img src={img.url} alt={img.originalName} onClick={() => onOpen(img)} className="h-full w-full cursor-pointer object-cover transition group-hover:brightness-90" />
              <div className="absolute inset-0 flex items-center justify-center gap-2 opacity-0 transition group-hover:opacity-100">
                <button type="button" onClick={() => onOpen(img)} aria-label="Ampliar imagem" className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-black/80"><ZoomIn size={13} /></button>
                {isAdmin && <button type="button" onClick={() => onAskDelete(img)} aria-label="Excluir imagem" className="flex h-7 w-7 items-center justify-center rounded-full bg-red-600/80 text-white transition hover:bg-red-600"><Trash2 size={13} /></button>}
              </div>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/50 to-transparent px-1.5 py-1"><p className="truncate text-[10px] text-white/80">{img.originalName}</p></div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

export function LinkedTicketsCard({ os, canEdit, onLink, onUnlink }) {
  return (
    <SectionCard
      icon={Link2}
      title="Chamados vinculados"
      count={os.tickets.length}
      action={canEdit && <LinkAction onClick={onLink}><Plus size={12} /> Vincular</LinkAction>}
    >
      {os.tickets.length === 0 ? <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum chamado vinculado.</p> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-gray-700/60 dark:border-gray-700">
          {os.tickets.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="font-mono text-xs text-slate-400">{t.ticketNumber}</span><StatusBadge status={t.status} /></div>
                <div className="truncate text-sm text-slate-700 dark:text-gray-300">{t.requesterName}</div>
                <div className="text-xs text-slate-400">{t.department}</div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Link to={`/painel/chamado/${t.id}`} className="text-xs text-brand-600 hover:underline dark:text-brand-400">Ver</Link>
                {canEdit && <button type="button" onClick={() => onUnlink(t.id)} title="Desvincular" aria-label={`Desvincular ${t.ticketNumber}`} className="ml-1 text-slate-400 transition hover:text-red-500"><Unlink size={13} /></button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
