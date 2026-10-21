import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell,
  LineChart, Line, Legend,
} from "recharts";
import { FileText, X, ExternalLink, ArrowLeftRight, Info, ChevronDown, Check, Search } from "lucide-react";
import { api } from "../lib/api";
import { Spinner } from "./ui";
import ProblemAssetsSection from "./ProblemAssetsSection";
import { useTheme } from "../context/ThemeContext";
import { STATUS_LABEL } from "../lib/statuses";
import backdropClose from "../lib/backdropClose";

// Relatório "Por setor": compara dois meses (A e B) de um setor — chamados e técnicos.
// Os números vêm prontos de GET /analytics/department-compare (ver
// backend/src/controllers/departmentCompareController.js para as regras de recorte).

const COLOR_A = "#8b5cf6";
const COLOR_B = "#2563eb";
const MIN_RATINGS = 3; // abaixo disso a nota média é só um aviso, não um indicador
const DEPT_STORAGE_KEY = "hd_cmp_depts"; // JSON com os ids dos setores escolhidos
const LEGACY_DEPT_STORAGE_KEY = "hd_cmp_dept"; // versão antiga: um único id

// ── Formatação ────────────────────────────────────────────────────────────────
const MONTH_NAMES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function fmtMonth(ym) {
  if (!ym) return "";
  const [y, m] = ym.split("-");
  return `${MONTH_NAMES[Number(m) - 1]}/${y.slice(2)}`;
}

