import { useEffect, useState, useCallback } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { StatusBadge, Spinner, Linkify } from "../components/ui";
import DeliveryTermModal from "../components/DeliveryTermModal";
import GuestPickupModal from "../components/GuestPickupModal";
import { generateDeliveryTermPdf } from "../lib/guestReceiptPdf";
import { OS_STATUS_LABEL, OS_STATUS_STYLE } from "../lib/osConstants";
import {
  ArrowLeft, ChevronRight, Users, Wrench, Edit2, Check, X,
  Plus, Trash2, Link2, Unlink, AlertTriangle, CheckCircle2,
  Play, XCircle, Package, ClipboardCheck, ExternalLink, Monitor,
  ImageIcon, Upload, ZoomIn, UserCheck, RotateCcw, PackageCheck, Flag,
  Webhook, Send,
} from "lucide-react";

const STATUS_STYLE = OS_STATUS_STYLE;
const STATUS_LABEL = OS_STATUS_LABEL;

const ASSET_STATUS_LABEL = { ATIVO: "Ativo", INATIVO: "Inativo", MANUTENCAO: "Em manutenção", RECOLHIDO: "Recolhido" };
const ASSET_STATUS_STYLE = {
  ATIVO:      "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  INATIVO:    "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400",
  MANUTENCAO: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  RECOLHIDO:  "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
};

const AUTH_STATUS_LABEL = { PENDING: "Aguardando autorização", APPROVED: "Autorizada", REJECTED: "Recusada" };
const AUTH_STATUS_STYLE = {
  PENDING:  "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  APPROVED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  REJECTED: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
};

const DELIVERY_STATUS_LABEL = { PENDING: "Aguardando aceite", APPROVED: "Recebimento confirmado" };
const DELIVERY_STATUS_STYLE = {
  PENDING:  "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  APPROVED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
};

const TRANSITION_CONFIG = {
  EM_ANDAMENTO: { label: "Iniciar",  icon: Play,         cls: "bg-blue-600 hover:bg-blue-700 text-white" },
  CONCLUIDA:    { label: "Concluir", icon: CheckCircle2,  cls: "bg-emerald-600 hover:bg-emerald-700 text-white" },
  CANCELADA:    { label: "Cancelar", icon: XCircle,       cls: "bg-red-600 hover:bg-red-700 text-white" },
};

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function fmtFieldValue(field, raw) {
  if (field.type === "multiselect") {
    return Array.isArray(raw) && raw.length > 0 ? raw.join(", ") : "—";
  }
  if (field.type === "image") {
    if (Array.isArray(raw)) return raw.length > 0 ? `${raw.length} ${raw.length === 1 ? "imagem anexada" : "imagens anexadas"}` : "—";
    return raw ? "Imagem anexada" : "—";
  }
  if (raw === undefined || raw === null || raw === "") return "—";
  if (field.type === "checkbox") return raw ? "Sim" : "Não";
  if (field.type === "date" && raw)
    return new Date(raw + "T00:00:00").toLocaleDateString("pt-BR");
  if (field.type === "datetime" && raw)
    return new Date(raw).toLocaleString("pt-BR");
  return String(raw);
}

function OsStatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[status] || ""}`}>
      {STATUS_LABEL[status] || status}
    </span>
  );
}

function InfoRow({ label, value }) {
  return (
    <div>
      <div className="text-xs text-slate-400 dark:text-gray-500 mb-0.5">{label}</div>
      <div className="text-sm text-slate-800 dark:text-gray-100 whitespace-pre-wrap">{value ? <Linkify text={value} /> : "—"}</div>
    </div>
  );
}

// ── Campo dinâmico ────────────────────────────────────────────────────────────
function DynamicField({ field, value, onChange }) {
  const cls = "field-input text-sm";
  const val = value ?? "";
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

  if (field.type === "image") {
    const maxImages = field.maxImages || 1;
    if (maxImages <= 1) {
      return (
        <div>
          <label className="field-label">{field.label}{field.required && " *"}</label>
          {val ? (
            <div className="relative inline-block">
              <img src={val} alt={field.label} className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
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

    const arr = Array.isArray(value) ? value : (value ? [value] : []);
    function handleMultiFile(e) {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { setImgErr("Imagem muito grande. Máximo 2 MB."); return; }
      if (arr.length >= maxImages) return;
      setImgErr("");
      const reader = new FileReader();
      reader.onload = (ev) => onChange([...arr, ev.target.result]);
      reader.readAsDataURL(file);
    }
    return (
      <div>
        <label className="field-label">
          {field.label}{field.required && " *"}
          <span className="ml-1.5 text-xs font-normal text-slate-400 dark:text-gray-500">({arr.length}/{maxImages})</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {arr.map((src, i) => (
            <div key={i} className="relative">
              <img src={src} alt={`${field.label} ${i + 1}`} className="h-20 w-20 rounded-lg border border-slate-200 dark:border-gray-700 object-cover" />
              <button
                type="button"
                onClick={() => onChange(arr.filter((_, idx) => idx !== i))}
                className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
                title="Remover imagem"
              >
                <X size={11} />
              </button>
            </div>
          ))}
          {arr.length < maxImages && (
            <label className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
              <ImageIcon size={16} />
              <span className="text-[10px]">Adicionar</span>
              <input type="file" accept="image/*" className="sr-only" onChange={handleMultiFile} />
            </label>
          )}
        </div>
        {imgErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{imgErr}</p>}
      </div>
    );
  }

  if (field.type === "textarea") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <textarea rows={3} value={val} onChange={(e) => onChange(e.target.value)}
          required={field.required} className={`${cls} resize-none`} />
      </div>
    );
  }
  if (field.type === "select") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <select value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls}>
          <option value="">Selecione...</option>
          {(field.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
        </select>
      </div>
    );
  }
  if (field.type === "multiselect") {
    const arr = Array.isArray(value) ? value : [];
    if (!field.options || field.options.length === 0) {
      return (
        <div>
          <label className="field-label">{field.label}{field.required && " *"}</label>
          <p className="text-xs text-slate-400 dark:text-gray-500 italic">Nenhuma opção configurada para este campo.</p>
        </div>
      );
    }
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <div className="flex flex-col gap-1.5">
          {(field.options || []).map((opt) => {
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
                  onChange={() => onChange(checked ? arr.filter((o) => o !== opt) : [...arr, opt])}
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
  if (field.type === "date") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <input type="date" value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls} />
      </div>
    );
  }
  if (field.type === "datetime") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <input type="datetime-local" value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls} />
      </div>
    );
  }
  if (field.type === "number") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <input type="number" value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls} />
      </div>
    );
  }
  if (field.type === "checkbox") {
    return (
      <div className="flex items-center gap-2 pt-1">
        <input type="checkbox" id={`field-${field.key}`} checked={!!val} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded" />
        <label htmlFor={`field-${field.key}`} className="text-sm text-slate-700 dark:text-gray-300">{field.label}</label>
      </div>
    );
  }
  return (
    <div>
      <label className="field-label">{field.label}{field.required && " *"}</label>
      <input type="text" value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls} />
    </div>
  );
}

// ── Transition modal ──────────────────────────────────────────────────────────
function TransitionModal({ toStatus, onConfirm, onClose, initialProblema = "", initialSolucao = "", requiresDeliveryPhoto = false }) {
  const [note, setNote]           = useState("");
  const [relatorio, setRelatorio] = useState("");
  const [problema, setProblema]   = useState(initialProblema);
  const [solucao, setSolucao]     = useState(initialSolucao);
  const [deliveryPhoto, setDeliveryPhoto] = useState("");
  const [photoErr, setPhotoErr]   = useState("");
  const [saving, setSaving]       = useState(false);
  const [err, setErr]             = useState("");
  const isConcluida = toStatus === "CONCLUIDA";

  function handlePhotoFile(e, setPhoto) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setPhotoErr("Imagem muito grande. Máximo 5 MB.");
      return;
    }
    setPhotoErr("");
    const reader = new FileReader();
    reader.onload = (ev) => setPhoto(ev.target.result);
    reader.readAsDataURL(file);
  }

  async function confirm() {
    if (requiresDeliveryPhoto && !deliveryPhoto) {
      setErr("Anexe uma foto da entrega do equipamento para concluir esta OS.");
      return;
    }
    setErr("");
    setSaving(true);
    try {
      await onConfirm({
        toStatus,
        note:      note     || null,
        relatorio: relatorio || null,
        problema:  problema  || null,
        solucao:   solucao   || null,
        deliveryPhoto: requiresDeliveryPhoto ? deliveryPhoto : undefined,
      });
    } finally { setSaving(false); }
  }

  const cfg  = TRANSITION_CONFIG[toStatus];
  const Icon = cfg?.icon;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            toStatus === "CANCELADA" ? "bg-red-100 dark:bg-red-900/40 text-red-600" : "bg-brand-100 dark:bg-brand-900/40 text-brand-600"
          }`}>
            {Icon && <Icon size={20} />}
          </span>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">{cfg?.label} OS</h3>
        </div>

        {isConcluida && (
          <>
            <div>
              <label className="field-label">Problema identificado</label>
              <textarea
                rows={2} value={problema}
                onChange={(e) => setProblema(e.target.value)}
                placeholder="Qual foi o problema encontrado?..."
                className="field-input resize-none text-sm"
              />
            </div>
            <div>
              <label className="field-label">Solução aplicada</label>
              <textarea
                rows={2} value={solucao}
                onChange={(e) => setSolucao(e.target.value)}
                placeholder="O que foi feito para resolver?..."
                className="field-input resize-none text-sm"
              />
            </div>
            <div>
              <label className="field-label">Relatório de conclusão <span className="text-slate-400 font-normal">(opcional)</span></label>
              <textarea
                rows={2} value={relatorio}
                onChange={(e) => setRelatorio(e.target.value)}
                placeholder="Observações adicionais..."
                className="field-input resize-none text-sm"
              />
            </div>
            {requiresDeliveryPhoto && (
              <div>
                <label className="field-label">Foto da entrega do equipamento *</label>
                {deliveryPhoto ? (
                  <div className="relative inline-block">
                    <img src={deliveryPhoto} alt="Foto da entrega" className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
                    <button
                      type="button"
                      onClick={() => setDeliveryPhoto("")}
                      className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
                      title="Remover foto"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 py-4 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
                    <ImageIcon size={18} />
                    <span className="text-xs">Selecionar foto do equipamento entregue</span>
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => handlePhotoFile(e, setDeliveryPhoto)} />
                  </label>
                )}
                {photoErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{photoErr}</p>}
              </div>
            )}
          </>
        )}

        <div>
          <label className="field-label">Observação {isConcluida ? "(histórico)" : ""}</label>
          <textarea
            rows={2} value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Observação para o histórico..."
            className="field-input resize-none text-sm"
          />
        </div>

        {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            onClick={confirm} disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-60 ${cfg?.cls}`}
          >
            {saving ? <Spinner className="h-4 w-4" /> : Icon && <Icon size={14} />}
            {cfg?.label}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Itens do estoque de uma OS de Evento ────────────────────────────────────────
const ITEM_HISTORY_ACTION_LABEL = {
  ADDED:            "Adicionado",
  QUANTITY_CHANGED: "Quantidade alterada",
  REMOVED:          "Removido",
  RETURNED:         "Devolvido",
  NOT_RETURNED:     "Não devolvido",
};

function EventItemsCard({ os, canEdit, onUpdated }) {
  const [showPicker, setShowPicker]   = useState(false);
  const [search, setSearch]           = useState("");
  const [results, setResults]         = useState([]);
  const [searching, setSearching]     = useState(false);
  const [selected, setSelected]       = useState([]);
  const [adding, setAdding]           = useState(false);
  const [addErr, setAddErr]           = useState("");
  const [editingRowId, setEditingRowId] = useState(null);
  const [editQty, setEditQty]         = useState("");
  const [savingQty, setSavingQty]     = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const [removingId, setRemovingId]   = useState(null);
  const [cardErr, setCardErr]         = useState("");
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (!search.trim()) { setResults([]); setSearching(false); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/inventory", { params: { search, status: "ATIVO", limit: 20 } });
        // Itens controlados por tombo/unidade não têm como ser selecionados aqui (esse
        // fluxo só baixa por quantidade, sem escolha de unidade) — backend rejeita, então
        // já tiramos da lista pra não levar a um erro no fim do fluxo.
        setResults((res.data.items ?? []).filter((it) => it.trackingMode !== "UNITS" && (it.quantity ?? 0) > 0));
      } catch {} finally { setSearching(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  function addSelected(item) {
    setSelected((prev) => [...prev, { itemId: item.id, itemName: item.name, unitMeasure: item.unitMeasure, available: item.quantity, quantity: 1 }]);
    setSearch(""); setResults([]);
  }
  function removeSelected(itemId) {
    setSelected((prev) => prev.filter((s) => s.itemId !== itemId));
  }
  function updateSelectedQty(itemId, value) {
    const qty = Math.max(1, Math.min(Number(value) || 1, selected.find((s) => s.itemId === itemId)?.available ?? 1));
    setSelected((prev) => prev.map((s) => (s.itemId === itemId ? { ...s, quantity: qty } : s)));
  }

  async function submitAdd() {
    setAdding(true); setAddErr("");
    try {
      const res = await api.post(`/work-orders/${os.id}/inventory-items`, {
        items: selected.map((s) => ({ itemId: s.itemId, quantity: s.quantity })),
      });
      onUpdated(res.data);
      setSelected([]); setSearch(""); setResults([]); setShowPicker(false);
    } catch (e) {
      setAddErr(e.response?.data?.error || "Erro ao vincular itens do estoque");
    } finally { setAdding(false); }
  }

  async function saveQty(rowId) {
    const qty = Number(editQty);
    if (!qty || qty < 1) return;
    setSavingQty(true); setCardErr("");
    try {
      const res = await api.patch(`/work-orders/${os.id}/inventory-items/${rowId}`, { quantity: qty });
      onUpdated(res.data);
      setEditingRowId(null);
    } catch (e) {
      setCardErr(e.response?.data?.error || "Erro ao atualizar quantidade");
    } finally { setSavingQty(false); }
  }

  async function removeRow(rowId) {
    setRemovingId(rowId); setCardErr("");
    try {
      const res = await api.delete(`/work-orders/${os.id}/inventory-items/${rowId}`);
      onUpdated(res.data);
    } catch (e) {
      setCardErr(e.response?.data?.error || "Erro ao remover item");
    } finally { setRemovingId(null); setConfirmRemoveId(null); }
  }

  const activeItems = (os.requestedItems ?? []).filter((r) => !r.removedAt);
  const history      = os.requestedItemsHistory ?? [];

  return (
    <div className="card p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
          <Package size={14} className="text-brand-600" />
          Itens do Estoque
          {activeItems.length > 0 && <span className="text-xs font-normal text-slate-400">({activeItems.length})</span>}
        </h2>
        {canEdit && !showPicker && (
          <button onClick={() => setShowPicker(true)} className="flex items-center gap-1 text-xs text-brand-600 dark:text-brand-400 hover:underline">
            <Plus size={12} /> Adicionar item
          </button>
        )}
      </div>

      {showPicker && (
        <div className="rounded-xl border border-slate-200 dark:border-gray-700 p-3 space-y-2 bg-slate-50 dark:bg-gray-800/40">
          {selected.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selected.map((s) => (
                <span key={s.itemId} className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 pl-2.5 pr-1.5 py-1 text-xs">
                  {s.itemName}
                  <input
                    type="number" min={1} max={s.available} value={s.quantity}
                    onChange={(e) => updateSelectedQty(s.itemId, e.target.value)}
                    className="w-12 rounded border border-slate-200 dark:border-gray-700 bg-transparent px-1 py-0.5 text-xs text-center"
                  />
                  <button type="button" onClick={() => removeSelected(s.itemId)} className="text-slate-400 hover:text-red-500 transition"><X size={12} /></button>
                </span>
              ))}
            </div>
          )}
          <div className="relative">
            <input
              type="text" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar item do estoque..." className="field-input text-sm"
            />
            {searching && <Spinner className="h-3.5 w-3.5 absolute right-2.5 top-2.5" />}
            {results.length > 0 && (
              <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg">
                {results.filter((r) => !selected.some((s) => s.itemId === r.id)).map((r) => (
                  <button
                    key={r.id} type="button" onClick={() => addSelected(r)}
                    className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-gray-800 text-left transition"
                  >
                    <span className="text-slate-700 dark:text-gray-200">{r.name}</span>
                    <span className="text-xs text-slate-400 shrink-0 ml-2">{r.quantity} {r.unitMeasure} disp.</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {addErr && <p className="text-xs text-red-500 dark:text-red-400">{addErr}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setShowPicker(false); setSelected([]); setSearch(""); setResults([]); setAddErr(""); }}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              Cancelar
            </button>
            <button
              type="button" onClick={submitAdd} disabled={selected.length === 0 || adding}
              className="btn-primary text-xs py-1.5 px-3 disabled:opacity-50 flex items-center gap-1.5"
            >
              {adding && <Spinner className="h-3.5 w-3.5" />} Confirmar itens
            </button>
          </div>
        </div>
      )}

      {cardErr && <p className="text-xs text-red-500 dark:text-red-400">{cardErr}</p>}

      {activeItems.length === 0 && !showPicker && (
        <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum item do estoque vinculado a este evento.</p>
      )}

      {activeItems.length > 0 && (
        <div className="space-y-2">
          {activeItems.map((row) => (
            <div key={row.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm text-slate-800 dark:text-gray-100 truncate">{row.inventoryItem?.name}</p>
                <p className="text-xs text-slate-400 dark:text-gray-500">
                  Adicionado por {row.addedBy?.name ?? "—"} · {fmtDate(row.createdAt)}
                </p>
                {row.returnedAt && (
                  <span className={`inline-flex mt-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    row.returned
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                      : "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
                  }`}>
                    {row.returned ? "Devolvido" : `Não devolvido${row.returnNote ? `: ${row.returnNote}` : ""}`}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canEdit && !row.returnedAt && editingRowId === row.id ? (
                  <>
                    <input
                      type="number" min={1} value={editQty} onChange={(e) => setEditQty(e.target.value)}
                      className="w-16 field-input text-sm py-1"
                    />
                    <button onClick={() => saveQty(row.id)} disabled={savingQty} className="text-emerald-600 hover:text-emerald-700 transition disabled:opacity-50">
                      {savingQty ? <Spinner className="h-3.5 w-3.5" /> : <Check size={15} />}
                    </button>
                    <button onClick={() => setEditingRowId(null)} className="text-slate-400 hover:text-red-500 transition"><X size={15} /></button>
                  </>
                ) : (
                  <span className="text-sm font-medium text-slate-700 dark:text-gray-200">
                    {row.quantity} {row.inventoryItem?.unitMeasure}
                  </span>
                )}
                {canEdit && !row.returnedAt && editingRowId !== row.id && confirmRemoveId !== row.id && (
                  <>
                    <button
                      onClick={() => { setEditingRowId(row.id); setEditQty(String(row.quantity)); }}
                      title="Editar quantidade" className="text-slate-400 hover:text-brand-600 transition"
                    >
                      <Edit2 size={13} />
                    </button>
                    <button onClick={() => setConfirmRemoveId(row.id)} title="Remover" className="text-slate-400 hover:text-red-500 transition">
                      <Trash2 size={13} />
                    </button>
                  </>
                )}
                {confirmRemoveId === row.id && (
                  <>
                    <span className="text-xs text-slate-500 dark:text-gray-400">Remover?</span>
                    <button
                      onClick={() => removeRow(row.id)} disabled={removingId === row.id}
                      className="text-red-600 hover:text-red-700 transition disabled:opacity-50"
                    >
                      {removingId === row.id ? <Spinner className="h-3.5 w-3.5" /> : <Check size={15} />}
                    </button>
                    <button onClick={() => setConfirmRemoveId(null)} className="text-slate-400 hover:text-slate-600 transition"><X size={15} /></button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {history.length > 0 && (
        <div className="pt-1">
          <button onClick={() => setShowHistory((v) => !v)} className="text-xs text-slate-500 dark:text-gray-400 hover:underline">
            {showHistory ? "Ocultar histórico" : `Ver histórico (${history.length})`}
          </button>
          {showHistory && (
            <ul className="mt-2 space-y-1.5 text-xs text-slate-500 dark:text-gray-400 border-t border-slate-100 dark:border-gray-800 pt-2">
              {[...history].reverse().map((h) => (
                <li key={h.id}>
                  <span className="font-medium text-slate-700 dark:text-gray-300">{ITEM_HISTORY_ACTION_LABEL[h.action] ?? h.action}</span>
                  {" — "}{h.itemName}
                  {h.action === "QUANTITY_CHANGED" && ` (${h.previousQuantity ?? "—"} → ${h.quantity})`}
                  {h.note && ` — "${h.note}"`}
                  {" · "}{h.actor?.name ?? "—"} · {fmtDate(h.createdAt)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ── Devolução de itens de uma OS de Evento ──────────────────────────────────────
function ReturnItemsModal({ os, activeRows, onClose, onConfirmed }) {
  const [resolutions, setResolutions] = useState(() =>
    Object.fromEntries(activeRows.map((r) => [r.id, { returned: true, note: "" }])),
  );
  const [photos, setPhotos]     = useState([]);
  const [photoErr, setPhotoErr] = useState("");
  const [saving, setSaving]     = useState(false);
  const [err, setErr]           = useState("");

  function toggle(rowId) {
    setResolutions((prev) => ({ ...prev, [rowId]: { ...prev[rowId], returned: !prev[rowId].returned } }));
  }
  function setNote(rowId, note) {
    setResolutions((prev) => ({ ...prev, [rowId]: { ...prev[rowId], note } }));
  }
  function handlePhotoFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (photos.length >= 5) { setPhotoErr("Máximo de 5 fotos."); return; }
    if (file.size > 5 * 1024 * 1024) { setPhotoErr("Imagem muito grande. Máximo 5 MB."); return; }
    setPhotoErr("");
    const reader = new FileReader();
    reader.onload = (ev) => setPhotos((p) => [...p, ev.target.result]);
    reader.readAsDataURL(file);
  }

  async function confirm() {
    setErr("");
    for (const row of activeRows) {
      if (!resolutions[row.id].returned && !resolutions[row.id].note.trim()) {
        setErr(`Informe uma observação para "${row.inventoryItem?.name}" (não devolvido).`);
        return;
      }
    }
    if (photos.length === 0) { setErr("Anexe ao menos uma foto dos itens devolvidos."); return; }
    setSaving(true);
    try {
      const res = await api.post(`/work-orders/${os.id}/inventory-items/return`, {
        resolutions: activeRows.map((row) => ({
          rowId:    row.id,
          returned: resolutions[row.id].returned,
          note:     resolutions[row.id].note.trim() || undefined,
        })),
        photos,
      });
      onConfirmed(res.data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao registrar devolução");
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
              <PackageCheck size={20} />
            </span>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-gray-100">Devolução de Itens do Evento</h3>
              <p className="text-xs text-slate-500 dark:text-gray-400">OS {os.osNumber}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-red-500 transition shrink-0"><X size={18} /></button>
        </div>

        <div className="space-y-2">
          {activeRows.map((row) => {
            const resolution = resolutions[row.id];
            return (
              <div key={row.id} className="rounded-xl border border-slate-200 dark:border-gray-700 p-3 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={resolution.returned} onChange={() => toggle(row.id)} className="h-4 w-4 rounded" />
                  <span className="text-sm text-slate-800 dark:text-gray-100">
                    {row.inventoryItem?.name} <span className="text-slate-400">({row.quantity} {row.inventoryItem?.unitMeasure})</span>
                  </span>
                </label>
                {!resolution.returned && (
                  <input
                    type="text" placeholder="Observação (obrigatória) — ex: extraviado, danificado..."
                    value={resolution.note} onChange={(e) => setNote(row.id, e.target.value)}
                    className="field-input text-xs"
                  />
                )}
              </div>
            );
          })}
        </div>

        <div>
          <label className="field-label">
            Fotos dos itens devolvidos * <span className="ml-1 text-xs font-normal text-slate-400">({photos.length}/5)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {photos.map((src, i) => (
              <div key={i} className="relative">
                <img src={src} alt={`Foto ${i + 1}`} className="h-20 w-20 rounded-lg border border-slate-200 dark:border-gray-700 object-cover" />
                <button
                  type="button" onClick={() => setPhotos((p) => p.filter((_, idx) => idx !== i))}
                  className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
                >
                  <X size={11} />
                </button>
              </div>
            ))}
            {photos.length < 5 && (
              <label className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
                <ImageIcon size={16} />
                <span className="text-[10px]">Adicionar</span>
                <input type="file" accept="image/*" className="sr-only" onChange={handlePhotoFile} />
              </label>
            )}
          </div>
          {photoErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{photoErr}</p>}
        </div>

        {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            type="button" onClick={confirm} disabled={saving}
            className="btn-primary text-sm py-2 px-4 flex items-center gap-1.5 disabled:opacity-50"
          >
            {saving && <Spinner className="h-4 w-4" />} Registrar Devolução
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Link ticket modal ─────────────────────────────────────────────────────────
function LinkTicketModal({ onLink, onClose }) {
  const [q, setQ]               = useState("");
  const [results, setResults]   = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    async function search() {
      if (!q.trim()) { setResults([]); return; }
      setSearching(true);
      try {
        const res = await api.get("/tickets", { params: { limit: 20 } });
        const lower = q.toLowerCase();
        setResults(res.data.tickets.filter((t) =>
          t.ticketNumber.toLowerCase().includes(lower) ||
          t.requesterName.toLowerCase().includes(lower)
        ));
      } finally { setSearching(false); }
    }
    const t = setTimeout(search, 400);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-md p-6 space-y-3">
        <h3 className="font-semibold text-slate-900 dark:text-gray-100 flex items-center gap-2">
          <Link2 size={16} className="text-brand-600" /> Vincular chamado
        </h3>
        <input
          type="text" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por protocolo ou nome..."
          className="field-input" autoFocus
        />
        {searching && <div className="flex justify-center py-4"><Spinner className="h-5 w-5" /></div>}
        {results.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-gray-700/60 max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-gray-700">
            {results.map((t) => (
              <button
                key={t.id} onClick={() => onLink(t.id)}
                className="w-full text-left px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-gray-800 transition"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-slate-400">{t.ticketNumber}</span>
                  <StatusBadge status={t.status} />
                </div>
                <div className="text-sm text-slate-700 dark:text-gray-300">{t.requesterName}</div>
                <div className="text-xs text-slate-400">{t.department}</div>
              </button>
            ))}
          </div>
        )}
        <div className="flex justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Fechar</button>
        </div>
      </div>
    </div>
  );
}

// ── Delete confirmation modal ─────────────────────────────────────────────────
function DeleteOsModal({ osNumber, onConfirm, onClose }) {
  const [deleting, setDeleting] = useState(false);
  async function confirm() {
    setDeleting(true);
    try { await onConfirm(); }
    finally { setDeleting(false); }
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600">
            <Trash2 size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Excluir OS</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Esta ação não pode ser desfeita.</p>
          </div>
        </div>
        <p className="text-sm text-slate-700 dark:text-gray-300">
          Confirmar exclusão de <span className="font-mono font-medium">{osNumber}</span>? Todo o histórico e vínculos serão removidos.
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

// ── Reopen confirmation modal ─────────────────────────────────────────────────
function ReopenOsModal({ osNumber, onConfirm, onClose }) {
  const [note, setNote]       = useState("");
  const [saving, setSaving]   = useState(false);
  const [err, setErr]         = useState("");

  async function confirm() {
    setSaving(true);
    setErr("");
    try { await onConfirm(note); }
    catch (e) { setErr(e.response?.data?.error || "Erro ao reabrir OS"); }
    finally { setSaving(false); }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600">
            <RotateCcw size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Reabrir OS</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
              <span className="font-mono font-medium">{osNumber}</span> voltará para "Aberta".
            </p>
          </div>
        </div>

        <div>
          <label className="field-label">Motivo <span className="text-slate-400 font-normal">(opcional)</span></label>
          <textarea
            rows={2} value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Por que esta OS está sendo reaberta?..."
            className="field-input resize-none text-sm"
            autoFocus
          />
        </div>

        {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            onClick={confirm} disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
          >
            {saving ? <Spinner className="h-4 w-4" /> : <RotateCcw size={14} />}
            Reabrir
          </button>
        </div>
      </div>
    </div>
  );
}

// Nova aba quando possível. Alguns navegadores barram o pop-up porque a chamada à API separa o
// window.open do clique; nesse caso segue na mesma aba em vez de falhar em silêncio.
function openWebhookPage(url) {
  if (!/^https?:\/\//i.test(url)) return;
  const win = window.open(url, "_blank");
  if (win) win.opener = null;
  else window.location.assign(url);
}

function FireWebhookModal({ webhook, osNumber, onConfirm, onClose }) {
  const [sending, setSending] = useState(false);
  const [err, setErr]         = useState("");
  const opensPage = webhook.openInBrowser;

  async function confirm() {
    setSending(true);
    setErr("");
    try { await onConfirm(); }
    catch (e) { setErr(e.response?.data?.error || (opensPage ? "Não foi possível abrir a página" : "Não foi possível enviar os dados da OS")); }
    finally { setSending(false); }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget && !sending) onClose(); }}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600">
            {opensPage ? <ExternalLink size={20} /> : <Webhook size={20} />}
          </span>
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 dark:text-gray-100 truncate">{webhook.label}</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
              {opensPage ? (
                <>A página de destino será aberta em nova aba com os dados da <span className="font-mono font-medium">{osNumber}</span>.</>
              ) : (
                <>Os dados da <span className="font-mono font-medium">{osNumber}</span> serão enviados para a integração.</>
              )}
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-gray-400">
          Inclui técnicos, equipamentos (tombo), chamados vinculados e os campos preenchidos na OS.
        </p>

        {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} disabled={sending} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            onClick={confirm} disabled={sending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
          >
            {sending ? <Spinner className="h-4 w-4" /> : opensPage ? <ExternalLink size={14} /> : <Send size={14} />}
            {opensPage ? (sending ? "Abrindo…" : "Abrir página") : (sending ? "Enviando…" : "Enviar")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function WorkOrderDetailPage() {
  const { id }   = useParams();
  const nav      = useNavigate();
  const { user } = useAuth();

  const [os, setOs]                   = useState(null);
  const [loadErr, setLoadErr]         = useState(false);
  const [units, setUnits]             = useState([]);
  const [types, setTypes]             = useState([]);
  const [techs, setTechs]             = useState([]);
  const [transition, setTrans]        = useState(null);
  const [showLinkTicket, setShowLink] = useState(false);
  const [showDelete, setShowDelete]   = useState(false);
  const [showReopen, setShowReopen]   = useState(false);
  const [confirmDeleteImage, setConfirmDeleteImage] = useState(null);
  const [deletingImage, setDeletingImage] = useState(false);
  const [showCreateNext, setShowCreateNext] = useState(false);
  const [err, setErr]                 = useState("");
  const [editing, setEditing]         = useState(false);
  const [editFormData, setEditFormData] = useState({});
  const [editUnitId, setEditUnitId]   = useState("");
  const [editProblema, setEditProblema] = useState("");
  const [editSolucao, setEditSolucao]   = useState("");
  const [saving, setSaving]           = useState(false);
  const [lightbox, setLightbox]       = useState(null);
  const [uploading, setUploading]     = useState(false);
  const [showAuthPicker, setShowAuthPicker] = useState(false);
  const [authSearch, setAuthSearch]         = useState("");
  const [authResults, setAuthResults]       = useState([]);
  const [authLoading, setAuthLoading]       = useState(false);
  const [selectedAuthorizer, setSelectedAuthorizer] = useState(null);
  const [savingAuth, setSavingAuth]         = useState(false);
  const [showRecipientPicker, setShowRecipientPicker] = useState(false);
  const [recipientSearch, setRecipientSearch]         = useState("");
  const [recipientResults, setRecipientResults]       = useState([]);
  const [recipientLoading, setRecipientLoading]       = useState(false);
  const [selectedRecipient, setSelectedRecipient]     = useState(null);
  const [savingRecipient, setSavingRecipient]         = useState(false);
  const [showDeliveryModal, setShowDeliveryModal]     = useState(false);
  const [showGuestPickupModal, setShowGuestPickupModal] = useState(false);
  const [generatingTerm, setGeneratingTerm]             = useState(false);
  const [flagInput,  setFlagInput]  = useState("");
  const [savingFlag, setSavingFlag] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [webhooks, setWebhooks]           = useState([]);
  const [webhookToFire, setWebhookToFire] = useState(null);
  const addToast = useToast();

  // Fora do load(): se a lista de webhooks falhar, a OS precisa abrir mesmo assim
  useEffect(() => {
    api.get("/os-webhooks/buttons").then((r) => setWebhooks(r.data)).catch(() => {});
  }, []);

  async function fireWebhook() {
    const w = webhookToFire;
    const res = await api.post(`/work-orders/${id}/webhooks/${w.id}`);
    setWebhookToFire(null);
    if (res.data.redirectUrl) {
      openWebhookPage(res.data.redirectUrl);
      return;
    }
    addToast({ type: "success", message: `"${w.label}": dados da OS enviados (HTTP ${res.data.status}).` });
  }

  async function handleGenerateDeliveryTerm() {
    setGeneratingTerm(true);
    try {
      const ticket = os.tickets?.[0];
      let relatedOrders = [];
      if (ticket) {
        const res = await api.get("/work-orders", { params: { ticketId: ticket.id } });
        relatedOrders = res.data;
      }
      await generateDeliveryTermPdf(os, relatedOrders, os.tecnicos);
    } catch (e) {
      console.error("Erro ao gerar termo de entrega:", e);
    } finally {
      setGeneratingTerm(false);
    }
  }

  const load = useCallback(async () => {
    setLoadErr(false);
    try {
      const [osRes, unitsRes, techsRes, typesRes] = await Promise.all([
        api.get(`/work-orders/${id}`),
        api.get("/units"),
        api.get("/technicians"),
        api.get("/work-order-types"),
      ]);
      setOs(osRes.data);
      setUnits(unitsRes.data);
      setTechs(techsRes.data);
      setTypes(typesRes.data);
    } catch {
      setLoadErr(true);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!authSearch.trim()) { setAuthResults([]); setAuthLoading(false); return; }
    setAuthLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/users/search", { params: { q: authSearch, limit: 10 } });
        setAuthResults(res.data);
      } catch {} finally { setAuthLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [authSearch]);

  async function saveAuthorizer() {
    if (!selectedAuthorizer) return;
    setSavingAuth(true);
    setErr("");
    try {
      const res = await api.post(`/work-orders/${id}/authorizer`, { authorizerId: selectedAuthorizer.id });
      setOs(res.data);
      setShowAuthPicker(false);
      setSelectedAuthorizer(null);
      setAuthSearch("");
      setAuthResults([]);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao definir autorizador");
    } finally {
      setSavingAuth(false);
    }
  }

  function cancelAuthPicker() {
    setShowAuthPicker(false);
    setSelectedAuthorizer(null);
    setAuthSearch("");
    setAuthResults([]);
  }

  useEffect(() => {
    if (!recipientSearch.trim()) { setRecipientResults([]); setRecipientLoading(false); return; }
    setRecipientLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/users/search", { params: { q: recipientSearch, limit: 10 } });
        setRecipientResults(res.data);
      } catch {} finally { setRecipientLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [recipientSearch]);

  async function saveRecipient() {
    if (!selectedRecipient) return;
    setSavingRecipient(true);
    setErr("");
    try {
      const res = await api.post(`/work-orders/${id}/recipient`, { recipientId: selectedRecipient.id });
      setOs(res.data);
      setShowRecipientPicker(false);
      setSelectedRecipient(null);
      setRecipientSearch("");
      setRecipientResults([]);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao definir destinatário");
    } finally {
      setSavingRecipient(false);
    }
  }

  function cancelRecipientPicker() {
    setShowRecipientPicker(false);
    setSelectedRecipient(null);
    setRecipientSearch("");
    setRecipientResults([]);
  }

  const canEdit = os && !["CONCLUIDA", "CANCELADA"].includes(os.status);
  const isAdmin = user?.role === "ADMIN";

  function startEdit() {
    setEditFormData(os.formData ?? {});
    setEditUnitId(os.unit ? String(os.unit.id) : "");
    setEditProblema(os.problema ?? "");
    setEditSolucao(os.solucao  ?? "");
    setEditing(true);
    setErr("");
  }

  function setField(key, val) {
    setEditFormData((prev) => ({ ...prev, [key]: val }));
  }

  async function saveEdit() {
    setSaving(true);
    setErr("");
    try {
      const res = await api.patch(`/work-orders/${id}`, {
        formData: editFormData,
        unitId:   editUnitId ? Number(editUnitId) : null,
        problema: editProblema || null,
        solucao:  editSolucao  || null,
      });
      setOs(res.data);
      setEditing(false);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  async function doTransition({ toStatus, note, relatorio, problema, solucao, deliveryPhoto }) {
    setErr("");
    try {
      const res = await api.post(`/work-orders/${id}/transition`, { toStatus, note, relatorio, problema, solucao, deliveryPhoto });
      setOs(res.data);
      setTrans(null);
    } catch (e) { setErr(e.response?.data?.error || "Erro na transição"); }
  }

  async function addTecnico(userId) {
    try {
      const res = await api.post(`/work-orders/${id}/tecnicos`, { userId });
      setOs(res.data);
    } catch (e) { setErr(e.response?.data?.error || "Erro ao adicionar técnico"); }
  }

  async function addFlag(label) {
    const trimmed = label.trim();
    if (!trimmed) return;
    setSavingFlag(true);
    try {
      const res = await api.post(`/work-orders/${id}/flags`, { label: trimmed });
      setOs(res.data);
      setFlagInput("");
    } catch (e) { setErr(e.response?.data?.error || "Erro ao adicionar flag"); }
    finally { setSavingFlag(false); }
  }

  async function resolveFlag(flagId) {
    try {
      const res = await api.patch(`/work-orders/${id}/flags/${flagId}/resolve`);
      setOs(res.data);
    } catch (e) { setErr(e.response?.data?.error || "Erro ao resolver flag"); }
  }

  async function removeTecnico(userId) {
    try {
      const res = await api.delete(`/work-orders/${id}/tecnicos/${userId}`);
      setOs(res.data);
    } catch (e) { setErr(e.response?.data?.error || "Erro ao remover técnico"); }
  }

  async function linkTicket(ticketId) {
    try {
      const res = await api.post(`/work-orders/${id}/tickets`, { ticketId });
      setOs(res.data);
      setShowLink(false);
    } catch (e) { setErr(e.response?.data?.error || "Erro ao vincular chamado"); }
  }

  async function unlinkTicket(ticketId) {
    try {
      const res = await api.delete(`/work-orders/${id}/tickets/${ticketId}`);
      setOs(res.data);
    } catch (e) { setErr(e.response?.data?.error || "Erro ao desvincular chamado"); }
  }

  async function deleteOs() {
    try {
      await api.delete(`/work-orders/${id}`);
      nav("/painel/os");
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao excluir OS");
      setShowDelete(false);
    }
  }

  async function doReopen(note) {
    const res = await api.post(`/work-orders/${id}/reopen`, { note: note || undefined });
    setOs(res.data);
    setShowReopen(false);
  }

  async function handleImageUpload(e) {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploading(true);
    setErr("");
    try {
      const form = new FormData();
      files.forEach((f) => form.append("images", f));
      const res = await api.post(`/work-orders/${id}/images`, form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setOs((prev) => ({ ...prev, images: [...(prev.images ?? []), ...res.data] }));
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao enviar imagens");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleDeleteImage(imgId) {
    setDeletingImage(true);
    try {
      await api.delete(`/work-orders/${id}/images/${imgId}`);
      setOs((prev) => ({ ...prev, images: prev.images.filter((i) => i.id !== imgId) }));
      setConfirmDeleteImage(null);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao excluir imagem");
    } finally {
      setDeletingImage(false);
    }
  }

  if (loadErr) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-gray-950">
      <AlertTriangle size={32} className="text-red-400" />
      <p className="text-slate-600 dark:text-gray-400">Não foi possível carregar a OS.</p>
      <button onClick={load} className="btn-secondary text-sm px-4 py-2">Tentar novamente</button>
    </div>
  );

  if (!os) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950">
      <Spinner className="h-8 w-8" />
    </div>
  );

  const assignedTechIds = new Set(os.tecnicos.map((t) => t.id));
  const availableTechs  = techs.filter((t) => !assignedTechIds.has(t.id));
  const tipoFields      = os.tipo?.fields ?? [];
  const formData        = os.formData ?? {};
  const isEventoOs         = os.tipo?.name === "Evento";
  const pendingReturnItems = isEventoOs ? (os.requestedItems ?? []).filter((r) => !r.removedAt && !r.returnedAt) : [];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      {/* Sub-header */}
      <div className="bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-gray-700">
        <div className="max-w-5xl mx-auto px-4 h-12 flex items-center gap-3 text-sm">
          <Link to="/painel/os" className="flex items-center gap-1.5 text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
            <ArrowLeft size={14} /> OS
          </Link>
          <ChevronRight size={14} className="text-slate-300 dark:text-gray-600" />
          <span className="font-mono text-slate-600 dark:text-gray-300">{os.osNumber}</span>
          {os.tipo && (
            <>
              <ChevronRight size={14} className="text-slate-300 dark:text-gray-600" />
              <span
                className="text-xs rounded px-1.5 py-0.5 font-medium"
                style={{ backgroundColor: os.tipo.color + "22", color: os.tipo.color }}
              >
                {os.tipo.name}
              </span>
            </>
          )}
          <div className="ml-auto flex items-center gap-2">
            <OsStatusBadge status={os.status} />
          </div>
        </div>
      </div>

      <main className="max-w-5xl mx-auto p-4 md:p-6 space-y-5">
        {err && (
          <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            <AlertTriangle size={15} /> {err}
            <button onClick={() => setErr("")} className="ml-auto"><X size={14} /></button>
          </div>
        )}

        {/* Stepper de pré-visita (genérico para qualquer OS com preVisita) */}
        {os.preVisita && (() => {
          const pv     = os.preVisita;
          const pvDone = pv.status === "CONCLUIDA";
          const stages = [
            { key: "pre",     label: pv.tipo?.name || "Pré-visita",   status: pv.status,  osNumber: pv.osNumber, href: `/painel/os/${pv.id}` },
            { key: "current", label: os.tipo?.name  || "OS atual",     status: os.status,  osNumber: os.osNumber, href: null },
          ];
          const activeStage = pvDone ? 1 : 0;

          return (
            <div className="card p-4">
              <div className="flex items-center gap-0">
                {stages.map((stage, i) => {
                  const isActive = i === activeStage;
                  const isDone   = stage.status === "CONCLUIDA";
                  const isLocked = i > activeStage;
                  const statusStyle = {
                    ABERTA:       "text-amber-600 dark:text-amber-400",
                    EM_ANDAMENTO: "text-blue-600 dark:text-blue-400",
                    CONCLUIDA:    "text-emerald-600 dark:text-emerald-400",
                    CANCELADA:    "text-slate-400 dark:text-gray-500",
                  }[stage.status] ?? "";

                  const dot = isDone
                    ? "bg-emerald-500"
                    : isActive
                    ? "bg-brand-500 ring-4 ring-brand-200 dark:ring-brand-900/60"
                    : "bg-slate-200 dark:bg-gray-700";

                  return (
                    <div key={stage.key} className="flex items-center flex-1">
                      <div className={`flex flex-col items-center gap-1 ${isLocked ? "opacity-40" : ""}`}>
                        <div className={`w-3 h-3 rounded-full shrink-0 transition-all ${dot}`} />
                        <div className="text-center">
                          <div className={`text-xs font-semibold ${isActive ? "text-slate-800 dark:text-gray-100" : "text-slate-500 dark:text-gray-400"}`}>
                            {stage.href ? (
                              <Link to={stage.href} className="hover:underline">{stage.label}</Link>
                            ) : stage.label}
                          </div>
                          <div className={`text-[11px] font-medium mt-0.5 ${statusStyle}`}>
                            {STATUS_LABEL[stage.status] ?? stage.status}
                          </div>
                          {stage.href && (
                            <div className="text-[10px] text-slate-400 dark:text-gray-600 font-mono">{stage.osNumber}</div>
                          )}
                        </div>
                      </div>
                      {i < stages.length - 1 && (
                        <div className={`flex-1 h-0.5 mx-3 rounded transition-colors ${pvDone ? "bg-emerald-400" : "bg-slate-200 dark:bg-gray-700"}`} />
                      )}
                    </div>
                  );
                })}
              </div>

              {!pvDone && (
                <div className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                  <AlertTriangle size={13} className="shrink-0" />
                  Esta OS só pode ser iniciada após a conclusão de{" "}
                  <Link to={`/painel/os/${pv.id}`} className="font-semibold underline underline-offset-2">
                    {pv.osNumber}
                  </Link>
                </div>
              )}
            </div>
          );
        })()}

        {/* Barra de ações */}
        <div className="flex items-center gap-2 flex-wrap">
          {os.allowedNext.map((next) => {
            const cfg = TRANSITION_CONFIG[next];
            if (!cfg) return null;
            const Icon = cfg.icon;
            const pvBlocked   = next === "EM_ANDAMENTO" && os.preVisita && os.preVisita.status !== "CONCLUIDA";
            const authBlocked = next === "EM_ANDAMENTO" && ["PENDING", "REJECTED"].includes(os.authorizationStatus);
            const deliveryBlocked = next === "CONCLUIDA" && os.deliveryTermStatus === "PENDING";
            const itemReturnBlocked = next === "CONCLUIDA" && isEventoOs && pendingReturnItems.length > 0;
            const blocked = pvBlocked || authBlocked || deliveryBlocked || itemReturnBlocked;
            const authLabel = os.tipo?.authorizationLabel || "Autorização";
            const blockedReason = pvBlocked
              ? "Conclua a OS pré-requisito primeiro"
              : authBlocked
                ? (os.authorizationStatus === "REJECTED"
                    ? `${authLabel} recusada. Resolva a pendência antes de iniciar.`
                    : `Aguardando: ${authLabel}`)
                : deliveryBlocked
                  ? "Aguardando aceite do termo de recebimento pelo destinatário"
                  : itemReturnBlocked
                    ? "Registre a devolução dos itens do estoque antes de concluir"
                    : undefined;
            return (
              <button
                key={next}
                onClick={() => !blocked && setTrans(next)}
                disabled={blocked}
                title={blockedReason}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                  blocked ? "opacity-40 cursor-not-allowed bg-slate-200 dark:bg-gray-700 text-slate-500 dark:text-gray-400" : cfg.cls
                }`}
              >
                <Icon size={14} /> {cfg.label}
              </button>
            );
          })}
          {canEdit && pendingReturnItems.length > 0 && (
            <button
              onClick={() => setShowReturnModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-sm font-semibold transition"
            >
              <PackageCheck size={14} /> Registrar Devolução ({pendingReturnItems.length})
            </button>
          )}
          {canEdit && !editing && (
            <button
              onClick={startEdit}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-300 dark:border-brand-700 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-900/50 px-4 py-2 text-sm font-semibold transition"
            >
              <Edit2 size={14} /> Editar OS
            </button>
          )}
          {os.status === "CONCLUIDA" && os.tickets.length > 0 && (
            <button
              onClick={() => {
                const ticketId = os.tickets[0].id;
                nav(`/painel/os?newOs=1&ticketId=${ticketId}`);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 px-4 py-2 text-sm font-semibold transition"
            >
              <Plus size={14} /> Criar OS de Acompanhamento
            </button>
          )}
          {/* Encadeamento Recolhimento → Manutenção → Entrega — só depois da OS anterior concluída */}
          {os.status === "CONCLUIDA" && os.assets?.length > 0 && os.tipo?.name === "Recolhimento de Equipamento" && (() => {
            const manutencaoType = types.find((t) => t.name === "Manutenção");
            if (!manutencaoType) return null;
            const assetIds  = os.assets.map((a) => a.id).join(",");
            const ticketIds = os.tickets.map((t) => t.id);
            const params = new URLSearchParams({ newOs: "1", tipoId: manutencaoType.id, assetIds });
            if (ticketIds[0]) params.set("ticketId", ticketIds[0]);
            return (
              <button
                onClick={() => nav(`/painel/os?${params.toString()}`)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/40 px-4 py-2 text-sm font-semibold transition"
              >
                <Wrench size={14} /> Iniciar Manutenção
              </button>
            );
          })()}
          {os.status === "CONCLUIDA" && os.assets?.length > 0 && os.tipo?.name === "Manutenção" && (() => {
            const entregaType = types.find((t) => t.name === "Entrega");
            if (!entregaType) return null;
            const assetIds  = os.assets.map((a) => a.id).join(",");
            const ticketIds = os.tickets.map((t) => t.id);
            const params = new URLSearchParams({ newOs: "1", tipoId: entregaType.id, assetIds });
            if (ticketIds[0]) params.set("ticketId", ticketIds[0]);
            return (
              <button
                onClick={() => nav(`/painel/os?${params.toString()}`)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 px-4 py-2 text-sm font-semibold transition"
              >
                <Package size={14} /> Iniciar Entrega
              </button>
            );
          })()}
          {["CONCLUIDA", "CANCELADA"].includes(os.status) && (
            <button
              onClick={() => setShowReopen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-300 dark:border-brand-700 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-900/50 px-4 py-2 text-sm font-semibold transition"
            >
              <RotateCcw size={14} /> Reabrir OS
            </button>
          )}
          {webhooks.map((w) => (
            <button
              key={w.id}
              onClick={() => setWebhookToFire(w)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-700 px-4 py-2 text-sm font-semibold transition"
            >
              {w.openInBrowser ? <ExternalLink size={14} /> : <Webhook size={14} />} {w.label}
            </button>
          ))}
          {isAdmin && (
            <button
              onClick={() => setShowDelete(true)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 px-4 py-2 text-sm font-semibold transition"
            >
              <Trash2 size={14} /> Excluir OS
            </button>
          )}
        </div>

        <div className="grid md:grid-cols-3 gap-5">

          {/* Coluna principal */}
          <div className="md:col-span-2 space-y-4">

            {/* Informações gerais */}
            <div className="card p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                <Wrench size={14} className="text-brand-600" /> Informações da OS
              </h2>

              {editing ? (
                <div className="space-y-3">
                  <div>
                    <label className="field-label">Tipo</label>
                    <div
                      className="field-input text-sm flex items-center gap-2 cursor-not-allowed opacity-70"
                      title="O tipo não pode ser alterado após a criação"
                    >
                      {os.tipo && (
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: os.tipo.color }} />
                      )}
                      {os.tipo?.name || "—"}
                    </div>
                  </div>

                  <div>
                    <label className="field-label">Núcleo responsável</label>
                    <select value={editUnitId} onChange={(e) => setEditUnitId(e.target.value)} className="field-input text-sm">
                      <option value="">A definir</option>
                      {units.map((u) => <option key={u.id} value={String(u.id)}>{u.name}</option>)}
                    </select>
                  </div>

                  {tipoFields.map((field) => (
                    <DynamicField
                      key={field.key}
                      field={field}
                      value={editFormData[field.key]}
                      onChange={(val) => setField(field.key, val)}
                    />
                  ))}

                  {tipoFields.length === 0 && (
                    <p className="text-xs text-slate-400 dark:text-gray-500 italic">Este tipo não possui campos configurados.</p>
                  )}

                  <div>
                    <label className="field-label">Problema identificado</label>
                    <textarea
                      rows={3} value={editProblema}
                      onChange={(e) => setEditProblema(e.target.value)}
                      placeholder="Descreva o problema encontrado..."
                      className="field-input resize-none text-sm"
                    />
                  </div>
                  <div>
                    <label className="field-label">Solução aplicada</label>
                    <textarea
                      rows={3} value={editSolucao}
                      onChange={(e) => setEditSolucao(e.target.value)}
                      placeholder="Descreva o que foi feito..."
                      className="field-input resize-none text-sm"
                    />
                  </div>

                  {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

                  <div className="flex gap-2 justify-end pt-1">
                    <button
                      onClick={() => { setEditing(false); setErr(""); }}
                      className="btn-secondary text-sm py-2 px-4"
                    >
                      Cancelar
                    </button>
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
                    <div>
                      <div className="text-xs text-slate-400 dark:text-gray-500 mb-0.5">Tipo</div>
                      {os.tipo ? (
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: os.tipo.color }} />
                          <span className="text-sm text-slate-800 dark:text-gray-100">{os.tipo.name}</span>
                        </div>
                      ) : <div className="text-sm text-slate-400">—</div>}
                    </div>
                    <InfoRow label="Núcleo responsável" value={os.unit?.name} />
                  </div>

                  {tipoFields.length > 0 ? (
                    tipoFields.map((field) => (
                      field.type === "image" ? (
                        <div key={field.key}>
                          <div className="text-xs text-slate-400 dark:text-gray-500 mb-0.5">{field.label}</div>
                          {(() => {
                            const raw = formData[field.key];
                            const imgs = Array.isArray(raw) ? raw : (raw ? [raw] : []);
                            if (imgs.length === 0) return <div className="text-sm text-slate-400">—</div>;
                            return (
                              <div className="flex flex-wrap gap-2">
                                {imgs.map((src, i) => (
                                  <img
                                    key={i}
                                    src={src}
                                    alt={`${field.label} ${i + 1}`}
                                    className="h-24 w-24 rounded-lg border border-slate-200 dark:border-gray-700 object-cover cursor-zoom-in"
                                    onClick={() => setLightbox({ url: src, originalName: `${field.label} ${i + 1}`, size: null })}
                                  />
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                      ) : (
                        <InfoRow
                          key={field.key}
                          label={field.label}
                          value={fmtFieldValue(field, formData[field.key])}
                        />
                      )
                    ))
                  ) : (
                    <p className="text-xs text-slate-400 dark:text-gray-500 italic">Nenhum campo configurado para este tipo.</p>
                  )}
                </div>
              )}

              {/* Problema / Solução */}
              {!editing && (os.problema || os.solucao) && (
                <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-gray-700/60">
                  {os.problema && (
                    <div>
                      <div className="text-xs text-slate-400 dark:text-gray-500 mb-0.5">Problema identificado</div>
                      <div className="text-sm text-slate-800 dark:text-gray-100 whitespace-pre-wrap bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 rounded-lg p-3">
                        <Linkify text={os.problema} />
                      </div>
                    </div>
                  )}
                  {os.solucao && (
                    <div>
                      <div className="text-xs text-slate-400 dark:text-gray-500 mb-0.5">Solução aplicada</div>
                      <div className="text-sm text-slate-800 dark:text-gray-100 whitespace-pre-wrap bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3">
                        <Linkify text={os.solucao} />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Relatório de conclusão */}
              {!editing && os.relatorio && (
                <div>
                  <div className="text-xs text-slate-400 dark:text-gray-500 mb-0.5">Relatório de conclusão</div>
                  <div className="text-sm text-slate-800 dark:text-gray-100 whitespace-pre-wrap bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3">
                    <Linkify text={os.relatorio} />
                  </div>
                </div>
              )}
            </div>

            {/* Flags — pendências rápidas (ex: aguardando peça) que aparecem no item do
                Parqueamento vinculado enquanto a OS estiver ativa */}
            {os.status !== "CONCLUIDA" && os.status !== "CANCELADA" && (
              <div className="card p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                  <Flag size={14} className="text-amber-600" />
                  Flags
                </h2>
                {os.flags?.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {os.flags.map((f) => (
                      <span
                        key={f.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-medium pl-3 pr-1.5 py-1"
                      >
                        {f.label}
                        <button
                          onClick={() => resolveFlag(f.id)}
                          title="Resolver flag"
                          className="rounded-full hover:bg-amber-200 dark:hover:bg-amber-800/50 p-0.5 transition"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={flagInput}
                    onChange={(e) => setFlagInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") addFlag(flagInput); }}
                    placeholder="Ex: Aguardando Fonte"
                    className="field-input text-sm flex-1 min-w-[160px]"
                  />
                  <button
                    onClick={() => addFlag(flagInput)}
                    disabled={!flagInput.trim() || savingFlag}
                    className="btn-secondary text-xs px-3 py-1.5 disabled:opacity-50"
                  >
                    {savingFlag ? "..." : "Adicionar"}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {["Aguardando Fonte", "Aguardando Rota", "Aguardando Peça"]
                    .filter((s) => !os.flags?.some((f) => f.label.toLowerCase() === s.toLowerCase()))
                    .map((suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => addFlag(suggestion)}
                        disabled={savingFlag}
                        className="text-[11px] text-slate-500 dark:text-gray-400 border border-slate-200 dark:border-gray-700 rounded-full px-2.5 py-1 hover:border-brand-400 hover:text-brand-600 dark:hover:text-brand-400 transition disabled:opacity-50"
                      >
                        + {suggestion}
                      </button>
                    ))}
                </div>
              </div>
            )}

            {/* Itens do estoque vinculados ao evento — empréstimo temporário, com devolução */}
            {isEventoOs && <EventItemsCard os={os} canEdit={canEdit} onUpdated={setOs} />}

            {/* Ativos vinculados — uma OS pode ter mais de um item (ex: termo de entrega com vários equipamentos) */}
            {os.assets?.length > 0 && (
              <div className="space-y-3">
                {os.assets.length > 1 && (
                  <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2 px-1">
                    <Monitor size={14} className="text-brand-600" />
                    Ativos vinculados ({os.assets.length})
                  </h2>
                )}
                {os.assets.map((asset) => (
                  <div key={asset.id} className="card p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                        {os.assets.length === 1 && <Monitor size={14} className="text-brand-600" />}
                        {os.assets.length === 1 ? "Ativo vinculado" : asset.hostname}
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${ASSET_STATUS_STYLE[asset.status] ?? "bg-slate-100 text-slate-500"}`}>
                          {ASSET_STATUS_LABEL[asset.status] ?? asset.status}
                        </span>
                      </h2>
                      <Link
                        to={`/painel/ativos/${asset.id}`}
                        className="flex items-center gap-1 text-xs text-brand-600 dark:text-brand-400 hover:underline"
                      >
                        <span className="font-mono">{asset.tombo ?? asset.hostname}</span>
                        <ExternalLink size={11} />
                      </Link>
                    </div>
                    <div className="flex items-start gap-3">
                      {asset.photoUrl && (
                        <img src={asset.photoUrl} alt="" className="h-16 w-16 rounded-lg object-cover border border-slate-200 dark:border-gray-700 shrink-0" />
                      )}
                      <div className="grid grid-cols-2 gap-3 flex-1">
                        <InfoRow label="Hostname" value={asset.hostname} />
                        {asset.subcategory && (
                          <InfoRow
                            label="Subcategoria"
                            value={[asset.subcategory.category?.name, asset.subcategory.name].filter(Boolean).join(" / ")}
                          />
                        )}
                        {asset.subcategory?.fields
                          ?.filter((field) => field.type !== "image")
                          .map((field) => {
                            const val = asset.attributes?.[field.key];
                            if (val === undefined || val === null || val === "") return null;
                            const display = field.type === "checkbox" ? (val ? "Sim" : "Não") : Array.isArray(val) ? val.join(", ") : String(val);
                            return <InfoRow key={field.key} label={field.label} value={display} />;
                          })}
                        {asset.setor      && <InfoRow label="Setor"       value={asset.setor} />}
                        {asset.responsavel && <InfoRow label="Responsável" value={asset.responsavel} />}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Pré-visita (informações detalhadas) */}
            {os.preVisita && (
              <div className="card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                    <ClipboardCheck size={14} className="text-brand-600" />
                    OS Pré-requisito
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[os.preVisita.status] ?? "bg-slate-100 text-slate-500"}`}>
                      {STATUS_LABEL[os.preVisita.status] ?? os.preVisita.status}
                    </span>
                  </h2>
                  <Link
                    to={`/painel/os/${os.preVisita.id}`}
                    className="flex items-center gap-1 text-xs text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    <span className="font-mono">{os.preVisita.osNumber}</span>
                    <ExternalLink size={11} />
                  </Link>
                </div>
                <div className="space-y-2">
                  {os.preVisita.tipo && (
                    <InfoRow label="Tipo" value={os.preVisita.tipo.name} />
                  )}
                  {os.preVisita.formData && Object.keys(os.preVisita.formData).length > 0 && (() => {
                    const pvFields = os.preVisita.tipo?.fields ?? [];
                    if (pvFields.length > 0) {
                      return pvFields.slice(0, 3).map((f) => (
                        <InfoRow key={f.key} label={f.label} value={fmtFieldValue(f, os.preVisita.formData[f.key])} />
                      ));
                    }
                    return null;
                  })()}
                  {os.preVisita.tecnicos?.length > 0 && (
                    <div>
                      <div className="text-xs text-slate-400 dark:text-gray-500 mb-1">Técnicos</div>
                      <div className="flex flex-wrap gap-1.5">
                        {os.preVisita.tecnicos.map((t) => (
                          <span key={t.id} className="text-xs bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-gray-400 rounded-full px-2 py-0.5">
                            {t.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Imagens */}
            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                  <ImageIcon size={14} className="text-brand-600" />
                  Imagens
                  {os.images?.length > 0 && (
                    <span className="text-xs font-normal text-slate-400">({os.images.length})</span>
                  )}
                </h2>
                <label className={`flex items-center gap-1 text-xs cursor-pointer transition ${
                  uploading
                    ? "text-slate-300 dark:text-gray-600 pointer-events-none"
                    : "text-brand-600 dark:text-brand-400 hover:underline"
                }`}>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={handleImageUpload}
                    disabled={uploading}
                  />
                  {uploading ? <Spinner className="h-3.5 w-3.5" /> : <Upload size={12} />}
                  {uploading ? "Enviando..." : "Adicionar"}
                </label>
              </div>

              {(!os.images || os.images.length === 0) && (
                <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma imagem anexada.</p>
              )}

              {os.images?.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {os.images.map((img) => (
                    <div key={img.id} className="group relative aspect-video rounded-lg overflow-hidden bg-slate-100 dark:bg-gray-800">
                      <img
                        src={img.url}
                        alt={img.originalName}
                        className="w-full h-full object-cover transition group-hover:brightness-90 cursor-pointer"
                        onClick={() => setLightbox(img)}
                      />
                      <div className="absolute inset-0 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition">
                        <button
                          onClick={() => setLightbox(img)}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition"
                        >
                          <ZoomIn size={13} />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => setConfirmDeleteImage(img)}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-red-600/80 text-white hover:bg-red-600 transition"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                      <div className="absolute bottom-0 left-0 right-0 px-1.5 py-1 bg-gradient-to-t from-black/50 to-transparent">
                        <p className="text-[10px] text-white/80 truncate">{img.originalName}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Chamados vinculados */}
            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
                  <Link2 size={14} className="text-brand-600" />
                  Chamados vinculados
                  {os.tickets.length > 0 && (
                    <span className="text-xs font-normal text-slate-400">({os.tickets.length})</span>
                  )}
                </h2>
                {canEdit && (
                  <button
                    onClick={() => setShowLink(true)}
                    className="flex items-center gap-1 text-xs text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    <Plus size={12} /> Vincular
                  </button>
                )}
              </div>

              {os.tickets.length === 0 ? (
                <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum chamado vinculado.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-gray-700/60 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
                  {os.tickets.map((t) => (
                    <div key={t.id} className="flex items-center gap-3 px-3 py-2.5">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-slate-400">{t.ticketNumber}</span>
                          <StatusBadge status={t.status} />
                        </div>
                        <div className="text-sm text-slate-700 dark:text-gray-300 truncate">{t.requesterName}</div>
                        <div className="text-xs text-slate-400">{t.department}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Link to={`/painel/chamado/${t.id}`} className="text-xs text-brand-600 dark:text-brand-400 hover:underline">
                          Ver
                        </Link>
                        {canEdit && (
                          <button onClick={() => unlinkTicket(t.id)} className="ml-1 text-slate-400 hover:text-red-500 transition">
                            <Unlink size={13} />
                          </button>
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

            {/* Datas */}
            <div className="card p-4 space-y-2">
              <h2 className="text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide">Datas</h2>
              {[
                { label: "Criada",       val: os.createdAt   },
                { label: "Iniciada",     val: os.startedAt   },
                { label: "Concluída",    val: os.concludedAt },
                { label: "Cancelada",    val: os.cancelledAt },
              ].map(({ label, val }) => val ? (
                <div key={label} className="flex justify-between text-xs">
                  <span className="text-slate-400 dark:text-gray-500">{label}</span>
                  <span className="text-slate-700 dark:text-gray-300 font-medium">{fmtDate(val)}</span>
                </div>
              ) : null)}
              {formData.prazo && (
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400 dark:text-gray-500">Prazo</span>
                  <span className="text-slate-700 dark:text-gray-300 font-medium">
                    {new Date(formData.prazo + "T00:00:00").toLocaleDateString("pt-BR")}
                  </span>
                </div>
              )}
              {os.createdBy && (
                <div className="flex justify-between text-xs pt-1 border-t border-slate-100 dark:border-gray-700/60 mt-1">
                  <span className="text-slate-400 dark:text-gray-500">Aberta por</span>
                  <span className="text-slate-700 dark:text-gray-300">{os.createdBy.name.split(" ")[0]}</span>
                </div>
              )}
            </div>

            {/* Autorização do destinatário/responsável */}
            {(os.authorizationStatus !== "NOT_REQUIRED" || canEdit) && (
              <div className="card p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide flex items-center gap-1.5">
                    <UserCheck size={12} /> {os.tipo?.authorizationLabel || "Autorização"}
                  </h2>
                  {canEdit && !showAuthPicker && (
                    <button
                      onClick={() => setShowAuthPicker(true)}
                      className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline"
                    >
                      {os.authorizer ? "Trocar" : "Definir"}
                    </button>
                  )}
                </div>

                {os.authorizationStatus !== "NOT_REQUIRED" && !showAuthPicker && (
                  <>
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${AUTH_STATUS_STYLE[os.authorizationStatus] || "bg-slate-100 text-slate-600"}`}>
                      {AUTH_STATUS_LABEL[os.authorizationStatus] || os.authorizationStatus}
                    </span>
                    {os.authorizer && (
                      <div className="flex justify-between text-xs pt-1">
                        <span className="text-slate-400 dark:text-gray-500">Responsável</span>
                        <span className="text-slate-700 dark:text-gray-300">{os.authorizer.name}</span>
                      </div>
                    )}
                    {os.authorizationDecidedAt && (
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-400 dark:text-gray-500">Decidido em</span>
                        <span className="text-slate-700 dark:text-gray-300 font-medium">{fmtDate(os.authorizationDecidedAt)}</span>
                      </div>
                    )}
                    {os.authorizationStatus === "REJECTED" && os.authorizationNote && (
                      <div className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-2.5 py-2 text-xs text-red-700 dark:text-red-300">
                        <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                        {os.authorizationNote}
                      </div>
                    )}
                  </>
                )}

                {os.authorizationStatus === "NOT_REQUIRED" && !showAuthPicker && (
                  <p className="text-xs text-slate-400 dark:text-gray-500">Nenhum autorizador definido.</p>
                )}

                {showAuthPicker && (
                  <div className="space-y-2 pt-1">
                    {selectedAuthorizer ? (
                      <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
                        <span className="text-sm text-slate-800 dark:text-gray-100">{selectedAuthorizer.name}</span>
                        <button onClick={() => setSelectedAuthorizer(null)} className="text-slate-400 hover:text-red-500 transition">
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <div className="relative">
                        <input
                          type="text"
                          value={authSearch}
                          onChange={(e) => setAuthSearch(e.target.value)}
                          placeholder="Buscar por nome..."
                          className="field-input text-sm"
                          autoFocus
                        />
                        {authLoading && (
                          <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                            <Spinner className="h-4 w-4" />
                          </div>
                        )}
                        {authResults.length > 0 && (
                          <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
                            {authResults.map((u) => (
                              <button
                                type="button"
                                key={u.id}
                                onClick={() => { setSelectedAuthorizer(u); setAuthSearch(""); setAuthResults([]); }}
                                className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition text-sm text-slate-700 dark:text-gray-300"
                              >
                                {u.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        onClick={cancelAuthPicker}
                        className="flex-1 rounded-lg border border-slate-200 dark:border-gray-700 py-1.5 text-xs text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800 transition"
                      >
                        Cancelar
                      </button>
                      <button
                        onClick={saveAuthorizer}
                        disabled={!selectedAuthorizer || savingAuth}
                        className="flex-1 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 py-1.5 text-xs font-medium text-white transition flex items-center justify-center gap-1"
                      >
                        {savingAuth ? <Spinner className="h-3.5 w-3.5" /> : <Check size={13} />}
                        Confirmar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Termo de recebimento do destinatário */}
            {(os.deliveryTermStatus !== "NOT_REQUIRED" || canEdit) && (
              <div className="card p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide flex items-center gap-1.5">
                    <PackageCheck size={12} /> Termo de recebimento
                  </h2>
                  {canEdit && !showRecipientPicker && (
                    <button
                      onClick={() => setShowRecipientPicker(true)}
                      className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline"
                    >
                      {os.recipient ? "Trocar" : "Definir"}
                    </button>
                  )}
                </div>

                {os.deliveryTermStatus !== "NOT_REQUIRED" && !showRecipientPicker && (
                  <>
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${DELIVERY_STATUS_STYLE[os.deliveryTermStatus] || "bg-slate-100 text-slate-600"}`}>
                      {DELIVERY_STATUS_LABEL[os.deliveryTermStatus] || os.deliveryTermStatus}
                    </span>
                    {os.recipient && (
                      <>
                        <div className="flex justify-between text-xs pt-1">
                          <span className="text-slate-400 dark:text-gray-500">Destinatário</span>
                          <span className="text-slate-700 dark:text-gray-300">{os.recipient.name}</span>
                        </div>
                        {os.recipient.telefone && (
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-400 dark:text-gray-500">Telefone</span>
                            <span className="text-slate-700 dark:text-gray-300">{os.recipient.telefone}</span>
                          </div>
                        )}
                      </>
                    )}
                    {!os.recipient && os.guestRecipientName && (
                      <>
                        <div className="flex justify-between text-xs pt-1">
                          <span className="text-slate-400 dark:text-gray-500">Retirado por</span>
                          <span className="text-slate-700 dark:text-gray-300">{os.guestRecipientName} (sem cadastro)</span>
                        </div>
                        {os.guestRecipientSetor && (
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-400 dark:text-gray-500">Setor</span>
                            <span className="text-slate-700 dark:text-gray-300">{os.guestRecipientSetor}</span>
                          </div>
                        )}
                        {os.guestRecipientContact && (
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-400 dark:text-gray-500">Contato</span>
                            <span className="text-slate-700 dark:text-gray-300">{os.guestRecipientContact}</span>
                          </div>
                        )}
                      </>
                    )}
                    {os.deliveryTermDecidedAt && (
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-400 dark:text-gray-500">Aceito em</span>
                        <span className="text-slate-700 dark:text-gray-300 font-medium">{fmtDate(os.deliveryTermDecidedAt)}</span>
                      </div>
                    )}
                    {os.deliveryTermStatus === "APPROVED" && os.deliveryPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setLightbox({ url: os.deliveryPhotoUrl, originalName: "Foto do recebimento" })}
                        className="mt-1.5 block w-full"
                      >
                        <img src={os.deliveryPhotoUrl} alt="Foto do recebimento" className="w-full max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-cover hover:opacity-90 transition" />
                      </button>
                    )}
                    {os.tipo?.name === "Entrega" && os.deliveryTermStatus === "APPROVED" && os.recipient && !os.guestRecipientName && (
                      <button
                        type="button"
                        onClick={handleGenerateDeliveryTerm}
                        disabled={generatingTerm}
                        className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 py-1.5 text-xs font-semibold text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800 transition disabled:opacity-60"
                      >
                        {generatingTerm && <Spinner className="h-3.5 w-3.5" />}
                        Gerar Termo de Entrega (PDF)
                      </button>
                    )}
                    {os.deliveryTermStatus === "PENDING" && os.recipient?.id === user?.id && (
                      <button
                        type="button"
                        onClick={() => setShowDeliveryModal(true)}
                        className="mt-1.5 w-full rounded-lg bg-brand-600 hover:bg-brand-700 py-1.5 text-xs font-semibold text-white transition"
                      >
                        Aceitar termo e confirmar recebimento
                      </button>
                    )}
                    {os.deliveryTermStatus === "PENDING" && canEdit && (
                      <button
                        type="button"
                        onClick={() => setShowGuestPickupModal(true)}
                        className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-gray-700 py-1.5 text-xs font-semibold text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800 transition"
                      >
                        Retirada por terceiro (sem cadastro)
                      </button>
                    )}
                  </>
                )}

                {os.deliveryTermStatus === "NOT_REQUIRED" && !showRecipientPicker && (
                  <p className="text-xs text-slate-400 dark:text-gray-500">Nenhum destinatário definido.</p>
                )}

                {showRecipientPicker && (
                  <div className="space-y-2 pt-1">
                    {selectedRecipient ? (
                      <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
                        <span className="text-sm text-slate-800 dark:text-gray-100">{selectedRecipient.name}</span>
                        <button onClick={() => setSelectedRecipient(null)} className="text-slate-400 hover:text-red-500 transition">
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <div className="relative">
                        <input
                          type="text"
                          value={recipientSearch}
                          onChange={(e) => setRecipientSearch(e.target.value)}
                          placeholder="Buscar por nome..."
                          className="field-input text-sm"
                          autoFocus
                        />
                        {recipientLoading && (
                          <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                            <Spinner className="h-4 w-4" />
                          </div>
                        )}
                        {recipientResults.length > 0 && (
                          <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
                            {recipientResults.map((u) => (
                              <button
                                type="button"
                                key={u.id}
                                onClick={() => { setSelectedRecipient(u); setRecipientSearch(""); setRecipientResults([]); }}
                                className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition text-sm text-slate-700 dark:text-gray-300"
                              >
                                {u.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        onClick={cancelRecipientPicker}
                        className="flex-1 rounded-lg border border-slate-200 dark:border-gray-700 py-1.5 text-xs text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800 transition"
                      >
                        Cancelar
                      </button>
                      <button
                        onClick={saveRecipient}
                        disabled={!selectedRecipient || savingRecipient}
                        className="flex-1 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 py-1.5 text-xs font-medium text-white transition flex items-center justify-center gap-1"
                      >
                        {savingRecipient ? <Spinner className="h-3.5 w-3.5" /> : <Check size={13} />}
                        Confirmar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Técnicos */}
            <div className="card p-4 space-y-3">
              <h2 className="text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide flex items-center gap-1.5">
                <Users size={12} /> Equipe
              </h2>

              {os.tecnicos.length === 0 && (
                <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum técnico atribuído.</p>
              )}

              <div className="space-y-1.5">
                {os.tecnicos.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl bg-brand-50 dark:bg-brand-900/20 px-2.5 py-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white text-[11px] font-semibold">
                        {t.name?.[0]?.toUpperCase()}
                      </span>
                      <span className="text-sm font-medium text-brand-800 dark:text-brand-300 truncate">{t.name}</span>
                    </div>
                    {canEdit && (
                      <button onClick={() => removeTecnico(t.id)} className="text-brand-400 hover:text-red-500 transition shrink-0">
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {canEdit && availableTechs.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => { if (e.target.value) { addTecnico(Number(e.target.value)); e.target.value = ""; } }}
                  className="field-input py-1.5 text-xs w-full"
                >
                  <option value="">+ Adicionar técnico</option>
                  {availableTechs.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              )}
            </div>

            {/* Histórico */}
            {os.history?.length > 0 && (
              <div className="card p-4 space-y-2">
                <h2 className="text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide">Histórico</h2>
                <div className="space-y-2">
                  {os.history.map((h) => (
                    <div key={h.id} className="text-xs">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-slate-400">{new Date(h.createdAt).toLocaleDateString("pt-BR")}</span>
                        {h.fromStatus && <span className="text-slate-400">{STATUS_LABEL[h.fromStatus]} →</span>}
                        <span className="font-medium text-slate-700 dark:text-gray-300">{STATUS_LABEL[h.toStatus]}</span>
                        {h.actor && <span className="text-slate-400">por {h.actor.name.split(" ")[0]}</span>}
                      </div>
                      {h.note && (
                        <div className="text-slate-500 dark:text-gray-400 mt-0.5 pl-2 border-l border-slate-200 dark:border-gray-700">
                          {h.note}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {transition && (
        <TransitionModal
          toStatus={transition}
          onConfirm={doTransition}
          onClose={() => setTrans(null)}
          initialProblema={os.problema ?? ""}
          initialSolucao={os.solucao   ?? ""}
          requiresDeliveryPhoto={transition === "CONCLUIDA" && os.deliveryTermStatus !== "NOT_REQUIRED"}
        />
      )}
      {showLinkTicket && (
        <LinkTicketModal onLink={linkTicket} onClose={() => setShowLink(false)} />
      )}
      {showDelete && (
        <DeleteOsModal osNumber={os.osNumber} onConfirm={deleteOs} onClose={() => setShowDelete(false)} />
      )}
      {showReopen && (
        <ReopenOsModal osNumber={os.osNumber} onConfirm={doReopen} onClose={() => setShowReopen(false)} />
      )}
      {webhookToFire && (
        <FireWebhookModal
          webhook={webhookToFire}
          osNumber={os.osNumber}
          onConfirm={fireWebhook}
          onClose={() => setWebhookToFire(null)}
        />
      )}

      {confirmDeleteImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setConfirmDeleteImage(null); }}
        >
          <div className="card w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600">
                <Trash2 size={20} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">Excluir imagem</h3>
                <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Esta ação não pode ser desfeita.</p>
              </div>
            </div>
            <p className="text-sm text-slate-700 dark:text-gray-300">
              Confirmar exclusão de <span className="font-medium">{confirmDeleteImage.originalName}</span>?
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConfirmDeleteImage(null)} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
              <button
                onClick={() => handleDeleteImage(confirmDeleteImage.id)} disabled={deletingImage}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
              >
                {deletingImage ? <Spinner className="h-4 w-4" /> : <Trash2 size={14} />}
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => setLightbox(null)}
        >
          <button
            onClick={() => setLightbox(null)}
            className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition"
          >
            <X size={18} />
          </button>
          <img
            src={lightbox.url}
            alt={lightbox.originalName}
            className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-xs text-white/60 truncate max-w-xs text-center">
            {lightbox.originalName}{lightbox.size ? ` · ${(lightbox.size / 1024).toFixed(0)} KB` : ""}
          </div>
        </div>
      )}

      {showReturnModal && (
        <ReturnItemsModal
          os={os}
          activeRows={pendingReturnItems}
          onClose={() => setShowReturnModal(false)}
          onConfirmed={(updated) => { setOs(updated); setShowReturnModal(false); }}
        />
      )}
      {showDeliveryModal && (
        <DeliveryTermModal
          os={os}
          onClose={() => setShowDeliveryModal(false)}
          onConfirmed={(updated) => { setOs(updated); setShowDeliveryModal(false); }}
        />
      )}
      {showGuestPickupModal && (
        <GuestPickupModal
          os={os}
          onClose={() => setShowGuestPickupModal(false)}
          onConfirmed={(updated) => { setOs(updated); setShowGuestPickupModal(false); }}
        />
      )}
    </div>
  );
}
