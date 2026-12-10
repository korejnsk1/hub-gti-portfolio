import { describe, it, expect, beforeEach, afterAll } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { getApp, authFor } from "./helpers.js";
import { USERS } from "./setup.js";
import { adBindError, adBindLogin, fileTimeToIso, generalizedToIso, mapAdUser, ouCounts, parentDn, userKind } from "../src/utils/adDirectory.js";
import { closeAllAdSessions, setAdClientFactory } from "../src/utils/adSessions.js";

const req = () => supertest(getApp());
const ADMIN_CPF = USERS.admin.cpf;
const ft = (iso) => String(BigInt(Date.parse(iso)) * 10000n + 116444736000000000n);

const ENTRY = {
  dn: "CN=Maria Souza,OU=GTI,OU=Usuarios,DC=orgao,DC=local",
  sAMAccountName: "52601815906",
  userPrincipalName: "52601815906@orgao.local",
  displayName: "Maria Souza",
  cn: "Maria Souza",
  mail: "maria@orgao.gov.br",
  department: "GTI",
  userAccountControl: "514",
  "msDS-User-Account-Control-Computed": "16",
  lockoutTime: ft("2026-12-01T12:00:00Z"),
  pwdLastSet: ft("2026-11-01T10:00:00Z"),
  "msDS-UserPasswordExpiryTimeComputed": ft("2027-01-30T10:00:00Z"),
  accountExpires: "9223372036854775807",
  lastLogonTimestamp: ft("2026-12-08T14:30:00Z"),
  whenCreated: "20240131153000.0Z",
  memberOf: ["CN=GG-GTI,OU=Grupos,DC=orgao,DC=local", "CN=VPN,OU=Grupos,DC=orgao,DC=local"],
  badPwdCount: "5",
};

