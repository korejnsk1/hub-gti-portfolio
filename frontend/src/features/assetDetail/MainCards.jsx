import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, ClipboardList, Edit2, ExternalLink, History, Image as ImageIcon, MapPin, Monitor, Trash2, User } from "lucide-react";
import { Spinner } from "../../components/ui";
import SectionCard from "../../components/kit/SectionCard";
import { ResponsavelPicker, SetorPicker } from "../../components/LocationPickers";
import { OS_STATUS_LABEL, OS_STATUS_STYLE } from "../../lib/osConstants";
import DynamicField from "./AssetDynamicField";
import { STATUS_LABEL, STATUS_OPTIONS } from "./constants";
import { InfoRow, InputField, fmtAttrValue, fmtDate } from "./format";

// Cartões da coluna principal do ativo: foto, especificações (leitura e edição), localização, OS
// vinculadas e histórico de movimentações.

export function PhotoCard({ asset, busy, onUpload, onRemove, onOpen }) {
  // Foto que não carrega (arquivo ausente no servidor) cai no quadro vazio, sem o ícone de imagem quebrada
  const [failed, setFailed] = useState(null);
  const show = asset.photoUrl && failed !== asset.photoUrl;
  return (
    <SectionCard icon={ImageIcon} title="Foto">
      <div className="flex items-center gap-4">
        {show ? (
          <img src={asset.photoUrl} alt={asset.hostname} onError={() => setFailed(asset.photoUrl)} onClick={() => onOpen({ url: asset.photoUrl, alt: asset.hostname })} className="h-28 w-28 cursor-zoom-in rounded-xl border border-slate-200 object-cover dark:border-gray-700" />
        ) : (
          <div className="flex h-28 w-28 items-center justify-center rounded-xl border-2 border-dashed border-slate-200 text-slate-300 dark:border-gray-700 dark:text-gray-600"><ImageIcon size={28} /></div>
        )}
        <div className="flex flex-col items-start gap-1.5">
          <label className="flex cursor-pointer items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
            {busy ? <Spinner className="h-4 w-4" /> : <Edit2 size={13} />}
            {asset.photo ? "Trocar foto" : "Adicionar foto própria"}
            <input type="file" accept="image/*" aria-label="Enviar foto" className="sr-only" disabled={busy} onChange={(e) => { onUpload(e.target.files[0]); e.target.value = ""; }} />
          </label>
          {asset.photo && <button type="button" onClick={onRemove} disabled={busy} className="flex items-center gap-1.5 text-sm font-medium text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"><Trash2 size={13} /> Remover foto</button>}
        </div>
      </div>
      {!asset.photo && asset.photoUrl && <p className="text-xs text-slate-400 dark:text-gray-500">Usando a foto padrão da subcategoria. Envie uma foto própria para este item se quiser substituí-la.</p>}
    </SectionCard>
  );
}

export function SpecsCard({ asset, edit, err, onOpenImage }) {
  const fields = asset.subcategory?.fields ?? [];
  return (
    <SectionCard icon={Monitor} title="Especificações" label="Especificações">
      {edit.editing ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <InputField label="Tombo" value={edit.form.tombo} onChange={(v) => edit.setField("tombo", v)} />
            <InputField label="Hostname" value={edit.form.hostname} onChange={(v) => edit.setField("hostname", v)} />
          </div>
          <div>
            <label htmlFor="as-sub" className="field-label">Subcategoria</label>
            <select id="as-sub" value={edit.form.subcategoryId} onChange={(e) => edit.setField("subcategoryId", e.target.value)} className="field-input text-sm">
              <option value="">Sem subcategoria</option>
              {edit.allSubcategories.map((s) => <option key={s.id} value={s.id}>{s.name}{s.id === asset.subcategory?.id ? " (atual)" : ""}</option>)}
            </select>
          </div>
          {edit.subcategory?.fields?.length > 0 && (
            <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-gray-700">
              {edit.subcategory.fields.map((f) => <DynamicField key={f.key} field={f} value={edit.attrs[f.key]} onChange={(v) => edit.setAttr(f.key, v)} />)}
            </div>
          )}
          <div className="border-t border-slate-100 pt-3 dark:border-gray-700">
            <p className="mb-2 text-xs font-medium text-slate-500 dark:text-gray-400">Status e localização</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="as-status" className="field-label">Status</label>
                <select id="as-status" value={edit.form.status} onChange={(e) => edit.setField("status", e.target.value)} className="field-input text-sm">
                  {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                </select>
              </div>
              <SetorPicker value={edit.form.setor} onChange={(v) => edit.setField("setor", v)} />
              <ResponsavelPicker value={edit.form.responsavel} onChange={(v) => edit.setField("responsavel", v)} />
            </div>
          </div>
          <div>
            <label htmlFor="as-notes" className="field-label">Observações</label>
            <textarea id="as-notes" rows={2} value={edit.form.notes} onChange={(e) => edit.setField("notes", e.target.value)} className="field-input resize-none text-sm" />
          </div>
          {err && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{err}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={edit.cancel} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
            <button type="button" onClick={edit.save} disabled={edit.saving} className="btn-primary px-4 py-2 text-sm">{edit.saving ? <Spinner className="h-4 w-4 !text-white" /> : <Check size={14} />} Salvar</button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InfoRow label="Tombo" value={asset.tombo} />
            <InfoRow label="Hostname" value={asset.hostname} />
          </div>
          {fields.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {fields.map((f) => {
                if (f.type !== "image") return <InfoRow key={f.key} label={f.label} value={fmtAttrValue(f, asset.attributes?.[f.key])} />;
                const val = asset.attributes?.[f.key];
                if (!val) return null;
                return (
                  <div key={f.key} className="sm:col-span-2">
                    <div className="mb-1 text-xs text-slate-400 dark:text-gray-500">{f.label}</div>
                    <img src={val} alt={f.label} onClick={() => onOpenImage({ url: val, alt: f.label })} className="max-h-40 cursor-zoom-in rounded-lg border border-slate-200 object-contain dark:border-gray-700" />
                  </div>
                );
              })}
            </div>
          ) : <p className="text-sm italic text-slate-400 dark:text-gray-500">Nenhuma especificação cadastrada para esta subcategoria.</p>}
          {asset.notes && <InfoRow label="Observações" value={asset.notes} />}
        </div>
      )}
    </SectionCard>
  );
}

