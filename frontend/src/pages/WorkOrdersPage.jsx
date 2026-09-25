import { useEffect, useState, useCallback, useRef } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { useSocket } from "../context/SocketContext";
import { Spinner } from "../components/ui";
import { CreateAssetModal } from "./AssetsPage";
import { OS_STATUS_LABEL, OS_STATUS_STYLE } from "../lib/osConstants";
import {
  ClipboardList, Plus, ChevronRight, MapPin,
  Users, Filter, RefreshCw, Clock, Monitor, X, Check, Search, Image as ImageIcon, UserCheck,
  ArrowUpDown, ArrowUp, ArrowDown, PackageCheck, LayoutGrid, List, Package,
} from "lucide-react";

const STATUS_TABS = [
  { key: "",             label: "Todas"        },
  { key: "ABERTA",       label: "Abertas"      },
  { key: "EM_ANDAMENTO", label: "Em Andamento" },
  { key: "CONCLUIDA",    label: "Concluídas"   },
];

const OS_FILTERS_KEY = "hd_os_filters";
const VIEW_MODE_KEY  = "hd_os_view_mode";
const OS_CACHE_KEY   = "hd_os_cache";
const STATUS_ORDER = { ABERTA: 0, EM_ANDAMENTO: 1, CONCLUIDA: 2, CANCELADA: 3 };
const BOARD_COLUMNS = Object.keys(STATUS_ORDER);
const SORT_FIELDS = [
  { key: "createdAt", label: "Data de criação" },
  { key: "tipo",       label: "Tipo"            },
  { key: "status",     label: "Status"          },
  { key: "osNumber",   label: "Número da OS"    },
];

function loadSavedFilters() {
  try {
    return JSON.parse(localStorage.getItem(OS_FILTERS_KEY)) || {};
  } catch {
    return {};
  }
}

// Mostra a última lista carregada na hora (mesmo antes da requisição responder) e
// atualiza por trás — evita a tela em branco/spinner a cada visita à página de OS.
// Só vale a pena cachear a busca SEM filtros de servidor (tipo/núcleo/data): com
// filtro aplicado, mostrar de cara a lista de uma combinação diferente da que está
// selecionada é pior que esperar — parece OS do tipo errado até a busca real responder.
function loadCachedOrders() {
  try {
    return JSON.parse(localStorage.getItem(OS_CACHE_KEY)) || [];
  } catch {
    return [];
  }
}

function osFiltersKey(tipoFilter, unitFilter, dateFilter) {
  return JSON.stringify({ tipoFilter, unitFilter, dateFilter });
}
const NO_SERVER_FILTERS_KEY = osFiltersKey("", "", "");

const MAX_FIELD_IMG_BYTES = 2 * 1024 * 1024; // 2 MB

