import { useEffect, useRef } from "react";
import { Check, Shield, X } from "lucide-react";
import { STATUS_LABEL, STATUS_ORDER, statusIndex } from "../../lib/statuses";

// Trilha horizontal do andamento: cada etapa com o horário em que aconteceu, e a etapa atual
// destacada. Chamado reprovado mostra só "Aberto" e a aprovação; cancelado, o que chegou a ocorrer.

const shortTime = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function buildSteps(t) {
  const cancelled = t.status === "CANCELADO";
  const paused = t.status === "PAUSADO" || t.status === "MANUTENCAO";
  // Pausado/em manutenção não têm lugar próprio na trilha: mostra o avanço até onde estava
  const currentIdx = statusIndex(paused ? (t.previousStatus || t.status) : t.status);
  const needsApproval = t.approvalStatus && t.approvalStatus !== "NOT_REQUIRED";
  const rejected = t.approvalStatus === "REJECTED";
  const at = { OPEN: t.openedAt, VIEWED: t.viewedAt, EN_ROUTE: t.enRouteAt, IN_SERVICE: t.inServiceAt, COMPLETED: t.completedAt };

  const steps = [];
  STATUS_ORDER.filter((s) => (s !== "EN_ROUTE" || t.presential) && (s !== "CANCELADO" || cancelled)).forEach((s) => {
    if (needsApproval && s === "VIEWED") {
      const state = t.approvalStatus === "APPROVED" ? "done" : rejected ? "error" : "todo";
      steps.push({
        key: "approval", label: rejected ? "Reprovado" : t.approvalStatus === "APPROVED" ? "Aprovado" : "Aprovação",
        icon: Shield, state, time: t.approvalDecidedAt,
      });
    }
    if (rejected && s !== "OPEN") return;
    const done = cancelled ? (s === "CANCELADO" || s === "OPEN" || !!at[s]) : statusIndex(s) <= currentIdx;
    steps.push({
      key: s, label: STATUS_LABEL[s], icon: s === "CANCELADO" ? X : Check,
      state: s === "CANCELADO" ? "error" : done ? "done" : "todo", time: done ? at[s] : null,
    });
  });
  // Cancelado: só o que chegou a acontecer. "Estamos aqui" = a última etapa concluída, ou a
  // aprovação enquanto ela ainda não saiu.
  const shown = cancelled ? steps.filter((st) => st.state !== "todo") : steps;
  const finished = cancelled || rejected || t.status === "COMPLETED";
  let current = -1;
  if (!finished) {
    const waiting = shown.findIndex((st) => st.key === "approval" && st.state === "todo");
    shown.forEach((st, i) => { if (st.state === "done") current = i; });
    if (waiting >= 0) current = waiting;
  }
  return { steps: shown, current };
}

const CIRCLE = {
  done: "border-brand-600 bg-brand-600 text-white",
  error: "border-red-500 bg-red-500 text-white",
  todo: "border-slate-200 bg-white text-slate-300 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-600",
};

export default function StepTrail({ ticket }) {
  const { steps, current } = buildSteps(ticket);

  // Etapas que acabaram de ser concluídas (nesta atualização): só elas recebem o "pop". Na primeira
  // exibição não há "novas", então a trilha aparece pronta; as linhas só preenchem quando mudam.
  const doneNow = steps.filter((st) => st.state !== "todo").map((st) => st.key);
  const prevDone = useRef(null);
  const fresh = prevDone.current ? doneNow.filter((k) => !prevDone.current.includes(k)) : [];
  useEffect(() => { prevDone.current = doneNow; });

  return (
    <ol className="flex items-start" aria-label="Andamento do chamado">
      {steps.map((st, i) => {
        const Icon = st.icon;
        const isCurrent = i === current;
        const isFresh = fresh.includes(st.key);
        // A linha preenche primeiro (0,7s); o círculo muda de cor e "pula" logo depois
        const delay = isFresh ? "450ms" : "0ms";
        return (
          <li key={st.key} className="relative min-w-0 flex-1 text-center" aria-current={isCurrent ? "step" : undefined}>
            {i > 0 && (
              <span aria-hidden className="absolute left-[-50%] top-[13px] h-0.5 w-full overflow-hidden bg-slate-200 dark:bg-gray-700">
                <span
                  className={`block h-full transition-[width] duration-700 ease-out motion-reduce:transition-none ${st.state === "error" ? "bg-red-400" : "bg-brand-600"}`}
                  style={{ width: st.state === "todo" ? "0%" : "100%" }}
                />
              </span>
            )}
            <span
              className={`relative z-10 mx-auto flex h-7 w-7 items-center justify-center rounded-full border-2 transition-colors duration-300 motion-reduce:transition-none ${CIRCLE[st.state]} ${isFresh ? "animate-step-pop" : ""} ${isCurrent ? "animate-step-pulse" : ""}`}
              style={{ transitionDelay: delay, animationDelay: isFresh ? delay : undefined }}
            >
              <Icon size={13} strokeWidth={3} />
            </span>
            <p className={`mt-1.5 px-0.5 text-[11px] font-medium leading-tight transition-colors duration-300 motion-reduce:transition-none sm:text-xs ${st.state === "todo" && !isCurrent ? "text-slate-400 dark:text-gray-500" : "text-slate-800 dark:text-gray-100"}`} style={{ transitionDelay: delay }}>{st.label}</p>
            {st.time && <p key={st.time} className={`mt-0.5 text-[10px] leading-tight text-slate-400 dark:text-gray-500 ${isFresh ? "animate-fade-up" : ""}`} style={isFresh ? { animationDelay: "700ms" } : undefined}>{shortTime(st.time)}</p>}
          </li>
        );
      })}
    </ol>
  );
}
