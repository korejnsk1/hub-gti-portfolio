import { useState } from "react";
import { Pencil, Plus, Trash2, X, Zap } from "lucide-react";
import Popover from "../../components/kit/Popover";
import Tag from "../../components/kit/Tag";
import { Alert, Spinner } from "../../components/ui";
import backdropClose from "../../lib/backdropClose";

// Respostas prontas: um seletor ao lado do campo de mensagem e a janela para gerenciá-las.
// Cada técnico mantém as suas; o administrador também cria respostas da equipe inteira.

export function CannedPicker({ replies, onPick, onManage }) {
  return (
    <Popover
      width="w-80"
      side="top"
      align="right"
      className="shrink-0"
      trigger={({ toggle, open }) => (
        <button
          type="button"
          onClick={toggle}
          title="Respostas prontas"
          aria-label="Respostas prontas"
          aria-expanded={open}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-700"
        >
          <Zap size={15} />
        </button>
      )}
    >
      {({ close }) => (
        <div className="-m-2 max-h-72 overflow-y-auto">
          {replies.length === 0 && <p className="px-2 py-3 text-sm text-slate-400 dark:text-gray-500">Nenhuma resposta pronta ainda.</p>}
          <ul className="space-y-0.5">
            {replies.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => { onPick(r); close(); }}
                  className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-gray-700"
                >
                  <span className="flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-gray-100">
                    {r.title}
                    {r.shared && <Tag>Equipe</Tag>}
                  </span>
                  <span className="line-clamp-2 text-xs text-slate-500 dark:text-gray-400">{r.text}</span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => { onManage(); close(); }}
            className="mt-1 flex w-full items-center gap-1.5 border-t border-slate-100 px-2 pt-2 text-xs font-medium text-brand-600 hover:underline dark:border-gray-700 dark:text-brand-400"
          >
            <Pencil size={12} /> Gerenciar respostas
          </button>
        </div>
      )}
    </Popover>
  );
}

const EMPTY = { id: null, title: "", text: "", shared: false };

export function CannedManager({ replies, userId, isAdmin, onSave, onRemove, onClose }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editable = (r) => (r.shared ? isAdmin : r.ownerId === userId);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave({ title: form.title, text: form.text }, { id: form.id, shared: form.shared });
      setForm(EMPTY);
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível salvar a resposta");
    } finally {
      setBusy(false);
    }
  }

  async function remove(r) {
    setError("");
    try {
      await onRemove(r.id);
      if (form.id === r.id) setForm(EMPTY);
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível excluir a resposta");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" {...backdropClose(onClose, { keep: true })}>
      <div className="card flex max-h-[90vh] w-full max-w-lg flex-col p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">Respostas prontas</h3>
          <button onClick={onClose} aria-label="Fechar" className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-200"><X size={18} /></button>
        </div>

        <ul className="mb-4 min-h-0 flex-1 space-y-1 overflow-y-auto">
          {replies.length === 0 && <li className="py-2 text-sm text-slate-400 dark:text-gray-500">Nenhuma resposta cadastrada.</li>}
          {replies.map((r) => (
            <li key={r.id} className="flex items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-gray-800/60">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-gray-100">{r.title}{r.shared && <Tag>Equipe</Tag>}</p>
                <p className="line-clamp-2 text-xs text-slate-500 dark:text-gray-400">{r.text}</p>
              </div>
              {editable(r) && (
                <span className="flex shrink-0 gap-0.5">
                  <button type="button" onClick={() => setForm({ id: r.id, title: r.title, text: r.text, shared: r.shared })} title="Editar" aria-label="Editar" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-600 dark:hover:bg-gray-700"><Pencil size={13} /></button>
                  <button type="button" onClick={() => remove(r)} title="Excluir" aria-label="Excluir" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-gray-700"><Trash2 size={13} /></button>
                </span>
              )}
            </li>
          ))}
        </ul>

        <form onSubmit={submit} className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-gray-800">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">{form.id ? "Editar resposta" : "Nova resposta"}</p>
          <input className="field-input text-sm" placeholder="Título (ex.: A caminho)" maxLength={80} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <textarea className="field-input resize-none text-sm" rows={3} maxLength={2000} placeholder="Texto da mensagem. Use {{solicitante}} para colocar o primeiro nome." value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
          {isAdmin && !form.id && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-gray-300">
              <input type="checkbox" checked={form.shared} onChange={(e) => setForm({ ...form, shared: e.target.checked })} />
              Compartilhar com toda a equipe
            </label>
          )}
          <Alert message={error} />
          <div className="flex justify-end gap-2">
            {form.id && <button type="button" onClick={() => setForm(EMPTY)} className="btn-secondary px-3 py-1.5 text-xs">Cancelar edição</button>}
            <button type="submit" disabled={busy || !form.title.trim() || !form.text.trim()} className="btn-primary px-3 py-1.5 text-xs disabled:opacity-50">
              {busy ? <Spinner className="h-3 w-3 !text-white" /> : <Plus size={13} />} {form.id ? "Salvar" : "Adicionar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
