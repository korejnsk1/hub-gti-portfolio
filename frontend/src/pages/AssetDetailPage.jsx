import { useEffect, useState, useCallback, useRef } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Spinner } from "../components/ui";
import { SetorPicker, ResponsavelPicker } from "../components/LocationPickers";
import { OS_STATUS_LABEL, OS_STATUS_STYLE } from "../lib/osConstants";
import {
  ArrowLeft, ChevronRight, Monitor, Edit2, Check, X, Trash2,
  AlertTriangle, MapPin, User, Clock, Plus, Minus, History,
  ClipboardList, ExternalLink, Image as ImageIcon, Package, Flag,
} from "lucide-react";

// Mesma chave usada por AssetsPage.jsx pra lembrar a posição navegada no catálogo
const NAV_STORAGE_KEY = "hd_ativos_nav";

const STATUS_LABEL = {
  ATIVO:      "Ativo",
  INATIVO:    "Inativo",
  MANUTENCAO: "Em Manutenção",
  RECOLHIDO:  "Recolhido",
};
const STATUS_STYLE = {
  ATIVO:      "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  INATIVO:    "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400",
  MANUTENCAO: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  RECOLHIDO:  "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400",
};
const STATUS_OPTIONS = ["ATIVO", "INATIVO", "MANUTENCAO", "RECOLHIDO"];

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function InfoRow({ label, value }) {
  return (
    <div>
      <div className="text-xs text-slate-400 dark:text-gray-500 mb-0.5">{label}</div>
      <div className="text-sm text-slate-800 dark:text-gray-100">{value || "—"}</div>
    </div>
  );
}

function fmtAttrValue(field, val) {
  if (val === undefined || val === null || val === "") return null;
  if (field.type === "checkbox") return val ? "Sim" : "Não";
  if (field.type === "multiselect") return Array.isArray(val) ? val.join(", ") : val;
  if (field.type === "image") return null; // renderizado à parte
  return String(val);
}

// ── Campo dinâmico do formulário de especificações (conforme fields da subcategoria) ──
function DynamicField({ field, value, onChange }) {
  const cls = "field-input text-sm";
  const val = value ?? "";
  const [imgErr, setImgErr] = useState("");
  // Sugestões de autopreenchimento: valores já digitados nesse mesmo campo (por chave,
  // ex: "marca") em QUALQUER subcategoria — evita redigitar "DELL" toda vez.
  const [suggestions, setSuggestions] = useState([]);
  useEffect(() => {
    if (field.type !== "text") return;
    api.get("/assets/attribute-suggestions", { params: { key: field.key } })
      .then((res) => setSuggestions(res.data))
      .catch(() => {});
  }, [field.key, field.type]);

  function handleImageFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setImgErr("Imagem muito grande. Máximo 2 MB."); return; }
    setImgErr("");
    const reader = new FileReader();
    reader.onload = (ev) => onChange(ev.target.result);
    reader.readAsDataURL(file);
  }

  if (field.type === "image") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        {val ? (
          <div className="relative inline-block">
            <img src={val} alt={field.label} className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
            <button type="button" onClick={() => onChange("")}
              className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition">
              <X size={12} />
            </button>
          </div>
        ) : (
          <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 py-4 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
            <ImageIcon size={18} />
            <span className="text-xs">Selecionar imagem</span>
            <input type="file" accept="image/*" className="sr-only" onChange={handleImageFile} />
          </label>
        )}
        {imgErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{imgErr}</p>}
      </div>
    );
  }

  if (field.type === "textarea") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <textarea rows={2} value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={`${cls} resize-none`} />
      </div>
    );
  }

  if (field.type === "checkbox") {
    return (
      <div className="flex items-center gap-2">
        <input type="checkbox" checked={!!val} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded" />
        <label className="text-sm text-slate-700 dark:text-gray-300">{field.label}{field.required && " *"}</label>
      </div>
    );
  }

  if (field.type === "select") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <select value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls}>
          <option value="">Selecione...</option>
          {(field.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    );
  }

  if (field.type === "multiselect") {
    const arr = Array.isArray(val) ? val : [];
    function toggle(o) {
      onChange(arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o]);
    }
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <div className="flex flex-wrap gap-1.5">
          {(field.options || []).map((o) => (
            <button key={o} type="button" onClick={() => toggle(o)}
              className={`text-xs rounded-full px-2.5 py-1 font-medium transition border ${
                arr.includes(o)
                  ? "bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 border-brand-300 dark:border-brand-700"
                  : "bg-white dark:bg-gray-900 text-slate-500 dark:text-gray-400 border-slate-200 dark:border-gray-700"
              }`}>
              {o}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const inputType = field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "datetime" ? "datetime-local" : "text";
  const listId = field.type === "text" ? `dyn-suggest-${field.key}` : undefined;
  return (
    <div>
      <label className="field-label">{field.label}{field.required && " *"}</label>
      <input
        type={inputType} value={val} onChange={(e) => onChange(e.target.value)}
        required={field.required} className={cls}
        list={suggestions.length > 0 ? listId : undefined}
      />
      {listId && suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions.map((s) => <option key={s} value={s} />)}
        </datalist>
      )}
    </div>
  );
}

