import { useEffect, useState, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { Spinner } from "../components/ui";
import { InventoryFieldsEditor } from "../components/inventoryFields";
import {
  Package, Plus, Search, AlertTriangle, LayoutGrid, List, Layers, Tag,
} from "lucide-react";

const UNIT_OPTIONS = ["un", "cx", "par", "rolo", "m", "kg", "L", "pç"];
const VIEW_MODE_KEY = "hd_inventory_view_mode";

const NUCLEO_LABEL = { NMT: "NMT", NIR: "NIR", NSS: "NSS", NONE: "Sem núcleo" };

const STATUS_TABS = [
  { key: "ATIVO",   label: "Ativos"   },
  { key: "INATIVO", label: "Inativos" },
  { key: "",        label: "Todos"    },
];

const TRACKING_MODE_STYLE = {
  QUANTITY: { label: "Quantidade", cls: "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300" },
  UNITS:    { label: "Tombos",     cls: "bg-violet-50 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300" },
};

function TrackingModeBadge({ mode }) {
  const style = TRACKING_MODE_STYLE[mode] || TRACKING_MODE_STYLE.QUANTITY;
  return <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${style.cls}`}>{style.label}</span>;
}

// ── Create Item Modal ─────────────────────────────────────────────────────────
function CreateItemModal({ onClose, onCreate, categories, assetSubcategories }) {
  const [form, setForm] = useState({
    name: "", description: "", unitMeasure: "un", quantity: "0", category: "", nucleo: "", requestable: true,
    defaultAssetSubcategoryId: "", trackingMode: "QUANTITY",
  });
  const [fields, setFields] = useState([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  function set(k, v) { setForm((f) => ({ ...f, [k]: v })); }

  async function handleSubmit(e) {
    e.preventDefault();
    setErr("");
    if (!form.name.trim()) return setErr("Informe o nome do item.");
    setSaving(true);
    try {
      const payload = {
        name:        form.name.trim(),
        description: form.description.trim() || null,
        unitMeasure: form.unitMeasure,
        quantity:    Number(form.quantity) || 0,
        requestable: form.requestable,
        category:    form.category.trim() || null,
        nucleo:      form.nucleo || null,
        trackingMode: form.trackingMode,
        fields:      form.trackingMode === "UNITS" ? fields.map(({ _keyEdited, ...f }) => f) : [],
        defaultAssetSubcategoryId: form.defaultAssetSubcategoryId ? Number(form.defaultAssetSubcategoryId) : null,
      };
      const res = await api.post("/inventory", payload);
      onCreate(res.data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao criar item.");
    } finally {
      setSaving(false);
    }
  }

  const inputCls = "w-full rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-slate-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500";
  const labelCls = "block text-xs font-medium text-slate-600 dark:text-gray-400 mb-1";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-lg bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-gray-700 overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-gray-700/60">
          <h2 className="text-base font-semibold text-slate-800 dark:text-gray-100 flex items-center gap-2">
            <Package size={16} className="text-brand-600" />
            Novo item
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-200 text-xl leading-none">×</button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className={labelCls}>Nome *</label>
            <input className={inputCls} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex: Cabo HDMI, Mouse Logitech..." />
          </div>

          <div>
            <label className={labelCls}>Categoria <span className="text-slate-400">(opcional)</span></label>

            {/* Chips das categorias já cadastradas */}
            {categories.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => set("category", form.category === c ? "" : c)}
                    className={`text-xs px-2.5 py-1 rounded-full border font-medium transition ${
                      form.category === c
                        ? "bg-brand-600 text-white border-brand-600"
                        : "border-slate-200 dark:border-gray-700 text-slate-600 dark:text-gray-400 hover:border-brand-400 dark:hover:border-brand-500 hover:text-brand-600 dark:hover:text-brand-400"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}

            {/* Input para nova categoria */}
            <input
              className={inputCls}
              value={form.category}
              onChange={(e) => set("category", e.target.value)}
              placeholder={categories.length > 0 ? "Ou digite uma nova categoria..." : "Ex: Periférico, Cabo..."}
            />
          </div>

          <div>
            <label className={labelCls}>Núcleo <span className="text-slate-400">(opcional)</span></label>
            <select className={inputCls} value={form.nucleo} onChange={(e) => set("nucleo", e.target.value)}>
              <option value="">Sem núcleo</option>
              <option value="NMT">NMT – Manutenção Técnica</option>
              <option value="NIR">NIR – Infraestrutura e Redes</option>
              <option value="NSS">NSS – Suporte e Sistemas</option>
            </select>
          </div>

          <div>
            <label className={labelCls}>Subcategoria do Parqueamento <span className="text-slate-400">(opcional)</span></label>
            <select className={inputCls} value={form.defaultAssetSubcategoryId} onChange={(e) => set("defaultAssetSubcategoryId", e.target.value)}>
              <option value="">Não registrar no Parqueamento automaticamente</option>
              {assetSubcategories.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">
              Quando esse item sair do estoque — por um chamado ou por uma OS de entrega — o ativo criado no Parqueamento cai automaticamente nessa subcategoria.
            </p>
          </div>

          <div>
            <label className={labelCls}>Como esse item é controlado?</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => set("trackingMode", "QUANTITY")}
                className={`rounded-lg border px-3 py-2.5 text-left transition ${
                  form.trackingMode === "QUANTITY"
                    ? "border-brand-500 bg-brand-50 dark:bg-brand-900/20 ring-1 ring-brand-500"
                    : "border-slate-200 dark:border-gray-700 hover:border-brand-300"
                }`}
              >
                <div className="text-sm font-medium text-slate-800 dark:text-gray-100">Quantidade</div>
                <div className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Só um número (ex: 30 canetas)</div>
              </button>
              <button
                type="button"
                onClick={() => set("trackingMode", "UNITS")}
                className={`rounded-lg border px-3 py-2.5 text-left transition ${
                  form.trackingMode === "UNITS"
                    ? "border-brand-500 bg-brand-50 dark:bg-brand-900/20 ring-1 ring-brand-500"
                    : "border-slate-200 dark:border-gray-700 hover:border-brand-300"
                }`}
              >
                <div className="text-sm font-medium text-slate-800 dark:text-gray-100">Tombos / SN</div>
                <div className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Unidades individuais (ex: 3 notebooks)</div>
              </button>
            </div>
          </div>

          {form.trackingMode === "UNITS" ? (
            <>
              <InventoryFieldsEditor fields={fields} onChange={setFields} />
              <p className="text-xs text-slate-400 dark:text-gray-500">
                Tombos/SNs são adicionados individualmente após criar o item.
              </p>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Unidade de medida</label>
                <select className={inputCls} value={form.unitMeasure} onChange={(e) => set("unitMeasure", e.target.value)}>
                  {UNIT_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Quantidade em estoque</label>
                <input type="number" min="0" className={inputCls} value={form.quantity} onChange={(e) => set("quantity", e.target.value)} />
              </div>
            </div>
          )}

          <label className="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={form.requestable}
              onChange={(e) => set("requestable", e.target.checked)}
            />
            <span className="text-sm text-slate-700 dark:text-gray-300">
              Pode ser solicitado em chamados
              <span className="block text-xs text-slate-400 dark:text-gray-500 font-normal">
                Aparece na busca do campo "Item de inventário" ao abrir um chamado
              </span>
            </span>
          </label>

          <div>
            <label className={labelCls}>Descrição <span className="text-slate-400">(opcional)</span></label>
            <textarea
              className={`${inputCls} resize-none`}
              rows={2}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="Informações adicionais..."
            />
          </div>

          {err && (
            <p className="flex items-center gap-1.5 text-sm text-red-600 dark:text-red-400">
              <AlertTriangle size={14} /> {err}
            </p>
          )}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-slate-200 dark:border-gray-700 py-2 text-sm text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800 transition">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="flex-1 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-60 py-2 text-sm font-medium text-white transition flex items-center justify-center gap-1.5">
              {saving ? <Spinner size="sm" /> : <Plus size={14} />}
              Criar item
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Cartão de item (view grade) ─────────────────────────────────────────────────
function InventoryCard({ item }) {
  const usesQuantity = item.trackingMode !== "UNITS";
  const available = usesQuantity ? (item.quantity ?? 0) : (item.disponivel ?? 0);
  const emUso = item.emUso ?? 0;
  const isInactive = item.status === "INATIVO";

  return (
    <Link
      to={`/painel/inventario/${item.id}`}
      className={`card p-4 flex flex-col gap-3 hover:shadow-md hover:-translate-y-0.5 transition group ${isInactive ? "opacity-60" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400 shrink-0">
          <Package size={20} />
        </div>
        <div className="flex flex-col items-end gap-1 max-w-[55%]">
          <TrackingModeBadge mode={item.trackingMode} />
          {item.category && (
            <span className="text-[11px] font-medium text-slate-500 dark:text-gray-400 bg-slate-100 dark:bg-gray-800 px-2 py-0.5 rounded-full truncate max-w-full">
              {item.category}
            </span>
          )}
        </div>
      </div>

      <div className="text-sm font-semibold text-slate-800 dark:text-gray-100 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition line-clamp-2 min-h-[2.5em]">
        {item.name}
      </div>

      <div className="flex items-end justify-between pt-2 border-t border-slate-100 dark:border-gray-800">
        <div>
          <div className={`text-2xl font-bold leading-none ${available === 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
            {available}
          </div>
          <div className="text-[11px] text-slate-400 dark:text-gray-500 mt-1">disponível{usesQuantity ? ` · ${item.unitMeasure}` : ""}</div>
        </div>
        {emUso > 0 && (
          <div className="text-right">
            <div className="text-base font-semibold text-slate-500 dark:text-gray-400 leading-none">{emUso}</div>
            <div className="text-[11px] text-slate-400 dark:text-gray-500 mt-1">em uso</div>
          </div>
        )}
      </div>
    </Link>
  );
}

// ── Linha de item (view lista) ──────────────────────────────────────────────────
function InventoryListRow({ item }) {
  const usesQuantity = item.trackingMode !== "UNITS";
  const available = usesQuantity ? (item.quantity ?? 0) : (item.disponivel ?? 0);
  const emUso = item.emUso ?? 0;
  const isInactive = item.status === "INATIVO";

  return (
    <Link
      to={`/painel/inventario/${item.id}`}
      className={`flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/60 transition ${isInactive ? "opacity-60" : ""}`}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-gray-800 text-slate-400 dark:text-gray-500">
        <Package size={16} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate">{item.name}</span>
          <TrackingModeBadge mode={item.trackingMode} />
          {isInactive && <span className="text-[11px] text-slate-400 dark:text-gray-500">Inativo</span>}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-gray-500 mt-0.5">
          {item.category && <span className="flex items-center gap-1"><Tag size={10} />{item.category}</span>}
          {item.nucleo && <span>{item.nucleo}</span>}
        </div>
      </div>
      <div className="text-right shrink-0 w-20">
        <div className={`text-base font-semibold leading-none ${available === 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
          {available}
        </div>
        <div className="text-[10px] text-slate-400 dark:text-gray-500 mt-0.5">disponível</div>
      </div>
      <div className="text-right shrink-0 w-16">
        <div className="text-base font-semibold text-slate-500 dark:text-gray-400 leading-none">{emUso || "—"}</div>
        <div className="text-[10px] text-slate-400 dark:text-gray-500 mt-0.5">em uso</div>
      </div>
    </Link>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function InventoryPage() {
  // Items state
  const [items, setItems]               = useState([]);
  const [total, setTotal]               = useState(0);
  const [loadingItems, setLoadingItems] = useState(true);
  const [search, setSearch]             = useState("");
  const [filterCat, setFilterCat]       = useState("");
  const [filterNucleo, setFilterNucleo] = useState("");
  const [filterStatus, setFilterStatus] = useState("ATIVO");
  const [categories, setCategories]     = useState([]);
  const [assetSubcategories, setAssetSubcategories] = useState([]);
  const [showCreateItem, setShowCreateItem] = useState(false);
  const [viewMode, setViewMode] = useState(() => localStorage.getItem(VIEW_MODE_KEY) || "grid");

  const addToast = useToast();

  useEffect(() => { localStorage.setItem(VIEW_MODE_KEY, viewMode); }, [viewMode]);

  // Load items
  const loadItems = useCallback(async () => {
    setLoadingItems(true);
    try {
      const params = new URLSearchParams({ limit: "200" });
      if (search)       params.set("search", search);
      if (filterCat)    params.set("category", filterCat);
      if (filterNucleo) params.set("nucleo", filterNucleo);
      if (filterStatus) params.set("status", filterStatus);
      const res = await api.get(`/inventory?${params}`);
      setItems(res.data.items);
      setTotal(res.data.total);
    } catch {
      addToast({ message: "Erro ao carregar inventário", type: "error" });
    } finally {
      setLoadingItems(false);
    }
  }, [search, filterCat, filterNucleo, filterStatus]);

  useEffect(() => { loadItems(); }, [loadItems]);
  // Reload data when the window regains focus (user returns from another page/tab)
  useEffect(() => {
    function onFocus() { loadItems(); }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadItems]);

  useEffect(() => {
    api.get("/inventory/categories").then((r) => setCategories(r.data)).catch(() => {});
    api.get("/asset-subcategories").then((r) => setAssetSubcategories(r.data)).catch(() => {});
  }, []);

  const stats = useMemo(() => {
    const zerados = items.filter((i) => {
      if (i.status !== "ATIVO") return false;
      const usesQuantity = i.trackingMode !== "UNITS";
      return (usesQuantity ? (i.quantity ?? 0) : (i.disponivel ?? 0)) === 0;
    }).length;
    const emUso = items.reduce((acc, i) => acc + (i.emUso ?? 0), 0);
    const cats = new Set(items.map((i) => i.category).filter(Boolean));
    return { zerados, emUso, categorias: cats.size };
  }, [items]);

  function handleItemCreated(item) {
    setShowCreateItem(false);
    addToast({ message: "Item criado! Agora adicione os tombos/SNs na página do item.", type: "success" });
    loadItems();
    if (item.category && !categories.includes(item.category)) {
      setCategories((c) => [...c, item.category].sort());
    }
  }

  const chipCls = (active) =>
    `text-xs px-2.5 py-1 rounded-full border font-medium transition ${
      active
        ? "bg-brand-600 text-white border-brand-600"
        : "border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 hover:border-brand-400 hover:text-brand-600 dark:hover:text-brand-400"
    }`;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">

        {/* Page header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-800 dark:text-gray-100 flex items-center gap-2">
              <Package size={20} className="text-brand-600" />
              Estoque
            </h1>
            <p className="text-sm text-slate-500 dark:text-gray-400 mt-0.5">
              {total} {total === 1 ? "item cadastrado" : "itens cadastrados"}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border border-slate-200 dark:border-gray-700 overflow-hidden shrink-0">
              <button
                onClick={() => setViewMode("grid")}
                title="Visualização em grade"
                className={`flex items-center justify-center h-9 w-9 transition ${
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
                className={`flex items-center justify-center h-9 w-9 transition border-l border-slate-200 dark:border-gray-700 ${
                  viewMode === "list"
                    ? "bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400"
                    : "text-slate-400 dark:text-gray-500 hover:bg-slate-50 dark:hover:bg-gray-800"
                }`}
              >
                <List size={15} />
              </button>
            </div>
            <button
              onClick={() => setShowCreateItem(true)}
              className="flex items-center gap-1.5 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition shadow-sm"
            >
              <Plus size={15} />
              Novo item
            </button>
          </div>
        </div>

        {/* Resumo geral */}
        {!loadingItems && items.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="card p-3.5">
              <div className="text-xs text-slate-500 dark:text-gray-400">Exibindo agora</div>
              <div className="text-xl font-bold text-slate-800 dark:text-gray-100 mt-0.5">{items.length}</div>
            </div>
            <div className="card p-3.5">
              <div className="text-xs text-slate-500 dark:text-gray-400">Indisponíveis</div>
              <div className={`text-xl font-bold mt-0.5 ${stats.zerados > 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-800 dark:text-gray-100"}`}>{stats.zerados}</div>
            </div>
            <div className="card p-3.5">
              <div className="text-xs text-slate-500 dark:text-gray-400">Em uso</div>
              <div className="text-xl font-bold text-slate-800 dark:text-gray-100 mt-0.5">{stats.emUso}</div>
            </div>
            <div className="card p-3.5">
              <div className="text-xs text-slate-500 dark:text-gray-400">Categorias</div>
              <div className="text-xl font-bold text-slate-800 dark:text-gray-100 mt-0.5">{stats.categorias}</div>
            </div>
          </div>
        )}

        {/* Busca */}
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm text-slate-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
            placeholder="Buscar por nome, categoria ou tombo..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Tabs de status */}
        <div className="flex items-center gap-1 border-b border-slate-200 dark:border-gray-700">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setFilterStatus(tab.key)}
              className={`relative pb-2 px-2 text-sm font-medium transition ${
                filterStatus === tab.key
                  ? "text-brand-600 dark:text-brand-400"
                  : "text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200"
              }`}
            >
              {tab.label}
              {filterStatus === tab.key && (
                <span className="absolute left-0 right-0 -bottom-px h-0.5 bg-brand-600 dark:bg-brand-400 rounded-full" />
              )}
            </button>
          ))}
        </div>

        {/* Filtros: categoria + núcleo */}
        <div className="flex flex-col gap-2">
          {categories.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs text-slate-400 dark:text-gray-500 flex items-center gap-1 mr-1"><Tag size={11} />Categoria</span>
              <button type="button" onClick={() => setFilterCat("")} className={chipCls(!filterCat)}>Todas</button>
              {categories.map((c) => (
                <button key={c} type="button" onClick={() => setFilterCat(filterCat === c ? "" : c)} className={chipCls(filterCat === c)}>
                  {c}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-slate-400 dark:text-gray-500 flex items-center gap-1 mr-1"><Layers size={11} />Núcleo</span>
            <button type="button" onClick={() => setFilterNucleo("")} className={chipCls(!filterNucleo)}>Todos</button>
            {["NMT", "NIR", "NSS", "NONE"].map((n) => (
              <button key={n} type="button" onClick={() => setFilterNucleo(filterNucleo === n ? "" : n)} className={chipCls(filterNucleo === n)}>
                {NUCLEO_LABEL[n]}
              </button>
            ))}
          </div>
        </div>

        {/* Itens */}
        {loadingItems ? (
          <div className="flex items-center justify-center py-16"><Spinner /></div>
        ) : items.length === 0 ? (
          <div className="card flex flex-col items-center justify-center py-16 text-center gap-3">
            <Package size={36} className="text-slate-300 dark:text-gray-600" />
            <p className="text-slate-500 dark:text-gray-400 text-sm">Nenhum item encontrado.</p>
            <button onClick={() => setShowCreateItem(true)} className="text-brand-600 text-sm font-medium hover:underline">
              Cadastrar primeiro item
            </button>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {items.map((item) => <InventoryCard key={item.id} item={item} />)}
          </div>
        ) : (
          <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
            {items.map((item) => <InventoryListRow key={item.id} item={item} />)}
          </div>
        )}
      </main>

      {showCreateItem && (
        <CreateItemModal
          onClose={() => setShowCreateItem(false)}
          onCreate={handleItemCreated}
          categories={categories}
          assetSubcategories={assetSubcategories}
        />
      )}

    </div>
  );
}
