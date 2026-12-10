import { describe, expect, it } from "vitest";
import {
  accountState, adUserMatches, adUserPasses, countByFilter, fileTime, generatePassword, loginLabel, ouPath, passwordOk,
  passwordProblems, stateBadges, uacFlags, uacOf, cnOf, fromAdUsers,
} from "./adModel";
import { applyAdAction, buildDirectory, fakeCpf } from "./adMock";

const NOW = Date.parse("2026-12-01T15:00:00Z");
const DAY = 86400000;
const base = {
  kind: "person", enabled: true, lockedAt: null, pwdLastSet: new Date(NOW - 10 * DAY).toISOString(), pwdNeverExpires: false,
  mustChangePwd: false, accountExpires: null, name: "Maria Souza", sam: "52601815906", mail: "maria.souza@orgao.gov.br",
  department: "GTI", title: "Analista", ou: "Usuarios › GTI",
};

describe("situação da conta", () => {
  it("conta normal fica sem selo", () => {
    expect(stateBadges(base, NOW)).toEqual([]);
  });
  it("senha vence depois de 90 dias, a não ser que nunca expire", () => {
    const old = { ...base, pwdLastSet: new Date(NOW - 91 * DAY).toISOString() };
    expect(accountState(old, NOW).pwdExpired).toBe(true);
    expect(accountState({ ...old, pwdNeverExpires: true }, NOW).pwdExpired).toBe(false);
    expect(accountState({ ...old, mustChangePwd: true }, NOW).pwdExpired).toBe(false);
  });
  it("desabilitada e bloqueada aparecem nessa ordem", () => {
    expect(stateBadges({ ...base, enabled: false, lockedAt: "2026-12-01T10:00:00Z" }, NOW).map((b) => b.key)).toEqual(["disabled", "locked"]);
  });
  it("conta com data de expiração passada", () => {
    expect(accountState({ ...base, accountExpires: new Date(NOW - DAY).toISOString() }, NOW).accountExpired).toBe(true);
  });
});

describe("busca e filtros", () => {
  it("acha por CPF com ou sem pontuação, nome sem acento e setor", () => {
    expect(adUserMatches(base, "526.018")).toBe(true);
    expect(adUserMatches(base, "52601815906")).toBe(true);
    expect(adUserMatches(base, "maria gti")).toBe(true);
    expect(adUserMatches(base, "joão")).toBe(false);
  });
  it("filtro, OU e contagem", () => {
    const users = [base, { ...base, enabled: false }, { ...base, kind: "service" }];
    expect(adUserPasses(users[1], { filter: "disabled" }, NOW)).toBe(true);
    expect(adUserPasses(base, { ou: "Usuarios › ASCOM" }, NOW)).toBe(false);
    expect(countByFilter(users, NOW)).toMatchObject({ all: 3, enabled: 2, disabled: 1, service: 1 });
  });
});

describe("senha nova", () => {
  const who = { sam: "52601815906", name: "Maria Souza" };
  it("segue a política do AD", () => {
    expect(passwordOk("Curta1!", who)).toBe(false);
    expect(passwordOk("semnumeroesimbolo", who)).toBe(false);
    expect(passwordOk("Maria@2026x", who)).toBe(false);
    expect(passwordOk("Ponte#Azul42", who)).toBe(true);
    expect(passwordProblems("", who).every((r) => !r.ok)).toBe(true);
  });
  it("a gerada sempre passa e não repete", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const a = generatePassword(14, rand);
    const b = generatePassword(14, rand);
    expect(a).toHaveLength(14);
    expect(passwordOk(a, who)).toBe(true);
    expect(a).not.toBe(b);
  });
});

