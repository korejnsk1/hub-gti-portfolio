import { useState } from "react";
import { api } from "../../lib/api";
import { Spinner, Linkify } from "../../components/ui";
import { Bell, Check, Globe, Megaphone, Plus, Trash2, X } from "lucide-react";
import { parseDay } from "./dates";
import backdropClose from "../../lib/backdropClose";

// Janelas de lembretes do calendário: criar (com visibilidade pública e anúncio no dia) e ver/excluir.

export const REMINDER_COLORS = ["#f59e0b", "#3b82f6", "#10b981", "#ec4899", "#7c3aed", "#ef4444"];

// ── Opção estilo checkbox (compacta, com ícone) ──────────────────────────────
function ToggleOption({ icon: Icon, label, checked, onChange, disabled }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
      className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition ${
        disabled
          ? "opacity-50 cursor-not-allowed border-slate-200 dark:border-gray-700"
          : checked
            ? "border-brand-300 bg-brand-50 dark:border-brand-700/60 dark:bg-brand-900/20"
            : "border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600"
      }`}
    >
      <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded transition ${
        checked ? "bg-brand-600 text-white" : "border border-slate-300 dark:border-gray-600"
      }`}>
        {checked && <Check size={12} strokeWidth={3} />}
      </span>
      <Icon size={14} className={`shrink-0 ${checked ? "text-brand-600 dark:text-brand-400" : "text-slate-400 dark:text-gray-500"}`} />
      <span className="text-sm font-medium text-slate-700 dark:text-gray-200 truncate">{label}</span>
    </button>
  );
}

// ── Modal: criar lembrete ────────────────────────────────────────────────────
// `sectorCode`: lembrete da agenda de um módulo de setor (sem visibilidade pública nem anúncio —
// a agenda do setor é só da equipe dele)
export function CreateReminderModal({ initialDate, onClose, onCreated, sectorCode }) {
  const [title, setTitle] = useState("");
  const [note, setNote]   = useState("");
  const [date, setDate]   = useState(initialDate);
  const [color, setColor] = useState(REMINDER_COLORS[0]);
  const [isPublic, setIsPublic] = useState(false);
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr]     = useState("");

  function handlePublicChange(next) {
    setIsPublic(next);
    if (!next) setIsAnnouncement(false);
  }

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (!title.trim()) { setErr("Informe um título"); return; }
    if (!date) { setErr("Informe uma data"); return; }
    setSaving(true);
    try {
      const res = sectorCode
        ? await api.post(`/sectors/${sectorCode}/reminders`, { title: title.trim(), note: note.trim() || null, date, color })
        : await api.post("/reminders", { title: title.trim(), note: note.trim() || null, date, color, isPublic, isAnnouncement });
      onCreated(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao criar lembrete");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose, { keep: true })}
    >
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Bell size={18} className="text-brand-600" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">Novo lembrete</h2>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1">
            <label className="field-label">Título *</label>
            <input
              type="text"
              className="field-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Manutenção preventiva do servidor"
              maxLength={120}
              autoFocus
            />
          </div>

          <div className="space-y-1">
            <label className="field-label">Data *</label>
            <input
              type="date"
              className="field-input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label className="field-label">Observação</label>
            <textarea
              className="field-input resize-none"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Detalhes adicionais (opcional)"
              maxLength={1000}
            />
          </div>

          <div className="space-y-1">
            <label className="field-label">Cor</label>
            <div className="flex items-center gap-2">
              {REMINDER_COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setColor(c)}
                  className={`h-6 w-6 rounded-full transition ${color === c ? "ring-2 ring-offset-2 ring-slate-400 dark:ring-offset-gray-900" : ""}`}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                />
              ))}
            </div>
          </div>

          {!sectorCode && <div className="space-y-1.5">
            <ToggleOption icon={Globe} label="Visível para todos" checked={isPublic} onChange={handlePublicChange} />
            <ToggleOption
              icon={Megaphone}
              label="Anunciar no dia"
              checked={isAnnouncement}
              onChange={setIsAnnouncement}
              disabled={!isPublic}
            />
            <p className="text-xs text-slate-400 dark:text-gray-500 pl-0.5">
              {!isPublic ? "Anunciar exige que o lembrete seja público" : "Aparece só no dia do evento"}
            </p>
          </div>}

          {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 gap-2 disabled:opacity-50">
              {saving ? <Spinner className="h-4 w-4" /> : <Plus size={15} />}
              Criar lembrete
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Modal: visualizar / excluir lembrete ─────────────────────────────────────
export function ViewReminderModal({ reminder, canDelete, onClose, onDeleted, sectorCode }) {
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState("");

  async function handleDelete() {
    setErr("");
    setDeleting(true);
    try {
      await api.delete(sectorCode ? `/sectors/${sectorCode}/reminders/${reminder.id}` : `/reminders/${reminder.id}`);
      onDeleted(reminder.id);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao excluir lembrete");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose, { keep: true })}
    >
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: reminder.color || "#f59e0b" }} />
            <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100 truncate">{reminder.title}</h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-300 shrink-0">
            <X size={18} />
          </button>
        </div>

        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-gray-400">
          <span>{parseDay(reminder.date).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</span>
          {!sectorCode && <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${
            reminder.isPublic
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
              : "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"
          }`}>
            {reminder.isPublic ? "Público" : "Restrito"}
          </span>}
          {reminder.isAnnouncement && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
              <Megaphone size={11} /> Anúncio
            </span>
          )}
        </div>

        {reminder.note && (
          <p className="text-sm text-slate-700 dark:text-gray-300 whitespace-pre-wrap"><Linkify text={reminder.note} /></p>
        )}

        {reminder.createdBy?.name && (
          <p className="text-xs text-slate-400 dark:text-gray-500">Criado por {reminder.createdBy.name}</p>
        )}

        {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

        {canDelete && (
          <div className="flex justify-end pt-1">
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition disabled:opacity-50"
            >
              {deleting ? <Spinner className="h-3.5 w-3.5" /> : <Trash2 size={14} />}
              Excluir lembrete
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
