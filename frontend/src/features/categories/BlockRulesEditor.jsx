import { useMemo, useState } from "react";
import { Ban, ChevronDown, ChevronUp, FlaskConical, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { MAX_MESSAGE, MAX_RULES, explainMatch, patternError } from "../newTicket/textBlockRules";

// Editor das regras de bloqueio por texto da subcategoria. A primeira regra (de cima para baixo)
// que casar com o texto do chamado decide: "Bloquear" barra e mostra a mensagem; "Permitir"
// libera e encerra a verificação (exceções vão acima das regras de bloqueio).

const newRule = () => ({
  id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  label: "", pattern: "", message: "", action: "block", enabled: true,
});

const ACTIONS = [
  {
    key: "block", label: "Bloquear", Icon: Ban, title: "Bloqueia o chamado e mostra a mensagem",
    on: "bg-red-600 text-white shadow-sm ring-2 ring-red-300 dark:bg-red-600 dark:ring-red-800",
    off: "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20",
  },
  {
    key: "allow", label: "Permitir", Icon: ShieldCheck, title: "Exceção: libera o texto e encerra a verificação",
    on: "bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-300 dark:bg-emerald-600 dark:ring-emerald-800",
    off: "text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/20",
  },
];

function ActionToggle({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Ação da regra" className="flex shrink-0 gap-0.5 rounded-lg border border-slate-200 p-0.5 dark:border-gray-700">
      {ACTIONS.map(({ key, label, Icon, title, on, off }) => {
        const active = value === key;
        return (
          <button key={key} type="button" role="radio" aria-checked={active} title={title} onClick={() => onChange(key)}
            className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${active ? on : `opacity-70 ${off}`}`}>
            <Icon size={11} /> {label}
          </button>
        );
      })}
    </div>
  );
}

export default function BlockRulesEditor({ rules, onChange }) {
  const [sample, setSample] = useState("");
  const [open, setOpen] = useState(() => new Set());

  const update = (idx, patch) => onChange(rules.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  const remove = (idx) => onChange(rules.filter((_, i) => i !== idx));
  const move = (idx, dir) => {
    const to = idx + dir;
    if (to < 0 || to >= rules.length) return;
    const next = [...rules];
    [next[idx], next[to]] = [next[to], next[idx]];
    onChange(next);
  };
  const add = () => {
    const r = newRule();
    onChange([...rules, r]);
    setOpen((s) => new Set(s).add(r.id));
  };
  const toggleOpen = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const result = useMemo(() => (sample.trim() ? explainMatch(rules, sample) : undefined), [rules, sample]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-slate-600 dark:text-gray-300">Regras ({rules.length}/{MAX_RULES})</p>
        <button type="button" onClick={add} disabled={rules.length >= MAX_RULES}
          className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-400 hover:bg-brand-100 dark:hover:bg-brand-900/40 transition font-medium disabled:opacity-50">
          <Plus size={11} /> Adicionar regra
        </button>
      </div>

      {rules.length === 0 ? (
        <p className="text-xs text-slate-400 dark:text-gray-500 italic text-center py-3 border border-dashed border-slate-200 dark:border-gray-700 rounded-xl">
          Nenhuma regra nesta lista.
        </p>
      ) : (
        <div className="space-y-2">
          {rules.map((rule, idx) => {
            const err = rule.pattern.trim() ? patternError(rule.pattern) : null;
            const isOpen = open.has(rule.id) || !!err || !rule.pattern.trim();
            const isBlock = rule.action === "block";
            const hit = result?.index === idx;
            return (
              <div key={rule.id}
                className={`rounded-xl border p-2.5 space-y-2 transition ${
                  hit ? (isBlock ? "border-red-300 dark:border-red-700 bg-red-50/60 dark:bg-red-900/10" : "border-emerald-300 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-900/10")
                      : "border-slate-200 dark:border-gray-700"
                } ${rule.enabled ? "" : "opacity-60"}`}>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono text-slate-400 w-4 text-right">{idx + 1}</span>
                  <ActionToggle value={rule.action} onChange={(action) => update(idx, { action })} />
                  <input className="field-input text-xs py-1 flex-1 min-w-0" placeholder="Nome da regra (opcional)"
                    value={rule.label} maxLength={80} onChange={(e) => update(idx, { label: e.target.value })} />
                  <label className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-gray-400 cursor-pointer" title="Ativa">
                    <input type="checkbox" checked={rule.enabled} onChange={(e) => update(idx, { enabled: e.target.checked })} /> Ativa
                  </label>
                  <button type="button" onClick={() => move(idx, -1)} disabled={idx === 0} title="Subir"
                    className="h-6 w-6 flex items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-700 disabled:opacity-30"><ChevronUp size={13} /></button>
                  <button type="button" onClick={() => move(idx, 1)} disabled={idx === rules.length - 1} title="Descer"
                    className="h-6 w-6 flex items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-700 disabled:opacity-30"><ChevronDown size={13} /></button>
                  <button type="button" onClick={() => remove(idx)} title="Remover"
                    className="h-6 w-6 flex items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20"><Trash2 size={12} /></button>
                </div>

                {isOpen ? (
                  <>
                    <div>
                      <textarea rows={2} spellCheck={false}
                        className={`field-input font-mono text-[11px] resize-y ${err ? "border-red-400 focus:ring-red-400" : ""}`}
                        placeholder={String.raw`Ex: \b(criar|cadastrar)\b.{0,30}\b(conta|usuario|login)\b`}
                        value={rule.pattern} onChange={(e) => update(idx, { pattern: e.target.value })} />
                      {err && <p className="text-[10px] text-red-600 dark:text-red-400 mt-0.5">Regex inválida: {err}</p>}
                    </div>
                    {isBlock && (
                      <div>
                        <textarea rows={2} className="field-input text-xs resize-y" maxLength={MAX_MESSAGE}
                          placeholder="Mensagem exibida ao solicitante quando o texto for bloqueado"
                          value={rule.message} onChange={(e) => update(idx, { message: e.target.value })} />
                        {!rule.message.trim() && <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">Obrigatória para regras de bloqueio.</p>}
                      </div>
                    )}
                    {rule.pattern.trim() && !err && (
                      <button type="button" onClick={() => toggleOpen(rule.id)} className="text-[10px] text-slate-400 hover:text-slate-600">recolher</button>
                    )}
                  </>
                ) : (
                  <button type="button" onClick={() => toggleOpen(rule.id)} className="block w-full text-left">
                    <code className="block truncate text-[10px] text-slate-500 dark:text-gray-400">{rule.pattern}</code>
                    {isBlock && <span className="block truncate text-[11px] text-slate-600 dark:text-gray-300">→ {rule.message}</span>}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-[10px] text-slate-400 dark:text-gray-500 leading-relaxed">
        Regex JavaScript, sem diferenciar maiúsculas e acentos (escreva <code>permissao</code> ou <code>permissão</code>, tanto faz).
        Letras repetidas, números no lugar de letras e letras separadas também são tolerados: <code>conta</code> pega
        “contaa”, “c0nta” e “c o n t a”. As regras são lidas de cima para baixo e a primeira que casar decide.
        O texto verificado é a descrição do chamado (nos formulários estruturados, inclui os rótulos dos campos).
      </p>

      {rules.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-gray-700 p-2.5 space-y-1.5">
          <label className="field-label flex items-center gap-1.5 text-[11px]"><FlaskConical size={12} /> Testar um texto</label>
          <input className="field-input text-sm py-1.5" placeholder='Ex: "preciso criar contaa para o estagiário"'
            value={sample} onChange={(e) => setSample(e.target.value)} />
          {result !== undefined && (
            result === null ? (
              <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400"><ShieldCheck size={12} /> Nenhuma regra casou: o chamado seria aberto.</p>
            ) : result.rule.action === "allow" ? (
              <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400"><ShieldCheck size={12} /> Liberado pela regra {result.index + 1}{result.rule.label ? ` (${result.rule.label})` : ""}.</p>
            ) : (
              <div className="flex items-start gap-1.5 text-xs text-red-700 dark:text-red-400">
                <Ban size={12} className="mt-0.5 shrink-0" />
                <span>Bloqueado pela regra {result.index + 1}{result.rule.label ? ` (${result.rule.label})` : ""}: “{result.rule.message}”</span>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
