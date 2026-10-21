import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ClipboardList, Eye, GitBranch, Info, LayoutGrid, List, MonitorCog, Palette, Power, RotateCcw, Save, Search, Settings2, Tags, Trash2, Type, UserMinus, UserPlus, Users,
} from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { Alert, Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import Segmented from "../../components/kit/Segmented";
import Tabs from "../../components/kit/Tabs";
import CatalogPage from "./CatalogPage";
import DeleteModuleDialog from "./DeleteModuleDialog";
import FlowEditorPage from "./FlowEditorPage";
import FormTab from "./FormTab";
import ReadinessPanel, { ModuleStateChip } from "./ReadinessPanel";
import TagsTab from "./TagsTab";
import { ColorPicker, IconPicker, SectorBadge } from "./IdentityPickers";
import { SectorLoading, notifySectorsChanged, sectorPath } from "./sectorUtils";

// Configuração do módulo — gestor (chefe do departamento dono) e ADMIN. Tudo num lugar só: identidade,
// catálogo, formulário, fluxo, equipe, textos, tags e telas. Enquanto o módulo é rascunho, o topo mostra
// as pendências para publicar. Prefixo, departamento e ativação são só do ADMIN.

// O rótulo do catálogo vem do módulo ("Materiais", "Serviços"...)
const tabsFor = (catalogLabel) => [
  { key: "geral", label: "Geral", icon: Settings2 },
  { key: "catalogo", label: catalogLabel, icon: Palette },
  { key: "formulario", label: "Formulário", icon: ClipboardList },
  { key: "fluxo", label: "Fluxo e status", icon: GitBranch },
  { key: "equipe", label: "Equipe", icon: Users },
  { key: "textos", label: "Textos", icon: Type },
  { key: "tags", label: "Tags e pendências", icon: Tags },
  { key: "telas", label: "Telas e painel", icon: MonitorCog },
];
const TAB_KEYS = tabsFor("").map((t) => t.key);
// Abas que salvam por conta própria (as demais usam o botão do topo)
const SELF_SAVING = ["catalogo", "formulario", "fluxo", "equipe", "tags"];

const FEATURES = [
  { key: "calendar", label: "Calendário", help: "Prazos e datas de evento das solicitações, e lembretes da equipe." },
  { key: "reports", label: "Relatórios", help: "Totais, prazos cumpridos, distribuição por item, responsável e mês." },
  { key: "messages", label: "Conversa", help: "Mensagens entre quem pediu e a equipe dentro da solicitação." },
  { key: "deliveryFiles", label: "Arquivos do resultado", help: "A equipe anexa o resultado (arte final, documento, parecer...) na solicitação." },
];

const ROLE_LABEL = { ADMIN: "Administrador", TECHNICIAN: "Técnico", CHEFE_SETOR: "Chefe de setor", USER: "Usuário" };

function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${checked ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"}`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`} />
    </button>
  );
}

function FieldRow({ label, help, children }) {
  return (
    <div>
      <label className="field-label">{label}</label>
      {children}
      {help && <p className="mt-1 text-[11px] text-slate-400 dark:text-gray-500">{help}</p>}
    </div>
  );
}

const clone = (v) => JSON.parse(JSON.stringify(v));
const editable = (s) => ({
  name: s.name, description: s.description ?? "", prefix: s.prefix,
  departmentId: s.department?.id ?? "", settings: clone(s.settings),
});

