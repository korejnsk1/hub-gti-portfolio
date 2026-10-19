import { Check, Wrench } from "lucide-react";
import { Linkify, Spinner } from "../../components/ui";
import DynamicField from "../workorders/DynamicField";
import { InfoRow, fmtFieldValue } from "./format";
import SectionCard from "../../components/kit/SectionCard";

// Dados da OS: os campos do tipo (cada tipo configura os seus), o núcleo responsável e, depois do
// atendimento, problema, solução e relatório. No modo edição os campos viram formulário.

function Result({ title, tone, text }) {
  const cls = tone === "bad"
    ? "border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/10"
    : "border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-900/10";
  return (
    <div>
      <div className="mb-0.5 text-xs text-slate-400 dark:text-gray-500">{title}</div>
      <div className={`whitespace-pre-wrap rounded-lg border p-3 text-sm text-slate-800 dark:text-gray-100 ${cls}`}><Linkify text={text} /></div>
    </div>
  );
}

function TipoTag({ tipo }) {
  if (!tipo) return <div className="text-sm text-slate-400">—</div>;
  return (
    <div className="mt-0.5 flex items-center gap-2">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: tipo.color }} />
      <span className="text-sm text-slate-800 dark:text-gray-100">{tipo.name}</span>
    </div>
  );
}

export default function InfoCard({ os, units, edit, err, onOpenImage }) {
  const fields = os.tipo?.fields ?? [];
  const data = os.formData ?? {};

  return (
    <SectionCard icon={Wrench} title="Informações da OS" label="Informações da OS">
      {edit.editing ? (
        <div className="space-y-3">
          <div>
            <label className="field-label">Tipo</label>
            <div className="field-input flex cursor-not-allowed items-center gap-2 text-sm opacity-70" title="O tipo não pode ser alterado após a criação">
              {os.tipo && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: os.tipo.color }} />}
              {os.tipo?.name || "—"}
            </div>
          </div>
          <div>
            <label htmlFor="os-edit-unit" className="field-label">Núcleo responsável</label>
            <select id="os-edit-unit" value={edit.unitId} onChange={(e) => edit.setUnitId(e.target.value)} className="field-input text-sm">
              <option value="">A definir</option>
              {units.map((u) => <option key={u.id} value={String(u.id)}>{u.name}</option>)}
            </select>
          </div>
          {fields.map((f) => <DynamicField key={f.key} field={f} value={edit.formData[f.key]} onChange={(v) => edit.setField(f.key, v)} />)}
          {fields.length === 0 && <p className="text-xs italic text-slate-400 dark:text-gray-500">Este tipo não possui campos configurados.</p>}
          <div>
            <label htmlFor="os-edit-problema" className="field-label">Problema identificado</label>
            <textarea id="os-edit-problema" rows={3} value={edit.problema} onChange={(e) => edit.setProblema(e.target.value)} placeholder="Descreva o problema encontrado..." className="field-input resize-none text-sm" />
          </div>
          <div>
            <label htmlFor="os-edit-solucao" className="field-label">Solução aplicada</label>
            <textarea id="os-edit-solucao" rows={3} value={edit.solucao} onChange={(e) => edit.setSolucao(e.target.value)} placeholder="Descreva o que foi feito..." className="field-input resize-none text-sm" />
          </div>
          {err && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{err}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={edit.cancel} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
            <button type="button" onClick={edit.save} disabled={edit.saving} className="btn-primary px-4 py-2 text-sm">
              {edit.saving ? <Spinner className="h-4 w-4 !text-white" /> : <Check size={14} />} Salvar
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><div className="mb-0.5 text-xs text-slate-400 dark:text-gray-500">Tipo</div><TipoTag tipo={os.tipo} /></div>
            <InfoRow label="Núcleo responsável" value={os.unit?.name} />
          </div>

          {fields.length > 0 ? fields.map((f) => {
            if (f.type !== "image") return <InfoRow key={f.key} label={f.label} value={fmtFieldValue(f, data[f.key])} />;
            const raw = data[f.key];
            const imgs = Array.isArray(raw) ? raw : raw ? [raw] : [];
            return (
              <div key={f.key}>
                <div className="mb-0.5 text-xs text-slate-400 dark:text-gray-500">{f.label}</div>
                {imgs.length === 0 ? <div className="text-sm text-slate-400">—</div> : (
                  <div className="flex flex-wrap gap-2">
                    {imgs.map((src, i) => (
                      <img key={i} src={src} alt={`${f.label} ${i + 1}`} onClick={() => onOpenImage({ url: src, originalName: `${f.label} ${i + 1}`, size: null })} className="h-24 w-24 cursor-zoom-in rounded-lg border border-slate-200 object-cover dark:border-gray-700" />
                    ))}
                  </div>
                )}
              </div>
            );
          }) : <p className="text-xs italic text-slate-400 dark:text-gray-500">Nenhum campo configurado para este tipo.</p>}

          {(os.problema || os.solucao) && (
            <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-gray-700/60">
              {os.problema && <Result title="Problema identificado" tone="bad" text={os.problema} />}
              {os.solucao && <Result title="Solução aplicada" text={os.solucao} />}
            </div>
          )}
          {os.relatorio && <Result title="Relatório de conclusão" text={os.relatorio} />}
        </div>
      )}
    </SectionCard>
  );
}
