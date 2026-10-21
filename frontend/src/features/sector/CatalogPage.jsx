import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Eye, EyeOff, FolderPlus, ImageOff, Palette, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Alert, Spinner } from "../../components/ui";
import FieldsEditor, { cleanFields, withIds } from "./FieldsEditor";
import { PRIORITIES } from "./badges";
import { SectorLoading, canManageSector, useSectorConfig } from "./sectorUtils";
import backdropClose from "../../lib/backdropClose";

// Catálogo do módulo: categorias e, dentro delas, as subcategorias (o que se pode pedir), cada uma
// com foto de exemplo, orientações e campos próprios. Só o gestor altera; equipe e supervisão veem.

const IconBtn = ({ title, onClick, disabled, danger, children }) => (
  <button type="button" title={title} aria-label={title} disabled={disabled} onClick={onClick}
    className={`rounded p-1.5 text-slate-400 transition disabled:opacity-30 ${danger ? "hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20" : "hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"}`}>
    {children}
  </button>
);

function Modal({ title, icon: Icon = Palette, wide, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" {...backdropClose(onClose, { keep: true })}>
      <div className={`card max-h-[92vh] w-full space-y-5 overflow-y-auto p-6 ${wide ? "max-w-3xl" : "max-w-md"}`}>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-600 dark:bg-brand-900/40"><Icon size={20} /></span>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">{title}</h3>
        </div>
        {children}
      </div>
    </div>
  );
}

