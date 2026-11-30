import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, KeyRound, Network, PlugZap, Server, ShieldCheck } from "lucide-react";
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

function Field({ id, label, type = "text", placeholder, mono }) {
  return (
    <div className="space-y-1">
      <label className="field-label" htmlFor={id}>{label}</label>
      <input id={id} type={type} disabled placeholder={placeholder} autoComplete="off"
        className={`field-input cursor-not-allowed ${mono ? "font-mono text-xs" : ""}`} />
    </div>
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
          description="Mostra para os administradores a aba Hosts, com os computadores da rede, os acessórios, os grupos e os avisos de segurança."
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

      <Section icon={ShieldCheck} title="Zabbix" disabled>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="zbx-url" label="URL da API" placeholder="https://zabbix.exemplo/api_jsonrpc.php" mono />
          <Field id="zbx-token" label="Token de API" type="password" placeholder="••••••••••••" mono />
          <Field id="zbx-group" label="Grupo de hosts" placeholder="ORGAO / Estações" />
          <Field id="zbx-interval" label="Atualizar a cada (min)" type="number" placeholder="5" />
        </div>
        <div className="flex justify-end">
          <button type="button" disabled className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"><PlugZap size={13} /> Testar conexão</button>
        </div>
      </Section>

      <Section icon={Server} title="Active Directory (LDAP)" disabled>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="ad-server" label="Servidor (LDAPS)" placeholder="ldaps://dc01.orgao.local:636" mono />
          <Field id="ad-basedn" label="Base DN" placeholder="DC=orgao,DC=local" mono />
          <Field id="ad-ou" label="OU dos computadores" placeholder="OU=Computadores,DC=orgao,DC=local" mono />
          <Field id="ad-user" label="Conta de serviço" placeholder="svc-hubgti@orgao.local" mono />
          <Field id="ad-pass" label="Senha da conta de serviço" type="password" placeholder="••••••••••••" />
        </div>
        <div className="flex justify-end">
          <button type="button" disabled className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"><KeyRound size={13} /> Testar conexão</button>
        </div>
      </Section>
    </div>
  );
}
