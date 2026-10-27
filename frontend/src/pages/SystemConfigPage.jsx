import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { Spinner } from "../components/ui";
import OsWebhooksSettings from "../components/OsWebhooksSettings";
import WhatsappSettings from "../components/WhatsappSettings";
import { loadOsRules } from "../features/workorders/osRules";
import { Save, RotateCcw, SlidersHorizontal, Settings2, Webhook, MessageCircle } from "lucide-react";

const TABS = [
  { key: "geral",    label: "Geral",    icon: Settings2 },
  { key: "webhooks", label: "Webhooks", icon: Webhook },
  { key: "whatsapp", label: "WhatsApp", icon: MessageCircle },
];

const DEFAULTS = {
  HOME_ALERT_MESSAGE: "",
  FEEDBACK_ENABLED:  "false",
  EMERGENCY_CONTACT: "",
  MANUAL_TIPS:       "",
  OS_WORK_TIME_ENABLED: "false",
  OS_REQUIRE_TEAM:      "false",
};

function SwitchRow({ title, description, checked, onChange, warning }) {
  return (
    <div className="space-y-2">
      <label className="flex items-center justify-between gap-4 cursor-pointer">
        <div>
          <p className="text-sm font-medium text-slate-700 dark:text-gray-200">{title}</p>
          <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{description}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={title}
          onClick={() => onChange(!checked)}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
            checked ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"
          }`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-6" : "translate-x-1"
          }`} />
        </button>
      </label>
      {warning && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          {warning}
        </p>
      )}
    </div>
  );
}