function fmtDate(d) {
  if (!d) return null;
  return new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// Compartilhado entre a linha da lista e o card do quadro, pra não divergir
function osCardMeta(os) {
  const prazo = os.formData?.prazo;
  const local = os.formData?.local || os.formData?.nomeEvento || "";
  const overdue = !!(prazo && new Date(prazo) < new Date() && !["CONCLUIDA", "CANCELADA"].includes(os.status));
  return { prazo, local, overdue };
}

function OsStatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${OS_STATUS_STYLE[status] || "bg-slate-100 text-slate-600"}`}>
      {OS_STATUS_LABEL[status] || status}
    </span>
  );
}

function TipoBadge({ tipo }) {
  if (!tipo) return null;
  return (
    <span
      className="text-xs rounded px-1.5 py-0.5 font-medium"
      style={{ backgroundColor: tipo.color + "22", color: tipo.color }}
    >
      {tipo.name}
    </span>
  );
}

// Card compacto do quadro — sem OsStatusBadge (a coluna já comunica o status) e sem
// chevron/drag: o clique navega igual à linha da lista, mudar de status continua
// exclusivamente pela tela de detalhe (transitionWorkOrder tem regras que uma UI de
// arrastar-e-soltar não pode contornar sem replicá-las).
function KanbanCard({ os }) {
  const { prazo, local, overdue } = osCardMeta(os);
  return (
    <Link
      to={`/painel/os/${os.id}`}
      className={`flex gap-2 rounded-xl border p-2.5 transition ${
        overdue
          ? "bg-red-50/60 dark:bg-red-900/10 border-red-200 dark:border-red-900/40 hover:bg-red-50 dark:hover:bg-red-900/20"
          : "bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-700 hover:border-brand-300 dark:hover:border-brand-700"
      }`}
    >
      {os.tipo && (
        <div className="w-1 self-stretch rounded-full shrink-0" style={{ backgroundColor: os.tipo.color }} />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-mono text-slate-400 dark:text-gray-500">{os.osNumber}</span>
          <TipoBadge tipo={os.tipo} />
        </div>
        {local && (
          <div className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate flex items-center gap-1">
            <MapPin size={10} className="text-slate-400 shrink-0" /> {local}
          </div>
        )}
        <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-400 dark:text-gray-500">
          {os.tecnicos.length > 0 && (
            <span className="flex items-center gap-1">
              <Users size={10} className="text-brand-500 dark:text-brand-400 shrink-0" />
              {os.tecnicos[0].name}{os.tecnicos.length > 1 && ` +${os.tecnicos.length - 1}`}
            </span>
          )}
          {os.tickets.length > 0 && <span>{os.tickets.length} chamado{os.tickets.length !== 1 ? "s" : ""}</span>}
          {os.assets?.length > 0 && (
            <span className="flex items-center gap-1 truncate">
              <Monitor size={10} className="shrink-0" />
              {os.assets[0].hostname || os.assets[0].tombo}{os.assets.length > 1 && ` +${os.assets.length - 1}`}
            </span>
          )}
        </div>
        {(os.recipient || os.guestRecipientName) && (
          <div className="flex items-center gap-1 text-[11px] text-slate-400 dark:text-gray-500 truncate">
            <PackageCheck size={10} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
            {os.recipient?.name || os.guestRecipientName}
          </div>
        )}
        <div className={`text-[11px] flex items-center gap-1 ${overdue ? "text-red-500 dark:text-red-400 font-medium" : "text-slate-400 dark:text-gray-500"}`}>
          {prazo ? (
            <><Clock size={10} /> {fmtDate(prazo)} {overdue && <span className="uppercase tracking-wide">vencido</span>}</>
          ) : (
            fmtDate(os.createdAt)
          )}
        </div>
      </div>
    </Link>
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
    if (file.size > MAX_FIELD_IMG_BYTES) {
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
      if (file.size > MAX_FIELD_IMG_BYTES) { setImgErr("Imagem muito grande. Máximo 2 MB."); return; }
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

// ── Cadastro rápido de ativo, embutido na abertura de OS (ex: Manutenção com
// equipamento ainda não catalogado no parqueamento) — escolhe a subcategoria primeiro,
// depois reaproveita o formulário completo de CreateAssetModal (AssetsPage.jsx).
function QuickAssetModal({ onClose, onCreate }) {
  const [subcategories, setSubcategories] = useState([]);
  const [subcategoryId, setSubcategoryId] = useState("");

  useEffect(() => {
    api.get("/asset-subcategories").then((res) => setSubcategories(res.data)).catch(() => {});
  }, []);

  const selected = subcategories.find((s) => s.id === Number(subcategoryId));

  if (selected) {
    return <CreateAssetModal subcategory={selected} onClose={onClose} onCreate={onCreate} bulkEnabled={false} />;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <h3 className="font-semibold text-slate-900 dark:text-gray-100 flex items-center gap-2">
          <Monitor size={16} className="text-brand-600" /> Cadastrar novo ativo
        </h3>
        <div>
          <label className="field-label">Subcategoria *</label>
          <select value={subcategoryId} onChange={(e) => setSubcategoryId(e.target.value)} className="field-input text-sm" autoFocus>
            <option value="">Selecione...</option>
            {subcategories.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div className="flex justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
        </div>
      </div>
    </div>
  );
}

// ── Modal de criação ──────────────────────────────────────────────────────────
// Também usado pelo "Criar e vincular" do chamado (TicketDetailPage), com preTicketId.
export function CreateOsModal({ onClose, onCreate, units, types, preTicketId = null, preTipoId = null, preAssetId = null, preAssetIds = null }) {
  const [tipoId, setTipoId]       = useState(preTipoId ?? types[0]?.id ?? "");
  const [formData, setFormData]   = useState({});
  const [unitId, setUnitId]       = useState("");
  const [saving, setSaving]       = useState(false);
  const [err, setErr]             = useState("");
  const [assetSearch, setAssetSearch]   = useState("");
  const [assetResults, setAssetResults] = useState([]);
  const [assetLoading, setAssetLoading] = useState(false);
  const [selectedAssets, setSelectedAssets] = useState([]);
  const [userAssets, setUserAssets] = useState([]);
  const [showQuickAsset, setShowQuickAsset] = useState(false);
  const [unitSearch, setUnitSearch]     = useState("");
  const [unitResults, setUnitResults]   = useState([]);
  const [unitLoading, setUnitLoading]   = useState(false);
  const [selectedUnits, setSelectedUnits] = useState([]);
  const [selectedItems, setSelectedItems] = useState([]);
  const [authSearch, setAuthSearch]     = useState("");
  const [authResults, setAuthResults]   = useState([]);
  const [authLoading, setAuthLoading]   = useState(false);
  const [selectedAuthorizer, setSelectedAuthorizer] = useState(null);
  const [recipientSearch, setRecipientSearch]   = useState("");
  const [recipientResults, setRecipientResults] = useState([]);
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState(null);

  const selectedType = types.find((t) => t.id === Number(tipoId));
  const fields = selectedType?.fields ?? [];

  useEffect(() => {
    // preAssetId (singular, legado) e preAssetIds (lista separada por vírgula) — usados por
    // deep-links vindos de "Iniciar Entrega"/"Iniciar Devolução" para pré-selecionar um ou
    // vários ativos já vinculados à OS de origem.
    const ids = [...new Set([
      ...(preAssetId ? [Number(preAssetId)] : []),
      ...(preAssetIds ? preAssetIds.split(",").map(Number).filter(Boolean) : []),
    ])];
    if (ids.length === 0) return;
    Promise.all(ids.map((assetId) => api.get(`/assets/${assetId}`).then((res) => res.data).catch(() => null)))
      .then((results) => setSelectedAssets((prev) => {
        const merged = [...prev];
        for (const a of results) {
          if (a && !merged.some((x) => x.id === a.id)) merged.push(a);
        }
        return merged;
      }));
  }, [preAssetId, preAssetIds]);

  // Sugere os ativos já vinculados ao usuário que abriu o chamado de origem (ex: técnico
  // abre um Recolhimento a partir de um chamado — o computador do solicitante costuma já
  // estar cadastrado no parqueamento em nome dele)
  useEffect(() => {
    if (!preTicketId) return;
    api.get(`/tickets/${preTicketId}`)
      .then((res) => res.data.requesterId)
      .then((requesterId) => requesterId ? api.get("/assets", { params: { assignedUserId: requesterId, limit: 10 } }) : null)
      .then((res) => setUserAssets(res?.data?.assets ?? []))
      .catch(() => {});
  }, [preTicketId]);

  useEffect(() => {
    if (!assetSearch.trim()) { setAssetResults([]); setAssetLoading(false); return; }
    setAssetLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/assets", { params: { search: assetSearch, limit: 10 } });
        setAssetResults(res.data.assets ?? res.data);
      } catch {} finally { setAssetLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [assetSearch]);

  useEffect(() => {
    if (!unitSearch.trim()) { setUnitResults([]); setUnitLoading(false); return; }
    setUnitLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/inventory", { params: { search: unitSearch, status: "ATIVO", limit: 20, withUnits: true } });
        const flattened = (res.data.items ?? []).flatMap((item) => {
          // Itens com unidade individual (tombo/SN) — um resultado por unidade disponível.
          if ((item.totalUnits ?? 0) > 0) {
            return (item.units ?? [])
              .filter((u) => u.status === "DISPONIVEL")
              .map((u) => ({ kind: "unit", id: u.id, tombo: u.tombo, itemName: item.name, unitMeasure: item.unitMeasure }));
          }
          // Itens só por quantidade (sem tombo) — um resultado representando o item inteiro.
          if ((item.quantity ?? 0) > 0) {
            return [{ kind: "item", itemId: item.id, itemName: item.name, unitMeasure: item.unitMeasure, available: item.quantity }];
          }
          return [];
        });
        setUnitResults(flattened);
      } catch {} finally { setUnitLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [unitSearch]);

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

  function setField(key, val) {
    setFormData((prev) => ({ ...prev, [key]: val }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErr("");
    if (selectedType?.requiresRecipientAuth && !selectedAuthorizer) {
      setErr("Selecione o responsável que deve autorizar esta OS");
      return;
    }
    if (selectedType?.requiresDeliveryTerm && !selectedRecipient) {
      setErr("Selecione o destinatário que deve aceitar o termo de recebimento");
      return;
    }
    setSaving(true);
    try {
      const res = await api.post("/work-orders", {
        tipoId:   Number(tipoId),
        formData,
        unitId:   unitId ? Number(unitId) : null,
        assetIds: selectedAssets.map((a) => a.id),
        inventoryUnitIds: selectedUnits.map((u) => u.id),
        inventoryItemQuantities: selectedItems.map((it) => ({ itemId: it.itemId, quantity: it.quantity })),
        ticketId: preTicketId ? Number(preTicketId) : null,
        authorizerId: selectedType?.requiresRecipientAuth ? selectedAuthorizer?.id ?? null : null,
        recipientId: selectedType?.requiresDeliveryTerm ? selectedRecipient?.id ?? null : null,
      });
      onCreate(res.data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao criar OS");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
            <ClipboardList size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Nova Ordem de Serviço</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400">Campos com * são obrigatórios</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="field-label">Tipo *</label>
              <select
                value={tipoId}
                onChange={(e) => { setTipoId(e.target.value); setFormData({}); setSelectedAuthorizer(null); setAuthSearch(""); setAuthResults([]); setSelectedRecipient(null); setRecipientSearch(""); setRecipientResults([]); setSelectedUnits([]); setSelectedItems([]); setUnitSearch(""); setUnitResults([]); }}
                className="field-input"
                required
              >
                {types.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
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

          {/* Ativos — vários itens podem ser vinculados à mesma OS (ex: termo de entrega com uma tabela de itens) */}
          <div>
            <label className="field-label flex items-center gap-1.5"><Monitor size={12} /> Ativos <span className="text-slate-400 font-normal">(opcional)</span></label>

            {selectedAssets.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {selectedAssets.map((a) => (
                  <span key={a.id} className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2.5 py-1.5">
                    <Monitor size={12} className="text-brand-500 shrink-0" />
                    {a.tombo && <span className="text-xs font-mono text-slate-500 dark:text-gray-400">{a.tombo}</span>}
                    <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{a.hostname}</span>
                    <button type="button" onClick={() => setSelectedAssets((prev) => prev.filter((x) => x.id !== a.id))} className="text-slate-400 hover:text-red-500 transition">
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {userAssets.filter((a) => !selectedAssets.some((s) => s.id === a.id)).length > 0 && (
              <div className="mb-2 rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-900/20 p-2 space-y-1">
                <p className="text-xs font-medium text-brand-700 dark:text-brand-400 px-1">Ativos deste usuário</p>
                {userAssets.filter((a) => !selectedAssets.some((s) => s.id === a.id)).map((a) => (
                  <button
                    type="button"
                    key={a.id}
                    onClick={() => setSelectedAssets((prev) => [...prev, a])}
                    className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-white dark:hover:bg-gray-800 transition flex items-center gap-2"
                  >
                    {a.tombo && <span className="text-xs font-mono text-slate-400 dark:text-gray-500">{a.tombo}</span>}
                    <span className="text-sm text-slate-700 dark:text-gray-300">{a.hostname}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="relative">
              <input
                type="text"
                value={assetSearch}
                onChange={(e) => setAssetSearch(e.target.value)}
                placeholder="Buscar por tombo ou hostname para adicionar..."
                className="field-input pr-8"
              />
              {assetLoading && (
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                  <Spinner className="h-4 w-4" />
                </div>
              )}
              {assetResults.filter((a) => !selectedAssets.some((s) => s.id === a.id)).length > 0 && (
                <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
                  {assetResults.filter((a) => !selectedAssets.some((s) => s.id === a.id)).map((a) => (
                    <button
                      type="button"
                      key={a.id}
                      onClick={() => { setSelectedAssets((prev) => [...prev, a]); setAssetSearch(""); setAssetResults([]); }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition flex items-center gap-2"
                    >
                      {a.tombo && <span className="text-xs font-mono text-slate-400 dark:text-gray-500">{a.tombo}</span>}
                      <span className="text-sm text-slate-700 dark:text-gray-300">{a.hostname}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* "Nenhum encontrado" + link pro Parqueamento */}
            {!assetLoading && assetSearch.trim() && assetResults.length === 0 && (
              <div className="mt-1.5 flex items-center justify-between">
                <span className="text-xs text-slate-400 dark:text-gray-500">Nenhum ativo encontrado.</span>
                <a
                  href="/painel/ativos"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-0.5"
                >
                  <Plus size={11} /> Cadastrar no Parqueamento
                </a>
              </div>
            )}

            {/* Equipamento ainda não catalogado — cadastro embutido, sem sair do formulário */}
            {selectedType?.name === "Manutenção" && (
              <button
                type="button"
                onClick={() => setShowQuickAsset(true)}
                className="mt-1.5 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-0.5"
              >
                <Plus size={11} /> Cadastrar novo ativo
              </button>
            )}
          </div>

          {/* Estoque — puxa unidades/itens disponíveis direto do almoxarifado, promovendo-os a
              Ativo ao criar a OS. Só faz sentido em tipos que liberam o ativo (entrega). */}
          {selectedType?.releasesAssetOnLink && (
            <div>
              <label className="field-label flex items-center gap-1.5"><Package size={12} /> Itens do Estoque <span className="text-slate-400 font-normal">(opcional)</span></label>

              {(selectedUnits.length > 0 || selectedItems.length > 0) && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {selectedUnits.map((u) => (
                    <span key={`unit-${u.id}`} className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2.5 py-1.5">
                      <Package size={12} className="text-brand-500 shrink-0" />
                      {u.tombo && <span className="text-xs font-mono text-slate-500 dark:text-gray-400">{u.tombo}</span>}
                      <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{u.itemName}</span>
                      <button type="button" onClick={() => setSelectedUnits((prev) => prev.filter((x) => x.id !== u.id))} className="text-slate-400 hover:text-red-500 transition">
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                  {selectedItems.map((it) => (
                    <span key={`item-${it.itemId}`} className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2.5 py-1.5">
                      <Package size={12} className="text-brand-500 shrink-0" />
                      <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{it.itemName}</span>
                      <input
                        type="number"
                        min={1}
                        max={it.available}
                        value={it.quantity}
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(it.available, Number(e.target.value) || 1));
                          setSelectedItems((prev) => prev.map((x) => x.itemId === it.itemId ? { ...x, quantity: v } : x));
                        }}
                        className="w-12 rounded border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-1 py-0.5 text-xs text-center"
                      />
                      <span className="text-xs text-slate-400 dark:text-gray-500">{it.unitMeasure}</span>
                      <button type="button" onClick={() => setSelectedItems((prev) => prev.filter((x) => x.itemId !== it.itemId))} className="text-slate-400 hover:text-red-500 transition">
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="relative">
                <input
                  type="text"
                  value={unitSearch}
                  onChange={(e) => setUnitSearch(e.target.value)}
                  placeholder="Buscar por item ou tombo para adicionar..."
                  className="field-input pr-8"
                />
                {unitLoading && (
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                    <Spinner className="h-4 w-4" />
                  </div>
                )}
                {(() => {
                  const pending = unitResults.filter((r) =>
                    r.kind === "unit"
                      ? !selectedUnits.some((s) => s.id === r.id)
                      : !selectedItems.some((s) => s.itemId === r.itemId),
                  );
                  if (pending.length === 0) return null;
                  return (
                    <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
                      {pending.map((r) => (
                        <button
                          type="button"
                          key={r.kind === "unit" ? `unit-${r.id}` : `item-${r.itemId}`}
                          onClick={() => {
                            if (r.kind === "unit") {
                              setSelectedUnits((prev) => [...prev, r]);
                            } else {
                              setSelectedItems((prev) => [...prev, { itemId: r.itemId, itemName: r.itemName, unitMeasure: r.unitMeasure, available: r.available, quantity: 1 }]);
                            }
                            setUnitSearch(""); setUnitResults([]);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition flex items-center gap-2"
                        >
                          {r.kind === "unit"
                            ? (r.tombo && <span className="text-xs font-mono text-slate-400 dark:text-gray-500">{r.tombo}</span>)
                            : <span className="text-xs text-slate-400 dark:text-gray-500">{r.available} {r.unitMeasure}</span>
                          }
                          <span className="text-sm text-slate-700 dark:text-gray-300">{r.itemName}</span>
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {!unitLoading && unitSearch.trim() && unitResults.length === 0 && (
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-xs text-slate-400 dark:text-gray-500">Nenhum item disponível encontrado.</span>
                  <a
                    href="/painel/inventario"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-0.5"
                  >
                    <Plus size={11} /> Ver Estoque
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Autorizador (obrigatório para tipos que exigem autorização do destinatário) */}
          {selectedType?.requiresRecipientAuth && (
            <div>
              <label className="field-label flex items-center gap-1.5"><UserCheck size={12} /> Autorizador *</label>
              {selectedAuthorizer ? (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
                  <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{selectedAuthorizer.name}</span>
                  <button type="button" onClick={() => setSelectedAuthorizer(null)} className="text-slate-400 hover:text-red-500 transition">
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <input
                    type="text"
                    value={authSearch}
                    onChange={(e) => setAuthSearch(e.target.value)}
                    placeholder="Buscar usuário por nome..."
                    className="field-input pr-8"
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
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition flex items-center gap-2"
                        >
                          <span className="text-sm text-slate-700 dark:text-gray-300">{u.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {!authLoading && authSearch.trim() && authResults.length === 0 && (
                    <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">Nenhum usuário encontrado.</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Destinatário (obrigatório para tipos que exigem termo eletrônico de recebimento) */}
          {selectedType?.requiresDeliveryTerm && (
            <div>
              <label className="field-label flex items-center gap-1.5"><PackageCheck size={12} /> Destinatário *</label>
              {selectedRecipient ? (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
                  <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{selectedRecipient.name}</span>
                  <button type="button" onClick={() => setSelectedRecipient(null)} className="text-slate-400 hover:text-red-500 transition">
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <input
                    type="text"
                    value={recipientSearch}
                    onChange={(e) => setRecipientSearch(e.target.value)}
                    placeholder="Buscar usuário por nome..."
                    className="field-input pr-8"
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
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition flex items-center gap-2"
                        >
                          <span className="text-sm text-slate-700 dark:text-gray-300">{u.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {!recipientLoading && recipientSearch.trim() && recipientResults.length === 0 && (
                    <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">Nenhum usuário encontrado.</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Chamado vinculado (quando vindo de uma OS anterior) */}
          {preTicketId && (
            <div className="flex items-center gap-2 rounded-xl bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800 px-3 py-2 text-xs text-brand-700 dark:text-brand-300">
              <Check size={13} className="shrink-0" />
              OS será vinculada ao chamado selecionado
            </div>
          )}

          {fields.map((field) => (
            <DynamicField
              key={field.key}
              field={field}
              value={formData[field.key]}
              onChange={(val) => setField(field.key, val)}
            />
          ))}

          {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button
              type="submit" disabled={saving || !tipoId || (selectedType?.requiresRecipientAuth && !selectedAuthorizer)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
            >
              {saving ? <Spinner className="h-4 w-4" /> : <Plus size={14} />}
              Criar OS
            </button>
          </div>
        </form>
      </div>
      {showQuickAsset && (
        <QuickAssetModal
          onClose={() => setShowQuickAsset(false)}
          onCreate={(asset) => { setSelectedAssets((prev) => [...prev, asset]); setShowQuickAsset(false); }}
        />
      )}
    </div>
  );
}

// ── Página ─────────────────────────────────────────────────────────────────────
export default function WorkOrdersPage() {
  const socket   = useSocket();
  const nav      = useNavigate();
  const location = useLocation();

  const saved = useState(loadSavedFilters)[0];
  // A combinação de filtros restaurada do último acesso — só reaproveita o cache
  // instantâneo se ela bater com "sem filtro de servidor" (ver loadCachedOrders acima).
  const savedFiltersKey = osFiltersKey(saved.tipoFilter ?? "", saved.unitFilter ?? "", saved.dateFilter ?? "");
  const cacheMatchesSavedFilters = savedFiltersKey === NO_SERVER_FILTERS_KEY;
  const [orders, setOrders]         = useState(() => (cacheMatchesSavedFilters ? loadCachedOrders() : []));
  const [units, setUnits]           = useState([]);
  const [types, setTypes]           = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [loading, setLoading]       = useState(() => !cacheMatchesSavedFilters || loadCachedOrders().length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedOnceRef = useRef(cacheMatchesSavedFilters && loadCachedOrders().length > 0);
  // Filtros da lista que está atualmente em `orders` — enquanto não bater com os filtros
  // selecionados agora, os dados em tela não servem de "stale" válido pra eles.
  const loadedFiltersKeyRef = useRef(cacheMatchesSavedFilters ? savedFiltersKey : null);
  const [statusFilter, setStatus]   = useState(saved.statusFilter ?? "");
  const [tipoFilter, setTipo]       = useState(saved.tipoFilter   ?? "");
  const [unitFilter, setUnit]       = useState(saved.unitFilter   ?? "");
  const [techFilter, setTech]       = useState(saved.techFilter   ?? "");
  const [dateFilter, setDateFilter] = useState(saved.dateFilter   ?? "");
  const [searchQuery, setSearchQuery] = useState(saved.searchQuery ?? "");
  const [sortField, setSortField]   = useState(saved.sortField ?? "createdAt");
  const [sortDir, setSortDir]       = useState(saved.sortDir   ?? "desc");
  const [showCreate, setShowCreate] = useState(false);
  const [viewMode, setViewMode] = useState(() => localStorage.getItem(VIEW_MODE_KEY) || "board");

  useEffect(() => {
    localStorage.setItem(OS_FILTERS_KEY, JSON.stringify({
      statusFilter, tipoFilter, unitFilter, techFilter, dateFilter, searchQuery, sortField, sortDir,
    }));
  }, [statusFilter, tipoFilter, unitFilter, techFilter, dateFilter, searchQuery, sortField, sortDir]);

  useEffect(() => { localStorage.setItem(VIEW_MODE_KEY, viewMode); }, [viewMode]);

  // Auto-abre o modal quando vindo de outra OS (?newOs=1)
  useEffect(() => {
    if (new URLSearchParams(location.search).get("newOs")) setShowCreate(true);
  }, [location.search]);

  const load = useCallback(async () => {
    const filtersKey = osFiltersKey(tipoFilter, unitFilter, dateFilter);
    // Só usa o indicador discreto de "atualizando" (mantendo a lista atual visível) quando
    // os dados já em tela são da MESMA combinação de filtros que está sendo buscada agora.
    // Se o filtro acabou de mudar, o que está em `orders` é de outro filtro — mostrar isso
    // por baixo do filtro novo é enganoso (ex: Manutenção listada com "Evento" selecionado),
    // então volta a mostrar o spinner cheio até a resposta certa chegar.
    if (hasLoadedOnceRef.current && loadedFiltersKeyRef.current === filtersKey) setRefreshing(true);
    else setLoading(true);
    try {
      const params = {};
      if (tipoFilter)  params.tipoId = tipoFilter;
      if (unitFilter)  params.unitId = unitFilter;
      if (dateFilter) {
        params.from = new Date(dateFilter + "T00:00:00").toISOString();
        params.to   = new Date(dateFilter + "T23:59:59").toISOString();
      }
      const res = await api.get("/work-orders", { params });
      setOrders(res.data);
      hasLoadedOnceRef.current = true;
      loadedFiltersKeyRef.current = filtersKey;
      if (filtersKey === NO_SERVER_FILTERS_KEY) {
        try { localStorage.setItem(OS_CACHE_KEY, JSON.stringify(res.data)); } catch {}
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [tipoFilter, unitFilter, dateFilter]);

  useEffect(() => {
    Promise.all([api.get("/units"), api.get("/work-order-types"), api.get("/technicians")]).then(([u, t, tech]) => {
      setUnits(u.data);
      setTypes(t.data);
      setTechnicians(tech.data);
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const s = socket?.current;
    if (!s) return;
    const refresh = () => load();
    s.on("workorder:created", refresh);
    s.on("workorder:updated", refresh);
    s.on("workorder:deleted", refresh);
    return () => {
      s.off("workorder:created", refresh);
      s.off("workorder:updated", refresh);
      s.off("workorder:deleted", refresh);
    };
  }, [socket, load]);

  function handleCreated(os) {
    setShowCreate(false);
    nav(`/painel/os/${os.id}`);
  }

  const hasFilters = tipoFilter || unitFilter || dateFilter || techFilter || searchQuery.trim();

  const q = searchQuery.trim().toLowerCase();
  const preFiltered = orders.filter((o) => {
    if (techFilter && !o.tecnicos.some((t) => t.id === Number(techFilter))) return false;
    if (q) {
      const local = (o.formData?.local || o.formData?.nomeEvento || "").toLowerCase();
      if (!o.osNumber.toLowerCase().includes(q) && !local.includes(q)) return false;
    }
    return true;
  });

  // No quadro as colunas JÁ são o agrupamento por status, então a aba de status não filtra nada ali
  const statusFiltered = (viewMode === "list" && statusFilter) ? preFiltered.filter((o) => o.status === statusFilter) : preFiltered;

  const dir = sortDir === "asc" ? 1 : -1;
  const visible = [...statusFiltered].sort((a, b) => {
    switch (sortField) {
      case "tipo":     return dir * (a.tipo?.name ?? "").localeCompare(b.tipo?.name ?? "");
      case "status":   return dir * ((STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99));
      case "osNumber": return dir * a.osNumber.localeCompare(b.osNumber);
      default:         return dir * (new Date(a.createdAt) - new Date(b.createdAt));
    }
  });

  const columns = BOARD_COLUMNS.reduce((acc, status) => {
    acc[status] = visible.filter((o) => o.status === status);
    return acc;
  }, {});

  const tabCounts = STATUS_TABS.reduce((acc, tab) => {
    acc[tab.key] = tab.key ? preFiltered.filter((o) => o.status === tab.key).length : preFiltered.length;
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      <main className={`mx-auto p-4 md:p-6 space-y-5 ${viewMode === "board" ? "max-w-[1800px]" : "max-w-6xl"}`}>

        {/* Cabeçalho */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList size={20} className="text-brand-600" />
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Ordens de Serviço</h1>
            <span className="text-xs text-slate-400 dark:text-gray-500">{visible.length} OS</span>
            {refreshing && (
              <span className="flex items-center gap-1 text-xs text-slate-400 dark:text-gray-500">
                <RefreshCw size={11} className="animate-spin" /> Atualizando…
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-gray-800 p-0.5">
              {[["board", LayoutGrid, "Quadro"], ["list", List, "Lista"]].map(([v, Icon, label]) => (
                <button
                  key={v}
                  onClick={() => setViewMode(v)}
                  title={label}
                  className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                    viewMode === v
                      ? "bg-white dark:bg-gray-700 shadow-sm text-brand-600 dark:text-brand-400"
                      : "text-slate-400 hover:text-slate-600 dark:hover:text-gray-300"
                  }`}
                >
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>
            <button
              onClick={load}
              className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-gray-400 hover:text-brand-600 dark:hover:text-brand-400 transition"
            >
              <RefreshCw size={13} /> Atualizar
            </button>
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-3.5 py-2 text-sm font-semibold transition"
            >
              <Plus size={15} /> Nova OS
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {/* Tabs de status — só fazem sentido na lista; no quadro as colunas já são o status */}
          {viewMode === "list" && (
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-gray-700 pb-1">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setStatus(tab.key)}
                  className={`relative pb-2 text-sm font-medium transition ${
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

          {/* Filtros */}
          <div className="flex items-center gap-2 flex-wrap">
            <Filter size={13} className="text-slate-400 dark:text-gray-500 shrink-0" />
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por número ou local..."
                className="field-input py-1.5 pl-7 text-xs w-auto min-w-0 max-w-[220px]"
              />
            </div>
            <select value={tipoFilter} onChange={(e) => setTipo(e.target.value)} className="field-input py-1.5 text-xs w-auto min-w-0 max-w-[220px]">
              <option value="">Todos os tipos</option>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <select value={unitFilter} onChange={(e) => setUnit(e.target.value)} className="field-input py-1.5 text-xs w-auto min-w-0 max-w-[180px]">
              <option value="">Todos os núcleos</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <select value={techFilter} onChange={(e) => setTech(e.target.value)} className="field-input py-1.5 text-xs w-auto min-w-0 max-w-[200px]">
              <option value="">Todos os técnicos</option>
              {technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="field-input py-1.5 text-xs w-auto"
              title="Filtrar por data de criação"
            />
            <div className="flex items-center gap-1 ml-1">
              <ArrowUpDown size={12} className="text-slate-400 dark:text-gray-500 shrink-0" />
              <select
                value={sortField}
                onChange={(e) => setSortField(e.target.value)}
                className="field-input py-1.5 text-xs w-auto min-w-0"
                title="Ordenar por"
              >
                {SORT_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
              <button
                type="button"
                onClick={() => setSortDir((d) => d === "asc" ? "desc" : "asc")}
                title={sortDir === "asc" ? "Crescente" : "Decrescente"}
                className="field-input py-1.5 px-2 text-slate-500 dark:text-gray-400 hover:text-brand-600 dark:hover:text-brand-400 transition"
              >
                {sortDir === "asc" ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
              </button>
            </div>
            {hasFilters && (
              <button
                onClick={() => { setTipo(""); setUnit(""); setTech(""); setDateFilter(""); setSearchQuery(""); }}
                className="text-xs text-slate-400 dark:text-gray-500 hover:text-red-500 dark:hover:text-red-400 transition"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <Spinner className="h-8 w-8" />
          </div>
        )}

        {/* Empty */}
        {!loading && visible.length === 0 && (
          <div className="card p-14 text-center">
            <ClipboardList size={44} className="mx-auto text-slate-300 dark:text-gray-700 mb-4" />
            <div className="font-semibold text-slate-700 dark:text-gray-300">
              {(hasFilters || (viewMode === "list" && statusFilter)) ? "Nenhuma OS encontrada com os filtros ativos" : "Nenhuma OS encontrada"}
            </div>
            {(hasFilters || (viewMode === "list" && statusFilter)) && (
              <button
                onClick={() => { setTipo(""); setUnit(""); setTech(""); setStatus(""); setDateFilter(""); setSearchQuery(""); }}
                className="mt-3 text-brand-600 dark:text-brand-400 hover:underline text-sm font-medium"
              >
                Limpar filtros
              </button>
            )}
          </div>
        )}

        {/* Lista */}
        {!loading && visible.length > 0 && viewMode === "list" && (
          <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
            {visible.map((os) => {
              const { prazo, local, overdue } = osCardMeta(os);
              return (
                <Link
                  key={os.id}
                  to={`/painel/os/${os.id}`}
                  className={`group flex items-center gap-3 px-4 py-3.5 transition ${
                    overdue
                      ? "bg-red-50/60 dark:bg-red-900/10 hover:bg-red-50 dark:hover:bg-red-900/20"
                      : "hover:bg-slate-50 dark:hover:bg-gray-800/60"
                  }`}
                >
                  {/* Cor do tipo */}
                  {os.tipo && (
                    <div
                      className="w-1 self-stretch rounded-full shrink-0"
                      style={{ backgroundColor: os.tipo.color }}
                    />
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono text-slate-400 dark:text-gray-500">{os.osNumber}</span>
                      <OsStatusBadge status={os.status} />
                      <TipoBadge tipo={os.tipo} />
                    </div>
                    {local && (
                      <div className="text-sm font-medium text-slate-800 dark:text-gray-100 mt-0.5 truncate flex items-center gap-1.5">
                        <MapPin size={11} className="text-slate-400 shrink-0" />
                        {local}
                      </div>
                    )}
                    <div className="flex items-center gap-3 mt-0.5">
                      {os.unit && (
                        <span className="text-xs text-slate-400 dark:text-gray-500">{os.unit.name}</span>
                      )}
                      {os.tecnicos.length > 0 && (
                        <span className="flex items-center gap-1 flex-wrap">
                          <Users size={10} className="text-brand-500 dark:text-brand-400 shrink-0" />
                          {os.tecnicos.slice(0, 2).map((t) => (
                            <span
                              key={t.id}
                              className="text-[11px] font-medium bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-400 rounded-full px-2 py-0.5"
                            >
                              {t.name}
                            </span>
                          ))}
                          {os.tecnicos.length > 2 && (
                            <span className="text-[11px] font-medium text-brand-600 dark:text-brand-400">
                              +{os.tecnicos.length - 2}
                            </span>
                          )}
                        </span>
                      )}
                      {os.tickets.length > 0 && (
                        <span className="text-xs text-slate-400 dark:text-gray-500">
                          {os.tickets.length} chamado{os.tickets.length !== 1 ? "s" : ""}
                        </span>
                      )}
                      {os.assets?.length > 0 && (
                        <span className="text-xs font-mono text-slate-400 dark:text-gray-500 flex items-center gap-1">
                          <Monitor size={10} className="shrink-0" />
                          {os.assets[0].tombo || os.assets[0].hostname}
                          {os.assets.length > 1 && ` +${os.assets.length - 1}`}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    {prazo && (
                      <div className={`text-xs flex items-center gap-1 justify-end ${overdue ? "text-red-500 dark:text-red-400 font-medium" : "text-slate-500 dark:text-gray-400"}`}>
                        <Clock size={10} />
                        {fmtDate(prazo)}
                        {overdue && <span className="text-[10px] uppercase tracking-wide">vencido</span>}
                      </div>
                    )}
                    <div className="text-xs text-slate-400 dark:text-gray-500">
                      {fmtDate(os.createdAt)}
                    </div>
                  </div>

                  <ChevronRight size={16} className="text-slate-300 dark:text-gray-600 group-hover:text-brand-500 transition shrink-0" />
                </Link>
              );
            })}
          </div>
        )}

        {/* Quadro */}
        {!loading && visible.length > 0 && viewMode === "board" && (
          <div className="flex gap-4 overflow-x-auto pb-2">
            {BOARD_COLUMNS.map((status) => (
              <div key={status} className="flex flex-col flex-1 min-w-[280px]">
                <div className={`flex items-center justify-between rounded-t-xl px-3 py-2 ${OS_STATUS_STYLE[status]}`}>
                  <span className="text-sm font-semibold">{OS_STATUS_LABEL[status]}</span>
                  <span className="text-xs font-medium rounded-full bg-white/60 dark:bg-black/20 px-2 py-0.5">
                    {columns[status].length}
                  </span>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto rounded-b-xl border border-t-0 border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-900/40 p-2 min-h-[80px] max-h-[65vh]">
                  {columns[status].length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-gray-500 text-center py-6">Nenhuma OS</p>
                  ) : (
                    columns[status].map((os) => <KanbanCard key={os.id} os={os} />)
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {showCreate && types.length > 0 && (
        <CreateOsModal
          units={units}
          types={types}
          onClose={() => setShowCreate(false)}
          onCreate={handleCreated}
          preTicketId={new URLSearchParams(location.search).get("ticketId")}
          preTipoId={new URLSearchParams(location.search).get("tipoId")}
          preAssetId={new URLSearchParams(location.search).get("assetId")}
          preAssetIds={new URLSearchParams(location.search).get("assetIds")}
        />
      )}
    </div>
  );
}
