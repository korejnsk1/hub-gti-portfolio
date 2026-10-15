import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { Spinner } from "./ui";
import { Save, RotateCcw, PlugZap, CheckCircle2, AlertTriangle } from "lucide-react";

const SESSION_STATUS = {
  WORKING:            "Conectado",
  SCAN_QR_CODE:       "Aguardando leitura do QR Code no painel do WAHA",
  STARTING:           "Sessão iniciando — tente de novo em alguns segundos",
  STOPPED:            "Sessão parada — inicie-a no painel do WAHA",
  FAILED:             "Sessão com falha — reinicie-a no painel do WAHA",
  SESSAO_INEXISTENTE: "Essa sessão não existe no WAHA",
};

// Mesma conversão do backend (fillTemplate em utils/waha.js), só para a prévia
function fillPreview(template, vars) {
  return template
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m))
    .trimEnd();
}

// Negrito (*texto*) e itálico (_texto_) como o WhatsApp exibe
function WhatsappText({ text }) {
  return text.split(/(\*[^*\n]+\*|_[^_\n]+_)/g).map((part, i) => {
    if (/^\*[^*]+\*$/.test(part)) return <strong key={i}>{part.slice(1, -1)}</strong>;
    if (/^_[^_]+_$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

function toDraft(s) {
  return {
    enabled: s.enabled, url: s.url, session: s.session, publicUrl: s.publicUrl,
    pokeMessage: s.pokeMessage, pokesPerHour: s.pokesPerHour, resetMessage: s.resetMessage, apiKey: "",
  };
}

// O WhatsApp só transforma em link clicável endereços com domínio público; localhost, IP e
// domínios internos (.local) chegam como texto puro e nem abririam no celular do destinatário
function linkWarning(url) {
  let host;
  try { host = new URL(url).hostname; } catch { return null; }
  const internal =
    host === "localhost" || !host.includes(".") || /^[\d.]+$/.test(host) ||
    /\.(local|lan|internal|home|localhost)$/.test(host);
  return internal
    ? "O WhatsApp não transforma esse endereço em link clicável, e ele não abre no celular do destinatário fora da rede interna. Use o domínio público do HubGTI."
    : null;
}

// Texto editável + campos clicáveis + prévia em balão do WhatsApp (o rodapé automático é
// sempre somado pelo backend, então só aparece na prévia)
function MessageTemplateEditor({ label, value, onChange, defaultValue, placeholders, previewVars, footer }) {
  const ref = useRef(null);

  function insert(key) {
    const el = ref.current;
    const token = `{${key}}`;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;
    onChange(value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label className="field-label">{label}</label>
          <button type="button" onClick={() => onChange(defaultValue)} className="text-xs text-brand-600 hover:underline dark:text-brand-400">
            Restaurar padrão
          </button>
        </div>
        <textarea
          ref={ref}
          className="field-input resize-y"
          rows={8}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={1000}
        />
        <p className="text-xs text-slate-400 dark:text-gray-500">
          Quebre linha com Enter ou <code className="text-slate-500 dark:text-gray-400">{"<br>"}</code> · *negrito* · _itálico_. Clique num campo para inseri-lo no texto:
        </p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {placeholders.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => insert(p.key)}
              title={p.description}
              className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 transition hover:bg-brand-100 hover:text-brand-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-brand-900/40 dark:hover:text-brand-300"
            >
              {`{${p.key}}`}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <p className="field-label">Prévia (com dados de exemplo)</p>
        <div className="rounded-xl bg-[#efeae2] p-3 dark:bg-[#0b141a]">
          <div className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-2 text-sm text-slate-800 shadow-sm dark:bg-[#005c4b] dark:text-gray-100">
            <WhatsappText text={`${fillPreview(value, previewVars)}\n\n${footer}`} />
          </div>
        </div>
        <p className="text-xs text-slate-400 dark:text-gray-500">
          O aviso de mensagem automática no final é sempre incluído.
        </p>
      </div>
    </>
  );
}

export default function WhatsappSettings() {
  const addToast = useToast();
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/admin/waha").then((r) => { setSettings(r.data); setDraft(toDraft(r.data)); });
  }, []);

  function set(key, value) {
    setDraft((d) => ({ ...d, [key]: value }));
    if (["url", "session", "apiKey"].includes(key)) setTest(null);
  }

  const dirty = draft && settings && (draft.apiKey !== "" || JSON.stringify({ ...draft, apiKey: "" }) !== JSON.stringify(toDraft(settings)));

  async function save(e) {
    e.preventDefault();
    setErr("");
    if (draft.enabled && !draft.url.trim()) return setErr("Informe a URL do WAHA para ativar o envio.");
    if (draft.enabled && !draft.apiKey.trim() && !settings.apiKeySet) return setErr("Informe a API key para ativar o envio.");
    if (!Number.isInteger(draft.pokesPerHour) || draft.pokesPerHour < 1 || draft.pokesPerHour > settings.pokesPerHourMax) {
      return setErr(`Cutucadas por hora deve ser de 1 a ${settings.pokesPerHourMax}.`);
    }
    setSaving(true);
    try {
      const { data } = await api.put("/admin/waha", draft);
      setSettings(data);
      setDraft(toDraft(data));
      addToast({ type: "success", message: "Configuração do WhatsApp salva." });
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar configuração");
    } finally {
      setSaving(false);
    }
  }

  async function runTest() {
    setTesting(true);
    setTest(null);
    try {
      const { data } = await api.post("/admin/waha/test", { url: draft.url, apiKey: draft.apiKey, session: draft.session });
      setTest(data);
    } catch (ex) {
      setTest({ ok: false, error: ex.response?.data?.error || "Falha ao testar a conexão" });
    } finally {
      setTesting(false);
    }
  }

  if (!draft) {
    return (
      <div className="flex items-center justify-center py-16">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  const previewBase = (draft.publicUrl || settings.fallbackPublicUrl || "").replace(/\/+$/, "");
  const examples = (list) => Object.fromEntries(list.map((p) => [p.key, p.example]));
  const pokeVars = examples(settings.pokePlaceholders);
  const resetVars = examples(settings.resetPlaceholders);
  if (previewBase) {
    pokeVars.link = `${previewBase}/acompanhar/20261013-0042/…`;
    resetVars.link = `${previewBase}/`;
  }
  const publicUrlWarning = linkWarning(draft.publicUrl || settings.fallbackPublicUrl || "");

  return (
    <form onSubmit={save} className="space-y-5">

      <div className="card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Servidor WAHA</h2>

        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-slate-700 dark:text-gray-200">Envio pelo WhatsApp</p>
            <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">
              Habilita o botão <strong>Cutucar</strong> no chat dos chamados e o envio do aviso de redefinição de senha.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draft.enabled}
            onClick={() => set("enabled", !draft.enabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              draft.enabled ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"
            }`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
              draft.enabled ? "translate-x-6" : "translate-x-1"
            }`} />
          </button>
        </label>

        <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
          <div className="space-y-1">
            <label className="field-label">URL do servidor</label>
            <input
              className="field-input"
              value={draft.url}
              onChange={(e) => set("url", e.target.value)}
              placeholder="http://dev.orgao.local:7052"
              spellCheck={false}
            />
          </div>
          <div className="space-y-1">
            <label className="field-label">Sessão</label>
            <input
              className="field-input"
              value={draft.session}
              onChange={(e) => set("session", e.target.value)}
              placeholder="default"
              spellCheck={false}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="field-label">API key</label>
          <input
            type="password"
            className="field-input"
            value={draft.apiKey}
            onChange={(e) => set("apiKey", e.target.value)}
            placeholder={settings.apiKeySet ? "•••••••• (definida — deixe vazio para manter)" : "Valor de WAHA_API_KEY do servidor"}
            autoComplete="new-password"
          />
          <p className="text-xs text-slate-400 dark:text-gray-500">
            A chave fica guardada só no servidor do HubGTI e nunca é exibida de volta.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={runTest} disabled={testing || !draft.url.trim()} className="btn-secondary gap-2 disabled:opacity-40">
            {testing ? <Spinner className="h-4 w-4" /> : <PlugZap size={15} />}
            Testar conexão
          </button>
          {test && (
            <span className={`flex items-center gap-1.5 text-sm ${test.ok ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
              {test.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              {test.error || SESSION_STATUS[test.status] || `Status da sessão: ${test.status}`}
              {test.account && ` — ${test.account.name || ""} (${test.account.id.replace(/@.*/, "")})`}
            </span>
          )}
        </div>

        <div className="space-y-1">
          <label className="field-label">URL pública do HubGTI</label>
          <input
            className="field-input"
            value={draft.publicUrl}
            onChange={(e) => set("publicUrl", e.target.value)}
            placeholder={settings.fallbackPublicUrl || "https://hubgti.orgao.gov.br"}
            spellCheck={false}
          />
          {publicUrlWarning ? (
            <p className="flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              {publicUrlWarning}
            </p>
          ) : (
            <p className="text-xs text-slate-400 dark:text-gray-500">
              Base dos links enviados nas mensagens (<code>{"{link}"}</code>).{" "}
              {settings.fallbackPublicUrl && "Vazio usa o CORS_ORIGIN do servidor."}
            </p>
          )}
        </div>
      </div>

      <div className="card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Cutucão</h2>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-700 dark:text-gray-200">Cutucadas por hora</p>
            <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">
              Máximo que cada técnico pode enviar em 60 minutos (de 1 a {settings.pokesPerHourMax}). Valores altos aumentam o risco de o número ser banido pelo WhatsApp.
            </p>
          </div>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={settings.pokesPerHourMax}
            step={1}
            aria-label="Cutucadas por hora"
            className="field-input w-24 shrink-0 text-center"
            value={draft.pokesPerHour}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, "").slice(0, 2);
              set("pokesPerHour", v === "" ? "" : Number(v));
            }}
          />
        </div>

        <MessageTemplateEditor
          label="Texto enviado ao solicitante"
          value={draft.pokeMessage}
          onChange={(v) => set("pokeMessage", v)}
          defaultValue={settings.defaultPokeMessage}
          placeholders={settings.pokePlaceholders}
          previewVars={pokeVars}
          footer={settings.footer}
        />
      </div>

      <div className="card p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Redefinição de senha</h2>
          <p className="text-xs text-slate-400 dark:text-gray-500 mt-1">
            Depois que um admin autoriza a redefinição em <strong>Usuários</strong>, o modal de confirmação oferece o botão{" "}
            <strong>Enviar pelo WhatsApp</strong> com esta mensagem. Ela vai sempre para o telefone do cadastro do usuário —
            nunca para o informado no formulário "Esqueci minha senha", que aceita o número de qualquer pessoa.
          </p>
        </div>

        <MessageTemplateEditor
          label="Texto enviado ao usuário"
          value={draft.resetMessage}
          onChange={(v) => set("resetMessage", v)}
          defaultValue={settings.defaultResetMessage}
          placeholders={settings.resetPlaceholders}
          previewVars={resetVars}
          footer={settings.footer}
        />
      </div>

      {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => { setDraft(toDraft(settings)); setErr(""); setTest(null); }}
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