export function LocationCard({ asset, currentAlloc }) {
  return (
    <SectionCard icon={MapPin} title="Localização atual">
      {asset.setor || asset.responsavel ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex items-center gap-2"><MapPin size={13} className="shrink-0 text-slate-400" /><InfoRow label="Setor" value={asset.setor} /></div>
          <div className="flex items-center gap-2"><User size={13} className="shrink-0 text-slate-400" /><InfoRow label="Responsável" value={asset.responsavel} /></div>
        </div>
      ) : <p className="text-sm text-slate-400 dark:text-gray-500">Localização não definida.</p>}
      {currentAlloc?.notes && <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-gray-800 dark:text-gray-400">{currentAlloc.notes}</div>}
    </SectionCard>
  );
}

export function WorkOrdersCard({ asset }) {
  if (!asset.workOrders?.length) return null;
  return (
    <SectionCard icon={ClipboardList} title="Ordens de Serviço" count={asset.workOrders.length}>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-gray-700/60 dark:border-gray-700">
        {asset.workOrders.map((os) => (
          <li key={os.id}>
            <Link to={`/painel/os/${os.id}`} className="flex items-center gap-3 px-3 py-2.5 transition hover:bg-slate-50 dark:hover:bg-gray-800/60">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-400">{os.osNumber}</span>
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${OS_STATUS_STYLE[os.status] ?? ""}`}>{OS_STATUS_LABEL[os.status] ?? os.status}</span>
                  {os.tipo && <span className="rounded px-1.5 py-0.5 text-[11px] font-medium" style={{ backgroundColor: `${os.tipo.color}22`, color: os.tipo.color }}>{os.tipo.name}</span>}
                </div>
                <div className="mt-0.5 text-xs text-slate-400 dark:text-gray-500">{new Date(os.createdAt).toLocaleDateString("pt-BR")}</div>
              </div>
              <ExternalLink size={13} className="shrink-0 text-slate-300 dark:text-gray-600" />
            </Link>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function HistoryCard({ allocations }) {
  return (
    <SectionCard icon={History} title="Histórico de movimentações" count={allocations.length} label="Histórico de movimentações">
      {allocations.length === 0 ? <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma movimentação anterior registrada.</p> : (
        <ol className="space-y-1">
          {allocations.map((a) => (
            <li key={a.id} className="flex items-start gap-3 border-b border-slate-50 py-2.5 last:border-0 dark:border-gray-800">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300 dark:bg-gray-600" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {a.setor && <span className="flex items-center gap-1 text-xs text-slate-700 dark:text-gray-300"><MapPin size={10} className="text-slate-400" /> {a.setor}</span>}
                  {a.responsavel && <span className="flex items-center gap-1 text-xs text-slate-500 dark:text-gray-400"><User size={10} /> {a.responsavel}</span>}
                </div>
                {a.notes && <div className="mt-0.5 text-xs text-slate-400 dark:text-gray-500">{a.notes}</div>}
              </div>
              <div className="shrink-0 text-right">
                <div className="text-[11px] text-slate-400 dark:text-gray-500">{fmtDate(a.startedAt).slice(0, 10)}</div>
                {a.endedAt && <div className="text-[11px] text-slate-300 dark:text-gray-600">até {new Date(a.endedAt).toLocaleDateString("pt-BR")}</div>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </SectionCard>
  );
}
