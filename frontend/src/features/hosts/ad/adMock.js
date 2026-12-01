import { AD_DEFAULT_CONFIG, ouPath } from "./adModel";

// Diretório de EXEMPLO para validar a tela antes da API LDAPS. As pessoas vêm do cadastro do HUB
// (login = CPF, como no domínio); sem a lista, usa nomes inventados. Mesma entrada → mesmo diretório.

const DAY = 86400000;
const FALLBACK_NAMES = [
  "Ana Paula Souza", "Bruno Lima", "Carla Mendes", "Diego Fernandes", "Eduarda Rocha", "Fábio Nogueira",
  "Gabriela Prado", "Heitor Batista", "Isabela Costa", "João Victor Melo", "Karina Duarte", "Lucas Ferreira",
  "Mariana Alves", "Nelson Ribeiro", "Olívia Santos", "Paulo Henrique Dias", "Quésia Moraes", "Rafael Gomes",
  "Sabrina Teixeira", "Tiago Moura", "Úrsula Freitas", "Vanessa Luz", "Wagner Pires", "Yasmin Cardoso",
];
const FALLBACK_DEPTS = ["GTI", "ASCOM", "GERH", "GLOG", "Ouvidoria", "PAC Leste", "ASJUR", "DEPLAN"];
const TITLES = ["Assistente Administrativo", "Analista", "Assessor Técnico", "Agente Administrativo", "Coordenador", "Estagiário"];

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

