import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, Flag, Plus, Save, Tags, Trash2, X } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { Spinner } from "../../components/ui";
import { ColorPicker } from "./IdentityPickers";
import { TagChip } from "./badges";

// Aba "Tags e pendências" da configuração do módulo: as tags que a equipe aplica nas solicitações
// (filtro no painel e gráfico nos relatórios) e as pendências prontas, abertas com um clique.
export default function TagsTab({ code, onChanged }) {
  const toast = useToast();
  const [tags, setTags] = useState(null);
  const [draft, setDraft] = useState({ label: "", color: "#3b82f6" });
  const [editing, setEditing] = useState(null); // { id, label, color }
  const [presets, setPresets] = useState(null);
  const [savedPresets, setSavedPresets] = useState([]);
  const [newPreset, setNewPreset] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await api.get(`/sectors/${code}/config`, { params: { all: 1 } });
    setTags(data.tags);
    setPresets(data.settings.flagPresets ?? []);
    setSavedPresets(data.settings.flagPresets ?? []);
  }, [code]);
  useEffect(() => { load().catch(() => setTags([])); }, [load]);

  async function run(fn, ok) {
    setBusy(true);
    try {
      await fn();
      if (ok) toast({ message: ok, type: "success" });
      await load();
      onChanged?.();
    } catch (err) {
      toast({ message: err.response?.data?.error || "Não foi possível salvar.", type: "error" });
    } finally {
      setBusy(false);
    }
  }

  const create = (e) => {
    e.preventDefault();
    run(async () => { await api.post(`/sectors/${code}/tags`, { label: draft.label.trim(), color: draft.color }); setDraft({ ...draft, label: "" }); }, "Tag criada.");
  };
  const remove = (t) => {
    if (!window.confirm(`Remover a tag "${t.label}"? Se já estiver em solicitações, ela só será desativada.`)) return;
    run(async () => {
      const { data } = await api.delete(`/sectors/${code}/tags/${t.id}`);
      if (data.deactivated) toast({ message: "A tag já está em solicitações, então foi apenas desativada.", type: "info" });
    });
  };
  const presetsDirty = presets && JSON.stringify(presets) !== JSON.stringify(savedPresets);

  if (!tags || !presets) return <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className="card space-y-4 p-5" aria-label="Tags">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><Tags size={14} className="text-slate-400" /> Tags</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">A equipe marca as solicitações com elas. Viram filtro no painel e gráfico nos relatórios. Quem pediu não as vê.</p>
        </div>
        <ul className="divide-y divide-slate-100 dark:divide-gray-800">
          {tags.length === 0 && <li className="py-3 text-sm text-slate-400">Nenhuma tag ainda.</li>}
          {tags.map((t) => (
            <li key={t.id} className={`py-2.5 ${t.active ? "" : "opacity-50"}`}>
              {editing?.id === t.id ? (
                <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.patch(`/sectors/${code}/tags/${t.id}`, { label: editing.label.trim(), color: editing.color }); setEditing(null); }); }}>
                  <input className="field-input py-1.5 text-sm" value={editing.label} maxLength={40} autoFocus onChange={(e) => setEditing({ ...editing, label: e.target.value })} />
                  <ColorPicker value={editing.color} onChange={(color) => setEditing({ ...editing, color })} />
                  <div className="flex gap-2">
                    <button type="submit" disabled={busy || !editing.label.trim()} className="btn-primary !py-1 text-xs"><Save size={12} /> Salvar</button>
                    <button type="button" className="btn-secondary !py-1 text-xs" onClick={() => setEditing(null)}>Cancelar</button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing({ id: t.id, label: t.label, color: t.color })} title="Editar">
                    <TagChip tag={t} /> {!t.active && <span className="ml-1 text-xs text-slate-400">(inativa)</span>}
                  </button>
                  <button type="button" disabled={busy} title={t.active ? "Desativar" : "Ativar"} aria-label={t.active ? `Desativar ${t.label}` : `Ativar ${t.label}`} className="rounded p-1.5 text-slate-400 hover:text-slate-700"
                    onClick={() => run(() => api.patch(`/sectors/${code}/tags/${t.id}`, { active: !t.active }))}>{t.active ? <Eye size={14} /> : <EyeOff size={14} />}</button>
                  <button type="button" disabled={busy} title="Remover" aria-label={`Remover ${t.label}`} className="rounded p-1.5 text-slate-400 hover:text-red-600" onClick={() => remove(t)}><Trash2 size={14} /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <form onSubmit={create} className="space-y-2 border-t border-slate-100 pt-3 dark:border-gray-700">
          <div className="flex gap-2">
            <input className="field-input min-w-0 flex-1 py-1.5 text-sm" value={draft.label} maxLength={40} placeholder="Nova tag (ex.: Evento externo)" aria-label="Nome da nova tag" onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
            <button type="submit" disabled={busy || !draft.label.trim()} className="btn-primary !px-3 !py-1.5 text-sm"><Plus size={14} /> Criar</button>
          </div>
          <ColorPicker value={draft.color} onChange={(color) => setDraft({ ...draft, color })} />
        </form>
      </section>

      <section className="card space-y-4 p-5" aria-label="Pendências prontas">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><Flag size={14} className="text-slate-400" /> Pendências prontas</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">Atalhos para a equipe abrir uma pendência com um clique na solicitação (ex.: “Aguardando fornecedor”). Também dá para escrever uma qualquer na hora.</p>
        </div>
        <ul className="flex flex-wrap gap-1.5">
          {presets.length === 0 && <li className="text-sm text-slate-400">Nenhuma ainda.</li>}
          {presets.map((p) => (
            <li key={p} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
              {p}
              <button type="button" aria-label={`Remover ${p}`} className="hover:text-red-600" onClick={() => setPresets(presets.filter((x) => x !== p))}><X size={12} /></button>
            </li>
          ))}
        </ul>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = newPreset.trim(); if (v && !presets.includes(v)) setPresets([...presets, v]); setNewPreset(""); }}>
          <input className="field-input min-w-0 flex-1 py-1.5 text-sm" value={newPreset} maxLength={60} placeholder="Nova pendência pronta" aria-label="Nova pendência pronta" onChange={(e) => setNewPreset(e.target.value)} />
          <button type="submit" disabled={!newPreset.trim() || presets.length >= 20} className="btn-secondary !px-3 !py-1.5 text-sm"><Plus size={14} /> Adicionar</button>
        </form>
        <div className="flex justify-end">
          <button type="button" disabled={!presetsDirty || busy} className="btn-primary !py-1.5 text-sm"
            onClick={() => run(() => api.patch(`/sectors/${code}`, { settings: { flagPresets: presets } }), "Pendências prontas salvas.")}>
            <Save size={14} /> Salvar pendências
          </button>
        </div>
      </section>
    </div>
  );
}
