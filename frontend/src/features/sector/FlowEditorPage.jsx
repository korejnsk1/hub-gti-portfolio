import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, Eye, Info, Plus, RotateCcw, Save, SlidersHorizontal } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Spinner } from "../../components/ui";
import Tabs from "../../components/kit/Tabs";
import { SectorLoading, canManageSector, useSectorConfig } from "./sectorUtils";
import FlowSettingsTab from "./flow/FlowSettingsTab";
import FlowPreviewTab from "./flow/FlowPreviewTab";
import { MAX_STATUSES, flowProblems } from "./flow/flowRules";

// Fluxo e status do setor, no mesmo desenho do painel: abas Configurações (status e quem move o pedido
// de um para outro) e Preview (o quadro do painel com o rascunho e cartões fictícios). O servidor valida
// o fluxo (um status inicial, ao menos uma entrega, sem becos sem saída) e não deixa remover um status
// que ainda tem pedidos; a tela avisa os mesmos problemas enquanto se edita. Quem não é gestor só vê.

const TABS = ["settings", "preview"];
const TAB_ITEMS = [
  { key: "settings", label: "Configurações", icon: SlidersHorizontal },
  { key: "preview", label: "Preview", icon: Eye },
];

const clone = (v) => JSON.parse(JSON.stringify(v));
const normalize = (statuses) => clone(statuses).map((s) => ({ ...s, next: s.next ?? [] }));

function slugKey(label, taken) {
  const base = String(label || "STATUS").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30) || "STATUS";
  let key = /^[A-Z]/.test(base) ? base : `S_${base}`;
  let n = 2;
  while (taken.has(key)) key = `${base}_${n++}`.slice(0, 40);
  return key;
}