export function fakeCpf(rand) {
  const d = Array.from({ length: 9 }, () => Math.floor(rand() * 10));
  const dv = (len) => {
    const sum = d.slice(0, len).reduce((s, n, i) => s + n * (len + 1 - i), 0);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  d.push(dv(9));
  d.push(dv(10));
  return d.join("");
}

const escDn = (s) => String(s).replace(/([,+"\\<>;=#])/g, "\\$1");
const slug = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
const groupName = (dept) => `GG-${String(dept).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
const iso = (ms) => new Date(ms).toISOString();

function titleFor(role, rand) {
  if (role === "ADMIN") return "Analista de TI";
  if (role === "TECHNICIAN") return "Técnico de Suporte";
  if (role === "CHEFE_SETOR") return "Chefe de Setor";
  return TITLES[Math.floor(rand() * TITLES.length)];
}

export function buildDirectory(hubUsers = [], now = Date.now(), myCpf = null, cfg = AD_DEFAULT_CONFIG) {
  const rand = seeded(20261201);
  const people = hubUsers
    .filter((u) => /^\d{11}$/.test(String(u.cpf ?? "").replace(/\D/g, "")))
    .map((u) => ({
      hubUserId: u.id, name: u.name, cpf: String(u.cpf).replace(/\D/g, ""), role: u.role,
      department: u.department?.name ?? null, email: u.email ?? null, phone: u.telefone ?? null,
    }));
  if (!people.length) {
    FALLBACK_NAMES.forEach((name, i) => people.push({
      hubUserId: null, name, cpf: fakeCpf(rand), role: i < 2 ? "TECHNICIAN" : i === 5 ? "CHEFE_SETOR" : "USER",
      department: FALLBACK_DEPTS[i % FALLBACK_DEPTS.length], email: null, phone: null,
    }));
  }

  const users = people.map((p, i) => {
    const dept = p.department || "Geral";
    const roll = rand();
    const disabled = roll < 0.08;
    const locked = !disabled && roll >= 0.08 && roll < 0.14;
    const pwdOld = !disabled && roll >= 0.14 && roll < 0.24;
    const mustChange = !disabled && roll >= 0.24 && roll < 0.29;
    const intern = p.role === "USER" && rand() < 0.12;
    const pwdDays = pwdOld ? 95 + Math.floor(rand() * 120) : Math.floor(rand() * 80);
    const lastLogonDays = disabled ? 60 + Math.floor(rand() * 200) : rand() < 0.07 ? null : rand() * 9;
    const ouDn = `OU=${disabled ? "Desabilitados" : escDn(dept)},${cfg.usersOu}`;
    const dn = `CN=${escDn(p.name)},${ouDn}`;
    const [given, ...rest] = p.name.split(" ");
    // O AD bloqueia na senha errada que estourou o limite: os dois horários são o mesmo
    const lockAt = locked ? iso(now - Math.floor(rand() * 5 * 3600000)) : null;
    return {
      id: `u${i + 1}`,
      kind: "person",
      hubUserId: p.hubUserId,
      dn,
      ou: ouPath(dn),
      sam: p.cpf,
      upn: `${p.cpf}@${cfg.upnSuffix}`,
      name: p.name,
      givenName: given,
      sn: rest.join(" ") || null,
      mail: p.email || `${slug(given)}.${slug(rest[rest.length - 1] ?? "orgao")}@orgao.gov.br`,
      department: dept,
      title: intern ? "Estagiário" : titleFor(p.role, rand),
      office: `${dept} · Sede`,
      phone: p.phone || `(92) 3131-${String(1000 + Math.floor(rand() * 8999))}`,
      description: disabled ? `Desligado em ${new Date(now - (30 + Math.floor(rand() * 300)) * DAY).toLocaleDateString("pt-BR")}` : null,
      enabled: !disabled,
      lockedAt: lockAt,
      badPwdCount: locked ? 5 : Math.floor(rand() * 2),
      lastBadPwd: lockAt,
      pwdLastSet: iso(now - pwdDays * DAY - Math.floor(rand() * DAY)),
      pwdNeverExpires: false,
      mustChangePwd: mustChange,
      accountExpires: intern ? iso(now + (20 + Math.floor(rand() * 200)) * DAY) : null,
      lastLogon: lastLogonDays == null ? null : iso(now - lastLogonDays * DAY),
      lastLogonComputer: lastLogonDays == null ? null : `ORG-${groupName(dept).slice(3, 8)}${String(1 + Math.floor(rand() * 20)).padStart(3, "0")}`,
      created: iso(now - (200 + Math.floor(rand() * 2000)) * DAY),
      changed: iso(now - Math.floor(rand() * 60) * DAY),
      managerId: null,
      memberOf: [],
      role: p.role,
    };
  });

  // Quem está usando a demonstração entra com o próprio CPF: essa conta fica sempre ativa e liberada
  const meSam = String(myCpf ?? "").replace(/\D/g, "");
  const me = users.find((u) => u.sam === meSam);
  if (me) {
    Object.assign(me, { enabled: true, lockedAt: null, lastBadPwd: null, badPwdCount: 0, mustChangePwd: false, accountExpires: null, description: null });
    if (now - Date.parse(me.pwdLastSet) > 60 * DAY) me.pwdLastSet = iso(now - 12 * DAY);
    const dn = `CN=${escDn(me.name)},OU=${escDn(me.department)},${cfg.usersOu}`;
    Object.assign(me, { dn, ou: ouPath(dn) });
  }

  // Uma conta de cada situação, mesmo numa lista pequena
  const persons = users.filter((u) => u !== me);
  const ensure = (test, apply, from) => {
    if (users.some(test)) return;
    const target = persons.slice(from).find((u) => u.enabled && !u.lockedAt && !u.mustChangePwd && u.role !== "ADMIN");
    if (target) apply(target);
  };
  ensure((u) => !u.enabled, (u) => {
    u.enabled = false; u.description = "Desligado em 15/08/2026";
    u.dn = `CN=${escDn(u.name)},OU=Desabilitados,${cfg.usersOu}`; u.ou = ouPath(u.dn);
  }, 1);
  ensure((u) => u.lockedAt, (u) => { u.lockedAt = iso(now - 40 * 60000); u.badPwdCount = 5; u.lastBadPwd = u.lockedAt; }, 2);
  ensure((u) => !u.mustChangePwd && !u.pwdNeverExpires && now - Date.parse(u.pwdLastSet) > 90 * DAY, (u) => { u.pwdLastSet = iso(now - 120 * DAY); }, 3);

  const extra = [
    { name: "svc-hubgti", kind: "service", ou: "OU=Servicos", description: "Leitura do AD pelo HUB GTI (bind LDAPS)" },
    { name: "svc-zabbix", kind: "service", ou: "OU=Servicos", description: "Descoberta de computadores do Zabbix" },
    { name: "svc-backup", kind: "service", ou: "OU=Servicos", description: "Agente de backup dos servidores" },
    { name: "Administrador", kind: "builtin", ou: "CN=Users", description: "Conta interna para administrar o domínio" },
    { name: "Convidado", kind: "builtin", ou: "CN=Users", description: "Conta interna para convidados", disabled: true },
  ];
  extra.forEach((x, i) => {
    const dn = `CN=${x.name},${x.ou},${cfg.baseDn}`;
    users.push({
      id: `s${i + 1}`, kind: x.kind, hubUserId: null, dn, ou: ouPath(dn) || "Users",
      sam: x.name === "Administrador" ? "Administrator" : x.name === "Convidado" ? "Guest" : x.name,
      upn: `${x.name.toLowerCase()}@${cfg.upnSuffix}`, name: x.name, givenName: null, sn: null, mail: null,
      department: x.kind === "service" ? "GTI" : null, title: null, office: null, phone: null, description: x.description,
      enabled: !x.disabled, lockedAt: null, badPwdCount: 0, lastBadPwd: null,
      pwdLastSet: iso(now - (400 + i * 37) * DAY), pwdNeverExpires: x.kind === "service", mustChangePwd: false,
      accountExpires: null, lastLogon: x.disabled ? null : iso(now - (i + 1) * 3600000),
      lastLogonComputer: x.kind === "service" ? "SRV-APP01" : null,
      created: iso(now - 2400 * DAY), changed: iso(now - 90 * DAY), managerId: null, memberOf: [], role: null,
    });
  });

  // Gestor = chefe do mesmo setor
  for (const u of users) {
    if (u.kind !== "person" || u.role === "CHEFE_SETOR") continue;
    u.managerId = users.find((c) => c.role === "CHEFE_SETOR" && c.department === u.department && c.enabled)?.id ?? null;
  }

  const groups = [];
  const addGroup = (name, description, members, { scope = "Global", type = "Segurança", ou = cfg.groupsOu } = {}) => {
    const id = `g${groups.length + 1}`;
    const dn = `CN=${escDn(name)},${ou}`;
    groups.push({ id, name, dn, ou: ouPath(dn) || "Builtin", description, scope, type, members: members.map((m) => m.id) });
    members.forEach((m) => m.memberOf.push(id));
  };
  const people2 = users.filter((u) => u.kind === "person");
  const depts = [...new Set(people2.map((u) => u.department))].sort((a, b) => a.localeCompare(b));
  depts.forEach((d) => addGroup(groupName(d), `Pessoas do setor ${d}`, people2.filter((u) => u.department === d && u.enabled)));
  const gti = people2.filter((u) => u.role === "ADMIN" || u.role === "TECHNICIAN");
  addGroup("GTI-Suporte", "Equipe de suporte da GTI: acesso remoto às estações", gti);
  addGroup("Domain Admins", "Administradores do domínio", [...people2.filter((u) => u.role === "ADMIN"), users.find((u) => u.sam === "Administrator")], { ou: `CN=Users,${cfg.baseDn}` });
  addGroup("Remote Desktop Users", "Pode entrar por RDP nos servidores", gti, { scope: "Domínio local", ou: `CN=Builtin,${cfg.baseDn}` });
  addGroup("VPN-Usuarios", "Acesso à VPN de fora da rede", people2.filter((u) => u.enabled && rand() < 0.2));
  addGroup("Wi-Fi-Corporativo", "Rede sem fio ORGAO-CORP", people2.filter((u) => u.enabled && rand() < 0.6));
  addGroup("Impressao-Colorida", "Libera as impressoras coloridas", people2.filter((u) => u.enabled && rand() < 0.15));
  addGroup("Lista-Todos-ORGAO", "Lista de e-mail de todos os servidores", people2.filter((u) => u.enabled), { type: "Distribuição" });
  addGroup("Servicos-Leitura-AD", "Contas de serviço com leitura do diretório", users.filter((u) => u.kind === "service"));

  users.sort((a, b) => (a.kind === "person" ? 0 : 1) - (b.kind === "person" ? 0 : 1) || a.name.localeCompare(b.name));
  const ous = [...new Set(users.map((u) => u.ou))].sort((a, b) => a.localeCompare(b));
  return { users, groups, ous };
}

// Aplica uma ação da ficha no diretório de exemplo (a tela mostra o resultado; nada vai ao AD).
// Devolve um diretório novo; ação desconhecida não muda nada.
export function applyAdAction(dir, userId, action, payload, now = Date.now(), cfg = AD_DEFAULT_CONFIG) {
  const at = new Date(now).toISOString();
  const moveTo = (u, ouLabel) => {
    const parts = ouLabel.split(" › ").reverse().map((p) => `OU=${escDn(p)}`).join(",");
    const dn = `CN=${escDn(u.name)},${parts},${cfg.baseDn}`;
    return { dn, ou: ouPath(dn) };
  };
  let groups = dir.groups;
  const users = dir.users.map((u) => {
    if (u.id !== userId) return u;
    const next = { ...u, changed: at };
    switch (action) {
      case "reset":
        next.pwdLastSet = at;
        next.mustChangePwd = !!payload?.mustChange;
        if (payload?.unlock) Object.assign(next, { lockedAt: null, badPwdCount: 0 });
        break;
      case "unlock": Object.assign(next, { lockedAt: null, badPwdCount: 0 }); break;
      case "disable":
        next.enabled = false;
        next.description = payload?.reason || next.description;
        if (payload?.move) {
          const dn = `CN=${escDn(next.name)},OU=Desabilitados,${cfg.usersOu}`;
          Object.assign(next, { dn, ou: ouPath(dn) });
        }
        break;
      case "enable": next.enabled = true; break;
      case "mustChange": next.mustChangePwd = true; break;
      case "neverExpires": next.pwdNeverExpires = !!payload; if (payload) next.mustChangePwd = false; break;
      case "expires": next.accountExpires = payload || null; break;
      case "move": Object.assign(next, moveTo(next, payload)); break;
      case "edit": {
        const clean = (v) => (String(v ?? "").trim() || null);
        Object.assign(next, { title: clean(payload.title), department: clean(payload.department), office: clean(payload.office), phone: clean(payload.phone), description: clean(payload.description) });
        break;
      }
      case "addGroup":
        if (!next.memberOf.includes(payload)) next.memberOf = [...next.memberOf, payload];
        groups = groups.map((g) => (g.id === payload && !g.members.includes(userId) ? { ...g, members: [...g.members, userId] } : g));
        break;
      case "removeGroup":
        next.memberOf = next.memberOf.filter((id) => id !== payload);
        groups = groups.map((g) => (g.id === payload ? { ...g, members: g.members.filter((m) => m !== userId) } : g));
        break;
      default: return u;
    }
    return next;
  });
  const ous = [...new Set([...dir.ous, ...users.map((u) => u.ou)])].sort((a, b) => a.localeCompare(b));
  return { users, groups, ous };
}