describe("formatos do AD", () => {
  it("login CPF, caminho da OU e userAccountControl", () => {
    expect(loginLabel("52601815906")).toBe("526.018.159-06");
    expect(loginLabel("svc-hubgti")).toBe("svc-hubgti");
    expect(ouPath("CN=Maria,OU=GTI,OU=Usuarios,DC=orgao,DC=local")).toBe("Usuarios › GTI");
    expect(ouPath("CN=A\\, B,OU=PAC Leste,OU=Usuarios,DC=orgao,DC=local")).toBe("Usuarios › PAC Leste");
    expect(uacFlags(uacOf({ enabled: false, pwdNeverExpires: true }))).toEqual(["ACCOUNTDISABLE", "NORMAL_ACCOUNT", "DONT_EXPIRE_PASSWORD"]);
  });
  it("FILETIME sem perder precisão", () => {
    expect(fileTime("1601-01-01T00:00:00.000Z")).toBe("00000");
    expect(fileTime("2024-01-01T00:00:00.000Z")).toBe("133485408000000000");
    expect(fileTime(null)).toBe("0");
  });
});

describe("diretório de exemplo", () => {
  const hub = [
    { id: 1, name: "Ana Souza", cpf: "52601815906", role: "ADMIN", department: { name: "GTI" }, email: "ana@x.br" },
    { id: 2, name: "Bruno Lima", cpf: "15350946056", role: "CHEFE_SETOR", department: { name: "ASCOM" } },
    ...Array.from({ length: 10 }, (_, i) => ({ id: 10 + i, name: `Pessoa ${i}`, cpf: fakeCpf(() => ((i * 7 + 3) % 10) / 10 + 0.01), role: "USER", department: { name: i % 2 ? "ASCOM" : "GTI" } })),
  ];

  it("usa as pessoas do HUB com login = CPF e é sempre igual", () => {
    const a = buildDirectory(hub, NOW);
    expect(a.users.find((u) => u.hubUserId === 1).sam).toBe("52601815906");
    expect(JSON.stringify(buildDirectory(hub, NOW))).toBe(JSON.stringify(a));
  });

  it("tem pelo menos uma conta desabilitada, uma bloqueada e uma com senha vencida", () => {
    const { users } = buildDirectory(hub, NOW);
    expect(users.some((u) => !u.enabled && u.kind === "person")).toBe(true);
    expect(users.some((u) => u.lockedAt)).toBe(true);
    expect(users.some((u) => accountState(u, NOW).pwdExpired)).toBe(true);
  });

  it("sem pessoas do HUB, inventa nomes com CPF válido", () => {
    const { users } = buildDirectory([], NOW);
    expect(users.filter((u) => u.kind === "person").length).toBeGreaterThan(10);
    expect(users.filter((u) => u.kind === "person").every((u) => /^\d{11}$/.test(u.sam))).toBe(true);
  });

  it("grupo e memberOf andam juntos ao adicionar e tirar", () => {
    const dir = buildDirectory(hub, NOW);
    const user = dir.users.find((u) => u.hubUserId === 1);
    const group = dir.groups.find((g) => !g.members.includes(user.id));
    const added = applyAdAction(dir, user.id, "addGroup", group.id, NOW);
    expect(added.users.find((u) => u.id === user.id).memberOf).toContain(group.id);
    expect(added.groups.find((g) => g.id === group.id).members).toContain(user.id);
    const removed = applyAdAction(added, user.id, "removeGroup", group.id, NOW);
    expect(removed.groups.find((g) => g.id === group.id).members).not.toContain(user.id);
  });

  it("desabilitar move para Desabilitados; redefinir senha desbloqueia quando pedido", () => {
    const dir = buildDirectory(hub, NOW);
    const user = dir.users.find((u) => u.hubUserId === 2);
    const off = applyAdAction(dir, user.id, "disable", { reason: "Desligamento", move: true }, NOW).users.find((u) => u.id === user.id);
    expect(off.enabled).toBe(false);
    expect(off.ou).toBe("Usuarios › Desabilitados");
    const locked = { ...dir, users: dir.users.map((u) => (u.id === user.id ? { ...u, lockedAt: "2026-12-01T10:00:00Z", badPwdCount: 5 } : u)) };
    const reset = applyAdAction(locked, user.id, "reset", { mustChange: true, unlock: true }, NOW).users.find((u) => u.id === user.id);
    expect(reset).toMatchObject({ lockedAt: null, badPwdCount: 0, mustChangePwd: true, pwdLastSet: new Date(NOW).toISOString() });
  });
});

