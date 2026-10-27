import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import useDeferred from "../../components/kit/useDeferred";
import TransitionModal from "../osDetail/TransitionModal";
import ReopenOsModal from "../osDetail/ReopenOsModal";
import { osCanMove, osMove } from "./boardMoves";
import { useOsRules } from "./osRules";

// Arrastar OS no quadro: iniciar é direto; concluir, cancelar e reabrir abrem os mesmos diálogos da
// tela da OS. O diálogo só fecha quando o servidor aceita — se recusar (ex.: falta a foto da entrega),
// o erro aparece e dá para corrigir sem perder o que foi digitado.

export default function useOsBoardMoves({ reload }) {
  const addToast = useToast();
  const prompt = useDeferred();
  const rules = useOsRules();
  const fail = (e, fallback) => addToast({ message: e.response?.data?.error || fallback, type: "error" });

  async function run(os, action) {
    if (action === "start") {
      await api.post(`/work-orders/${os.id}/transition`, { toStatus: "EM_ANDAMENTO" });
      return "OS iniciada";
    }
    if (action === "conclude" || action === "cancel") {
      const toStatus = action === "conclude" ? "CONCLUIDA" : "CANCELADA";
      // Problema/solução já preenchidos na OS vêm para o diálogo (ele grava o que estiver nos campos)
      const full = action === "conclude" ? (await api.get(`/work-orders/${os.id}`)).data : os;
      const done = await prompt.ask({ kind: "transition", os: full, toStatus });
      return done ? (action === "conclude" ? "OS concluída" : "OS cancelada") : null;
    }
    if (action === "reopen") {
      const done = await prompt.ask({ kind: "reopen", os });
      return done ? "OS reaberta" : null;
    }
    return null;
  }

  const dnd = {
    canMove: (os, from, to) => osCanMove(os, from, to, rules),
    onMove: async (os, from, to) => {
      const { action } = osMove(os, from, to, rules);
      if (!action) return false;
      try {
        const message = await run(os, action);
        if (!message) return false;
        await reload();
        addToast({ message, type: "success" });
        return true;
      } catch (e) {
        fail(e, "Não foi possível mudar o status da OS");
        return false;
      }
    },
  };

  const c = prompt.current;
  let dialog = null;
  if (c?.kind === "transition") {
    dialog = (
      <TransitionModal
        toStatus={c.toStatus}
        initialProblema={c.os.problema ?? ""}
        initialSolucao={c.os.solucao ?? ""}
        requiresDeliveryPhoto={c.toStatus === "CONCLUIDA" && !!c.os.deliveryTermStatus && c.os.deliveryTermStatus !== "NOT_REQUIRED"}
        onClose={() => prompt.settle(false)}
        onConfirm={async (payload) => {
          try {
            await api.post(`/work-orders/${c.os.id}/transition`, payload);
            prompt.settle(true);
          } catch (e) { fail(e, "Não foi possível mudar o status da OS"); }
        }}
      />
    );
  } else if (c?.kind === "reopen") {
    dialog = (
      <ReopenOsModal
        osNumber={c.os.osNumber}
        onClose={() => prompt.settle(false)}
        onConfirm={async (note) => {
          await api.post(`/work-orders/${c.os.id}/reopen`, { note: note || undefined });
          prompt.settle(true);
        }}
      />
    );
  }

  return { dnd, dialog };
}
