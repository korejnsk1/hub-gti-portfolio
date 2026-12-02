import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ExternalLink, KeyRound, Network, PlugZap, RefreshCw, Router, Save, Server, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { Spinner } from "./ui";
import SwitchRow from "./SwitchRow";
import { HOSTS_FLAG_KEY, setHostsModuleEnabled } from "../features/hosts/hostsModule";
import { setAdConfig } from "../features/hosts/ad/adConfig";

function Section({ icon: Icon, title, children, disabled }) {
  return (
    <section className={`card space-y-4 p-5 ${disabled ? "opacity-60" : ""}`} aria-disabled={disabled || undefined}>
      <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-700 dark:text-gray-200">
        <Icon size={15} className="text-slate-400 dark:text-gray-500" /> {title}
      </h2>
      {children}
    </section>
  );
}

function Field({ id, label, type = "text", placeholder, mono, value, onChange, disabled, hint }) {
  return (
    <div className="space-y-1">
      <label className="field-label" htmlFor={id}>{label}</label>
      <input id={id} type={type} disabled={disabled} placeholder={placeholder} autoComplete="off" value={value ?? ""} onChange={(e) => onChange?.(e.target.value)}
        className={`field-input ${disabled ? "cursor-not-allowed" : ""} ${mono ? "font-mono text-xs" : ""}`} />
      {hint && <p className="text-[11px] text-slate-400 dark:text-gray-500">{hint}</p>}
    </div>
  );
}

const SEVERITIES = [[1, "Informação"], [2, "Atenção"], [3, "Média"], [4, "Alta"], [5, "Desastre"]];
const NOTIFY_FALLBACK = { blink: true, minSeverity: 4, securityMinSeverity: 3 };
const sameNotify = (a, b) => a.blink === b.blink && a.minSeverity === b.minSeverity && a.securityMinSeverity === b.securityMinSeverity;

function SeveritySelect({ id, label, value, onChange, disabled }) {
  return (
    <div className="space-y-1">
      <label className="field-label" htmlFor={id}>{label}</label>
      <select id={id} className="field-input" value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
        {SEVERITIES.map(([v, l]) => <option key={v} value={v}>{l} ou pior</option>)}
      </select>
    </div>
  );
}

const toGroups = (text) => text.split(",").map((g) => g.trim()).filter(Boolean);