function CategoryModal({ code, category, onClose, onSaved }) {
  const [form, setForm] = useState({ name: category?.name ?? "", description: category?.description ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const body = { name: form.name.trim(), description: form.description.trim() || null };
      if (category) await api.patch(`/sectors/${code}/categories/${category.id}`, body);
      else await api.post(`/sectors/${code}/categories`, body);
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={category ? "Editar categoria" : "Nova categoria"} icon={FolderPlus} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Alert message={error} />
        <div>
          <label className="field-label">Nome *</label>
          <input className="field-input" value={form.name} maxLength={80} autoFocus placeholder="Ex.: Impressos" onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className="field-label">Descrição</label>
          <input className="field-input" value={form.description} maxLength={300} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={busy || form.name.trim().length < 2}>{busy && <Spinner className="h-4 w-4 text-white" />} Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

function TypeModal({ code, config, type, categoryId, onClose, onSaved }) {
  const toast = useToast();
  const item = config.settings.itemLabel;
  const [form, setForm] = useState({
    name: type?.name ?? "", specs: type?.specs ?? "", instructions: type?.instructions ?? "", categoryId: type?.categoryId ?? categoryId,
    slaHours: type?.slaHours ?? "", priority: type?.priority ?? "MEDIUM", defaultAssigneeId: type?.defaultAssigneeId ?? "",
    requiresApproval: !!type?.requiresApproval, dualApproval: !!type?.dualApproval,
  });
  const [fields, setFields] = useState(() => withIds(type?.fields));
  const [usage, setUsage] = useState({});
  const [photo, setPhoto] = useState(type?.photo ?? null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState([]);
  const input = useRef(null);

  const [team, setTeam] = useState([]);
  useEffect(() => { api.get(`/sectors/${code}/team`).then((r) => setTeam(r.data)).catch(() => {}); }, [code]);

  useEffect(() => {
    if (type) api.get(`/sectors/${code}/types/${type.id}/usage`).then((r) => setUsage(r.data.usage)).catch(() => {});
  }, [code, type]);

  // Campos próprios não podem repetir identificador nem campo especial dos campos gerais
  const general = config.formFields ?? [];
  const reservedKeys = useMemo(() => new Set(general.map((f) => f.key)), [general]);
  const takenSemantic = useMemo(() => general.filter((f) => f.semantic && !f.archived).map((f) => f.semantic), [general]);

  async function save(e) {
    e.preventDefault();
    setBusy(true); setErrors([]);
    try {
      const body = {
        categoryId: Number(form.categoryId), name: form.name.trim(), specs: form.specs.trim() || null,
        instructions: form.instructions.trim() || null, fields: cleanFields(fields),
        slaHours: form.slaHours === "" ? null : Number(form.slaHours), priority: form.priority,
        defaultAssigneeId: form.defaultAssigneeId ? Number(form.defaultAssigneeId) : null,
        requiresApproval: form.requiresApproval, dualApproval: form.requiresApproval && form.dualApproval,
      };
      const { data } = type ? await api.patch(`/sectors/${code}/types/${type.id}`, body) : await api.post(`/sectors/${code}/types`, body);
      if (data.archived?.length) toast({ message: `Arquivados (tinham respostas): ${data.archived.join(", ")}.`, type: "info" });
      onSaved();
    } catch (err) {
      setErrors(err.response?.data?.errors ?? [err.response?.data?.error || "Não foi possível salvar."]);
    } finally {
      setBusy(false);
    }
  }

  async function sendPhoto(file) {
    if (!file) return;
    const body = new FormData();
    body.append("photo", file);
    try {
      const { data } = await api.post(`/sectors/${code}/types/${type.id}/photo`, body);
      setPhoto(data.photo);
      toast({ message: "Foto atualizada.", type: "success" });
    } catch (err) {
      toast({ message: err.response?.data?.error || "Envie uma imagem JPG, PNG ou WebP de até 8 MB.", type: "error" });
    }
  }

  async function removePhoto() {
    await api.delete(`/sectors/${code}/types/${type.id}/photo`);
    setPhoto(null);
  }

  return (
    <Modal title={type ? `Editar ${item}` : `Novo ${item}`} wide onClose={onClose}>
      <form onSubmit={save} className="space-y-5">
        {errors.length > 0 && <Alert message={errors.join(" · ")} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="field-label">Nome *</label>
            <input className="field-input" value={form.name} maxLength={120} autoFocus onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="field-label">Categoria *</label>
            <select className="field-input" value={form.categoryId ?? ""} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              {config.categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.active ? "" : " (inativa)"}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="field-label">Medidas / observação</label>
            <input className="field-input" value={form.specs} maxLength={500} placeholder="Aparece abaixo do nome. Ex.: 90 x 120 cm" onChange={(e) => setForm({ ...form, specs: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="field-label">Orientações a quem pede</label>
            <textarea className="field-input resize-none" rows={3} maxLength={2000} value={form.instructions} placeholder="Mostradas ao escolher este item. Ex.: anexe a minuta do contrato." onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
          </div>
        </div>

        <div className="grid gap-3 border-t border-slate-100 pt-4 dark:border-gray-700 sm:grid-cols-3">
          <div>
            <label className="field-label">SLA (horas)</label>
            <input type="number" min={1} max={8760} className="field-input" value={form.slaHours} placeholder="Sem SLA" onChange={(e) => setForm({ ...form, slaHours: e.target.value })} />
            <p className="mt-1 text-[11px] text-slate-400">Prazo de atendimento a partir da abertura. Ex.: 48 = 2 dias.</p>
          </div>
          <div>
            <label className="field-label">Prioridade inicial</label>
            <select className="field-input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              {PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
            <p className="mt-1 text-[11px] text-slate-400">A equipe pode mudar em cada solicitação.</p>
          </div>
          <div>
            <label className="field-label">Responsável padrão</label>
            <select className="field-input" value={form.defaultAssigneeId} onChange={(e) => setForm({ ...form, defaultAssigneeId: e.target.value })}>
              <option value="">Ninguém (a equipe assume)</option>
              {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <p className="mt-1 text-[11px] text-slate-400">Já recebe a solicitação ao ser aberta.</p>
          </div>
        </div>

        <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-gray-800/50">
          <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-gray-200">
            <input type="checkbox" className="mt-0.5" checked={form.requiresApproval} onChange={(e) => setForm({ ...form, requiresApproval: e.target.checked, dualApproval: e.target.checked && form.dualApproval })} />
            <span>Exige aprovação do chefe de quem pede
              <span className="block text-xs text-slate-500 dark:text-gray-400">A equipe só começa depois que o chefe do departamento do solicitante aprovar. Se o departamento não tiver chefe, a etapa é pulada.</span>
            </span>
          </label>
          <label className={`flex items-start gap-2 pl-6 text-sm ${form.requiresApproval ? "text-slate-700 dark:text-gray-200" : "text-slate-400"}`}>
            <input type="checkbox" className="mt-0.5" disabled={!form.requiresApproval} checked={form.dualApproval} onChange={(e) => setForm({ ...form, dualApproval: e.target.checked })} />
            <span>Aprovação dupla
              <span className="block text-xs text-slate-500 dark:text-gray-400">Depois do chefe de quem pede, o gestor do módulo também aprova.</span>
            </span>
          </label>
        </div>

        {type ? (
          <div>
            <label className="field-label">Foto de exemplo</label>
            <div className="flex items-center gap-3">
              {photo ? <img src={photo} alt="" className="h-20 w-28 rounded-lg object-cover" /> : <div className="flex h-20 w-28 items-center justify-center rounded-lg bg-slate-100 text-slate-300 dark:bg-gray-800"><ImageOff size={22} /></div>}
              <div className="flex flex-col gap-1.5">
                <button type="button" className="btn-secondary !py-1.5" onClick={() => input.current?.click()}><Upload size={14} /> Enviar foto</button>
                {photo && <button type="button" className="text-xs text-red-500 hover:underline" onClick={removePhoto}>Remover foto</button>}
              </div>
              <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { sendPhoto(e.target.files[0]); e.target.value = ""; }} />
            </div>
          </div>
        ) : <p className="text-xs text-slate-400">Depois de salvar, edite o {item} para enviar a foto de exemplo.</p>}

        <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-gray-700">
          <div>
            <h4 className="text-sm font-semibold text-slate-700 dark:text-gray-200">Campos próprios</h4>
            <p className="text-xs text-slate-500 dark:text-gray-400">Pedidos só para este {item}, antes dos campos gerais do formulário (Configurações › Formulário).</p>
          </div>
          <FieldsEditor fields={fields} onChange={setFields} usage={usage} reservedKeys={reservedKeys} takenSemantic={takenSemantic} />
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Fechar</button>
          <button className="btn-primary" disabled={busy || form.name.trim().length < 2 || !form.categoryId}>{busy && <Spinner className="h-4 w-4 text-white" />} Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

// `embedded`: aba da tela de configuração (sem a moldura de página); `onChanged` avisa a página-mãe
export default function CatalogPage({ embedded = false, onChanged }) {
  const { code } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const canEdit = canManageSector(user, code);
  const { config, error, reload } = useSectorConfig(code, { all: true });
  const [editingType, setEditingType] = useState(null); // null | { type } | { categoryId }
  const [editingCategory, setEditingCategory] = useState(null); // null | "new" | categoria

  if (!config) return <SectorLoading error={error} />;
  const { types, categories, settings } = config;
  const item = settings.itemLabel;

  const act = async (fn, fail) => {
    try { await fn(); await reload(); onChanged?.(); } catch (err) { toast({ message: err.response?.data?.error || fail, type: "error" }); }
  };

  // A ordem das subcategorias é uma só no módulo: trocar com a vizinha da mesma categoria
  const moveType = (t, dir) => {
    const ids = types.map((x) => x.id);
    const same = types.filter((x) => x.categoryId === t.categoryId);
    const neighbor = same[same.findIndex((x) => x.id === t.id) + dir];
    const a = ids.indexOf(t.id);
    const b = ids.indexOf(neighbor.id);
    [ids[a], ids[b]] = [ids[b], ids[a]];
    return act(() => api.patch(`/sectors/${code}/types/reorder`, { ids }), "Não foi possível reordenar.");
  };
  const moveCategory = (i, dir) => {
    const ids = categories.map((c) => c.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    return act(() => api.patch(`/sectors/${code}/categories/reorder`, { ids }), "Não foi possível reordenar.");
  };
  const removeType = (t) => {
    if (!window.confirm(`Remover "${t.name}" do catálogo? Se já houver pedidos, ele só será desativado.`)) return;
    return act(async () => {
      const { data } = await api.delete(`/sectors/${code}/types/${t.id}`);
      if (data.deactivated) toast({ message: `Este ${item} já tem pedidos, então foi apenas desativado.`, type: "info" });
    }, "Não foi possível remover.");
  };
  const removeCategory = (c) => {
    if (!window.confirm(`Remover a categoria "${c.name}"?`)) return;
    return act(async () => {
      const { data } = await api.delete(`/sectors/${code}/categories/${c.id}`);
      if (data.deactivated) toast({ message: "A categoria já tem pedidos, então foi apenas desativada.", type: "info" });
    }, "Não foi possível remover.");
  };

  const groups = [
    ...categories.map((c) => ({ category: c, items: types.filter((t) => t.categoryId === c.id) })),
    ...(types.some((t) => !categories.some((c) => c.id === t.categoryId)) ? [{ category: null, items: types.filter((t) => !categories.some((c) => c.id === t.categoryId)) }] : []),
  ];
  const done = () => { setEditingType(null); setEditingCategory(null); reload(); onChanged?.(); };

  return (
    <div className={embedded ? "" : "min-h-screen bg-canvas dark:bg-gray-950"}>
      <main className={embedded ? "space-y-4" : "space-y-4 p-4 md:p-6"}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {!embedded && <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">{settings.catalogLabel} · {config.name}</h1>}
            <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-500">Categorias e o que se pode pedir em cada uma. Itens desativados ficam ocultos, mas o histórico é mantido.</p>
          </div>
          {canEdit && <button className="btn-primary px-4 py-2 text-sm" onClick={() => setEditingCategory("new")}><FolderPlus size={15} /> Nova categoria</button>}
        </div>

        {groups.map(({ category: c, items }, ci) => (
          <section key={c?.id ?? "none"} className={`card overflow-hidden ${c && !c.active ? "opacity-60" : ""}`} aria-label={c?.name ?? "Sem categoria"}>
            <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 dark:border-gray-800 dark:bg-gray-800/30">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-semibold text-slate-800 dark:text-gray-100">{c?.name ?? "Sem categoria"} {c && !c.active && <span className="ml-1 text-xs font-normal text-slate-400">(inativa)</span>}</h2>
                {c?.description && <p className="truncate text-xs text-slate-500 dark:text-gray-400">{c.description}</p>}
              </div>
              {canEdit && c && (
                <div className="flex items-center">
                  <IconBtn title="Subir categoria" disabled={ci === 0} onClick={() => moveCategory(ci, -1)}><ArrowUp size={15} /></IconBtn>
                  <IconBtn title="Descer categoria" disabled={ci === categories.length - 1} onClick={() => moveCategory(ci, 1)}><ArrowDown size={15} /></IconBtn>
                  <IconBtn title={c.active ? "Desativar categoria" : "Ativar categoria"} onClick={() => act(() => api.patch(`/sectors/${code}/categories/${c.id}`, { active: !c.active }), "Não foi possível alterar.")}>{c.active ? <Eye size={15} /> : <EyeOff size={15} />}</IconBtn>
                  <IconBtn title="Editar categoria" onClick={() => setEditingCategory(c)}><Pencil size={15} /></IconBtn>
                  <IconBtn title="Remover categoria" danger onClick={() => removeCategory(c)}><Trash2 size={15} /></IconBtn>
                  <button type="button" className="btn-secondary ml-1 !px-2.5 !py-1 text-xs" onClick={() => setEditingType({ categoryId: c.id })}><Plus size={13} /> Novo {item}</button>
                </div>
              )}
            </header>
            <div className="divide-y divide-slate-100 dark:divide-gray-800">
              {items.length === 0 && <p className="px-4 py-4 text-sm text-slate-400">Nenhum {item} nesta categoria.</p>}
              {items.map((t, i) => (
                <div key={t.id} className={`flex items-center gap-3 px-4 py-3 ${t.active ? "" : "opacity-50"}`}>
                  {t.photo ? <img src={t.photo} alt="" loading="lazy" className="h-14 w-20 shrink-0 rounded-lg object-cover" /> : <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-300 dark:bg-gray-800"><ImageOff size={18} /></div>}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-slate-800 dark:text-gray-100">{t.name} {!t.active && <span className="ml-1 text-xs font-normal text-slate-400">(inativo)</span>}</div>
                    <div className="truncate text-xs text-slate-500 dark:text-gray-400">
                      {[t.specs, (t.fields ?? []).filter((f) => !f.archived).length ? `${t.fields.filter((f) => !f.archived).length} campo(s) próprio(s)` : null, t.instructions ? "com orientações" : null].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </div>
                  {canEdit && (
                    <div className="flex items-center">
                      <IconBtn title="Subir" disabled={i === 0} onClick={() => moveType(t, -1)}><ArrowUp size={15} /></IconBtn>
                      <IconBtn title="Descer" disabled={i === items.length - 1} onClick={() => moveType(t, 1)}><ArrowDown size={15} /></IconBtn>
                      <IconBtn title={t.active ? "Desativar" : "Ativar"} onClick={() => act(() => api.patch(`/sectors/${code}/types/${t.id}`, { active: !t.active }), "Não foi possível alterar.")}>{t.active ? <Eye size={15} /> : <EyeOff size={15} />}</IconBtn>
                      <IconBtn title="Editar" onClick={() => setEditingType({ type: t })}><Pencil size={15} /></IconBtn>
                      <IconBtn title="Remover" danger onClick={() => removeType(t)}><Trash2 size={15} /></IconBtn>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}

        {editingCategory && <CategoryModal code={code} category={editingCategory === "new" ? null : editingCategory} onClose={() => setEditingCategory(null)} onSaved={done} />}
        {editingType && (
          <TypeModal code={code} config={config} type={editingType.type ?? null} categoryId={editingType.categoryId ?? categories[0]?.id} onClose={done} onSaved={done} />
        )}
      </main>
    </div>
  );
}
