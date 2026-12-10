// Regras puras do Gerenciamento AD: valem para o diretório de exemplo (adMock.js) e para a lista que
// vem do AD no modo "ldaps" (GET /ad/users, montada por fromAdUsers).

// Mesmo padrão de backend/src/utils/adConfig.js (AD_DEFAULTS): vale até a configuração salva chegar
export const AD_DEFAULT_CONFIG = {
  mode: "mock",
  server: "ldaps://dc01.orgao.local:636",
  baseDn: "DC=orgao,DC=local",
  netbios: "ORGAO",
  upnSuffix: "orgao.local",
  usersOu: "OU=Usuarios,DC=orgao,DC=local",
  groupsOu: "OU=Grupos,DC=orgao,DC=local",
  verifyTls: true,
  idleMin: 15,
};

export const PASSWORD_MAX_AGE_DAYS = 90;
export const PASSWORD_MIN_LENGTH = 8;

const DAY = 86400000;

const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Conta vinda do AD traz pwdExpired/pwdExpiresAt calculados pelo próprio domínio; o exemplo usa 90 dias
export function accountState(u, now = Date.now()) {
  const fromAd = u.pwdExpired !== undefined;
  const pwdAge = u.pwdLastSet ? now - Date.parse(u.pwdLastSet) : Infinity;
  const pwdExpiresAt = fromAd
    ? (u.pwdExpiresAt ? Date.parse(u.pwdExpiresAt) : null)
    : u.pwdNeverExpires || !u.pwdLastSet ? null : Date.parse(u.pwdLastSet) + PASSWORD_MAX_AGE_DAYS * DAY;
  const accountExpired = !!u.accountExpires && Date.parse(u.accountExpires) <= now;
  return {
    enabled: !!u.enabled,
    locked: !!u.lockedAt,
    pwdExpired: !u.pwdNeverExpires && !u.mustChangePwd && (fromAd ? !!u.pwdExpired : pwdAge > PASSWORD_MAX_AGE_DAYS * DAY),
    mustChange: !!u.mustChangePwd,
    pwdExpiresAt: pwdExpiresAt ? new Date(pwdExpiresAt).toISOString() : null,
    accountExpired,
  };
}

// Selos que a lista e a ficha mostram, do mais grave para o menos grave
export function stateBadges(u, now = Date.now()) {
  const s = accountState(u, now);
  const out = [];
  if (!s.enabled) out.push({ key: "disabled", label: "Desabilitada", tone: "slate" });
  if (s.locked) out.push({ key: "locked", label: "Bloqueada", tone: "red" });
  if (s.accountExpired) out.push({ key: "expired", label: "Conta expirada", tone: "red" });
  if (s.pwdExpired) out.push({ key: "pwd", label: "Senha expirada", tone: "amber" });
  if (s.mustChange) out.push({ key: "must", label: "Trocar senha no logon", tone: "blue" });
  if (u.kind === "service") out.push({ key: "service", label: "Conta de serviço", tone: "violet" });
  if (u.kind === "builtin") out.push({ key: "builtin", label: "Conta interna", tone: "violet" });
  return out;
}

export const USER_FILTERS = [
  { key: "all", label: "Todos" },
  { key: "enabled", label: "Ativas" },
  { key: "disabled", label: "Desabilitadas" },
  { key: "locked", label: "Bloqueadas" },
  { key: "pwd", label: "Senha expirada" },
  { key: "service", label: "Serviço e internas" },
];

export function filterPasses(u, filter, now = Date.now()) {
  const s = accountState(u, now);
  switch (filter) {
    case "enabled": return s.enabled;
    case "disabled": return !s.enabled;
    case "locked": return s.locked;
    case "pwd": return s.pwdExpired;
    case "service": return u.kind === "service" || u.kind === "builtin";
    default: return true;
  }
}

// Busca sem acento: todas as palavras precisam aparecer (nome, login, e-mail, setor, cargo). CPF com
// ou sem pontuação acha o mesmo login.
export function adUserMatches(u, text) {
  const words = fold(text).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold([u.name, u.sam, u.upn, u.mail, u.department, u.title, u.office].join(" "));
  const digits = hay.replace(/[.\-]/g, "");
  return words.every((w) => hay.includes(w) || (/^[\d.\-]+$/.test(w) && digits.includes(w.replace(/\D/g, ""))));
}

export function adUserPasses(u, { text = "", filter = "all", ou = "" } = {}, now = Date.now()) {
  return adUserMatches(u, text) && filterPasses(u, filter, now) && (!ou || u.ou === ou);
}

export function countByFilter(users, now = Date.now()) {
  return Object.fromEntries(USER_FILTERS.map((f) => [f.key, users.filter((u) => filterPasses(u, f.key, now)).length]));
}

// Login do domínio é o CPF: 52601815906 → 526.018.159-06 só para ler; o resto fica como está
export function loginLabel(sam) {
  const d = String(sam ?? "");
  return /^\d{11}$/.test(d) ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d;
}

