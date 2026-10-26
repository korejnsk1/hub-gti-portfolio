import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Eye, EyeOff, Flag, Lock, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { Alert, Spinner } from "../../components/ui";
import EmptyState from "../../components/kit/EmptyState";
import Segmented from "../../components/kit/Segmented";
import { ColorPicker } from "../sector/IdentityPickers";
import { BUILT_IN_FLAGS, invalidateOsFlagTypes, invalidateTicketFlags } from "./flags";

// Flags (ADMIN), em duas abas (?tipo=os):
// - Chamados: as pausas além de "Pausado" e "Em manutenção". Quem atende escolhe a flag ao pausar; o
//   chamado fica pausado (SLA parado) mostrando o nome e a cor dela até ser retomado.
// - OS: etiquetas coloridas que a equipe aplica nas OS (várias por OS), mostradas ao lado do título no
//   painel e usadas como filtro.

const KINDS = {
  tickets: {
    url: "/ticket-flags", invalidate: invalidateTicketFlags, title: "Personalizadas", emptyTitle: "Nenhuma flag personalizada",
    intro: "Motivos de pausa que a equipe escolhe ao pausar um chamado. O SLA fica parado até retomar.",
    empty: "Crie flags como “Aguardando peça” ou “Aguardando usuário” para a equipe pausar os chamados com o motivo certo.",
    placeholder: "Ex.: Aguardando peça", hint: "Ex.: peça pedida ao fornecedor, aguardando entrega",
    usage: (f) => `${f.pausedNow > 0 ? `${f.pausedNow} pausado(s) agora · ` : ""}${f.uses} uso(s)`,
    usedConfirm: (f) => `"${f.label}" já foi usada em ${f.uses} chamado(s): ela será desativada (o histórico continua com o nome). Continuar?`,
  },
  os: {
    url: "/os-flag-types", invalidate: invalidateOsFlagTypes, title: "Flags de OS", emptyTitle: "Nenhuma flag de OS",
    intro: "Etiquetas que separam as OS: aparecem coloridas ao lado do título no painel e viram filtro. Uma OS pode ter várias.",
    empty: "Crie flags como “Aguardando rota”, “Prioridade da diretoria” ou “Externo” para separar as OS no painel.",
    placeholder: "Ex.: Aguardando rota", hint: "Ex.: OS que dependem do carro da secretaria",
    usage: (f) => `${f.activeNow > 0 ? `em ${f.activeNow} OS aberta(s) · ` : ""}${f.uses} uso(s)`,
    usedConfirm: (f) => `"${f.label}" já foi usada em ${f.uses} OS: ela será desativada (as OS continuam com o nome). Continuar?`,
  },
};

const EMPTY = { label: "", color: "#0ea5e9", description: "" };

function FlagForm({ initial = EMPTY, submitLabel, busy, placeholder, hint, onSubmit, onCancel }) {
  const [form, setForm] = useState({ ...EMPTY, ...initial, description: initial.description ?? "" });
  return (
    <form
      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-gray-700 dark:bg-gray-800/40"
      onSubmit={(e) => { e.preventDefault(); onSubmit({ label: form.label.trim(), color: form.color, description: form.description.trim() || null }); }}
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div>
          <label className="field-label" htmlFor="flag-label">Nome *</label>
          <input id="flag-label" autoFocus className="field-input" maxLength={40} placeholder={placeholder} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
        </div>
        <div>
          <label className="field-label" htmlFor="flag-desc">Quando usar</label>
          <input id="flag-desc" className="field-input" maxLength={200} placeholder={hint} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
      </div>
      <div>
        <span className="field-label">Cor</span>
        <ColorPicker value={form.color} onChange={(color) => setForm({ ...form, color })} />
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ backgroundColor: `${form.color}1f`, color: form.color, boxShadow: `inset 0 0 0 1px ${form.color}55` }}>
          {form.label.trim() || "Prévia"}
        </span>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn-secondary px-3 py-1.5 text-sm">Cancelar</button>
          <button type="submit" disabled={busy || form.label.trim().length < 2} className="btn-primary px-3 py-1.5 text-sm">{busy ? <Spinner className="h-4 w-4 !text-white" /> : <Save size={14} />} {submitLabel}</button>
        </div>
      </div>
    </form>
  );
}

function Dot({ color, hollow = false }) {
  return hollow
    ? <span className="h-3 w-3 shrink-0 rounded-full border-2" style={{ borderColor: color }} />
    : <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: color }} />;
}

