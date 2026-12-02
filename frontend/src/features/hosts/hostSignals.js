// Sinais de cada computador (OS de manutenção aberta, problemas de segurança do Zabbix) e o histórico
// de acessos. Funções puras, para o mapa, a lista e o popup mostrarem a mesma coisa.

const OPEN_OS = ["ABERTA", "EM_ANDAMENTO"];

export const OS_STATUS_LABEL = { ABERTA: "Aberta", EM_ANDAMENTO: "Em andamento", CONCLUIDA: "Concluída", CANCELADA: "Cancelada" };

export function maintenanceOf(host) {
  const os = host?.maintenanceOs;
  return os && OPEN_OS.includes(os.status) ? os : null;
}

// Mais recente primeiro; os problemas abertos antes dos resolvidos
export function alertsOf(hostId, source) {
  return [...(source?.[hostId] ?? [])].sort((a, b) =>
    (a.status === "PROBLEM" ? 0 : 1) - (b.status === "PROBLEM" ? 0 : 1) || b.at.localeCompare(a.at));
}

export const openAlerts = (alerts) => alerts.filter((a) => a.status === "PROBLEM");

// Quais problemas fazem o computador piscar (Sistema › Zabbix / AD); segurança tem limite próprio
export const NOTIFY_DEFAULT = { blink: true, minSeverity: 4, securityMinSeverity: 3 };

export const isNotifiable = (p, notify = NOTIFY_DEFAULT) =>
  p.severity >= (p.security ? notify.securityMinSeverity : notify.minSeverity);

// problems = todos os abertos por computador (GET /hosts › problems); seen = eventIds que quem olha já abriu.
// flagged: os que pedem aviso (sinal no mapa até serem resolvidos); unseen: desses, os que a pessoa ainda
// não abriu (o computador pisca enquanto houver algum)
export function signalsOf(host, source, { problems = null, notify = NOTIFY_DEFAULT, seen = null } = {}) {
  const alerts = alertsOf(host.id, source);
  const open = openAlerts(alerts);
  const list = problems?.[host.id] ?? [];
  const flagged = list.filter((p) => isNotifiable(p, notify));
  const unseen = flagged.filter((p) => !seen?.has(p.eventId));
  return {
    maintenance: maintenanceOf(host),
    alerts,
    open,
    worst: open.reduce((max, a) => Math.max(max, a.severity), 0),
    problems: list,
    flagged,
    unseen,
    blink: notify.blink !== false && unseen.length > 0,
    worstFlagged: flagged.reduce((max, p) => Math.max(max, p.severity), 0),
  };
}

export const SEVERITY = {
  5: { label: "Desastre",   color: "#e45959" },
  4: { label: "Alta",       color: "#e97659" },
  3: { label: "Média",      color: "#ffa059" },
  2: { label: "Atenção",    color: "#ffc859" },
  1: { label: "Informação", color: "#7499ff" },
  0: { label: "Não classificada", color: "#97aab3" },
};

// T1059.001 → /techniques/T1059/001/ ; TA0006 → /tactics/TA0006/
export function mitreUrl(id) {
  if (/^TA\d{4}$/.test(id)) return `https://attack.mitre.org/tactics/${id}/`;
  const m = /^(T\d{4})(?:\.(\d{3}))?$/.exec(id ?? "");
  if (!m) return null;
  return `https://attack.mitre.org/techniques/${m[1]}/${m[2] ? `${m[2]}/` : ""}`;
}

// Quem está no computador: o servidor já casa o login (CPF) com o cadastro (host.hubUser); para logins
// que não são CPF, tenta o cadastro cujo e-mail começa com o mesmo nome
export function hubUserForLogin(login, users) {
  const key = (login ?? "").trim().toLowerCase();
  if (!key) return null;
  return (users ?? []).find((u) => (u.email ?? "").toLowerCase().split("@")[0] === key) ?? null;
}

export const personOf = (host, users) => host.hubUser ?? hubUserForLogin(host.user, users);

// Login que é CPF aparece mascarado (000.000.000-00); os demais, como vieram
export function loginLabel(login) {
  const d = (login ?? "").replace(/\D/g, "");
  if (!login || d.length !== 11 || d !== login.trim()) return login ?? null;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

// ── Histórico de acessos (fictício, com as pessoas reais do HUB GTI) ─────────────────────────────

export const ACCESS_KIND = {
  LOGIN:  { label: "Login no console" },
  RDP:    { label: "Acesso remoto (RDP)" },
  UNLOCK: { label: "Desbloqueio de tela" },
  LOGOFF: { label: "Saída (logoff)" },
  FAIL:   { label: "Senha incorreta", fail: true },
};

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sempre a mesma lista para o mesmo computador e a mesma lista de pessoas: o histórico não muda a
// cada vez que o popup abre. Quem mais aparece é o "dono" da máquina; servidores só recebem RDP.
export function accessHistory(host, users, now = Date.now()) {
  const rand = seeded(host.id * 7919 + 17);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const pool = users.length
    ? users.map((u) => ({ id: u.id, name: u.name, department: u.department?.name ?? null }))
    : [host.user, "suporte.gti", "administrador"].filter(Boolean).map((name) => ({ id: null, name, department: null }));
  const owner = pool[Math.floor(rand() * pool.length)];
  const others = pool.filter((u) => u !== owner);

  const end = Math.min(now, host.lastSeen ? new Date(host.lastSeen).getTime() : now);
  const total = 10 + Math.floor(rand() * 6);
  const events = [];
  let t = end;
  for (let i = 0; i < total; i++) {
    const server = host.kind === "SERVER";
    const person = server || rand() > 0.75 ? pick(others.length ? others : pool) : owner;
    const roll = rand();
    const kind = server ? (roll < 0.15 ? "FAIL" : "RDP")
      : roll < 0.1 ? "FAIL" : roll < 0.2 ? "RDP" : roll < 0.5 ? "UNLOCK" : roll < 0.75 ? "LOGIN" : "LOGOFF";
    const source = kind === "RDP" || (kind === "FAIL" && server) ? `10.20.${1 + Math.floor(rand() * 9)}.${10 + Math.floor(rand() * 40)}` : "Console";
    events.push({ id: `${host.id}-${i}`, at: new Date(t).toISOString(), kind, user: person, source });
    t -= (1 + rand() * 13) * 3600 * 1000;
  }
  return events;
}

// Pessoas distintas do histórico, da que mais acessou para a que menos
export function accessPeople(events) {
  const by = new Map();
  for (const e of events) {
    if (ACCESS_KIND[e.kind]?.fail) continue;
    const key = e.user.id ?? `n:${e.user.name}`;
    const cur = by.get(key) ?? { user: e.user, count: 0, last: e.at };
    cur.count += 1;
    if (e.at > cur.last) cur.last = e.at;
    by.set(key, cur);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}