// ── Equipe ──────────────────────────────────────────────────────────────────────
function TeamTab({ code, onChanged }) {
  const toast = useToast();
  const [members, setMembers] = useState(null);
  const [q, setQ] = useState("");
  const [candidates, setCandidates] = useState([]);
  const [busy, setBusy] = useState(null);

  const load = useCallback(() => api.get(`/sectors/${code}/members`).then((r) => setMembers(r.data)), [code]);
  useEffect(() => { load().catch(() => setMembers([])); }, [load]);

  useEffect(() => {
    if (q.trim().length < 2) { setCandidates([]); return undefined; }
    const t = setTimeout(() => {
      api.get(`/sectors/${code}/member-candidates`, { params: { q: q.trim() } }).then((r) => setCandidates(r.data)).catch(() => setCandidates([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, code]);

  async function act(id, fn, ok) {
    setBusy(id);
    try {
      await fn();
      toast({ message: ok, type: "success" });
      setQ("");
      await load();
      onChanged?.();
    } catch (err) {
      toast({ message: err.response?.data?.error || "Não foi possível alterar a equipe.", type: "error" });
    } finally {
      setBusy(null);
    }
  }

  if (!members) return <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <section className="card divide-y divide-slate-100 dark:divide-gray-700/60" aria-label="Equipe do módulo">
        <header className="px-4 py-3 text-sm font-semibold text-slate-700 dark:text-gray-300">Equipe ({members.length})</header>
        {members.length === 0 && <p className="px-4 py-6 text-sm text-slate-400">Ninguém atende este módulo ainda. Adicione pessoas ao lado.</p>}
        {members.map((m) => (
          <div key={m.id} className="flex items-center gap-3 px-4 py-2.5">
            <Avatar name={m.name} src={m.photoUrl} size="xl" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-800 dark:text-gray-100">{m.name}</p>
              <p className="truncate text-xs text-slate-500 dark:text-gray-400">
                {[ROLE_LABEL[m.role] ?? m.role, m.department].filter(Boolean).join(" · ")}
                {!m.active && " · inativo"}
              </p>
            </div>
            {m.lotado ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-gray-800 dark:text-gray-400" title="Lotado neste módulo: para tirá-lo da equipe, mude a lotação em Usuários">Lotado</span>
            ) : (
              <button
                type="button" disabled={busy === m.id} aria-label={`Remover ${m.name} da equipe`} title="Remover da equipe"
                onClick={() => act(m.id, () => api.delete(`/sectors/${code}/members/${m.id}`), `${m.name} saiu da equipe.`)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-900/20"
              >
                {busy === m.id ? <Spinner className="h-4 w-4" /> : <UserMinus size={16} />}
              </button>
            )}
          </div>
        ))}
      </section>

      <section className="card space-y-3 p-4" aria-label="Adicionar à equipe">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><UserPlus size={14} className="text-slate-400" /> Adicionar à equipe</h2>
        <p className="text-xs text-slate-500 dark:text-gray-400">Quem entra na equipe atende as solicitações do módulo. Técnicos da GTI continuam com acesso à GTI.</p>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="field-input pl-8 text-sm" placeholder="Buscar pelo nome" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar pessoa" />
        </div>
        {q.trim().length >= 2 && candidates.length === 0 && <p className="text-xs text-slate-400">Ninguém encontrado.</p>}
        <ul className="space-y-1">
          {candidates.map((u) => (
            <li key={u.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-gray-800/60">
              <Avatar name={u.name} src={u.photoUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-slate-800 dark:text-gray-100">{u.name}</p>
                <p className="truncate text-[11px] text-slate-400">{[ROLE_LABEL[u.role] ?? u.role, u.department].filter(Boolean).join(" · ")}</p>
              </div>
              <button type="button" disabled={busy === u.id} className="btn-secondary !px-2.5 !py-1 text-xs"
                onClick={() => act(u.id, () => api.post(`/sectors/${code}/members`, { userId: u.id }), `${u.name} entrou na equipe.`)}>
                {busy === u.id ? <Spinner className="h-3.5 w-3.5" /> : "Adicionar"}
              </button>
            </li>
          ))}
        </ul>
        <p className="border-t border-slate-100 pt-2 text-[11px] text-slate-400 dark:border-gray-700">Técnicos que trabalham <strong>só</strong> neste módulo são lotados nele em Usuários: assim não veem a GTI.</p>
      </section>
    </div>
  );
}

// ── Página ──────────────────────────────────────────────────────────────────────
export default function SectorSettingsPage() {
  const { code } = useParams();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = TAB_KEYS.includes(params.get("tab")) ? params.get("tab") : "geral";
  const onTab = (key) => setParams(key === "geral" ? {} : { tab: key }, { replace: true });

  const [server, setServer] = useState(null);
  const [draft, setDraft] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/sectors/${code}/admin`);
      setServer(data);
      setDraft(editable(data));
      setError("");
    } catch (err) {
      setError(err.response?.status === 403 ? "Só o gestor do módulo ou o administrador configuram o módulo." : "Não foi possível carregar o módulo.");
    }
  }, [code]);

  useEffect(() => { load(); }, [load]);

  // Depois de mexer no catálogo, formulário, fluxo, equipe ou tags: só o estado e as pendências (sem
  // descartar o que estiver sendo editado na aba Geral)
  const refreshStatus = useCallback(async () => {
    try {
      const { data } = await api.get(`/sectors/${code}/admin`);
      setServer((prev) => (prev ? { ...prev, readiness: data.readiness, published: data.published, totalRequests: data.totalRequests } : data));
    } catch { /* a próxima carga completa resolve */ }
  }, [code]);
  useEffect(() => {
    if (server?.canAdmin) api.get("/departments").then((r) => setDepartments(r.data)).catch(() => {});
  }, [server?.canAdmin]);

  const dirty = useMemo(() => server && draft && JSON.stringify(editable(server)) !== JSON.stringify(draft), [server, draft]);

  if (!server || !draft) return <SectorLoading error={error} />;

  const s = draft.settings;
  const setSettings = (patch) => setDraft((d) => ({ ...d, settings: { ...d.settings, ...patch } }));

  async function save() {
    setSaving(true); setSaveError("");
    // As pendências prontas são salvas pela aba "Tags e pendências"; daqui iriam desatualizadas
    const { flagPresets: _, ...settings } = draft.settings;
    const body = { name: draft.name, description: draft.description || null, settings };
    if (server.canAdmin) {
      body.prefix = draft.prefix;
      body.departmentId = draft.departmentId ? Number(draft.departmentId) : null;
    }
    try {
      await api.patch(`/sectors/${code}`, body);
      await load();
      notifySectorsChanged();
      toast({ message: "Configuração salva.", type: "success" });
    } catch (err) {
      setSaveError(err.response?.data?.error || "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive() {
    const next = !server.active;
    if (!next && !window.confirm(`Desativar o módulo ${server.name}? Ele some do menu e ninguém consegue abrir solicitações nele até ser reativado. Nada é apagado.`)) return;
    try {
      await api.patch(`/sectors/${code}`, { active: next });
      await load();
      notifySectorsChanged();
      toast({ message: next ? "Módulo reativado." : "Módulo desativado.", type: "success" });
    } catch (err) {
      toast({ message: err.response?.data?.error || "Não foi possível alterar o módulo.", type: "error" });
    }
  }

  async function setPublished(next) {
    const question = next
      ? `Publicar ${server.name}? O módulo passa a aparecer para todos em "Abrir chamado".`
      : `Voltar ${server.name} a rascunho? Ele some de "Abrir chamado" até ser publicado de novo.`;
    if (!window.confirm(question)) return;
    setPublishing(true);
    try {
      await api.post(`/sectors/${code}/${next ? "publish" : "unpublish"}`);
      await refreshStatus();
      notifySectorsChanged();
      toast({ message: next ? "Módulo publicado. Já aparece em Abrir chamado." : "O módulo voltou a ser rascunho.", type: "success" });
    } catch (err) {
      toast({ message: err.response?.data?.error || "Não foi possível alterar o módulo.", type: "error" });
      await refreshStatus();
    } finally {
      setPublishing(false);
    }
  }

  const savable = !SELF_SAVING.includes(tab);

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SectorBadge icon={s.icon} color={s.color} />
            <div>
              <h1 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900 dark:text-gray-100">Configurações · {server.name} <ModuleStateChip active={server.active} published={server.published} /></h1>
              <p className="text-xs text-slate-500 dark:text-gray-500">
                <span className="font-mono">{server.code}</span>
                {server.department ? ` · gestor: chefe de ${server.department.name}` : " · sem departamento: a equipe configura"}
                {!server.active && " · INATIVO"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!server.active ? <Link to={sectorPath(code, "/previa")} className="btn-secondary px-3.5 py-2 text-sm"><Eye size={14} /> Pré-visualizar</Link> : null}
            {savable && (
              <>
                {dirty && <button type="button" className="btn-secondary px-3.5 py-2 text-sm" onClick={() => { setDraft(editable(server)); setSaveError(""); }}><RotateCcw size={14} /> Descartar</button>}
                <button type="button" className="btn-primary px-4 py-2 text-sm" disabled={!dirty || saving || draft.name.trim().length < 2} onClick={save}>
                  {saving ? <Spinner className="h-4 w-4 !text-white" /> : <Save size={14} />} Salvar alterações
                </button>
              </>
            )}
          </div>
        </div>

        {savable && dirty && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800 dark:border-brand-800 dark:bg-brand-900/20 dark:text-brand-200">
            <Info size={15} className="mt-0.5 shrink-0" /> <span>Há alterações não salvas.</span>
          </div>
        )}
        <Alert message={saveError} />

        <ReadinessPanel server={server} code={code} onTab={onTab} busy={publishing} onPublish={() => setPublished(true)} onUnpublish={() => setPublished(false)} />

        <Tabs items={tabsFor(server.settings.catalogLabel)} value={tab} onChange={onTab} />

        {tab === "geral" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card space-y-4 p-5" aria-label="Identidade">
              <FieldRow label="Nome *">
                <input className="field-input" value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </FieldRow>
              <FieldRow label="Descrição" help="Aparece na tela de abrir solicitação, abaixo do nome do módulo.">
                <input className="field-input" value={draft.description} maxLength={300} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </FieldRow>
              <FieldRow label="Ícone"><IconPicker value={s.icon} color={s.color} onChange={(icon) => setSettings({ icon })} /></FieldRow>
              <FieldRow label="Cor"><ColorPicker value={s.color} onChange={(color) => setSettings({ color })} /></FieldRow>
            </section>

            <section className="card space-y-4 p-5" aria-label="Administração">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300">Administração</h2>
              {!server.canAdmin && (
                <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-gray-800/60 dark:text-gray-400">
                  <Info size={13} className="mt-0.5 shrink-0" /> Prefixo, departamento e ativação são alterados pelo administrador do sistema.
                </p>
              )}
              <FieldRow label="Prefixo do número" help={`Novas solicitações: ${draft.prefix || "—"}-20261019-0001. As antigas mantêm o número.`}>
                <input className="field-input font-mono uppercase" value={draft.prefix} maxLength={8} disabled={!server.canAdmin}
                  onChange={(e) => setDraft({ ...draft, prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} />
              </FieldRow>
              <FieldRow label="Departamento dono" help="O chefe deste departamento é o gestor do módulo (configura tudo nesta tela). Sem departamento, a própria equipe configura.">
                {server.canAdmin ? (
                  <select className="field-input" value={draft.departmentId} onChange={(e) => setDraft({ ...draft, departmentId: e.target.value })}>
                    <option value="">Nenhum</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                ) : (
                  <input className="field-input" value={server.department?.name ?? "Nenhum"} disabled />
                )}
              </FieldRow>
              {server.canAdmin && (
                <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-gray-700">
                  <div>
                    <p className="text-sm font-medium text-slate-700 dark:text-gray-200">{server.active ? "Módulo ativo" : "Módulo inativo"}</p>
                    <p className="text-xs text-slate-500 dark:text-gray-400">{!server.active ? "Fora do menu; nada foi apagado." : server.published ? "Aparece no menu e recebe solicitações." : "Ainda é rascunho: só aparece para quem pede depois de publicado."}</p>
                  </div>
                  <button type="button" onClick={toggleActive} className={server.active ? "btn-secondary !py-1.5 text-sm text-red-600" : "btn-primary !py-1.5 text-sm"}>
                    <Power size={14} /> {server.active ? "Desativar" : "Reativar"}
                  </button>
                </div>
              )}
              {server.canAdmin && (
                <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-gray-700">
                  <div>
                    <p className="text-sm font-medium text-slate-700 dark:text-gray-200">Excluir módulo</p>
                    <p className="text-xs text-slate-500 dark:text-gray-400">
                      {server.totalRequests > 0
                        ? `Já recebeu ${server.totalRequests} solicitaç${server.totalRequests === 1 ? "ão" : "ões"}: para tirá-lo do ar, desative-o.`
                        : "Some de vez, com catálogo, formulário e equipe. Só para módulos sem solicitações."}
                    </p>
                  </div>
                  <button type="button" onClick={() => setDeleting(true)} disabled={server.totalRequests > 0} className="btn-secondary !py-1.5 text-sm text-red-600 disabled:opacity-40">
                    <Trash2 size={14} /> Excluir
                  </button>
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "telas" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card divide-y divide-slate-100 dark:divide-gray-700/60" aria-label="Telas do módulo">
              <header className="px-5 py-3 text-sm font-semibold text-slate-700 dark:text-gray-300">Telas e recursos</header>
              {FEATURES.map((f) => (
                <div key={f.key} className="flex items-start justify-between gap-4 px-5 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-slate-800 dark:text-gray-100">{f.label}</p>
                    <p className="text-xs text-slate-500 dark:text-gray-400">{f.help}</p>
                  </div>
                  <Switch label={f.label} checked={s.features[f.key] !== false} onChange={(on) => setSettings({ features: { ...s.features, [f.key]: on } })} />
                </div>
              ))}
            </section>
            <section className="card space-y-3 p-5" aria-label="Painel">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300">Painel da equipe</h2>
              <p className="text-xs text-slate-500 dark:text-gray-400">Como as solicitações em aberto aparecem por padrão. Cada pessoa ainda pode alternar no próprio painel.</p>
              <Segmented
                options={[{ key: "board", label: "Quadro por status" }, { key: "list", label: "Lista" }]}
                value={s.panelView} onChange={(panelView) => setSettings({ panelView })}
              />
              <div className="flex items-center gap-2 text-xs text-slate-400">
                {s.panelView === "board" ? <LayoutGrid size={13} /> : <List size={13} />}
                {s.panelView === "board" ? "Colunas por status, como um kanban." : "Uma linha por solicitação, ordenadas pelo prazo."}
              </div>
            </section>
          </div>
        )}

        {tab === "textos" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card space-y-4 p-5" aria-label="Catálogo">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300">Catálogo</h2>
              <div className="grid grid-cols-2 gap-3">
                <FieldRow label="Nome no menu" help="Ex.: Materiais, Serviços">
                  <input className="field-input" value={s.catalogLabel} maxLength={30} onChange={(e) => setSettings({ catalogLabel: e.target.value })} />
                </FieldRow>
                <FieldRow label="Um item, no singular" help="Ex.: material, serviço">
                  <input className="field-input" value={s.itemLabel} maxLength={30} onChange={(e) => setSettings({ itemLabel: e.target.value })} />
                </FieldRow>
              </div>
              <FieldRow label="Título na tela de abrir solicitação" help="Em branco, usa o nome do catálogo.">
                <input className="field-input" value={s.catalogTitle} maxLength={80} placeholder={s.catalogLabel} onChange={(e) => setSettings({ catalogTitle: e.target.value })} />
              </FieldRow>
            </section>
            <section className="card space-y-4 p-5" aria-label="Abertura">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300">Aviso e contato na abertura</h2>
              <FieldRow label="Aviso" help="Mostrado no topo do formulário. Em branco, não aparece.">
                <textarea className="field-input resize-none" rows={4} maxLength={1000} value={s.notice} onChange={(e) => setSettings({ notice: e.target.value })} />
              </FieldRow>
              <div className="grid grid-cols-2 gap-3">
                <FieldRow label="Texto do contato">
                  <input className="field-input" value={s.contact.label} maxLength={80} placeholder="Dúvidas? Fale conosco" onChange={(e) => setSettings({ contact: { ...s.contact, label: e.target.value } })} />
                </FieldRow>
                <FieldRow label="Telefone / WhatsApp">
                  <input className="field-input" value={s.contact.phone} maxLength={40} onChange={(e) => setSettings({ contact: { ...s.contact, phone: e.target.value } })} />
                </FieldRow>
              </div>
              <p className="flex items-start gap-2 text-xs text-slate-500 dark:text-gray-400">
                <Info size={13} className="mt-0.5 shrink-0" />
                <span>As mensagens mostradas ao solicitante em cada status ficam em <button type="button" onClick={() => onTab("fluxo")} className="text-brand-600 hover:underline dark:text-brand-400">Fluxo e status</button>.</span>
              </p>
            </section>
          </div>
        )}

        {deleting && (
          <DeleteModuleDialog
            module={server} onClose={() => setDeleting(false)}
            onDeleted={() => { notifySectorsChanged(); toast({ message: `Módulo ${server.name} excluído.`, type: "success" }); navigate("/painel/modulos"); }}
          />
        )}

        {tab === "catalogo" && <CatalogPage embedded onChanged={refreshStatus} />}
        {tab === "formulario" && <FormTab code={code} onChanged={refreshStatus} />}
        {tab === "fluxo" && <FlowEditorPage embedded onChanged={refreshStatus} />}
        {tab === "tags" && <TagsTab code={code} onChanged={refreshStatus} />}
        {tab === "equipe" && <TeamTab code={code} onChanged={refreshStatus} />}
      </main>
    </div>
  );
}
