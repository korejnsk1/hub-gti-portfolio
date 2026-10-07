import { formatSpan } from "../../lib/time";

// Texto de idade da OS no cartão (neutro, sem cor de alerta):
//  - Aberta:        "há 3 dias" (desde a criação)
//  - Em andamento:  "há 2 dias" (desde o início do atendimento)
//  - Concluída:     "em 4 dias" (da criação até a conclusão)
// O texto completo fica no tooltip; a coluna já diz o status.
// Retorna { label, title } ou null quando não há o que mostrar (ex.: cancelada).

export function osAge(os, now) {
  const created = new Date(os.createdAt).getTime();

  if (os.status === "ABERTA") {
    const span = formatSpan(now - created);
    return { label: `há ${span}`, title: `Aberta há ${span} (desde a criação)` };
  }
  if (os.status === "EM_ANDAMENTO") {
    const started = os.startedAt ? new Date(os.startedAt).getTime() : created;
    const span = formatSpan(now - started);
    return { label: `há ${span}`, title: `Em andamento há ${span} (desde o início do atendimento)` };
  }
  if (os.status === "CONCLUIDA" && os.concludedAt) {
    const span = formatSpan(new Date(os.concludedAt).getTime() - created);
    return { label: `em ${span}`, title: `Concluída em ${span} (da criação até a conclusão)` };
  }
  return null;
}
