import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Bell, CalendarClock, CalendarPlus, Copy, ListTree, Plus, RotateCcw, Save, Target, Timer, Trash2, X } from "lucide-react";
import { api } from "../../lib/api";
import { serverNow } from "../../lib/serverTime";
import { useToast } from "../../context/ToastContext";
import { Alert, Spinner } from "../../components/ui";
import DateInput from "../../components/DateInput";
import Segmented from "../../components/kit/Segmented";
import Tabs from "../../components/kit/Tabs";
import PriorityIcon from "../tickets/components/PriorityIcon";
import { PRIORITY_OPTIONS } from "../tickets/constants";
import { mergeHolidays, sortHolidays, suggestedHolidays } from "./holidays";
import { SLA_PRIORITIES, addBusinessMs, compileCalendar, isOpenAt, nextOpenAt } from "./slaCore";
import SlaCoverageTab from "./SlaCoverageTab";
import { fullDate } from "./slaText";
import { loadSla } from "./useSla";

// Configurações › SLA (ADMIN): ligar, metas por prioridade, expediente e feriados, prazos por categoria e avisos.
// Nada vale antes de ligar; mudar a política afeta os chamados novos (para os abertos existe "Aplicar").

const TABS = [
  { key: "metas", label: "Metas", icon: Target },
  { key: "expediente", label: "Expediente e feriados", icon: CalendarClock },
  { key: "categorias", label: "Por categoria", icon: ListTree },
  { key: "avisos", label: "Avisos", icon: Bell },
];
const DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${checked ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"}`}
    >
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`} />
    </button>
  );
}

function SwitchRow({ title, description, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-slate-700 dark:text-gray-200">{title}</p>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">{description}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

// Duração em minutos úteis, digitada em minutos ou horas; vazio = sem meta
function DurationInput({ value, onChange, label }) {
  const [unit, setUnit] = useState(() => (value != null && value % 60 === 0 ? "h" : "min"));
  const factor = unit === "h" ? 60 : 1;
  const shown = value == null ? "" : value / factor;
  function changeUnit(next) {
    setUnit(next);
    // Horas só inteiras: 90 min em "h" vira 2 h (o texto mostra o que vai valer)
    if (next === "h" && value != null && value % 60 !== 0) onChange(Math.ceil(value / 60) * 60);
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        type="number" min="1" inputMode="numeric" aria-label={label} value={shown} placeholder="sem meta"
        onChange={(e) => { const n = Math.floor(Number(e.target.value)); onChange(e.target.value === "" || !(n > 0) ? null : n * factor); }}
        className="field-input w-24 px-2 py-1.5 text-right text-sm tabular-nums"
      />
      <select aria-label={`Unidade de ${label}`} value={unit} onChange={(e) => changeUnit(e.target.value)} className="field-input w-auto px-2 py-1.5 text-sm">
        <option value="min">min</option>
        <option value="h">horas</option>
      </select>
    </span>
  );
}

function GoalsTab({ draft, set, cal, now }) {
  const open = isOpenAt(cal, now);
  return (
    <div className="space-y-5">
      <section className="card p-5" aria-label="Metas por prioridade">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200">Metas por prioridade, em tempo útil</h2>
        <p className="mb-4 mt-1 max-w-3xl text-xs text-slate-500 dark:text-gray-400">
          <strong className="font-medium">1º atendimento</strong>: da abertura (ou da aprovação) até alguém assumir. <strong className="font-medium">Solução</strong>: até
          concluir. Pausado e em manutenção não contam. Categorias podem ter prazo próprio na aba “Por categoria”.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500 dark:border-gray-700 dark:text-gray-400">
                <th scope="col" className="py-2 pr-3">Prioridade</th>
                <th scope="col" className="py-2 pr-3">1º atendimento</th>
                <th scope="col" className="py-2 pr-3">Solução</th>
                <th scope="col" className="py-2">{open ? "Se abrisse agora, venceria" : `Aberto agora contaria de ${fullDate(nextOpenAt(cal, now))}`}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
              {SLA_PRIORITIES.map((p) => {
                const label = PRIORITY_OPTIONS.find((o) => o.value === p).label;
                const t = draft.targets[p];
                const setT = (k, v) => set({ targets: { ...draft.targets, [p]: { ...t, [k]: v } } });
                const due = (min) => (min == null ? "sem meta" : fullDate(addBusinessMs(cal, now, min * 60000)));
                const wrong = t.response != null && t.resolve != null && t.response > t.resolve;
                return (
                  <tr key={p}>
                    <td className="py-2.5 pr-3"><span className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-gray-100"><PriorityIcon priority={p} /> {label}</span></td>
                    <td className="py-2.5 pr-3"><DurationInput label={`1º atendimento de ${label}`} value={t.response} onChange={(v) => setT("response", v)} /></td>
                    <td className="py-2.5 pr-3"><DurationInput label={`Solução de ${label}`} value={t.resolve} onChange={(v) => setT("resolve", v)} /></td>
                    <td className="py-2.5 text-xs text-slate-500 dark:text-gray-400">
                      {wrong
                        ? <span role="alert" className="text-red-600 dark:text-red-400">O 1º atendimento não pode ser maior que a solução</span>
                        : <>assumir {due(t.response)} · resolver <strong className="font-medium text-slate-700 dark:text-gray-200">{due(t.resolve)}</strong></>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card grid gap-5 p-5 sm:grid-cols-2" aria-label="Alerta e meta">
        <div>
          <label className="field-label" htmlFor="sla-warn">Alerta de “vencendo”</label>
          <span className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-gray-300">
            <input id="sla-warn" type="number" min="10" max="99" className="field-input w-20 px-2 py-1.5 text-right" value={draft.warnPct} onChange={(e) => set({ warnPct: Number(e.target.value) })} /> % do prazo usado
          </span>
          <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">A partir daí o chamado aparece como “Vencendo” e quem atende é avisado.</p>
        </div>
        <div>
          <label className="field-label" htmlFor="sla-goal">Meta de cumprimento</label>
          <span className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-gray-300">
            <input id="sla-goal" type="number" min="1" max="100" className="field-input w-20 px-2 py-1.5 text-right" value={draft.goalPct} onChange={(e) => set({ goalPct: Number(e.target.value) })} /> % dos chamados no prazo
          </span>
          <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">É a linha de referência dos relatórios.</p>
        </div>
      </section>
    </div>
  );
}

function CalendarTab({ draft, set }) {
  const c = draft.calendar;
  const setCal = (patch) => set({ calendar: { ...c, ...patch } });
  const setDay = (d, windows) => setCal({ week: { ...c.week, [d]: windows } });
  const [holiday, setHoliday] = useState({ date: "", name: "", yearly: true });

  const addWindow = (d) => {
    const last = c.week[d][c.week[d].length - 1];
    setDay(d, [...c.week[d], last ? [last[1], "23:59"] : ["08:00", "17:00"]]);
  };
  function addHoliday(e) {
    e.preventDefault();
    if (!holiday.date || !holiday.name.trim()) return;
    setCal({ holidays: mergeHolidays(c.holidays, [{ ...holiday, name: holiday.name.trim() }]) });
    setHoliday({ date: "", name: "", yearly: true });
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <section className="card space-y-4 p-5" aria-label="Expediente">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200">Expediente</h2>
          <Segmented options={[{ key: "BUSINESS", label: "Horário de expediente" }, { key: "24X7", label: "24 horas, todo dia" }]} value={c.mode} onChange={(mode) => setCal({ mode })} />
        </div>
        {c.mode === "24X7" ? (
          <p className="text-sm text-slate-500 dark:text-gray-400">O prazo corre o tempo todo, inclusive à noite, nos fins de semana e nos feriados.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-gray-800">
            {WEEK_ORDER.map((d) => (
              <li key={d} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
                <label className="flex w-28 shrink-0 items-center gap-2 text-sm text-slate-700 dark:text-gray-200">
                  <input type="checkbox" checked={c.week[d].length > 0} onChange={(e) => setDay(d, e.target.checked ? [["08:00", "17:00"]] : [])} /> {DAYS[d]}
                </label>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  {c.week[d].length === 0 && <span className="text-xs text-slate-400 dark:text-gray-500">Sem expediente</span>}
                  {c.week[d].map((w, i) => {
                    const setW = (k, v) => setDay(d, c.week[d].map((x, j) => (j === i ? (k === 0 ? [v, x[1]] : [x[0], v]) : x)));
                    return (
                      <span key={i} className="inline-flex items-center gap-1.5">
                        <input type="time" aria-label={`${DAYS[d]}: início do turno ${i + 1}`} className={`field-input w-32 px-2 py-1 text-sm ${w[0] >= w[1] ? "!border-red-400" : ""}`} value={w[0]} onChange={(e) => setW(0, e.target.value)} />
                        <span className="text-xs text-slate-400">às</span>
                        <input type="time" aria-label={`${DAYS[d]}: fim do turno ${i + 1}`} className={`field-input w-32 px-2 py-1 text-sm ${w[0] >= w[1] ? "!border-red-400" : ""}`} value={w[1]} onChange={(e) => setW(1, e.target.value)} />
                        {c.week[d].length > 1 && (
                          <button type="button" aria-label={`Remover turno ${i + 1} de ${DAYS[d]}`} title="Remover turno" onClick={() => setDay(d, c.week[d].filter((_, j) => j !== i))} className="rounded-lg p-1 text-slate-400 hover:text-red-500"><X size={14} /></button>
                        )}
                      </span>
                    );
                  })}
                  {c.week[d].length > 0 && c.week[d].length < 4 && (
                    <button type="button" onClick={() => addWindow(d)} title="Adicionar turno (ex.: depois do almoço)" aria-label={`Adicionar turno em ${DAYS[d]}`} className="rounded-lg p-1 text-slate-400 hover:text-brand-600"><Plus size={14} /></button>
                  )}
                  {d === 1 && c.week[1].length > 0 && (
                    <button type="button" onClick={() => setCal({ week: { ...c.week, 2: c.week[1], 3: c.week[1], 4: c.week[1], 5: c.week[1] } })} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"><Copy size={12} /> Copiar para ter–sex</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-4 p-5" aria-label="Feriados">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200">Feriados e dias sem expediente</h2>
          <button
            type="button" className="btn-secondary px-3 py-1.5 text-xs"
            onClick={() => setCal({ holidays: mergeHolidays(c.holidays, suggestedHolidays(new Date(serverNow()).getFullYear())) })}
          >
            <CalendarPlus size={14} /> Sugerir nacionais, do AM e de Manaus
          </button>
        </div>
        <form onSubmit={addHoliday} className="flex flex-wrap items-center gap-2">
          <DateInput key={c.holidays.length} value={holiday.date} onChange={(v) => setHoliday({ ...holiday, date: v || "" })} className="w-36" />
          <input className="field-input min-w-[10rem] flex-1 py-1.5 text-sm" maxLength={60} placeholder="Nome (ex.: ponto facultativo)" aria-label="Nome do feriado" value={holiday.name} onChange={(e) => setHoliday({ ...holiday, name: e.target.value })} />
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-gray-300"><input type="checkbox" checked={holiday.yearly} onChange={(e) => setHoliday({ ...holiday, yearly: e.target.checked })} /> Todo ano</label>
          <button type="submit" disabled={!holiday.date || !holiday.name.trim()} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"><Plus size={14} /> Adicionar</button>
        </form>
        {c.holidays.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-400 dark:text-gray-500">Nenhum feriado: o prazo corre em todos os dias de expediente.</p>
        ) : (
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-gray-800">
            {sortHolidays(c.holidays).map((h) => (
              <li key={`${h.date}-${h.name}`} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="w-24 shrink-0 tabular-nums text-slate-500 dark:text-gray-400">{h.date.slice(8)}/{h.date.slice(5, 7)}{h.yearly ? "" : `/${h.date.slice(0, 4)}`}</span>
                <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-gray-200">{h.name}</span>
                {h.yearly && <span className="text-xs text-slate-400 dark:text-gray-500">todo ano</span>}
                <button type="button" aria-label={`Remover ${h.name}`} title="Remover" onClick={() => setCal({ holidays: c.holidays.filter((x) => x !== h) })} className="rounded-lg p-1 text-slate-400 hover:text-red-500"><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function NoticesTab({ draft, set }) {
  const setN = (k) => (v) => set({ notify: { ...draft.notify, [k]: v } });
  return (
    <section className="card max-w-3xl space-y-5 p-5" aria-label="Avisos">
      <SwitchRow title="Avisar quando estiver vencendo" description="Para o técnico responsável; sem técnico, para a equipe do núcleo." checked={draft.notify.warn} onChange={setN("warn")} />
      <SwitchRow title="Avisar quando estourar" description="No 1º atendimento e na solução. Cada prazo avisa uma vez só." checked={draft.notify.breach} onChange={setN("breach")} />
      <SwitchRow title="Escalonar o estouro para a gestão" description="Administradores e o chefe da GTI também recebem o aviso de estouro." checked={draft.notify.escalate} onChange={setN("escalate")} />
      <hr className="border-slate-100 dark:border-gray-800" />
      <SwitchRow title="Mostrar a previsão para quem pediu" description="“Previsão: até…” no acompanhamento e em Meus chamados. Fica oculta se o chamado estiver pausado ou se o prazo já passou." checked={draft.showToRequester} onChange={(v) => set({ showToRequester: v })} />
      <p className="text-xs text-slate-500 dark:text-gray-400">Cada pessoa pode desligar os avisos de prazo em Perfil › Receber notificações.</p>
    </section>
  );
}

// Ligado/desligado e os chamados que já estavam abertos
function StatusCard({ saved, draft, set, open, dirty, onApply, applying }) {
  const [scope, setScope] = useState(null);
  return (
    <section className="card space-y-4 p-5" aria-label="Situação do SLA">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-gray-100">SLA dos chamados {saved.enabled ? "ligado" : "desligado"}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">
            {saved.enabled
              ? `Em vigor desde ${new Date(saved.startsAt).toLocaleString("pt-BR", { timeZone: "America/Manaus", dateStyle: "short", timeStyle: "short" })}. ${open.tracked} chamado(s) em aberto com SLA.`
              : "Enquanto estiver desligado nenhum chamado recebe prazo e nenhuma tela mostra SLA. Revise as metas e o expediente antes de ligar."}
          </p>
          {draft.enabled !== saved.enabled && (
            <p role="status" className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
              {draft.enabled ? "Salve para ligar: os chamados abertos a partir daí passam a ter prazo." : "Salve para desligar: os prazos somem das telas e os avisos param. O histórico fica guardado."}
            </p>
          )}
        </div>
        <Switch checked={draft.enabled} onChange={(v) => set({ enabled: v })} label="Ligar o SLA dos chamados" />
      </div>

      {saved.enabled && (open.untracked > 0 || open.tracked > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-gray-800 dark:text-gray-400">
          {scope ? (
            <>
              <span className="text-slate-700 dark:text-gray-200">
                {scope === "untracked"
                  ? `Começar a contar agora o SLA de até ${open.untracked} chamado(s) em aberto sem prazo? (os isentos ficam de fora)`
                  : "Refazer os prazos de todos os chamados em aberto com as metas e o expediente salvos? Quem já assumiu ou estourou pode mudar de situação."}
              </span>
              <button type="button" disabled={applying} className="btn-primary px-3 py-1.5 text-xs" onClick={async () => { await onApply(scope); setScope(null); }}>{applying && <Spinner className="h-3 w-3 !text-white" />} Confirmar</button>
              <button type="button" disabled={applying} className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setScope(null)}>Cancelar</button>
            </>
          ) : (
            <>
              {open.untracked > 0 && <button type="button" disabled={dirty} title={dirty ? "Salve as alterações antes" : undefined} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40" onClick={() => setScope("untracked")}>Aplicar aos {open.untracked} em aberto sem SLA</button>}
              <button type="button" disabled={dirty} title={dirty ? "Salve as alterações antes" : undefined} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40" onClick={() => setScope("all")}>Recalcular todos os abertos</button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default function SlaSettingsPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "metas";
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [open, setOpen] = useState({ tracked: 0, untracked: 0 });
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/sla/policy")
      .then(({ data }) => { setSaved(data.policy); setDraft(data.policy); setOpen(data.open); })
      .catch(() => setErr("Não foi possível carregar a política de SLA."));
  }, []);

  const cal = useMemo(() => (draft ? compileCalendar(draft.calendar) : null), [draft?.calendar]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(saved);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function save() {
    setBusy(true);
    setErr("");
    try {
      const { data } = await api.put("/sla/policy", draft);
      setSaved(data.policy); setDraft(data.policy); setOpen(data.open);
      loadSla({ force: true });
      toast({ message: "Política de SLA salva", type: "success" });
    } catch (e) {
      setErr(e.response?.data?.error || "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function apply(scope) {
    setApplying(true);
    try {
      const { data } = await api.post("/sla/apply-open", { scope });
      setOpen(data.open);
      toast({ message: `${data.updated} chamado(s) atualizado(s)`, type: "success" });
    } catch (e) {
      toast({ message: e.response?.data?.error || "Não foi possível aplicar.", type: "error" });
    } finally {
      setApplying(false);
    }
  }

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <main className="space-y-5 p-4 pb-24 md:p-6 md:pb-24">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400"><Timer size={18} /></div>
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">SLA dos chamados</h1>
          <p className="text-sm text-slate-500 dark:text-gray-400">Prazos de atendimento da GTI. Módulos de setor têm o próprio SLA no catálogo deles.</p>
        </div>
      </div>

      {err && <Alert message={err} />}
      {!draft && !err && <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>}

      {draft && (
        <>
          <StatusCard saved={saved} draft={draft} set={set} open={open} dirty={dirty} onApply={apply} applying={applying} />
          <Tabs items={TABS} value={tab} onChange={(k) => setParams(k === "metas" ? {} : { tab: k }, { replace: true })} />
          {tab === "metas" && <GoalsTab draft={draft} set={set} cal={cal} now={serverNow()} />}
          {tab === "expediente" && <CalendarTab draft={draft} set={set} />}
          {tab === "categorias" && <SlaCoverageTab />}
          {tab === "avisos" && <NoticesTab draft={draft} set={set} />}

          {dirty && (
            <div className="sticky bottom-12 z-20 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-card-md backdrop-blur dark:border-gray-700 dark:bg-gray-900/95">
              <span className="mr-auto text-sm text-slate-600 dark:text-gray-300">Há alterações não salvas</span>
              <button type="button" disabled={busy} onClick={() => { setDraft(saved); setErr(""); }} className="btn-secondary px-4 py-2 text-sm"><RotateCcw size={14} /> Descartar</button>
              <button type="button" disabled={busy} onClick={save} className="btn-primary px-4 py-2 text-sm">{busy ? <Spinner className="h-4 w-4 !text-white" /> : <Save size={14} />} Salvar</button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
