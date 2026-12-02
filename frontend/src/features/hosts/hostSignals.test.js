import { describe, expect, it } from "vitest";
import { NOTIFY_DEFAULT, accessHistory, accessPeople, alertsOf, isNotifiable, hubUserForLogin, loginLabel, maintenanceOf, mitreUrl, personOf, signalsOf } from "./hostSignals";
import { HOSTS, ZABBIX_ALERTS } from "./hostMocks";

const byId = (id) => HOSTS.find((h) => h.id === id);

describe("manutenção", () => {
  it("só conta OS aberta ou em andamento", () => {
    expect(maintenanceOf({ maintenanceOs: { status: "ABERTA" } })).toBeTruthy();
    expect(maintenanceOf({ maintenanceOs: { status: "EM_ANDAMENTO" } })).toBeTruthy();
    expect(maintenanceOf({ maintenanceOs: { status: "CONCLUIDA" } })).toBeNull();
    expect(maintenanceOf({})).toBeNull();
  });
});

describe("Zabbix", () => {
  it("abertos primeiro, mais recente antes", () => {
    const src = { 1: [
      { status: "RESOLVED", at: "2026-11-30T10:00:00Z" },
      { status: "PROBLEM", at: "2026-11-29T10:00:00Z" },
      { status: "PROBLEM", at: "2026-11-30T09:00:00Z" },
    ] };
    expect(alertsOf(1, src).map((a) => a.at)).toEqual(["2026-11-30T09:00:00Z", "2026-11-29T10:00:00Z", "2026-11-30T10:00:00Z"]);
  });

  it("só resolvido não acende o aviso de segurança", () => {
    expect(signalsOf(byId(4), ZABBIX_ALERTS).open).toHaveLength(0);
    expect(signalsOf(byId(4), ZABBIX_ALERTS).alerts.length).toBeGreaterThan(0);
  });

  it("os dados de exemplo têm computadores com os dois sinais, com um só e sem nenhum", () => {
    const s = HOSTS.map((h) => signalsOf(h, ZABBIX_ALERTS));
    expect(s.some((x) => x.maintenance && x.open.length)).toBe(true);
    expect(s.some((x) => x.maintenance && !x.open.length)).toBe(true);
    expect(s.some((x) => !x.maintenance && x.open.length)).toBe(true);
    expect(s.some((x) => !x.maintenance && !x.open.length)).toBe(true);
  });

  it("monta o link do MITRE ATT&CK", () => {
    expect(mitreUrl("T1110")).toBe("https://attack.mitre.org/techniques/T1110/");
    expect(mitreUrl("T1059.001")).toBe("https://attack.mitre.org/techniques/T1059/001/");
    expect(mitreUrl("TA0006")).toBe("https://attack.mitre.org/tactics/TA0006/");
    expect(mitreUrl("x")).toBeNull();
  });
});

describe("histórico de acessos", () => {
  const users = [
    { id: 1, name: "Ana", department: { name: "RH" } },
    { id: 2, name: "Bruno", department: null },
    { id: 3, name: "Carla", department: { name: "GTI" } },
  ];
  const now = Date.parse("2026-11-30T14:00:00Z");

  it("é sempre o mesmo para o mesmo computador", () => {
    expect(accessHistory(byId(1), users, now)).toEqual(accessHistory(byId(1), users, now));
  });

  it("usa as pessoas do HUB GTI e vai do mais recente para o mais antigo", () => {
    const ev = accessHistory(byId(1), users, now);
    expect(ev.length).toBeGreaterThanOrEqual(10);
    expect(ev.every((e) => users.some((u) => u.id === e.user.id))).toBe(true);
    for (let i = 1; i < ev.length; i++) expect(ev[i].at < ev[i - 1].at).toBe(true);
  });

  it("não passa da última vez que o computador foi visto", () => {
    const offline = byId(11);
    const ev = accessHistory(offline, users, now);
    expect(Date.parse(ev[0].at)).toBeLessThanOrEqual(Date.parse(offline.lastSeen));
  });

  it("servidor só tem acesso remoto ou falha", () => {
    expect(accessHistory(byId(3), users, now).every((e) => e.kind === "RDP" || e.kind === "FAIL")).toBe(true);
  });

  it("sem a lista de pessoas, cai nos nomes de usuário da máquina", () => {
    const ev = accessHistory(byId(1), [], now);
    expect(ev.every((e) => e.user.id === null)).toBe(true);
  });

  it("resume quem acessou, sem contar senha incorreta", () => {
    const people = accessPeople([
      { at: "2026-11-30T10:00:00Z", kind: "LOGIN", user: users[0] },
      { at: "2026-11-30T11:00:00Z", kind: "UNLOCK", user: users[0] },
      { at: "2026-11-30T12:00:00Z", kind: "FAIL", user: users[1] },
      { at: "2026-11-30T09:00:00Z", kind: "RDP", user: users[2] },
    ]);
    expect(people.map((p) => [p.user.name, p.count, p.last])).toEqual([["Ana", 2, "2026-11-30T11:00:00Z"], ["Carla", 1, "2026-11-30T09:00:00Z"]]);
  });
});

