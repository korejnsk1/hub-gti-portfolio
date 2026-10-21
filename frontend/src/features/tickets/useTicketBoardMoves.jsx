import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import useDeferred from "../../components/kit/useDeferred";
import { BulkDialog } from "../selection/BulkUi";
import { useDock } from "../dock/DockContext";
import { hasInventoryRequests, ticketCanMove, ticketMove } from "./boardMoves";

// Arrastar chamados no quadro: cada movimento vira a mesma chamada que a tela do chamado e as ações em
// lote já fazem. O que precisa de informação (motivo, causa e solução) abre um diálogo antes; o
// cartão só fica na coluna nova se a chamada der certo.

function PauseDialog({ ticket, onDone }) {
  const [kind, setKind] = useState("pause");
  const [reason, setReason] = useState("");
  return (
    <BulkDialog title="Pausar chamado" subtitle={ticket.ticketNumber} onClose={() => onDone(null)} onConfirm={() => onDone({ kind, reason: reason.trim() })} confirmLabel={kind === "pause" ? "Pausar" : "Colocar em manutenção"}>
      <div className="space-y-3">
        <div className="flex gap-4 text-sm text-slate-700 dark:text-gray-200">
          <label className="flex items-center gap-2"><input type="radio" name="pause-kind" checked={kind === "pause"} onChange={() => setKind("pause")} /> Pausado</label>
          <label className="flex items-center gap-2"><input type="radio" name="pause-kind" checked={kind === "maintenance"} onChange={() => setKind("maintenance")} /> Em manutenção</label>
        </div>
        <div>
          <label className="field-label" htmlFor="pause-reason">Motivo (opcional)</label>
          <textarea id="pause-reason" rows={3} autoFocus className="field-input resize-none" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: aguardando peça" />
        </div>
      </div>
    </BulkDialog>
  );
}

function CancelDialog({ ticket, onDone }) {
  const [reason, setReason] = useState("");
  const [showToUser, setShowToUser] = useState(false);
  return (
    <BulkDialog title="Cancelar chamado" subtitle={ticket.ticketNumber} danger onClose={() => onDone(null)} onConfirm={() => onDone({ reason: reason.trim(), showToUser })} confirmLabel="Cancelar chamado">
      <div className="space-y-2.5">
        <div>
          <label className="field-label" htmlFor="cancel-reason">Motivo (opcional)</label>
          <textarea id="cancel-reason" rows={3} autoFocus className="field-input resize-none" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-gray-300">
          <input type="checkbox" checked={showToUser} onChange={(e) => setShowToUser(e.target.checked)} /> Mostrar o motivo ao solicitante
        </label>
      </div>
    </BulkDialog>
  );
}

function ReopenDialog({ ticket, onDone }) {
  const [reason, setReason] = useState("");
  return (
    <BulkDialog title="Reabrir chamado" subtitle={ticket.ticketNumber} onClose={() => onDone(null)} onConfirm={() => onDone({ reason: reason.trim() })} confirmLabel="Reabrir">
      <div>
        <label className="field-label" htmlFor="reopen-reason">Motivo (opcional)</label>
        <textarea id="reopen-reason" rows={3} autoFocus className="field-input resize-none" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </BulkDialog>
  );
}

function CompleteDialog({ ticket, requiresCauseSolution, onDone }) {
  const [cause, setCause] = useState("");
  const [solution, setSolution] = useState("");
  const [note, setNote] = useState("");
  const missing = requiresCauseSolution && (!cause.trim() || !solution.trim());
  return (
    <BulkDialog
      title="Concluir chamado" subtitle={ticket.ticketNumber} onClose={() => onDone(null)} confirmLabel="Concluir" confirmDisabled={missing}
      onConfirm={() => onDone({ cause: cause.trim(), solution: solution.trim(), completionNote: note.trim() })}
    >
      <div className="space-y-3">
        <div>
          <label className="field-label" htmlFor="complete-cause">Causa{requiresCauseSolution ? " *" : " (opcional)"}</label>
          <textarea id="complete-cause" rows={2} autoFocus className="field-input resize-none" value={cause} onChange={(e) => setCause(e.target.value)} />
        </div>
        <div>
          <label className="field-label" htmlFor="complete-solution">Solução{requiresCauseSolution ? " *" : " (opcional)"}</label>
          <textarea id="complete-solution" rows={2} className="field-input resize-none" value={solution} onChange={(e) => setSolution(e.target.value)} />
        </div>
        <div>
          <label className="field-label" htmlFor="complete-note">Observação de conclusão (opcional)</label>
          <textarea id="complete-note" rows={2} className="field-input resize-none" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
    </BulkDialog>
  );
}

