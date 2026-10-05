import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Spinner } from "../components/ui";
import { SetorPicker, ResponsavelPicker } from "../components/LocationPickers";
import {
  Monitor, Plus, Search, RefreshCw, ChevronRight, Store, Boxes, Layers, Package,
  MapPin, User, AlertTriangle, X, Check, ClipboardList, Download, Image as ImageIcon, ArrowLeft,
  LayoutGrid, List, Flag, Trash2,
} from "lucide-react";

const VIEW_MODE_KEY = "hd_assets_view_mode";
const NAV_STORAGE_KEY = "hd_ativos_nav";

// Lê a última posição navegada no catálogo (setada aqui mesmo ou pelo AssetDetailPage.jsx ao
// abrir um item) — evita que o usuário precise re-navegar Departamento > Categoria > Subcategoria
// toda vez que volta de um item.
function readNavState() {
  try {
    return JSON.parse(sessionStorage.getItem(NAV_STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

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

const STATUS_TABS = [
  { key: "",          label: "Todos"         },
  { key: "ATIVO",     label: "Ativos"        },
  { key: "MANUTENCAO",label: "Manutenção"    },
  { key: "RECOLHIDO", label: "Recolhidos"    },
  { key: "INATIVO",   label: "Inativos"      },
];

// ── Campo dinâmico do formulário do item (conforme fields da subcategoria) ──────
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

// ── Campo de texto simples (campos universais) ──────────────────────────────────
function Field({ label, value, onChange, required, placeholder, disabled }) {
  return (
    <div>
      <label className="field-label">{label}{required && " *"}</label>
      <input
        type="text" value={value} onChange={(e) => onChange(e.target.value)}
        required={required} placeholder={placeholder} disabled={disabled}
        className="field-input text-sm disabled:opacity-50 disabled:cursor-not-allowed"
      />
    </div>
  );
}

// ── Modal de criação de item ────────────────────────────────────────────────────
export function CreateAssetModal({ subcategory, onClose, onCreate, bulkEnabled = true }) {
  const [tombo, setTombo]           = useState("");
  const [hostname, setHostname]     = useState("");
  const [setor, setSetor]           = useState("");
  const [responsavel, setResp]      = useState("");
  const [notes, setNotes]           = useState("");
  const [attributes, setAttributes] = useState({});
  const [photoFile, setPhotoFile]   = useState(null);
  const [preview, setPreview]       = useState(null);
  const [quantity, setQuantity]     = useState("1");
  const [availableInStock, setAvailableInStock] = useState(false);
  const [saving, setSaving]         = useState(false);
  const [err, setErr]               = useState("");

  const qtyNum = Math.max(1, Number(quantity) || 1);
  const isBulk = bulkEnabled && qtyNum > 1;

  function setAttr(key, val) { setAttributes((p) => ({ ...p, [key]: val })); }
  function handlePhoto(file) {
    setPhotoFile(file);
    setPreview(file ? URL.createObjectURL(file) : null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true); setErr("");
    try {
      const res = await api.post("/assets", {
        tombo: isBulk ? null : (tombo || null), hostname: isBulk ? null : (hostname || null),
        setor: setor || null, responsavel: responsavel || null,
        notes: notes || null, subcategoryId: subcategory.id, attributes,
        quantity: qtyNum, availableInStock,
      });
      let saved = res.data;
      if (photoFile && !isBulk) {
        const form = new FormData();
        form.append("photo", photoFile);
        const photoRes = await api.post(`/assets/${saved.id}/photo`, form, { headers: { "Content-Type": "multipart/form-data" } });
        saved = photoRes.data;
      }
      onCreate(saved);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao cadastrar item");
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
            <Package size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Novo item — {subcategory.name}</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400">Campos com * são obrigatórios</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {bulkEnabled && (
            <div>
              <label className="field-label">Quantidade</label>
              <input
                type="number" min="1" max="500" value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="field-input text-sm w-28"
              />
              {isBulk && (
                <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">
                  Serão criadas {qtyNum} unidades sem Tombo/Hostname (identificadores únicos por unidade).
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Tombo"    value={isBulk ? "" : tombo}    onChange={setTombo}    placeholder="Ex: 00123456" disabled={isBulk} />
            <Field label="Hostname / Nome" value={isBulk ? "" : hostname} onChange={setHostname} placeholder="Ex: PC-RH-01" disabled={isBulk} />
          </div>

          {subcategory.fields?.length > 0 && (
            <div className="border-t border-slate-100 dark:border-gray-700 pt-3 space-y-3">
              {subcategory.fields.map((field) => (
                <DynamicField key={field.key} field={field} value={attributes[field.key]} onChange={(v) => setAttr(field.key, v)} />
              ))}
            </div>
          )}

          {!isBulk && (
            <div>
              <label className="field-label">Foto do item <span className="text-slate-400 font-normal">(opcional — usa a foto padrão da subcategoria se não enviar)</span></label>
              <div className="flex items-center gap-3">
                {preview ? (
                  <div className="relative">
                    <img src={preview} alt="" className="h-14 w-14 rounded-lg object-cover border border-slate-200 dark:border-gray-700" />
                    <button type="button" onClick={() => handlePhoto(null)} title="Remover foto"
                      className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition">
                      <X size={11} />
                    </button>
                  </div>
                ) : (
                  <div className="h-14 w-14 rounded-lg border-2 border-dashed border-slate-200 dark:border-gray-700 flex items-center justify-center text-slate-300 dark:text-gray-600">
                    <ImageIcon size={18} />
                  </div>
                )}
                <label className="cursor-pointer text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline">
                  Selecionar imagem
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => handlePhoto(e.target.files[0] || null)} />
                </label>
              </div>
            </div>
          )}

          <div className="border-t border-slate-100 dark:border-gray-700 pt-3">
            <p className="text-xs font-medium text-slate-500 dark:text-gray-400 mb-2">Localização atual (opcional)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SetorPicker value={setor} onChange={setSetor} />
              <ResponsavelPicker value={responsavel} onChange={setResp} />
            </div>
          </div>

          {bulkEnabled && (
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-300 border-t border-slate-100 dark:border-gray-700 pt-3">
              <input type="checkbox" checked={availableInStock} onChange={(e) => setAvailableInStock(e.target.checked)}
                className="rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500" />
              Disponibilizar {qtyNum > 1 ? `${qtyNum} unidades` : "1 unidade"} no Estoque
            </label>
          )}

          <div>
            <label className="field-label">Observações</label>
            <textarea
              rows={2} value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="field-input text-sm resize-none"
              placeholder="Informações adicionais..."
            />
          </div>

          {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button
              type="submit" disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
            >
              {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />}
              Cadastrar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Cartão de nível do catálogo (departamento/categoria/subcategoria) ──────────
function LevelCard({ icon: Icon, item, countLabel, onClick }) {
  return (
    <button onClick={onClick} className="card p-4 flex items-center gap-3 text-left hover:border-brand-300 dark:hover:border-brand-700 hover:shadow-sm transition group">
      {item.photo ? (
        <img src={item.photo} alt="" className="h-12 w-12 rounded-lg object-cover border border-slate-200 dark:border-gray-700 shrink-0" />
      ) : (
        <div className="h-12 w-12 rounded-lg bg-slate-100 dark:bg-gray-800 flex items-center justify-center text-slate-400 dark:text-gray-500 shrink-0">
          <Icon size={20} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-slate-800 dark:text-gray-100 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition truncate">{item.name}</div>
        <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{countLabel}</div>
      </div>
      <ChevronRight size={16} className="text-slate-300 dark:text-gray-600 group-hover:text-brand-500 transition shrink-0" />
    </button>
  );
}

// ── Linha de nível do catálogo (alternativa em lista) ──────────────────────────
function LevelRow({ icon: Icon, item, countLabel, onClick }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/60 transition text-left">
      {item.photo ? (
        <img src={item.photo} alt="" className="h-10 w-10 rounded-lg object-cover border border-slate-200 dark:border-gray-700 shrink-0" />
      ) : (
        <div className="h-10 w-10 rounded-lg bg-slate-100 dark:bg-gray-800 flex items-center justify-center text-slate-400 dark:text-gray-500 shrink-0">
          <Icon size={17} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-slate-800 dark:text-gray-100 truncate">{item.name}</div>
        <div className="text-xs text-slate-400 dark:text-gray-500">{countLabel}</div>
      </div>
      <ChevronRight size={16} className="text-slate-300 dark:text-gray-600 shrink-0" />
    </button>
  );
}

// ── Cartão de item (alternativa em quadrados) ───────────────────────────────────
function ItemCard({ asset, searching, selected, onToggleSelect }) {
  return (
    <Link
      to={`/painel/ativos/${asset.id}`}
      className={`card p-3 flex flex-col gap-2 hover:border-brand-300 dark:hover:border-brand-700 hover:shadow-sm transition group relative ${
        selected ? "ring-2 ring-brand-500 border-brand-300 dark:border-brand-700" : ""
      }`}
    >
      {onToggleSelect && (
        <input
          type="checkbox"
          checked={!!selected}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => { e.stopPropagation(); onToggleSelect(asset.id); }}
          className="absolute top-2 left-2 z-10 h-4 w-4 rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500 bg-white dark:bg-gray-900 shadow-sm"
        />
      )}
      <div className="aspect-square w-full rounded-lg overflow-hidden bg-slate-100 dark:bg-gray-800 flex items-center justify-center">
        {asset.photoUrl ? (
          <img src={asset.photoUrl} alt="" className="w-full h-full object-cover" />
        ) : (
          <Monitor size={28} className="text-slate-300 dark:text-gray-600" />
        )}
      </div>
      <div className="flex items-center gap-1.5 flex-wrap">
        {asset.tombo && <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-gray-400">{asset.tombo}</span>}
        <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium ${STATUS_STYLE[asset.status]}`}>
          {STATUS_LABEL[asset.status]}
        </span>
      </div>
      <div className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate group-hover:text-brand-600 dark:group-hover:text-brand-400 transition">
        {asset.hostname || asset.tombo || "Sem identificação"}
      </div>
      {searching && asset.subcategory && (
        <div className="text-[11px] text-slate-400 dark:text-gray-500 truncate">{asset.subcategory.category?.name} · {asset.subcategory.name}</div>
      )}
      {(asset.setor || asset.responsavel) && (
        <div className="text-[11px] text-slate-400 dark:text-gray-500 truncate flex items-center gap-1">
          <MapPin size={9} className="shrink-0" /> {asset.setor || asset.responsavel}
        </div>
      )}
      {asset.flags?.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {asset.flags.map((f) => (
            <span
              key={f.id}
              className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10px] font-medium px-1.5 py-0.5"
            >
              <Flag size={9} className="shrink-0" /> {f.label}
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function AssetsPage() {
  const nav = useNavigate();
  const { user } = useAuth();
  const addToast = useToast();
  const isAdmin = user?.role === "ADMIN";

  const [departments, setDepartments]     = useState([]);
  const [categories, setCategories]       = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const initialNav = useState(readNavState)[0];
  const [selectedDept, setSelectedDept]   = useState(initialNav.dept ?? null);
  const [selectedCat, setSelectedCat]     = useState(initialNav.cat ?? null);
  const [selectedSub, setSelectedSub]     = useState(initialNav.sub ?? null);

  useEffect(() => {
    sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify({ dept: selectedDept, cat: selectedCat, sub: selectedSub }));
  }, [selectedDept, selectedCat, selectedSub]);

  const [items, setItems]       = useState([]);
  const [total, setTotal]       = useState(0);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState("");
  const [statusFilter, setStatus] = useState("");
  const [setorFilter, setSetorFilter] = useState("");
  const [subFilterId, setSubFilterId] = useState("");
  const [allSubcategoriesFlat, setAllSubcategoriesFlat] = useState([]);
  const [showCreate, setCreate] = useState(false);
  const [err, setErr]           = useState("");
  const [backfilling, setBackfilling] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [viewMode, setViewMode] = useState(() => localStorage.getItem(VIEW_MODE_KEY) || "grid");

  useEffect(() => { localStorage.setItem(VIEW_MODE_KEY, viewMode); }, [viewMode]);

  // Limpa a seleção sempre que a navegação/busca muda a lista exibida — evita "excluir
  // selecionados" agir sobre itens que não estão mais visíveis na tela
  useEffect(() => { setSelectedIds(new Set()); }, [selectedSub, search, statusFilter, subFilterId, setorFilter]);

  const filtersActive = setorFilter.trim().length > 0 || subFilterId !== "";
  const searching = search.trim().length > 0 || filtersActive;

  const loadDepartments = useCallback(async () => {
    const res = await api.get("/asset-departments");
    setDepartments(res.data);
  }, []);
  const loadCategories = useCallback(async (deptId) => {
    const res = await api.get(`/asset-categories?departmentId=${deptId}`);
    setCategories(res.data);
  }, []);
  const loadSubcategories = useCallback(async (catId) => {
    const res = await api.get(`/asset-subcategories?categoryId=${catId}`);
    setSubcategories(res.data);
  }, []);

  // Escopo da busca/filtros: o nível mais profundo já escolhido no catálogo. Busca e filtros
  // valem só dentro dele (e dos níveis anteriores, que o contêm); na raiz valem para tudo.
  const scope = selectedSub ? { subcategoryId: selectedSub.id }
    : selectedCat ? { categoryId: selectedCat.id }
    : selectedDept ? { departmentId: selectedDept.id }
    : {};
  const scopeKey = `${scope.subcategoryId ?? ""}|${scope.categoryId ?? ""}|${scope.departmentId ?? ""}`;

  // Subcategorias oferecidas no filtro: só as do escopo atual
  useEffect(() => {
    let alive = true;
    api.get("/asset-subcategories", { params: selectedCat ? { categoryId: selectedCat.id } : selectedDept ? { departmentId: selectedDept.id } : {} })
      .then((res) => { if (alive) setAllSubcategoriesFlat(res.data); })
      .catch(() => {});
    return () => { alive = false; };
  }, [selectedCat?.id, selectedDept?.id]);

  // Trocar de nível invalida um filtro de subcategoria que ficou fora do novo escopo
  useEffect(() => { setSubFilterId(""); }, [scopeKey]);

  const loadItems = useCallback(async ({ subcategoryId, categoryId, departmentId, searchTerm, status, setor }) => {
    setLoading(true);
    try {
      const params = { limit: 100 };
      if (status) params.status = status;
      if (searchTerm) params.search = searchTerm;
      if (subcategoryId) params.subcategoryId = subcategoryId;
      else if (categoryId) params.categoryId = categoryId;
      else if (departmentId) params.departmentId = departmentId;
      if (setor) params.setor = setor;
      const res = await api.get("/assets", { params });
      setItems(res.data.assets);
      setTotal(res.data.total);
    } catch { setErr("Erro ao carregar itens"); }
    finally { setLoading(false); }
  }, []);

  // Navegação do catálogo (sem busca ativa)
  useEffect(() => {
    if (searching) return;
    setLoading(true);
    setErr("");
    (async () => {
      try {
        if (selectedSub) {
          await loadItems({ subcategoryId: selectedSub.id, status: statusFilter || undefined });
        } else if (selectedCat) {
          await loadSubcategories(selectedCat.id);
          setLoading(false);
        } else if (selectedDept) {
          await loadCategories(selectedDept.id);
          setLoading(false);
        } else {
          await loadDepartments();
          setLoading(false);
        }
      } catch { setErr("Erro ao carregar catálogo"); setLoading(false); }
    })();
  }, [searching, selectedSub, selectedCat, selectedDept, statusFilter, loadItems, loadSubcategories, loadCategories, loadDepartments]);

  // Parâmetros da listagem de itens para o estado atual (escopo + busca + filtros).
  // O filtro de subcategoria só existe fora de uma subcategoria e, sendo mais específico que
  // o escopo (categoria/departamento), tem prioridade sobre ele.
  const itemQuery = useCallback(() => ({
    ...scope,
    ...(subFilterId ? { subcategoryId: subFilterId } : {}),
    searchTerm: search.trim() || undefined,
    status: statusFilter || undefined,
    setor: setorFilter.trim() || undefined,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [scopeKey, subFilterId, search, statusFilter, setorFilter]);

  // Busca / filtros avançados — restritos ao nível atual do catálogo e aos anteriores
  useEffect(() => {
    if (!searching) return;
    const t = setTimeout(() => loadItems(itemQuery()), 350);
    return () => clearTimeout(t);
  }, [searching, itemQuery, loadItems]);

  async function handleBackfill() {
    setBackfilling(true);
    try {
      const { data } = await api.post("/assets/backfill-from-tickets");
      const parts = [];
      if (data.created > 0)  parts.push(`${data.created} item${data.created === 1 ? "" : "s"} importado${data.created === 1 ? "" : "s"}`);
      if (data.repaired > 0) parts.push(`${data.repaired} item${data.repaired === 1 ? "" : "s"} recategorizado${data.repaired === 1 ? "" : "s"}`);
      addToast({
        message: parts.length > 0 ? `${parts.join(" · ")} de chamados concluídos.` : "Nenhum item novo ou pendente de recategorização em chamados concluídos.",
        type: "success",
      });
      if (showingItems) refreshItems();
    } catch (ex) {
      addToast({ message: ex.response?.data?.error || "Erro ao importar itens de chamados", type: "error" });
    } finally { setBackfilling(false); }
  }

  function handleCreated(result) {
    setCreate(false);
    if (result?.count) {
      addToast({ message: `${result.count} itens cadastrados com sucesso.`, type: "success" });
      refreshItems();
      return;
    }
    nav(`/painel/ativos/${result.id}`);
  }

  function refreshItems() {
    return loadItems(itemQuery());
  }

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) => (prev.size === items.length ? new Set() : new Set(items.map((a) => a.id))));
  }

  async function handleBulkDelete() {
    setBulkDeleting(true);
    const ids = [...selectedIds];
    const results = await Promise.allSettled(ids.map((id) => api.delete(`/assets/${id}`)));
    const failed    = results.filter((r) => r.status === "rejected").length;
    const succeeded = ids.length - failed;
    setShowBulkDeleteConfirm(false);
    setSelectedIds(new Set());
    setBulkDeleting(false);
    addToast({
      message: failed === 0
        ? `${succeeded} ${succeeded === 1 ? "item excluído" : "itens excluídos"} com sucesso.`
        : `${succeeded} excluído${succeeded === 1 ? "" : "s"}, ${failed} falharam.`,
      type: failed === 0 ? "success" : "error",
    });
    refreshItems();
  }

  function openDepartment(dept) { setSelectedDept(dept); setSelectedCat(null); setSelectedSub(null); }
  function openCategory(cat)    { setSelectedCat(cat); setSelectedSub(null); }
  function openSubcategory(sub) { setSelectedSub(sub); }
  function goToDepartments()    { setSelectedDept(null); setSelectedCat(null); setSelectedSub(null); }
  function goToCategories()     { setSelectedCat(null); setSelectedSub(null); }
  function goToSubcategories()  { setSelectedSub(null); }
  function goBack() {
    if (selectedSub) goToSubcategories();
    else if (selectedCat) goToCategories();
    else if (selectedDept) goToDepartments();
  }

  const showingCatalogCards = !searching && !selectedSub;
  const showingItems        = searching || !!selectedSub;

  const tabCounts = STATUS_TABS.reduce((acc, tab) => {
    acc[tab.key] = tab.key ? items.filter((a) => a.status === tab.key).length : items.length;
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      <main className="max-w-6xl mx-auto p-4 md:p-6 space-y-5">

        {/* Cabeçalho + breadcrumb */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2">
            {selectedDept && (
              <button onClick={goBack} title="Voltar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-800 dark:hover:text-gray-100 transition">
                <ArrowLeft size={16} />
              </button>
            )}
            <Store size={20} className="text-brand-600" />
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Parqueamento</h1>
              {(
                <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-gray-400">
                  <button onClick={goToDepartments} className={!selectedDept ? "font-semibold text-slate-700 dark:text-gray-200" : "hover:underline"}>Catálogo</button>
                  {selectedDept && (
                    <>
                      <ChevronRight size={12} />
                      <button onClick={goToCategories} className={!selectedCat ? "font-semibold text-slate-700 dark:text-gray-200" : "hover:underline"}>{selectedDept.name}</button>
                    </>
                  )}
                  {selectedCat && (
                    <>
                      <ChevronRight size={12} />
                      <button onClick={goToSubcategories} className={!selectedSub ? "font-semibold text-slate-700 dark:text-gray-200" : "hover:underline"}>{selectedCat.name}</button>
                    </>
                  )}
                  {selectedSub && (
                    <>
                      <ChevronRight size={12} />
                      <span className="font-semibold text-slate-700 dark:text-gray-200">{selectedSub.name}</span>
                    </>
                  )}
                </div>
              )}
              {searching && (
                <div className="text-xs text-slate-500 dark:text-gray-400">
                  {search.trim() ? `Resultados para "${search.trim()}"` : "Resultados filtrados"}
                  {selectedDept ? ` em ${(selectedSub ?? selectedCat ?? selectedDept).name}` : ""} ({total})
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border border-slate-200 dark:border-gray-700 overflow-hidden shrink-0">
              <button
                onClick={() => setViewMode("grid")}
                title="Visualização em quadrados"
                className={`flex items-center justify-center h-8 w-8 transition ${
                  viewMode === "grid"
                    ? "bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400"
                    : "text-slate-400 dark:text-gray-500 hover:bg-slate-50 dark:hover:bg-gray-800"
                }`}
              >
                <LayoutGrid size={15} />
              </button>
              <button
                onClick={() => setViewMode("list")}
                title="Visualização em lista"
                className={`flex items-center justify-center h-8 w-8 transition border-l border-slate-200 dark:border-gray-700 ${
                  viewMode === "list"
                    ? "bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400"
                    : "text-slate-400 dark:text-gray-500 hover:bg-slate-50 dark:hover:bg-gray-800"
                }`}
              >
                <List size={15} />
              </button>
            </div>
            {showingItems && (
              <button
                onClick={refreshItems}
                className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-gray-400 hover:text-brand-600 dark:hover:text-brand-400 transition"
              >
                <RefreshCw size={13} /> Atualizar
              </button>
            )}
            {isAdmin && showingItems && (
              <button
                onClick={handleBackfill}
                disabled={backfilling}
                title="Cria registros de Parqueamento para itens de estoque já entregues em chamados concluídos que ainda não aparecem aqui"
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-gray-700 text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800 px-3.5 py-2 text-sm font-medium transition disabled:opacity-60"
              >
                {backfilling ? <Spinner className="h-3.5 w-3.5" /> : <Download size={14} />}
                Importar de chamados
              </button>
            )}
            {selectedSub && (
              <button
                onClick={() => setCreate(true)}
                className="flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-3.5 py-2 text-sm font-semibold transition"
              >
                <Plus size={15} /> Novo Item
              </button>
            )}
          </div>
        </div>

        {/* Busca global */}
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Buscar ${selectedDept ? `em ${(selectedSub ?? selectedCat ?? selectedDept).name}` : "qualquer item"} por tombo, hostname, setor ou responsável...`}
            className="field-input pl-9 py-2 text-sm"
          />
          {search && (
            <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
              <X size={14} />
            </button>
          )}
        </div>

        {/* Filtros avançados — setor + subcategoria, restritos ao nível atual do catálogo e aos anteriores */}
        {!selectedSub && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <MapPin size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
              <input
                type="text"
                value={setorFilter}
                onChange={(e) => setSetorFilter(e.target.value)}
                placeholder="Filtrar por setor..."
                className="field-input pl-7 py-1.5 text-xs w-44"
              />
            </div>
            <select
              value={subFilterId}
              onChange={(e) => setSubFilterId(e.target.value)}
              className="field-input py-1.5 text-xs w-52"
            >
              <option value="">{selectedDept ? "Todas as subcategorias daqui" : "Todas as subcategorias"}</option>
              {allSubcategoriesFlat.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            {filtersActive && (
              <button
                onClick={() => { setSetorFilter(""); setSubFilterId(""); }}
                className="flex items-center gap-1 text-xs text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-300 transition"
              >
                <X size={12} /> Limpar filtros
              </button>
            )}
          </div>
        )}

        {/* Tabs de status — só fazem sentido listando itens */}
        {showingItems && (
          <div className="flex items-center gap-1 border-b border-slate-200 dark:border-gray-700 pb-0">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setStatus(tab.key)}
                className={`relative pb-2 px-2 text-sm font-medium transition ${
                  statusFilter === tab.key
                    ? "text-brand-600 dark:text-brand-400"
                    : "text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {tab.label}
                  {tabCounts[tab.key] > 0 && (
                    <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-none ${
                      statusFilter === tab.key
                        ? "bg-brand-200 dark:bg-brand-800/60 text-brand-800 dark:text-brand-300"
                        : "bg-slate-100 dark:bg-gray-700 text-slate-500 dark:text-gray-400"
                    }`}>
                      {tabCounts[tab.key]}
                    </span>
                  )}
                </span>
                {statusFilter === tab.key && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-brand-600 dark:bg-brand-400" />
                )}
              </button>
            ))}
          </div>
        )}

        {/* Seleção em massa — só admin, só listando itens */}
        {isAdmin && !loading && showingItems && items.length > 0 && (
          <div className="flex items-center gap-3 px-1">
            <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-gray-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={selectedIds.size > 0 && selectedIds.size === items.length}
                ref={(el) => { if (el) el.indeterminate = selectedIds.size > 0 && selectedIds.size < items.length; }}
                onChange={toggleSelectAll}
                className="h-4 w-4 rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500"
              />
              Selecionar todos
            </label>
            {selectedIds.size > 0 && (
              <>
                <span className="text-xs text-slate-400 dark:text-gray-500">
                  {selectedIds.size} selecionado{selectedIds.size !== 1 ? "s" : ""}
                </span>
                <button
                  onClick={() => setShowBulkDeleteConfirm(true)}
                  className="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:underline ml-auto"
                >
                  <Trash2 size={13} /> Excluir selecionados
                </button>
                <button
                  onClick={() => setSelectedIds(new Set())}
                  className="text-xs text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-300 transition"
                >
                  Cancelar
                </button>
              </>
            )}
          </div>
        )}

        {err && (
          <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            <AlertTriangle size={15} /> {err}
          </div>
        )}

        {loading && (
          <div className="flex items-center justify-center py-16">
            <Spinner className="h-8 w-8" />
          </div>
        )}

        {/* Cards de navegação do catálogo (departamento/categoria/subcategoria) */}
        {!loading && showingCatalogCards && (
          <>
            {(selectedCat ? subcategories : selectedDept ? categories : departments).length === 0 ? (
              <div className="card p-14 text-center">
                <Store size={44} className="mx-auto text-slate-300 dark:text-gray-700 mb-4" />
                <div className="font-semibold text-slate-700 dark:text-gray-300">
                  {selectedCat ? "Nenhuma subcategoria cadastrada" : selectedDept ? "Nenhuma categoria cadastrada" : "Nenhum departamento cadastrado"}
                </div>
                {isAdmin && (
                  <Link to="/painel/admin/catalogo-ativos" className="mt-3 inline-block text-brand-600 dark:text-brand-400 hover:underline text-sm font-medium">
                    Configurar catálogo de ativos
                  </Link>
                )}
              </div>
            ) : viewMode === "grid" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {selectedCat
                  ? subcategories.map((s) => (
                      <LevelCard key={s.id} icon={Package} item={s} countLabel={`${s.assetCount ?? 0} item(ns)`} onClick={() => openSubcategory(s)} />
                    ))
                  : selectedDept
                  ? categories.map((c) => (
                      <LevelCard key={c.id} icon={Layers} item={c} countLabel={`${c.subcategoryCount ?? 0} subcategoria(s)`} onClick={() => openCategory(c)} />
                    ))
                  : departments.map((d) => (
                      <LevelCard key={d.id} icon={Boxes} item={d} countLabel={`${d.categoryCount ?? 0} categoria(s)`} onClick={() => openDepartment(d)} />
                    ))}
              </div>
            ) : (
              <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
                {selectedCat
                  ? subcategories.map((s) => (
                      <LevelRow key={s.id} icon={Package} item={s} countLabel={`${s.assetCount ?? 0} item(ns)`} onClick={() => openSubcategory(s)} />
                    ))
                  : selectedDept
                  ? categories.map((c) => (
                      <LevelRow key={c.id} icon={Layers} item={c} countLabel={`${c.subcategoryCount ?? 0} subcategoria(s)`} onClick={() => openCategory(c)} />
                    ))
                  : departments.map((d) => (
                      <LevelRow key={d.id} icon={Boxes} item={d} countLabel={`${d.categoryCount ?? 0} categoria(s)`} onClick={() => openDepartment(d)} />
                    ))}
              </div>
            )}
          </>
        )}

        {/* Lista de itens (dentro de uma subcategoria, ou resultado de busca) */}
        {!loading && showingItems && items.length === 0 && (
          <div className="card p-14 text-center">
            <Monitor size={44} className="mx-auto text-slate-300 dark:text-gray-700 mb-4" />
            <div className="font-semibold text-slate-700 dark:text-gray-300">
              {searching ? "Nenhum item encontrado para esta busca" : "Nenhum item cadastrado nesta subcategoria"}
            </div>
            {selectedSub && !searching && (
              <button
                onClick={() => setCreate(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition"
              >
                <Plus size={14} /> Cadastrar primeiro item
              </button>
            )}
          </div>
        )}

        {!loading && showingItems && items.length > 0 && viewMode === "grid" && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {items.map((asset) => (
              <ItemCard
                key={asset.id}
                asset={asset}
                searching={searching}
                selected={selectedIds.has(asset.id)}
                onToggleSelect={isAdmin ? toggleSelect : undefined}
              />
            ))}
          </div>
        )}

        {!loading && showingItems && items.length > 0 && viewMode === "list" && (
          <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
            {items.map((asset) => (
              <Link
                key={asset.id}
                to={`/painel/ativos/${asset.id}`}
                className={`group flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-gray-800/60 transition ${
                  selectedIds.has(asset.id) ? "bg-brand-50/60 dark:bg-brand-900/10" : ""
                }`}
              >
                {isAdmin && (
                  <input
                    type="checkbox"
                    checked={selectedIds.has(asset.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => { e.stopPropagation(); toggleSelect(asset.id); }}
                    className="h-4 w-4 shrink-0 rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500"
                  />
                )}
                {asset.photoUrl ? (
                  <img src={asset.photoUrl} alt="" className="h-9 w-9 rounded-lg object-cover border border-slate-200 dark:border-gray-700 shrink-0" />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-gray-800 text-slate-400 dark:text-gray-500 group-hover:bg-brand-50 dark:group-hover:bg-brand-900/30 group-hover:text-brand-500 transition">
                    <Monitor size={17} />
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {asset.tombo && <span className="text-xs font-mono font-semibold text-slate-500 dark:text-gray-400">{asset.tombo}</span>}
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[asset.status]}`}>
                      {STATUS_LABEL[asset.status]}
                    </span>
                    {searching && asset.subcategory && (
                      <span className="text-[11px] text-slate-400 dark:text-gray-500">{asset.subcategory.category?.name} · {asset.subcategory.name}</span>
                    )}
                    {asset.flags?.map((f) => (
                      <span
                        key={f.id}
                        className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10px] font-medium px-1.5 py-0.5"
                      >
                        <Flag size={9} className="shrink-0" /> {f.label}
                      </span>
                    ))}
                  </div>
                  <div className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate">{asset.hostname || asset.tombo || "Sem identificação"}</div>
                  {asset.subcategory?.fields?.length > 0 && (
                    <div className="text-xs text-slate-400 dark:text-gray-500 truncate">
                      {asset.subcategory.fields
                        .slice(0, 3)
                        .map((f) => asset.attributes?.[f.key])
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0 space-y-0.5">
                  {asset.ticket && (
                    <div className="text-xs text-brand-500 dark:text-brand-400 flex items-center gap-1 justify-end font-mono">
                      <ClipboardList size={10} /> {asset.ticket.ticketNumber}
                    </div>
                  )}
                  {asset.setor && (
                    <div className="text-xs text-slate-500 dark:text-gray-400 flex items-center gap-1 justify-end">
                      <MapPin size={10} /> {asset.setor}
                    </div>
                  )}
                  {(asset.assignedUser?.name || asset.responsavel) && (
                    <div className="text-xs text-slate-400 dark:text-gray-500 flex items-center gap-1 justify-end">
                      <User size={10} /> {asset.assignedUser?.name || asset.responsavel}
                    </div>
                  )}
                </div>

                <ChevronRight size={16} className="text-slate-300 dark:text-gray-600 group-hover:text-brand-500 transition shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </main>

      {showCreate && selectedSub && (
        <CreateAssetModal subcategory={selectedSub} onClose={() => setCreate(false)} onCreate={handleCreated} />
      )}

      {showBulkDeleteConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget && !bulkDeleting) setShowBulkDeleteConfirm(false); }}
        >
          <div className="card w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400">
                <Trash2 size={20} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">
                  Excluir {selectedIds.size} {selectedIds.size === 1 ? "item" : "itens"}?
                </h3>
                <p className="text-xs text-slate-500 dark:text-gray-400">Esta ação não pode ser desfeita.</p>
              </div>
            </div>
            <p className="text-sm text-slate-700 dark:text-gray-300">
              Todo o histórico dos itens selecionados será removido junto.
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowBulkDeleteConfirm(false)} disabled={bulkDeleting} className="btn-secondary text-sm py-2 px-4">
                Cancelar
              </button>
              <button
                onClick={handleBulkDelete} disabled={bulkDeleting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
              >
                {bulkDeleting ? <Spinner className="h-4 w-4" /> : <Trash2 size={14} />}
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