describe("Conversões do AD (utils/adDirectory.js)", () => {
  it("converte FILETIME e GeneralizedTime; 0 e 'nunca' viram null", () => {
    expect(fileTimeToIso(ft("2026-12-08T14:30:00Z"))).toBe("2026-12-08T14:30:00.000Z");
    expect(fileTimeToIso("0")).toBeNull();
    expect(fileTimeToIso("9223372036854775807")).toBeNull();
    expect(fileTimeToIso(undefined)).toBeNull();
    expect(generalizedToIso("20240131153000.0Z")).toBe("2024-01-31T15:30:00.000Z");
  });

  it("monta a conta no formato da tela", () => {
    const u = mapAdUser(ENTRY);
    expect(u).toMatchObject({
      id: ENTRY.dn, kind: "person", sam: "52601815906", name: "Maria Souza", enabled: false,
      lockedAt: "2026-12-01T12:00:00.000Z", badPwdCount: 5, pwdNeverExpires: false, mustChangePwd: false,
      pwdExpiresAt: "2027-01-30T10:00:00.000Z", pwdExpired: false, accountExpires: null,
      lastLogon: "2026-12-08T14:30:00.000Z", created: "2024-01-31T15:30:00.000Z", uac: 514,
    });
    expect(u.memberOf).toHaveLength(2);
    expect(u.raw.accountExpires).toBe("9223372036854775807");
  });

  it("senha zerada = trocar no logon; atributo de um valor só vira lista em memberOf", () => {
    const u = mapAdUser({ ...ENTRY, pwdLastSet: "0", userAccountControl: "512", "msDS-User-Account-Control-Computed": "0", memberOf: "CN=X,DC=orgao,DC=local" });
    expect(u).toMatchObject({ enabled: true, lockedAt: null, mustChangePwd: true, pwdLastSet: null });
    expect(u.memberOf).toEqual(["CN=X,DC=orgao,DC=local"]);
  });

  it("separa pessoa, serviço e conta interna", () => {
    expect(userKind({ sam: "52601815906" })).toBe("person");
    expect(userKind({ sam: "svc-zabbix", pwdNeverExpires: true })).toBe("service");
    expect(userKind({ sam: "recepcao" })).toBe("person");
    expect(userKind({ sam: "Administrator", critical: true })).toBe("builtin");
  });

  it("OU de cada conta, com vírgula escapada no nome", () => {
    expect(parentDn("CN=Silva\\, Ana,OU=GTI,DC=orgao,DC=local")).toBe("OU=GTI,DC=orgao,DC=local");
    const users = [
      { id: "CN=A,OU=GTI,DC=x", kind: "person" }, { id: "CN=B,OU=GTI,DC=x", kind: "person" },
      { id: "CN=C,OU=RH,DC=x", kind: "person" }, { id: "CN=svc,CN=Users,DC=x", kind: "service" },
    ];
    expect(ouCounts(users)).toEqual([{ dn: "OU=GTI,DC=x", count: 2 }, { dn: "OU=RH,DC=x", count: 1 }]);
  });

  it("login do bind: só os dígitos do CPF no domínio DNS tirado do base DN", () => {
    expect(adBindLogin({ baseDn: "DC=orgao,DC=local", netbios: "X" }, "083.016.613-05")).toBe("08301661305@orgao.local");
    expect(adBindLogin({ baseDn: "dc=orgao, dc=am, dc=gov, dc=br", netbios: "X" }, "08301661305")).toBe("08301661305@orgao.gov.br");
    expect(adBindLogin({ baseDn: "", netbios: "ORGAO" }, " 083.016.613-05 ")).toBe("ORGAO\\08301661305");
  });

  it("traduz os motivos do bind do AD", () => {
    const e = (data) => Object.assign(new Error(`80090308: LdapErr: DSID-0C09044E, comment: AcceptSecurityContext error, data ${data}, v4563`), { code: 49 });
    expect(adBindError(e("52e"))).toMatchObject({ status: 400, code: "AD_BAD_CREDENTIALS", error: "Senha do AD incorreta" });
    expect(adBindError(e("775")).error).toContain("bloqueada");
    expect(adBindError(e("773")).error).toContain("troque");
    expect(adBindError(new Error("connect ECONNREFUSED 10.0.0.1:636"))).toMatchObject({ status: 502, code: "AD_UNREACHABLE" });
    expect(adBindError(new Error("self-signed certificate in certificate chain"))).toMatchObject({ code: "AD_TLS_CA" });
    expect(adBindError(Object.assign(new Error("getaddrinfo ENOTFOUND SRVAD01.orgao.local"), { code: "ENOTFOUND" }), "SRVAD01.orgao.local"))
      .toMatchObject({ code: "AD_DNS", error: expect.stringContaining("IP do controlador") });
    expect(adBindError(Object.assign(new Error("Hostname/IP does not match certificate's altnames: Host: orgao.local. is not in the cert's altnames: othername:<unsupported>, DNS:SRVAD01.orgao.local"), { code: "ERR_TLS_CERT_ALTNAME_INVALID" }), "orgao.local"))
      .toMatchObject({ code: "AD_TLS_NAME", error: expect.stringContaining("ldaps://SRVAD01.orgao.local:636") });
  });
});

