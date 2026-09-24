import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { Spinner } from "./ui";
import { Plus, Pencil, Trash2, Check, Webhook, ChevronDown, AlertTriangle, ExternalLink } from "lucide-react";

const EMPTY = { label: "", url: "", method: "POST", openInBrowser: false };

function MethodBadge({ method }) {
  return (
    <span className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
      method === "GET"
        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
        : "bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300"
    }`}>
      {method}
    </span>
  );
}

function ExampleBlock({ title, note, children }) {
  return (
    <details className="group rounded-xl border border-slate-200 dark:border-gray-700">
      <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-slate-700 dark:text-gray-200 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown size={15} className="text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-slate-200 dark:border-gray-700">
        <p className="px-3 pt-2 text-xs text-slate-400 dark:text-gray-500">{note}</p>
        <pre className="max-h-96 overflow-auto p-3 text-xs leading-relaxed text-slate-700 dark:text-gray-300">
          {children}
        </pre>
      </div>
    </details>
  );
}

function WebhookForm({ initial, onSave, onCancel }) {
  const [label, setLabel]   = useState(initial.label);
  const [url, setUrl]       = useState(initial.url);
  const [method, setMethod] = useState(initial.method);
  const [openInBrowser, setOpenInBrowser] = useState(initial.openInBrowser);
  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState("");

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setErr("");
    try {
      await onSave({ label: label.trim(), url: url.trim(), method, openInBrowser: method === "GET" && openInBrowser });
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar webhook");
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50/50 dark:bg-brand-900/10 p-4"
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,13rem)_1fr]">
        <div>
          <label className="field-label">Texto do botão</label>
          <input
            className="field-input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={60}
            placeholder="Ex: Enviar ao SEI"
            autoFocus
          />
        </div>
        <div className="min-w-0">
          <label className="field-label">Método e URL</label>
          <div className="flex gap-2">
            <select
              aria-label="Método HTTP"
              className="field-input w-auto shrink-0 font-mono text-xs font-semibold"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              <option value="POST">POST</option>
              <option value="GET">GET</option>
            </select>
            <input
              type="url"
              className="field-input min-w-0 flex-1 font-mono text-xs"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              maxLength={2048}
              placeholder="https://integracao.orgao.local/webhook/os"
            />
          </div>
          <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">
            {method === "GET"
              ? "Os dados da OS vão como parâmetros na URL."
              : "Os dados da OS vão em JSON no corpo da requisição."}
          </p>
        </div>
      </div>

      {method === "GET" && (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 px-3 py-2.5">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600"
            checked={openInBrowser}
            onChange={(e) => setOpenInBrowser(e.target.checked)}
          />
          <span>
            <span className="block text-sm font-medium text-slate-700 dark:text-gray-200">Abrir a página no navegador</span>
            <span className="block text-xs text-slate-400 dark:text-gray-500 mt-0.5">
              Em vez de o HUB GTI chamar a URL em segundo plano, quem clicar é levado à página de destino, em nova
              aba, já com os dados da OS nos parâmetros. A URL completa fica visível para o usuário.
            </span>
          </span>
        </label>
      )}

      {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={saving} className="btn-secondary text-sm py-2 px-4">
          Cancelar
        </button>
        <button type="submit" disabled={saving || !label.trim() || !url.trim()} className="btn-primary text-sm py-2 px-4">
          {saving ? <Spinner className="h-4 w-4" /> : <Check size={15} />}
          Salvar
        </button>
      </div>
    </form>
  );
}

export default function OsWebhooksSettings() {
  const addToast = useToast();
  const [data, setData]             = useState(null);
  const [loadErr, setLoadErr]       = useState(false);
  const [editingId, setEditingId]   = useState(null); // "new" | id do webhook em edição
  const [deletingId, setDeletingId] = useState(null);
  const [removing, setRemoving]     = useState(false);

  async function load() {
    setLoadErr(false);
    try {
      const r = await api.get("/os-webhooks");
      setData(r.data);
    } catch {
      setLoadErr(true);
    }
  }

  useEffect(() => { load(); }, []);

  async function create(values) {
    const r = await api.post("/os-webhooks", values);
    setEditingId(null);
    addToast({ type: "success", message: `Botão "${r.data.label}" adicionado às OS.` });
    load();
  }

  async function update(id, values) {
    await api.patch(`/os-webhooks/${id}`, values);
    setEditingId(null);
    addToast({ type: "success", message: "Webhook atualizado." });
    load();
  }

  async function remove(w) {
    setRemoving(true);
    try {
      await api.delete(`/os-webhooks/${w.id}`);
      setDeletingId(null);
      addToast({ type: "success", message: `Botão "${w.label}" removido das OS.` });
      load();
    } catch (e) {
      addToast({ type: "error", message: e.response?.data?.error || "Erro ao remover webhook" });
    } finally {
      setRemoving(false);
    }
  }

  if (loadErr) {
    return (
      <div className="card p-8 flex flex-col items-center gap-3 text-center">
        <AlertTriangle size={24} className="text-red-400" />
        <p className="text-sm text-slate-600 dark:text-gray-400">Não foi possível carregar os webhooks.</p>
        <button type="button" onClick={load} className="btn-secondary text-sm py-2 px-4">Tentar novamente</button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center py-16">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  const { webhooks, campos, exemplo, exemploGet, envio } = data;
  const busy = editingId !== null;

  return (
    <div className="space-y-5">

      {/* Botões configurados */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Webhooks de OS</h2>
            <p className="text-xs text-slate-400 dark:text-gray-500 mt-1">
              Cada webhook vira um botão na tela de toda Ordem de Serviço. Ao clicar, o HUB GTI envia os
              dados da OS para a URL cadastrada.
            </p>
          </div>
          <button
            type="button"
            onClick={() => { setEditingId("new"); setDeletingId(null); }}
            disabled={busy}
            className="btn-primary text-sm py-2 px-4 shrink-0"
          >
            <Plus size={15} />
            Adicionar webhook
          </button>
        </div>

        {editingId === "new" && (
          <WebhookForm initial={EMPTY} onSave={create} onCancel={() => setEditingId(null)} />
        )}

        {webhooks.length === 0 ? (
          editingId !== "new" && (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-gray-700 px-4 py-8 text-center">
              <Webhook size={24} className="mx-auto text-slate-300 dark:text-gray-600 mb-2" />
              <p className="text-sm font-medium text-slate-600 dark:text-gray-400">Nenhum webhook configurado</p>
              <p className="text-xs text-slate-400 dark:text-gray-500 mt-1">
                Os botões adicionados aqui aparecem na barra de ações de cada OS.
              </p>
            </div>
          )
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-gray-800">
            {webhooks.map((w) => (
              <li key={w.id} className="py-3 first:pt-0 last:pb-0">
                {editingId === w.id ? (
                  <WebhookForm initial={w} onSave={(values) => update(w.id, values)} onCancel={() => setEditingId(null)} />
                ) : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    {/* Prévia de como o botão aparece na OS */}
                    <span className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-1.5 text-sm font-semibold text-slate-700 dark:text-gray-200">
                      {w.openInBrowser ? <ExternalLink size={14} className="shrink-0" /> : <Webhook size={14} className="shrink-0" />}
                      <span className="truncate">{w.label}</span>
                    </span>
                    <span className="flex min-w-0 flex-1 basis-40 items-center gap-2">
                      <MethodBadge method={w.method} />
                      {w.openInBrowser && (
                        <span className="shrink-0 rounded-md bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          abre a página
                        </span>
                      )}
                      <span className="truncate font-mono text-xs text-slate-500 dark:text-gray-400" title={w.url}>
                        {w.url}
                      </span>
                    </span>

                    {deletingId === w.id ? (
                      <div className="ml-auto flex items-center gap-2">
                        <span className="text-xs text-slate-500 dark:text-gray-400">Remover este botão?</span>
                        <button
                          type="button"
                          onClick={() => setDeletingId(null)}
                          disabled={removing}
                          className="btn-secondary text-xs py-1.5 px-3"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(w)}
                          disabled={removing}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60"
                        >
                          {removing ? <Spinner className="h-3 w-3" /> : <Trash2 size={12} />}
                          Remover
                        </button>
                      </div>
                    ) : (
                      <div className="ml-auto flex items-center gap-1">
                        <button
                          type="button"
                          title="Editar"
                          onClick={() => { setEditingId(w.id); setDeletingId(null); }}
                          disabled={busy}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 dark:text-gray-500 hover:text-slate-700 dark:hover:text-gray-200 hover:bg-slate-100 dark:hover:bg-gray-800 transition disabled:opacity-40"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          title="Remover"
                          onClick={() => setDeletingId(w.id)}
                          disabled={busy}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition disabled:opacity-40"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Contrato do payload */}
      <div className="card p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200 uppercase tracking-wide">Informações enviadas</h2>
          <p className="text-xs text-slate-400 dark:text-gray-500 mt-1">
            Os dois métodos enviam os mesmos campos. No <span className="font-mono font-semibold">POST</span>, eles vão
            em JSON no corpo; no <span className="font-mono font-semibold">GET</span>, como parâmetros da URL em notação
            de colchetes — <span className="font-mono">os[numero]</span>, <span className="font-mono">tecnicos[0][nome]</span>,{" "}
            <span className="font-mono">ativos[0][tombo]</span> —, que PHP, Node/Express, Laravel e n8n leem como objeto.
            No GET também dá para abrir a página no navegador de quem clicou, já com os parâmetros, em vez de o HUB GTI
            chamar a URL em segundo plano.
          </p>
          <p className="text-xs text-slate-400 dark:text-gray-500 mt-1">
            O envio conta como bem-sucedido quando a resposta é 2xx em até {envio.timeoutSegundos} segundos;
            redirecionamentos não são seguidos. No GET, OS com muitos equipamentos podem gerar uma URL longa demais
            para o destino — nesse caso, use POST.
          </p>
        </div>

        {campos.map((g) => (
          <div key={g.grupo}>
            <h3 className="text-xs font-semibold text-slate-500 dark:text-gray-400 mb-1.5">{g.grupo}</h3>
            <dl className="rounded-xl border border-slate-100 dark:border-gray-800 divide-y divide-slate-100 dark:divide-gray-800">
              {g.campos.map((c) => (
                <div key={c.campo} className="grid gap-0.5 px-3 py-2 sm:grid-cols-[minmax(0,15rem)_1fr] sm:gap-3">
                  <dt className="font-mono text-xs text-brand-700 dark:text-brand-300 break-words">{c.campo}</dt>
                  <dd className="text-xs text-slate-600 dark:text-gray-300">{c.descricao}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}

        <div className="space-y-2">
          <ExampleBlock title="Exemplo — POST (JSON no corpo)" note="Dados fictícios, no mesmo formato do envio real.">
            {JSON.stringify(exemplo, null, 2)}
          </ExampleBlock>
          <ExampleBlock
            title="Exemplo — GET (parâmetros da URL)"
            note="Os mesmos dados fictícios, um parâmetro por linha e sem codificação. Na requisição eles vão codificados, unidos por &, depois da URL cadastrada."
          >
            {exemploGet.map(([key, value]) => `${key}=${value}`).join("\n")}
          </ExampleBlock>
        </div>
      </div>
    </div>
  );
}
