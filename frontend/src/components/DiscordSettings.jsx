import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { Spinner } from "./ui";
import SwitchRow from "./SwitchRow";
import { Save, RotateCcw, Send, CheckCircle2, AlertTriangle } from "lucide-react";

const NUCLEOS = ["NSS", "NIR", "NMT"];

const EVENTS = [
  { key: "slaWarn",   title: "SLA prestes a vencer", description: "Quando o chamado passa do percentual de alerta definido em Configurações › SLA." },
  { key: "slaBreach", title: "SLA atrasado",         description: "Quando o prazo de solução ou o do 1º atendimento estoura." },
  { key: "message",   title: "Resposta no chat",     description: "Quando o solicitante responde. Mensagens seguidas atualizam o mesmo aviso." },
];

const toDraft = (s) => ({ enabled: s.enabled, token: "", channels: s.channels, events: s.events, showDetails: s.showDetails });

export default function DiscordSettings() {
  const addToast = useToast();
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(null);
  const [tests, setTests] = useState({});
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/admin/discord")
      .then((r) => { setSettings(r.data); setDraft(toDraft(r.data)); })
      .catch((ex) => setErr(ex.response?.data?.error || "Erro ao carregar a configuração do Discord"));
  }, []);

  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

  function setToken(value) {
    set("token", value);
    setTests({});
  }

  function setChannel(nucleo, value) {
    set("channels", { ...draft.channels, [nucleo]: value.replace(/\D/g, "").slice(0, 20) });
    setTests((t) => ({ ...t, [nucleo]: null }));
  }

  const dirty = draft && settings && JSON.stringify(draft) !== JSON.stringify(toDraft(settings));

  async function save(e) {
    e.preventDefault();
    setErr("");
    setSaving(true);
    try {
      const { data } = await api.put("/admin/discord", draft);
      setSettings(data);
      setDraft(toDraft(data));
      addToast({ type: "success", message: "Configuração do Discord salva." });
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar configuração");
    } finally {
      setSaving(false);
    }
  }

  async function runTest(nucleo) {
    setTesting(nucleo);
    setTests((t) => ({ ...t, [nucleo]: null }));
    let result;
    try {
      const { data } = await api.post("/admin/discord/test", { nucleo, channelId: draft.channels[nucleo], token: draft.token });
      result = { ok: true, text: `Mensagem enviada${data.channel ? ` em #${data.channel}` : ""} por ${data.bot}` };
    } catch (ex) {
      result = { ok: false, text: ex.response?.data?.error || "Falha ao enviar o teste" };
    }
    setTests((t) => ({ ...t, [nucleo]: result }));
    setTesting(null);
  }

  if (!draft) {
    return err
      ? <p className="text-sm text-red-600 dark:text-red-400">{err}</p>
      : <div className="flex items-center justify-center py-16"><Spinner className="h-8 w-8" /></div>;
  }

  const hasToken = settings.tokenSet || draft.token.trim() !== "";

  return (
    <form onSubmit={save} className="space-y-5">

      <div className="card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Bot do Discord</h2>

        <SwitchRow
          title="Avisos no Discord"
          description="O bot publica no canal de cada núcleo o que acontece nos chamados dele."
          checked={draft.enabled}
          onChange={(on) => set("enabled", on)}
        />

        <div className="space-y-1">
          <label className="field-label" htmlFor="discord-token">Token do bot</label>
          <input
            id="discord-token"
            type="password"
            className="field-input"
            value={draft.token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={settings.tokenSet ? "•••••••• (definido — deixe vazio para manter)" : "Discord Developer Portal › Bot › Reset Token"}
            autoComplete="new-password"
          />
          <p className="text-xs text-slate-400 dark:text-gray-500">
            O token fica guardado só no servidor do HubGTI e nunca é exibido de volta.
          </p>
        </div>
      </div>

      <div className="card p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Canais</h2>
          <p className="text-xs text-slate-400 dark:text-gray-500 mt-1">
            ID do canal que recebe os avisos de cada núcleo. Vazio = o núcleo não envia nada. Para copiar o ID, ative o modo
            desenvolvedor no Discord (Configurações › Avançado), clique com o botão direito no canal e escolha Copiar ID do canal.
            O bot precisa das permissões Ver canal, Enviar mensagens e Inserir links.
          </p>
        </div>

        {NUCLEOS.map((n) => (
          <div key={n} className="space-y-1">
            <label className="field-label" htmlFor={`discord-${n}`}>{n}</label>
            <div className="flex flex-wrap gap-2">
              <input
                id={`discord-${n}`}
                className="field-input min-w-[14rem] flex-1"
                inputMode="numeric"
                value={draft.channels[n]}
                onChange={(e) => setChannel(n, e.target.value)}
                placeholder="ID do canal"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={() => runTest(n)}
                disabled={testing !== null || !hasToken || !draft.channels[n]}
                className="btn-secondary gap-2 disabled:opacity-40"
              >
                {testing === n ? <Spinner className="h-4 w-4" /> : <Send size={15} />}
                Enviar teste
              </button>
            </div>
            {tests[n] && (
              <p role="status" className={`flex items-start gap-1.5 text-xs ${tests[n].ok ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                {tests[n].ok ? <CheckCircle2 size={13} className="mt-0.5 shrink-0" /> : <AlertTriangle size={13} className="mt-0.5 shrink-0" />}
                {tests[n].text}
              </p>
            )}
          </div>
        ))}

        <p className="text-xs text-slate-400 dark:text-gray-500">
          {settings.baseUrl
            ? <>O botão "Abrir chamado" usa <code>{settings.baseUrl}</code>. Troque em WhatsApp › URL pública do HubGTI.</>
            : "Sem URL pública do HubGTI (aba WhatsApp), os avisos saem sem o botão “Abrir chamado”."}
        </p>
      </div>

      <div className="card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Avisos</h2>

        {!settings.slaEnabled && (
          <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
            <AlertTriangle size={14} className="mt-px shrink-0" />
            <span>O SLA está desligado, então nenhum aviso de prazo será enviado. <Link to="/painel/sla" className="font-semibold underline">Ligar o SLA</Link></span>
          </p>
        )}

        {EVENTS.map((ev) => (
          <SwitchRow
            key={ev.key}
            title={ev.title}
            description={ev.description}
            checked={draft.events[ev.key]}
            onChange={(on) => set("events", { ...draft.events, [ev.key]: on })}
          />
        ))}

        <SwitchRow
          title="Mostrar o nome do solicitante e o texto da mensagem"
          description="Desligado, o aviso diz só que houve resposta no chamado."
          checked={draft.showDetails}
          onChange={(on) => set("showDetails", on)}
          warning={draft.showDetails
            ? "O nome e o que for escrito no chat (que pode ter dados pessoais ou senhas) ficam gravados no Discord, fora do HubGTI."
            : null}
        />
      </div>

      {err && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>}

      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => { setDraft(toDraft(settings)); setErr(""); setTests({}); }}
          disabled={!dirty || saving}
          className="btn-secondary gap-2 disabled:opacity-40"
        >
          <RotateCcw size={15} />
          Descartar
        </button>
        <button type="submit" disabled={!dirty || saving} className="btn-primary gap-2 disabled:opacity-40">
          {saving ? <Spinner className="h-4 w-4" /> : <Save size={15} />}
          Salvar alterações
        </button>
      </div>
    </form>
  );
}
