import { useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Eye, EyeOff, ImageOff, Palette, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Alert, Spinner } from "../../components/ui";
import { SectorLoading, isSectorStaff, useSectorConfig } from "./sectorUtils";

// Catálogo do setor (vitrine de materiais): a própria equipe mantém nomes, medidas, fotos e a
// ordem de exibição. O ADMIN da GTI vê, mas não altera.

function TypeModal({ code, type, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: type?.name ?? "", specs: type?.specs ?? "", requiresQuantity: type?.requiresQuantity ?? false });
  const [photo, setPhoto] = useState(type?.photo ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef(null);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = { name: form.name.trim(), specs: form.specs.trim() || null, requiresQuantity: form.requiresQuantity };
      if (type) await api.patch(`/sectors/${code}/types/${type.id}`, body);
      else await api.post(`/sectors/${code}/types`, body);
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível salvar.");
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={save} className="card max-h-[92vh] w-full max-w-md space-y-5 overflow-y-auto p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-600 dark:bg-brand-900/40"><Palette size={20} /></span>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">{type ? "Editar material" : "Novo material"}</h3>
        </div>
        <Alert message={error} />
        <div>
          <label className="field-label">Nome *</label>
          <input className="field-input" value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
        </div>
        <div>
          <label className="field-label">Medidas / observação</label>
          <input className="field-input" value={form.specs} maxLength={500} placeholder="Ex.: 90 x 120 cm" onChange={(e) => setForm({ ...form, specs: e.target.value })} />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-200">
          <input type="checkbox" checked={form.requiresQuantity} onChange={(e) => setForm({ ...form, requiresQuantity: e.target.checked })} />
          Material impresso (pergunta a quantidade)
        </label>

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
        ) : <p className="text-xs text-slate-400">Depois de salvar, edite o material para enviar a foto de exemplo.</p>}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Fechar</button>
          <button className="btn-primary" disabled={busy || form.name.trim().length < 2}>{busy && <Spinner className="h-4 w-4 text-white" />} Salvar</button>
        </div>
      </form>
    </div>
  );
}

export default function CatalogPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const staff = isSectorStaff(user, code);
  const { config, error, reload } = useSectorConfig(code, { all: true });
  const [editing, setEditing] = useState(null); // null | "new" | tipo

  if (!config) return <SectorLoading error={error} />;
  const types = config.types;

  const act = async (fn, fail) => {
    try { await fn(); await reload(); } catch (err) { toast({ message: err.response?.data?.error || fail, type: "error" }); }
  };
  const move = (i, dir) => {
    const ids = types.map((t) => t.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    return act(() => api.patch(`/sectors/${code}/types/reorder`, { ids }), "Não foi possível reordenar.");
  };
  const remove = (t) => {
    if (!window.confirm(`Remover "${t.name}" do catálogo? Se já houver pedidos, ele só será desativado.`)) return;
    return act(async () => {
      const { data } = await api.delete(`/sectors/${code}/types/${t.id}`);
      if (data.deactivated) toast({ message: "O material já tem pedidos, então foi apenas desativado.", type: "info" });
    }, "Não foi possível remover.");
  };

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Materiais · {config.name}</h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-500">Catálogo exibido a quem abre um chamado. Itens desativados ficam ocultos, mas o histórico é mantido.</p>
        </div>
        {staff && <button className="btn-primary px-4 py-2 text-sm" onClick={() => setEditing("new")}><Plus size={15} /> Novo material</button>}
      </div>

      <div className="card motion-stagger divide-y divide-slate-100 dark:divide-gray-800">
        {types.map((t, i) => (
          <div key={t.id} className={`flex items-center gap-3 px-4 py-3 ${t.active ? "" : "opacity-50"}`}>
            {t.photo ? <img src={t.photo} alt="" loading="lazy" className="h-14 w-20 shrink-0 rounded-lg object-cover" /> : <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-300 dark:bg-gray-800"><ImageOff size={18} /></div>}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-slate-800 dark:text-gray-100">{t.name} {!t.active && <span className="ml-1 text-xs font-normal text-slate-400">(inativo)</span>}</div>
              <div className="truncate text-xs text-slate-500 dark:text-gray-400">{t.specs || "—"}{t.requiresQuantity ? " · impresso" : ""}</div>
            </div>
            {staff && (
              <div className="flex items-center gap-1 text-slate-400">
                <button className="rounded p-1.5 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-white/10" disabled={i === 0} onClick={() => move(i, -1)} title="Subir"><ArrowUp size={15} /></button>
                <button className="rounded p-1.5 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-white/10" disabled={i === types.length - 1} onClick={() => move(i, 1)} title="Descer"><ArrowDown size={15} /></button>
                <button className="rounded p-1.5 hover:bg-slate-100 dark:hover:bg-white/10" title={t.active ? "Desativar" : "Ativar"} onClick={() => act(() => api.patch(`/sectors/${code}/types/${t.id}`, { active: !t.active }), "Não foi possível alterar.")}>{t.active ? <Eye size={15} /> : <EyeOff size={15} />}</button>
                <button className="rounded p-1.5 hover:bg-slate-100 dark:hover:bg-white/10" title="Editar" onClick={() => setEditing(t)}><Pencil size={15} /></button>
                <button className="rounded p-1.5 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20" title="Remover" onClick={() => remove(t)}><Trash2 size={15} /></button>
              </div>
            )}
          </div>
        ))}
      </div>

      {editing && (
        <TypeModal code={code} type={editing === "new" ? null : editing} onClose={() => { setEditing(null); reload(); }} onSaved={() => { setEditing(null); reload(); }} />
      )}
      </main>
    </div>
  );
}
