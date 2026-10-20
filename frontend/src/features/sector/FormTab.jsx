import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Info, RotateCcw, Save } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { Spinner } from "../../components/ui";
import FieldsEditor, { cleanFields, withIds } from "./FieldsEditor";

// Aba "Formulário" da configuração do módulo: os campos gerais, que valem para toda solicitação
// (os de uma subcategoria só ficam no cadastro dela, no catálogo).
export default function FormTab({ code, onChanged }) {
  const toast = useToast();
  const [server, setServer] = useState(null);
  const [draft, setDraft] = useState(null);
  const [types, setTypes] = useState([]);
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [form, config] = await Promise.all([
      api.get(`/sectors/${code}/form`),
      api.get(`/sectors/${code}/config`, { params: { all: 1 } }),
    ]);
    const categoryName = Object.fromEntries(config.data.categories.map((c) => [c.id, c.name]));
    setTypes(config.data.types.map((t) => ({ ...t, label: t.name, categoryName: categoryName[t.categoryId] })));
    setServer(form.data);
    setDraft(withIds(form.data.fields));
    setErrors([]);
  }, [code]);

  useEffect(() => { load().catch(() => setErrors(["Não foi possível carregar o formulário."])); }, [load]);

  // Os campos das subcategorias não podem repetir identificador nem campo especial dos gerais
  const typeFields = useMemo(() => types.flatMap((t) => t.fields ?? []), [types]);
  const reservedKeys = useMemo(() => new Set(typeFields.map((f) => f.key)), [typeFields]);
  const takenSemantic = useMemo(() => typeFields.filter((f) => f.semantic && !f.archived).map((f) => f.semantic), [typeFields]);

  const dirty = server && draft && JSON.stringify(cleanFields(draft)) !== JSON.stringify(server.fields);

  async function save() {
    setSaving(true); setErrors([]);
    try {
      const { data } = await api.put(`/sectors/${code}/form`, { fields: cleanFields(draft) });
      toast({ message: data.archived?.length ? `Formulário salvo. Arquivados (tinham respostas): ${data.archived.join(", ")}.` : "Formulário salvo.", type: "success" });
      await load();
      onChanged?.();
    } catch (err) {
      setErrors(err.response?.data?.errors ?? [err.response?.data?.error || "Não foi possível salvar o formulário."]);
    } finally {
      setSaving(false);
    }
  }

  if (!draft) return errors.length ? <p className="text-sm text-red-600">{errors[0]}</p> : <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>;

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-500 dark:text-gray-400">Campos pedidos em toda solicitação, depois dos campos próprios da subcategoria escolhida.</p>
          <div className="flex gap-2">
            {dirty && <button type="button" className="btn-secondary px-3.5 py-2 text-sm" onClick={() => { setDraft(withIds(server.fields)); setErrors([]); }}><RotateCcw size={14} /> Descartar</button>}
            <button type="button" className="btn-primary px-4 py-2 text-sm" disabled={!dirty || saving} onClick={save}>
              {saving ? <Spinner className="h-4 w-4 !text-white" /> : <Save size={14} />} Salvar formulário
            </button>
          </div>
        </div>
        {errors.length > 0 && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
            <div className="mb-1 flex items-center gap-2 font-medium"><AlertTriangle size={15} /> Não foi possível salvar</div>
            <ul className="list-disc space-y-0.5 pl-6">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}
        <FieldsEditor
          fields={draft} onChange={setDraft} usage={server.usage} types={types}
          allowHighlight takenSemantic={takenSemantic} reservedKeys={reservedKeys}
        />
      </div>
      <aside className="card space-y-2.5 p-4 text-xs text-slate-500 dark:text-gray-400 xl:sticky xl:top-4">
        <p className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-gray-300"><Info size={13} /> Como funciona</p>
        <p><strong>Destacar no painel</strong> (até 3): a resposta aparece nos cartões, vira filtro no painel e gráfico nos relatórios.</p>
        <p><strong>Campo especial</strong>: <em>Prazo</em> controla atrasos e o calendário; <em>Data do evento</em> vai para o calendário; <em>Quantidade</em> é somada nos relatórios.</p>
        <p><strong>Quando aparece</strong>: o campo pode valer só para algumas subcategorias ou só depois de certa resposta (ex.: “Impresso?” = Sim → pede a quantidade).</p>
        <p>Campo que já tem respostas não muda de tipo e, ao ser removido, fica <strong>arquivado</strong>: as respostas antigas continuam nas solicitações.</p>
      </aside>
    </div>
  );
}
