import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { Spinner } from "./ui";
import SwitchRow from "./SwitchRow";
import { Save, RotateCcw, Send, CheckCircle2, AlertTriangle, RefreshCw, Copy, Sun, Eraser, Plus, X } from "lucide-react";

const NUCLEOS = ["NSS", "NIR", "NMT"];

const EVENTS = [
  { key: "created",   title: "Chamado novo",         description: "Quando um chamado chega ao núcleo (com aprovação, quando for aprovado)." },
  { key: "slaWarn",   title: "SLA prestes a vencer", description: "Quando o chamado passa do percentual de alerta definido em Configurações › SLA." },
  { key: "slaBreach", title: "SLA atrasado",         description: "Quando o prazo de solução ou o do 1º atendimento estoura." },
  { key: "message",   title: "Resposta no chat",     description: "Quando o solicitante responde. Mensagens seguidas atualizam o mesmo aviso." },
  { key: "os",        title: "Ordem de Serviço nova", description: "No canal dos núcleos do tipo da OS (ou dos chamados ligados a ela)." },
];

const CREATED_MIN = [
  { key: "ALL", label: "Todos os chamados" },
  { key: "HIGH", label: "Só prioridade Alta e Urgente" },
  { key: "URGENT", label: "Só Urgente" },
];

const digits = (v) => v.replace(/\D/g, "").slice(0, 20);
const fmtWhen = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

const toDraft = (s) => ({
  enabled: s.enabled, token: "", channels: s.channels, events: s.events, showDetails: s.showDetails,
  roles: s.roles, mentions: s.mentions, createdMin: s.createdMin, digest: s.digest, publicKey: s.publicKey,
  cleanup: s.cleanup,
  sectorChannels: Object.fromEntries(s.sectors.map((x) => [x.code, s.sectorChannels[x.code] ?? ""])),
});

function Section({ title, description, children }) {
  return (
    <div className="card p-5 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">{title}</h2>
        {description && <p className="text-xs text-slate-400 dark:text-gray-500 mt-1">{description}</p>}
      </div>
      {children}
    </div>
  );
}

