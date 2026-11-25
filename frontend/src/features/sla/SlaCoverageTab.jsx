import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { Alert, Spinner } from "../../components/ui";
import { fold } from "../../components/kit/columnView";
import { categoryIcon, categoryTone } from "../../lib/categoryTheme";
import { PRIORITY_OPTIONS } from "../tickets/constants";
import { fmtBusinessMin } from "./slaCore";

// Meta efetiva de cada categoria/subcategoria e onde ela foi definida. Campo vazio herda: subcategoria → categoria →
// prioridade. Cada campo salva ao sair dele.

const FROM = { subcategory: "própria", category: "da categoria", priority: "da prioridade" };
const prio = (v) => PRIORITY_OPTIONS.find((p) => p.value === v)?.label ?? "Média";

function NumberCell({ value, inherited, unit, label, disabled, max, onSave }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  useEffect(() => { setText(value == null ? "" : String(value)); }, [value]);
  function commit() {
    const n = text.trim() === "" ? null : Number(text);
    if (n === (value ?? null)) return;
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > max)) { setText(value == null ? "" : String(value)); return; }
    onSave(n);
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        type="number" min="1" max={max} inputMode="numeric" aria-label={label} disabled={disabled} value={text} placeholder={inherited ?? "—"}
        onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        className="field-input w-20 px-2 py-1 text-right text-sm tabular-nums disabled:opacity-40"
      />
      <span className="text-xs text-slate-400 dark:text-gray-500">{unit}</span>
    </span>
  );
}

function Row({ item, icon, indent, perSub, busy, onPatch }) {
  const e = item.effective;
  // Categoria com subcategorias: o que ela não define depende da prioridade de cada uma (não há um número só)
  const open = (from) => perSub && from === "priority";
  // Isenção herdada da categoria: definir um prazo próprio aqui volta a cobrar esta subcategoria
  const inheritedExempt = e.exempt && e.exemptFrom === "category" && !item.slaExempt;
  return (
    <tr className={`transition hover:bg-slate-50 dark:hover:bg-gray-800/40 ${busy ? "opacity-60" : ""}`}>
      <td className={`py-2 pr-3 ${indent ? "pl-9" : ""}`}>
        {icon}
        <span className={`text-sm ${indent ? "text-slate-700 dark:text-gray-200" : "font-semibold text-slate-900 dark:text-gray-100"}`}>{item.name}</span>
        {indent && <span className="ml-2 text-xs text-slate-400 dark:text-gray-500">{[item.nucleoResponsavel, prio(item.defaultPriority)].filter(Boolean).join(" · ")}</span>}
      </td>
      <td className="py-2 pr-3 text-right text-xs tabular-nums text-slate-500 dark:text-gray-400">{item.tickets || "—"}</td>
      <td className="py-2 pr-3">
        <NumberCell value={item.slaResponseMinutes} inherited={open(e.responseFrom) ? null : e.response} unit="min" max={525600} disabled={item.slaExempt} label={`1º atendimento de ${item.name}, em minutos úteis`} onSave={(v) => onPatch({ slaResponseMinutes: v })} />
      </td>
      <td className="py-2 pr-3">
        <NumberCell value={item.slaHours} inherited={e.resolve != null && !open(e.resolveFrom) ? Math.round((e.resolve / 60) * 10) / 10 : null} unit="h" max={8760} disabled={item.slaExempt} label={`Solução de ${item.name}, em horas úteis`} onSave={(v) => onPatch({ slaHours: v })} />
      </td>
      <td className="py-2 pr-3 text-xs text-slate-500 dark:text-gray-400">
        {e.exempt
          ? (inheritedExempt ? "Sem SLA (da categoria)" : "Sem SLA")
          : open(e.responseFrom) && open(e.resolveFrom) ? "Pela prioridade de cada subcategoria"
          : <>{open(e.responseFrom) ? "—" : fmtBusinessMin(e.response)} / {open(e.resolveFrom) ? "—" : fmtBusinessMin(e.resolve)} <span className="text-slate-400 dark:text-gray-500">· {open(e.resolveFrom) ? "pela prioridade de cada subcategoria" : FROM[e.resolveFrom] ?? "sem meta"}</span></>}
      </td>
      <td className="py-2 text-center">
        <input type="checkbox" aria-label={`${item.name} sem SLA`} checked={!!item.slaExempt} onChange={(ev) => onPatch({ slaExempt: ev.target.checked })} />
      </td>
    </tr>
  );
}

export default function SlaCoverageTab() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  // ?q= vem do resumo na tela de Categorias e já filtra pela categoria/subcategoria
  const [params] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try { setData((await api.get("/sla/coverage")).data); setErr(""); } catch { setErr("Não foi possível carregar as categorias."); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function patch(key, url, body) {
    setBusy(key);
    try {
      await api.patch(url, body);
      await load();
      toast({ message: "Prazo atualizado", type: "success" });
    } catch (e) {
      toast({ message: e.response?.data?.error || "Não foi possível salvar", type: "error" });
      await load();
    } finally {
      setBusy("");
    }
  }

  if (err) return <Alert message={err} />;
  if (!data) return <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>;

  const q = fold(query.trim());
  const groups = data
    .map((c) => ({ ...c, subcategories: q && !fold(c.name).includes(q) ? c.subcategories.filter((s) => fold(s.name).includes(q)) : c.subcategories }))
    .filter((c) => !q || fold(c.name).includes(q) || c.subcategories.length > 0);

  return (
    <div className="card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-xs text-slate-500 dark:text-gray-400">
          Deixe em branco para herdar (o número claro é a meta herdada). Os prazos valem em tempo útil e só para chamados novos;
          para os já abertos, use “Aplicar” no topo da página.
        </p>
        <div className="relative w-full sm:w-64">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="field-input py-1.5 pl-8 text-sm" placeholder="Buscar categoria" aria-label="Buscar categoria" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px]">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500 dark:border-gray-700 dark:text-gray-400">
              <th scope="col" className="py-2 pr-3">Categoria / subcategoria</th>
              <th scope="col" className="py-2 pr-3 text-right" title="Chamados abertos nos últimos 90 dias">90 dias</th>
              <th scope="col" className="py-2 pr-3">1º atendimento</th>
              <th scope="col" className="py-2 pr-3">Solução</th>
              <th scope="col" className="py-2 pr-3">Vale hoje (1º / solução)</th>
              <th scope="col" className="py-2 text-center">Sem SLA</th>
            </tr>
          </thead>
          {groups.map((c) => {
            const Icon = categoryIcon(c);
            return (
              <tbody key={c.id} className="divide-y divide-slate-100 border-b border-slate-200 dark:divide-gray-800 dark:border-gray-700">
                <Row
                  item={c} perSub={!c.allowsFreeText && c.subcategories.length > 0} icon={<span className={`mr-2 inline-flex h-6 w-6 items-center justify-center rounded-md align-middle ${categoryTone(c)}`}><Icon size={14} /></span>}
                  busy={busy === `c${c.id}`} onPatch={(b) => patch(`c${c.id}`, `/categories/${c.id}`, b)}
                />
                {c.subcategories.map((s) => (
                  <Row key={s.id} indent item={s} busy={busy === `s${s.id}`} onPatch={(b) => patch(`s${s.id}`, `/categories/${c.id}/subcategories/${s.id}`, b)} />
                ))}
              </tbody>
            );
          })}
        </table>
        {groups.length === 0 && <p className="py-8 text-center text-sm text-slate-400">Nenhuma categoria encontrada.</p>}
      </div>
    </div>
  );
}
