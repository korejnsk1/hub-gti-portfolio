import { useCallback, useState } from "react";
import { useToast } from "../../context/ToastContext";

// Executa uma ação rápida do painel: bloqueia os botões enquanto roda, mostra a mensagem do
// servidor se falhar (as regras de negócio ficam no backend) e avisa quando dá certo.

export default function useQuickAction(onDone) {
  const addToast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = useCallback(async (fn, successMessage) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      if (successMessage) addToast({ message: successMessage, type: "success" });
      await onDone?.();
    } catch (e) {
      setError(e.response?.data?.error || e.message || "Não foi possível concluir a ação");
    } finally {
      setBusy(false);
    }
  }, [addToast, onDone]);

  return { busy, error, run, clearError: () => setError("") };
}