function Note({ ok, children }) {
  return (
    <p role="status" className={`flex items-start gap-1.5 text-xs ${ok ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
      {ok ? <CheckCircle2 size={13} className="mt-0.5 shrink-0" /> : <AlertTriangle size={13} className="mt-0.5 shrink-0" />}
      {children}
    </p>
  );
}

function ChannelRow({ id, label, value, onChange, onTest, testing, disabled, result, extra }) {
  return (
    <div className="space-y-1">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="flex flex-wrap gap-2">
        <input id={id} className="field-input min-w-[14rem] flex-1" inputMode="numeric" value={value}
          onChange={(e) => onChange(digits(e.target.value))} placeholder="ID do canal" spellCheck={false} />
        {extra}
        <button type="button" onClick={onTest} disabled={disabled} className="btn-secondary gap-2 disabled:opacity-40">
          {testing ? <Spinner className="h-4 w-4" /> : <Send size={15} />}
          Enviar teste
        </button>
      </div>
      {result && <Note ok={result.ok}>{result.text}</Note>}
    </div>
  );
}

export default function DiscordSettings() {
  const addToast = useToast();
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(null);
  const [tests, setTests] = useState({});
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState("");

  const load = () => api.get("/admin/discord")
    .then((r) => { setSettings(r.data); setDraft(toDraft(r.data)); })
    .catch((ex) => setErr(ex.response?.data?.error || "Erro ao carregar a configuração do Discord"));

  useEffect(() => { load(); }, []);

  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  const setIn = (key, sub, value) => setDraft((d) => ({ ...d, [key]: { ...d[key], [sub]: value } }));

  function setToken(value) {
    set("token", value);
    setTests({});
  }

  function setChannel(key, target, value) {
    setIn(key, target, value);
    setTests((t) => ({ ...t, [target]: null }));
  }

  const dirty = draft && settings && JSON.stringify(draft) !== JSON.stringify(toDraft(settings));

  async function save(e) {
    e.preventDefault();
    setErr("");
    setSaving(true);
    try {
      // Linha de canal extra deixada em branco não vai (o servidor recusaria o ID vazio)
      const body = { ...draft, cleanup: { ...draft.cleanup, extraChannels: draft.cleanup.extraChannels.filter(Boolean) } };
      const { data } = await api.put("/admin/discord", body);
      setSettings(data);
      setDraft(toDraft(data));
      addToast({ type: "success", message: "Configuração do Discord salva." });
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar configuração");
    } finally {
      setSaving(false);
    }
  }

  async function runTest(target, channelId) {
    setTesting(target);
    setTests((t) => ({ ...t, [target]: null }));
    let result;
    try {
      const { data } = await api.post("/admin/discord/test", { nucleo: target, channelId, token: draft.token });
      result = data.warning
        ? { ok: false, text: data.warning }
        : { ok: true, text: `Mensagem enviada${data.channel ? ` em #${data.channel}` : ""} por ${data.bot}` };
    } catch (ex) {
      result = { ok: false, text: ex.response?.data?.error || "Falha ao enviar o teste" };
    }
    setTests((t) => ({ ...t, [target]: result }));
    setTesting(null);
  }

  async function action(key, run) {
    setBusy(key);
    try {
      await run();
    } catch (ex) {
      addToast({ type: "error", message: ex.response?.data?.error || "Não foi possível concluir" });
    } finally {
      setBusy(null);
    }
  }

  const retry = () => action("retry", async () => {
    const { data } = await api.post("/admin/discord/retry");
    setSettings((s) => ({ ...s, delivery: data.delivery }));
    addToast({ type: "success", message: data.count ? `${data.count} aviso(s) de volta na fila.` : "Nenhum aviso com falha nas últimas 24h." });
  });

  const refresh = () => action("refresh", async () => {
    const { data } = await api.get("/admin/discord");
    setSettings((s) => ({ ...s, delivery: data.delivery }));
  });

  const digestNow = () => action("digest", async () => {
    const { data } = await api.post("/admin/discord/digest");
    addToast({ type: "success", message: `Resumo enviado: ${data.sent.join(", ")}.` });
  });

  // A confirmação fica na tela porque apagar mensagens no Discord não tem volta
  const [confirmClean, setConfirmClean] = useState(false);
  const cleanNow = () => action("cleanup", async () => {
    setConfirmClean(false);
    const { data } = await api.post("/admin/discord/cleanup");
    const failed = data.results.filter((r) => r.error);
    addToast({
      type: failed.length ? "error" : "success",
      message: failed.length
        ? `${data.deleted} mensagem(ns) apagada(s); ${failed.length} canal(is) com erro: ${failed[0].error}`
        : `${data.deleted} mensagem(ns) apagada(s) em ${data.results.length} canal(is).`,
    });
  });

  const extras = () => draft.cleanup.extraChannels;
  const setExtras = (list) => setIn("cleanup", "extraChannels", list);

  const copyUrl = () => navigator.clipboard?.writeText(settings.interactionsUrl).then(() => addToast({ type: "success", message: "Endereço copiado." }));

  if (!draft) {
    return err
      ? <p className="text-sm text-red-600 dark:text-red-400">{err}</p>
      : <div className="flex items-center justify-center py-16"><Spinner className="h-8 w-8" /></div>;
  }

  const hasToken = settings.tokenSet || draft.token.trim() !== "";
  const anyRole = NUCLEOS.some((n) => draft.roles[n]);
  const d = settings.delivery;

  return (
    <form onSubmit={save} className="space-y-5">

      <Section title="Bot do Discord">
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

        <div className="rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-700 dark:text-gray-200">Envios</p>
            <div className="flex gap-2">
              <button type="button" onClick={refresh} disabled={busy !== null} className="btn-secondary gap-1.5 px-2.5 py-1 text-xs disabled:opacity-40">
                {busy === "refresh" ? <Spinner className="h-3 w-3" /> : <RefreshCw size={13} />} Atualizar
              </button>
              {d.failed24h > 0 && (
                <button type="button" onClick={retry} disabled={busy !== null} className="btn-secondary gap-1.5 px-2.5 py-1 text-xs disabled:opacity-40">
                  {busy === "retry" ? <Spinner className="h-3 w-3" /> : <Send size={13} />} Reenviar falhas
                </button>
              )}
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
            <div><dt className="text-slate-400 dark:text-gray-500">Enviados (24h)</dt><dd className="font-medium text-slate-700 dark:text-gray-200">{d.sent24h}</dd></div>
            <div><dt className="text-slate-400 dark:text-gray-500">Na fila</dt><dd className="font-medium text-slate-700 dark:text-gray-200">{d.pending}</dd></div>
            <div><dt className="text-slate-400 dark:text-gray-500">Falhas (24h)</dt><dd className={`font-medium ${d.failed24h ? "text-red-600 dark:text-red-400" : "text-slate-700 dark:text-gray-200"}`}>{d.failed24h}</dd></div>
            <div><dt className="text-slate-400 dark:text-gray-500">Último envio</dt><dd className="font-medium text-slate-700 dark:text-gray-200">{fmtWhen(d.lastSentAt)}</dd></div>
          </dl>
          {d.lastError && (
            <Note>Última falha ({fmtWhen(d.lastError.at)}): {d.lastError.text}</Note>
          )}
        </div>
      </Section>

      <Section
        title="Canais"
        description="ID do canal que recebe os avisos de cada núcleo. Vazio = o núcleo não envia nada. Para copiar o ID, ative o modo desenvolvedor no Discord (Configurações › Avançado), clique com o botão direito no canal e escolha Copiar ID do canal. O bot precisa das permissões Ver canal, Enviar mensagens e Inserir links."
      >
        {NUCLEOS.map((n) => (
          <ChannelRow
            key={n} id={`discord-${n}`} label={n} value={draft.channels[n]}
            onChange={(v) => setChannel("channels", n, v)}
            onTest={() => runTest(n, draft.channels[n])}
            testing={testing === n}
            disabled={testing !== null || !hasToken || !draft.channels[n]}
            result={tests[n]}
            extra={(
              <input
                aria-label={`Cargo marcado no ${n}`}
                className="field-input w-44"
                inputMode="numeric"
                value={draft.roles[n]}
                onChange={(e) => setIn("roles", n, digits(e.target.value))}
                placeholder="ID do cargo (opcional)"
                spellCheck={false}
              />
            )}
          />
        ))}

        <p className="text-xs text-slate-400 dark:text-gray-500">
          {settings.baseUrl
            ? <>O botão "Abrir chamado" usa <code>{settings.baseUrl}</code>. Troque em WhatsApp › URL pública do HubGTI.</>
            : "Sem URL pública do HubGTI (aba WhatsApp), os avisos saem sem o botão “Abrir chamado”."}
        </p>
      </Section>

      <Section title="Avisos">
        {!settings.slaEnabled && (
          <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
            <AlertTriangle size={14} className="mt-px shrink-0" />
            <span>O SLA está desligado, então nenhum aviso de prazo será enviado. <Link to="/painel/sla" className="font-semibold underline">Ligar o SLA</Link></span>
          </p>
        )}

        {EVENTS.map((ev) => (
          <div key={ev.key} className="space-y-2">
            <SwitchRow
              title={ev.title}
              description={ev.description}
              checked={draft.events[ev.key]}
              onChange={(on) => setIn("events", ev.key, on)}
            />
            {ev.key === "created" && draft.events.created && (
              <select aria-label="Quais chamados novos avisar" className="field-input" value={draft.createdMin} onChange={(e) => set("createdMin", e.target.value)}>
                {CREATED_MIN.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
            )}
          </div>
        ))}

        <p className="text-xs text-slate-400 dark:text-gray-500">
          Quando o chamado anda (assumido, pausado, concluído), os avisos dele no canal são atualizados com a situação atual.
        </p>

        <SwitchRow
          title="Mostrar o nome do solicitante e o texto da mensagem"
          description="Desligado, o aviso diz só que houve resposta ou chamado novo, sem nome nem descrição."
          checked={draft.showDetails}
          onChange={(on) => set("showDetails", on)}
          warning={draft.showDetails
            ? "O nome, a descrição do chamado e o que for escrito no chat (que pode ter dados pessoais ou senhas) ficam gravados no Discord, fora do HubGTI."
            : null}
        />
      </Section>

      <Section
        title="Marcar o cargo"
        description="Com o ID do cargo de cada núcleo (em Canais), o bot marca a equipe só nos avisos que pedem atenção já. Para copiar o ID: Configurações do servidor › Cargos › botão direito no cargo › Copiar ID."
      >
        <SwitchRow
          title="SLA estourado"
          description="Prazo de solução ou de 1º atendimento vencido."
          checked={draft.mentions.slaBreach}
          onChange={(on) => setIn("mentions", "slaBreach", on)}
        />
        <SwitchRow
          title="Chamado urgente"
          description="Chamado novo com prioridade Urgente (precisa do aviso de chamado novo ligado)."
          checked={draft.mentions.urgent}
          onChange={(on) => setIn("mentions", "urgent", on)}
        />
        {!anyRole && (draft.mentions.slaBreach || draft.mentions.urgent) && (
          <Note>Nenhum cargo informado em Canais: ninguém será marcado.</Note>
        )}
      </Section>

      <Section
        title="Resumo do dia"
        description="Uma mensagem por núcleo com a fila (estourados, vencendo hoje, sem responsável, pausados) e o balanço do dia útil anterior. Na segunda, o balanço cobre desde sexta."
      >
        <SwitchRow
          title="Enviar o resumo do dia"
          description="Horário de Manaus. Se o servidor estiver fora nessa hora, o resumo sai quando ele voltar (até 4 horas depois)."
          checked={draft.events.digest}
          onChange={(on) => setIn("events", "digest", on)}
        />
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label className="field-label" htmlFor="discord-digest-time">Horário</label>
            <input id="discord-digest-time" type="time" className="field-input w-32" value={draft.digest.time}
              onChange={(e) => setIn("digest", "time", e.target.value)} />
          </div>
          <button type="button" onClick={digestNow} disabled={busy !== null || dirty || !settings.enabled}
            title={dirty ? "Salve as alterações antes" : undefined} className="btn-secondary gap-2 disabled:opacity-40">
            {busy === "digest" ? <Spinner className="h-4 w-4" /> : <Sun size={15} />}
            Enviar resumo agora
          </button>
        </div>
        <SwitchRow
          title="Só em dias úteis"
          description="Sem resumo nos fins de semana e feriados do expediente de Configurações › SLA."
          checked={draft.digest.skipOffDays}
          onChange={(on) => setIn("digest", "skipOffDays", on)}
        />
      </Section>

      <Section
        title="Limpeza diária dos canais"
        description="Apaga todas as mensagens (de qualquer autor) dos canais dos núcleos, dos módulos e dos canais extras abaixo, menos as fixadas. Mensagens com mais de 14 dias também saem, uma a uma. O bot precisa das permissões Ver histórico de mensagens e Gerenciar mensagens em cada canal."
      >
        <SwitchRow
          title="Limpar os canais todo dia"
          description="Horário de Manaus. Roda do horário até a meia-noite: se o servidor estiver fora na hora, limpa quando voltar no mesmo dia."
          checked={draft.cleanup.enabled}
          onChange={(on) => setIn("cleanup", "enabled", on)}
          warning={draft.cleanup.enabled ? "As mensagens apagadas não podem ser recuperadas. Fixe no canal o que precisar ficar." : null}
        />
        <div className="space-y-1">
          <label className="field-label" htmlFor="discord-cleanup-time">Horário</label>
          <input id="discord-cleanup-time" type="time" className="field-input w-32" value={draft.cleanup.time}
            onChange={(e) => setIn("cleanup", "time", e.target.value)} />
        </div>

        <div className="space-y-2">
          <p className="field-label">Canais extras</p>
          <p className="text-xs text-slate-400 dark:text-gray-500">
            Canais de outras equipes no mesmo servidor (ex.: o canal de avisos do Uptime Kuma). Os dos núcleos e dos módulos já entram.
          </p>
          {extras().map((id, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label={`Canal extra ${i + 1}`} className="field-input flex-1" inputMode="numeric" value={id}
                onChange={(e) => setExtras(extras().map((x, j) => (j === i ? digits(e.target.value) : x)))}
                placeholder="ID do canal" spellCheck={false} />
              <button type="button" aria-label="Remover canal" onClick={() => setExtras(extras().filter((_, j) => j !== i))} className="btn-secondary px-2.5">
                <X size={15} />
              </button>
            </div>
          ))}
          {extras().length < 20 && (
            <button type="button" onClick={() => setExtras([...extras(), ""])} className="btn-secondary gap-1.5 px-2.5 py-1 text-xs">
              <Plus size={13} /> Adicionar canal
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {confirmClean ? (
            <>
              <span className="text-xs text-amber-700 dark:text-amber-300">Apagar agora as mensagens de todos os canais da limpeza?</span>
              <button type="button" onClick={cleanNow} disabled={busy !== null} className="btn-secondary gap-2 text-red-600 dark:text-red-400 disabled:opacity-40">
                {busy === "cleanup" ? <Spinner className="h-4 w-4" /> : <Eraser size={15} />} Sim, limpar
              </button>
              <button type="button" onClick={() => setConfirmClean(false)} className="btn-secondary">Cancelar</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmClean(true)} disabled={busy !== null || dirty || !settings.enabled}
              title={dirty ? "Salve as alterações antes" : undefined} className="btn-secondary gap-2 disabled:opacity-40">
              {busy === "cleanup" ? <Spinner className="h-4 w-4" /> : <Eraser size={15} />}
              Limpar agora
            </button>
          )}
        </div>
      </Section>

      {settings.sectors.length > 0 && (
        <Section
          title="Módulos de setor"
          description="Canal de cada módulo (ASCOM e outros). Vazio = o módulo não envia nada. Os avisos são atualizados quando a solicitação anda."
        >
          {settings.sectors.map((s) => (
            <ChannelRow
              key={s.code} id={`discord-sector-${s.code}`} label={s.name} value={draft.sectorChannels[s.code] ?? ""}
              onChange={(v) => setChannel("sectorChannels", s.code, v)}
              onTest={() => runTest(s.code, draft.sectorChannels[s.code])}
              testing={testing === s.code}
              disabled={testing !== null || !hasToken || !draft.sectorChannels[s.code]}
              result={tests[s.code]}
            />
          ))}
          <SwitchRow
            title="Solicitação nova"
            description="Quando a equipe do módulo passa a ver o pedido (com aprovação, depois de aprovado)."
            checked={draft.events.sectorRequest}
            onChange={(on) => setIn("events", "sectorRequest", on)}
          />
          <SwitchRow
            title="Mensagem de quem pediu"
            description="Mensagens seguidas atualizam o mesmo aviso."
            checked={draft.events.sectorMessage}
            onChange={(on) => setIn("events", "sectorMessage", on)}
          />
        </Section>
      )}

      <Section
        title="Botão “Assumir”"
        description="Com a chave pública do aplicativo, os avisos de chamado sem responsável ganham o botão Assumir. Quem clica precisa ter o Discord vinculado em Meu perfil (o bot manda o link na primeira vez)."
      >
        <div className="space-y-1">
          <label className="field-label" htmlFor="discord-public-key">Chave pública do aplicativo</label>
          <input id="discord-public-key" className="field-input font-mono text-xs" value={draft.publicKey}
            onChange={(e) => set("publicKey", e.target.value.trim().slice(0, 64))}
            placeholder="Developer Portal › General Information › Public Key (vazio = sem botões)" spellCheck={false} />
        </div>
        {settings.interactionsUrl ? (
          <div className="space-y-1">
            <p className="text-xs text-slate-500 dark:text-gray-400">
              Salve a chave aqui primeiro e depois cole este endereço em Developer Portal › General Information › Interactions Endpoint URL
              (o Discord testa o endereço na hora de salvar):
            </p>
            <div className="flex gap-2">
              <code className="field-input flex-1 truncate text-xs">{settings.interactionsUrl}</code>
              <button type="button" onClick={copyUrl} className="btn-secondary gap-1.5"><Copy size={14} /> Copiar</button>
            </div>
          </div>
        ) : (
          <Note>Os botões precisam da URL pública do HubGTI (aba WhatsApp), acessível pela internet com HTTPS.</Note>
        )}
      </Section>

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
