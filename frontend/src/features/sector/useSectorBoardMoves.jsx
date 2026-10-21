import { useState } from "react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import useDeferred from "../../components/kit/useDeferred";
import { TransitionModal } from "./RequestHeader";
import { needsConfirm, sectorCanMove, sectorMove } from "./boardMoves";

// Arrastar solicitações no painel do módulo (só a equipe). A transição é a mesma da tela da solicitação;
// as que pedem motivo, são destrutivas ou encerram sem entrega abrem o diálogo de confirmação antes.

export default function useSectorBoardMoves({ code, config, reload, enabled }) {
  const addToast = useToast();
  const prompt = useDeferred();
  const [busy, setBusy] = useState(false);
  const statuses = config?.statuses ?? [];

  async function send(r, edge, note) {
    await api.post(`/sectors/${code}/requests/${r.id}/transition`, { to: edge.to, ...(note ? { note } : {}) });
    await reload();
    addToast({ message: `${r.number}: ${statuses.find((s) => s.key === edge.to)?.label ?? edge.label}`, type: "success" });
  }

  const dnd = {
    disabled: !enabled,
    canMove: (r, from, to) => sectorCanMove(statuses, r, from, to, "staff"),
    onMove: async (r, from, to) => {
      const { edge } = sectorMove(statuses, r, from, to, "staff");
      if (!edge) return false;
      if (needsConfirm(edge)) return !!(await prompt.ask({ request: r, edge }));
      try {
        await send(r, edge);
        return true;
      } catch (e) {
        addToast({ message: e.response?.data?.error || "Não foi possível mover a solicitação", type: "error" });
        return false;
      }
    },
  };

  const c = prompt.current;
  const dialog = c && (
    <TransitionModal
      action={c.edge}
      busy={busy}
      onClose={() => { if (!busy) prompt.settle(false); }}
      onConfirm={async (note) => {
        setBusy(true);
        try {
          await send(c.request, c.edge, note);
          prompt.settle(true);
        } catch (e) {
          addToast({ message: e.response?.data?.error || "Não foi possível mover a solicitação", type: "error" });
        } finally {
          setBusy(false);
        }
      }}
    />
  );

  return { dnd, dialog };
}