// Cliente LDAP falso: só a senha "certa" entra
const calls = [];
const fake = { missingOu: null, policyFail: false, target: null };
class FakeClient {
  constructor(opts) { this.opts = opts; this.isBound = false; }
  async bind(dn, pw) {
    calls.push({ bind: dn });
    if (pw !== "certa") throw Object.assign(new Error("AcceptSecurityContext error, data 52e, v4563"), { code: 49 });
    this.isBound = true;
  }
  async search(base, opts) {
    calls.push({ search: base, scope: opts.scope });
    if (opts.scope === "base") return { searchEntries: base && fake.target ? [fake.target] : [] };
    if (fake.missingOu && base === fake.missingOu) throw Object.assign(new Error("0000208D: NameErr: DSID-03100241, problem 2001 (NO_OBJECT)"), { code: 32 });
    if (opts.sizeLimit === 1) return { searchEntries: [{ dn: "CN=Admin Teste,OU=GTI,OU=Usuarios,DC=orgao,DC=local", displayName: "Admin Teste" }] };
    return { searchEntries: [ENTRY] };
  }
  async modify(dn, changes) {
    const list = (Array.isArray(changes) ? changes : [changes]).map((c) => ({ type: c.modification.type, value: c.modification.values[0] }));
    calls.push({ modify: dn, changes: list });
    if (fake.policyFail && list.some((c) => c.type === "unicodePwd")) throw Object.assign(new Error("0000052D: Constraint violation"), { code: 19 });
  }
  async unbind() { this.isBound = false; }
}

const adminId = async () => (await prisma.user.findFirst({ where: { role: "ADMIN", name: "Admin Teste" }, select: { id: true } })).id;

async function setFlags(mode = "ldaps", allowed = null) {
  const ids = allowed ?? [await adminId()];
  for (const [key, value] of [["HOSTS_ENABLED", "true"], ["AD_MODE", mode], ["AD_ALLOWED_USERS", JSON.stringify(ids)]]) {
    await prisma.configFlag.upsert({ where: { key }, update: { value }, create: { key, value } });
  }
}

