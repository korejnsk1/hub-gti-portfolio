// Falhas de login por IP, em memória, para a auditoria dizer quais contas um IP estava tentando
// quando o limitador o bloqueou. Só precisa cobrir a janela do limitador de login — o backend
// roda em um único processo, então não há estado a compartilhar.
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

const MAX_PER_IP = 50;
const failures = new Map(); // ip → [{ cpf, userId, userName, reason, at }]

function prune(list, now) {
  return list.filter((f) => now - f.at < LOGIN_WINDOW_MS).slice(-MAX_PER_IP);
}

function sweep(now) {
  for (const [ip, list] of failures) {
    const kept = prune(list, now);
    if (kept.length) failures.set(ip, kept);
    else failures.delete(ip);
  }
}

export function recordFailedLogin(ip, attempt) {
  if (!ip) return;
  const now = Date.now();
  failures.set(ip, prune([...(failures.get(ip) ?? []), { ...attempt, at: now }], now));
  if (failures.size > 1000) sweep(now);
}

// Ao desbloquear um IP, as falhas antigas saem junto: um novo bloqueio lista só as contas da nova rodada
export function clearFailedLogins(ip) {
  failures.delete(ip);
}

export function recentFailedLogins(ip) {
  const now = Date.now();
  const list = prune(failures.get(ip) ?? [], now);
  if (list.length) failures.set(ip, list);
  else failures.delete(ip);
  return list;
}