function InventoryDialog({ ticket, onDone }) {
  return (
    <BulkDialog title="Concluir pela tela do chamado" subtitle={ticket.ticketNumber} onClose={() => onDone(null)} onConfirm={() => onDone(null)} confirmLabel="Entendi">
      <p className="text-sm text-slate-600 dark:text-gray-300">
        Este chamado tem itens do estoque para dar baixa, e a conclusão pede a escolha dos tombos.{" "}
        <Link to={`/painel/chamado/${ticket.id}`} onClick={() => onDone(null)} className="font-medium text-brand-600 hover:underline dark:text-brand-400">Abrir o chamado</Link>
      </p>
    </BulkDialog>
  );
}

export default function useTicketBoardMoves({ reload, enabled = true }) {
  const { user } = useAuth();
  const addToast = useToast();
  const dock = useDock();
  const prompt = useDeferred();

  async function run(t, action) {
    switch (action) {
      case "start": {
        // Quem arrastou assume, retoma (se pausado) e inicia o atendimento; o chamado continua no grupo dele
        await api.post(`/tickets/${t.id}/start`);
        dock.pin(t, { open: false });
        return "Atendimento iniciado";
      }
      case "pause": {
        const v = await prompt.ask({ kind: "pause", ticket: t });
        if (!v) return null;
        await api.post(`/tickets/${t.id}/${v.kind === "maintenance" ? "maintenance" : "pause"}`, { reason: v.reason || undefined });
        return v.kind === "maintenance" ? "Chamado em manutenção" : "Chamado pausado";
      }
      case "cancel": {
        const v = await prompt.ask({ kind: "cancel", ticket: t });
        if (!v) return null;
        await api.post(`/tickets/${t.id}/cancel`, { reason: v.reason || undefined, showToUser: v.showToUser });
        return "Chamado cancelado";
      }
      case "reopen": {
        const v = await prompt.ask({ kind: "reopen", ticket: t });
        if (!v) return null;
        await api.post(`/tickets/${t.id}/reopen`, { reason: v.reason || undefined });
        return "Chamado reaberto";
      }
      case "complete": {
        const { data: full } = await api.get(`/tickets/${t.id}`);
        if (hasInventoryRequests(full.extraData)) {
          await prompt.ask({ kind: "inventory", ticket: t });
          return null;
        }
        const v = await prompt.ask({ kind: "complete", ticket: t, requiresCauseSolution: full.requiresCauseSolution !== false });
        if (!v) return null;
        await api.post(`/tickets/${t.id}/transition`, {
          toStatus: "COMPLETED", cause: v.cause || undefined, solution: v.solution || undefined, completionNote: v.completionNote || undefined,
        });
        return "Chamado concluído";
      }
      default:
        return null;
    }
  }

  const dnd = {
    disabled: !enabled,
    canMove: (t, from, to) => ticketCanMove(t, from, to, user),
    onMove: async (t, from, to) => {
      const { action } = ticketMove(t, from, to, user);
      if (!action) return false;
      try {
        const message = await run(t, action);
        if (!message) return false;
        await reload();
        addToast({ message, type: "success" });
        return true;
      } catch (e) {
        addToast({ message: e.response?.data?.error || "Não foi possível mudar o status do chamado", type: "error" });
        return false;
      }
    },
  };

  const c = prompt.current;
  const dialog = !c ? null
    : c.kind === "pause" ? <PauseDialog ticket={c.ticket} onDone={prompt.settle} />
      : c.kind === "cancel" ? <CancelDialog ticket={c.ticket} onDone={prompt.settle} />
        : c.kind === "reopen" ? <ReopenDialog ticket={c.ticket} onDone={prompt.settle} />
          : c.kind === "complete" ? <CompleteDialog ticket={c.ticket} requiresCauseSolution={c.requiresCauseSolution} onDone={prompt.settle} />
            : <InventoryDialog ticket={c.ticket} onDone={prompt.settle} />;

  return { dnd, dialog };
}