function ZabbixSection() {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [test, setTest] = useState(null);

  const fill = (s) => {
    setSaved(s);
    setDraft({
      url: s.url, token: "", groups: s.groups.join(", "), switchGroups: (s.switchGroups ?? []).join(", "), interval: s.interval,
      notify: { ...NOTIFY_FALLBACK, ...s.notify },
    });
  };

  useEffect(() => {
    api.get("/admin/zabbix").then((r) => fill(r.data)).catch(() => setMsg({ type: "error", text: "Erro ao carregar a configuração do Zabbix" }));
  }, []);

  if (!draft) {
    return (
      <Section icon={ShieldCheck} title="Zabbix">
        {msg.text ? <p className="text-sm text-red-600 dark:text-red-400">{msg.text}</p> : <div className="flex justify-center py-6"><Spinner className="h-6 w-6" /></div>}
      </Section>
    );
  }

  const set = (k) => (v) => { setDraft((d) => ({ ...d, [k]: v })); setMsg({ type: "", text: "" }); };
  const payload = () => ({
    url: draft.url.trim(), token: draft.token.trim(), groups: toGroups(draft.groups), switchGroups: toGroups(draft.switchGroups),
    interval: Number(draft.interval), notify: draft.notify,
  });
  const dirty = draft.token.trim() !== "" || draft.url.trim() !== saved.url || toGroups(draft.groups).join(",") !== saved.groups.join(",") || Number(draft.interval) !== saved.interval
    || toGroups(draft.switchGroups).join(",") !== (saved.switchGroups ?? []).join(",")
    || !sameNotify(draft.notify, { ...NOTIFY_FALLBACK, ...saved.notify });
  const setNotify = (k) => (v) => set("notify")({ ...draft.notify, [k]: v });

  async function run(kind, fn) {
    setBusy(kind);
    setMsg({ type: "", text: "" });
    try {
      await fn();
    } catch (ex) {
      setMsg({ type: "error", text: ex.response?.data?.error || "Erro ao falar com o servidor" });
    } finally {
      setBusy("");
    }
  }

  const save = () => run("save", async () => {
    const r = await api.put("/admin/zabbix", payload());
    fill(r.data);
    setMsg({ type: "ok", text: "Configuração salva" });
  });

  const runTest = () => run("test", async () => {
    setTest(null);
    const r = await api.post("/admin/zabbix/test", payload());
    setTest(r.data);
  });

  return (
    <Section icon={ShieldCheck} title="Zabbix">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="zbx-url" label="URL da API" placeholder="http://10.0.4.98:8080/api_jsonrpc.php" mono value={draft.url} onChange={set("url")}
          hint="Use o IP quando o nome do servidor não resolver dentro do Docker." />
        <Field id="zbx-token" label="Token de API" type="password" mono value={draft.token} onChange={set("token")}
          placeholder={saved.tokenSet ? "•••••••• (definido; deixe vazio para manter)" : "Usuários › Tokens da API no Zabbix"}
          hint="De um usuário só de leitura: hostgroup.get, host.get, item.get, problem.get e trigger.get." />
        <Field id="zbx-group" label="Grupos de hosts" placeholder="PCs" value={draft.groups} onChange={set("groups")} hint="Separe vários por vírgula." />
        <div className="space-y-1">
          <label className="field-label" htmlFor="zbx-interval">Atualizar a cada</label>
          <select id="zbx-interval" className="field-input" value={draft.interval} onChange={(e) => set("interval")(Number(e.target.value))}>
            {saved.intervals.map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </div>
        <Field id="zbx-switch-group" label="Grupos de switches" placeholder="Switches" value={draft.switchGroups} onChange={set("switchGroups")}
          hint='Switches com o template "HUB - Switch MAC table by SNMP" (docs/zabbix) ou lidos pela web (abaixo). Cada computador vai para a bolha do switch em que está ligado. Vazio = sem switches.' />
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-gray-700">
        <SwitchRow
          title="Avisar problemas no mapa"
          description="O computador pisca na aba Hosts até alguém abrir e ver o problema; depois fica com o sinal até o problema ser resolvido no Zabbix. Cada pessoa vê piscar o que ela ainda não abriu."
          checked={draft.notify.blink}
          onChange={setNotify("blink")}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <SeveritySelect id="zbx-notify-min" label="Problemas em geral" value={draft.notify.minSeverity} onChange={setNotify("minSeverity")} />
          <SeveritySelect id="zbx-notify-sec" label="Avisos de segurança" value={draft.notify.securityMinSeverity} onChange={setNotify("securityMinSeverity")} />
        </div>
        <p className="text-[11px] text-slate-400 dark:text-gray-500">
          Os problemas abaixo do limite continuam na aba Problemas de cada computador, sem sinal no mapa. Com o aviso desligado, o sinal fica, mas nada pisca.
        </p>
      </div>

      {test && (
        <div role="status" className="flex gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:ring-emerald-800">
          <CheckCircle2 size={14} className="mt-px shrink-0" />
          <span>
            Conectado ao Zabbix {test.version}: {test.hosts} hosts em {test.groups.map((g) => `${g.name} (${g.hosts})`).join(", ") || "nenhum grupo"}.
            {test.missing.length > 0 && <span className="font-semibold text-amber-700 dark:text-amber-300"> Grupo não encontrado: {test.missing.join(", ")}.</span>}
            {test.switches != null && <> {test.switches} switch{test.switches === 1 ? "" : "es"}.</>}
            {test.missingSwitchGroups?.length > 0 && <span className="font-semibold text-amber-700 dark:text-amber-300"> Grupo de switches não encontrado: {test.missingSwitchGroups.join(", ")}.</span>}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {msg.text && <span role="status" className={`mr-auto text-xs ${msg.type === "error" ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>{msg.text}</span>}
        <button type="button" onClick={runTest} disabled={!!busy || !draft.url.trim() || (!saved.tokenSet && !draft.token.trim())} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
          {busy === "test" ? <Spinner className="h-3.5 w-3.5" /> : <PlugZap size={13} />} Testar conexão
        </button>
        <button type="button" onClick={save} disabled={!!busy || !dirty} className="btn-primary px-3 py-1.5 text-xs disabled:opacity-40">
          {busy === "save" ? <Spinner className="h-3.5 w-3.5" /> : <Save size={13} />} Salvar
        </button>
      </div>
    </Section>
  );
}

export default function ZabbixAdSettings() {
  const [enabled, setEnabled] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/admin/config-flags")
      .then((r) => setEnabled(r.data[HOSTS_FLAG_KEY] === "true"))
      .catch(() => setErr("Erro ao carregar a configuração"));
  }, []);

  // Salva na hora: é um liga/desliga só, sem rascunho
  async function toggle(on) {
    setErr("");
    setSaving(true);
    try {
      await api.put("/admin/config-flags", { [HOSTS_FLAG_KEY]: String(on) });
      setEnabled(on);
      setHostsModuleEnabled(on);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  if (enabled === null && !err) {
    return <div className="flex items-center justify-center py-16"><Spinner className="h-8 w-8" /></div>;
  }

  return (
    <div className="space-y-5">
      <Section icon={Network} title="Módulo Hosts">
        <SwitchRow
          title="Mapa de hosts"
          description="Mostra para os administradores a aba Hosts, com os computadores da rede vindos do Zabbix, os grupos e os avisos de segurança."
          checked={!!enabled}
          onChange={(on) => { if (!saving) toggle(on); }}
        />
        <div className="flex min-h-[1.25rem] items-center justify-between gap-3 text-xs">
          <span role="status" className={err ? "text-red-600 dark:text-red-400" : "text-slate-400 dark:text-gray-500"}>
            {err || (saving ? "Salvando…" : enabled ? "Ligado" : "Desligado")}
          </span>
          {enabled && !saving && (
            <Link to="/painel/hosts" className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline dark:text-brand-400">
              Abrir Hosts <ExternalLink size={12} />
            </Link>
          )}
        </div>
      </Section>

      <ZabbixSection />

      <SwitchWebSection />

      <AdSection />
    </div>
  );
}

const fmtWhen = (iso) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Manaus", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Switches sem a tabela MAC no Zabbix (Intelbras SG 2404 MR): o HUB entra no site deles e lê a tabela
function SwitchWebSection() {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [test, setTest] = useState(null);

  const fill = (s) => {
    setSaved(s);
    setDraft({ hosts: s.hosts.join(", "), user: s.user, password: "", testIp: s.hosts[0] ?? "" });
  };
  const load = () => api.get("/admin/switch-web").then((r) => fill(r.data));

  useEffect(() => {
    load().catch(() => setMsg({ type: "error", text: "Erro ao carregar a configuração dos switches" }));
  }, []);

  if (!draft) {
    return (
      <Section icon={Router} title="Switches pela web">
        {msg.text ? <p className="text-sm text-red-600 dark:text-red-400">{msg.text}</p> : <div className="flex justify-center py-6"><Spinner className="h-6 w-6" /></div>}
      </Section>
    );
  }

  const set = (k) => (v) => { setDraft((d) => ({ ...d, [k]: v })); setMsg({ type: "", text: "" }); };
  const hosts = toGroups(draft.hosts);
  const dirty = draft.password !== "" || draft.user.trim() !== saved.user || hosts.join(",") !== saved.hosts.join(",");

  async function run(kind, fn) {
    setBusy(kind);
    setMsg({ type: "", text: "" });
    try {
      await fn();
    } catch (ex) {
      setMsg({ type: "error", text: ex.response?.data?.error || "Erro ao falar com o servidor" });
    } finally {
      setBusy("");
    }
  }

  const save = () => run("save", async () => {
    const r = await api.put("/admin/switch-web", { hosts, user: draft.user.trim(), password: draft.password });
    fill(r.data);
    setMsg({ type: "ok", text: "Configuração salva. A primeira leitura sai em instantes (Atualizar)." });
  });

  const runTest = () => run("test", async () => {
    setTest(null);
    const r = await api.post("/admin/switch-web/test", { ip: draft.testIp.trim(), user: draft.user.trim(), password: draft.password });
    setTest(r.data);
  });

  return (
    <Section icon={Router} title="Switches pela web">
      <p className="text-xs text-slate-500 dark:text-gray-400">
        Para switches que não entregam a tabela MAC ao Zabbix (Intelbras SG 2404 MR: sem BRIDGE-MIB no SNMP). O HUB entra no site de cada um a
        cada {saved.intervalMin} min, roda <code className="font-mono">{saved.command}</code> (o mesmo da tela "Tabela MAC") e sai. Os switches
        continuam no grupo de switches do Zabbix, que dá o nome e o status; aqui vai só o IP.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id="sw-web-hosts" label="IPs dos switches" placeholder="10.0.2.2, 10.0.2.3" mono value={draft.hosts} onChange={set("hosts")}
            hint="Separe por vírgula. O mesmo IP da interface do switch no Zabbix." />
        </div>
        <Field id="sw-web-user" label="Usuário da web" placeholder="user" value={draft.user} onChange={set("user")}
          hint="Use uma conta só de leitura, de preferência exclusiva do HUB." />
        <Field id="sw-web-pass" label="Senha da web" type="password" value={draft.password} onChange={set("password")}
          placeholder={saved.passwordSet ? "•••••••• (definida; deixe vazio para manter)" : "Senha da conta"} />
      </div>

      <p className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-400">
        <AlertTriangle size={12} className="mt-0.5 shrink-0" />
        O site desses switches é HTTP: a senha passa pela rede praticamente aberta, como quando alguém entra pelo navegador. Não use a conta de administrador.
      </p>

      {saved.status.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs dark:divide-gray-800 dark:border-gray-700">
          {saved.status.map((s) => (
            <li key={s.ip} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2">
              <span className="font-mono text-slate-700 dark:text-gray-200">{s.ip}</span>
              {s.at && <span className="text-slate-500 dark:text-gray-400">{s.macs} MACs, lida em {fmtWhen(s.at)}</span>}
              {s.error && <span className="text-red-600 dark:text-red-400">{s.error} ({fmtWhen(s.errorAt)})</span>}
              {!s.at && !s.error && <span className="text-slate-400 dark:text-gray-500">ainda não lido</span>}
            </li>
          ))}
        </ul>
      )}

      {test && (
        <div role="status" className="flex gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:ring-emerald-800">
          <CheckCircle2 size={14} className="mt-px shrink-0" />
          <span>{test.ip}: entrou e leu {test.macs} MACs em {test.ports} portas{test.sample[0] ? ` (ex.: ${test.sample[0].mac} na ${test.sample[0].port})` : ""}.</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {msg.text && <span role="status" className={`mr-auto text-xs ${msg.type === "error" ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>{msg.text}</span>}
        <input aria-label="IP para testar" value={draft.testIp} onChange={(e) => set("testIp")(e.target.value)} placeholder="IP para testar"
          className="field-input w-36 py-1.5 font-mono text-xs" />
        <button type="button" onClick={runTest} disabled={!!busy || !draft.testIp.trim() || !draft.user.trim() || (!saved.passwordSet && !draft.password)}
          className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
          {busy === "test" ? <Spinner className="h-3.5 w-3.5" /> : <PlugZap size={13} />} Testar
        </button>
        <button type="button" onClick={() => run("reload", load)} disabled={!!busy} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
          {busy === "reload" ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw size={13} />} Atualizar
        </button>
        <button type="button" onClick={save} disabled={!!busy || !dirty} className="btn-primary px-3 py-1.5 text-xs disabled:opacity-40">
          {busy === "save" ? <Spinner className="h-3.5 w-3.5" /> : <Save size={13} />} Salvar
        </button>
      </div>
    </Section>
  );
}

const AD_FIELDS = ["mode", "server", "netbios", "baseDn", "upnSuffix", "usersOu", "groupsOu", "verifyTls", "idleMin"];

function AdSection() {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  const fill = (s) => {
    setSaved(s);
    setDraft(Object.fromEntries(AD_FIELDS.map((k) => [k, s[k]])));
  };

  useEffect(() => {
    api.get("/admin/ad").then((r) => fill(r.data)).catch(() => setMsg({ type: "error", text: "Erro ao carregar a configuração do AD" }));
  }, []);

  if (!draft) {
    return (
      <Section icon={Server} title="Active Directory (LDAPS)">
        {msg.text ? <p className="text-sm text-red-600 dark:text-red-400">{msg.text}</p> : <div className="flex justify-center py-6"><Spinner className="h-6 w-6" /></div>}
      </Section>
    );
  }

  const set = (k) => (v) => { setDraft((d) => ({ ...d, [k]: v })); setMsg({ type: "", text: "" }); };
  const dirty = AD_FIELDS.some((k) => String(draft[k]).trim() !== String(saved[k]));

  async function save() {
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const body = Object.fromEntries(AD_FIELDS.map((k) => [k, typeof draft[k] === "string" ? draft[k].trim() : draft[k]]));
      const r = await api.put("/admin/ad", body);
      fill(r.data);
      setAdConfig(r.data);
      setMsg({ type: "ok", text: "Configuração salva" });
    } catch (ex) {
      setMsg({ type: "error", text: ex.response?.data?.error || "Erro ao salvar" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section icon={Server} title="Active Directory (LDAPS)">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1 sm:col-span-2">
          <label className="field-label" htmlFor="ad-mode">Modo</label>
          <select id="ad-mode" className="field-input" value={draft.mode} onChange={(e) => set("mode")(e.target.value)}>
            <option value="mock">Demonstração local (diretório de exemplo)</option>
            <option value="ldaps" disabled>LDAPS no controlador de domínio</option>
          </select>
          <p className="text-[11px] text-slate-400 dark:text-gray-500">Na demonstração as contas vêm do cadastro do HUB e nenhuma ação chega ao AD.</p>
        </div>
        <Field id="ad-server" label="Servidor (LDAPS)" placeholder="ldaps://dc01.orgao.local:636" mono value={draft.server} onChange={set("server")}
          hint="Só LDAPS: a senha de quem entra passa por essa conexão." />
        <Field id="ad-netbios" label="Domínio (NetBIOS)" placeholder="ORGAO" mono value={draft.netbios} onChange={set("netbios")}
          hint="Aparece antes do login: ORGAO\CPF." />
        <Field id="ad-basedn" label="Base DN" placeholder="DC=orgao,DC=local" mono value={draft.baseDn} onChange={set("baseDn")} />
        <Field id="ad-upn" label="Sufixo UPN" placeholder="orgao.local" mono value={draft.upnSuffix} onChange={set("upnSuffix")}
          hint="Login alternativo: CPF@orgao.local." />
        <Field id="ad-users-ou" label="OU de usuários" placeholder="OU=Usuarios,DC=orgao,DC=local" mono value={draft.usersOu} onChange={set("usersOu")} />
        <Field id="ad-groups-ou" label="OU de grupos" placeholder="OU=Grupos,DC=orgao,DC=local" mono value={draft.groupsOu} onChange={set("groupsOu")} />
        <div className="space-y-1">
          <label className="field-label" htmlFor="ad-idle">Sessão cai depois de</label>
          <select id="ad-idle" className="field-input" value={draft.idleMin} onChange={(e) => set("idleMin")(Number(e.target.value))}>
            {saved.idleOptions.map((m) => <option key={m} value={m}>{m} min sem uso</option>)}
          </select>
        </div>
        <div className="flex items-end pb-1">
          <SwitchRow
            title="Conferir o certificado do servidor"
            description="Desligue só em teste, com certificado próprio do laboratório."
            checked={!!draft.verifyTls}
            onChange={set("verifyTls")}
          />
        </div>
      </div>

      <p className="flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-gray-400">
        <KeyRound size={12} className="mt-0.5 shrink-0" />
        Cada administrador entra com a própria conta do AD na aba Hosts › Gerenciamento AD. O HUB não guarda senha do AD.
      </p>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {msg.text && <span role="status" className={`mr-auto text-xs ${msg.type === "error" ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>{msg.text}</span>}
        <Link to="/painel/hosts?aba=ad" className="btn-secondary px-3 py-1.5 text-xs"><ExternalLink size={13} /> Abrir Gerenciamento AD</Link>
        <button type="button" onClick={save} disabled={busy || !dirty} className="btn-primary px-3 py-1.5 text-xs disabled:opacity-40">
          {busy ? <Spinner className="h-3.5 w-3.5" /> : <Save size={13} />} Salvar
        </button>
      </div>
    </Section>
  );
}
