import { AlertTriangle, BarChart2, Calendar, ChevronLeft, ChevronRight, FileText, Search, Star, X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import DateInput from "../../components/DateInput";
import { Spinner } from "../../components/ui";
import Chip from "../../components/kit/Chip";
import { fmtMonth, fmtMonthLong } from "./dates";
import FeedbackCommentCard from "./FeedbackCommentCard";
import { sortRankRows } from "./rank";
import { DataTable, TableCard } from "./widgets";
import useRemote from "./useRemote";
import { KpiCard, useChartTheme } from "./charts";
import { MIN_YEAR } from "./useFeedbackReport";

// Aba Avaliações (CSAT), só para administradores.

const ratingColor = (v) => (v >= 4 ? "text-emerald-600 dark:text-emerald-400" : v >= 3 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400");
const barColor = (v) => (v >= 4 ? "#22c55e" : v >= 3 ? "#f59e0b" : "#ef4444");

function Stars({ avg }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={11} className={n <= Math.round(avg) ? "fill-amber-400 text-amber-400" : "text-slate-200 dark:text-gray-700"} />
      ))}
    </div>
  );
}

function Rating({ value }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      <span className={`text-sm font-bold tabular-nums ${ratingColor(value)}`}>{value.toFixed(1)}</span>
      <Star size={13} className="fill-amber-400 text-amber-400" />
    </span>
  );
}

function Section({ title, children, className = "" }) {
  return (
    <section aria-label={title} className={`card p-5 ${className}`}>
      <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300">
        <Star size={14} className="text-amber-500" /> {title}
      </h3>
      {children}
    </section>
  );
}

const Empty = ({ children }) => <p className="py-6 text-center text-sm text-slate-400 dark:text-gray-500">{children}</p>;

function Stepper({ label, onPrev, onNext, prevOff, nextOff, wide }) {
  const btn = "rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 disabled:opacity-30 dark:text-gray-400 dark:hover:bg-gray-800";
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-label="Anterior" onClick={onPrev} disabled={prevOff} className={btn}><ChevronLeft size={16} /></button>
      <span className={`${wide ? "w-40" : "w-16"} text-center text-sm font-semibold text-slate-700 dark:text-gray-200`}>{label}</span>
      <button type="button" aria-label="Próximo" onClick={onNext} disabled={nextOff} className={btn}><ChevronRight size={16} /></button>
    </div>
  );
}

function Toolbar({ f }) {
  const thisYear = Number(f.today.slice(0, 4));
  const back = (onClick) => (
    <button type="button" onClick={onClick} className="text-xs text-brand-600 hover:underline dark:text-brand-400">← Voltar ao mês</button>
  );
  return (
    <div className="card flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
      {f.annual ? (
        <>
          <Stepper label={String(f.year)} onPrev={() => f.setYear((y) => y - 1)} onNext={() => f.setYear((y) => Math.min(y + 1, thisYear))} prevOff={f.year <= MIN_YEAR} nextOff={f.year >= thisYear} />
          {back(() => f.setAnnual(false))}
        </>
      ) : f.customRange ? (
        <>
          <div className="flex items-center gap-2">
            <DateInput value={f.from} onChange={f.setFrom} max={f.to} className="w-36" />
            <span className="text-xs text-slate-400 dark:text-gray-500">até</span>
            <DateInput value={f.to} onChange={f.setTo} min={f.from} max={f.today} className="w-36" />
          </div>
          {back(() => f.setCustomRange(false))}
        </>
      ) : (
        <>
          <Stepper wide label={fmtMonthLong(f.month)} onPrev={() => f.stepMonth(-1)} onNext={() => f.stepMonth(1)} prevOff={f.month <= f.minMonth} nextOff={f.month >= f.today.slice(0, 7)} />
          <div className="flex items-center gap-1.5">
            <Chip icon={Calendar} onClick={() => f.setCustomRange(true)}>Período personalizado</Chip>
            <Chip icon={BarChart2} onClick={() => f.setAnnual(true)}>Relatório anual</Chip>
          </div>
        </>
      )}
      {!f.annual && (
        <button type="button" onClick={f.exportPdf} disabled={f.pdfBusy} className="btn-secondary ml-auto inline-flex items-center gap-2 px-3.5 py-2 text-sm disabled:opacity-50">
          {f.pdfBusy ? <Spinner className="h-3.5 w-3.5" /> : <FileText size={14} />} Exportar avaliações (PDF)
        </button>
      )}
    </div>
  );
}

