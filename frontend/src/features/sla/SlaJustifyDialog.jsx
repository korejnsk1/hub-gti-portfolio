import { useState } from "react";
import { api } from "../../lib/api";
import { BulkDialog } from "../selection/BulkUi";
import { SLA_REASONS } from "./slaCore";

// Por que o prazo estourou: alimenta o relatório (motivos de atraso). "Outro" exige a descrição.
export default function SlaJustifyDialog({ ticket, onClose, onSaved }) {
  const [reason, setReason] = useState(ticket.sla?.reason ?? "");
  const [note, setNote] = useState(ticket.sla?.reasonNote ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    setBusy(true);
    setErr("");
    try {
      await api.put(`/tickets/${ticket.id}/sla-justification`, { reason, note: note.trim() });
      onSaved();
    } catch (e) {
      setErr(e.response?.data?.error || "Não foi possível salvar a justificativa");
      setBusy(false);
    }
  }

  return (
    <BulkDialog
      title="Justificar atraso" subtitle={`Chamado ${ticket.ticketNumber} — aparece só para a equipe e nos relatórios`}
      onClose={onClose} onConfirm={save} busy={busy} confirmLabel="Salvar"
      confirmDisabled={!reason || (reason === "OUTRO" && !note.trim())}
    >
      <div className="space-y-3">
        <div>
          <label className="field-label" htmlFor="sla-reason">Motivo</label>
          <select id="sla-reason" autoFocus className="field-input" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Escolha…</option>
            {SLA_REASONS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="sla-note">Detalhes {reason === "OUTRO" ? "*" : "(opcional)"}</label>
          <textarea id="sla-note" rows={3} maxLength={1000} className="field-input resize-none" value={note} onChange={(e) => setNote(e.target.value)} placeholder="O que aconteceu" />
        </div>
        {err && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>}
      </div>
    </BulkDialog>
  );
}
