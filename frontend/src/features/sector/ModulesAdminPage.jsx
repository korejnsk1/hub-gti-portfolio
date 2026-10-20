import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Blocks, ChevronRight, Inbox, Plus, Users } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { Alert, Spinner } from "../../components/ui";
import EmptyState from "../../components/kit/EmptyState";
import { ColorPicker, IconPicker, SectorBadge } from "./IdentityPickers";
import { notifySectorsChanged, sectorPath } from "./sectorUtils";

// Configurações > Módulos (ADMIN): todos os módulos de setor e a criação de um novo. Cada módulo
// nasce com um fluxo e um formulário simples; o resto o gestor configura na tela do próprio módulo.

const slug = (s, max) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, max);

function CreateModuleModal({ onClose, onCreated }) {
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState({ name: "", code: "", prefix: "", departmentId: "", description: "", icon: "Megaphone", color: "#3b82f6" });
  const [touched, setTouched] = useState({ code: false, prefix: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.get("/departments").then((r) => setDepartments(r.data)).catch(() => {}); }, []);

  // Código e prefixo seguem o nome até a pessoa mexer neles
  function setName(name) {
    const base = slug(name, 20);
    setForm((f) => ({
      ...f, name,
      code: touched.code ? f.code : base,
      prefix: touched.prefix ? f.prefix : base.replaceAll("_", "").slice(0, 3),
    }));
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const { data } = await api.post("/sectors", {
        name: form.name, code: form.code, prefix: form.prefix, description: form.description || null,
        departmentId: form.departmentId ? Number(form.departmentId) : null,
        settings: { icon: form.icon, color: form.color },
      });
      onCreated(data.code);
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível criar o módulo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={submit} className="card max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto p-6">
        <div className="flex items-center gap-3">
          <SectorBadge icon={form.icon} color={form.color} />
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Novo módulo</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400">Depois de criar, você configura formulário, catálogo, fluxo e equipe.</p>
          </div>
        </div>
        <Alert message={error} />
        <div>
          <label className="field-label">Nome *</label>
          <input className="field-input" value={form.name} maxLength={80} placeholder="Ex.: Assessoria Jurídica" onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="field-label">Código *</label>
            <input className="field-input font-mono uppercase" value={form.code} maxLength={20}
              onChange={(e) => { setTouched((t) => ({ ...t, code: true })); setForm({ ...form, code: slug(e.target.value, 20) }); }} />
            <p className="mt-1 text-[11px] text-slate-400">Vai no endereço: /setor/{(form.code || "codigo").toLowerCase()}. Não muda depois.</p>
          </div>
          <div>
            <label className="field-label">Prefixo do número *</label>
            <input className="field-input font-mono uppercase" value={form.prefix} maxLength={8}
              onChange={(e) => { setTouched((t) => ({ ...t, prefix: true })); setForm({ ...form, prefix: slug(e.target.value, 8).replaceAll("_", "") }); }} />
            <p className="mt-1 text-[11px] text-slate-400">Ex.: {form.prefix || "JUR"}-20261019-0001</p>
          </div>
        </div>
        <div>
          <label className="field-label">Departamento dono</label>
          <select className="field-input" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
            <option value="">Nenhum (a própria equipe configura)</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <p className="mt-1 text-[11px] text-slate-400">O chefe deste departamento vira o gestor do módulo.</p>
        </div>
        <div>
          <label className="field-label">Descrição</label>
          <input className="field-input" value={form.description} maxLength={300} placeholder="Aparece para quem vai abrir uma solicitação" onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
        <div>
          <label className="field-label">Ícone</label>
          <IconPicker value={form.icon} color={form.color} onChange={(icon) => setForm({ ...form, icon })} />
        </div>
        <div>
          <label className="field-label">Cor</label>
          <ColorPicker value={form.color} onChange={(color) => setForm({ ...form, color })} />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={busy || form.name.trim().length < 2 || form.code.length < 2 || form.prefix.length < 2}>
            {busy && <Spinner className="h-4 w-4 text-white" />} Criar módulo
          </button>
        </div>
      </form>
    </div>
  );
}

export default function ModulesAdminPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [modules, setModules] = useState(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/sectors/admin/overview").then((r) => setModules(r.data)).catch(() => setError("Não foi possível carregar os módulos."));
  }, []);

  function created(code) {
    setCreating(false);
    notifySectorsChanged();
    toast({ message: "Módulo criado. Agora configure o catálogo, o formulário e a equipe.", type: "success" });
    navigate(sectorPath(code, "/configuracoes"));
  }

  return (
    <main className="space-y-5 px-4 py-8 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400"><Blocks size={18} /></div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Módulos</h1>
            <p className="text-xs text-slate-500 dark:text-gray-400">Setores que recebem solicitações pelo sistema, cada um com fluxo, formulário e equipe próprios.</p>
          </div>
        </div>
        <button className="btn-primary px-4 py-2 text-sm" onClick={() => setCreating(true)}><Plus size={15} /> Novo módulo</button>
      </div>

      <Alert message={error} />
      {!modules && !error && <div className="flex justify-center py-16"><Spinner className="h-7 w-7" /></div>}
      {modules?.length === 0 && <EmptyState icon={Blocks} title="Nenhum módulo ainda" description="Crie o primeiro módulo para um setor começar a receber solicitações." />}

      {modules?.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {modules.map((m) => (
            <Link key={m.code} to={sectorPath(m.code, "/configuracoes")} className={`card group flex items-start gap-3 p-4 transition hover:border-brand-300 dark:hover:border-brand-700 ${m.active ? "" : "opacity-60"}`}>
              <SectorBadge icon={m.icon} color={m.color} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold text-slate-900 dark:text-gray-100">{m.name}</span>
                  {!m.active && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-gray-800 dark:text-gray-400">Inativo</span>}
                </div>
                <p className="font-mono text-[11px] text-slate-400">{m.code} · {m.prefix}</p>
                {m.department ? (
                  <p className="truncate text-xs text-slate-500 dark:text-gray-400">Gestor: chefe de {m.department.name}</p>
                ) : (
                  <p className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400"><AlertTriangle size={12} /> Sem departamento: a equipe configura</p>
                )}
                <div className="flex gap-3 text-xs text-slate-500 dark:text-gray-400">
                  <span className="flex items-center gap-1"><Users size={12} /> {m.members} na equipe</span>
                  <span className="flex items-center gap-1"><Inbox size={12} /> {m.openRequests} em aberto</span>
                </div>
              </div>
              <ChevronRight size={16} className="mt-1 shrink-0 text-slate-300 transition group-hover:text-brand-500" />
            </Link>
          ))}
        </div>
      )}

      {creating && <CreateModuleModal onClose={() => setCreating(false)} onCreated={created} />}
    </main>
  );
}
