import { tlsProblem, unreachable } from "./adTls.js";

// Conversões puras do que o AD devolve (LDAP) para o formato da tela Gerenciamento AD
// (o mesmo do diretório de exemplo em frontend/src/features/hosts/ad/adMock.js). Testadas em tests/adDirectory.test.js.

export const AD_USER_FILTER = "(&(objectCategory=person)(objectClass=user))";
export const AD_USER_ATTRIBUTES = [
  "sAMAccountName", "userPrincipalName", "displayName", "cn", "givenName", "sn", "mail", "department", "title",
  "physicalDeliveryOfficeName", "telephoneNumber", "description", "userAccountControl", "lockoutTime", "badPwdCount",
  "badPasswordTime", "pwdLastSet", "accountExpires", "lastLogonTimestamp", "whenCreated", "whenChanged", "manager",
  "memberOf", "isCriticalSystemObject", "msDS-User-Account-Control-Computed", "msDS-UserPasswordExpiryTimeComputed",
];

const UAC_DISABLED = 0x2;
const UAC_DONT_EXPIRE = 0x10000;
const UAC_LOCKOUT = 0x10;
const UAC_PASSWORD_EXPIRED = 0x800000;
// 100 ns entre 1601-01-01 e 1970-01-01
const EPOCH_DIFF = 116444736000000000n;
const NEVER = 9223372036854775807n;

const first = (v) => (Array.isArray(v) ? v[0] : v);
const list = (v) => (v == null || v === "" ? [] : Array.isArray(v) ? v : [v]);
const text = (v) => {
  const s = first(v);
  return s == null || String(s).trim() === "" ? null : String(s);
};
const int = (v) => {
  const n = Number.parseInt(first(v), 10);
  return Number.isFinite(n) ? n : 0;
};

// FILETIME (100 ns desde 1601) → ISO; 0 e "nunca" (2^63-1) → null
export const cpfDigits = (v) => String(v ?? "").replace(/\D/g, "");

// O AD só aceita senha nova em unicodePwd: entre aspas e em UTF-16LE, e só por conexão cifrada
export const adPasswordValue = (password) => Buffer.from(`"${password}"`, "utf16le");

// O DN vem do navegador: só contas dentro da base configurada
export function dnInside(dn, baseDn) {
  const norm = (v) => String(v ?? "").toLowerCase().replace(/\s*,\s*/g, ",").trim();
  const d = norm(dn);
  const b = norm(baseDn);
  return !!b && d.length > b.length && d.endsWith(`,${b}`);
}

// Recusa do AD ao gravar (redefinir senha, desbloquear)
export function adModifyError(err, action = "redefinir a senha desta conta") {
  const msg = String(err?.message ?? "");
  if (err?.code === 19 || err?.code === 53 || /0000052D|0000001F/i.test(msg)) {
    // Reativar conta sem senha válida esbarra na mesma política (0000052D)
    if (action === "reativar esta conta") {
      return { status: 400, code: "AD_PASSWORD_POLICY", error: "O AD não deixou reativar: a senha atual da conta não atende à política do domínio. Redefina a senha e tente de novo" };
    }
    if (action !== "redefinir a senha desta conta") return { status: 400, code: "AD_REFUSED", error: `O AD recusou ${action}: ${msg.slice(0, 160)}` };
    return { status: 400, code: "AD_PASSWORD_POLICY", error: "O AD recusou a senha nova: ela não atende à política de senhas do domínio (tamanho, complexidade, histórico ou idade mínima)" };
  }
  if (err?.code === 50) return { status: 403, code: "AD_FORBIDDEN", error: `Sua conta do AD não tem permissão para ${action}` };
  if (err?.code === 32) return { status: 404, code: "AD_NO_USER", error: "A conta não existe mais no AD" };
  return adBindError(err);
}

// UPN implícito (sAMAccountName@domínio DNS): o AD aceita para toda conta e não depende de acertar o NetBIOS,
// que com valor errado dá o mesmo 52e de senha errada
export function adBindLogin(cfg, cpf) {
  const sam = cpfDigits(cpf);
  const dns = [...String(cfg.baseDn ?? "").matchAll(/(?:^|,)\s*DC=([^,]+)/gi)].map((m) => m[1].trim()).join(".");
  return dns ? `${sam}@${dns}` : `${cfg.netbios}\\${sam}`;
}

// Pai do DN, respeitando vírgula escapada no nome ("CN=Silva\, Ana,OU=GTI,...")
export const parentDn = (dn) => String(dn ?? "").replace(/^(?:\\.|[^,\\])*,\s*/, "");

// Onde as contas de pessoas estão de fato: para sugerir a OU de usuários quando a configurada não existe
export function ouCounts(users, limit = 12) {
  const counts = new Map();
  for (const u of users) {
    if (u.kind !== "person") continue;
    const ou = parentDn(u.id);
    counts.set(ou, (counts.get(ou) ?? 0) + 1);
  }
  return [...counts].map(([dn, count]) => ({ dn, count })).sort((a, b) => b.count - a.count || a.dn.localeCompare(b.dn)).slice(0, limit);
}