const MONTH_KEYS = (year) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
const cellTone = (v) => (v >= 4 ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300" : v >= 3 ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300" : "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300");

// Nota média de cada técnico, mês a mês, no ano
function TechnicianTrend({ year }) {
  const { data, loading } = useRemote("/analytics/feedback/technician-trend", { params: `?year=${year}` });
  const months = MONTH_KEYS(year);
  return (
    <TableCard title={`Evolução por técnico — ${year}`} icon={Star} note="Nota média no mês; passe o mouse para ver o número de avaliações.">
      {loading && !data ? <div className="flex justify-center py-8"><Spinner /></div> : !data?.length ? <Empty>Sem avaliações por técnico em {year}</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th scope="col" className="py-2 pr-3 text-left font-semibold text-slate-500 dark:text-gray-400">Técnico</th>
                {months.map((m) => <th key={m} scope="col" className="px-1 py-2 text-center font-semibold text-slate-500 dark:text-gray-400">{fmtMonth(m).split("/")[0]}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.map((t) => (
                <tr key={t.technicianId}>
                  <td className="max-w-[180px] truncate py-1 pr-3 font-medium text-slate-700 dark:text-gray-200">{t.technician}</td>
                  {months.map((m) => {
                    const c = t.months[m];
                    return (
                      <td key={m} className="px-1 py-1 text-center">
                        {c ? <span title={`${c.total} avaliaç${c.total === 1 ? "ão" : "ões"}`} className={`block rounded px-1 py-1 font-semibold tabular-nums ${cellTone(c.avgRating)}`}>{c.avgRating.toFixed(1)}</span> : <span className="text-slate-300 dark:text-gray-700">·</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </TableCard>
  );
}

function AnnualView({ f }) {
  const { grid, tick, tooltip } = useChartTheme();
  if (f.annualLoading) return <div className="flex justify-center py-20"><Spinner className="h-7 w-7" /></div>;
  return (
    <Section title={`Média mensal de avaliações — ${f.year}`}>
      {f.annualData.length === 0 ? <Empty>Sem avaliações em {f.year}</Empty> : (
        <>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={f.annualData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
              <XAxis dataKey="month" tickFormatter={fmtMonth} tick={{ fontSize: 11, fill: tick }} tickLine={false} axisLine={false} />
              <YAxis domain={[0, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 11, fill: tick }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltip} cursor={false} labelFormatter={fmtMonthLong} formatter={(v, _, { payload }) => [`${Number(v).toFixed(1)} ★ (${payload.total} aval.)`, "Média"]} />
              <Bar dataKey="avgRating" radius={[4, 4, 0, 0]} maxBarSize={36}>
                {f.annualData.map((r, i) => <Cell key={i} fill={barColor(r.avgRating)} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <RatingTable rows={f.annualData} nameKey="month" nameOf={fmtMonthLong} head={["Mês", "Avaliações"]} />
        </>
      )}
    </Section>
  );
}

function RatingTable({ rows, nameKey, nameOf = (v) => v, head }) {
  const th = "py-2 text-xs font-semibold text-slate-500 dark:text-gray-400";
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-100 dark:border-gray-700">
            <th className={`${th} text-left`}>{head[0]}</th>
            <th className={`${th} w-28 text-right`}>{head[1]}</th>
            <th className={`${th} w-24 text-right`}>Média</th>
            <th className="w-28 py-2 pl-3"><span className="sr-only">Nota</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50 dark:divide-gray-800">
          {rows.map((r) => (
            <tr key={r[nameKey]} className="transition hover:bg-slate-50 dark:hover:bg-gray-800/40">
              <td className="max-w-[220px] truncate py-2.5 font-medium text-slate-700 dark:text-gray-200">{nameOf(r[nameKey])}</td>
              <td className="py-2.5 text-right text-slate-500 dark:text-gray-400">{r.total}</td>
              <td className="py-2.5 text-right"><span className={`font-bold tabular-nums ${ratingColor(r.avgRating)}`}>{r.avgRating.toFixed(1)}</span></td>
              <td className="py-2.5 pl-3"><Stars avg={r.avgRating} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Summary({ summary }) {
  return (
    <div className="motion-stagger grid grid-cols-2 gap-4 md:grid-cols-4">
      <div className="card p-4">
        <div className="text-xs text-slate-500 dark:text-gray-400">Avaliações no período</div>
        <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-gray-100">{summary.total}</div>
      </div>
      <div className="card p-4">
        <div className="text-xs text-slate-500 dark:text-gray-400">Média</div>
        <div className="mt-1 flex items-center gap-1.5">
          <span className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-gray-100">{summary.avgRating.toFixed(1)}</span>
          <Star size={18} className="fill-amber-400 text-amber-400" />
        </div>
      </div>
      <div className="card col-span-2 p-4">
        <div className="mb-2 text-xs text-slate-500 dark:text-gray-400">Distribuição</div>
        <div className="space-y-1">
          {[...summary.dist].reverse().map(({ star, count }) => {
            const pct = summary.total > 0 ? Math.round((count / summary.total) * 100) : 0;
            return (
              <div key={star} className="flex items-center gap-2 text-xs">
                <span className="w-5 shrink-0 text-right text-slate-500 dark:text-gray-400">{star}★</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800">
                  <div className="h-full rounded-full bg-amber-400 transition-all duration-500" style={{ width: `${pct}%` }} />
                </div>
                <span className="w-8 shrink-0 tabular-nums text-slate-500 dark:text-gray-400">{count}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function RankList({ title, rows, keyProp, nameProp }) {
  return (
    <Section title={title}>
      {rows.length === 0 ? <Empty>Sem dados no período</Empty> : (
        <ul className="divide-y divide-slate-100 dark:divide-gray-700/60">
          {rows.map((r) => (
            <li key={r[keyProp]} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-700 dark:text-gray-200">{r[nameProp]}</p>
                <p className="text-xs text-slate-400 dark:text-gray-500">{r.total} aval.</p>
              </div>
              <Rating value={r.avgRating} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// Dos chamados concluídos no período, quantos foram avaliados
function ResponseRate({ params }) {
  const { data, loading } = useRemote("/analytics/feedback/response-rate", { params });
  const cols = [
    { key: "technician", label: "Técnico", cellClass: "font-medium text-slate-700 dark:text-gray-200" },
    { key: "completed", label: "Concluídos", align: "right" },
    { key: "rated", label: "Avaliados", align: "right" },
    { key: "pct", label: "Taxa", align: "right", render: (r) => (r.pct == null ? "—" : `${r.pct}%`) },
  ];
  return (
    <TableCard title="Taxa de resposta" icon={Star} note="Chamados concluídos no período que receberam avaliação do solicitante.">
      {loading && !data ? <div className="flex justify-center py-8"><Spinner /></div> : data && (
        <div className="space-y-4">
          <KpiCard label="Chamados avaliados" value={data.pct == null ? "—" : `${data.pct}%`} hint={`${data.rated} de ${data.completed} concluídos`} />
          <DataTable columns={cols} rows={data.byTechnician} empty="Nenhum chamado concluído no período" rowKey={(r) => r.technicianId ?? "x"} />
        </div>
      )}
    </TableCard>
  );
}

function MonthlyView({ f }) {
  const d = f.data;
  const sorted = (rows, key) => sortRankRows(rows || [], f.rankSort, key);
  return (
    <>
      <Summary summary={d.summary} />

      <div className="flex items-center justify-end gap-2">
        <label htmlFor="rank-sort" className="text-xs text-slate-500 dark:text-gray-400">Ordenar por</label>
        <select id="rank-sort" value={f.rankSort} onChange={(e) => f.setRankSort(e.target.value)} className="field-input w-44 py-1.5 text-xs">
          <option value="rating_desc">Maior nota</option>
          <option value="rating_asc">Menor nota</option>
          <option value="total_desc">Mais avaliações</option>
          <option value="total_asc">Menos avaliações</option>
          <option value="name_asc">Nome (A-Z)</option>
        </select>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <RankList title="Média por técnico" rows={sorted(d.byTech, "technician")} keyProp="technicianId" nameProp="technician" />
        <RankList title="Média por categoria" rows={sorted(d.byCat, "category")} keyProp="categoryId" nameProp="category" />
      </div>

      <Section title="Média por núcleo">
        {(d.byNucleo || []).length === 0 ? <Empty>Sem dados no período</Empty> : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {sorted(d.byNucleo, "nucleo").map((r) => (
              <div key={r.nucleo} className="flex items-center justify-between rounded-xl border border-slate-100 px-4 py-3 dark:border-gray-800">
                <div>
                  <p className="text-sm font-semibold text-slate-700 dark:text-gray-200">{r.nucleo}</p>
                  <p className="text-xs text-slate-400 dark:text-gray-500">{r.total} aval.</p>
                </div>
                <Rating value={r.avgRating} />
              </div>
            ))}
          </div>
        )}
      </Section>

      <ResponseRate params={f.periodParams} />

      <Section title="Média por setor solicitante">
        {d.byDept.length === 0 ? <Empty>Sem dados no período</Empty> : (
          <RatingTable rows={sorted(d.byDept, "department")} nameKey="department" head={["Setor", "Aval."]} />
        )}
      </Section>
    </>
  );
}

function Comments({ f }) {
  return (
    <section ref={f.commentsRef} aria-label="Comentários das avaliações" className="card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300">
          <Star size={14} className="text-amber-500" /> Comentários das avaliações
          <span className="text-xs font-normal text-slate-400 dark:text-gray-500">{f.customRange ? `${f.from} a ${f.to}` : fmtMonth(f.month)}</span>
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={f.searchInput}
              onChange={(e) => f.setSearchInput(e.target.value)}
              placeholder="Buscar no comentário..."
              aria-label="Buscar no comentário"
              className="field-input w-52 py-1.5 pl-8 pr-7 text-xs"
            />
            {f.searchInput && (
              <button type="button" aria-label="Limpar busca" onClick={() => f.setSearchInput("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-gray-300">
                <X size={13} />
              </button>
            )}
          </div>
          <select
            aria-label="Filtrar por nota"
            value={f.ratingFilter ?? ""}
            onChange={(e) => { const v = e.target.value; f.setRatingFilter(v === "" ? null : v === "neg" ? "neg" : Number(v)); }}
            className="field-input w-36 py-1.5 text-xs"
          >
            <option value="">Todas as notas</option>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}★</option>)}
            <option value="neg">≤2★ negativas</option>
          </select>
          <select aria-label="Ordenar comentários" value={f.sort} onChange={(e) => f.setSort(e.target.value)} className="field-input w-40 py-1.5 text-xs">
            <option value="recent">Mais recentes</option>
            <option value="oldest">Mais antigas</option>
            <option value="rating_desc">Maior nota</option>
            <option value="rating_asc">Menor nota</option>
          </select>
        </div>
      </div>

      {f.commentsLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : f.comments.length === 0 ? (
        <Empty>Nenhuma avaliação com comentário encontrada</Empty>
      ) : (
        <div className="space-y-3">
          {f.comments.map((c) => <FeedbackCommentCard key={c.id} c={c} onResponded={f.responded} onVoided={f.voided} />)}
        </div>
      )}
      {!f.commentsLoading && f.comments.length > 0 && f.comments.length < f.commentsTotal && (
        <div className="mt-4 flex justify-center">
          <button type="button" onClick={f.loadMore} disabled={f.moreLoading} className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-400">
            {f.moreLoading && <Spinner className="h-3 w-3" />}
            Carregar mais ({f.comments.length}/{f.commentsTotal})
          </button>
        </div>
      )}
    </section>
  );
}

export default function FeedbackPanel({ f }) {
  return (
    <div className="space-y-5">
      <Toolbar f={f} />

      {!f.annual && !f.loading && f.negCount > 0 && (
        <button type="button" onClick={f.showNegative} className="flex w-full items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-left transition hover:bg-red-100 dark:border-red-900/50 dark:bg-red-900/20 dark:hover:bg-red-900/30">
          <AlertTriangle size={18} className="shrink-0 text-red-600 dark:text-red-400" />
          <span className="text-sm text-red-700 dark:text-red-300">
            <strong>{f.negCount}</strong> avaliaç{f.negCount > 1 ? "ões" : "ão"} negativa{f.negCount > 1 ? "s" : ""} (≤ 2★) no período — clique para ver os comentários
          </span>
        </button>
      )}

      {f.loading && !f.annual && <div className="flex justify-center py-20"><Spinner className="h-7 w-7" /></div>}

      {f.error && !f.loading && !f.annual && (
        <div className="py-16 text-center">
          <p className="text-sm text-slate-500 dark:text-gray-400">{f.error}</p>
          <button type="button" onClick={f.loadMain} className="mt-2 text-sm text-brand-600 hover:underline dark:text-brand-400">Tentar novamente</button>
        </div>
      )}

      {f.annual && <AnnualView f={f} />}
      {f.annual && <TechnicianTrend year={f.year} />}
      {!f.annual && !f.loading && f.data && <MonthlyView f={f} />}
      {!f.annual && <Comments f={f} />}
    </div>
  );
}
