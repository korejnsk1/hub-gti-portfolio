import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronDown, Info, Pause, Play, Square, Timer } from "lucide-react";
import { Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import SectionCard from "../../components/kit/SectionCard";
import backdropClose from "../../lib/backdropClose";
import { serverNow, useServerTick } from "../../lib/serverTime";
import { END_REASON_LABEL, LONG_SESSION_MS, PAUSE_REASONS, PAUSE_REASON_LABEL, formatClock, formatDuration, sessionMs, summarizeWork } from "./workTime";

// Bloco "Tempo de trabalho" da OS de manutenção: uma pessoa por vez assume, o tempo de cada técnico soma as
// sessões dele (pausar e voltar outro dia continua de onde parou) e o ADMIN pode parar o trabalho de alguém.
// As regras valem no servidor; aqui a tela só reflete e explica.

const TERMINAL = ["CONCLUIDA", "CANCELADA"];
const fmtWhen = (v) => new Date(v).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const fmtTime = (v) => new Date(v).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const firstName = (name) => String(name ?? "").split(" ")[0];

// Motivo obrigatório ao pausar (e quando o ADMIN para alguém): fica no registro de sessões e aparece para quem
// abrir a OS depois, explicando por que ela está parada.
function PauseDialog({ worker, self, onConfirm, onClose }) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const options = PAUSE_REASONS.filter((r) => !r.adminOnly || !self);
  const needsNote = reason === "OUTRO";
  const ready = !!reason && (!needsNote || !!note.trim());

  async function confirm() {
    if (!ready) return;
    setSaving(true);
    setError("");
    try {
      const err = await onConfirm({ pauseReason: reason, note: note.trim() });
      if (err) setError(err); else onClose();
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" {...backdropClose(onClose)}>
      <div role="dialog" aria-modal="true" aria-labelledby="pause-work-title" className="card max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto p-6">
        <div>
          <h3 id="pause-work-title" className="font-semibold text-slate-900 dark:text-gray-100">{self ? "Pausar o trabalho" : `Parar o trabalho de ${worker.name}`}</h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-gray-400">
            {self
              ? "O tempo já feito fica guardado. Quando você voltar, a contagem continua de onde parou."
              : "A contagem dessa pessoa para agora e a OS fica livre para outro técnico assumir. O tempo já feito continua registrado."}
          </p>
        </div>

        <fieldset>
          <legend className="field-label">Motivo da pausa</legend>
          <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
            {options.map((r) => (
              <label
                key={r.code}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                  reason === r.code
                    ? "border-brand-500 bg-brand-50 font-medium text-brand-800 dark:border-brand-400 dark:bg-brand-900/30 dark:text-brand-200"
                    : "border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                }`}
              >
                <input type="radio" name="pause-reason" value={r.code} checked={reason === r.code} onChange={() => setReason(r.code)} className="accent-brand-600" />
                {r.label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="block">
          <span className="field-label">{needsNote ? "Descreva o motivo" : "Detalhes (opcional)"}</span>
          <textarea
            value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} required={needsNote}
            className="field-input mt-1 w-full text-sm"
            placeholder={reason === "AGUARDANDO_PECA" ? "Ex.: fonte 500W, pedida ao almoxarifado" : "O que foi feito até aqui ou o que falta"}
          />
        </label>

        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-sm">Voltar</button>
          <button
            type="button" onClick={confirm} disabled={saving || !ready}
            title={!reason ? "Escolha o motivo da pausa" : !ready ? "Descreva o motivo" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-60 ${self ? "bg-brand-600 hover:bg-brand-700" : "bg-red-600 hover:bg-red-700"}`}
          >
            {saving ? <Spinner className="h-4 w-4" /> : self ? <Pause size={13} /> : <Square size={13} />} {self ? "Pausar trabalho" : "Parar trabalho"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Barras horizontais de uma cor só (uma medida, sem legenda): nome e tempo escritos em cada linha, a barra só
// dá a proporção. Quem está trabalhando agora ganha o selo "agora", não uma cor diferente.
function TechBars({ byTech }) {
  const max = Math.max(...byTech.map((t) => t.ms), 1);
  return (
    <ul className="space-y-2.5" aria-label="Tempo de trabalho por técnico">
      {byTech.map((t) => (
        <li key={t.user.id} title={`${t.user.name}: ${formatDuration(t.ms)} em ${t.count} ${t.count === 1 ? "sessão" : "sessões"}`}>
          <div className="mb-1 flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-1.5 text-slate-700 dark:text-gray-200">
              <Avatar name={t.user.name} userId={t.user.id} size="sm" />
              <span className="truncate font-medium">{t.user.name}</span>
              {t.active && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-px text-[10.5px] font-semibold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" /> agora
                </span>
              )}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-800 dark:text-gray-100">{formatDuration(t.ms)}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800">
            <div className="h-full rounded-full bg-brand-500 transition-[width] duration-500 dark:bg-brand-400" style={{ width: `${Math.max(2, (t.ms / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function SessionsList({ sessions, now }) {
  const [open, setOpen] = useState(false);
  if (!sessions.length) return null;
  const ordered = [...sessions].reverse();
  return (
    <div className="border-t border-slate-100 pt-3 dark:border-gray-700/60">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-gray-400 dark:hover:text-gray-200">
        Registro de sessões ({sessions.length})
        <ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ol className="mt-2 space-y-2">
          {ordered.map((s) => (
            <li key={s.id} className="text-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="font-medium text-slate-700 dark:text-gray-200">{s.user.name}</span>
                <span className="tabular-nums text-slate-600 dark:text-gray-300">{formatDuration(sessionMs(s, now))}</span>
              </div>
              <div className="text-slate-500 dark:text-gray-400">
                {fmtWhen(s.startedAt)} → {s.endedAt ? (new Date(s.endedAt).toDateString() === new Date(s.startedAt).toDateString() ? fmtTime(s.endedAt) : fmtWhen(s.endedAt)) : "agora"}
                {s.endedAt && s.endReason && (
                  <> · {END_REASON_LABEL[s.endReason] ?? s.endReason}{s.endReason === "ADMIN" && s.endedBy ? ` (${firstName(s.endedBy.name)})` : ""}{s.pauseReason ? `: ${PAUSE_REASON_LABEL[s.pauseReason] ?? s.pauseReason}` : ""}</>
                )}
              </div>
              {s.endNote && <div className="text-slate-500 dark:text-gray-400">“{s.endNote}”</div>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export default function WorkTimeCard({ os, user, myWork, issue, onStart, onStop }) {
  const running = os.work.sessions.some((s) => !s.endedAt);
  useServerTick(running ? 1000 : 15000);
  const now = serverNow();
  const [busy, setBusy] = useState(false);
  const [askStop, setAskStop] = useState(false);
  const { active, byTech, totalMs } = summarizeWork(os.work.sessions, now);
  const activeTotalMs = active ? byTech.find((t) => t.user.id === active.user.id)?.ms ?? 0 : 0;
  // Por que a OS está parada: a última sessão encerrada, enquanto ninguém retomar
  const lastPause = !active ? [...os.work.sessions].reverse().find((s) => s.endedAt) : null;

  const finished = TERMINAL.includes(os.status);
  const mineHere = active?.user.id === user?.id;
  const elsewhere = myWork && myWork.osId !== os.id ? myWork : null;
  const isAdmin = user?.role === "ADMIN";
  const canWork = ["TECHNICIAN", "ADMIN"].includes(user?.role);
  const activeMs = active ? sessionMs(active, now) : 0;

  async function run(fn) {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  }

  return (
    <SectionCard icon={Timer} title="Tempo de trabalho" action={totalMs > 0 ? <span className="text-xs text-slate-500 dark:text-gray-400">Total <span className="font-semibold tabular-nums text-slate-700 dark:text-gray-200">{formatDuration(totalMs)}</span></span> : null}>
      {/* Quem está trabalhando agora */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-gray-800/60">
        {active ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative inline-flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
              <span className="absolute inset-0 rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />
              <span className="relative h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <div className="min-w-0 text-sm">
              <p className="truncate font-medium text-slate-800 dark:text-gray-100">{mineHere ? "Você está trabalhando nesta OS" : `${active.user.name} está trabalhando`}</p>
              <p className="text-xs text-slate-500 dark:text-gray-400">desde {fmtWhen(active.startedAt)}</p>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span role="timer" aria-label={`Tempo nesta sessão: ${formatDuration(activeMs)}`} className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-gray-50">
                  {formatClock(activeMs)}
                </span>
                <span className="text-xs text-slate-500 dark:text-gray-400">
                  nesta sessão
                  {activeTotalMs > activeMs && (
                    <> · {mineHere ? "seu total" : "total"} <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-gray-200">{formatClock(activeTotalMs)}</span></>
                  )}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="min-w-0 text-sm">
            <p className="text-slate-600 dark:text-gray-300">{finished ? "OS finalizada: a contagem está encerrada." : "Ninguém está trabalhando nesta OS agora."}</p>
            {!finished && lastPause?.pauseReason && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">
                <Pause size={11} className="mr-1 inline -translate-y-px" aria-hidden="true" />
                {lastPause.endReason === "ADMIN" ? `Trabalho de ${firstName(lastPause.user.name)} parado` : `Pausada por ${firstName(lastPause.user.name)}`} em {fmtWhen(lastPause.endedAt)}:{" "}
                <span className="font-medium text-slate-700 dark:text-gray-200">{PAUSE_REASON_LABEL[lastPause.pauseReason] ?? lastPause.pauseReason}</span>
                {lastPause.endNote && <> · “{lastPause.endNote}”</>}
              </p>
            )}
          </div>
        )}

        {!finished && canWork && (
          <div className="flex shrink-0 gap-2">
            {mineHere && (
              <button type="button" onClick={() => setAskStop(true)} className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-sm">
                <Pause size={13} /> Pausar trabalho
              </button>
            )}
            {active && !mineHere && isAdmin && (
              <button type="button" onClick={() => setAskStop(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-900/20">
                <Square size={13} /> Parar trabalho de {firstName(active.user.name)}
              </button>
            )}
            {!active && (
              <button
                type="button" disabled={busy || !!elsewhere} onClick={() => run(onStart)}
                title={elsewhere ? `Você já está trabalhando na ${elsewhere.osNumber}` : os.status === "ABERTA" ? "Assumir também coloca a OS em andamento" : undefined}
                className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? <Spinner className="h-3.5 w-3.5" /> : <Play size={13} />} Assumir
              </button>
            )}
          </div>
        )}
      </div>

      {/* Trava: já estou em outra OS (antes de clicar) ou o servidor recusou (outra pessoa assumiu primeiro) */}
      {!finished && !active && elsewhere && (
        <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          <Info size={15} className="mt-0.5 shrink-0" />
          <span>
            Você já está trabalhando na{" "}
            <Link to={`/painel/os/${elsewhere.osId}`} className="font-semibold underline">{elsewhere.osNumber}</Link>.
            {" "}Pare o trabalho nela antes de assumir esta.
          </span>
        </p>
      )}
      {issue && !(issue.code === "USER_BUSY" && elsewhere) && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          <Info size={15} className="mt-0.5 shrink-0" />
          <span>
            {issue.error}
            {issue.activeOs && <> <Link to={`/painel/os/${issue.activeOs.id}`} className="font-semibold underline">Abrir {issue.activeOs.osNumber}</Link></>}
          </span>
        </p>
      )}
      {active && activeMs >= LONG_SESSION_MS && (
        <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>Este trabalho está aberto há {formatDuration(activeMs)}. Se a pessoa esqueceu de parar, {isAdmin ? "pare o trabalho dela" : "peça a um administrador para parar"}.</span>
        </p>
      )}

      {byTech.length > 0 ? (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-gray-400">Tempo por técnico</h3>
          <TechBars byTech={byTech} />
        </div>
      ) : (
        <p className="text-xs text-slate-500 dark:text-gray-400">O tempo de cada técnico aparece aqui quando alguém assumir a OS.</p>
      )}

      <SessionsList sessions={os.work.sessions} now={now} />

      {askStop && active && <PauseDialog worker={active.user} self={mineHere} onConfirm={onStop} onClose={() => setAskStop(false)} />}
    </SectionCard>
  );
}