export default function TicketFlagsPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tipo") === "os" ? "os" : "tickets";
  const kind = KINDS[tab];
  const [flags, setFlags] = useState(null);
  const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setFlags((await api.get(kind.url, { params: { all: 1 } })).data);
      setErr("");
    } catch {
      setErr("Não foi possível carregar as flags.");
      setFlags([]);
    }
  }, [kind.url]);
  useEffect(() => { setFlags(null); setCreating(false); setEditing(null); load(); }, [load]);

  async function run(fn, ok) {
    setBusy(true);
    try {
      const r = await fn();
      if (ok) toast({ message: typeof ok === "function" ? ok(r) : ok, type: "success" });
      kind.invalidate();
      await load();
      return true;
    } catch (e) {
      toast({ message: e.response?.data?.error || "Não foi possível salvar.", type: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const move = (i, dir) => {
    const ids = flags.map((f) => f.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    run(() => api.patch(`${kind.url}/reorder`, { ids }));
  };
  const remove = (f) => {
    if (!window.confirm(f.uses > 0 ? kind.usedConfirm(f) : `Excluir a flag "${f.label}"?`)) return;
    run(() => api.delete(`${kind.url}/${f.id}`), (r) => (r.data.deactivated ? "Flag desativada" : "Flag excluída"));
  };

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Flags</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">{kind.intro}</p>
          </div>
          {!creating && <button type="button" onClick={() => { setCreating(true); setEditing(null); }} className="btn-primary px-4 py-2 text-sm"><Plus size={15} /> Nova flag</button>}
        </div>

        <Segmented
          options={[{ key: "tickets", label: "Chamados" }, { key: "os", label: "OS" }]}
          value={tab}
          onChange={(k) => setParams(k === "os" ? { tipo: "os" } : {}, { replace: true })}
        />

        <Alert message={err} />

        {creating && (
          <FlagForm submitLabel="Criar" busy={busy} placeholder={kind.placeholder} hint={kind.hint} onCancel={() => setCreating(false)}
            onSubmit={async (data) => { if (await run(() => api.post(kind.url, data), "Flag criada")) setCreating(false); }} />
        )}

        {tab === "tickets" && (
          <section aria-label="Flags padrão" className="space-y-1.5">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">Padrão do sistema</h2>
            <ul className="card divide-y divide-slate-100 overflow-hidden dark:divide-gray-700/60">
              {BUILT_IN_FLAGS.map((f) => (
                <li key={f.key} className="flex items-center gap-3 px-4 py-3">
                  <Dot color={f.color} hollow={f.none} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-800 dark:text-gray-100">{f.label}</p>
                    <p className="truncate text-xs text-slate-500 dark:text-gray-400">{f.description}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-gray-500" title="Faz parte do sistema e não pode ser alterada"><Lock size={11} /> fixa</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-label={kind.title} className="space-y-1.5">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">{kind.title} {flags && <span className="font-normal normal-case tracking-normal text-slate-400">{flags.length}</span>}</h2>
          {!flags ? (
            <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>
          ) : flags.length === 0 ? (
            <EmptyState icon={Flag} title={kind.emptyTitle} description={kind.empty} />
          ) : (
            <ul className="card motion-fade divide-y divide-slate-100 overflow-hidden dark:divide-gray-700/60">
              {flags.map((f, i) => (
                <li key={f.id} data-flag={f.label} className={f.active ? "" : "bg-slate-50/60 dark:bg-gray-800/30"}>
                  {editing === f.id ? (
                    <div className="p-3">
                      <FlagForm initial={f} submitLabel="Salvar" busy={busy} placeholder={kind.placeholder} hint={kind.hint} onCancel={() => setEditing(null)}
                        onSubmit={async (data) => { if (await run(() => api.patch(`${kind.url}/${f.id}`, data), "Flag salva")) setEditing(null); }} />
                    </div>
                  ) : (
                    <div className={`flex items-center gap-3 px-4 py-3 ${f.active ? "" : "opacity-60"}`}>
                      <Dot color={f.color} hollow={f.none} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-gray-100">
                          {f.label}
                          {!f.active && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-500 dark:bg-gray-800 dark:text-gray-400">Desativada</span>}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-gray-400">{f.description || "Sem descrição"} · {kind.usage(f)}</p>
                      </div>
                      <div className="flex shrink-0 items-center">
                        <button type="button" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Subir ${f.label}`} title="Subir" className="rounded p-1.5 text-slate-400 transition hover:text-slate-700 disabled:opacity-30"><ArrowUp size={14} /></button>
                        <button type="button" disabled={busy || i === flags.length - 1} onClick={() => move(i, 1)} aria-label={`Descer ${f.label}`} title="Descer" className="rounded p-1.5 text-slate-400 transition hover:text-slate-700 disabled:opacity-30"><ArrowDown size={14} /></button>
                        <button type="button" disabled={busy} onClick={() => { setEditing(f.id); setCreating(false); }} aria-label={`Editar ${f.label}`} title="Editar" className="rounded p-1.5 text-slate-400 transition hover:text-slate-700"><Pencil size={14} /></button>
                        <button type="button" disabled={busy} onClick={() => run(() => api.patch(`${kind.url}/${f.id}`, { active: !f.active }), f.active ? "Flag desativada" : "Flag reativada")} aria-label={f.active ? `Desativar ${f.label}` : `Ativar ${f.label}`} title={f.active ? "Desativar (some das opções)" : "Ativar"} className="rounded p-1.5 text-slate-400 transition hover:text-slate-700">{f.active ? <Eye size={14} /> : <EyeOff size={14} />}</button>
                        <button type="button" disabled={busy} onClick={() => remove(f)} aria-label={`Excluir ${f.label}`} title={f.uses ? "Já usada: será desativada" : "Excluir"} className="rounded p-1.5 text-slate-400 transition hover:text-red-600"><Trash2 size={14} /></button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