// `embedded`: aba da tela de configuração do módulo (sem moldura de página; as abas internas usam
// `?vista=` para não brigar com o `?tab=` dela); `onChanged` avisa a página-mãe ao salvar.
export default function FlowEditorPage({ embedded = false, onChanged }) {
  const { code } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const editable = canManageSector(user, code);
  const { config, error, reload } = useSectorConfig(code);
  const [params, setParams] = useSearchParams();

  const [server, setServer] = useState(null);
  const [draft, setDraft] = useState(null);
  const [open, setOpen] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);
  // Cartões de exemplo da prévia: ficam aqui para sobreviver à troca de aba (somem ao recarregar)
  const [mocks, setMocks] = useState(null);

  const tabParam = embedded ? "vista" : "tab";
  const tab = TABS.includes(params.get(tabParam)) ? params.get(tabParam) : "settings";
  const onTab = (key) => setParams((p) => {
    const next = new URLSearchParams(p);
    if (key === "settings") next.delete(tabParam); else next.set(tabParam, key);
    return next;
  }, { replace: true });

  const load = useCallback(async () => {
    const { data } = await api.get(`/sectors/${code}/flow`);
    setServer(data);
    setDraft(normalize(data.statuses));
    setErrors([]);
  }, [code]);
  useEffect(() => {
    setServer(null);
    setDraft(null);
    setMocks(null);
    load().catch((err) => setErrors([err.response?.data?.error || "Não foi possível carregar o fluxo."]));
  }, [load]);

  const dirty = useMemo(() => !!server && !!draft && JSON.stringify(draft) !== JSON.stringify(normalize(server.statuses)), [server, draft]);
  const problems = useMemo(() => (draft ? flowProblems(draft) : []), [draft]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!config || !draft || !server) return <SectorLoading error={error || errors[0]} />;

  // Editar o rascunho tira o erro do último salvamento (os problemas atuais aparecem no aviso ao vivo)
  const edit = (fn) => { setErrors([]); setDraft(fn); };
  const update = (i, next, becameInitial) => edit((list) => list.map((s, j) => {
    if (j === i) return next;
    // só um status inicial: quem era inicial vira "em andamento"
    if (!(becameInitial && s.initial)) return s;
    const { initial, ...rest } = s;
    return rest;
  }));
  const move = (i, dir) => edit((list) => {
    if (i + dir < 0 || i + dir >= list.length) return list;
    const l = [...list];
    [l[i], l[i + dir]] = [l[i + dir], l[i]];
    return l;
  });
  const remove = (i) => {
    const gone = draft[i];
    if (!window.confirm(`Excluir o status "${gone.label || "sem nome"}"? As transições que levam a ele também serão removidas.`)) return;
    edit((list) => list.filter((_, j) => j !== i).map((s) => ({ ...s, next: s.next.filter((e) => e.to !== gone.key) })));
  };
  const add = () => {
    const taken = new Set(draft.map((s) => s.key));
    const key = slugKey("Novo status", taken);
    edit((list) => [...list, { key, label: "Novo status", color: "#64748b", next: [] }]);
    setOpen(key);
  };

  async function save() {
    setSaving(true);
    setErrors([]);
    try {
      await api.put(`/sectors/${code}/flow`, { statuses: draft });
      await Promise.all([load(), reload()]);
      onChanged?.();
      toast({ message: "Fluxo salvo. Já vale para todos os pedidos.", type: "success" });
    } catch (err) {
      setErrors(err.response?.data?.errors ?? [err.response?.data?.error || "Não foi possível salvar o fluxo."]);
    } finally {
      setSaving(false);
    }
  }

  async function restore() {
    if (!window.confirm("Restaurar o fluxo padrão? As suas alterações nos status e transições serão perdidas.")) return;
    setSaving(true);
    setErrors([]);
    try {
      await api.post(`/sectors/${code}/flow/reset`);
      await Promise.all([load(), reload()]);
      onChanged?.();
      toast({ message: "Fluxo padrão restaurado.", type: "success" });
    } catch (err) {
      setErrors([err.response?.data?.error || "Não foi possível restaurar o fluxo."]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={embedded ? "" : "min-h-screen bg-canvas dark:bg-gray-950"}>
      <main className={embedded ? "space-y-4" : "space-y-4 p-4 md:p-6"}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {!embedded && <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Fluxo e status · {config.name}</h1>}
            <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-500">Defina os status dos pedidos e quem pode mover cada pedido de um para o outro. Vale para todos os pedidos do setor.</p>
          </div>
          {editable && (
            <div className="flex flex-wrap items-center gap-2">
              {server.hasDefault && server.customized && <button type="button" onClick={restore} disabled={saving} className="btn-secondary px-3.5 py-2 text-sm"><RotateCcw size={14} /> Restaurar padrão</button>}
              {tab === "settings" && <button type="button" onClick={add} disabled={saving || draft.length >= MAX_STATUSES} className="btn-secondary px-3.5 py-2 text-sm"><Plus size={14} /> Novo status</button>}
              <button type="button" onClick={save} disabled={!dirty || saving} className="btn-primary px-4 py-2 text-sm">{saving ? <Spinner className="h-4 w-4 !text-white" /> : <Save size={14} />} Salvar alterações</button>
            </div>
          )}
        </div>

        <Tabs items={TAB_ITEMS} value={tab} onChange={onTab} />

        {!editable && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
            <Info size={15} className="mt-0.5 shrink-0" /> <span>Somente leitura: o fluxo é alterado pelo gestor do módulo (chefe do departamento) ou pelo administrador. A prévia funciona normalmente.</span>
          </div>
        )}
        {dirty && editable && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800 dark:border-brand-800 dark:bg-brand-900/20 dark:text-brand-200">
            <Info size={15} className="mt-0.5 shrink-0" /> <span>Há alterações não salvas.</span>
          </div>
        )}
        {dirty && problems.length > 0 && errors.length === 0 && (
          <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
            <div className="mb-1 flex items-center gap-2 font-medium"><AlertTriangle size={15} /> O fluxo ainda não pode ser salvo</div>
            <ul className="list-disc space-y-0.5 pl-6">{problems.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}
        {errors.length > 0 && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
            <div className="mb-1 flex items-center gap-2 font-medium"><AlertTriangle size={15} /> Não foi possível salvar o fluxo</div>
            <ul className="list-disc space-y-0.5 pl-6">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}

        {tab === "settings" ? (
          <FlowSettingsTab
            draft={draft} counts={server.counts} editable={editable} openKey={open} onOpen={setOpen}
            onUpdate={update} onMove={move} onRemove={remove}
          />
        ) : (
          <FlowPreviewTab config={config} statuses={draft} dirty={dirty} mocks={mocks} setMocks={setMocks} />
        )}
      </main>
    </div>
  );
}
