import { useCallback, useEffect, useRef, useState } from "react";

export const BOARD_PAGE_SIZE = 500;
export const HISTORY_PAGE_SIZE = 50;

// Quadro e histórico têm cargas independentes. Só a última de cada um pode publicar
// dados, erro ou fim de carregamento, inclusive quando a anterior já estava respondendo.
export default function useBoardRequest(request, { enabled = true, initialData = null, onSuccess } = {}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(enabled);
  const [failure, setFailure] = useState(null);
  const pending = useRef(null);

  const load = useCallback(async (...args) => {
    pending.current?.controller?.abort();
    // A identidade da carga também protege os navegadores sem AbortController.
    const task = { controller: typeof AbortController === "function" ? new AbortController() : null };
    pending.current = task;
    setLoading(true);
    try {
      const result = await request(task.controller?.signal, ...args);
      if (pending.current !== task) return;
      onSuccess?.(result);
      setData(result);
      setFailure(null);
    } catch (err) {
      // Se uma das buscas falhar, as demais páginas não serão aproveitadas.
      task.controller?.abort();
      if (pending.current === task) setFailure({ error: err, args });
    } finally {
      if (pending.current === task) {
        pending.current = null;
        setLoading(false);
      }
    }
  }, [request, onSuccess]);

  // Ao trocar os filtros ou sair da aba, interrompe também as páginas em andamento.
  useEffect(() => {
    if (enabled) load();
    else setLoading(false);
    return () => {
      pending.current?.controller?.abort();
      pending.current = null;
    };
  }, [enabled, load]);

  // No histórico, repetir uma página mantém o cursor e as linhas já carregadas.
  const reload = () => load(...(failure?.args ?? []));
  return { data, setData, loading, error: failure?.error ?? null, load, reload };
}
