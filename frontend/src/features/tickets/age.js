// Texto de idade do chamado no cartão do quadro. Não depende do SLA (o prazo tem o próprio selo, features/sla):
// mede há quanto tempo o chamado está em andamento, e por isso:
//  - o tempo em que ficou PAUSADO/em manutenção não conta (pode passar de 15 dias e ser normal);
//  - na coluna Pausado mostra "Pausado há N dias";
//  - no Concluído mostra em quanto tempo foi resolvido.
// É só informação: não há cor de alerta por faixa de dias.

import { formatSpan } from "../../lib/time";

export { formatSpan };

// Retorna { label, title } ou null quando não há o que mostrar (ex.: cancelado)
export function ticketAge(t, now) {
  if (t.status === "CANCELADO") return null;

  const opened = new Date(t.openedAt).getTime();
  const pausedMs = Number(t.totalPausedMs ?? 0);
  const pausedNote = pausedMs > 0 ? ` · ${formatSpan(pausedMs)} pausado não conta` : "";

  if (t.status === "PAUSADO" || t.status === "MANUTENCAO") {
    if (!t.pausedAt) return { label: "Pausado", title: "Chamado pausado" };
    const since = formatSpan(now - new Date(t.pausedAt).getTime());
    return { label: `Pausado há ${since}`, title: `Pausado há ${since}${pausedNote}` };
  }

  if (t.status === "COMPLETED") {
    if (!t.completedAt) return null;
    const work = Math.max(0, new Date(t.completedAt).getTime() - opened - pausedMs);
    return { label: `Resolvido em ${formatSpan(work)}`, title: `Tempo até a conclusão${pausedNote}` };
  }

  const work = Math.max(0, now - opened - pausedMs);
  return { label: `há ${formatSpan(work)}`, title: `Aberto há ${formatSpan(work)}${pausedNote}` };
}