// "OU=GTI,OU=Usuarios,DC=orgao,DC=local" → "Usuarios › GTI"
export function ouPath(dn) {
  return String(dn ?? "")
    .split(/,(?=(?:OU|DC|CN)=)/i)
    .filter((p) => /^OU=/i.test(p))
    .map((p) => p.slice(3).replace(/\\,/g, ","))
    .reverse()
    .join(" › ");
}

// Política padrão do AD: tamanho mínimo, 3 dos 4 tipos de caractere e nada do login ou de partes do nome
export function passwordProblems(pw, { sam = "", name = "" } = {}) {
  const p = String(pw ?? "");
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  const lower = p.toLowerCase();
  const tokens = String(name).toLowerCase().split(/[\s.,\-_#\t]+/).filter((t) => t.length >= 3);
  return [
    { key: "length", label: `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres`, ok: p.length >= PASSWORD_MIN_LENGTH },
    { key: "kinds", label: "3 destes: minúscula, maiúscula, número, símbolo", ok: kinds >= 3 },
    { key: "login", label: "Sem o login nem partes do nome", ok: !!p && !(sam && sam.length >= 3 && lower.includes(sam.toLowerCase())) && !tokens.some((t) => lower.includes(t)) },
  ];
}

export const passwordOk = (pw, who) => passwordProblems(pw, who).every((r) => r.ok);

// Sem caracteres que se confundem ao ditar ou ler (0/O, 1/l/I)
const SETS = ["abcdefghjkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%&*?+-="];

export function generatePassword(length = 14, rand = Math.random) {
  const pick = (s) => s[Math.floor(rand() * s.length)];
  const chars = SETS.map(pick);
  const all = SETS.join("");
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

// Bits do userAccountControl que a ficha mostra na aba "Atributos"
const UAC_BITS = [
  [0x2, "ACCOUNTDISABLE"], [0x10, "LOCKOUT"], [0x20, "PASSWD_NOTREQD"], [0x200, "NORMAL_ACCOUNT"],
  [0x1000, "WORKSTATION_TRUST_ACCOUNT"], [0x10000, "DONT_EXPIRE_PASSWORD"], [0x800000, "PASSWORD_EXPIRED"],
];

export function uacOf(u) {
  if (Number.isInteger(u.uac)) return u.uac;
  let v = 0x200;
  if (!u.enabled) v |= 0x2;
  if (u.pwdNeverExpires) v |= 0x10000;
  return v;
}

export const uacFlags = (v) => UAC_BITS.filter(([bit]) => (v & bit) === bit).map(([, name]) => name);

// Windows FILETIME (100 ns desde 1601), como o AD guarda pwdLastSet/lastLogonTimestamp. ×10000 passaria
// do inteiro seguro do JS: os zeros entram como texto (sem BigInt, que o build de navegador antigo não tem)
export function fileTime(iso) {
  if (!iso) return "0";
  return `${Date.parse(iso) + 11644473600000}0000`;
}

// "CN=GG-GTI,OU=Grupos,DC=orgao,DC=local" → "GG-GTI"
export function cnOf(dn) {
  const m = /^CN=((?:[^,\\]|\\.)+)/i.exec(String(dn ?? ""));
  return m ? m[1].replace(/\\(.)/g, "$1") : String(dn ?? "");
}

// Lista do GET /ad/users → diretório da tela (mesmo formato de buildDirectory em adMock.js). Os grupos saem
// do memberOf de cada conta (sem consulta a mais); o cadastro do HUB é casado pelo CPF do login.
export function fromAdUsers(adUsers = [], hubUsers = []) {
  const hubByCpf = new Map(hubUsers.map((h) => [String(h.cpf ?? "").replace(/\D/g, ""), h.id]).filter(([cpf]) => cpf.length === 11));
  const ids = new Set(adUsers.map((u) => u.id));
  const groupsByDn = new Map();
  const users = adUsers.map((u) => {
    for (const dn of u.memberOf ?? []) {
      const key = dn.toLowerCase();
      if (!groupsByDn.has(key)) groupsByDn.set(key, { id: key, name: cnOf(dn), dn, ou: ouPath(dn), description: "", type: null, scope: null, members: [] });
      groupsByDn.get(key).members.push(u.id);
    }
    return {
      ...u,
      ou: ouPath(u.dn),
      hubUserId: hubByCpf.get(String(u.sam ?? "").replace(/\D/g, "")) ?? null,
      managerId: u.manager && ids.has(u.manager) ? u.manager : null,
      memberOf: (u.memberOf ?? []).map((dn) => dn.toLowerCase()),
      role: null,
    };
  });
  users.sort((a, b) => (a.kind === "person" ? 0 : 1) - (b.kind === "person" ? 0 : 1) || a.name.localeCompare(b.name));
  const groups = [...groupsByDn.values()].sort((a, b) => a.name.localeCompare(b.name));
  const ous = [...new Set(users.map((u) => u.ou))].sort((a, b) => a.localeCompare(b));
  return { users, groups, ous };
}