// ── Modal de movimentação (nova alocação) ─────────────────────────────────────
function AllocateModal({ asset, onClose, onSaved }) {
  const [form, setForm] = useState({
    setor:       asset.setor       || "",
    responsavel: asset.responsavel || "",
    status:      asset.status,
    notes:       "",
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState("");

  function set(k, v) { setForm((p) => ({ ...p, [k]: v })); }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true); setErr("");
    try {
      const res = await api.post(`/assets/${asset.id}/allocate`, {
        setor:       form.setor       || null,
        responsavel: form.responsavel || null,
        status:      form.status,
        notes:       form.notes       || null,
      });
      onSaved(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao registrar movimentação");
    } finally { setSaving(false); }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600">
            <History size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Registrar Movimentação</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 font-mono">{[asset.tombo, asset.hostname].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="field-label">Status</label>
            <select value={form.status} onChange={(e) => set("status", e.target.value)} className="field-input text-sm">
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </div>
          <SetorPicker label="Setor de destino" value={form.setor} onChange={(v) => set("setor", v)} />
          <ResponsavelPicker value={form.responsavel} onChange={(v) => set("responsavel", v)} />
          <div>
            <label className="field-label">Observação</label>
            <textarea rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)}
              placeholder="Motivo da movimentação, condições do equipamento..."
              className="field-input text-sm resize-none" />
          </div>

          {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button
              type="submit" disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
            >
              {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />}
              Registrar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Vincular ao Estoque ────────────────────────────────────────────────────────
// Um ativo do Parqueamento pode virar um item buscável no Estoque (ex: pra ser
// vinculado a uma OS de Evento) de duas formas: vinculando a um InventoryItem já
// existente, ou criando um novo (1 unidade, nomeado como o ativo). Antes, só dava pra
// fazer isso na hora do cadastro em lote (availableInStock em AssetsPage.jsx) — este
// modal cobre o caso de um ativo que já existe.
function LinkInventoryModal({ asset, onClose, onSaved }) {
  const [mode, setMode]         = useState("existing");
  const [search, setSearch]     = useState("");
  const [results, setResults]   = useState([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState(null);
  const [saving, setSaving]     = useState(false);
  const [err, setErr]           = useState("");

  useEffect(() => {
    if (mode !== "existing" || !search.trim()) { setResults([]); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/inventory", { params: { search, status: "ATIVO", limit: 20 } });
        setResults(res.data.items ?? []);
      } catch {} finally { setSearching(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [search, mode]);

  async function linkExisting() {
    if (!selected) return;
    setSaving(true); setErr("");
    try {
      const res = await api.patch(`/assets/${asset.id}`, { inventoryItemId: selected.id });
      onSaved(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao vincular ao item de estoque");
    } finally { setSaving(false); }
  }

  async function createNew() {
    setSaving(true); setErr("");
    try {
      const res = await api.post(`/assets/${asset.id}/inventory-item`);
      onSaved(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao disponibilizar no estoque");
    } finally { setSaving(false); }
  }

  const suggestedName = asset.hostname || asset.subcategory?.name || asset.tombo || `Ativo #${asset.id}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600">
            <Package size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Vincular ao Estoque</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 font-mono">{[asset.tombo, asset.hostname].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        <div className="flex rounded-lg border border-slate-200 dark:border-gray-700 p-0.5 text-xs">
          <button
            type="button" onClick={() => { setMode("existing"); setErr(""); }}
            className={`flex-1 rounded-md py-1.5 font-medium transition ${mode === "existing" ? "bg-brand-600 text-white" : "text-slate-500 dark:text-gray-400"}`}
          >
            Item já existente
          </button>
          <button
            type="button" onClick={() => { setMode("new"); setErr(""); }}
            className={`flex-1 rounded-md py-1.5 font-medium transition ${mode === "new" ? "bg-brand-600 text-white" : "text-slate-500 dark:text-gray-400"}`}
          >
            Criar novo item
          </button>
        </div>

        {mode === "existing" ? (
          <div className="space-y-2">
            {selected ? (
              <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-2 text-sm">
                <span className="text-slate-700 dark:text-gray-200">{selected.name}</span>
                <button type="button" onClick={() => setSelected(null)} className="text-slate-400 hover:text-red-500 transition"><X size={14} /></button>
              </div>
            ) : (
              <div className="relative">
                <input
                  type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar item do estoque..." className="field-input text-sm"
                />
                {searching && <Spinner className="h-3.5 w-3.5 absolute right-2.5 top-2.5" />}
                {results.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg">
                    {results.map((r) => (
                      <button
                        key={r.id} type="button" onClick={() => { setSelected(r); setSearch(""); setResults([]); }}
                        className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-gray-800 text-left transition"
                      >
                        <span className="text-slate-700 dark:text-gray-200">{r.name}</span>
                        <span className="text-xs text-slate-400 shrink-0 ml-2">{r.quantity} {r.unitMeasure}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-600 dark:text-gray-300">
            Cria um novo item de estoque chamado <span className="font-medium">"{suggestedName}"</span>, com 1 unidade,
            vinculado a este ativo — assim ele passa a poder ser encontrado pelo nome ao buscar itens do estoque
            (ex: ao vincular itens a uma OS de Evento).
          </p>
        )}

        {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex gap-2 justify-end pt-1">
          <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            type="button" onClick={mode === "existing" ? linkExisting : createNew}
            disabled={saving || (mode === "existing" && !selected)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
          >
            {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />}
            {mode === "existing" ? "Vincular" : "Disponibilizar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Modal de exclusão ─────────────────────────────────────────────────────────
function DeleteModal({ asset, onClose, onDeleted }) {
  const [deleting, setDeleting] = useState(false);
  async function confirm() {
    setDeleting(true);
    try { await api.delete(`/assets/${asset.id}`); onDeleted(); }
    catch { setDeleting(false); }
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600"><Trash2 size={20} /></span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Excluir Ativo</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400">Esta ação não pode ser desfeita.</p>
          </div>
        </div>
        <p className="text-sm text-slate-700 dark:text-gray-300">
          Excluir <span className="font-mono font-medium">{asset.tombo ?? asset.hostname}</span>? Todo o histórico será removido.
        </p>
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            onClick={confirm} disabled={deleting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
          >
            {deleting ? <Spinner className="h-4 w-4" /> : <Trash2 size={14} />}
            Excluir
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Lightbox com zoom dinâmico e ajustável (100–200%) ─────────────────────────
const ZOOM_MIN = 100;
const ZOOM_MAX = 200;
const ZOOM_STEP = 10;

function Lightbox({ image, onClose }) {
  const [zoom, setZoom] = useState(ZOOM_MIN);
  const scrollRef = useRef(null);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Escape") onClose();
      else if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP));
      else if (e.key === "-" || e.key === "_") setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP));
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Listener nativo (não passivo) — o onWheel sintético do React é passivo por padrão,
  // então preventDefault() nele é ignorado e o scroll do navegador vaza por baixo do modal.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    function onWheel(e) {
      e.preventDefault();
      setZoom((z) => {
        const next = z + (e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
        return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
      });
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  if (!image) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition"
      >
        <X size={18} />
      </button>

      <div
        ref={scrollRef}
        className="max-h-[85vh] max-w-[95vw] overflow-auto rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={image.url}
          alt={image.alt || ""}
          draggable={false}
          className="block max-h-[85vh] max-w-[95vw] object-contain select-none"
          style={{ transform: `scale(${zoom / 100})`, transformOrigin: "center center", transition: "transform 0.12s ease" }}
        />
      </div>

      {image.alt && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 text-xs text-white/60 truncate max-w-xs text-center">
          {image.alt}
        </div>
      )}

      <div
        className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-full bg-white/10 backdrop-blur px-4 py-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}
          disabled={zoom <= ZOOM_MIN}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30 transition"
          title="Diminuir zoom"
        >
          <Minus size={14} />
        </button>
        <input
          type="range"
          min={ZOOM_MIN}
          max={ZOOM_MAX}
          step={ZOOM_STEP}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="w-28 accent-brand-500"
        />
        <button
          onClick={() => setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}
          disabled={zoom >= ZOOM_MAX}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30 transition"
          title="Aumentar zoom"
        >
          <Plus size={14} />
        </button>
        <span className="text-xs font-medium text-white/80 w-10 text-center tabular-nums">{zoom}%</span>
        {zoom !== ZOOM_MIN && (
          <button onClick={() => setZoom(ZOOM_MIN)} className="text-xs text-white/60 hover:text-white transition ml-1">
            Redefinir
          </button>
        )}
      </div>
    </div>
  );
}

// ── Campo de imagem para formulários dinâmicos de tipo de OS ──────────────────
function OsImageField({ label, required, value, onChange }) {
  const [imgErr, setImgErr] = useState("");

  function handleImageFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setImgErr("Imagem muito grande. Máximo 2 MB.");
      return;
    }
    setImgErr("");
    const reader = new FileReader();
    reader.onload = (ev) => onChange(ev.target.result);
    reader.readAsDataURL(file);
  }

  return (
    <div>
      <label className="field-label">{label}{required && " *"}</label>
      {value ? (
        <div className="relative inline-block">
          <img src={value} alt={label} className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
            title="Remover imagem"
          >
            <X size={12} />
          </button>
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 py-4 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
          <ImageIcon size={18} />
          <span className="text-xs">Selecionar imagem</span>
          <input type="file" accept="image/*" className="sr-only" onChange={handleImageFile} />
        </label>
      )}
      {imgErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{imgErr}</p>}
    </div>
  );
}

// ── Modal criar OS para este ativo ────────────────────────────────────────────
function CreateOsModal({ asset, types, onClose, onCreate }) {
  const [tipoId,   setTipoId]   = useState(types[0]?.id ?? "");
  const [formData, setFormData] = useState({});
  const [unitId,   setUnitId]   = useState("");
  const [units,    setUnits]    = useState([]);
  const [saving,   setSaving]   = useState(false);
  const [err,      setErr]      = useState("");

  useEffect(() => {
    api.get("/units").then((r) => setUnits(r.data)).catch(() => {});
  }, []);

  const selectedType = types.find((t) => t.id === Number(tipoId));
  const fields = selectedType?.fields ?? [];

  function setField(k, v) { setFormData((p) => ({ ...p, [k]: v })); }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true); setErr("");
    try {
      const res = await api.post("/work-orders", {
        tipoId:  Number(tipoId),
        formData,
        unitId:   unitId ? Number(unitId) : null,
        assetIds: [asset.id],
      });
      onCreate(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao criar OS");
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600">
            <ClipboardList size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Nova OS para este ativo</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 font-mono">{[asset.tombo, asset.hostname].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="field-label">Tipo *</label>
              <select value={tipoId} onChange={(e) => { setTipoId(e.target.value); setFormData({}); }}
                className="field-input" required>
                {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label">Núcleo responsável</label>
              <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className="field-input">
                <option value="">A definir</option>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          </div>

          {fields.map((field) => {
            const cls = "field-input text-sm";
            const val = formData[field.key] ?? "";
            if (field.type === "textarea") return (
              <div key={field.key}>
                <label className="field-label">{field.label}{field.required && " *"}</label>
                <textarea rows={3} value={val} onChange={(e) => setField(field.key, e.target.value)}
                  required={field.required} className={`${cls} resize-none`} />
              </div>
            );
            if (field.type === "select") return (
              <div key={field.key}>
                <label className="field-label">{field.label}{field.required && " *"}</label>
                <select value={val} onChange={(e) => setField(field.key, e.target.value)} required={field.required} className={cls}>
                  <option value="">Selecione...</option>
                  {(field.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            );
            if (field.type === "multiselect") {
              if (!field.options || field.options.length === 0) return (
                <div key={field.key}>
                  <label className="field-label">{field.label}{field.required && " *"}</label>
                  <p className="text-xs text-slate-400 dark:text-gray-500 italic">Nenhuma opção configurada para este campo.</p>
                </div>
              );
              const arr = Array.isArray(val) ? val : [];
              return (
                <div key={field.key}>
                  <label className="field-label">{field.label}{field.required && " *"}</label>
                  <div className="flex flex-col gap-1.5">
                    {field.options.map((opt) => {
                      const checked = arr.includes(opt);
                      return (
                        <label key={opt} className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm cursor-pointer transition ${
                          checked
                            ? "border-brand-400 dark:border-brand-600 bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300"
                            : "border-slate-200 dark:border-gray-700 text-slate-600 dark:text-gray-300"
                        }`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setField(field.key, checked ? arr.filter((o) => o !== opt) : [...arr, opt])}
                            className="h-3.5 w-3.5 rounded"
                          />
                          {opt}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            }
            if (field.type === "image") return (
              <OsImageField
                key={field.key}
                label={field.label}
                required={field.required}
                value={val}
                onChange={(v) => setField(field.key, v)}
              />
            );
            if (field.type === "checkbox") return (
              <div key={field.key} className="flex items-center gap-2 pt-1">
                <input type="checkbox" checked={!!val} onChange={(e) => setField(field.key, e.target.checked)} className="h-4 w-4 rounded" />
                <label className="text-sm text-slate-700 dark:text-gray-300">{field.label}</label>
              </div>
            );
            const inputType = field.type === "datetime" ? "datetime-local" : field.type === "date" ? "date" : field.type === "number" ? "number" : "text";
            return (
              <div key={field.key}>
                <label className="field-label">{field.label}{field.required && " *"}</label>
                <input type={inputType} value={val} onChange={(e) => setField(field.key, e.target.value)}
                  required={field.required} className={cls} />
              </div>
            );
          })}

          {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button type="submit" disabled={saving || !tipoId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60">
              {saving ? <Spinner className="h-4 w-4" /> : <Plus size={14} />}
              Criar OS
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function InputField({ label, value, onChange, required, placeholder }) {
  return (
    <div>
      <label className="field-label">{label}{required && " *"}</label>
      <input
        type="text" value={value ?? ""} onChange={(e) => onChange(e.target.value)}
        required={required} placeholder={placeholder}
        className="field-input text-sm"
      />
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function AssetDetailPage() {
  const { id }    = useParams();
  const nav       = useNavigate();
  const { user }  = useAuth();

  const [asset, setAsset]       = useState(null);
  const [loadErr, setLoadErr]   = useState(false);
  const [editing, setEditing]   = useState(false);
  const [editForm, setEditForm] = useState({});
  const [editAttrs, setEditAttrs] = useState({});
  const [saving, setSaving]     = useState(false);
  const [err, setErr]           = useState("");
  const [showAlloc,    setAlloc]    = useState(false);
  const [showDelete,   setDelete]   = useState(false);
  const [showLinkInventory, setLinkInventory] = useState(false);
  const [showCreateOs, setCreateOs] = useState(false);
  const [types,        setTypes]    = useState([]);
  const [allSubcategories, setAllSubcategories] = useState([]);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [lightbox, setLightbox] = useState(null);

  const isAdmin = user?.role === "ADMIN";

  const load = useCallback(async () => {
    setLoadErr(false);
    try {
      const [assetRes, typesRes] = await Promise.all([
        api.get(`/assets/${id}`),
        api.get("/work-order-types"),
      ]);
      setAsset(assetRes.data);
      setTypes(typesRes.data);
      // Grava a posição real deste item no catálogo, pra "Voltar" (AssetsPage.jsx) abrir
      // direto na subcategoria certa em vez de sempre reiniciar do topo.
      if (assetRes.data.subcategory) {
        sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify({
          dept: assetRes.data.subcategory.category?.department ?? null,
          cat:  assetRes.data.subcategory.category ?? null,
          sub:  assetRes.data.subcategory,
        }));
      }
    } catch { setLoadErr(true); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  function startEdit() {
    setEditForm({
      tombo:         asset.tombo,
      hostname:      asset.hostname,
      status:        asset.status,
      setor:         asset.setor           || "",
      responsavel:   asset.responsavel     || "",
      notes:         asset.notes           || "",
      subcategoryId: asset.subcategory?.id ?? "",
    });
    setEditAttrs(asset.attributes ?? {});
    setEditing(true);
    setErr("");
    if (allSubcategories.length === 0) {
      api.get("/asset-subcategories").then((r) => setAllSubcategories(r.data)).catch(() => {});
    }
  }

  function setEF(k, v) { setEditForm((p) => ({ ...p, [k]: v })); }
  function setAttr(k, v) { setEditAttrs((p) => ({ ...p, [k]: v })); }

  const editingSubcategory = allSubcategories.find((s) => s.id === Number(editForm.subcategoryId)) ?? asset?.subcategory;

  async function saveEdit() {
    setSaving(true); setErr("");
    try {
      const res = await api.patch(`/assets/${id}`, {
        tombo:         editForm.tombo       || null,
        hostname:      editForm.hostname    || null,
        status:        editForm.status,
        setor:         editForm.setor       || null,
        responsavel:   editForm.responsavel || null,
        notes:         editForm.notes       || null,
        subcategoryId: editForm.subcategoryId ? Number(editForm.subcategoryId) : null,
        attributes:    editAttrs,
      });
      setAsset(res.data);
      setEditing(false);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar");
    } finally { setSaving(false); }
  }

  async function handlePhotoFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setPhotoUploading(true);
    try {
      const form = new FormData();
      form.append("photo", file);
      const res = await api.post(`/assets/${id}/photo`, form, { headers: { "Content-Type": "multipart/form-data" } });
      setAsset(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao enviar foto");
    } finally { setPhotoUploading(false); }
  }

  async function handlePhotoRemove() {
    setPhotoUploading(true);
    try {
      const res = await api.delete(`/assets/${id}/photo`);
      setAsset(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao remover foto");
    } finally { setPhotoUploading(false); }
  }

  if (loadErr) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-gray-950">
      <AlertTriangle size={32} className="text-red-400" />
      <p className="text-slate-600 dark:text-gray-400">Não foi possível carregar o ativo.</p>
      <button onClick={load} className="btn-secondary text-sm px-4 py-2">Tentar novamente</button>
    </div>
  );

  if (!asset) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950">
      <Spinner className="h-8 w-8" />
    </div>
  );

  const currentAlloc = asset.allocations.find((a) => !a.endedAt);
  const historyAllocs = asset.allocations.filter((a) => a.endedAt);
  const subFields = asset.subcategory?.fields ?? [];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      {/* Sub-header */}
      <div className="bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-gray-700">
        <div className="max-w-5xl mx-auto px-4 py-2.5 flex flex-col gap-1 text-sm">
          <div className="flex items-center gap-3">
            <Link to="/painel/ativos" className="flex items-center gap-1.5 text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
              <ArrowLeft size={14} /> Parqueamento
            </Link>
            <ChevronRight size={14} className="text-slate-300 dark:text-gray-600" />
            <span className="font-mono text-slate-600 dark:text-gray-300">{asset.tombo ?? "—"}</span>
            <ChevronRight size={14} className="text-slate-300 dark:text-gray-600" />
            <span className="text-slate-700 dark:text-gray-200 truncate">{asset.hostname}</span>
            <div className="ml-auto">
              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[asset.status]}`}>
                {STATUS_LABEL[asset.status]}
              </span>
            </div>
          </div>
          {asset.subcategory && (() => {
            const dept = asset.subcategory.category?.department ?? null;
            const cat  = asset.subcategory.category ?? null;
            const sub  = asset.subcategory;
            function goTo(nextDept, nextCat, nextSub) {
              sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify({ dept: nextDept, cat: nextCat, sub: nextSub }));
              nav("/painel/ativos");
            }
            return (
              <div className="text-xs text-slate-400 dark:text-gray-500 pl-[86px] flex items-center gap-0.5">
                {dept && (
                  <button type="button" onClick={() => goTo(dept, null, null)} className="hover:text-brand-600 dark:hover:text-brand-400 hover:underline transition">
                    {dept.name}
                  </button>
                )}
                {dept && cat && <ChevronRight size={10} className="shrink-0" />}
                {cat && (
                  <button type="button" onClick={() => goTo(dept, cat, null)} className="hover:text-brand-600 dark:hover:text-brand-400 hover:underline transition">
                    {cat.name}
                  </button>
                )}
                {cat && <ChevronRight size={10} className="shrink-0" />}
                <button type="button" onClick={() => goTo(dept, cat, sub)} className="hover:text-brand-600 dark:hover:text-brand-400 hover:underline transition">
                  {sub.name}
                </button>
              </div>
            );
          })()}
          {asset.flags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pl-[86px]">
              {asset.flags.map((f) => (
                <Link
                  key={f.id}
                  to={`/painel/os/${f.workOrderId}`}
                  title={`Flag da OS ${f.osNumber}`}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[11px] font-medium px-2 py-0.5 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition"
                >
                  <Flag size={10} className="shrink-0" /> {f.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <main className="max-w-5xl mx-auto p-4 md:p-6 space-y-5">
        {err && (
          <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            <AlertTriangle size={15} /> {err}
            <button onClick={() => setErr("")} className="ml-auto"><X size={14} /></button>
          </div>
        )}

        {/* Barra de ações */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setAlloc(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition"
          >
            <Plus size={14} /> Registrar Movimentação
          </button>
          {types.length > 0 && (
            <button
              onClick={() => setCreateOs(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-300 dark:border-brand-700 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-900/50 px-4 py-2 text-sm font-semibold transition"
            >
              <ClipboardList size={14} /> Nova OS
            </button>
          )}
          {!editing && (
            <button
              onClick={startEdit}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-300 dark:border-brand-700 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-900/50 px-4 py-2 text-sm font-semibold transition"
            >
              <Edit2 size={14} /> Editar
            </button>
          )}
          {isAdmin && (
            <button
              onClick={() => setDelete(true)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 px-4 py-2 text-sm font-semibold transition"
            >
              <Trash2 size={14} /> Excluir
            </button>
          )}
        </div>

        <div className="grid md:grid-cols-3 gap-5">

          {/* Coluna principal */}
          <div className="md:col-span-2 space-y-4">

            {/* Foto */}
            <div className="card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                <ImageIcon size={14} className="text-brand-600" /> Foto
              </h2>
              <div className="flex items-center gap-4">
                {asset.photoUrl ? (
                  <img
                    src={asset.photoUrl}
                    alt={asset.hostname}
                    onClick={() => setLightbox({ url: asset.photoUrl, alt: asset.hostname })}
                    className="h-28 w-28 rounded-xl object-cover border border-slate-200 dark:border-gray-700 cursor-zoom-in"
                  />
                ) : (
                  <div className="h-28 w-28 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 flex items-center justify-center text-slate-300 dark:text-gray-600">
                    <ImageIcon size={28} />
                  </div>
                )}
                <div className="flex flex-col items-start gap-1.5">
                  <label className="cursor-pointer text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-1.5">
                    {photoUploading ? <Spinner className="h-4 w-4" /> : <Edit2 size={13} />}
                    {asset.photo ? "Trocar foto" : "Adicionar foto própria"}
                    <input type="file" accept="image/*" className="sr-only" disabled={photoUploading} onChange={handlePhotoFile} />
                  </label>
                  {asset.photo && (
                    <button type="button" onClick={handlePhotoRemove} disabled={photoUploading}
                      className="text-sm font-medium text-red-600 dark:text-red-400 hover:underline flex items-center gap-1.5 disabled:opacity-50">
                      <Trash2 size={13} /> Remover foto
                    </button>
                  )}
                </div>
              </div>
              {!asset.photo && asset.photoUrl && (
                <p className="text-xs text-slate-400 dark:text-gray-500">Usando a foto padrão da subcategoria. Envie uma foto própria para este item se quiser substituí-la.</p>
              )}
            </div>

            {/* Especificações */}
            <div className="card p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                <Monitor size={14} className="text-brand-600" /> Especificações
              </h2>

              {editing ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <InputField label="Tombo" value={editForm.tombo} onChange={(v) => setEF("tombo", v)} />
                    <InputField label="Hostname" value={editForm.hostname}  onChange={(v) => setEF("hostname", v)} />
                  </div>

                  <div>
                    <label className="field-label">Subcategoria</label>
                    <select value={editForm.subcategoryId} onChange={(e) => setEF("subcategoryId", e.target.value)} className="field-input text-sm">
                      <option value="">Sem subcategoria</option>
                      {allSubcategories.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}{s.id === asset.subcategory?.id ? " (atual)" : ""}</option>
                      ))}
                    </select>
                  </div>

                  {editingSubcategory?.fields?.length > 0 && (
                    <div className="border-t border-slate-100 dark:border-gray-700 pt-3 space-y-3">
                      {editingSubcategory.fields.map((field) => (
                        <DynamicField key={field.key} field={field} value={editAttrs[field.key]} onChange={(v) => setAttr(field.key, v)} />
                      ))}
                    </div>
                  )}

                  <div className="border-t border-slate-100 dark:border-gray-700 pt-3">
                    <p className="text-xs font-medium text-slate-500 dark:text-gray-400 mb-2">Status e localização</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="field-label">Status</label>
                        <select value={editForm.status} onChange={(e) => setEF("status", e.target.value)} className="field-input text-sm">
                          {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                        </select>
                      </div>
                      <SetorPicker value={editForm.setor} onChange={(v) => setEF("setor", v)} />
                      <ResponsavelPicker value={editForm.responsavel} onChange={(v) => setEF("responsavel", v)} />
                    </div>
                  </div>

                  <div>
                    <label className="field-label">Observações</label>
                    <textarea rows={2} value={editForm.notes} onChange={(e) => setEF("notes", e.target.value)}
                      className="field-input text-sm resize-none" />
                  </div>

                  {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

                  <div className="flex gap-2 justify-end pt-1">
                    <button onClick={() => { setEditing(false); setErr(""); }} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
                    <button
                      onClick={saveEdit} disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
                    >
                      {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />}
                      Salvar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <InfoRow label="Tombo"    value={asset.tombo} />
                    <InfoRow label="Hostname" value={asset.hostname} />
                  </div>
                  {subFields.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {subFields.map((field) => {
                        if (field.type === "image") {
                          const val = asset.attributes?.[field.key];
                          if (!val) return null;
                          return (
                            <div key={field.key} className="sm:col-span-2">
                              <div className="text-xs text-slate-400 dark:text-gray-500 mb-1">{field.label}</div>
                              <img
                                src={val}
                                alt={field.label}
                                onClick={() => setLightbox({ url: val, alt: field.label })}
                                className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain cursor-zoom-in"
                              />
                            </div>
                          );
                        }
                        return <InfoRow key={field.key} label={field.label} value={fmtAttrValue(field, asset.attributes?.[field.key])} />;
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-400 dark:text-gray-500 italic">Nenhuma especificação cadastrada para esta subcategoria.</p>
                  )}
                  {asset.notes && <InfoRow label="Observações" value={asset.notes} />}
                </div>
              )}
            </div>

            {/* Localização atual */}
            <div className="card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                <MapPin size={14} className="text-brand-600" /> Localização atual
              </h2>
              {asset.setor || asset.responsavel ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex items-center gap-2">
                    <MapPin size={13} className="text-slate-400 shrink-0" />
                    <div>
                      <div className="text-xs text-slate-400 dark:text-gray-500">Setor</div>
                      <div className="text-sm text-slate-800 dark:text-gray-100">{asset.setor || "—"}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <User size={13} className="text-slate-400 shrink-0" />
                    <div>
                      <div className="text-xs text-slate-400 dark:text-gray-500">Responsável</div>
                      <div className="text-sm text-slate-800 dark:text-gray-100">{asset.responsavel || "—"}</div>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-400 dark:text-gray-500">Localização não definida.</p>
              )}
              {currentAlloc?.notes && (
                <div className="text-xs text-slate-500 dark:text-gray-400 bg-slate-50 dark:bg-gray-800 rounded-lg px-3 py-2">
                  {currentAlloc.notes}
                </div>
              )}
            </div>

            {/* Ordens de Serviço vinculadas */}
            {asset.workOrders?.length > 0 && (
              <div className="card p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                  <ClipboardList size={14} className="text-brand-600" />
                  Ordens de Serviço
                  <span className="text-xs font-normal text-slate-400">({asset.workOrders.length})</span>
                </h2>
                <div className="divide-y divide-slate-100 dark:divide-gray-700/60 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
                  {asset.workOrders.map((os) => (
                    <Link
                      key={os.id}
                      to={`/painel/os/${os.id}`}
                      className="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-gray-800/60 transition"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono text-slate-400">{os.osNumber}</span>
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${OS_STATUS_STYLE[os.status] ?? ""}`}>
                            {OS_STATUS_LABEL[os.status] ?? os.status}
                          </span>
                          {os.tipo && (
                            <span className="text-[11px] rounded px-1.5 py-0.5 font-medium"
                              style={{ backgroundColor: os.tipo.color + "22", color: os.tipo.color }}>
                              {os.tipo.name}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">
                          {new Date(os.createdAt).toLocaleDateString("pt-BR")}
                        </div>
                      </div>
                      <ExternalLink size={13} className="text-slate-300 dark:text-gray-600 shrink-0" />
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Histórico de movimentações */}
            <div className="card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                <History size={14} className="text-brand-600" />
                Histórico de movimentações
                {historyAllocs.length > 0 && (
                  <span className="text-xs font-normal text-slate-400">({historyAllocs.length})</span>
                )}
              </h2>

              {historyAllocs.length === 0 ? (
                <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma movimentação anterior registrada.</p>
              ) : (
                <div className="space-y-1">
                  {historyAllocs.map((alloc) => (
                    <div key={alloc.id} className="flex items-start gap-3 py-2.5 border-b border-slate-50 dark:border-gray-800 last:border-0">
                      <div className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-gray-600 mt-1.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {alloc.setor && (
                            <span className="text-xs text-slate-700 dark:text-gray-300 flex items-center gap-1">
                              <MapPin size={10} className="text-slate-400" /> {alloc.setor}
                            </span>
                          )}
                          {alloc.responsavel && (
                            <span className="text-xs text-slate-500 dark:text-gray-400 flex items-center gap-1">
                              <User size={10} /> {alloc.responsavel}
                            </span>
                          )}
                        </div>
                        {alloc.notes && (
                          <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{alloc.notes}</div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[11px] text-slate-400 dark:text-gray-500">
                          {fmtDate(alloc.startedAt).slice(0, 10).split("/").join("/")}
                        </div>
                        {alloc.endedAt && (
                          <div className="text-[11px] text-slate-300 dark:text-gray-600">
                            até {new Date(alloc.endedAt).toLocaleDateString("pt-BR")}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Coluna lateral */}
          <div className="space-y-4">

            {/* Info rápida */}
            <div className="card p-4 space-y-2">
              <h2 className="text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide">Informações</h2>
              <div className="flex justify-between text-xs">
                <span className="text-slate-400 dark:text-gray-500">Cadastrado</span>
                <span className="text-slate-700 dark:text-gray-300 font-medium">
                  {new Date(asset.createdAt).toLocaleDateString("pt-BR")}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-400 dark:text-gray-500">Atualizado</span>
                <span className="text-slate-700 dark:text-gray-300 font-medium">
                  {new Date(asset.updatedAt).toLocaleDateString("pt-BR")}
                </span>
              </div>
              {asset.createdBy && (
                <div className="flex justify-between text-xs pt-1 border-t border-slate-100 dark:border-gray-700/60 mt-1">
                  <span className="text-slate-400 dark:text-gray-500">Cadastrado por</span>
                  <span className="text-slate-700 dark:text-gray-300">{asset.createdBy.name.split(" ")[0]}</span>
                </div>
              )}
              <div className="flex justify-between text-xs">
                <span className="text-slate-400 dark:text-gray-500">Movimentações</span>
                <span className="text-slate-700 dark:text-gray-300 font-medium">{asset.allocationCount}</span>
              </div>
            </div>

            {/* Origem (quando o ativo veio de um chamado) + vínculo com o Estoque */}
            {(asset.ticket || asset.inventoryItem || asset.assignedUser || !editing) && (
              <div className="card p-4 space-y-2">
                <h2 className="text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide">Origem</h2>
                {asset.ticket && (
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-400 dark:text-gray-500 flex items-center gap-1"><ClipboardList size={11} /> Chamado</span>
                    <Link to={`/painel/chamado/${asset.ticket.id}`} className="text-brand-600 dark:text-brand-400 font-mono hover:underline">
                      {asset.ticket.ticketNumber}
                    </Link>
                  </div>
                )}
                {asset.inventoryItem ? (
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-400 dark:text-gray-500 flex items-center gap-1"><Package size={11} /> Item de estoque</span>
                    <span className="flex items-center gap-1.5">
                      <Link to={`/painel/inventario/${asset.inventoryItem.id}`} className="text-brand-600 dark:text-brand-400 hover:underline text-right truncate max-w-[120px]">
                        {asset.inventoryItem.name}
                      </Link>
                      {!editing && (
                        <button
                          type="button"
                          onClick={async () => {
                            try { const res = await api.patch(`/assets/${id}`, { inventoryItemId: null }); setAsset(res.data); }
                            catch (ex) { setErr(ex.response?.data?.error || "Erro ao desvincular"); }
                          }}
                          title="Desvincular do estoque"
                          className="text-slate-300 dark:text-gray-600 hover:text-red-500 transition"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </span>
                  </div>
                ) : !editing && (
                  <button
                    type="button" onClick={() => setLinkInventory(true)}
                    className="flex w-full items-center justify-between text-xs text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    <span className="flex items-center gap-1 text-slate-400 dark:text-gray-500"><Package size={11} /> Item de estoque</span>
                    <span className="font-medium">Vincular ao Estoque</span>
                  </button>
                )}
                {asset.assignedUser && (
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-400 dark:text-gray-500 flex items-center gap-1"><User size={11} /> Usuário vinculado</span>
                    <span className="text-slate-700 dark:text-gray-300">{asset.assignedUser.name}</span>
                  </div>
                )}
              </div>
            )}

            {/* Alocação atual */}
            {currentAlloc && (
              <div className="card p-4 space-y-2">
                <h2 className="text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide flex items-center gap-1.5">
                  <Clock size={11} /> Alocação desde
                </h2>
                <div className="text-sm text-slate-700 dark:text-gray-300 font-medium">
                  {new Date(currentAlloc.startedAt).toLocaleDateString("pt-BR")}
                </div>
                {currentAlloc.createdBy && (
                  <div className="text-xs text-slate-400 dark:text-gray-500">
                    por {currentAlloc.createdBy.name.split(" ")[0]}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {showAlloc && (
        <AllocateModal
          asset={asset}
          onClose={() => setAlloc(false)}
          onSaved={(updated) => { setAsset(updated); setAlloc(false); }}
        />
      )}

      {showDelete && (
        <DeleteModal
          asset={asset}
          onClose={() => setDelete(false)}
          onDeleted={() => nav("/painel/ativos")}
        />
      )}

      {showLinkInventory && (
        <LinkInventoryModal
          asset={asset}
          onClose={() => setLinkInventory(false)}
          onSaved={(updated) => { setAsset(updated); setLinkInventory(false); }}
        />
      )}

      {showCreateOs && types.length > 0 && (
        <CreateOsModal
          asset={asset}
          types={types}
          onClose={() => setCreateOs(false)}
          onCreate={(os) => nav(`/painel/os/${os.id}`)}
        />
      )}

      {lightbox && <Lightbox image={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}
