// Tempo de trabalho da OS de manutenção a partir das sessões que o servidor devolve em `os.work.sessions`.
// A sessão aberta conta até `now` (relógio do servidor), então o total anda sozinho na tela.

export const LONG_SESSION_MS = 10 * 3600000;

const ms = (v) => (v ? new Date(v).getTime() : null);

export function sessionMs(s, now) {
  const start = ms(s.startedAt);
  const end = ms(s.endedAt) ?? now;
  return start == null ? 0 : Math.max(0, end - start);
}

// { active, byTech: [{ user, ms, count, active }], totalMs } — maior tempo primeiro; empate pelo nome
export function summarizeWork(sessions = [], now = Date.now()) {
  const active = sessions.find((s) => !s.endedAt) ?? null;
  const byId = new Map();
  for (const s of sessions) {
    const cur = byId.get(s.user.id) ?? { user: s.user, ms: 0, count: 0, active: false };
    cur.ms += sessionMs(s, now);
    cur.count += 1;
    if (!s.endedAt) cur.active = true;
    byId.set(s.user.id, cur);
  }
  const byTech = [...byId.values()].sort((a, b) => b.ms - a.ms || a.user.name.localeCompare(b.user.name, "pt-BR"));
  return { active, byTech, totalMs: byTech.reduce((n, t) => n + t.ms, 0) };
}

// 45 s → "menos de 1 min" · 5 min → "5 min" · 2h05 → "2h 05min" · 27h → "27h 00min"
export function formatDuration(value) {
  const totalMin = Math.floor(Math.max(0, value) / 60000);
  if (totalMin < 1) return "menos de 1 min";
  if (totalMin < 60) return `${totalMin} min`;
  return `${Math.floor(totalMin / 60)}h ${String(totalMin % 60).padStart(2, "0")}min`;
}

// 45 s → "00:00:45" · 2h05min09s → "02:05:09" · 123h → "123:00:00" (relógio ao vivo do trabalho)
export function formatClock(value) {
  const totalSec = Math.floor(Math.max(0, value) / 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(Math.floor(totalSec / 3600))}:${pad(Math.floor(totalSec / 60) % 60)}:${pad(totalSec % 60)}`;
}

// Espelho de WORK_PAUSE_REASONS (backend/src/utils/osWork.js), conferido em workTime.test.js. `adminOnly` só
// aparece para quem para o trabalho de outra pessoa.
export const PAUSE_REASONS = [
  { code: "AGUARDANDO_PECA",     label: "Aguardando peça" },
  { code: "AGUARDANDO_USUARIO",  label: "Aguardando o usuário" },
  { code: "AGUARDANDO_TERCEIRO", label: "Aguardando fornecedor ou garantia" },
  { code: "OUTRA_DEMANDA",       label: "Atender outra demanda" },
  { code: "INTERVALO",           label: "Intervalo" },
  { code: "FIM_EXPEDIENTE",      label: "Fim do expediente" },
  { code: "ESQUECIDO",           label: "Esqueceu o trabalho aberto", adminOnly: true },
  { code: "OUTRO",               label: "Outro" },
];
export const PAUSE_REASON_LABEL = Object.fromEntries(PAUSE_REASONS.map((r) => [r.code, r.label]));

export const END_REASON_LABEL = {
  PAUSA: "Pausou",
  ADMIN: "Parado por administrador",
  CONCLUIDA: "OS concluída",
  CANCELADA: "OS cancelada",
  REMOVIDO: "Saiu da equipe da OS",
  TIPO: "A OS deixou de ser de manutenção",
  DESATIVADO: "Usuário desativado",
  RECURSO: "Controle de tempo desligado",
};