describe("login do Windows → cadastro do HUB GTI", () => {
  const users = [{ id: 1, name: "Maria Souza", email: "Maria.Souza@orgao.gov.br" }, { id: 2, name: "Sem e-mail", email: null }];
  it("casa pelo começo do e-mail, sem diferenciar maiúsculas", () => {
    expect(hubUserForLogin("maria.souza", users)?.id).toBe(1);
    expect(hubUserForLogin("joao", users)).toBeNull();
    expect(hubUserForLogin(null, users)).toBeNull();
    expect(hubUserForLogin("maria.souza", undefined)).toBeNull();
  });
});

describe("quem está no computador", () => {
  it("usa o cadastro casado pelo servidor e, sem ele, o e-mail", () => {
    const users = [{ id: 9, name: "Pelo e-mail", email: "ana@x.br" }];
    expect(personOf({ user: "12345678901", hubUser: { id: 1, name: "Pelo CPF" } }, users).name).toBe("Pelo CPF");
    expect(personOf({ user: "ana", hubUser: null }, users).id).toBe(9);
    expect(personOf({ user: "12345678901", hubUser: null }, users)).toBeNull();
  });
  it("mascara o login que é CPF", () => {
    expect(loginLabel("52601815906")).toBe("526.018.159-06");
    expect(loginLabel("maria.souza")).toBe("maria.souza");
    expect(loginLabel(null)).toBeNull();
  });
});

describe("aviso de problema no mapa (pisca até ser visto)", () => {
  const host = { id: 7 };
  const problems = { 7: [
    { eventId: "1", severity: 5, security: false },
    { eventId: "2", severity: 3, security: true },
    { eventId: "3", severity: 3, security: false },
    { eventId: "4", severity: 2, security: true },
  ] };

  it("pede aviso conforme a severidade, com limite próprio para segurança", () => {
    expect(isNotifiable({ severity: 4, security: false })).toBe(true);
    expect(isNotifiable({ severity: 3, security: false })).toBe(false);
    expect(isNotifiable({ severity: 3, security: true })).toBe(true);
    expect(isNotifiable({ severity: 2, security: true }, { minSeverity: 4, securityMinSeverity: 2 })).toBe(true);
  });

  it("pisca enquanto houver aviso não visto; depois fica só o sinal", () => {
    const s = signalsOf(host, {}, { problems, notify: NOTIFY_DEFAULT, seen: new Set() });
    expect(s.problems).toHaveLength(4);
    expect(s.flagged.map((p) => p.eventId)).toEqual(["1", "2"]);
    expect(s.blink).toBe(true);
    expect(s.worstFlagged).toBe(5);

    const seen = signalsOf(host, {}, { problems, notify: NOTIFY_DEFAULT, seen: new Set(["1", "2"]) });
    expect(seen.blink).toBe(false);
    expect(seen.flagged).toHaveLength(2);
  });

  it("com o piscar desligado, mantém o sinal; sem problemas, nada", () => {
    const off = signalsOf(host, {}, { problems, notify: { ...NOTIFY_DEFAULT, blink: false }, seen: new Set() });
    expect(off.blink).toBe(false);
    expect(off.flagged).toHaveLength(2);
    expect(signalsOf({ id: 8 }, {}, { problems }).flagged).toEqual([]);
    expect(signalsOf(host, {}).problems).toEqual([]);
  });
});
