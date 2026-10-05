import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { copyText } from "../lib/clipboard";
import { useAuth } from "../context/AuthContext";
import { Alert, Spinner } from "../components/ui";
import { STATUS_LABEL } from "../lib/statuses";
import {
  ArrowLeft, ArrowRight, Monitor, Wifi, Server, FileText,
  CheckCircle2, MonitorSmartphone, Copy, Check as CheckIcon, Printer, LogOut,
  Lightbulb, AlertTriangle, ShieldCheck, ChevronDown, ChevronRight, UserPlus,
  KeyRound, BookOpen, HelpCircle, Calendar, Database, Shield, Phone, Package,
  Image as ImageIcon, X as XIcon,
} from "lucide-react";

// ── Ícones e cores por código de categoria (fallback quando a categoria não tem ícone/cor customizados) ──
const CATEGORY_ICONS = {
  HARDWARE:  Monitor,
  NETWORK:   Wifi,
  NETSERVER: Server,
  SIGED:     FileText,
  REMOTE:    MonitorSmartphone,
  PRINTER:   Printer,
};

const CATEGORY_COLORS = {
  HARDWARE:  "bg-orange-50  dark:bg-orange-900/30  text-orange-600  dark:text-orange-400  border-orange-200  dark:border-orange-700",
  NETWORK:   "bg-blue-50    dark:bg-blue-900/30    text-blue-600    dark:text-blue-400    border-blue-200    dark:border-blue-700",
  NETSERVER: "bg-indigo-50  dark:bg-indigo-900/30  text-indigo-600  dark:text-indigo-400  border-indigo-200  dark:border-indigo-700",
  SIGED:     "bg-teal-50    dark:bg-teal-900/30    text-teal-600    dark:text-teal-400    border-teal-200    dark:border-teal-700",
  REMOTE:    "bg-cyan-50    dark:bg-cyan-900/30    text-cyan-600    dark:text-cyan-400    border-cyan-200    dark:border-cyan-700",
  PRINTER:   "bg-green-50   dark:bg-green-900/30   text-green-600   dark:text-green-400   border-green-200   dark:border-green-700",
};

// Ícones e cores customizáveis via CategoriesPage (mesmos nomes salvos em cat.icon / cat.color)
const CUSTOM_ICON_BY_NAME = {
  Monitor, Wifi, Server, KeyRound, MonitorSmartphone, Printer, BookOpen, HelpCircle,
  Calendar, Database, Shield, Phone, Package,
};

const CUSTOM_COLOR_BY_NAME = {
  orange:  "bg-orange-50  dark:bg-orange-900/30  text-orange-600  dark:text-orange-400  border-orange-200  dark:border-orange-700",
  amber:   "bg-amber-50   dark:bg-amber-900/30   text-amber-600   dark:text-amber-400   border-amber-200   dark:border-amber-700",
  lime:    "bg-lime-50    dark:bg-lime-900/30    text-lime-600    dark:text-lime-400    border-lime-200    dark:border-lime-700",
  green:   "bg-green-50   dark:bg-green-900/30   text-green-600   dark:text-green-400   border-green-200   dark:border-green-700",
  emerald: "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-700",
  teal:    "bg-teal-50    dark:bg-teal-900/30    text-teal-600    dark:text-teal-400    border-teal-200    dark:border-teal-700",
  cyan:    "bg-cyan-50    dark:bg-cyan-900/30    text-cyan-600    dark:text-cyan-400    border-cyan-200    dark:border-cyan-700",
  sky:     "bg-sky-50     dark:bg-sky-900/30     text-sky-600     dark:text-sky-400     border-sky-200     dark:border-sky-700",
  blue:    "bg-blue-50    dark:bg-blue-900/30    text-blue-600    dark:text-blue-400    border-blue-200    dark:border-blue-700",
  indigo:  "bg-indigo-50  dark:bg-indigo-900/30  text-indigo-600  dark:text-indigo-400  border-indigo-200  dark:border-indigo-700",
  violet:  "bg-violet-50  dark:bg-violet-900/30  text-violet-600  dark:text-violet-400  border-violet-200  dark:border-violet-700",
  purple:  "bg-purple-50  dark:bg-purple-900/30  text-purple-600  dark:text-purple-400  border-purple-200  dark:border-purple-700",
  pink:    "bg-pink-50    dark:bg-pink-900/30    text-pink-600    dark:text-pink-400    border-pink-200    dark:border-pink-700",
  rose:    "bg-rose-50    dark:bg-rose-900/30    text-rose-600    dark:text-rose-400    border-rose-200    dark:border-rose-700",
  red:     "bg-red-50     dark:bg-red-900/30     text-red-600     dark:text-red-400     border-red-200     dark:border-red-700",
  slate:   "bg-slate-50   dark:bg-gray-800       text-slate-500   dark:text-gray-400     border-slate-200   dark:border-gray-700",
};

function getCategoryIcon(c) {
  if (c?.icon && CUSTOM_ICON_BY_NAME[c.icon]) return CUSTOM_ICON_BY_NAME[c.icon];
  return CATEGORY_ICONS[c?.code] || FileText;
}
function getCategoryColorClass(c) {
  if (c?.color && CUSTOM_COLOR_BY_NAME[c.color]) return CUSTOM_COLOR_BY_NAME[c.color];
  return CATEGORY_COLORS[c?.code] || "";
}

// Modelos de impressora e instruções de contador para cada um
const PRINTER_COUNTER_MODELS = [
  {
    id:    "SAMSUNG_M4080FX",
    label: "Samsung M4080FX",
    steps: ["CONFIG. DA MAQ", "OUTROS", "RELATORIO", "SISTEMA", "CONTS USO", "IMPRIMIR"],
  },
  {
    id:    "KYOCERA",
    label: "Kyocera",
    steps: ["MENU DE SISTEMAS", "RELATORIOS", "IMPRESSÃO DE RELATÓRIOS", "PÁGINA DE STATUS", "OK"],
  },
  {
    id:    "HP",
    label: "HP",
    steps: ["RELATÓRIO", "PÁGINA DE CONFIGURAÇÃO/DE ESTADO", "PÁGINA DE UTILIZAÇÃO", "IMPRIMIR"],
  },
];

// Subcategorias que têm campos extras (valor = tipo de formulário)
const EXTRA_FORM_TYPE = {
  // Impressoras genéricas: nome + bloco
  PRINTER_NOT_VISIBLE: "printer",
  PRINTER_OFFLINE:     "printer",
  PRINTER_NO_PRINT:    "printer",
  PRINTER_PAPER_JAM:   "printer",
  // Impressoras que precisam do contador: nome + bloco + modelo + instruções
  PRINTER_NO_PAPER: "printer_counter",
  PRINTER_TONER:    "printer_counter",
  // Rede/Servidor
  NETSERVER_USER_CREATE:    "net_user_create",
  NETSERVER_USER_DELETE:    "net_user_delete",
  NETSERVER_PASSWORD_RESET: "net_password_reset",
  NETSERVER_USER_UPDATE:    "freetext",
  NETSERVER_FOLDER_CREATE:  "freetext",
  NETSERVER_FOLDER_MAP:     "freetext",
  NETSERVER_VPN:            "freetext",
  NETSERVER_TRUST_FAIL:     "none",
  // SIGED
  SIGED_USER_CREATE:    "siged_user_create",
  SIGED_SECTOR_MOVE:    "siged_sector_move",
  SIGED_USER_DELETE:    "siged_user_delete",
  SIGED_PASSWORD_RESET: "freetext",
  SIGED_SECTOR_CREATE:  "freetext",
  // Computador / Internet (descri livre só para "Outro")
  HARDWARE_OTHER: "freetext",
};

const PERSONAL_DATA_FORMS = new Set(["net_user_create", "net_user_delete", "net_password_reset", "siged_user_create", "siged_sector_move", "siged_user_delete"]);