export default function SystemConfigPage() {
  // Aba na URL (?tab=webhooks), mesmo padrão da tela de usuários: sobrevive ao F5 e permite link direto
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === searchParams.get("tab")) ? searchParams.get("tab") : "geral";
  function setTab(next) {
    setSearchParams(next === "geral" ? {} : { tab: next }, { replace: true });
  }

  const [flags,   setFlags]   = useState(null);
  const [draft,   setDraft]   = useState(null);
  const [saving,  setSaving]  = useState(false);
  const [saved,   setSaved]   = useState(false);
  const [err,     setErr]     = useState("");

  useEffect(() => {
    api.get("/admin/config-flags").then((r) => {
      const merged = { ...DEFAULTS, ...r.data };
      setFlags(merged);
      setDraft(merged);
    });
  }, []);

  function set(key, value) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  }

  async function save(e) {
    e.preventDefault();
    setErr("");
    setSaving(true);
    try {
      await api.put("/admin/config-flags", draft);
      loadOsRules({ force: true });
      setFlags({ ...draft });
      setSaved(true);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar configurações");
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setDraft({ ...flags });
    setSaved(false);
    setErr("");
  }

  const dirty = draft && flags && JSON.stringify(draft) !== JSON.stringify(flags);

  return (
    <>
      <main className="px-4 py-8 space-y-6">

        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400">
            <SlidersHorizontal size={18} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-gray-100">Configurações do sistema</h1>
            <p className="text-sm text-slate-500 dark:text-gray-400">Alterações entram em vigor imediatamente, sem necessidade de redeploy.</p>
          </div>
        </div>

        <div className="flex gap-2 flex-wrap">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                tab === key
                  ? "bg-brand-600 text-white"
                  : "bg-white dark:bg-gray-800 text-slate-600 dark:text-gray-300 ring-1 ring-slate-200 dark:ring-gray-700 hover:bg-slate-50 dark:hover:bg-gray-700"
              }`}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>

        {tab === "webhooks" ? (
          <OsWebhooksSettings />
        ) : tab === "whatsapp" ? (
          <WhatsappSettings />
        ) : !draft ? (
          <div className="flex items-center justify-center py-16">
            <Spinner className="h-8 w-8" />
          </div>
        ) : (
        <form onSubmit={save} className="space-y-5">

          {/* Aviso na home */}
          <div className="card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Comunicado</h2>

            <div className="space-y-1">
              <label className="field-label">Mensagem de aviso na página inicial</label>
              <textarea
                className="field-input resize-none"
                rows={3}
                value={draft.HOME_ALERT_MESSAGE}
                onChange={(e) => set("HOME_ALERT_MESSAGE", e.target.value)}
                placeholder="Deixe vazio para não exibir nenhum aviso."
                maxLength={1000}
              />
              <p className="text-xs text-slate-400 dark:text-gray-500">
                Exibido como banner amarelo no topo da página inicial para todos os usuários. Deixe vazio para ocultar.
              </p>
            </div>
          </div>

          {/* Manual */}
          <div className="card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Manual do usuário</h2>

            <div className="space-y-1">
              <label className="field-label">Dicas para um atendimento mais rápido</label>
              <textarea
                className="field-input resize-none font-mono text-xs"
                rows={8}
                value={draft.MANUAL_TIPS}
                onChange={(e) => set("MANUAL_TIPS", e.target.value)}
                placeholder={[
                  "Descreva o problema com o máximo de detalhes possível.",
                  "Informe a localização exata do equipamento (bloco, sala, andar).",
                  "Não abra chamados duplicados para o mesmo problema — aguarde o retorno.",
                ].join("\n")}
                maxLength={2000}
              />
              <p className="text-xs text-slate-400 dark:text-gray-500">
                Uma dica por linha. Deixe vazio para usar as dicas padrão do sistema.
              </p>
            </div>

            <div className="space-y-1">
              <label className="field-label">Contato de emergência</label>
              <textarea
                className="field-input resize-none"
                rows={3}
                value={draft.EMERGENCY_CONTACT}
                onChange={(e) => set("EMERGENCY_CONTACT", e.target.value)}
                placeholder="Em caso de falha crítica que impossibilite o trabalho, entre em contato diretamente com a GTI pelo WhatsApp ou dirija-se pessoalmente à equipe de suporte."
                maxLength={500}
              />
              <p className="text-xs text-slate-400 dark:text-gray-500">
                Texto exibido no rodapé do manual do usuário. Deixe vazio para usar o padrão.
              </p>
            </div>
          </div>

          {/* Módulos */}
          <div className="card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Módulos</h2>

            <SwitchRow
              title="Avaliação de atendimento (feedback)"
              description="Permite que o solicitante avalie o atendimento após a conclusão do chamado."
              checked={draft.FEEDBACK_ENABLED === "true"}
              onChange={(on) => set("FEEDBACK_ENABLED", String(on))}
            />
          </div>

          {/* Ordens de Serviço */}
          <div className="card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Ordens de Serviço</h2>

            <SwitchRow
              title="Tempo de trabalho em OS de manutenção"
              description="O técnico assume a OS, pausa com motivo e o tempo de cada um é somado. Uma pessoa por OS e uma OS por pessoa."
              checked={draft.OS_WORK_TIME_ENABLED === "true"}
              onChange={(on) => set("OS_WORK_TIME_ENABLED", String(on))}
              warning={flags.OS_WORK_TIME_ENABLED === "true" && draft.OS_WORK_TIME_ENABLED !== "true"
                ? "Ao salvar, quem estiver trabalhando agora tem a contagem encerrada. As horas já registradas ficam guardadas e voltam a aparecer se o recurso for religado."
                : null}
            />

            <SwitchRow
              title="Exigir técnico na equipe para concluir OS"
              description="Nenhuma OS é concluída sem pelo menos um técnico na equipe. Cancelar continua liberado."
              checked={draft.OS_REQUIRE_TEAM === "true"}
              onChange={(on) => set("OS_REQUIRE_TEAM", String(on))}
            />
          </div>

          {/* Erro */}
          {err && (
            <p className="text-sm text-red-600 dark:text-red-400">{err}</p>
          )}

          {/* Ações */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={reset}
              disabled={!dirty || saving}
              className="btn-secondary gap-2 disabled:opacity-40"
            >
              <RotateCcw size={15} />
              Descartar
            </button>

            <button
              type="submit"
              disabled={!dirty || saving}
              className="btn-primary gap-2 disabled:opacity-40"
            >
              {saving ? <Spinner className="h-4 w-4" /> : <Save size={15} />}
              {saved && !dirty ? "Salvo" : "Salvar alterações"}
            </button>
          </div>

        </form>
        )}
      </main>
    </>
  );
}