describe("conta de quem usa a demonstração", () => {
  it("fica sempre ativa e liberada, e as outras situações continuam aparecendo", () => {
    const hub = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: `Pessoa ${i}`, cpf: fakeCpf(() => ((i * 3 + 1) % 10) / 10 + 0.01), role: "USER", department: { name: "GTI" } }));
    const plain = buildDirectory(hub, NOW);
    for (const victim of plain.users.filter((u) => u.kind === "person" && (!u.enabled || u.lockedAt || u.mustChangePwd))) {
      const dir = buildDirectory(hub, NOW, victim.sam);
      const me = dir.users.find((u) => u.sam === victim.sam);
      expect(me).toMatchObject({ enabled: true, lockedAt: null, mustChangePwd: false });
      expect(me.ou).not.toContain("Desabilitados");
      expect(dir.users.some((u) => u.lockedAt)).toBe(true);
      expect(dir.users.some((u) => !u.enabled && u.kind === "person")).toBe(true);
    }
  });
});

describe("lista vinda do AD (modo ldaps)", () => {
  const ad = (over = {}) => ({
    ...base, id: "CN=Maria Souza,OU=GTI,OU=Usuarios,DC=orgao,DC=local", dn: "CN=Maria Souza,OU=GTI,OU=Usuarios,DC=orgao,DC=local",
    pwdExpired: false, pwdExpiresAt: null, uac: 512, manager: null, memberOf: [], ...over,
  });

  it("usa o vencimento de senha calculado pelo AD, não os 90 dias do exemplo", () => {
    const old = new Date(NOW - 200 * DAY).toISOString();
    expect(accountState(ad({ pwdLastSet: old }), NOW).pwdExpired).toBe(false);
    expect(accountState(ad({ pwdExpired: true }), NOW).pwdExpired).toBe(true);
    expect(accountState(ad({ pwdExpiresAt: "2027-01-30T10:00:00.000Z" }), NOW).pwdExpiresAt).toBe("2027-01-30T10:00:00.000Z");
    expect(uacOf(ad({ uac: 66050 }))).toBe(66050);
  });

  it("monta OU, grupos do memberOf, gestor e o vínculo com o HUB pelo CPF", () => {
    const chefe = ad({ id: "CN=Chefe,OU=GTI,OU=Usuarios,DC=orgao,DC=local", dn: "CN=Chefe,OU=GTI,OU=Usuarios,DC=orgao,DC=local", name: "Chefe", sam: "11144477735", memberOf: ["CN=GG-GTI,OU=Grupos,DC=orgao,DC=local"] });
    const maria = ad({ manager: chefe.dn, memberOf: ["CN=GG-GTI,OU=Grupos,DC=orgao,DC=local", "CN=VPN\\, externos,OU=Grupos,DC=orgao,DC=local"] });
    const svc = ad({ id: "CN=svc,OU=Servicos,DC=orgao,DC=local", dn: "CN=svc,OU=Servicos,DC=orgao,DC=local", name: "svc", sam: "svc", kind: "service", manager: "CN=Fora,DC=orgao,DC=local" });
    const dir = fromAdUsers([svc, maria, chefe], [{ id: 7, cpf: "526.018.159-06" }]);
    expect(dir.users.map((u) => u.name)).toEqual(["Chefe", "Maria Souza", "svc"]);
    const m = dir.users.find((u) => u.sam === "52601815906");
    expect(m).toMatchObject({ ou: "Usuarios › GTI", hubUserId: 7, managerId: chefe.id });
    expect(dir.users.find((u) => u.sam === "svc").managerId).toBeNull();
    expect(dir.groups.map((g) => [g.name, g.members.length])).toEqual([["GG-GTI", 2], ["VPN, externos", 1]]);
    expect(m.memberOf.every((id) => dir.groups.some((g) => g.id === id))).toBe(true);
    expect(dir.ous).toEqual(["Servicos", "Usuarios › GTI"]);
  });

  it("cnOf tira o nome do DN, com vírgula escapada", () => {
    expect(cnOf("CN=GG-GTI,OU=Grupos,DC=x")).toBe("GG-GTI");
    expect(cnOf("CN=Souza\\, Maria,OU=GTI,DC=x")).toBe("Souza, Maria");
  });
});