describe("Sessão do Gerenciamento AD (modo ldaps)", () => {
  beforeEach(async () => {
    calls.length = 0;
    fake.missingOu = null;
    fake.policyFail = false;
    fake.target = null;
    setAdClientFactory((opts) => new FakeClient(opts));
    await closeAllAdSessions();
    await prisma.configFlag.deleteMany({ where: { key: { in: ["HOSTS_ENABLED", "AD_MODE", "AD_ALLOWED_USERS"] } } });
    await prisma.auditLog.deleteMany({ where: { action: { in: ["AD_LOGIN", "AD_PASSWORD_RESET", "AD_ACCOUNT_STATE", "AD_ACCESS"] } } });
  });
  afterAll(() => setAdClientFactory(null));

  it("entra só com a senha: o login é o CPF do cadastro e o navegador não escolhe a conta", async () => {
    await setFlags();
    const auth = await authFor("admin");
    expect((await req().post("/api/ad/session").set(auth).send({ password: "certa", login: "11111111111" })).status).toBe(400);
    const digits = ADMIN_CPF.replace(/\D/g, "");
    const masked = `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
    await prisma.user.updateMany({ where: { cpf: digits }, data: { cpf: masked } });
    const r = await req().post("/api/ad/session").set(auth).send({ password: "certa" });
    expect(r.status).toBe(200);
    expect(calls[0]).toEqual({ bind: `${digits}@orgao.local` });
    expect(r.body.account).toMatchObject({ sam: ADMIN_CPF, name: "Admin Teste" });
    expect(r.body.token).toMatch(/^[\w-]{40,}$/);
    expect(JSON.stringify(r.body)).not.toContain("certa");

    const list = await req().get("/api/ad/users").set({ ...auth, "X-AD-Session": r.body.token });
    expect(list.status).toBe(200);
    expect(list.body.users[0]).toMatchObject({ sam: "52601815906", enabled: false });
    expect(calls.at(-1)).toMatchObject({ search: "OU=Usuarios,DC=orgao,DC=local", scope: "sub" });

    const logs = await prisma.auditLog.findMany({ where: { action: "AD_LOGIN" } });
    expect(logs).toHaveLength(1);
    expect(logs[0].details).toContain(`${digits}@orgao.local`);
  });

  it("senha errada ou vazia não abre sessão (vazia nem chega ao AD)", async () => {
    await setFlags();
    const auth = await authFor("admin");
    expect((await req().post("/api/ad/session").set(auth).send({ password: "" })).status).toBe(400);
    expect(calls).toHaveLength(0);
    const r = await req().post("/api/ad/session").set(auth).send({ password: "errada" });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "AD_BAD_CREDENTIALS", error: "Senha do AD incorreta" });
    const logs = await prisma.auditLog.findMany({ where: { action: "AD_LOGIN" } });
    expect(logs[0].details).toContain("falha");
  });

  it("OU de usuários que não existe: lista o domínio inteiro e diz em que OUs estão as contas", async () => {
    await setFlags();
    fake.missingOu = "OU=Usuarios,DC=orgao,DC=local";
    const auth = await authFor("admin");
    const { body } = await req().post("/api/ad/session").set(auth).send({ password: "certa" });
    const list = await req().get("/api/ad/users").set({ ...auth, "X-AD-Session": body.token });
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ ouMissing: "OU=Usuarios,DC=orgao,DC=local", searchedIn: "DC=orgao,DC=local" });
    expect(list.body.ous).toEqual([{ dn: "OU=GTI,OU=Usuarios,DC=orgao,DC=local", count: 1 }]);
    expect(list.body.users).toHaveLength(1);
    expect(calls.at(-1)).toMatchObject({ search: "DC=orgao,DC=local", scope: "sub" });
  });

  it("redefine a senha de outra conta no AD, com troca no logon, e audita sem a senha", async () => {
    await setFlags();
    const auth = await authFor("admin");
    const { body } = await req().post("/api/ad/session").set(auth).send({ password: "certa" });
    const h = { ...auth, "X-AD-Session": body.token };
    fake.target = { dn: ENTRY.dn, sAMAccountName: "52601815906", displayName: "Maria Souza" };

    const r = await req().post("/api/ad/users/reset-password").set(h).send({ dn: ENTRY.dn, password: "Nova@Senha2026", mustChange: true, unlock: true });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ sam: "52601815906", name: "Maria Souza", mustChange: true, unlock: true });
    const mods = calls.filter((c) => c.modify);
    expect(mods[0].changes[0].type).toBe("unicodePwd");
    expect(Buffer.from(mods[0].changes[0].value).toString("utf16le")).toBe('"Nova@Senha2026"');
    expect(mods[1].changes).toEqual([{ type: "pwdLastSet", value: "0" }, { type: "lockoutTime", value: "0" }]);

    const logs = await prisma.auditLog.findMany({ where: { action: "AD_PASSWORD_RESET" } });
    expect(logs).toHaveLength(1);
    expect(logs[0].details).toContain("Maria Souza");
    expect(JSON.stringify(logs)).not.toContain("Nova@Senha2026");
  });

  it("redefinir senha: recusa fora da base, a própria conta, campo a mais e senha fora da política", async () => {
    await setFlags();
    const auth = await authFor("admin");
    const { body } = await req().post("/api/ad/session").set(auth).send({ password: "certa" });
    const h = { ...auth, "X-AD-Session": body.token };
    const send = (b) => req().post("/api/ad/users/reset-password").set(h).send(b);

    expect((await send({ dn: "CN=X,DC=outro,DC=local", password: "Nova@Senha2026" })).body.code).toBe("AD_OUT_OF_BASE");
    expect((await send({ dn: ENTRY.dn, password: "Nova@Senha2026", sam: "x" })).status).toBe(400);
    fake.target = { dn: "CN=Admin Teste,OU=GTI,DC=orgao,DC=local", sAMAccountName: ADMIN_CPF, displayName: "Admin Teste" };
    expect((await send({ dn: fake.target.dn, password: "Nova@Senha2026" })).body.code).toBe("AD_SELF");
    fake.target = { dn: ENTRY.dn, sAMAccountName: "52601815906", displayName: "Maria Souza" };
    fake.policyFail = true;
    const bad = await send({ dn: ENTRY.dn, password: "fraca" });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("AD_PASSWORD_POLICY");
    expect(calls.filter((c) => c.modify)).toHaveLength(1);
    expect((await req().post("/api/ad/users/reset-password").set(auth).send({ dn: ENTRY.dn, password: "x" })).body.code).toBe("AD_SESSION_EXPIRED");
  });

  it("desativar exige motivo e DESATIVAR digitado; só mexe no bit de conta desativada e audita", async () => {
    await setFlags();
    const auth = await authFor("admin");
    const { body } = await req().post("/api/ad/session").set(auth).send({ password: "certa" });
    const send = (b) => req().post("/api/ad/users/account-state").set({ ...auth, "X-AD-Session": body.token }).send(b);
    fake.target = { dn: ENTRY.dn, sAMAccountName: "52601815906", displayName: "Maria Souza", userAccountControl: "66048" };

    expect((await send({ dn: ENTRY.dn, enabled: false, confirm: "DESATIVAR" })).body.code).toBe("AD_REASON");
    expect((await send({ dn: ENTRY.dn, enabled: false, reason: "Desligamento", confirm: "sim" })).body.code).toBe("AD_CONFIRM");
    expect(calls.filter((c) => c.modify)).toHaveLength(0);

    const off = await send({ dn: ENTRY.dn, enabled: false, reason: "Desligamento", confirm: "desativar" });
    expect(off.status).toBe(200);
    expect(off.body).toMatchObject({ enabled: false, changed: true, name: "Maria Souza" });
    expect(calls.filter((c) => c.modify).at(-1).changes).toEqual([{ type: "userAccountControl", value: String(66048 | 2) }]);

    fake.target = { ...fake.target, userAccountControl: String(66048 | 2) };
    const on = await send({ dn: ENTRY.dn, enabled: true });
    expect(on.body).toMatchObject({ enabled: true, changed: true });
    expect(calls.filter((c) => c.modify).at(-1).changes).toEqual([{ type: "userAccountControl", value: "66048" }]);

    const logs = await prisma.auditLog.findMany({ where: { action: "AD_ACCOUNT_STATE" }, orderBy: { id: "asc" } });
    expect(logs.map((l) => l.details)).toEqual([
      expect.stringContaining("desativada por") , expect.stringContaining("reativada por"),
    ]);
    expect(logs[0].details).toContain("motivo: Desligamento");
  });

  it("desativar: recusa a própria conta e conta interna do Windows", async () => {
    await setFlags();
    const auth = await authFor("admin");
    const { body } = await req().post("/api/ad/session").set(auth).send({ password: "certa" });
    const send = (b) => req().post("/api/ad/users/account-state").set({ ...auth, "X-AD-Session": body.token }).send(b);
    const ok = { enabled: false, reason: "Teste de recusa", confirm: "DESATIVAR" };
    fake.target = { dn: "CN=Admin Teste,OU=GTI,DC=orgao,DC=local", sAMAccountName: ADMIN_CPF, userAccountControl: "512" };
    expect((await send({ dn: fake.target.dn, ...ok })).body.code).toBe("AD_SELF");
    fake.target = { dn: "CN=Administrator,CN=Users,DC=orgao,DC=local", sAMAccountName: "Administrator", userAccountControl: "512", isCriticalSystemObject: "TRUE" };
    expect((await send({ dn: fake.target.dn, ...ok })).body.code).toBe("AD_PROTECTED");
    expect(calls.filter((c) => c.modify)).toHaveLength(0);
  });

  it("lista de acesso: fora dela não entra (lista vazia = ninguém) e sair dela derruba a sessão aberta", async () => {
    await setFlags("ldaps", []);
    const auth = await authFor("admin");
    const denied = await req().post("/api/ad/session").set(auth).send({ password: "certa" });
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe("AD_NOT_ALLOWED");
    expect(calls.filter((c) => c.bind)).toHaveLength(0);
    expect((await req().get("/api/admin/ad").set(auth)).body).toMatchObject({ canEnter: false, access: { userIds: [] } });

    const id = await adminId();
    const put = await req().put("/api/admin/ad/access").set(auth).send({ userIds: [id] });
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({ canEnter: true, access: { userIds: [id], users: [{ id, usable: true }] } });
    const { body } = await req().post("/api/ad/session").set(auth).send({ password: "certa" });
    const h = { ...auth, "X-AD-Session": body.token };
    expect((await req().get("/api/ad/users").set(h)).status).toBe(200);

    expect((await req().put("/api/admin/ad/access").set(auth).send({ userIds: [] })).status).toBe(200);
    expect((await req().get("/api/ad/users").set(h)).body.code).toBe("AD_NOT_ALLOWED");
    await req().put("/api/admin/ad/access").set(auth).send({ userIds: [id] });
    expect((await req().get("/api/ad/users").set(h)).body.code).toBe("AD_SESSION_EXPIRED");

    const logs = await prisma.auditLog.findMany({ where: { action: "AD_ACCESS" }, orderBy: { id: "asc" } });
    expect(logs.map((l) => l.details)).toEqual([
      expect.stringContaining("liberado para Admin Teste"), expect.stringContaining("retirado de Admin Teste"), expect.stringContaining("liberado para Admin Teste"),
    ]);
  });

  it("lista de acesso: só administradores ativos e só o ADMIN muda a lista", async () => {
    await setFlags();
    const tech = await prisma.user.findFirst({ where: { role: "TECHNICIAN" }, select: { id: true } });
    const auth = await authFor("admin");
    const r = await req().put("/api/admin/ad/access").set(auth).send({ userIds: [tech.id] });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "AD_ACCESS_INVALID", invalid: [tech.id] });
    expect((await req().put("/api/admin/ad/access").set(await authFor("tech")).send({ userIds: [] })).status).toBe(403);
    expect((await req().put("/api/admin/ad/access").set(auth).send({ userIds: [1], extra: true })).status).toBe(400);
  });

  it("sem sessão, com token de outra pessoa ou depois de sair, a listagem pede login de novo", async () => {
    await setFlags();
    const auth = await authFor("admin");
    expect((await req().get("/api/ad/users").set(auth)).body.code).toBe("AD_SESSION_EXPIRED");
    const { body } = await req().post("/api/ad/session").set(auth).send({ password: "certa" });
    expect((await req().get("/api/ad/session").set({ ...auth, "X-AD-Session": body.token })).status).toBe(200);
    expect((await req().delete("/api/ad/session").set({ ...auth, "X-AD-Session": body.token })).status).toBe(204);
    const r = await req().get("/api/ad/users").set({ ...auth, "X-AD-Session": body.token });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("AD_SESSION_EXPIRED");
  });

  it("salvar a configuração do AD derruba as sessões abertas", async () => {
    await setFlags();
    const auth = await authFor("admin");
    const { body } = await req().post("/api/ad/session").set(auth).send({ password: "certa" });
    expect((await req().put("/api/admin/ad").set(auth).send({ idleMin: 30 })).status).toBe(200);
    expect((await req().get("/api/ad/users").set({ ...auth, "X-AD-Session": body.token })).body.code).toBe("AD_SESSION_EXPIRED");
  });

  it("no modo de demonstração, com Hosts desligado ou fora do ADMIN não há sessão real", async () => {
    const auth = await authFor("admin");
    expect((await req().post("/api/ad/session").set(auth).send({ password: "certa" })).body.code).toBe("HOSTS_DISABLED");
    await setFlags("mock");
    expect((await req().post("/api/ad/session").set(auth).send({ password: "certa" })).body.code).toBe("AD_MOCK");
    await setFlags();
    expect((await req().post("/api/ad/session").set(await authFor("tech")).send({ password: "certa" })).status).toBe(403);
    expect(calls).toHaveLength(0);
  });
});
