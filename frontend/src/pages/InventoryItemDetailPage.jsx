import { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Spinner } from "../components/ui";
import { InventoryFieldsEditor, InventoryAttributesForm, InventoryAttributesChips } from "../components/inventoryFields";
import {
  Package, ArrowLeft, Edit2, Save, X, Plus, Tag,
  AlertTriangle, User, Trash2, CheckCircle, XCircle,
  Hash, History, ArrowDownCircle, ArrowUpCircle, Settings2,
  ClipboardList, Wrench,
} from "lucide-react";

const UNIT_OPTIONS = ["un", "cx", "par", "rolo", "m", "kg", "L", "pç"];

const UNIT_STATUS_STYLE = {
  DISPONIVEL: { cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300", label: "Disponível" },
  EM_USO:     { cls: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",         label: "Em uso"     },
  INATIVO:    { cls: "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400",              label: "Inativo"    },
};

const TRACKING_MODE_STYLE = {
  QUANTITY: { label: "Controlado por quantidade", cls: "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300" },
  UNITS:    { label: "Controlado por tombos/SN",  cls: "bg-violet-50 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300" },
};

const MOVEMENT_STYLE = {
  ENTRADA: { label: "Entrada", cls: "text-emerald-600 dark:text-emerald-400", Icon: ArrowDownCircle },
  SAIDA:   { label: "Saída",   cls: "text-red-500 dark:text-red-400",         Icon: ArrowUpCircle   },
  AJUSTE:  { label: "Ajuste",  cls: "text-slate-500 dark:text-gray-400",      Icon: Settings2        },
};

const inputCls = "w-full rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-slate-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500";
const labelCls = "block text-xs font-medium text-slate-600 dark:text-gray-400 mb-1";

function fmtDate(d) {
  return new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function fmtDateTime(d) {
  return new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// ── Add Unit Modal ─────────────────────────────────────────────────────────────
function AddUnitModal({ itemId, fields, onClose, onAdded }) {
  const [tombo, setTombo]   = useState("");
  const [note,  setNote]    = useState("");
  const [attributes, setAttributes] = useState({});
  const [saving, setSaving] = useState(false);
  const [err,    setErr]    = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setErr("");
    setSaving(true);
    try {
      const res = await api.post(`/inventory/${itemId}/units`, {
        tombo: tombo.trim() || null,
        note:  note.trim()  || null,
        attributes,
      });
      onAdded(res.data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao adicionar unidade.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-gray-700 overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-gray-700/60">
          <h2 className="text-base font-semibold text-slate-800 dark:text-gray-100 flex items-center gap-2">
            <Hash size={15} className="text-brand-600" />
            Adicionar unidade / tombo
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-200 text-xl leading-none">×</button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className={labelCls}>Tombo / SN <span className="text-slate-400">(opcional)</span></label>
            <input
              className={inputCls}
              value={tombo}
              onChange={(e) => setTombo(e.target.value)}
              placeholder="Ex: 3071, SN-ABC123..."
              autoFocus
            />
          </div>
          {fields?.length > 0 && (
            <InventoryAttributesForm fields={fields} values={attributes} onChange={setAttributes} />
          )}
          <div>
            <label className={labelCls}>Observação <span className="text-slate-400">(opcional)</span></label>
            <textarea
              className={`${inputCls} resize-none`}
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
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
              Adicionar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Edit Item Modal ────────────────────────────────────────────────────────────
function EditModal({ item, onClose, onSaved, categories, assetSubcategories }) {
  const [form, setForm] = useState({
    name:        item.name,
    description: item.description || "",
    unitMeasure: item.unitMeasure,
    quantity:    String(item.quantity ?? 0),
    requestable: item.requestable ?? true,
    category:    item.category || "",
    nucleo:      item.nucleo || "",
    status:      item.status,
    trackingMode: item.trackingMode || "QUANTITY",
    defaultAssetSubcategoryId: item.defaultAssetSubcategoryId ?? "",
  });
  const [fields, setFields] = useState(() => (item.fields || []).map((f) => ({ ...f, _keyEdited: true })));
  const [saving, setSaving] = useState(false);
  const [err,    setErr]    = useState("");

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
        status:      form.status,
        trackingMode: form.trackingMode,
        fields:      form.trackingMode === "UNITS" ? fields.map(({ _keyEdited, ...f }) => f) : [],
        defaultAssetSubcategoryId: form.defaultAssetSubcategoryId ? Number(form.defaultAssetSubcategoryId) : null,
      };
      const res = await api.patch(`/inventory/${item.id}`, payload);
      onSaved(res.data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-gray-700 overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-gray-700/60">
          <h2 className="text-base font-semibold text-slate-800 dark:text-gray-100 flex items-center gap-2">
            <Edit2 size={15} className="text-brand-600" />
            Editar item
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-200 text-xl leading-none">×</button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className={labelCls}>Nome *</label>
            <input className={inputCls} value={form.name} onChange={(e) => set("name", e.target.value)} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Categoria</label>
              <input
                className={inputCls}
                value={form.category}
                onChange={(e) => set("category", e.target.value)}
                list="edit-cat-suggestions"
                placeholder="Opcional"
              />
              <datalist id="edit-cat-suggestions">
                {categories.map((c) => <option key={c} value={c} />)}
              </datalist>
            </div>
            <div>
              <label className={labelCls}>Núcleo</label>
              <select className={inputCls} value={form.nucleo} onChange={(e) => set("nucleo", e.target.value)}>
                <option value="">Sem núcleo</option>
                <option value="NMT">NMT</option>
                <option value="NIR">NIR</option>
                <option value="NSS">NSS</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls}>Status</label>
            <select className={inputCls} value={form.status} onChange={(e) => set("status", e.target.value)}>
              <option value="ATIVO">Ativo</option>
              <option value="INATIVO">Inativo</option>
            </select>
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
              </button>
            </div>
          </div>

          {form.trackingMode === "UNITS" ? (
            <InventoryFieldsEditor fields={fields} onChange={setFields} />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Quantidade em estoque</label>
                <input type="number" min="0" className={inputCls} value={form.quantity} onChange={(e) => set("quantity", e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>Unidade de medida</label>
                <select className={inputCls} value={form.unitMeasure} onChange={(e) => set("unitMeasure", e.target.value)}>
                  {UNIT_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>
          )}

          <div>
            <label className={labelCls}>Subcategoria do Parqueamento</label>
            <select className={inputCls} value={form.defaultAssetSubcategoryId} onChange={(e) => set("defaultAssetSubcategoryId", e.target.value)}>
              <option value="">Não registrar no Parqueamento automaticamente</option>
              {assetSubcategories.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">
              Quando esse item sair do estoque — por um chamado ou por uma OS de entrega — o ativo criado no Parqueamento cai automaticamente nessa subcategoria.
            </p>
          </div>

          <div>
            <label className={labelCls}>Descrição</label>
            <textarea
              className={`${inputCls} resize-none`}
              rows={2}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="Informações adicionais..."
            />
          </div>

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
              {saving ? <Spinner size="sm" /> : <Save size={14} />}
              Salvar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Unit Row (inline edit) ─────────────────────────────────────────────────────
function UnitRow({ unit, fields, onUpdated, onDeleted }) {
  const [editing,  setEditing]  = useState(false);
  const [tomboDft, setTomboDft] = useState(unit.tombo || "");
  const [statusDft,setStatusDft]= useState(unit.status);
  const [noteDft,  setNoteDft]  = useState(unit.note || "");
  const [attrsDft, setAttrsDft] = useState(unit.attributes || {});
  const [saving,   setSaving]   = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const res = await api.patch(`/inventory/units/${unit.id}`, {
        tombo:  tomboDft.trim() || null,
        status: statusDft,
        note:   noteDft.trim() || null,
        attributes: attrsDft,
      });
      onUpdated(res.data);
      setEditing(false);
    } catch (e) {
      alert(e.response?.data?.error || "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function del() {
    if (!window.confirm("Remover esta unidade?")) return;
    setDeleting(true);
    try {
      await api.delete(`/inventory/units/${unit.id}`);
      onDeleted(unit.id);
    } catch (e) {
      alert(e.response?.data?.error || "Erro ao excluir.");
      setDeleting(false);
    }
  }

  if (editing) {
    return (
      <tr className="bg-brand-50 dark:bg-brand-900/10">
        <td className="px-3 py-2 align-top">
          <input
            className="w-full rounded border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            value={tomboDft}
            onChange={(e) => setTomboDft(e.target.value)}
            placeholder="Tombo / SN"
            autoFocus
          />
        </td>
        <td className="px-3 py-2 align-top">
          <select
            className="rounded border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-sm focus:outline-none"
            value={statusDft}
            onChange={(e) => setStatusDft(e.target.value)}
          >
            <option value="DISPONIVEL">Disponível</option>
            <option value="EM_USO">Em uso</option>
            <option value="INATIVO">Inativo</option>
          </select>
        </td>
        {fields?.length > 0 && (
          <td className="px-3 py-2 align-top hidden lg:table-cell">
            <InventoryAttributesForm fields={fields} values={attrsDft} onChange={setAttrsDft} />
          </td>
        )}
        <td className="px-3 py-2 align-top hidden md:table-cell">
          <input
            className="w-full rounded border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-sm focus:outline-none"
            value={noteDft}
            onChange={(e) => setNoteDft(e.target.value)}
            placeholder="Observação"
          />
        </td>
        <td className="px-3 py-2 align-top hidden sm:table-cell text-xs text-slate-400" />
        <td className="px-3 py-2 align-top">
          <div className="flex items-center gap-1">
            <button onClick={save} disabled={saving} className="flex h-7 w-7 items-center justify-center rounded bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white transition">
              {saving ? <Spinner size="sm" /> : <Save size={13} />}
            </button>
            <button onClick={() => setEditing(false)} className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 dark:border-gray-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-gray-800 transition">
              <X size={13} />
            </button>
          </div>
        </td>
      </tr>
    );
  }

  const { cls, label } = UNIT_STATUS_STYLE[unit.status];

  return (
    <tr className="hover:bg-slate-50 dark:hover:bg-gray-800/50 transition group">
      <td className="px-3 py-2.5">
        {unit.tombo
          ? <span className="font-mono text-sm bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-gray-300 px-2 py-0.5 rounded">{unit.tombo}</span>
          : <span className="text-xs text-slate-400 dark:text-gray-500 italic">Sem tombo</span>
        }
      </td>
      <td className="px-3 py-2.5">
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>
          {label}
        </span>
      </td>
      {fields?.length > 0 && (
        <td className="px-3 py-2.5 hidden lg:table-cell max-w-[240px]">
          <InventoryAttributesChips fields={fields} attributes={unit.attributes} />
        </td>
      )}
      <td className="px-3 py-2.5 hidden md:table-cell text-xs text-slate-500 dark:text-gray-400">
        {unit.note || <span className="italic text-slate-300 dark:text-gray-600">—</span>}
      </td>
      <td className="px-3 py-2.5 hidden sm:table-cell text-xs text-slate-400 dark:text-gray-500">
        <div className="flex items-center gap-1">
          <User size={10} />
          {unit.createdBy?.name}
          <span className="ml-1 text-slate-300 dark:text-gray-600">{fmtDate(unit.createdAt)}</span>
        </div>
      </td>
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
          <button onClick={() => setEditing(true)} className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 dark:border-gray-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-gray-800 transition">
            <Edit2 size={12} />
          </button>
          <button onClick={del} disabled={deleting} className="flex h-7 w-7 items-center justify-center rounded border border-red-200 dark:border-red-900/50 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition disabled:opacity-50">
            {deleting ? <Spinner size="sm" /> : <Trash2 size={12} />}
          </button>
        </div>
      </td>
    </tr>
  );
}

// ── Movimentações ────────────────────────────────────────────────────────────
function MovementsSection({ itemId }) {
  const [movements, setMovements] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.get(`/inventory/${itemId}/movements`)
      .then((r) => { if (!cancelled) setMovements(r.data); })
      .catch(() => { if (!cancelled) setMovements([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [itemId]);

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-4 border-b border-slate-100 dark:border-gray-700/60">
        <History size={15} className="text-slate-400" />
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200">Movimentações</h2>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10"><Spinner /></div>
      ) : movements.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center gap-2">
          <History size={24} className="text-slate-200 dark:text-gray-700" />
          <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma movimentação registrada ainda.</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-50 dark:divide-gray-700/40">
          {movements.map((m) => {
            const { label, cls, Icon } = MOVEMENT_STYLE[m.type] || MOVEMENT_STYLE.AJUSTE;
            return (
              <div key={m.id} className="flex items-start gap-3 px-5 py-3">
                <Icon size={16} className={`mt-0.5 shrink-0 ${cls}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap text-sm">
                    <span className={`font-medium ${cls}`}>{label}</span>
                    <span className="text-slate-700 dark:text-gray-300">{m.quantity}</span>
                    {m.ticket && (
                      <Link to={`/painel/chamado/${m.ticket.id}`} className="flex items-center gap-1 text-xs text-brand-600 dark:text-brand-400 hover:underline">
                        <ClipboardList size={11} /> {m.ticket.ticketNumber}
                      </Link>
                    )}
                    {m.workOrder && (
                      <Link to={`/painel/os/${m.workOrder.id}`} className="flex items-center gap-1 text-xs text-brand-600 dark:text-brand-400 hover:underline">
                        <Wrench size={11} /> {m.workOrder.osNumber}
                      </Link>
                    )}
                  </div>
                  {m.note && <div className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">{m.note}</div>}
                  <div className="flex items-center gap-1 text-xs text-slate-400 dark:text-gray-500 mt-1">
                    <User size={10} /> {m.createdBy?.name}
                    {m.deliveredTo && <span>· entregue a {m.deliveredTo.name}</span>}
                    <span className="ml-1">· {fmtDateTime(m.createdAt)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function InventoryItemDetailPage() {
  const { id }       = useParams();
  const navigate     = useNavigate();
  const { user }     = useAuth();
  const addToast     = useToast();

  const [item,       setItem]       = useState(null);
  const [loading,    setLoading]    = useState(true);
  const [categories, setCategories] = useState([]);
  const [assetSubcategories, setAssetSubcategories] = useState([]);
  const [showAddUnit, setShowAddUnit] = useState(false);
  const [showEdit,    setShowEdit]    = useState(false);
  const [deleting,    setDeleting]    = useState(false);

  const isAdmin = user?.role === "ADMIN";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/inventory/${id}`);
      setItem(res.data);
    } catch {
      addToast({ message: "Item não encontrado.", type: "error" });
      navigate("/painel/inventario");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    api.get("/inventory/categories").then((r) => setCategories(r.data)).catch(() => {});
    api.get("/asset-subcategories").then((r) => setAssetSubcategories(r.data)).catch(() => {});
  }, []);

  function handleUnitAdded(unit) {
    setShowAddUnit(false);
    addToast({ message: "Unidade adicionada!", type: "success" });
    setItem((prev) => ({ ...prev, units: [...(prev.units || []), unit] }));
  }

  function handleUnitUpdated(updated) {
    setItem((prev) => ({
      ...prev,
      units: prev.units.map((u) => u.id === updated.id ? updated : u),
    }));
  }

  function handleUnitDeleted(unitId) {
    addToast({ message: "Unidade removida.", type: "success" });
    setItem((prev) => ({
      ...prev,
      units: prev.units.filter((u) => u.id !== unitId),
    }));
  }

  function handleSaved(updated) {
    setShowEdit(false);
    addToast({ message: "Item atualizado!", type: "success" });
    setItem((prev) => ({ ...prev, ...updated }));
  }

  async function handleDelete() {
    if (!window.confirm(`Excluir "${item.name}" permanentemente?`)) return;
    setDeleting(true);
    try {
      await api.delete(`/inventory/${item.id}`);
      addToast({ message: "Item excluído.", type: "success" });
      navigate("/painel/inventario");
    } catch (e) {
      addToast({ message: e.response?.data?.error || "Erro ao excluir.", type: "error" });
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
        <div className="flex items-center justify-center py-24"><Spinner /></div>
      </div>
    );
  }

  if (!item) return null;

  const units      = item.units || [];
  const fields     = item.fields || [];
  const usesUnits  = item.trackingMode === "UNITS";
  const disponivel = units.filter((u) => u.status === "DISPONIVEL").length;
  const emUso      = units.filter((u) => u.status === "EM_USO").length;
  const inativo    = units.filter((u) => u.status === "INATIVO").length;

  const StatusIcon  = item.status === "ATIVO" ? CheckCircle : XCircle;
  const statusColor = item.status === "ATIVO"
    ? "text-emerald-600 dark:text-emerald-400"
    : "text-slate-400 dark:text-gray-500";

  const trackingStyle = TRACKING_MODE_STYLE[item.trackingMode] || TRACKING_MODE_STYLE.QUANTITY;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      <main className="max-w-4xl mx-auto px-4 py-6 space-y-5">

        {/* Breadcrumb + actions */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <Link to="/painel/inventario" className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-gray-400 hover:text-brand-600 dark:hover:text-brand-400 transition">
            <ArrowLeft size={14} />
            Estoque
          </Link>
          <div className="flex items-center gap-2 flex-wrap">
            {usesUnits && (
              <button
                onClick={() => setShowAddUnit(true)}
                className="flex items-center gap-1.5 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium px-3 py-1.5 rounded-lg transition"
              >
                <Plus size={14} />
                Adicionar tombo
              </button>
            )}
            <button
              onClick={() => setShowEdit(true)}
              className="flex items-center gap-1.5 border border-slate-200 dark:border-gray-700 text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800 text-sm px-3 py-1.5 rounded-lg transition"
            >
              <Edit2 size={14} />
              Editar
            </button>
            {isAdmin && (
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex items-center gap-1.5 border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 text-sm px-3 py-1.5 rounded-lg transition disabled:opacity-50"
              >
                {deleting ? <Spinner size="sm" /> : <Trash2 size={14} />}
                Excluir
              </button>
            )}
          </div>
        </div>

        {/* Item info card — blocos: identidade / controle de estoque / metadados */}
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-slate-200 dark:border-gray-700 p-6 space-y-5">
          {/* Identidade */}
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-900/20 shrink-0">
              <Package size={22} className="text-brand-600 dark:text-brand-400" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-bold text-slate-800 dark:text-gray-100">{item.name}</h1>
                <span className={`flex items-center gap-1 text-xs font-medium ${statusColor}`}>
                  <StatusIcon size={13} />
                  {item.status === "ATIVO" ? "Ativo" : "Inativo"}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap mt-1.5">
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${trackingStyle.cls}`}>{trackingStyle.label}</span>
                {item.category && (
                  <span className="inline-flex items-center gap-1 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full text-xs"><Tag size={10} />{item.category}</span>
                )}
                {item.nucleo && (
                  <span className="text-xs text-slate-500 dark:text-gray-400 bg-slate-100 dark:bg-gray-800 px-2 py-0.5 rounded-full">{item.nucleo}</span>
                )}
                {item.requestable === false && (
                  <span className="text-xs font-medium text-slate-400 dark:text-gray-500">
                    Não aparece na busca de chamados
                  </span>
                )}
              </div>
              {item.description && (
                <p className="mt-2 text-sm text-slate-500 dark:text-gray-400">{item.description}</p>
              )}
            </div>
          </div>

          {/* Controle de estoque — só o bloco relevante ao trackingMode */}
          <div className="pt-4 border-t border-slate-100 dark:border-gray-800">
            {usesUnits ? (
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-gray-400 mb-0.5">Disponíveis</div>
                  <div className={`text-2xl font-bold ${disponivel === 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                    {disponivel}
                  </div>
                  {units.length === 0 && (
                    <div className="mt-0.5 text-xs text-slate-400 dark:text-gray-500">Nenhum tombo cadastrado</div>
                  )}
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-gray-400 mb-0.5">Em uso</div>
                  <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">{emUso}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-gray-400 mb-0.5">Inativos</div>
                  <div className="text-2xl font-bold text-slate-400 dark:text-gray-500">{inativo}</div>
                </div>
              </div>
            ) : (
              <div>
                <div className="text-xs text-slate-500 dark:text-gray-400 mb-0.5">Quantidade em estoque</div>
                <div className={`text-2xl font-bold ${item.quantity === 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                  {item.quantity ?? 0}
                  <span className="text-sm font-normal text-slate-400 ml-1">{item.unitMeasure}</span>
                </div>
              </div>
            )}
          </div>

          {/* Metadados */}
          <div className="pt-4 border-t border-slate-100 dark:border-gray-800 flex items-center gap-1.5 text-xs text-slate-400 dark:text-gray-500">
            <User size={12} />
            Cadastrado por {item.createdBy?.name || "—"} em {new Date(item.createdAt).toLocaleDateString("pt-BR")}
          </div>
        </div>

        {/* Units table — só faz sentido pra itens controlados por tombo/unidade */}
        {usesUnits && (
          <div className="bg-white dark:bg-gray-900 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-gray-700/60">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 flex items-center gap-2">
                <Hash size={15} className="text-slate-400" />
                Tombos / Unidades
              </h2>
              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-gray-400">
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">{disponivel} disponível</span>
                {emUso > 0 && <span className="text-amber-600 dark:text-amber-400 font-medium">{emUso} em uso</span>}
                {inativo > 0 && <span>{inativo} inativo</span>}
                <button
                  onClick={() => setShowAddUnit(true)}
                  className="flex items-center gap-1 text-brand-600 dark:text-brand-400 hover:underline font-medium"
                >
                  <Plus size={12} /> Adicionar
                </button>
              </div>
            </div>

            {units.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
                <Hash size={28} className="text-slate-200 dark:text-gray-700" />
                <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum tombo cadastrado.</p>
                <button onClick={() => setShowAddUnit(true)} className="text-brand-600 text-sm font-medium hover:underline flex items-center gap-1">
                  <Plus size={13} /> Adicionar primeiro tombo
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-gray-700/60">
                    <th className="text-left px-3 py-2.5 text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide">Tombo / SN</th>
                    <th className="text-left px-3 py-2.5 text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide">Status</th>
                    {fields.length > 0 && (
                      <th className="text-left px-3 py-2.5 text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide hidden lg:table-cell">Detalhes</th>
                    )}
                    <th className="text-left px-3 py-2.5 text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide hidden md:table-cell">Observação</th>
                    <th className="text-left px-3 py-2.5 text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide hidden sm:table-cell">Cadastrado por</th>
                    <th className="w-20" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50 dark:divide-gray-700/40">
                  {units.map((unit) => (
                    <UnitRow
                      key={unit.id}
                      unit={unit}
                      fields={fields}
                      onUpdated={handleUnitUpdated}
                      onDeleted={handleUnitDeleted}
                    />
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>
        )}

        <MovementsSection itemId={item.id} />
      </main>

      {showAddUnit && (
        <AddUnitModal itemId={item.id} fields={fields} onClose={() => setShowAddUnit(false)} onAdded={handleUnitAdded} />
      )}
      {showEdit && (
        <EditModal item={item} onClose={() => setShowEdit(false)} onSaved={handleSaved} categories={categories} assetSubcategories={assetSubcategories} />
      )}
    </div>
  );
}