// ── Componente select de departamento com busca ──────────────────────────────
function DeptSelect({ value, onChange, departments, placeholder = "Selecione o setor..." }) {
  const [open,  setOpen]  = useState(false);
  const [query, setQuery] = useState("");

  const filtered = departments.filter((d) =>
    d.name.toLowerCase().includes(query.toLowerCase())
  );
  const selected = departments.find((d) => d.id === value);

  useEffect(() => {
    function handle(e) {
      if (!e.target.closest("[data-dept-select]")) setOpen(false);
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);

  return (
    <div className="relative" data-dept-select>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="field-input w-full flex items-center justify-between text-left"
      >
        <span className={selected ? "text-slate-900 dark:text-gray-100" : "text-slate-400 dark:text-gray-500"}>
          {selected ? selected.name : placeholder}
        </span>
        <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-xl shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100 dark:border-gray-700">
            <input
              autoFocus
              type="text"
              placeholder="Filtrar..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full px-3 py-1.5 text-sm rounded-lg bg-slate-50 dark:bg-gray-900 border border-slate-200 dark:border-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
          <ul className="max-h-44 overflow-y-auto">
            {filtered.length === 0 && (
              <li className="px-4 py-3 text-sm text-slate-400">Nenhum setor encontrado</li>
            )}
            {filtered.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => { onChange(d.id); setOpen(false); setQuery(""); }}
                  className={`w-full text-left px-4 py-2.5 text-sm transition-colors ${
                    value === d.id
                      ? "bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-400 font-medium"
                      : "text-slate-700 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-700"
                  }`}
                >
                  {d.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ── Formulários extras por tipo ──────────────────────────────────────────────
function ExtraFields({ formType, fields, setFields, departments, wppPhone }) {
  const set = (key, val) => setFields((prev) => ({ ...prev, [key]: val }));

  if (formType === "whatsapp_print") {
    return (
      <div className="rounded-xl border border-green-200 dark:border-green-700/60 bg-green-50 dark:bg-green-900/15 p-4 space-y-2 mt-1">
        <div className="flex items-center gap-2 text-sm font-semibold text-green-800 dark:text-green-300">
          <span className="text-base leading-none">📲</span> Envio por WhatsApp
        </div>
        <p className="text-xs text-green-700 dark:text-green-400 leading-relaxed">
          Após confirmar o chamado, um botão abrirá o WhatsApp da GTI com uma mensagem já preenchida
          contendo seu nome e o número do protocolo. Basta anexar o arquivo e enviar.
        </p>
      </div>
    );
  }

  if (formType === "printer_counter") {
    const selectedModel = PRINTER_COUNTER_MODELS.find((m) => m.id === fields.printerModel);
    return (
      <div className="space-y-3 pt-1">
        <div>
          <label className="field-label">Bloco / localização *</label>
          <input
            className="field-input"
            placeholder="Ex: Bloco A, 2º andar"
            value={fields.block || ""}
            onChange={(e) => set("block", e.target.value)}
          />
        </div>

        <div>
          <label className="field-label">Modelo da impressora *</label>
          <div className="space-y-2 mt-1">
            {PRINTER_COUNTER_MODELS.map((m) => (
              <label
                key={m.id}
                className={`flex items-center gap-3 rounded-xl border cursor-pointer p-3 transition ${
                  fields.printerModel === m.id
                    ? "border-brand-500 bg-brand-50 dark:bg-brand-900/20 ring-1 ring-brand-500/30"
                    : "border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600 hover:bg-slate-50 dark:hover:bg-gray-800"
                }`}
              >
                <div className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center transition ${
                  fields.printerModel === m.id ? "border-brand-600 bg-brand-600" : "border-slate-300 dark:border-gray-600"
                }`}>
                  {fields.printerModel === m.id && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                </div>
                <input type="radio" name="printerModel" className="sr-only"
                  checked={fields.printerModel === m.id}
                  onChange={() => set("printerModel", m.id)} />
                <span className="text-sm font-medium text-slate-700 dark:text-gray-200">{m.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Instruções de contador — aparecem ao selecionar o modelo */}
        {selectedModel && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-700/60 bg-blue-50 dark:bg-blue-900/15 px-4 py-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-800 dark:text-blue-300">
              <Printer size={15} />
              Como imprimir o contador — {selectedModel.label}
            </div>
            <p className="text-xs text-blue-700 dark:text-blue-400">
              No painel da impressora, navegue pelo menu:
            </p>
            <div className="flex flex-wrap items-center gap-1">
              {selectedModel.steps.map((step, i) => (
                <span key={i} className="flex items-center gap-1">
                  <span className="rounded-md bg-blue-100 dark:bg-blue-800/50 px-2 py-0.5 text-xs font-semibold text-blue-800 dark:text-blue-200 whitespace-nowrap">
                    {step}
                  </span>
                  {i < selectedModel.steps.length - 1 && (
                    <ChevronRight size={12} className="text-blue-400 shrink-0" />
                  )}
                </span>
              ))}
            </div>
            <div className="flex items-start gap-2 pt-0.5 text-xs text-blue-700 dark:text-blue-400">
              <span className="shrink-0 text-base leading-none">📸</span>
              <span>
                Após abrir o chamado, salve o documento e tire um <strong>screenshot</strong> do relatório e envie pelo chat.
                Isso permite solicitar a quantidade certa de suprimentos à empresa responsável.
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (formType === "printer") return (
    <div className="space-y-3 pt-1">
      <div>
        <label className="field-label">Identificação da impressora *</label>
        <input
          className="field-input"
          placeholder="Ex: HP LaserJet Pro M404n — sala 203"
          value={fields.printerName || ""}
          onChange={(e) => set("printerName", e.target.value)}
        />
      </div>
      <div>
        <label className="field-label">Bloco / localização *</label>
        <input
          className="field-input"
          placeholder="Ex: Bloco A, 2º andar"
          value={fields.block || ""}
          onChange={(e) => set("block", e.target.value)}
        />
      </div>
    </div>
  );

  if (formType === "net_user_create") return (
    <div className="space-y-3 pt-1">
      <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
        <ShieldCheck size={14} className="shrink-0 mt-0.5" />
        <span>Este chamado será enviado para <strong>aprovação do seu Chefe de Setor</strong> antes de ser processado pela GTI.</span>
      </div>
      <div>
        <label className="field-label">Nome completo *</label>
        <input className="field-input" placeholder="Nome completo" value={fields.nome || ""} onChange={(e) => set("nome", e.target.value)} />
      </div>
      <div>
        <label className="field-label">CPF *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">E-mail</label>
        <input className="field-input" type="email" placeholder="usuario@gma il.com" value={fields.email || ""} onChange={(e) => set("email", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Setor *</label>
        <DeptSelect
          value={fields.setorId || null}
          onChange={(id) => {
            const dept = departments.find((d) => d.id === id);
            setFields((prev) => ({ ...prev, setorId: id, setorName: dept?.name || "" }));
          }}
          departments={departments}
          placeholder="Selecione o setor..."
        />
      </div>
      <div>
        <label className="field-label">Cargo / Função *</label>
        <input className="field-input" placeholder="Ex: Analista, Assistente..." value={fields.cargo || ""} onChange={(e) => set("cargo", e.target.value)} />
      </div>
    </div>
  );

  if (formType === "net_user_delete") return (
    <div className="space-y-3 pt-1">
      <div>
        <label className="field-label">CPF do usuário a ser excluído *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Setor do usuário *</label>
        <DeptSelect
          value={fields.setorId || null}
          onChange={(id) => {
            const dept = departments.find((d) => d.id === id);
            setFields((prev) => ({ ...prev, setorId: id, setorName: dept?.name || "" }));
          }}
          departments={departments}
          placeholder="Selecione o setor..."
        />
      </div>
      <div>
        <label className="field-label">Observações</label>
        <textarea rows={2} className="field-input resize-none" placeholder="Informações adicionais..." value={fields.obs || ""} onChange={(e) => set("obs", e.target.value)} />
      </div>
    </div>
  );

  if (formType === "net_password_reset") return (
    <div className="space-y-3 pt-1">
      <div>
        <label className="field-label">Nome do usuário *</label>
        <input className="field-input" placeholder="Nome completo" value={fields.nome || ""} onChange={(e) => set("nome", e.target.value)} />
      </div>
      <div>
        <label className="field-label">CPF *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Setor *</label>
        <DeptSelect
          value={fields.setorId || null}
          onChange={(id) => {
            const dept = departments.find((d) => d.id === id);
            setFields((prev) => ({ ...prev, setorId: id, setorName: dept?.name || "" }));
          }}
          departments={departments}
          placeholder="Selecione o setor..."
        />
      </div>
    </div>
  );

  if (formType === "siged_user_create") return (
    <div className="space-y-3 pt-1">
      <div>
        <label className="field-label">Nome completo *</label>
        <input className="field-input" placeholder="Nome completo" value={fields.nome || ""} onChange={(e) => set("nome", e.target.value)} />
      </div>
      <div>
        <label className="field-label">CPF *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">E-mail</label>
        <input className="field-input" type="email" placeholder="usuario@orgao.gov.br" value={fields.email || ""} onChange={(e) => set("email", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Matrícula</label>
        <input className="field-input" placeholder="Ex: 123456" value={fields.matricula || ""} onChange={(e) => set("matricula", e.target.value)} />
      </div>
    </div>
  );

  if (formType === "siged_sector_move") return (
    <div className="space-y-3 pt-1">
      <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
        <ShieldCheck size={14} className="shrink-0 mt-0.5" />
        <span>Esta solicitação requer aprovação dos <strong>Chefes dos dois setores envolvidos</strong> antes de ser processada.</span>
      </div>
      <div>
        <label className="field-label">CPF do usuário *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Setor de destino *</label>
        <DeptSelect
          value={fields.targetDeptId || null}
          onChange={(id) => {
            const dept = departments.find((d) => d.id === id);
            setFields((prev) => ({ ...prev, targetDeptId: id, targetDeptName: dept?.name || "" }));
          }}
          departments={departments}
          placeholder="Selecione o novo setor..."
        />
      </div>
      <div>
        <label className="field-label">Observações</label>
        <textarea rows={2} className="field-input resize-none" placeholder="Informações adicionais..." value={fields.obs || ""} onChange={(e) => set("obs", e.target.value)} />
      </div>
    </div>
  );

  if (formType === "siged_user_delete") return (
    <div className="space-y-3 pt-1">
      <div>
        <label className="field-label">CPF do usuário a ser excluído *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Observações</label>
        <textarea rows={2} className="field-input resize-none" placeholder="Informações adicionais..." value={fields.obs || ""} onChange={(e) => set("obs", e.target.value)} />
      </div>
    </div>
  );

  if (formType === "freetext") return (
    <div className="pt-1">
      <label className="field-label">Descreva a solicitação *</label>
      <textarea
        rows={4}
        className="field-input resize-none"
        placeholder="Descreva com o máximo de detalhes..."
        value={fields.freetext || ""}
        onChange={(e) => set("freetext", e.target.value)}
        autoFocus
      />
      <p className={`mt-1 text-xs ${(fields.freetext?.length || 0) < 5 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-gray-500"}`}>
        {(fields.freetext?.length || 0)} / mínimo 5 caracteres
      </p>
    </div>
  );

  return null; // formType === "none" ou não mapeado
}

// ── Valida se os campos extras estão preenchidos ─────────────────────────────
function isExtraValid(formType, fields) {
  if (!formType || formType === "none") return true;
  if (formType === "printer")         return !!(fields.printerName?.trim() && fields.block?.trim());
  if (formType === "printer_counter") return !!(fields.block?.trim() && fields.printerModel);
  if (formType === "net_user_create")   return !!(fields.nome?.trim() && fields.cpf?.trim() && fields.setorId && fields.cargo?.trim());
  if (formType === "siged_user_create") return !!(fields.nome?.trim() && fields.cpf?.trim());
  if (formType === "net_user_delete")  return !!(fields.cpf?.trim() && fields.setorId);
  if (formType === "net_password_reset") return !!(fields.nome?.trim() && fields.cpf?.trim() && fields.setorId);
  if (formType === "siged_sector_move")  return !!(fields.cpf?.trim() && fields.targetDeptId);
  if (formType === "siged_user_delete")  return !!(fields.cpf?.trim());
  if (formType === "freetext")           return (fields.freetext?.trim().length || 0) >= 5;
  if (formType === "custom")            return true; // validação feita em canSubmit com parsedCustomFields
  if (formType === "whatsapp_print")    return true;
  return true;
}

// ── Seletor de item de inventário (busca + quantidade desejada) ──────────────
// Com `allowedItems` (itens pré-definidos na subcategoria) o solicitante só escolhe entre
// eles; sem, busca livremente no inventário solicitável.
function InventoryItemPicker({ value, onChange, allowedItems = [] }) {
  const [search,  setSearch]  = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!search.trim()) { setResults([]); setLoading(false); return; }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/inventory/search-lite", { params: { q: search, limit: 10 } });
        setResults(res.data ?? []);
      } catch {} finally { setLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  // Um chamado pode pedir vários itens: o valor é uma lista. Chamados antigos gravaram um
  // único objeto, então normalizamos aqui para os dois formatos conviverem.
  const items = Array.isArray(value) ? value : (value?.itemId ? [value] : []);

  function addItem(item) {
    setSearch("");
    setResults([]);
    if (items.some((i) => i.itemId === item.id)) return;
    onChange([...items, { __type: "inventory_item", itemId: item.id, itemName: item.name, unitMeasure: item.unitMeasure, quantity: 1 }]);
  }

  // Um único item pré-definido já vem selecionado — o solicitante só informa a quantidade.
  const singleAllowed = allowedItems.length === 1 ? allowedItems[0] : null;
  useEffect(() => {
    if (singleAllowed && items.length === 0) addItem(singleAllowed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [singleAllowed?.id]);

  function updateItem(itemId, patch) {
    onChange(items.map((i) => (i.itemId === itemId ? { ...i, ...patch } : i)));
  }

  function removeItem(itemId) {
    const rest = items.filter((i) => i.itemId !== itemId);
    onChange(rest.length > 0 ? rest : null);
  }

  return (
    <div className="space-y-2">
      {items.map((it) => (
        <div key={it.itemId} className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Package size={13} className="text-brand-500 shrink-0" />
            <span className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate">{it.itemName}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="number"
              min="1"
              className="field-input w-20 py-1 text-sm"
              value={it.quantity ?? 1}
              onChange={(e) => updateItem(it.itemId, { quantity: Number(e.target.value) || 1 })}
            />
            <span className="text-xs text-slate-400 dark:text-gray-500">{it.unitMeasure}</span>
            {!singleAllowed && (
              <button type="button" onClick={() => removeItem(it.itemId)} className="text-slate-400 hover:text-red-500 transition">
                <XIcon size={14} />
              </button>
            )}
          </div>
        </div>
      ))}

      {allowedItems.length > 1 && allowedItems.some((a) => !items.some((i) => i.itemId === a.id)) && (
        <select
          className="field-input"
          value=""
          onChange={(e) => {
            const item = allowedItems.find((a) => String(a.id) === e.target.value);
            if (item) addItem(item);
          }}
        >
          <option value="">{items.length > 0 ? "Adicionar outro item..." : "Selecione o item..."}</option>
          {allowedItems.filter((a) => !items.some((i) => i.itemId === a.id)).map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      )}

      {allowedItems.length === 0 && (
      <div className="relative">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={items.length > 0 ? "Adicionar outro item..." : "Buscar item do inventário..."}
          className="field-input pr-8"
        />
        {loading && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
            <Spinner className="h-4 w-4" />
          </div>
        )}
        {results.length > 0 && (
          <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
            {results.map((item) => {
              const alreadyAdded = items.some((i) => i.itemId === item.id);
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => addItem(item)}
                  disabled={alreadyAdded}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition disabled:opacity-50 disabled:hover:bg-transparent flex items-center justify-between gap-2"
                >
                  <span className="text-sm text-slate-700 dark:text-gray-300">{item.name}</span>
                  {alreadyAdded && <span className="text-xs text-slate-400 dark:text-gray-500 shrink-0">já adicionado</span>}
                </button>
              );
            })}
          </div>
        )}
        {!loading && search.trim() && results.length === 0 && (
          <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">Nenhum item encontrado.</p>
        )}
      </div>
      )}
    </div>
  );
}

// ── Constrói freeTextDescription e extraData a partir dos campos ──────────────
function buildPayload(formType, fields) {
  let freeTextDescription = null;
  let extraData           = null;

  if (formType === "printer") {
    freeTextDescription = `Impressora: ${fields.printerName}\nBloco: ${fields.block}`;
    extraData = { printerName: fields.printerName, block: fields.block };
  } else if (formType === "printer_counter") {
    const modelLabel = PRINTER_COUNTER_MODELS.find((m) => m.id === fields.printerModel)?.label || fields.printerModel;
    freeTextDescription = `Bloco: ${fields.block}\nModelo: ${modelLabel}`;
    extraData = {
      block:             fields.block,
      printerModel:      fields.printerModel,
      printerModelLabel: modelLabel,
    };
  } else if (formType === "net_user_create") {
    const systems = (fields.systems || []).join(", ");
    freeTextDescription = `Nome: ${fields.nome}\nCPF: ${fields.cpf}\nE-mail: ${fields.email || "—"}\nSetor: ${fields.setorName}\nCargo: ${fields.cargo}${systems ? `\nSistemas: ${systems}` : ""}`;
    extraData = { systems: fields.systems || [] };
  } else if (formType === "siged_user_create") {
    freeTextDescription = `Nome: ${fields.nome}\nCPF: ${fields.cpf}${fields.email ? `\nE-mail: ${fields.email}` : ""}${fields.matricula ? `\nMatrícula: ${fields.matricula}` : ""}`;
  } else if (formType === "net_user_delete") {
    freeTextDescription = `CPF: ${fields.cpf}\nSetor: ${fields.setorName}${fields.obs ? `\nObservações: ${fields.obs}` : ""}`;
  } else if (formType === "net_password_reset") {
    freeTextDescription = `Nome: ${fields.nome}\nCPF: ${fields.cpf}\nSetor: ${fields.setorName}`;
  } else if (formType === "siged_sector_move") {
    freeTextDescription = `CPF: ${fields.cpf}\nSetor de destino: ${fields.targetDeptName}${fields.obs ? `\nObservações: ${fields.obs}` : ""}`;
    extraData = { targetDeptId: fields.targetDeptId, targetDeptName: fields.targetDeptName };
  } else if (formType === "siged_user_delete") {
    freeTextDescription = `CPF: ${fields.cpf}${fields.obs ? `\nObservações: ${fields.obs}` : ""}`;
  } else if (formType === "freetext") {
    freeTextDescription = fields.freetext?.trim() || null;
  } else if (formType === "whatsapp_print") {
    freeTextDescription = "Envio de arquivo para impressão via WhatsApp.";
  }

  return { freeTextDescription, extraData };
}

// ── Caixa de dicas N1 ────────────────────────────────────────────────────────
// Aviso (não bloqueante) de que o usuário já tem chamado em andamento na mesma categoria
function SimilarTicketsNotice({ tickets, forOther }) {
  const n = tickets.length;
  return (
    <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 px-4 py-3">
      <div className="flex items-center gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-300">
        <AlertTriangle size={14} className="shrink-0" />
        {n === 1 ? "Já existe um chamado em andamento" : `Já existem ${n} chamados em andamento`} {forOther ? "para esta pessoa " : "seu"} nesta categoria
      </div>
      <ul className="mt-1.5 space-y-0.5">
        {tickets.map((t) => (
          <li key={t.ticketNumber} className="text-xs text-amber-900 dark:text-amber-200">
            <a href={`/acompanhar/${t.ticketNumber}/${t.trackToken}`} target="_blank" rel="noopener noreferrer" className="font-mono font-semibold underline">
              {t.ticketNumber}
            </a>
            {" — "}{t.subcategory ?? t.category} · {STATUS_LABEL[t.status] ?? t.status} · aberto em {new Date(t.openedAt).toLocaleDateString("pt-BR")}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">
        Se for o mesmo problema, acompanhe o chamado existente em vez de abrir outro. Se for um assunto diferente, é só continuar.
      </p>
    </div>
  );
}

function N1TipsBox({ tips, title }) {
  return (
    <div className="rounded-xl border border-amber-200 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/15 px-4 py-3.5 space-y-2">
      <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
        <Lightbulb size={15} />
        Antes de continuar — {title}
      </div>
      <ul className="space-y-1.5">
        {tips.map((tip, i) => (
          <li key={i} className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
            <span className="mt-0.5 shrink-0 w-4 h-4 rounded-full bg-amber-200 dark:bg-amber-800/60 text-amber-700 dark:text-amber-300 font-bold flex items-center justify-center text-[10px]">
              {i + 1}
            </span>
            {tip}
          </li>
        ))}
      </ul>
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
            <XIcon size={12} />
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

// ── Página principal ─────────────────────────────────────────────────────────
export default function NewTicketPage() {
  const nav          = useNavigate();
  const { user, logout } = useAuth();
  const [categories,   setCategories]   = useState([]);
  const [departments,  setDepartments]  = useState([]);
  const [form,         setForm]         = useState({ categoryId: null, subcategoryId: null, anyDeskCode: "", freeTextDescription: "" });
  const [extraFields,  setExtraFields]  = useState({});
  const [dataConfirmed, setDataConfirmed] = useState(false);
  const [forOther,     setForOther]     = useState(false);
  const [beneficiary,  setBeneficiary]  = useState({ name: "", matricula: "", email: "", dept: "", deptId: null });
  const [error,        setError]        = useState("");
  const [submitting,   setSubmitting]   = useState(false);
  const [createdTicket, setCreatedTicket] = useState(null);
  const [linkedOsType,  setLinkedOsType]  = useState(null);
  const [osPreFill,     setOsPreFill]     = useState({ problema: "", formData: {} });

  const extraRef = useRef(null); // bloco de campos extras no painel de detalhes

  useEffect(() => {
    api.get("/categories").then((r)   => setCategories(r.data));
    api.get("/departments").then((r)  => setDepartments(r.data)).catch(() => {});
  }, []);

  // Rola até os campos extras ao selecionar uma subcategoria
  useEffect(() => {
    if (!form.subcategoryId) return;
    const id = setTimeout(() => {
      extraRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    return () => clearTimeout(id);
  }, [form.subcategoryId]);

  const selectedCategory    = categories.find((c) => c.id === form.categoryId);
  const isRemote            = selectedCategory?.code === "REMOTE";
  const catN1Tips           = selectedCategory?.n1Tips ? JSON.parse(selectedCategory.n1Tips) : [];
  const selectedSubcategory = selectedCategory?.subcategories?.find((s) => s.id === form.subcategoryId);
  const subN1Tips           = selectedSubcategory?.n1Tips ? JSON.parse(selectedSubcategory.n1Tips) : [];
  const subCode             = selectedSubcategory?.code;
  // DB formType tem prioridade sobre o mapeamento estático
  const formType            = selectedSubcategory?.formType || (subCode ? (EXTRA_FORM_TYPE[subCode] ?? null) : null);
  const requiresApproval    = selectedSubcategory?.requiresApproval ?? false;
  // Campo livre configurado na subcategoria (só exibido quando não há outro formType)
  const subcatHasFreeText   = !!(selectedSubcategory?.allowsFreeText && (!formType || formType === "none"));
  // Campos personalizados (formType === "custom")
  const parsedCustomFields  = (formType === "custom" && selectedSubcategory?.customFields)
    ? (() => { try { return JSON.parse(selectedSubcategory.customFields); } catch { return []; } })()
    : [];

  const steps       = ["Tipo do problema", "Detalhes"];
  const currentStep = selectedCategory ? 2 : 1;

  // Busca o tipo de OS vinculado quando a subcategoria tem linkedOsTypeId
  useEffect(() => {
    const osTypeId = selectedSubcategory?.linkedOsTypeId;
    if (!osTypeId) { setLinkedOsType(null); return; }
    api.get("/work-order-types")
      .then((r) => setLinkedOsType((r.data ?? []).find((t) => t.id === osTypeId) ?? null))
      .catch(() => setLinkedOsType(null));
  }, [selectedSubcategory?.linkedOsTypeId]);

  // Chamados do próprio usuário ainda em andamento na mesma categoria/subcategoria — aviso de
  // possível duplicidade (só informativo). Para chamado aberto para outra pessoa, compara com
  // o mesmo beneficiário e só dispara depois de o nome ter 3+ letras.
  const [similar, setSimilar] = useState([]);
  const beneficiaryKey  = forOther ? beneficiary.name.trim() : "";
  const similarCategory = !!selectedCategory && (isRemote || !!selectedCategory.allowsFreeText);
  const similarEnabled  = !!selectedCategory && (similarCategory || !!form.subcategoryId) && (!forOther || beneficiaryKey.length >= 3);
  useEffect(() => {
    if (!similarEnabled) { setSimilar([]); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      api.get("/tickets/similar-open", {
        params: {
          categoryId: form.categoryId,
          subcategoryId: similarCategory ? undefined : form.subcategoryId || undefined,
          beneficiaryName: beneficiaryKey || undefined,
        },
      })
        .then((r) => { if (alive) setSimilar(r.data ?? []); })
        .catch(() => { if (alive) setSimilar([]); });
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [similarEnabled, similarCategory, form.categoryId, form.subcategoryId, beneficiaryKey]);

  // Reset de campos extras ao trocar subcategoria
  function selectSub(subId) {
    setForm((f) => ({ ...f, subcategoryId: subId, freeTextDescription: "" }));
    setExtraFields({});
    setOsPreFill({ problema: "", formData: {} });
    setDataConfirmed(false);
  }

  function canSubmit() {
    if (forOther && (!beneficiary.name.trim() || !beneficiary.deptId)) return false;
    if (isRemote) return form.anyDeskCode.trim().length >= 3 && form.freeTextDescription.trim().length >= 5;
    if (selectedCategory?.allowsFreeText) return form.freeTextDescription.trim().length >= 5;
    if (!form.subcategoryId) return false;
    // Solicitação de Evento: exige preenchimento dos dados da OS
    if (selectedSubcategory?.linkedOsTypeId) {
      if (!osPreFill.problema.trim()) return false;
      const osFields = linkedOsType?.fields ?? [];
      const missingRequired = osFields.filter((f) => f.required && !String(osPreFill.formData[f.key] ?? "").trim());
      return missingRequired.length === 0;
    }
    if (subcatHasFreeText) return (extraFields.subcatFreetext?.trim().length || 0) >= 5;
    if (formType === "custom") {
      const requiredFields = parsedCustomFields.filter(f => f.required);
      return requiredFields.every(f => {
        const val = extraFields[`custom_${f.key}`];
        if (Array.isArray(val)) return val.length > 0 && val.every((i) => i.itemId && Number(i.quantity) > 0);
        if (val && typeof val === "object") return !!val.itemId && Number(val.quantity) > 0;
        return val !== undefined && String(val).trim().length > 0;
      });
    }
    if (PERSONAL_DATA_FORMS.has(formType) && !dataConfirmed) return false;
    return isExtraValid(formType, extraFields);
  }

  async function submit() {
    setError("");
    setSubmitting(true);
    try {
      let payload = {
        categoryId:    form.categoryId,
        subcategoryId: (selectedCategory?.allowsFreeText || isRemote) ? null : form.subcategoryId,
        anyDeskCode:   isRemote ? form.anyDeskCode.trim() : null,
      };

      if (isRemote) {
        payload.freeTextDescription = form.freeTextDescription?.trim() || null;
      } else if (selectedSubcategory?.linkedOsTypeId) {
        // Evento: dados da OS ficam em extraData.osPreFill; descrição vira o problema
        payload.freeTextDescription = osPreFill.problema.trim() || null;
        payload.extraData = { osPreFill: { problema: osPreFill.problema.trim(), formData: osPreFill.formData } };
      } else if (selectedCategory?.allowsFreeText) {
        payload.freeTextDescription = form.freeTextDescription?.trim() || null;
      } else if (subcatHasFreeText) {
        payload.freeTextDescription = extraFields.subcatFreetext?.trim() || null;
      } else if (formType === "custom") {
        const fmtInventoryItem = (i) => `${i.itemName} (Quantidade: ${i.quantity} ${i.unitMeasure || ""})`.trim();
        const lines = parsedCustomFields.map(f => {
          const val = extraFields[`custom_${f.key}`];
          if (Array.isArray(val) && val.length > 0 && val[0]?.__type === "inventory_item") {
            return `${f.label}:\n${val.map((i) => `  • ${fmtInventoryItem(i)}`).join("\n")}`;
          }
          if (val && typeof val === "object" && val.__type === "inventory_item") {
            return `${f.label}: ${fmtInventoryItem(val)}`;
          }
          return `${f.label}: ${val ?? ""}`;
        }).filter(Boolean);
        payload.freeTextDescription = lines.join("\n") || null;
        payload.extraData = Object.fromEntries(
          parsedCustomFields.map(f => {
            const val = extraFields[`custom_${f.key}`];
            return [f.key, val && typeof val === "object" ? val : (val ?? "")];
          })
        );
      } else if (formType) {
        const built = buildPayload(formType, extraFields);
        payload.freeTextDescription = built.freeTextDescription;
        payload.extraData           = built.extraData;
      }

      if (forOther && beneficiary.name.trim()) {
        payload.beneficiaryName      = beneficiary.name.trim();
        payload.beneficiaryMatricula = beneficiary.matricula.trim() || null;
        payload.beneficiaryEmail     = beneficiary.email.trim()     || null;
        payload.beneficiaryDept      = beneficiary.dept             || null;
      }

      const { data } = await api.post("/tickets", payload);
      setCreatedTicket({
        ticketNumber:       data.ticketNumber,
        trackToken:         data.trackToken,
        isRemote,
        approvalStatus:     data.approvalStatus,
        isPrinterCounter:   formType === "printer_counter",
        printerModel:       formType === "printer_counter" ? extraFields.printerModel : null,
        subcategoryCode:    subCode || null,
        isWhatsappPrint:    formType === "whatsapp_print",
        wppPhone:           formType === "whatsapp_print"
          ? (selectedSubcategory?.freeTextLabel?.replace(/\D/g, "") || "")
          : null,
      });
    } catch (e) {
      setError(e.response?.data?.error || "Falha ao abrir chamado");
    } finally {
      setSubmitting(false);
    }
  }

  // ── Tela de sucesso ──────────────────────────────────────────────────────
  if (createdTicket) {
    if (createdTicket.isWhatsappPrint) return (
      <WhatsappPrintSuccessScreen
        ticketNumber={createdTicket.ticketNumber}
        trackToken={createdTicket.trackToken}
        wppPhone={createdTicket.wppPhone}
        userName={user?.name || ""}
      />
    );
    if (createdTicket.isRemote) return <RemoteSuccessScreen ticketNumber={createdTicket.ticketNumber} trackToken={createdTicket.trackToken} />;
    if (createdTicket.isPrinterCounter) return (
      <PrinterCounterSuccessScreen
        ticketNumber={createdTicket.ticketNumber}
        trackToken={createdTicket.trackToken}
        printerModel={createdTicket.printerModel}
        subcategoryCode={createdTicket.subcategoryCode}
      />
    );
    if (createdTicket.approvalStatus === "PENDING") return <ApprovalPendingScreen ticketNumber={createdTicket.ticketNumber} trackToken={createdTicket.trackToken} />;
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-gray-950 flex items-center justify-center p-4">
        <div className="card p-8 text-center max-w-sm w-full space-y-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 mx-auto">
            <CheckCircle2 size={28} />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Chamado aberto!</h2>
            <p className="font-mono text-sm text-brand-600 dark:text-brand-400 mt-1">{createdTicket.ticketNumber}</p>
            <p className="text-sm text-slate-500 dark:text-gray-400 mt-2">
              Guarde este link para acompanhar o andamento — o número sozinho não é suficiente.
            </p>
          </div>
          <Link to={`/acompanhar/${createdTicket.ticketNumber}/${createdTicket.trackToken}`} className="btn-primary w-full justify-center">
            Acompanhar chamado
          </Link>
          <Link to="/" className="block text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
            Voltar ao início
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 flex flex-col">
      {/* Header */}
      <header className="bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-gray-700 px-4 h-14 flex items-center gap-3">
        <button
          onClick={() => nav("/")}
          className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition"
        >
          <ArrowLeft size={16} /> Voltar
        </button>
        <div className="h-4 w-px bg-slate-200 dark:bg-gray-700" />
        <h1 className="text-sm font-semibold text-slate-800 dark:text-gray-100">Abrir chamado</h1>
        <div className="ml-auto">
          <button
            onClick={async () => { await logout(); nav("/"); }}
            className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 transition"
          >
            <LogOut size={16} /> Sair
          </button>
        </div>
      </header>

      <main className="flex-1 p-4 md:p-8 max-w-6xl w-full mx-auto">

        {/* Solicitante */}
        <div className="mb-5 rounded-xl bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 px-4 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-gray-400">Chamado aberto por</p>
            <p className="text-sm font-semibold text-slate-800 dark:text-gray-100 truncate">{user?.name}</p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs text-slate-500 dark:text-gray-400">Setor</p>
            <p className="text-sm font-semibold text-slate-800 dark:text-gray-100">{user?.department?.name || "—"}</p>
          </div>
        </div>

        {/* Step indicator */}
        <div className="flex items-center gap-2 mb-6">
          {steps.map((label, idx) => {
            const n      = idx + 1;
            const done   = n < currentStep;
            const active = n === currentStep;
            return (
              <div key={n} className="flex items-center gap-2 flex-1 last:flex-none">
                <div className="flex items-center gap-2 shrink-0">
                  <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition ${
                    done   ? "bg-brand-600 text-white"
                    : active ? "bg-brand-600 text-white ring-4 ring-brand-600/20"
                    : "bg-slate-200 dark:bg-gray-700 text-slate-500 dark:text-gray-400"
                  }`}>
                    {done ? <CheckCircle2 size={14} /> : n}
                  </div>
                  <span className={`text-xs hidden sm:inline ${active ? "font-semibold text-slate-800 dark:text-gray-100" : "text-slate-400 dark:text-gray-600"}`}>
                    {label}
                  </span>
                </div>
                {idx < steps.length - 1 && (
                  <div className={`flex-1 h-px ${n < currentStep ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"}`} />
                )}
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-6 items-start">

          {/* ── Coluna esquerda: Tipo do problema ── */}
          <div className="card p-6 lg:sticky lg:top-8">
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">Tipo do problema</h2>
                <p className="text-sm text-slate-500 dark:text-gray-400 mt-0.5">Selecione a categoria que melhor descreve</p>
              </div>

              <div className="space-y-2">
                {categories.filter((c) => c.code !== "REMOTE").map((c) => {
                  const Icon       = getCategoryIcon(c);
                  const colorClass = getCategoryColorClass(c);
                  const selected   = form.categoryId === c.id;
                  return (
                    <button
                      key={c.id}
                      onClick={() => { setForm({ ...form, categoryId: c.id, subcategoryId: null, anyDeskCode: "" }); setForOther(false); setBeneficiary({ name: "", matricula: "", email: "", dept: "", deptId: null }); }}
                      className={`w-full flex items-center gap-4 rounded-xl border-2 p-4 text-left transition duration-150 ${
                        selected
                          ? "border-brand-500 dark:border-brand-400 bg-brand-50 dark:bg-brand-900/25 ring-2 ring-brand-500/20"
                          : "border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600 bg-white dark:bg-gray-800/40 hover:bg-slate-50 dark:hover:bg-gray-800"
                      }`}
                    >
                      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${colorClass}`}>
                        <Icon size={21} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className={`font-semibold text-sm ${selected ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`}>
                          {c.name}
                        </div>
                        <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">
                          {c.allowsFreeText ? "Descreva livremente" : `${c.subcategories?.length || 0} opções disponíveis`}
                        </div>
                      </div>
                      <div className={`h-5 w-5 shrink-0 rounded-full border-2 flex items-center justify-center transition ${
                        selected ? "border-brand-500 bg-brand-500" : "border-slate-300 dark:border-gray-600"
                      }`}>
                        {selected && <div className="h-2 w-2 rounded-full bg-white" />}
                      </div>
                    </button>
                  );
                })}

                {categories.some((c) => c.code === "REMOTE") && (
                  <div className="flex items-center gap-3 py-1">
                    <div className="flex-1 h-px bg-slate-200 dark:bg-gray-700" />
                    <span className="text-xs text-slate-400 dark:text-gray-500 shrink-0">ou</span>
                    <div className="flex-1 h-px bg-slate-200 dark:bg-gray-700" />
                  </div>
                )}

                {categories.filter((c) => c.code === "REMOTE").map((c) => {
                  const selected = form.categoryId === c.id;
                  return (
                    <button
                      key={c.id}
                      onClick={() => { setForm({ ...form, categoryId: c.id, subcategoryId: null, anyDeskCode: "" }); setForOther(false); setBeneficiary({ name: "", matricula: "", email: "", dept: "", deptId: null }); }}
                      className={`w-full flex items-center gap-4 rounded-xl border-2 p-4 text-left transition duration-150 ${
                        selected
                          ? "border-cyan-500 bg-cyan-950/20 dark:bg-cyan-900/20 ring-2 ring-cyan-500/20"
                          : "border-cyan-200 dark:border-cyan-900/60 bg-cyan-50/50 dark:bg-cyan-950/20 hover:border-cyan-300 dark:hover:border-cyan-700 hover:bg-cyan-50 dark:hover:bg-cyan-900/30"
                      }`}
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-cyan-50 dark:bg-cyan-900/30 text-cyan-600 dark:text-cyan-400 border-cyan-200 dark:border-cyan-700">
                        <MonitorSmartphone size={21} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className={`font-semibold text-sm ${selected ? "text-cyan-700 dark:text-cyan-300" : "text-slate-800 dark:text-gray-100"}`}>
                          {c.name}
                        </div>
                        <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">
                          O técnico se conecta ao seu computador via AnyDesk
                        </div>
                      </div>
                      <div className={`h-5 w-5 shrink-0 rounded-full border-2 flex items-center justify-center transition ${
                        selected ? "border-cyan-500 bg-cyan-500" : "border-slate-300 dark:border-gray-600"
                      }`}>
                        {selected && <div className="h-2 w-2 rounded-full bg-white" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ── Coluna direita: Detalhes (atualiza dinamicamente) ── */}
          <div className="card p-6 min-h-[420px]">
            {!selectedCategory ? (
              <div className="flex flex-col items-center justify-center text-center gap-3 py-16 text-slate-400 dark:text-gray-600">
                <ArrowLeft size={22} className="rotate-180 lg:rotate-90 opacity-60" />
                <p className="text-sm">Selecione uma categoria ao lado para ver os detalhes</p>
              </div>
            ) : (
            <div className="space-y-4">

              {/* Dicas N1 — por categoria (só para texto livre / remote) */}
              {catN1Tips.length > 0 && !isRemote && selectedCategory.allowsFreeText && (
                <N1TipsBox tips={catN1Tips} title={selectedCategory.name} />
              )}

              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">{selectedCategory.name}</h2>
                <p className="text-sm text-slate-500 dark:text-gray-400 mt-0.5">
                  {isRemote
                    ? "Informe seu código AnyDesk para o técnico se conectar"
                    : selectedCategory.allowsFreeText
                    ? "Descreva o problema com detalhes"
                    : "Selecione a opção que mais se encaixa"}
                </p>
              </div>

              {similar.length > 0 && <SimilarTicketsNotice tickets={similar} forOther={forOther} />}

              {/* AnyDesk */}
              {isRemote && (
                <AnyDeskStep
                  value={form.anyDeskCode}
                  onChange={(v) => setForm({ ...form, anyDeskCode: v })}
                  description={form.freeTextDescription}
                  onDescriptionChange={(v) => setForm({ ...form, freeTextDescription: v })}
                />
              )}

              {/* Texto livre (categoria) */}
              {!isRemote && selectedCategory.allowsFreeText && (
                <div>
                  <label className="field-label">Descrição do problema</label>
                  <textarea
                    rows={5}
                    className="field-input resize-none"
                    placeholder="Descreva o problema com o máximo de detalhes possível..."
                    value={form.freeTextDescription}
                    onChange={(e) => setForm({ ...form, freeTextDescription: e.target.value })}
                    autoFocus
                  />
                  {form.freeTextDescription.length > 0 && (
                    <p className={`mt-1 text-xs ${form.freeTextDescription.length < 5 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-gray-500"}`}>
                      {form.freeTextDescription.length < 5
                        ? `${form.freeTextDescription.length} / 5 mínimo`
                        : `${form.freeTextDescription.length} caracteres`}
                    </p>
                  )}
                </div>
              )}

              {/* Subcategorias */}
              {!isRemote && !selectedCategory.allowsFreeText && (
                <div className="space-y-2">
                  {selectedCategory.subcategories.filter((s) => s.code !== "SIGED_SECTOR_CREATE").map((s) => {
                    const selected = form.subcategoryId === s.id;
                    const hasExtra = selected && !!(
                      selectedSubcategory?.linkedOsTypeId ||
                      subN1Tips.length > 0 ||
                      subcatHasFreeText ||
                      (formType && formType !== "none")
                    );
                    return (
                      <div key={s.id}>
                        <label
                          className={`flex items-center gap-3 border cursor-pointer p-3.5 transition ${
                            selected
                              ? `border-brand-500 bg-brand-50 dark:bg-brand-900/20 ring-1 ring-brand-500/30 ${hasExtra ? "rounded-t-xl" : "rounded-xl"}`
                              : "rounded-xl border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600 hover:bg-slate-50 dark:hover:bg-gray-800"
                          }`}
                        >
                          <div className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center transition ${
                            selected ? "border-brand-600 bg-brand-600" : "border-slate-300 dark:border-gray-600"
                          }`}>
                            {selected && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                          </div>
                          <input type="radio" name="sub" className="sr-only" checked={selected}
                            onChange={() => selectSub(s.id)} />
                          <div className="flex-1 min-w-0">
                            <span className="text-sm text-slate-700 dark:text-gray-200">{s.name}</span>
                            {s.requiresApproval && !s.linkedOsTypeId && (
                              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-900/20 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400 ring-1 ring-amber-200 dark:ring-amber-700">
                                <ShieldCheck size={9} /> Requer aprovação
                              </span>
                            )}
                            {s.linkedOsTypeId && (
                              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-violet-50 dark:bg-violet-900/20 px-2 py-0.5 text-xs text-violet-700 dark:text-violet-400 ring-1 ring-violet-200 dark:ring-violet-700">
                                <ShieldCheck size={9} /> Evento · Aprovação Setor + GTI
                              </span>
                            )}
                          </div>
                          {hasExtra && (
                            <ChevronDown size={16} className="shrink-0 text-brand-500 dark:text-brand-400" />
                          )}
                        </label>

                        {/* Expansão inline: dicas N1 + campos extras desta subcategoria */}
                        {hasExtra && (
                        <div
                          ref={extraRef}
                          className="animate-slide-in -mt-px rounded-b-xl border border-t-0 border-brand-500 dark:border-brand-500/60 bg-brand-50/50 dark:bg-brand-900/10 p-4 space-y-4"
                        >
                    {selectedSubcategory?.linkedOsTypeId && (
                      <div className="rounded-xl border border-violet-200 dark:border-violet-700 bg-violet-50/60 dark:bg-violet-900/10 p-4 space-y-4">
                        {/* Cabeçalho */}
                        <div className="flex gap-3 items-start">
                          <ShieldCheck size={16} className="shrink-0 text-violet-500 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-violet-800 dark:text-violet-300">Solicitação de Evento</p>
                            <p className="text-xs text-violet-600 dark:text-violet-400 mt-0.5">
                              Preencha os dados abaixo. Após aprovação do Chefe de Setor e da GTI, a OS será criada automaticamente com essas informações.
                            </p>
                          </div>
                        </div>

                        {/* Campo: Descrição / problema */}
                        <div>
                          <label className="field-label">Descrição do evento / problema <span className="text-red-500">*</span></label>
                          <textarea
                            rows={3}
                            className="field-input resize-none"
                            placeholder="Descreva o evento, o local, a data e o que é necessário..."
                            value={osPreFill.problema}
                            onChange={(e) => setOsPreFill((p) => ({ ...p, problema: e.target.value }))}
                          />
                        </div>

                        {/* Campos dinâmicos do tipo de OS */}
                        {(linkedOsType?.fields ?? []).map((field) => {
                          const val = osPreFill.formData[field.key] ?? "";
                          const setVal = (v) => setOsPreFill((p) => ({ ...p, formData: { ...p.formData, [field.key]: v } }));
                          if (field.type === "image") {
                            return (
                              <OsImageField
                                key={field.key}
                                label={field.label}
                                required={field.required}
                                value={val}
                                onChange={setVal}
                              />
                            );
                          }
                          if (field.type === "checkbox") {
                            return (
                              <div key={field.key} className="flex items-center gap-2 pt-1">
                                <input
                                  type="checkbox"
                                  id={`field-${field.key}`}
                                  checked={!!val}
                                  onChange={(e) => setVal(e.target.checked)}
                                  className="h-4 w-4 rounded"
                                />
                                <label htmlFor={`field-${field.key}`} className="text-sm text-slate-700 dark:text-gray-300">
                                  {field.label} {field.required && <span className="text-red-500">*</span>}
                                </label>
                              </div>
                            );
                          }
                          return (
                            <div key={field.key}>
                              <label className="field-label">
                                {field.label} {field.required && <span className="text-red-500">*</span>}
                              </label>
                              {field.type === "select" ? (
                                <select value={val} onChange={(e) => setVal(e.target.value)} className="field-input">
                                  <option value="">Selecione...</option>
                                  {(field.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                                </select>
                              ) : field.type === "multiselect" ? (
                                !field.options || field.options.length === 0 ? (
                                  <p className="text-xs text-slate-400 dark:text-gray-500 italic">Nenhuma opção configurada para este campo.</p>
                                ) : (
                                <div className="flex flex-col gap-1.5">
                                  {(field.options ?? []).map((opt) => {
                                    const arr = Array.isArray(val) ? val : [];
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
                                          onChange={() => setVal(checked ? arr.filter((o) => o !== opt) : [...arr, opt])}
                                          className="h-3.5 w-3.5 rounded"
                                        />
                                        {opt}
                                      </label>
                                    );
                                  })}
                                </div>
                                )
                              ) : field.type === "date" ? (
                                <input type="date" value={val} onChange={(e) => setVal(e.target.value)} className="field-input" />
                              ) : field.type === "datetime" ? (
                                <input type="datetime-local" value={val} onChange={(e) => setVal(e.target.value)} className="field-input" />
                              ) : field.type === "textarea" ? (
                                <textarea rows={3} value={val} onChange={(e) => setVal(e.target.value)} className="field-input resize-none" />
                              ) : (
                                <input type={field.type === "number" ? "number" : "text"} value={val} onChange={(e) => setVal(e.target.value)} className="field-input" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {subN1Tips.length > 0 && (
                      <N1TipsBox tips={subN1Tips} title={selectedSubcategory.name} />
                    )}

                    {/* Campo livre configurado na subcategoria */}
                    {subcatHasFreeText && (
                      <div className="space-y-1">
                        <label className="field-label">
                          {selectedSubcategory.freeTextLabel || "Descreva a solicitação"} *
                        </label>
                        <textarea
                          rows={4}
                          autoFocus
                          className="field-input resize-none"
                          placeholder="Descreva com o máximo de detalhes..."
                          value={extraFields.subcatFreetext || ""}
                          onChange={(e) => setExtraFields((prev) => ({ ...prev, subcatFreetext: e.target.value }))}
                        />
                        <p className={`text-xs ${(extraFields.subcatFreetext?.length || 0) < 5 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-gray-500"}`}>
                          {(extraFields.subcatFreetext?.length || 0)} / mínimo 5 caracteres
                        </p>
                      </div>
                    )}

                    {/* Campos personalizados (formType = "custom") */}
                    {formType === "custom" && parsedCustomFields.length > 0 && (
                      <div className="space-y-3">
                        {parsedCustomFields.map((field) => {
                          const fieldKey = `custom_${field.key}`;
                          const val = extraFields[fieldKey] || "";
                          return (
                            <div key={field.key}>
                              <label className="field-label">
                                {field.label} {field.required && <span className="text-red-500">*</span>}
                              </label>
                              {field.type === "inventory_item" ? (
                                <InventoryItemPicker
                                  allowedItems={field.inventoryItems}
                                  value={extraFields[fieldKey]}
                                  onChange={(v) => setExtraFields(prev => ({ ...prev, [fieldKey]: v }))}
                                />
                              ) : field.type === "select" ? (
                                <select
                                  className="field-input"
                                  value={val}
                                  onChange={(e) => setExtraFields(prev => ({ ...prev, [fieldKey]: e.target.value }))}
                                >
                                  <option value="">Selecione...</option>
                                  {(field.options || []).map((opt) => (
                                    <option key={opt} value={opt}>{opt}</option>
                                  ))}
                                </select>
                              ) : field.type === "textarea" ? (
                                <textarea
                                  rows={3}
                                  className="field-input resize-none"
                                  placeholder={`${field.label}...`}
                                  value={val}
                                  onChange={(e) => setExtraFields(prev => ({ ...prev, [fieldKey]: e.target.value }))}
                                />
                              ) : (
                                <input
                                  type={field.type === "number" ? "number" : "text"}
                                  className="field-input"
                                  placeholder={field.type === "number" ? "Ex: 123" : `${field.label}...`}
                                  value={val}
                                  onChange={(e) => setExtraFields(prev => ({ ...prev, [fieldKey]: e.target.value }))}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* WhatsApp print — renderiza sem container extra */}
                    {formType === "whatsapp_print" && (
                      <ExtraFields
                        formType="whatsapp_print"
                        fields={extraFields}
                        setFields={setExtraFields}
                        departments={departments}
                        wppPhone=""
                      />
                    )}

                    {!subcatHasFreeText && formType && formType !== "none" && formType !== "custom" && formType !== "whatsapp_print" && (
                      <div className="space-y-1">
                        <ExtraFields
                          formType={formType}
                          fields={extraFields}
                          setFields={setExtraFields}
                          departments={departments}
                          wppPhone=""
                        />
                        {PERSONAL_DATA_FORMS.has(formType) && (
                          <label className="flex items-start gap-2.5 cursor-pointer pt-3 mt-2 border-t border-slate-100 dark:border-gray-700">
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4 shrink-0 rounded accent-brand-600 cursor-pointer"
                              checked={dataConfirmed}
                              onChange={(e) => setDataConfirmed(e.target.checked)}
                            />
                            <span className="text-xs text-slate-600 dark:text-gray-400 select-none">
                              Confirmo que os dados acima são corretos para esta solicitação.
                            </span>
                          </label>
                        )}
                      </div>
                    )}
                        </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* ── Abrir para outra pessoa ── */}
              {(selectedCategory?.allowsBeneficiary ?? true) && (
              <div className="rounded-xl border border-slate-200 dark:border-gray-700">
                <button
                  type="button"
                  onClick={() => { setForOther((v) => !v); setBeneficiary({ name: "", matricula: "", email: "", dept: "", deptId: null }); }}
                  className={`w-full flex items-center justify-between px-4 py-3 text-left bg-slate-50 dark:bg-gray-800/50 hover:bg-slate-100 dark:hover:bg-gray-800 transition ${forOther ? "rounded-t-xl" : "rounded-xl"}`}
                >
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-gray-200">
                    <UserPlus size={15} className={forOther ? "text-brand-600 dark:text-brand-400" : "text-slate-400"} />
                    Este chamado é para outra pessoa?
                  </div>
                  <div className={`w-9 h-5 rounded-full transition-colors relative shrink-0 ${forOther ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-600"}`}>
                    <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${forOther ? "translate-x-4" : "translate-x-0.5"}`} />
                  </div>
                </button>

                {forOther && (
                  <div className="p-4 space-y-3 border-t border-slate-100 dark:border-gray-700 bg-white dark:bg-gray-900">
                    <p className="text-xs text-slate-500 dark:text-gray-400">
                      Preencha os dados de quem tem o problema. Você será registrado como responsável pela abertura.
                    </p>
                    <div>
                      <label className="field-label">Nome do solicitante *</label>
                      <input
                        className="field-input"
                        placeholder="Nome completo"
                        value={beneficiary.name}
                        onChange={(e) => setBeneficiary({ ...beneficiary, name: e.target.value })}
                        autoFocus
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="field-label">Telefone</label>
                        <input
                          className="field-input"
                          placeholder="Ex: 123456"
                          value={beneficiary.telefone}
                          onChange={(e) => setBeneficiary({ ...beneficiary, telefone: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">E-mail</label>
                        <input
                          className="field-input"
                          type="email"
                          placeholder="email@orgao.gov.br"
                          value={beneficiary.email}
                          onChange={(e) => setBeneficiary({ ...beneficiary, email: e.target.value })}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="field-label">Setor *</label>
                      <DeptSelect
                        value={beneficiary.deptId}
                        onChange={(id) => {
                          const d = departments.find((dep) => dep.id === id);
                          setBeneficiary({ ...beneficiary, deptId: id, dept: d?.name || "" });
                        }}
                        departments={departments}
                        placeholder="Selecione o setor..."
                      />
                    </div>
                  </div>
                )}
              </div>
              )}

              <Alert message={error} />

              <div className="flex gap-2 pt-1">
                <button
                  disabled={submitting || !canSubmit()}
                  onClick={submit}
                  className="btn-primary flex-1"
                >
                  {submitting
                    ? <><Spinner className="h-4 w-4" /> Enviando...</>
                    : <>{requiresApproval ? <><ShieldCheck size={16} /> Enviar para aprovação</> : <><CheckCircle2 size={16} /> Abrir chamado</>}</>}
                </button>
              </div>
            </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

// ── Tela: chamado de impressão via WhatsApp aberto ────────────────────────────
function WhatsappPrintSuccessScreen({ ticketNumber, trackToken, wppPhone, userName }) {
  const msg = `Olá! Sou *${userName}*, protocolo do chamado: *${ticketNumber}*. Segue o arquivo solicitado para impressão.`;
  const wppUrl = wppPhone
    ? `https://wa.me/${wppPhone}?text=${encodeURIComponent(msg)}`
    : null;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 flex items-center justify-center p-4">
      <div className="card w-full max-w-md p-8 space-y-5">

        <div className="text-center space-y-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 mx-auto">
            <CheckCircle2 size={28} />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Chamado aberto!</h2>
            <p className="font-mono text-sm text-brand-600 dark:text-brand-400 mt-1">{ticketNumber}</p>
          </div>
        </div>

        {/* Instrução */}
        <div className="rounded-xl border border-green-200 dark:border-green-700/60 bg-green-50 dark:bg-green-900/15 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-green-800 dark:text-green-300">
            <span className="text-base leading-none">📲</span> Agora envie o arquivo pelo WhatsApp
          </div>
          <p className="text-xs text-green-700 dark:text-green-400 leading-relaxed">
            Clique no botão abaixo. O WhatsApp abrirá com a mensagem já preenchida —
            basta <strong>anexar o arquivo</strong> e enviar.
          </p>

          {/* Preview da mensagem */}
          <div className="rounded-lg bg-white dark:bg-gray-800 border border-green-200 dark:border-green-700/40 px-3 py-2.5">
            <p className="text-[10px] text-green-600 dark:text-green-400 font-semibold mb-1 uppercase tracking-wide">Mensagem que será enviada</p>
            <p className="text-xs text-slate-700 dark:text-gray-200 leading-relaxed">
              Olá! Sou <strong>{userName}</strong>, protocolo do chamado:{" "}
              <strong className="font-mono">{ticketNumber}</strong>. Segue o arquivo solicitado para impressão.
            </p>
          </div>

          {wppUrl ? (
            <a
              href={wppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full rounded-xl bg-green-500 hover:bg-green-600 active:bg-green-700 text-white font-semibold py-3 text-sm transition"
            >
              <span className="text-lg leading-none">💬</span> Abrir WhatsApp e enviar arquivo
            </a>
          ) : (
            <p className="text-xs text-amber-700 dark:text-amber-400 italic text-center">
              Número de WhatsApp não configurado. Contate a GTI diretamente.
            </p>
          )}
        </div>

        <Link to={`/acompanhar/${ticketNumber}/${trackToken}`} className="block text-center text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
          Acompanhar chamado
        </Link>
        <Link to="/" className="block text-center text-sm text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-300 transition">
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}

// ── Tela: chamado de impressora aberto — enviar screenshot do contador ────────
function PrinterCounterSuccessScreen({ ticketNumber, trackToken, printerModel, subcategoryCode }) {
  const model      = PRINTER_COUNTER_MODELS.find((m) => m.id === printerModel);
  const supplyWord = subcategoryCode === "PRINTER_TONER" ? "toners" : "resmas de papel";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 flex items-center justify-center p-4">
      <div className="card w-full max-w-md p-8 space-y-5">

        {/* Cabeçalho */}
        <div className="text-center space-y-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 mx-auto">
            <CheckCircle2 size={28} />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Chamado aberto!</h2>
            <p className="font-mono text-sm text-brand-600 dark:text-brand-400 mt-1">{ticketNumber}</p>
          </div>
        </div>

        {/* Instruções do modelo selecionado */}
        {model && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-700/60 bg-blue-50 dark:bg-blue-900/15 px-4 py-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-800 dark:text-blue-300">
              <Printer size={15} />
              Imprima o contador agora — {model.label}
            </div>
            <p className="text-xs text-blue-700 dark:text-blue-400">No painel da impressora, navegue pelo menu:</p>
            <div className="flex flex-wrap items-center gap-1">
              {model.steps.map((step, i) => (
                <span key={i} className="flex items-center gap-1">
                  <span className="rounded-md bg-blue-100 dark:bg-blue-800/50 px-2 py-0.5 text-xs font-semibold text-blue-800 dark:text-blue-200 whitespace-nowrap">
                    {step}
                  </span>
                  {i < model.steps.length - 1 && (
                    <ChevronRight size={12} className="text-blue-400 shrink-0" />
                  )}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Instrução de envio do screenshot */}
        <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
          <span className="text-base shrink-0 mt-0.5">📸</span>
          <span>
            Tire um <strong>screenshot do relatório de contador</strong> e envie pelo chat do chamado.
            Isso nos permite solicitar a quantidade certa de <strong>{supplyWord}</strong> à empresa responsável.
          </span>
        </div>

        <Link to={`/acompanhar/${ticketNumber}/${trackToken}`} className="btn-primary w-full justify-center">
          Ir para o chat e enviar screenshot <ArrowRight size={16} />
        </Link>
        <Link to="/" className="block text-center text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}

// ── Tela: aguardando aprovação do chefe ──────────────────────────────────────
function ApprovalPendingScreen({ ticketNumber, trackToken }) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 flex items-center justify-center p-4">
      <div className="card p-8 text-center max-w-sm w-full space-y-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 mx-auto">
          <ShieldCheck size={28} />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Solicitação enviada!</h2>
          <p className="font-mono text-sm text-brand-600 dark:text-brand-400 mt-1">{ticketNumber}</p>
          <p className="text-sm text-slate-500 dark:text-gray-400 mt-2">
            Aguardando aprovação do Chefe de Setor. Após a aprovação, a GTI irá processar sua solicitação.
          </p>
        </div>
        <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 text-left">
          ⚠️ Você receberá atualização sobre o andamento da sua solicitação.
        </div>
        <Link to={`/acompanhar/${ticketNumber}/${trackToken}`} className="btn-primary w-full justify-center">
          Acompanhar solicitação
        </Link>
        <Link to="/" className="block text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}

// ── AnyDesk step ─────────────────────────────────────────────────────────────
function AnyDeskStep({ value, onChange, description, onDescriptionChange }) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-cyan-50 dark:bg-cyan-900/20 border border-cyan-200 dark:border-cyan-700 p-4 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-cyan-800 dark:text-cyan-300">
          <MonitorSmartphone size={16} />
          Como encontrar seu código AnyDesk
        </div>
        <ol className="text-xs text-cyan-700 dark:text-cyan-400 space-y-1 pl-1">
          <li>1. Abra o aplicativo <strong>AnyDesk</strong> no seu computador</li>
          <li>2. O código aparece no campo <strong>"Esta estação de trabalho"</strong></li>
          <li>3. Copie e cole o número no campo abaixo:</li>
        </ol>
      </div>
      <div>
        <label className="field-label">Seu código AnyDesk</label>
        <input
          className="field-input text-center text-lg font-mono tracking-widest"
          placeholder="Ex: 123 456 789"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d\s]/g, ""))}
          autoFocus maxLength={20} inputMode="numeric"
        />
        <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">Apenas números, como exibido no AnyDesk</p>
      </div>
      <div>
        <label className="field-label">Descreva o problema</label>
        <textarea
          rows={3}
          className="field-input resize-none"
          placeholder="Ex: Chrome não abre, preciso instalar um programa."
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          required
        />
        {description.length > 0 && (
          <p className={`mt-1 text-xs ${description.length < 5 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-gray-500"}`}>
            {description.length < 5
              ? `${description.length} / 5 mínimo`
              : `${description.length} caracteres`}
          </p>
        )}
      </div>
      <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
        <span className="text-base shrink-0 mt-0.5">⚠️</span>
        <span>Ao abrir este chamado, deixe o AnyDesk aberto e aceite a solicitação de conexão assim que o técnico listar o chamado como em andamento.</span>
      </div>
    </div>
  );
}

// ── Remote success ────────────────────────────────────────────────────────────
function RemoteSuccessScreen({ ticketNumber, trackToken }) {
  const [copied, setCopied] = useState(false);
  async function copyProtocol() {
    if (!(await copyText(ticketNumber))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 flex items-center justify-center p-4">
      <div className="card w-full max-w-md p-8 space-y-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-cyan-100 dark:bg-cyan-900/40 text-cyan-600 dark:text-cyan-400 mx-auto">
          <MonitorSmartphone size={32} />
        </div>
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-gray-100">Chamado aberto!</h2>
          <p className="text-sm text-slate-500 dark:text-gray-400 mt-1">Atendimento remoto via AnyDesk</p>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 px-4 py-3">
          <div className="text-xs text-slate-500 dark:text-gray-400 mb-1">Protocolo</div>
          <div className="flex items-center justify-center gap-2">
            <span className="font-mono font-bold text-slate-800 dark:text-gray-100 text-lg">{ticketNumber}</span>
            <button onClick={copyProtocol}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 transition">
              {copied ? <CheckIcon size={14} className="text-emerald-500" /> : <Copy size={14} />}
            </button>
          </div>
        </div>
        <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 p-4 text-left space-y-2">
          <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300 text-sm">
            <span className="text-lg">🔔</span> Fique de olho no AnyDesk!
          </div>
          <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">
            O técnico vai enviar uma solicitação de conexão em breve. Mantenha o AnyDesk <strong>aberto</strong> e clique em{" "}
            <strong className="text-amber-800 dark:text-amber-300">Aceitar</strong> quando a notificação aparecer.
          </p>
        </div>
        <p className="text-xs text-slate-400 dark:text-gray-500">
          🔒 Apenas aceite conexões de técnicos da GTI/ORGAO que você conheça.
        </p>
        <div className="flex flex-col gap-2">
          <Link to={`/acompanhar/${ticketNumber}/${trackToken}`} className="btn-primary w-full justify-center">
            Acompanhar chamado
          </Link>
          <Link to="/" className="text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}