// Mês corrente em Manaus (mesma referência de data do resto dos relatórios), com deslocamento
function monthFromNow(offset = 0) {
  const [y, m] = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Manaus" }).slice(0, 7).split("-").map(Number);
  const d = new Date(y, m - 1 + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function fmtMinutes(v) {
  if (v == null) return "—";
  const m = Math.round(v);
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}min`;
  return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
}

const fmtShortMinutes = (v) => (v < 60 ? `${Math.round(v)}m` : `${Math.round(v / 60)}h`);
const fmtNumber = (v) => (v == null ? "—" : String(v));
const fmtPct = (v) => (v == null ? "—" : `${String(v).replace(".", ",")}%`);
const fmtRating = (v) => (v == null ? "—" : v.toFixed(1).replace(".", ","));

function truncate(str, max = 24) {
  const s = String(str ?? "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// Variação entre A e B. mode "pct" (padrão) = variação relativa; "abs" = diferença simples
// (usada em nota e %, onde a diferença em pontos é mais legível que um % de um %).
function computeDelta(a, b, mode = "pct") {
  if (a == null || b == null) return null;
  if (mode === "abs") {
    const diff = Math.round((b - a) * 100) / 100;
    return { dir: Math.sign(diff), text: `${diff > 0 ? "+" : ""}${String(diff).replace(".", ",")}` };
  }
  if (a === 0) return b === 0 ? { dir: 0, text: "—" } : { dir: 1, text: "novo" };
  const pct = Math.round(((b - a) / a) * 1000) / 10;
  return { dir: Math.sign(pct), text: `${pct > 0 ? "+" : ""}${String(pct).replace(".", ",")}%` };
}

function deltaClass(delta, { lowerIsBetter, neutral }) {
  if (!delta || delta.dir === 0 || neutral) return "text-slate-400 dark:text-gray-500";
  const good = (delta.dir > 0) !== !!lowerIsBetter;
  return good ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
}

const arrow = (delta) => (!delta || delta.dir === 0 ? "" : delta.dir > 0 ? "▲ " : "▼ ");

function useChartTheme() {
  const { dark } = useTheme();
  return {
    dark,
    grid: dark ? "#1f2937" : "#f1f5f9",
    tick: dark ? "#6b7280" : "#94a3b8",
    muted: dark ? "#374151" : "#cbd5e1",
    tooltip: dark
      ? { background: "#1f2937", border: "none", borderRadius: "12px", boxShadow: "0 4px 12px rgb(0 0 0 / .4)", fontSize: "12px", color: "#f3f4f6" }
      : { background: "#ffffff", border: "none", borderRadius: "12px", boxShadow: "0 4px 12px rgb(0 0 0 / .08)", fontSize: "12px" },
  };
}

// ── Definição das colunas das tabelas comparativas ────────────────────────────
// value(m) → número usado na variação; fmt(v) → texto; text(m)/render(m) → opcionais
// quando a célula mostra mais que o número (ex.: nota com o n de avaliações).
const COUNT_COL = { label: "Chamados", value: (m) => m?.count ?? 0, fmt: fmtNumber, neutral: true };
const ATTENDED_COL = { ...COUNT_COL, label: "Atendidos" };
const TIME_COL = { label: "Tempo médio", value: (m) => m?.avgMinutes ?? null, fmt: fmtMinutes, lowerIsBetter: true };
const RATING_COL = {
  label: "Nota média",
  value: (m) => m?.avgRating ?? null,
  fmt: fmtRating,
  mode: "abs",
  text: (m) => (m ? `${fmtRating(m.avgRating)} (n=${m.count})` : "—"),
  render: (m) => (m ? (
    <span className={m.count < MIN_RATINGS ? "opacity-50" : ""} title={m.count < MIN_RATINGS ? "Poucas avaliações para uma média confiável" : undefined}>
      {fmtRating(m.avgRating)} <span className="text-[10px] text-slate-400 dark:text-gray-500">(n={m.count})</span>
    </span>
  ) : "—"),
};

const cellText = (col, m) => (col.text ? col.text(m) : col.fmt(col.value(m)));
const cellNode = (col, m) => (col.render ? col.render(m) : col.fmt(col.value(m)));

// ── Cartões e tabelas ─────────────────────────────────────────────────────────
function CompareKpi({ label, a, b, fmt, lowerIsBetter, neutral, mode, hint, monthA, monthB }) {
  const delta = computeDelta(a, b, mode);
  return (
    <div className="card p-4">
      <div className="text-xs text-slate-500 dark:text-gray-400">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-xl font-semibold text-slate-900 dark:text-gray-100">{fmt(b)}</span>
        {delta && <span className={`text-xs font-medium ${deltaClass(delta, { lowerIsBetter, neutral })}`}>{arrow(delta)}{delta.text}</span>}
      </div>
      <div className="mt-1 text-xs text-slate-400 dark:text-gray-500">
        <span style={{ color: COLOR_A }}>●</span> {fmtMonth(monthA)}: {fmt(a)}
        {hint && <span className="ml-1.5">· {hint}</span>}
      </div>
      <div className="text-[10px] text-slate-300 dark:text-gray-600 mt-0.5"><span style={{ color: COLOR_B }}>●</span> {fmtMonth(monthB)} em destaque</div>
    </div>
  );
}

function CompareTable({ title, hint, rows, columns, labelHeader, months, onRowClick, limit = 10, emptyText = "Sem dados nos meses selecionados" }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? rows : rows.slice(0, limit);
  const clickable = !!onRowClick;

  return (
    <div className="card p-5">
      <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">{title}</h2>
      {hint && <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{hint}</p>}

      {rows.length === 0 ? (
        <div className="flex items-center justify-center h-24 text-sm text-slate-400 dark:text-gray-500">{emptyText}</div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-gray-500">
                <th rowSpan={2} className="text-left font-medium pb-1 pr-2 w-6 align-bottom">#</th>
                <th rowSpan={2} className="text-left font-medium pb-1 pr-3 align-bottom">{labelHeader}</th>
                {columns.map((c) => <th key={c.label} colSpan={3} className="text-center font-medium pb-0.5 border-l border-slate-100 dark:border-gray-800">{c.label}</th>)}
              </tr>
              <tr className="text-[10px] text-slate-400 dark:text-gray-500 border-b border-slate-100 dark:border-gray-800">
                {columns.map((c) => (
                  <FragmentHeads key={c.label} monthA={months.a} monthB={months.b} />
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, i) => (
                <tr
                  key={row.key}
                  onClick={clickable ? () => onRowClick(row) : undefined}
                  className={`border-b border-slate-50 dark:border-gray-800/60 last:border-0 ${clickable ? "cursor-pointer hover:bg-slate-50 dark:hover:bg-gray-800/50" : ""}`}
                >
                  <td className="py-1.5 pr-2 text-xs text-slate-400 dark:text-gray-500">{i + 1}</td>
                  <td className="py-1.5 pr-3 text-slate-700 dark:text-gray-200">
                    <div className="truncate max-w-[260px]" title={row.label}>{row.label}</div>
                    {row.category && <div className="text-[10px] text-slate-400 dark:text-gray-500 truncate max-w-[260px]">{row.category}</div>}
                  </td>
                  {columns.map((c) => {
                    const delta = computeDelta(c.value(row.a), c.value(row.b), c.mode);
                    return (
                      <FragmentCells
                        key={c.label}
                        a={cellNode(c, row.a)}
                        b={cellNode(c, row.b)}
                        delta={delta}
                        cls={deltaClass(delta, c)}
                      />
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > limit && (
        <button onClick={() => setShowAll((v) => !v)} className="mt-2 text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline">
          {showAll ? "Mostrar menos" : `Ver todos (${rows.length})`}
        </button>
      )}
      {clickable && rows.length > 0 && <p className="mt-2 text-[10px] text-slate-300 dark:text-gray-600">Clique numa linha para ver os chamados.</p>}
    </div>
  );
}

function FragmentHeads({ monthA, monthB }) {
  return (
    <>
      <th className="font-medium py-1 px-2 text-right border-l border-slate-100 dark:border-gray-800" style={{ color: COLOR_A }}>{fmtMonth(monthA)}</th>
      <th className="font-medium py-1 px-2 text-right" style={{ color: COLOR_B }}>{fmtMonth(monthB)}</th>
      <th className="font-medium py-1 px-2 text-right">Var.</th>
    </>
  );
}

function FragmentCells({ a, b, delta, cls }) {
  return (
    <>
      <td className="py-1.5 px-2 text-right tabular-nums text-slate-500 dark:text-gray-400 border-l border-slate-100 dark:border-gray-800">{a}</td>
      <td className="py-1.5 px-2 text-right tabular-nums font-medium text-slate-800 dark:text-gray-100">{b}</td>
      <td className={`py-1.5 px-2 text-right tabular-nums text-xs ${cls}`}>{delta ? `${arrow(delta)}${delta.text}` : "—"}</td>
    </>
  );
}

// ── Gráficos ──────────────────────────────────────────────────────────────────
function TrendCard({ title, children }) {
  return (
    <div className="card p-4">
      <h3 className="text-xs font-semibold text-slate-600 dark:text-gray-300 mb-2">{title}</h3>
      <div className="h-40">{children}</div>
    </div>
  );
}

function TrendCharts({ trend, months, theme }) {
  const data = trend.map((t) => ({ ...t, label: fmtMonth(t.month) }));
  const tick = { fontSize: 10, fill: theme.tick };
  const axis = { tickLine: false, axisLine: false };
  const colorOf = (m) => (m === months.a ? COLOR_A : m === months.b ? COLOR_B : theme.muted);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <TrendCard title="Chamados abertos por mês">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={theme.grid} />
            <XAxis dataKey="label" tick={tick} {...axis} />
            <YAxis tick={tick} allowDecimals={false} {...axis} />
            <Tooltip contentStyle={theme.tooltip} cursor={{ fill: theme.grid }} formatter={(v) => [v, "Chamados"]} />
            <Bar dataKey="total" radius={[4, 4, 0, 0]}>
              {data.map((d) => <Cell key={d.month} fill={colorOf(d.month)} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </TrendCard>

      <TrendCard title="Tempo médio de resolução">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={theme.grid} />
            <XAxis dataKey="label" tick={tick} {...axis} />
            <YAxis tick={tick} tickFormatter={fmtShortMinutes} {...axis} />
            <Tooltip contentStyle={theme.tooltip} formatter={(v) => [fmtMinutes(v), "Tempo médio"]} />
            <Line type="monotone" dataKey="avgMinutes" stroke={COLOR_B} strokeWidth={2} connectNulls dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </TrendCard>

      <TrendCard title="Nota média">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={theme.grid} />
            <XAxis dataKey="label" tick={tick} {...axis} />
            <YAxis domain={[0, 5]} ticks={[1, 2, 3, 4, 5]} tick={tick} {...axis} />
            <Tooltip contentStyle={theme.tooltip} formatter={(v, _n, p) => [`${fmtRating(v)} (n=${p.payload.ratingCount})`, "Nota"]} />
            <Line type="monotone" dataKey="avgRating" stroke="#f59e0b" strokeWidth={2} connectNulls dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </TrendCard>
    </div>
  );
}

function CategoryChart({ rows, months, theme }) {
  const data = rows.slice(0, 8).map((r) => ({ name: truncate(r.label, 22), full: r.label, A: r.a?.count ?? 0, B: r.b?.count ?? 0 }));
  if (data.length === 0) return null;
  return (
    <div style={{ height: data.length * 44 + 40 }} className="mt-3">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barGap={2}>
          <CartesianGrid horizontal={false} stroke={theme.grid} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10, fill: theme.tick }} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11, fill: theme.tick }} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={theme.tooltip} cursor={{ fill: theme.grid }} labelFormatter={(_l, p) => p?.[0]?.payload?.full} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="A" name={fmtMonth(months.a)} fill={COLOR_A} radius={[0, 4, 4, 0]} barSize={12} />
          <Bar dataKey="B" name={fmtMonth(months.b)} fill={COLOR_B} radius={[0, 4, 4, 0]} barSize={12} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function scopeLabel(departments) {
  return departments.length === 1 ? departments[0].name : `${departments.length} setores`;
}

const normalize = (str) => String(str ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function loadSavedDepartments() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEPT_STORAGE_KEY) || "null");
    if (Array.isArray(saved)) return saved.map(Number).filter(Boolean);
    const legacy = Number(localStorage.getItem(LEGACY_DEPT_STORAGE_KEY));
    return legacy ? [legacy] : [];
  } catch { return []; }
}

// Lista suspensa com busca e caixas de seleção (vários itens ao mesmo tempo)
function MultiSelect({ options, value, onChange, placeholder, noun }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const selected = useMemo(() => new Set(value), [value]);
  const filtered = options.filter((o) => normalize(o.label).includes(normalize(query.trim())));

  const toggle = (id) => onChange(selected.has(id) ? value.filter((v) => v !== id) : [...value, id]);
  const selectFiltered = () => onChange([...new Set([...value, ...filtered.map((o) => o.id)])]);

  const summary = value.length === 0
    ? placeholder
    : value.length === 1
      ? (options.find((o) => o.id === value[0])?.label ?? `1 ${noun}`)
      : `${value.length} ${noun}s selecionados`;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="field-input flex items-center justify-between gap-2 text-left"
      >
        <span className={`truncate ${value.length === 0 ? "text-slate-400 dark:text-gray-500" : ""}`}>{summary}</span>
        <ChevronDown size={14} className={`shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute z-30 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg">
          <div className="p-2 border-b border-slate-100 dark:border-gray-800">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar..."
                className="field-input pl-8 py-1.5 text-sm"
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs">
              <button type="button" onClick={selectFiltered} className="font-medium text-brand-600 dark:text-brand-400 hover:underline">
                {query.trim() ? `Selecionar os ${filtered.length} encontrados` : "Selecionar todos"}
              </button>
              <button type="button" onClick={() => onChange([])} disabled={value.length === 0} className="text-slate-500 dark:text-gray-400 hover:underline disabled:opacity-40">
                Limpar
              </button>
            </div>
          </div>
          <div className="max-h-64 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-3 text-xs text-slate-400 dark:text-gray-500">Nenhum resultado.</p>
            ) : filtered.map((o) => {
              const on = selected.has(o.id);
              return (
                <button
                  type="button"
                  key={o.id}
                  onClick={() => toggle(o.id)}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-gray-800"
                >
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "bg-brand-600 border-brand-600 text-white" : "border-slate-300 dark:border-gray-600"}`}>
                    {on && <Check size={11} />}
                  </span>
                  <span className="truncate text-slate-700 dark:text-gray-200">{o.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Drill-down: chamados que compõem uma linha ────────────────────────────────
function DrillModal({ drill, departmentIds, techId, months, onClose }) {
  const [which, setWhich] = useState("b");
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    setRows(null); setErr("");
    api.get("/analytics/department-compare/tickets", {
      params: { departmentIds, techId: techId || undefined, month: months[which], kind: drill.kind, key: drill.row.key },
    })
      .then((r) => alive && setRows(r.data))
      .catch((e) => alive && setErr(e.response?.data?.error || "Erro ao carregar os chamados"));
    return () => { alive = false; };
  }, [which, drill, departmentIds, techId, months]);

  const fmtDate = (v) => (v ? new Date(v).toLocaleDateString("pt-BR") : "—");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" {...backdropClose(onClose)}>
      <div className="card w-full max-w-3xl max-h-[85vh] flex flex-col p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 dark:text-gray-100 truncate">{drill.row.label}</h3>
            <p className="text-xs text-slate-400 dark:text-gray-500">Chamados do mês, do mais recente ao mais antigo</p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-200"><X size={18} /></button>
        </div>

        <div className="flex gap-1.5">
          {["a", "b"].map((k) => (
            <button
              key={k}
              onClick={() => setWhich(k)}
              className={`rounded-lg px-3 py-1 text-xs font-medium border transition ${
                which === k
                  ? "border-brand-300 dark:border-brand-700 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300"
                  : "border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 hover:bg-slate-50 dark:hover:bg-gray-800"
              }`}
            >
              <span style={{ color: k === "a" ? COLOR_A : COLOR_B }}>●</span> {fmtMonth(months[k])}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto min-h-[8rem]">
          {err ? (
            <p className="text-sm text-red-600 dark:text-red-400">{err}</p>
          ) : !rows ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : rows.length === 0 ? (
            <p className="text-sm text-slate-400 dark:text-gray-500 text-center py-8">Nenhum chamado neste mês.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-gray-500 text-left">
                  <th className="font-medium pb-1">Nº</th>
                  <th className="font-medium pb-1">Status</th>
                  <th className="font-medium pb-1">Categoria</th>
                  <th className="font-medium pb-1">Solicitante</th>
                  <th className="font-medium pb-1">Técnico</th>
                  <th className="font-medium pb-1 text-right">Aberto em</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="border-t border-slate-100 dark:border-gray-800">
                    <td className="py-1.5 pr-2 whitespace-nowrap">
                      <Link to={`/painel/chamado/${t.id}`} target="_blank" className="inline-flex items-center gap-1 font-mono text-xs text-brand-600 dark:text-brand-400 hover:underline">
                        {t.ticketNumber} <ExternalLink size={10} />
                      </Link>
                    </td>
                    <td className="py-1.5 pr-2 text-xs text-slate-600 dark:text-gray-300">{STATUS_LABEL[t.status] ?? t.status}</td>
                    <td className="py-1.5 pr-2 text-xs text-slate-600 dark:text-gray-300">{t.subcategory ? `${t.category} › ${t.subcategory}` : t.category}</td>
                    <td className="py-1.5 pr-2 text-xs text-slate-600 dark:text-gray-300">{t.requester}</td>
                    <td className="py-1.5 pr-2 text-xs text-slate-600 dark:text-gray-300">{t.technician ?? "—"}</td>
                    <td className="py-1.5 text-xs text-slate-500 dark:text-gray-400 text-right whitespace-nowrap">{fmtDate(t.openedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {rows?.length >= 300 && <p className="text-[10px] text-slate-400">Exibindo os 300 mais recentes.</p>}
      </div>
    </div>
  );
}

// ── Exportação em PDF ─────────────────────────────────────────────────────────
const SUMMARY_ROWS = [
  { label: "Chamados abertos",         get: (s) => s.total,           fmt: fmtNumber },
  { label: "Chamados concluídos",      get: (s) => s.completed,       fmt: fmtNumber },
  { label: "Tempo médio de resolução", get: (s) => s.avgTotalMinutes, fmt: fmtMinutes, lowerIsBetter: true },
  { label: "Tempo médio de espera",    get: (s) => s.avgWaitMinutes,  fmt: fmtMinutes, lowerIsBetter: true },
  { label: "Tempo médio de execução",  get: (s) => s.avgExecMinutes,  fmt: fmtMinutes, lowerIsBetter: true },
  { label: "Cumprimento de SLA",       get: (s) => s.slaPct,          fmt: fmtPct, mode: "abs" },
  { label: "Nota média",               get: (s) => s.avgRating,       fmt: fmtRating, mode: "abs" },
  { label: "Avaliações recebidas",     get: (s) => s.ratingCount,     fmt: fmtNumber },
];

// A fonte padrão do PDF não tem ▲/▼/— (viram lixo e desalinham a célula): usa só ASCII/Latin-1.
const pdfText = (v) => String(v ?? "").replace(/—/g, "-").replace(/›/g, ">");
const pdfDelta = (d) => (d ? d.text : "-");

async function exportPdf(data, tables) {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const { a: mA, b: mB } = data.months;
  const M = 12;
  const LABEL_W = 95;  // coluna do nome (setor/técnico/categoria...)
  const GROUP_W = 66;  // cada métrica ocupa 3 colunas: mês A + mês B + variação
  const NUM_W = [22, 22, 22];
  const pageH = doc.internal.pageSize.getHeight();

  const common = {
    margin: { left: M, right: M, top: 12, bottom: 12 },
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 8, fontStyle: "bold", halign: "right" },
    bodyStyles: { fontSize: 8, textColor: [15, 23, 42], halign: "right" },
    alternateRowStyles: { fillColor: [241, 245, 249] },
    styles: { cellPadding: 1.6, font: "helvetica", overflow: "linebreak" },
  };
  // Primeira coluna (nomes) à esquerda; as demais seguem o halign "right" acima.
  const leftFirstCol = (d) => { if (d.column.index === 0) d.cell.styles.halign = "left"; };

  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(15, 23, 42);
  doc.text(pdfText(`Relatório por setor - ${scopeLabel(data.departments)}`), M, 16);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(71, 85, 105);
  doc.text(pdfText(`Comparativo ${fmtMonth(mA)} (A) x ${fmtMonth(mB)} (B) - gerado em ${new Date().toLocaleString("pt-BR")}`), M, 22);

  // Filtros aplicados (lista de setores quando há mais de um, e técnico)
  const filterLines = [];
  if (data.departments.length > 1) filterLines.push(`Setores: ${data.departments.map((d) => d.name).join(", ")}`);
  if (data.technician) filterLines.push(`Técnico: ${data.technician.name}`);
  const wrapped = filterLines.flatMap((l) => doc.splitTextToSize(pdfText(l), doc.internal.pageSize.getWidth() - M * 2));
  wrapped.forEach((line, i) => doc.text(line, M, 27 + i * 4));
  const tableStartY = 27 + (wrapped.length ? wrapped.length * 4 + 1 : 0);

  autoTable(doc, {
    ...common,
    startY: tableStartY,
    tableWidth: LABEL_W + NUM_W.reduce((x, y) => x + y, 0),
    columnStyles: { 0: { cellWidth: LABEL_W }, 1: { cellWidth: NUM_W[0] }, 2: { cellWidth: NUM_W[1] }, 3: { cellWidth: NUM_W[2] } },
    didParseCell: leftFirstCol,
    head: [["Indicador", fmtMonth(mA), fmtMonth(mB), "Variação"]],
    body: SUMMARY_ROWS.map((r) => {
      const a = r.get(data.summary.a), b = r.get(data.summary.b);
      return [r.label, r.fmt(a), r.fmt(b), pdfDelta(computeDelta(a, b, r.mode))].map(pdfText);
    }),
  });

  for (const t of tables) {
    const body = t.rows.slice(0, 25).map((row) => [
      row.category ? `${row.label} (${row.category})` : row.label,
      ...t.columns.flatMap((c) => [
        cellText(c, row.a), cellText(c, row.b), pdfDelta(computeDelta(c.value(row.a), c.value(row.b), c.mode)),
      ]),
    ].map(pdfText));
    if (body.length === 0) continue;

    let y = doc.lastAutoTable.finalY + 8;
    if (y > pageH - 45) { doc.addPage(); y = 16; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(37, 99, 235);
    doc.text(pdfText(t.title), M, y);

    // Cabeçalho em dois níveis (nome da métrica sobre A / B / Var.), como na tela
    const head = [
      [{ content: t.labelHeader, rowSpan: 2, styles: { halign: "left", valign: "bottom" } },
       ...t.columns.map((c) => ({ content: c.label, colSpan: 3, styles: { halign: "center" } }))],
      t.columns.flatMap(() => [fmtMonth(mA), fmtMonth(mB), "Var."]),
    ];
    const columnStyles = { 0: { cellWidth: LABEL_W } };
    t.columns.forEach((_, g) => NUM_W.forEach((w, k) => { columnStyles[1 + g * 3 + k] = { cellWidth: w }; }));

    autoTable(doc, {
      ...common,
      startY: y + 2,
      tableWidth: LABEL_W + t.columns.length * GROUP_W,
      columnStyles,
      didParseCell: leftFirstCol,
      head,
      body,
    });
  }

  const slug = (v) => String(v).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  const parts = [slug(data.departments.length === 1 ? data.departments[0].name : `${data.departments.length}-setores`)];
  if (data.technician) parts.push(slug(data.technician.name));
  doc.save(`relatorio-setor-${parts.join("-")}-${mA}-vs-${mB}.pdf`);
}

// ── Painel ────────────────────────────────────────────────────────────────────
export default function DepartmentComparePanel() {
  const theme = useChartTheme();
  const currentMonth = monthFromNow(0);

  const [departments, setDepartments] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [deptIds, setDeptIds] = useState(loadSavedDepartments);
  const [techId, setTechId] = useState("");
  const [monthA, setMonthA] = useState(monthFromNow(-1));
  const [monthB, setMonthB] = useState(currentMonth);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [drill, setDrill] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    api.get("/analytics/department-compare/options")
      .then((r) => {
        setDepartments(r.data.departments ?? []);
        setTechnicians(r.data.technicians ?? []);
        // descarta setores salvos que não existem mais
        const known = new Set((r.data.departments ?? []).map((d) => d.id));
        setDeptIds((prev) => prev.filter((id) => known.has(id)));
      })
      .catch(() => setError("Não foi possível carregar os filtros."));
  }, []);

  const deptKey = deptIds.join(",");

  useEffect(() => {
    if (!deptKey || !monthA || !monthB) { setData(null); return undefined; }
    let alive = true;
    setLoading(true); setError("");
    api.get("/analytics/department-compare", { params: { departmentIds: deptKey, techId: techId || undefined, monthA, monthB } })
      .then((r) => alive && setData(r.data))
      .catch((e) => alive && setError(e.response?.data?.error || "Erro ao carregar o comparativo"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [deptKey, techId, monthA, monthB]);

  function chooseDepartments(ids) {
    setDeptIds(ids);
    try { localStorage.setItem(DEPT_STORAGE_KEY, JSON.stringify(ids)); } catch { /* sem storage: só não lembra a escolha */ }
  }

  const departmentOptions = useMemo(
    () => departments.map((d) => ({ id: d.id, label: d.active === false ? `${d.name} (inativo)` : d.name })),
    [departments],
  );

  const months = data?.months ?? { a: monthA, b: monthB };
  const openDrill = (kind) => (row) => setDrill({ kind, row });

  // Mesmo conjunto de tabelas na tela e no PDF
  const multiDept = !!data && data.departments.length > 1;
  const tables = data ? [
    ...(multiDept ? [{ id: "departments", title: "Chamados por setor", labelHeader: "Setor", rows: data.departmentBreakdown, columns: [COUNT_COL, TIME_COL], kind: "department" }] : []),
    { id: "subcategories", title: "Mais solicitados", labelHeader: "Subcategoria", rows: data.subcategories, columns: [COUNT_COL], kind: "subcategory" },
    { id: "requesters",    title: "Usuários que mais solicitam", labelHeader: "Usuário", rows: data.requesters, columns: [COUNT_COL], kind: "requester" },
    { id: "categories",    title: "Categorias", labelHeader: "Categoria", rows: data.categories, columns: [COUNT_COL, TIME_COL], kind: "category" },
    { id: "techAttended",  title: "Técnicos que mais atenderam", labelHeader: "Técnico", rows: data.techAttended, columns: [ATTENDED_COL, TIME_COL], kind: "technician" },
    { id: "techRatings",   title: "Nota média por técnico", labelHeader: "Técnico", rows: data.techRatings, columns: [RATING_COL] },
    { id: "nucleoRatings", title: "Nota média por núcleo", labelHeader: "Núcleo", rows: data.nucleoRatings, columns: [RATING_COL] },
  ] : [];
  const byId = Object.fromEntries(tables.map((t) => [t.id, t]));

  function renderTable(id, props = {}) {
    const t = byId[id];
    return (
      <CompareTable
        title={t.title}
        labelHeader={t.labelHeader}
        rows={t.rows}
        columns={t.columns}
        months={months}
        onRowClick={t.kind ? openDrill(t.kind) : undefined}
        {...props}
      />
    );
  }

  async function handlePdf() {
    setPdfBusy(true);
    try { await exportPdf(data, tables); }
    catch { setError("Não foi possível gerar o PDF."); }
    finally { setPdfBusy(false); }
  }

  const s = data?.summary;
  const kpi = (label, get, fmt, extra = {}) => (
    <CompareKpi label={label} a={get(s.a)} b={get(s.b)} fmt={fmt} monthA={months.a} monthB={months.b} {...extra} />
  );
  const inProgress = (m) => m === currentMonth;
  const noData = s && s.a.total === 0 && s.b.total === 0;

  return (
    <div className="space-y-5">
      {/* Controles */}
      <div className="card px-5 py-4 flex flex-wrap items-end gap-4">
        <div className="min-w-[260px] flex-1 max-w-sm">
          <label className="field-label text-xs">Setores</label>
          <MultiSelect
            options={departmentOptions}
            value={deptIds}
            onChange={chooseDepartments}
            placeholder="Selecione um ou mais setores…"
            noun="setor"
          />
        </div>

        <div className="min-w-[200px] max-w-xs">
          <label className="field-label text-xs">Técnico</label>
          <select className="field-input" value={techId} onChange={(e) => setTechId(e.target.value)}>
            <option value="">Todos os técnicos</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>{t.name}{t.active === false ? " (inativo)" : ""}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="field-label text-xs"><span style={{ color: COLOR_A }}>●</span> Mês A (base)</label>
          <input type="month" className="field-input w-40" value={monthA} max={currentMonth} style={{ colorScheme: theme.dark ? "dark" : "light" }}
            onChange={(e) => e.target.value && setMonthA(e.target.value)} />
        </div>
        <button
          onClick={() => { setMonthA(monthB); setMonthB(monthA); }}
          title="Trocar A e B"
          className="mb-0.5 flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 hover:bg-slate-50 dark:hover:bg-gray-800 transition"
        >
          <ArrowLeftRight size={14} />
        </button>
        <div>
          <label className="field-label text-xs"><span style={{ color: COLOR_B }}>●</span> Mês B (analisado)</label>
          <input type="month" className="field-input w-40" value={monthB} max={currentMonth} style={{ colorScheme: theme.dark ? "dark" : "light" }}
            onChange={(e) => e.target.value && setMonthB(e.target.value)} />
        </div>

        <div className="ml-auto flex items-center gap-2">
          {loading && <Spinner className="h-4 w-4" />}
          <button
            onClick={handlePdf}
            disabled={!data || loading || pdfBusy}
            className="flex items-center gap-2 rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-900/30 px-3.5 py-2 text-sm font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-900/50 disabled:opacity-40 transition"
          >
            <FileText size={14} />
            {pdfBusy ? "Gerando…" : "Exportar PDF"}
          </button>
        </div>
      </div>

      {(inProgress(monthA) || inProgress(monthB)) && deptIds.length > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
          <Info size={13} /> O mês corrente ainda está em andamento — a comparação com um mês fechado tende a mostrar números menores.
        </p>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      {deptIds.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-400 dark:text-gray-500">Selecione ao menos um setor para ver o comparativo.</div>
      ) : !data ? (
        loading ? <div className="card flex justify-center p-10"><Spinner /></div> : null
      ) : (
        <div className={`space-y-5 transition-opacity ${loading ? "opacity-50" : ""}`}>
          {noData && (
            <div className="card p-4 text-sm text-slate-500 dark:text-gray-400">
              Nenhum chamado de <strong>{scopeLabel(data.departments)}</strong>{data.technician ? <> atribuído a <strong>{data.technician.name}</strong></> : null} em {fmtMonth(months.a)} nem em {fmtMonth(months.b)}.
            </div>
          )}

          {/* Resumo */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {kpi("Chamados abertos", (x) => x.total, fmtNumber, { neutral: true })}
            {kpi("Chamados concluídos", (x) => x.completed, fmtNumber, { neutral: true })}
            {kpi("Tempo médio de resolução", (x) => x.avgTotalMinutes, fmtMinutes, { lowerIsBetter: true })}
            {kpi("Cumprimento de SLA", (x) => x.slaPct, fmtPct, { mode: "abs", hint: `n=${s.b.slaSamples}` })}
            {kpi("Tempo médio de espera", (x) => x.avgWaitMinutes, fmtMinutes, { lowerIsBetter: true, hint: `n=${s.b.timeSamples}` })}
            {kpi("Tempo médio de execução", (x) => x.avgExecMinutes, fmtMinutes, { lowerIsBetter: true, hint: `n=${s.b.timeSamples}` })}
            {kpi("Nota média", (x) => x.avgRating, fmtRating, { mode: "abs", hint: `n=${s.b.ratingCount}` })}
            {kpi("Avaliações recebidas", (x) => x.ratingCount, fmtNumber, { neutral: true })}
          </div>

          <TrendCharts trend={data.trend} months={months} theme={theme} />

          {multiDept && renderTable("departments", { hint: `Contribuição de cada um dos ${data.departments.length} setores; os demais quadros somam todos.` })}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {renderTable("subcategories", { hint: "Subcategorias abertas no mês, ordenadas pelo mês B." })}
            {renderTable("requesters")}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <div className="space-y-5">
              <div className="card p-5">
                <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">Categorias — chamados por mês</h2>
                <CategoryChart rows={data.categories} months={months} theme={theme} />
              </div>
              {renderTable("categories", { hint: "Tempo médio = abertura até a conclusão (só chamados concluídos)." })}
            </div>
            <div className="space-y-5">
              {renderTable("techAttended", { hint: "Chamados concluídos por técnico, em ordem decrescente." })}
              {renderTable("techRatings", { hint: `Médias com menos de ${MIN_RATINGS} avaliações aparecem esmaecidas.` })}
              {renderTable("nucleoRatings", { limit: 10 })}
            </div>
          </div>

          <ProblemAssetsSection departmentIds={deptKey} />

          <div className="card p-4 text-xs text-slate-400 dark:text-gray-500 space-y-1">
            <p className="font-medium text-slate-500 dark:text-gray-400">Como os números são calculados</p>
            <p>Chamados são contados pelo mês de abertura e não incluem cancelados. Com mais de um setor, os números são a soma de todos; com técnico, valem só os chamados atribuídos a ele e as avaliações que ele recebeu. Notas são contadas pelo mês em que a avaliação foi enviada, e vão para o técnico que atendeu na hora da avaliação.</p>
            <p>Espera = abertura até o início do atendimento; execução = início do atendimento até a conclusão; resolução = abertura até a conclusão. Os tempos são em horas corridas (não descontam fins de semana nem pausas) e consideram só chamados concluídos.</p>
          </div>
        </div>
      )}

      {drill && data && (
        <DrillModal
          drill={drill}
          departmentIds={data.departments.map((d) => d.id).join(",")}
          techId={data.technician?.id}
          months={months}
          onClose={() => setDrill(null)}
        />
      )}
    </div>
  );
}