export function fileTimeToIso(v) {
  const s = text(v);
  if (!s || !/^-?\d+$/.test(s)) return null;
  const n = BigInt(s);
  if (n <= 0n || n >= NEVER) return null;
  return new Date(Number((n - EPOCH_DIFF) / 10000n)).toISOString();
}

// GeneralizedTime do AD ("20240131153000.0Z") → ISO
export function generalizedToIso(v) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(text(v) ?? "");
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])).toISOString() : null;
}

// Login do domínio é o CPF: conta com 11 dígitos é de pessoa. Contas internas do Windows têm
// isCriticalSystemObject; as demais sem CPF e com senha que não expira são de serviço.
export function userKind({ sam, critical, pwdNeverExpires }) {
  if (critical) return "builtin";
  if (/^\d{11}$/.test(sam ?? "")) return "person";
  return pwdNeverExpires ? "service" : "person";
}

export function mapAdUser(e) {
  const uac = int(e.userAccountControl);
  const computed = int(e["msDS-User-Account-Control-Computed"]);
  const sam = text(e.sAMAccountName) ?? "";
  const pwdNeverExpires = (uac & UAC_DONT_EXPIRE) !== 0;
  const pwdLastSetRaw = text(e.pwdLastSet) ?? "0";
  const locked = (computed & UAC_LOCKOUT) !== 0;
  return {
    id: e.dn,
    kind: userKind({ sam, critical: text(e.isCriticalSystemObject) === "TRUE", pwdNeverExpires }),
    dn: e.dn,
    sam,
    upn: text(e.userPrincipalName),
    name: text(e.displayName) ?? text(e.cn) ?? sam,
    givenName: text(e.givenName),
    sn: text(e.sn),
    mail: text(e.mail),
    department: text(e.department),
    title: text(e.title),
    office: text(e.physicalDeliveryOfficeName),
    phone: text(e.telephoneNumber),
    description: text(e.description),
    enabled: (uac & UAC_DISABLED) === 0,
    lockedAt: locked ? fileTimeToIso(e.lockoutTime) ?? new Date(0).toISOString() : null,
    badPwdCount: int(e.badPwdCount),
    lastBadPwd: fileTimeToIso(e.badPasswordTime),
    pwdLastSet: fileTimeToIso(pwdLastSetRaw),
    pwdNeverExpires,
    mustChangePwd: pwdLastSetRaw === "0" && !pwdNeverExpires,
    // Vencimento calculado pelo próprio AD (política do domínio ou refinada), no lugar dos 90 dias do exemplo
    pwdExpiresAt: pwdNeverExpires ? null : fileTimeToIso(e["msDS-UserPasswordExpiryTimeComputed"]),
    pwdExpired: (computed & UAC_PASSWORD_EXPIRED) !== 0,
    accountExpires: fileTimeToIso(e.accountExpires),
    lastLogon: fileTimeToIso(e.lastLogonTimestamp),
    lastLogonComputer: null,
    created: generalizedToIso(e.whenCreated),
    changed: generalizedToIso(e.whenChanged),
    manager: text(e.manager),
    memberOf: list(e.memberOf).map(String),
    uac,
    raw: {
      pwdLastSet: pwdLastSetRaw,
      lastLogonTimestamp: text(e.lastLogonTimestamp) ?? "0",
      lockoutTime: text(e.lockoutTime) ?? "0",
      accountExpires: text(e.accountExpires) ?? "0",
    },
  };
}

// Erro do bind → mensagem para quem entra. O AD põe o motivo em "data NNN" no texto do erro 49.
const BIND_REASONS = {
  "525": "Conta não encontrada no AD",
  "52e": "Senha do AD incorreta",
  "530": "Sua conta do AD não pode entrar neste horário",
  "531": "Sua conta do AD não pode entrar a partir deste servidor",
  "532": "Sua senha do AD expirou: troque no Windows e tente de novo",
  "533": "Sua conta do AD está desabilitada",
  "701": "Sua conta do AD expirou",
  "773": "O AD exige que você troque a senha: troque no Windows e tente de novo",
  "775": "Sua conta do AD está bloqueada por senhas erradas",
};

export function adBindError(err, host = "") {
  const msg = String(err?.message ?? "");
  if (err?.code === 49 || /InvalidCredentials|AcceptSecurityContext/i.test(msg)) {
    const reason = /data ([0-9a-f]{3})/i.exec(msg)?.[1]?.toLowerCase();
    return { status: 400, code: "AD_BAD_CREDENTIALS", reason: reason ?? null, error: BIND_REASONS[reason] ?? "Senha do AD incorreta" };
  }
  const tlsErr = tlsProblem(err, host) ?? unreachable(err, host);
  if (tlsErr) return { status: 502, ...tlsErr };
  if (/certificate|CERT_/i.test(msg)) {
    return { status: 502, code: "AD_TLS", error: "O certificado do controlador de domínio não foi aceito: use \"Testar conexão\" em Sistema › Zabbix / AD" };
  }
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ETIMEDOUT|timeout|timed out|ECONNRESET|socket/i.test(msg)) {
    return { status: 502, code: "AD_UNREACHABLE", error: "Não foi possível falar com o controlador de domínio" };
  }
  return { status: 502, code: "AD_ERROR", error: "Erro ao consultar o AD" };
}
