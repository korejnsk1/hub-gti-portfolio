import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ExternalLink, KeyRound, Network, PlugZap, Save, Server, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { Spinner } from "./ui";
import SwitchRow from "./SwitchRow";
import { HOSTS_FLAG_KEY, setHostsModuleEnabled } from "../features/hosts/hostsModule";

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

const toGroups = (text) => text.split(",").map((g) => g.trim()).filter(Boolean);

function ZabbixSection() {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [test, setTest] = useState(null);

  const fill = (s) => {
    setSaved(s);
    setDraft({ url: s.url, token: "", groups: s.groups.join(", "), interval: s.interval });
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
  const payload = () => ({ url: draft.url.trim(), token: draft.token.trim(), groups: toGroups(draft.groups), interval: Number(draft.interval) });
  const dirty = draft.token.trim() !== "" || draft.url.trim() !== saved.url || toGroups(draft.groups).join(",") !== saved.groups.join(",") || Number(draft.interval) !== saved.interval;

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
      </div>

      {test && (
        <div role="status" className="flex gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:ring-emerald-800">
          <CheckCircle2 size={14} className="mt-px shrink-0" />
          <span>
            Conectado ao Zabbix {test.version}: {test.hosts} hosts em {test.groups.map((g) => `${g.name} (${g.hosts})`).join(", ") || "nenhum grupo"}.
            {test.missing.length > 0 && <span className="font-semibold text-amber-700 dark:text-amber-300"> Grupo não encontrado: {test.missing.join(", ")}.</span>}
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

      <Section icon={Server} title="Active Directory (LDAP) · em breve" disabled>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="ad-server" label="Servidor (LDAPS)" placeholder="ldaps://dc01.orgao.local:636" mono disabled />
          <Field id="ad-basedn" label="Base DN" placeholder="DC=orgao,DC=local" mono disabled />
          <Field id="ad-ou" label="OU dos computadores" placeholder="OU=Computadores,DC=orgao,DC=local" mono disabled />
          <Field id="ad-user" label="Conta de serviço" placeholder="svc-hubgti@orgao.local" mono disabled />
          <Field id="ad-pass" label="Senha da conta de serviço" type="password" placeholder="••••••••••••" disabled />
        </div>
        <div className="flex justify-end">
          <button type="button" disabled className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"><KeyRound size={13} /> Testar conexão</button>
        </div>
      </Section>
    </div>
  );
}
